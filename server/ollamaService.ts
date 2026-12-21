/**
 * Loopback-restricted proxy helper for local Ollama inference runtimes.
 * Prevents SSRF by strictly allowing only localhost / 127.0.0.1 HTTP endpoints.
 */

export interface OllamaModelInfo {
  name: string;
  size?: number;
  modified_at?: string;
}

export interface OllamaStatusResult {
  reachable: boolean;
  endpoint: string;
  models: OllamaModelInfo[];
  error?: string;
}

const DEFAULT_OLLAMA_ENDPOINT = 'http://127.0.0.1:11434';

export function validateLoopbackOllamaUrl(rawUrl?: string): string {
  const candidate = (rawUrl || DEFAULT_OLLAMA_ENDPOINT).trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Invalid Ollama endpoint URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Ollama endpoint must use HTTP or HTTPS protocol.');
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== 'localhost' && host !== '127.0.0.1' && host !== '[::1]') {
    throw new Error('Server-side Ollama proxy only permits loopback hosts (localhost or 127.0.0.1).');
  }
  return `${parsed.protocol}//${parsed.host}`;
}

export async function checkOllamaStatus(rawEndpoint?: string): Promise<OllamaStatusResult> {
  const endpoint = validateLoopbackOllamaUrl(rawEndpoint);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const response = await fetch(`${endpoint}/api/tags`, { signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) {
      return {
        reachable: false,
        endpoint,
        models: [],
        error: `Ollama responded with HTTP ${response.status}`,
      };
    }
    const payload = (await response.json()) as { models?: OllamaModelInfo[] };
    return {
      reachable: true,
      endpoint,
      models: Array.isArray(payload.models) ? payload.models : [],
    };
  } catch (err) {
    return {
      reachable: false,
      endpoint,
      models: [],
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'Local Ollama runtime timed out (not running on this host).'
          : 'Local Ollama runtime is not reachable from the server host. Start Ollama locally (ollama serve) or route to Gemini.',
    };
  }
}

export async function generateWithOllama(params: {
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
  const endpoint = validateLoopbackOllamaUrl(params.endpoint);
  if (!params.model || !params.model.trim()) {
    throw new Error('An installed local Ollama model name is required.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch(`${endpoint}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: params.model.trim(),
        prompt: params.prompt,
        system: params.system,
        stream: false,
      }),
    });
    clearTimeout(timer);

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Ollama returned HTTP ${response.status}: ${detail || response.statusText}`);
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
  } finally {
    clearTimeout(timer);
  }
}
