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

test('buildSystemGuideContextSnapshot includes complete database inventory and anti-spam rule', () => {
  const snapshot = buildSystemGuideContextSnapshot({
    activeSection: 'dashboard',
    activeEcu: null,
    filesCount: 1,
    originalFilesCount: 1,
    comparisonFilesCount: 0,
    mapPacksCount: 1,
    checksumLogsCount: 1,
    pendingSyncCount: 0,
    settings: { ...DEFAULT_SETTINGS, handsFreeVoiceEnabled: true },
    backendHealth: null,
    ollamaStatus: null,
    isOnline: true,
    isSuperAdmin: true,
    cascadeChain: ['gemini-helium'],
    allEcus: SEED_ECU_RECORDS,
    files: [
      {
        id: 'file-1',
        fileName: 'golf6_cffb_stock.bin',
        sizeBytes: 2097152,
        category: 'BIN',
        role: 'original',
        uploadedAt: new Date().toISOString(),
        sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        detectedSignatures: ['03L906018', 'EDC17C46'],
        entropy: 7.9,
        isSyntheticSample: false,
      },
    ],
    mapPacks: [
      {
        id: 'pack-1',
        name: 'VAG EDC17 Stage 1 Pack',
        ecuFamily: 'EDC17C46',
        sourceKind: 'imported-a2l',
        folders: [],
        importedAt: new Date().toISOString(),
        notes: '',
      },
    ],
    userRegistration: {
      ownerId: 'user-1',
      displayName: 'Lead Engineer',
      email: 'lead@ramti.dev',
      workshopName: 'RAMTi Lab',
      status: 'approved',
      pinLast4: '5678',
      trialStartedAtMs: Date.now(),
      extraTrialMs: 0,
      updatedAtMs: Date.now(),
    },
  });

  assert.ok(snapshot.includes('LIVE DATABASE INVENTORY (100% VISIBILITY):'));
  assert.ok(snapshot.includes('Total ECU Records in Database:'));
  assert.ok(snapshot.includes('golf6_cffb_stock.bin'));
  assert.ok(snapshot.includes('VAG EDC17 Stage 1 Pack'));
  assert.ok(snapshot.includes('STRICT ANTI-OLLAMA-SPAM RULE'));
  assert.ok(snapshot.includes('HANDS-FREE COMMAND EXECUTION'));
});

test('extractGuideNavigationActions extracts [[COMMAND:navigate:...]] and handles speech stripping', () => {
  const raw = 'Navigating now: [[COMMAND:navigate:calibration]]';
  const { cleanText, actions } = extractGuideNavigationActions(raw);
  assert.equal(cleanText, 'Navigating now:');
  assert.deepEqual(actions, [{ section: 'calibration', label: 'Open Calibration Workbench' }]);

  const spoken = stripMarkdownForSpeech('Switching tabs [[COMMAND:select_tab:3d]]');
  assert.equal(spoken, 'Switching tabs');
});
