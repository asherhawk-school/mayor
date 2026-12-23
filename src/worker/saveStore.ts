import { saveInfo, type SaveInfo, type SaveRecord } from '../sim/save.ts';

const DATABASE = 'mayor';
const DATABASE_VERSION = 1;
const STORE = 'saves';

/** Reads and writes saves in the browser's IndexedDB. */
export class SaveStore {
  private readonly db: IDBDatabase;

  private constructor(db: IDBDatabase) {
    this.db = db;
  }

  static async open(factory: IDBFactory = indexedDB): Promise<SaveStore> {
    const request = factory.open(DATABASE, DATABASE_VERSION);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    return new SaveStore(await result(request));
  }

  async put(record: SaveRecord): Promise<void> {
    const transaction = this.db.transaction(STORE, 'readwrite');
    transaction.objectStore(STORE).put(record);
    await finished(transaction);
  }

  get(id: string): Promise<SaveRecord | undefined> {
    return result(this.db.transaction(STORE).objectStore(STORE).get(id));
  }

  async delete(id: string): Promise<void> {
    const transaction = this.db.transaction(STORE, 'readwrite');
    transaction.objectStore(STORE).delete(id);
    await finished(transaction);
  }

  /** Every save, newest first, without the maps. */
  async list(): Promise<SaveInfo[]> {
    const records: SaveRecord[] = await result(this.db.transaction(STORE).objectStore(STORE).getAll());
    return records.map(saveInfo).sort((a, b) => b.savedAt - a.savedAt);
  }
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Resolves once the data is really stored, not just queued. */
function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}
