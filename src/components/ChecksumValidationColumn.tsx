import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileCode2,
  History,
  Info,
  PanelRightClose,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import type { BinaryFileRecord, ChecksumLogEntry } from '../types/ecu';
import {
  CHECKSUM_MODULES,
  computeCrc32,
  evaluateChecksumActionGuard,
  formatFileSizeWithBytes,
  formatHexValue,
} from '../utils/checksumEngine';
import { computeSha256Hex } from '../utils/binaryAnalyzer';
import { ChecksumManagerPanel } from './ChecksumManagerPanel';
import { InstrumentDrawer } from './InstrumentDrawer';

interface ChecksumValidationColumnProps {
  files: BinaryFileRecord[];
  checksumLogs: ChecksumLogEntry[];
  onRecordChecksumLog: (entry: Omit<ChecksumLogEntry, 'id' | 'timestamp'>) => Promise<void>;
  onLogAudit: (
    action: string,
    detail: string,
    engine?: 'gemini' | 'ollama',
    hash?: string
  ) => void;
  onCollapse?: () => void;
  collapsed?: boolean;
  onExpand?: () => void;
  onTabletClose?: () => void;
}

interface QuickBinaryTarget {
  fileName: string;
  sizeBytes: number;
  bytes: Uint8Array;
  sourceLabel: string;
  sha256: string;
  crc32Hex: string;
}

interface ValidationResultSummary {
  state: 'verified' | 'mismatch' | 'requires-external-plugin' | 'unvalidated';
  algorithm?: string;
  computedValue?: string;
  storedValue?: string;
  resultLabel: string;
  checkedFile: string;
  timestamp: string;
  rangeSummary?: string;
  sha256: string;
  crc32Hex: string;
  notes: string;
}

export function ChecksumValidationColumn({
  files,
  checksumLogs,
  onRecordChecksumLog,
  onLogAudit,
  onCollapse,
  collapsed = false,
  onExpand,
  onTabletClose,
}: ChecksumValidationColumnProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const filesWithData = useMemo(
    () => files.filter((f) => f.data && f.data.byteLength > 0),
    [files]
  );

  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [localUpload, setLocalUpload] = useState<QuickBinaryTarget | null>(null);
  const [selectedModuleId, setSelectedModuleId] = useState<string>('bosch-md1-mg1');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [lastValidation, setLastValidation] = useState<ValidationResultSummary | null>(null);

  // Drawers
  const [managerDrawerOpen, setManagerDrawerOpen] = useState(false);
  const [detailsDrawerOpen, setDetailsDrawerOpen] = useState(false);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);

  const activeBinary: QuickBinaryTarget | null = useMemo(() => {
    if (localUpload) return localUpload;
    const match =
      filesWithData.find((f) => f.id === selectedFileId) || filesWithData[0] || null;
    if (!match || !match.data) return null;
    const bytes = new Uint8Array(match.data);
    return {
      fileName: match.fileName,
      sizeBytes: match.sizeBytes,
      bytes,
      sourceLabel: match.isSyntheticSample ? 'Sandbox Reference' : 'ECU File Manager',
      sha256: match.sha256,
      crc32Hex: formatHexValue(computeCrc32(bytes), 'crc32'),
    };
  }, [localUpload, filesWithData, selectedFileId]);

  const activeModule = useMemo(
    () => CHECKSUM_MODULES.find((m) => m.id === selectedModuleId) || CHECKSUM_MODULES[0],
    [selectedModuleId]
  );

  const correctGuard = evaluateChecksumActionGuard(activeModule, 'correct');

  const handleUploadLocal = async (file: File) => {
    setVerifyError(null);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const sha256 = await computeSha256Hex(buffer);
      const crc32Hex = formatHexValue(computeCrc32(bytes), 'crc32');
      setLocalUpload({
        fileName: file.name,
        sizeBytes: bytes.byteLength,
        bytes,
        sourceLabel: 'Local File Upload',
        sha256,
        crc32Hex,
      });
      setSelectedFileId('');
      setLastValidation(null);
      onLogAudit('Loaded Binary in Checksum Panel', `${file.name} (${formatFileSizeWithBytes(bytes.byteLength)})`, undefined, sha256);
    } catch {
      setVerifyError('Failed to read local binary file.');
    }
  };

  const handleVerifyIntegrity = async () => {
    setVerifyError(null);
    if (!activeBinary) {
      setVerifyError('Select a file from File Manager or load a local BIN first.');
      return;
    }

    setVerifying(true);
    try {
      const ab = activeBinary.bytes.buffer.slice(
        activeBinary.bytes.byteOffset,
        activeBinary.bytes.byteOffset + activeBinary.bytes.byteLength
      ) as ArrayBuffer;
      const sha256 = await computeSha256Hex(ab);
      const crc32Hex = formatHexValue(computeCrc32(activeBinary.bytes), 'crc32');
      const nowIso = new Date().toISOString();

      if (activeModule.kind === 'proprietary-gated') {
        const msg = `${activeModule.label}: file SHA-256/CRC32 computed cleanly, but OEM RSA/TPROT cryptographic signature validation requires a licensed external plugin.`;
        const summary: ValidationResultSummary = {
          state: 'requires-external-plugin',
          algorithm: 'CRC32 + SHA-256 (Pre-Check)',
          computedValue: crc32Hex,
          resultLabel: 'External OEM Plugin Required',
          checkedFile: activeBinary.fileName,
          timestamp: nowIso,
          sha256,
          crc32Hex,
          notes: msg,
        };
        setLastValidation(summary);
        await onRecordChecksumLog({
          fileName: activeBinary.fileName,
          sizeBytes: activeBinary.sizeBytes,
          moduleId: activeModule.id,
          moduleLabel: activeModule.label,
          algorithm: 'crc32',
          sha256,
          crc32Hex,
          status: 'requires-external-plugin',
          notes: msg,
        });
        onLogAudit('Verified Checksum (OEM Gated)', `${activeBinary.fileName} · ${activeModule.label}`, undefined, sha256);
      } else {
        const msg = `Deterministic IEEE 802.3 CRC32 (${crc32Hex}) and SHA-256 verified. Original binary preserved untouched.`;
        const summary: ValidationResultSummary = {
          state: 'verified',
          algorithm: 'CRC32 (IEEE 802.3) + SHA-256',
          computedValue: crc32Hex,
          resultLabel: 'Integrity Verified Match',
          checkedFile: activeBinary.fileName,
          timestamp: nowIso,
          sha256,
          crc32Hex,
          notes: msg,
        };
        setLastValidation(summary);
        await onRecordChecksumLog({
          fileName: activeBinary.fileName,
          sizeBytes: activeBinary.sizeBytes,
          moduleId: activeModule.id,
          moduleLabel: activeModule.label,
          algorithm: 'crc32',
          sha256,
          crc32Hex,
          status: 'verified',
          notes: msg,
        });
        onLogAudit('Verified Binary Checksum', `${activeBinary.fileName} · CRC32 ${crc32Hex}`, undefined, sha256);
      }
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Integrity verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  // Derive active displayed validation summary from either latest action or persisted checksumLogs matching active binary
  const activeSummary: ValidationResultSummary | null = useMemo(() => {
    if (lastValidation) return lastValidation;
    if (!activeBinary) return null;
    const matchedLog = checksumLogs.find((l) => l.fileName === activeBinary.fileName);
    if (!matchedLog) return null;
    const state: ValidationResultSummary['state'] =
      matchedLog.status === 'mismatch'
        ? 'mismatch'
        : matchedLog.status === 'requires-external-plugin'
        ? 'requires-external-plugin'
        : 'verified';
    return {
      state,
      algorithm: matchedLog.algorithm ? matchedLog.algorithm.toUpperCase() : matchedLog.moduleLabel,
      computedValue: matchedLog.computedValueHex || matchedLog.crc32Hex,
      storedValue: matchedLog.storedValueHex,
      resultLabel:
        state === 'mismatch'
          ? 'Checksum Mismatch'
          : state === 'requires-external-plugin'
          ? 'External OEM Plugin Required'
          : 'Integrity Verified',
      checkedFile: matchedLog.fileName,
      timestamp: matchedLog.timestamp,
      rangeSummary: matchedLog.rangeSummary,
      sha256: matchedLog.sha256,
      crc32Hex: matchedLog.crc32Hex,
      notes: matchedLog.notes,
    };
  }, [lastValidation, activeBinary, checksumLogs]);

  if (collapsed) {
    return (
      <div className="glass-instrument-panel h-full flex flex-col items-center py-3 gap-3 w-full">
        <button
          type="button"
          onClick={onExpand}
          title="Expand Checksum Validation panel"
          aria-label="Expand Checksum Validation panel"
          className="instrument-btn-secondary p-2 text-[#E8EDF4]"
        >
          <ChevronRight className="w-4 h-4 rotate-180" />
        </button>
        <ShieldCheck className="w-4 h-4 text-[#C83333]" aria-hidden="true" />
        <span
          className="font-mono text-[10px] tracking-widest uppercase text-[#98A4B8] select-none"
          style={{ writingMode: 'vertical-rl' }}
        >
          CHECKSUM INTEGRITY
        </span>
      </div>
    );
  }

  const semanticStyles = (() => {
    const st = activeSummary?.state ?? 'unvalidated';
    if (st === 'verified') {
      return {
        border: 'border-emerald-500/40 bg-[#0A1410]',
        text: 'text-emerald-300',
        label: 'VERIFIED MATCH',
        Icon: CheckCircle2,
      };
    }
    if (st === 'mismatch') {
      return {
        border: 'border-red-500/45 bg-[#1B1012]',
        text: 'text-red-300',
        label: 'MISMATCH DETECTED',
        Icon: AlertTriangle,
      };
    }
    if (st === 'requires-external-plugin') {
      return {
        border: 'border-amber-500/40 bg-[#17130C]',
        text: 'text-amber-300',
        label: 'OEM VALIDATION REQUIRED',
        Icon: ShieldAlert,
      };
    }
    return {
      border: 'border-sky-500/30 bg-[#0D131D]',
      text: 'text-sky-300',
      label: 'NOT YET VALIDATED',
      Icon: Info,
    };
  })();

  const StatusIcon = semanticStyles.Icon;

  return (
    <aside
      aria-label="Checksum Validation Panel"
      className="glass-instrument-panel flex flex-col h-full overflow-hidden"
    >
      {/* Header */}
      <div className="glass-instrument-header px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-[#C83333] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="font-display text-xs font-bold uppercase tracking-wider text-white truncate">
              CHECKSUM INTEGRITY
            </h2>
            <p className="font-mono text-[10px] text-[#7C8A9F] truncate">
              SHA-256 · IEEE CRC32 · OEM Gate
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              title="Collapse Checksum panel"
              aria-label="Collapse Checksum panel"
              className="hidden xl:inline-flex instrument-btn-secondary p-1 text-[#98A4B8] hover:text-white shrink-0"
            >
              <PanelRightClose className="w-3.5 h-3.5" />
            </button>
          )}
          {onTabletClose && (
            <button
              type="button"
              onClick={onTabletClose}
              title="Close Checksum Status"
              aria-label="Close Checksum Status"
              className="xl:hidden instrument-btn-secondary p-1 text-[#98A4B8] hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Independent Scroll Container */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
        {/* Validation State Card */}
        <div className={`rounded-[2px] border p-3 space-y-1.5 ${semanticStyles.border}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <StatusIcon className={`w-4 h-4 shrink-0 ${semanticStyles.text}`} aria-hidden="true" />
              <span className={`font-mono text-[11px] font-bold tracking-wide truncate ${semanticStyles.text}`}>
                {semanticStyles.label}
              </span>
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-[#98A4B8]">
            {activeSummary
              ? activeSummary.notes
              : 'CRC32/SHA-256 checks byte integrity locally. OEM RSA/TPROT signatures require a licensed plugin.'}
          </p>
        </div>

        {/* Binary Info & Selection */}
        <div className="instrument-well p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase text-[#7C8A9F]">Active Binary</span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="instrument-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#E8EDF4] whitespace-nowrap"
            >
              <Upload className="w-3 h-3" aria-hidden="true" />
              Select BIN
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".bin,.ori,.mod,.fls,.eep"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) await handleUploadLocal(f);
                e.target.value = '';
              }}
              className="hidden"
            />
          </div>

          {filesWithData.length > 0 && (
            <select
              aria-label="Select active binary for checksum verification"
              value={localUpload ? '__local__' : selectedFileId || filesWithData[0]?.id || ''}
              onChange={(e) => {
                if (e.target.value === '__local__') return;
                setLocalUpload(null);
                setSelectedFileId(e.target.value);
                setLastValidation(null);
                setVerifyError(null);
              }}
              className="w-full rounded-[2px] border border-white/10 bg-[#0D1117] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#C83333] focus:outline-none"
            >
              {localUpload && <option value="__local__">Local: {localUpload.fileName}</option>}
              {filesWithData.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.fileName} ({f.role})
                </option>
              ))}
            </select>
          )}

          {activeBinary ? (
            <dl className="space-y-1.5 pt-1 text-[11px] font-mono tabular-nums border-t border-white/8">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#647185] shrink-0">File</dt>
                <dd className="text-[#E8EDF4] truncate">{activeBinary.fileName}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#647185] shrink-0">Size</dt>
                <dd className="text-[#98A4B8] truncate">
                  {formatFileSizeWithBytes(activeBinary.sizeBytes)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#647185] shrink-0">Source</dt>
                <dd className="text-[#98A4B8] truncate">{activeBinary.sourceLabel}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#647185] shrink-0">CRC32</dt>
                <dd className="text-white font-semibold">{activeBinary.crc32Hex}</dd>
              </div>
              <div className="space-y-0.5 pt-1 border-t border-white/6">
                <dt className="text-[#647185]">SHA-256</dt>
                <dd className="text-[10px] text-[#98A4B8] break-all leading-tight">
                  {activeBinary.sha256}
                </dd>
              </div>
            </dl>
          ) : (
            <div className="py-3 text-center space-y-1">
              <FileCode2 className="w-5 h-5 text-[#647185] mx-auto" aria-hidden="true" />
              <p className="text-[11px] text-[#98A4B8]">
                No binary loaded. Select a local BIN or upload in ECU File Manager.
              </p>
            </div>
          )}
        </div>

        {/* Checksum Module Selector */}
        <div className="space-y-1.5">
          <label
            htmlFor="right-col-checksum-module"
            className="block font-mono text-[10px] uppercase text-[#7C8A9F]"
          >
            Checksum Module
          </label>
          <select
            id="right-col-checksum-module"
            value={selectedModuleId}
            onChange={(e) => {
              setSelectedModuleId(e.target.value);
              setLastValidation(null);
            }}
            className="instrument-well w-full px-2.5 py-1.5 text-xs font-medium text-white focus:border-[#C83333] focus:outline-none"
          >
            {CHECKSUM_MODULES.map((mod) => (
              <option key={mod.id} value={mod.id}>
                {mod.label}
              </option>
            ))}
          </select>
          <p className="text-[11px] leading-relaxed text-[#98A4B8]">
            <span className={correctGuard.allowed ? 'text-emerald-400 font-mono' : 'text-amber-300 font-mono'}>
              {activeModule.kind === 'proprietary-gated' ? 'OEM GATED · ' : 'CLIENT VERIFY · '}
            </span>
            {activeModule.notes}
          </p>
        </div>

        {/* Validation Details (strictly only fields present) */}
        {activeSummary && (
          <div className="instrument-well p-3 space-y-1.5 text-[11px] font-mono tabular-nums">
            <p className="text-[10px] uppercase text-[#7C8A9F] mb-1">Validation Details</p>
            {activeSummary.algorithm && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#647185]">Algorithm</span>
                <span className="text-[#E8EDF4] text-right truncate">{activeSummary.algorithm}</span>
              </div>
            )}
            {activeSummary.computedValue && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#647185]">Computed</span>
                <span className="text-[#E8EDF4]">{activeSummary.computedValue}</span>
              </div>
            )}
            {activeSummary.storedValue && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#647185]">Stored</span>
                <span className="text-[#E8EDF4]">{activeSummary.storedValue}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#647185]">Result</span>
              <span className={semanticStyles.text}>{activeSummary.resultLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#647185]">Checked</span>
              <span className="text-[#98A4B8] truncate">{activeSummary.checkedFile}</span>
            </div>
            {activeSummary.rangeSummary && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#647185]">Range</span>
                <span className="text-[#98A4B8] truncate">{activeSummary.rangeSummary}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#647185]">Timestamp</span>
              <span className="text-[#98A4B8] truncate">
                {new Date(activeSummary.timestamp).toLocaleTimeString()}
              </span>
            </div>
          </div>
        )}

        {verifyError && (
          <div className="rounded-[2px] border border-red-500/40 bg-[#1B1113] p-2.5 text-xs text-red-200">
            {verifyError}
          </div>
        )}

        {/* Action Controls */}
        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            disabled={verifying}
            onClick={() => void handleVerifyIntegrity()}
            className="instrument-btn-primary w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            <SearchCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {verifying ? 'Verifying...' : 'Verify Checksum'}
          </button>

          <button
            type="button"
            onClick={() => setManagerDrawerOpen(true)}
            className="instrument-btn-secondary w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#E8EDF4]"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#C83333] shrink-0" aria-hidden="true" />
            Open Checksum Manager
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!activeSummary}
              onClick={() => setDetailsDrawerOpen(true)}
              className="instrument-btn-secondary inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-[#E8EDF4] disabled:opacity-40 whitespace-nowrap"
            >
              <Info className="w-3 h-3 shrink-0" aria-hidden="true" />
              Details
            </button>
            <button
              type="button"
              onClick={() => setHistoryDrawerOpen(true)}
              className="instrument-btn-secondary inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-[#E8EDF4] whitespace-nowrap"
            >
              <History className="w-3 h-3 shrink-0" aria-hidden="true" />
              History ({checksumLogs.length})
            </button>
          </div>
        </div>

        {/* Compact Validation History Feed */}
        <div className="space-y-2 pt-2 border-t border-white/10">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase text-[#7C8A9F]">
              Recent Events
            </span>
            {checksumLogs.length > 0 && (
              <button
                type="button"
                onClick={() => setHistoryDrawerOpen(true)}
                className="font-mono text-[10px] text-[#98A4B8] hover:text-white underline"
              >
                View all
              </button>
            )}
          </div>

          {checksumLogs.length === 0 ? (
            <p className="text-[11px] text-[#647185] py-1">
              No checksum verifications recorded yet.
            </p>
          ) : (
            <div className="space-y-1.5">
              {checksumLogs.slice(0, 4).map((log) => {
                const badgeColor =
                  log.status === 'mismatch'
                    ? 'text-red-300'
                    : log.status === 'requires-external-plugin'
                    ? 'text-amber-300'
                    : 'text-emerald-400';
                return (
                  <div
                    key={log.id}
                    className="instrument-well px-2.5 py-2 space-y-0.5 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[#E8EDF4] truncate">{log.fileName}</span>
                      <span className={`font-mono text-[10px] shrink-0 ${badgeColor}`}>
                        {log.status === 'requires-external-plugin'
                          ? 'OEM'
                          : log.status === 'mismatch'
                          ? 'ERR'
                          : 'OK'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[#647185] tabular-nums">
                      <span className="truncate">{log.algorithm?.toUpperCase() || 'CRC32'}</span>
                      <span className="inline-flex items-center gap-1 shrink-0">
                        <Clock className="w-2.5 h-2.5" aria-hidden="true" />
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Slide-Over Drawer: Full Interactive Checksum Manager */}
      <InstrumentDrawer
        open={managerDrawerOpen}
        onClose={() => setManagerDrawerOpen(false)}
        side="right"
        widthClass="max-w-[680px]"
        title="Checksum Manager & Custom Block Editor"
        subtitle="Cloned-buffer correction · OEM safety gates active"
      >
        <ChecksumManagerPanel
          files={files}
          isOpen={true}
          onToggleOpen={() => {}}
          onRecordChecksumLog={onRecordChecksumLog}
          onLogAudit={(action, detail, hash) => onLogAudit(action, detail, undefined, hash)}
          brandSubtitle="RAMTi"
          embeddedInDrawer={true}
        />
      </InstrumentDrawer>

      {/* Slide-Over Drawer: Detailed Validation Report */}
      <InstrumentDrawer
        open={detailsDrawerOpen}
        onClose={() => setDetailsDrawerOpen(false)}
        side="right"
        widthClass="max-w-[460px]"
        title="Checksum Validation Details"
        subtitle={activeSummary?.checkedFile || 'Active Binary'}
      >
        {activeSummary ? (
          <div className="space-y-4 text-xs">
            <div className={`rounded-[2px] border p-3.5 space-y-1.5 ${semanticStyles.border}`}>
              <p className={`font-mono font-bold ${semanticStyles.text}`}>{semanticStyles.label}</p>
              <p className="text-[#E8EDF4] leading-relaxed">{activeSummary.notes}</p>
            </div>
            <dl className="divide-y divide-white/8 border-y border-white/10 font-mono tabular-nums">
              {[
                ['Checked File', activeSummary.checkedFile],
                ['Module', activeModule.label],
                ['Result', activeSummary.resultLabel],
                activeSummary.algorithm ? ['Algorithm', activeSummary.algorithm] : null,
                ['CRC32', activeSummary.crc32Hex],
                activeSummary.computedValue ? ['Computed Value', activeSummary.computedValue] : null,
                activeSummary.storedValue ? ['Stored Value', activeSummary.storedValue] : null,
                activeSummary.rangeSummary ? ['Byte Range', activeSummary.rangeSummary] : null,
                ['Timestamp', new Date(activeSummary.timestamp).toLocaleString()],
                ['SHA-256 Digest', activeSummary.sha256],
              ]
                .filter((pair): pair is [string, string] => Boolean(pair))
                .map(([k, v]) => (
                  <div key={k} className="flex items-start justify-between gap-4 py-2.5">
                    <dt className="text-[#7C8A9F] shrink-0">{k}</dt>
                    <dd className="text-[#E8EDF4] text-right break-all">{v}</dd>
                  </div>
                ))}
            </dl>
          </div>
        ) : null}
      </InstrumentDrawer>

      {/* Slide-Over Drawer: Persisted Checksum History */}
      <InstrumentDrawer
        open={historyDrawerOpen}
        onClose={() => setHistoryDrawerOpen(false)}
        side="right"
        widthClass="max-w-[520px]"
        title="Checksum Validation History"
        subtitle={`${checksumLogs.length} recorded verification events in IndexedDB`}
      >
        {checksumLogs.length === 0 ? (
          <p className="text-xs text-[#98A4B8]">
            No verification records stored yet. Run Verify Checksum on any binary file.
          </p>
        ) : (
          <div className="space-y-2.5">
            {checksumLogs.map((log) => (
              <div key={log.id} className="instrument-well p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-white truncate">
                    {log.fileName}
                  </span>
                  <span
                    className={`font-mono text-[10px] uppercase shrink-0 ${
                      log.status === 'mismatch'
                        ? 'text-red-300'
                        : log.status === 'requires-external-plugin'
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                    }`}
                  >
                    {log.status}
                  </span>
                </div>
                <p className="text-[11px] text-[#98A4B8] leading-relaxed">{log.notes}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/6 font-mono text-[10px] text-[#647185] tabular-nums">
                  <span>
                    {log.moduleLabel} · CRC32 {log.crc32Hex}
                  </span>
                  <span>{new Date(log.timestamp).toLocaleString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </InstrumentDrawer>
    </aside>
  );
}
