import type { DatasetKey, DatasetRowMap, SourceType } from '../types/operations';

export const LOCAL_ACTIVE_SCOPE = '__local_active__';

export interface CachedDatasetEntry<K extends DatasetKey> {
  sourceHash: string;
  sourceType?: SourceType;
  externalUrl?: string;
  pendingCloudUpload?: boolean;
  rowCount: number;
  fileName: string;
  headers: string[];
  rows: DatasetRowMap[K][];
  cachedAt: number;
}

const DB_NAME = 'vco_ops_dataset_cache';
const DB_VERSION = 1;
const STORE_NAME = 'datasets';

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getCachedDataset<K extends DatasetKey>(
  scopeId: string,
  datasetKey: K
): Promise<CachedDatasetEntry<K> | null> {
  const db = await openCacheDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(`${scopeId}:${datasetKey}`);
      req.onsuccess = () => {
        resolve((req.result as CachedDatasetEntry<K> | undefined) ?? null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function setCachedDataset<K extends DatasetKey>(
  scopeId: string,
  datasetKey: K,
  entry: CachedDatasetEntry<K>
): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(entry, `${scopeId}:${datasetKey}`);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function clearCachedDataset(
  scopeId: string,
  datasetKey: DatasetKey
): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(`${scopeId}:${datasetKey}`);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
