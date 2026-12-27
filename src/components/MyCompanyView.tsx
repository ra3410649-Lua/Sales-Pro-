import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  FileText,
  Globe,
  ImagePlus,
  MapPin,
  Palette,
  Printer,
  Save,
  Share2,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import type { Company, CompanyBrandAssetMeta, CompanyBrandColors } from '../types/salespro';
import {
  BRAND_COLOR_PRESETS,
  DEFAULT_BRAND_COLORS,
  formatCepInput,
  formatCompanyContactLine,
  getCompanyDisplayName,
  normalizeWebsiteUrl,
  resolveCompanyBrandColors,
  sanitizeHexColor,
} from '../utils/companyBrand';
import { formatTaxIdInput } from '../utils/erpEngine';
import { formatBRL, formatDateBR } from '../utils/salesEngine';
import {
  removeCompanyBrandAsset,
  saveCompanyBrandAsset,
  useCompanyBrand,
} from '../hooks/useCompanyBrand';
import {
  CompanyDocumentFooter,
  CompanyDocumentHeader,
  CompanyLogoBox,
} from './CompanyBrandElements';

const BR_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
];

type TabId = 'dados' | 'identidade' | 'documentos';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const MyCompanyView: React.FC = () => {
  const { data, activeCompanyId, currentUser, saveCompany } = useSalesPro();
  const activeCompany = useMemo(
    () => data.companies.find((c) => c.id === activeCompanyId) ?? null,
    [data.companies, activeCompanyId],
  );
  const { logoDataUrl, coverDataUrl } = useCompanyBrand(activeCompany);

  const isAdmin = currentUser?.role === 'admin';

  const [tab, setTab] = useState<TabId>('dados');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  // Business data
  const [name, setName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [taxIdType, setTaxIdType] = useState<'cnpj' | 'cpf'>('cnpj');
  const [cnpj, setCnpj] = useState('');
  const [stateRegistration, setStateRegistration] = useState('');
  const [municipalRegistration, setMunicipalRegistration] = useState('');
  const [cnae, setCnae] = useState('');
  const [taxRegime, setTaxRegime] = useState<NonNullable<Company['taxRegime']>>('simples_nacional');
  const [fiscalEnvironment, setFiscalEnvironment] = useState<'homologacao' | 'producao'>('homologacao');

  // Address
  const [street, setStreet] = useState('');
  const [number, setNumber] = useState('');
  const [complement, setComplement] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [city, setCity] = useState('');
  const [stateUf, setStateUf] = useState('SP');
  const [zipCode, setZipCode] = useState('');

  // Contact & social
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [instagram, setInstagram] = useState('');
  const [facebook, setFacebook] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [youtube, setYoutube] = useState('');
  const [socialOther, setSocialOther] = useState('');

  // Fiscal details
  const [seriesNf, setSeriesNf] = useState('');
  const [nextNfNumber, setNextNfNumber] = useState(1);
  const [defaultCsosnOrCst, setDefaultCsosnOrCst] = useState('');
  const [defaultCfop, setDefaultCfop] = useState('');
  const [taxNotes, setTaxNotes] = useState('');

  // Visual identity
  const [logoMeta, setLogoMeta] = useState<CompanyBrandAssetMeta | undefined>(undefined);
  const [coverMeta, setCoverMeta] = useState<CompanyBrandAssetMeta | undefined>(undefined);
  const [colors, setColors] = useState<CompanyBrandColors>(DEFAULT_BRAND_COLORS);

  // Documents & footer
  const [contactLine, setContactLine] = useState('');
  const [footerText, setFooterText] = useState('');
  const [showAddress, setShowAddress] = useState(true);
  const [showSocial, setShowSocial] = useState(true);
  const [showTaxId, setShowTaxId] = useState(true);

  useEffect(() => {
    setFeedback(null);
    if (!activeCompany) return;
    setName(activeCompany.name ?? '');
    setTradeName(activeCompany.tradeName ?? '');
    setTaxIdType(activeCompany.taxIdType ?? 'cnpj');
    setCnpj(activeCompany.cnpj ?? '');
    setStateRegistration(activeCompany.stateRegistration ?? '');
    setMunicipalRegistration(activeCompany.municipalRegistration ?? '');
    setCnae(activeCompany.cnae ?? '');
    setTaxRegime(activeCompany.taxRegime ?? 'simples_nacional');
    setFiscalEnvironment(activeCompany.fiscalEnvironment ?? 'homologacao');

    setStreet(activeCompany.address?.street ?? '');
    setNumber(activeCompany.address?.number ?? '');
    setComplement(activeCompany.address?.complement ?? '');
    setNeighborhood(activeCompany.address?.neighborhood ?? '');
    setCity(activeCompany.address?.city ?? '');
    setStateUf(activeCompany.address?.state ?? 'SP');
    setZipCode(activeCompany.address?.zipCode ?? '');

    setPhone(activeCompany.phone ?? '');
    setWhatsapp(activeCompany.whatsapp ?? '');
    setEmail(activeCompany.email ?? '');
    setWebsite(activeCompany.website ?? '');
    setInstagram(activeCompany.socialLinks?.instagram ?? '');
    setFacebook(activeCompany.socialLinks?.facebook ?? '');
    setLinkedin(activeCompany.socialLinks?.linkedin ?? '');
    setYoutube(activeCompany.socialLinks?.youtube ?? '');
    setSocialOther(activeCompany.socialLinks?.other ?? '');

    setSeriesNf(activeCompany.fiscalDetails?.seriesNf ?? '');
    setNextNfNumber(activeCompany.fiscalDetails?.nextNfNumber ?? 1);
    setDefaultCsosnOrCst(activeCompany.fiscalDetails?.defaultCsosnOrCst ?? '');
    setDefaultCfop(activeCompany.fiscalDetails?.defaultCfop ?? '');
    setTaxNotes(activeCompany.fiscalDetails?.taxNotes ?? '');

    setLogoMeta(activeCompany.branding?.logo);
    setCoverMeta(activeCompany.branding?.cover);
    setColors(resolveCompanyBrandColors(activeCompany));

    setContactLine(activeCompany.documentSettings?.contactLine ?? '');
    setFooterText(activeCompany.documentSettings?.footerText ?? '');
    setShowAddress(activeCompany.documentSettings?.showAddress !== false);
    setShowSocial(activeCompany.documentSettings?.showSocial !== false);
    setShowTaxId(activeCompany.documentSettings?.showTaxId !== false);
  }, [activeCompany]);

  const previewCompany: Company | null = useMemo(() => {
    if (!activeCompany) return null;
    return {
      ...activeCompany,
      name: name.trim() || activeCompany.name,
      tradeName: tradeName.trim() || undefined,
      taxIdType,
      cnpj: cnpj.trim() || undefined,
      stateRegistration: stateRegistration.trim() || undefined,
      municipalRegistration: municipalRegistration.trim() || undefined,
      cnae: cnae.trim() || undefined,
      taxRegime,
      fiscalEnvironment,
      phone: phone.trim() || undefined,
      whatsapp: whatsapp.trim() || undefined,
      email: email.trim() || undefined,
      website: normalizeWebsiteUrl(website),
      address: {
        street: street.trim() || undefined,
        number: number.trim() || undefined,
        complement: complement.trim() || undefined,
        neighborhood: neighborhood.trim() || undefined,
        city: city.trim() || undefined,
        state: stateUf || undefined,
        zipCode: zipCode.trim() || undefined,
      },
      socialLinks: {
        instagram: instagram.trim() || undefined,
        facebook: facebook.trim() || undefined,
        linkedin: linkedin.trim() || undefined,
        youtube: youtube.trim() || undefined,
        other: socialOther.trim() || undefined,
      },
      fiscalDetails: {
        seriesNf: seriesNf.trim() || undefined,
        nextNfNumber: Number(nextNfNumber) > 0 ? Math.floor(Number(nextNfNumber)) : 1,
        defaultCsosnOrCst: defaultCsosnOrCst.trim() || undefined,
        defaultCfop: defaultCfop.trim() || undefined,
        taxNotes: taxNotes.trim() || undefined,
      },
      branding: {
        logo: logoMeta,
        cover: coverMeta,
        colors: {
          primary: sanitizeHexColor(colors.primary, DEFAULT_BRAND_COLORS.primary),
          secondary: sanitizeHexColor(colors.secondary, DEFAULT_BRAND_COLORS.secondary),
          accent: sanitizeHexColor(colors.accent, DEFAULT_BRAND_COLORS.accent),
        },
      },
      documentSettings: {
        contactLine: contactLine.trim() || undefined,
        footerText: footerText.trim() || undefined,
        showAddress,
        showSocial,
        showTaxId,
      },
    };
  }, [
    activeCompany,
    name,
    tradeName,
    taxIdType,
    cnpj,
    stateRegistration,
    municipalRegistration,
    cnae,
    taxRegime,
    fiscalEnvironment,
    phone,
    whatsapp,
    email,
    website,
    street,
    number,
    complement,
    neighborhood,
    city,
    stateUf,
    zipCode,
    instagram,
    facebook,
    linkedin,
    youtube,
    socialOther,
    seriesNf,
    nextNfNumber,
    defaultCsosnOrCst,
    defaultCfop,
    taxNotes,
    logoMeta,
    coverMeta,
    colors,
    contactLine,
    footerText,
    showAddress,
    showSocial,
    showTaxId,
  ]);

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!previewCompany || !isAdmin) return;
    if (previewCompany.name.trim().length < 2) {
      setFeedback({ type: 'err', text: 'Informe a Razão Social (mínimo 2 caracteres).' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await saveCompany(previewCompany);
      setFeedback({
        type: 'ok',
        text: `Dados e identidade visual de "${getCompanyDisplayName(previewCompany)}" salvos e aplicados em todo o sistema.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao salvar dados da empresa.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUploadAsset = async (kind: 'logo' | 'cover', file: File | undefined) => {
    if (!file || !activeCompany || !isAdmin) return;
    setFeedback(null);
    try {
      const meta = await saveCompanyBrandAsset(activeCompany.id, kind, file);
      if (kind === 'logo') {
        setLogoMeta(meta);
      } else {
        setCoverMeta(meta);
      }
      if (previewCompany) {
        const nextCompany: Company = {
          ...previewCompany,
          branding: {
            ...previewCompany.branding,
            [kind]: meta,
          },
        };
        await saveCompany(nextCompany);
      }
      setFeedback({
        type: 'ok',
        text: kind === 'logo' ? 'Logotipo enviado com segurança e aplicado aos documentos.' : 'Imagem de capa atualizada com sucesso.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Não foi possível enviar a imagem.',
      });
    }
  };

  const handleRemoveAsset = async (kind: 'logo' | 'cover') => {
    if (!activeCompany || !isAdmin) return;
    setFeedback(null);
    const key = kind === 'logo' ? logoMeta?.storageKey : coverMeta?.storageKey;
    try {
      await removeCompanyBrandAsset(activeCompany.id, key);
      if (kind === 'logo') {
        setLogoMeta(undefined);
      } else {
        setCoverMeta(undefined);
      }
      if (previewCompany) {
        const nextBranding = { ...previewCompany.branding };
        delete nextBranding[kind];
        await saveCompany({ ...previewCompany, branding: nextBranding });
      }
      setFeedback({
        type: 'ok',
        text: kind === 'logo' ? 'Logotipo removido. O espaço reservado voltará a ser exibido até novo envio.' : 'Imagem de capa removida.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Falha ao remover imagem.',
      });
    }
  };

  if (!activeCompany || !previewCompany) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <Building2 className="w-8 h-8 text-slate-400 mx-auto mb-2" />
        <p className="text-sm font-semibold text-slate-800">Nenhuma empresa ativa encontrada.</p>
        <p className="text-xs text-slate-500 mt-1">Cadastre uma empresa em Administração → Empresas para personalizar a identidade visual.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <CompanyLogoBox logoDataUrl={logoDataUrl} companyName={getCompanyDisplayName(previewCompany)} size="sm" />
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900">Minha Empresa</h1>
            <p className="text-sm text-slate-500 truncate">
              Cadastro completo, identidade visual e rodapé comercial exclusivos de{' '}
              <strong className="text-slate-800">{getCompanyDisplayName(activeCompany)}</strong>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-full">
            {[
              { id: 'dados', label: 'Dados Empresariais', icon: Building2 },
              { id: 'identidade', label: 'Identidade Visual', icon: Palette },
              { id: 'documentos', label: 'Documentos & Rodapé', icon: FileText },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as TabId)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    tab === item.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {isAdmin && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="px-4 py-2 rounded-lg text-white text-xs font-bold flex items-center gap-1.5 hover:opacity-95 disabled:opacity-60 transition-opacity"
              style={{ backgroundColor: colors.primary }}
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Salvando...' : 'Salvar Alterações'}
            </button>
          )}
        </div>
      </div>

      {!isAdmin && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center gap-2.5 text-xs text-amber-900">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>Visualização em modo leitura. Somente o perfil <strong>Administrador</strong> pode alterar os dados cadastrais, logotipo e identidade visual da empresa.</span>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <ShieldAlert className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* TAB 1: DADOS EMPRESARIAIS */}
      {tab === 'dados' && (
        <form onSubmit={(e) => void handleSave(e)} className="space-y-5 text-xs">
          {/* Core registration */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4" style={{ color: colors.secondary }} />
              Identificação e Enquadramento Fiscal
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Razão Social *</label>
                <input
                  required
                  disabled={!isAdmin}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Nome Fantasia</label>
                <input
                  disabled={!isAdmin}
                  value={tradeName}
                  onChange={(e) => setTradeName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tipo de Documento</label>
                <select
                  disabled={!isAdmin}
                  value={taxIdType}
                  onChange={(e) => {
                    setTaxIdType(e.target.value as 'cnpj' | 'cpf');
                    setCnpj('');
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                >
                  <option value="cnpj">Pessoa Jurídica (CNPJ)</option>
                  <option value="cpf">Pessoa Física (CPF)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{taxIdType === 'cpf' ? 'CPF' : 'CNPJ'}</label>
                <input
                  disabled={!isAdmin}
                  value={cnpj}
                  onChange={(e) => setCnpj(formatTaxIdInput(e.target.value))}
                  placeholder={taxIdType === 'cpf' ? '000.000.000-00' : '00.000.000/0000-00'}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Inscrição Estadual (IE)</label>
                <input
                  disabled={!isAdmin}
                  value={stateRegistration}
                  onChange={(e) => setStateRegistration(e.target.value)}
                  placeholder="Isento ou número"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Inscrição Municipal (IM)</label>
                <input
                  disabled={!isAdmin}
                  value={municipalRegistration}
                  onChange={(e) => setMunicipalRegistration(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">CNAE Principal</label>
                <input
                  disabled={!isAdmin}
                  value={cnae}
                  onChange={(e) => setCnae(e.target.value)}
                  placeholder="Ex.: 6202-3/00"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Regime Tributário</label>
                <select
                  disabled={!isAdmin}
                  value={taxRegime}
                  onChange={(e) => setTaxRegime(e.target.value as NonNullable<Company['taxRegime']>)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                >
                  <option value="mei">MEI</option>
                  <option value="simples_nacional">Simples Nacional</option>
                  <option value="lucro_presumido">Lucro Presumido</option>
                  <option value="lucro_real">Lucro Real</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ambiente Fiscal</label>
                <select
                  disabled={!isAdmin}
                  value={fiscalEnvironment}
                  onChange={(e) => setFiscalEnvironment(e.target.value as 'homologacao' | 'producao')}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                >
                  <option value="homologacao">Homologação (Testes)</option>
                  <option value="producao">Produção</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Série NF / Próximo Nº</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    disabled={!isAdmin}
                    value={seriesNf}
                    onChange={(e) => setSeriesNf(e.target.value)}
                    placeholder="Série 1"
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-50"
                  />
                  <input
                    disabled={!isAdmin}
                    type="number"
                    min={1}
                    value={nextNfNumber}
                    onChange={(e) => setNextNfNumber(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">CSOSN / CST Padrão</label>
                <input
                  disabled={!isAdmin}
                  value={defaultCsosnOrCst}
                  onChange={(e) => setDefaultCsosnOrCst(e.target.value)}
                  placeholder="Ex.: 102"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">CFOP Padrão</label>
                <input
                  disabled={!isAdmin}
                  value={defaultCfop}
                  onChange={(e) => setDefaultCfop(e.target.value)}
                  placeholder="Ex.: 5102"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-50"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Observações Fiscais Padrão</label>
                <input
                  disabled={!isAdmin}
                  value={taxNotes}
                  onChange={(e) => setTaxNotes(e.target.value)}
                  placeholder="Ex.: Documento emitido por ME/EPP optante pelo Simples Nacional"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>
            </div>
          </div>

          {/* Address */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <MapPin className="w-4 h-4" style={{ color: colors.secondary }} />
              Endereço Completo
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">CEP</label>
                <input
                  disabled={!isAdmin}
                  value={zipCode}
                  onChange={(e) => setZipCode(formatCepInput(e.target.value))}
                  placeholder="00000-000"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-50"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block font-semibold text-slate-700 mb-1">Logradouro / Rua / Avenida</label>
                <input
                  disabled={!isAdmin}
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Número</label>
                <input
                  disabled={!isAdmin}
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Complemento</label>
                <input
                  disabled={!isAdmin}
                  value={complement}
                  onChange={(e) => setComplement(e.target.value)}
                  placeholder="Sala, Bloco..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Bairro</label>
                <input
                  disabled={!isAdmin}
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block font-semibold text-slate-700 mb-1">Cidade</label>
                <input
                  disabled={!isAdmin}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">UF</label>
                <select
                  disabled={!isAdmin}
                  value={stateUf}
                  onChange={(e) => setStateUf(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                >
                  {BR_STATES.map((uf) => (
                    <option key={uf} value={uf}>{uf}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Contact & Social */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Globe className="w-4 h-4" style={{ color: colors.secondary }} />
                Contatos e Site
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Telefone</label>
                  <input disabled={!isAdmin} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 3000-0000" className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">WhatsApp</label>
                  <input disabled={!isAdmin} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="(11) 99000-0000" className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">E-mail Comercial</label>
                  <input disabled={!isAdmin} type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Site</label>
                  <input disabled={!isAdmin} value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://suaempresa.com.br" className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50" />
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Share2 className="w-4 h-4" style={{ color: colors.secondary }} />
                Redes Sociais
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Instagram</label>
                  <input disabled={!isAdmin} value={instagram} onChange={(e) => setInstagram(e.target.value)} placeholder="@suaempresa" className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Facebook</label>
                  <input disabled={!isAdmin} value={facebook} onChange={(e) => setFacebook(e.target.value)} placeholder="fb.com/suaempresa" className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">LinkedIn</label>
                  <input disabled={!isAdmin} value={linkedin} onChange={(e) => setLinkedin(e.target.value)} placeholder="linkedin.com/company/..." className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">YouTube / Outra rede</label>
                  <input disabled={!isAdmin} value={youtube} onChange={(e) => setYoutube(e.target.value)} placeholder="youtube.com/@..." className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Link / Canal Adicional</label>
                  <input disabled={!isAdmin} value={socialOther} onChange={(e) => setSocialOther(e.target.value)} placeholder="Ex.: TikTok @suaempresa ou catálogo digital" className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50" />
                </div>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* TAB 2: IDENTIDADE VISUAL */}
      {tab === 'identidade' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 text-xs">
          {/* Controls */}
          <div className="xl:col-span-5 space-y-5">
            {/* Logo upload */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Logotipo da Empresa</h2>
                  <p className="text-[11px] text-slate-500">
                    PNG, JPG ou WebP (máx. 2 MB). Armazenado isoladamente para esta empresa.
                  </p>
                </div>
                {logoMeta && <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">Ativo</span>}
              </div>

              <div className="flex items-center gap-4">
                <CompanyLogoBox
                  logoDataUrl={logoDataUrl}
                  companyName={getCompanyDisplayName(previewCompany)}
                  size="lg"
                  placeholderLabel="Aguardando logotipo"
                />
                <div className="space-y-2 flex-1 min-w-0">
                  {logoMeta ? (
                    <div className="text-[11px] text-slate-600 space-y-0.5">
                      <p className="font-semibold text-slate-800 truncate">{logoMeta.fileName}</p>
                      <p className="font-mono text-slate-500">{logoMeta.mimeType.replace('image/', '').toUpperCase()} · {formatBytes(logoMeta.sizeBytes)}</p>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      Nenhum logotipo enviado ainda. Um espaço reservado será exibido até o envio da imagem oficial.
                    </p>
                  )}

                  <input
                    ref={logoInputRef}
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      void handleUploadAsset('logo', f);
                    }}
                  />

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!isAdmin}
                      onClick={() => logoInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold flex items-center gap-1.5 hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {logoMeta ? 'Substituir Logo' : 'Enviar Logo'}
                    </button>
                    {logoMeta && isAdmin && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveAsset('logo')}
                        className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 font-semibold flex items-center gap-1 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remover
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Cover upload */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Imagem de Capa</h2>
                <p className="text-[11px] text-slate-500">
                  Exibida como fundo do cabeçalho institucional no Dashboard (PNG, JPG ou WebP, máx. 2 MB).
                </p>
              </div>
              <div className="relative h-28 rounded-xl overflow-hidden border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center">
                {coverDataUrl ? (
                  <img src={coverDataUrl} alt="Capa da empresa" className="w-full h-full object-cover" />
                ) : (
                  <div className="text-center text-slate-400 space-y-1">
                    <ImagePlus className="w-5 h-5 mx-auto" />
                    <p className="text-[11px] font-medium">Nenhuma imagem de capa cadastrada</p>
                  </div>
                )}
              </div>
              <input
                ref={coverInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  void handleUploadAsset('cover', f);
                }}
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => coverInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-800 font-semibold flex items-center gap-1.5 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {coverMeta ? 'Substituir Capa' : 'Enviar Capa'}
                </button>
                {coverMeta && isAdmin && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveAsset('cover')}
                    className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 font-semibold flex items-center gap-1 hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remover
                  </button>
                )}
              </div>
            </div>

            {/* Colors */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Cores da Marca</h2>
                <p className="text-[11px] text-slate-500">Aplicadas automaticamente no Dashboard, recibos, orçamentos, pedidos e relatórios PDF.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {([
                  { key: 'primary', label: 'Primária' },
                  { key: 'secondary', label: 'Secundária' },
                  { key: 'accent', label: 'Destaque' },
                ] as const).map(({ key, label }) => (
                  <div key={key} className="space-y-1">
                    <label className="block font-semibold text-slate-700">{label}</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        disabled={!isAdmin}
                        value={sanitizeHexColor(colors[key], DEFAULT_BRAND_COLORS[key])}
                        onChange={(e) => setColors((prev) => ({ ...prev, [key]: e.target.value }))}
                        className="w-9 h-8 rounded border border-slate-200 cursor-pointer bg-white p-0.5 disabled:opacity-50"
                      />
                      <input
                        disabled={!isAdmin}
                        value={colors[key]}
                        onChange={(e) => setColors((prev) => ({ ...prev, [key]: e.target.value }))}
                        className="w-full min-w-0 px-2 py-1.5 border border-slate-200 rounded-lg font-mono text-[11px] disabled:bg-slate-50"
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-600">Paletas prontas:</p>
                <div className="flex flex-wrap gap-1.5">
                  {BRAND_COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={!isAdmin}
                      onClick={() => setColors(preset.colors)}
                      className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center gap-1.5 text-[11px] font-medium text-slate-700 disabled:opacity-50"
                    >
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: preset.colors.primary }} />
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: preset.colors.secondary }} />
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Live Preview */}
          <div className="xl:col-span-7 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Pré-visualização em Tempo Real</h2>
                <span className="text-[11px] text-slate-500">Atualiza conforme você edita</span>
              </div>

              {/* Dashboard banner preview */}
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Cabeçalho do Dashboard</p>
                <div
                  className="relative rounded-xl overflow-hidden text-white p-5 flex flex-wrap items-center justify-between gap-4"
                  style={{ backgroundColor: sanitizeHexColor(colors.primary, DEFAULT_BRAND_COLORS.primary) }}
                >
                  {coverDataUrl && (
                    <>
                      <img src={coverDataUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-30" />
                      <div className="absolute inset-0" style={{ background: `linear-gradient(90deg, ${sanitizeHexColor(colors.primary, DEFAULT_BRAND_COLORS.primary)}ee 0%, ${sanitizeHexColor(colors.primary, DEFAULT_BRAND_COLORS.primary)}99 100%)` }} />
                    </>
                  )}
                  <div className="relative flex items-center gap-3.5 min-w-0">
                    <CompanyLogoBox
                      logoDataUrl={logoDataUrl}
                      companyName={getCompanyDisplayName(previewCompany)}
                      size="md"
                      invertPlaceholder
                      placeholderLabel="Sem logo"
                    />
                    <div className="min-w-0">
                      <p className="text-base font-bold leading-tight truncate">{getCompanyDisplayName(previewCompany)}</p>
                      <p className="text-xs text-white/80 truncate">{previewCompany.name}</p>
                      {previewCompany.cnpj && <p className="text-[11px] font-mono text-white/70 mt-0.5">{previewCompany.taxIdType === 'cpf' ? 'CPF' : 'CNPJ'}: {previewCompany.cnpj}</p>}
                    </div>
                  </div>
                  <div
                    className="relative px-3 py-1.5 rounded-lg text-[11px] font-bold text-white shrink-0"
                    style={{ backgroundColor: sanitizeHexColor(colors.accent, DEFAULT_BRAND_COLORS.accent) }}
                  >
                    Identidade Ativa
                  </div>
                </div>
              </div>

              {/* Commercial header preview */}
              <div className="space-y-1.5 pt-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Cabeçalho de Recibos, Orçamentos e Pedidos</p>
                <div className="border border-slate-200 rounded-xl p-5 bg-white">
                  <CompanyDocumentHeader
                    company={previewCompany}
                    documentTitle="ORÇAMENTO COMERCIAL"
                    documentNumber="ORC-2026-0042"
                    subtitle={`Emissão: ${formatDateBR(new Date().toISOString().slice(0, 10))}`}
                    logoOverride={logoDataUrl}
                  />
                  <div className="py-3 text-[11px] text-slate-500 flex justify-between">
                    <span>Item exemplo: Licença Corporativa Anual (1x)</span>
                    <strong className="font-mono text-slate-900">{formatBRL(2400)}</strong>
                  </div>
                  <CompanyDocumentFooter company={previewCompany} />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: DOCUMENTOS & RODAPÉ */}
      {tab === 'documentos' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 text-xs">
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Contato & Rodapé para Documentos Comerciais</h2>
            <p className="text-[11px] text-slate-500">
              Essas informações serão inseridas automaticamente nos orçamentos, pedidos, recibos, comprovantes, relatórios PDF/Excel e impressões.
            </p>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Linha de Contato Comercial (opcional)</label>
              <input
                disabled={!isAdmin}
                value={contactLine}
                onChange={(e) => setContactLine(e.target.value)}
                placeholder={formatCompanyContactLine(previewCompany) || 'Ex.: Seg. a Sex. 08h-18h · WhatsApp (11) 99999-0000'}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
              <p className="text-[10px] text-slate-400 mt-1">Se vazio, usa automaticamente telefone, WhatsApp, e-mail e site.</p>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Rodapé Padrão dos Documentos</label>
              <textarea
                disabled={!isAdmin}
                rows={4}
                value={footerText}
                onChange={(e) => setFooterText(e.target.value)}
                placeholder="Ex.: Obrigado pela preferência! Garantia de 90 dias conforme CDC. Proposta válida por 10 dias corridos."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <p className="font-semibold text-slate-700">Exibir automaticamente nos documentos:</p>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" disabled={!isAdmin} checked={showTaxId} onChange={(e) => setShowTaxId(e.target.checked)} className="rounded border-slate-300" />
                <span>CNPJ/CPF, Inscrição Estadual e Municipal</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" disabled={!isAdmin} checked={showAddress} onChange={(e) => setShowAddress(e.target.checked)} className="rounded border-slate-300" />
                <span>Endereço completo com CEP</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" disabled={!isAdmin} checked={showSocial} onChange={(e) => setShowSocial(e.target.checked)} className="rounded border-slate-300" />
                <span>Redes sociais no rodapé</span>
              </label>
            </div>
          </div>

          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Modelo de Impressão Comercial</h2>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 font-semibold flex items-center gap-1.5 hover:bg-slate-50 no-print"
              >
                <Printer className="w-3.5 h-3.5" /> Imprimir Modelo
              </button>
            </div>

            <div className="border border-slate-200 rounded-xl p-6 space-y-4">
              <CompanyDocumentHeader
                company={previewCompany}
                documentTitle="PEDIDO / ORÇAMENTO"
                documentNumber="ORC-2026-0001"
                subtitle={`Validade: 10 dias · ${formatDateBR(new Date().toISOString().slice(0, 10))}`}
                logoOverride={logoDataUrl}
              />

              <div className="grid grid-cols-2 gap-3 text-[11px] bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div>
                  <p className="text-slate-400 font-semibold uppercase text-[10px]">Cliente</p>
                  <p className="font-bold text-slate-900">Cliente Exemplo Ltda</p>
                  <p className="text-slate-500">contato@clienteexemplo.com.br</p>
                </div>
                <div className="text-right">
                  <p className="text-slate-400 font-semibold uppercase text-[10px]">Condição de Pagamento</p>
                  <p className="font-semibold text-slate-800">Pix ou Cartão em até 3x</p>
                </div>
              </div>

              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2">Descrição</th>
                    <th className="py-2 text-center">Qtd.</th>
                    <th className="py-2 text-right">Unitário</th>
                    <th className="py-2 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-2 font-medium text-slate-800">Produto / Serviço de Demonstração</td>
                    <td className="py-2 text-center font-mono">2</td>
                    <td className="py-2 text-right font-mono">{formatBRL(750)}</td>
                    <td className="py-2 text-right font-mono font-bold text-slate-900">{formatBRL(1500)}</td>
                  </tr>
                </tbody>
              </table>

              <div className="flex justify-end pt-2 border-t border-slate-200">
                <div className="text-right">
                  <p className="text-[10px] uppercase text-slate-500 font-semibold">Total Geral</p>
                  <p className="text-lg font-bold font-mono" style={{ color: sanitizeHexColor(colors.primary, DEFAULT_BRAND_COLORS.primary) }}>
                    {formatBRL(1500)}
                  </p>
                </div>
              </div>

              <CompanyDocumentFooter company={previewCompany} extraNote="Modelo ilustrativo com a identidade visual da empresa ativa." />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
