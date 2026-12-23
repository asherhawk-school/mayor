import { saveInfo, type AnySave, type SaveInfo, type SaveRecord } from '../sim/save.ts';

const DATABASE = 'mayor';
/** 1 had only `saves`. 2 adds `info`, a small entry per save for the list of cities. */
const DATABASE_VERSION = 2;
const SAVES = 'saves';
const INFO = 'info';

/** Reads and writes saves in the browser's IndexedDB. */
export class SaveStore {
  private readonly db: IDBDatabase;

  private constructor(db: IDBDatabase) {
    this.db = db;
    // Lets a newer version of the game in another tab upgrade the saves.
    db.onversionchange = () => db.close();
  }

  static async open(factory: IDBFactory = indexedDB): Promise<SaveStore> {
    const request = factory.open(DATABASE, DATABASE_VERSION);
    request.onupgradeneeded = (event) => {
      const { result: db, transaction } = request;
      if (event.oldVersion < 1) db.createObjectStore(SAVES, { keyPath: 'id' });
      const info = db.createObjectStore(INFO, { keyPath: 'id' });
      if (event.oldVersion < 1) return;
      const all = transaction!.objectStore(SAVES).getAll();
      all.onsuccess = () => {
        for (const record of all.result as AnySave[]) info.put(saveInfo(record));
      };
    };
    const blocked = new Promise<never>((_, reject) => {
      request.onblocked = () => reject(new Error('Close any other tabs with Mayor open, then reload this page.'));
    });
    return new SaveStore(await Promise.race([result(request), blocked]));
  }

  async put(record: SaveRecord): Promise<void> {
    const transaction = this.db.transaction([SAVES, INFO], 'readwrite');
    transaction.objectStore(SAVES).put(record);
    transaction.objectStore(INFO).put(saveInfo(record));
    await finished(transaction);
  }

  get(id: string): Promise<AnySave | undefined> {
    return result(this.db.transaction(SAVES).objectStore(SAVES).get(id));
  }

  async delete(id: string): Promise<void> {
    const transaction = this.db.transaction([SAVES, INFO], 'readwrite');
    transaction.objectStore(SAVES).delete(id);
    transaction.objectStore(INFO).delete(id);
    await finished(transaction);
  }

  /** Every save, newest first, without the cities themselves. */
  async list(): Promise<SaveInfo[]> {
    const all: SaveInfo[] = await result(this.db.transaction(INFO).objectStore(INFO).getAll());
    return all.sort((a, b) => b.savedAt - a.savedAt);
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
