import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Loader2,
  Mic,
  MicOff,
  Radio,
  Send,
  Square,
  Terminal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AppSettings,
  BinaryFileRecord,
  CascadeAttemptLog,
  ChecksumLogEntry,
  MapPackRecord,
  NavSection,
  SyncQueueItem,
  VehicleEcuRecord,
} from '../types/ecu';
import {
  type BackendHealthStatus,
  type OllamaStatus,
  sendCascadeChatRequest,
  synthesizeSpeechWithGemini,
  transcribeAudioWithGemini,
} from '../services/aiService';
import { buildGeminiCascadeChain, formatFailoverTrailSummary } from '../utils/aiCascade';
import {
  type GuideNavigationAction,
  buildSystemGuideContextSnapshot,
  extractGuideNavigationActions,
  stripMarkdownForSpeech,
} from '../utils/systemGuideContext';
import { InstrumentDrawer } from './InstrumentDrawer';
import { OllamaSetupGuide } from './OllamaSetupGuide';

interface VoiceGuideTurn {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  engineUsed?: 'gemini' | 'ollama';
  modelUsed?: string;
  failoverTrail?: CascadeAttemptLog[];
  navigationActions?: GuideNavigationAction[];
  speechEngineUsed?: 'gemini-tts' | 'web-speech';
  timestamp: string;
}

interface VoiceSystemGuideDockProps {
  activeSection: NavSection;
  activeEcu: VehicleEcuRecord | null;
  files: BinaryFileRecord[];
  mapPacks: MapPackRecord[];
  checksumLogs: ChecksumLogEntry[];
  syncQueue: SyncQueueItem[];
  settings: AppSettings;
  backendHealth: BackendHealthStatus | null;
  ollamaStatus: OllamaStatus | null;
  isOnline: boolean;
  isSuperAdmin: boolean;
  onNavigate: (section: NavSection) => void;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onRefreshAIStatus: () => Promise<void>;
  onLogAction: (action: string, detail: string, engine?: 'gemini' | 'ollama') => void;
}

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const QUICK_GUIDE_PROMPTS = [
  'Walk me through setting up Local Ollama step by step',
  'How do I configure Hybrid AI cascade routing in Settings?',
  'How do I inspect Map Packs and Hex Diff comparison?',
  'Explain hardware flashing safety gates and ECU ID workflow',
];

export const VoiceSystemGuideDock: React.FC<VoiceSystemGuideDockProps> = ({
  activeSection,
  activeEcu,
  files,
  mapPacks,
  checksumLogs,
  syncQueue,
  settings,
  backendHealth,
  ollamaStatus,
  isOnline,
  isSuperAdmin,
  onNavigate,
  onUpdateSettings,
  onRefreshAIStatus,
  onLogAction,
}) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'guide' | 'ollama'>('guide');
  const [turns, setTurns] = useState<VoiceGuideTurn[]>([
    {
      id: 'guide-welcome',
      role: 'assistant',
      content:
        'RAMTi System Guide ready. Ask by voice or text about any module, ECU file workflow, Map Pack / Hex Diff step, or Hybrid Gemini-to-Ollama failover setup.',
      engineUsed: backendHealth?.geminiConfigured && isOnline ? 'gemini' : 'ollama',
      modelUsed:
        backendHealth?.geminiConfigured && isOnline
          ? settings.preferredGeminiModel
          : settings.ollamaModel,
      navigationActions: [
        { section: 'settings', label: 'Open Settings' },
        { section: 'mappacks', label: 'Open Map Pack & Checksum Workbench' },
      ],
      timestamp: new Date().toISOString(),
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voicePhase, setVoicePhase] = useState<string | null>(null);
  const [speakingTurnId, setSpeakingTurnId] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  const cascadeChain = useMemo(
    () =>
      buildGeminiCascadeChain(
        settings.preferredGeminiModel,
        settings.enableGeminiCascade !== false
      ),
    [settings.preferredGeminiModel, settings.enableGeminiCascade]
  );

  const pendingSyncCount = useMemo(
    () => syncQueue.filter((item) => item.status !== 'synced').length,
    [syncQueue]
  );

  const systemContext = useMemo(
    () =>
      buildSystemGuideContextSnapshot({
        activeSection,
        activeEcu,
        filesCount: files.length,
        originalFilesCount: files.filter((f) => f.role === 'original').length,
        comparisonFilesCount: files.filter((f) => f.role === 'comparison').length,
        mapPacksCount: mapPacks.length,
        checksumLogsCount: checksumLogs.length,
        pendingSyncCount,
        settings,
        backendHealth,
        ollamaStatus,
        isOnline,
        isSuperAdmin,
        cascadeChain,
        files,
        mapPacks,
      }),
    [
      activeSection,
      activeEcu,
      files,
      mapPacks,
      checksumLogs.length,
      pendingSyncCount,
      settings,
      backendHealth,
      ollamaStatus,
      isOnline,
      isSuperAdmin,
      cascadeChain,
    ]
  );

  const stopSpeaking = useCallback(() => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current.src = '';
      audioPlayerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingTurnId(null);
  }, []);

  useEffect(() => {
    return () => {
      stopSpeaking();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, [stopSpeaking]);

  const speakTurn = useCallback(
    async (turnId: string, rawContent: string, engineHint?: 'gemini' | 'ollama') => {
      stopSpeaking();
      const spokenText = stripMarkdownForSpeech(rawContent).slice(0, 1800);
      if (!spokenText) return;

      setSpeakingTurnId(turnId);
      const canTryGeminiAudio =
        isOnline &&
        Boolean(backendHealth?.geminiConfigured) &&
        settings.routingMode !== 'ollama-only' &&
        engineHint !== 'ollama';

      if (canTryGeminiAudio) {
        try {
          setVoicePhase('Synthesizing Gemini voice audio...');
          const tts = await synthesizeSpeechWithGemini({
            text: spokenText,
            voice: settings.geminiVoiceName || 'Kore',
          });
          setVoicePhase(null);
          const audio = new Audio(`data:${tts.mimeType};base64,${tts.audioBase64}`);
          audioPlayerRef.current = audio;
          audio.onended = () => {
            setSpeakingTurnId(null);
            audioPlayerRef.current = null;
          };
          audio.onerror = () => {
            setSpeakingTurnId(null);
            audioPlayerRef.current = null;
          };
          await audio.play();
          return;
        } catch {
          setVoicePhase(null);
          // Automatic offline/quota fallback to Web Speech Synthesis
        }
      }

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const utterance = new SpeechSynthesisUtterance(spokenText);
        utterance.rate = 1.0;
        utterance.onend = () => setSpeakingTurnId(null);
        utterance.onerror = () => setSpeakingTurnId(null);
        window.speechSynthesis.speak(utterance);
      } else {
        setSpeakingTurnId(null);
      }
    },
    [stopSpeaking, isOnline, backendHealth?.geminiConfigured, settings.routingMode, settings.geminiVoiceName]
  );

  const submitGuideQuery = useCallback(
    async (queryText: string) => {
      const trimmed = queryText.trim();
      if (!trimmed || busy) return;

      const userTurn: VoiceGuideTurn = {
        id: `vg-u-${Date.now()}`,
        role: 'user',
        content: trimmed,
        timestamp: new Date().toISOString(),
      };
      setTurns((prev) => [...prev, userTurn]);
      setInputText('');
      setBusy(true);
      setVoicePhase('Routing through Gemini cascade / Ollama...');

      try {
        const historyPayload: Array<{ role: 'user' | 'assistant'; content: string }> = turns
          .filter((t): t is VoiceGuideTurn & { role: 'user' | 'assistant' } => t.role === 'user' || t.role === 'assistant')
          .slice(-8)
          .map((t) => ({ role: t.role, content: t.content }));

        const result = await sendCascadeChatRequest({
          prompt: trimmed,
          history: historyPayload,
          taskType: 'advanced_reasoning',
          contextSummary: systemContext,
          settings,
          isOnline,
          geminiConfigured: Boolean(backendHealth?.geminiConfigured),
          ollamaStatus,
        });

        const { cleanText, actions } = extractGuideNavigationActions(result.text);
        const turnId = `vg-a-${Date.now()}`;
        const assistantTurn: VoiceGuideTurn = {
          id: turnId,
          role: 'assistant',
          content: cleanText,
          engineUsed: result.engine,
          modelUsed: result.model,
          failoverTrail: result.failoverTrail,
          navigationActions: actions,
          timestamp: result.timestamp,
        };
        setTurns((prev) => [...prev, assistantTurn]);
        onLogAction(
          'Voice System Guide Query',
          `${result.engine} (${result.model}) · Trail: ${formatFailoverTrailSummary(result.failoverTrail)}`,
          result.engine
        );

        if (settings.voiceAutoSpeak) {
          void speakTurn(turnId, cleanText, result.engine);
        }
      } catch (err) {
        const apiErr = err as { message?: string; actionHint?: string; failoverTrail?: CascadeAttemptLog[] };
        setTurns((prev) => [
          ...prev,
          {
            id: `vg-e-${Date.now()}`,
            role: 'error',
            content: `${apiErr?.message || 'Unable to reach AI guide.'}${
              apiErr?.actionHint ? ` — ${apiErr.actionHint}` : ''
            }`,
            failoverTrail: apiErr?.failoverTrail,
            navigationActions: [{ section: 'settings', label: 'Open Settings' }],
            timestamp: new Date().toISOString(),
          },
        ]);
      } finally {
        setBusy(false);
        setVoicePhase(null);
      }
    },
    [
      busy,
      turns,
      systemContext,
      settings,
      isOnline,
      backendHealth?.geminiConfigured,
      ollamaStatus,
      onLogAction,
      speakTurn,
    ]
  );

  const stopListening = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    setListening(false);
  }, []);

  const startWebSpeechFallback = useCallback(() => {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Recognition) {
      setVoicePhase('Microphone SpeechRecognition is not available in this browser — type your question below.');
      setListening(false);
      return;
    }

    const recognition = new Recognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;
    setListening(true);
    setVoicePhase('Listening via browser Web Speech API...');

    recognition.onresult = (event) => {
      const spoken = event.results?.[0]?.[0]?.transcript?.trim();
      setListening(false);
      setVoicePhase(null);
      if (spoken) {
        void submitGuideQuery(spoken);
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setVoicePhase('Microphone dictation stopped. Try again or type your query.');
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  }, [submitGuideQuery]);

  const startVoiceCapture = async () => {
    if (listening) {
      stopListening();
      return;
    }

    setOpen(true);
    setTab('guide');
    stopSpeaking();

    const useGeminiAudio =
      isOnline &&
      Boolean(backendHealth?.geminiConfigured) &&
      settings.routingMode !== 'ollama-only' &&
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined';

    if (!useGeminiAudio) {
      startWebSpeechFallback();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];
        if (blob.size < 256) {
          setVoicePhase(null);
          return;
        }
        setVoicePhase('Transcribing voice with Gemini 3.5 Transcribe...');
        try {
          const reader = new FileReader();
          const base64: string = await new Promise((resolve, reject) => {
            reader.onload = () => {
              const raw = String(reader.result || '');
              resolve(raw.includes(',') ? raw.split(',')[1] : raw);
            };
            reader.onerror = () => reject(new Error('Failed to encode audio blob'));
            reader.readAsDataURL(blob);
          });
          const res = await transcribeAudioWithGemini({ audioBase64: base64, mimeType });
          setVoicePhase(null);
          if (res.transcript) {
            void submitGuideQuery(res.transcript);
          }
        } catch {
          setVoicePhase('Gemini audio transcription unavailable; try Web Speech or type below.');
        }
      };

      recorder.start();
      setListening(true);
      setVoicePhase('Recording voice for Gemini STT... click Mic again to send.');
    } catch {
      startWebSpeechFallback();
    }
  };

  const primaryBadgeLabel =
    isOnline && backendHealth?.geminiConfigured && settings.routingMode !== 'ollama-only'
      ? `Gemini (${cascadeChain[0]})`
      : ollamaStatus?.reachable
      ? `Ollama (${settings.ollamaModel})`
      : 'Offline Guide';

  return (
    <>
      {/* Floating Quick Dock */}
      <div
        className="fixed bottom-4 right-4 z-40 flex items-center gap-1.5 rounded-[3px] border border-white/15 bg-[#121720]/95 p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)] backdrop-blur-md"
        aria-label="RAMTi Voice System Guide Quick Dock"
      >
        <button
          type="button"
          onClick={() => void startVoiceCapture()}
          aria-label={listening ? 'Stop voice capture' : 'Speak to RAMTi System Guide'}
          className={`inline-flex h-10 w-10 items-center justify-center rounded-[2px] border transition-colors ${
            listening
              ? 'border-[#C83333] bg-[#C83333] text-white'
              : 'border-white/12 bg-[#080B0F] text-[#E8EDF4] hover:border-[#C83333]/70 hover:text-white'
          }`}
        >
          {listening ? <Square className="w-4 h-4" aria-hidden="true" /> : <Mic className="w-4 h-4 text-[#C83333]" aria-hidden="true" />}
        </button>

        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open RAMTi Voice System Guide Console"
          className="inline-flex h-10 items-center gap-2 rounded-[2px] border border-white/10 bg-[#18202C] px-3 text-xs font-medium text-white hover:border-white/25 transition-colors whitespace-nowrap shrink-0"
        >
          <Radio className="w-3.5 h-3.5 text-[#C83333]" aria-hidden="true" />
          <span>Voice Guide</span>
          <span className="hidden sm:inline font-mono text-[10.5px] text-[#98A4B8]">
            · {primaryBadgeLabel}
          </span>
        </button>
      </div>

      {/* Slide-Over System Guide Console */}
      <InstrumentDrawer
        open={open}
        onClose={() => setOpen(false)}
        side="right"
        widthClass="max-w-[580px]"
        title="RAMTi Voice System Guide"
        subtitle={`Cascade: ${cascadeChain.join(' -> ')} -> Ollama (${settings.ollamaModel})`}
        headerLeading={<Radio className="w-4 h-4 text-[#C83333] shrink-0" aria-hidden="true" />}
      >
        <div className="flex flex-col h-full space-y-4">
          {/* Sub-navigation Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="instrument-well flex items-center gap-1 p-1" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'guide'}
                onClick={() => setTab('guide')}
                className={`rounded-[2px] px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'guide' ? 'bg-[#C83333] text-white' : 'text-[#98A4B8] hover:text-white'
                }`}
              >
                Voice &amp; Config Guide
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'ollama'}
                onClick={() => setTab('ollama')}
                className={`inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'ollama' ? 'bg-[#C83333] text-white' : 'text-[#98A4B8] hover:text-white'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                Local Ollama Guide
              </button>
            </div>

            {speakingTurnId && (
              <button
                type="button"
                onClick={stopSpeaking}
                className="instrument-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] text-amber-200 whitespace-nowrap"
              >
                <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                Stop Voice
              </button>
            )}
          </div>

          {tab === 'ollama' ? (
            <OllamaSetupGuide
              settings={settings}
              ollamaStatus={ollamaStatus}
              onRefreshStatus={onRefreshAIStatus}
              onUpdateSettings={onUpdateSettings}
              compact
            />
          ) : (
            <div className="flex flex-col flex-1 min-h-0 space-y-3.5">
              {/* Voice Controls Bar */}
              <div className="instrument-panel p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-2 text-[#E8EDF4]">
                  <input
                    type="checkbox"
                    checked={settings.voiceAutoSpeak}
                    onChange={(e) =>
                      void onUpdateSettings({ ...settings, voiceAutoSpeak: e.target.checked })
                    }
                    className="accent-[#C83333]"
                  />
                  Auto-speak replies
                </label>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10.5px] text-[#647185]">Voice:</span>
                  <select
                    aria-label="Gemini TTS Voice"
                    value={settings.geminiVoiceName}
                    onChange={(e) =>
                      void onUpdateSettings({
                        ...settings,
                        geminiVoiceName: e.target.value as AppSettings['geminiVoiceName'],
                      })
                    }
                    className="instrument-well px-2 py-1 font-mono text-[11px] text-[#E8EDF4]"
                  >
                    <option value="Kore">Kore</option>
                    <option value="Puck">Puck</option>
                    <option value="Charon">Charon</option>
                    <option value="Fenrir">Fenrir</option>
                    <option value="Zephyr">Zephyr</option>
                  </select>
                </div>
              </div>

              {/* Context Quick Prompts */}
              <div className="flex flex-wrap gap-1.5">
                {QUICK_GUIDE_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={busy}
                    onClick={() => void submitGuideQuery(q)}
                    className="instrument-btn-secondary px-2.5 py-1.5 text-[11px] text-[#98A4B8] hover:text-white text-left"
                  >
                    {q}
                  </button>
                ))}
              </div>

              {voicePhase && (
                <div className="instrument-well px-3 py-2 font-mono text-[11px] text-amber-300 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C83333] shrink-0" aria-hidden="true" />
                  <span>{voicePhase}</span>
                </div>
              )}

              {/* Transcript Stream */}
              <div className="flex-1 min-h-[240px] max-h-[420px] overflow-y-auto space-y-3 pr-1">
                {turns.map((turn) => (
                  <div
                    key={turn.id}
                    className={`rounded-[2px] p-3.5 text-xs ${
                      turn.role === 'user'
                        ? 'ml-auto max-w-[88%] bg-[#18202C] text-[#E8EDF4] border border-white/10'
                        : turn.role === 'error'
                        ? 'bg-[#1B1113] text-red-200 border border-[#C83333]/45'
                        : 'bg-[#080B0F] text-[#E8EDF4] border border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5 text-[10.5px] font-mono text-[#98A4B8]">
                      <span>
                        {turn.role === 'user'
                          ? 'ENGINEER'
                          : turn.role === 'error'
                          ? 'FAILOVER NOTICE'
                          : turn.engineUsed === 'ollama'
                          ? `Ollama Local · ${turn.modelUsed}`
                          : `Google Gemini · ${turn.modelUsed}`}
                      </span>
                      {turn.role === 'assistant' && (
                        <button
                          type="button"
                          onClick={() => void speakTurn(turn.id, turn.content, turn.engineUsed)}
                          aria-label="Speak response aloud"
                          className="inline-flex items-center gap-1 text-[#98A4B8] hover:text-white"
                        >
                          <Volume2 className="w-3.5 h-3.5 text-[#C83333]" aria-hidden="true" />
                          <span>{speakingTurnId === turn.id ? 'Playing' : 'Speak'}</span>
                        </button>
                      )}
                    </div>

                    <p className="whitespace-pre-wrap leading-relaxed text-[12.5px]">{turn.content}</p>

                    {turn.failoverTrail && turn.failoverTrail.length > 1 && (
                      <p className="mt-2 pt-2 border-t border-white/8 font-mono text-[10px] text-[#7C8A9F]">
                        Failover Trail: {formatFailoverTrailSummary(turn.failoverTrail)}
                      </p>
                    )}

                    {turn.navigationActions && turn.navigationActions.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5 pt-2 border-t border-white/8">
                        {turn.navigationActions.map((act) => (
                          <button
                            key={act.section}
                            type="button"
                            onClick={() => {
                              onNavigate(act.section);
                              setOpen(false);
                            }}
                            className="instrument-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white hover:border-[#C83333]"
                          >
                            <span>{act.label}</span>
                            <ArrowUpRight className="w-3 h-3 text-[#C83333]" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Input & Voice Action Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitGuideQuery(inputText);
                }}
                className="flex items-center gap-2 pt-2 border-t border-white/10"
              >
                <button
                  type="button"
                  onClick={() => void startVoiceCapture()}
                  aria-label={listening ? 'Stop microphone recording' : 'Record voice question'}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-[2px] border transition-colors shrink-0 ${
                    listening
                      ? 'border-[#C83333] bg-[#C83333] text-white'
                      : 'border-white/12 bg-[#161C26] text-[#E8EDF4] hover:border-[#C83333]'
                  }`}
                >
                  {listening ? <MicOff className="w-4 h-4" aria-hidden="true" /> : <Mic className="w-4 h-4 text-[#C83333]" aria-hidden="true" />}
                </button>
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Ask how to configure any RAMTi module..."
                  className="instrument-well flex-1 h-10 px-3 text-xs text-[#E8EDF4] placeholder:text-[#647185] focus:border-[#C83333] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !inputText.trim()}
                  aria-label="Send guide question"
                  className="instrument-btn-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Ask</span>
                </button>
              </form>
            </div>
          )}
        </div>
      </InstrumentDrawer>
    </>
  );
};
