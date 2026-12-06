import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  DatasetKey,
  DatasetMetaDoc,
  DatasetRowMap,
  SourceType,
  SyncLogItem,
  WorkspaceDoc,
} from '../types/operations';

export const CHUNK_SIZE = 120;
const CHUNK_SIZE_CANDIDATES = [120, 80, 40, 20, 10, 5, 1];
const MAX_CHUNK_BYTES = 750_000;
const MAX_BATCH_OPS = 80;
const MAX_BATCH_BYTES = 3_000_000;
const CHUNK_READ_BATCH_SIZE = 20;

export function getBaseSourceHash(hash?: string | null): string {
  if (!hash) return '';
  const idx = hash.indexOf(':');
  return idx >= 0 ? hash.slice(0, idx) : hash;
}

export function makeEditedSourceHash(baseOrCurrentHash?: string | null): string {
  const base = (getBaseSourceHash(baseOrCurrentHash) || 'manual').slice(0, 96);
  return `${base}:edited:${Date.now()}`.slice(0, 128);
}

export function getWorkspaceIdForUser(uid: string): string {
  return `ws_${uid.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export async function ensureUserWorkspace(user: User): Promise<WorkspaceDoc & { id: string }> {
  const workspaceId = getWorkspaceIdForUser(user.uid);
  const wsRef = doc(db, 'workspaces', workspaceId);

  try {
    const snap = await getDoc(wsRef);
    if (snap.exists()) {
      const data = snap.data() as WorkspaceDoc;
      return { id: workspaceId, ...data };
    }

    const newWs: WorkspaceDoc = {
      ownerId: user.uid,
      name: 'Operação VIVO MT-MS / VCO',
      autoSync: true,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(wsRef, newWs);
    return {
      id: workspaceId,
      ownerId: user.uid,
      name: newWs.name,
      autoSync: newWs.autoSync,
      status: 'active',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}`);
  }
}

export async function updateWorkspaceAutoSync(
  workspaceId: string,
  name: string,
  autoSync: boolean
): Promise<void> {
  const path = `workspaces/${workspaceId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId), {
      name: name.slice(0, 100) || 'Operação VIVO MT-MS / VCO',
      autoSync,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeWorkspaceCloudState(
  workspaceId: string,
  ownerId: string,
  onWorkspace: (ws: WorkspaceDoc | null) => void,
  onDatasetMetas: (metas: Partial<Record<DatasetKey, DatasetMetaDoc>>) => void,
  onSyncLogs: (logs: SyncLogItem[]) => void
): Unsubscribe {
  const wsPath = `workspaces/${workspaceId}`;
  const unsubWs = onSnapshot(
    doc(db, 'workspaces', workspaceId),
    (snap) => {
      onWorkspace(snap.exists() ? (snap.data() as WorkspaceDoc) : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, wsPath);
    }
  );

  const datasetsPath = `workspaces/${workspaceId}/datasets`;
  const datasetsQ = query(
    collection(db, datasetsPath),
    where('ownerId', '==', ownerId)
  );
  const unsubDatasets = onSnapshot(
    datasetsQ,
    (snap) => {
      const next: Partial<Record<DatasetKey, DatasetMetaDoc>> = {};
      snap.forEach((d) => {
        const data = d.data() as DatasetMetaDoc;
        const ts = data.updatedAt as { toMillis?: () => number } | undefined;
        next[data.datasetKey] = {
          ...data,
          updatedAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
        };
      });
      onDatasetMetas(next);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, datasetsPath);
    }
  );

  const logsPath = `workspaces/${workspaceId}/syncLogs`;
  const logsQ = query(
    collection(db, logsPath),
    where('ownerId', '==', ownerId),
    orderBy('createdAt', 'desc'),
    limit(25)
  );
  const unsubLogs = onSnapshot(
    logsQ,
    (snap) => {
      const list: SyncLogItem[] = [];
      snap.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        const ts = data.createdAt as { toMillis?: () => number } | undefined;
        list.push({
          id: d.id,
          ownerId: String(data.ownerId || ''),
          workspaceId: String(data.workspaceId || ''),
          datasetKey: data.datasetKey as DatasetKey,
          action: data.action as SyncLogItem['action'],
          summary: String(data.summary || ''),
          rowCount: Number(data.rowCount || 0),
          createdAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
        });
      });
      onSyncLogs(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, logsPath);
    }
  );

  return () => {
    unsubWs();
    unsubDatasets();
    unsubLogs();
  };
}

export async function loadDatasetRowsFromCloud<K extends DatasetKey>(
  workspaceId: string,
  _ownerId: string,
  datasetKey: K,
  expectedChunkCount?: number
): Promise<DatasetRowMap[K][]> {
  const metaPath = `workspaces/${workspaceId}/datasets/${datasetKey}`;
  const chunksPath = `${metaPath}/chunks`;

  let chunkCount =
    typeof expectedChunkCount === 'number' && Number.isFinite(expectedChunkCount)
      ? Math.max(0, Math.floor(expectedChunkCount))
      : -1;

  if (chunkCount < 0) {
    try {
      const metaSnap = await getDoc(doc(db, 'workspaces', workspaceId, 'datasets', datasetKey));
      if (!metaSnap.exists()) {
        return [];
      }
      const metaData = metaSnap.data() as DatasetMetaDoc;
      chunkCount = Math.max(0, Number(metaData.chunkCount || 0));
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, metaPath);
    }
  }

  if (chunkCount === 0) {
    return [];
  }

  const rows: DatasetRowMap[K][] = [];
  for (let start = 0; start < chunkCount; start += CHUNK_READ_BATCH_SIZE) {
    const end = Math.min(start + CHUNK_READ_BATCH_SIZE, chunkCount);
    const indices: number[] = [];
    for (let i = start; i < end; i++) {
      indices.push(i);
    }

    const snaps = await Promise.all(
      indices.map(async (i) => {
        const chunkPath = `${chunksPath}/chunk_${i}`;
        try {
          return await getDoc(doc(db, chunksPath, `chunk_${i}`));
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, chunkPath);
        }
      })
    );

    for (const docSnap of snaps) {
      if (docSnap && docSnap.exists()) {
        const data = docSnap.data() as { rows?: DatasetRowMap[K][] };
        if (Array.isArray(data.rows)) {
          rows.push(...data.rows);
        }
      }
    }
  }

  return rows;
}

function sanitizeHeaders(headers: string[]): string[] {
  return headers
    .map((h) => String(h || '').trim().slice(0, 110))
    .filter(Boolean)
    .slice(0, 60);
}

function sanitizeRowForFirestore<T extends object>(row: T): T {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
    if (v === undefined || v === null) {
      clean[k] = '';
    } else if (typeof v === 'number') {
      clean[k] = Number.isFinite(v) ? v : 0;
    } else if (typeof v === 'boolean' || typeof v === 'string') {
      clean[k] = v;
    } else {
      clean[k] = String(v);
    }
  }
  return clean as T;
}

export async function saveDatasetToCloud<K extends DatasetKey>(params: {
  workspaceId: string;
  ownerId: string;
  datasetKey: K;
  rows: DatasetRowMap[K][];
  headers: string[];
  sourceName: string;
  sourceType: SourceType;
  sourceHash: string;
  externalUrl?: string;
  action: SyncLogItem['action'];
  summary: string;
  knownMeta?: DatasetMetaDoc | null;
}): Promise<void> {
  const {
    workspaceId,
    ownerId,
    datasetKey,
    rows,
    headers,
    sourceName,
    sourceType,
    sourceHash,
    externalUrl = '',
    action,
    summary,
    knownMeta,
  } = params;

  const metaRef = doc(db, 'workspaces', workspaceId, 'datasets', datasetKey);
  const chunksPath = `workspaces/${workspaceId}/datasets/${datasetKey}/chunks`;

  try {
    let metaExists = false;
    let prevChunkCount = 0;
    if (knownMeta !== undefined) {
      metaExists = knownMeta !== null;
      prevChunkCount = knownMeta ? Math.max(0, Number(knownMeta.chunkCount || 0)) : 0;
    } else {
      const existingMeta = await getDoc(metaRef);
      metaExists = existingMeta.exists();
      prevChunkCount = metaExists
        ? Math.max(0, Number((existingMeta.data() as DatasetMetaDoc).chunkCount || 0))
        : 0;
    }

    const sanitizedRows = rows.map((r) => sanitizeRowForFirestore(r));

    // Start at CHUNK_SIZE (120, max permitted by firestore.rules) and shrink uniformly if a chunk approaches 1 MiB
    let effectiveChunkSize = CHUNK_SIZE;
    for (const candidate of CHUNK_SIZE_CANDIDATES) {
      effectiveChunkSize = candidate;
      let fitsAll = true;
      for (let i = 0; i < sanitizedRows.length; i += candidate) {
        const slice = sanitizedRows.slice(i, i + candidate);
        if (JSON.stringify(slice).length + 512 > MAX_CHUNK_BYTES) {
          fitsAll = false;
          break;
        }
      }
      if (fitsAll) break;
    }

    const chunkCount = Math.ceil(sanitizedRows.length / effectiveChunkSize);

    const safeHeaders = sanitizeHeaders(headers);
    const baseMeta = {
      ownerId,
      workspaceId,
      datasetKey,
      sourceName: sourceName.slice(0, 180) || `${datasetKey}.csv`,
      sourceType,
      sourceHash: sourceHash.slice(0, 128) || 'manual',
      externalUrl: externalUrl.slice(0, 500),
      rowCount: sanitizedRows.length,
      chunkCount,
      headers: safeHeaders,
      updatedAt: serverTimestamp(),
    };

    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const logRef = doc(db, 'workspaces', workspaceId, 'syncLogs', logId);
    const logPayload = {
      ownerId,
      workspaceId,
      datasetKey,
      action,
      summary: summary.slice(0, 240) || 'Sincronização em nuvem',
      rowCount: sanitizedRows.length,
      createdAt: serverTimestamp(),
    };

    let batch = writeBatch(db);
    let opsInBatch = 0;
    let bytesInBatch = 0;

    const commitAndResetBatch = async () => {
      if (opsInBatch === 0) return;
      await batch.commit();
      batch = writeBatch(db);
      opsInBatch = 0;
      bytesInBatch = 0;
    };

    // Always commit metaRef in the first batch so chunk rules (existsAfter on metaRef) succeed
    if (metaExists) {
      batch.update(metaRef, baseMeta);
    } else {
      batch.set(metaRef, {
        ...baseMeta,
        createdAt: serverTimestamp(),
      });
    }
    opsInBatch += 1;
    bytesInBatch += 1024;

    for (let i = 0; i < chunkCount; i++) {
      const slice = sanitizedRows.slice(i * effectiveChunkSize, (i + 1) * effectiveChunkSize);
      const chunkBytes = JSON.stringify(slice).length + 256;

      if (
        opsInBatch >= MAX_BATCH_OPS ||
        (opsInBatch > 0 && bytesInBatch + chunkBytes > MAX_BATCH_BYTES)
      ) {
        await commitAndResetBatch();
      }

      const chunkRef = doc(db, chunksPath, `chunk_${i}`);
      batch.set(chunkRef, {
        ownerId,
        workspaceId,
        datasetKey,
        chunkIndex: i,
        rows: slice,
        updatedAt: serverTimestamp(),
      });
      opsInBatch += 1;
      bytesInBatch += chunkBytes;
    }

    // Remove obsolete chunks if new dataset has fewer chunks (deterministic IDs avoid >128 MiB collection scan)
    for (let i = chunkCount; i < prevChunkCount; i++) {
      if (opsInBatch >= MAX_BATCH_OPS) {
        await commitAndResetBatch();
      }
      batch.delete(doc(db, chunksPath, `chunk_${i}`));
      opsInBatch += 1;
      bytesInBatch += 128;
    }

    if (opsInBatch >= MAX_BATCH_OPS) {
      await commitAndResetBatch();
    }

    batch.set(logRef, logPayload);
    opsInBatch += 1;

    await commitAndResetBatch();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `workspaces/${workspaceId}/datasets/${datasetKey}`
    );
  }
}

export async function updateDatasetRowInCloud<K extends DatasetKey>(params: {
  workspaceId: string;
  ownerId: string;
  datasetKey: K;
  allRows: DatasetRowMap[K][];
  rowIndex: number;
  summary: string;
  action: 'row_edit' | 'row_add';
  fallbackHeaders?: string[];
  fallbackSourceName?: string;
  fallbackSourceType?: SourceType;
  fallbackSourceHash?: string;
  fallbackExternalUrl?: string;
}): Promise<string> {
  const {
    workspaceId,
    ownerId,
    datasetKey,
    allRows,
    rowIndex,
    summary,
    action,
    fallbackHeaders = [],
    fallbackSourceName,
    fallbackSourceType = 'local_file',
    fallbackSourceHash = 'edited',
    fallbackExternalUrl = '',
  } = params;

  const metaRef = doc(db, 'workspaces', workspaceId, 'datasets', datasetKey);

  try {
    const existingMeta = await getDoc(metaRef);
    if (!existingMeta.exists()) {
      const nextHash = makeEditedSourceHash(fallbackSourceHash);
      await saveDatasetToCloud({
        workspaceId,
        ownerId,
        datasetKey,
        rows: allRows,
        headers: fallbackHeaders,
        sourceName: fallbackSourceName || `${datasetKey}.csv`,
        sourceType: fallbackSourceType,
        sourceHash: nextHash,
        externalUrl: fallbackExternalUrl,
        action,
        summary,
      });
      return nextHash;
    }

    const metaData = existingMeta.data() as DatasetMetaDoc;
    const nextHash = makeEditedSourceHash(metaData.sourceHash || fallbackSourceHash);
    const detectedChunkSize = CHUNK_SIZE_CANDIDATES.find(
      (size) => Math.ceil(allRows.length / size) === metaData.chunkCount
    );

    if (!detectedChunkSize) {
      await saveDatasetToCloud({
        workspaceId,
        ownerId,
        datasetKey,
        rows: allRows,
        headers: metaData.headers?.length ? metaData.headers : fallbackHeaders,
        sourceName: metaData.sourceName || fallbackSourceName || `${datasetKey}.csv`,
        sourceType: metaData.sourceType || fallbackSourceType,
        sourceHash: nextHash,
        externalUrl: metaData.externalUrl || fallbackExternalUrl,
        action,
        summary,
      });
      return nextHash;
    }

    const effectiveChunkSize = detectedChunkSize;
    const chunkIndex = Math.floor(rowIndex / effectiveChunkSize);
    const chunkRows = allRows
      .slice(chunkIndex * effectiveChunkSize, (chunkIndex + 1) * effectiveChunkSize)
      .map((r) => sanitizeRowForFirestore(r));

    const chunkRef = doc(
      db,
      'workspaces',
      workspaceId,
      'datasets',
      datasetKey,
      'chunks',
      `chunk_${chunkIndex}`
    );
    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const logRef = doc(db, 'workspaces', workspaceId, 'syncLogs', logId);

    const existingChunk = await getDoc(chunkRef);
    const batch = writeBatch(db);

    batch.update(metaRef, {
      rowCount: allRows.length,
      sourceHash: nextHash,
      updatedAt: serverTimestamp(),
    });

    if (existingChunk.exists()) {
      batch.update(chunkRef, {
        rows: chunkRows,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(chunkRef, {
        ownerId,
        workspaceId,
        datasetKey,
        chunkIndex,
        rows: chunkRows,
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(logRef, {
      ownerId,
      workspaceId,
      datasetKey,
      action,
      summary: summary.slice(0, 240) || 'Registro atualizado',
      rowCount: allRows.length,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return nextHash;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `workspaces/${workspaceId}/datasets/${datasetKey}`
    );
  }
}

export async function bindExternalUrlInCloud(
  workspaceId: string,
  datasetKey: DatasetKey,
  externalUrl: string
): Promise<void> {
  const metaRef = doc(db, 'workspaces', workspaceId, 'datasets', datasetKey);
  try {
    await updateDoc(metaRef, {
      externalUrl: externalUrl.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `workspaces/${workspaceId}/datasets/${datasetKey}`
    );
  }
}
