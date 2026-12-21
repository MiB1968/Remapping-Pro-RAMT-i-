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
import { PWAInstallButton } from './PWAInstallButton';

export const KnowledgeDatabaseView: React.FC<{ records: VehicleEcuRecord[] }> = ({ records }) => (
  <div className="space-y-6">
    <div className="border-b border-white/10 pb-5">
      <h1 className="text-2xl font-bold text-[#E6EBF2]">ECU Knowledge Database</h1>
      <p className="mt-1 text-sm text-[#9BA6B8]">
        Traceable documentation references, verification statuses, and architectural notes across Bosch, Denso, Delphi, Continental, and Siemens/VDO.
      </p>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {records.map((rec) => (
        <article key={rec.id} className="rounded-lg border border-white/10 bg-[#131820] p-5 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#E6EBF2]">
                {rec.ecuManufacturer} · {rec.ecuFamily}
              </h2>
              <p className="mt-0.5 text-xs text-[#9BA6B8]">
                {rec.brand} {rec.model} ({rec.productionYear}) · {rec.engineCode}
              </p>
            </div>
            <span
              className={`text-[11px] font-medium shrink-0 ${
                rec.verificationStatus === 'verified' ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {rec.verificationStatus === 'verified' ? 'Verified' : 'Partial'}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-[#9BA6B8]">{rec.notes}</p>
          <div className="pt-2 border-t border-white/8 text-[11px] font-mono text-[#6C788B]">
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
  <div className="space-y-6">
    <div className="border-b border-white/10 pb-5">
      <h1 className="text-2xl font-bold text-[#E6EBF2]">Hardware Connectivity</h1>
      <p className="mt-1 text-sm text-[#9BA6B8]">
        Expandable communication architecture strictly separating diagnostic scan, ECU ID, read operations, binary transfer, calibration analysis, and programming.
      </p>
    </div>

    <div className="flex items-start gap-2.5 rounded-md border border-red-500/35 bg-red-950/25 px-4 py-3 text-xs text-red-200">
      <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
      <p>
        Automatic browser-based ECU flashing is intentionally blocked. Never attempt to read or write full flash memory with a generic OBD-II adapter. Use vendor-validated native programming software with stabilized battery voltage.
      </p>
    </div>

    <div className="overflow-x-auto rounded-lg border border-white/10 bg-[#131820]">
      <table className="w-full text-left text-xs border-collapse">
        <thead className="border-b border-white/10 text-[#9BA6B8]">
          <tr>
            <th className="py-3 px-4 font-semibold">Interface / Device</th>
            <th className="py-3 px-3 font-semibold text-center">Diag</th>
            <th className="py-3 px-3 font-semibold text-center">ECU ID</th>
            <th className="py-3 px-3 font-semibold text-center">Read</th>
            <th className="py-3 px-3 font-semibold text-center">BIN Transfer</th>
            <th className="py-3 px-4 font-semibold">Programming Gate</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/8">
          {registry.map((item) => (
            <tr key={item.id}>
              <td className="py-4 px-4">
                <p className="font-semibold text-[#E6EBF2]">{item.deviceName}</p>
                <p className="mt-0.5 text-[#9BA6B8] font-mono text-[11px]">
                  {item.supportedProtocols.join(' · ')}
                </p>
                <p className="mt-1 text-[11px] text-[#6C788B]">{item.safetyNotes}</p>
              </td>
              <td className="py-4 px-3 text-center text-[#E6EBF2]">{item.capabilities.diagnosticComm ? 'Yes' : 'No'}</td>
              <td className="py-4 px-3 text-center text-[#E6EBF2]">{item.capabilities.ecuIdentification ? 'Yes' : 'No'}</td>
              <td className="py-4 px-3 text-center text-[#E6EBF2]">{item.capabilities.readOperation ? 'Yes' : 'No'}</td>
              <td className="py-4 px-3 text-center text-[#E6EBF2]">{item.capabilities.binaryTransfer ? 'Yes' : 'No'}</td>
              <td className="py-4 px-4 font-medium">
                {item.capabilities.programmingFlashing === 'not-supported' ? (
                  <span className="text-red-400">Not Supported</span>
                ) : item.capabilities.programmingFlashing === 'blocked-safety-gate' ? (
                  <span className="text-amber-400">Blocked (Safety Gate)</span>
                ) : (
                  <span className="text-[#E6EBF2]">External Validated Tool Only</span>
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

  return (
  <div className="space-y-6">
    <div className="border-b border-white/10 pb-5">
      <h1 className="text-2xl font-bold text-[#E6EBF2]">Project History & Audit Logs</h1>
      <p className="mt-1 text-sm text-[#9BA6B8]">
        Traceable local IndexedDB audit log, generated AI engineering reports, and pending Firebase cloud synchronization queue.
      </p>
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 space-y-3">
        <h2 className="text-sm font-semibold text-[#E6EBF2]">Audit Trail ({auditLogs.length})</h2>
        <div className="divide-y divide-white/8 rounded-lg border border-white/10 bg-[#131820]">
          {auditLogs.length === 0 ? (
            <p className="p-6 text-xs text-[#6C788B]">No events recorded yet.</p>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#E6EBF2]">{log.action}</span>
                  <span className="font-mono tabular-nums text-[#6C788B]">
                    {new Date(log.timestamp).toLocaleString()}
                  </span>
                </div>
                <p className="mt-1 text-[#9BA6B8]">{log.detail}</p>
                {(log.engine || log.integrityHash) && (
                  <p className="mt-1 font-mono text-[11px] text-[#6C788B]">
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

      <div className="lg:col-span-5 space-y-6">
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-[#E6EBF2]">Saved Technical Reports ({reports.length})</h2>
          <div className="divide-y divide-white/8 rounded-lg border border-white/10 bg-[#131820]">
            {reports.length === 0 ? (
              <p className="p-5 text-xs text-[#6C788B]">Generate reports in the AI Assistant module.</p>
            ) : (
              reports.map((r) => (
                <div key={r.id} className="p-4 text-xs">
                  <p className="font-semibold text-[#E6EBF2]">{r.title}</p>
                  <p className="mt-0.5 text-[#9BA6B8]">
                    {r.engineUsed === 'gemini' ? 'Google Gemini' : 'Ollama'} ({r.modelUsed}) · Draft Requires Review
                  </p>
                  <p className="mt-1 font-mono tabular-nums text-[11px] text-[#6C788B]">
                    {new Date(r.createdAt).toLocaleString()}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-[#E6EBF2] flex items-center gap-2">
            <Database className="w-4 h-4 text-[#C83333]" aria-hidden="true" />
            Firebase Cloud Sync ({syncQueue.length} local queued)
          </h2>
          <div className="rounded-lg border border-white/10 bg-[#131820] p-4 text-xs text-[#9BA6B8] space-y-3">
            {!authReady ? (
              <p>Checking Firebase Authentication state...</p>
            ) : !user ? (
              <>
                <p>
                  Local IndexedDB records remain available offline. Sign in with Google to synchronize ECU records, imported map pack summaries, reports, and checksum logs to Firestore.
                </p>
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2 rounded-md bg-[#C83333] hover:bg-[#DC3C3C] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  {signingIn ? 'Signing in...' : 'Sign in with Google'}
                </button>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#E6EBF2] truncate">
                      {user.displayName || user.email}
                    </p>
                    <p className="text-[11px] font-mono text-[#6C788B] truncate">{user.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={signOutUser}
                    className="inline-flex items-center gap-1 rounded-md border border-white/12 bg-[#1A212C] hover:bg-[#232C3A] px-2.5 py-1.5 text-[11px] font-medium text-[#E6EBF2] shrink-0"
                  >
                    <LogOut className="w-3 h-3" aria-hidden="true" />
                    Sign out
                  </button>
                </div>

                {cloudCounts && (
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/8 font-mono tabular-nums text-[11px]">
                    <div>ECU Records: <span className="text-white">{cloudCounts.ecuRecords}</span></div>
                    <div>Map Packs: <span className="text-white">{cloudCounts.mapPacks}</span></div>
                    <div>Reports: <span className="text-white">{cloudCounts.reports}</span></div>
                    <div>Checksum Logs: <span className="text-white">{cloudCounts.checksumLogs}</span></div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={onSyncToCloud}
                  disabled={syncingCloud}
                  className="inline-flex items-center gap-2 rounded-md bg-[#C83333] hover:bg-[#DC3C3C] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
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

  const handleRefresh = async () => {
    setChecking(true);
    try {
      await onRefreshStatus();
    } finally {
      setChecking(false);
    }
  };

  const handleBackup = async () => {
    const json = await exportLocalBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `RAMTi_Local_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onUpdateSettings({ ...settings, customLogoDataUrl: String(reader.result || '') });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-[#E6EBF2]">Settings</h1>
          <p className="mt-1 text-sm text-[#9BA6B8]">
            AI routing configuration, local Ollama connection, RAMTi trademark identity, local IndexedDB backups, and PWA installation.
          </p>
        </div>
        <PWAInstallButton />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* AI Orchestration Settings */}
        <section className="space-y-4 rounded-lg border border-white/10 bg-[#131820] p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#E6EBF2]">Hybrid AI Routing</h2>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={checking}
              className="inline-flex items-center gap-1.5 text-xs text-[#9BA6B8] hover:text-white"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              Check Connectivity
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs rounded-md border border-white/8 bg-[#0C0F14] p-3">
            <div>
              <p className="text-[#6C788B]">Backend Gemini</p>
              <p className={`mt-0.5 font-semibold ${backendHealth?.geminiConfigured ? 'text-emerald-400' : 'text-amber-400'}`}>
                {backendHealth?.geminiConfigured ? 'Configured on Server' : 'Key Not Detected'}
              </p>
            </div>
            <div>
              <p className="text-[#6C788B]">Local Ollama</p>
              <p className={`mt-0.5 font-semibold ${ollamaStatus?.reachable ? 'text-emerald-400' : 'text-[#9BA6B8]'}`}>
                {ollamaStatus?.reachable ? `Reachable (${ollamaStatus.models.length} models)` : 'Not Reachable'}
              </p>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label htmlFor="set-route" className="block text-[#9BA6B8]">Routing Mode</label>
              <select
                id="set-route"
                value={settings.routingMode}
                onChange={(e) => onUpdateSettings({ ...settings, routingMode: e.target.value as AppSettings['routingMode'] })}
                className="mt-1 w-full rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2 text-[#E6EBF2]"
              >
                <option value="auto">Auto (Gemini primary · Ollama local/offline)</option>
                <option value="gemini-only">Gemini Only (Cloud required)</option>
                <option value="ollama-only">Ollama Only (Local loopback required)</option>
              </select>
            </div>

            <div>
              <label htmlFor="set-gmodel" className="block text-[#9BA6B8]">Preferred Gemini Model (Server-Side)</label>
              <select
                id="set-gmodel"
                value={settings.preferredGeminiModel}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    preferredGeminiModel: e.target.value as AppSettings['preferredGeminiModel'],
                  })
                }
                className="mt-1 w-full rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2 font-mono text-[#E6EBF2]"
              >
                <option value="gemini-helium">gemini-helium (Recommended Reasoning & Calibration)</option>
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Fast Lightweight Queries)</option>
              </select>
            </div>

            <div>
              <label htmlFor="set-ollama-url" className="block text-[#9BA6B8]">Local Ollama Endpoint (Loopback Only)</label>
              <input
                id="set-ollama-url"
                type="text"
                value={settings.ollamaEndpoint}
                onChange={(e) => onUpdateSettings({ ...settings, ollamaEndpoint: e.target.value })}
                className="mt-1 w-full rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2 font-mono text-[#E6EBF2]"
              />
            </div>

            <div>
              <label htmlFor="set-ollama-model" className="block text-[#9BA6B8]">Preferred Ollama Model</label>
              <input
                id="set-ollama-model"
                type="text"
                value={settings.ollamaModel}
                onChange={(e) => onUpdateSettings({ ...settings, ollamaModel: e.target.value })}
                placeholder="e.g. llama3.1:8b, qwen2.5:7b"
                className="mt-1 w-full rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2 font-mono text-[#E6EBF2]"
              />
            </div>

            <label className="flex items-center gap-2.5 pt-1 text-[#E6EBF2]">
              <input
                type="checkbox"
                checked={settings.allowOfflineFallback}
                onChange={(e) => onUpdateSettings({ ...settings, allowOfflineFallback: e.target.checked })}
                className="accent-[#C83333]"
              />
              Allow Ollama fallback for supported text reasoning when Gemini is offline
            </label>
          </div>
        </section>

        {/* Branding & Local Data Backup */}
        <section className="space-y-5 rounded-lg border border-white/10 bg-[#131820] p-5">
          <div>
            <h2 className="text-sm font-semibold text-[#E6EBF2]">RAMTi Official Trademark Artwork</h2>
            <p className="mt-1 text-xs text-[#9BA6B8]">
              Upload your original RAMTi trademark PNG or SVG to replace the default emblem while preserving exact proportions and colors across the local workspace.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-white/15 bg-[#1A212C] px-3.5 py-2 text-xs font-medium text-[#E6EBF2] hover:bg-[#232C3A]">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Upload Custom Logo
                <input type="file" accept="image/png,image/svg+xml,image/jpeg,image/webp" onChange={handleLogoUpload} className="hidden" />
              </label>
              {settings.customLogoDataUrl && (
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, customLogoDataUrl: undefined })}
                  className="text-xs text-[#9BA6B8] hover:text-white"
                >
                  Restore Default Emblem
                </button>
              )}
            </div>
          </div>

          <div className="border-t border-white/10 pt-4">
            <h2 className="text-sm font-semibold text-[#E6EBF2]">Local Database Backup & Integrity</h2>
            <p className="mt-1 text-xs text-[#9BA6B8]">
              Export ECU metadata, SHA-256 file hashes, AI conversation history, audit logs, and technical reports stored in IndexedDB.
            </p>
            <button
              type="button"
              onClick={handleBackup}
              className="mt-3 inline-flex items-center gap-2 rounded-md bg-[#C83333] px-4 py-2 text-xs font-semibold text-white hover:bg-[#DC3C3C]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export Local Backup JSON
            </button>
          </div>

          <div className="border-t border-white/10 pt-4 space-y-2.5">
            <h2 className="text-sm font-semibold text-[#E6EBF2]">Firebase Account &amp; Cloud Sync</h2>
            <p className="text-xs text-[#9BA6B8]">
              Sign in with Google to back up ECU records, map pack metadata summaries, reports, and checksum logs to your private Firestore space.
            </p>
            {!authReady ? (
              <p className="text-xs text-[#6C788B]">Checking auth session...</p>
            ) : !user ? (
              <button
                type="button"
                onClick={signInWithGoogle}
                disabled={signingIn}
                className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-[#1A212C] hover:bg-[#232C3A] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                {signingIn ? 'Signing in...' : 'Sign in with Google'}
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs text-[#E6EBF2] font-mono truncate max-w-[220px]">
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={onSyncToCloud}
                  disabled={syncingCloud}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#C83333] hover:bg-[#DC3C3C] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                  {syncingCloud ? 'Syncing...' : 'Sync Now'}
                </button>
                <button
                  type="button"
                  onClick={signOutUser}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1A212C] hover:bg-[#232C3A] px-3 py-1.5 text-xs font-medium text-[#E6EBF2]"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            )}
            {authError && <p className="text-xs text-red-300">{authError}</p>}
            {cloudSyncStatus && <p className="text-xs text-emerald-300">{cloudSyncStatus}</p>}
          </div>

          <div className="border-t border-white/10 pt-4 text-xs text-[#9BA6B8] flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              API credentials remain exclusively on the backend server via environment configuration and are never requested or exposed in the browser UI.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
