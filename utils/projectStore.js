'use client'
// ─────────────────────────────────────────────────────────────────────────────
// Persistência do projeto ativo no IndexedDB — APENAS metadados (poucos KB):
// título, direções, ordem dos itens, detecções (JSON) e onde o usuário parou.
//
// Vídeos e frames NÃO são copiados para o navegador (ocupariam GBs de disco).
// Ao reabrir com um serviço em andamento, o usuário seleciona a pasta do serviço
// de novo e os arquivos são reassociados aos itens pelo nome.
// Ao completar o serviço, os metadados são apagados.
// ─────────────────────────────────────────────────────────────────────────────

const DB_NAME = 'gnoatto-project';
const DB_VERSION = 1;
const META_STORE = 'meta';
// Stores de versões antigas que guardavam cópias de mídia — mantidos só para serem esvaziados.
const LEGACY_MEDIA_STORES = ['videos', 'frames'];
const ACTIVE_PROJECT_KEY = 'activeProject';
const ACTIVE_PROGRESS_KEY = 'activeProgress';
const PROGRESS_DEBOUNCE_MS = 150;

let dbPromise = null;
let progressCache = null;
let progressDirty = false;
let progressTimer = null;
let lifecycleRegistered = false;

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
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE);
      for (const name of LEGACY_MEDIA_STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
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
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(db, storeName, key, value, durability = 'default') {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite', { durability });
    tx.objectStore(storeName).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transação abortada'));
  });
}

function clearStores(db, storeNames) {
  const existing = storeNames.filter((n) => db.objectStoreNames.contains(n));
  if (existing.length === 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(existing, 'readwrite');
    existing.forEach((n) => tx.objectStore(n).clear());
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transação abortada'));
  });
}

/** Apaga cópias de vídeos/frames gravadas por versões antigas, liberando espaço em disco. */
export async function purgeLegacyMedia() {
  if (typeof window === 'undefined') return;
  try {
    const db = await openDb();
    await clearStores(db, LEGACY_MEDIA_STORES);
  } catch (err) {
    console.warn('[projectStore] Falha ao limpar mídias antigas:', err);
  }
}

function serializeProjectMeta(projectData, progress = {}) {
  return {
    serviceTitle: projectData.serviceTitle || '',
    leftDirection: projectData.leftDirection || '',
    rightDirection: projectData.rightDirection || '',
    activeItemName: progress.activeItemName ?? projectData.activeItemName ?? (projectData.folders?.[0]?.name || ''),
    activeFrameIndex: progress.activeFrameIndex ?? projectData.activeFrameIndex ?? 0,
    activeVideoTime: progress.activeVideoTime ?? projectData.activeVideoTime ?? 0,
    items: (projectData.folders || []).map((f) => ({
      name: f.name,
      displayName: f.displayName || f.name,
      type: f.type,
      startDateTime: f.startDateTime ?? null,
      records: Array.isArray(f.records) ? f.records : [],
    })),
  };
}

// Toda escrita no registro do projeto passa por esta fila. Atualizar progresso é
// leitura + escrita em transações separadas; sem a fila, chamadas simultâneas
// (ex.: troca de item + índice de frame) sobrescrevem umas às outras.
let writeQueue = Promise.resolve();
function enqueueWrite(task) {
  const run = writeQueue.then(task);
  writeQueue = run.catch(() => {});
  return run;
}

function registerLifecycleFlush() {
  if (lifecycleRegistered || typeof window === 'undefined') return;
  lifecycleRegistered = true;
  window.addEventListener('pagehide', () => { flushProgressNow(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushProgressNow();
  });
}

function flushProgressNow() {
  if (progressTimer) {
    clearTimeout(progressTimer);
    progressTimer = null;
  }
  if (!progressDirty || !progressCache) return Promise.resolve();
  progressDirty = false;
  const snapshot = { ...progressCache };
  return enqueueWrite(async () => {
    try {
      const db = await openDb();
      await idbPut(db, META_STORE, ACTIVE_PROGRESS_KEY, snapshot, 'default');
    } catch (err) {
      console.warn('[projectStore] Falha ao atualizar progresso:', err);
    }
  });
}

/** Salva metadados do projeto ativo no IndexedDB (itens + progresso inicial). */
export function saveActiveProjectMeta(projectData, progress = {}) {
  if (typeof window === 'undefined') return Promise.resolve(false);
  registerLifecycleFlush();
  const meta = serializeProjectMeta(projectData, progress);
  const progressObj = {
    serviceTitle: meta.serviceTitle,
    leftDirection: meta.leftDirection,
    rightDirection: meta.rightDirection,
    activeItemName: meta.activeItemName,
    activeFrameIndex: meta.activeFrameIndex,
    activeVideoTime: meta.activeVideoTime,
  };
  if (progressTimer) {
    clearTimeout(progressTimer);
    progressTimer = null;
  }
  progressCache = progressObj;
  progressDirty = false;

  return enqueueWrite(async () => {
    try {
      try { await navigator.storage?.persist?.(); } catch (_) { /* noop */ }
      const db = await openDb();
      await idbPut(db, META_STORE, ACTIVE_PROJECT_KEY, meta, 'default');
      await idbPut(db, META_STORE, ACTIVE_PROGRESS_KEY, progressObj, 'default');
      return true;
    } catch (err) {
      console.error('[projectStore] Falha ao salvar metadados do projeto:', err);
      return false;
    }
  });
}

/**
 * Atualiza apenas o progresso leve (~200 bytes: etapa, frame, tempo do vídeo ou
 * título/direções) em uma chave separada, sem ler nem regravar os `records` do projeto.
 */
export function updateProjectProgress(patch) {
  if (typeof window === 'undefined' || !patch) return Promise.resolve();
  registerLifecycleFlush();
  progressCache = { ...(progressCache || {}), ...patch };
  progressDirty = true;

  if (progressTimer) clearTimeout(progressTimer);
  progressTimer = setTimeout(() => {
    progressTimer = null;
    flushProgressNow();
  }, PROGRESS_DEBOUNCE_MS);

  return Promise.resolve();
}

/**
 * Carrega o projeto ativo salvo (somente metadados). Os itens voltam sem mídia
 * (videoFile = null, images = {}) até o usuário selecionar a pasta do serviço de novo.
 */
export async function loadActiveProject() {
  if (typeof window === 'undefined') return null;
  registerLifecycleFlush();
  try {
    const db = await openDb();
    const [meta, progress] = await Promise.all([
      idbGet(db, META_STORE, ACTIVE_PROJECT_KEY),
      idbGet(db, META_STORE, ACTIVE_PROGRESS_KEY),
    ]);
    if (!meta || !Array.isArray(meta.items) || meta.items.length === 0) return null;

    const mergedProgress = {
      serviceTitle: progress?.serviceTitle ?? meta.serviceTitle ?? '',
      leftDirection: progress?.leftDirection ?? meta.leftDirection ?? '',
      rightDirection: progress?.rightDirection ?? meta.rightDirection ?? '',
      activeItemName: progress?.activeItemName ?? meta.activeItemName ?? meta.items[0]?.name ?? '',
      activeFrameIndex: progress?.activeFrameIndex ?? meta.activeFrameIndex ?? 0,
      activeVideoTime: progress?.activeVideoTime ?? meta.activeVideoTime ?? 0,
    };
    progressCache = mergedProgress;
    progressDirty = false;

    return {
      ...mergedProgress,
      folders: meta.items.map((item) => ({
        name: item.name,
        displayName: item.displayName || item.name,
        type: item.type,
        videoFile: null,
        startDateTime: item.startDateTime ?? null,
        records: Array.isArray(item.records) ? item.records : [],
        images: {},
      })),
    };
  } catch (err) {
    console.warn('[projectStore] Falha ao carregar projeto salvo:', err);
    return null;
  }
}

/** Limpa completamente o projeto ativo do IndexedDB. */
export function clearActiveProject() {
  if (typeof window === 'undefined') return Promise.resolve();
  if (progressTimer) {
    clearTimeout(progressTimer);
    progressTimer = null;
  }
  progressCache = null;
  progressDirty = false;
  return enqueueWrite(async () => {
    try {
      const db = await openDb();
      await clearStores(db, [META_STORE, ...LEGACY_MEDIA_STORES]);
    } catch (err) {
      console.warn('[projectStore] Falha ao limpar projeto do IndexedDB:', err);
    }
  });
}
