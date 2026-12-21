import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STANDARD_GEMINI_CASCADE,
  buildGeminiCascadeChain,
  formatFailoverTrailSummary,
  isRetryableGeminiModelError,
  shouldFailoverToOllamaAfterGeminiError,
} from './aiCascade';

test('buildGeminiCascadeChain starts with preferred model and includes all standard pre-models', () => {
  assert.deepEqual(buildGeminiCascadeChain('gemini-helium', true), [
    'gemini-helium',
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
  ]);
  assert.deepEqual(buildGeminiCascadeChain('gemini-4-hydrogen', true), [
    'gemini-4-hydrogen',
    'gemini-helium',
    'gemini-3.5-flash-lite',
  ]);
  assert.deepEqual(buildGeminiCascadeChain('gemini-helium', false), ['gemini-helium']);
  assert.equal(STANDARD_GEMINI_CASCADE.length, 3);
});

test('isRetryableGeminiModelError marks 429 quota/token exhaustion as retryable', () => {
  const res = isRetryableGeminiModelError({
    status: 429,
    code: 'RESOURCE_EXHAUSTED',
    message: 'Quota exceeded for metric',
  });
  assert.equal(res.retryable, true);
  assert.equal(res.kind, 'exhausted');
});

test('isRetryableGeminiModelError does not retry invalid API keys or client input errors', () => {
  const invalidKey = isRetryableGeminiModelError({
    status: 400,
    code: 'API_KEY_INVALID',
    message: 'API_KEY_INVALID',
  });
  assert.equal(invalidKey.retryable, false);
  assert.equal(invalidKey.kind, 'fatal');
});

test('shouldFailoverToOllamaAfterGeminiError triggers when all Gemini models are exhausted', () => {
  assert.equal(
    shouldFailoverToOllamaAfterGeminiError({
      status: 429,
      code: 'ALL_GEMINI_MODELS_EXHAUSTED',
      allGeminiExhausted: true,
    }),
    true
  );
  assert.equal(
    shouldFailoverToOllamaAfterGeminiError({
      status: 400,
      code: 'INVALID_INPUT',
    }),
    false
  );
});

test('formatFailoverTrailSummary produces readable audit path', () => {
  const summary = formatFailoverTrailSummary([
    { engine: 'gemini', model: 'gemini-helium', status: 'exhausted', reason: '429' },
    { engine: 'gemini', model: 'gemini-4-hydrogen', status: 'exhausted', reason: '429' },
    { engine: 'gemini', model: 'gemini-3.5-flash-lite', status: 'exhausted', reason: '429' },
    { engine: 'ollama', model: 'llama3.1:8b', status: 'success' },
  ]);
  assert.equal(
    summary,
    'gemini-helium (quota exhausted) -> gemini-4-hydrogen (quota exhausted) -> gemini-3.5-flash-lite (quota exhausted) -> ollama/llama3.1:8b (answered)'
  );
});
