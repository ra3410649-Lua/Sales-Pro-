import React from 'react';
import { ImageOff } from 'lucide-react';
import type { Company } from '../types/salespro';
import {
  buildCompanyDocumentFooterLines,
  buildCompanyDocumentHeaderLines,
  getCompanyDisplayName,
  resolveCompanyBrandColors,
} from '../utils/companyBrand';
import { useCompanyBrand } from '../hooks/useCompanyBrand';

interface CompanyLogoBoxProps {
  logoDataUrl: string | null;
  companyName?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  placeholderLabel?: string;
  className?: string;
  invertPlaceholder?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<CompanyLogoBoxProps['size']>, string> = {
  xs: 'w-9 h-9 text-[9px]',
  sm: 'w-12 h-12 text-[9px]',
  md: 'w-20 h-16 text-[10px]',
  lg: 'w-32 h-24 text-[11px]',
};

/**
 * Displays ONLY the company's uploaded logo.
 * Never renders a generic fake logo when none has been uploaded — shows a discrete reserved placeholder instead.
 */
export const CompanyLogoBox: React.FC<CompanyLogoBoxProps> = ({
  logoDataUrl,
  companyName,
  size = 'md',
  placeholderLabel = 'Sem logo',
  className = '',
  invertPlaceholder = false,
}) => {
  const sizeClass = SIZE_CLASSES[size];

  if (logoDataUrl) {
    return (
      <div
        className={`${sizeClass} rounded-lg bg-white border border-slate-200 overflow-hidden flex items-center justify-center p-1 shrink-0 ${className}`}
      >
        <img
          src={logoDataUrl}
          alt={companyName ? `Logotipo de ${companyName}` : 'Logotipo da empresa'}
          className="max-w-full max-h-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      title="Logotipo não cadastrado — envie em Minha Empresa"
      className={`${sizeClass} rounded-lg border border-dashed flex flex-col items-center justify-center gap-0.5 text-center px-1 shrink-0 ${
        invertPlaceholder
          ? 'border-white/30 bg-white/5 text-white/65'
          : 'border-slate-300 bg-slate-50 text-slate-400'
      } ${className}`}
    >
      <ImageOff className={size === 'xs' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
      {size !== 'xs' && <span className="font-semibold leading-tight">{placeholderLabel}</span>}
    </div>
  );
};

interface CompanyDocumentHeaderProps {
  company?: Company | null;
  documentTitle: string;
  documentNumber?: string;
  subtitle?: string;
  compact?: boolean;
  logoOverride?: string | null;
}

export const CompanyDocumentHeader: React.FC<CompanyDocumentHeaderProps> = ({
  company,
  documentTitle,
  documentNumber,
  subtitle,
  compact = false,
  logoOverride,
}) => {
  const loaded = useCompanyBrand(company);
  const logoDataUrl = logoOverride !== undefined ? logoOverride : loaded.logoDataUrl;
  const colors = resolveCompanyBrandColors(company);
  const headerLines = buildCompanyDocumentHeaderLines(company);

  return (
    <div className="space-y-3">
      <div className="h-1.5 w-full rounded-full" style={{ backgroundColor: colors.primary }} />
      <div className={`flex flex-col sm:flex-row sm:flex-nowrap items-start justify-between gap-4 border-b border-slate-200 ${compact ? 'pb-3' : 'pb-4'}`}>
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <CompanyLogoBox
            logoDataUrl={logoDataUrl}
            companyName={getCompanyDisplayName(company)}
            size={compact ? 'sm' : 'md'}
            placeholderLabel="Espaço para logo"
          />
          <div className="min-w-0 space-y-0.5">
            <p className={`${compact ? 'text-sm' : 'text-base'} font-bold text-slate-900 leading-tight`}>
              {headerLines[0]}
            </p>
            {headerLines.slice(1).map((line, i) => (
              <p key={i} className="text-[11px] text-slate-600 leading-snug">
                {line}
              </p>
            ))}
          </div>
        </div>

        <div className="text-left sm:text-right shrink-0 sm:max-w-[190px]">
          <p
            className="text-[11px] font-bold uppercase tracking-wider"
            style={{ color: colors.secondary }}
          >
            {documentTitle}
          </p>
          {documentNumber && (
            <p className="text-base font-bold font-mono text-slate-900">{documentNumber}</p>
          )}
          {subtitle && <p className="text-[11px] text-slate-500">{subtitle}</p>}
        </div>
      </div>
    </div>
  );
};

interface CompanyDocumentFooterProps {
  company?: Company | null;
  extraNote?: string;
}

export const CompanyDocumentFooter: React.FC<CompanyDocumentFooterProps> = ({
  company,
  extraNote,
}) => {
  const colors = resolveCompanyBrandColors(company);
  const lines = buildCompanyDocumentFooterLines(company);

  if (lines.length === 0 && !extraNote) return null;

  return (
    <div
      className="pt-3 mt-3 border-t-2 text-[11px] text-slate-600 space-y-1 text-center"
      style={{ borderColor: colors.primary }}
    >
      {lines.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
      {extraNote && <p className="text-[10px] text-slate-400">{extraNote}</p>}
    </div>
  );
};
