import type { MapPackEntry, MapPackFolder, MapPackRecord } from '../types/ecu';

export interface MapPackParseResult {
  pack: MapPackRecord;
  warnings: string[];
  skippedCount: number;
}

export interface MapPackTotals {
  folderCount: number;
  entryCount: number;
  previewCount: number;
  displayCount: number;
  isPreviewOnly: boolean;
}

/**
 * Computes exact dynamic totals from a MapPackRecord without relying on stale hardcoded numbers.
 */
export function computeMapPackTotals(pack: MapPackRecord | null): MapPackTotals {
  if (!pack) {
    return { folderCount: 0, entryCount: 0, previewCount: 0, displayCount: 0, isPreviewOnly: true };
  }
  const entryCount = pack.folders.reduce((sum, f) => sum + f.entries.length, 0);
  const previewCount = pack.folders.reduce((sum, f) => sum + (f.previewCount ?? f.entries.length), 0);
  const isPreviewOnly = pack.sourceKind === 'taxonomy-preview';
  return {
    folderCount: pack.folders.length,
    entryCount,
    previewCount,
    displayCount: isPreviewOnly ? previewCount : entryCount,
    isPreviewOnly,
  };
}

/**
 * Case-insensitive filter across folder names, entry names, hex addresses, and descriptions.
 */
export function filterMapPackFolders(
  folders: MapPackFolder[],
  rawQuery: string
): { folders: MapPackFolder[]; matchedCount: number; isFiltering: boolean } {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    const total = folders.reduce((sum, f) => sum + (f.entries.length || f.previewCount || 0), 0);
    return { folders, matchedCount: total, isFiltering: false };
  }

  const filtered: MapPackFolder[] = [];
  let matchedCount = 0;

  for (const folder of folders) {
    const folderMatches = folder.name.toLowerCase().includes(query);
    if (folder.entries.length === 0) {
      if (folderMatches) {
        filtered.push(folder);
        matchedCount += folder.previewCount ?? 0;
      }
      continue;
    }

    const matchingEntries = folderMatches
      ? folder.entries
      : folder.entries.filter(
          (entry) =>
            entry.name.toLowerCase().includes(query) ||
            (entry.addressHex && entry.addressHex.toLowerCase().includes(query)) ||
            (entry.unit && entry.unit.toLowerCase().includes(query)) ||
            (entry.description && entry.description.toLowerCase().includes(query))
        );

    if (matchingEntries.length > 0) {
      filtered.push({ ...folder, entries: matchingEntries });
      matchedCount += matchingEntries.length;
    }
  }

  return { folders: filtered, matchedCount, isFiltering: true };
}

function normalizeAddressHex(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^0x[0-9a-fA-F]+$/.test(trimmed)) return `0x${trimmed.slice(2).toUpperCase()}`;
  if (/^[0-9a-fA-F]{4,10}$/.test(trimmed)) return `0x${trimmed.toUpperCase()}`;
  return undefined;
}

function slugId(prefix: string, name: string, index: number): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  return `${prefix}-${clean || 'item'}-${index}`;
}

function groupEntriesIntoFolders(
  rawEntries: Array<{ folder: string; entry: Omit<MapPackEntry, 'id'> }>
): MapPackFolder[] {
  const bucket = new Map<string, MapPackEntry[]>();
  rawEntries.forEach(({ folder, entry }, idx) => {
    const folderName = folder.trim() || 'Uncategorized';
    const list = bucket.get(folderName) ?? [];
    list.push({
      ...entry,
      id: slugId('map', entry.name, idx),
    });
    bucket.set(folderName, list);
  });

  const folders: MapPackFolder[] = [];
  let fIdx = 0;
  for (const [name, entries] of bucket.entries()) {
    folders.push({
      id: slugId('fld', name, fIdx++),
      name,
      entries,
    });
  }
  return folders;
}

/**
 * Parses a single RFC-4180 CSV line supporting quoted commas and escaped quotes.
 */
function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

/**
 * Parses CSV map pack definition sheets into structured folders.
 * Requires at least a `name` column. Does not invent missing addresses or units.
 */
export function parseCsvMapPack(
  content: string,
  meta: { fileName: string; ecuFamily: string; sha256?: string }
): MapPackParseResult {
  const lines = content
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    throw new Error('CSV file must include a header row and at least one map definition row.');
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const findIdx = (...candidates: string[]) =>
    headers.findIndex((h) => candidates.includes(h));

  const nameIdx = findIdx('name', 'mapname', 'label', 'identifier');
  if (nameIdx === -1) {
    throw new Error('CSV header is missing a required "name" column.');
  }

  const folderIdx = findIdx('folder', 'category', 'group', 'function');
  const addrIdx = findIdx('address', 'addresshex', 'offset', 'hexoffset', 'startaddress');
  const dimIdx = findIdx('dimensions', 'dimension', 'size', 'shape');
  const typeIdx = findIdx('datatype', 'type', 'format');
  const unitIdx = findIdx('unit', 'units', 'zunit');
  const factorIdx = findIdx('factor', 'scale');
  const offsetValIdx = findIdx('offsetvalue', 'bias', 'shift');
  const descIdx = findIdx('description', 'notes', 'comment');

  const rawEntries: Array<{ folder: string; entry: Omit<MapPackEntry, 'id'> }> = [];
  const warnings: string[] = [];
  let skippedCount = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const name = cols[nameIdx]?.trim();
    if (!name) {
      skippedCount++;
      warnings.push(`Row ${i + 1}: missing map name (skipped).`);
      continue;
    }

    const rawAddr = addrIdx >= 0 ? cols[addrIdx] : undefined;
    const addressHex = normalizeAddressHex(rawAddr);
    if (rawAddr && rawAddr.trim() && !addressHex) {
      warnings.push(`Row ${i + 1} (${name}): invalid hex address "${rawAddr}" omitted.`);
    }

    const factorNum =
      factorIdx >= 0 && cols[factorIdx] !== '' ? Number(cols[factorIdx]) : undefined;
    const offsetNum =
      offsetValIdx >= 0 && cols[offsetValIdx] !== '' ? Number(cols[offsetValIdx]) : undefined;

    rawEntries.push({
      folder: (folderIdx >= 0 ? cols[folderIdx] : '') || 'Imported CSV Maps',
      entry: {
        name,
        addressHex,
        dimensions: dimIdx >= 0 && cols[dimIdx] ? cols[dimIdx] : undefined,
        dataType: typeIdx >= 0 && cols[typeIdx] ? cols[typeIdx] : undefined,
        unit: unitIdx >= 0 && cols[unitIdx] ? cols[unitIdx] : undefined,
        factor: factorNum !== undefined && Number.isFinite(factorNum) ? factorNum : undefined,
        offset: offsetNum !== undefined && Number.isFinite(offsetNum) ? offsetNum : undefined,
        description: descIdx >= 0 && cols[descIdx] ? cols[descIdx] : undefined,
        status: addressHex ? 'imported-verified' : 'imported-no-address',
      },
    });
  }

  if (rawEntries.length === 0) {
    throw new Error('No valid map rows were found in the CSV file.');
  }

  return {
    pack: {
      id: `pack-csv-${Date.now()}`,
      name: meta.fileName.replace(/\.[^.]+$/, ''),
      ecuFamily: meta.ecuFamily,
      sourceKind: 'imported-csv',
      sourceFileName: meta.fileName,
      sourceSha256: meta.sha256,
      importedAt: new Date().toISOString(),
      folders: groupEntriesIntoFolders(rawEntries),
      notes: `Imported from CSV (${rawEntries.length} definitions parsed). Verify software ID match before calibration.`,
    },
    warnings,
    skippedCount,
  };
}

/**
 * Parses structured JSON map packs supporting either `{ folders: [...] }` or flat `{ maps: [...] }`.
 */
export function parseJsonMapPack(
  content: string,
  meta: { fileName: string; ecuFamily: string; sha256?: string }
): MapPackParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error('JSON file could not be parsed. Verify valid JSON syntax.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('JSON root must be an object containing "folders" or "maps".');
  }

  const root = parsed as Record<string, unknown>;
  const warnings: string[] = [];
  let skippedCount = 0;
  const rawEntries: Array<{ folder: string; entry: Omit<MapPackEntry, 'id'> }> = [];

  const pushEntry = (folderName: string, item: unknown, label: string) => {
    if (!item || typeof item !== 'object') {
      skippedCount++;
      warnings.push(`${label}: entry is not an object (skipped).`);
      return;
    }
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!name) {
      skippedCount++;
      warnings.push(`${label}: missing string "name" (skipped).`);
      return;
    }
    const addressHex = normalizeAddressHex(
      typeof obj.addressHex === 'string'
        ? obj.addressHex
        : typeof obj.address === 'string'
        ? obj.address
        : typeof obj.offsetHex === 'string'
        ? obj.offsetHex
        : undefined
    );
    rawEntries.push({
      folder: folderName,
      entry: {
        name,
        addressHex,
        dimensions: typeof obj.dimensions === 'string' ? obj.dimensions : undefined,
        dataType: typeof obj.dataType === 'string' ? obj.dataType : undefined,
        unit: typeof obj.unit === 'string' ? obj.unit : undefined,
        factor: typeof obj.factor === 'number' && Number.isFinite(obj.factor) ? obj.factor : undefined,
        offset: typeof obj.offset === 'number' && Number.isFinite(obj.offset) ? obj.offset : undefined,
        description:
          typeof obj.description === 'string'
            ? obj.description
            : typeof obj.notes === 'string'
            ? obj.notes
            : undefined,
        status: addressHex ? 'imported-verified' : 'imported-no-address',
      },
    });
  };

  if (Array.isArray(root.folders)) {
    root.folders.forEach((folderObj, fi) => {
      if (!folderObj || typeof folderObj !== 'object') {
        skippedCount++;
        warnings.push(`folders[${fi}]: invalid folder object (skipped).`);
        return;
      }
      const f = folderObj as Record<string, unknown>;
      const fName = typeof f.name === 'string' && f.name.trim() ? f.name.trim() : `Folder ${fi + 1}`;
      const list = Array.isArray(f.entries) ? f.entries : Array.isArray(f.maps) ? f.maps : [];
      list.forEach((item, ei) => pushEntry(fName, item, `folders[${fi}].entries[${ei}]`));
    });
  } else if (Array.isArray(root.maps)) {
    root.maps.forEach((item, idx) => {
      const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const fName =
        typeof obj.folder === 'string'
          ? obj.folder
          : typeof obj.category === 'string'
          ? obj.category
          : 'Imported JSON Maps';
      pushEntry(fName, item, `maps[${idx}]`);
    });
  } else {
    throw new Error('JSON must define either a "folders" array or a "maps" array.');
  }

  if (rawEntries.length === 0) {
    throw new Error('No valid map entries were found in the JSON file.');
  }

  const packName =
    typeof root.name === 'string' && root.name.trim()
      ? root.name.trim()
      : meta.fileName.replace(/\.[^.]+$/, '');
  const family =
    typeof root.ecuFamily === 'string' && root.ecuFamily.trim()
      ? root.ecuFamily.trim()
      : meta.ecuFamily;

  return {
    pack: {
      id: `pack-json-${Date.now()}`,
      name: packName,
      ecuFamily: family,
      sourceKind: 'imported-json',
      sourceFileName: meta.fileName,
      sourceSha256: meta.sha256,
      importedAt: new Date().toISOString(),
      folders: groupEntriesIntoFolders(rawEntries),
      notes: `Imported from JSON (${rawEntries.length} definitions parsed). Confirm exact SW version match.`,
    },
    warnings,
    skippedCount,
  };
}

/**
 * Lightweight ASAP2 A2L parser extracting `/begin FUNCTION` group mappings and `/begin CHARACTERISTIC` blocks.
 * Only reports fields explicitly present in the A2L text.
 */
export function parseA2lMapPack(
  content: string,
  meta: { fileName: string; ecuFamily: string; sha256?: string }
): MapPackParseResult {
  const warnings: string[] = [];
  let skippedCount = 0;

  // Map characteristic identifier -> FUNCTION group name
  const charToFunction = new Map<string, string>();
  const funcRegex = /\/begin\s+FUNCTION\s+(\S+)\s+"([^"]*)"([\s\S]*?)\/end\s+FUNCTION/gi;
  let funcMatch: RegExpExecArray | null;
  while ((funcMatch = funcRegex.exec(content)) !== null) {
    const fnName = funcMatch[2].trim() || funcMatch[1].trim();
    const body = funcMatch[3];
    const defCharRegex = /\/begin\s+DEF_CHARACTERISTIC([\s\S]*?)\/end\s+DEF_CHARACTERISTIC/gi;
    let dcMatch: RegExpExecArray | null;
    while ((dcMatch = defCharRegex.exec(body)) !== null) {
      const tokens = dcMatch[1]
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length > 0 && !t.startsWith('/*'));
      tokens.forEach((tok) => {
        if (!charToFunction.has(tok)) {
          charToFunction.set(tok, fnName);
        }
      });
    }
  }

  const rawEntries: Array<{ folder: string; entry: Omit<MapPackEntry, 'id'> }> = [];
  const charRegex = /\/begin\s+CHARACTERISTIC\s+(\S+)\s+"([^"]*)"\s+(\S+)\s+(0x[0-9a-fA-F]+|\d+)/gi;
  let cMatch: RegExpExecArray | null;

  while ((cMatch = charRegex.exec(content)) !== null) {
    const identifier = cMatch[1]?.trim();
    const longDesc = cMatch[2]?.trim();
    const charType = cMatch[3]?.trim();
    const rawAddr = cMatch[4]?.trim();

    if (!identifier) {
      skippedCount++;
      warnings.push('Skipped CHARACTERISTIC block with empty identifier.');
      continue;
    }

    let addressHex: string | undefined;
    if (/^0x[0-9a-fA-F]+$/i.test(rawAddr)) {
      addressHex = `0x${rawAddr.slice(2).toUpperCase()}`;
    } else if (/^\d+$/.test(rawAddr)) {
      addressHex = `0x${Number(rawAddr).toString(16).toUpperCase()}`;
    }

    const folder = charToFunction.get(identifier) || `ASAP2 ${charType || 'Characteristics'}`;
    rawEntries.push({
      folder,
      entry: {
        name: identifier,
        addressHex,
        dataType: charType || undefined,
        description: longDesc || undefined,
        status: addressHex ? 'imported-verified' : 'imported-no-address',
      },
    });
  }

  if (rawEntries.length === 0) {
    throw new Error('No ASAP2 /begin CHARACTERISTIC blocks were found in this A2L file.');
  }

  return {
    pack: {
      id: `pack-a2l-${Date.now()}`,
      name: meta.fileName.replace(/\.[^.]+$/, ''),
      ecuFamily: meta.ecuFamily,
      sourceKind: 'imported-a2l',
      sourceFileName: meta.fileName,
      sourceSha256: meta.sha256,
      importedAt: new Date().toISOString(),
      folders: groupEntriesIntoFolders(rawEntries),
      notes: `Parsed ${rawEntries.length} ASAP2 CHARACTERISTIC entries from A2L. Axis & scaling details should be verified in a full ASAP2 editor.`,
    },
    warnings,
    skippedCount,
  };
}

/**
 * Dispatches file content to the appropriate parser based on file extension.
 */
export function parseMapPackFile(
  fileName: string,
  content: string,
  ecuFamily: string,
  sha256?: string
): MapPackParseResult {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.a2l')) {
    return parseA2lMapPack(content, { fileName, ecuFamily, sha256 });
  }
  if (lower.endsWith('.json')) {
    return parseJsonMapPack(content, { fileName, ecuFamily, sha256 });
  }
  if (lower.endsWith('.csv')) {
    return parseCsvMapPack(content, { fileName, ecuFamily, sha256 });
  }
  throw new Error('Unsupported map pack format. Please upload an .a2l, .json, or .csv file.');
}

export function buildSampleJsonTemplate(ecuFamily: string): string {
  return JSON.stringify(
    {
      name: `${ecuFamily} User Map Pack Template`,
      ecuFamily,
      folders: [
        {
          name: 'Rail pressure',
          entries: [
            {
              name: 'EXAMPLE_Replace_With_Verified_Map_Name',
              addressHex: '0x000000',
              dimensions: '16x16',
              dataType: 'uint16LE',
              unit: 'bar',
              factor: 0.1,
              offset: 0,
              description: 'Replace with verified OEM definition values only.',
            },
          ],
        },
      ],
    },
    null,
    2
  );
}

export function buildSampleCsvTemplate(): string {
  return [
    'folder,name,address,dimensions,dataType,unit,factor,offsetValue,description',
    'Turbo boost pressure,EXAMPLE_Replace_With_Verified_Map,0x000000,16x16,uint16LE,mbar,1,0,Replace with traceable OEM definition',
  ].join('\n');
}
