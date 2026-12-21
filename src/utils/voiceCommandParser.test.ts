import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isConfirmationAffirmative,
  isConfirmationNegative,
  parseVoiceCommands,
  stripCommandTags,
} from './voiceCommandParser';
import { SEED_ECU_RECORDS } from '../db/seedData';

test('parseVoiceCommands parses natural language navigation commands', () => {
  const cmds = parseVoiceCommands('Please open settings right now');
  assert.equal(cmds.length, 1);
  assert.equal(cmds[0].type, 'navigate');
  assert.equal(cmds[0].payload?.section, 'settings');
  assert.equal(cmds[0].requiresConfirmation, false);
});

test('parseVoiceCommands parses explicit AI tags', () => {
  const cmds = parseVoiceCommands('Here is your instruction: [[COMMAND:navigate:mappacks]]');
  assert.equal(cmds.length, 1);
  assert.equal(cmds[0].type, 'navigate');
  assert.equal(cmds[0].payload?.section, 'mappacks');
});

test('parseVoiceCommands parses 2D, 3D, and hex diff tab switching', () => {
  const cmds2D = parseVoiceCommands('switch to 2d map view');
  assert.equal(cmds2D.some((c) => c.type === 'select_tab' && c.payload?.tab === '2d'), true);

  const cmds3D = parseVoiceCommands('show 3d surface');
  assert.equal(cmds3D.some((c) => c.type === 'select_tab' && c.payload?.tab === '3d'), true);

  const cmdsHex = parseVoiceCommands('open hex diff');
  assert.equal(cmdsHex.some((c) => c.type === 'select_tab' && c.payload?.tab === 'hex-diff'), true);
});

test('parseVoiceCommands parses cloud sync and backup commands without confirmation', () => {
  const syncCmds = parseVoiceCommands('sync workspace to cloud');
  assert.equal(syncCmds[0].type, 'sync_cloud');
  assert.equal(syncCmds[0].requiresConfirmation, false);

  const backupCmds = parseVoiceCommands('export backup now');
  assert.equal(backupCmds[0].type, 'export_backup');
  assert.equal(backupCmds[0].requiresConfirmation, false);
});

test('parseVoiceCommands flags destructive clear chat and logout commands for confirmation', () => {
  const clearCmds = parseVoiceCommands('clear chat thread please');
  assert.equal(clearCmds[0].type, 'clear_chat');
  assert.equal(clearCmds[0].requiresConfirmation, true);
  assert.ok(clearCmds[0].confirmationPrompt);

  const logoutCmds = parseVoiceCommands('log out of workstation');
  assert.equal(logoutCmds[0].type, 'logout');
  assert.equal(logoutCmds[0].requiresConfirmation, true);
});

test('parseVoiceCommands selects ECU from context', () => {
  const cmds = parseVoiceCommands('select ecu MD1CP004', {
    ecuRecords: SEED_ECU_RECORDS,
  });
  assert.equal(cmds.length, 1);
  assert.equal(cmds[0].type, 'select_ecu');
  assert.ok(cmds[0].payload?.ecuFamily?.includes('MD1CP004'));
});

test('confirmation helpers accurately distinguish affirmative and negative speech', () => {
  assert.equal(isConfirmationAffirmative('yes'), true);
  assert.equal(isConfirmationAffirmative('confirm'), true);
  assert.equal(isConfirmationAffirmative('proceed with that'), true);
  assert.equal(isConfirmationAffirmative('no'), false);

  assert.equal(isConfirmationNegative('no'), true);
  assert.equal(isConfirmationNegative('cancel'), true);
  assert.equal(isConfirmationNegative('abort'), true);
  assert.equal(isConfirmationNegative('yes'), false);
});

test('stripCommandTags removes tags cleanly', () => {
  const raw = 'All set. [[COMMAND:navigate:settings]] [[NAVIGATE:files]] Everything configured.';
  assert.equal(stripCommandTags(raw), 'All set. Everything configured.');
});
