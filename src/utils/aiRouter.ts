import type { AIEngine, AITaskType } from '../types/ecu';

export interface RouterContext {
  taskType: AITaskType;
  routingMode: 'auto' | 'gemini-only' | 'ollama-only';
  isOnline: boolean;
  geminiConfigured: boolean;
  ollamaReachable: boolean;
  allowOfflineFallback: boolean;
  requiresMultimodal?: boolean;
  requiresStructuredSchema?: boolean;
  requiresPrivateLocalOnly?: boolean;
}

export interface RouterDecision {
  allowed: boolean;
  engine?: AIEngine;
  reason: string;
  isFallback: boolean;
  blockedReason?: string;
}

const GEMINI_REQUIRED_CAPABILITIES = new Set<AITaskType>([
  'documentation_analysis',
  'calibration_interpretation',
  'report_generation',
]);

const LOCAL_PREFERRED_TASKS = new Set<AITaskType>([
  'offline_local_qa',
  'private_doc_processing',
]);

/**
 * Centralized Intelligent AI Router implementing RAMTi Blueprint routing rules:
 * 1. Advanced reasoning requests go to Gemini by default.
 * 2. Suitable offline and private local tasks route to Ollama.
 * 3. If Gemini is unavailable, allow Ollama ONLY for supported non-capability-locked tasks.
 * 4. If Ollama is unavailable, use Gemini when online and not restricted to local-only privacy.
 * 5. Never silently substitute an AI engine when the task requires a specific capability.
 */
export function decideAIRoute(ctx: RouterContext): RouterDecision {
  const needsGeminiCapability =
    Boolean(ctx.requiresMultimodal) ||
    Boolean(ctx.requiresStructuredSchema) ||
    (ctx.taskType === 'documentation_analysis' && Boolean(ctx.requiresMultimodal));

  // Hard privacy lock: never send local-only private docs to cloud
  if (ctx.requiresPrivateLocalOnly || ctx.taskType === 'private_doc_processing') {
    if (ctx.ollamaReachable) {
      return {
        allowed: true,
        engine: 'ollama',
        reason: 'Routed to local Ollama runtime to keep private document processing strictly on-device.',
        isFallback: false,
      };
    }
    return {
      allowed: false,
      isFallback: false,
      reason: 'Private local processing cannot be substituted with cloud Gemini.',
      blockedReason:
        'Local Ollama runtime is unreachable. Cloud substitution is blocked for private local-only processing.',
    };
  }

  // Explicit Ollama-only mode
  if (ctx.routingMode === 'ollama-only') {
    if (needsGeminiCapability) {
      return {
        allowed: false,
        isFallback: false,
        reason: 'This operation requires cloud multimodal or strict schema capabilities not supported by Ollama-only mode.',
        blockedReason:
          'Cannot silently substitute Ollama for a task requiring Gemini multimodal/structured capabilities. Switch routing mode to Auto or Gemini.',
      };
    }
    if (ctx.ollamaReachable) {
      return {
        allowed: true,
        engine: 'ollama',
        reason: 'Explicitly pinned to local Ollama runtime by workstation routing mode.',
        isFallback: false,
      };
    }
    return {
      allowed: false,
      isFallback: false,
      reason: 'Ollama-only mode selected, but local runtime is offline.',
      blockedReason: 'Local Ollama runtime is not reachable. Start Ollama or change routing mode.',
    };
  }

  // Explicit Gemini-only mode
  if (ctx.routingMode === 'gemini-only') {
    if (ctx.isOnline && ctx.geminiConfigured) {
      return {
        allowed: true,
        engine: 'gemini',
        reason: 'Explicitly pinned to Google Gemini by workstation routing mode.',
        isFallback: false,
      };
    }
    return {
      allowed: false,
      isFallback: false,
      reason: 'Gemini-only mode selected, but Gemini is unavailable.',
      blockedReason: !ctx.isOnline
        ? 'No internet connection available for Gemini-only mode.'
        : 'Server GEMINI_API_KEY is not configured for Gemini-only mode.',
    };
  }

  // Auto routing mode
  const geminiReady = ctx.isOnline && ctx.geminiConfigured;

  if (LOCAL_PREFERRED_TASKS.has(ctx.taskType) && !needsGeminiCapability) {
    if (ctx.ollamaReachable) {
      return {
        allowed: true,
        engine: 'ollama',
        reason: 'Offline/local-friendly task routed to local Ollama runtime.',
        isFallback: false,
      };
    }
    if (geminiReady) {
      return {
        allowed: true,
        engine: 'gemini',
        reason: 'Ollama unavailable; routed to Google Gemini with internet access.',
        isFallback: true,
      };
    }
    return {
      allowed: false,
      isFallback: false,
      reason: 'Neither local Ollama nor cloud Gemini is currently available.',
      blockedReason: 'Start local Ollama or restore network connectivity and Gemini configuration.',
    };
  }

  // Default for advanced reasoning, ECU ID, calibration interpretation, docs, reports -> Gemini
  if (geminiReady) {
    return {
      allowed: true,
      engine: 'gemini',
      reason: 'Routed to primary Google Gemini engine for advanced technical reasoning.',
      isFallback: false,
    };
  }

  // Gemini unavailable: check if safe fallback to Ollama is permitted
  if (ctx.allowOfflineFallback && ctx.ollamaReachable) {
    if (needsGeminiCapability || GEMINI_REQUIRED_CAPABILITIES.has(ctx.taskType)) {
      return {
        allowed: false,
        isFallback: false,
        reason: 'Primary Gemini capability is unavailable; refusing silent substitution.',
        blockedReason: `Task "${ctx.taskType}" requires Gemini capabilities for validated structured/multimodal output. Refusing silent fallback to Ollama.`,
      };
    }
    return {
      allowed: true,
      engine: 'ollama',
      reason: 'Google Gemini unavailable; fell back to local Ollama for supported text reasoning.',
      isFallback: true,
    };
  }

  return {
    allowed: false,
    isFallback: false,
    reason: 'Primary Gemini engine is unavailable and no eligible fallback is active.',
    blockedReason: !ctx.isOnline
      ? 'Offline mode detected and local Ollama is not reachable.'
      : 'GEMINI_API_KEY is not configured on the backend and local Ollama is unreachable.',
  };
}
