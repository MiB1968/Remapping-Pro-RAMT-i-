import type {
  AIEngine,
  AITaskType,
  AppSettings,
  CascadeAttemptLog,
  GeminiVoiceName,
} from '../types/ecu';
import { shouldFailoverToOllamaAfterGeminiError } from '../utils/aiCascade';
import { decideAIRoute, decidePostGeminiExhaustionFallback } from '../utils/aiRouter';

export interface BackendHealthStatus {
  status: string;
  service: string;
  geminiConfigured: boolean;
  availableGeminiModels: string[];
  geminiCascadeChain?: string[];
  timestamp: string;
}

export interface OllamaStatus {
  reachable: boolean;
  endpoint: string;
  models: { name: string; size?: number; modified_at?: string }[];
  via?: 'server-proxy' | 'browser-loopback';
  error?: string;
}

export interface AIApiError {
  status: number;
  code: string;
  message: string;
  actionHint?: string;
  allGeminiExhausted?: boolean;
  failoverTrail?: CascadeAttemptLog[];
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err: AIApiError = {
      status: response.status,
      code: data?.code || 'API_ERROR',
      message: data?.message || data?.error || `Request failed with HTTP ${response.status}`,
      actionHint: data?.actionHint,
      allGeminiExhausted: Boolean(data?.allGeminiExhausted),
      failoverTrail: Array.isArray(data?.failoverTrail) ? data.failoverTrail : undefined,
    };
    throw err;
  }
  return data as T;
}

function isLoopbackEndpoint(rawEndpoint?: string): string | null {
  try {
    const cleaned = (rawEndpoint || 'http://127.0.0.1:11434').trim().replace(/\/+$/, '');
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host === '127.0.0.1' || host === 'localhost' || host === '[::1]') {
      return `${parsed.protocol}//${parsed.host}`;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchBackendHealth(): Promise<BackendHealthStatus> {
  const response = await fetch('/api/health');
  if (!response.ok) {
    throw new Error(`Health check failed (${response.status})`);
  }
  return (await response.json()) as BackendHealthStatus;
}

export async function checkLocalOllama(
  endpoint: string,
  options?: { allowBrowserLoopback?: boolean }
): Promise<OllamaStatus> {
  const cleanLoopback = isLoopbackEndpoint(endpoint);
  let serverStatus: OllamaStatus | null = null;
  try {
    serverStatus = await postJson<OllamaStatus>('/api/ai/ollama/status', { endpoint });
    if (serverStatus.reachable) {
      return { ...serverStatus, via: 'server-proxy' };
    }
  } catch {
    serverStatus = null;
  }

  const isLocalHostBrowser =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  if (
    typeof window !== 'undefined' &&
    cleanLoopback &&
    options?.allowBrowserLoopback &&
    !isLocalHostBrowser
  ) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2200);
      const directRes = await fetch(`${cleanLoopback}/api/tags`, {
        method: 'GET',
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (directRes.ok) {
        const payload = (await directRes.json()) as {
          models?: { name: string; size?: number; modified_at?: string }[];
        };
        return {
          reachable: true,
          endpoint: cleanLoopback,
          models: Array.isArray(payload.models) ? payload.models : [],
          via: 'browser-loopback',
        };
      }
    } catch {
      // Fall through to informative unreachable status below
    }
  }

  return (
    serverStatus || {
      reachable: false,
      endpoint: cleanLoopback || endpoint || 'http://127.0.0.1:11434',
      models: [],
      error:
        'Local Ollama runtime is not reachable. Start Ollama with OLLAMA_ORIGINS="*" and click Test Ollama Connection.',
    }
  );
}

async function generateViaOllamaDualPath(params: {
  endpoint?: string;
  model: string;
  prompt: string;
  system?: string;
}): Promise<{
  engine: 'ollama';
  model: string;
  text: string;
  timestamp: string;
  verificationNotice: string;
}> {
  const cleanEndpoint = isLoopbackEndpoint(params.endpoint) || 'http://127.0.0.1:11434';
  const systemText =
    params.system ||
    'You are RAMTi local ECU engineering & configuration assistant. Never invent missing specifications.';

  try {
    const serverProbe = await postJson<OllamaStatus>('/api/ai/ollama/status', { endpoint: cleanEndpoint });
    if (serverProbe.reachable) {
      return await postJson('/api/ai/ollama/generate', {
        endpoint: cleanEndpoint,
        model: params.model,
        prompt: params.prompt,
        system: systemText,
      });
    }
  } catch {
    // Try direct browser loopback below
  }

  if (typeof window !== 'undefined') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const response = await fetch(`${cleanEndpoint}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: params.model.trim(),
          prompt: params.prompt,
          system: systemText,
          stream: false,
        }),
      });
      clearTimeout(timer);
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw {
          status: response.status,
          code: 'OLLAMA_ERROR',
          message: `Local Ollama (${cleanEndpoint}) returned HTTP ${response.status}: ${detail || response.statusText}`,
          actionHint: 'Run "ollama pull <model>" and confirm OLLAMA_ORIGINS="*" is set.',
        } satisfies AIApiError;
      }
      const data = (await response.json()) as { response?: string; model?: string };
      return {
        engine: 'ollama',
        model: data.model || params.model.trim(),
        text: (data.response || '').trim(),
        timestamp: new Date().toISOString(),
        verificationNotice:
          'Local Ollama inference output is an engineering suggestion requiring independent verification against OEM documentation.',
      };
    } catch (err) {
      clearTimeout(timer);
      if ((err as AIApiError)?.code === 'OLLAMA_ERROR') throw err;
      throw {
        status: 502,
        code: 'OLLAMA_UNREACHABLE',
        message: 'Could not reach local Ollama via server proxy or browser loopback.',
        actionHint: 'Follow the Step-by-Step Local Ollama Setup Guide (set OLLAMA_ORIGINS="*" and run ollama serve).',
      } satisfies AIApiError;
    }
  }

  return postJson('/api/ai/ollama/generate', {
    endpoint: cleanEndpoint,
    model: params.model,
    prompt: params.prompt,
    system: systemText,
  });
}

export async function sendTechnicalReasoning(params: {
  engine: AIEngine;
  prompt: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  contextSummary?: string;
  geminiModel?: string;
  thinkingLevel?: string;
  enableCascade?: boolean;
  ollamaEndpoint?: string;
  ollamaModel?: string;
}): Promise<{
  engine: AIEngine;
  model: string;
  text: string;
  interactionId?: string;
  timestamp: string;
  verificationNotice: string;
  failoverTrail?: CascadeAttemptLog[];
}> {
  if (params.engine === 'ollama') {
    const res = await generateViaOllamaDualPath({
      endpoint: params.ollamaEndpoint,
      model: params.ollamaModel || 'llama3.1:8b',
      prompt: params.prompt,
      system: params.contextSummary
        ? `You are RAMTi local ECU engineering & configuration assistant. Never invent missing specifications.\n${params.contextSummary}`
        : 'You are RAMTi local ECU engineering & configuration assistant. Never invent missing specifications.',
    });
    return {
      ...res,
      failoverTrail: [{ engine: 'ollama', model: res.model, status: 'success' }],
    };
  }

  return postJson('/api/ai/chat', {
    prompt: params.prompt,
    history: params.history,
    contextSummary: params.contextSummary,
    model: params.geminiModel,
    thinkingLevel: params.thinkingLevel,
    enableCascade: params.enableCascade !== false,
  });
}

/**
 * Full RAMTi Cascading Orchestrator:
 * 1. Routes advanced reasoning to configured Gemini pre-model chain (helium -> hydrogen -> flash-lite).
 * 2. When Gemini pre-models exhaust tokens/quota or fail over, probes local Ollama and automatically
 *    continues on local Ollama when permitted by routing rules.
 */
export async function sendCascadeChatRequest(params: {
  prompt: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  taskType: AITaskType;
  contextSummary?: string;
  settings: AppSettings;
  isOnline: boolean;
  geminiConfigured: boolean;
  ollamaStatus: OllamaStatus | null;
  thinkingLevel?: string;
}): Promise<{
  engine: AIEngine;
  model: string;
  text: string;
  interactionId?: string;
  timestamp: string;
  verificationNotice: string;
  failoverTrail: CascadeAttemptLog[];
  isFallback: boolean;
}> {
  const initialCtx = {
    taskType: params.taskType,
    routingMode: params.settings.routingMode,
    isOnline: params.isOnline,
    geminiConfigured: params.geminiConfigured,
    ollamaReachable: Boolean(params.ollamaStatus?.reachable),
    allowOfflineFallback: params.settings.allowOfflineFallback,
    requiresPrivateLocalOnly: params.taskType === 'private_doc_processing',
  };

  const route = decideAIRoute(initialCtx);
  if (!route.allowed || !route.engine) {
    throw {
      status: 503,
      code: 'ROUTE_BLOCKED',
      message: route.blockedReason || route.reason,
    } satisfies AIApiError;
  }

  if (route.engine === 'ollama') {
    const res = await sendTechnicalReasoning({
      engine: 'ollama',
      prompt: params.prompt,
      history: params.history,
      contextSummary: params.contextSummary,
      ollamaEndpoint: params.settings.ollamaEndpoint,
      ollamaModel: params.settings.ollamaModel,
    });
    return {
      ...res,
      failoverTrail: res.failoverTrail || [{ engine: 'ollama', model: res.model, status: 'success' }],
      isFallback: route.isFallback,
    };
  }

  try {
    const geminiRes = await sendTechnicalReasoning({
      engine: 'gemini',
      prompt: params.prompt,
      history: params.history,
      contextSummary: params.contextSummary,
      geminiModel: params.settings.preferredGeminiModel,
      thinkingLevel: params.thinkingLevel || params.settings.defaultThinkingLevel,
      enableCascade: params.settings.enableGeminiCascade !== false,
    });

    const trail = geminiRes.failoverTrail || [
      { engine: 'gemini', model: geminiRes.model, status: 'success' as const },
    ];
    return {
      ...geminiRes,
      failoverTrail: trail,
      isFallback: trail.length > 1,
    };
  } catch (err) {
    const apiErr = err as AIApiError;
    const priorTrail: CascadeAttemptLog[] = apiErr.failoverTrail || [
      {
        engine: 'gemini',
        model: params.settings.preferredGeminiModel,
        status: apiErr.status === 429 ? 'exhausted' : 'unavailable',
        reason: apiErr.message,
      },
    ];

    if (!shouldFailoverToOllamaAfterGeminiError(apiErr)) {
      throw apiErr;
    }

    // Re-probe local Ollama live in case user started it after initial page load
    const liveOllama = params.ollamaStatus?.reachable
      ? params.ollamaStatus
      : await checkLocalOllama(params.settings.ollamaEndpoint, { allowBrowserLoopback: true });

    const postDecision = decidePostGeminiExhaustionFallback({
      ...initialCtx,
      ollamaReachable: liveOllama.reachable,
    });

    if (!postDecision.allowed || postDecision.engine !== 'ollama') {
      throw {
        status: apiErr.status || 429,
        code: apiErr.code || 'ALL_GEMINI_MODELS_EXHAUSTED',
        message: postDecision.blockedReason || apiErr.message,
        actionHint: 'Start Local Ollama using the Step-by-Step Guide or restore Gemini quota.',
        allGeminiExhausted: true,
        failoverTrail: priorTrail,
      } satisfies AIApiError;
    }

    const activeLocalModel =
      liveOllama.models.find((m) => m.name === params.settings.ollamaModel)?.name ||
      params.settings.ollamaModel ||
      liveOllama.models[0]?.name ||
      'llama3.1:8b';

    const localRes = await generateViaOllamaDualPath({
      endpoint: params.settings.ollamaEndpoint,
      model: activeLocalModel,
      prompt: params.prompt,
      system: params.contextSummary
        ? `You are RAMTi local ECU engineering & configuration assistant (active via automatic failover after Gemini pre-model exhaustion). Never invent missing specifications.\n${params.contextSummary}`
        : 'You are RAMTi local ECU engineering & configuration assistant. Never invent missing specifications.',
    });

    return {
      ...localRes,
      failoverTrail: [
        ...priorTrail,
        { engine: 'ollama', model: localRes.model, status: 'success' },
      ],
      isFallback: true,
    };
  }
}

export async function transcribeAudioWithGemini(params: {
  audioBase64: string;
  mimeType: string;
}): Promise<{
  engine: 'gemini';
  model: string;
  transcript: string;
  timestamp: string;
}> {
  return postJson('/api/ai/voice/transcribe', params);
}

export async function synthesizeSpeechWithGemini(params: {
  text: string;
  voice?: GeminiVoiceName;
}): Promise<{
  engine: 'gemini';
  model: string;
  voice: GeminiVoiceName;
  mimeType: 'audio/wav';
  audioBase64: string;
  timestamp: string;
}> {
  return postJson('/api/ai/voice/speak', params);
}

export async function requestEcuIdentificationAI(params: {
  hardwareNumber?: string;
  softwareNumber?: string;
  vehicleInfo?: string;
  fileSizeBytes?: number;
  asciiStrings?: string[];
  notes?: string;
  model?: string;
  enableCascade?: boolean;
}) {
  return postJson<{
    engine: 'gemini';
    model: string;
    analysis: {
      likelyManufacturer: string;
      likelyEcuFamily: string;
      confidenceLevel: string;
      matchedIndicators: string[];
      unverifiedFields: string[];
      recommendedVerificationSteps: string[];
      programmingSafetyNotes: string[];
      summary: string;
    };
    failoverTrail?: CascadeAttemptLog[];
    timestamp: string;
    verificationNotice: string;
  }>('/api/ai/identify-ecu', params);
}

export async function requestDocumentAnalysisAI(params: {
  title: string;
  textContent?: string;
  fileMimeType?: string;
  fileBase64?: string;
  focusQuestion?: string;
  model?: string;
  enableCascade?: boolean;
}) {
  return postJson<{
    engine: 'gemini';
    model: string;
    analysis: {
      documentTitle: string;
      ecuReferences: string[];
      keyTechnicalParameters: { name: string; value: string; unit: string; sourceExcerpt: string }[];
      safetyLimitsAndWarnings: string[];
      gapsAndUnverifiedClaims: string[];
      summary: string;
    };
    failoverTrail?: CascadeAttemptLog[];
    timestamp: string;
    verificationNotice: string;
  }>('/api/ai/analyze-doc', params);
}

export async function requestCalibrationAnalysisAI(params: {
  fuelType: 'gasoline' | 'diesel';
  category: string;
  mapName: string;
  definitionStatus: 'verified' | 'partial' | 'unverified-sandbox';
  xAxisLabel: string;
  yAxisLabel: string;
  zUnit: string;
  stats: {
    min: number;
    max: number;
    mean: number;
    deltaMin?: number;
    deltaMax?: number;
    changedCells?: number;
    totalCells?: number;
  };
  sampleValues?: number[][];
  consistencyFlags?: string[];
  question?: string;
  model?: string;
  enableCascade?: boolean;
}) {
  return postJson<{
    engine: 'gemini';
    model: string;
    analysis: {
      mapAssessment: string;
      fuelTypeConsiderations: string;
      anomalyFindings: string[];
      validationRequirements: string[];
      riskClassification: 'low-observation' | 'requires-review' | 'high-caution';
      deltaSummary: string;
    };
    failoverTrail?: CascadeAttemptLog[];
    timestamp: string;
    verificationNotice: string;
  }>('/api/ai/analyze-calibration', params);
}

export async function requestReportGenerationAI(params: {
  projectName: string;
  vehicleSummary: string;
  ecuSummary: string;
  fileHashes: string[];
  calibrationNotes: string;
  performanceSummary: string;
  model?: string;
  enableCascade?: boolean;
}) {
  return postJson<{
    engine: 'gemini';
    model: string;
    text: string;
    interactionId?: string;
    failoverTrail?: CascadeAttemptLog[];
    timestamp: string;
    verificationNotice: string;
  }>('/api/ai/generate-report', params);
}
