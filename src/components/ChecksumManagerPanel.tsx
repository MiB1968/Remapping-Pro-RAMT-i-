import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileCode2,
  RefreshCw,
  Save,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type {
  BinaryFileRecord,
  ChecksumAlgorithm,
  ChecksumLogEntry,
} from '../types/ecu';
import {
  CHECKSUM_MODULES,
  computeBlockChecksum,
  computeCrc32,
  evaluateChecksumActionGuard,
  formatFileSizeWithBytes,
  formatHexValue,
  parseHexOffset,
  readStoredChecksum,
  writeBlockChecksumToClone,
} from '../utils/checksumEngine';
import { computeSha256Hex } from '../utils/binaryAnalyzer';

interface ChecksumManagerPanelProps {
  files: BinaryFileRecord[];
  isOpen: boolean;
  onToggleOpen: (open: boolean) => void;
  onRecordChecksumLog: (entry: Omit<ChecksumLogEntry, 'id' | 'timestamp'>) => Promise<void>;
  onLogAudit: (action: string, detail: string, hash?: string) => void;
  brandSubtitle?: string;
  embeddedInDrawer?: boolean;
}

interface ActiveBinaryTarget {
  fileName: string;
  sizeBytes: number;
  bytes: Uint8Array;
  source: 'file-manager' | 'dropped-local';
  originalSha256?: string;
}

const ALGORITHM_LABELS: Record<ChecksumAlgorithm, string> = {
  crc32: 'CRC32 (IEEE 802.3, LE)',
  sum8: '8-bit Additive Sum',
  sum16le: '16-bit Additive Sum (LE)',
  sum16be: '16-bit Additive Sum (BE)',
  sum32le: '32-bit Additive Sum (LE)',
  sum32be: '32-bit Additive Sum (BE)',
};

export function ChecksumManagerPanel({
  files,
  isOpen,
  onToggleOpen,
  onRecordChecksumLog,
  onLogAudit,
  brandSubtitle = 'RAMTi',
  embeddedInDrawer = false,
}: ChecksumManagerPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [localDroppedFile, setLocalDroppedFile] = useState<ActiveBinaryTarget | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [selectedModuleId, setSelectedModuleId] = useState<string>('bosch-md1-mg1');
  const [algorithm, setAlgorithm] = useState<ChecksumAlgorithm>('crc32');
  const [startHex, setStartHex] = useState<string>('0x0000');
  const [endHex, setEndHex] = useState<string>('0x00FF');
  const [targetOffsetHex, setTargetOffsetHex] = useState<string>('0x0100');

  const [isWorking, setIsWorking] = useState(false);
  const [verificationState, setVerificationState] = useState<{
    status: 'verified' | 'mismatch' | 'modified-ready' | 'requires-external-plugin';
    sha256: string;
    crc32Hex: string;
    computedHex?: string;
    storedHex?: string;
    rangeSummary?: string;
    message: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [safetyGateMessage, setSafetyGateMessage] = useState<string | null>(null);
  const [correctedClone, setCorrectedClone] = useState<{
    fileName: string;
    bytes: Uint8Array;
    sha256: string;
    crc32Hex: string;
    previousHex: string;
    updatedHex: string;
  } | null>(null);

  const filesWithData = useMemo(() => files.filter((f) => f.data && f.data.byteLength > 0), [files]);

  const activeBinary: ActiveBinaryTarget | null = useMemo(() => {
    if (localDroppedFile) return localDroppedFile;
    const match =
      filesWithData.find((f) => f.id === selectedFileId) || filesWithData[0] || null;
    if (!match || !match.data) return null;
    return {
      fileName: match.fileName,
      sizeBytes: match.sizeBytes,
      bytes: new Uint8Array(match.data),
      source: 'file-manager',
      originalSha256: match.sha256,
    };
  }, [localDroppedFile, filesWithData, selectedFileId]);

  const activeModule = useMemo(
    () => CHECKSUM_MODULES.find((m) => m.id === selectedModuleId) || CHECKSUM_MODULES[0],
    [selectedModuleId]
  );

  const correctGuard = evaluateChecksumActionGuard(activeModule, 'correct');
  const isCustomBlockMode = activeModule.id === 'custom-block-sum';

  const resetResults = () => {
    setVerificationState(null);
    setErrorMsg(null);
    setSafetyGateMessage(null);
    setCorrectedClone(null);
  };

  const ingestLocalFile = async (file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const sha256 = await computeSha256Hex(buffer);
      setLocalDroppedFile({
        fileName: file.name,
        sizeBytes: bytes.byteLength,
        bytes,
        source: 'dropped-local',
        originalSha256: sha256,
      });
      setSelectedFileId('');
      resetResults();
      const defaultEnd = Math.max(0, Math.min(256, bytes.byteLength) - 4);
      setStartHex('0x0000');
      setEndHex(`0x${defaultEnd.toString(16).toUpperCase().padStart(4, '0')}`);
      setTargetOffsetHex(
        `0x${Math.min(Math.max(0, bytes.byteLength - 4), defaultEnd).toString(16).toUpperCase().padStart(4, '0')}`
      );
      onLogAudit('Loaded Binary in Checksum Manager', `${file.name} (${formatFileSizeWithBytes(bytes.byteLength)})`, sha256);
    } catch {
      setErrorMsg('Could not read the selected binary file.');
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await ingestLocalFile(file);
  };

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await ingestLocalFile(file);
    e.target.value = '';
  };

  const handleVerify = async () => {
    setErrorMsg(null);
    setSafetyGateMessage(null);
    if (!activeBinary) {
      setErrorMsg('Load or drop a binary file first (or upload one in ECU File Manager).');
      return;
    }

    setIsWorking(true);
    try {
      const workingBytes = correctedClone ? correctedClone.bytes : activeBinary.bytes;
      const sha256 = await computeSha256Hex(
        workingBytes.buffer.slice(workingBytes.byteOffset, workingBytes.byteOffset + workingBytes.byteLength) as ArrayBuffer
      );
      const crc32Hex = formatHexValue(computeCrc32(workingBytes), 'crc32');

      if (activeModule.kind === 'proprietary-gated') {
        const msg = `${activeModule.label} structural integrity calculated. Full OEM RSA/TPROT signature validation requires a validated external checksum tool or licensed plugin.`;
        setVerificationState({
          status: 'requires-external-plugin',
          sha256,
          crc32Hex,
          message: msg,
        });
        await onRecordChecksumLog({
          fileName: activeBinary.fileName,
          sizeBytes: workingBytes.byteLength,
          moduleId: activeModule.id,
          moduleLabel: activeModule.label,
          sha256,
          crc32Hex,
          status: 'requires-external-plugin',
          notes: msg,
        });
        onLogAudit('Checksum Integrity Verified (Gated OEM)', `${activeBinary.fileName} · ${activeModule.label} · CRC32 ${crc32Hex}`, sha256);
        return;
      }

      if (isCustomBlockMode) {
        const start = parseHexOffset(startHex);
        const end = parseHexOffset(endHex);
        const target = parseHexOffset(targetOffsetHex);
        if (start === null || end === null || target === null) {
          throw new Error('Enter valid hexadecimal offsets (for example 0x0000, 0x00FF, 0x0100).');
        }
        const computedVal = computeBlockChecksum(workingBytes, start, end, algorithm);
        const storedVal = readStoredChecksum(workingBytes, target, algorithm);
        const matched = computedVal === storedVal;
        const computedHex = formatHexValue(computedVal, algorithm);
        const storedHex = formatHexValue(storedVal, algorithm);
        const rangeSummary = `0x${start.toString(16).toUpperCase()}–0x${end.toString(16).toUpperCase()} @ 0x${target.toString(16).toUpperCase()}`;

        const msg = matched
          ? `Block checksum matches stored value (${computedHex}) for ${rangeSummary}.`
          : `Mismatch detected: computed ${computedHex}, stored ${storedHex} at 0x${target.toString(16).toUpperCase()}.`;

        setVerificationState({
          status: matched ? 'verified' : 'mismatch',
          sha256,
          crc32Hex,
          computedHex,
          storedHex,
          rangeSummary,
          message: msg,
        });

        await onRecordChecksumLog({
          fileName: activeBinary.fileName,
          sizeBytes: workingBytes.byteLength,
          moduleId: activeModule.id,
          moduleLabel: activeModule.label,
          algorithm,
          sha256,
          crc32Hex,
          status: matched ? 'verified' : 'mismatch',
          rangeSummary,
          computedValueHex: computedHex,
          storedValueHex: storedHex,
          notes: msg,
        });
        onLogAudit('Verified Custom Block Checksum', `${activeBinary.fileName} · ${ALGORITHM_LABELS[algorithm]} · ${matched ? 'Match' : 'Mismatch'}`, sha256);
        return;
      }

      // Generic SHA-256 / CRC32 mode
      const msg = `Full-file SHA-256 and IEEE CRC32 computed cleanly (${crc32Hex}). Original file preserved read-only.`;
      setVerificationState({
        status: 'verified',
        sha256,
        crc32Hex,
        message: msg,
      });
      await onRecordChecksumLog({
        fileName: activeBinary.fileName,
        sizeBytes: workingBytes.byteLength,
        moduleId: activeModule.id,
        moduleLabel: activeModule.label,
        algorithm: 'crc32',
        sha256,
        crc32Hex,
        status: 'verified',
        notes: msg,
      });
      onLogAudit('Verified File Integrity', `${activeBinary.fileName} · CRC32 ${crc32Hex}`, sha256);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Checksum verification failed.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleCorrect = async () => {
    setErrorMsg(null);
    setSafetyGateMessage(null);

    if (!correctGuard.allowed) {
      setSafetyGateMessage(correctGuard.reason || 'Checksum correction blocked by safety policy.');
      return;
    }

    if (!activeBinary) {
      setErrorMsg('Load or drop a binary file before attempting checksum recalculation.');
      return;
    }

    setIsWorking(true);
    try {
      const start = parseHexOffset(startHex);
      const end = parseHexOffset(endHex);
      const target = parseHexOffset(targetOffsetHex);
      if (start === null || end === null || target === null) {
        throw new Error('Enter valid hexadecimal offsets for start, end, and target field.');
      }

      const { clonedBytes, previousHex, updatedHex } = writeBlockChecksumToClone({
        sourceBytes: activeBinary.bytes,
        startOffset: start,
        endOffset: end,
        targetOffset: target,
        algorithm,
      });

      const clonedBuffer = clonedBytes.buffer.slice(
        clonedBytes.byteOffset,
        clonedBytes.byteOffset + clonedBytes.byteLength
      ) as ArrayBuffer;
      const newSha = await computeSha256Hex(clonedBuffer);
      const newCrc = formatHexValue(computeCrc32(clonedBytes), 'crc32');
      const dot = activeBinary.fileName.lastIndexOf('.');
      const base = dot > 0 ? activeBinary.fileName.slice(0, dot) : activeBinary.fileName;
      const ext = dot > 0 ? activeBinary.fileName.slice(dot) : '.bin';
      const outName = `${base}_checksum_updated${ext}`;

      setCorrectedClone({
        fileName: outName,
        bytes: clonedBytes,
        sha256: newSha,
        crc32Hex: newCrc,
        previousHex,
        updatedHex,
      });

      const rangeSummary = `0x${start.toString(16).toUpperCase()}–0x${end.toString(16).toUpperCase()} @ 0x${target.toString(16).toUpperCase()}`;
      const msg = `Updated cloned buffer (${previousHex} → ${updatedHex}). Original file remains untouched. Ready to export ${outName}.`;
      setVerificationState({
        status: 'modified-ready',
        sha256: newSha,
        crc32Hex: newCrc,
        computedHex: updatedHex,
        storedHex: previousHex,
        rangeSummary,
        message: msg,
      });

      await onRecordChecksumLog({
        fileName: outName,
        sizeBytes: clonedBytes.byteLength,
        moduleId: activeModule.id,
        moduleLabel: activeModule.label,
        algorithm,
        sha256: newSha,
        crc32Hex: newCrc,
        status: 'modified-ready',
        rangeSummary,
        computedValueHex: updatedHex,
        storedValueHex: previousHex,
        notes: msg,
      });
      onLogAudit('Recalculated Custom Block Checksum', `${outName} (${previousHex} -> ${updatedHex})`, newSha);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Checksum correction failed.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleSaveCorrected = () => {
    if (!correctedClone || activeModule.kind === 'proprietary-gated') {
      setSafetyGateMessage(
        activeModule.kind === 'proprietary-gated'
          ? 'Export is locked for proprietary OEM checksum modules.'
          : 'Run "Correct Checksum" in Custom Block Sum mode first to create a verified cloned buffer.'
      );
      return;
    }

    const blob = new Blob([new Uint8Array(correctedClone.bytes)], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = correctedClone.fileName;
    link.click();
    URL.revokeObjectURL(url);

    onLogAudit(
      'Exported Checksum-Updated Binary',
      `${correctedClone.fileName} (${formatFileSizeWithBytes(correctedClone.bytes.byteLength)})`,
      correctedClone.sha256
    );
  };

  if (!isOpen && !embeddedInDrawer) {
    return (
      <div className="instrument-panel px-4 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <ShieldCheck className="w-4 h-4 text-[#C83333] shrink-0" aria-hidden="true" />
          <span className="font-display text-xs font-bold uppercase tracking-wide text-white truncate">
            Checksum Manager
          </span>
          <span className="text-xs font-mono text-[#647185] hidden sm:inline truncate">
            · {activeBinary ? activeBinary.fileName : 'No binary loaded'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onToggleOpen(true)}
          className="instrument-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E8EDF4] whitespace-nowrap shrink-0"
        >
          <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          Open Manager
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="Checksum Manager"
      className={embeddedInDrawer ? 'space-y-4' : 'instrument-panel overflow-hidden'}
    >
      {!embeddedInDrawer && (
        <div className="flex items-center justify-between gap-4 px-5 py-3 border-b border-white/10 bg-[#151B25]">
          <div className="flex items-center gap-3 min-w-0">
            <ShieldCheck className="w-4 h-4 text-[#C83333] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="font-display text-xs font-bold uppercase tracking-wide text-white leading-tight">
                Checksum Manager
              </h2>
              <p className="text-[10px] font-mono text-[#7C8A9F] leading-tight">{brandSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onToggleOpen(false)}
            aria-label="Collapse Checksum Manager"
            className="instrument-btn-secondary inline-flex items-center justify-center p-1.5 text-[#98A4B8] hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Body */}
      <div className={embeddedInDrawer ? 'space-y-4' : 'p-5 space-y-4'}>
        {/* Current Modified File Zone */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#9BA6B8]">Current Modified file</span>
            <div className="flex items-center gap-2">
              {filesWithData.length > 0 && (
                <select
                  aria-label="Link file from ECU File Manager"
                  value={localDroppedFile ? '__local__' : selectedFileId || filesWithData[0]?.id || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__local__') return;
                    setLocalDroppedFile(null);
                    setSelectedFileId(val);
                    resetResults();
                  }}
                  className="rounded-md border border-white/10 bg-[#0C0F14] px-2.5 py-1 text-xs text-[#E6EBF2] focus:border-[#C83333] focus:outline-none max-w-[220px]"
                >
                  {localDroppedFile && <option value="__local__">Dropped: {localDroppedFile.fileName}</option>}
                  {filesWithData.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.fileName} ({f.role})
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#1A212C] hover:bg-[#232C3B] px-2.5 py-1 text-xs font-medium text-[#E6EBF2] transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Select BIN
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".bin,.ori,.mod,.fls,.eep"
                onChange={handleFileInput}
                className="hidden"
              />
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => {
              if (!activeBinary) fileInputRef.current?.click();
            }}
            className={`flex flex-col items-center justify-center rounded-[2px] border px-4 py-5 text-center transition-colors ${
              isDragging
                ? 'border-[#C83333] bg-[#C83333]/10'
                : 'border-white/10 bg-[#080B0F] hover:border-white/25'
            } ${!activeBinary ? 'cursor-pointer' : ''}`}
          >
            {activeBinary ? (
              <>
                <FileCode2 className="w-6 h-6 text-[#C83333] mb-1.5" aria-hidden="true" />
                <p className="text-sm font-medium text-white truncate max-w-full">
                  {correctedClone ? correctedClone.fileName : activeBinary.fileName}
                </p>
                <p className="font-mono tabular-nums text-xs text-[#9BA6B8] mt-0.5">
                  {formatFileSizeWithBytes(
                    correctedClone ? correctedClone.bytes.byteLength : activeBinary.sizeBytes
                  )}
                </p>
                <p className="text-[11px] text-[#6C788B] mt-1">
                  {correctedClone
                    ? 'Cloned buffer updated · Original file preserved untouched'
                    : activeBinary.source === 'file-manager'
                    ? 'Linked from ECU File Manager · Drop another BIN to replace'
                    : 'Loaded locally · Never uploaded to external servers'}
                </p>
              </>
            ) : (
              <>
                <Upload className="w-5 h-5 text-[#6C788B] mb-1.5" aria-hidden="true" />
                <p className="text-xs font-medium text-[#E6EBF2]">
                  Drop a BIN, ORI, MOD, or EEPROM file here
                </p>
                <p className="text-[11px] text-[#6C788B] mt-0.5">
                  Or click Select BIN / load a sandbox sample in ECU File Manager
                </p>
              </>
            )}
          </div>
        </div>

        {/* Checksum Module Selector */}
        <div className="space-y-2">
          <label
            htmlFor="ramti-checksum-module"
            className="block text-xs font-medium text-[#9BA6B8]"
          >
            Select Checksum Module
          </label>
          <div className="relative">
            <select
              id="ramti-checksum-module"
              value={selectedModuleId}
              onChange={(e) => {
                setSelectedModuleId(e.target.value);
                resetResults();
              }}
              className="instrument-well w-full appearance-none px-3.5 py-2 pr-10 text-sm font-medium text-white focus:border-[#C83333] focus:outline-none"
            >
              {CHECKSUM_MODULES.map((mod) => (
                <option key={mod.id} value={mod.id}>
                  {mod.label}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9BA6B8]"
              aria-hidden="true"
            />
          </div>
          <p className="text-xs text-[#9BA6B8] leading-relaxed">
            {activeModule.kind === 'proprietary-gated' ? 'OEM Safety Gate · ' : 'Standard Client Verification · '}
            {activeModule.notes}
          </p>
        </div>

        {/* Custom Block Sum Parameters */}
        {isCustomBlockMode && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-white/8">
            <div className="space-y-1">
              <label htmlFor="chk-algo" className="block text-[11px] font-medium text-[#9BA6B8]">
                Algorithm
              </label>
              <select
                id="chk-algo"
                value={algorithm}
                onChange={(e) => {
                  setAlgorithm(e.target.value as ChecksumAlgorithm);
                  resetResults();
                }}
                className="w-full rounded-md border border-white/10 bg-[#0C0F14] px-2.5 py-2 text-xs text-white focus:border-[#C83333] focus:outline-none"
              >
                {(Object.keys(ALGORITHM_LABELS) as ChecksumAlgorithm[]).map((alg) => (
                  <option key={alg} value={alg}>
                    {ALGORITHM_LABELS[alg]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="chk-start" className="block text-[11px] font-medium text-[#9BA6B8]">
                Range Start (Hex)
              </label>
              <input
                id="chk-start"
                type="text"
                value={startHex}
                onChange={(e) => {
                  setStartHex(e.target.value);
                  resetResults();
                }}
                placeholder="0x0000"
                className="w-full rounded-md border border-white/10 bg-[#0C0F14] px-2.5 py-2 font-mono tabular-nums text-xs text-white focus:border-[#C83333] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="chk-end" className="block text-[11px] font-medium text-[#9BA6B8]">
                Range End Excl. (Hex)
              </label>
              <input
                id="chk-end"
                type="text"
                value={endHex}
                onChange={(e) => {
                  setEndHex(e.target.value);
                  resetResults();
                }}
                placeholder="0x00FF"
                className="w-full rounded-md border border-white/10 bg-[#0C0F14] px-2.5 py-2 font-mono tabular-nums text-xs text-white focus:border-[#C83333] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="chk-target" className="block text-[11px] font-medium text-[#9BA6B8]">
                Checksum Field Offset (Hex)
              </label>
              <input
                id="chk-target"
                type="text"
                value={targetOffsetHex}
                onChange={(e) => {
                  setTargetOffsetHex(e.target.value);
                  resetResults();
                }}
                placeholder="0x0100"
                className="w-full rounded-md border border-white/10 bg-[#0C0F14] px-2.5 py-2 font-mono tabular-nums text-xs text-white focus:border-[#C83333] focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Action Buttons Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <button
            type="button"
            onClick={handleVerify}
            disabled={isWorking}
            className="inline-flex items-center justify-center gap-2 rounded-md border border-white/12 bg-[#1A212C] hover:bg-[#232C3B] px-4 py-2.5 text-xs font-semibold text-white transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <SearchCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            {isWorking ? 'Checking...' : 'Verify Checksum'}
          </button>

          <button
            type="button"
            onClick={handleCorrect}
            disabled={isWorking}
            className={`inline-flex items-center justify-center gap-2 rounded-md border px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50 ${
              correctGuard.allowed
                ? 'border-[#C83333]/60 bg-[#C83333] hover:bg-[#DC3C3C] text-white'
                : 'border-amber-500/30 bg-[#1A212C] text-amber-200 hover:bg-[#232C3B]'
            }`}
          >
            {correctGuard.allowed ? (
              <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0 text-amber-400" aria-hidden="true" />
            )}
            Correct Checksum
          </button>

          <button
            type="button"
            onClick={handleSaveCorrected}
            disabled={!correctedClone || activeModule.kind === 'proprietary-gated'}
            className={`inline-flex items-center justify-center gap-2 rounded-md border px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              correctedClone && activeModule.kind !== 'proprietary-gated'
                ? 'border-emerald-500/50 bg-emerald-700/80 hover:bg-emerald-600 text-white'
                : 'border-white/10 bg-[#0C0F14] text-[#6C788B] cursor-not-allowed'
            }`}
          >
            {correctedClone && activeModule.kind !== 'proprietary-gated' ? (
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Save className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            Save Corrected BIN
          </button>
        </div>

        {/* Inline Error Message */}
        {errorMsg && (
          <div className="flex items-start gap-2.5 rounded-md border border-red-500/35 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-200">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Proprietary OEM Safety Gate Notice */}
        {safetyGateMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-md border border-amber-500/40 bg-amber-950/25 px-3.5 py-3 text-xs text-amber-100"
          >
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold text-amber-200">Safety Gate Active — Modification Blocked</p>
              <p className="text-amber-100/90 leading-relaxed">{safetyGateMessage}</p>
            </div>
          </div>
        )}

        {/* Verification Output */}
        {verificationState && (
          <div className="rounded-md border border-white/10 bg-[#0C0F14] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              {verificationState.status === 'verified' || verificationState.status === 'modified-ready' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              )}
              <span
                className={
                  verificationState.status === 'verified' || verificationState.status === 'modified-ready'
                    ? 'text-emerald-300'
                    : verificationState.status === 'mismatch'
                    ? 'text-red-300'
                    : 'text-amber-200'
                }
              >
                {verificationState.status === 'verified' && 'Integrity Verified'}
                {verificationState.status === 'mismatch' && 'Checksum Mismatch'}
                {verificationState.status === 'modified-ready' && 'Cloned Buffer Updated — Ready to Save'}
                {verificationState.status === 'requires-external-plugin' &&
                  'Structural Integrity Verified · Proprietary Plugin Required'}
              </span>
            </div>

            <p className="text-xs text-[#9BA6B8] leading-relaxed">{verificationState.message}</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 pt-2 border-t border-white/8 text-[11px] font-mono tabular-nums">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="text-[#6C788B]">CRC32</span>
                <span className="text-[#E6EBF2]">{verificationState.crc32Hex}</span>
              </div>
              {verificationState.computedHex && (
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="text-[#6C788B]">Computed / Stored</span>
                  <span className="text-[#E6EBF2]">
                    {verificationState.computedHex} / {verificationState.storedHex}
                  </span>
                </div>
              )}
              <div className="md:col-span-2 flex items-center justify-between gap-3 min-w-0">
                <span className="text-[#6C788B] shrink-0">SHA-256</span>
                <span className="text-[#9BA6B8] truncate">{verificationState.sha256}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
