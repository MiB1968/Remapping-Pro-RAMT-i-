import type {
  AppSettings,
  BinaryFileRecord,
  CalibrationMapDefinition,
  ChecksumLogEntry,
  MapPackRecord,
  NavSection,
  RegistrationRecord,
  TechnicalReport,
  VehicleEcuRecord,
} from '../types/ecu';
import type { BackendHealthStatus, OllamaStatus } from '../services/aiService';

export interface ModuleGuideEntry {
  id: NavSection;
  title: string;
  category: string;
  summary: string;
  keyConfigSteps: string[];
}

export const RAMTI_MODULE_GUIDE_CATALOG: readonly ModuleGuideEntry[] = [
  {
    id: 'dashboard',
    title: 'Dashboard',
    category: 'Workstation',
    summary: 'Overview of active vehicle/ECU target, loaded binary files, audit logs, and live hybrid AI status.',
    keyConfigSteps: [
      'Confirm Active Target vehicle & ECU family.',
      'Check Gemini backend readiness and Local Ollama connectivity badge.',
      'Jump directly to File Manager, Map Pack Workbench, or Settings.',
    ],
  },
  {
    id: 'vehicles',
    title: 'Vehicle Selection',
    category: 'Workstation',
    summary: 'Hierarchical vehicle & ECU catalog organized across Manufacturer -> Brand -> Model -> Year -> Engine -> ECU Family.',
    keyConfigSteps: [
      'Filter by Gasoline/Diesel or ECU manufacturer (Bosch, Denso, Delphi, Continental, Siemens/VDO).',
      'Click Set Active Target to bind an ECU record to the global workstation context.',
    ],
  },
  {
    id: 'ecu-id',
    title: 'ECU Identification',
    category: 'Workstation',
    summary: 'Identify unknown ECUs using hardware/software part numbers, file byte sizes, and extracted ASCII signatures.',
    keyConfigSteps: [
      'Select an uploaded binary or enter HW/SW numbers manually.',
      'Run AI identification (Gemini structured schema) and inspect unverifiedFields.',
    ],
  },
  {
    id: 'files',
    title: 'ECU File Manager',
    category: 'ECU & Binaries',
    summary: 'Manage BIN, FULL_FLASH, and EEPROM binaries with SHA-256 verification, Shannon entropy, and original file preservation.',
    keyConfigSteps: [
      'Import stock (Original) and tuned (Comparison) binaries.',
      'Verify SHA-256 digests and ASCII signatures before map inspection.',
    ],
  },
  {
    id: 'mappacks',
    title: 'Map Pack & Checksum Workbench',
    category: 'ECU & Binaries',
    summary: 'Three-column engineering console: ECU Family Map Explorer, Calibration Data Editor (Table | 2D/3D | Hex Diff), and Checksum Validation.',
    keyConfigSteps: [
      'Choose an ECU family or import an A2L/JSON/CSV Map Pack in the left explorer.',
      'Switch between Table, 2D/3D, and Hex Diff tabs in the center editor.',
      'Pair Original vs Comparison binaries to inspect modified byte offsets and validate CRC32/SUM8/16/32 checksums in the right drawer.',
    ],
  },
  {
    id: 'calibration',
    title: 'Calibration Workbench',
    category: 'ECU & Binaries',
    summary: 'Gasoline and Diesel calibration profiles with interactive 2D curves, 3D WebGL surfaces, and AI consistency analysis.',
    keyConfigSteps: [
      'Select Fuel Profile (Gasoline vs Diesel) and Calibration Category.',
      'Inspect Original vs Comparison deltas and run Gemini calibration validation.',
    ],
  },
  {
    id: 'performance',
    title: 'Performance Analysis',
    category: 'Analysis & AI',
    summary: 'Torque, power, boost, airflow, EGT, and fuel metrics with explicit Measured vs Calculated vs Simulated provenance tags.',
    keyConfigSteps: [
      'Compare stock vs comparison profiles while keeping simulated figures strictly separated from physical dyno logs.',
    ],
  },
  {
    id: 'assistant',
    title: 'AI Assistant',
    category: 'Analysis & AI',
    summary: 'Multi-turn engineering chat, multimodal PDF/image doc extraction, and traceable technical report generator.',
    keyConfigSteps: [
      'Select task type (Advanced Reasoning, ECU ID, Offline Q&A, or Private Local-Only).',
      'Upload datasheets for traceable extraction or generate engineering reports.',
    ],
  },
  {
    id: 'knowledge',
    title: 'Knowledge Database',
    category: 'Analysis & AI',
    summary: 'Traceable OEM document references, verification statuses, and ECU architecture notes.',
    keyConfigSteps: [
      'Review documented protocol notes and verification sources before modifying any map.',
    ],
  },
  {
    id: 'hardware',
    title: 'Hardware Connectivity',
    category: 'System & Access',
    summary: 'Capability matrix separating Diagnostic Scan, ECU ID, Read, BIN Transfer, and Safety-Gated Programming.',
    keyConfigSteps: [
      'Verify exact interface compatibility (e.g., bench/boot programmer vs generic OBD-II).',
      'Note that automatic browser-based ECU flashing is intentionally safety-blocked.',
    ],
  },
  {
    id: 'history',
    title: 'Project History',
    category: 'System & Access',
    summary: 'Local IndexedDB audit trail, saved technical reports, and authenticated Firebase Firestore workspace synchronization.',
    keyConfigSteps: [
      'Inspect SHA-256 event history and pending cloud sync queue.',
      'Click Sync Local Workspace to Cloud when signed in with Google.',
    ],
  },
  {
    id: 'settings',
    title: 'Settings',
    category: 'System & Access',
    summary: 'Configure Gemini pre-model cascade order, Ollama local endpoint & model, Hands-free Voice Guide preferences, trademark logo, JSON backups, and PWA install.',
    keyConfigSteps: [
      'Set Routing Mode (Auto / Gemini Only / Ollama Only) and Preferred Starting Gemini Model.',
      'Enable Gemini Pre-Model Auto-Cascade (helium -> hydrogen -> flash-lite -> Ollama).',
      'Toggle Hands-Free Voice Listening and configure Local Ollama Endpoint (http://127.0.0.1:11434).',
    ],
  },
  {
    id: 'admin',
    title: 'Super Admin Queue',
    category: 'System & Access',
    summary: 'Manage trial extensions, 8-digit PIN registration approvals, revocations, and authorized Super Admin invitations.',
    keyConfigSteps: [
      'Approve/reject engineer PIN registrations or invite/grant co-Super Admin accounts.',
    ],
  },
];

const MODULE_TITLE_MAP = new Map<string, string>(
  RAMTI_MODULE_GUIDE_CATALOG.map((m) => [m.id, m.title])
);

export interface SystemGuideSnapshotParams {
  activeSection: NavSection;
  activeEcu: VehicleEcuRecord | null;
  filesCount: number;
  originalFilesCount: number;
  comparisonFilesCount: number;
  mapPacksCount: number;
  checksumLogsCount: number;
  pendingSyncCount: number;
  settings: AppSettings;
  backendHealth: BackendHealthStatus | null;
  ollamaStatus: OllamaStatus | null;
  isOnline: boolean;
  isSuperAdmin: boolean;
  cascadeChain: readonly string[];
  files?: BinaryFileRecord[];
  mapPacks?: MapPackRecord[];
  allEcus?: VehicleEcuRecord[];
  allMaps?: CalibrationMapDefinition[];
  allChecksumLogs?: ChecksumLogEntry[];
  allReports?: TechnicalReport[];
  userRegistration?: RegistrationRecord | null;
  cloudSyncStatus?: { cloudCounts?: Record<string, number>; lastSyncTime?: string } | null;
}

export function buildSystemGuideContextSnapshot(params: SystemGuideSnapshotParams): string {
  const visibleModules = RAMTI_MODULE_GUIDE_CATALOG.filter(
    (m) => m.id !== 'admin' || params.isSuperAdmin
  );

  const moduleDirectory = visibleModules
    .map(
      (m) =>
        `- ${m.id} (${m.title}): ${m.summary} Steps: ${m.keyConfigSteps.join(' ')}`
    )
    .join('\n');

  const ecuLine = params.activeEcu
    ? `${params.activeEcu.brand} ${params.activeEcu.model} (${params.activeEcu.productionYear}) · Engine ${params.activeEcu.engineCode} · ${params.activeEcu.ecuManufacturer} ${params.activeEcu.ecuFamily} · Protocol ${params.activeEcu.protocol}`
    : 'None selected';

  const loadedFileSummary =
    params.files && params.files.length > 0
      ? params.files
          .slice(0, 6)
          .map((f) => `${f.fileName} [${f.role}, ${f.sizeBytes}B]`)
          .join('; ')
      : `${params.filesCount} total (${params.originalFilesCount} original, ${params.comparisonFilesCount} comparison)`;

  // Comprehensive Database Knowledge
  const dbLines: string[] = ['LIVE DATABASE INVENTORY (100% VISIBILITY):'];

  if (params.allEcus && params.allEcus.length > 0) {
    dbLines.push(`- Total ECU Records in Database: ${params.allEcus.length}`);
    const ecuSummaryList = params.allEcus.map(
      (e) => `  * [${e.ecuManufacturer}] ${e.ecuFamily} | ${e.brand} ${e.model} | Engine: ${e.engineCode} (${e.displacement}, ${e.fuelType}) | Protocol: ${e.protocol} | Status: ${e.verificationStatus}`
    );
    dbLines.push(...ecuSummaryList);
  }

  if (params.files && params.files.length > 0) {
    dbLines.push(`- Uploaded Binary Files in Local IndexedDB: ${params.files.length}`);
    const fileSummaryList = params.files.map(
      (f) => `  * File: ${f.fileName} (Role: ${f.role}, Category: ${f.category}, Size: ${f.sizeBytes} bytes, SHA-256: ${f.sha256.slice(0, 16)}..., Signatures: ${f.detectedSignatures?.length ? f.detectedSignatures.join(', ') : 'none'})`
    );
    dbLines.push(...fileSummaryList);
  }

  if (params.mapPacks && params.mapPacks.length > 0) {
    dbLines.push(`- Map Packs in Database: ${params.mapPacks.length}`);
    const packSummaryList = params.mapPacks.map(
      (p) => {
        const totalEntries = p.folders?.reduce((acc, f) => acc + (f.entries?.length || 0), 0) || 0;
        return `  * Pack: "${p.name}" (ECU: ${p.ecuFamily}, Entries: ${totalEntries}, Folders: ${p.folders?.length || 0}, Source: ${p.sourceKind})`;
      }
    );
    dbLines.push(...packSummaryList);
  }

  if (params.allMaps && params.allMaps.length > 0) {
    dbLines.push(`- Calibration Maps in Database: ${params.allMaps.length}`);
    const mapSummaryList = params.allMaps.slice(0, 10).map(
      (m) => `  * Map: "${m.name}" [${m.fuelType}, Category: ${m.category}, Dimensions: ${m.originalValues?.length || 0}x${m.originalValues?.[0]?.length || 0}, Status: ${m.definitionStatus}]`
    );
    dbLines.push(...mapSummaryList);
  }

  if (params.allChecksumLogs && params.allChecksumLogs.length > 0) {
    dbLines.push(`- Checksum Audit Logs: ${params.allChecksumLogs.length}`);
    const checkSummaryList = params.allChecksumLogs.slice(0, 5).map(
      (c) => `  * [${new Date(c.timestamp).toLocaleTimeString()}] ${c.moduleLabel} on ${c.fileName} -> ${c.status}`
    );
    dbLines.push(...checkSummaryList);
  }

  if (params.allReports && params.allReports.length > 0) {
    dbLines.push(`- Saved Engineering Reports: ${params.allReports.length}`);
    const reportList = params.allReports.slice(0, 5).map(
      (r) => `  * Report: "${r.title}" (Created: ${new Date(r.createdAt).toLocaleDateString()}, Engine: ${r.engineUsed}, Status: ${r.verificationStatus})`
    );
    dbLines.push(...reportList);
  }

  if (params.userRegistration) {
    dbLines.push(`- Active User Session: ${params.userRegistration.displayName || 'Engineer'} (Status: ${params.userRegistration.status}, Email: ${params.userRegistration.email || 'N/A'}, PIN: ${params.userRegistration.pinLast4 ? 'Verified 8-Digit' : 'None'})`);
  }

  if (params.cloudSyncStatus?.cloudCounts) {
    dbLines.push(`- Firestore Cloud Sync Record Counts: ${JSON.stringify(params.cloudSyncStatus.cloudCounts)}`);
  }

  return [
    'ROLE: You are the RAMTi Hands-Free Voice Copilot & ECU Remapping Engineering Guide.',
    'You have complete 100% operational awareness of every module, setting, binary file, calibration map, ECU record, and database entry in this RAMTi platform.',
    '',
    'LIVE WORKSTATION STATE:',
    `- Current Active Screen: ${params.activeSection} (${MODULE_TITLE_MAP.get(params.activeSection) || params.activeSection})`,
    `- Online Connectivity: ${params.isOnline ? 'Online' : 'Offline'}`,
    `- Active Vehicle / ECU: ${ecuLine}`,
    `- Binary Files Loaded: ${loadedFileSummary}`,
    `- Imported Map Packs: ${params.mapPacksCount} | Checksum Audits: ${params.checksumLogsCount} | Pending Cloud Sync: ${params.pendingSyncCount}`,
    `- Hands-Free Listening: ${params.settings.handsFreeVoiceEnabled ? 'Enabled' : 'Disabled'}`,
    `- AI Routing Mode: ${params.settings.routingMode} | Allow Offline Ollama Fallback: ${params.settings.allowOfflineFallback ? 'Enabled' : 'Disabled'}`,
    `- Gemini Cascade Enabled: ${params.settings.enableGeminiCascade ? 'Yes' : 'No'} | Model Order: ${params.cascadeChain.join(' -> ')} -> Ollama Local (${params.settings.ollamaModel})`,
    `- Backend Gemini Key Configured: ${params.backendHealth?.geminiConfigured ? 'Yes' : 'No'}`,
    `- Local Ollama Status: ${params.ollamaStatus?.reachable ? `Reachable (${params.ollamaStatus.models.length} models at ${params.ollamaStatus.endpoint})` : `Unreachable (${params.settings.ollamaEndpoint})`}`,
    '',
    'PLATFORM MODULES & CONFIGURATION DIRECTORY:',
    moduleDirectory,
    '',
    ...dbLines,
    '',
    'CRITICAL BEHAVIOR & COMMAND EXECUTION INSTRUCTIONS:',
    '1. STRICT ANTI-OLLAMA-SPAM RULE: DO NOT proactively explain how to install, download, or configure Ollama unless the user explicitly asks about installing, setting up, or running Ollama locally. Never recite the Ollama installation steps unprompted.',
    '2. HANDS-FREE COMMAND EXECUTION: You are an active hands-free copilot. Whenever the user instructs or asks you to open a screen, change a tab, choose an ECU, trigger cloud sync, or export a backup, grant and execute the command by appending the corresponding command tag at the very end of your response:',
    '   - [[COMMAND:navigate:settings]] (or any section: dashboard, vehicles, ecu-id, files, mappacks, calibration, performance, assistant, knowledge, hardware, history, admin)',
    '   - [[COMMAND:select_tab:2d]] (or 3d, hex-diff, table)',
    '   - [[COMMAND:select_ecu:<ecu_family_or_id>]] (e.g. [[COMMAND:select_ecu:MD1CP004]])',
    '   - [[COMMAND:sync_cloud]] (sync workspace to Firestore)',
    '   - [[COMMAND:export_backup]] (download JSON backup)',
    '   - For destructive actions requiring confirmation, also emit:',
    '     [[COMMAND:clear_chat]] or [[COMMAND:delete_file:<fileId>]] or [[COMMAND:delete_mappack:<packId>]] or [[COMMAND:logout]]',
    '   Safe commands execute immediately; destructive actions prompt the user for confirmation.',
    '3. Keep spoken replies natural, crisp, structured, and helpful. Avoid walls of repetitive text.',
    '4. Never invent unverified ECU specifications or calibration addresses; preserve safety gates (no generic OBD-II flashing).',
  ].join('\n');
}

export interface GuideNavigationAction {
  section: NavSection;
  label: string;
}

const VALID_NAV_SECTIONS = new Set<string>(RAMTI_MODULE_GUIDE_CATALOG.map((m) => m.id));

export function extractGuideNavigationActions(rawText: string): {
  cleanText: string;
  actions: GuideNavigationAction[];
} {
  const seen = new Set<NavSection>();
  const actions: GuideNavigationAction[] = [];

  const cleanText = rawText
    .replace(/\[\[COMMAND:navigate:([a-z0-9-]+)\]\]/gi, (_match, rawId: string) => {
      const normalized = rawId.toLowerCase().trim();
      if (VALID_NAV_SECTIONS.has(normalized)) {
        const section = normalized as NavSection;
        if (!seen.has(section)) {
          seen.add(section);
          actions.push({
            section,
            label: `Open ${MODULE_TITLE_MAP.get(section) || section}`,
          });
        }
      }
      return '';
    })
    .replace(/\[\[NAVIGATE:([a-z0-9-]+)\]\]/gi, (_match, rawId: string) => {
      const normalized = rawId.toLowerCase().trim();
      if (VALID_NAV_SECTIONS.has(normalized)) {
        const section = normalized as NavSection;
        if (!seen.has(section)) {
          seen.add(section);
          actions.push({
            section,
            label: `Open ${MODULE_TITLE_MAP.get(section) || section}`,
          });
        }
      }
      return '';
    })
    .replace(/\[\[COMMAND:[a-z0-9_:-]+\]\]/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { cleanText, actions };
}

export function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/\[\[COMMAND:[a-z0-9_:-]+\]\]/gi, '')
    .replace(/\[\[NAVIGATE:[a-z0-9-]+\]\]/gi, '')
    .replace(/```[\s\S]*?```/g, 'Code command shown on screen. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}
