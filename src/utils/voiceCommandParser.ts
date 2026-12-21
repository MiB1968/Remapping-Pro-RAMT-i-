import type {
  BinaryFileRecord,
  MapPackRecord,
  NavSection,
  SystemCommand,
  SystemCommandType,
  VehicleEcuRecord,
} from '../types/ecu';

export interface CommandParseContext {
  ecuRecords?: VehicleEcuRecord[];
  files?: BinaryFileRecord[];
  mapPacks?: MapPackRecord[];
}

const SECTION_SYNONYMS: Record<string, NavSection> = {
  settings: 'settings',
  setting: 'settings',
  configuration: 'settings',
  preferences: 'settings',
  dashboard: 'dashboard',
  home: 'dashboard',
  overview: 'dashboard',
  vehicle: 'vehicles',
  vehicles: 'vehicles',
  'vehicle selection': 'vehicles',
  'car selection': 'vehicles',
  'ecu id': 'ecu-id',
  'ecu identification': 'ecu-id',
  identification: 'ecu-id',
  file: 'files',
  files: 'files',
  'file manager': 'files',
  'binary files': 'files',
  binaries: 'files',
  'map pack': 'mappacks',
  'map packs': 'mappacks',
  mappack: 'mappacks',
  mappacks: 'mappacks',
  checksum: 'mappacks',
  'map pack and checksum': 'mappacks',
  calibration: 'calibration',
  'calibration workbench': 'calibration',
  workbench: 'calibration',
  'map editor': 'calibration',
  performance: 'performance',
  'performance analysis': 'performance',
  dyno: 'performance',
  assistant: 'assistant',
  'ai assistant': 'assistant',
  'ai console': 'assistant',
  chat: 'assistant',
  knowledge: 'knowledge',
  'knowledge database': 'knowledge',
  'knowledge base': 'knowledge',
  docs: 'knowledge',
  hardware: 'hardware',
  'hardware connectivity': 'hardware',
  interfaces: 'hardware',
  history: 'history',
  'project history': 'history',
  'audit logs': 'history',
  audit: 'history',
  admin: 'admin',
  'super admin': 'admin',
  'admin queue': 'admin',
};

const TAB_SYNONYMS: Record<string, string> = {
  '2d': '2d',
  '2d map': '2d',
  '2d view': '2d',
  '3d': '3d',
  '3d surface': '3d',
  '3d view': '3d',
  'hex diff': 'hex-diff',
  'hex difference': 'hex-diff',
  'hex comparison': 'hex-diff',
  table: 'table',
  'data table': 'table',
  'map table': 'table',
};

export function parseVoiceCommands(
  text: string,
  context?: CommandParseContext
): SystemCommand[] {
  const commands: SystemCommand[] = [];
  const addedKeys = new Set<string>();

  const addCmd = (cmd: Omit<SystemCommand, 'id'>) => {
    const key = `${cmd.type}:${JSON.stringify(cmd.payload || {})}`;
    if (!addedKeys.has(key)) {
      addedKeys.add(key);
      commands.push({
        id: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ...cmd,
      });
    }
  };

  // 1. Explicit AI command tags (e.g. [[COMMAND:navigate:settings]], [[NAVIGATE:files]])
  const explicitCmdMatches = text.matchAll(/\[\[COMMAND:([a-z_-]+)(?::([^\]]+))?\]\]/gi);
  for (const m of explicitCmdMatches) {
    const rawType = m[1].toLowerCase().trim() as SystemCommandType;
    const rawArg = m[2]?.trim();

    if (rawType === 'navigate' && rawArg) {
      const target = SECTION_SYNONYMS[rawArg.toLowerCase()];
      if (target) {
        addCmd({
          type: 'navigate',
          payload: { section: target },
          label: `Open ${target}`,
          requiresConfirmation: false,
        });
      }
    } else if (rawType === 'select_tab' && rawArg) {
      const target = TAB_SYNONYMS[rawArg.toLowerCase()];
      if (target) {
        addCmd({
          type: 'select_tab',
          payload: { tab: target },
          label: `Switch to ${target} View`,
          requiresConfirmation: false,
        });
      }
    } else if (rawType === 'select_ecu' && rawArg) {
      addCmd({
        type: 'select_ecu',
        payload: { ecuId: rawArg },
        label: `Select ECU target`,
        requiresConfirmation: false,
      });
    } else if (rawType === 'sync_cloud') {
      addCmd({
        type: 'sync_cloud',
        label: 'Sync Workspace to Firestore',
        requiresConfirmation: false,
      });
    } else if (rawType === 'export_backup') {
      addCmd({
        type: 'export_backup',
        label: 'Export Local Backup JSON',
        requiresConfirmation: false,
      });
    } else if (rawType === 'clear_chat') {
      addCmd({
        type: 'clear_chat',
        label: 'Clear AI Conversation',
        requiresConfirmation: true,
        confirmationPrompt: 'Delete conversation messages from local IndexedDB?',
      });
    } else if (rawType === 'delete_file' && rawArg) {
      addCmd({
        type: 'delete_file',
        payload: { fileId: rawArg },
        label: `Delete Binary File`,
        requiresConfirmation: true,
        confirmationPrompt: `Permanently delete this file from local storage?`,
      });
    } else if (rawType === 'delete_mappack' && rawArg) {
      addCmd({
        type: 'delete_mappack',
        payload: { packId: rawArg },
        label: `Delete Map Pack`,
        requiresConfirmation: true,
        confirmationPrompt: `Permanently remove this Map Pack definition?`,
      });
    } else if (rawType === 'logout') {
      addCmd({
        type: 'logout',
        label: 'Log Out of RAMTi',
        requiresConfirmation: true,
        confirmationPrompt: 'Sign out of your active Google session?',
      });
    }
  }

  // 2. Fallback for legacy [[NAVIGATE:section]] tags
  const navMatches = text.matchAll(/\[\[NAVIGATE:([a-z0-9_-]+)\]\]/gi);
  for (const m of navMatches) {
    const rawTarget = m[1].toLowerCase().trim();
    const target = SECTION_SYNONYMS[rawTarget];
    if (target) {
      addCmd({
        type: 'navigate',
        payload: { section: target },
        label: `Open ${target}`,
        requiresConfirmation: false,
      });
    }
  }

  // 3. Natural Language spoken recognition
  const lower = text.toLowerCase().trim();

  // Navigation phrases: match known section synonyms
  const sortedSynonymKeys = Object.keys(SECTION_SYNONYMS).sort((a, b) => b.length - a.length);
  for (const syn of sortedSynonymKeys) {
    const escaped = syn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const navPattern = new RegExp(`\\b(?:open|go to|goto|switch to|navigate to|view|show)\\s+(?:the\\s+)?${escaped}\\b`, 'i');
    if (navPattern.test(lower)) {
      const target = SECTION_SYNONYMS[syn];
      addCmd({
        type: 'navigate',
        payload: { section: target },
        label: `Open ${target}`,
        requiresConfirmation: false,
      });
      break;
    }
  }

  // Workbench Tab switching
  const sortedTabKeys = Object.keys(TAB_SYNONYMS).sort((a, b) => b.length - a.length);
  for (const tabKey of sortedTabKeys) {
    const escaped = tabKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const tabPattern = new RegExp(`\\b(?:switch to|open|show|display|view)\\s+(?:the\\s+)?${escaped}\\b`, 'i');
    if (tabPattern.test(lower)) {
      const target = TAB_SYNONYMS[tabKey];
      addCmd({
        type: 'select_tab',
        payload: { tab: target },
        label: `Switch to ${target} View`,
        requiresConfirmation: false,
      });
      break;
    }
  }

  // Cloud Sync
  if (/\b(?:sync to cloud|cloud sync|sync workspace|sync to firestore)\b/i.test(lower)) {
    addCmd({
      type: 'sync_cloud',
      label: 'Sync Workspace to Firestore',
      requiresConfirmation: false,
    });
  }

  // Local Backup export
  if (/\b(?:export backup|download backup|backup database|backup local|export json)\b/i.test(lower)) {
    addCmd({
      type: 'export_backup',
      label: 'Export Local Backup JSON',
      requiresConfirmation: false,
    });
  }

  // Hands-free voice toggle
  if (/\b(?:turn off hands free|disable hands free|stop hands free)\b/i.test(lower)) {
    addCmd({
      type: 'toggle_handsfree',
      payload: { enabled: 'false' },
      label: 'Disable Hands-Free Mode',
      requiresConfirmation: false,
    });
  } else if (/\b(?:turn on hands free|enable hands free|start hands free)\b/i.test(lower)) {
    addCmd({
      type: 'toggle_handsfree',
      payload: { enabled: 'true' },
      label: 'Enable Hands-Free Mode',
      requiresConfirmation: false,
    });
  }

  // ECU target selection by name or family
  if (context?.ecuRecords?.length) {
    const selectEcuMatch = lower.match(/\b(?:select|choose|set active|target)\s+(?:ecu\s+)?([a-z0-9\s.-]+)/i);
    if (selectEcuMatch && selectEcuMatch[1]) {
      const targetQuery = selectEcuMatch[1].trim();
      const targetClean = targetQuery.toLowerCase().replace(/[^a-z0-9]/g, '');
      const matched = context.ecuRecords.find((rec) => {
        const fam = rec.ecuFamily.toLowerCase();
        const brand = rec.brand.toLowerCase();
        const model = rec.model.toLowerCase();
        const eng = rec.engineCode.toLowerCase();
        const famClean = fam.replace(/[^a-z0-9]/g, '');
        return (
          fam.includes(targetQuery) ||
          targetQuery.includes(fam) ||
          (targetClean.length >= 3 && (famClean.includes(targetClean) || targetClean.includes(famClean))) ||
          `${brand} ${model}`.includes(targetQuery) ||
          targetQuery.includes(`${brand} ${model}`) ||
          eng === targetQuery
        );
      });
      if (matched) {
        addCmd({
          type: 'select_ecu',
          payload: { ecuId: matched.id, ecuFamily: matched.ecuFamily, brand: matched.brand },
          label: `Set Active Target: ${matched.brand} ${matched.model} (${matched.ecuFamily})`,
          requiresConfirmation: false,
        });
      }
    }
  }

  // Destructive Actions requiring confirmation
  if (/\b(?:clear chat|clear thread|clear conversation|clear ai history)\b/i.test(lower)) {
    addCmd({
      type: 'clear_chat',
      label: 'Clear AI Conversation',
      requiresConfirmation: true,
      confirmationPrompt: 'Are you sure you want to clear the AI conversation history from local IndexedDB?',
    });
  }

  if (/\b(?:delete file|remove file)\s+([a-z0-9_.-]+)/i.test(lower)) {
    const match = lower.match(/\b(?:delete file|remove file)\s+([a-z0-9_.-]+)/i);
    const targetName = match?.[1]?.trim();
    if (targetName && context?.files) {
      const targetFile = context.files.find((f) => f.fileName.toLowerCase().includes(targetName));
      if (targetFile) {
        addCmd({
          type: 'delete_file',
          payload: { fileId: targetFile.id, fileName: targetFile.fileName },
          label: `Delete File: ${targetFile.fileName}`,
          requiresConfirmation: true,
          confirmationPrompt: `Are you sure you want to delete ${targetFile.fileName} from local storage?`,
        });
      }
    }
  }

  if (/\b(?:delete map pack|delete mappack|remove map pack)\s+([a-z0-9_.-]+)/i.test(lower)) {
    const match = lower.match(/\b(?:delete map pack|delete mappack|remove map pack)\s+([a-z0-9_.-]+)/i);
    const targetName = match?.[1]?.trim();
    if (targetName && context?.mapPacks) {
      const targetPack = context.mapPacks.find((p) => p.name.toLowerCase().includes(targetName));
      if (targetPack) {
        addCmd({
          type: 'delete_mappack',
          payload: { packId: targetPack.id, packName: targetPack.name },
          label: `Delete Map Pack: ${targetPack.name}`,
          requiresConfirmation: true,
          confirmationPrompt: `Are you sure you want to delete map pack "${targetPack.name}"?`,
        });
      }
    }
  }

  if (/\b(?:log out|sign out|logout|signout)\b/i.test(lower) && !/\b(?:how do i|where do i)\b/i.test(lower)) {
    addCmd({
      type: 'logout',
      label: 'Log Out of Workstation',
      requiresConfirmation: true,
      confirmationPrompt: 'Are you sure you want to log out of your session?',
    });
  }

  return commands;
}

export function isConfirmationAffirmative(text: string): boolean {
  const clean = text.toLowerCase().trim().replace(/[.,!?;]/g, '');
  const affirmativeWords = [
    'yes',
    'confirm',
    'yes confirm',
    'proceed',
    'yes proceed',
    'do it',
    'approved',
    'approve',
    'go ahead',
    'sure',
    'ok',
    'okay',
    'yes do it',
    'execute',
  ];
  return affirmativeWords.some((w) => clean === w || clean.startsWith(`${w} `) || clean.endsWith(` ${w}`));
}

export function isConfirmationNegative(text: string): boolean {
  const clean = text.toLowerCase().trim().replace(/[.,!?;]/g, '');
  const negativeWords = [
    'no',
    'cancel',
    'no cancel',
    'stop',
    'abort',
    'never mind',
    'nevermind',
    'dont do it',
    "don't do it",
    'negative',
    'refuse',
    'dismiss',
  ];
  return negativeWords.some((w) => clean === w || clean.startsWith(`${w} `) || clean.endsWith(` ${w}`));
}

export function stripCommandTags(text: string): string {
  return text
    .replace(/\[\[COMMAND:[a-z0-9_:-]+\]\]/gi, '')
    .replace(/\[\[NAVIGATE:[a-z0-9_-]+\]\]/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
