import type {
  CalibrationMapDefinition,
  MapPackEntry,
  MapPackRecord,
} from '../types/ecu';
import { decodeUint16LE } from './binaryAnalyzer';
import { parseHexOffset } from './checksumEngine';

export type WorkbenchRowStatus =
  | 'verified'
  | 'missing-address'
  | 'taxonomy-preview'
  | 'empty-category';

export type WorkbenchSortKey =
  | 'name'
  | 'address'
  | 'dimensions'
  | 'dataType'
  | 'unit'
  | 'factor'
  | 'offset'
  | 'status';

export interface WorkbenchTableRow {
  id: string;
  folderId: string;
  folderName: string;
  isPreviewOnly: boolean;
  entry: MapPackEntry | null;
  name: string;
  addressHex: string | null;
  addressNumeric: number | null;
  dimensions: string | null;
  dataType: string | null;
  unit: string | null;
  factor: number | null;
  offset: number | null;
  verificationStatus: WorkbenchRowStatus;
  previewSlotCount?: number;
  description?: string;
}

export interface HexDiffCell {
  offset: number;
  origByte: number | null;
  compByte: number | null;
  origHex: string;
  compHex: string;
  isChanged: boolean;
  isMissingSide: boolean;
  isTargetSpan: boolean;
}

export interface HexDiffRow {
  rowOffset: number;
  rowOffsetHex: string;
  cells: HexDiffCell[];
  origAscii: string;
  compAscii: string;
  hasDiffInRow: boolean;
  hasTargetInRow: boolean;
}

export interface BytePairInspection {
  offset: number;
  offsetHex: string;
  origByte: number | null;
  compByte: number | null;
  origHex: string;
  compHex: string;
  unsignedDelta: number | null;
  signedDelta: number | null;
  origUint16LE: number | null;
  compUint16LE: number | null;
}

export function flattenMapPackRows(
  pack: MapPackRecord,
  selectedFolderId: string | null = null
): WorkbenchTableRow[] {
  const isPreviewPack = pack.sourceKind === 'taxonomy-preview';
  const folders = selectedFolderId
    ? pack.folders.filter((f) => f.id === selectedFolderId)
    : pack.folders;

  const rows: WorkbenchTableRow[] = [];

  for (const folder of folders) {
    if (folder.entries.length === 0) {
      rows.push({
        id: isPreviewPack ? `prev-${folder.id}` : `empty-${folder.id}`,
        folderId: folder.id,
        folderName: folder.name,
        isPreviewOnly: isPreviewPack,
        entry: null,
        name: isPreviewPack
          ? `${folder.name} (${folder.previewCount ?? 0} preview slots)`
          : `${folder.name} (Empty category)`,
        addressHex: null,
        addressNumeric: null,
        dimensions: null,
        dataType: null,
        unit: null,
        factor: null,
        offset: null,
        verificationStatus: isPreviewPack ? 'taxonomy-preview' : 'empty-category',
        previewSlotCount: folder.previewCount ?? 0,
        description: isPreviewPack
          ? 'Reference taxonomy category preview only. Import a licensed A2L, JSON, or CSV map pack to inspect real memory offsets.'
          : 'No map entries were parsed inside this category.',
      });
      continue;
    }

    for (const entry of folder.entries) {
      const addrNum = entry.addressHex ? parseHexOffset(entry.addressHex) : null;
      rows.push({
        id: entry.id,
        folderId: folder.id,
        folderName: folder.name,
        isPreviewOnly: false,
        entry,
        name: entry.name,
        addressHex: entry.addressHex ?? null,
        addressNumeric: addrNum,
        dimensions: entry.dimensions ?? null,
        dataType: entry.dataType ?? null,
        unit: entry.unit ?? null,
        factor: entry.factor !== undefined ? entry.factor : null,
        offset: entry.offset !== undefined ? entry.offset : null,
        verificationStatus:
          entry.status === 'imported-verified' && entry.addressHex
            ? 'verified'
            : 'missing-address',
        description: entry.description,
      });
    }
  }

  return rows;
}

export function filterAndSortWorkbenchRows(
  rows: WorkbenchTableRow[],
  options: {
    searchQuery: string;
    statusFilter: 'all' | WorkbenchRowStatus;
    sortKey: WorkbenchSortKey;
    sortDir: 'asc' | 'desc';
  }
): WorkbenchTableRow[] {
  const q = options.searchQuery.trim().toLowerCase();

  const filtered = rows.filter((row) => {
    if (options.statusFilter !== 'all' && row.verificationStatus !== options.statusFilter) {
      return false;
    }
    if (!q) return true;
    return (
      row.name.toLowerCase().includes(q) ||
      row.folderName.toLowerCase().includes(q) ||
      (row.addressHex && row.addressHex.toLowerCase().includes(q)) ||
      (row.unit && row.unit.toLowerCase().includes(q)) ||
      (row.dataType && row.dataType.toLowerCase().includes(q)) ||
      (row.description && row.description.toLowerCase().includes(q))
    );
  });

  const factor = options.sortDir === 'asc' ? 1 : -1;
  const compareStrings = (a: string | null, b: string | null): number => {
    if (!a && !b) return 0;
    if (!a) return 1;
    if (!b) return -1;
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }) * factor;
  };
  const compareNumbers = (a: number | null, b: number | null): number => {
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return (a - b) * factor;
  };

  return [...filtered].sort((a, b) => {
    switch (options.sortKey) {
      case 'name':
        return compareStrings(a.name, b.name);
      case 'address':
        return compareNumbers(a.addressNumeric, b.addressNumeric);
      case 'dimensions':
        return compareStrings(a.dimensions, b.dimensions);
      case 'dataType':
        return compareStrings(a.dataType, b.dataType);
      case 'unit':
        return compareStrings(a.unit, b.unit);
      case 'factor':
        return compareNumbers(a.factor, b.factor);
      case 'offset':
        return compareNumbers(a.offset, b.offset);
      case 'status':
        return compareStrings(a.verificationStatus, b.verificationStatus);
      default:
        return 0;
    }
  });
}

function escapeCsvField(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function buildMetadataExportJson(
  pack: MapPackRecord,
  rows: WorkbenchTableRow[]
): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      packId: pack.id,
      packName: pack.name,
      ecuFamily: pack.ecuFamily,
      sourceKind: pack.sourceKind,
      sourceFileName: pack.sourceFileName ?? null,
      sourceSha256: pack.sourceSha256 ?? null,
      notice:
        pack.sourceKind === 'taxonomy-preview'
          ? 'Reference taxonomy preview only — addresses are NOT PROVIDED.'
          : 'Imported map metadata; verify exact software ID match before ECU editing.',
      definitions: rows.map((r) => ({
        category: r.folderName,
        name: r.name,
        addressHex: r.addressHex ?? 'NOT PROVIDED',
        dimensions: r.dimensions ?? 'NOT PROVIDED',
        dataType: r.dataType ?? 'NOT PROVIDED',
        unit: r.unit ?? 'NOT PROVIDED',
        factor: r.factor ?? 'NOT PROVIDED',
        offset: r.offset ?? 'NOT PROVIDED',
        verificationStatus: r.verificationStatus,
        description: r.description ?? 'NOT PROVIDED',
      })),
    },
    null,
    2
  );
}

export function buildMetadataExportCsv(
  pack: MapPackRecord,
  rows: WorkbenchTableRow[]
): string {
  const header = [
    'ecuFamily',
    'packName',
    'sourceKind',
    'category',
    'mapName',
    'addressHex',
    'dimensions',
    'dataType',
    'unit',
    'factor',
    'offset',
    'verificationStatus',
    'description',
  ].join(',');

  const lines = rows.map((r) =>
    [
      pack.ecuFamily,
      pack.name,
      pack.sourceKind,
      r.folderName,
      r.name,
      r.addressHex ?? 'NOT PROVIDED',
      r.dimensions ?? 'NOT PROVIDED',
      r.dataType ?? 'NOT PROVIDED',
      r.unit ?? 'NOT PROVIDED',
      r.factor !== null ? String(r.factor) : 'NOT PROVIDED',
      r.offset !== null ? String(r.offset) : 'NOT PROVIDED',
      r.verificationStatus,
      r.description ?? 'NOT PROVIDED',
    ]
      .map(escapeCsvField)
      .join(',')
  );

  return [header, ...lines].join('\n');
}

export function formatOffsetHex(offset: number, width = 6): string {
  const safe = Math.max(0, Math.floor(offset));
  return `0x${safe.toString(16).toUpperCase().padStart(width, '0')}`;
}

export function alignHexWindowOffset(
  requestedOffset: number,
  maxBytes: number,
  windowBytes = 256
): number {
  if (!Number.isFinite(requestedOffset) || maxBytes <= 0) return 0;
  const maxStart = Math.max(0, Math.floor((maxBytes - 1) / 16) * 16 - Math.max(0, windowBytes - 16));
  const aligned = Math.floor(Math.max(0, requestedOffset) / 16) * 16;
  return Math.min(aligned, maxStart);
}

export function buildHexDiffWindow(params: {
  origBytes: Uint8Array | null;
  compBytes: Uint8Array | null;
  baseOffset: number;
  windowBytes?: number;
  targetStartOffset?: number | null;
  targetLengthBytes?: number;
}): HexDiffRow[] {
  const {
    origBytes,
    compBytes,
    baseOffset,
    windowBytes = 256,
    targetStartOffset = null,
    targetLengthBytes = 16,
  } = params;

  const maxLen = Math.max(origBytes?.length ?? 0, compBytes?.length ?? 0);
  if (maxLen === 0) return [];

  const start = Math.max(0, Math.floor(baseOffset / 16) * 16);
  const endLimit = Math.min(maxLen, start + windowBytes);
  const rows: HexDiffRow[] = [];

  for (let rowOffset = start; rowOffset < endLimit; rowOffset += 16) {
    const cells: HexDiffCell[] = [];
    let origAscii = '';
    let compAscii = '';
    let hasDiffInRow = false;
    let hasTargetInRow = false;

    for (let col = 0; col < 16; col++) {
      const byteOffset = rowOffset + col;
      const origByte = origBytes && byteOffset < origBytes.length ? origBytes[byteOffset] : null;
      const compByte = compBytes && byteOffset < compBytes.length ? compBytes[byteOffset] : null;
      const inRange = byteOffset < maxLen;

      if (!inRange) {
        cells.push({
          offset: byteOffset,
          origByte: null,
          compByte: null,
          origHex: '  ',
          compHex: '  ',
          isChanged: false,
          isMissingSide: false,
          isTargetSpan: false,
        });
        continue;
      }

      const isMissingSide = (origByte === null) !== (compByte === null);
      const isChanged =
        origByte !== null && compByte !== null ? origByte !== compByte : isMissingSide;
      const isTargetSpan =
        targetStartOffset !== null &&
        targetStartOffset >= 0 &&
        byteOffset >= targetStartOffset &&
        byteOffset < targetStartOffset + Math.max(1, targetLengthBytes);

      if (isChanged) hasDiffInRow = true;
      if (isTargetSpan) hasTargetInRow = true;

      origAscii +=
        origByte === null
          ? ' '
          : origByte >= 32 && origByte <= 126
          ? String.fromCharCode(origByte)
          : '.';
      compAscii +=
        compByte === null
          ? ' '
          : compByte >= 32 && compByte <= 126
          ? String.fromCharCode(compByte)
          : '.';

      cells.push({
        offset: byteOffset,
        origByte,
        compByte,
        origHex: origByte === null ? '--' : origByte.toString(16).toUpperCase().padStart(2, '0'),
        compHex: compByte === null ? '--' : compByte.toString(16).toUpperCase().padStart(2, '0'),
        isChanged,
        isMissingSide,
        isTargetSpan,
      });
    }

    rows.push({
      rowOffset,
      rowOffsetHex: formatOffsetHex(rowOffset, 6),
      cells,
      origAscii,
      compAscii,
      hasDiffInRow,
      hasTargetInRow,
    });
  }

  return rows;
}

export function inspectBytePair(
  origBytes: Uint8Array | null,
  compBytes: Uint8Array | null,
  offset: number
): BytePairInspection | null {
  if (offset < 0) return null;
  const origByte = origBytes && offset < origBytes.length ? origBytes[offset] : null;
  const compByte = compBytes && offset < compBytes.length ? compBytes[offset] : null;
  if (origByte === null && compByte === null) return null;

  const unsignedDelta =
    origByte !== null && compByte !== null ? compByte - origByte : null;
  const origSigned = origByte !== null ? (origByte > 127 ? origByte - 256 : origByte) : null;
  const compSigned = compByte !== null ? (compByte > 127 ? compByte - 256 : compByte) : null;
  const signedDelta =
    origSigned !== null && compSigned !== null ? compSigned - origSigned : null;

  return {
    offset,
    offsetHex: formatOffsetHex(offset, 6),
    origByte,
    compByte,
    origHex: origByte !== null ? `0x${origByte.toString(16).toUpperCase().padStart(2, '0')}` : 'N/A',
    compHex: compByte !== null ? `0x${compByte.toString(16).toUpperCase().padStart(2, '0')}` : 'N/A',
    unsignedDelta,
    signedDelta,
    origUint16LE: origBytes ? decodeUint16LE(origBytes, offset) : null,
    compUint16LE: compBytes ? decodeUint16LE(compBytes, offset) : null,
  };
}

export function matchCalibrationDataset(
  entryName: string | null,
  folderName: string | null,
  maps: CalibrationMapDefinition[]
): CalibrationMapDefinition | null {
  if (maps.length === 0) return null;
  const needle = `${entryName || ''} ${folderName || ''}`.toLowerCase();
  if (!needle.trim()) return null;

  if (/boost|turbo|n75|vgt/.test(needle)) {
    return maps.find((m) => m.category === 'Boost') || null;
  }
  if (/rail|pressure/.test(needle)) {
    return maps.find((m) => m.category === 'Rail Pressure') || null;
  }
  if (/ignition|spark|timing/.test(needle)) {
    return maps.find((m) => m.category === 'Ignition') || null;
  }
  if (/lambda|fuel|afr/.test(needle)) {
    return maps.find((m) => m.category === 'Lambda' || m.category === 'Fuel') || null;
  }
  if (/torque|driver wish|limiter/.test(needle)) {
    return maps.find((m) => m.category === 'Torque') || null;
  }
  return null;
}
