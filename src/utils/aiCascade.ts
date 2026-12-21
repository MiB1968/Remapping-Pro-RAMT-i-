import type { AllowedGeminiModelId, CascadeAttemptLog } from '../types/ecu';

export const STANDARD_GEMINI_CASCADE: readonly AllowedGeminiModelId[] = [
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
] as const;

export function buildGeminiCascadeChain(
  preferredModel?: string,
  enableCascade = true
): AllowedGeminiModelId[] {
  const validPreferred = (STANDARD_GEMINI_CASCADE as readonly string[]).includes(preferredModel || '')
    ? (preferredModel as AllowedGeminiModelId)
    : STANDARD_GEMINI_CASCADE[0];

  if (!enableCascade) {
    return [validPreferred];
  }

  return [
    validPreferred,
    ...STANDARD_GEMINI_CASCADE.filter((m) => m !== validPreferred),
  ];
}

export function isRetryableGeminiModelError(err: unknown): {
  retryable: boolean;
  kind: 'exhausted' | 'unavailable' | 'fatal';
  reason: string;
} {
  const raw = err as { status?: number; statusCode?: number; code?: string; message?: string };
  const status = raw?.status ?? raw?.statusCode;
  const code = String(raw?.code || '').toUpperCase();
  const msg = String(raw?.message || err || 'Unknown Gemini error');

  if (
    code === 'GEMINI_KEY_MISSING' ||
    code === 'API_KEY_INVALID' ||
    code === 'PERMISSION_DENIED' ||
    code === 'INVALID_INPUT' ||
    code === 'INPUT_TOO_LARGE' ||
    status === 401 ||
    status === 403 ||
    msg.includes('API_KEY_INVALID') ||
    msg.includes('API key not valid') ||
    msg.includes('GEMINI_API_KEY is not configured')
  ) {
    return { retryable: false, kind: 'fatal', reason: msg };
  }

  if (
    status === 429 ||
    code === 'RESOURCE_EXHAUSTED' ||
    /resource_exhausted|quota|rate.?limit|token.?limit|tokens exhausted|too many requests|exhausted/i.test(msg)
  ) {
    return {
      retryable: true,
      kind: 'exhausted',
      reason: 'Token/quota limit reached (429 RESOURCE_EXHAUSTED)',
    };
  }

  if (
    status === 404 ||
    status === 503 ||
    status === 504 ||
    status === 502 ||
    code === 'MODEL_NOT_FOUND' ||
    /not_found|not found|unavailable|overloaded|deadline|timeout|service_unavailable/i.test(msg)
  ) {
    return {
      retryable: true,
      kind: 'unavailable',
      reason: status ? `Upstream unavailable (HTTP ${status})` : msg.slice(0, 120),
    };
  }

  return { retryable: false, kind: 'fatal', reason: msg };
}

export function shouldFailoverToOllamaAfterGeminiError(err: unknown): boolean {
  const raw = err as { status?: number; code?: string; allGeminiExhausted?: boolean; message?: string };
  const code = String(raw?.code || '').toUpperCase();
  if (raw?.allGeminiExhausted) return true;
  if (
    code === 'ALL_GEMINI_MODELS_EXHAUSTED' ||
    code === 'RESOURCE_EXHAUSTED' ||
    code === 'GEMINI_KEY_MISSING' ||
    raw?.status === 429 ||
    raw?.status === 503
  ) {
    return true;
  }
  const classified = isRetryableGeminiModelError(err);
  return classified.retryable;
}

export function formatFailoverTrailSummary(trail: CascadeAttemptLog[]): string {
  if (!trail.length) return '';
  return trail
    .map((step) => {
      const label = step.engine === 'gemini' ? step.model : `ollama/${step.model}`;
      if (step.status === 'success') return `${label} (answered)`;
      if (step.status === 'exhausted') return `${label} (quota exhausted)`;
      if (step.status === 'unavailable') return `${label} (unavailable)`;
      return `${label} (${step.status})`;
    })
    .join(' -> ');
}
