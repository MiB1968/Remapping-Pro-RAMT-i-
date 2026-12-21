import { GoogleGenAI } from '@google/genai';

export const ALLOWED_GEMINI_MODELS = [
  'gemini-helium',
  'gemini-3.5-flash-lite',
] as const;

export type AllowedGeminiModel = (typeof ALLOWED_GEMINI_MODELS)[number];
export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

export interface GeminiErrorPayload {
  status: number;
  code: string;
  message: string;
  actionHint?: string;
}

const DEFAULT_MODEL: AllowedGeminiModel = 'gemini-helium';

const BASE_ENGINEERING_POLICY = `You are the RAMTi ECU Remapping Platform Technical Intelligence Engine.
Strict automotive engineering standards:
1. Only state verifiable technical facts from traceable automotive engineering principles or user-supplied documentation.
2. Never invent missing ECU hardware numbers, software versions, map addresses, scaling factors, offsets, or torque limits.
3. Explicitly treat unknown binary regions as UNKNOWN and state that validated definition files (e.g., OEM DAMOS/A2L/KP verified against software ID) are required before modifying any byte.
4. Distinguish clearly between:
   - Measured values (physical dyno/sensor/ECU log data)
   - Calculated estimates (derived mathematically from known formulas)
   - Simulated/theoretical values (conceptual engineering models)
5. Treat every AI-generated calibration interpretation or troubleshooting step as an engineering suggestion requiring independent validation, bench verification, and proper safety checks — NEVER as an automatically approved flashing instruction.
6. Never recommend flashing with generic OBD-II adapters; require exact device/ECU family/protocol verification.
7. Maintain concise, structured, engineering-grade formatting.`;

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    const err = new Error('GEMINI_API_KEY is not configured on the backend server.');
    (err as Error & { status?: number; code?: string }).status = 503;
    (err as Error & { status?: number; code?: string }).code = 'GEMINI_KEY_MISSING';
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export function sanitizeModel(requested?: string): AllowedGeminiModel {
  if (requested && (ALLOWED_GEMINI_MODELS as readonly string[]).includes(requested)) {
    return requested as AllowedGeminiModel;
  }
  return DEFAULT_MODEL;
}

export function sanitizeThinkingLevel(level?: string, model: AllowedGeminiModel = DEFAULT_MODEL): ThinkingLevel | undefined {
  if (model === 'gemini-3.5-flash-lite') {
    if (level === 'minimal' || level === 'low' || level === 'medium') return level;
    return undefined;
  }
  if (level === 'minimal' || level === 'low' || level === 'medium' || level === 'high') {
    return level;
  }
  return undefined;
}

export function normalizeGeminiError(error: unknown): GeminiErrorPayload {
  const raw = error as { status?: number; statusCode?: number; code?: string; message?: string };
  const msg = raw?.message || String(error || 'Unknown Gemini API error');
  const code = raw?.code || '';

  if (code === 'GEMINI_KEY_MISSING' || msg.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 503,
      code: 'GEMINI_KEY_MISSING',
      message: 'Google Gemini API key is not set on the server environment.',
      actionHint: 'Configure GEMINI_API_KEY in Settings > Secrets, or switch routing to your local Ollama runtime.',
    };
  }
  if (msg.includes('API_KEY_INVALID') || msg.includes('API key not valid') || raw?.status === 400 && msg.toLowerCase().includes('key')) {
    return {
      status: 400,
      code: 'API_KEY_INVALID',
      message: 'The configured Gemini API key was rejected by Google AI.',
      actionHint: 'Check or replace the API key in the Settings > Secrets panel.',
    };
  }
  if (raw?.status === 403 || msg.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'Gemini API access was denied for the active key or project.',
      actionHint: 'Verify key permissions in the Settings > Secrets panel.',
    };
  }
  if (raw?.status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message: 'Gemini API rate limit or quota exceeded.',
      actionHint: 'Wait briefly and retry, switch to gemini-3.5-flash-lite, or upgrade your API key quota in Settings > Secrets.',
    };
  }
  if (raw?.status === 404 || msg.includes('NOT_FOUND')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: `Requested Gemini model was not found: ${msg}`,
      actionHint: 'Use gemini-helium or gemini-3.5-flash-lite.',
    };
  }
  return {
    status: typeof raw?.status === 'number' && raw.status >= 400 ? raw.status : 502,
    code: 'GEMINI_UPSTREAM_ERROR',
    message: msg,
    actionHint: 'Retry the request or route offline-compatible tasks to local Ollama.',
  };
}

export interface ChatMessageTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface GeminiReasoningResult {
  engine: 'gemini';
  model: AllowedGeminiModel;
  text: string;
  interactionId?: string;
  timestamp: string;
  verificationNotice: string;
}

const VERIFICATION_NOTICE =
  'AI-generated engineering analysis is a suggestion requiring independent validation against verified OEM documentation before any ECU modification.';

function extractInteractionText(interaction: {
  output_text?: string;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}): string {
  const direct = interaction.output_text?.trim();
  if (direct) return direct;

  if (Array.isArray(interaction.steps)) {
    const chunks: string[] = [];
    for (const step of interaction.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part?.type === 'text' && typeof part.text === 'string' && part.text.trim()) {
            chunks.push(part.text.trim());
          }
        }
      }
    }
    if (chunks.length > 0) return chunks.join('\n\n');
  }
  return '';
}

function parseStructuredJson<T>(rawText: string, contextLabel: string): T {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error(`${contextLabel} returned empty structured output from Gemini.`);
  }
  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(stripped) as T;
  } catch {
    throw new Error(`${contextLabel} returned invalid JSON output from Gemini.`);
  }
}

export async function runTechnicalReasoning(params: {
  prompt: string;
  history?: ChatMessageTurn[];
  contextSummary?: string;
  model?: string;
  thinkingLevel?: string;
}): Promise<GeminiReasoningResult> {
  const ai = getClient();
  const model = sanitizeModel(params.model);
  const thinking = sanitizeThinkingLevel(params.thinkingLevel, model);

  const systemInstruction = params.contextSummary
    ? `${BASE_ENGINEERING_POLICY}\n\nActive Workstation Context:\n${params.contextSummary}`
    : BASE_ENGINEERING_POLICY;

  const trimmedHistory = (params.history ?? []).slice(-10);
  const input =
    trimmedHistory.length > 0
      ? [
          ...trimmedHistory.map((turn) => ({
            type: turn.role === 'user' ? ('user_input' as const) : ('model_output' as const),
            content: [{ type: 'text' as const, text: turn.content }],
          })),
          {
            type: 'user_input' as const,
            content: [{ type: 'text' as const, text: params.prompt }],
          },
        ]
      : params.prompt;

  const interaction = await ai.interactions.create({
    model,
    input,
    system_instruction: systemInstruction,
    ...(thinking ? { generation_config: { thinking_level: thinking } } : {}),
    store: false,
  });

  const text = extractInteractionText(interaction as Parameters<typeof extractInteractionText>[0]);

  return {
    engine: 'gemini',
    model,
    text: text || 'No text output was returned by the model.',
    interactionId: interaction.id,
    timestamp: new Date().toISOString(),
    verificationNotice: VERIFICATION_NOTICE,
  };
}

export interface EcuIdentificationAnalysis {
  likelyManufacturer: string;
  likelyEcuFamily: string;
  confidenceLevel: 'high' | 'medium' | 'low' | 'insufficient-data';
  matchedIndicators: string[];
  unverifiedFields: string[];
  recommendedVerificationSteps: string[];
  programmingSafetyNotes: string[];
  summary: string;
}

export async function identifyEcuWithGemini(params: {
  hardwareNumber?: string;
  softwareNumber?: string;
  vehicleInfo?: string;
  fileSizeBytes?: number;
  asciiStrings?: string[];
  notes?: string;
  model?: string;
}): Promise<{
  engine: 'gemini';
  model: AllowedGeminiModel;
  analysis: EcuIdentificationAnalysis;
  timestamp: string;
  verificationNotice: string;
}> {
  const ai = getClient();
  const model = sanitizeModel(params.model);

  const prompt = `Analyze the following ECU identification evidence strictly without inventing missing specifications.
Hardware Number: ${params.hardwareNumber || 'Not provided'}
Software Version: ${params.softwareNumber || 'Not provided'}
Vehicle Info: ${params.vehicleInfo || 'Not provided'}
Binary File Size (bytes): ${typeof params.fileSizeBytes === 'number' ? params.fileSizeBytes : 'Not provided'}
Extracted ASCII Signatures (first 40): ${(params.asciiStrings || []).slice(0, 40).join(', ') || 'None'}
Technician Notes: ${params.notes || 'None'}

Respond with structured JSON adhering to the schema. Mark anything not explicitly provable from the inputs in unverifiedFields.`;

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    system_instruction: BASE_ENGINEERING_POLICY,
    generation_config: { thinking_level: 'medium' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          likelyManufacturer: { type: 'string' },
          likelyEcuFamily: { type: 'string' },
          confidenceLevel: {
            type: 'string',
            enum: ['high', 'medium', 'low', 'insufficient-data'],
          },
          matchedIndicators: { type: 'array', items: { type: 'string' } },
          unverifiedFields: { type: 'array', items: { type: 'string' } },
          recommendedVerificationSteps: { type: 'array', items: { type: 'string' } },
          programmingSafetyNotes: { type: 'array', items: { type: 'string' } },
          summary: { type: 'string' },
        },
        required: [
          'likelyManufacturer',
          'likelyEcuFamily',
          'confidenceLevel',
          'matchedIndicators',
          'unverifiedFields',
          'recommendedVerificationSteps',
          'programmingSafetyNotes',
          'summary',
        ],
      },
    },
  });

  const rawJson = extractInteractionText(interaction as Parameters<typeof extractInteractionText>[0]);
  const analysis = parseStructuredJson<EcuIdentificationAnalysis>(rawJson, 'ECU identification');

  return {
    engine: 'gemini',
    model,
    analysis,
    timestamp: new Date().toISOString(),
    verificationNotice: VERIFICATION_NOTICE,
  };
}

export interface DocumentAnalysisResult {
  documentTitle: string;
  ecuReferences: string[];
  keyTechnicalParameters: { name: string; value: string; unit: string; sourceExcerpt: string }[];
  safetyLimitsAndWarnings: string[];
  gapsAndUnverifiedClaims: string[];
  summary: string;
}

export async function analyzeDocumentationWithGemini(params: {
  title: string;
  textContent?: string;
  fileMimeType?: string;
  fileBase64?: string;
  focusQuestion?: string;
  model?: string;
}): Promise<{
  engine: 'gemini';
  model: AllowedGeminiModel;
  analysis: DocumentAnalysisResult;
  timestamp: string;
  verificationNotice: string;
}> {
  const ai = getClient();
  const model = sanitizeModel(params.model);

  const instruction = `Analyze the attached ECU technical documentation titled "${params.title}".
${params.focusQuestion ? `Focus question: ${params.focusQuestion}\n` : ''}Extract ONLY facts present in the source material. If parameters or limits are absent, list them under gapsAndUnverifiedClaims. Do not extrapolate missing specifications.`;

  const contentBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'document'; mime_type: string; data: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [];

  if (params.fileBase64 && params.fileMimeType) {
    const allowedDocMimes = ['application/pdf', 'text/plain', 'text/csv', 'text/markdown'];
    const allowedImgMimes = ['image/png', 'image/jpeg', 'image/webp'];
    if (allowedDocMimes.includes(params.fileMimeType)) {
      contentBlocks.push({
        type: 'document',
        mime_type: params.fileMimeType,
        data: params.fileBase64,
      });
    } else if (allowedImgMimes.includes(params.fileMimeType)) {
      contentBlocks.push({
        type: 'image',
        mime_type: params.fileMimeType,
        data: params.fileBase64,
      });
    }
  }

  const textBody = params.textContent ? `\n\nDocument Text:\n${params.textContent.slice(0, 60000)}` : '';
  contentBlocks.push({ type: 'text', text: `${instruction}${textBody}` });

  const firstBlock = contentBlocks[0];
  const interaction = await ai.interactions.create({
    model,
    input: contentBlocks.length === 1 && firstBlock.type === 'text' ? firstBlock.text : contentBlocks,
    system_instruction: BASE_ENGINEERING_POLICY,
    generation_config: { thinking_level: 'medium' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          documentTitle: { type: 'string' },
          ecuReferences: { type: 'array', items: { type: 'string' } },
          keyTechnicalParameters: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                value: { type: 'string' },
                unit: { type: 'string' },
                sourceExcerpt: { type: 'string' },
              },
              required: ['name', 'value', 'unit', 'sourceExcerpt'],
            },
          },
          safetyLimitsAndWarnings: { type: 'array', items: { type: 'string' } },
          gapsAndUnverifiedClaims: { type: 'array', items: { type: 'string' } },
          summary: { type: 'string' },
        },
        required: [
          'documentTitle',
          'ecuReferences',
          'keyTechnicalParameters',
          'safetyLimitsAndWarnings',
          'gapsAndUnverifiedClaims',
          'summary',
        ],
      },
    },
  });

  const rawJson = extractInteractionText(interaction as Parameters<typeof extractInteractionText>[0]);
  const analysis = parseStructuredJson<DocumentAnalysisResult>(rawJson, 'Documentation analysis');

  return {
    engine: 'gemini',
    model,
    analysis,
    timestamp: new Date().toISOString(),
    verificationNotice: VERIFICATION_NOTICE,
  };
}

export interface CalibrationInterpretationResult {
  mapAssessment: string;
  fuelTypeConsiderations: string;
  anomalyFindings: string[];
  validationRequirements: string[];
  riskClassification: 'low-observation' | 'requires-review' | 'high-caution';
  deltaSummary: string;
}

export async function analyzeCalibrationWithGemini(params: {
  fuelType: 'gasoline' | 'diesel';
  category: string;
  mapName: string;
  definitionStatus: 'verified' | 'partial' | 'unverified-sandbox';
  xAxisLabel: string;
  yAxisLabel: string;
  zUnit: string;
  stats: { min: number; max: number; mean: number; deltaMin?: number; deltaMax?: number; changedCells?: number; totalCells?: number };
  sampleValues?: number[][];
  consistencyFlags?: string[];
  question?: string;
  model?: string;
}): Promise<{
  engine: 'gemini';
  model: AllowedGeminiModel;
  analysis: CalibrationInterpretationResult;
  timestamp: string;
  verificationNotice: string;
}> {
  const ai = getClient();
  const model = sanitizeModel(params.model);

  const prompt = `Interpret the following calibration map telemetry strictly as an engineering review (NOT an approved tuning change):
Engine Type: ${params.fuelType.toUpperCase()}
Calibration Category: ${params.category}
Map Name: ${params.mapName}
Definition Status: ${params.definitionStatus}
Axes: X = ${params.xAxisLabel}, Y = ${params.yAxisLabel}, Z Unit = ${params.zUnit}
Summary Statistics: min=${params.stats.min}, max=${params.stats.max}, mean=${params.stats.mean}
Comparison Delta Stats: deltaMin=${params.stats.deltaMin ?? 'N/A'}, deltaMax=${params.stats.deltaMax ?? 'N/A'}, changedCells=${params.stats.changedCells ?? 0}/${params.stats.totalCells ?? 0}
Automated Consistency Flags: ${(params.consistencyFlags || []).join('; ') || 'None'}
Representative Matrix Preview: ${params.sampleValues ? JSON.stringify(params.sampleValues.slice(0, 6).map((r) => r.slice(0, 6))) : 'Not provided'}
Specific Question: ${params.question || 'Assess shape consistency, axis sanity, and verification prerequisites.'}

If definitionStatus is "unverified-sandbox" or "partial", explicitly warn that binary meaning is NOT validated for real vehicle programming.`;

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    system_instruction: BASE_ENGINEERING_POLICY,
    generation_config: { thinking_level: 'high' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          mapAssessment: { type: 'string' },
          fuelTypeConsiderations: { type: 'string' },
          anomalyFindings: { type: 'array', items: { type: 'string' } },
          validationRequirements: { type: 'array', items: { type: 'string' } },
          riskClassification: {
            type: 'string',
            enum: ['low-observation', 'requires-review', 'high-caution'],
          },
          deltaSummary: { type: 'string' },
        },
        required: [
          'mapAssessment',
          'fuelTypeConsiderations',
          'anomalyFindings',
          'validationRequirements',
          'riskClassification',
          'deltaSummary',
        ],
      },
    },
  });

  const rawJson = extractInteractionText(interaction as Parameters<typeof extractInteractionText>[0]);
  const analysis = parseStructuredJson<CalibrationInterpretationResult>(rawJson, 'Calibration interpretation');

  return {
    engine: 'gemini',
    model,
    analysis,
    timestamp: new Date().toISOString(),
    verificationNotice: VERIFICATION_NOTICE,
  };
}

export async function generateAnalysisReportWithGemini(params: {
  projectName: string;
  vehicleSummary: string;
  ecuSummary: string;
  fileHashes: string[];
  calibrationNotes: string;
  performanceSummary: string;
  model?: string;
}): Promise<GeminiReasoningResult> {
  const ai = getClient();
  const model = sanitizeModel(params.model);

  const prompt = `Generate a structured, traceable automotive ECU engineering analysis report in clean markdown with sections:
1. Executive Summary & Traceability Header
2. ECU Identification & Verification Status
3. Binary File Integrity & SHA-256 References
4. Calibration Observations & Consistency Checks
5. Performance Data Classification (explicitly separate Measured, Calculated, and Simulated values)
6. Mandatory Engineering Validation & Safety Checklist

Project: ${params.projectName}
Vehicle: ${params.vehicleSummary}
ECU: ${ecuSummaryFallback(params.ecuSummary)}
File SHA-256 Digests: ${params.fileHashes.join(', ') || 'None attached'}
Calibration Notes: ${params.calibrationNotes || 'None'}
Performance Summary: ${params.performanceSummary || 'None'}`;

  const interaction = await ai.interactions.create({
    model,
    input: prompt,
    system_instruction: BASE_ENGINEERING_POLICY,
    generation_config: { thinking_level: 'high' },
    store: false,
  });

  const text = extractInteractionText(interaction as Parameters<typeof extractInteractionText>[0]);

  return {
    engine: 'gemini',
    model,
    text: text || 'Report generation returned empty output.',
    interactionId: interaction.id,
    timestamp: new Date().toISOString(),
    verificationNotice: VERIFICATION_NOTICE,
  };
}

function ecuSummaryFallback(val: string): string {
  return val && val.trim() ? val : 'Unverified / not provided';
}
