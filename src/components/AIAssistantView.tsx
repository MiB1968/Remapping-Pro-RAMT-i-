import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  FileText,
  FileUp,
  Loader2,
  Send,
  Trash2,
} from 'lucide-react';
import type {
  AIMessage,
  AITaskType,
  AppSettings,
  BinaryFileRecord,
  TechnicalReport,
  VehicleEcuRecord,
} from '../types/ecu';
import { decideAIRoute } from '../utils/aiRouter';
import { buildGeminiCascadeChain, formatFailoverTrailSummary } from '../utils/aiCascade';
import {
  type BackendHealthStatus,
  type OllamaStatus,
  requestDocumentAnalysisAI,
  requestReportGenerationAI,
  sendCascadeChatRequest,
} from '../services/aiService';

interface AIAssistantViewProps {
  messages: AIMessage[];
  onAddMessage: (msg: AIMessage) => Promise<void>;
  onClearMessages: () => Promise<void>;
  onSaveReport: (report: TechnicalReport) => Promise<void>;
  onLogAction: (action: string, detail: string, engine?: 'gemini' | 'ollama') => void;
  settings: AppSettings;
  backendHealth: BackendHealthStatus | null;
  ollamaStatus: OllamaStatus | null;
  isOnline: boolean;
  activeEcu: VehicleEcuRecord | null;
  files: BinaryFileRecord[];
}

type AssistantTab = 'chat' | 'doc-analysis' | 'report';

export const AIAssistantView: React.FC<AIAssistantViewProps> = ({
  messages,
  onAddMessage,
  onClearMessages,
  onSaveReport,
  onLogAction,
  settings,
  backendHealth,
  ollamaStatus,
  isOnline,
  activeEcu,
  files,
}) => {
  const [tab, setTab] = useState<AssistantTab>('chat');
  const [taskType, setTaskType] = useState<AITaskType>('advanced_reasoning');
  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const [thinkingLevel, setThinkingLevel] = useState(settings.defaultThinkingLevel);

  // Doc analysis state
  const [docTitle, setDocTitle] = useState('');
  const [docText, setDocText] = useState('');
  const [docQuestion, setDocQuestion] = useState('');
  const [docBase64, setDocBase64] = useState<string | undefined>(undefined);
  const [docMime, setDocMime] = useState<string | undefined>(undefined);
  const [docFileName, setDocFileName] = useState<string>('');
  const [docBusy, setDocBusy] = useState(false);
  const [docError, setDocError] = useState<{ message: string; actionHint?: string } | null>(null);
  const [docResult, setDocResult] = useState<{
    model: string;
    verificationNotice: string;
    analysis: {
      documentTitle: string;
      ecuReferences: string[];
      keyTechnicalParameters: { name: string; value: string; unit: string; sourceExcerpt: string }[];
      safetyLimitsAndWarnings: string[];
      gapsAndUnverifiedClaims: string[];
      summary: string;
    };
  } | null>(null);

  // Report generation state
  const [projectName, setProjectName] = useState(
    activeEcu ? `${activeEcu.brand} ${activeEcu.model} Engineering Review` : 'RAMTi ECU Engineering Report'
  );
  const [calNotes, setCalNotes] = useState('');
  const [perfNotes, setPerfNotes] = useState('All baseline vs comparison curves currently tagged as SIMULATED reference profiles.');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [latestReport, setLatestReport] = useState<TechnicalReport | null>(null);

  const routePreview = useMemo(
    () =>
      decideAIRoute({
        taskType,
        routingMode: settings.routingMode,
        isOnline,
        geminiConfigured: Boolean(backendHealth?.geminiConfigured),
        ollamaReachable: Boolean(ollamaStatus?.reachable),
        allowOfflineFallback: settings.allowOfflineFallback,
        requiresPrivateLocalOnly: taskType === 'private_doc_processing',
      }),
    [taskType, settings, isOnline, backendHealth, ollamaStatus]
  );

  const contextSummary = useMemo(() => {
    const parts: string[] = [];
    if (activeEcu) {
      parts.push(
        `Active ECU: ${activeEcu.brand} ${activeEcu.model} (${activeEcu.productionYear}) ${activeEcu.engineCode} · ${activeEcu.ecuManufacturer} ${activeEcu.ecuFamily} · Protocol: ${activeEcu.protocol}`
      );
    }
    if (files.length > 0) {
      parts.push(`Loaded Files: ${files.map((f) => `${f.fileName} (${f.role}, ${f.sizeBytes}B, sha256:${f.sha256.slice(0, 12)})`).join('; ')}`);
    }
    return parts.join('\n');
  }, [activeEcu, files]);

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || sending) return;

    const userMsg: AIMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      taskType,
      timestamp: new Date().toISOString(),
    };
    await onAddMessage(userMsg);
    setPrompt('');

    if (!routePreview.allowed || !routePreview.engine) {
      await onAddMessage({
        id: `msg-e-${Date.now()}`,
        role: 'error',
        content: routePreview.blockedReason || routePreview.reason,
        taskType,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    setSending(true);
    try {
      const history = messages
        .filter((m): m is AIMessage & { role: 'user' | 'assistant' } => m.role === 'user' || m.role === 'assistant')
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await sendCascadeChatRequest({
        prompt: trimmed,
        history,
        taskType,
        contextSummary: contextSummary || undefined,
        settings,
        isOnline,
        geminiConfigured: Boolean(backendHealth?.geminiConfigured),
        ollamaStatus,
        thinkingLevel,
      });

      await onAddMessage({
        id: `msg-a-${Date.now()}`,
        role: 'assistant',
        content: res.text,
        engineUsed: res.engine,
        modelUsed: res.model,
        taskType,
        timestamp: res.timestamp,
        verificationNotice: res.verificationNotice,
        failoverTrail: res.failoverTrail,
      });

      onLogAction(
        'AI Reasoning Query',
        `Engine: ${res.engine} (${res.model}) · Task: ${taskType}${
          res.failoverTrail.length > 1 ? ` · Trail: ${formatFailoverTrailSummary(res.failoverTrail)}` : ''
        }`,
        res.engine
      );
    } catch (err) {
      const apiErr = err as { message?: string; actionHint?: string; failoverTrail?: AIMessage['failoverTrail'] };
      await onAddMessage({
        id: `msg-e-${Date.now()}`,
        role: 'error',
        content: `${apiErr?.message || 'AI request failed.'}${apiErr?.actionHint ? ` — ${apiErr.actionHint}` : ''}`,
        taskType,
        failoverTrail: apiErr?.failoverTrail,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setSending(false);
    }
  };

  const handleDocUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocError(null);
    setDocFileName(file.name);
    if (!docTitle) setDocTitle(file.name.replace(/\.[^.]+$/, ''));

    const isText = file.type.startsWith('text/') || /\.(txt|md|csv)$/i.test(file.name);
    if (isText) {
      const reader = new FileReader();
      reader.onload = () => {
        setDocText(String(reader.result || ''));
        setDocBase64(undefined);
        setDocMime(undefined);
      };
      reader.onerror = () => {
        setDocError({ message: `Unable to read text document "${file.name}".` });
      };
      reader.readAsText(file);
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const base64 = res.includes(',') ? res.split(',')[1] : res;
        setDocBase64(base64);
        setDocMime(file.type || 'application/pdf');
      };
      reader.onerror = () => {
        setDocError({ message: `Unable to read binary document "${file.name}".` });
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const handleAnalyzeDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setDocError(null);
    setDocResult(null);

    if (!docTitle.trim() || (!docText.trim() && !docBase64)) {
      setDocError({ message: 'Enter a document title and paste text or upload a PDF/image/text document.' });
      return;
    }

    setDocBusy(true);
    try {
      const response = await requestDocumentAnalysisAI({
        title: docTitle.trim(),
        textContent: docText.trim() || undefined,
        fileMimeType: docMime,
        fileBase64: docBase64,
        focusQuestion: docQuestion.trim() || undefined,
        model: settings.preferredGeminiModel,
      });
      setDocResult(response);
      onLogAction('ECU Documentation Analysis', `Analyzed "${docTitle.trim()}" via Gemini (${response.model})`, 'gemini');
    } catch (err) {
      const apiErr = err as { message?: string; actionHint?: string };
      setDocError({
        message: apiErr?.message || 'Document analysis request failed.',
        actionHint: apiErr?.actionHint,
      });
    } finally {
      setDocBusy(false);
    }
  };

  const handleGenerateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setReportError(null);
    setReportBusy(true);
    try {
      const res = await requestReportGenerationAI({
        projectName: projectName.trim() || 'RAMTi ECU Engineering Report',
        vehicleSummary: activeEcu
          ? `${activeEcu.brand} ${activeEcu.model} (${activeEcu.productionYear}) · ${activeEcu.engineCode} (${activeEcu.fuelType})`
          : 'Not specified',
        ecuSummary: activeEcu
          ? `${activeEcu.ecuManufacturer} ${activeEcu.ecuFamily} · Protocol: ${activeEcu.protocol} · Ref: ${activeEcu.sourceReference}`
          : 'Not specified',
        fileHashes: files.map((f) => `${f.fileName}: ${f.sha256}`),
        calibrationNotes: calNotes,
        performanceSummary: perfNotes,
        model: settings.preferredGeminiModel,
      });

      const report: TechnicalReport = {
        id: `rep-${Date.now()}`,
        title: projectName.trim() || 'RAMTi ECU Engineering Report',
        createdAt: res.timestamp,
        engineUsed: res.engine,
        modelUsed: res.model,
        projectName: projectName.trim(),
        fileHashes: files.map((f) => f.sha256),
        contentMarkdown: res.text,
        verificationStatus: 'draft-requires-review',
      };
      await onSaveReport(report);
      setLatestReport(report);
      onLogAction('Generated Technical Report', `${report.title} via Gemini (${res.model})`, 'gemini');
    } catch (err) {
      const apiErr = err as { message?: string };
      setReportError(apiErr?.message || 'Report generation failed.');
    } finally {
      setReportBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-3.5">
        <div>
          <div className="text-[11px] font-mono text-[#7C8A9F]">
            ANALYSIS &amp; AI <span className="text-white/20 mx-1">/</span> INTELLIGENT ROUTER
          </div>
          <h1 className="mt-1 font-display text-xl lg:text-2xl font-bold text-white">
            AI Assistant &amp; Intelligent Router
          </h1>
          <p className="mt-1 text-xs text-[#98A4B8]">
            Google Gemini handles primary advanced reasoning, multimodal documentation, and structured calibration reviews. Ollama handles local offline/private tasks.
          </p>
        </div>

        <div className="instrument-well flex items-center gap-1 p-1">
          {([
            ['chat', 'Technical Reasoning'],
            ['doc-analysis', 'Doc Analysis'],
            ['report', 'Report Generator'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-[2px] px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === key ? 'bg-[#C83333] text-white' : 'text-[#98A4B8] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Live Routing Policy Summary */}
      <div className="instrument-panel flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#98A4B8]">
          <span>
            Mode: <strong className="font-mono text-[#E8EDF4] capitalize">{settings.routingMode}</strong>
          </span>
          <span className="text-white/20">·</span>
          <span>
            Active Route:{' '}
            <strong className={routePreview.allowed ? 'font-mono text-[#E8EDF4]' : 'font-mono text-amber-300'}>
              {routePreview.allowed
                ? routePreview.engine === 'gemini'
                  ? `Google Gemini (${buildGeminiCascadeChain(
                      settings.preferredGeminiModel,
                      settings.enableGeminiCascade !== false
                    ).join(' -> ')} -> Ollama)`
                  : `Ollama Local (${settings.ollamaModel})`
                : 'Blocked (no silent substitution)'}
            </strong>
          </span>
          <span className="text-white/20">·</span>
          <span>{routePreview.reason}</span>
        </div>

        {tab === 'chat' && messages.length > 0 && (
          <button
            type="button"
            onClick={onClearMessages}
            className="inline-flex items-center gap-1 text-[#647185] hover:text-red-400 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Clear Thread
          </button>
        )}
      </div>

      {tab === 'chat' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Select AI Task Type"
              value={taskType}
              onChange={(e) => setTaskType(e.target.value as AITaskType)}
              className="instrument-well px-3 py-1.5 text-xs text-[#E8EDF4] focus:border-[#C83333] focus:outline-none"
            >
              <option value="advanced_reasoning">Advanced Technical Reasoning (Gemini default)</option>
              <option value="ecu_identification">ECU Identification Assistance (Gemini)</option>
              <option value="offline_local_qa">Offline / Local Engineering Q&A (Ollama preferred)</option>
              <option value="private_doc_processing">Private Local-Only Processing (Ollama strictly)</option>
            </select>

            <select
              aria-label="Gemini Reasoning Depth"
              value={thinkingLevel}
              onChange={(e) => setThinkingLevel(e.target.value as AppSettings['defaultThinkingLevel'])}
              className="instrument-well px-3 py-1.5 text-xs text-[#E8EDF4] focus:border-[#C83333] focus:outline-none"
            >
              <option value="low">Depth: Low (fast)</option>
              <option value="medium">Depth: Medium (balanced)</option>
              <option value="high">Depth: High (deep reasoning)</option>
            </select>
          </div>

          <div className="instrument-panel min-h-[340px] max-h-[500px] overflow-y-auto space-y-4 p-5">
            {messages.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm font-medium text-[#E8EDF4]">Ask an Automotive ECU Engineering Question</p>
                <p className="mt-1.5 text-xs text-[#98A4B8] max-w-lg mx-auto">
                  Examples: Bosch EDC17C46 TriCore boot reading safety, gasoline torque-model vs load-based ignition strategies, or common-rail diesel boost/smoke-limiter relationships.
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-[2px] p-4 text-sm ${
                    msg.role === 'user'
                      ? 'ml-auto max-w-[85%] bg-[#18202C] text-[#E8EDF4] border border-white/10'
                      : msg.role === 'error'
                      ? 'max-w-[92%] bg-[#1B1113] text-red-200 border border-[#C83333]/45'
                      : 'max-w-[92%] bg-[#080B0F] text-[#E8EDF4] border border-white/10'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-[11px] text-[#98A4B8]">
                    <span className="font-mono font-semibold">
                      {msg.role === 'user'
                        ? 'ENGINEER'
                        : msg.role === 'error'
                        ? 'ROUTING / API NOTICE'
                        : msg.engineUsed === 'gemini'
                        ? `Google Gemini · ${msg.modelUsed}`
                        : `Ollama Local AI · ${msg.modelUsed}`}
                    </span>
                    <span className="font-mono tabular-nums text-[#647185]">
                      {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div className="whitespace-pre-wrap leading-relaxed text-[13px]">{msg.content}</div>
                  {msg.failoverTrail && msg.failoverTrail.length > 1 && (
                    <p className="mt-2 pt-2 border-t border-white/8 text-[11px] font-mono text-amber-300">
                      Cascade Trail: {formatFailoverTrailSummary(msg.failoverTrail)}
                    </p>
                  )}
                  {msg.verificationNotice && (
                    <p className="mt-3 pt-2 border-t border-white/8 text-[11px] font-mono text-[#647185]">
                      {msg.verificationNotice}
                    </p>
                  )}
                </div>
              ))
            )}
            {sending && (
              <div className="flex items-center gap-2 text-xs text-[#98A4B8]">
                <Loader2 className="w-4 h-4 animate-spin text-[#C83333]" />
                Processing request through {routePreview.engine === 'ollama' ? 'local Ollama' : 'Google Gemini backend'}...
              </div>
            )}
          </div>

          <form onSubmit={handleSendChat} className="flex gap-2">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Enter technical question, troubleshooting symptom, or calibration query..."
              className="instrument-well flex-1 px-4 py-2.5 text-sm text-[#E8EDF4] placeholder:text-[#647185] focus:border-[#C83333] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !prompt.trim()}
              className="instrument-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              Send
            </button>
          </form>
        </div>
      )}

      {tab === 'doc-analysis' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleAnalyzeDoc} className="lg:col-span-5 instrument-panel space-y-4 p-5">
            <div>
              <label htmlFor="doc-title" className="block text-[11px] font-mono uppercase text-[#98A4B8]">
                Document Title
              </label>
              <input
                id="doc-title"
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="e.g. Bosch EDC17C46 Pinout / Datasheet Excerpt"
                className="instrument-well mt-1.5 w-full px-3 py-2 text-xs text-[#E8EDF4]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="instrument-well inline-flex w-full cursor-pointer items-center justify-center gap-2 border border-dashed border-white/20 px-4 py-3 text-xs font-medium text-[#E8EDF4] hover:border-[#C83333]/60 transition-colors">
                <FileUp className="w-4 h-4 text-[#C83333]" aria-hidden="true" />
                {docFileName ? `Attached: ${docFileName}` : 'Upload PDF, Image, TXT, MD, or CSV'}
                <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv" onChange={handleDocUpload} className="hidden" />
              </label>
              {docFileName && (
                <button
                  type="button"
                  onClick={() => {
                    setDocFileName('');
                    setDocBase64(undefined);
                    setDocMime(undefined);
                  }}
                  className="text-[11px] font-mono text-[#98A4B8] hover:text-white underline"
                >
                  Clear attachment
                </button>
              )}
            </div>

            <div>
              <label htmlFor="doc-text" className="block text-[11px] font-mono uppercase text-[#98A4B8]">
                Or Paste Technical Excerpt
              </label>
              <textarea
                id="doc-text"
                rows={6}
                value={docText}
                onChange={(e) => setDocText(e.target.value)}
                placeholder="Paste verified specification text, diagnostic bulletins, or parameter notes..."
                className="instrument-well mt-1.5 w-full px-3 py-2 text-xs font-mono text-[#E8EDF4]"
              />
            </div>

            <div>
              <label htmlFor="doc-focus" className="block text-[11px] font-mono uppercase text-[#98A4B8]">
                Focus Question (Optional)
              </label>
              <input
                id="doc-focus"
                type="text"
                value={docQuestion}
                onChange={(e) => setDocQuestion(e.target.value)}
                placeholder="e.g. Extract max rail pressure and voltage thresholds"
                className="instrument-well mt-1.5 w-full px-3 py-2 text-xs text-[#E8EDF4]"
              />
            </div>

            <button
              type="submit"
              disabled={docBusy}
              className="instrument-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-60"
            >
              {docBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              {docBusy ? 'Analyzing Document...' : 'Analyze Documentation with Gemini'}
            </button>
          </form>

          <div className="lg:col-span-7">
            {docError && (
              <div className="rounded-[2px] border border-[#C83333]/50 bg-[#1B1113] p-4 text-xs text-red-200 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">{docError.message}</p>
                  {docError.actionHint && <p className="mt-1 text-[#98A4B8]">{docError.actionHint}</p>}
                </div>
              </div>
            )}

            {!docResult && !docError && (
              <div className="instrument-panel flex min-h-[340px] flex-col items-center justify-center p-8 text-center">
                <FileText className="w-8 h-8 text-[#647185]" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-[#E8EDF4]">Traceable Document Extraction</p>
                <p className="mt-1.5 max-w-md text-xs text-[#98A4B8]">
                  Extracts verifiable ECU references, numeric parameters with units and excerpts, safety warnings, and explicit missing-data gaps without inventing specs.
                </p>
              </div>
            )}

            {docResult && (
              <div className="instrument-panel space-y-4 p-6 text-xs">
                <div className="border-b border-white/10 pb-3">
                  <h2 className="font-display text-base font-bold text-white">{docResult.analysis.documentTitle}</h2>
                  <p className="mt-1 font-mono text-[#98A4B8]">Extracted by Google Gemini ({docResult.model})</p>
                </div>
                <p className="text-sm leading-relaxed text-[#E8EDF4]">{docResult.analysis.summary}</p>
                {docResult.analysis.keyTechnicalParameters.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="border-b border-white/10 text-[#98A4B8]">
                        <tr>
                          <th className="py-2 pr-3">Parameter</th>
                          <th className="py-2 pr-3">Value</th>
                          <th className="py-2 pr-3">Source Excerpt</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/8">
                        {docResult.analysis.keyTechnicalParameters.map((p, i) => (
                          <tr key={i}>
                            <td className="py-2 pr-3 text-[#E8EDF4] font-medium">{p.name}</td>
                            <td className="py-2 pr-3 font-mono tabular-nums text-[#E8EDF4]">{p.value} {p.unit}</td>
                            <td className="py-2 pr-3 text-[#98A4B8]">{p.sourceExcerpt}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  <div>
                    <h3 className="font-mono uppercase text-[11px] text-red-400">Safety Limits &amp; Warnings</h3>
                    <ul className="mt-1.5 space-y-1 text-[#E8EDF4] list-disc list-inside">
                      {docResult.analysis.safetyLimitsAndWarnings.map((w, i) => <li key={i}>{w}</li>)}
                    </ul>
                  </div>
                  <div>
                    <h3 className="font-mono uppercase text-[11px] text-amber-300">Gaps &amp; Unverified Claims</h3>
                    <ul className="mt-1.5 space-y-1 text-[#E8EDF4] list-disc list-inside">
                      {docResult.analysis.gapsAndUnverifiedClaims.map((g, i) => <li key={i}>{g}</li>)}
                    </ul>
                  </div>
                </div>
                <p className="text-[11px] font-mono text-[#647185] border-t border-white/8 pt-3">{docResult.verificationNotice}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'report' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleGenerateReport} className="lg:col-span-5 instrument-panel space-y-4 p-5">
            <div>
              <label htmlFor="rep-name" className="block text-[11px] font-mono uppercase text-[#98A4B8]">
                Project / Report Title
              </label>
              <input
                id="rep-name"
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                className="instrument-well mt-1.5 w-full px-3 py-2 text-xs text-[#E8EDF4]"
              />
            </div>
            <div>
              <label htmlFor="rep-cal" className="block text-[11px] font-mono uppercase text-[#98A4B8]">
                Calibration Observations
              </label>
              <textarea
                id="rep-cal"
                rows={4}
                value={calNotes}
                onChange={(e) => setCalNotes(e.target.value)}
                placeholder="Notes on inspected maps, axes, delta limits, or unverified regions..."
                className="instrument-well mt-1.5 w-full px-3 py-2 text-xs text-[#E8EDF4]"
              />
            </div>
            <div>
              <label htmlFor="rep-perf" className="block text-[11px] font-mono uppercase text-[#98A4B8]">
                Performance Data Classification Notes
              </label>
              <textarea
                id="rep-perf"
                rows={3}
                value={perfNotes}
                onChange={(e) => setPerfNotes(e.target.value)}
                className="instrument-well mt-1.5 w-full px-3 py-2 text-xs text-[#E8EDF4]"
              />
            </div>
            <button
              type="submit"
              disabled={reportBusy}
              className="instrument-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-60"
            >
              {reportBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              {reportBusy ? 'Generating Report...' : 'Generate Traceable Report'}
            </button>
            {reportError && <p className="text-xs text-red-400">{reportError}</p>}
          </form>

          <div className="lg:col-span-7 instrument-panel p-6">
            {latestReport ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-white">{latestReport.title}</h2>
                    <p className="text-xs font-mono text-[#98A4B8]">
                      Google Gemini ({latestReport.modelUsed}) · Saved to Local IndexedDB
                    </p>
                  </div>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#E8EDF4]">
                  {latestReport.contentMarkdown}
                </pre>
              </div>
            ) : (
              <div className="flex min-h-[280px] flex-col items-center justify-center text-center">
                <FileText className="w-8 h-8 text-[#647185]" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-[#E8EDF4]">Engineering Report Builder</p>
                <p className="mt-1.5 max-w-md text-xs text-[#98A4B8]">
                  Generates a structured technical report including active ECU verification status, SHA-256 digests, and strict Measured vs Calculated vs Simulated labeling.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
