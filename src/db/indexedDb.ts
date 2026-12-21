import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AIMessage,
  AppSettings,
  AuditLogEntry,
  BinaryFileRecord,
  CalibrationMapDefinition,
  ChecksumLogEntry,
  MapPackRecord,
  SyncQueueItem,
  TechnicalReport,
  VehicleEcuRecord,
} from '../types/ecu';

interface RamtiDB extends DBSchema {
  ecuRecords: {
    key: string;
    value: VehicleEcuRecord;
    indexes: { 'by-manufacturer': string; 'by-fuel': string };
  };
  binaryFiles: {
    key: string;
    value: BinaryFileRecord;
    indexes: { 'by-role': string };
  };
  calibrationMaps: {
    key: string;
    value: CalibrationMapDefinition;
    indexes: { 'by-fuel': string };
  };
  conversations: {
    key: string;
    value: AIMessage;
    indexes: { 'by-timestamp': string };
  };
  reports: {
    key: string;
    value: TechnicalReport;
    indexes: { 'by-created': string };
  };
  auditLogs: {
    key: string;
    value: AuditLogEntry;
    indexes: { 'by-timestamp': string };
  };
  settings: {
    key: string;
    value: AppSettings;
  };
  syncQueue: {
    key: string;
    value: SyncQueueItem;
  };
  mapPacks: {
    key: string;
    value: MapPackRecord;
    indexes: { 'by-family': string };
  };
  checksumLogs: {
    key: string;
    value: ChecksumLogEntry;
    indexes: { 'by-timestamp': string };
  };
}

const DB_NAME = 'ramti_ecu_platform_v1';
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<RamtiDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<RamtiDB>> {
  if (!dbPromise) {
    dbPromise = openDB<RamtiDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('ecuRecords')) {
          const store = db.createObjectStore('ecuRecords', { keyPath: 'id' });
          store.createIndex('by-manufacturer', 'ecuManufacturer');
          store.createIndex('by-fuel', 'fuelType');
        }
        if (!db.objectStoreNames.contains('binaryFiles')) {
          const store = db.createObjectStore('binaryFiles', { keyPath: 'id' });
          store.createIndex('by-role', 'role');
        }
        if (!db.objectStoreNames.contains('calibrationMaps')) {
          const store = db.createObjectStore('calibrationMaps', { keyPath: 'id' });
          store.createIndex('by-fuel', 'fuelType');
        }
        if (!db.objectStoreNames.contains('conversations')) {
          const store = db.createObjectStore('conversations', { keyPath: 'id' });
          store.createIndex('by-timestamp', 'timestamp');
        }
        if (!db.objectStoreNames.contains('reports')) {
          const store = db.createObjectStore('reports', { keyPath: 'id' });
          store.createIndex('by-created', 'createdAt');
        }
        if (!db.objectStoreNames.contains('auditLogs')) {
          const store = db.createObjectStore('auditLogs', { keyPath: 'id' });
          store.createIndex('by-timestamp', 'timestamp');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
        if (!db.objectStoreNames.contains('syncQueue')) {
          db.createObjectStore('syncQueue', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('mapPacks')) {
          const store = db.createObjectStore('mapPacks', { keyPath: 'id' });
          store.createIndex('by-family', 'ecuFamily');
        }
        if (!db.objectStoreNames.contains('checksumLogs')) {
          const store = db.createObjectStore('checksumLogs', { keyPath: 'id' });
          store.createIndex('by-timestamp', 'timestamp');
        }
      },
    });
  }
  return dbPromise;
}

export const DEFAULT_SETTINGS: AppSettings = {
  preferredGeminiModel: 'gemini-helium',
  enableGeminiCascade: true,
  defaultThinkingLevel: 'medium',
  routingMode: 'auto',
  ollamaEndpoint: 'http://127.0.0.1:11434',
  ollamaModel: 'llama3.1:8b',
  allowOfflineFallback: true,
  voiceAutoSpeak: true,
  handsFreeVoiceEnabled: true,
  geminiVoiceName: 'Kore',
  updatedAt: new Date().toISOString(),
};

export async function loadSettings(): Promise<AppSettings> {
  const db = await getDb();
  const saved = await db.get('settings', 'app');
  return saved ? { ...DEFAULT_SETTINGS, ...saved } : DEFAULT_SETTINGS;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDb();
  await db.put('settings', { ...settings, updatedAt: new Date().toISOString() }, 'app');
}

export async function listEcuRecords(): Promise<VehicleEcuRecord[]> {
  const db = await getDb();
  return db.getAll('ecuRecords');
}

export async function putEcuRecord(record: VehicleEcuRecord): Promise<void> {
  const db = await getDb();
  await db.put('ecuRecords', record);
  await enqueueSyncItem('ecuRecord', record.id, 'upsert');
}

export async function listBinaryFiles(): Promise<BinaryFileRecord[]> {
  const db = await getDb();
  return db.getAll('binaryFiles');
}

export async function putBinaryFile(file: BinaryFileRecord): Promise<void> {
  const db = await getDb();
  await db.put('binaryFiles', file);
  await enqueueSyncItem('binaryFileMetadata', file.id, 'upsert');
}

export async function deleteBinaryFile(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('binaryFiles', id);
  await enqueueSyncItem('binaryFileMetadata', id, 'delete');
}

export async function listCalibrationMaps(): Promise<CalibrationMapDefinition[]> {
  const db = await getDb();
  return db.getAll('calibrationMaps');
}

export async function putCalibrationMap(map: CalibrationMapDefinition): Promise<void> {
  const db = await getDb();
  await db.put('calibrationMaps', map);
}

export async function listMessages(): Promise<AIMessage[]> {
  const db = await getDb();
  const all = await db.getAll('conversations');
  return all.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

export async function putMessage(message: AIMessage): Promise<void> {
  const db = await getDb();
  await db.put('conversations', message);
}

export async function clearMessages(): Promise<void> {
  const db = await getDb();
  await db.clear('conversations');
}

export async function listReports(): Promise<TechnicalReport[]> {
  const db = await getDb();
  const all = await db.getAll('reports');
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function putReport(report: TechnicalReport): Promise<void> {
  const db = await getDb();
  await db.put('reports', report);
  await enqueueSyncItem('technicalReport', report.id, 'upsert');
}

export async function listAuditLogs(): Promise<AuditLogEntry[]> {
  const db = await getDb();
  const all = await db.getAll('auditLogs');
  return all.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export async function appendAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): Promise<AuditLogEntry> {
  const db = await getDb();
  const full: AuditLogEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  await db.put('auditLogs', full);
  return full;
}

export async function enqueueSyncItem(
  entityType: string,
  entityId: string,
  operation: 'upsert' | 'delete'
): Promise<void> {
  const db = await getDb();
  const item: SyncQueueItem = {
    id: `${entityType}:${entityId}`,
    entityType,
    entityId,
    operation,
    localUpdatedAt: new Date().toISOString(),
    status: 'pending-firebase-setup',
  };
  await db.put('syncQueue', item);
}

export async function listSyncQueue(): Promise<SyncQueueItem[]> {
  const db = await getDb();
  return db.getAll('syncQueue');
}

export async function markSyncQueueSynced(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('syncQueue', 'readwrite');
  const all = await tx.store.getAll();
  for (const item of all) {
    if (item.status !== 'synced') {
      await tx.store.put({
        ...item,
        status: 'synced',
        localUpdatedAt: new Date().toISOString(),
      });
    }
  }
  await tx.done;
}

export async function listMapPacks(): Promise<MapPackRecord[]> {
  const db = await getDb();
  const all = await db.getAll('mapPacks');
  return all.sort((a, b) => b.importedAt.localeCompare(a.importedAt));
}

export async function putMapPack(pack: MapPackRecord): Promise<void> {
  const db = await getDb();
  await db.put('mapPacks', pack);
  await enqueueSyncItem('mapPack', pack.id, 'upsert');
}

export async function deleteMapPack(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('mapPacks', id);
  await enqueueSyncItem('mapPack', id, 'delete');
}

export async function listChecksumLogs(): Promise<ChecksumLogEntry[]> {
  const db = await getDb();
  const all = await db.getAll('checksumLogs');
  return all.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export async function appendChecksumLog(
  entry: Omit<ChecksumLogEntry, 'id' | 'timestamp'>
): Promise<ChecksumLogEntry> {
  const db = await getDb();
  const full: ChecksumLogEntry = {
    id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  await db.put('checksumLogs', full);
  return full;
}

export async function exportLocalBackupJson(): Promise<string> {
  const db = await getDb();
  const [
    ecuRecords,
    filesRaw,
    calibrationMaps,
    conversations,
    reports,
    auditLogs,
    settings,
    syncQueue,
    mapPacks,
    checksumLogs,
  ] = await Promise.all([
    db.getAll('ecuRecords'),
    db.getAll('binaryFiles'),
    db.getAll('calibrationMaps'),
    db.getAll('conversations'),
    db.getAll('reports'),
    db.getAll('auditLogs'),
    loadSettings(),
    db.getAll('syncQueue'),
    db.getAll('mapPacks'),
    db.getAll('checksumLogs'),
  ]);

  // Exclude raw binary buffers from JSON backup while preserving SHA-256 hashes and metadata
  const binaryFileMetadata = filesRaw.map(({ data: _omit, ...meta }) => meta);

  return JSON.stringify(
    {
      schemaVersion: '1.1.0',
      platform: 'RAMTi ECU Remapping Platform',
      exportedAt: new Date().toISOString(),
      ecuRecords,
      binaryFileMetadata,
      calibrationMaps,
      mapPacks,
      checksumLogs,
      conversations,
      reports,
      auditLogs,
      settings: { ...settings, customLogoDataUrl: undefined },
      syncQueue,
    },
    null,
    2
  );
}
