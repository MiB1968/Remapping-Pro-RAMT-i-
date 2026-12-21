import React, { useState } from 'react';
import {
  ArrowRight,
  Cpu,
  Database,
  FileCode2,
  FolderTree,
  Layers,
  MessageSquareText,
  SlidersHorizontal,
  ShieldCheck,
  Activity,
} from 'lucide-react';
import type {
  AppSettings,
  AuditLogEntry,
  BinaryFileRecord,
  NavSection,
  VehicleEcuRecord,
} from '../types/ecu';
import type { BackendHealthStatus, OllamaStatus } from '../services/aiService';
import { InstrumentDrawer } from './InstrumentDrawer';

const WORKBENCH_BANNER = '/src/assets/images/ecu_workbench_banner_1797851311320.jpg';

interface DashboardViewProps {
  onNavigate: (section: NavSection) => void;
  activeEcu: VehicleEcuRecord | null;
  ecuCount: number;
  files: BinaryFileRecord[];
  auditLogs: AuditLogEntry[];
  settings: AppSettings;
  backendHealth: BackendHealthStatus | null;
  ollamaStatus: OllamaStatus | null;
  isOnline: boolean;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  activeEcu,
  ecuCount,
  files,
  auditLogs,
  settings,
  backendHealth,
  ollamaStatus,
  isOnline,
}) => {
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const modules: Array<{
    code: string;
    icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
    title: string;
    desc: string;
    target: NavSection;
  }> = [
    {
      code: 'M01',
      icon: Cpu,
      title: 'ECU Identification',
      desc: 'Cross-reference hardware numbers, software versions, and ASCII signatures with structured Gemini analysis.',
      target: 'ecu-id',
    },
    {
      code: 'M02',
      icon: FileCode2,
      title: 'Binary File Manager',
      desc: 'Preserve original BIN, FULL FLASH, and EEPROM files with SHA-256 digests, entropy checks, and diff view.',
      target: 'files',
    },
    {
      code: 'M03',
      icon: FolderTree,
      title: 'Map Pack & Checksum',
      desc: 'Browse MD1CP004/EDC17 taxonomies, import A2L/JSON/CSV packs, and run SHA-256, CRC32, or block-sum checks.',
      target: 'mappacks',
    },
    {
      code: 'M04',
      icon: Layers,
      title: 'Calibration Workbench',
      desc: 'Inspect gasoline and diesel calibration matrices in 2D heatmaps and WebGL 3D surfaces with delta overlays.',
      target: 'calibration',
    },
    {
      code: 'M05',
      icon: Activity,
      title: 'Performance Analysis',
      desc: 'Review torque, power, boost, airflow, and rail/lambda curves with explicit measured vs. simulated provenance.',
      target: 'performance',
    },
    {
      code: 'M06',
      icon: MessageSquareText,
      title: 'Hybrid AI Router',
      desc: 'Route advanced reasoning to Gemini and keep local-only tasks on Ollama without silent engine substitution.',
      target: 'assistant',
    },
  ];

  const formatFlashSize = (bytes?: number) => {
    if (!bytes) return 'Not specified';
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB (${bytes.toLocaleString()} B)`;
    if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB (${bytes.toLocaleString()} B)`;
    return `${bytes} B`;
  };

  const verificationLabel = (status: VehicleEcuRecord['verificationStatus']) => {
    if (status === 'verified') return { text: 'Verified', cls: 'text-emerald-400' };
    if (status === 'partial') return { text: 'Partial', cls: 'text-amber-300' };
    return { text: 'Unverified', cls: 'text-red-300' };
  };

  return (
    <div className="space-y-5">
      {/* Compact Workstation Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-white/10 pb-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-mono text-[#7C8A9F]">
            <span>CONSOLE</span>
            <span className="text-white/20">/</span>
            <span className={isOnline ? 'text-emerald-400' : 'text-amber-300'}>
              {isOnline ? 'ONLINE' : 'OFFLINE'}
            </span>
            <span className="text-white/20">/</span>
            <span>GASOLINE &amp; DIESEL</span>
          </div>
          <h1 className="mt-1 font-display text-xl lg:text-2xl font-bold tracking-tight text-[#E8EDF4]">
            Workstation Overview
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('files')}
            className="instrument-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E8EDF4] whitespace-nowrap shrink-0"
          >
            <FileCode2 className="w-3.5 h-3.5 text-[#98A4B8]" aria-hidden="true" />
            Binary Files
          </button>
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className="instrument-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
          >
            <span>Open AI Console</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Active Platform Specification Bar */}
      <section
        aria-label="Active ECU Platform"
        className="instrument-panel overflow-hidden grid grid-cols-1 md:grid-cols-12"
      >
        <div className="md:col-span-3 relative min-h-[116px] md:min-h-0 bg-[#080B0F] border-b md:border-b-0 md:border-r border-white/10">
          <img
            src={WORKBENCH_BANNER}
            alt="Automotive ECU circuit board under precision oscilloscope probes"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-transparent to-[#080B0F]/60 md:bg-gradient-to-l md:from-[#121720]/85 md:to-transparent" />
          <div className="absolute top-2.5 left-2.5 bg-[#080B0F]/90 border border-white/12 rounded-[2px] px-2 py-0.5 text-[10px] font-mono text-[#E8EDF4]">
            {activeEcu ? activeEcu.fuelType.toUpperCase() : 'UNASSIGNED'}
          </div>
        </div>

        <div className="md:col-span-9 p-4 flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-mono text-[#7C8A9F]">ACTIVE TARGET PLATFORM</p>
              <h2 className="mt-0.5 font-display text-base sm:text-lg font-bold text-white truncate">
                {activeEcu
                  ? `${activeEcu.brand} ${activeEcu.model} — ${activeEcu.ecuManufacturer} ${activeEcu.ecuFamily}`
                  : 'No ECU Platform Selected'}
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('vehicles')}
                className="instrument-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E8EDF4] whitespace-nowrap"
              >
                <Database className="w-3.5 h-3.5 text-[#98A4B8]" aria-hidden="true" />
                Switch
              </button>
              <button
                type="button"
                disabled={!activeEcu}
                onClick={() => setInspectorOpen(true)}
                className="instrument-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40 whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#C83333]" aria-hidden="true" />
                Inspect ECU
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
            <div className="instrument-well px-2.5 py-1.5">
              <p className="text-[10px] font-mono text-[#647185]">ENGINE</p>
              <p className="mt-0.5 font-mono text-xs text-[#E8EDF4] truncate">
                {activeEcu ? `${activeEcu.engineCode} (${activeEcu.displacement})` : '—'}
              </p>
            </div>
            <div className="instrument-well px-2.5 py-1.5">
              <p className="text-[10px] font-mono text-[#647185]">HW NUMBER</p>
              <p className="mt-0.5 font-mono text-xs text-[#E8EDF4] truncate">
                {activeEcu?.hardwareNumber || '—'}
              </p>
            </div>
            <div className="instrument-well px-2.5 py-1.5">
              <p className="text-[10px] font-mono text-[#647185]">SW VERSION</p>
              <p className="mt-0.5 font-mono text-xs text-[#E8EDF4] truncate">
                {activeEcu?.softwareVersion || '—'}
              </p>
            </div>
            <div className="instrument-well px-2.5 py-1.5">
              <p className="text-[10px] font-mono text-[#647185]">PROTOCOL</p>
              <p className="mt-0.5 font-mono text-xs text-[#E8EDF4] truncate">
                {activeEcu?.protocol || '—'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Ruled Instrument Readout Strip */}
      <section
        aria-label="Workstation Readiness"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3"
      >
        <div className="instrument-well px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono text-[#7C8A9F]">CLOUD AI</span>
            <span
              className={`h-1.5 w-1.5 rounded-[1px] ${
                backendHealth?.geminiConfigured ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              aria-hidden="true"
            />
          </div>
          <p className="mt-1.5 text-sm font-semibold text-[#E8EDF4]">
            {backendHealth?.geminiConfigured ? 'Gemini Ready' : 'Key Required'}
          </p>
          <p className="mt-0.5 text-[11px] font-mono text-[#647185] truncate">
            {settings.preferredGeminiModel}
          </p>
        </div>

        <div className="instrument-well px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono text-[#7C8A9F]">LOCAL AI</span>
            <span
              className={`h-1.5 w-1.5 rounded-[1px] ${
                ollamaStatus?.reachable ? 'bg-emerald-400' : 'bg-[#4E5A6C]'
              }`}
              aria-hidden="true"
            />
          </div>
          <p className="mt-1.5 text-sm font-semibold text-[#E8EDF4]">
            {ollamaStatus?.reachable ? 'Ollama Online' : 'Unreachable'}
          </p>
          <p className="mt-0.5 text-[11px] font-mono text-[#647185] truncate">
            {settings.ollamaModel}
          </p>
        </div>

        <div className="instrument-well px-3.5 py-3">
          <span className="text-[11px] font-mono text-[#7C8A9F]">ECU CATALOG</span>
          <p className="mt-1.5 font-mono tabular-nums text-lg font-bold leading-none text-[#E8EDF4]">
            {ecuCount}
          </p>
          <p className="mt-1 text-[11px] text-[#647185]">Offline IndexedDB store</p>
        </div>

        <div className="instrument-well px-3.5 py-3">
          <span className="text-[11px] font-mono text-[#7C8A9F]">LOADED BINARIES</span>
          <p className="mt-1.5 font-mono tabular-nums text-lg font-bold leading-none text-[#E8EDF4]">
            {files.length}
          </p>
          <p className="mt-1 text-[11px] text-[#647185]">SHA-256 verified on import</p>
        </div>
      </section>

      {/* Main Split: Engineering Launchpad Matrix + Monospace Audit Tape */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 instrument-panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/10 bg-[#151B25] px-4 py-2.5">
            <h2 className="font-display text-xs font-bold tracking-wide text-[#E8EDF4] uppercase">
              Engineering Modules
            </h2>
            <span className="font-mono text-[10px] text-[#647185]">6 SUBSYSTEMS</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 divide-white/8">
            {modules.map((item, idx) => {
              const Icon = item.icon;
              const isRightCol = idx % 2 === 1;
              const hasTopBorder = idx >= 2;
              return (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => onNavigate(item.target)}
                  className={`group flex flex-col justify-between gap-3 p-4 text-left bg-[#121720] hover:bg-[#18202C] transition-colors ${
                    isRightCol ? 'sm:border-l sm:border-white/8' : ''
                  } ${hasTopBorder ? 'sm:border-t sm:border-white/8' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-white/10 bg-[#080B0F] shrink-0">
                        <Icon className="w-3.5 h-3.5 text-[#C83333]" aria-hidden={true} />
                      </span>
                      <div className="min-w-0">
                        <p className="font-mono text-[10px] text-[#647185]">{item.code}</p>
                        <h3 className="text-sm font-semibold text-[#E8EDF4] group-hover:text-white truncate">
                          {item.title}
                        </h3>
                      </div>
                    </div>
                    <ArrowRight
                      className="w-3.5 h-3.5 mt-1 text-[#647185] group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="text-xs leading-relaxed text-[#98A4B8]">{item.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Monospace Audit Tape + Storage Integrity Note */}
        <div className="xl:col-span-4 space-y-4">
          <div className="instrument-panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/10 bg-[#151B25] px-4 py-2.5">
              <h2 className="font-display text-xs font-bold tracking-wide text-[#E8EDF4] uppercase">
                Audit Tape
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="font-mono text-[10px] text-[#98A4B8] hover:text-white transition-colors"
              >
                VIEW ALL →
              </button>
            </div>

            <div className="bg-[#0A0E14] divide-y divide-white/6">
              {auditLogs.length === 0 ? (
                <p className="px-4 py-8 text-xs font-mono text-[#647185] text-center">
                  No logged actions in local workspace yet.
                </p>
              ) : (
                auditLogs.slice(0, 6).map((log) => (
                  <div key={log.id} className="px-3.5 py-2.5 hover:bg-[#121720]/70 transition-colors">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="text-[#E8EDF4] truncate">{log.action}</span>
                      <span className="tabular-nums text-[#647185] shrink-0">
                        {new Date(log.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#7C8A9F] line-clamp-1">{log.detail}</p>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="instrument-well p-3.5 flex items-start gap-2.5 text-xs text-[#98A4B8]">
            <ShieldCheck className="w-4 h-4 text-[#C83333] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              IndexedDB keeps your records offline. Cloud sync activates automatically once signed in with a verified Google account under Settings or Project History.
            </p>
          </div>
        </div>
      </section>

      {/* Active ECU Specification Slide-Over Drawer */}
      <InstrumentDrawer
        open={inspectorOpen && Boolean(activeEcu)}
        onClose={() => setInspectorOpen(false)}
        side="right"
        widthClass="max-w-[460px]"
        title={activeEcu ? `${activeEcu.ecuManufacturer} ${activeEcu.ecuFamily}` : 'ECU Inspector'}
        subtitle={
          activeEcu
            ? `${activeEcu.brand} ${activeEcu.model} · ${activeEcu.productionYear}`
            : undefined
        }
        footer={
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setInspectorOpen(false)}
              className="instrument-btn-secondary px-3.5 py-2 text-xs font-medium text-[#E8EDF4]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                setInspectorOpen(false);
                onNavigate('vehicles');
              }}
              className="instrument-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white"
            >
              <span>Open Vehicle Selection</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        }
      >
        {activeEcu && (
          <div className="space-y-5">
            <div className="instrument-well p-3 grid grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-[10px] font-mono text-[#647185]">VERIFICATION</p>
                <p className={`mt-0.5 font-semibold ${verificationLabel(activeEcu.verificationStatus).cls}`}>
                  {verificationLabel(activeEcu.verificationStatus).text}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-mono text-[#647185]">FUEL SYSTEM</p>
                <p className="mt-0.5 font-mono uppercase text-[#E8EDF4]">{activeEcu.fuelType}</p>
              </div>
            </div>

            <div className="space-y-1">
              <p className="text-[10px] font-mono text-[#7C8A9F] mb-2">VEHICLE &amp; ENGINE</p>
              <dl className="divide-y divide-white/8 border-y border-white/10 text-xs">
                {[
                  ['Manufacturer Group', activeEcu.manufacturer],
                  ['Brand / Model', `${activeEcu.brand} ${activeEcu.model}`],
                  ['Production Year', activeEcu.productionYear],
                  ['Engine Code', activeEcu.engineCode],
                  ['Displacement', activeEcu.displacement],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-4 py-2">
                    <dt className="text-[#7C8A9F]">{label}</dt>
                    <dd className="font-mono text-[#E8EDF4] text-right">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="space-y-1">
              <p className="text-[10px] font-mono text-[#7C8A9F] mb-2">CONTROLLER SPECIFICATION</p>
              <dl className="divide-y divide-white/8 border-y border-white/10 text-xs">
                {[
                  ['ECU Manufacturer', activeEcu.ecuManufacturer],
                  ['ECU Family', activeEcu.ecuFamily],
                  ['Hardware Number', activeEcu.hardwareNumber],
                  ['Software Version', activeEcu.softwareVersion],
                  ['Protocol', activeEcu.protocol],
                  ['Flash Size', formatFlashSize(activeEcu.flashSizeBytes)],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-4 py-2">
                    <dt className="text-[#7C8A9F]">{label}</dt>
                    <dd className="font-mono tabular-nums text-[#E8EDF4] text-right break-all">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="space-y-1">
              <p className="text-[10px] font-mono text-[#7C8A9F] mb-2">DOCUMENTATION TRACEABILITY</p>
              <dl className="divide-y divide-white/8 border-y border-white/10 text-xs">
                <div className="flex items-center justify-between gap-4 py-2">
                  <dt className="text-[#7C8A9F]">Source Reference</dt>
                  <dd className="font-mono text-[#E8EDF4] text-right break-all">
                    {activeEcu.sourceReference}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2">
                  <dt className="text-[#7C8A9F]">Document Version</dt>
                  <dd className="font-mono text-[#E8EDF4] text-right">{activeEcu.documentVersion}</dd>
                </div>
              </dl>
            </div>

            {activeEcu.notes && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-mono text-[#7C8A9F]">ENGINEERING NOTES</p>
                <p className="instrument-well p-3 text-xs leading-relaxed text-[#98A4B8]">
                  {activeEcu.notes}
                </p>
              </div>
            )}
          </div>
        )}
      </InstrumentDrawer>
    </div>
  );
};
