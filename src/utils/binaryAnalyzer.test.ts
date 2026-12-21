import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSyntheticSandboxBinary,
  calculateShannonEntropy,
  compareBinaryArrays,
  computeMapStatistics,
  decodeUint16LE,
  extractAsciiSignatures,
  inferEcuManufacturerHint,
  validateBinaryFileSize,
} from './binaryAnalyzer';

test('validates standard ECU flash file boundaries accurately', () => {
  assert.equal(validateBinaryFileSize(0, 'BIN').valid, false);
  assert.equal(validateBinaryFileSize(2097152, 'FULL_FLASH').label, 'Exact standard ECU flash boundary');
  assert.ok(validateBinaryFileSize(524288, 'EEPROM').warning);
});

test('calculates Shannon entropy bounds properly', () => {
  const uniform = new Uint8Array(256).fill(0xff);
  assert.equal(calculateShannonEntropy(uniform), 0);
  const fullRange = new Uint8Array(256);
  for (let i = 0; i < 256; i++) fullRange[i] = i;
  assert.equal(calculateShannonEntropy(fullRange), 8);
});

test('extracts Bosch ECU signatures and infers manufacturer hint from synthetic binary', () => {
  const bin = new Uint8Array(buildSyntheticSandboxBinary('original'));
  const sigs = extractAsciiSignatures(bin);
  assert.ok(sigs.some((s) => s.includes('EDC17C46')));
  assert.equal(inferEcuManufacturerHint(sigs), 'Bosch');
});

test('detects byte differences between original and comparison binaries', () => {
  const orig = new Uint8Array(buildSyntheticSandboxBinary('original'));
  const comp = new Uint8Array(buildSyntheticSandboxBinary('comparison'));
  const diff = compareBinaryArrays(orig, comp);
  assert.equal(diff.sizeMismatch, false);
  assert.ok(diff.changedBytes > 0);
  assert.ok(diff.regions.length > 0);
});

test('decodes little-endian uint16 values and computes map statistics', () => {
  assert.equal(decodeUint16LE(new Uint8Array([0x34, 0x12]), 0), 0x1234);
  const stats = computeMapStatistics({
    id: 'm1',
    name: 'Test Map',
    fuelType: 'diesel',
    category: 'Boost',
    xAxisLabel: 'RPM',
    xAxisUnit: 'rpm',
    xAxisValues: [1000, 2000],
    yAxisLabel: 'IQ',
    yAxisUnit: 'mg',
    yAxisValues: [20, 40],
    zUnit: 'mbar',
    definitionStatus: 'unverified-sandbox',
    sourceReference: 'Sandbox',
    dataOffsetHex: '0x1000',
    dataType: 'uint16LE',
    factor: 1,
    offset: 0,
    originalValues: [[1000, 1200], [1100, 1400]],
    comparisonValues: [[1000, 1300], [1150, 1500]],
    notes: '',
  });
  assert.equal(stats.min, 1000);
  assert.equal(stats.max, 1500);
  assert.equal(stats.changedCells, 3);
  assert.equal(stats.deltaMax, 100);
  assert.ok(stats.consistencyFlags.length >= 1);
});
