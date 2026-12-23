import type { Material } from "./types";

/** Keeps the added files on this device, because moving to another app on a phone can close this page. */
export interface Files { base: Material | null; results: Material[] }

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("article-desk", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function use<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("files", mode);
      const request = work(tx.objectStore("files"));
      tx.oncomplete = () => resolve(request.result as T);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const loadFiles = (): Promise<Files | undefined> => use<Files | undefined>("readonly", (s) => s.get("current")).catch(() => undefined);
/** Failing to save (private browsing, full disk) only means the files must be added again next time. */
export const saveFiles = (files: Files) => use("readwrite", (s) => (files.base || files.results.length ? s.put(files, "current") : s.delete("current"))).catch(() => undefined);
