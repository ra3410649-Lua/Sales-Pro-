import type { Company, CompanyBrandColors } from '../types/salespro';

export const ALLOWED_BRAND_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export type AllowedBrandImageMime = (typeof ALLOWED_BRAND_IMAGE_MIME_TYPES)[number];

export const ALLOWED_BRAND_IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'] as const;

export const MAX_BRAND_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

export const DEFAULT_BRAND_COLORS: CompanyBrandColors = {
  primary: '#0f1d36',
  secondary: '#2563eb',
  accent: '#059669',
};

export const BRAND_COLOR_PRESETS: Array<{ label: string; colors: CompanyBrandColors }> = [
  { label: 'Executivo Navy', colors: { primary: '#0f1d36', secondary: '#2563eb', accent: '#059669' } },
  { label: 'Petróleo & Esmeralda', colors: { primary: '#0f3d3e', secondary: '#0d9488', accent: '#d97706' } },
  { label: 'Grafite & Índigo', colors: { primary: '#1e293b', secondary: '#4f46e5', accent: '#0284c7' } },
  { label: 'Vinho & Dourado', colors: { primary: '#4c1d24', secondary: '#9f1239', accent: '#b45309' } },
  { label: 'Verde Corporativo', colors: { primary: '#14532d', secondary: '#15803d', accent: '#0369a1' } },
];

export interface BrandImageValidationResult {
  valid: boolean;
  error?: string;
  mimeType?: AllowedBrandImageMime;
}

export function validateBrandImageFile(file: {
  name: string;
  type: string;
  size: number;
}): BrandImageValidationResult {
  const normalizedType = (file.type || '').toLowerCase().trim();
  const lowerName = (file.name || '').toLowerCase().trim();
  const hasAllowedExt = ALLOWED_BRAND_IMAGE_EXTENSIONS.some((ext) => lowerName.endsWith(ext));

  if (!hasAllowedExt || !ALLOWED_BRAND_IMAGE_MIME_TYPES.includes(normalizedType as AllowedBrandImageMime)) {
    return {
      valid: false,
      error: 'Formato não permitido. Envie apenas imagens PNG, JPG ou WebP.',
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      error: 'O arquivo selecionado está vazio.',
    };
  }

  if (file.size > MAX_BRAND_IMAGE_BYTES) {
    return {
      valid: false,
      error: 'A imagem excede o limite de 2 MB. Reduza a resolução e tente novamente.',
    };
  }

  return {
    valid: true,
    mimeType: normalizedType as AllowedBrandImageMime,
  };
}

export function sanitizeHexColor(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  return fallback;
}

export function resolveCompanyBrandColors(company?: Company | null): CompanyBrandColors {
  return {
    primary: sanitizeHexColor(company?.branding?.colors?.primary, DEFAULT_BRAND_COLORS.primary),
    secondary: sanitizeHexColor(company?.branding?.colors?.secondary, DEFAULT_BRAND_COLORS.secondary),
    accent: sanitizeHexColor(company?.branding?.colors?.accent, DEFAULT_BRAND_COLORS.accent),
  };
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = sanitizeHexColor(hex, DEFAULT_BRAND_COLORS.primary).slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function buildBrandStorageKey(companyId: string, kind: 'logo' | 'cover'): string {
  const safeId = (companyId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `salespro_brand_${safeId}_${kind}`;
}

export function formatCepInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function normalizeWebsiteUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    return undefined;
  }
  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export function formatCompanyAddressLine(company?: Company | null): string {
  const a = company?.address;
  if (!a) return '';
  const line1 = [a.street, a.number].filter(Boolean).join(', ');
  const line1Full = [line1, a.complement].filter(Boolean).join(' — ');
  const cityState = [a.city, a.state].filter(Boolean).join('/');
  const zip = a.zipCode ? `CEP ${a.zipCode}` : '';
  return [line1Full, a.neighborhood, cityState, zip].filter(Boolean).join(' · ');
}

export function formatCompanyContactLine(company?: Company | null): string {
  if (!company) return '';
  const parts: string[] = [];
  if (company.phone) parts.push(`Tel.: ${company.phone}`);
  if (company.whatsapp) parts.push(`WhatsApp: ${company.whatsapp}`);
  if (company.email) parts.push(company.email);
  if (company.website) parts.push(company.website);
  return parts.join(' · ');
}

export function formatCompanySocialSummary(company?: Company | null): string {
  const s = company?.socialLinks;
  if (!s) return '';
  const parts: string[] = [];
  if (s.instagram) parts.push(`IG: ${s.instagram}`);
  if (s.facebook) parts.push(`FB: ${s.facebook}`);
  if (s.linkedin) parts.push(`IN: ${s.linkedin}`);
  if (s.youtube) parts.push(`YT: ${s.youtube}`);
  if (s.other) parts.push(s.other);
  return parts.join(' · ');
}

export function getCompanyDisplayName(company?: Company | null): string {
  if (!company) return 'Empresa não selecionada';
  return company.tradeName?.trim() || company.name?.trim() || 'Empresa sem nome';
}

export function getCompanyTaxIdLabel(company?: Company | null): string {
  if (!company) return 'CNPJ/CPF';
  return company.taxIdType === 'cpf' ? 'CPF' : 'CNPJ';
}

export function buildCompanyDocumentHeaderLines(company?: Company | null): string[] {
  if (!company) return ['Empresa não cadastrada'];
  const lines: string[] = [];
  lines.push(getCompanyDisplayName(company));
  if (company.tradeName && company.name && company.tradeName !== company.name) {
    lines.push(company.name);
  }
  const showTaxId = company.documentSettings?.showTaxId !== false;
  if (showTaxId && company.cnpj) {
    const ie = company.stateRegistration ? ` · IE: ${company.stateRegistration}` : '';
    const im = company.municipalRegistration ? ` · IM: ${company.municipalRegistration}` : '';
    lines.push(`${getCompanyTaxIdLabel(company)}: ${company.cnpj}${ie}${im}`);
  }
  const showAddress = company.documentSettings?.showAddress !== false;
  const addr = formatCompanyAddressLine(company);
  if (showAddress && addr) lines.push(addr);
  const contact = company.documentSettings?.contactLine?.trim() || formatCompanyContactLine(company);
  if (contact) lines.push(contact);
  return lines;
}

export function buildCompanyDocumentFooterLines(company?: Company | null): string[] {
  if (!company) return [];
  const lines: string[] = [];
  const showSocial = company.documentSettings?.showSocial !== false;
  const social = formatCompanySocialSummary(company);
  if (showSocial && social) lines.push(social);
  if (company.documentSettings?.footerText?.trim()) {
    lines.push(company.documentSettings.footerText.trim());
  }
  return lines;
}
