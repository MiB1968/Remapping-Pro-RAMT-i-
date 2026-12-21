export type NavSection =
  | 'dashboard'
  | 'vehicles'
  | 'ecu-id'
  | 'files'
  | 'mappacks'
  | 'calibration'
  | 'performance'
  | 'assistant'
  | 'knowledge'
  | 'hardware'
  | 'history'
  | 'settings'
  | 'admin';

export type FuelType = 'gasoline' | 'diesel';

export type EcuManufacturer =
  | 'Bosch'
  | 'Denso'
  | 'Delphi'
  | 'Continental'
  | 'Siemens / VDO'
  | 'Other';

export type VerificationStatus = 'verified' | 'partial' | 'unverified';

export type FileCategory = 'BIN' | 'FULL_FLASH' | 'EEPROM' | 'OTHER';

export interface VehicleEcuRecord {
  id: string;
  manufacturer: string; // e.g., VAG, Toyota, Ford, BMW, Isuzu
  brand: string;
  model: string;
  productionYear: string;
  engineCode: string;
  displacement: string;
  fuelType: FuelType;
  ecuManufacturer: EcuManufacturer;
  ecuFamily: string;
  hardwareNumber: string;
  softwareVersion: string;
  protocol: string;
  flashSizeBytes?: number;
  verificationStatus: VerificationStatus;
  sourceReference: string;
  documentVersion: string;
  notes: string;
}

export interface BinaryFileRecord {
  id: string;
  fileName: string;
  category: FileCategory;
  role: 'original' | 'comparison';
  sizeBytes: number;
  sha256: string;
  entropy: number;
  uploadedAt: string;
  ecuRecordId?: string;
  vehicleLabel?: string;
  detectedSignatures: string[];
  detectedEcuHint?: string;
  isSyntheticSample: boolean;
  data?: ArrayBuffer;
  notes?: string;
}

export interface CalibrationMapDefinition {
  id: string;
  name: string;
  fuelType: FuelType;
  category:
    | 'Fuel'
    | 'Ignition'
    | 'Airflow'
    | 'Throttle'
    | 'Lambda'
    | 'Injection'
    | 'Rail Pressure'
    | 'Boost'
    | 'Torque';
  xAxisLabel: string;
  xAxisUnit: string;
  xAxisValues: number[];
  yAxisLabel: string;
  yAxisUnit: string;
  yAxisValues: number[];
  zUnit: string;
  definitionStatus: 'verified' | 'partial' | 'unverified-sandbox';
  sourceReference: string;
  dataOffsetHex: string;
  dataType: 'uint16LE' | 'uint16BE' | 'uint8';
  factor: number;
  offset: number;
  originalValues: number[][];
  comparisonValues: number[][];
  notes: string;
}

export type DataProvenance = 'measured' | 'calculated' | 'simulated';

export interface PerformancePoint {
  rpm: number;
  origTorqueNm: number;
  compTorqueNm: number;
  origPowerKw: number;
  compPowerKw: number;
  origBoostBar: number;
  compBoostBar: number;
  origAirflowGps: number;
  compAirflowGps: number;
  origTempC: number;
  compTempC: number;
  origFuelMetric: number; // Lambda (gasoline) or Rail Pressure bar (diesel)
  compFuelMetric: number;
  provenance: DataProvenance;
}

export type AIEngine = 'gemini' | 'ollama';

export type AllowedGeminiModelId =
  | 'gemini-helium'
  | 'gemini-4-hydrogen'
  | 'gemini-3.5-flash-lite';

export type GeminiVoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export interface CascadeAttemptLog {
  engine: AIEngine;
  model: string;
  status: 'success' | 'exhausted' | 'unavailable' | 'skipped' | 'failed';
  reason?: string;
}

export type AITaskType =
  | 'advanced_reasoning'
  | 'ecu_identification'
  | 'documentation_analysis'
  | 'calibration_interpretation'
  | 'report_generation'
  | 'offline_local_qa'
  | 'private_doc_processing';

export interface AIMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  engineUsed?: AIEngine;
  modelUsed?: string;
  taskType: AITaskType;
  timestamp: string;
  verificationNotice?: string;
  failoverTrail?: CascadeAttemptLog[];
  structuredData?: Record<string, unknown>;
}

export interface TechnicalReport {
  id: string;
  title: string;
  createdAt: string;
  engineUsed: AIEngine;
  modelUsed: string;
  projectName: string;
  fileHashes: string[];
  contentMarkdown: string;
  verificationStatus: 'draft-requires-review' | 'reviewed';
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: string;
  module: NavSection;
  detail: string;
  engine?: AIEngine;
  integrityHash?: string;
}

export interface HardwareInterfaceSpec {
  id: string;
  deviceName: string;
  vendor: string;
  category: 'Diagnostic Scan' | 'Bench/Boot Programmer' | 'OBD Flasher' | 'J2534 Pass-Thru';
  supportedProtocols: string[];
  compatibleEcuFamilies: string[];
  capabilities: {
    diagnosticComm: boolean;
    ecuIdentification: boolean;
    readOperation: boolean;
    binaryTransfer: boolean;
    calibrationAnalysis: boolean;
    programmingFlashing: 'validated-external-only' | 'not-supported' | 'blocked-safety-gate';
  };
  safetyNotes: string;
}

export interface AppSettings {
  preferredGeminiModel: AllowedGeminiModelId;
  enableGeminiCascade: boolean;
  defaultThinkingLevel: 'minimal' | 'low' | 'medium' | 'high';
  routingMode: 'auto' | 'gemini-only' | 'ollama-only';
  ollamaEndpoint: string;
  ollamaModel: string;
  allowOfflineFallback: boolean;
  voiceAutoSpeak: boolean;
  handsFreeVoiceEnabled: boolean;
  geminiVoiceName: GeminiVoiceName;
  customLogoDataUrl?: string;
  updatedAt: string;
}

export type SystemCommandType =
  | 'navigate'
  | 'select_ecu'
  | 'select_tab'
  | 'sync_cloud'
  | 'export_backup'
  | 'toggle_handsfree'
  | 'clear_chat'
  | 'delete_file'
  | 'delete_mappack'
  | 'logout';

export interface SystemCommand {
  id: string;
  type: SystemCommandType;
  payload?: Record<string, string>;
  label: string;
  requiresConfirmation: boolean;
  confirmationPrompt?: string;
  executed?: boolean;
}

export interface SyncQueueItem {
  id: string;
  entityType: string;
  entityId: string;
  operation: 'upsert' | 'delete';
  localUpdatedAt: string;
  status: 'pending-firebase-setup' | 'synced' | 'conflict';
}

export type MapPackSourceKind =
  | 'taxonomy-preview'
  | 'imported-a2l'
  | 'imported-json'
  | 'imported-csv';

export interface MapPackEntry {
  id: string;
  name: string;
  addressHex?: string;
  dimensions?: string;
  dataType?: string;
  unit?: string;
  factor?: number;
  offset?: number;
  description?: string;
  status: 'imported-verified' | 'imported-no-address';
}

export interface MapPackFolder {
  id: string;
  name: string;
  previewCount?: number;
  entries: MapPackEntry[];
}

export interface MapPackRecord {
  id: string;
  name: string;
  ecuFamily: string;
  sourceKind: MapPackSourceKind;
  sourceFileName?: string;
  sourceSha256?: string;
  importedAt: string;
  folders: MapPackFolder[];
  notes: string;
}

export type ChecksumAlgorithm =
  | 'crc32'
  | 'sum8'
  | 'sum16le'
  | 'sum16be'
  | 'sum32le'
  | 'sum32be';

export interface ChecksumModuleSpec {
  id: string;
  label: string;
  vendor: string;
  kind: 'standard-client' | 'proprietary-gated';
  supportedAlgorithms: ChecksumAlgorithm[];
  notes: string;
}

export interface ChecksumLogEntry {
  id: string;
  fileName: string;
  sizeBytes: number;
  moduleId: string;
  moduleLabel: string;
  algorithm?: ChecksumAlgorithm;
  sha256: string;
  crc32Hex: string;
  status: 'verified' | 'mismatch' | 'modified-ready' | 'requires-external-plugin';
  rangeSummary?: string;
  computedValueHex?: string;
  storedValueHex?: string;
  notes: string;
  timestamp: string;
}

export type RegistrationStatus =
  | 'trial'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'revoked';

export interface RegistrationRecord {
  ownerId: string;
  email: string;
  displayName: string;
  workshopName: string;
  status: RegistrationStatus;
  pinHash?: string;
  pinLast4?: string;
  trialStartedAtMs: number | null;
  extraTrialMs: number;
  updatedAtMs: number | null;
  reviewedAtMs?: number | null;
  reviewedBy?: string;
  reviewNote?: string;
}

export interface TrialStatus {
  totalDurationMs: number;
  expiresAtMs: number | null;
  remainingMs: number;
  isExpired: boolean;
  isWarning: boolean;
  formattedRemaining: string;
}

export type AccessMode =
  | 'signed-out'
  | 'loading-registration'
  | 'super-admin'
  | 'approved'
  | 'trial-active'
  | 'gate-expired'
  | 'gate-pending'
  | 'gate-rejected'
  | 'gate-revoked';

export interface AccessState {
  mode: AccessMode;
  canAccessWorkstation: boolean;
  isSuperAdmin: boolean;
  canCreateSuperAdmins: boolean;
  reason: string;
  trial: TrialStatus;
}

export type SuperAdminRoleStatus = 'active' | 'suspended';
export type SuperAdminInviteStatus = 'pending' | 'claimed' | 'revoked';

export interface SuperAdminRecord {
  ownerId: string;
  email: string;
  displayName: string;
  workshopName: string;
  role: 'super-admin';
  status: SuperAdminRoleStatus;
  canCreateSuperAdmins: boolean;
  grantedBy: string;
  grantedByUid: string;
  inviteId?: string;
  createdAtMs: number | null;
  updatedAtMs: number | null;
}

export interface SuperAdminInviteRecord {
  inviteId: string;
  email: string;
  displayName: string;
  workshopName: string;
  status: SuperAdminInviteStatus;
  canCreateSuperAdmins: boolean;
  invitedBy: string;
  invitedByUid: string;
  claimedUid?: string;
  claimedAtMs?: number | null;
  createdAtMs: number | null;
  updatedAtMs: number | null;
}

