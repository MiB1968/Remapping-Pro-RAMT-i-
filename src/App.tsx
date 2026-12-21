import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Cable,
  Car,
  ChevronDown,
  Clock,
  Cpu,
  FileCode2,
  FolderTree,
  History,
  KeyRound,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  MessageSquareText,
  Settings as SettingsIcon,
  ShieldCheck,
  UserCircle2,
  WifiOff,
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
  exportLocalBackupJson,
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
  markSyncQueueSynced,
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
import { InstrumentDrawer } from './components/InstrumentDrawer';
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
import { VoiceSystemGuideDock } from './components/VoiceSystemGuideDock';

const DEFAULT_RAMTI_LOGO = '/src/assets/images/ramti_emblem_mark_1797851310784.jpg';

interface NavGroup {
  label: string;
  items: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const BASE_NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workstation',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'vehicles', label: 'Vehicle Selection', icon: Car },
      { id: 'ecu-id', label: 'ECU Identification', icon: Cpu },
    ],
  },
  {
    label: 'ECU & Binaries',
    items: [
      { id: 'files', label: 'ECU File Manager', icon: FileCode2 },
      { id: 'mappacks', label: 'Map Pack & Checksum', icon: FolderTree },
      { id: 'calibration', label: 'Calibration Workbench', icon: Layers },
    ],
  },
  {
    label: 'Analysis & AI',
    items: [
      { id: 'performance', label: 'Performance Analysis', icon: Activity },
      { id: 'assistant', label: 'AI Assistant', icon: MessageSquareText },
      { id: 'knowledge', label: 'Knowledge Database', icon: BookOpen },
    ],
  },
  {
    label: 'System & Access',
    items: [
      { id: 'hardware', label: 'Hardware Connectivity', icon: Cable },
      { id: 'history', label: 'Project History', icon: History },
      { id: 'settings', label: 'Settings', icon: SettingsIcon },
    ],
  },
];

export default function App() {
  const isOnline = useOnlineStatus();
  const {
    authReady,
    user,
    authError,
    signingIn,
    isSuperAdmin,
    canCreateSuperAdmins,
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
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [accountMenuOpen]);

  const refreshAIStatus = useCallback(async (ollamaEndpoint?: string, explicitUserCheck = false) => {
    try {
      const health = await fetchBackendHealth();
      setBackendHealth(health);
    } catch {
      setBackendHealth(null);
    }
    try {
      const ollama = await checkLocalOllama(ollamaEndpoint || DEFAULT_SETTINGS.ollamaEndpoint, {
        allowBrowserLoopback: explicitUserCheck,
      });
      setOllamaStatus(ollama);
    } catch {
      setOllamaStatus(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const [
          savedSettings,
          dbEcus,
          dbFiles,
          dbMapPacks,
          dbChecksumLogs,
          dbMaps,
          dbMsgs,
          dbReports,
          dbLogs,
          dbQueue,
        ] = await Promise.all([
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
      await markSyncQueueSynced();
      const [updatedCounts, updatedQueue] = await Promise.all([
        fetchCloudWorkspaceCounts(user.uid),
        listSyncQueue(),
      ]);
      setCloudCounts(updatedCounts);
      setSyncQueue(updatedQueue);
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

  const [workbenchTab, setWorkbenchTab] = useState<'table' | 'surface' | 'hexdiff'>('table');

  const handleSelectTab = useCallback((tab: string) => {
    const lower = tab.toLowerCase();
    if (lower.includes('3d') || lower.includes('surface')) {
      setWorkbenchTab('surface');
      setActiveSection('mappacks');
    } else if (lower.includes('hex')) {
      setWorkbenchTab('hexdiff');
      setActiveSection('mappacks');
    } else if (lower.includes('table') || lower.includes('2d')) {
      setWorkbenchTab('table');
      setActiveSection('mappacks');
    }
  }, []);

  const handleSelectEcuById = useCallback(
    (ecuId: string) => {
      const found = ecuRecords.find(
        (e) =>
          e.id === ecuId ||
          e.ecuFamily.toLowerCase().includes(ecuId.toLowerCase()) ||
          ecuId.toLowerCase().includes(e.ecuFamily.toLowerCase())
      );
      if (found) {
        setActiveEcu(found);
      }
    },
    [ecuRecords]
  );

  const handleExportBackup = useCallback(async () => {
    try {
      const json = await exportLocalBackupJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `RAMTi_Local_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      await handleLogAction('Database Backup Exported', 'Local IndexedDB backup exported to JSON', 'settings');
    } catch (err) {
      console.error('Failed to export backup', err);
    }
  }, [handleLogAction]);

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    setMobileMenuOpen(false);
    setTrialPinModalOpen(false);
    await signOutUser();
  };

  const navigate = (section: NavSection) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
    setAccountMenuOpen(false);
  };

  const navGroups: NavGroup[] = isSuperAdmin
    ? BASE_NAV_GROUPS.map((group) =>
        group.label === 'System & Access'
          ? {
              ...group,
              items: [...group.items, { id: 'admin' as NavSection, label: 'Super Admin', icon: ShieldCheck }],
            }
          : group
      )
    : BASE_NAV_GROUPS;

  const flatNavItems = navGroups.flatMap((g) => g.items);
  const activeNavLabel = flatNavItems.find((n) => n.id === activeSection)?.label || 'Dashboard';
  const brandLogoSrc = settings.customLogoDataUrl || DEFAULT_RAMTI_LOGO;

  if (!authReady || (user?.emailVerified && !isSuperAdmin && !registrationReady)) {
    return (
      <div className="min-h-screen console-grid-bg text-[#98A4B8] flex items-center justify-center p-6 text-xs font-mono">
        Initializing RAMTi workstation access...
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

  const userDisplayName =
    registration?.displayName || user.displayName || user.email?.split('@')[0] || 'RAMTi Engineer';
  const accessBadgeText = isSuperAdmin
    ? 'Super Admin'
    : accessState.mode === 'approved'
    ? 'Approved'
    : `Trial ${accessState.trial.formattedRemaining}`;

  const renderGroupedNav = (mobile: boolean) => (
    <div className="space-y-4">
      {navGroups.map((group) => (
        <div key={group.label}>
          <p className="px-3 mb-1.5 text-[10px] font-mono font-medium text-[#647185] tracking-[0.06em]">
            {group.label}
          </p>
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`group relative flex w-full items-center gap-2.5 rounded-[2px] px-3 ${
                    mobile ? 'py-2.5 text-[13px] min-h-[42px]' : 'py-1.5 text-[12.5px] min-h-[34px]'
                  } font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#18202C] text-white border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                      : 'border border-transparent text-[#98A4B8] hover:bg-[#121720] hover:text-[#E8EDF4]'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-[#C83333]' : 'text-[#647185] group-hover:text-[#98A4B8]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {active && (
                    <span
                      className="h-1.5 w-1.5 rounded-[1px] bg-[#C83333] shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  const renderAccountFooter = (compact = false) => (
    <div className="border-t border-white/9 bg-[#090D12] p-3 space-y-2.5 shrink-0">
      <div className="space-y-0.5 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#E8EDF4] truncate">{userDisplayName}</span>
          <span
            className={`font-mono tabular-nums text-[10px] shrink-0 ${
              isSuperAdmin
                ? 'text-[#C83333]'
                : accessState.mode === 'approved'
                ? 'text-emerald-400'
                : accessState.trial.isWarning
                ? 'text-amber-300'
                : 'text-[#98A4B8]'
            }`}
          >
            {accessBadgeText}
          </span>
        </div>
        <p className="font-mono text-[10.5px] text-[#647185] truncate">{user.email}</p>
        {!compact && (
          <p className="font-mono text-[10px] text-[#556173] truncate pt-0.5">
            {backendHealth?.geminiConfigured ? 'Gemini Ready' : 'Gemini Key Missing'} ·{' '}
            {ollamaStatus?.reachable ? 'Ollama Up' : 'Ollama Offline'}
          </p>
        )}
      </div>

      {accessState.mode === 'trial-active' && (
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            setTrialPinModalOpen(true);
          }}
          className="instrument-btn-secondary flex w-full items-center justify-center gap-1.5 px-3 py-2 text-[11px] font-medium text-[#E8EDF4] min-h-[36px]"
        >
          <KeyRound className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {registration?.pinLast4 ? `PIN •••• ${registration.pinLast4}` : 'Register 8-Digit PIN'}
          </span>
        </button>
      )}

      <div className="w-full">
        <PWAInstallButton />
      </div>

      <button
        type="button"
        onClick={() => void handleLogout()}
        className="instrument-btn-secondary flex w-full items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#E8EDF4] hover:text-white hover:border-[#C83333]/60 min-h-[38px]"
      >
        <LogOut className="w-3.5 h-3.5 text-[#C83333] shrink-0" aria-hidden="true" />
        <span>Log Out</span>
      </button>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#080B0F] text-[#E8EDF4]">
      {/* Desktop Precision Instrument Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-white/9 bg-[#0D1117] z-30">
        <div className="flex items-center justify-between gap-2 px-4 h-14 border-b border-white/9 bg-[#10151D] shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={brandLogoSrc}
              alt="RAMTi Trademark Emblem"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-[2px] object-cover bg-[#080B0F] border border-white/12 shrink-0"
            />
            <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
              RAMTi
            </span>
          </div>
          <span className="font-mono text-[10px] text-[#647185] whitespace-nowrap">ECU Lab</span>
        </div>

        {/* Active Platform Compact Strip */}
        <div className="border-b border-white/7 bg-[#090D12] px-4 py-2 shrink-0">
          <p className="text-[10px] font-mono text-[#647185]">Active Target</p>
          <p className="text-[11.5px] font-medium text-[#E8EDF4] truncate mt-0.5">
            {activeEcu ? `${activeEcu.brand} ${activeEcu.model}` : 'No Platform Selected'}
          </p>
        </div>

        <nav aria-label="Primary Workstation Navigation" className="flex-1 overflow-y-auto px-2.5 py-3.5">
          {renderGroupedNav(false)}
        </nav>

        {renderAccountFooter(false)}
      </aside>

      {/* Upgraded Mobile / Tablet Slide-Over Navigation Drawer */}
      <InstrumentDrawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        side="left"
        widthClass="max-w-[300px]"
        title="RAMTi"
        subtitle={activeEcu ? `${activeEcu.brand} ${activeEcu.model}` : 'ECU Calibration Workstation'}
        headerLeading={
          <img
            src={brandLogoSrc}
            alt="RAMTi Trademark Emblem"
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-[2px] object-cover bg-[#080B0F] border border-white/12 shrink-0"
          />
        }
        footer={
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#E8EDF4] truncate">{userDisplayName}</span>
              <span className="font-mono tabular-nums text-[10px] text-[#98A4B8] shrink-0">
                {accessBadgeText}
              </span>
            </div>
            <p className="font-mono text-[10.5px] text-[#647185] truncate">{user.email}</p>
            {accessState.mode === 'trial-active' && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setTrialPinModalOpen(true);
                }}
                className="instrument-btn-secondary flex w-full items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E8EDF4] min-h-[42px]"
              >
                <KeyRound className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                {registration?.pinLast4 ? `PIN •••• ${registration.pinLast4}` : 'Register 8-Digit PIN'}
              </button>
            )}

            <div className="w-full">
              <PWAInstallButton />
            </div>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="instrument-btn-secondary flex w-full items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-white hover:border-[#C83333]/60 min-h-[44px]"
            >
              <LogOut className="w-4 h-4 text-[#C83333] shrink-0" aria-hidden="true" />
              Log Out
            </button>
          </div>
        }
      >
        {renderGroupedNav(true)}
      </InstrumentDrawer>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Opaque Machined Console Top Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-white/10 bg-[#0D1117] px-3 sm:px-5 lg:px-7 shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation drawer"
              className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-[2px] border border-white/10 bg-[#121720] text-[#98A4B8] hover:text-white shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 text-[13px] font-medium text-[#E8EDF4] truncate">
              <span className="font-display font-bold text-white hidden sm:inline">RAMTi</span>
              <span className="text-[#4F5A6B] hidden sm:inline">/</span>
              <span className="truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {accessState.mode === 'trial-active' && (
              <span
                className={`hidden md:inline-flex items-center gap-1.5 rounded-[2px] border border-white/9 bg-[#080B0F] px-2.5 py-1 font-mono tabular-nums text-[11px] whitespace-nowrap ${
                  accessState.trial.isWarning ? 'text-amber-300 border-amber-500/40' : 'text-[#98A4B8]'
                }`}
              >
                <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{accessState.trial.formattedRemaining}</span>
              </span>
            )}

            <PWAInstallButton compact />

            <button
              type="button"
              onClick={() => navigate('assistant')}
              className="instrument-btn-primary px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 min-h-[34px]"
            >
              AI Console
            </button>

            {/* Top-Bar Account Dropdown with Logout */}
            <div className="relative" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                aria-label="Open account menu"
                className="instrument-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#E8EDF4] min-h-[34px]"
              >
                <UserCircle2 className="w-4 h-4 text-[#98A4B8] shrink-0" aria-hidden="true" />
                <span className="hidden xl:inline max-w-[120px] truncate">{userDisplayName}</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#647185] shrink-0" aria-hidden="true" />
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  className="console-menu-pop absolute right-0 mt-1.5 w-64 rounded-[3px] border border-white/12 bg-[#11161E] shadow-[0_14px_38px_rgba(0,0,0,0.65)] overflow-hidden z-40"
                >
                  <div className="border-b border-white/8 bg-[#0A0E14] px-3.5 py-3">
                    <p className="text-xs font-semibold text-white truncate">{userDisplayName}</p>
                    <p className="mt-0.5 font-mono text-[10.5px] text-[#8A96A9] truncate">
                      {user.email}
                    </p>
                    <p className="mt-1.5 font-mono tabular-nums text-[10.5px] text-[#98A4B8]">
                      Access: <span className="text-white">{accessBadgeText}</span>
                    </p>
                  </div>
                  <div className="p-1.5 space-y-0.5">
                    {accessState.mode === 'trial-active' && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          setTrialPinModalOpen(true);
                        }}
                        className="flex w-full items-center gap-2 rounded-[2px] px-2.5 py-2 text-xs text-[#E8EDF4] hover:bg-[#1A2230] text-left"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                        <span>{registration?.pinLast4 ? `Update PIN (•••• ${registration.pinLast4})` : 'Complete 8-Digit PIN'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => navigate('settings')}
                      className="flex w-full items-center gap-2 rounded-[2px] px-2.5 py-2 text-xs text-[#E8EDF4] hover:bg-[#1A2230] text-left"
                    >
                      <SettingsIcon className="w-3.5 h-3.5 text-[#8A96A9] shrink-0" aria-hidden="true" />
                      <span>Workstation Settings</span>
                    </button>
                    {isSuperAdmin && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => navigate('admin')}
                        className="flex w-full items-center gap-2 rounded-[2px] px-2.5 py-2 text-xs text-[#E8EDF4] hover:bg-[#1A2230] text-left"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-[#C83333] shrink-0" aria-hidden="true" />
                        <span>Super Admin Queue</span>
                      </button>
                    )}
                    <div className="my-1 border-t border-white/8" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleLogout()}
                      className="flex w-full items-center gap-2 rounded-[2px] px-2.5 py-2 text-xs font-medium text-red-300 hover:bg-[#221316] hover:text-red-200 text-left"
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Log Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main
          className={`flex-1 px-4 py-5 lg:px-6 lg:py-5 w-full mx-auto ${
            activeSection === 'mappacks' ? 'max-w-[1680px]' : 'max-w-[1400px]'
          }`}
        >
          {accessState.mode === 'trial-active' && accessState.trial.isWarning && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-amber-500/40 bg-[#17130C] px-4 py-2.5 text-xs text-amber-200">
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
            <div className="py-20 text-center font-mono text-xs text-[#647185]">
              Loading local IndexedDB workspace...
            </div>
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
                  checksumLogs={checksumLogs}
                  maps={maps}
                  activeEcu={activeEcu}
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
                  centerTab={workbenchTab}
                  onCenterTabChange={setWorkbenchTab}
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
                  onRefreshStatus={() => refreshAIStatus(settings.ollamaEndpoint, true)}
                  onSyncToCloud={handleSyncToCloud}
                  syncingCloud={syncingCloud}
                  cloudSyncStatus={cloudSyncStatus}
                />
              )}
              {activeSection === 'admin' && isSuperAdmin && (
                <SuperAdminView
                  adminEmail={user.email || ''}
                  canCreateSuperAdmins={canCreateSuperAdmins}
                />
              )}
            </>
          )}
        </main>
      </div>

      <TrialPinModal
        open={trialPinModalOpen}
        onClose={() => setTrialPinModalOpen(false)}
        defaultName={userDisplayName}
        defaultWorkshop={registration?.workshopName || ''}
        existingPinLast4={registration?.pinLast4}
        onSubmitPinRegistration={submitPinRegistration}
      />

      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-[2px] border border-amber-500/40 bg-[#121720] px-3.5 py-2 text-xs font-medium text-amber-200 shadow-lg">
          <WifiOff className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
          Offline Mode — Local IndexedDB active; cloud Gemini paused.
        </div>
      )}

      {hydrated && (
        <VoiceSystemGuideDock
          activeSection={activeSection}
          activeEcu={activeEcu}
          files={files}
          mapPacks={mapPacks}
          checksumLogs={checksumLogs}
          syncQueue={syncQueue}
          settings={settings}
          backendHealth={backendHealth}
          ollamaStatus={ollamaStatus}
          isOnline={isOnline}
          isSuperAdmin={isSuperAdmin}
          allEcus={ecuRecords}
          allMaps={maps}
          allReports={reports}
          allAuditLogs={auditLogs}
          userRegistration={registration}
          cloudCounts={cloudCounts || undefined}
          onNavigate={navigate}
          onSelectTab={handleSelectTab}
          onSelectEcu={handleSelectEcuById}
          onDeleteFile={handleDeleteFile}
          onDeleteMapPack={handleDeleteMapPack}
          onClearChat={handleClearMessages}
          onSyncToCloud={handleSyncToCloud}
          onExportBackup={handleExportBackup}
          onLogout={signOutUser}
          onUpdateSettings={handleUpdateSettings}
          onRefreshAIStatus={() => refreshAIStatus(settings.ollamaEndpoint, true)}
          onLogAction={(action, detail, engine) =>
            handleLogAction(action, detail, activeSection, engine)
          }
        />
      )}
    </div>
  );
}
