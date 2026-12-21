import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  Cable,
  Car,
  Clock,
  Cpu,
  FileCode2,
  FolderTree,
  History,
  LayoutDashboard,
  Layers,
  Menu,
  MessageSquareText,
  Settings as SettingsIcon,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AIMessage,
  AppSettings,
  AuditLogEntry,
  BinaryFileRecord,
  CalibrationMapDefinition,
  ChecksumLogEntry,
  MapPackRecord,
  NavSection,
  SyncQueueItem,
  TechnicalReport,
  VehicleEcuRecord,
} from './types/ecu';
import {
  DEFAULT_SETTINGS,
  appendAuditLog,
  appendChecksumLog,
  clearMessages,
  deleteBinaryFile,
  deleteMapPack,
  listAuditLogs,
  listBinaryFiles,
  listCalibrationMaps,
  listChecksumLogs,
  listEcuRecords,
  listMapPacks,
  listMessages,
  listReports,
  listSyncQueue,
  loadSettings,
  putBinaryFile,
  putCalibrationMap,
  putEcuRecord,
  putMapPack,
  putMessage,
  putReport,
  saveSettings,
} from './db/indexedDb';
import { useFirebaseAuth } from './contexts/FirebaseContext';
import {
  fetchCloudWorkspaceCounts,
  syncLocalWorkspaceToCloud,
} from './services/cloudSyncService';
import {
  HARDWARE_COMPATIBILITY_REGISTRY,
  SEED_CALIBRATION_MAPS,
  SEED_ECU_RECORDS,
} from './db/seedData';
import {
  type BackendHealthStatus,
  type OllamaStatus,
  checkLocalOllama,
  fetchBackendHealth,
} from './services/aiService';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { PWAInstallButton } from './components/PWAInstallButton';
import { DashboardView } from './components/DashboardView';
import { EcuIdentificationView, VehicleSelectionView } from './components/VehiclesAndEcuView';
import { FileManagerView } from './components/FileManagerView';
import { MapPackAndChecksumView } from './components/MapPackAndChecksumView';
import { CalibrationWorkbenchView } from './components/CalibrationWorkbenchView';
import { PerformanceAnalysisView } from './components/PerformanceAnalysisView';
import { AIAssistantView } from './components/AIAssistantView';
import {
  HardwareConnectivityView,
  KnowledgeDatabaseView,
  ProjectHistoryView,
  SettingsView,
} from './components/SecondaryModulesView';
import { LandingPageView } from './components/LandingPageView';
import { AccessGateView } from './components/AccessGateView';
import { SuperAdminView } from './components/SuperAdminView';
import { TrialPinModal } from './components/TrialPinModal';

const DEFAULT_RAMTI_LOGO = '/src/assets/images/ramti_emblem_mark_1797851310784.jpg';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'vehicles', label: 'Vehicle Selection', icon: Car },
  { id: 'ecu-id', label: 'ECU Identification', icon: Cpu },
  { id: 'files', label: 'ECU File Manager', icon: FileCode2 },
  { id: 'mappacks', label: 'Map Pack & Checksum', icon: FolderTree },
  { id: 'calibration', label: 'Calibration Workbench', icon: Layers },
  { id: 'performance', label: 'Performance Analysis', icon: Activity },
  { id: 'assistant', label: 'AI Assistant', icon: MessageSquareText },
  { id: 'knowledge', label: 'ECU Knowledge Database', icon: BookOpen },
  { id: 'hardware', label: 'Hardware Connectivity', icon: Cable },
  { id: 'history', label: 'Project History', icon: History },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

export default function App() {
  const isOnline = useOnlineStatus();
  const {
    authReady,
    user,
    authError,
    signingIn,
    isSuperAdmin,
    registration,
    registrationReady,
    registrationError,
    accessState,
    signInWithGoogle,
    signOutUser,
    refreshRegistration,
    submitPinRegistration,
  } = useFirebaseAuth();
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [trialPinModalOpen, setTrialPinModalOpen] = useState(false);

  const [ecuRecords, setEcuRecords] = useState<VehicleEcuRecord[]>(SEED_ECU_RECORDS);
  const [activeEcu, setActiveEcu] = useState<VehicleEcuRecord | null>(SEED_ECU_RECORDS[0]);
  const [files, setFiles] = useState<BinaryFileRecord[]>([]);
  const [mapPacks, setMapPacks] = useState<MapPackRecord[]>([]);
  const [checksumLogs, setChecksumLogs] = useState<ChecksumLogEntry[]>([]);
  const [maps, setMaps] = useState<CalibrationMapDefinition[]>(SEED_CALIBRATION_MAPS);
  const [messages, setMessages] = useState<AIMessage[]>([]);
  const [reports, setReports] = useState<TechnicalReport[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [syncingCloud, setSyncingCloud] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<string | null>(null);
  const [cloudCounts, setCloudCounts] = useState<{
    ecuRecords: number;
    mapPacks: number;
    reports: number;
    checksumLogs: number;
  } | null>(null);

  const [backendHealth, setBackendHealth] = useState<BackendHealthStatus | null>(null);
  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const refreshAIStatus = useCallback(async (ollamaEndpoint?: string) => {
    try {
      const health = await fetchBackendHealth();
      setBackendHealth(health);
    } catch {
      setBackendHealth(null);
    }
    try {
      const ollama = await checkLocalOllama(ollamaEndpoint || DEFAULT_SETTINGS.ollamaEndpoint);
      setOllamaStatus(ollama);
    } catch {
      setOllamaStatus(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const [savedSettings, dbEcus, dbFiles, dbMapPacks, dbChecksumLogs, dbMaps, dbMsgs, dbReports, dbLogs, dbQueue] =
          await Promise.all([
            loadSettings(),
            listEcuRecords(),
            listBinaryFiles(),
            listMapPacks(),
            listChecksumLogs(),
            listCalibrationMaps(),
            listMessages(),
            listReports(),
            listAuditLogs(),
            listSyncQueue(),
          ]);

        if (!active) return;

        let finalEcus = dbEcus;
        if (dbEcus.length === 0) {
          for (const rec of SEED_ECU_RECORDS) {
            await putEcuRecord(rec);
          }
          finalEcus = SEED_ECU_RECORDS;
        }

        let finalMaps = dbMaps;
        if (dbMaps.length === 0) {
          for (const m of SEED_CALIBRATION_MAPS) {
            await putCalibrationMap(m);
          }
          finalMaps = SEED_CALIBRATION_MAPS;
        }

        let finalLogs = dbLogs;
        if (dbLogs.length === 0) {
          const bootLog = await appendAuditLog({
            action: 'Initialized Local Workstation',
            module: 'dashboard',
            detail: `Loaded ${finalEcus.length} reference ECU families and ${finalMaps.length} sandbox calibration surfaces into IndexedDB.`,
          });
          finalLogs = [bootLog];
        }

        const latestQueue = await listSyncQueue();
        if (!active) return;

        setSettings(savedSettings);
        setEcuRecords(finalEcus);
        setActiveEcu(finalEcus[0] || null);
        setFiles(dbFiles);
        setMapPacks(dbMapPacks);
        setChecksumLogs(dbChecksumLogs);
        setMaps(finalMaps);
        setMessages(dbMsgs);
        setReports(dbReports);
        setAuditLogs(finalLogs);
        setSyncQueue(latestQueue);
        setHydrated(true);

        refreshAIStatus(savedSettings.ollamaEndpoint);
      } catch (err) {
        console.error('IndexedDB initialization failed:', err);
        setHydrated(true);
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, [refreshAIStatus]);

  useEffect(() => {
    let active = true;
    const uid = user?.uid;
    if (!authReady || !uid || !user?.emailVerified) {
      setCloudCounts(null);
      return;
    }
    fetchCloudWorkspaceCounts(uid)
      .then((counts) => {
        if (active) setCloudCounts(counts);
      })
      .catch((err) => {
        console.error('Failed to load Firestore workspace counts:', err);
      });
    return () => {
      active = false;
    };
  }, [authReady, user?.uid, user?.emailVerified]);

  const handleLogAction = useCallback(
    async (
      action: string,
      detail: string,
      module: NavSection,
      engine?: 'gemini' | 'ollama',
      integrityHash?: string
    ) => {
      const entry = await appendAuditLog({ action, detail, module, engine, integrityHash });
      setAuditLogs((prev) => [entry, ...prev].slice(0, 120));
    },
    []
  );

  const handleSelectEcu = async (record: VehicleEcuRecord) => {
    setActiveEcu(record);
    await handleLogAction(
      'Selected Active Vehicle / ECU',
      `${record.brand} ${record.model} (${record.engineCode}) · ${record.ecuManufacturer} ${record.ecuFamily}`,
      'vehicles'
    );
  };

  const handleAddFile = async (file: BinaryFileRecord) => {
    await putBinaryFile(file);
    setFiles((prev) => [file, ...prev]);
    setSyncQueue(await listSyncQueue());
  };

  const handleDeleteFile = async (id: string) => {
    const target = files.find((f) => f.id === id);
    await deleteBinaryFile(id);
    setFiles((prev) => prev.filter((f) => f.id !== id));
    setSyncQueue(await listSyncQueue());
    if (target) {
      await handleLogAction('Removed Binary File', `Deleted ${target.fileName} from local repository.`, 'files');
    }
  };

  const handleAddMessage = async (msg: AIMessage) => {
    await putMessage(msg);
    setMessages((prev) => [...prev, msg]);
  };

  const handleClearMessages = async () => {
    await clearMessages();
    setMessages([]);
    await handleLogAction('Cleared AI Thread', 'Removed conversation messages from local IndexedDB.', 'assistant');
  };

  const handleSaveReport = async (report: TechnicalReport) => {
    await putReport(report);
    setReports((prev) => [report, ...prev]);
    setSyncQueue(await listSyncQueue());
  };

  const handleSaveMapPack = async (pack: MapPackRecord) => {
    await putMapPack(pack);
    setMapPacks((prev) => [pack, ...prev.filter((p) => p.id !== pack.id)]);
    setSyncQueue(await listSyncQueue());
  };

  const handleDeleteMapPack = async (id: string) => {
    const target = mapPacks.find((p) => p.id === id);
    await deleteMapPack(id);
    setMapPacks((prev) => prev.filter((p) => p.id !== id));
    setSyncQueue(await listSyncQueue());
    if (target) {
      await handleLogAction('Removed Map Pack', `Deleted ${target.name} from local IndexedDB.`, 'mappacks');
    }
  };

  const handleRecordChecksumLog = async (entry: Omit<ChecksumLogEntry, 'id' | 'timestamp'>) => {
    const saved = await appendChecksumLog(entry);
    setChecksumLogs((prev) => [saved, ...prev]);
  };

  const handleSyncToCloud = async () => {
    if (!user || !user.emailVerified) {
      setCloudSyncStatus('Sign in with a verified Google account first.');
      return;
    }
    setSyncingCloud(true);
    setCloudSyncStatus(null);
    try {
      const { syncedCount } = await syncLocalWorkspaceToCloud({
        userId: user.uid,
        ecuRecords,
        mapPacks,
        reports,
        checksumLogs,
      });
      const updatedCounts = await fetchCloudWorkspaceCounts(user.uid);
      setCloudCounts(updatedCounts);
      setCloudSyncStatus(`Synced ${syncedCount} workspace records to Firestore.`);
      await handleLogAction(
        'Synced Workspace to Firestore',
        `Uploaded ${syncedCount} scoped records for ${user.email}.`,
        'history'
      );
    } catch (err) {
      setCloudSyncStatus(
        `Sync failed: ${err instanceof Error ? err.message.slice(0, 140) : 'Check permissions or network.'}`
      );
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleUpdateSettings = async (next: AppSettings) => {
    setSettings(next);
    await saveSettings(next);
  };

  const navigate = (section: NavSection) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
  };

  const visibleNavItems = isSuperAdmin
    ? [...NAV_ITEMS, { id: 'admin' as NavSection, label: 'Super Admin', icon: ShieldCheck }]
    : NAV_ITEMS;

  const activeNavLabel = visibleNavItems.find((n) => n.id === activeSection)?.label || 'Dashboard';
  const brandLogoSrc = settings.customLogoDataUrl || DEFAULT_RAMTI_LOGO;

  if (!authReady || (user?.emailVerified && !isSuperAdmin && !registrationReady)) {
    return (
      <div className="min-h-screen bg-[#0C0F14] text-[#9BA6B8] flex items-center justify-center p-6 text-xs font-mono">
        Checking RAMTi workspace access...
      </div>
    );
  }

  if (!user || !user.emailVerified) {
    return (
      <LandingPageView
        onStartGoogleTrial={signInWithGoogle}
        signingIn={signingIn}
        authError={authError}
        signedInEmail={user?.email}
        signedInName={user?.displayName}
        hasUnverifiedEmail={Boolean(user && !user.emailVerified)}
        onSignOut={signOutUser}
      />
    );
  }

  if (!accessState.canAccessWorkstation) {
    return (
      <AccessGateView
        userEmail={user.email || ''}
        userDisplayName={user.displayName || user.email?.split('@')[0] || 'RAMTi Engineer'}
        accessState={accessState}
        registration={registration}
        registrationError={registrationError}
        onRefresh={refreshRegistration}
        onSignOut={signOutUser}
        onSubmitPinRegistration={submitPinRegistration}
      />
    );
  }

  return (
    <div className="min-h-screen flex bg-[#0C0F14] text-[#E6EBF2]">
      {/* Desktop Sidebar Navigation */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-white/8 bg-[#0F131A] z-30">
        <div className="flex items-center gap-3 px-5 h-16 border-b border-white/8 shrink-0">
          <img
            src={brandLogoSrc}
            alt="RAMTi Trademark Emblem"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded object-cover bg-[#0C0F14] shrink-0"
          />
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            RAMTi
          </span>
        </div>

        <nav aria-label="Primary Workstation Navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1A212C] text-white'
                    : 'text-[#9BA6B8] hover:bg-[#131820] hover:text-[#E6EBF2]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-[#C83333]' : 'text-[#6C788B]'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/8 p-4 space-y-2 text-[11px] text-[#6C788B] shrink-0">
          <p className="text-[#9BA6B8] font-medium truncate">
            {activeEcu ? `${activeEcu.brand} ${activeEcu.model}` : 'No Active ECU'}
          </p>
          <p className="font-mono truncate">
            {backendHealth?.geminiConfigured ? 'Gemini Ready' : 'Gemini Key Missing'} ·{' '}
            {ollamaStatus?.reachable ? 'Ollama Up' : 'Ollama Offline'}
          </p>
          <p className="font-mono truncate text-[#9BA6B8]">
            {user ? `Cloud: ${user.email}` : 'Cloud: Local Only'}
          </p>
        </div>
      </aside>

      {/* Mobile / Tablet Slide-out Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-72 max-w-[82vw] flex flex-col bg-[#0F131A] border-r border-white/10 h-full z-10">
            <div className="flex items-center justify-between px-5 h-14 border-b border-white/8">
              <div className="flex items-center gap-2.5">
                <img
                  src={brandLogoSrc}
                  alt="RAMTi Trademark Emblem"
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded object-cover"
                />
                <span className="font-display text-base font-bold text-white">RAMTi</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-[#9BA6B8] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Mobile Workstation Navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors ${
                      active ? 'bg-[#1A212C] text-white' : 'text-[#9BA6B8] hover:bg-[#131820] hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#C83333]' : 'text-[#6C788B]'}`} />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            {accessState.mode === 'trial-active' && (
              <div className="border-t border-white/8 p-4 space-y-2 shrink-0">
                <p className={`font-mono tabular-nums text-xs ${accessState.trial.isWarning ? 'text-amber-300' : 'text-[#9BA6B8]'}`}>
                  Trial: {accessState.trial.formattedRemaining} remaining
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setTrialPinModalOpen(true);
                  }}
                  className="w-full rounded-md bg-[#C83333] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#DC3C3C] min-h-[42px]"
                >
                  {registration?.pinLast4 ? `Update PIN (•••• ${registration.pinLast4})` : 'Complete 8-Digit PIN Registration'}
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar (Single Row, Clean, Opaque Background to Prevent Scroll Bleed) */}
        <header className="sticky top-0 z-20 flex h-14 lg:h-16 items-center justify-between gap-4 border-b border-white/8 bg-[#0C0F14] px-4 lg:px-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 -ml-1.5 text-[#9BA6B8] hover:text-white"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-[#E6EBF2] truncate">
              <span className="text-[#6C788B] hidden sm:inline">RAMTi / </span>
              <span>{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {accessState.mode === 'trial-active' && (
              <>
                <span
                  className={`inline-flex items-center gap-1.5 font-mono tabular-nums text-[11px] sm:text-xs whitespace-nowrap ${
                    accessState.trial.isWarning ? 'text-amber-300' : 'text-[#9BA6B8]'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Trial: {accessState.trial.formattedRemaining}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setTrialPinModalOpen(true)}
                  className="hidden sm:inline-flex rounded-md border border-white/15 bg-[#1A212C] px-3 py-1.5 text-xs font-medium text-[#E6EBF2] hover:bg-[#232C3A] transition-colors whitespace-nowrap shrink-0"
                >
                  {registration?.pinLast4 ? `PIN •••• ${registration.pinLast4}` : 'Complete Registration'}
                </button>
              </>
            )}
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => navigate('assistant')}
              className="rounded-md bg-[#C83333] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#DC3C3C] transition-colors whitespace-nowrap shrink-0"
            >
              AI Console
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-8 max-w-[1380px] w-full mx-auto">
          {accessState.mode === 'trial-active' && accessState.trial.isWarning && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-500/35 bg-[#1A1610] px-4 py-3 text-xs text-amber-200">
              <span>
                Less than 5 minutes left in your 1-hour free trial. Submit your 8-digit PIN for Super Admin approval to keep access active.
              </span>
              <button
                type="button"
                onClick={() => setTrialPinModalOpen(true)}
                className="font-semibold text-white underline underline-offset-4 whitespace-nowrap"
              >
                {registration?.pinLast4 ? 'Review PIN Status' : 'Submit 8-Digit PIN'}
              </button>
            </div>
          )}
          {!hydrated ? (
            <div className="py-20 text-center text-xs text-[#6C788B]">Loading local IndexedDB workspace...</div>
          ) : (
            <>
              {activeSection === 'dashboard' && (
                <DashboardView
                  onNavigate={navigate}
                  activeEcu={activeEcu}
                  ecuCount={ecuRecords.length}
                  files={files}
                  auditLogs={auditLogs}
                  settings={settings}
                  backendHealth={backendHealth}
                  ollamaStatus={ollamaStatus}
                  isOnline={isOnline}
                />
              )}
              {activeSection === 'vehicles' && (
                <VehicleSelectionView
                  records={ecuRecords}
                  activeEcuId={activeEcu?.id || null}
                  onSelectEcu={handleSelectEcu}
                />
              )}
              {activeSection === 'ecu-id' && (
                <EcuIdentificationView
                  files={files}
                  activeEcu={activeEcu}
                  geminiModel={settings.preferredGeminiModel}
                  onLogAction={(action, detail, engine) => handleLogAction(action, detail, 'ecu-id', engine)}
                />
              )}
              {activeSection === 'files' && (
                <FileManagerView
                  files={files}
                  onAddFile={handleAddFile}
                  onDeleteFile={handleDeleteFile}
                  onLogAction={(action, detail, hash) => handleLogAction(action, detail, 'files', undefined, hash)}
                />
              )}
              {activeSection === 'mappacks' && (
                <MapPackAndChecksumView
                  files={files}
                  mapPacks={mapPacks}
                  onSaveMapPack={handleSaveMapPack}
                  onDeleteMapPack={handleDeleteMapPack}
                  onRecordChecksumLog={handleRecordChecksumLog}
                  onLogAudit={(action, detail, engine, hash) =>
                    handleLogAction(action, detail, 'mappacks', engine, hash)
                  }
                  onNavigate={navigate}
                  settings={settings}
                  isOnline={isOnline}
                  geminiConfigured={Boolean(backendHealth?.geminiConfigured)}
                />
              )}
              {activeSection === 'calibration' && (
                <CalibrationWorkbenchView
                  maps={maps}
                  geminiModel={settings.preferredGeminiModel}
                  onLogAction={(action, detail, engine) => handleLogAction(action, detail, 'calibration', engine)}
                />
              )}
              {activeSection === 'performance' && <PerformanceAnalysisView />}
              {activeSection === 'assistant' && (
                <AIAssistantView
                  messages={messages}
                  onAddMessage={handleAddMessage}
                  onClearMessages={handleClearMessages}
                  onSaveReport={handleSaveReport}
                  onLogAction={(action, detail, engine) => handleLogAction(action, detail, 'assistant', engine)}
                  settings={settings}
                  backendHealth={backendHealth}
                  ollamaStatus={ollamaStatus}
                  isOnline={isOnline}
                  activeEcu={activeEcu}
                  files={files}
                />
              )}
              {activeSection === 'knowledge' && <KnowledgeDatabaseView records={ecuRecords} />}
              {activeSection === 'hardware' && (
                <HardwareConnectivityView registry={HARDWARE_COMPATIBILITY_REGISTRY} />
              )}
              {activeSection === 'history' && (
                <ProjectHistoryView
                  auditLogs={auditLogs}
                  reports={reports}
                  syncQueue={syncQueue}
                  onSyncToCloud={handleSyncToCloud}
                  syncingCloud={syncingCloud}
                  cloudSyncStatus={cloudSyncStatus}
                  cloudCounts={cloudCounts}
                />
              )}
              {activeSection === 'settings' && (
                <SettingsView
                  settings={settings}
                  onUpdateSettings={handleUpdateSettings}
                  backendHealth={backendHealth}
                  ollamaStatus={ollamaStatus}
                  onRefreshStatus={() => refreshAIStatus(settings.ollamaEndpoint)}
                  onSyncToCloud={handleSyncToCloud}
                  syncingCloud={syncingCloud}
                  cloudSyncStatus={cloudSyncStatus}
                />
              )}
              {activeSection === 'admin' && isSuperAdmin && (
                <SuperAdminView adminEmail={user.email || ''} />
              )}
            </>
          )}
        </main>
      </div>

      <TrialPinModal
        open={trialPinModalOpen}
        onClose={() => setTrialPinModalOpen(false)}
        defaultName={registration?.displayName || user.displayName || user.email?.split('@')[0] || 'RAMTi Engineer'}
        defaultWorkshop={registration?.workshopName || ''}
        existingPinLast4={registration?.pinLast4}
        onSubmitPinRegistration={submitPinRegistration}
      />

      {/* Offline Connectivity Banner */}
      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-md border border-amber-500/40 bg-[#1A212C] px-3.5 py-2 text-xs font-medium text-amber-200">
          <WifiOff className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
          Offline Mode — Local IndexedDB active; cloud Gemini paused.
        </div>
      )}
    </div>
  );
}
