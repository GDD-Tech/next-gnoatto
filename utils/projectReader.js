const VIDEO_REGEX = /\.(mp4|avi|mov|mkv|wmv|flv|m4v|webm)$/i;
const IMAGE_REGEX = /\.(png|jpe?g|gif|webp)$/i;

export function isVideoFile(filename) {
  return VIDEO_REGEX.test(filename || '');
}

/**
 * Ordena itens (vídeos e pastas de frames) pelo prefixo numérico inicial
 * (ex: 1.video.mp4, 2.video.mp4, 3.P03_..._outputs -> 1.video, 2.video, 3.frames).
 */
export function sortProjectItems(items = []) {
  return [...items].sort((a, b) => {
    const aMatch = a.name?.match(/^(\d+)/);
    const bMatch = b.name?.match(/^(\d+)/);
    const aNum = aMatch ? parseInt(aMatch[1], 10) : Number.MAX_SAFE_INTEGER;
    const bNum = bMatch ? parseInt(bMatch[1], 10) : Number.MAX_SAFE_INTEGER;
    if (aNum !== bNum) return aNum - bNum;
    return (a.name || '').localeCompare(b.name || '', undefined, { numeric: true });
  });
}

/**
 * Converte arquivos de vídeo selecionados pelo usuário em itens de projeto.
 */
export function buildVideoItems(fileList) {
  const files = Array.from(fileList || []).filter((f) => isVideoFile(f.name));
  if (files.length === 0) {
    throw new Error('Nenhum arquivo de vídeo válido selecionado (.mp4, .avi, .mov, .mkv, .webm).');
  }

  return sortProjectItems(
    files.map((file) => {
      const numMatch = file.name.match(/^(\d+)/);
      const displayName = numMatch
        ? `${numMatch[1]}.video`
        : file.name.replace(/\.[^.]+$/, '');

      return {
        name: file.name,
        displayName,
        type: 'video',
        videoFile: file,
        startDateTime: null,
        records: [],
        images: {},
      };
    })
  );
}

/**
 * Converte uma pasta de frames (selecionada via webkitdirectory) em um item de projeto.
 * Espera um arquivo .json com { detections: [...] } e as imagens referenciadas.
 */
export async function buildFramesItem(fileList) {
  const files = Array.from(fileList || []);
  if (files.length === 0) {
    throw new Error('Nenhum arquivo encontrado na pasta de frames selecionada.');
  }

  let folderName = 'frames';
  let records = [];
  const images = {};

  await Promise.all(
    files.map(async (file) => {
      const normalized = (file.webkitRelativePath || file.name).replace(/\\/g, '/');
      const parts = normalized.split('/').filter(Boolean);
      if (parts.length >= 2) {
        folderName = parts[0];
      }
      const relativeName = parts.length >= 2 ? parts.slice(1).join('/') : parts[0];
      const basename = parts[parts.length - 1];

      if (basename.toLowerCase().endsWith('.json')) {
        try {
          const content = await file.text();
          const parsed = JSON.parse(content);
          if (Array.isArray(parsed.detections)) {
            const considerAxes = parsed.description?.consider_axes;
            records = parsed.detections.map((d, index) => ({
              ...d,
              sequence_id: d.sequence_id ?? (index + 1),
              consider_axes: d.consider_axes ?? d.description?.consider_axes ?? considerAxes,
            }));
          }
        } catch (err) {
          console.warn('Falha ao parsear JSON de frames:', relativeName, err);
        }
      } else if (IMAGE_REGEX.test(basename)) {
        images[relativeName] = file;
      }
    })
  );

  if (records.length === 0) {
    throw new Error(
      `Nenhum arquivo JSON com detecções válido encontrado na pasta "${folderName}".`
    );
  }

  const numMatch = folderName.match(/^(\d+)/);
  const displayName = numMatch ? `${numMatch[1]}.frames` : folderName;

  return {
    name: folderName,
    displayName,
    type: 'frames',
    videoFile: null,
    startDateTime: null,
    records,
    images,
  };
}

/**
 * Mescla novos itens (vídeos/frames) em um projeto existente, substituindo se o nome já existir
 * e reordenando tudo pelo prefixo numérico.
 */
export function mergeProjectItems(existingItems = [], newItems = []) {
  const byName = new Map();
  for (const item of existingItems) {
    byName.set(item.name, item);
  }
  for (const item of newItems) {
    byName.set(item.name, item);
  }
  return sortProjectItems(Array.from(byName.values()));
}

// ---------------------------------------------------------------------------
// Seleção unificada: vídeos + pastas de frames numa única seleção
// (pasta do serviço via <input webkitdirectory>).
// ---------------------------------------------------------------------------

function normalizePath(p) {
  return (p || '').replace(/\\/g, '/').replace(/^\/+/, '');
}

function dirname(p) {
  const idx = p.lastIndexOf('/');
  return idx === -1 ? '' : p.slice(0, idx);
}

function basenameOf(p) {
  const idx = p.lastIndexOf('/');
  return idx === -1 ? p : p.slice(idx + 1);
}

/** Converte um FileList (input file / webkitdirectory) em [{ file, path }]. */
export function fileListToEntries(fileList) {
  return Array.from(fileList || []).map((file) => ({
    file,
    path: normalizePath(file.webkitRelativePath || file.name),
  }));
}

function makeVideoItem(file) {
  const numMatch = file.name.match(/^(\d+)/);
  return {
    name: file.name,
    displayName: numMatch ? `${numMatch[1]}.video` : file.name.replace(/\.[^.]+$/, ''),
    type: 'video',
    videoFile: file,
    startDateTime: null,
    records: [],
    images: {},
  };
}

/**
 * Monta itens de projeto a partir de uma seleção mista ([{ file, path }]):
 * - todo arquivo de vídeo vira um item `video`;
 * - toda pasta que contenha um .json com `detections` vira um item `frames`
 *   (as imagens são indexadas pelo caminho relativo usado em `image_path`).
 * Retorna { items, warnings }.
 */
export async function buildItemsFromEntries(entries = []) {
  const warnings = [];
  const videoItems = [];
  const jsonEntries = [];
  const imageEntries = [];

  for (const entry of entries) {
    const base = basenameOf(entry.path);
    if (base.startsWith('.')) continue; // .DS_Store etc.
    if (isVideoFile(base)) videoItems.push(makeVideoItem(entry.file));
    else if (base.toLowerCase().endsWith('.json')) jsonEntries.push(entry);
    else if (IMAGE_REGEX.test(base)) imageEntries.push(entry);
  }

  const imagePathSet = new Set(imageEntries.map((e) => e.path));

  // Cada JSON de detecções define uma pasta de frames.
  const framesRoots = [];
  await Promise.all(
    jsonEntries.map(async (entry) => {
      try {
        const parsed = JSON.parse(await entry.file.text());
        if (!Array.isArray(parsed.detections) || parsed.detections.length === 0) return;

        const considerAxes = parsed.description?.consider_axes;
        const records = parsed.detections.map((d, index) => ({
          ...d,
          sequence_id: d.sequence_id ?? (index + 1),
          consider_axes: d.consider_axes ?? d.description?.consider_axes ?? considerAxes,
        }));

        // Raiz = pasta do JSON; sobe níveis se image_path só resolver mais acima.
        let root = dirname(entry.path);
        const sample = normalizePath(records.find((r) => r.image_path)?.image_path);
        if (sample) {
          let probe = root;
          while (true) {
            if (imagePathSet.has(probe ? `${probe}/${sample}` : sample)) {
              root = probe;
              break;
            }
            if (!probe) break;
            probe = dirname(probe);
          }
        }

        const folderName = basenameOf(root) || basenameOf(dirname(entry.path)) || 'frames';
        framesRoots.push({ root, folderName, records });
      } catch (err) {
        console.warn('Falha ao parsear JSON:', entry.path, err);
      }
    })
  );

  // Atribui cada imagem à raiz de frames mais profunda que a contém.
  framesRoots.sort((a, b) => b.root.length - a.root.length);
  const imagesByRoot = new Map(framesRoots.map((r) => [r, {}]));
  for (const img of imageEntries) {
    const owner = framesRoots.find((r) => !r.root || img.path.startsWith(`${r.root}/`));
    if (!owner) continue;
    const rel = owner.root ? img.path.slice(owner.root.length + 1) : img.path;
    imagesByRoot.get(owner)[rel] = img.file;
  }

  const framesItems = framesRoots.map((r) => {
    const images = imagesByRoot.get(r);
    if (Object.keys(images).length === 0) {
      warnings.push(`A pasta "${r.folderName}" tem detecções mas nenhuma imagem.`);
    }
    const numMatch = r.folderName.match(/^(\d+)/);
    return {
      name: r.folderName,
      displayName: numMatch ? `${numMatch[1]}.frames` : r.folderName,
      type: 'frames',
      videoFile: null,
      startDateTime: null,
      records: r.records,
      images,
    };
  });

  const items = sortProjectItems([...videoItems, ...framesItems]);
  if (items.length === 0) {
    throw new Error(
      'Nenhum vídeo ou pasta de frames (com .json de detecções) foi encontrado na seleção.'
    );
  }
  return { items, warnings };
}
