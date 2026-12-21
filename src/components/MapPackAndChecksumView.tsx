import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Briefcase,
  ChevronDown,
  ChevronRight,
  Download,
  FileUp,
  Folder,
  FolderOpen,
  LockOpen,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  BinaryFileRecord,
  ChecksumLogEntry,
  MapPackEntry,
  MapPackRecord,
  NavSection,
} from '../types/ecu';
import {
  REFERENCE_TAXONOMY_PACKS,
  SUPPORTED_ECU_FAMILIES,
} from '../db/mapPackSeed';
import {
  buildSampleCsvTemplate,
  buildSampleJsonTemplate,
  computeMapPackTotals,
  filterMapPackFolders,
  parseMapPackFile,
  type MapPackParseResult,
} from '../utils/mapPackParser';
import { computeSha256Hex } from '../utils/binaryAnalyzer';
import { sendTechnicalReasoning } from '../services/aiService';
import { ChecksumManagerPanel } from './ChecksumManagerPanel';
import { InstrumentDrawer } from './InstrumentDrawer';

interface MapPackAndChecksumViewProps {
  files: BinaryFileRecord[];
  mapPacks: MapPackRecord[];
  onSaveMapPack: (pack: MapPackRecord) => Promise<void>;
  onDeleteMapPack: (id: string) => Promise<void>;
  onRecordChecksumLog: (entry: Omit<ChecksumLogEntry, 'id' | 'timestamp'>) => Promise<void>;
  onLogAudit: (
    action: string,
    detail: string,
    engine?: 'gemini' | 'ollama',
    hash?: string
  ) => void;
  onNavigate: (section: NavSection) => void;
  settings: AppSettings;
  isOnline: boolean;
  geminiConfigured: boolean;
}

const HARDWARE_BANNER = '/src/assets/images/ecu_workbench_banner_1797851311320.jpg';
const DEFAULT_RAMTI_LOGO = '/src/assets/images/ramti_emblem_mark_1797851310784.jpg';

export function MapPackAndChecksumView({
  files,
  mapPacks,
  onSaveMapPack,
  onDeleteMapPack,
  onRecordChecksumLog,
  onLogAudit,
  onNavigate,
  settings,
  isOnline,
  geminiConfigured,
}: MapPackAndChecksumViewProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFamily, setSelectedFamily] = useState<string>('MD1CP004');
  const [activePackId, setActivePackId] = useState<string>('tax-md1cp004');
  const [statusNote, setStatusNote] = useState<string | null>(
    'Loaded MD1CP004 reference taxonomy preview (20 categories · 406 folder entries). Import A2L, JSON, or CSV for verified offsets.'
  );

  // Independent expand sets for left preview list & right available maps tree
  const [leftExpanded, setLeftExpanded] = useState<Set<string>>(new Set());
  const [rightExpanded, setRightExpanded] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedEntry, setSelectedEntry] = useState<{
    folderName: string;
    entry: MapPackEntry;
  } | null>(null);

  // Checksum dock visibility
  const [checksumOpen, setChecksumOpen] = useState<boolean>(true);

  // Import slide-over drawer state
  const [importDrawerOpen, setImportDrawerOpen] = useState<boolean>(false);
  const [importPreview, setImportPreview] = useState<MapPackParseResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isDraggingImport, setIsDraggingImport] = useState<boolean>(false);

  // Optional AI insight for selected category
  const [aiInsight, setAiInsight] = useState<{
    folderName: string;
    text: string;
    model: string;
  } | null>(null);
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const allPacks = useMemo(
    () => [...mapPacks, ...REFERENCE_TAXONOMY_PACKS],
    [mapPacks]
  );

  const activePack = useMemo(
    () => allPacks.find((p) => p.id === activePackId) || REFERENCE_TAXONOMY_PACKS[0],
    [allPacks, activePackId]
  );

  const totals = useMemo(() => computeMapPackTotals(activePack), [activePack]);

  const filteredTree = useMemo(
    () => filterMapPackFolders(activePack.folders, searchQuery),
    [activePack.folders, searchQuery]
  );

  const brandLogoSrc = settings.customLogoDataUrl || DEFAULT_RAMTI_LOGO;

  const handleFindMapPack = () => {
    const importedMatch = mapPacks.find(
      (p) => p.ecuFamily.toLowerCase() === selectedFamily.toLowerCase()
    );
    const refMatch =
      REFERENCE_TAXONOMY_PACKS.find(
        (p) => p.ecuFamily.toLowerCase() === selectedFamily.toLowerCase()
      ) || REFERENCE_TAXONOMY_PACKS[0];

    const chosen = importedMatch || refMatch;
    setActivePackId(chosen.id);
    setSelectedEntry(null);
    setAiInsight(null);
    setAiError(null);
    setLeftExpanded(new Set());
    setRightExpanded(new Set());

    const chosenTotals = computeMapPackTotals(chosen);
    if (importedMatch) {
      setStatusNote(
        `Matched imported ${importedMatch.sourceKind.replace('imported-', '').toUpperCase()} pack "${importedMatch.name}" (${chosenTotals.displayCount} maps across ${chosenTotals.folderCount} folders).`
      );
      onLogAudit('Matched Imported Map Pack', `${selectedFamily} -> ${importedMatch.name}`);
    } else {
      setStatusNote(
        `No imported definition pack found for ${selectedFamily}. Showing reference taxonomy preview (${chosenTotals.folderCount} categories · ${chosenTotals.displayCount} preview entries).`
      );
      onLogAudit('Loaded Reference Taxonomy', `${selectedFamily} (${chosenTotals.folderCount} categories)`);
    }
  };

  const toggleLeftFolder = (id: string) => {
    setLeftExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleRightFolder = (id: string) => {
    setRightExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAllLeft = () =>
    setLeftExpanded(new Set(activePack.folders.map((f) => f.id)));
  const collapseAllLeft = () => setLeftExpanded(new Set());

  const expandAllRight = () =>
    setRightExpanded(new Set(filteredTree.folders.map((f) => f.id)));
  const collapseAllRight = () => setRightExpanded(new Set());

  const processImportFile = async (file: File) => {
    setImportError(null);
    setImportPreview(null);
    try {
      const buffer = await file.arrayBuffer();
      const sha256 = await computeSha256Hex(buffer);
      const text = new TextDecoder('utf-8').decode(buffer);
      const result = parseMapPackFile(file.name, text, selectedFamily, sha256);
      setImportPreview(result);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to parse map pack file.');
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview) return;
    await onSaveMapPack(importPreview.pack);
    setActivePackId(importPreview.pack.id);
    setSelectedFamily(importPreview.pack.ecuFamily);
    const parsedTotals = computeMapPackTotals(importPreview.pack);
    setStatusNote(
      `Imported "${importPreview.pack.sourceFileName}" (${parsedTotals.entryCount} definitions across ${parsedTotals.folderCount} folders).`
    );
    setRightExpanded(new Set(importPreview.pack.folders.slice(0, 3).map((f) => f.id)));
    setLeftExpanded(new Set());
    setSelectedEntry(null);
    onLogAudit(
      'Imported Map Pack',
      `${importPreview.pack.sourceFileName} (${parsedTotals.entryCount} entries)`,
      undefined,
      importPreview.pack.sourceSha256
    );
    setImportDrawerOpen(false);
    setImportPreview(null);
    setImportError(null);
  };

  const handleDownloadTemplate = (kind: 'json' | 'csv') => {
    const content =
      kind === 'json'
        ? buildSampleJsonTemplate(selectedFamily)
        : buildSampleCsvTemplate();
    const blob = new Blob([content], {
      type: kind === 'json' ? 'application/json' : 'text/csv',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ramti_${selectedFamily.toLowerCase()}_mappack_template.${kind}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAskFolderInsight = async (folderName: string) => {
    setAiError(null);
    if (!isOnline || !geminiConfigured) {
      setAiError(
        !isOnline
          ? 'Offline mode active. Reconnect to query Gemini for category explanations.'
          : 'Gemini backend key is not configured.'
      );
      return;
    }

    setAiLoading(true);
    try {
      const response = await sendTechnicalReasoning({
        engine: 'gemini',
        geminiModel: settings.preferredGeminiModel,
        thinkingLevel: 'low',
        history: [],
        prompt: `Explain concisely (3-4 bullet points max, engineering tone) what calibration category "${folderName}" controls in a ${activePack.ecuFamily} ECU, which key safety limits apply, and what measured sensor data is required before editing. Never invent memory addresses or specific scaling factors.`,
        contextSummary: `Active Workspace: RAMTi Map Pack & Checksum | ECU Family: ${activePack.ecuFamily} | Mode: ${activePack.sourceKind}`,
      });
      setAiInsight({
        folderName,
        text: response.text,
        model: response.model,
      });
      onLogAudit('Requested AI Category Insight', `${activePack.ecuFamily} · ${folderName}`, 'gemini');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI analysis endpoint.');
    } finally {
      setAiLoading(false);
    }
  };

  const isImportedPack = activePack.sourceKind !== 'taxonomy-preview';

  return (
    <div className="space-y-4">
      {/* Compact Console Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-white/10 pb-3.5">
        <div className="min-w-0">
          <div className="text-[11px] font-mono text-[#7C8A9F]">
            ECU &amp; BINARIES <span className="text-white/20 mx-1">/</span> MAP PACK &amp; CHECKSUM
          </div>
          <h1 className="mt-1 font-display text-xl lg:text-2xl font-bold tracking-tight text-[#E8EDF4]">
            Map Pack &amp; Checksum
          </h1>
        </div>
        <div className="instrument-well px-3 py-1.5 text-xs font-mono tabular-nums text-[#98A4B8] whitespace-nowrap shrink-0">
          {activePack.ecuFamily} · {totals.folderCount} folders · {totals.displayCount} maps
        </div>
      </div>

      {/* Inline Status Strip */}
      {statusNote && (
        <div className="instrument-well px-3.5 py-2 text-xs text-[#98A4B8] flex items-center justify-between gap-3">
          <span className="leading-relaxed">
            <strong
              className={
                isImportedPack
                  ? 'text-emerald-400 font-mono text-[11px] uppercase'
                  : 'text-amber-300 font-mono text-[11px] uppercase'
              }
            >
              {isImportedPack ? 'IMPORTED · ' : 'PREVIEW · '}
            </strong>
            {statusNote}
          </span>
          {!checksumOpen && (
            <button
              type="button"
              onClick={() => setChecksumOpen(true)}
              className="text-[#E8EDF4] hover:text-white underline whitespace-nowrap shrink-0 font-mono text-[11px]"
            >
              Show Checksum
            </button>
          )}
        </div>
      )}

      {/* Upper 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left Column: Mappack Found + RAMTi Hardware Plate + Work Project */}
        <div className="lg:col-span-5 flex flex-col gap-4 min-w-0">
          <section className="instrument-panel flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 bg-[#151B25] space-y-2">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-xs font-bold uppercase tracking-wide text-[#E8EDF4]">
                  Mappack Found
                </h2>
                <span
                  className={`font-mono tabular-nums text-xs font-semibold whitespace-nowrap shrink-0 ${
                    isImportedPack ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {totals.displayCount} maps
                </span>
              </div>
              <p className="text-[11px] text-[#98A4B8]">
                {isImportedPack
                  ? `Imported from ${activePack.sourceFileName || activePack.sourceKind}.`
                  : 'Folder names only. Import A2L, JSON, or CSV to unlock offsets.'}
              </p>
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={expandAllLeft}
                  className="instrument-btn-secondary px-2.5 py-1 text-[11px] font-medium text-[#E8EDF4] whitespace-nowrap shrink-0"
                >
                  Expand All
                </button>
                <button
                  type="button"
                  onClick={collapseAllLeft}
                  className="instrument-btn-secondary px-2.5 py-1 text-[11px] font-medium text-[#E8EDF4] whitespace-nowrap shrink-0"
                >
                  Collapse All
                </button>
              </div>
            </div>

            <div className="max-h-[248px] overflow-y-auto divide-y divide-white/6 bg-[#0D1117]">
              {activePack.folders.map((folder) => {
                const count = folder.entries.length || folder.previewCount || 0;
                const expanded = leftExpanded.has(folder.id);
                return (
                  <div key={folder.id}>
                    <button
                      type="button"
                      onClick={() => toggleLeftFolder(folder.id)}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left hover:bg-[#18202C] transition-colors"
                    >
                      {expanded ? (
                        <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                      ) : (
                        <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                      )}
                      <span className="text-xs font-medium text-[#E8EDF4] truncate flex-1">
                        {folder.name}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-[#7C8A9F] shrink-0">
                        ({count})
                      </span>
                    </button>
                    {expanded && (
                      <div className="bg-[#080B0F] px-4 py-2 text-[11px] text-[#98A4B8] border-t border-white/6">
                        {folder.entries.length > 0 ? (
                          <ul className="space-y-1">
                            {folder.entries.slice(0, 6).map((e) => (
                              <li key={e.id} className="flex items-center justify-between gap-2">
                                <span className="truncate text-[#E8EDF4]">{e.name}</span>
                                <span className="font-mono tabular-nums text-[#647185] shrink-0">
                                  {e.addressHex || 'no addr'}
                                </span>
                              </li>
                            ))}
                            {folder.entries.length > 6 && (
                              <li className="text-[#647185]">
                                +{folder.entries.length - 6} more in Available Maps
                              </li>
                            )}
                          </ul>
                        ) : (
                          <span>Preview category · No offsets assigned yet.</span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* RAMTi Hardware Identity Plate */}
          <div className="relative instrument-panel overflow-hidden min-h-[96px] flex items-center">
            <img
              src={HARDWARE_BANNER}
              alt="Automotive ECU circuit board macro"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-55"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#080B0F]/95 via-[#080B0F]/82 to-[#080B0F]/50" />
            <div className="relative z-10 flex items-center gap-3 px-4 py-3">
              <img
                src={brandLogoSrc}
                alt="RAMTi Trademark Emblem"
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-[2px] object-cover bg-[#080B0F] shrink-0 border border-white/15"
              />
              <div className="min-w-0">
                <p className="font-display text-sm font-bold tracking-tight text-white">
                  RAMTi Calibration Editor
                </p>
                <p className="text-[11px] font-mono text-[#98A4B8]">
                  Traceable definitions · Offline binary integrity
                </p>
              </div>
            </div>
          </div>

          {/* Work Project Control Panel */}
          <section className="instrument-panel p-4 space-y-3 mt-auto">
            <div className="flex items-center gap-2 border-b border-white/8 pb-2.5">
              <Briefcase className="w-3.5 h-3.5 text-[#C83333] shrink-0" aria-hidden="true" />
              <h2 className="font-display text-xs font-bold uppercase tracking-wide text-[#E8EDF4]">
                Work Project
              </h2>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="work-project-family"
                className="block text-[10px] font-mono uppercase text-[#7C8A9F]"
              >
                ECU / TCU Family
              </label>
              <div className="relative">
                <select
                  id="work-project-family"
                  value={selectedFamily}
                  onChange={(e) => setSelectedFamily(e.target.value)}
                  className="instrument-well w-full appearance-none px-3 py-2 pr-9 font-mono text-sm text-white focus:border-[#C83333] focus:outline-none"
                >
                  {SUPPORTED_ECU_FAMILIES.map((fam) => (
                    <option key={fam} value={fam}>
                      {fam}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#98A4B8]"
                  aria-hidden="true"
                />
              </div>
            </div>

            <div className="space-y-2 pt-0.5">
              <button
                type="button"
                onClick={handleFindMapPack}
                className="instrument-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap"
              >
                <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Find MAP Pack
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportDrawerOpen(true);
                  setImportPreview(null);
                  setImportError(null);
                }}
                className="instrument-btn-secondary w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#E8EDF4] whitespace-nowrap"
              >
                <LockOpen className="w-3.5 h-3.5 shrink-0 text-[#C83333]" aria-hidden="true" />
                Unlock / Import Map Pack
              </button>
            </div>

            {mapPacks.length > 0 && (
              <div className="pt-2.5 border-t border-white/8 space-y-1.5">
                <p className="text-[10px] font-mono uppercase text-[#647185]">
                  Saved Local Packs ({mapPacks.length})
                </p>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {mapPacks.map((pack) => {
                    const isCurrent = pack.id === activePackId;
                    const pCount = computeMapPackTotals(pack).entryCount;
                    return (
                      <div
                        key={pack.id}
                        className={`flex items-center justify-between gap-2 rounded-[2px] px-2 py-1.5 text-xs border ${
                          isCurrent
                            ? 'bg-[#18202C] border-white/15 text-white'
                            : 'border-transparent text-[#98A4B8] hover:bg-[#0D1117]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActivePackId(pack.id);
                            setSelectedFamily(pack.ecuFamily);
                            setSelectedEntry(null);
                            setStatusNote(
                              `Opened imported pack "${pack.name}" (${pCount} definitions).`
                            );
                          }}
                          className="text-left truncate flex-1 font-mono text-[11px]"
                        >
                          {pack.name} · {pCount}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${pack.name}`}
                          onClick={async () => {
                            await onDeleteMapPack(pack.id);
                            if (activePackId === pack.id) {
                              setActivePackId('tax-md1cp004');
                              setSelectedFamily('MD1CP004');
                            }
                          }}
                          className="p-1 text-[#647185] hover:text-red-400 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Available Maps Folder Tree */}
        <section className="lg:col-span-7 instrument-panel flex flex-col overflow-hidden min-h-[520px]">
          <div className="px-4 py-3 border-b border-white/10 bg-[#151B25] space-y-2.5 shrink-0">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-display text-xs font-bold uppercase tracking-wide text-[#E8EDF4]">
                Available Maps
              </h2>
              <span className="font-mono tabular-nums text-[11px] text-[#98A4B8] whitespace-nowrap shrink-0">
                {filteredTree.isFiltering
                  ? `${filteredTree.matchedCount} matched`
                  : `${totals.displayCount} maps`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#647185]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search maps or folder names..."
                  aria-label="Search maps and folders"
                  className="instrument-well w-full pl-9 pr-8 py-1.5 text-xs text-white placeholder-[#647185] focus:border-[#C83333] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#647185] hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={expandAllRight}
                title="Expand all folders"
                aria-label="Expand all folders"
                className="instrument-btn-secondary inline-flex items-center justify-center p-1.5 text-amber-400 shrink-0"
              >
                <FolderOpen className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={collapseAllRight}
                title="Collapse all folders"
                aria-label="Collapse all folders"
                className="instrument-btn-secondary inline-flex items-center justify-center p-1.5 text-amber-400 shrink-0"
              >
                <Folder className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Folder Tree */}
          <div className="flex-1 overflow-y-auto divide-y divide-white/6 bg-[#0D1117] max-h-[680px]">
            {filteredTree.folders.length === 0 ? (
              <div className="py-16 px-6 text-center space-y-2">
                <p className="text-sm font-medium text-[#E8EDF4]">No matching folders or maps</p>
                <p className="text-xs text-[#647185]">
                  Clear your search filter or import an A2L/JSON/CSV definition file.
                </p>
              </div>
            ) : (
              filteredTree.folders.map((folder) => {
                const count = folder.entries.length || folder.previewCount || 0;
                const expanded =
                  filteredTree.isFiltering || rightExpanded.has(folder.id);
                return (
                  <div key={folder.id}>
                    <button
                      type="button"
                      onClick={() => toggleRightFolder(folder.id)}
                      className="flex w-full items-center gap-2.5 px-4 py-2 text-left hover:bg-[#18202C] transition-colors"
                    >
                      {expanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-[#98A4B8] shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-[#647185] shrink-0" aria-hidden="true" />
                      )}
                      {expanded ? (
                        <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                      ) : (
                        <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                      )}
                      <span className="text-[13px] font-medium text-[#E8EDF4] truncate flex-1">
                        {folder.name}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-[#7C8A9F] shrink-0">
                        {count}
                      </span>
                    </button>

                    {expanded && (
                      <div className="bg-[#080B0F] border-t border-white/6 px-6 py-2">
                        {folder.entries.length > 0 ? (
                          <div className="divide-y divide-white/6">
                            {folder.entries.map((entry) => {
                              const isSelected = selectedEntry?.entry.id === entry.id;
                              return (
                                <button
                                  key={entry.id}
                                  type="button"
                                  onClick={() =>
                                    setSelectedEntry({ folderName: folder.name, entry })
                                  }
                                  className={`flex w-full items-center justify-between gap-3 py-1.5 px-2 -mx-2 rounded-[2px] text-left text-xs transition-colors ${
                                    isSelected
                                      ? 'bg-[#18202C] text-white font-semibold'
                                      : 'text-[#98A4B8] hover:bg-[#121720] hover:text-white'
                                  }`}
                                >
                                  <span className="truncate">{entry.name}</span>
                                  <span className="font-mono tabular-nums text-[11px] text-[#647185] whitespace-nowrap shrink-0">
                                    {entry.addressHex || 'no address'}
                                    {entry.dimensions ? ` · ${entry.dimensions}` : ''}
                                    {entry.unit ? ` · ${entry.unit}` : ''}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-1 text-xs text-[#98A4B8]">
                            <span>
                              Taxonomy preview ({count} slots) — import A2L, JSON, or CSV for verified addresses.
                            </span>
                            <button
                              type="button"
                              disabled={aiLoading}
                              onClick={() => handleAskFolderInsight(folder.name)}
                              className="inline-flex items-center gap-1.5 text-[#E8EDF4] hover:text-white underline whitespace-nowrap shrink-0 disabled:opacity-50"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-[#C83333]" aria-hidden="true" />
                              {aiLoading ? 'Analyzing...' : 'Explain category'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Inline AI Category Insight */}
          {(aiInsight || aiError) && (
            <div className="border-t border-white/10 bg-[#0A0E14] px-4 py-3 space-y-1.5 shrink-0">
              {aiError && <p className="text-xs text-red-300">{aiError}</p>}
              {aiInsight && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-white">
                      AI Reference · {aiInsight.folderName}
                    </p>
                    <div className="flex items-center gap-3 text-[11px] font-mono text-[#647185]">
                      <span>Gemini ({aiInsight.model})</span>
                      <button
                        type="button"
                        onClick={() => setAiInsight(null)}
                        className="text-[#98A4B8] hover:text-white"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-[#98A4B8] whitespace-pre-line leading-relaxed">
                    {aiInsight.text}
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Dock: Checksum Manager */}
      <ChecksumManagerPanel
        files={files}
        isOpen={checksumOpen}
        onToggleOpen={setChecksumOpen}
        onRecordChecksumLog={onRecordChecksumLog}
        onLogAudit={(action, detail, hash) => onLogAudit(action, detail, undefined, hash)}
        brandSubtitle="RAMTi"
      />

      {/* Selected Map Entry Inspector Slide-Over Drawer */}
      <InstrumentDrawer
        open={Boolean(selectedEntry)}
        onClose={() => setSelectedEntry(null)}
        side="right"
        widthClass="max-w-[440px]"
        title={selectedEntry?.entry.name || 'Map Definition Inspector'}
        subtitle={selectedEntry?.folderName}
        footer={
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSelectedEntry(null)}
              className="instrument-btn-secondary px-3.5 py-2 text-xs font-medium text-[#E8EDF4]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedEntry(null);
                onNavigate('calibration');
              }}
              className="instrument-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white"
            >
              <span>Open Calibration Workbench</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        }
      >
        {selectedEntry && (
          <div className="space-y-5">
            <div className="instrument-well p-3 flex items-center justify-between gap-3">
              <span className="text-[10px] font-mono text-[#647185]">ADDRESS STATUS</span>
              <span
                className={`text-xs font-mono font-semibold ${
                  selectedEntry.entry.status === 'imported-verified'
                    ? 'text-emerald-400'
                    : 'text-amber-300'
                }`}
              >
                {selectedEntry.entry.status === 'imported-verified'
                  ? 'OFFSET DEFINED'
                  : 'NO ADDRESS'}
              </span>
            </div>

            <dl className="divide-y divide-white/8 border-y border-white/10 text-xs">
              {[
                ['Hex Offset', selectedEntry.entry.addressHex || 'Not specified'],
                ['Dimensions', selectedEntry.entry.dimensions || 'Not specified'],
                ['Data Type', selectedEntry.entry.dataType || 'Not specified'],
                ['Engineering Unit', selectedEntry.entry.unit || 'Not specified'],
                [
                  'Scale Factor',
                  selectedEntry.entry.factor !== undefined
                    ? String(selectedEntry.entry.factor)
                    : 'Not specified',
                ],
                [
                  'Offset / Bias',
                  selectedEntry.entry.offset !== undefined
                    ? String(selectedEntry.entry.offset)
                    : 'Not specified',
                ],
                ['ECU Family', activePack.ecuFamily],
                ['Pack Source', activePack.sourceFileName || activePack.name],
              ].map(([label, val]) => (
                <div key={label} className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#7C8A9F]">{label}</dt>
                  <dd className="font-mono tabular-nums text-[#E8EDF4] text-right break-all">{val}</dd>
                </div>
              ))}
            </dl>

            {selectedEntry.entry.description && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-mono uppercase text-[#7C8A9F]">Description</p>
                <p className="instrument-well p-3 text-xs leading-relaxed text-[#98A4B8]">
                  {selectedEntry.entry.description}
                </p>
              </div>
            )}
          </div>
        )}
      </InstrumentDrawer>

      {/* Unlock / Import Map Pack Slide-Over Drawer */}
      <InstrumentDrawer
        open={importDrawerOpen}
        onClose={() => setImportDrawerOpen(false)}
        side="right"
        widthClass="max-w-[500px]"
        title="Unlock / Import Map Pack"
        subtitle={`Target family: ${selectedFamily} · Offline IndexedDB parser`}
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setImportDrawerOpen(false)}
              className="instrument-btn-secondary px-4 py-2 text-xs font-medium text-[#E8EDF4]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!importPreview}
              onClick={handleConfirmImport}
              className="instrument-btn-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Save &amp; Unlock Pack
            </button>
          </div>
        }
      >
        <div className="space-y-5">
          <p className="text-xs leading-relaxed text-[#98A4B8]">
            Import licensed ASAP2 A2L, JSON, or CSV map definitions locally. Files are parsed in-browser and never transmitted externally.
          </p>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingImport(true);
            }}
            onDragLeave={() => setIsDraggingImport(false)}
            onDrop={async (e) => {
              e.preventDefault();
              setIsDraggingImport(false);
              const f = e.dataTransfer.files?.[0];
              if (f) await processImportFile(f);
            }}
            onClick={() => importInputRef.current?.click()}
            className={`cursor-pointer rounded-[2px] border border-dashed px-4 py-10 text-center transition-colors ${
              isDraggingImport
                ? 'border-[#C83333] bg-[#C83333]/10'
                : 'border-white/18 bg-[#080B0F] hover:border-white/35'
            }`}
          >
            <FileUp className="w-6 h-6 text-[#C83333] mx-auto mb-2.5" aria-hidden="true" />
            <p className="text-sm font-medium text-white">
              Click or drop .a2l, .json, or .csv file
            </p>
            <p className="text-[11px] font-mono text-[#647185] mt-1">
              Assigned to {selectedFamily} · SHA-256 recorded on import
            </p>
            <input
              ref={importInputRef}
              type="file"
              accept=".a2l,.json,.csv"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) await processImportFile(f);
                e.target.value = '';
              }}
            />
          </div>

          <div className="instrument-well p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#98A4B8]">
            <span>Expected schema templates</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleDownloadTemplate('json')}
                className="inline-flex items-center gap-1 text-[#E8EDF4] hover:text-white underline font-mono text-[11px]"
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                JSON
              </button>
              <button
                type="button"
                onClick={() => handleDownloadTemplate('csv')}
                className="inline-flex items-center gap-1 text-[#E8EDF4] hover:text-white underline font-mono text-[11px]"
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                CSV
              </button>
            </div>
          </div>

          {importError && (
            <div className="rounded-[2px] border border-red-500/40 bg-[#1B1113] px-3.5 py-2.5 text-xs text-red-200">
              {importError}
            </div>
          )}

          {importPreview && (
            <div className="rounded-[2px] border border-emerald-500/35 bg-[#0A130F] p-3.5 space-y-2 text-xs">
              <p className="font-semibold text-emerald-300 font-mono text-[11px] uppercase">
                Parse Preview Ready
              </p>
              <p className="text-white font-medium truncate">{importPreview.pack.sourceFileName}</p>
              <div className="font-mono tabular-nums text-[#E8EDF4]">
                {importPreview.pack.folders.length} folders ·{' '}
                {computeMapPackTotals(importPreview.pack).entryCount} valid map entries
                {importPreview.skippedCount > 0 ? ` · ${importPreview.skippedCount} skipped` : ''}
              </div>
              {importPreview.warnings.length > 0 && (
                <ul className="text-[11px] text-amber-200/90 list-disc pl-4 space-y-0.5 max-h-24 overflow-y-auto">
                  {importPreview.warnings.slice(0, 6).map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </InstrumentDrawer>
    </div>
  );
}
