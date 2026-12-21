import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeMapPackTotals,
  filterMapPackFolders,
  parseA2lMapPack,
  parseCsvMapPack,
  parseJsonMapPack,
} from './mapPackParser.ts';
import { REFERENCE_TAXONOMY_PACKS } from '../db/mapPackSeed.ts';

test('MD1CP004 reference taxonomy sums dynamically to 406 across 20 folders', () => {
  const md1 = REFERENCE_TAXONOMY_PACKS.find((p) => p.ecuFamily === 'MD1CP004');
  assert.ok(md1, 'MD1CP004 taxonomy pack should exist');
  const totals = computeMapPackTotals(md1);
  assert.equal(totals.folderCount, 20);
  assert.equal(totals.entryCount, 0);
  assert.equal(totals.previewCount, 406);
  assert.equal(totals.displayCount, 406);
  assert.equal(totals.isPreviewOnly, true);
});

test('parseCsvMapPack parses quoted values and skips rows without names', () => {
  const csv = [
    'folder,name,address,dimensions,dataType,unit,factor,offsetValue,description',
    'Rail pressure,"Rail Target, Main",0x12AB0,16x16,uint16LE,bar,0.1,0,"Main rail target"',
    'Boost,,0x12BC0,8x8,uint16LE,mbar,1,0,"Missing name row"',
    'Boost,Target Boost,not_hex,12x12,uint16LE,mbar,1,0,"Invalid address"',
  ].join('\n');

  const result = parseCsvMapPack(csv, { fileName: 'test.csv', ecuFamily: 'MD1CP004' });
  assert.equal(result.pack.folders.length, 2);
  assert.equal(result.skippedCount, 1);
  assert.ok(result.warnings.length >= 2);
  const rail = result.pack.folders[0].entries[0];
  assert.equal(rail.name, 'Rail Target, Main');
  assert.equal(rail.addressHex, '0x12AB0');
  assert.equal(rail.factor, 0.1);
  assert.equal(rail.status, 'imported-verified');

  const boost = result.pack.folders[1].entries[0];
  assert.equal(boost.addressHex, undefined);
  assert.equal(boost.status, 'imported-no-address');
});

test('parseJsonMapPack supports nested folders schema and computes exact counts', () => {
  const json = JSON.stringify({
    name: 'Bench Pack',
    ecuFamily: 'EDC17C46',
    folders: [
      {
        name: 'Turbo boost pressure',
        entries: [
          { name: 'Boost_Main', addressHex: '0x18F00', dimensions: '16x16', unit: 'mbar' },
          { name: 'Boost_Max', addressHex: '0x19200', dimensions: '8x8', unit: 'mbar' },
        ],
      },
    ],
  });

  const result = parseJsonMapPack(json, { fileName: 'pack.json', ecuFamily: 'MD1CP004' });
  const totals = computeMapPackTotals(result.pack);
  assert.equal(result.pack.ecuFamily, 'EDC17C46');
  assert.equal(totals.folderCount, 1);
  assert.equal(totals.displayCount, 2);
  assert.equal(totals.isPreviewOnly, false);
});

test('parseA2lMapPack links CHARACTERISTIC blocks into FUNCTION folders', () => {
  const a2l = `
    /begin FUNCTION Fct_Boost "Turbo boost pressure"
      /begin DEF_CHARACTERISTIC
        Map_BoostTarget
      /end DEF_CHARACTERISTIC
    /end FUNCTION
    /begin CHARACTERISTIC Map_BoostTarget "Target boost map" MAP 0x8004A200
    /end CHARACTERISTIC
    /begin CHARACTERISTIC Lim_MaxRpm "Max RPM limiter" VALUE 0x8004B010
    /end CHARACTERISTIC
  `;

  const result = parseA2lMapPack(a2l, { fileName: 'sample.a2l', ecuFamily: 'MD1CP004' });
  const totals = computeMapPackTotals(result.pack);
  assert.equal(totals.entryCount, 2);
  const boostFolder = result.pack.folders.find((f) => f.name === 'Turbo boost pressure');
  assert.ok(boostFolder);
  assert.equal(boostFolder.entries[0].addressHex, '0x8004A200');
});

test('filterMapPackFolders matches folder names and nested addresses accurately', () => {
  const md1 = REFERENCE_TAXONOMY_PACKS[0];
  const filtered = filterMapPackFolders(md1.folders, 'rail');
  assert.equal(filtered.isFiltering, true);
  assert.equal(filtered.folders.length, 1);
  assert.equal(filtered.folders[0].name, 'Rail pressure');
  assert.equal(filtered.matchedCount, 33);
});
