import test from 'node:test';
import assert from 'node:assert/strict';
import { decideAIRoute } from './aiRouter';

test('routes advanced reasoning to Gemini when online and configured', () => {
  const decision = decideAIRoute({
    taskType: 'advanced_reasoning',
    routingMode: 'auto',
    isOnline: true,
    geminiConfigured: true,
    ollamaReachable: true,
    allowOfflineFallback: true,
  });
  assert.equal(decision.allowed, true);
  assert.equal(decision.engine, 'gemini');
  assert.equal(decision.isFallback, false);
});

test('routes offline local QA to Ollama when available', () => {
  const decision = decideAIRoute({
    taskType: 'offline_local_qa',
    routingMode: 'auto',
    isOnline: true,
    geminiConfigured: true,
    ollamaReachable: true,
    allowOfflineFallback: true,
  });
  assert.equal(decision.allowed, true);
  assert.equal(decision.engine, 'ollama');
  assert.equal(decision.isFallback, false);
});

test('never silently substitutes cloud Gemini for private local document processing', () => {
  const decision = decideAIRoute({
    taskType: 'private_doc_processing',
    routingMode: 'auto',
    isOnline: true,
    geminiConfigured: true,
    ollamaReachable: false,
    allowOfflineFallback: true,
    requiresPrivateLocalOnly: true,
  });
  assert.equal(decision.allowed, false);
  assert.ok(decision.blockedReason);
});

test('never silently substitutes Ollama for multimodal documentation analysis when Gemini is down', () => {
  const decision = decideAIRoute({
    taskType: 'documentation_analysis',
    routingMode: 'auto',
    isOnline: false,
    geminiConfigured: true,
    ollamaReachable: true,
    allowOfflineFallback: true,
    requiresMultimodal: true,
  });
  assert.equal(decision.allowed, false);
  assert.ok(decision.blockedReason);
});

test('falls back to Ollama for text reasoning when Gemini unavailable and fallback enabled', () => {
  const decision = decideAIRoute({
    taskType: 'advanced_reasoning',
    routingMode: 'auto',
    isOnline: false,
    geminiConfigured: true,
    ollamaReachable: true,
    allowOfflineFallback: true,
  });
  assert.equal(decision.allowed, true);
  assert.equal(decision.engine, 'ollama');
  assert.equal(decision.isFallback, true);
});
