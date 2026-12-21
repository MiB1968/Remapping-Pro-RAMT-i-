import assert from 'node:assert/strict';
import test from 'node:test';
import {
  alignHexWindowOffset,
  buildHexDiffWindow,
  buildMetadataExportCsv,
  buildMetadataExportJson,
  filterAndSortWorkbenchRows,
  flattenMapPackRows,
  inspectBytePair,
} from './calibrationWorkbenchHelpers.ts';
import { REFERENCE_TAXONOMY_PACKS } from '../db/mapPackSeed.ts';
import type { MapPackRecord } from '../types/ecu.ts';

const SAMPLE_PACK: MapPackRecord = {
  id: 'pack-test',
  name: 'Test EDC17 Pack',
  ecuFamily: 'EDC17C46',
  sourceKind: 'imported-json',
  sourceFileName: 'edc17_test.json',
  sourceSha256: 'abc123',
  importedAt: '2026-01-01T00:00:00.000Z',
  notes: 'Test pack',
  folders: [
    {
      id: 'fld-boost',
      name: 'Turbo boost pressure',
      entries: [
        {
          id: 'm1',
          name: 'Boost_Target_Main',
          addressHex: '0x18F00',
          dimensions: '16x16',
          dataType: 'uint16LE',
          unit: 'mbar',
          factor: 1,
          offset: 0,
          status: 'imported-verified',
        },
        {
          id: 'm2',
          name: 'Boost_Unverified_Slot',
          status: 'imported-no-address',
        },
      ],
    },
    {
      id: 'fld-empty',
      name: 'Empty Folder',
      entries: [],
    },
  ],
};

test('flattenMapPackRows preserves verified, missing-address, and taxonomy-preview distinctions', () => {
  const rows = flattenMapPackRows(SAMPLE_PACK);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].verificationStatus, 'verified');
  assert.equal(rows[0].addressNumeric, 0x18f00);
  assert.equal(rows[1].verificationStatus, 'missing-address');
  assert.equal(rows[1].addressHex, null);
  assert.equal(rows[2].verificationStatus, 'empty-category');

  const md1Preview = flattenMapPackRows(REFERENCE_TAXONOMY_PACKS[0]);
  assert.equal(md1Preview.length, 20);
  assert.equal(md1Preview[0].verificationStatus, 'taxonomy-preview');
  assert.equal(md1Preview[0].addressHex, null);
});

test('filterAndSortWorkbenchRows filters by verification status and sorts addresses numerically', () => {
  const rows = flattenMapPackRows(SAMPLE_PACK);
  const onlyVerified = filterAndSortWorkbenchRows(rows, {
    searchQuery: '',
    statusFilter: 'verified',
    sortKey: 'address',
    sortDir: 'asc',
  });
  assert.equal(onlyVerified.length, 1);
  assert.equal(onlyVerified[0].name, 'Boost_Target_Main');
});

test('metadata exports explicitly emit NOT PROVIDED without fabricating values', () => {
  const rows = flattenMapPackRows(SAMPLE_PACK).slice(0, 2);
  const jsonText = buildMetadataExportJson(SAMPLE_PACK, rows);
  const parsed = JSON.parse(jsonText);
  assert.equal(parsed.definitions[1].addressHex, 'NOT PROVIDED');
  assert.equal(parsed.definitions[1].unit, 'NOT PROVIDED');

  const csvText = buildMetadataExportCsv(SAMPLE_PACK, rows);
  assert.ok(csvText.includes('Boost_Target_Main,0x18F00'));
  assert.ok(csvText.includes('Boost_Unverified_Slot,NOT PROVIDED'));
});

test('buildHexDiffWindow highlights modified calibration bytes and target address spans', () => {
  const stock = new Uint8Array(64).fill(0xaa);
  const mod = new Uint8Array(64).fill(0xaa);
  mod[0x12] = 0xbb;
  mod[0x13] = 0xcc;

  const aligned = alignHexWindowOffset(0x12, 64, 32);
  assert.equal(aligned, 0x10);

  const windowRows = buildHexDiffWindow({
    origBytes: stock,
    compBytes: mod,
    baseOffset: aligned,
    windowBytes: 32,
    targetStartOffset: 0x10,
    targetLengthBytes: 4,
  });

  assert.equal(windowRows.length, 2);
  assert.equal(windowRows[0].rowOffsetHex, '0x000010');
  assert.equal(windowRows[0].hasDiffInRow, true);
  assert.equal(windowRows[0].hasTargetInRow, true);
  assert.equal(windowRows[0].cells[2].isChanged, true);
  assert.equal(windowRows[0].cells[2].origHex, 'AA');
  assert.equal(windowRows[0].cells[2].compHex, 'BB');
  assert.equal(windowRows[0].cells[2].isTargetSpan, true);
  assert.equal(windowRows[1].hasDiffInRow, false);

  const inspected = inspectBytePair(stock, mod, 0x12);
  assert.ok(inspected);
  assert.equal(inspected.unsignedDelta, 0xbb - 0xaa);
  assert.equal(inspected.origUint16LE, 0xaaaa);
  assert.equal(inspected.compUint16LE, 0xccbb);
});
