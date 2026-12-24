'use client'
// ─────────────────────────────────────────────────────────────────────────────
// Armazenamento persistente incremental da lista de veículos contados.
//
// Cada veículo contado é gravado como um registro individual no IndexedDB
// (store 'vehicles' com chave numérica autoIncrement para preservar a ordem
// exata de inserção + índice 'by_id' para exclusão O(1)).
//
// Isso garante:
//   - gravação imediata (~300 bytes por clique, sem debounce e sem regravar
//     a lista inteira de milhares de registros);
//   - escalabilidade para fluxos de 12h+ com dezenas de milhares de veículos;
//   - migração automática de dados legados (localStorage e store 'kv' v1).
// ─────────────────────────────────────────────────────────────────────────────

const DB_NAME = 'gnoatto-contador';
const DB_VERSION = 2;
const LEGACY_STORE_NAME = 'kv';
const VEHICLES_STORE = 'vehicles';
const ID_INDEX = 'by_id';
const LEGACY_VEHICLES_KEY = 'vehicleList';
const LEGACY_LS_KEY = 'vehicleList';

let cache = [];
let initPromise = null;
let dbPromise = null;
let useLocalStorageFallback = false;

// Fila serializada para garantir que adições, exclusões e limpezas executem em ordem.
let writeQueue = Promise.resolve();

const errorListeners = new Set();

function notifyError(error) {
  console.error('[vehicleStore] Falha ao salvar contagem:', error);
  errorListeners.forEach((cb) => {
    try { cb(error); } catch (_) { /* noop */ }
  });
}

function enqueueWrite(task) {
  const run = writeQueue.then(task).catch((error) => {
    notifyError(error);
  });
  writeQueue = run;
  return run;
}

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LEGACY_STORE_NAME)) {
        db.createObjectStore(LEGACY_STORE_NAME);
      }
      if (!db.objectStoreNames.contains(VEHICLES_STORE)) {
        const store = db.createObjectStore(VEHICLES_STORE, { autoIncrement: true });
        store.createIndex(ID_INDEX, 'id', { unique: false });
      } else {
        const store = req.transaction.objectStore(VEHICLES_STORE);
        if (!store.indexNames.contains(ID_INDEX)) {
          store.createIndex(ID_INDEX, 'id', { unique: false });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB bloqueado por outra aba'));
  });
  return dbPromise;
}

function idbGet(db, storeName, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbGetAll(db, storeName) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    req.onerror = () => reject(req.error);
  });
}

function idbAddOne(db, vehicle) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VEHICLES_STORE, 'readwrite', { durability: 'default' });
    tx.objectStore(VEHICLES_STORE).add(vehicle);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transação abortada'));
  });
}

function idbDeleteById(db, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VEHICLES_STORE, 'readwrite', { durability: 'default' });
    const store = tx.objectStore(VEHICLES_STORE);
    const index = store.index(ID_INDEX);
    const range = typeof IDBKeyRange !== 'undefined' ? IDBKeyRange.only(id) : id;
    const req = index.openKeyCursor(range);
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        store.delete(cursor.primaryKey);
        cursor.continue();
      }
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transação abortada'));
  });
}

function idbReplaceAll(db, list, clearLegacyKv = false) {
  return new Promise((resolve, reject) => {
    const stores = clearLegacyKv && db.objectStoreNames.contains(LEGACY_STORE_NAME)
      ? [VEHICLES_STORE, LEGACY_STORE_NAME]
      : [VEHICLES_STORE];
    const tx = db.transaction(stores, 'readwrite', { durability: 'default' });
    const vStore = tx.objectStore(VEHICLES_STORE);
    vStore.clear();
    for (let i = 0; i < list.length; i++) {
      vStore.add(list[i]);
    }
    if (clearLegacyKv && db.objectStoreNames.contains(LEGACY_STORE_NAME)) {
      tx.objectStore(LEGACY_STORE_NAME).delete(LEGACY_VEHICLES_KEY);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transação abortada'));
  });
}

function readLegacyLocalStorage() {
  try {
    const raw = localStorage.getItem(LEGACY_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}

/**
 * Carrega a lista do IndexedDB para o cache em memória. Migra automaticamente
 * dados legados (store 'kv' v1 e localStorage). Deve ser chamado antes de usar
 * getVehicles(). Chamadas repetidas reutilizam a mesma Promise.
 */
export function initVehicleStore() {
  if (typeof window === 'undefined') return Promise.resolve();
  if (initPromise) return initPromise;

  initPromise = (async () => {
    // Pede ao navegador para não descartar os dados em caso de pouco espaço em disco
    try { await navigator.storage?.persist?.(); } catch (_) { /* noop */ }

    try {
      const db = await openDb();
      const stored = await idbGetAll(db, VEHICLES_STORE);

      if (stored.length > 0) {
        cache = stored;
      } else {
        const legacyKv = db.objectStoreNames.contains(LEGACY_STORE_NAME)
          ? await idbGet(db, LEGACY_STORE_NAME, LEGACY_VEHICLES_KEY)
          : null;
        const legacyLs = readLegacyLocalStorage();
        const toMigrate = (Array.isArray(legacyKv) && legacyKv.length > 0)
          ? legacyKv
          : (legacyLs && legacyLs.length > 0 ? legacyLs : null);

        if (toMigrate) {
          await idbReplaceAll(db, toMigrate, true);
          cache = toMigrate;
        } else {
          cache = [];
        }
      }
      // Libera o espaço do localStorage (só após o IndexedDB estar consistente)
      try { localStorage.removeItem(LEGACY_LS_KEY); } catch (_) { /* noop */ }
    } catch (error) {
      console.warn('[vehicleStore] IndexedDB indisponível, usando localStorage como fallback.', error);
      useLocalStorageFallback = true;
      cache = readLegacyLocalStorage() ?? [];
    }
  })();

  return initPromise;
}

/** Leitura síncrona da lista atual (cache em memória). */
export function getVehicles() {
  return cache;
}

export function hasVehicles() {
  return cache.length > 0;
}

/**
 * Adiciona 1 veículo imediatamente ao cache e grava apenas esse registro no
 * IndexedDB (O(1), ~300 bytes por clique). Retorna o novo array para o estado React.
 */
export function addVehicle(vehicle) {
  cache = [...cache, vehicle];
  if (typeof window === 'undefined') return cache;

  const snapshot = useLocalStorageFallback ? cache : null;
  enqueueWrite(async () => {
    if (useLocalStorageFallback) {
      localStorage.setItem(LEGACY_LS_KEY, JSON.stringify(snapshot));
      return;
    }
    const db = await openDb();
    await idbAddOne(db, vehicle);
  });

  return cache;
}

/**
 * Remove 1 veículo pelo `id` no cache e no IndexedDB (O(1) via índice 'by_id').
 * Retorna o novo array para o estado React.
 */
export function removeVehicle(id) {
  cache = cache.filter((item) => item.id !== id);
  if (typeof window === 'undefined') return cache;

  const snapshot = useLocalStorageFallback ? cache : null;
  enqueueWrite(async () => {
    if (useLocalStorageFallback) {
      localStorage.setItem(LEGACY_LS_KEY, JSON.stringify(snapshot));
      return;
    }
    const db = await openDb();
    await idbDeleteById(db, id);
  });

  return cache;
}

/** Aguarda todas as gravações pendentes terminarem. */
export function flushVehicles() {
  if (typeof window === 'undefined') return Promise.resolve();
  return writeQueue;
}

/**
 * Substitui a lista inteira salva (mantida por compatibilidade; prefira
 * addVehicle / removeVehicle / clearVehicles para operações incrementais).
 */
export function saveVehicles(list) {
  cache = Array.isArray(list) ? list : [];
  if (typeof window === 'undefined') return Promise.resolve();

  const snapshot = cache;
  return enqueueWrite(async () => {
    if (useLocalStorageFallback) {
      localStorage.setItem(LEGACY_LS_KEY, JSON.stringify(snapshot));
      return;
    }
    const db = await openDb();
    await idbReplaceAll(db, snapshot, false);
  });
}

export function clearVehicles() {
  cache = [];
  if (typeof window === 'undefined') return Promise.resolve();

  return enqueueWrite(async () => {
    if (useLocalStorageFallback) {
      localStorage.setItem(LEGACY_LS_KEY, '[]');
      return;
    }
    const db = await openDb();
    await idbReplaceAll(db, [], true);
  });
}

/** Registra um callback para falhas de gravação. Retorna função de unsubscribe. */
export function onStorageError(callback) {
  errorListeners.add(callback);
  return () => errorListeners.delete(callback);
}
