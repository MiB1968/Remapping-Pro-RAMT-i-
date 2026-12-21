import React, { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Database,
  Download,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import type {
  AppSettings,
  AuditLogEntry,
  HardwareInterfaceSpec,
  SyncQueueItem,
  TechnicalReport,
  VehicleEcuRecord,
} from '../types/ecu';
import type { BackendHealthStatus, OllamaStatus } from '../services/aiService';
import { exportLocalBackupJson } from '../db/indexedDb';
import { useFirebaseAuth } from '../contexts/FirebaseContext';
import { buildGeminiCascadeChain } from '../utils/aiCascade';
import { OllamaSetupGuide } from './OllamaSetupGuide';
import { PWAInstallButton } from './PWAInstallButton';

export const KnowledgeDatabaseView: React.FC<{ records: VehicleEcuRecord[] }> = ({ records }) => (
  <div className="space-y-5">
    <div className="border-b border-white/10 pb-3.5">
      <div className="text-[11px] font-mono text-[#7C8A9F]">
        ANALYSIS &amp; AI <span className="text-white/20 mx-1">/</span> KNOWLEDGE DATABASE
      </div>
      <h1 className="mt-1 font-display text-xl lg:text-2xl font-bold text-white">
        ECU Knowledge Database
      </h1>
      <p className="mt-1 text-xs text-[#98A4B8]">
        Traceable documentation references, verification statuses, and architectural notes across Bosch, Denso, Delphi, Continental, and Siemens/VDO.
      </p>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {records.map((rec) => (
        <article key={rec.id} className="instrument-panel p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#E8EDF4]">
                {rec.ecuManufacturer} · {rec.ecuFamily}
              </h2>
              <p className="mt-0.5 text-xs text-[#98A4B8]">
                {rec.brand} {rec.model} ({rec.productionYear}) · {rec.engineCode}
              </p>
            </div>
            <span
              className={`font-mono text-[10.5px] uppercase font-semibold shrink-0 ${
                rec.verificationStatus === 'verified' ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {rec.verificationStatus === 'verified' ? 'Verified' : 'Partial'}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-[#98A4B8]">{rec.notes}</p>
          <div className="pt-2 border-t border-white/8 text-[11px] font-mono text-[#647185]">
            Source: {rec.sourceReference} · {rec.documentVersion}
          </div>
        </article>
      ))}
    </div>
  </div>
);

export const HardwareConnectivityView: React.FC<{ registry: HardwareInterfaceSpec[] }> = ({
  registry,
}) => (
  <div className="space-y-5">
    <div className="border-b border-white/10 pb-3.5">
      <div className="text-[11px] font-mono text-[#7C8A9F]">
        SYSTEM &amp; ACCESS <span className="text-white/20 mx-1">/</span> HARDWARE CONNECTIVITY
      </div>
      <h1 className="mt-1 font-display text-xl lg:text-2xl font-bold text-white">
        Hardware Connectivity
      </h1>
      <p className="mt-1 text-xs text-[#98A4B8]">
        Expandable communication architecture strictly separating diagnostic scan, ECU ID, read operations, binary transfer, calibration analysis, and programming.
      </p>
    </div>

    <div className="flex items-start gap-2.5 rounded-[2px] border border-[#C83333]/45 bg-[#1B1113] px-4 py-3 text-xs text-red-200">
      <ShieldAlert className="w-4 h-4 text-[#C83333] shrink-0 mt-0.5" aria-hidden="true" />
      <p>
        Automatic browser-based ECU flashing is intentionally blocked. Never attempt to read or write full flash memory with a generic OBD-II adapter. Use vendor-validated native programming software with stabilized battery voltage.
      </p>
    </div>

    <div className="instrument-panel overflow-x-auto">
      <table className="w-full text-left text-xs border-collapse">
        <thead className="border-b border-white/10 bg-[#151B25] text-[10px] font-mono uppercase text-[#7C8A9F]">
          <tr>
            <th className="py-2.5 px-4 font-semibold">Interface / Device</th>
            <th className="py-2.5 px-3 font-semibold text-center">Diag</th>
            <th className="py-2.5 px-3 font-semibold text-center">ECU ID</th>
            <th className="py-2.5 px-3 font-semibold text-center">Read</th>
            <th className="py-2.5 px-3 font-semibold text-center">BIN Transfer</th>
            <th className="py-2.5 px-4 font-semibold">Programming Gate</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/8 bg-[#0D1117]">
          {registry.map((item) => (
            <tr key={item.id} className="hover:bg-[#141B26] transition-colors">
              <td className="py-3.5 px-4">
                <p className="font-semibold text-[#E8EDF4]">{item.deviceName}</p>
                <p className="mt-0.5 text-[#98A4B8] font-mono text-[11px]">
                  {item.supportedProtocols.join(' · ')}
                </p>
                <p className="mt-1 text-[11px] text-[#647185]">{item.safetyNotes}</p>
              </td>
              <td className="py-3.5 px-3 text-center font-mono text-[#E8EDF4]">{item.capabilities.diagnosticComm ? 'YES' : 'NO'}</td>
              <td className="py-3.5 px-3 text-center font-mono text-[#E8EDF4]">{item.capabilities.ecuIdentification ? 'YES' : 'NO'}</td>
              <td className="py-3.5 px-3 text-center font-mono text-[#E8EDF4]">{item.capabilities.readOperation ? 'YES' : 'NO'}</td>
              <td className="py-3.5 px-3 text-center font-mono text-[#E8EDF4]">{item.capabilities.binaryTransfer ? 'YES' : 'NO'}</td>
              <td className="py-3.5 px-4 font-mono text-[11px] font-medium">
                {item.capabilities.programmingFlashing === 'not-supported' ? (
                  <span className="text-red-400">NOT SUPPORTED</span>
                ) : item.capabilities.programmingFlashing === 'blocked-safety-gate' ? (
                  <span className="text-amber-300">BLOCKED (SAFETY GATE)</span>
                ) : (
                  <span className="text-[#E8EDF4]">EXTERNAL VALIDATED TOOL ONLY</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

export const ProjectHistoryView: React.FC<{
  auditLogs: AuditLogEntry[];
  reports: TechnicalReport[];
  syncQueue: SyncQueueItem[];
  onSyncToCloud: () => Promise<void>;
  syncingCloud: boolean;
  cloudSyncStatus: string | null;
  cloudCounts: { ecuRecords: number; mapPacks: number; reports: number; checksumLogs: number } | null;
}> = ({ auditLogs, reports, syncQueue, onSyncToCloud, syncingCloud, cloudSyncStatus, cloudCounts }) => {
  const { authReady, user, authError, signingIn, signInWithGoogle, signOutUser } = useFirebaseAuth();
  const pendingSyncCount = syncQueue.filter((item) => item.status !== 'synced').length;
  const syncedQueueCount = syncQueue.length - pendingSyncCount;

  return (
  <div className="space-y-5">
    <div className="border-b border-white/10 pb-3.5">
      <div className="text-[11px] font-mono text-[#7C8A9F]">
        SYSTEM &amp; ACCESS <span className="text-white/20 mx-1">/</span> PROJECT HISTORY
      </div>
      <h1 className="mt-1 font-display text-xl lg:text-2xl font-bold text-white">
        Project History &amp; Audit Logs
      </h1>
      <p className="mt-1 text-xs text-[#98A4B8]">
        Traceable local IndexedDB audit log, generated AI engineering reports, and Firestore cloud synchronization status.
      </p>
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-7 space-y-2.5">
        <h2 className="text-xs font-mono uppercase text-[#98A4B8]">
          Audit Trail ({auditLogs.length})
        </h2>
        <div className="instrument-panel divide-y divide-white/8 overflow-hidden">
          {auditLogs.length === 0 ? (
            <p className="p-6 text-xs font-mono text-[#647185]">No events recorded yet.</p>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="p-3.5 text-xs bg-[#0D1117] hover:bg-[#141B26] transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#E8EDF4]">{log.action}</span>
                  <span className="font-mono tabular-nums text-[11px] text-[#647185]">
                    {new Date(log.timestamp).toLocaleString()}
                  </span>
                </div>
                <p className="mt-1 text-[#98A4B8]">{log.detail}</p>
                {(log.engine || log.integrityHash) && (
                  <p className="mt-1 font-mono text-[11px] text-[#647185]">
                    {log.engine ? `Engine: ${log.engine}` : ''}
                    {log.engine && log.integrityHash ? ' · ' : ''}
                    {log.integrityHash ? `SHA-256: ${log.integrityHash.slice(0, 20)}…` : ''}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      <div className="lg:col-span-5 space-y-5">
        <div className="space-y-2.5">
          <h2 className="text-xs font-mono uppercase text-[#98A4B8]">
            Saved Technical Reports ({reports.length})
          </h2>
          <div className="instrument-panel divide-y divide-white/8 overflow-hidden">
            {reports.length === 0 ? (
              <p className="p-5 text-xs text-[#647185]">Generate reports in the AI Assistant module.</p>
            ) : (
              reports.map((r) => (
                <div key={r.id} className="p-3.5 text-xs bg-[#0D1117]">
                  <p className="font-semibold text-[#E8EDF4]">{r.title}</p>
                  <p className="mt-0.5 text-[#98A4B8]">
                    {r.engineUsed === 'gemini' ? 'Google Gemini' : 'Ollama'} ({r.modelUsed}) ·{' '}
                    <span className={r.verificationStatus === 'reviewed' ? 'text-emerald-400' : 'text-amber-300'}>
                      {r.verificationStatus === 'reviewed' ? 'Reviewed' : 'Draft Requires Review'}
                    </span>
                  </p>
                  <p className="mt-1 font-mono tabular-nums text-[11px] text-[#647185]">
                    {new Date(r.createdAt).toLocaleString()}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="space-y-2.5">
          <h2 className="text-xs font-mono uppercase text-[#98A4B8] flex items-center gap-2">
            <Database className="w-3.5 h-3.5 text-[#C83333]" aria-hidden="true" />
            Firebase Cloud Sync ({pendingSyncCount} pending · {syncedQueueCount} synced)
          </h2>
          <div className="instrument-panel p-4 text-xs text-[#98A4B8] space-y-3">
            {!authReady ? (
              <p className="font-mono text-[#647185]">Checking Firebase Authentication state...</p>
            ) : !user ? (
              <>
                <p>
                  Local IndexedDB records remain available offline. Sign in with Google to synchronize ECU records, imported map pack summaries, reports, and checksum logs to Firestore.
                </p>
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  disabled={signingIn}
                  className="instrument-btn-primary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  {signingIn ? 'Signing in...' : 'Sign in with Google'}
                </button>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#E8EDF4] truncate">
                      {user.displayName || user.email}
                    </p>
                    <p className="text-[11px] font-mono text-[#647185] truncate">{user.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={signOutUser}
                    className="instrument-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#E8EDF4] shrink-0"
                  >
                    <LogOut className="w-3 h-3" aria-hidden="true" />
                    Log Out
                  </button>
                </div>

                {cloudCounts && (
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/8 font-mono tabular-nums text-[11px]">
                    <div className="instrument-well px-2.5 py-1.5">
                      ECU Records: <span className="text-white">{cloudCounts.ecuRecords}</span>
                    </div>
                    <div className="instrument-well px-2.5 py-1.5">
                      Map Packs: <span className="text-white">{cloudCounts.mapPacks}</span>
                    </div>
                    <div className="instrument-well px-2.5 py-1.5">
                      Reports: <span className="text-white">{cloudCounts.reports}</span>
                    </div>
                    <div className="instrument-well px-2.5 py-1.5">
                      Checksum Logs: <span className="text-white">{cloudCounts.checksumLogs}</span>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={onSyncToCloud}
                  disabled={syncingCloud}
                  className="instrument-btn-primary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                  {syncingCloud ? 'Syncing to Firestore...' : 'Sync Local Workspace to Cloud'}
                </button>
              </>
            )}

            {authError && <p className="text-red-300 text-[11px]">{authError}</p>}
            {cloudSyncStatus && <p className="text-emerald-300 text-[11px]">{cloudSyncStatus}</p>}
          </div>
        </div>
      </div>
    </div>
  </div>
  );
};

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  backendHealth: BackendHealthStatus | null;
  ollamaStatus: OllamaStatus | null;
  onRefreshStatus: () => Promise<void>;
  onSyncToCloud: () => Promise<void>;
  syncingCloud: boolean;
  cloudSyncStatus: string | null;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  backendHealth,
  ollamaStatus,
  onRefreshStatus,
  onSyncToCloud,
  syncingCloud,
  cloudSyncStatus,
}) => {
  const { authReady, user, authError, signingIn, signInWithGoogle, signOutUser } = useFirebaseAuth();
  const [checking, setChecking] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);

  const handleRefresh = async () => {
    setChecking(true);
    try {
      await onRefreshStatus();
    } finally {
      setChecking(false);
    }
  };

  const handleBackup = async () => {
    setLogoError(null);
    try {
      const json = await exportLocalBackupJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `RAMTi_Local_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Unable to export local backup JSON.');
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError(null);
    if (file.size > 2 * 1024 * 1024) {
      setLogoError('Trademark image must be 2 MB or smaller.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      onUpdateSettings({ ...settings, customLogoDataUrl: String(reader.result || '') });
    };
    reader.onerror = () => {
      setLogoError(`Unable to read image file "${file.name}".`);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-3.5">
        <div>
          <div className="text-[11px] font-mono text-[#7C8A9F]">
            SYSTEM &amp; ACCESS <span className="text-white/20 mx-1">/</span> SETTINGS
          </div>
          <h1 className="mt-1 font-display text-xl lg:text-2xl font-bold text-white">Settings</h1>
          <p className="mt-1 text-xs text-[#98A4B8]">
            AI routing configuration, local Ollama connection, RAMTi trademark identity, local IndexedDB backups, and PWA installation.
          </p>
        </div>
        <PWAInstallButton />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* AI Orchestration Settings */}
        <section className="instrument-panel space-y-4 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#E8EDF4]">Hybrid AI Routing</h2>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={checking}
              className="instrument-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] text-[#98A4B8] hover:text-white"
            >
              <RefreshCw className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`} />
              Check Connectivity
            </button>
          </div>

          <div className="instrument-well grid grid-cols-2 gap-3 text-xs p-3">
            <div>
              <p className="text-[10px] font-mono text-[#647185]">BACKEND GEMINI</p>
              <p className={`mt-0.5 font-semibold ${backendHealth?.geminiConfigured ? 'text-emerald-400' : 'text-amber-300'}`}>
                {backendHealth?.geminiConfigured ? 'Configured on Server' : 'Key Not Detected'}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-mono text-[#647185]">LOCAL OLLAMA</p>
              <p className={`mt-0.5 font-semibold ${ollamaStatus?.reachable ? 'text-emerald-400' : 'text-[#98A4B8]'}`}>
                {ollamaStatus?.reachable ? `Reachable (${ollamaStatus.models.length} models)` : 'Not Reachable'}
              </p>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label htmlFor="set-route" className="block text-[11px] font-mono uppercase text-[#98A4B8]">
                Routing Mode
              </label>
              <select
                id="set-route"
                value={settings.routingMode}
                onChange={(e) => onUpdateSettings({ ...settings, routingMode: e.target.value as AppSettings['routingMode'] })}
                className="instrument-well mt-1 w-full px-3 py-2 text-[#E8EDF4] focus:border-[#C83333] focus:outline-none"
              >
                <option value="auto">Auto (Gemini primary · Ollama local/offline)</option>
                <option value="gemini-only">Gemini Only (Cloud required)</option>
                <option value="ollama-only">Ollama Only (Local loopback required)</option>
              </select>
            </div>

            <div>
              <label htmlFor="set-gmodel" className="block text-[11px] font-mono uppercase text-[#98A4B8]">
                Preferred Gemini Model (Server-Side)
              </label>
              <select
                id="set-gmodel"
                value={settings.preferredGeminiModel}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    preferredGeminiModel: e.target.value as AppSettings['preferredGeminiModel'],
                  })
                }
                className="instrument-well mt-1 w-full px-3 py-2 font-mono text-[#E8EDF4] focus:border-[#C83333] focus:outline-none"
              >
                <option value="gemini-helium">gemini-helium (Primary Pre-Model)</option>
                <option value="gemini-4-hydrogen">gemini-4-hydrogen (Secondary Pre-Model)</option>
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Fast Lightweight Pre-Model)</option>
              </select>
            </div>

            <div className="instrument-well p-3 space-y-2">
              <label className="flex items-center gap-2.5 text-[#E8EDF4]">
                <input
                  type="checkbox"
                  checked={settings.enableGeminiCascade !== false}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, enableGeminiCascade: e.target.checked })
                  }
                  className="accent-[#C83333]"
                />
                Auto-cascade across Gemini pre-models when tokens/quota run out
              </label>
              <p className="font-mono text-[10.5px] text-[#98A4B8]">
                Active Failover Order:{' '}
                {buildGeminiCascadeChain(
                  settings.preferredGeminiModel,
                  settings.enableGeminiCascade !== false
                ).join(' -> ')}{' '}
                -&gt; Ollama ({settings.ollamaModel})
              </p>
            </div>

            <div>
              <label htmlFor="set-ollama-url" className="block text-[11px] font-mono uppercase text-[#98A4B8]">
                Local Ollama Endpoint (Loopback Only)
              </label>
              <input
                id="set-ollama-url"
                type="text"
                value={settings.ollamaEndpoint}
                onChange={(e) => onUpdateSettings({ ...settings, ollamaEndpoint: e.target.value })}
                className="instrument-well mt-1 w-full px-3 py-2 font-mono text-[#E8EDF4] focus:border-[#C83333] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="set-ollama-model" className="block text-[11px] font-mono uppercase text-[#98A4B8]">
                Preferred Ollama Model
              </label>
              <input
                id="set-ollama-model"
                type="text"
                value={settings.ollamaModel}
                onChange={(e) => onUpdateSettings({ ...settings, ollamaModel: e.target.value })}
                placeholder="e.g. llama3.1:8b, qwen2.5:7b"
                className="instrument-well mt-1 w-full px-3 py-2 font-mono text-[#E8EDF4] focus:border-[#C83333] focus:outline-none"
              />
            </div>

            <label className="flex items-center gap-2.5 pt-1 text-[#E8EDF4]">
              <input
                type="checkbox"
                checked={settings.allowOfflineFallback}
                onChange={(e) => onUpdateSettings({ ...settings, allowOfflineFallback: e.target.checked })}
                className="accent-[#C83333]"
              />
              Proceed to Local Ollama after Gemini pre-models exhaust tokens or offline
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/8">
              <label className="flex items-center gap-2.5 text-[#E8EDF4]">
                <input
                  type="checkbox"
                  checked={settings.voiceAutoSpeak}
                  onChange={(e) => onUpdateSettings({ ...settings, voiceAutoSpeak: e.target.checked })}
                  className="accent-[#C83333]"
                />
                Voice Guide auto-speak replies
              </label>
              <div>
                <label htmlFor="set-voice" className="block text-[10px] font-mono uppercase text-[#98A4B8]">
                  Voice Guide TTS Persona
                </label>
                <select
                  id="set-voice"
                  value={settings.geminiVoiceName}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      geminiVoiceName: e.target.value as AppSettings['geminiVoiceName'],
                    })
                  }
                  className="instrument-well mt-1 w-full px-2.5 py-1.5 font-mono text-[#E8EDF4]"
                >
                  <option value="Kore">Kore</option>
                  <option value="Puck">Puck</option>
                  <option value="Charon">Charon</option>
                  <option value="Fenrir">Fenrir</option>
                  <option value="Zephyr">Zephyr</option>
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* Branding & Local Data Backup */}
        <section className="instrument-panel space-y-5 p-5">
          <div>
            <h2 className="text-sm font-semibold text-[#E8EDF4]">RAMTi Official Trademark Artwork</h2>
            <p className="mt-1 text-xs text-[#98A4B8]">
              Upload your original RAMTi trademark PNG or SVG to replace the default emblem while preserving exact proportions and colors across the local workspace.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label className="instrument-btn-secondary inline-flex cursor-pointer items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#E8EDF4]">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Upload Custom Logo
                <input type="file" accept="image/png,image/svg+xml,image/jpeg,image/webp" onChange={handleLogoUpload} className="hidden" />
              </label>
              {settings.customLogoDataUrl && (
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, customLogoDataUrl: undefined })}
                  className="text-xs text-[#98A4B8] hover:text-white"
                >
                  Restore Default Emblem
                </button>
              )}
            </div>
            {logoError && (
              <p role="alert" className="mt-2 text-xs text-red-300">
                {logoError}
              </p>
            )}
          </div>

          <div className="border-t border-white/10 pt-4">
            <h2 className="text-sm font-semibold text-[#E8EDF4]">Local Database Backup &amp; Integrity</h2>
            <p className="mt-1 text-xs text-[#98A4B8]">
              Export ECU metadata, SHA-256 file hashes, AI conversation history, audit logs, and technical reports stored in IndexedDB.
            </p>
            <button
              type="button"
              onClick={handleBackup}
              className="instrument-btn-primary mt-3 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export Local Backup JSON
            </button>
          </div>

          <div className="border-t border-white/10 pt-4 space-y-2.5">
            <h2 className="text-sm font-semibold text-[#E8EDF4]">Firebase Account &amp; Cloud Sync</h2>
            <p className="text-xs text-[#98A4B8]">
              Sign in with Google to back up ECU records, map pack metadata summaries, reports, and checksum logs to your private Firestore space.
            </p>
            {!authReady ? (
              <p className="text-xs font-mono text-[#647185]">Checking auth session...</p>
            ) : !user ? (
              <button
                type="button"
                onClick={signInWithGoogle}
                disabled={signingIn}
                className="instrument-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                {signingIn ? 'Signing in...' : 'Sign in with Google'}
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs text-[#E8EDF4] font-mono truncate max-w-[220px]">
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={onSyncToCloud}
                  disabled={syncingCloud}
                  className="instrument-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                  {syncingCloud ? 'Syncing...' : 'Sync Now'}
                </button>
                <button
                  type="button"
                  onClick={signOutUser}
                  className="instrument-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E8EDF4]"
                >
                  <LogOut className="w-3.5 h-3.5 text-[#C83333]" aria-hidden="true" />
                  Log Out
                </button>
              </div>
            )}
            {authError && <p className="text-xs text-red-300">{authError}</p>}
            {cloudSyncStatus && <p className="text-xs text-emerald-300">{cloudSyncStatus}</p>}
          </div>

          <div className="border-t border-white/10 pt-4 text-xs text-[#98A4B8] flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              API credentials remain exclusively on the backend server via environment configuration and are never requested or exposed in the browser UI.
            </p>
          </div>
        </section>
      </div>

      <section className="instrument-panel p-5">
        <OllamaSetupGuide
          settings={settings}
          ollamaStatus={ollamaStatus}
          onRefreshStatus={onRefreshStatus}
          onUpdateSettings={onUpdateSettings}
        />
      </section>
    </div>
  );
};
