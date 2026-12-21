import type { AIEngine } from '../types/ecu';

export interface BackendHealthStatus {
  status: string;
  service: string;
  geminiConfigured: boolean;
  availableGeminiModels: string[];
  timestamp: string;
}

export interface OllamaStatus {
  reachable: boolean;
  endpoint: string;
  models: { name: string; size?: number; modified_at?: string }[];
  error?: string;
}

export interface AIApiError {
  status: number;
  code: string;
  message: string;
  actionHint?: string;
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
    };
    throw err;
  }
  return data as T;
}

export async function fetchBackendHealth(): Promise<BackendHealthStatus> {
  const response = await fetch('/api/health');
  if (!response.ok) {
    throw new Error(`Health check failed (${response.status})`);
  }
  return (await response.json()) as BackendHealthStatus;
}

export async function checkLocalOllama(endpoint: string): Promise<OllamaStatus> {
  return postJson<OllamaStatus>('/api/ai/ollama/status', { endpoint });
}

export async function sendTechnicalReasoning(params: {
  engine: AIEngine;
  prompt: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  contextSummary?: string;
  geminiModel?: string;
  thinkingLevel?: string;
  ollamaEndpoint?: string;
  ollamaModel?: string;
}): Promise<{
  engine: AIEngine;
  model: string;
  text: string;
  interactionId?: string;
  timestamp: string;
  verificationNotice: string;
}> {
  if (params.engine === 'ollama') {
    return postJson('/api/ai/ollama/generate', {
      endpoint: params.ollamaEndpoint,
      model: params.ollamaModel || 'llama3.1:8b',
      prompt: params.prompt,
      system: params.contextSummary
        ? `You are RAMTi local ECU engineering assistant. Never invent missing specifications.\n${params.contextSummary}`
        : 'You are RAMTi local ECU engineering assistant. Never invent missing specifications.',
    });
  }

  return postJson('/api/ai/chat', {
    prompt: params.prompt,
    history: params.history,
    contextSummary: params.contextSummary,
    model: params.geminiModel,
    thinkingLevel: params.thinkingLevel,
  });
}

export async function requestEcuIdentificationAI(params: {
  hardwareNumber?: string;
  softwareNumber?: string;
  vehicleInfo?: string;
  fileSizeBytes?: number;
  asciiStrings?: string[];
  notes?: string;
  model?: string;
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
}) {
  return postJson<{
    engine: 'gemini';
    model: string;
    text: string;
    interactionId?: string;
    timestamp: string;
    verificationNotice: string;
  }>('/api/ai/generate-report', params);
}
