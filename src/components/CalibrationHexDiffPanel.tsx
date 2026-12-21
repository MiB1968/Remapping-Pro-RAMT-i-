import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  FileCode2,
  FlaskConical,
  SkipBack,
  SkipForward,
  Upload,
} from 'lucide-react';
import type { BinaryFileRecord, MapPackEntry } from '../types/ecu';
import {
  buildSyntheticSandboxBinary,
  compareBinaryArrays,
  computeSha256Hex,
  formatBytes,
} from '../utils/binaryAnalyzer';
import { parseHexOffset } from '../utils/checksumEngine';
import {
  alignHexWindowOffset,
  buildHexDiffWindow,
  formatOffsetHex,
  inspectBytePair,
} from '../utils/calibrationWorkbenchHelpers';

interface CalibrationHexDiffPanelProps {
  files: BinaryFileRecord[];
  selectedMapEntry: { folderName: string; entry: MapPackEntry } | null;
  onLogAudit: (
    action: string,
    detail: string,
    engine?: 'gemini' | 'ollama',
    hash?: string
  ) => void;
}

interface HexTargetBuffer {
  fileName: string;
  sizeBytes: number;
  bytes: Uint8Array;
  sha256: string;
  source: 'file-manager' | 'local-upload' | 'synthetic-sandbox';
}

const WINDOW_BYTES = 256;

export function CalibrationHexDiffPanel({
  files,
  selectedMapEntry,
  onLogAudit,
}: CalibrationHexDiffPanelProps) {
  const stockUploadRef = useRef<HTMLInputElement | null>(null);
  const modUploadRef = useRef<HTMLInputElement | null>(null);

  const filesWithData = useMemo(
    () => files.filter((f) => f.data && f.data.byteLength > 0),
    [files]
  );

  const defaultStockId = useMemo(
    () =>
      filesWithData.find((f) => f.role === 'original')?.id ||
      filesWithData[0]?.id ||
      '',
    [filesWithData]
  );
  const defaultModId = useMemo(
    () =>
      filesWithData.find((f) => f.role === 'comparison')?.id ||
      filesWithData.find((f) => f.id !== defaultStockId)?.id ||
      '',
    [filesWithData, defaultStockId]
  );

  const [selectedStockId, setSelectedStockId] = useState<string>(defaultStockId);
  const [selectedModId, setSelectedModId] = useState<string>(defaultModId);
  const [uploadedStock, setUploadedStock] = useState<HexTargetBuffer | null>(null);
  const [uploadedMod, setUploadedMod] = useState<HexTargetBuffer | null>(null);

  const [baseOffset, setBaseOffset] = useState<number>(0);
  const [jumpInput, setJumpInput] = useState<string>('0x000000');
  const [jumpError, setJumpError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [onlyDiffRows, setOnlyDiffRows] = useState<boolean>(false);
  const [inspectedOffset, setInspectedOffset] = useState<number | null>(null);
  const [activeRegionIndex, setActiveRegionIndex] = useState<number>(0);
  const [mobileSideView, setMobileSideView] = useState<'both' | 'stock' | 'modified'>('both');

  useEffect(() => {
    const stockExists = filesWithData.some((f) => f.id === selectedStockId);
    if ((!selectedStockId || !stockExists) && selectedStockId !== defaultStockId) {
      setSelectedStockId(defaultStockId);
    }
  }, [defaultStockId, selectedStockId, filesWithData]);

  useEffect(() => {
    const modExists = filesWithData.some((f) => f.id === selectedModId);
    if ((!selectedModId || !modExists) && selectedModId !== defaultModId) {
      setSelectedModId(defaultModId);
    }
  }, [defaultModId, selectedModId, filesWithData]);

  const stockBuffer: HexTargetBuffer | null = useMemo(() => {
    if (uploadedStock) return uploadedStock;
    const rec = filesWithData.find((f) => f.id === selectedStockId);
    if (!rec?.data) return null;
    return {
      fileName: rec.fileName,
      sizeBytes: rec.sizeBytes,
      bytes: new Uint8Array(rec.data),
      sha256: rec.sha256,
      source: rec.isSyntheticSample ? 'synthetic-sandbox' : 'file-manager',
    };
  }, [uploadedStock, filesWithData, selectedStockId]);

  const modBuffer: HexTargetBuffer | null = useMemo(() => {
    if (uploadedMod) return uploadedMod;
    const rec = filesWithData.find((f) => f.id === selectedModId);
    if (!rec?.data) return null;
    return {
      fileName: rec.fileName,
      sizeBytes: rec.sizeBytes,
      bytes: new Uint8Array(rec.data),
      sha256: rec.sha256,
      source: rec.isSyntheticSample ? 'synthetic-sandbox' : 'file-manager',
    };
  }, [uploadedMod, filesWithData, selectedModId]);

  const maxBytes = Math.max(stockBuffer?.bytes.length ?? 0, modBuffer?.bytes.length ?? 0);

  const selectedMapOffset = useMemo(() => {
    if (!selectedMapEntry?.entry.addressHex) return null;
    return parseHexOffset(selectedMapEntry.entry.addressHex);
  }, [selectedMapEntry]);

  // Auto-jump to selected map offset when it changes and buffers exist
  useEffect(() => {
    if (selectedMapOffset === null || maxBytes === 0) return;
    const safeOffset = Math.min(selectedMapOffset, Math.max(0, maxBytes - 1));
    const aligned = alignHexWindowOffset(safeOffset, maxBytes, WINDOW_BYTES);
    setBaseOffset(aligned);
    setJumpInput(formatOffsetHex(safeOffset, 6));
    setInspectedOffset(safeOffset);
    setJumpError(null);
  }, [selectedMapOffset, maxBytes]);

  const diffReport = useMemo(() => {
    if (!stockBuffer || !modBuffer) return null;
    return compareBinaryArrays(stockBuffer.bytes, modBuffer.bytes, 256);
  }, [stockBuffer, modBuffer]);

  const hexRows = useMemo(() => {
    const rows = buildHexDiffWindow({
      origBytes: stockBuffer?.bytes ?? null,
      compBytes: modBuffer?.bytes ?? null,
      baseOffset,
      windowBytes: WINDOW_BYTES,
      targetStartOffset: selectedMapOffset,
      targetLengthBytes: 16,
    });
    return onlyDiffRows ? rows.filter((r) => r.hasDiffInRow) : rows;
  }, [stockBuffer, modBuffer, baseOffset, selectedMapOffset, onlyDiffRows]);

  const inspectedByte = useMemo(() => {
    if (inspectedOffset === null) return null;
    return inspectBytePair(stockBuffer?.bytes ?? null, modBuffer?.bytes ?? null, inspectedOffset);
  }, [stockBuffer, modBuffer, inspectedOffset]);

  const handleUploadLocal = async (side: 'stock' | 'mod', file: File) => {
    setUploadError(null);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const sha256 = await computeSha256Hex(buffer);
      const payload: HexTargetBuffer = {
        fileName: file.name,
        sizeBytes: bytes.byteLength,
        bytes,
        sha256,
        source: 'local-upload',
      };
      if (side === 'stock') {
        setUploadedStock(payload);
        onLogAudit('Loaded Stock BIN in Hex Diff', `${file.name} (${formatBytes(bytes.byteLength)})`, undefined, sha256);
      } else {
        setUploadedMod(payload);
        onLogAudit('Loaded Modified BIN in Hex Diff', `${file.name} (${formatBytes(bytes.byteLength)})`, undefined, sha256);
      }
      setActiveRegionIndex(0);
      setJumpError(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : `Unable to read "${file.name}".`);
    }
  };

  const handleLoadSandboxPair = async () => {
    const origBuf = buildSyntheticSandboxBinary('original');
    const compBuf = buildSyntheticSandboxBinary('comparison');
    const [origSha, compSha] = await Promise.all([
      computeSha256Hex(origBuf),
      computeSha256Hex(compBuf),
    ]);
    setUploadedStock({
      fileName: 'RAMTI_SYNTHETIC_SANDBOX_ORIG.bin',
      sizeBytes: origBuf.byteLength,
      bytes: new Uint8Array(origBuf),
      sha256: origSha,
      source: 'synthetic-sandbox',
    });
    setUploadedMod({
      fileName: 'RAMTI_SYNTHETIC_SANDBOX_COMP.bin',
      sizeBytes: compBuf.byteLength,
      bytes: new Uint8Array(compBuf),
      sha256: compSha,
      source: 'synthetic-sandbox',
    });
    const jumpTarget = 0x1000;
    const aligned = alignHexWindowOffset(jumpTarget, compBuf.byteLength, WINDOW_BYTES);
    setBaseOffset(aligned);
    setJumpInput(formatOffsetHex(jumpTarget, 6));
    setInspectedOffset(0x10a8);
    setActiveRegionIndex(0);
    setJumpError(null);
    onLogAudit(
      'Loaded Synthetic Sandbox Pair in Hex Diff',
      '64 KB EDC17C46 synthetic stock vs modified comparison loaded at 0x001000.',
      undefined,
      compSha
    );
  };

  const jumpToOffset = (rawOffset: number) => {
    if (maxBytes === 0) return;
    if (rawOffset >= maxBytes) {
      setJumpError(
        `Offset ${formatOffsetHex(rawOffset, 6)} exceeds buffer length (${formatOffsetHex(maxBytes, 6)}).`
      );
      return;
    }
    setJumpError(null);
    const aligned = alignHexWindowOffset(rawOffset, maxBytes, WINDOW_BYTES);
    setBaseOffset(aligned);
    setJumpInput(formatOffsetHex(rawOffset, 6));
    setInspectedOffset(rawOffset);
  };

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseHexOffset(jumpInput);
    if (parsed === null) {
      setJumpError('Enter a valid hex address such as 0x1000 or 0x18F00.');
      return;
    }
    jumpToOffset(parsed);
  };

  const stepDiffRegion = (dir: -1 | 1) => {
    if (!diffReport || diffReport.regions.length === 0) return;
    const nextIdx =
      (activeRegionIndex + dir + diffReport.regions.length) % diffReport.regions.length;
    setActiveRegionIndex(nextIdx);
    const region = diffReport.regions[nextIdx];
    jumpToOffset(region.offset);
  };

  return (
    <div className="space-y-3">
      {uploadError && (
        <div role="alert" className="rounded-[2px] border border-[#C83333]/50 bg-[#1B1113] px-3 py-2 text-xs text-red-200">
          {uploadError}
        </div>
      )}
      {/* Dual Binary Pairing Bar */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {/* Original Stock File Card */}
        <div className="instrument-well p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#98A4B8]">
              Original (Stock) Binary
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => stockUploadRef.current?.click()}
                className="instrument-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#E8EDF4] whitespace-nowrap"
              >
                <Upload className="w-3 h-3" aria-hidden="true" />
                Load Stock
              </button>
              <input
                ref={stockUploadRef}
                type="file"
                accept=".bin,.ori,.fls,.eep"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) await handleUploadLocal('stock', f);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Select original stock binary"
              value={uploadedStock ? '__uploaded__' : selectedStockId}
              onChange={(e) => {
                if (e.target.value === '__uploaded__') return;
                setUploadedStock(null);
                setSelectedStockId(e.target.value);
              }}
              className="w-full rounded-[2px] border border-white/10 bg-[#0D1117] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#C83333] focus:outline-none"
            >
              {uploadedStock && (
                <option value="__uploaded__">
                  {uploadedStock.fileName} ({uploadedStock.source})
                </option>
              )}
              {filesWithData.length === 0 && !uploadedStock && (
                <option value="">No stock file loaded</option>
              )}
              {filesWithData.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.fileName} ({f.role})
                </option>
              ))}
            </select>
          </div>

          {stockBuffer && (
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#647185] tabular-nums">
              <span>{formatBytes(stockBuffer.sizeBytes)} · {stockBuffer.sizeBytes.toLocaleString()} B</span>
              <span className="truncate max-w-[200px]">SHA {stockBuffer.sha256.slice(0, 12)}…</span>
            </div>
          )}
        </div>

        {/* Modified Comparison File Card */}
        <div className="instrument-well p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#C83333]">
              Modified (Comparison) Binary
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleLoadSandboxPair()}
                className="instrument-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-amber-200 whitespace-nowrap"
              >
                <FlaskConical className="w-3 h-3 text-amber-400" aria-hidden="true" />
                Sandbox Pair
              </button>
              <button
                type="button"
                onClick={() => modUploadRef.current?.click()}
                className="instrument-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#E8EDF4] whitespace-nowrap"
              >
                <Upload className="w-3 h-3" aria-hidden="true" />
                Load Mod
              </button>
              <input
                ref={modUploadRef}
                type="file"
                accept=".bin,.mod,.fls,.eep"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) await handleUploadLocal('mod', f);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Select modified comparison binary"
              value={uploadedMod ? '__uploaded__' : selectedModId}
              onChange={(e) => {
                if (e.target.value === '__uploaded__') return;
                setUploadedMod(null);
                setSelectedModId(e.target.value);
              }}
              className="w-full rounded-[2px] border border-white/10 bg-[#0D1117] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#C83333] focus:outline-none"
            >
              {uploadedMod && (
                <option value="__uploaded__">
                  {uploadedMod.fileName} ({uploadedMod.source})
                </option>
              )}
              {filesWithData.length === 0 && !uploadedMod && (
                <option value="">No modified file loaded</option>
              )}
              {filesWithData.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.fileName} ({f.role})
                </option>
              ))}
            </select>
          </div>

          {modBuffer && (
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#647185] tabular-nums">
              <span>{formatBytes(modBuffer.sizeBytes)} · {modBuffer.sizeBytes.toLocaleString()} B</span>
              <span className="truncate max-w-[200px]">SHA {modBuffer.sha256.slice(0, 12)}…</span>
            </div>
          )}
        </div>
      </div>

      {/* Empty State when binary buffers missing */}
      {maxBytes === 0 ? (
        <div className="instrument-well px-6 py-12 text-center space-y-3">
          <FileCode2 className="w-8 h-8 text-[#647185] mx-auto" aria-hidden="true" />
          <div className="space-y-1 max-w-md mx-auto">
            <p className="text-sm font-semibold text-[#E8EDF4]">
              No binary files loaded for Hex Diff Comparison
            </p>
            <p className="text-xs text-[#98A4B8] leading-relaxed">
              Load an original stock BIN and a modified comparison BIN above, select files stored in ECU File Manager, or load the deterministic 64 KB sandbox pair to inspect byte deltas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleLoadSandboxPair()}
            className="instrument-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white"
          >
            <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
            Load Synthetic Sandbox Pair
          </button>
        </div>
      ) : (
        <>
          {/* Diff Summary + Navigation Controls */}
          <div className="instrument-panel p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-[#E8EDF4]">
                  <ArrowLeftRight className="w-3.5 h-3.5 text-[#C83333]" aria-hidden="true" />
                  Window: <strong>{formatOffsetHex(baseOffset, 6)}</strong>–
                  <strong>{formatOffsetHex(Math.min(maxBytes, baseOffset + WINDOW_BYTES), 6)}</strong>
                </span>
                {diffReport ? (
                  <>
                    <span className={diffReport.changedBytes > 0 ? 'text-amber-300' : 'text-emerald-400'}>
                      {diffReport.changedBytes.toLocaleString()} changed bytes · {diffReport.regions.length} diff regions
                    </span>
                    {diffReport.sizeMismatch && (
                      <span className="inline-flex items-center gap-1 text-red-300">
                        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                        File length mismatch
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-[#98A4B8]">Single-file preview (pair both sides for diff)</span>
                )}
              </div>

              {/* Mobile View Switcher */}
              <div className="sm:hidden instrument-well flex items-center gap-1 p-0.5 text-[11px]">
                {(['both', 'stock', 'modified'] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => setMobileSideView(side)}
                    className={`rounded-[2px] px-2 py-1 capitalize ${
                      mobileSideView === side ? 'bg-[#C83333] text-white' : 'text-[#98A4B8]'
                    }`}
                  >
                    {side}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <form onSubmit={handleJumpSubmit} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={jumpInput}
                  onChange={(e) => setJumpInput(e.target.value)}
                  aria-label="Go to hex offset"
                  placeholder="0x001000"
                  className="instrument-well w-28 px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#C83333] focus:outline-none"
                />
                <button
                  type="submit"
                  className="instrument-btn-secondary px-2.5 py-1.5 text-xs font-medium text-[#E8EDF4] whitespace-nowrap"
                >
                  Go to Offset
                </button>
              </form>

              {selectedMapOffset !== null && selectedMapEntry && (
                <button
                  type="button"
                  onClick={() => jumpToOffset(selectedMapOffset)}
                  className="instrument-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono text-emerald-300 border-emerald-500/35 whitespace-nowrap"
                >
                  <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                  Map {selectedMapEntry.entry.addressHex}
                </button>
              )}

              <div className="flex items-center gap-1 ml-auto">
                <button
                  type="button"
                  disabled={!diffReport || diffReport.regions.length === 0}
                  onClick={() => stepDiffRegion(-1)}
                  title="Previous modified byte region"
                  className="instrument-btn-secondary inline-flex items-center gap-1 px-2 py-1.5 text-xs text-[#E8EDF4] disabled:opacity-40 whitespace-nowrap"
                >
                  <SkipBack className="w-3.5 h-3.5" aria-hidden="true" />
                  Prev Diff
                </button>
                <button
                  type="button"
                  disabled={!diffReport || diffReport.regions.length === 0}
                  onClick={() => stepDiffRegion(1)}
                  title="Next modified byte region"
                  className="instrument-btn-secondary inline-flex items-center gap-1 px-2 py-1.5 text-xs text-[#E8EDF4] disabled:opacity-40 whitespace-nowrap"
                >
                  Next Diff
                  <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => jumpToOffset(Math.max(0, baseOffset - WINDOW_BYTES))}
                  disabled={baseOffset === 0}
                  aria-label="Previous 256-byte page"
                  className="instrument-btn-secondary p-1.5 text-[#E8EDF4] disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    jumpToOffset(
                      Math.min(Math.max(0, maxBytes - 1), baseOffset + WINDOW_BYTES)
                    )
                  }
                  disabled={baseOffset + WINDOW_BYTES >= maxBytes}
                  aria-label="Next 256-byte page"
                  className="instrument-btn-secondary p-1.5 text-[#E8EDF4] disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setOnlyDiffRows((v) => !v)}
                  className={`rounded-[2px] border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                    onlyDiffRows
                      ? 'border-[#C83333]/60 bg-[#C83333]/20 text-white'
                      : 'border-white/10 bg-[#161C26] text-[#98A4B8] hover:text-white'
                  }`}
                >
                  Diff Rows Only
                </button>
              </div>
            </div>

            {jumpError && <p className="text-xs text-red-300">{jumpError}</p>}

            {/* Quick Diff Region Buttons */}
            {diffReport && diffReport.regions.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-white/8">
                <span className="font-mono text-[10px] text-[#647185] uppercase shrink-0">
                  Changed Regions:
                </span>
                {diffReport.regions.slice(0, 12).map((reg, idx) => (
                  <button
                    key={`${reg.offset}-${idx}`}
                    type="button"
                    onClick={() => {
                      setActiveRegionIndex(idx);
                      jumpToOffset(reg.offset);
                    }}
                    className={`rounded-[2px] border px-2 py-0.5 font-mono tabular-nums text-[10px] whitespace-nowrap shrink-0 transition-colors ${
                      activeRegionIndex === idx
                        ? 'border-[#C83333] bg-[#C83333]/20 text-white'
                        : 'border-white/10 bg-[#080B0F] text-[#98A4B8] hover:text-white'
                    }`}
                  >
                    {formatOffsetHex(reg.offset, 6)} ({reg.length}B)
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Side-by-Side Hex Grid */}
          <div className="instrument-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse font-mono text-[11px] tabular-nums">
                <thead className="sticky top-0 z-10 bg-[#151B25] border-b border-white/12 text-[#98A4B8]">
                  <tr>
                    <th className="py-2 px-2.5 text-left font-semibold whitespace-nowrap border-r border-white/10">
                      OFFSET
                    </th>
                    {mobileSideView !== 'modified' && (
                      <>
                        <th className="py-2 px-2.5 text-left font-semibold whitespace-nowrap">
                          STOCK (ORIGINAL) HEX · 00..0F
                        </th>
                        <th className="py-2 px-2 text-left font-semibold whitespace-nowrap border-r border-white/10 hidden lg:table-cell">
                          ASCII
                        </th>
                      </>
                    )}
                    {mobileSideView !== 'stock' && (
                      <>
                        <th className="py-2 px-2.5 text-left font-semibold whitespace-nowrap text-[#E8EDF4]">
                          MODIFIED (COMP) HEX · 00..0F
                        </th>
                        <th className="py-2 px-2 text-left font-semibold whitespace-nowrap hidden lg:table-cell">
                          ASCII
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6 bg-[#080B0F]">
                  {hexRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-[#647185]">
                        No modified bytes in this 256-byte window. Click Next Diff or toggle off Diff Rows Only.
                      </td>
                    </tr>
                  ) : (
                    hexRows.map((row) => (
                      <tr
                        key={row.rowOffset}
                        className={
                          row.hasTargetInRow
                            ? 'bg-emerald-950/20'
                            : row.hasDiffInRow
                            ? 'bg-[#121720]/80'
                            : ''
                        }
                      >
                        <td className="py-1.5 px-2.5 text-[#7C8A9F] whitespace-nowrap border-r border-white/10 font-medium">
                          {row.rowOffsetHex}
                        </td>

                        {mobileSideView !== 'modified' && (
                          <>
                            <td className="py-1.5 px-2.5 whitespace-nowrap">
                              <div className="inline-flex items-center gap-[3px]">
                                {row.cells.map((cell, idx) => (
                                  <button
                                    key={cell.offset}
                                    type="button"
                                    disabled={cell.origByte === null && cell.compByte === null}
                                    onClick={() => setInspectedOffset(cell.offset)}
                                    className={`px-1 py-0.5 rounded-[2px] transition-colors ${
                                      idx === 8 ? 'ml-1.5' : ''
                                    } ${
                                      inspectedOffset === cell.offset
                                        ? 'ring-1 ring-white bg-white/15 text-white'
                                        : cell.isTargetSpan
                                        ? 'ring-1 ring-emerald-400/70'
                                        : ''
                                    } ${
                                      cell.isChanged
                                        ? 'bg-amber-500/20 text-amber-200 font-semibold'
                                        : 'text-[#98A4B8] hover:bg-white/8'
                                    }`}
                                  >
                                    {cell.origHex}
                                  </button>
                                ))}
                              </div>
                            </td>
                            <td className="py-1.5 px-2 text-[#647185] whitespace-nowrap border-r border-white/10 hidden lg:table-cell">
                              {row.origAscii}
                            </td>
                          </>
                        )}

                        {mobileSideView !== 'stock' && (
                          <>
                            <td className="py-1.5 px-2.5 whitespace-nowrap">
                              <div className="inline-flex items-center gap-[3px]">
                                {row.cells.map((cell, idx) => (
                                  <button
                                    key={cell.offset}
                                    type="button"
                                    disabled={cell.origByte === null && cell.compByte === null}
                                    onClick={() => setInspectedOffset(cell.offset)}
                                    className={`px-1 py-0.5 rounded-[2px] transition-colors ${
                                      idx === 8 ? 'ml-1.5' : ''
                                    } ${
                                      inspectedOffset === cell.offset
                                        ? 'ring-1 ring-white bg-white/15 text-white'
                                        : cell.isTargetSpan
                                        ? 'ring-1 ring-emerald-400/70'
                                        : ''
                                    } ${
                                      cell.isChanged
                                        ? 'bg-[#C83333]/35 text-red-100 font-semibold'
                                        : 'text-[#E8EDF4] hover:bg-white/8'
                                    }`}
                                  >
                                    {cell.compHex}
                                  </button>
                                ))}
                              </div>
                            </td>
                            <td className="py-1.5 px-2 text-[#98A4B8] whitespace-nowrap hidden lg:table-cell">
                              {row.compAscii}
                            </td>
                          </>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Byte Inspector Readout Footer */}
            <div className="border-t border-white/10 bg-[#10151D] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
              {inspectedByte ? (
                <>
                  <div className="flex flex-wrap items-center gap-3 text-[#E8EDF4]">
                    <span className="text-[#7C8A9F]">BYTE @ {inspectedByte.offsetHex}</span>
                    <span>
                      Stock <strong className="text-amber-300">{inspectedByte.origHex}</strong>
                    </span>
                    <span>→</span>
                    <span>
                      Mod <strong className="text-[#E8EDF4]">{inspectedByte.compHex}</strong>
                    </span>
                    {inspectedByte.unsignedDelta !== null && (
                      <span
                        className={
                          inspectedByte.unsignedDelta === 0
                            ? 'text-[#647185]'
                            : inspectedByte.unsignedDelta > 0
                            ? 'text-red-300'
                            : 'text-sky-300'
                        }
                      >
                        Δ {inspectedByte.unsignedDelta > 0 ? `+${inspectedByte.unsignedDelta}` : inspectedByte.unsignedDelta}
                      </span>
                    )}
                  </div>
                  {inspectedByte.origUint16LE !== null && inspectedByte.compUint16LE !== null && (
                    <span className="text-[#98A4B8]">
                      uint16LE raw: {inspectedByte.origUint16LE} → {inspectedByte.compUint16LE}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-[#647185]">
                  Click any byte cell to inspect Stock vs Modified hex delta and raw uint16LE values. Unknown regions remain uncalibrated.
                </span>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
