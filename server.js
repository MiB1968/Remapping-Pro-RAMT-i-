// server.ts
import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";

// server/geminiService.ts
import { GoogleGenAI } from "@google/genai";

// src/utils/aiCascade.ts
var STANDARD_GEMINI_CASCADE = [
  "gemini-helium",
  "gemini-4-hydrogen",
  "gemini-3.5-flash-lite"
];
function buildGeminiCascadeChain(preferredModel, enableCascade = true) {
  const validPreferred = STANDARD_GEMINI_CASCADE.includes(preferredModel || "") ? preferredModel : STANDARD_GEMINI_CASCADE[0];
  if (!enableCascade) {
    return [validPreferred];
  }
  return [
    validPreferred,
    ...STANDARD_GEMINI_CASCADE.filter((m) => m !== validPreferred)
  ];
}
function isRetryableGeminiModelError(err) {
  const raw = err;
  const status = raw?.status ?? raw?.statusCode;
  const code = String(raw?.code || "").toUpperCase();
  const msg = String(raw?.message || err || "Unknown Gemini error");
  if (code === "GEMINI_KEY_MISSING" || code === "API_KEY_INVALID" || code === "PERMISSION_DENIED" || code === "INVALID_INPUT" || code === "INPUT_TOO_LARGE" || status === 401 || status === 403 || msg.includes("API_KEY_INVALID") || msg.includes("API key not valid") || msg.includes("GEMINI_API_KEY is not configured")) {
    return { retryable: false, kind: "fatal", reason: msg };
  }
  if (status === 429 || code === "RESOURCE_EXHAUSTED" || /resource_exhausted|quota|rate.?limit|token.?limit|tokens exhausted|too many requests|exhausted/i.test(msg)) {
    return {
      retryable: true,
      kind: "exhausted",
      reason: "Token/quota limit reached (429 RESOURCE_EXHAUSTED)"
    };
  }
  if (status === 404 || status === 503 || status === 504 || status === 502 || code === "MODEL_NOT_FOUND" || /not_found|not found|unavailable|overloaded|deadline|timeout|service_unavailable/i.test(msg)) {
    return {
      retryable: true,
      kind: "unavailable",
      reason: status ? `Upstream unavailable (HTTP ${status})` : msg.slice(0, 120)
    };
  }
  return { retryable: false, kind: "fatal", reason: msg };
}

// server/geminiService.ts
var ALLOWED_GEMINI_MODELS = STANDARD_GEMINI_CASCADE;
var DEFAULT_MODEL = "gemini-helium";
var BASE_ENGINEERING_POLICY = `You are the RAMTi ECU Remapping Platform Technical Intelligence Engine.
Strict automotive engineering standards:
1. Only state verifiable technical facts from traceable automotive engineering principles or user-supplied documentation.
2. Never invent missing ECU hardware numbers, software versions, map addresses, scaling factors, offsets, or torque limits.
3. Explicitly treat unknown binary regions as UNKNOWN and state that validated definition files (e.g., OEM DAMOS/A2L/KP verified against software ID) are required before modifying any byte.
4. Distinguish clearly between:
   - Measured values (physical dyno/sensor/ECU log data)
   - Calculated estimates (derived mathematically from known formulas)
   - Simulated/theoretical values (conceptual engineering models)
5. Treat every AI-generated calibration interpretation or troubleshooting step as an engineering suggestion requiring independent validation, bench verification, and proper safety checks \u2014 NEVER as an automatically approved flashing instruction.
6. Never recommend flashing with generic OBD-II adapters; require exact device/ECU family/protocol verification.
7. Maintain concise, structured, engineering-grade formatting.`;
var cachedClientKey = null;
var cachedAiClient = null;
var cachedAudioClientKey = null;
var cachedAudioAiClient = null;
function getClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    const err = new Error("GEMINI_API_KEY is not configured on the backend server.");
    err.status = 503;
    err.code = "GEMINI_KEY_MISSING";
    throw err;
  }
  if (!cachedAiClient || cachedClientKey !== apiKey) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } }
    });
    cachedClientKey = apiKey;
  }
  return cachedAiClient;
}
function getAudioClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    const err = new Error("GEMINI_API_KEY is not configured on the backend server.");
    err.status = 503;
    err.code = "GEMINI_KEY_MISSING";
    throw err;
  }
  if (!cachedAudioAiClient || cachedAudioClientKey !== apiKey) {
    cachedAudioAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: { headers: { "User-Agent": "aistudio-build" } }
    });
    cachedAudioClientKey = apiKey;
  }
  return cachedAudioAiClient;
}
function isGeminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}
function sanitizeThinkingLevel(level, model = DEFAULT_MODEL) {
  if (model === "gemini-3.5-flash-lite") {
    if (level === "minimal" || level === "low" || level === "medium") return level;
    return void 0;
  }
  if (level === "minimal" || level === "low" || level === "medium" || level === "high") {
    return level;
  }
  return void 0;
}
function normalizeGeminiError(error) {
  const raw = error;
  const msg = raw?.message || String(error || "Unknown Gemini API error");
  const code = raw?.code || "";
  if (code === "ALL_GEMINI_MODELS_EXHAUSTED" || raw?.allGeminiExhausted) {
    return {
      status: 429,
      code: "ALL_GEMINI_MODELS_EXHAUSTED",
      message: msg,
      actionHint: "All standard Gemini pre-models exhausted token/quota limits. Proceeding to local Ollama runtime if available.",
      allGeminiExhausted: true,
      failoverTrail: raw?.failoverTrail
    };
  }
  if (code === "GEMINI_KEY_MISSING" || msg.includes("GEMINI_API_KEY is not configured")) {
    return {
      status: 503,
      code: "GEMINI_KEY_MISSING",
      message: "Google Gemini API key is not set on the server environment.",
      actionHint: "Configure GEMINI_API_KEY in Settings > Secrets, or switch routing to your local Ollama runtime.",
      failoverTrail: raw?.failoverTrail
    };
  }
  if (msg.includes("API_KEY_INVALID") || msg.includes("API key not valid") || raw?.status === 400 && msg.toLowerCase().includes("key")) {
    return {
      status: 400,
      code: "API_KEY_INVALID",
      message: "The configured Gemini API key was rejected by Google AI.",
      actionHint: "Check or replace the API key in the Settings > Secrets panel.",
      failoverTrail: raw?.failoverTrail
    };
  }
  if (raw?.status === 403 || msg.includes("PERMISSION_DENIED")) {
    return {
      status: 403,
      code: "PERMISSION_DENIED",
      message: "Gemini API access was denied for the active key or project.",
      actionHint: "Verify key permissions in the Settings > Secrets panel.",
      failoverTrail: raw?.failoverTrail
    };
  }
  if (raw?.status === 429 || msg.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      code: "RESOURCE_EXHAUSTED",
      message: "Gemini API rate limit or quota exceeded.",
      actionHint: "Wait briefly and retry, allow cascade failover to Ollama, or upgrade quota.",
      failoverTrail: raw?.failoverTrail
    };
  }
  if (raw?.status === 404 || msg.includes("NOT_FOUND")) {
    return {
      status: 404,
      code: "MODEL_NOT_FOUND",
      message: `Requested Gemini model was not found: ${msg}`,
      actionHint: "Use standard cascade models (gemini-helium, gemini-4-hydrogen, gemini-3.5-flash-lite).",
      failoverTrail: raw?.failoverTrail
    };
  }
  return {
    status: typeof raw?.status === "number" && raw.status >= 400 ? raw.status : 502,
    code: "GEMINI_UPSTREAM_ERROR",
    message: msg,
    actionHint: "Retry the request or route offline-compatible tasks to local Ollama.",
    failoverTrail: raw?.failoverTrail
  };
}
var VERIFICATION_NOTICE = "AI-generated engineering analysis is a suggestion requiring independent validation against verified OEM documentation before any ECU modification.";
function extractInteractionText(interaction) {
  const direct = interaction.output_text?.trim();
  if (direct) return direct;
  if (Array.isArray(interaction.steps)) {
    const chunks = [];
    for (const step of interaction.steps) {
      if (step?.type === "model_output" && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part?.type === "text" && typeof part.text === "string" && part.text.trim()) {
            chunks.push(part.text.trim());
          }
        }
      }
    }
    if (chunks.length > 0) return chunks.join("\n\n");
  }
  return "";
}
function parseStructuredJson(rawText, contextLabel) {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error(`${contextLabel} returned empty structured output from Gemini.`);
  }
  const stripped = trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(stripped);
  } catch {
    throw new Error(`${contextLabel} returned invalid JSON output from Gemini.`);
  }
}
async function withGeminiCascade(params) {
  const chain = buildGeminiCascadeChain(params.preferredModel, params.enableCascade !== false);
  const failoverTrail = [];
  for (const candidateModel of chain) {
    try {
      const result = await params.execute(candidateModel);
      failoverTrail.push({
        engine: "gemini",
        model: candidateModel,
        status: "success"
      });
      return { result, failoverTrail };
    } catch (err) {
      const classified = isRetryableGeminiModelError(err);
      if (classified.retryable) {
        failoverTrail.push({
          engine: "gemini",
          model: candidateModel,
          status: classified.kind === "exhausted" ? "exhausted" : "unavailable",
          reason: classified.reason
        });
        continue;
      }
      failoverTrail.push({
        engine: "gemini",
        model: candidateModel,
        status: "failed",
        reason: classified.reason
      });
      err.failoverTrail = failoverTrail;
      throw err;
    }
  }
  const exhaustedErr = new Error(
    `All configured Gemini pre-models (${chain.join(" -> ")}) exhausted tokens/quota or were unavailable.`
  );
  exhaustedErr.status = 429;
  exhaustedErr.code = "ALL_GEMINI_MODELS_EXHAUSTED";
  exhaustedErr.allGeminiExhausted = true;
  exhaustedErr.failoverTrail = failoverTrail;
  throw exhaustedErr;
}
async function runTechnicalReasoning(params) {
  const ai = getClient();
  const { result, failoverTrail } = await withGeminiCascade({
    preferredModel: params.model,
    enableCascade: params.enableCascade,
    execute: async (candidateModel) => {
      const thinking = sanitizeThinkingLevel(params.thinkingLevel, candidateModel);
      const systemInstruction = params.contextSummary ? `${BASE_ENGINEERING_POLICY}

Active Workstation Context:
${params.contextSummary}` : BASE_ENGINEERING_POLICY;
      const trimmedHistory = (params.history ?? []).slice(-10);
      const input = trimmedHistory.length > 0 ? [
        ...trimmedHistory.map((turn) => ({
          type: turn.role === "user" ? "user_input" : "model_output",
          content: [{ type: "text", text: turn.content }]
        })),
        {
          type: "user_input",
          content: [{ type: "text", text: params.prompt }]
        }
      ] : params.prompt;
      const interaction = await ai.interactions.create({
        model: candidateModel,
        input,
        system_instruction: systemInstruction,
        ...thinking ? { generation_config: { thinking_level: thinking } } : {},
        store: false
      });
      const text = extractInteractionText(interaction);
      return {
        engine: "gemini",
        model: candidateModel,
        text: text || "No text output was returned by the model.",
        interactionId: interaction.id,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        verificationNotice: VERIFICATION_NOTICE
      };
    }
  });
  return {
    ...result,
    failoverTrail
  };
}
async function identifyEcuWithGemini(params) {
  const ai = getClient();
  const prompt = `Analyze the following ECU identification evidence strictly without inventing missing specifications.
Hardware Number: ${params.hardwareNumber || "Not provided"}
Software Version: ${params.softwareNumber || "Not provided"}
Vehicle Info: ${params.vehicleInfo || "Not provided"}
Binary File Size (bytes): ${typeof params.fileSizeBytes === "number" ? params.fileSizeBytes : "Not provided"}
Extracted ASCII Signatures (first 40): ${(params.asciiStrings || []).slice(0, 40).join(", ") || "None"}
Technician Notes: ${params.notes || "None"}

Respond with structured JSON adhering to the schema. Mark anything not explicitly provable from the inputs in unverifiedFields.`;
  const { result, failoverTrail } = await withGeminiCascade({
    preferredModel: params.model,
    enableCascade: params.enableCascade,
    execute: async (candidateModel) => {
      const interaction = await ai.interactions.create({
        model: candidateModel,
        input: prompt,
        system_instruction: BASE_ENGINEERING_POLICY,
        generation_config: { thinking_level: "medium" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              likelyManufacturer: { type: "string" },
              likelyEcuFamily: { type: "string" },
              confidenceLevel: {
                type: "string",
                enum: ["high", "medium", "low", "insufficient-data"]
              },
              matchedIndicators: { type: "array", items: { type: "string" } },
              unverifiedFields: { type: "array", items: { type: "string" } },
              recommendedVerificationSteps: { type: "array", items: { type: "string" } },
              programmingSafetyNotes: { type: "array", items: { type: "string" } },
              summary: { type: "string" }
            },
            required: [
              "likelyManufacturer",
              "likelyEcuFamily",
              "confidenceLevel",
              "matchedIndicators",
              "unverifiedFields",
              "recommendedVerificationSteps",
              "programmingSafetyNotes",
              "summary"
            ]
          }
        }
      });
      const rawJson = extractInteractionText(interaction);
      const analysis = parseStructuredJson(rawJson, "ECU identification");
      return {
        engine: "gemini",
        model: candidateModel,
        analysis,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        verificationNotice: VERIFICATION_NOTICE
      };
    }
  });
  return { ...result, failoverTrail };
}
async function analyzeDocumentationWithGemini(params) {
  const ai = getClient();
  const instruction = `Analyze the attached ECU technical documentation titled "${params.title}".
${params.focusQuestion ? `Focus question: ${params.focusQuestion}
` : ""}Extract ONLY facts present in the source material. If parameters or limits are absent, list them under gapsAndUnverifiedClaims. Do not extrapolate missing specifications.`;
  const contentBlocks = [];
  if (params.fileBase64 && params.fileMimeType) {
    const allowedDocMimes = ["application/pdf", "text/plain", "text/csv", "text/markdown"];
    const allowedImgMimes = ["image/png", "image/jpeg", "image/webp"];
    if (allowedDocMimes.includes(params.fileMimeType)) {
      contentBlocks.push({
        type: "document",
        mime_type: params.fileMimeType,
        data: params.fileBase64
      });
    } else if (allowedImgMimes.includes(params.fileMimeType)) {
      contentBlocks.push({
        type: "image",
        mime_type: params.fileMimeType,
        data: params.fileBase64
      });
    }
  }
  const textBody = params.textContent ? `

Document Text:
${params.textContent.slice(0, 6e4)}` : "";
  contentBlocks.push({ type: "text", text: `${instruction}${textBody}` });
  const firstBlock = contentBlocks[0];
  const { result, failoverTrail } = await withGeminiCascade({
    preferredModel: params.model,
    enableCascade: params.enableCascade,
    execute: async (candidateModel) => {
      const interaction = await ai.interactions.create({
        model: candidateModel,
        input: contentBlocks.length === 1 && firstBlock.type === "text" ? firstBlock.text : contentBlocks,
        system_instruction: BASE_ENGINEERING_POLICY,
        generation_config: { thinking_level: "medium" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              documentTitle: { type: "string" },
              ecuReferences: { type: "array", items: { type: "string" } },
              keyTechnicalParameters: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    value: { type: "string" },
                    unit: { type: "string" },
                    sourceExcerpt: { type: "string" }
                  },
                  required: ["name", "value", "unit", "sourceExcerpt"]
                }
              },
              safetyLimitsAndWarnings: { type: "array", items: { type: "string" } },
              gapsAndUnverifiedClaims: { type: "array", items: { type: "string" } },
              summary: { type: "string" }
            },
            required: [
              "documentTitle",
              "ecuReferences",
              "keyTechnicalParameters",
              "safetyLimitsAndWarnings",
              "gapsAndUnverifiedClaims",
              "summary"
            ]
          }
        }
      });
      const rawJson = extractInteractionText(interaction);
      const analysis = parseStructuredJson(rawJson, "Documentation analysis");
      return {
        engine: "gemini",
        model: candidateModel,
        analysis,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        verificationNotice: VERIFICATION_NOTICE
      };
    }
  });
  return { ...result, failoverTrail };
}
async function analyzeCalibrationWithGemini(params) {
  const ai = getClient();
  const prompt = `Interpret the following calibration map telemetry strictly as an engineering review (NOT an approved tuning change):
Engine Type: ${params.fuelType.toUpperCase()}
Calibration Category: ${params.category}
Map Name: ${params.mapName}
Definition Status: ${params.definitionStatus}
Axes: X = ${params.xAxisLabel}, Y = ${params.yAxisLabel}, Z Unit = ${params.zUnit}
Summary Statistics: min=${params.stats.min}, max=${params.stats.max}, mean=${params.stats.mean}
Comparison Delta Stats: deltaMin=${params.stats.deltaMin ?? "N/A"}, deltaMax=${params.stats.deltaMax ?? "N/A"}, changedCells=${params.stats.changedCells ?? 0}/${params.stats.totalCells ?? 0}
Automated Consistency Flags: ${(params.consistencyFlags || []).join("; ") || "None"}
Representative Matrix Preview: ${params.sampleValues ? JSON.stringify(params.sampleValues.slice(0, 6).map((r) => r.slice(0, 6))) : "Not provided"}
Specific Question: ${params.question || "Assess shape consistency, axis sanity, and verification prerequisites."}

If definitionStatus is "unverified-sandbox" or "partial", explicitly warn that binary meaning is NOT validated for real vehicle programming.`;
  const { result, failoverTrail } = await withGeminiCascade({
    preferredModel: params.model,
    enableCascade: params.enableCascade,
    execute: async (candidateModel) => {
      const thinking = sanitizeThinkingLevel("high", candidateModel) || "medium";
      const interaction = await ai.interactions.create({
        model: candidateModel,
        input: prompt,
        system_instruction: BASE_ENGINEERING_POLICY,
        generation_config: { thinking_level: thinking },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              mapAssessment: { type: "string" },
              fuelTypeConsiderations: { type: "string" },
              anomalyFindings: { type: "array", items: { type: "string" } },
              validationRequirements: { type: "array", items: { type: "string" } },
              riskClassification: {
                type: "string",
                enum: ["low-observation", "requires-review", "high-caution"]
              },
              deltaSummary: { type: "string" }
            },
            required: [
              "mapAssessment",
              "fuelTypeConsiderations",
              "anomalyFindings",
              "validationRequirements",
              "riskClassification",
              "deltaSummary"
            ]
          }
        }
      });
      const rawJson = extractInteractionText(interaction);
      const analysis = parseStructuredJson(rawJson, "Calibration interpretation");
      return {
        engine: "gemini",
        model: candidateModel,
        analysis,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        verificationNotice: VERIFICATION_NOTICE
      };
    }
  });
  return { ...result, failoverTrail };
}
async function generateAnalysisReportWithGemini(params) {
  const ai = getClient();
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
File SHA-256 Digests: ${params.fileHashes.join(", ") || "None attached"}
Calibration Notes: ${params.calibrationNotes || "None"}
Performance Summary: ${params.performanceSummary || "None"}`;
  const { result, failoverTrail } = await withGeminiCascade({
    preferredModel: params.model,
    enableCascade: params.enableCascade,
    execute: async (candidateModel) => {
      const thinking = sanitizeThinkingLevel("high", candidateModel) || "medium";
      const interaction = await ai.interactions.create({
        model: candidateModel,
        input: prompt,
        system_instruction: BASE_ENGINEERING_POLICY,
        generation_config: { thinking_level: thinking },
        store: false
      });
      const text = extractInteractionText(interaction);
      return {
        engine: "gemini",
        model: candidateModel,
        text: text || "Report generation returned empty output.",
        interactionId: interaction.id,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        verificationNotice: VERIFICATION_NOTICE
      };
    }
  });
  return { ...result, failoverTrail };
}
async function transcribeVoiceAudio(params) {
  const audioAi = getAudioClient();
  const allowedMimes = ["audio/webm", "audio/mp3", "audio/mpeg", "audio/wav", "audio/ogg", "audio/mp4"];
  const cleanMime = allowedMimes.includes(params.mimeType) ? params.mimeType : "audio/webm";
  const interaction = await audioAi.interactions.create({
    model: "gemini-3.5-transcribe",
    input: [
      {
        type: "audio",
        data: params.audioBase64,
        mime_type: cleanMime
      },
      {
        type: "text",
        text: "Transcribe the spoken automotive ECU engineering or RAMTi configuration query accurately. Return only the spoken words without extra commentary."
      }
    ],
    store: false
  });
  const transcript = extractInteractionText(interaction);
  return {
    engine: "gemini",
    model: "gemini-3.5-transcribe",
    transcript: transcript.trim(),
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  };
}
var ALLOWED_VOICES = ["Kore", "Puck", "Charon", "Fenrir", "Zephyr"];
async function synthesizeVoiceSpeech(params) {
  const audioAi = getAudioClient();
  const voice = ALLOWED_VOICES.includes(params.voice) ? params.voice : "Kore";
  const interaction = await audioAi.interactions.create({
    model: "gemini-3.8-flash-lite-tts",
    input: [
      {
        type: "text",
        text: params.text.slice(0, 2200),
        annotations: [
          {
            type: "speech_metadata",
            style: "Clear, authoritative automotive systems engineer guiding a technician step-by-step"
          }
        ]
      }
    ],
    response_format: { type: "audio" },
    generation_config: {
      speech_config: [
        {
          language: "en-US",
          voice
        }
      ]
    },
    store: false
  });
  const outputAudio = interaction.output_audio;
  if (!outputAudio?.data) {
    throw new Error("Gemini TTS returned no audio waveform payload.");
  }
  return {
    engine: "gemini",
    model: "gemini-3.8-flash-lite-tts",
    voice,
    mimeType: "audio/wav",
    audioBase64: outputAudio.data,
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function ecuSummaryFallback(val) {
  return val && val.trim() ? val : "Unverified / not provided";
}

// server/ollamaService.ts
var DEFAULT_OLLAMA_ENDPOINT = "http://127.0.0.1:11434";
function validateLoopbackOllamaUrl(rawUrl) {
  const candidate = (rawUrl || DEFAULT_OLLAMA_ENDPOINT).trim().replace(/\/+$/, "");
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error("Invalid Ollama endpoint URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Ollama endpoint must use HTTP or HTTPS protocol.");
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== "localhost" && host !== "127.0.0.1" && host !== "[::1]") {
    throw new Error("Server-side Ollama proxy only permits loopback hosts (localhost or 127.0.0.1).");
  }
  return `${parsed.protocol}//${parsed.host}`;
}
async function checkOllamaStatus(rawEndpoint) {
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
        error: `Ollama responded with HTTP ${response.status}`
      };
    }
    const payload = await response.json();
    return {
      reachable: true,
      endpoint,
      models: Array.isArray(payload.models) ? payload.models : []
    };
  } catch (err) {
    return {
      reachable: false,
      endpoint,
      models: [],
      error: err instanceof Error && err.name === "AbortError" ? "Local Ollama runtime timed out (not running on this host)." : "Local Ollama runtime is not reachable from the server host. Start Ollama locally (ollama serve) or route to Gemini."
    };
  }
}
async function generateWithOllama(params) {
  const endpoint = validateLoopbackOllamaUrl(params.endpoint);
  if (!params.model || !params.model.trim()) {
    throw new Error("An installed local Ollama model name is required.");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6e4);
  try {
    const response = await fetch(`${endpoint}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model: params.model.trim(),
        prompt: params.prompt,
        system: params.system,
        stream: false
      })
    });
    clearTimeout(timer);
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Ollama returned HTTP ${response.status}: ${detail || response.statusText}`);
    }
    const data = await response.json();
    return {
      engine: "ollama",
      model: data.model || params.model.trim(),
      text: (data.response || "").trim(),
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      verificationNotice: "Local Ollama inference output is an engineering suggestion requiring independent verification against OEM documentation."
    };
  } finally {
    clearTimeout(timer);
  }
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT || 3e3);
var isProduction = process.env.NODE_ENV === "production";
async function createServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "12mb" }));
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  app.get("/api/health", async (_req, res) => {
    res.json({
      status: "ok",
      service: "RAMTi ECU Remapping Platform API",
      geminiConfigured: isGeminiConfigured(),
      availableGeminiModels: ALLOWED_GEMINI_MODELS,
      geminiCascadeChain: ALLOWED_GEMINI_MODELS,
      routingPolicy: {
        advancedReasoning: "gemini",
        ecuIdentification: "gemini",
        multimodalDocAnalysis: "gemini",
        calibrationInterpretation: "gemini",
        offlineLocalTasks: "ollama"
      },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app.post("/api/ai/chat", async (req, res) => {
    const { prompt, history, contextSummary, model, thinkingLevel, enableCascade } = req.body ?? {};
    if (typeof prompt !== "string" || !prompt.trim()) {
      res.status(400).json({ error: "A non-empty engineering prompt is required.", code: "INVALID_INPUT" });
      return;
    }
    if (prompt.length > 24e3) {
      res.status(400).json({ error: "Prompt exceeds maximum allowed length (24,000 characters).", code: "INPUT_TOO_LARGE" });
      return;
    }
    const safeHistory = Array.isArray(history) ? history.filter(
      (m) => Boolean(m) && (m.role === "user" || m.role === "assistant") && typeof m.content === "string"
    ).slice(-12).map((m) => ({ role: m.role, content: m.content.slice(0, 8e3) })) : [];
    try {
      const result = await runTechnicalReasoning({
        prompt: prompt.trim(),
        history: safeHistory,
        contextSummary: typeof contextSummary === "string" ? contextSummary.slice(0, 12e3) : void 0,
        model: typeof model === "string" ? model : void 0,
        thinkingLevel: typeof thinkingLevel === "string" ? thinkingLevel : void 0,
        enableCascade: enableCascade !== false
      });
      res.json(result);
    } catch (error) {
      const normalized = normalizeGeminiError(error);
      res.status(normalized.status).json(normalized);
    }
  });
  app.post("/api/ai/identify-ecu", async (req, res) => {
    const { hardwareNumber, softwareNumber, vehicleInfo, fileSizeBytes, asciiStrings, notes, model } = req.body ?? {};
    if (!hardwareNumber && !softwareNumber && !(Array.isArray(asciiStrings) && asciiStrings.length > 0)) {
      res.status(400).json({
        error: "Provide at least a hardware number, software version, or extracted ASCII signatures.",
        code: "INVALID_INPUT"
      });
      return;
    }
    try {
      const result = await identifyEcuWithGemini({
        hardwareNumber: typeof hardwareNumber === "string" ? hardwareNumber.slice(0, 128) : void 0,
        softwareNumber: typeof softwareNumber === "string" ? softwareNumber.slice(0, 128) : void 0,
        vehicleInfo: typeof vehicleInfo === "string" ? vehicleInfo.slice(0, 400) : void 0,
        fileSizeBytes: typeof fileSizeBytes === "number" && Number.isFinite(fileSizeBytes) ? fileSizeBytes : void 0,
        asciiStrings: Array.isArray(asciiStrings) ? asciiStrings.filter((s) => typeof s === "string").slice(0, 60).map((s) => s.slice(0, 80)) : void 0,
        notes: typeof notes === "string" ? notes.slice(0, 2e3) : void 0,
        model: typeof model === "string" ? model : void 0
      });
      res.json(result);
    } catch (error) {
      const normalized = normalizeGeminiError(error);
      res.status(normalized.status).json(normalized);
    }
  });
  app.post("/api/ai/analyze-doc", async (req, res) => {
    const { title, textContent, fileMimeType, fileBase64, focusQuestion, model } = req.body ?? {};
    if (typeof title !== "string" || !title.trim()) {
      res.status(400).json({ error: "A document title is required.", code: "INVALID_INPUT" });
      return;
    }
    if ((!textContent || typeof textContent !== "string" || !textContent.trim()) && (!fileBase64 || typeof fileBase64 !== "string")) {
      res.status(400).json({ error: "Provide document text content or an uploaded PDF/image file.", code: "INVALID_INPUT" });
      return;
    }
    try {
      const result = await analyzeDocumentationWithGemini({
        title: title.trim().slice(0, 200),
        textContent: typeof textContent === "string" ? textContent.slice(0, 6e4) : void 0,
        fileMimeType: typeof fileMimeType === "string" ? fileMimeType : void 0,
        fileBase64: typeof fileBase64 === "string" ? fileBase64 : void 0,
        focusQuestion: typeof focusQuestion === "string" ? focusQuestion.slice(0, 2e3) : void 0,
        model: typeof model === "string" ? model : void 0
      });
      res.json(result);
    } catch (error) {
      const normalized = normalizeGeminiError(error);
      res.status(normalized.status).json(normalized);
    }
  });
  app.post("/api/ai/analyze-calibration", async (req, res) => {
    const {
      fuelType,
      category,
      mapName,
      definitionStatus,
      xAxisLabel,
      yAxisLabel,
      zUnit,
      stats,
      sampleValues,
      consistencyFlags,
      question,
      model
    } = req.body ?? {};
    if (fuelType !== "gasoline" && fuelType !== "diesel" || typeof mapName !== "string" || !mapName.trim()) {
      res.status(400).json({ error: "Valid fuelType (gasoline|diesel) and mapName are required.", code: "INVALID_INPUT" });
      return;
    }
    try {
      const result = await analyzeCalibrationWithGemini({
        fuelType,
        category: typeof category === "string" ? category.slice(0, 120) : "General",
        mapName: mapName.trim().slice(0, 160),
        definitionStatus: definitionStatus === "verified" || definitionStatus === "partial" || definitionStatus === "unverified-sandbox" ? definitionStatus : "unverified-sandbox",
        xAxisLabel: typeof xAxisLabel === "string" ? xAxisLabel.slice(0, 80) : "X Axis",
        yAxisLabel: typeof yAxisLabel === "string" ? yAxisLabel.slice(0, 80) : "Y Axis",
        zUnit: typeof zUnit === "string" ? zUnit.slice(0, 40) : "units",
        stats: {
          min: Number(stats?.min ?? 0),
          max: Number(stats?.max ?? 0),
          mean: Number(stats?.mean ?? 0),
          deltaMin: stats?.deltaMin !== void 0 ? Number(stats.deltaMin) : void 0,
          deltaMax: stats?.deltaMax !== void 0 ? Number(stats.deltaMax) : void 0,
          changedCells: stats?.changedCells !== void 0 ? Number(stats.changedCells) : void 0,
          totalCells: stats?.totalCells !== void 0 ? Number(stats.totalCells) : void 0
        },
        sampleValues: Array.isArray(sampleValues) ? sampleValues.slice(0, 8) : void 0,
        consistencyFlags: Array.isArray(consistencyFlags) ? consistencyFlags.filter((s) => typeof s === "string").slice(0, 20) : void 0,
        question: typeof question === "string" ? question.slice(0, 2e3) : void 0,
        model: typeof model === "string" ? model : void 0
      });
      res.json(result);
    } catch (error) {
      const normalized = normalizeGeminiError(error);
      res.status(normalized.status).json(normalized);
    }
  });
  app.post("/api/ai/generate-report", async (req, res) => {
    const { projectName, vehicleSummary, ecuSummary, fileHashes, calibrationNotes, performanceSummary, model, enableCascade } = req.body ?? {};
    if (typeof projectName !== "string" || !projectName.trim()) {
      res.status(400).json({ error: "Project name is required to generate a report.", code: "INVALID_INPUT" });
      return;
    }
    try {
      const result = await generateAnalysisReportWithGemini({
        projectName: projectName.trim().slice(0, 160),
        vehicleSummary: typeof vehicleSummary === "string" ? vehicleSummary.slice(0, 1e3) : "Not specified",
        ecuSummary: typeof ecuSummary === "string" ? ecuSummary.slice(0, 1e3) : "Not specified",
        fileHashes: Array.isArray(fileHashes) ? fileHashes.filter((s) => typeof s === "string").slice(0, 20) : [],
        calibrationNotes: typeof calibrationNotes === "string" ? calibrationNotes.slice(0, 4e3) : "",
        performanceSummary: typeof performanceSummary === "string" ? performanceSummary.slice(0, 4e3) : "",
        model: typeof model === "string" ? model : void 0,
        enableCascade: enableCascade !== false
      });
      res.json(result);
    } catch (error) {
      const normalized = normalizeGeminiError(error);
      res.status(normalized.status).json(normalized);
    }
  });
  app.post("/api/ai/voice/transcribe", async (req, res) => {
    const { audioBase64, mimeType } = req.body ?? {};
    if (typeof audioBase64 !== "string" || audioBase64.length < 16) {
      res.status(400).json({ error: "Recorded audio payload is required.", code: "INVALID_INPUT" });
      return;
    }
    if (audioBase64.length > 10 * 1024 * 1024) {
      res.status(400).json({ error: "Audio recording exceeds maximum allowed upload size.", code: "INPUT_TOO_LARGE" });
      return;
    }
    try {
      const result = await transcribeVoiceAudio({
        audioBase64,
        mimeType: typeof mimeType === "string" ? mimeType.split(";")[0].trim() : "audio/webm"
      });
      res.json(result);
    } catch (error) {
      const normalized = normalizeGeminiError(error);
      res.status(normalized.status).json(normalized);
    }
  });
  app.post("/api/ai/voice/speak", async (req, res) => {
    const { text, voice } = req.body ?? {};
    if (typeof text !== "string" || !text.trim()) {
      res.status(400).json({ error: "Text is required for speech synthesis.", code: "INVALID_INPUT" });
      return;
    }
    try {
      const result = await synthesizeVoiceSpeech({
        text: text.trim().slice(0, 2200),
        voice: typeof voice === "string" ? voice : void 0
      });
      res.json(result);
    } catch (error) {
      const normalized = normalizeGeminiError(error);
      res.status(normalized.status).json(normalized);
    }
  });
  app.post("/api/ai/ollama/status", async (req, res) => {
    try {
      const status = await checkOllamaStatus(typeof req.body?.endpoint === "string" ? req.body.endpoint : void 0);
      res.json(status);
    } catch (error) {
      res.status(400).json({
        reachable: false,
        endpoint: String(req.body?.endpoint || "http://127.0.0.1:11434"),
        models: [],
        error: error instanceof Error ? error.message : "Invalid Ollama endpoint."
      });
    }
  });
  app.post("/api/ai/ollama/generate", async (req, res) => {
    const { endpoint, model, prompt, system } = req.body ?? {};
    if (typeof prompt !== "string" || !prompt.trim() || typeof model !== "string" || !model.trim()) {
      res.status(400).json({ error: "Both model and prompt are required for local Ollama inference." });
      return;
    }
    try {
      const result = await generateWithOllama({
        endpoint: typeof endpoint === "string" ? endpoint : void 0,
        model: model.trim(),
        prompt: prompt.trim().slice(0, 24e3),
        system: typeof system === "string" ? system.slice(0, 4e3) : void 0
      });
      res.json(result);
    } catch (error) {
      res.status(502).json({
        code: "OLLAMA_ERROR",
        message: error instanceof Error ? error.message : "Failed to reach local Ollama runtime.",
        actionHint: "Verify Ollama is running locally (ollama serve) and the selected model is pulled."
      });
    }
  });
  if (!isProduction) {
    process.env.DISABLE_HMR = "true";
    app.get("/@vite/client", (_req, res) => {
      res.type("application/javascript").send(`
const sheetsMap = new Map();
function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
class ErrorOverlay {}
export { ErrorOverlay, createHotContext, injectQuery, removeStyle, updateStyle };
`);
    });
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`RAMTi ECU Remapping Platform server running on http://localhost:${PORT}`);
  });
}
createServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
