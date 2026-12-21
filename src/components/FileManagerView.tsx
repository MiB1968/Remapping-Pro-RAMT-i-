import React, { useMemo, useState } from 'react';
import { Download, FileCode2, GitCompare, Trash2, Upload } from 'lucide-react';
import type { BinaryFileRecord, FileCategory } from '../types/ecu';
import {
  buildSyntheticSandboxBinary,
  calculateShannonEntropy,
  compareBinaryArrays,
  computeSha256Hex,
  extractAsciiSignatures,
  formatBytes,
  inferEcuManufacturerHint,
  toAsciiSlice,
  toHexSlice,
  validateBinaryFileSize,
} from '../utils/binaryAnalyzer';

interface FileManagerViewProps {
  files: BinaryFileRecord[];
  onAddFile: (file: BinaryFileRecord) => Promise<void>;
  onDeleteFile: (id: string) => Promise<void>;
  onLogAction: (action: string, detail: string, hash?: string) => void;
}

export const FileManagerView: React.FC<FileManagerViewProps> = ({
  files,
  onAddFile,
  onDeleteFile,
  onLogAction,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<FileCategory>('BIN');
  const [selectedRole, setSelectedRole] = useState<'original' | 'comparison'>('original');
  const [activeFileId, setActiveFileId] = useState<string>(files[0]?.id || '');
  const [compareFileId, setCompareFileId] = useState<string>(files[1]?.id || '');
  const [hexOffset, setHexOffset] = useState<number>(0);
  const [busy, setBusy] = useState(false);

  const activeFile = files.find((f) => f.id === activeFileId) || files[0] || null;
  const compareFile = files.find((f) => f.id === compareFileId) || null;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const sha256 = await computeSha256Hex(buffer);
      const entropy = calculateShannonEntropy(bytes);
      const signatures = extractAsciiSignatures(bytes);
      const hint = inferEcuManufacturerHint(signatures);

      const record: BinaryFileRecord = {
        id: `bin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fileName: file.name,
        category: selectedCategory,
        role: selectedRole,
        sizeBytes: buffer.byteLength,
        sha256,
        entropy,
        uploadedAt: new Date().toISOString(),
        detectedSignatures: signatures,
        detectedEcuHint: hint,
        isSyntheticSample: false,
        data: buffer,
      };
      await onAddFile(record);
      setActiveFileId(record.id);
      setHexOffset(0);
      onLogAction(
        `Imported ${selectedCategory} File`,
        `${file.name} (${formatBytes(buffer.byteLength)}) · role=${selectedRole}`,
        sha256
      );
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleLoadSandboxPair = async () => {
    setBusy(true);
    try {
      const origBuf = buildSyntheticSandboxBinary('original');
      const compBuf = buildSyntheticSandboxBinary('comparison');
      const origBytes = new Uint8Array(origBuf);
      const compBytes = new Uint8Array(compBuf);
      const [origHash, compHash] = await Promise.all([
        computeSha256Hex(origBuf),
        computeSha256Hex(compBuf),
      ]);

      const origRecord: BinaryFileRecord = {
        id: `sandbox-orig-${Date.now()}`,
        fileName: 'RAMTi_Sandbox_EDC17C46_ORIG.bin',
        category: 'BIN',
        role: 'original',
        sizeBytes: origBuf.byteLength,
        sha256: origHash,
        entropy: calculateShannonEntropy(origBytes),
        uploadedAt: new Date().toISOString(),
        detectedSignatures: extractAsciiSignatures(origBytes),
        detectedEcuHint: 'Bosch',
        isSyntheticSample: true,
        data: origBuf,
        notes: 'Deterministic synthetic sandbox binary for testing hex view, entropy, and diffing. NOT an OEM flash dump.',
      };

      const compRecord: BinaryFileRecord = {
        id: `sandbox-comp-${Date.now() + 1}`,
        fileName: 'RAMTi_Sandbox_EDC17C46_COMP.bin',
        category: 'BIN',
        role: 'comparison',
        sizeBytes: compBuf.byteLength,
        sha256: compHash,
        entropy: calculateShannonEntropy(compBytes),
        uploadedAt: new Date().toISOString(),
        detectedSignatures: extractAsciiSignatures(compBytes),
        detectedEcuHint: 'Bosch',
        isSyntheticSample: true,
        data: compBuf,
        notes: 'Comparison sandbox binary with deterministic byte changes at 0x0020 and 0x1000.',
      };

      await onAddFile(origRecord);
      await onAddFile(compRecord);
      setActiveFileId(origRecord.id);
      setCompareFileId(compRecord.id);
      setHexOffset(0x0020);
      onLogAction('Loaded Synthetic Sandbox Pair', 'Added ORIG and COMP 64 KB test binaries for inspection.', origHash);
    } finally {
      setBusy(false);
    }
  };

  const diffResult = useMemo(() => {
    if (!activeFile?.data || !compareFile?.data || activeFile.id === compareFile.id) return null;
    return compareBinaryArrays(new Uint8Array(activeFile.data), new Uint8Array(compareFile.data));
  }, [activeFile, compareFile]);

  const hexRows = useMemo(() => {
    if (!activeFile?.data) return [];
    const bytes = new Uint8Array(activeFile.data);
    const start = Math.max(0, Math.min(hexOffset, Math.max(0, bytes.length - 16)));
    const rows = [];
    for (let i = 0; i < 16; i++) {
      const addr = start + i * 16;
      if (addr >= bytes.length) break;
      rows.push({
        addr: `0x${addr.toString(16).toUpperCase().padStart(6, '0')}`,
        hex: toHexSlice(bytes, addr, 16),
        ascii: toAsciiSlice(bytes, addr, 16),
      });
    }
    return rows;
  }, [activeFile, hexOffset]);

  const handleExportMetadata = () => {
    if (!activeFile) return;
    const { data: _omit, ...meta } = activeFile;
    const blob = new Blob([JSON.stringify(meta, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeFile.fileName}.metadata.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-[#E6EBF2]">ECU File Manager</h1>
          <p className="mt-1 text-sm text-[#9BA6B8]">
            Import BIN, FULL FLASH, or EEPROM binaries with SHA-256 integrity hashing, entropy scoring, ASCII extraction, and byte-level diffing.
          </p>
        </div>
        <button
          type="button"
          onClick={handleLoadSandboxPair}
          disabled={busy}
          className="rounded-md border border-white/15 bg-[#1A212C] px-3.5 py-2 text-xs font-semibold text-[#E6EBF2] hover:bg-[#232C3A] transition-colors whitespace-nowrap"
        >
          Load Sandbox Test Pair
        </button>
      </div>

      {/* Upload Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-white/10 bg-[#131820] p-4">
        <select
          aria-label="Binary file category"
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value as FileCategory)}
          className="rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2 text-xs text-[#E6EBF2]"
        >
          <option value="BIN">BIN</option>
          <option value="FULL_FLASH">FULL FLASH</option>
          <option value="EEPROM">EEPROM</option>
          <option value="OTHER">OTHER</option>
        </select>

        <select
          aria-label="Binary file role"
          value={selectedRole}
          onChange={(e) => setSelectedRole(e.target.value as 'original' | 'comparison')}
          className="rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2 text-xs text-[#E6EBF2]"
        >
          <option value="original">Original (Read-Only Preserved)</option>
          <option value="comparison">Comparison File</option>
        </select>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-[#C83333] px-4 py-2 text-xs font-semibold text-white hover:bg-[#DC3C3C] transition-colors whitespace-nowrap">
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          Upload Binary File
          <input type="file" onChange={handleUpload} className="hidden" />
        </label>

        <p className="text-xs text-[#6C788B]">
          Unknown binary regions remain unassigned until matched against verified definitions.
        </p>
      </div>

      {files.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-white/10 bg-[#131820] py-16 px-6 text-center">
          <FileCode2 className="w-9 h-9 text-[#6C788B]" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-[#E6EBF2]">No Binary Files Stored Locally</h2>
          <p className="mt-1.5 max-w-md text-xs text-[#9BA6B8]">
            Upload an ECU binary dump from your workstation, or load the deterministic 64 KB synthetic sandbox pair to verify SHA-256 hashing, hex viewing, and byte diffing.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Stored File List */}
          <div className="lg:col-span-4 space-y-2">
            <h2 className="text-xs font-semibold text-[#9BA6B8] mb-2">Local IndexedDB Repository ({files.length})</h2>
            <div className="space-y-2">
              {files.map((file) => {
                const isActive = activeFile?.id === file.id;
                const sizeCheck = validateBinaryFileSize(file.sizeBytes, file.category);
                return (
                  <div
                    key={file.id}
                    className={`rounded-lg border p-3.5 transition-colors ${
                      isActive
                        ? 'border-[#C83333]/60 bg-[#1A212C]'
                        : 'border-white/10 bg-[#131820] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveFileId(file.id);
                          setHexOffset(0);
                        }}
                        className="text-left flex-1 min-w-0"
                      >
                        <p className="text-xs font-semibold text-[#E6EBF2] truncate">{file.fileName}</p>
                        <p className="mt-1 text-[11px] font-mono tabular-nums text-[#9BA6B8]">
                          {file.category} · {file.role} · {formatBytes(file.sizeBytes)}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteFile(file.id)}
                        aria-label={`Delete ${file.fileName}`}
                        className="text-[#6C788B] hover:text-red-400 p-1 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="mt-1.5 text-[11px] text-[#6C788B] truncate font-mono">
                      SHA-256: {file.sha256.slice(0, 18)}…
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#6C788B]">
                      {file.isSyntheticSample ? 'Synthetic Sandbox Sample' : sizeCheck.label}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active File Inspector + Hex + Diff */}
          <div className="lg:col-span-8 space-y-5">
            {activeFile && (
              <>
                <div className="rounded-lg border border-white/10 bg-[#131820] p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
                    <div>
                      <h2 className="text-base font-semibold text-[#E6EBF2]">{activeFile.fileName}</h2>
                      <p className="mt-1 text-xs text-[#9BA6B8]">
                        {activeFile.isSyntheticSample
                          ? 'Synthetic Sandbox Binary (Non-OEM Test Artifact)'
                          : `Preserved ${activeFile.role} binary · ${activeFile.category}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportMetadata}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1A212C] px-3 py-1.5 text-xs font-medium text-[#E6EBF2] hover:bg-[#232C3A]"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Export Metadata JSON
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                    <div>
                      <p className="text-[#6C788B]">Size</p>
                      <p className="mt-1 font-mono tabular-nums text-[#E6EBF2]">{activeFile.sizeBytes.toLocaleString()} B</p>
                    </div>
                    <div>
                      <p className="text-[#6C788B]">Shannon Entropy</p>
                      <p className="mt-1 font-mono tabular-nums text-[#E6EBF2]">{activeFile.entropy} bits/B</p>
                    </div>
                    <div>
                      <p className="text-[#6C788B]">Detected Vendor Hint</p>
                      <p className="mt-1 font-medium text-[#E6EBF2]">{activeFile.detectedEcuHint || 'Unknown'}</p>
                    </div>
                    <div>
                      <p className="text-[#6C788B]">ASCII Matches</p>
                      <p className="mt-1 font-mono tabular-nums text-[#E6EBF2]">{activeFile.detectedSignatures.length}</p>
                    </div>
                  </div>

                  <div className="text-xs">
                    <p className="text-[#6C788B]">Full Cryptographic SHA-256 Digest</p>
                    <p className="mt-1 break-all font-mono text-[#E6EBF2] bg-[#0C0F14] border border-white/8 rounded px-3 py-2">
                      {activeFile.sha256}
                    </p>
                  </div>

                  {activeFile.detectedSignatures.length > 0 && (
                    <div className="text-xs">
                      <p className="text-[#6C788B]">Extracted ASCII Identification Strings</p>
                      <div className="mt-1.5 space-y-1 font-mono text-[#E6EBF2] bg-[#0C0F14] border border-white/8 rounded p-3 max-h-28 overflow-y-auto">
                        {activeFile.detectedSignatures.map((sig, i) => (
                          <div key={i}>{sig}</div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Hex Viewer */}
                <div className="rounded-lg border border-white/10 bg-[#131820] p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#E6EBF2]">Hex / ASCII Inspector (Unknown Regions Unlabeled)</h3>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setHexOffset(0)}
                        className="rounded border border-white/10 bg-[#0C0F14] px-2 py-1 text-[11px] font-mono text-[#9BA6B8] hover:text-white"
                      >
                        0x0000
                      </button>
                      <button
                        type="button"
                        onClick={() => setHexOffset(0x1000)}
                        className="rounded border border-white/10 bg-[#0C0F14] px-2 py-1 text-[11px] font-mono text-[#9BA6B8] hover:text-white"
                      >
                        0x1000
                      </button>
                      <button
                        type="button"
                        onClick={() => setHexOffset(0x2000)}
                        className="rounded border border-white/10 bg-[#0C0F14] px-2 py-1 text-[11px] font-mono text-[#9BA6B8] hover:text-white"
                      >
                        0x2000
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto rounded border border-white/8 bg-[#0C0F14] p-3 font-mono text-[11px] leading-relaxed">
                    {hexRows.map((row) => (
                      <div key={row.addr} className="grid grid-cols-[78px_1fr_140px] gap-3 whitespace-nowrap">
                        <span className="text-[#6C788B] tabular-nums">{row.addr}</span>
                        <span className="text-[#E6EBF2]">{row.hex}</span>
                        <span className="text-[#9BA6B8] border-l border-white/10 pl-3">{row.ascii}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Comparison Diff Tool */}
                <div className="rounded-lg border border-white/10 bg-[#131820] p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-[#E6EBF2] flex items-center gap-2">
                      <GitCompare className="w-4 h-4 text-[#C83333]" aria-hidden="true" />
                      Original vs Comparison Binary Diff
                    </h3>
                    <select
                      aria-label="Select comparison binary file"
                      value={compareFileId}
                      onChange={(e) => setCompareFileId(e.target.value)}
                      className="rounded-md border border-white/12 bg-[#0C0F14] px-2.5 py-1.5 text-xs text-[#E6EBF2]"
                    >
                      <option value="">Choose file to compare...</option>
                      {files
                        .filter((f) => f.id !== activeFile.id)
                        .map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.fileName}
                          </option>
                        ))}
                    </select>
                  </div>

                  {diffResult ? (
                    <div className="space-y-3">
                      <p className="text-xs font-mono tabular-nums text-[#9BA6B8]">
                        Changed bytes: <span className="text-[#E6EBF2] font-semibold">{diffResult.changedBytes.toLocaleString()}</span>
                        <span className="mx-2 text-white/20">·</span>
                        Regions: <span className="text-[#E6EBF2] font-semibold">{diffResult.regions.length}</span>
                        {diffResult.sizeMismatch && (
                          <span className="ml-2 text-amber-400">Size mismatch detected</span>
                        )}
                      </p>
                      <div className="max-h-48 overflow-y-auto divide-y divide-white/8 rounded border border-white/8 bg-[#0C0F14]">
                        {diffResult.regions.map((reg) => (
                          <button
                            key={reg.offset}
                            type="button"
                            onClick={() => setHexOffset(Math.floor(reg.offset / 16) * 16)}
                            className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-mono hover:bg-[#1A212C] transition-colors"
                          >
                            <span className="text-[#E6EBF2]">
                              0x{reg.offset.toString(16).toUpperCase().padStart(6, '0')} ({reg.length} B)
                            </span>
                            <span className="text-[#9BA6B8]">ORIG: {reg.origPreviewHex}</span>
                            <span className="text-[#C83333]">COMP: {reg.compPreviewHex}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#6C788B]">Select a second stored binary to inspect byte-level differences.</p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
