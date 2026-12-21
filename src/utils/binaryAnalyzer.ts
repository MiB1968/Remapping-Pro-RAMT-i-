import type { CalibrationMapDefinition, FileCategory } from '../types/ecu';

export interface FileSizeValidationResult {
  valid: boolean;
  label: string;
  warning?: string;
}

export interface BinaryDiffRegion {
  offset: number;
  length: number;
  origPreviewHex: string;
  compPreviewHex: string;
}

export interface MapStats {
  min: number;
  max: number;
  mean: number;
  deltaMin: number;
  deltaMax: number;
  changedCells: number;
  totalCells: number;
  consistencyFlags: string[];
}

export const KNOWN_ECU_FLASH_SIZES = new Set<number>([
  1024, 2048, 4096, 8192, 16384, 32768, 65536, 131072, 262144, 524288,
  1048576, 1572864, 2097152, 2621440, 3145728, 4194304, 6291456, 8388608,
]);

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateBinaryFileSize(sizeBytes: number, category: FileCategory): FileSizeValidationResult {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { valid: false, label: 'Empty file', warning: 'Binary file cannot be 0 bytes.' };
  }
  if (category === 'EEPROM') {
    if (sizeBytes > 262144) {
      return {
        valid: true,
        label: 'Oversized for typical EEPROM',
        warning: 'File exceeds 256 KB; confirm category is not FULL FLASH or BIN.',
      };
    }
    return { valid: true, label: 'Typical EEPROM size range' };
  }
  if (KNOWN_ECU_FLASH_SIZES.has(sizeBytes)) {
    return { valid: true, label: 'Exact standard ECU flash boundary' };
  }
  if (sizeBytes % 1024 === 0) {
    return {
      valid: true,
      label: '1 KB aligned (non-standard flash boundary)',
      warning: 'Verify ECU family flash size specification before interpreting layout.',
    };
  }
  return {
    valid: true,
    label: 'Non-standard binary size',
    warning: 'File is not aligned to common 1 KB / power-of-two flash boundaries.',
  };
}

export function calculateShannonEntropy(bytes: Uint8Array): number {
  if (bytes.length === 0) return 0;
  const counts = new Uint32Array(256);
  for (let i = 0; i < bytes.length; i++) {
    counts[bytes[i]]++;
  }
  let entropy = 0;
  const len = bytes.length;
  for (let i = 0; i < 256; i++) {
    const c = counts[i];
    if (c === 0) continue;
    const p = c / len;
    entropy -= p * Math.log2(p);
  }
  return Number(entropy.toFixed(3));
}

export function extractAsciiSignatures(bytes: Uint8Array, minLen = 5, maxResults = 60): string[] {
  const results = new Set<string>();
  let current = '';
  const limit = Math.min(bytes.length, 4 * 1024 * 1024);

  for (let i = 0; i < limit; i++) {
    const b = bytes[i];
    if (b >= 32 && b <= 126) {
      current += String.fromCharCode(b);
    } else {
      if (current.length >= minLen && current.length <= 160) {
        const trimmed = current.trim();
        if (
          trimmed.length >= minLen &&
          /(BOSCH|EDC|MED|MEVD|MG1|MD1|DENSO|DELPHI|CONTINENTAL|SIEMENS|SID|PPD|DCM|0\s?281|0\s?261|1037|SW\s?\d|HW\s?\d|03L|89663|AV61|BK21|RAMTI)/i.test(
            trimmed
          )
        ) {
          results.add(trimmed);
        }
      }
      current = '';
      if (results.size >= maxResults) break;
    }
  }
  if (current.length >= minLen && current.length <= 160 && results.size < maxResults) {
    const trimmed = current.trim();
    if (
      /(BOSCH|EDC|MED|MEVD|MG1|MD1|DENSO|DELPHI|CONTINENTAL|SIEMENS|SID|PPD|DCM|0\s?281|0\s?261|1037|SW\s?\d|HW\s?\d|03L|89663|AV61|BK21|RAMTI)/i.test(
        trimmed
      )
    ) {
      results.add(trimmed);
    }
  }
  return Array.from(results);
}

export function inferEcuManufacturerHint(signatures: string[]): string | undefined {
  const joined = signatures.join(' ').toUpperCase();
  if (/BOSCH|EDC1[567]|MED17|MEVD|MG1|MD1|0\s?281|0\s?261|1037/.test(joined)) return 'Bosch';
  if (/DENSO|89663|SH705/.test(joined)) return 'Denso';
  if (/DELPHI|DCM3|DCM6|CRD/.test(joined)) return 'Delphi';
  if (/CONTINENTAL|SIMOS|PCR2|SID20|SID80/.test(joined)) return 'Continental';
  if (/SIEMENS|VDO|PPD1|MS4/.test(joined)) return 'Siemens / VDO';
  return undefined;
}

export function compareBinaryArrays(
  orig: Uint8Array,
  comp: Uint8Array,
  maxRegions = 64
): { changedBytes: number; totalCompared: number; sizeMismatch: boolean; regions: BinaryDiffRegion[] } {
  const totalCompared = Math.min(orig.length, comp.length);
  const sizeMismatch = orig.length !== comp.length;
  let changedBytes = 0;
  const regions: BinaryDiffRegion[] = [];

  let i = 0;
  while (i < totalCompared) {
    if (orig[i] !== comp[i]) {
      const start = i;
      while (i < totalCompared && orig[i] !== comp[i]) {
        changedBytes++;
        i++;
      }
      const len = i - start;
      if (regions.length < maxRegions) {
        const previewLen = Math.min(len, 8);
        regions.push({
          offset: start,
          length: len,
          origPreviewHex: toHexSlice(orig, start, previewLen),
          compPreviewHex: toHexSlice(comp, start, previewLen),
        });
      }
    } else {
      i++;
    }
  }

  return { changedBytes, totalCompared, sizeMismatch, regions };
}

export function toHexSlice(bytes: Uint8Array, offset: number, length: number): string {
  const end = Math.min(bytes.length, offset + length);
  const parts: string[] = [];
  for (let i = offset; i < end; i++) {
    parts.push(bytes[i].toString(16).toUpperCase().padStart(2, '0'));
  }
  return parts.join(' ');
}

export function toAsciiSlice(bytes: Uint8Array, offset: number, length: number): string {
  const end = Math.min(bytes.length, offset + length);
  let out = '';
  for (let i = offset; i < end; i++) {
    const b = bytes[i];
    out += b >= 32 && b <= 126 ? String.fromCharCode(b) : '.';
  }
  return out;
}

export function computeMapStatistics(map: CalibrationMapDefinition): MapStats {
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let total = 0;
  let changedCells = 0;
  let deltaMin = 0;
  let deltaMax = 0;
  const consistencyFlags: string[] = [];

  const rows = map.originalValues.length;
  for (let r = 0; r < rows; r++) {
    const origRow = map.originalValues[r] || [];
    const compRow = map.comparisonValues[r] || origRow;
    for (let c = 0; c < origRow.length; c++) {
      const ov = origRow[c];
      const cv = compRow[c] ?? ov;
      if (cv < min) min = cv;
      if (cv > max) max = cv;
      sum += cv;
      total++;
      const d = cv - ov;
      if (Math.abs(d) > 1e-6) {
        changedCells++;
        if (d < deltaMin) deltaMin = d;
        if (d > deltaMax) deltaMax = d;
      }
      if (c > 0 && ov > 0 && Math.abs(cv - (compRow[c - 1] ?? ov)) / Math.max(Math.abs(ov), 1) > 0.35) {
        if (consistencyFlags.length < 4) {
          consistencyFlags.push(`Sharp adjacent gradient near row ${r + 1}, col ${c + 1}`);
        }
      }
    }
  }

  if (total === 0) {
    return {
      min: 0,
      max: 0,
      mean: 0,
      deltaMin: 0,
      deltaMax: 0,
      changedCells: 0,
      totalCells: 0,
      consistencyFlags: ['Map matrix contains no data cells.'],
    };
  }

  if (map.definitionStatus !== 'verified') {
    consistencyFlags.unshift('Definition status is not fully verified against OEM A2L/DAMOS documentation.');
  }
  if (min === max) {
    consistencyFlags.push('Uniform flat map values detected across entire comparison surface.');
  }

  return {
    min: Number(min.toFixed(2)),
    max: Number(max.toFixed(2)),
    mean: Number((sum / total).toFixed(2)),
    deltaMin: Number(deltaMin.toFixed(2)),
    deltaMax: Number(deltaMax.toFixed(2)),
    changedCells,
    totalCells: total,
    consistencyFlags,
  };
}

export function decodeUint16LE(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 1 >= bytes.length) return null;
  return bytes[offset] | (bytes[offset + 1] << 8);
}

export function decodeUint16BE(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 1 >= bytes.length) return null;
  return (bytes[offset] << 8) | bytes[offset + 1];
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback indicator if subtle crypto is unavailable in an insecure context
  return 'sha256-unavailable-non-secure-context';
}

/**
 * Generates a deterministic synthetic sandbox binary containing recognizable ASCII headers
 * so engineers can exercise SHA-256 hashing, hex inspection, entropy, and byte diffing
 * without fabricating an OEM ECU flash dump.
 */
export function buildSyntheticSandboxBinary(variant: 'original' | 'comparison'): ArrayBuffer {
  const size = 65536; // 64 KB deterministic sandbox binary
  const bytes = new Uint8Array(size);
  // Fill unused flash region with erased-style 0xFF padding
  bytes.fill(0xff);

  const header =
    variant === 'original'
      ? 'RAMTI_SYNTHETIC_SANDBOX_ORIG BOSCH EDC17C46 HW:0281016456 SW:1037512345 03L906018'
      : 'RAMTI_SYNTHETIC_SANDBOX_COMP BOSCH EDC17C46 HW:0281016456 SW:1037512345 03L906018';
  for (let i = 0; i < header.length; i++) {
    bytes[0x0020 + i] = header.charCodeAt(i);
  }

  // Write a deterministic 12x12 synthetic calibration block at 0x1000
  for (let r = 0; r < 12; r++) {
    for (let c = 0; c < 12; c++) {
      const base = 1800 + r * 185 + c * 95 + Math.round(Math.sin(r * 0.45) * 160);
      const delta = variant === 'comparison' && r >= 5 && c >= 4 ? Math.round(140 + c * 18) : 0;
      const val = Math.min(65535, Math.max(0, base + delta));
      const idx = 0x1000 + (r * 12 + c) * 2;
      bytes[idx] = val & 0xff;
      bytes[idx + 1] = (val >> 8) & 0xff;
    }
  }

  // Add pseudo-code block with realistic entropy variation at 0x2000..0x3FFF
  let seed = 0x52414d54;
  for (let i = 0x2000; i < 0x4000; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    bytes[i] = (seed >>> 24) & 0xff;
  }

  return bytes.buffer;
}
