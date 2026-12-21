import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Headphones,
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
  AuditLogEntry,
  BinaryFileRecord,
  CalibrationMapDefinition,
  CascadeAttemptLog,
  ChecksumLogEntry,
  MapPackRecord,
  NavSection,
  SyncQueueItem,
  SystemCommand,
  TechnicalReport,
  RegistrationRecord,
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
import {
  isConfirmationAffirmative,
  isConfirmationNegative,
  parseVoiceCommands,
  stripCommandTags,
} from '../utils/voiceCommandParser';
import { InstrumentDrawer } from './InstrumentDrawer';
import { OllamaSetupGuide } from './OllamaSetupGuide';

export interface VoiceGuideTurn {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  engineUsed?: 'gemini' | 'ollama';
  modelUsed?: string;
  failoverTrail?: CascadeAttemptLog[];
  navigationActions?: GuideNavigationAction[];
  speechEngineUsed?: 'gemini-tts' | 'web-speech';
  executedCommands?: SystemCommand[];
  pendingConfirmation?: SystemCommand;
  timestamp: string;
}

export interface VoiceSystemGuideDockProps {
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
  // Deep Database Knowledge (100% visibility)
  allEcus?: VehicleEcuRecord[];
  allMaps?: CalibrationMapDefinition[];
  allReports?: TechnicalReport[];
  allAuditLogs?: AuditLogEntry[];
  userRegistration?: RegistrationRecord | null;
  cloudCounts?: Record<string, number>;
  // Action Handlers
  onNavigate: (section: NavSection) => void;
  onSelectTab?: (tab: string) => void;
  onSelectEcu?: (ecuId: string) => void;
  onDeleteFile?: (fileId: string) => Promise<void>;
  onDeleteMapPack?: (packId: string) => Promise<void>;
  onClearChat?: () => Promise<void>;
  onSyncToCloud?: () => Promise<void>;
  onExportBackup?: () => void;
  onLogout?: () => Promise<void>;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onRefreshAIStatus: () => Promise<void>;
  onLogAction: (action: string, detail: string, engine?: 'gemini' | 'ollama') => void;
}

type SpeechRecognitionCtor = new () => {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  onspeechstart?: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

const QUICK_GUIDE_PROMPTS = [
  'How do I inspect Map Packs and Hex Diff comparison?',
  'Select ECU MD1CP004 and open calibration workbench',
  'Sync workspace to Firestore cloud now',
  'Configure Hybrid AI cascade routing in Settings',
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
  allEcus,
  allMaps,
  allReports,
  allAuditLogs: _allAuditLogs,
  userRegistration,
  cloudCounts,
  onNavigate,
  onSelectTab,
  onSelectEcu,
  onDeleteFile,
  onDeleteMapPack,
  onClearChat,
  onSyncToCloud,
  onExportBackup,
  onLogout,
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
        'RAMTi Hands-Free Voice Copilot ready. I have 100% visibility into your database and ECU records. Speak naturally to navigate screens, switch 2D/3D views, select ECUs, or trigger backups.',
      engineUsed: backendHealth?.geminiConfigured && isOnline ? 'gemini' : 'ollama',
      modelUsed:
        backendHealth?.geminiConfigured && isOnline
          ? settings.preferredGeminiModel
          : settings.ollamaModel,
      navigationActions: [
        { section: 'dashboard', label: 'Open Dashboard' },
        { section: 'mappacks', label: 'Open Map Pack & Checksum Workbench' },
        { section: 'settings', label: 'Open Settings' },
      ],
      timestamp: new Date().toISOString(),
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voicePhase, setVoicePhase] = useState<string | null>(null);
  const [speakingTurnId, setSpeakingTurnId] = useState<string | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<SystemCommand | null>(null);
  const [liveTranscriptInterim, setLiveTranscriptInterim] = useState<string>('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handsFreeActiveRef = useRef<boolean>(settings.handsFreeVoiceEnabled);
  const busyRef = useRef<boolean>(busy);
  busyRef.current = busy;

  useEffect(() => {
    handsFreeActiveRef.current = settings.handsFreeVoiceEnabled;
  }, [settings.handsFreeVoiceEnabled]);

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

  // 100% Database Knowledge Injection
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
        allEcus,
        allMaps,
        allReports,
        userRegistration,
        cloudSyncStatus: cloudCounts ? { cloudCounts } : null,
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
      allEcus,
      allMaps,
      allReports,
      userRegistration,
      cloudCounts,
    ]
  );

  // Stop speaking immediately (Barge-in helper)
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

  // Execute system commands
  const executeCommand = useCallback(
    async (cmd: SystemCommand): Promise<string> => {
      try {
        switch (cmd.type) {
          case 'navigate': {
            const section = cmd.payload?.section as NavSection;
            if (section) {
              onNavigate(section);
              return `Navigated to ${section}`;
            }
            break;
          }
          case 'select_tab': {
            const tabTarget = cmd.payload?.tab;
            if (tabTarget && onSelectTab) {
              onSelectTab(tabTarget);
              return `Switched view to ${tabTarget}`;
            }
            break;
          }
          case 'select_ecu': {
            const ecuId = cmd.payload?.ecuId;
            if (ecuId && onSelectEcu) {
              onSelectEcu(ecuId);
              return `Selected ECU ${cmd.payload?.ecuFamily || ecuId}`;
            }
            break;
          }
          case 'sync_cloud': {
            if (onSyncToCloud) {
              await onSyncToCloud();
              return 'Synchronized local workspace with Firestore cloud';
            }
            break;
          }
          case 'export_backup': {
            if (onExportBackup) {
              onExportBackup();
              return 'Triggered local JSON backup export';
            }
            break;
          }
          case 'toggle_handsfree': {
            const nextVal = cmd.payload?.enabled === 'true';
            await onUpdateSettings({ ...settings, handsFreeVoiceEnabled: nextVal });
            return `Hands-free mode ${nextVal ? 'enabled' : 'disabled'}`;
          }
          case 'clear_chat': {
            if (onClearChat) {
              await onClearChat();
              return 'Cleared local AI conversation history';
            }
            break;
          }
          case 'delete_file': {
            const fileId = cmd.payload?.fileId;
            if (fileId && onDeleteFile) {
              await onDeleteFile(fileId);
              return `Deleted binary file ${cmd.payload?.fileName || fileId}`;
            }
            break;
          }
          case 'delete_mappack': {
            const packId = cmd.payload?.packId;
            if (packId && onDeleteMapPack) {
              await onDeleteMapPack(packId);
              return `Removed map pack ${cmd.payload?.packName || packId}`;
            }
            break;
          }
          case 'logout': {
            if (onLogout) {
              await onLogout();
              return 'Logged out of active session';
            }
            break;
          }
        }
        return `Executed ${cmd.label}`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Execution error';
        onLogAction('Command Execution Error', `${cmd.type}: ${msg}`);
        return `Error: ${msg}`;
      }
    },
    [
      onNavigate,
      onSelectTab,
      onSelectEcu,
      onSyncToCloud,
      onExportBackup,
      onUpdateSettings,
      settings,
      onClearChat,
      onDeleteFile,
      onDeleteMapPack,
      onLogout,
      onLogAction,
    ]
  );

  const speakTurn = useCallback(
    async (turnId: string, rawContent: string, engineHint?: 'gemini' | 'ollama') => {
      stopSpeaking();
      const spokenText = stripMarkdownForSpeech(stripCommandTags(rawContent)).slice(0, 1800);
      if (!spokenText) return;

      setSpeakingTurnId(turnId);
      const canTryGeminiAudio =
        isOnline &&
        Boolean(backendHealth?.geminiConfigured) &&
        settings.routingMode !== 'ollama-only' &&
        engineHint !== 'ollama';

      if (canTryGeminiAudio) {
        try {
          setVoicePhase('Synthesizing Gemini audio...');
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
          // Automatic offline fallback to Web Speech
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

  // Unified Query Submission & Command Router
  const submitGuideQuery = useCallback(
    async (queryText: string) => {
      const trimmed = queryText.trim();
      if (!trimmed || busy) return;

      // Barge-in: immediately stop any playing audio
      stopSpeaking();
      setLiveTranscriptInterim('');

      // 1. Check for Pending Confirmation response
      if (pendingConfirmation) {
        if (isConfirmationAffirmative(trimmed)) {
          const cmd = pendingConfirmation;
          setPendingConfirmation(null);
          const executionNote = await executeCommand(cmd);
          const confirmTurn: VoiceGuideTurn = {
            id: `vg-confirm-${Date.now()}`,
            role: 'assistant',
            content: `Action confirmed. ${executionNote}.`,
            executedCommands: [cmd],
            timestamp: new Date().toISOString(),
          };
          setTurns((prev) => [...prev, confirmTurn]);
          if (settings.voiceAutoSpeak) {
            void speakTurn(confirmTurn.id, confirmTurn.content);
          }
          return;
        } else if (isConfirmationNegative(trimmed)) {
          const cmd = pendingConfirmation;
          setPendingConfirmation(null);
          const cancelTurn: VoiceGuideTurn = {
            id: `vg-cancel-${Date.now()}`,
            role: 'assistant',
            content: `Action cancelled: ${cmd.label}.`,
            timestamp: new Date().toISOString(),
          };
          setTurns((prev) => [...prev, cancelTurn]);
          if (settings.voiceAutoSpeak) {
            void speakTurn(cancelTurn.id, cancelTurn.content);
          }
          return;
        }
      }

      // 2. Parse Spoken Commands from Engineer Input
      const parsedCommands = parseVoiceCommands(trimmed, {
        ecuRecords: allEcus,
        files,
        mapPacks,
      });

      const immediateExecuted: SystemCommand[] = [];
      let pendingToConfirm: SystemCommand | null = null;

      for (const cmd of parsedCommands) {
        if (cmd.requiresConfirmation) {
          pendingToConfirm = cmd;
        } else {
          await executeCommand(cmd);
          immediateExecuted.push(cmd);
        }
      }

      if (pendingToConfirm) {
        setPendingConfirmation(pendingToConfirm);
      }

      // Check if user specifically asked about installing Ollama
      const isOllamaSetupQuery =
        /\b(?:how to (?:install|setup|set up|run)|install|setup|set up|download)\s+ollama\b/i.test(trimmed);
      if (isOllamaSetupQuery) {
        setTab('ollama');
      }

      const userTurn: VoiceGuideTurn = {
        id: `vg-u-${Date.now()}`,
        role: 'user',
        content: trimmed,
        executedCommands: immediateExecuted.length > 0 ? immediateExecuted : undefined,
        pendingConfirmation: pendingToConfirm || undefined,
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
          .map((t) => ({ role: t.role, content: stripCommandTags(t.content) }));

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

        // Parse any additional command tags emitted by the AI
        const aiCommands = parseVoiceCommands(result.text, {
          ecuRecords: allEcus,
          files,
          mapPacks,
        });

        for (const aiCmd of aiCommands) {
          if (!immediateExecuted.some((e) => e.type === aiCmd.type)) {
            if (aiCmd.requiresConfirmation) {
              setPendingConfirmation(aiCmd);
            } else {
              await executeCommand(aiCmd);
              immediateExecuted.push(aiCmd);
            }
          }
        }

        const turnId = `vg-a-${Date.now()}`;
        const assistantTurn: VoiceGuideTurn = {
          id: turnId,
          role: 'assistant',
          content: stripCommandTags(cleanText),
          engineUsed: result.engine,
          modelUsed: result.model,
          failoverTrail: result.failoverTrail,
          navigationActions: actions,
          executedCommands: immediateExecuted.length > 0 ? immediateExecuted : undefined,
          pendingConfirmation: pendingToConfirm || undefined,
          timestamp: result.timestamp,
        };
        setTurns((prev) => [...prev, assistantTurn]);
        onLogAction(
          'Voice System Guide Query',
          `${result.engine} (${result.model}) · Commands: ${immediateExecuted.length}`,
          result.engine
        );

        if (settings.voiceAutoSpeak) {
          void speakTurn(turnId, assistantTurn.content, result.engine);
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
      stopSpeaking,
      pendingConfirmation,
      executeCommand,
      settings,
      allEcus,
      files,
      mapPacks,
      turns,
      systemContext,
      isOnline,
      backendHealth?.geminiConfigured,
      ollamaStatus,
      onLogAction,
      speakTurn,
    ]
  );

  // Stop listening cleanly
  const stopListening = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stopped recognition
      }
      recognitionRef.current = null;
    }
    setListening(false);
    setLiveTranscriptInterim('');
  }, []);

  // Web Speech Continuous Recognition with Silence Detection & Barge-in
  const startContinuousWebSpeech = useCallback(() => {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Recognition) {
      setVoicePhase('Microphone SpeechRecognition is not available in this browser.');
      setListening(false);
      return;
    }

    try {
      const recognition = new Recognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';
      recognition.maxAlternatives = 1;
      recognitionRef.current = recognition;

      recognition.onspeechstart = () => {
        // Barge-in: immediate interruption of AI voice when engineer begins speaking
        stopSpeaking();
      };

      recognition.onresult = (event) => {
        // Barge-in check
        stopSpeaking();

        let interimText = '';
        let finalText = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const transcript = res?.[0]?.transcript || '';
          if (res?.isFinal) {
            finalText += transcript;
          } else {
            interimText += transcript;
          }
        }

        const candidate = (finalText || interimText).trim();
        if (candidate) {
          setLiveTranscriptInterim(candidate);

          // Reset silence timer: 1400ms pause triggers execution
          if (silenceTimerRef.current) {
            clearTimeout(silenceTimerRef.current);
          }
          silenceTimerRef.current = setTimeout(() => {
            if (candidate && !busyRef.current) {
              setLiveTranscriptInterim('');
              void submitGuideQuery(candidate);
            }
          }, 1400);
        }
      };

      recognition.onerror = (ev) => {
        if (ev.error === 'no-speech' || ev.error === 'aborted') {
          return;
        }
        setVoicePhase(`Voice listening note: ${ev.error || 'paused'}`);
      };

      recognition.onend = () => {
        // Continuous hands-free loop: automatically restart if hands-free is enabled
        if (handsFreeActiveRef.current && !busyRef.current) {
          setTimeout(() => {
            if (handsFreeActiveRef.current && !busyRef.current && recognitionRef.current) {
              try {
                recognitionRef.current.start();
              } catch {
                // Ignore start collisions
              }
            }
          }, 300);
        } else {
          setListening(false);
        }
      };

      recognition.start();
      setListening(true);
      setVoicePhase('Hands-free listening active. Speak freely...');
    } catch {
      setListening(false);
    }
  }, [stopSpeaking, submitGuideQuery]);

  // Toggle or start voice capture
  const handleToggleVoice = useCallback(async () => {
    if (listening) {
      stopListening();
      if (handsFreeActiveRef.current) {
        await onUpdateSettings({ ...settings, handsFreeVoiceEnabled: false });
      }
      return;
    }

    setOpen(true);
    setTab('guide');
    stopSpeaking();

    // Prefer continuous SpeechRecognition for real hands-free loop
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    if (win.SpeechRecognition || win.webkitSpeechRecognition) {
      startContinuousWebSpeech();
      return;
    }

    // MediaRecorder / Gemini fallback for browsers lacking SpeechRecognition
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
        setVoicePhase('Transcribing voice with Gemini STT...');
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
          setVoicePhase('Voice transcription unavailable.');
        }
      };

      recorder.start();
      setListening(true);
      setVoicePhase('Recording voice... click Mic again to process.');
    } catch {
      setVoicePhase('Microphone access blocked or unavailable.');
    }
  }, [
    listening,
    stopListening,
    stopSpeaking,
    onUpdateSettings,
    settings,
    startContinuousWebSpeech,
    submitGuideQuery,
  ]);

  // Clean cleanup
  useEffect(() => {
    return () => {
      stopSpeaking();
      stopListening();
    };
  }, [stopSpeaking, stopListening]);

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
          onClick={() => void handleToggleVoice()}
          aria-label={listening ? 'Stop hands-free voice capture' : 'Start hands-free voice copilot'}
          className={`relative inline-flex h-10 w-10 items-center justify-center rounded-[2px] border transition-colors ${
            listening
              ? 'border-[#C83333] bg-[#C83333] text-white shadow-[0_0_12px_rgba(200,51,51,0.6)]'
              : 'border-white/12 bg-[#080B0F] text-[#E8EDF4] hover:border-[#C83333]/70 hover:text-white'
          }`}
          title={listening ? 'Listening hands-free (click to pause)' : 'Start Hands-Free Voice Copilot'}
        >
          {listening ? (
            <span className="relative flex h-4 w-4 items-center justify-center">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
              <Mic className="relative w-4 h-4 text-white" aria-hidden="true" />
            </span>
          ) : (
            <Mic className="w-4 h-4 text-[#C83333]" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open RAMTi Voice System Guide Console"
          className="inline-flex h-10 items-center gap-2 rounded-[2px] border border-white/10 bg-[#18202C] px-3 text-xs font-medium text-white hover:border-white/25 transition-colors whitespace-nowrap shrink-0"
        >
          <Radio className="w-3.5 h-3.5 text-[#C83333]" aria-hidden="true" />
          <span>Voice Copilot</span>
          <span className="hidden sm:inline font-mono text-[10.5px] text-[#98A4B8]">
            · {settings.handsFreeVoiceEnabled ? 'Hands-Free' : primaryBadgeLabel}
          </span>
        </button>
      </div>

      {/* Slide-Over System Guide Console */}
      <InstrumentDrawer
        open={open}
        onClose={() => setOpen(false)}
        side="right"
        widthClass="max-w-[580px]"
        title="RAMTi Voice Copilot & System Guide"
        subtitle={`100% Database Visibility · Cascade: ${cascadeChain.join(' -> ')} -> Ollama`}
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
                Hands-Free Copilot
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
                Mute Speech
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
              {/* Hands-Free & Speech Controls Bar */}
              <div className="instrument-panel p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <label className="inline-flex items-center gap-2 text-[#E8EDF4] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.handsFreeVoiceEnabled}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      void onUpdateSettings({ ...settings, handsFreeVoiceEnabled: enabled });
                      if (enabled && !listening) {
                        startContinuousWebSpeech();
                      } else if (!enabled && listening) {
                        stopListening();
                      }
                    }}
                    className="accent-[#C83333]"
                  />
                  <Headphones className="w-3.5 h-3.5 text-[#C83333]" aria-hidden="true" />
                  <span className="font-medium">Hands-Free Continuous Listening</span>
                </label>

                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-[#98A4B8] text-[11px]">
                    <input
                      type="checkbox"
                      checked={settings.voiceAutoSpeak}
                      onChange={(e) =>
                        void onUpdateSettings({ ...settings, voiceAutoSpeak: e.target.checked })
                      }
                      className="accent-[#C83333]"
                    />
                    Auto-speak
                  </label>

                  <select
                    aria-label="TTS Voice Selection"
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

              {/* Pending Destructive Confirmation Card */}
              {pendingConfirmation && (
                <div className="rounded-[2px] border border-amber-500/50 bg-[#1F1710] p-3 text-xs shadow-md">
                  <div className="flex items-center gap-2 text-amber-300 font-medium mb-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                    <span>Confirmation Required for Destructive Action</span>
                  </div>
                  <p className="text-[#E8EDF4] mb-2.5">
                    {pendingConfirmation.confirmationPrompt || pendingConfirmation.label}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void submitGuideQuery('confirm')}
                      className="instrument-btn-primary px-3 py-1 text-xs font-semibold text-white bg-[#C83333]"
                    >
                      Confirm (or say &ldquo;Yes&rdquo;)
                    </button>
                    <button
                      type="button"
                      onClick={() => void submitGuideQuery('cancel')}
                      className="instrument-btn-secondary px-3 py-1 text-xs text-[#98A4B8] hover:text-white"
                    >
                      Cancel (or say &ldquo;No&rdquo;)
                    </button>
                  </div>
                </div>
              )}

              {/* Quick Prompts */}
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

              {/* Status Indicators */}
              {(voicePhase || liveTranscriptInterim) && (
                <div className="instrument-well px-3 py-2 font-mono text-[11px] text-amber-300 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C83333] shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {liveTranscriptInterim ? `Listening: "${liveTranscriptInterim}"` : voicePhase}
                    </span>
                  </div>
                  {liveTranscriptInterim && (
                    <span className="text-[10px] text-[#98A4B8] shrink-0 font-sans">
                      (Pause 1.4s to send)
                    </span>
                  )}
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

                    {/* Executed Command Badges */}
                    {turn.executedCommands && turn.executedCommands.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5 pt-2 border-t border-white/8">
                        {turn.executedCommands.map((c) => (
                          <span
                            key={c.id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-emerald-950/60 border border-emerald-500/40 text-[10.5px] font-mono text-emerald-300"
                          >
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                            {c.label}
                          </span>
                        ))}
                      </div>
                    )}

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
                  onClick={() => void handleToggleVoice()}
                  aria-label={listening ? 'Pause voice listening' : 'Start voice listening'}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-[2px] border transition-colors shrink-0 ${
                    listening
                      ? 'border-[#C83333] bg-[#C83333] text-white shadow-[0_0_8px_rgba(200,51,51,0.5)]'
                      : 'border-white/12 bg-[#161C26] text-[#E8EDF4] hover:border-[#C83333]'
                  }`}
                  title={listening ? 'Listening hands-free' : 'Start listening'}
                >
                  {listening ? <Square className="w-4 h-4" aria-hidden="true" /> : <Mic className="w-4 h-4 text-[#C83333]" aria-hidden="true" />}
                </button>
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Ask or command hands-free (e.g. 'open settings', 'select ecu MD1CP004')..."
                  className="instrument-well flex-1 h-10 px-3 text-xs text-[#E8EDF4] placeholder:text-[#647185] focus:border-[#C83333] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !inputText.trim()}
                  aria-label="Send guide question"
                  className="instrument-btn-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Send</span>
                </button>
              </form>
            </div>
          )}
        </div>
      </InstrumentDrawer>
    </>
  );
};
