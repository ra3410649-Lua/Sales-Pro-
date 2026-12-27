const DB_NAME = 'salespro_erp_files_v1';
const STORE_NAME = 'files';

interface StoredFileBlob {
  key: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  createdAt: string;
}

function openFileDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste navegador.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Erro ao abrir armazenamento local de arquivos.'));
  });
}

export async function saveFileToStore(file: {
  key: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}): Promise<void> {
  const db = await openFileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const payload: StoredFileBlob = { ...file, createdAt: new Date().toISOString() };
    const req = store.put(payload);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Falha ao salvar arquivo.'));
    tx.oncomplete = () => db.close();
  });
}

export async function getFileFromStore(key: string): Promise<StoredFileBlob | null> {
  if (!key) return null;
  const db = await openFileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve((req.result as StoredFileBlob | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Falha ao ler arquivo.'));
    tx.oncomplete = () => db.close();
  });
}

export async function deleteFileFromStore(key: string): Promise<void> {
  if (!key) return;
  const db = await openFileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const req = tx.objectStore(STORE_NAME).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Falha ao remover arquivo.'));
    tx.oncomplete = () => db.close();
  });
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

export async function computeSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function triggerDataUrlDownload(dataUrl: string, fileName: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function isSafePreviewUrl(url: string | undefined): boolean {
  if (!url) return false;
  if (url.startsWith('https://') || url.startsWith('http://')) return true;
  if (url.startsWith('data:image/') || url.startsWith('data:application/pdf')) return true;
  return false;
}
