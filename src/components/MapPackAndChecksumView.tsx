import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FileUp,
  Folder,
  FolderOpen,
  Layers,
  LockOpen,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  BinaryFileRecord,
  CalibrationMapDefinition,
  ChecksumLogEntry,
  MapPackEntry,
  MapPackRecord,
  NavSection,
  VehicleEcuRecord,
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
import { computeMapStatistics, computeSha256Hex, formatBytes } from '../utils/binaryAnalyzer';
import { sendTechnicalReasoning } from '../services/aiService';
import {
  buildMetadataExportCsv,
  buildMetadataExportJson,
  filterAndSortWorkbenchRows,
  flattenMapPackRows,
  matchCalibrationDataset,
  type WorkbenchRowStatus,
  type WorkbenchSortKey,
  type WorkbenchTableRow,
} from '../utils/calibrationWorkbenchHelpers';
import { CalibrationSurface3D } from './CalibrationSurface3D';
import { CalibrationHexDiffPanel } from './CalibrationHexDiffPanel';
import { ChecksumValidationColumn } from './ChecksumValidationColumn';
import { InstrumentDrawer } from './InstrumentDrawer';

interface MapPackAndChecksumViewProps {
  files: BinaryFileRecord[];
  mapPacks: MapPackRecord[];
  checksumLogs?: ChecksumLogEntry[];
  maps?: CalibrationMapDefinition[];
  activeEcu?: VehicleEcuRecord | null;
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
  centerTab?: CenterModeTab;
  onCenterTabChange?: (tab: CenterModeTab) => void;
}

type CenterModeTab = 'table' | 'surface' | 'hexdiff';
type MobileColumnTab = 'explorer' | 'editor' | 'checksum';

const DEFAULT_RAMTI_LOGO = '/src/assets/images/ramti_emblem_mark_1797851310784.jpg';
const COL_STORAGE_KEY = 'ramti_workbench_col_widths_v1';

interface ColumnWidths {
  leftPct: number;
  rightPct: number;
}

function loadSavedColumnWidths(): ColumnWidths {
  try {
    const raw = localStorage.getItem(COL_STORAGE_KEY);
    if (!raw) return { leftPct: 22, rightPct: 22 };
    const parsed = JSON.parse(raw) as Partial<ColumnWidths>;
    const leftPct = Math.min(32, Math.max(16, Number(parsed.leftPct) || 22));
    const rightPct = Math.min(32, Math.max(16, Number(parsed.rightPct) || 22));
    return { leftPct, rightPct };
  } catch {
    return { leftPct: 22, rightPct: 22 };
  }
}

export function MapPackAndChecksumView({
  files,
  mapPacks,
  checksumLogs = [],
  maps = [],
  activeEcu = null,
  onSaveMapPack,
  onDeleteMapPack,
  onRecordChecksumLog,
  onLogAudit,
  settings,
  isOnline,
  geminiConfigured,
  centerTab,
  onCenterTabChange,
}: MapPackAndChecksumViewProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const workspaceGridRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  // Active ECU family & pack
  const [selectedFamily, setSelectedFamily] = useState<string>('MD1CP004');
  const [familyFilterQuery, setFamilyFilterQuery] = useState<string>('');
  const [activePackId, setActivePackId] = useState<string>('tax-md1cp004');
  const [statusNote, setStatusNote] = useState<string | null>(
    'Loaded MD1CP004 reference taxonomy preview. Import A2L, JSON, or CSV to inspect verified map offsets.'
  );

  // Column widths & responsive drawers
  const [colWidths, setColWidths] = useState<ColumnWidths>(loadSavedColumnWidths);
  const [leftCollapsed, setLeftCollapsed] = useState<boolean>(false);
  const [rightCollapsed, setRightCollapsed] = useState<boolean>(false);
  const [draggingSide, setDraggingSide] = useState<'left' | 'right' | null>(null);
  const [mobileColumnTab, setMobileColumnTab] = useState<MobileColumnTab>('editor');
  const [tabletLeftDrawerOpen, setTabletLeftDrawerOpen] = useState<boolean>(false);
  const [tabletRightDrawerOpen, setTabletRightDrawerOpen] = useState<boolean>(false);

  // Explorer & Center Table selection/filtering
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [explorerSearchQuery, setExplorerSearchQuery] = useState<string>('');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [pendingDeletePackId, setPendingDeletePackId] = useState<string | null>(null);

  // Center Mode & Toolbar state
  const [centerMode, setCenterModeState] = useState<CenterModeTab>(centerTab || 'table');

  const setCenterMode = useCallback(
    (mode: CenterModeTab) => {
      setCenterModeState(mode);
      onCenterTabChange?.(mode);
    },
    [onCenterTabChange]
  );

  useEffect(() => {
    if (centerTab && centerTab !== centerMode) {
      setCenterModeState(centerTab);
    }
  }, [centerTab, centerMode]);

  const [tableSearchQuery, setTableSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | WorkbenchRowStatus>('all');
  const [sortKey, setSortKey] = useState<WorkbenchSortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(true);
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);

  // Surface tab local visualization state
  const [surfaceMode, setSurfaceMode] = useState<'original' | 'comparison' | 'delta'>('comparison');
  const [surfaceViewMode, setSurfaceViewMode] = useState<'both' | '3d' | '2d'>('both');
  const [manualSandboxMapId, setManualSandboxMapId] = useState<string | null>(null);

  // AI category insight (Gemini-backed)
  const [aiInsight, setAiInsight] = useState<{
    folderName: string;
    text: string;
    model: string;
  } | null>(null);
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Import slide-over drawer state
  const [importDrawerOpen, setImportDrawerOpen] = useState<boolean>(false);
  const [importTargetFamily, setImportTargetFamily] = useState<string>('MD1CP004');
  const [importRawFile, setImportRawFile] = useState<{
    fileName: string;
    sizeBytes: number;
    text: string;
    sha256: string;
  } | null>(null);
  const [importPreview, setImportPreview] = useState<MapPackParseResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isDraggingImport, setIsDraggingImport] = useState<boolean>(false);

  const allPacks = useMemo(
    () => [...mapPacks, ...REFERENCE_TAXONOMY_PACKS],
    [mapPacks]
  );

  const activePack = useMemo(
    () => allPacks.find((p) => p.id === activePackId) || REFERENCE_TAXONOMY_PACKS[0],
    [allPacks, activePackId]
  );

  const availableFamilies = useMemo(() => {
    const merged = new Set<string>(SUPPORTED_ECU_FAMILIES);
    mapPacks.forEach((p) => {
      if (p.ecuFamily) merged.add(p.ecuFamily);
    });
    const list = Array.from(merged);
    const q = familyFilterQuery.trim().toLowerCase();
    if (!q) return list;
    const filtered = list.filter((f) => f.toLowerCase().includes(q));
    return filtered.length > 0 ? filtered : list;
  }, [mapPacks, familyFilterQuery]);

  const totals = useMemo(() => computeMapPackTotals(activePack), [activePack]);
  const isImportedPack = activePack.sourceKind !== 'taxonomy-preview';

  const explorerTree = useMemo(
    () => filterMapPackFolders(activePack.folders, explorerSearchQuery),
    [activePack.folders, explorerSearchQuery]
  );

  const selectedFolder = useMemo(
    () => activePack.folders.find((f) => f.id === selectedFolderId) || null,
    [activePack.folders, selectedFolderId]
  );

  // Flattened + filtered + sorted rows for Center 8-column Data Table
  const rawScopedRows = useMemo(
    () => flattenMapPackRows(activePack, selectedFolderId),
    [activePack, selectedFolderId]
  );

  const tableRows = useMemo(
    () =>
      filterAndSortWorkbenchRows(rawScopedRows, {
        searchQuery: tableSearchQuery,
        statusFilter,
        sortKey,
        sortDir,
      }),
    [rawScopedRows, tableSearchQuery, statusFilter, sortKey, sortDir]
  );

  const selectedRow: WorkbenchTableRow | null = useMemo(() => {
    if (selectedRowId) {
      return rawScopedRows.find((r) => r.id === selectedRowId) || null;
    }
    return tableRows[0] || null;
  }, [selectedRowId, rawScopedRows, tableRows]);

  const selectedEntryForHex: { folderName: string; entry: MapPackEntry } | null = useMemo(() => {
    if (!selectedRow?.entry) return null;
    return { folderName: selectedRow.folderName, entry: selectedRow.entry };
  }, [selectedRow]);

  // Auto-matched calibration matrix for 2D/3D Surface tab (never fabricates data)
  const autoMatchedMap = useMemo(
    () =>
      matchCalibrationDataset(
        selectedRow?.name ?? null,
        selectedRow?.folderName ?? selectedFolder?.name ?? null,
        maps
      ),
    [selectedRow, selectedFolder, maps]
  );

  const activeSurfaceMap: CalibrationMapDefinition | null = useMemo(() => {
    if (manualSandboxMapId) {
      return maps.find((m) => m.id === manualSandboxMapId) || null;
    }
    return autoMatchedMap;
  }, [manualSandboxMapId, autoMatchedMap, maps]);

  const surfaceStats = useMemo(
    () => (activeSurfaceMap ? computeMapStatistics(activeSurfaceMap) : null),
    [activeSurfaceMap]
  );

  // Persist desktop column proportions
  useEffect(() => {
    try {
      localStorage.setItem(COL_STORAGE_KEY, JSON.stringify(colWidths));
    } catch {
      // Ignore storage quota errors
    }
  }, [colWidths]);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [exportMenuOpen]);

  // Drag-resize handler for Left & Right splitter handles on desktop
  useEffect(() => {
    if (!draggingSide) return;

    const handlePointerMove = (e: PointerEvent) => {
      const container = workspaceGridRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;

      if (draggingSide === 'left') {
        const rawPct = ((e.clientX - rect.left) / rect.width) * 100;
        const clamped = Math.min(32, Math.max(16, Math.round(rawPct * 10) / 10));
        setColWidths((prev) => ({ ...prev, leftPct: clamped }));
      } else {
        const rawPct = ((rect.right - e.clientX) / rect.width) * 100;
        const clamped = Math.min(32, Math.max(16, Math.round(rawPct * 10) / 10));
        setColWidths((prev) => ({ ...prev, rightPct: clamped }));
      }
    };

    const stopDrag = () => setDraggingSide(null);

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
    };
  }, [draggingSide]);

  const brandLogoSrc = settings.customLogoDataUrl || DEFAULT_RAMTI_LOGO;

  const selectPackByFamily = (family: string) => {
    setSelectedFamily(family);
    const importedMatch = mapPacks.find(
      (p) => p.ecuFamily.toLowerCase() === family.toLowerCase()
    );
    const refMatch =
      REFERENCE_TAXONOMY_PACKS.find(
        (p) => p.ecuFamily.toLowerCase() === family.toLowerCase()
      ) || REFERENCE_TAXONOMY_PACKS[0];

    const chosen = importedMatch || refMatch;
    setActivePackId(chosen.id);
    setSelectedFolderId(null);
    setSelectedRowId(null);
    setManualSandboxMapId(null);
    setExpandedFolders(new Set());
    setAiInsight(null);
    setAiError(null);

    const chosenTotals = computeMapPackTotals(chosen);
    if (importedMatch) {
      setStatusNote(
        `Matched imported ${importedMatch.sourceKind.replace('imported-', '').toUpperCase()} pack "${importedMatch.name}" (${chosenTotals.displayCount} maps across ${chosenTotals.folderCount} folders).`
      );
      onLogAudit('Matched Imported Map Pack', `${family} -> ${importedMatch.name}`);
    } else {
      setStatusNote(
        `No imported definition pack found for ${family}. Showing reference taxonomy preview (${chosenTotals.folderCount} categories · ${chosenTotals.displayCount} preview slots).`
      );
      onLogAudit('Loaded Reference Taxonomy', `${family} (${chosenTotals.folderCount} categories)`);
    }
  };

  const toggleFolderExpand = (folderId: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const handleSortClick = (key: WorkbenchSortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const handleRefreshWorkspace = () => {
    setTableSearchQuery('');
    setStatusFilter('all');
    setSortKey('name');
    setSortDir('asc');
    setSelectedFolderId(null);
    setManualSandboxMapId(null);
    setStatusNote(
      `Refreshed ${activePack.ecuFamily} workspace (${totals.folderCount} categories · ${totals.displayCount} definitions).`
    );
  };

  const handleExportMetadata = (format: 'json' | 'csv') => {
    setExportMenuOpen(false);
    const content =
      format === 'json'
        ? buildMetadataExportJson(activePack, tableRows)
        : buildMetadataExportCsv(activePack, tableRows);
    const blob = new Blob([content], {
      type: format === 'json' ? 'application/json' : 'text/csv',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ramti_${activePack.ecuFamily.toLowerCase()}_metadata.${format}`;
    a.click();
    URL.revokeObjectURL(url);
    onLogAudit(
      `Exported Map Metadata (${format.toUpperCase()})`,
      `${activePack.name} (${tableRows.length} rows)`,
      undefined,
      activePack.sourceSha256
    );
  };

  const processImportFile = async (file: File, targetFamilyOverride?: string) => {
    setImportError(null);
    setImportPreview(null);
    const fam = targetFamilyOverride || importTargetFamily || selectedFamily;
    try {
      const buffer = await file.arrayBuffer();
      const sha256 = await computeSha256Hex(buffer);
      const text = new TextDecoder('utf-8').decode(buffer);
      setImportRawFile({
        fileName: file.name,
        sizeBytes: buffer.byteLength,
        text,
        sha256,
      });
      const result = parseMapPackFile(file.name, text, fam, sha256);
      setImportPreview(result);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to parse map pack file.');
    }
  };

  const handleImportTargetFamilyChange = (nextFamily: string) => {
    setImportTargetFamily(nextFamily);
    if (!importRawFile) return;
    try {
      setImportError(null);
      const reparsed = parseMapPackFile(
        importRawFile.fileName,
        importRawFile.text,
        nextFamily,
        importRawFile.sha256
      );
      setImportPreview(reparsed);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Unable to re-parse with selected ECU family.'
      );
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview) return;
    await onSaveMapPack(importPreview.pack);
    setActivePackId(importPreview.pack.id);
    setSelectedFamily(importPreview.pack.ecuFamily);
    setSelectedFolderId(null);
    setSelectedRowId(null);
    const parsedTotals = computeMapPackTotals(importPreview.pack);
    setStatusNote(
      `Imported "${importPreview.pack.sourceFileName}" (${parsedTotals.entryCount} definitions across ${parsedTotals.folderCount} folders).`
    );
    setExpandedFolders(new Set(importPreview.pack.folders.slice(0, 3).map((f) => f.id)));
    onLogAudit(
      'Imported Map Pack',
      `${importPreview.pack.sourceFileName} (${parsedTotals.entryCount} entries)`,
      undefined,
      importPreview.pack.sourceSha256
    );
    setImportDrawerOpen(false);
    setImportPreview(null);
    setImportRawFile(null);
    setImportError(null);
  };

  const handleDownloadTemplate = (kind: 'json' | 'csv') => {
    const fam = importDrawerOpen ? importTargetFamily : selectedFamily;
    const content =
      kind === 'json' ? buildSampleJsonTemplate(fam) : buildSampleCsvTemplate();
    const blob = new Blob([content], {
      type: kind === 'json' ? 'application/json' : 'text/csv',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ramti_${fam.toLowerCase()}_mappack_template.${kind}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAskCategoryInsight = async (folderName: string) => {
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
        contextSummary: `Active Workspace: RAMTi Executive Calibration Workbench | ECU Family: ${activePack.ecuFamily} | Mode: ${activePack.sourceKind}`,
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

  const openImportDrawer = () => {
    setImportTargetFamily(selectedFamily);
    setImportPreview(null);
    setImportRawFile(null);
    setImportError(null);
    setImportDrawerOpen(true);
  };

  const renderStatusBadge = (status: WorkbenchRowStatus) => {
    switch (status) {
      case 'verified':
        return (
          <span className="inline-flex items-center gap-1 rounded-[2px] border border-emerald-500/35 bg-emerald-950/35 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 whitespace-nowrap">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            VERIFIED
          </span>
        );
      case 'missing-address':
        return (
          <span className="inline-flex items-center gap-1 rounded-[2px] border border-amber-500/35 bg-amber-950/35 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300 whitespace-nowrap">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            VERIFY ADDR
          </span>
        );
      case 'taxonomy-preview':
        return (
          <span className="inline-flex items-center gap-1 rounded-[2px] border border-amber-500/25 bg-[#17130C] px-1.5 py-0.5 font-mono text-[10px] text-amber-200/90 whitespace-nowrap">
            PREVIEW ONLY
          </span>
        );
      case 'empty-category':
        return (
          <span className="inline-flex items-center gap-1 rounded-[2px] border border-white/12 bg-[#0D1117] px-1.5 py-0.5 font-mono text-[10px] text-[#647185] whitespace-nowrap">
            EMPTY
          </span>
        );
    }
  };

  const renderSortIcon = (key: WorkbenchSortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3 h-3 text-[#647185] shrink-0" aria-hidden="true" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#C83333] shrink-0" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#C83333] shrink-0" aria-hidden="true" />
    );
  };

  const get2dCellBg = (val: number, isDelta: boolean) => {
    if (!surfaceStats) return 'transparent';
    if (isDelta) {
      if (Math.abs(val) < 1e-4) return 'transparent';
      return val > 0 ? 'rgba(200, 51, 51, 0.28)' : 'rgba(59, 130, 246, 0.26)';
    }
    const ratio = (val - surfaceStats.min) / Math.max(surfaceStats.max - surfaceStats.min, 1e-6);
    if (ratio < 0.35) return 'rgba(42, 76, 118, 0.32)';
    if (ratio < 0.72) return 'rgba(180, 126, 44, 0.28)';
    return 'rgba(200, 51, 51, 0.34)';
  };

  // LEFT COLUMN: ECU Family Explorer
  const renderExplorerBody = (allowDesktopCollapseButton: boolean, onTabletClose?: () => void) => (
    <aside
      aria-label="ECU Family Explorer"
      className="glass-instrument-panel flex flex-col h-full overflow-hidden"
    >
      {/* Header */}
      <div className="glass-instrument-header px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={brandLogoSrc}
            alt="RAMTi Trademark"
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-[2px] object-cover bg-[#080B0F] border border-white/15 shrink-0"
          />
          <div className="min-w-0">
            <p className="font-mono text-[9px] uppercase tracking-widest text-[#C83333] font-semibold truncate">
              RAMTi ECU Workbench
            </p>
            <h2 className="font-display text-xs font-bold text-white truncate">
              ECU Map Explorer
            </h2>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={openImportDrawer}
            title="Import Map Pack (.a2l, .json, .csv)"
            className="instrument-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[10px] font-mono text-[#E8EDF4]"
          >
            <LockOpen className="w-3 h-3 text-[#C83333]" aria-hidden="true" />
            Import
          </button>
          {allowDesktopCollapseButton && (
            <button
              type="button"
              onClick={() => setLeftCollapsed(true)}
              title="Collapse ECU Explorer"
              aria-label="Collapse ECU Explorer"
              className="hidden xl:inline-flex instrument-btn-secondary p-1 text-[#98A4B8] hover:text-white"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
            </button>
          )}
          {onTabletClose && (
            <button
              type="button"
              onClick={onTabletClose}
              title="Close ECU Explorer"
              aria-label="Close ECU Explorer"
              className="xl:hidden instrument-btn-secondary p-1 text-[#98A4B8] hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* ECU Family Selector + Search */}
      <div className="p-3 border-b border-white/10 bg-[#0D1117]/80 space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="workbench-ecu-family"
            className="font-mono text-[10px] uppercase tracking-wider text-[#7C8A9F]"
          >
            ECU Family Selector
          </label>
          <span className="font-mono text-[10px] text-[#647185] tabular-nums">
            {availableFamilies.length} families
          </span>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-[#647185]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={familyFilterQuery}
            onChange={(e) => setFamilyFilterQuery(e.target.value)}
            placeholder="Filter ECU family..."
            aria-label="Filter ECU family options"
            className="instrument-well w-full pl-7 pr-7 py-1 font-mono text-[11px] text-white placeholder-[#647185] focus:border-[#C83333] focus:outline-none"
          />
          {familyFilterQuery && (
            <button
              type="button"
              onClick={() => setFamilyFilterQuery('')}
              aria-label="Clear family filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#647185] hover:text-white"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <select
              id="workbench-ecu-family"
              value={selectedFamily}
              onChange={(e) => selectPackByFamily(e.target.value)}
              className="instrument-well w-full appearance-none px-2.5 py-1.5 pr-7 font-mono text-xs font-semibold text-white focus:border-[#C83333] focus:outline-none"
            >
              {availableFamilies.map((fam) => (
                <option key={fam} value={fam}>
                  {fam}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#98A4B8]"
              aria-hidden="true"
            />
          </div>
          <button
            type="button"
            onClick={() => selectPackByFamily(selectedFamily)}
            className="instrument-btn-primary px-2.5 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap shrink-0"
          >
            Find
          </button>
        </div>

        {/* Category Search & Expand Controls */}
        <div className="pt-1.5 border-t border-white/6 space-y-1.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-[#647185]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={explorerSearchQuery}
              onChange={(e) => setExplorerSearchQuery(e.target.value)}
              placeholder="Search categories or maps..."
              aria-label="Search map categories"
              className="instrument-well w-full pl-7 pr-7 py-1 text-[11px] text-white placeholder-[#647185] focus:border-[#C83333] focus:outline-none"
            />
            {explorerSearchQuery && (
              <button
                type="button"
                onClick={() => setExplorerSearchQuery('')}
                aria-label="Clear category search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#647185] hover:text-white"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setExpandedFolders(new Set(explorerTree.folders.map((f) => f.id)))
                }
                className="instrument-btn-secondary px-2 py-1 text-[10px] font-mono text-[#E8EDF4]"
              >
                Expand All
              </button>
              <button
                type="button"
                onClick={() => setExpandedFolders(new Set())}
                className="instrument-btn-secondary px-2 py-1 text-[10px] font-mono text-[#98A4B8]"
              >
                Collapse
              </button>
            </div>
            {selectedFolderId && (
              <button
                type="button"
                onClick={() => {
                  setSelectedFolderId(null);
                  setSelectedRowId(null);
                }}
                className="font-mono text-[10px] text-[#C83333] hover:text-red-300 underline"
              >
                All Categories
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Category Tree */}
      <div className="flex-1 overflow-y-auto divide-y divide-white/6 bg-[#080B0F]/80">
        {explorerTree.folders.length === 0 ? (
          <div className="p-5 text-center space-y-1">
            <p className="text-xs font-medium text-[#E8EDF4]">No categories match</p>
            <p className="text-[11px] text-[#647185]">
              Clear filter or import an A2L/JSON/CSV pack.
            </p>
          </div>
        ) : (
          explorerTree.folders.map((folder) => {
            const count = folder.entries.length || folder.previewCount || 0;
            const expanded = explorerTree.isFiltering || expandedFolders.has(folder.id);
            const isActiveFolder = selectedFolderId === folder.id;
            const verifiedCount = folder.entries.filter(
              (e) => e.status === 'imported-verified' && e.addressHex
            ).length;
            const isPreview = activePack.sourceKind === 'taxonomy-preview';
            const statusDotClass =
              folder.entries.length === 0
                ? isPreview
                  ? 'bg-amber-400/80'
                  : 'bg-[#647185]'
                : verifiedCount === folder.entries.length
                ? 'bg-emerald-400'
                : 'bg-amber-400';

            return (
              <div key={folder.id}>
                <div
                  className={`flex items-center gap-1 px-2 py-1.5 transition-colors ${
                    isActiveFolder
                      ? 'bg-[#18202C] border-l-2 border-l-[#C83333]'
                      : 'hover:bg-[#121720] border-l-2 border-l-transparent'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`${expanded ? 'Collapse' : 'Expand'} ${folder.name}`}
                    onClick={() => toggleFolderExpand(folder.id)}
                    className="p-1 text-[#7C8A9F] hover:text-white shrink-0"
                  >
                    {expanded ? (
                      <ChevronDown className="w-3 h-3" />
                    ) : (
                      <ChevronRight className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFolderId(folder.id);
                      setSelectedRowId(null);
                      setManualSandboxMapId(null);
                      setTabletLeftDrawerOpen(false);
                    }}
                    className="flex flex-1 items-center gap-2 min-w-0 py-0.5 text-left"
                  >
                    {expanded ? (
                      <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                    )}
                    <span className="text-[12px] font-medium text-[#E8EDF4] truncate flex-1">
                      {folder.name}
                    </span>
                    <span
                      title={
                        isPreview
                          ? 'Reference taxonomy preview'
                          : verifiedCount > 0
                          ? `${verifiedCount} verified definitions`
                          : 'Requires address verification'
                      }
                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${statusDotClass}`}
                    />
                    <span className="font-mono tabular-nums text-[10px] text-[#7C8A9F] shrink-0">
                      {count}
                    </span>
                  </button>
                </div>

                {expanded && (
                  <div className="bg-[#080B0F] border-t border-white/6 pl-7 pr-2 py-1.5 space-y-0.5">
                    {folder.entries.length > 0 ? (
                      folder.entries.map((entry) => {
                        const isMapSelected = selectedRow?.entry?.id === entry.id;
                        return (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => {
                              setSelectedFolderId(folder.id);
                              setSelectedRowId(entry.id);
                              setManualSandboxMapId(null);
                              setInspectorOpen(true);
                              setMobileColumnTab('editor');
                              setTabletLeftDrawerOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-[2px] px-2 py-1 text-left text-[11px] transition-colors ${
                              isMapSelected
                                ? 'bg-[#C83333]/20 text-white font-semibold border border-[#C83333]/40'
                                : 'text-[#98A4B8] hover:bg-[#121720] hover:text-white'
                            }`}
                          >
                            <span className="truncate">{entry.name}</span>
                            <span
                              className={`font-mono tabular-nums text-[10px] shrink-0 ${
                                entry.addressHex ? 'text-emerald-400/90' : 'text-amber-300/80'
                              }`}
                            >
                              {entry.addressHex || 'NO ADDR'}
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <p className="py-1 px-1 text-[10px] font-mono text-[#647185]">
                        {isPreview
                          ? `Taxonomy preview (${count} slots) · Import A2L/JSON/CSV`
                          : 'Empty category'}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Saved Imported Packs Footer */}
      {mapPacks.length > 0 && (
        <div className="border-t border-white/10 bg-[#0A0E14] p-3 space-y-1.5 shrink-0">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase text-[#7C8A9F]">
              Imported Packs ({mapPacks.length})
            </span>
            <span className="font-mono text-[10px] text-emerald-400">IndexedDB</span>
          </div>
          <div className="space-y-1 max-h-28 overflow-y-auto">
            {mapPacks.map((pack) => {
              const isCurrent = pack.id === activePackId;
              const pCount = computeMapPackTotals(pack).entryCount;
              const confirmingDelete = pendingDeletePackId === pack.id;
              return (
                <div
                  key={pack.id}
                  className={`rounded-[2px] px-2 py-1.5 text-[11px] border ${
                    isCurrent
                      ? 'bg-[#18202C] border-white/16 text-white'
                      : 'border-white/6 bg-[#0D1117] text-[#98A4B8]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActivePackId(pack.id);
                        setSelectedFamily(pack.ecuFamily);
                        setSelectedFolderId(null);
                        setSelectedRowId(null);
                        setPendingDeletePackId(null);
                        setStatusNote(
                          `Opened imported pack "${pack.name}" (${pCount} definitions).`
                        );
                      }}
                      className="text-left truncate flex-1 font-mono"
                    >
                      {pack.name} · {pCount}
                    </button>
                    {!confirmingDelete && (
                      <button
                        type="button"
                        aria-label={`Delete ${pack.name}`}
                        onClick={() => setPendingDeletePackId(pack.id)}
                        className="p-0.5 text-[#647185] hover:text-red-400 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  {confirmingDelete && (
                    <div className="mt-1.5 pt-1.5 border-t border-white/10 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-red-300 font-mono">Remove pack?</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPendingDeletePackId(null)}
                          className="px-1.5 py-0.5 text-[10px] font-mono text-[#98A4B8] hover:text-white border border-white/10 rounded-[2px]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteMapPack(pack.id);
                            setPendingDeletePackId(null);
                            if (activePackId === pack.id) {
                              setActivePackId('tax-md1cp004');
                              setSelectedFamily('MD1CP004');
                              setSelectedFolderId(null);
                              setSelectedRowId(null);
                            }
                          }}
                          className="px-1.5 py-0.5 text-[10px] font-mono bg-[#C83333] text-white rounded-[2px]"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );

  // Desktop dynamic flex percentages (clamped 16-32%)
  const leftBasis = leftCollapsed ? '44px' : `${colWidths.leftPct}%`;
  const rightBasis = rightCollapsed ? '44px' : `${colWidths.rightPct}%`;

  return (
    <div className="space-y-3">
      {/* Compact Top Breadcrumb + Telemetry Context Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={brandLogoSrc}
            alt="RAMTi Emblem"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-[2px] object-cover bg-[#080B0F] border border-white/15 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-[10px] font-mono text-[#7C8A9F] truncate">
              RAMTi WORKBENCH <span className="text-white/20 mx-1">/</span> EXECUTIVE CALIBRATION EDITOR
              {activeEcu ? ` · ${activeEcu.ecuManufacturer} ${activeEcu.ecuFamily}` : ''}
            </div>
            <h1 className="font-display text-lg lg:text-xl font-bold tracking-tight text-white truncate">
              Calibration &amp; Checksum Workbench
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Tablet (<xl >=md) slide-over drawer triggers */}
          <div className="hidden md:flex xl:hidden items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTabletLeftDrawerOpen(true)}
              className="instrument-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#E8EDF4]"
            >
              <FolderOpen className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              ECU Explorer
            </button>
            <button
              type="button"
              onClick={() => setTabletRightDrawerOpen(true)}
              className="instrument-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#E8EDF4]"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#C83333]" aria-hidden="true" />
              Checksum Status
            </button>
          </div>

          <div className="instrument-well px-2.5 py-1 text-[11px] font-mono tabular-nums text-[#98A4B8] whitespace-nowrap">
            {activePack.ecuFamily} · {totals.folderCount} categories · {totals.displayCount} maps
          </div>
        </div>
      </div>

      {/* Mobile (<md) 3-Column Mode Switcher */}
      <div className="md:hidden grid grid-cols-3 gap-1 instrument-well p-1">
        {(
          [
            ['explorer', 'ECU Explorer'],
            ['editor', 'Data Editor'],
            ['checksum', 'Checksum'],
          ] as Array<[MobileColumnTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMobileColumnTab(id)}
            className={`min-h-[44px] rounded-[2px] px-2 text-xs font-semibold transition-colors ${
              mobileColumnTab === id
                ? 'bg-[#C83333] text-white'
                : 'text-[#98A4B8] hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Desktop 3-Column Workspace (22% | 56% | 22% resizable & collapsible) + Mobile Switcher */}
      <div
        ref={workspaceGridRef}
        className={`flex flex-col xl:flex-row xl:h-[calc(100vh-165px)] xl:min-h-[650px] gap-3 xl:gap-0 items-stretch ${
          draggingSide ? 'select-none' : 'select-auto'
        }`}
      >
        {/* LEFT COLUMN: ECU FAMILY EXPLORER */}
        <div
          className={`${
            mobileColumnTab === 'explorer' ? 'block' : 'hidden'
          } xl:block shrink-0 min-w-0 h-[560px] xl:h-full`}
          style={{ flexBasis: leftBasis, width: undefined }}
        >
          {leftCollapsed ? (
            <div className="hidden xl:flex glass-instrument-panel h-full flex-col items-center py-3 gap-3 w-[44px]">
              <button
                type="button"
                onClick={() => setLeftCollapsed(false)}
                title="Expand ECU Family Explorer"
                aria-label="Expand ECU Family Explorer"
                className="instrument-btn-secondary p-2 text-[#E8EDF4]"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
              <span
                className="font-mono text-[10px] tracking-widest uppercase text-[#98A4B8] select-none"
                style={{ writingMode: 'vertical-rl' }}
              >
                ECU EXPLORER
              </span>
            </div>
          ) : (
            renderExplorerBody(true)
          )}
        </div>

        {/* Left Splitter Handle (desktop only) */}
        {!leftCollapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize ECU Explorer panel"
            data-dragging={draggingSide === 'left' ? 'true' : 'false'}
            onPointerDown={(e) => {
              e.preventDefault();
              setDraggingSide('left');
            }}
            className="hidden xl:flex workbench-resize-handle"
          />
        )}

        {/* CENTER COLUMN: CALIBRATION DATA EDITOR */}
        <main
          aria-label="Calibration Data Editor"
          className={`${
            mobileColumnTab === 'editor' ? 'flex' : 'hidden'
          } md:flex flex-col flex-1 min-w-0 glass-instrument-panel overflow-hidden xl:h-full`}
        >
          {/* Editor Header Metadata Strip */}
          <div className="glass-instrument-header px-4 py-2.5 space-y-2 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="rounded-[2px] border border-[#C83333]/50 bg-[#C83333]/15 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                  {activePack.ecuFamily}
                </span>
                <span className="font-display text-sm font-bold text-white truncate">
                  {activePack.name}
                </span>
                <span
                  className={`rounded-[2px] border px-2 py-0.5 font-mono text-[10px] uppercase font-semibold ${
                    isImportedPack
                      ? 'border-emerald-500/35 bg-emerald-950/35 text-emerald-300'
                      : 'border-amber-500/35 bg-[#17130C] text-amber-300'
                  }`}
                >
                  {isImportedPack ? 'IMPORTED DEFINITION PACK' : 'TAXONOMY PREVIEW'}
                </span>
                {selectedFolder && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFolderId(null);
                      setSelectedRowId(null);
                    }}
                    title="Click to show all categories"
                    className="inline-flex items-center gap-1 rounded-[2px] border border-white/15 bg-[#080B0F] px-2 py-0.5 font-mono text-[10px] text-[#E8EDF4] hover:border-[#C83333]"
                  >
                    <span>Category: {selectedFolder.name}</span>
                    <X className="w-2.5 h-2.5 text-[#98A4B8]" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] tabular-nums text-[#98A4B8]">
                <span>{tableRows.length} rows</span>
                <span>·</span>
                <span className="truncate max-w-[180px]">
                  Source: {activePack.sourceFileName || 'Built-in Reference'}
                </span>
              </div>
            </div>

            {statusNote && (
              <p className="text-[11px] text-[#98A4B8] truncate">{statusNote}</p>
            )}

            {/* Mode Switcher Tabs + Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div
                role="tablist"
                aria-label="Calibration Data Editor Modes"
                className="instrument-well inline-flex items-center gap-1 p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={centerMode === 'table'}
                  onClick={() => setCenterMode('table')}
                  className={`inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    centerMode === 'table'
                      ? 'bg-[#C83333] text-white'
                      : 'text-[#98A4B8] hover:text-white'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Map Table
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={centerMode === 'surface'}
                  onClick={() => setCenterMode('surface')}
                  className={`inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    centerMode === 'surface'
                      ? 'bg-[#C83333] text-white'
                      : 'text-[#98A4B8] hover:text-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  2D / 3D Surface
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={centerMode === 'hexdiff'}
                  onClick={() => setCenterMode('hexdiff')}
                  className={`inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    centerMode === 'hexdiff'
                      ? 'bg-[#C83333] text-white'
                      : 'text-[#98A4B8] hover:text-white'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Hex Diff
                </button>
              </div>

              {/* Compact Toolbar Actions */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRefreshWorkspace}
                  title="Refresh view & clear table filters"
                  className="instrument-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#E8EDF4]"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={openImportDrawer}
                  className="instrument-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#E8EDF4]"
                >
                  <FileUp className="w-3 h-3 text-[#C83333]" aria-hidden="true" />
                  Import Pack
                </button>

                <div className="relative" ref={exportMenuRef}>
                  <button
                    type="button"
                    aria-expanded={exportMenuOpen}
                    onClick={() => setExportMenuOpen((v) => !v)}
                    className="instrument-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#E8EDF4]"
                  >
                    <Download className="w-3 h-3" aria-hidden="true" />
                    Export
                    <ChevronDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                  {exportMenuOpen && (
                    <div className="console-menu-pop absolute right-0 top-full mt-1 z-30 w-40 rounded-[2px] border border-white/14 bg-[#121720] p-1 shadow-xl">
                      <button
                        type="button"
                        onClick={() => handleExportMetadata('json')}
                        className="flex w-full items-center justify-between px-2.5 py-1.5 text-left font-mono text-[11px] text-[#E8EDF4] hover:bg-[#1D2532] rounded-[2px]"
                      >
                        <span>Export JSON</span>
                        <span className="text-[#647185]">.json</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportMetadata('csv')}
                        className="flex w-full items-center justify-between px-2.5 py-1.5 text-left font-mono text-[11px] text-[#E8EDF4] hover:bg-[#1D2532] rounded-[2px]"
                      >
                        <span>Export CSV</span>
                        <span className="text-[#647185]">.csv</span>
                      </button>
                    </div>
                  )}
                </div>

                {centerMode === 'table' && (
                  <button
                    type="button"
                    onClick={() => setInspectorOpen((v) => !v)}
                    className={`rounded-[2px] border px-2.5 py-1 text-[11px] font-medium inline-flex items-center gap-1 ${
                      inspectorOpen
                        ? 'border-[#C83333]/60 bg-[#C83333]/15 text-white'
                        : 'border-white/12 bg-[#161C26] text-[#98A4B8] hover:text-white'
                    }`}
                  >
                    {inspectorOpen ? (
                      <EyeOff className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <Eye className="w-3 h-3" aria-hidden="true" />
                    )}
                    Inspector
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* CENTER WORKSPACE BODY (Independent Scrollable Area) */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#0D1117]/95">
            {/* TAB 1: DENSE 8-COLUMN MAP TABLE + DETAIL INSPECTOR */}
            {centerMode === 'table' && (
              <>
                {/* Search & Status Filter Bar */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#647185]"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={tableSearchQuery}
                      onChange={(e) => setTableSearchQuery(e.target.value)}
                      placeholder="Filter maps by name, hex offset, unit, or type..."
                      aria-label="Search calibration table"
                      className="instrument-well w-full pl-8 pr-8 py-1.5 text-xs text-white placeholder-[#647185] focus:border-[#C83333] focus:outline-none"
                    />
                    {tableSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setTableSearchQuery('')}
                        aria-label="Clear table search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#647185] hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="instrument-well inline-flex items-center gap-1 p-0.5 text-[11px]">
                    {(
                      [
                        ['all', 'All'],
                        ['verified', 'Verified'],
                        ['missing-address', 'Verify Addr'],
                        ['taxonomy-preview', 'Preview'],
                      ] as Array<['all' | WorkbenchRowStatus, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setStatusFilter(id)}
                        className={`rounded-[2px] px-2 py-1 font-mono transition-colors whitespace-nowrap ${
                          statusFilter === id
                            ? 'bg-[#18202C] text-white border border-white/15'
                            : 'text-[#98A4B8] hover:text-white border border-transparent'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dense Monospaced 8-Column Data Table */}
                <div className="instrument-panel overflow-hidden">
                  <div className="overflow-x-auto max-h-[370px] overflow-y-auto">
                    <table className="w-full border-collapse text-left">
                      <thead className="sticky top-0 z-10 bg-[#151B25] border-b border-white/14 font-mono text-[10px] uppercase tracking-wider text-[#98A4B8]">
                        <tr>
                          {(
                            [
                              ['name', 'Map Name', 'text-left'],
                              ['address', 'Address / Offset', 'text-left'],
                              ['dimensions', 'Dimensions', 'text-left'],
                              ['dataType', 'Data Type', 'text-left'],
                              ['unit', 'Unit', 'text-left'],
                              ['factor', 'Factor', 'text-right'],
                              ['offset', 'Offset', 'text-right'],
                              ['status', 'Verification Status', 'text-left'],
                            ] as Array<[WorkbenchSortKey, string, string]>
                          ).map(([key, label, align]) => (
                            <th
                              key={key}
                              className={`py-2 px-2.5 font-semibold whitespace-nowrap ${align}`}
                            >
                              <button
                                type="button"
                                onClick={() => handleSortClick(key)}
                                className={`inline-flex items-center gap-1 hover:text-white ${
                                  align === 'text-right' ? 'flex-row-reverse' : ''
                                }`}
                              >
                                <span>{label}</span>
                                {renderSortIcon(key)}
                              </button>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/6 bg-[#080B0F] text-xs">
                        {tableRows.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-10 px-4 text-center space-y-1">
                              <p className="text-sm font-medium text-[#E8EDF4]">
                                No calibration entries match the active filters
                              </p>
                              <p className="text-xs text-[#647185]">
                                Clear search/status filters or import an A2L, JSON, or CSV pack.
                              </p>
                            </td>
                          </tr>
                        ) : (
                          tableRows.map((row) => {
                            const isSelected = selectedRow?.id === row.id;
                            return (
                              <tr
                                key={row.id}
                                onClick={() => {
                                  setSelectedRowId(row.id);
                                  setManualSandboxMapId(null);
                                }}
                                className={`cursor-pointer transition-colors ${
                                  isSelected
                                    ? 'bg-[#18202C] ring-1 ring-inset ring-[#C83333]/65 text-white'
                                    : 'text-[#E8EDF4] hover:bg-[#121720]'
                                }`}
                              >
                                <td className="py-1.5 px-2.5 max-w-[230px]">
                                  <div className="truncate font-medium">{row.name}</div>
                                  <div className="truncate font-mono text-[10px] text-[#647185]">
                                    {row.folderName}
                                  </div>
                                </td>
                                <td className="py-1.5 px-2.5 font-mono tabular-nums whitespace-nowrap text-[11px]">
                                  {row.addressHex ? (
                                    <span className="text-emerald-300">{row.addressHex}</span>
                                  ) : (
                                    <span className="text-[#647185]">NOT PROVIDED</span>
                                  )}
                                </td>
                                <td className="py-1.5 px-2.5 font-mono tabular-nums whitespace-nowrap text-[11px] text-[#98A4B8]">
                                  {row.dimensions || <span className="text-[#647185]">NOT PROVIDED</span>}
                                </td>
                                <td className="py-1.5 px-2.5 font-mono whitespace-nowrap text-[11px] text-[#98A4B8]">
                                  {row.dataType || <span className="text-[#647185]">NOT PROVIDED</span>}
                                </td>
                                <td className="py-1.5 px-2.5 font-mono whitespace-nowrap text-[11px] text-[#98A4B8]">
                                  {row.unit || <span className="text-[#647185]">NOT PROVIDED</span>}
                                </td>
                                <td className="py-1.5 px-2.5 font-mono tabular-nums text-right whitespace-nowrap text-[11px] text-[#98A4B8]">
                                  {row.factor !== null ? (
                                    row.factor
                                  ) : (
                                    <span className="text-[#647185]">NOT PROVIDED</span>
                                  )}
                                </td>
                                <td className="py-1.5 px-2.5 font-mono tabular-nums text-right whitespace-nowrap text-[11px] text-[#98A4B8]">
                                  {row.offset !== null ? (
                                    row.offset
                                  ) : (
                                    <span className="text-[#647185]">NOT PROVIDED</span>
                                  )}
                                </td>
                                <td className="py-1.5 px-2.5 whitespace-nowrap">
                                  {renderStatusBadge(row.verificationStatus)}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Map Detail Inspector */}
                {inspectorOpen && (
                  <section
                    aria-label="Map Detail Inspector"
                    className="instrument-panel p-3.5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-wider text-[#7C8A9F]">
                          Map Detail Inspector
                        </p>
                        <h3 className="font-display text-sm font-bold text-white">
                          {selectedRow ? selectedRow.name : 'Select a row above to inspect'}
                        </h3>
                      </div>

                      {selectedRow && (
                        <div className="flex flex-wrap items-center gap-2">
                          {renderStatusBadge(selectedRow.verificationStatus)}
                          {selectedRow.addressHex && (
                            <button
                              type="button"
                              onClick={() => setCenterMode('hexdiff')}
                              className="instrument-btn-primary inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap"
                            >
                              <Crosshair className="w-3 h-3" aria-hidden="true" />
                              Inspect in Hex Diff ({selectedRow.addressHex})
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={aiLoading}
                            onClick={() => void handleAskCategoryInsight(selectedRow.folderName)}
                            className="instrument-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-[#E8EDF4] disabled:opacity-50"
                          >
                            <Sparkles className="w-3 h-3 text-[#C83333]" aria-hidden="true" />
                            {aiLoading ? 'Querying Gemini...' : 'Gemini Insight'}
                          </button>
                        </div>
                      )}
                    </div>

                    {selectedRow && (
                      <>
                        {selectedRow.verificationStatus === 'taxonomy-preview' && (
                          <div className="rounded-[2px] border border-amber-500/35 bg-[#17130C] px-3 py-2 text-xs text-amber-200 flex items-start gap-2">
                            <AlertTriangle
                              className="w-4 h-4 text-amber-400 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <span>
                              <strong>Reference Taxonomy Preview Only:</strong> Category taxonomy counts do not include memory addresses or scaling rules. Import a licensed A2L, JSON, or CSV map pack for verified definitions.
                            </span>
                          </div>
                        )}

                        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                          {[
                            ['Map Identifier', selectedRow.entry?.id || selectedRow.id],
                            ['Category', selectedRow.folderName],
                            ['Address / Offset', selectedRow.addressHex || 'NOT PROVIDED'],
                            ['Dimensions', selectedRow.dimensions || 'NOT PROVIDED'],
                            ['Data Type', selectedRow.dataType || 'NOT PROVIDED'],
                            ['Unit', selectedRow.unit || 'NOT PROVIDED'],
                            [
                              'Factor',
                              selectedRow.factor !== null
                                ? String(selectedRow.factor)
                                : 'NOT PROVIDED',
                            ],
                            [
                              'Offset / Bias',
                              selectedRow.offset !== null
                                ? String(selectedRow.offset)
                                : 'NOT PROVIDED',
                            ],
                            ['Import Status', activePack.sourceKind],
                            ['Source File', activePack.sourceFileName || 'NOT PROVIDED'],
                            [
                              'Source SHA-256',
                              activePack.sourceSha256
                                ? `${activePack.sourceSha256.slice(0, 18)}…`
                                : 'NOT PROVIDED',
                            ],
                            [
                              'Verification Notes',
                              selectedRow.verificationStatus === 'verified'
                                ? 'Imported offset present; verify ECU SW match before flashing.'
                                : selectedRow.verificationStatus === 'missing-address'
                                ? 'Address missing in imported pack; inspect definition source.'
                                : 'Taxonomy preview placeholder — not an OEM map definition.',
                            ],
                          ].map(([label, val]) => (
                            <div key={label} className="instrument-well px-2.5 py-2 space-y-0.5">
                              <dt className="font-mono text-[9px] uppercase text-[#647185]">
                                {label}
                              </dt>
                              <dd
                                className={`font-mono tabular-nums break-all ${
                                  val === 'NOT PROVIDED' ? 'text-[#647185]' : 'text-[#E8EDF4]'
                                }`}
                              >
                                {val}
                              </dd>
                            </div>
                          ))}
                        </dl>

                        <div className="instrument-well px-3 py-2 text-xs">
                          <span className="font-mono text-[9px] uppercase text-[#647185] block mb-0.5">
                            Description
                          </span>
                          <span
                            className={
                              selectedRow.description ? 'text-[#98A4B8]' : 'font-mono text-[#647185]'
                            }
                          >
                            {selectedRow.description || 'NOT PROVIDED'}
                          </span>
                        </div>
                      </>
                    )}

                    {(aiInsight || aiError) && (
                      <div className="rounded-[2px] border border-white/12 bg-[#080B0F] p-3 space-y-1.5 text-xs">
                        {aiError && <p className="text-red-300">{aiError}</p>}
                        {aiInsight && (
                          <>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-white">
                                Gemini Engineering Note · {aiInsight.folderName}
                              </span>
                              <div className="flex items-center gap-2 font-mono text-[10px] text-[#647185]">
                                <span>{aiInsight.model}</span>
                                <button
                                  type="button"
                                  onClick={() => setAiInsight(null)}
                                  className="text-[#98A4B8] hover:text-white underline"
                                >
                                  Dismiss
                                </button>
                              </div>
                            </div>
                            <p className="text-[#98A4B8] whitespace-pre-line leading-relaxed">
                              {aiInsight.text}
                            </p>
                          </>
                        )}
                      </div>
                    )}
                  </section>
                )}
              </>
            )}

            {/* TAB 2: EMBEDDED 2D / 3D CALIBRATION VISUALIZATION */}
            {centerMode === 'surface' && (
              <div className="space-y-3">
                {!activeSurfaceMap ? (
                  <div className="instrument-well px-6 py-12 text-center space-y-3">
                    <Layers className="w-8 h-8 text-[#647185] mx-auto" aria-hidden="true" />
                    <div className="space-y-1.5 max-w-lg mx-auto">
                      <h3 className="font-display text-sm font-bold text-white">
                        Calibration Matrix Required for 2D / 3D Visualization
                      </h3>
                      <p className="text-xs text-[#98A4B8] leading-relaxed">
                        {selectedRow
                          ? `"${selectedRow.name}" contains definition metadata only without an extracted numeric cell matrix. RAMTi never fabricates calibration curves.`
                          : 'Select a map matching an extracted calibration matrix, or open an available unverified sandbox dataset below to inspect the 3D surface and 2D table.'}
                      </p>
                    </div>
                    {maps.length > 0 && (
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                        {maps.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setManualSandboxMapId(m.id)}
                            className="instrument-btn-secondary px-3 py-1.5 text-xs text-[#E8EDF4]"
                          >
                            Preview Sandbox: {m.category} ({m.fuelType})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Explicit Sandbox Provenance Notice */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-amber-500/35 bg-[#17130C] px-3 py-2 text-xs text-amber-200">
                      <div className="flex items-start gap-2">
                        <AlertTriangle
                          className="w-4 h-4 text-amber-400 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>
                          <strong>{activeSurfaceMap.definitionStatus.toUpperCase()}:</strong>{' '}
                          {activeSurfaceMap.name} ({activeSurfaceMap.fuelType}) · Offset{' '}
                          <span className="font-mono">{activeSurfaceMap.dataOffsetHex}</span> · Factor{' '}
                          <span className="font-mono">{activeSurfaceMap.factor}</span>
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label="Select calibration dataset"
                          value={activeSurfaceMap.id}
                          onChange={(e) => setManualSandboxMapId(e.target.value)}
                          className="rounded-[2px] border border-white/15 bg-[#080B0F] px-2 py-1 font-mono text-[11px] text-white"
                        >
                          {maps.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.category} ({m.fuelType})
                            </option>
                          ))}
                        </select>
                        <div className="instrument-well inline-flex items-center gap-0.5 p-0.5">
                          {(['both', '3d', '2d'] as const).map((vm) => (
                            <button
                              key={vm}
                              type="button"
                              onClick={() => setSurfaceViewMode(vm)}
                              className={`rounded-[2px] px-2 py-0.5 font-mono text-[10px] uppercase ${
                                surfaceViewMode === vm
                                  ? 'bg-[#C83333] text-white'
                                  : 'text-[#98A4B8] hover:text-white'
                              }`}
                            >
                              {vm}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {(surfaceViewMode === 'both' || surfaceViewMode === '3d') && (
                      <CalibrationSurface3D
                        map={activeSurfaceMap}
                        mode={surfaceMode}
                        onModeChange={setSurfaceMode}
                      />
                    )}

                    {(surfaceViewMode === 'both' || surfaceViewMode === '2d') && surfaceStats && (
                      <div className="instrument-panel p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-xs font-bold text-white uppercase tracking-wide">
                              2D Calibration Matrix · {surfaceMode}
                            </h3>
                            <p className="font-mono text-[10px] text-[#7C8A9F]">
                              Rows: {activeSurfaceMap.yAxisLabel} ({activeSurfaceMap.yAxisUnit}) · Cols:{' '}
                              {activeSurfaceMap.xAxisLabel} ({activeSurfaceMap.xAxisUnit}) · Z:{' '}
                              {activeSurfaceMap.zUnit}
                            </p>
                          </div>
                          <span className="font-mono tabular-nums text-[11px] text-[#98A4B8]">
                            Min {surfaceStats.min} · Mean {surfaceStats.mean} · Max {surfaceStats.max} · Δmax{' '}
                            {surfaceStats.deltaMax > 0
                              ? `+${surfaceStats.deltaMax}`
                              : surfaceStats.deltaMax}
                          </span>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-center font-mono text-[11px] tabular-nums border-collapse">
                            <thead>
                              <tr className="border-b border-white/12 text-[#98A4B8]">
                                <th className="py-1.5 px-2 text-left">
                                  {activeSurfaceMap.yAxisUnit} \ {activeSurfaceMap.xAxisUnit}
                                </th>
                                {activeSurfaceMap.xAxisValues.map((x) => (
                                  <th key={x} className="py-1.5 px-2 font-medium">
                                    {x}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/6">
                              {activeSurfaceMap.yAxisValues.map((y, rIdx) => (
                                <tr key={y}>
                                  <td className="py-1.5 px-2 text-left font-medium text-[#98A4B8] border-r border-white/10">
                                    {y}
                                  </td>
                                  {activeSurfaceMap.xAxisValues.map((x, cIdx) => {
                                    const ov = activeSurfaceMap.originalValues[rIdx]?.[cIdx] ?? 0;
                                    const cv =
                                      activeSurfaceMap.comparisonValues[rIdx]?.[cIdx] ?? ov;
                                    const displayVal =
                                      surfaceMode === 'original'
                                        ? ov
                                        : surfaceMode === 'comparison'
                                        ? cv
                                        : Number((cv - ov).toFixed(2));
                                    return (
                                      <td
                                        key={x}
                                        style={{
                                          backgroundColor: get2dCellBg(
                                            displayVal,
                                            surfaceMode === 'delta'
                                          ),
                                        }}
                                        className="py-1.5 px-2 text-[#E8EDF4] border-r border-white/6 last:border-r-0"
                                      >
                                        {surfaceMode === 'delta' && displayVal > 0
                                          ? `+${displayVal}`
                                          : displayVal}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* TAB 3: SIDE-BY-SIDE HEX DIFF COMPARISON */}
            {centerMode === 'hexdiff' && (
              <CalibrationHexDiffPanel
                files={files}
                selectedMapEntry={selectedEntryForHex}
                onLogAudit={onLogAudit}
              />
            )}
          </div>
        </main>

        {/* Right Splitter Handle (desktop only) */}
        {!rightCollapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Checksum Validation panel"
            data-dragging={draggingSide === 'right' ? 'true' : 'false'}
            onPointerDown={(e) => {
              e.preventDefault();
              setDraggingSide('right');
            }}
            className="hidden xl:flex workbench-resize-handle"
          />
        )}

        {/* RIGHT COLUMN: PERSISTENT CHECKSUM VALIDATION PANEL */}
        <div
          className={`${
            mobileColumnTab === 'checksum' ? 'block' : 'hidden'
          } xl:block shrink-0 min-w-0 h-[560px] xl:h-full`}
          style={{ flexBasis: rightBasis }}
        >
          <ChecksumValidationColumn
            files={files}
            checksumLogs={checksumLogs}
            onRecordChecksumLog={onRecordChecksumLog}
            onLogAudit={onLogAudit}
            collapsed={rightCollapsed}
            onCollapse={() => setRightCollapsed(true)}
            onExpand={() => setRightCollapsed(false)}
          />
        </div>
      </div>

      {/* Tablet (<xl) Left Explorer Slide-Over Drawer */}
      <InstrumentDrawer
        open={tabletLeftDrawerOpen}
        onClose={() => setTabletLeftDrawerOpen(false)}
        side="left"
        widthClass="max-w-[360px]"
        hideHeader={true}
        title="ECU Map Explorer"
      >
        <div className="-mx-5 -my-5 h-[calc(100%+40px)]">
          {renderExplorerBody(false, () => setTabletLeftDrawerOpen(false))}
        </div>
      </InstrumentDrawer>

      {/* Tablet (<xl) Right Checksum Slide-Over Drawer */}
      <InstrumentDrawer
        open={tabletRightDrawerOpen}
        onClose={() => setTabletRightDrawerOpen(false)}
        side="right"
        widthClass="max-w-[380px]"
        hideHeader={true}
        title="Checksum Integrity"
      >
        <div className="-mx-5 -my-5 h-[calc(100%+40px)]">
          <ChecksumValidationColumn
            files={files}
            checksumLogs={checksumLogs}
            onRecordChecksumLog={onRecordChecksumLog}
            onLogAudit={onLogAudit}
            onTabletClose={() => setTabletRightDrawerOpen(false)}
          />
        </div>
      </InstrumentDrawer>

      {/* Upgraded Unlock / Import Map Pack Slide-Over Drawer */}
      <InstrumentDrawer
        open={importDrawerOpen}
        onClose={() => setImportDrawerOpen(false)}
        side="right"
        widthClass="max-w-[520px]"
        title="Unlock / Import Map Pack"
        subtitle="Offline IndexedDB A2L / JSON / CSV parser · SHA-256 verification"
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
              onClick={() => void handleConfirmImport()}
              className="instrument-btn-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Save &amp; Unlock Pack
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-[#98A4B8]">
            Import licensed ASAP2 A2L, JSON, or CSV map definitions locally. Files are parsed in-browser and persisted in IndexedDB without external transmission.
          </p>

          {/* Target ECU Family Confirmation Selector */}
          <div className="instrument-well p-3 space-y-1.5">
            <label
              htmlFor="import-drawer-ecu-family"
              className="block font-mono text-[10px] uppercase tracking-wider text-[#7C8A9F]"
            >
              Target ECU Family Assignment
            </label>
            <select
              id="import-drawer-ecu-family"
              value={importTargetFamily}
              onChange={(e) => handleImportTargetFamilyChange(e.target.value)}
              className="w-full rounded-[2px] border border-white/10 bg-[#0D1117] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#C83333] focus:outline-none"
            >
              {availableFamilies.map((fam) => (
                <option key={fam} value={fam}>
                  {fam}
                </option>
              ))}
            </select>
          </div>

          {/* Drag & Drop Upload Zone */}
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
            className={`cursor-pointer rounded-[2px] border border-dashed px-4 py-9 text-center transition-colors ${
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
              Target: {importTargetFamily} · Cryptographic SHA-256 fingerprint recorded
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

          {/* Schema Template Downloads */}
          <div className="instrument-well p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#98A4B8]">
            <span>Reference schema templates</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleDownloadTemplate('json')}
                className="inline-flex items-center gap-1 text-[#E8EDF4] hover:text-white underline font-mono text-[11px]"
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                JSON Template
              </button>
              <button
                type="button"
                onClick={() => handleDownloadTemplate('csv')}
                className="inline-flex items-center gap-1 text-[#E8EDF4] hover:text-white underline font-mono text-[11px]"
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                CSV Template
              </button>
            </div>
          </div>

          {importError && (
            <div className="rounded-[2px] border border-red-500/40 bg-[#1B1113] px-3.5 py-2.5 text-xs text-red-200">
              {importError}
            </div>
          )}

          {importPreview && importRawFile && (
            <div className="rounded-[2px] border border-emerald-500/35 bg-[#0A130F] p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-emerald-300 font-mono text-[11px] uppercase">
                  Parse Summary Ready
                </p>
                <span className="font-mono text-[10px] text-[#98A4B8]">
                  {formatBytes(importRawFile.sizeBytes)}
                </span>
              </div>

              <p className="text-white font-medium truncate">{importPreview.pack.sourceFileName}</p>

              <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-[11px]">
                <div className="instrument-well px-2.5 py-1.5">
                  <span className="block text-[9px] text-[#647185] uppercase">Definitions</span>
                  <span className="text-emerald-300 font-bold">
                    {computeMapPackTotals(importPreview.pack).entryCount}
                  </span>
                </div>
                <div className="instrument-well px-2.5 py-1.5">
                  <span className="block text-[9px] text-[#647185] uppercase">Warnings</span>
                  <span className="text-amber-300 font-bold">{importPreview.warnings.length}</span>
                </div>
                <div className="instrument-well px-2.5 py-1.5">
                  <span className="block text-[9px] text-[#647185] uppercase">Skipped</span>
                  <span className="text-[#E8EDF4] font-bold">{importPreview.skippedCount}</span>
                </div>
              </div>

              <div className="font-mono text-[10px] text-[#98A4B8] break-all border-t border-white/10 pt-2">
                SHA-256: {importRawFile.sha256}
              </div>

              {importPreview.warnings.length > 0 && (
                <div className="space-y-1 border-t border-white/10 pt-2">
                  <p className="font-mono text-[10px] uppercase text-amber-300">
                    Parser Warnings ({importPreview.warnings.length})
                  </p>
                  <ul className="text-[11px] text-amber-200/90 list-disc pl-4 space-y-0.5 max-h-28 overflow-y-auto">
                    {importPreview.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </InstrumentDrawer>
    </div>
  );
}
