import type { ChecksumAlgorithm, ChecksumModuleSpec } from '../types/ecu';

export const CHECKSUM_MODULES: ChecksumModuleSpec[] = [
  {
    id: 'generic-integrity',
    label: 'Generic File Integrity (SHA-256 / CRC32)',
    vendor: 'RAMTi Standard',
    kind: 'standard-client',
    supportedAlgorithms: ['crc32'],
    notes: 'Runs deterministic IEEE 802.3 CRC32 and WebCrypto SHA-256 over the full binary without modifying bytes.',
  },
  {
    id: 'custom-block-sum',
    label: 'Custom Block Sum (User Hex Range)',
    vendor: 'RAMTi Standard',
    kind: 'standard-client',
    supportedAlgorithms: ['crc32', 'sum8', 'sum16le', 'sum16be', 'sum32le', 'sum32be'],
    notes: 'Computes or updates a raw additive or CRC32 checksum inside a cloned buffer for an explicit user-defined hex range.',
  },
  {
    id: 'bosch-med17-edc17',
    label: 'Bosch MED17 / EDC17 / MEVD17',
    vendor: 'Bosch',
    kind: 'proprietary-gated',
    supportedAlgorithms: ['crc32'],
    notes: 'TriCore TC17xx flashes use multi-block CRCs plus RSA/TPROT digital signatures. Automated correction requires a validated external checksum tool or licensed OEM plugin.',
  },
  {
    id: 'bosch-md1-mg1',
    label: 'Bosch MD1 / MG1',
    vendor: 'Bosch',
    kind: 'proprietary-gated',
    supportedAlgorithms: ['crc32'],
    notes: 'AURIX TC29x/SPC5777 controllers enforce hardware-rooted cryptographic signatures and security gateways. Client-side signature rewriting is blocked for ECU safety.',
  },
  {
    id: 'delphi-dcm',
    label: 'Delphi DCM',
    vendor: 'Delphi',
    kind: 'proprietary-gated',
    supportedAlgorithms: ['crc32'],
    notes: 'Delphi DCM3.x/6.x/7.x families use ECU-specific segment CRCs and RSA blocks depending on SW build. Use a validated programmer/plugin for write-ready files.',
  },
  {
    id: 'siemens-sid',
    label: 'Siemens SID',
    vendor: 'Siemens / Continental',
    kind: 'proprietary-gated',
    supportedAlgorithms: ['crc32'],
    notes: 'SID20x/80x/30x controllers use proprietary block CRC tables and boot verification checks. Unverified client-side correction is safely blocked.',
  },
];

export function formatFileSizeWithBytes(bytes: number): string {
  const safeBytes = Math.max(0, Math.floor(bytes));
  const mib = safeBytes / (1024 * 1024);
  if (mib >= 1) {
    return `${mib.toFixed(2)} MiB - ${safeBytes} bytes`;
  }
  const kib = safeBytes / 1024;
  return `${kib.toFixed(2)} KiB - ${safeBytes} bytes`;
}

export function parseHexOffset(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  if (!/^(0x)?[0-9a-fA-F]+$/.test(cleaned)) return null;
  const normalized = cleaned.toLowerCase().startsWith('0x') ? cleaned.slice(2) : cleaned;
  const value = Number.parseInt(normalized, 16);
  if (!Number.isSafeInteger(value) || value < 0) return null;
  return value;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/**
 * Standard IEEE 802.3 CRC32 (matches "123456789" -> 0xCBF43926).
 */
export function computeCrc32(bytes: Uint8Array, startOffset = 0, endOffset = bytes.length): number {
  const start = Math.max(0, Math.min(startOffset, bytes.length));
  const end = Math.max(start, Math.min(endOffset, bytes.length));
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function formatHexValue(value: number, algorithm: ChecksumAlgorithm): string {
  const width = algorithm === 'sum8' ? 2 : algorithm === 'sum16le' || algorithm === 'sum16be' ? 4 : 8;
  return `0x${(value >>> 0).toString(16).toUpperCase().padStart(width, '0')}`;
}

export function computeBlockChecksum(
  bytes: Uint8Array,
  startOffset: number,
  endOffset: number,
  algorithm: ChecksumAlgorithm
): number {
  if (startOffset < 0 || endOffset > bytes.length || startOffset >= endOffset) {
    throw new Error(
      `Invalid byte range [0x${startOffset.toString(16).toUpperCase()}..0x${endOffset.toString(16).toUpperCase()}) for file size ${bytes.length} bytes.`
    );
  }

  if (algorithm === 'crc32') {
    return computeCrc32(bytes, startOffset, endOffset);
  }

  let sum = 0;
  for (let i = startOffset; i < endOffset; i++) {
    sum = (sum + bytes[i]) >>> 0;
  }

  if (algorithm === 'sum8') return sum & 0xff;
  if (algorithm === 'sum16le' || algorithm === 'sum16be') return sum & 0xffff;
  return sum >>> 0;
}

export function readStoredChecksum(
  bytes: Uint8Array,
  targetOffset: number,
  algorithm: ChecksumAlgorithm
): number {
  const size = algorithm === 'sum8' ? 1 : algorithm === 'sum16le' || algorithm === 'sum16be' ? 2 : 4;
  if (targetOffset < 0 || targetOffset + size > bytes.length) {
    throw new Error(`Target offset 0x${targetOffset.toString(16).toUpperCase()} is outside file bounds.`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  switch (algorithm) {
    case 'sum8':
      return view.getUint8(targetOffset);
    case 'sum16le':
      return view.getUint16(targetOffset, true);
    case 'sum16be':
      return view.getUint16(targetOffset, false);
    case 'sum32le':
    case 'crc32':
      return view.getUint32(targetOffset, true);
    case 'sum32be':
      return view.getUint32(targetOffset, false);
  }
}

export function writeBlockChecksumToClone(params: {
  sourceBytes: Uint8Array;
  startOffset: number;
  endOffset: number;
  targetOffset: number;
  algorithm: ChecksumAlgorithm;
}): {
  clonedBytes: Uint8Array;
  previousHex: string;
  updatedHex: string;
} {
  const { sourceBytes, startOffset, endOffset, targetOffset, algorithm } = params;
  const fieldSize = algorithm === 'sum8' ? 1 : algorithm === 'sum16le' || algorithm === 'sum16be' ? 2 : 4;

  if (targetOffset < 0 || targetOffset + fieldSize > sourceBytes.length) {
    throw new Error(`Target checksum offset exceeds file bounds (${sourceBytes.length} bytes).`);
  }
  if (targetOffset + fieldSize > startOffset && targetOffset < endOffset) {
    throw new Error(
      'Target checksum offset overlaps the summed data range. Place the checksum field outside [start..end).'
    );
  }

  const computed = computeBlockChecksum(sourceBytes, startOffset, endOffset, algorithm);
  const previous = readStoredChecksum(sourceBytes, targetOffset, algorithm);

  const clonedBytes = new Uint8Array(sourceBytes);
  const view = new DataView(clonedBytes.buffer, clonedBytes.byteOffset, clonedBytes.byteLength);
  switch (algorithm) {
    case 'sum8':
      view.setUint8(targetOffset, computed & 0xff);
      break;
    case 'sum16le':
      view.setUint16(targetOffset, computed & 0xffff, true);
      break;
    case 'sum16be':
      view.setUint16(targetOffset, computed & 0xffff, false);
      break;
    case 'sum32le':
    case 'crc32':
      view.setUint32(targetOffset, computed >>> 0, true);
      break;
    case 'sum32be':
      view.setUint32(targetOffset, computed >>> 0, false);
      break;
  }

  return {
    clonedBytes,
    previousHex: formatHexValue(previous, algorithm),
    updatedHex: formatHexValue(computed, algorithm),
  };
}

export function evaluateChecksumActionGuard(
  moduleSpec: ChecksumModuleSpec,
  action: 'verify' | 'correct' | 'save'
): { allowed: boolean; reason?: string } {
  if (action === 'verify') {
    return { allowed: true };
  }
  if (moduleSpec.kind === 'proprietary-gated') {
    return {
      allowed: false,
      reason: `${moduleSpec.label} requires a validated external checksum plugin or licensed OEM tool to safely recompute digital signatures (RSA/TPROT/CMAC). Client-side modification is blocked.`,
    };
  }
  if (moduleSpec.id === 'generic-integrity' && action === 'correct') {
    return {
      allowed: false,
      reason: 'Generic File Integrity mode is read-only. Switch to "Custom Block Sum" to write a checksum into a cloned buffer.',
    };
  }
  return { allowed: true };
}
