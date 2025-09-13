class LocalDB {
  constructor() {
    this.DB_NAME = 'smo-db';
    this.STORE = 'progressions';
    this.DB_VERSION = 1;
  }

  async open() {
    if (!('indexedDB' in window)) {
      console.warn('IndexedDB not supported; LocalDB disabled');
      return null;
    }
    return await new Promise((resolve, reject) => {
      const req = indexedDB.open(this.DB_NAME, this.DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(this.STORE)) {
          const store = db.createObjectStore(this.STORE, { keyPath: 'id' });
          store.createIndex('by_filename', 'filename', { unique: false });
          store.createIndex('by_created', 'created', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async saveBatch(progressions = []) {
    const db = await this.open();
    if (!db) return { saved: 0 };
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE, 'readwrite');
      const store = tx.objectStore(this.STORE);
      let saved = 0;
      progressions.forEach((p) => {
        try {
          const id = `${p.filename || 'progression'}::${p.bpm || ''}::${p.key || ''}::${Date.now()}::${Math.random()}`;
          const record = { id, created: Date.now(), ...p };
          store.put(record);
          saved++;
        } catch (e) {
          console.warn('LocalDB save failed for a record', e);
        }
      });
      tx.oncomplete = () => resolve({ saved });
      tx.onerror = () => reject(tx.error);
    });
  }

  async loadAll() {
    const db = await this.open();
    if (!db) return [];
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE, 'readonly');
      const store = tx.objectStore(this.STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async clearAll() {
    const db = await this.open();
    if (!db) return;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE, 'readwrite');
      const store = tx.objectStore(this.STORE);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }
}

export default LocalDB;

