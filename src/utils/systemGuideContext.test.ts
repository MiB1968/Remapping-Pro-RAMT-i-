import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSystemGuideContextSnapshot,
  extractGuideNavigationActions,
  stripMarkdownForSpeech,
} from './systemGuideContext';
import { DEFAULT_SETTINGS } from '../db/indexedDb';
import { SEED_ECU_RECORDS } from '../db/seedData';

test('extractGuideNavigationActions extracts valid sections and strips markers cleanly', () => {
  const raw =
    'Go to Settings to configure Ollama, then inspect your binary in File Manager.\n[[NAVIGATE:settings]] [[NAVIGATE:files]] [[NAVIGATE:invalid-section]]';
  const { cleanText, actions } = extractGuideNavigationActions(raw);
  assert.equal(
    cleanText,
    'Go to Settings to configure Ollama, then inspect your binary in File Manager.'
  );
  assert.deepEqual(actions, [
    { section: 'settings', label: 'Open Settings' },
    { section: 'files', label: 'Open ECU File Manager' },
  ]);
});

test('stripMarkdownForSpeech cleans markdown syntax and navigation markers', () => {
  const spoken = stripMarkdownForSpeech(
    '### Step 1\nRun `ollama serve` and click **Settings** [[NAVIGATE:settings]].'
  );
  assert.equal(spoken, 'Step 1 Run ollama serve and click Settings .');
});

test('buildSystemGuideContextSnapshot includes live state and omits admin directory for non-super-admins', () => {
  const nonAdminSnap = buildSystemGuideContextSnapshot({
    activeSection: 'mappacks',
    activeEcu: SEED_ECU_RECORDS[0],
    filesCount: 2,
    originalFilesCount: 1,
    comparisonFilesCount: 1,
    mapPacksCount: 1,
    checksumLogsCount: 3,
    pendingSyncCount: 1,
    settings: DEFAULT_SETTINGS,
    backendHealth: {
      status: 'ok',
      service: 'RAMTi',
      geminiConfigured: true,
      availableGeminiModels: ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
      timestamp: new Date().toISOString(),
    },
    ollamaStatus: { reachable: false, endpoint: 'http://127.0.0.1:11434', models: [] },
    isOnline: true,
    isSuperAdmin: false,
    cascadeChain: ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
  });
  assert.ok(nonAdminSnap.includes('Current Active Screen: mappacks'));
  assert.ok(nonAdminSnap.includes('gemini-helium -> gemini-4-hydrogen -> gemini-3.5-flash-lite'));
  assert.equal(nonAdminSnap.includes('- admin (Super Admin Queue)'), false);

  const adminSnap = buildSystemGuideContextSnapshot({
    activeSection: 'admin',
    activeEcu: null,
    filesCount: 0,
    originalFilesCount: 0,
    comparisonFilesCount: 0,
    mapPacksCount: 0,
    checksumLogsCount: 0,
    pendingSyncCount: 0,
    settings: DEFAULT_SETTINGS,
    backendHealth: null,
    ollamaStatus: null,
    isOnline: false,
    isSuperAdmin: true,
    cascadeChain: ['gemini-helium'],
  });
  assert.ok(adminSnap.includes('- admin (Super Admin Queue)'));
});
