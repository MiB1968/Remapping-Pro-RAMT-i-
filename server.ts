import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  ALLOWED_GEMINI_MODELS,
  analyzeCalibrationWithGemini,
  analyzeDocumentationWithGemini,
  generateAnalysisReportWithGemini,
  identifyEcuWithGemini,
  isGeminiConfigured,
  normalizeGeminiError,
  runTechnicalReasoning,
  synthesizeVoiceSpeech,
  transcribeVoiceAudio,
} from './server/geminiService';
import {
  checkOllamaStatus,
  generateWithOllama,
} from './server/ollamaService';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '12mb' }));

  // Basic security headers (no X-Frame-Options so AI Studio preview iframe works)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health & capability endpoint (never exposes API keys)
  app.get('/api/health', async (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'RAMTi ECU Remapping Platform API',
      geminiConfigured: isGeminiConfigured(),
      availableGeminiModels: ALLOWED_GEMINI_MODELS,
      geminiCascadeChain: ALLOWED_GEMINI_MODELS,
      routingPolicy: {
        advancedReasoning: 'gemini',
        ecuIdentification: 'gemini',
        multimodalDocAnalysis: 'gemini',
        calibrationInterpretation: 'gemini',
        offlineLocalTasks: 'ollama',
      },
      timestamp: new Date().toISOString(),
    });
  });

  // Multi-turn technical reasoning & troubleshooting (with Gemini pre-model cascade)
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const { prompt, history, contextSummary, model, thinkingLevel, enableCascade } = req.body ?? {};
    if (typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'A non-empty engineering prompt is required.', code: 'INVALID_INPUT' });
      return;
    }
    if (prompt.length > 24000) {
      res.status(400).json({ error: 'Prompt exceeds maximum allowed length (24,000 characters).', code: 'INPUT_TOO_LARGE' });
      return;
    }

    const safeHistory = Array.isArray(history)
      ? history
          .filter(
            (m): m is { role: 'user' | 'assistant'; content: string } =>
              Boolean(m) && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'
          )
          .slice(-12)
          .map((m) => ({ role: m.role, content: m.content.slice(0, 8000) }))
      : [];

    try {
      const result = await runTechnicalReasoning({
        prompt: prompt.trim(),
        history: safeHistory,
        contextSummary: typeof contextSummary === 'string' ? contextSummary.slice(0, 12000) : undefined,
        model: typeof model === 'string' ? model : undefined,
        thinkingLevel: typeof thinkingLevel === 'string' ? thinkingLevel : undefined,
        enableCascade: enableCascade !== false,
      });
      res.json(result);
    } catch (error) {
      const normalized = normalizeGeminiError(error);
      res.status(normalized.status).json(normalized);
    }
  });

  // Structured ECU identification assistance
  app.post('/api/ai/identify-ecu', async (req: Request, res: Response) => {
    const { hardwareNumber, softwareNumber, vehicleInfo, fileSizeBytes, asciiStrings, notes, model } = req.body ?? {};
    if (!hardwareNumber && !softwareNumber && !(Array.isArray(asciiStrings) && asciiStrings.length > 0)) {
      res.status(400).json({
        error: 'Provide at least a hardware number, software version, or extracted ASCII signatures.',
        code: 'INVALID_INPUT',
      });
      return;
    }

    try {
      const result = await identifyEcuWithGemini({
        hardwareNumber: typeof hardwareNumber === 'string' ? hardwareNumber.slice(0, 128) : undefined,
        softwareNumber: typeof softwareNumber === 'string' ? softwareNumber.slice(0, 128) : undefined,
        vehicleInfo: typeof vehicleInfo === 'string' ? vehicleInfo.slice(0, 400) : undefined,
        fileSizeBytes: typeof fileSizeBytes === 'number' && Number.isFinite(fileSizeBytes) ? fileSizeBytes : undefined,
        asciiStrings: Array.isArray(asciiStrings)
          ? asciiStrings.filter((s): s is string => typeof s === 'string').slice(0, 60).map((s) => s.slice(0, 80))
          : undefined,
        notes: typeof notes === 'string' ? notes.slice(0, 2000) : undefined,
        model: typeof model === 'string' ? model : undefined,
      });
      res.json(result);
    } catch (error) {
      const normalized = normalizeGeminiError(error);
      res.status(normalized.status).json(normalized);
    }
  });

  // ECU technical documentation interpretation (text or PDF/image multimodal)
  app.post('/api/ai/analyze-doc', async (req: Request, res: Response) => {
    const { title, textContent, fileMimeType, fileBase64, focusQuestion, model } = req.body ?? {};
    if (typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'A document title is required.', code: 'INVALID_INPUT' });
      return;
    }
    if ((!textContent || typeof textContent !== 'string' || !textContent.trim()) && (!fileBase64 || typeof fileBase64 !== 'string')) {
      res.status(400).json({ error: 'Provide document text content or an uploaded PDF/image file.', code: 'INVALID_INPUT' });
      return;
    }

    try {
      const result = await analyzeDocumentationWithGemini({
        title: title.trim().slice(0, 200),
        textContent: typeof textContent === 'string' ? textContent.slice(0, 60000) : undefined,
        fileMimeType: typeof fileMimeType === 'string' ? fileMimeType : undefined,
        fileBase64: typeof fileBase64 === 'string' ? fileBase64 : undefined,
        focusQuestion: typeof focusQuestion === 'string' ? focusQuestion.slice(0, 2000) : undefined,
        model: typeof model === 'string' ? model : undefined,
      });
      res.json(result);
    } catch (error) {
      const normalized = normalizeGeminiError(error);
      res.status(normalized.status).json(normalized);
    }
  });

  // Calibration map & comparison interpretation
  app.post('/api/ai/analyze-calibration', async (req: Request, res: Response) => {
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
      model,
    } = req.body ?? {};

    if ((fuelType !== 'gasoline' && fuelType !== 'diesel') || typeof mapName !== 'string' || !mapName.trim()) {
      res.status(400).json({ error: 'Valid fuelType (gasoline|diesel) and mapName are required.', code: 'INVALID_INPUT' });
      return;
    }

    try {
      const result = await analyzeCalibrationWithGemini({
        fuelType,
        category: typeof category === 'string' ? category.slice(0, 120) : 'General',
        mapName: mapName.trim().slice(0, 160),
        definitionStatus:
          definitionStatus === 'verified' || definitionStatus === 'partial' || definitionStatus === 'unverified-sandbox'
            ? definitionStatus
            : 'unverified-sandbox',
        xAxisLabel: typeof xAxisLabel === 'string' ? xAxisLabel.slice(0, 80) : 'X Axis',
        yAxisLabel: typeof yAxisLabel === 'string' ? yAxisLabel.slice(0, 80) : 'Y Axis',
        zUnit: typeof zUnit === 'string' ? zUnit.slice(0, 40) : 'units',
        stats: {
          min: Number(stats?.min ?? 0),
          max: Number(stats?.max ?? 0),
          mean: Number(stats?.mean ?? 0),
          deltaMin: stats?.deltaMin !== undefined ? Number(stats.deltaMin) : undefined,
          deltaMax: stats?.deltaMax !== undefined ? Number(stats.deltaMax) : undefined,
          changedCells: stats?.changedCells !== undefined ? Number(stats.changedCells) : undefined,
          totalCells: stats?.totalCells !== undefined ? Number(stats.totalCells) : undefined,
        },
        sampleValues: Array.isArray(sampleValues) ? sampleValues.slice(0, 8) : undefined,
        consistencyFlags: Array.isArray(consistencyFlags)
          ? consistencyFlags.filter((s): s is string => typeof s === 'string').slice(0, 20)
          : undefined,
        question: typeof question === 'string' ? question.slice(0, 2000) : undefined,
        model: typeof model === 'string' ? model : undefined,
      });
      res.json(result);
    } catch (error) {
      const normalized = normalizeGeminiError(error);
      res.status(normalized.status).json(normalized);
    }
  });

  // Traceable technical analysis report generator
  app.post('/api/ai/generate-report', async (req: Request, res: Response) => {
    const { projectName, vehicleSummary, ecuSummary, fileHashes, calibrationNotes, performanceSummary, model, enableCascade } =
      req.body ?? {};
    if (typeof projectName !== 'string' || !projectName.trim()) {
      res.status(400).json({ error: 'Project name is required to generate a report.', code: 'INVALID_INPUT' });
      return;
    }

    try {
      const result = await generateAnalysisReportWithGemini({
        projectName: projectName.trim().slice(0, 160),
        vehicleSummary: typeof vehicleSummary === 'string' ? vehicleSummary.slice(0, 1000) : 'Not specified',
        ecuSummary: typeof ecuSummary === 'string' ? ecuSummary.slice(0, 1000) : 'Not specified',
        fileHashes: Array.isArray(fileHashes)
          ? fileHashes.filter((s): s is string => typeof s === 'string').slice(0, 20)
          : [],
        calibrationNotes: typeof calibrationNotes === 'string' ? calibrationNotes.slice(0, 4000) : '',
        performanceSummary: typeof performanceSummary === 'string' ? performanceSummary.slice(0, 4000) : '',
        model: typeof model === 'string' ? model : undefined,
        enableCascade: enableCascade !== false,
      });
      res.json(result);
    } catch (error) {
      const normalized = normalizeGeminiError(error);
      res.status(normalized.status).json(normalized);
    }
  });

  // Voice transcription (Gemini v1beta audio STT)
  app.post('/api/ai/voice/transcribe', async (req: Request, res: Response) => {
    const { audioBase64, mimeType } = req.body ?? {};
    if (typeof audioBase64 !== 'string' || audioBase64.length < 16) {
      res.status(400).json({ error: 'Recorded audio payload is required.', code: 'INVALID_INPUT' });
      return;
    }
    if (audioBase64.length > 10 * 1024 * 1024) {
      res.status(400).json({ error: 'Audio recording exceeds maximum allowed upload size.', code: 'INPUT_TOO_LARGE' });
      return;
    }
    try {
      const result = await transcribeVoiceAudio({
        audioBase64,
        mimeType: typeof mimeType === 'string' ? mimeType.split(';')[0].trim() : 'audio/webm',
      });
      res.json(result);
    } catch (error) {
      const normalized = normalizeGeminiError(error);
      res.status(normalized.status).json(normalized);
    }
  });

  // Voice synthesis (Gemini v1beta audio TTS returning base64 WAV)
  app.post('/api/ai/voice/speak', async (req: Request, res: Response) => {
    const { text, voice } = req.body ?? {};
    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Text is required for speech synthesis.', code: 'INVALID_INPUT' });
      return;
    }
    try {
      const result = await synthesizeVoiceSpeech({
        text: text.trim().slice(0, 2200),
        voice: typeof voice === 'string' ? voice : undefined,
      });
      res.json(result);
    } catch (error) {
      const normalized = normalizeGeminiError(error);
      res.status(normalized.status).json(normalized);
    }
  });

  // Ollama local runtime status & inference (loopback-only)
  app.post('/api/ai/ollama/status', async (req: Request, res: Response) => {
    try {
      const status = await checkOllamaStatus(typeof req.body?.endpoint === 'string' ? req.body.endpoint : undefined);
      res.json(status);
    } catch (error) {
      res.status(400).json({
        reachable: false,
        endpoint: String(req.body?.endpoint || 'http://127.0.0.1:11434'),
        models: [],
        error: error instanceof Error ? error.message : 'Invalid Ollama endpoint.',
      });
    }
  });

  app.post('/api/ai/ollama/generate', async (req: Request, res: Response) => {
    const { endpoint, model, prompt, system } = req.body ?? {};
    if (typeof prompt !== 'string' || !prompt.trim() || typeof model !== 'string' || !model.trim()) {
      res.status(400).json({ error: 'Both model and prompt are required for local Ollama inference.' });
      return;
    }
    try {
      const result = await generateWithOllama({
        endpoint: typeof endpoint === 'string' ? endpoint : undefined,
        model: model.trim(),
        prompt: prompt.trim().slice(0, 24000),
        system: typeof system === 'string' ? system.slice(0, 4000) : undefined,
      });
      res.json(result);
    } catch (error) {
      res.status(502).json({
        code: 'OLLAMA_ERROR',
        message: error instanceof Error ? error.message : 'Failed to reach local Ollama runtime.',
        actionHint: 'Verify Ollama is running locally (ollama serve) and the selected model is pulled.',
      });
    }
  });

  if (!isProduction) {
    process.env.DISABLE_HMR = 'true';

    // Serve a WebSocket-free /@vite/client shim when HMR is disabled so proxied environments
    // without an exposed HMR WebSocket port never throw "WebSocket closed without opened."
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.type('application/javascript').send(`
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

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get(/^(?!\/api\/).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RAMTi ECU Remapping Platform server running on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
