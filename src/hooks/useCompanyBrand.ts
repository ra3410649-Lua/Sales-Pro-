import { useEffect, useState } from 'react';
import type { Company, CompanyBrandAssetMeta, CompanyBrandColors } from '../types/salespro';
import {
  buildBrandStorageKey,
  resolveCompanyBrandColors,
  validateBrandImageFile,
} from '../utils/companyBrand';
import {
  deleteFileFromStore,
  getFileFromStore,
  isSafePreviewUrl,
  readFileAsDataUrl,
  saveFileToStore,
} from '../lib/fileStore';

const BRAND_UPDATED_EVENT = 'salespro:company-brand-updated';

async function verifyImageMagicBytes(file: File): Promise<boolean> {
  try {
    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (header.length < 4) return false;
    // PNG: 89 50 4E 47
    const isPng = header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47;
    // JPEG: FF D8 FF
    const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    // WebP: RIFF....WEBP
    const isWebp =
      header.length >= 12 &&
      header[0] === 0x52 &&
      header[1] === 0x49 &&
      header[2] === 0x46 &&
      header[3] === 0x46 &&
      header[8] === 0x57 &&
      header[9] === 0x45 &&
      header[10] === 0x42 &&
      header[11] === 0x50;
    return isPng || isJpeg || isWebp;
  } catch {
    return false;
  }
}

function notifyBrandUpdated(companyId: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(BRAND_UPDATED_EVENT, { detail: { companyId } }));
}

export async function saveCompanyBrandAsset(
  companyId: string,
  kind: 'logo' | 'cover',
  file: File,
): Promise<CompanyBrandAssetMeta> {
  const check = validateBrandImageFile(file);
  if (!check.valid || !check.mimeType) {
    throw new Error(check.error ?? 'Imagem inválida.');
  }

  const magicOk = await verifyImageMagicBytes(file);
  if (!magicOk) {
    throw new Error('O conteúdo do arquivo não corresponde a uma imagem PNG, JPG ou WebP válida.');
  }

  const dataUrl = await readFileAsDataUrl(file);
  if (!dataUrl.startsWith('data:image/png;base64,') && !dataUrl.startsWith('data:image/jpeg;base64,') && !dataUrl.startsWith('data:image/webp;base64,')) {
    throw new Error('Formato codificado inválido.');
  }

  const storageKey = buildBrandStorageKey(companyId, kind);
  await saveFileToStore({
    key: storageKey,
    fileName: file.name,
    mimeType: check.mimeType,
    sizeBytes: file.size,
    dataUrl,
  });

  notifyBrandUpdated(companyId);

  return {
    storageKey,
    fileName: file.name,
    mimeType: check.mimeType,
    sizeBytes: file.size,
    updatedAt: new Date().toISOString(),
  };
}

export async function removeCompanyBrandAsset(companyId: string, storageKey?: string): Promise<void> {
  const key = storageKey || buildBrandStorageKey(companyId, 'logo');
  await deleteFileFromStore(key);
  notifyBrandUpdated(companyId);
}

/**
 * Converts a safe data URL (including WebP) into a PNG data URL suitable for jsPDF embedding.
 */
export async function convertImageDataUrlToPdfPng(dataUrl: string): Promise<string | null> {
  if (!isSafePreviewUrl(dataUrl) || typeof document === 'undefined') return null;
  if (dataUrl.startsWith('data:image/png;base64,') || dataUrl.startsWith('data:image/jpeg;base64,')) {
    return dataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 200;
        canvas.height = img.naturalHeight || 80;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export interface LoadedCompanyBrand {
  logoDataUrl: string | null;
  coverDataUrl: string | null;
  colors: CompanyBrandColors;
  loading: boolean;
}

export function useCompanyBrand(company?: Company | null): LoadedCompanyBrand {
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [coverDataUrl, setCoverDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [version, setVersion] = useState(0);

  const companyId = company?.id ?? '';
  const logoKey = company?.branding?.logo?.storageKey ?? '';
  const coverKey = company?.branding?.cover?.storageKey ?? '';

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = (event: Event) => {
      const custom = event as CustomEvent<{ companyId?: string }>;
      if (!custom.detail?.companyId || custom.detail.companyId === companyId) {
        setVersion((v) => v + 1);
      }
    };
    window.addEventListener(BRAND_UPDATED_EVENT, handler);
    return () => window.removeEventListener(BRAND_UPDATED_EVENT, handler);
  }, [companyId]);

  useEffect(() => {
    let active = true;
    // Immediately clear previous company's assets to avoid any visual bleed between companies.
    setLogoDataUrl(null);
    setCoverDataUrl(null);

    if (!companyId || (!logoKey && !coverKey)) {
      setLoading(false);
      return;
    }

    setLoading(true);
    Promise.all([
      logoKey ? getFileFromStore(logoKey).catch(() => null) : Promise.resolve(null),
      coverKey ? getFileFromStore(coverKey).catch(() => null) : Promise.resolve(null),
    ])
      .then(([logoBlob, coverBlob]) => {
        if (!active) return;
        setLogoDataUrl(logoBlob && isSafePreviewUrl(logoBlob.dataUrl) ? logoBlob.dataUrl : null);
        setCoverDataUrl(coverBlob && isSafePreviewUrl(coverBlob.dataUrl) ? coverBlob.dataUrl : null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [companyId, logoKey, coverKey, version]);

  return {
    logoDataUrl,
    coverDataUrl,
    colors: resolveCompanyBrandColors(company),
    loading,
  };
}
