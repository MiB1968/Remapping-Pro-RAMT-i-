import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  ChecksumLogEntry,
  MapPackRecord,
  TechnicalReport,
  VehicleEcuRecord,
} from '../types/ecu';
import { OperationType, db, handleFirestoreError } from './firebase';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

function clamp(raw: string | undefined, maxLen: number, fallback = ''): string {
  const val = (raw ?? fallback).trim();
  if (!val && fallback) return fallback.slice(0, maxLen);
  return val.slice(0, maxLen);
}

function sanitizeSha256(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const lower = raw.trim().toLowerCase();
  return /^[a-f0-9]{64}$/.test(lower) ? lower : undefined;
}

export async function ensureUserProfile(user: User): Promise<void> {
  if (!user.uid || !user.email || !user.emailVerified) return;
  const path = `users/${user.uid}/private/profile`;
  const ref = doc(db, path);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        email: clamp(user.email, 254),
        displayName: clamp(user.displayName || user.email.split('@')[0], 120, 'RAMTi Engineer'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      const nextName = clamp(user.displayName || user.email.split('@')[0], 120, 'RAMTi Engineer');
      if (existing.displayName !== nextName || existing.email !== clamp(user.email, 254)) {
        await updateDoc(ref, {
          email: clamp(user.email, 254),
          displayName: nextName,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pushEcuRecordToCloud(
  userId: string,
  record: VehicleEcuRecord
): Promise<void> {
  const id = sanitizeId(record.id);
  const path = `users/${userId}/ecuRecords/${id}`;
  const ref = doc(db, path);
  try {
    const existing = await getDoc(ref);
    const body = {
      manufacturer: clamp(record.manufacturer, 100, 'Unknown'),
      brand: clamp(record.brand, 100, 'Unknown'),
      model: clamp(record.model, 120, 'Unknown'),
      productionYear: clamp(record.productionYear, 32, 'N/A'),
      engineCode: clamp(record.engineCode, 80, 'N/A'),
      displacement: clamp(record.displacement, 64, 'N/A'),
      fuelType: record.fuelType === 'gasoline' ? 'gasoline' : 'diesel',
      ecuManufacturer: record.ecuManufacturer,
      ecuFamily: clamp(record.ecuFamily, 120, 'Unknown'),
      hardwareNumber: clamp(record.hardwareNumber, 120, 'Unknown'),
      softwareVersion: clamp(record.softwareVersion, 120, 'Unknown'),
      protocol: clamp(record.protocol, 120, 'CAN / UDS'),
      verificationStatus: record.verificationStatus,
      sourceReference: clamp(record.sourceReference, 240, 'RAMTi Local Catalog'),
      documentVersion: clamp(record.documentVersion, 64, '1.0'),
      notes: clamp(record.notes, 2000),
      updatedAt: serverTimestamp(),
    };
    if (!existing.exists()) {
      await setDoc(ref, { ...body, ownerId: userId, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, body);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pushMapPackSummaryToCloud(
  userId: string,
  pack: MapPackRecord
): Promise<void> {
  if (pack.sourceKind === 'taxonomy-preview') return;
  const id = sanitizeId(pack.id);
  const path = `users/${userId}/mapPacks/${id}`;
  const ref = doc(db, path);
  const entryCount = pack.folders.reduce((sum, f) => sum + f.entries.length, 0);
  const folderNames = pack.folders
    .slice(0, 60)
    .map((f) => clamp(f.name, 200, 'Unnamed Folder'));
  const sha = sanitizeSha256(pack.sourceSha256);

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      const payload: Record<string, unknown> = {
        ownerId: userId,
        name: clamp(pack.name, 160, 'Imported Map Pack'),
        ecuFamily: clamp(pack.ecuFamily, 80, 'UNKNOWN'),
        sourceKind: pack.sourceKind,
        sourceFileName: clamp(pack.sourceFileName || `${pack.name}.bin`, 200),
        folderCount: Math.min(500, pack.folders.length),
        entryCount: Math.min(50000, entryCount),
        notes: clamp(pack.notes, 2000),
        folderNames,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (sha) payload.sourceSha256 = sha;
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, {
        name: clamp(pack.name, 160, 'Imported Map Pack'),
        ecuFamily: clamp(pack.ecuFamily, 80, 'UNKNOWN'),
        notes: clamp(pack.notes, 2000),
        folderCount: Math.min(500, pack.folders.length),
        entryCount: Math.min(50000, entryCount),
        folderNames,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pushReportToCloud(
  userId: string,
  report: TechnicalReport
): Promise<void> {
  const id = sanitizeId(report.id);
  const path = `users/${userId}/reports/${id}`;
  const ref = doc(db, path);
  const fileHashes = report.fileHashes
    .slice(0, 20)
    .map((h) => clamp(h, 200))
    .filter(Boolean);

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: userId,
        title: clamp(report.title, 200, 'RAMTi Technical Report'),
        engineUsed: report.engineUsed === 'ollama' ? 'ollama' : 'gemini',
        modelUsed: clamp(report.modelUsed, 100, 'gemini-helium'),
        projectName: clamp(report.projectName, 160, 'RAMTi Project'),
        fileHashes,
        contentMarkdown: clamp(report.contentMarkdown, 50000, 'Empty report'),
        verificationStatus: 'draft-requires-review',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (existing.data().verificationStatus !== 'reviewed') {
      await updateDoc(ref, {
        title: clamp(report.title, 200, 'RAMTi Technical Report'),
        contentMarkdown: clamp(report.contentMarkdown, 50000, 'Empty report'),
        verificationStatus: report.verificationStatus,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pushChecksumLogToCloud(
  userId: string,
  log: ChecksumLogEntry
): Promise<void> {
  const sha = sanitizeSha256(log.sha256);
  if (!sha || !/^0x[0-9A-F]{8}$/.test(log.crc32Hex)) return;
  const id = sanitizeId(log.id);
  const path = `users/${userId}/checksumLogs/${id}`;
  const ref = doc(db, path);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) return;
    await setDoc(ref, {
      ownerId: userId,
      fileName: clamp(log.fileName, 200, 'unknown.bin'),
      sizeBytes: Math.max(0, Math.min(268435456, Math.floor(log.sizeBytes))),
      moduleId: clamp(log.moduleId, 80, 'generic-integrity'),
      moduleLabel: clamp(log.moduleLabel, 120, 'Generic File Integrity'),
      sha256: sha,
      crc32Hex: log.crc32Hex,
      status: log.status,
      notes: clamp(log.notes, 1000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchCloudWorkspaceCounts(userId: string): Promise<{
  ecuRecords: number;
  mapPacks: number;
  reports: number;
  checksumLogs: number;
}> {
  const countScoped = async (subcollection: string) => {
    const path = `users/${userId}/${subcollection}`;
    try {
      const q = query(
        collection(db, path),
        where('ownerId', '==', userId),
        limit(50)
      );
      const snap = await getDocs(q);
      return snap.size;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  };

  const [ecuRecords, mapPacks, reports, checksumLogs] = await Promise.all([
    countScoped('ecuRecords'),
    countScoped('mapPacks'),
    countScoped('reports'),
    countScoped('checksumLogs'),
  ]);

  return { ecuRecords, mapPacks, reports, checksumLogs };
}

export async function syncLocalWorkspaceToCloud(params: {
  userId: string;
  ecuRecords: VehicleEcuRecord[];
  mapPacks: MapPackRecord[];
  reports: TechnicalReport[];
  checksumLogs: ChecksumLogEntry[];
}): Promise<{ syncedCount: number }> {
  let syncedCount = 0;

  for (const rec of params.ecuRecords.slice(0, 20)) {
    await pushEcuRecordToCloud(params.userId, rec);
    syncedCount++;
  }
  for (const pack of params.mapPacks.slice(0, 15)) {
    if (pack.sourceKind !== 'taxonomy-preview') {
      await pushMapPackSummaryToCloud(params.userId, pack);
      syncedCount++;
    }
  }
  for (const rep of params.reports.slice(0, 15)) {
    await pushReportToCloud(params.userId, rep);
    syncedCount++;
  }
  for (const log of params.checksumLogs.slice(0, 25)) {
    await pushChecksumLogToCloud(params.userId, log);
    syncedCount++;
  }

  return { syncedCount };
}
