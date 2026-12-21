import React from 'react';
import { ArrowRight, Cpu, FileCode2, FolderTree, Layers, MessageSquareText, ShieldCheck } from 'lucide-react';
import type {
  AppSettings,
  AuditLogEntry,
  BinaryFileRecord,
  NavSection,
  VehicleEcuRecord,
} from '../types/ecu';
import type { BackendHealthStatus, OllamaStatus } from '../services/aiService';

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
  return (
    <div className="space-y-8">
      {/* Primary Workstation Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 overflow-hidden rounded-lg border border-white/10 bg-[#131820]">
        <div className="lg:col-span-7 flex flex-col justify-between p-6 lg:p-8">
          <div>
            <p className="text-xs font-medium text-[#9BA6B8]">
              RAMTi Engineering Workstation
              <span className="mx-2 text-white/20">·</span>
              {isOnline ? 'Online Mode' : 'Offline Mode'}
              <span className="mx-2 text-white/20">·</span>
              Gasoline & Diesel
            </p>
            <h1 className="mt-3 text-3xl lg:text-4xl font-bold tracking-tight text-[#E6EBF2]">
              Verified ECU Analysis and Hybrid Calibration Intelligence
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#9BA6B8]">
              Identify automotive ECUs from traceable documentation, inspect cryptographic binary integrity, compare 2D and 3D calibration surfaces, and route engineering reasoning between Google Gemini and local Ollama models.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="inline-flex items-center gap-2 rounded-md bg-[#C83333] px-4 py-2 text-xs font-semibold text-white hover:bg-[#DC3C3C] transition-colors whitespace-nowrap"
            >
              Open AI Reasoning Console
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('files')}
              className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-[#1A212C] px-4 py-2 text-xs font-semibold text-[#E6EBF2] hover:bg-[#232C3A] transition-colors whitespace-nowrap"
            >
              Inspect Binary Files
            </button>
          </div>
        </div>

        <div className="relative lg:col-span-5 min-h-[220px] bg-[#0C0F14]">
          <img
            src={WORKBENCH_BANNER}
            alt="Disassembled automotive aluminum ECU PCB under precision oscilloscope probes"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0C0F14]/85 via-[#0C0F14]/25 to-transparent" />
          <div className="absolute bottom-4 left-4 right-4 text-xs text-[#E6EBF2]">
            <p className="font-semibold">
              {activeEcu ? `${activeEcu.brand} ${activeEcu.model} — ${activeEcu.ecuFamily}` : 'No Active ECU Selected'}
            </p>
            <p className="mt-0.5 text-[#9BA6B8] font-mono tabular-nums">
              {activeEcu ? `${activeEcu.engineCode} · ${activeEcu.protocol}` : 'Select a platform in Vehicle Selection'}
            </p>
          </div>
        </div>
      </section>

      {/* Key Operational Summary Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border-y border-white/10 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
        <div className="py-5 pr-4">
          <p className="text-xs text-[#9BA6B8]">Primary Cloud AI</p>
          <p className="mt-1.5 text-lg font-semibold text-[#E6EBF2]">
            {backendHealth?.geminiConfigured ? 'Gemini Ready' : 'Key Required'}
          </p>
          <p className="mt-1 text-xs font-mono text-[#6C788B]">{settings.preferredGeminiModel}</p>
        </div>

        <div className="py-5 lg:px-5">
          <p className="text-xs text-[#9BA6B8]">Local Ollama AI</p>
          <p className="mt-1.5 text-lg font-semibold text-[#E6EBF2]">
            {ollamaStatus?.reachable ? 'Connected' : 'Unreachable'}
          </p>
          <p className="mt-1 text-xs font-mono text-[#6C788B] truncate">{settings.ollamaModel}</p>
        </div>

        <div className="py-5 pr-4 lg:px-5">
          <p className="text-xs text-[#9BA6B8]">Reference ECU Catalog</p>
          <p className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#E6EBF2]">{ecuCount}</p>
          <p className="mt-1 text-xs text-[#6C788B]">IndexedDB offline storage</p>
        </div>

        <div className="py-5 lg:pl-5">
          <p className="text-xs text-[#9BA6B8]">Loaded Binary Files</p>
          <p className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#E6EBF2]">{files.length}</p>
          <p className="mt-1 text-xs text-[#6C788B]">SHA-256 verified on import</p>
        </div>
      </section>

      {/* Module Workflows & Recent Audit Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="text-lg font-semibold text-[#E6EBF2]">Core Engineering Modules</h2>
          <div className="divide-y divide-white/8 border-t border-white/10">
            {[
              {
                icon: Cpu,
                title: 'ECU Identification & Hardware Verification',
                desc: 'Cross-reference hardware numbers, software versions, and extracted ASCII signatures with Gemini structured analysis.',
                target: 'ecu-id' as NavSection,
              },
              {
                icon: FileCode2,
                title: 'Binary File Manager & Diff Inspector',
                desc: 'Preserve original BIN, FULL FLASH, and EEPROM files with SHA-256 digests, entropy checks, and hex region comparison.',
                target: 'files' as NavSection,
              },
              {
                icon: FolderTree,
                title: 'Map Pack Browser & Checksum Manager',
                desc: 'Browse MD1CP004/EDC17 taxonomies, import real A2L/JSON/CSV map packs, and run SHA-256, CRC32, or block-sum checks with OEM safety gating.',
                target: 'mappacks' as NavSection,
              },
              {
                icon: Layers,
                title: '2D & 3D Calibration Workbench',
                desc: 'Explore gasoline and diesel calibration matrices as WebGL 3D surfaces with original, comparison, and delta overlays.',
                target: 'calibration' as NavSection,
              },
              {
                icon: MessageSquareText,
                title: 'Intelligent AI Router (Gemini + Ollama)',
                desc: 'Route advanced reasoning, PDF/doc interpretation, and report generation to Gemini while keeping local-only tasks on Ollama.',
                target: 'assistant' as NavSection,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => onNavigate(item.target)}
                  className="group flex w-full items-start justify-between gap-4 py-4 text-left hover:bg-[#131820]/70 px-2 -mx-2 rounded-md transition-colors"
                >
                  <div className="flex items-start gap-3.5">
                    <Icon className="w-4 h-4 mt-1 text-[#C83333] shrink-0" aria-hidden="true" />
                    <div>
                      <h3 className="text-sm font-semibold text-[#E6EBF2] group-hover:text-white">{item.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#9BA6B8]">{item.desc}</p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 mt-1 text-[#6C788B] group-hover:text-white shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#E6EBF2]">Recent Audit Activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-medium text-[#9BA6B8] hover:text-white transition-colors"
            >
              View History
            </button>
          </div>
          <div className="divide-y divide-white/8 border-t border-white/10">
            {auditLogs.length === 0 ? (
              <p className="py-6 text-xs text-[#6C788B]">No engineering actions logged yet in this local workspace.</p>
            ) : (
              auditLogs.slice(0, 6).map((log) => (
                <div key={log.id} className="py-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#E6EBF2] truncate">{log.action}</span>
                    <span className="font-mono tabular-nums text-[11px] text-[#6C788B] shrink-0">
                      {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#9BA6B8] line-clamp-1">{log.detail}</p>
                </div>
              ))
            )}
          </div>

          <div className="flex items-start gap-2.5 rounded-md border border-white/10 bg-[#131820] p-3.5 text-xs text-[#9BA6B8]">
            <ShieldCheck className="w-4 h-4 text-[#C83333] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              Local IndexedDB keeps your workspace available offline. Sign in with Google under Settings or Project History to synchronize ECU records, imported map pack summaries, reports, and checksum logs with Firebase Firestore.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
