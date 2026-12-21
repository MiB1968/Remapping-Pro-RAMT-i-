import assert from 'node:assert/strict';
import test from 'node:test';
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
} from './checksumEngine.ts';

test('formatFileSizeWithBytes formats 8 MiB exactly like reference readout', () => {
  assert.equal(formatFileSizeWithBytes(8388608), '8.00 MiB - 8388608 bytes');
  assert.equal(formatFileSizeWithBytes(65536), '64.00 KiB - 65536 bytes');
});

test('computeCrc32 matches standard IEEE 802.3 vector', () => {
  const bytes = new TextEncoder().encode('123456789');
  const crc = computeCrc32(bytes);
  assert.equal(formatHexValue(crc, 'crc32'), '0xCBF43926');
});

test('parseHexOffset accepts valid hex strings and rejects invalid input', () => {
  assert.equal(parseHexOffset('0x1000'), 0x1000);
  assert.equal(parseHexOffset('1A2B'), 0x1a2b);
  assert.equal(parseHexOffset('0xZZ'), null);
  assert.equal(parseHexOffset('-0x10'), null);
});

test('writeBlockChecksumToClone updates cloned buffer without mutating source', () => {
  const source = new Uint8Array(16);
  source.set([0x10, 0x20, 0x30, 0x40, 0x05, 0x06, 0x07, 0x08], 0);
  const originalCopy = new Uint8Array(source);

  const result = writeBlockChecksumToClone({
    sourceBytes: source,
    startOffset: 0,
    endOffset: 8,
    targetOffset: 8,
    algorithm: 'sum16le',
  });

  // Original source must stay untouched
  assert.deepEqual(source, originalCopy);

  const expected = computeBlockChecksum(result.clonedBytes, 0, 8, 'sum16le');
  const stored = readStoredChecksum(result.clonedBytes, 8, 'sum16le');
  assert.equal(expected, stored);
  assert.equal(result.updatedHex, formatHexValue(expected, 'sum16le'));
});

test('writeBlockChecksumToClone rejects overlapping target checksum field', () => {
  const source = new Uint8Array(16);
  assert.throws(() =>
    writeBlockChecksumToClone({
      sourceBytes: source,
      startOffset: 0,
      endOffset: 10,
      targetOffset: 8,
      algorithm: 'crc32',
    })
  );
});

test('proprietary OEM checksum modules enforce strict safety gate on correct and save', () => {
  const md1 = CHECKSUM_MODULES.find((m) => m.id === 'bosch-md1-mg1');
  assert.ok(md1);
  assert.equal(evaluateChecksumActionGuard(md1, 'verify').allowed, true);
  assert.equal(evaluateChecksumActionGuard(md1, 'correct').allowed, false);
  assert.equal(evaluateChecksumActionGuard(md1, 'save').allowed, false);

  const custom = CHECKSUM_MODULES.find((m) => m.id === 'custom-block-sum');
  assert.ok(custom);
  assert.equal(evaluateChecksumActionGuard(custom, 'correct').allowed, true);
});
