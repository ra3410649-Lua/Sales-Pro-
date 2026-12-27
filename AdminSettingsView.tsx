import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Building2, CheckCircle2, Copy, Database, Download, Lock, Plus, RefreshCw, Server, Shield, Upload } from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import type { RolePermission, UserRole } from '../types/salespro';
import type { MercadoPagoPlatformStatus } from '../types/erp2';
import { exportBackupJSON } from '../utils/exportReports';
import { formatDateTimeBR } from '../utils/salesEngine';
import { formatTaxIdInput } from '../utils/erpEngine';
import { ProductsView } from './ProductsView';
import { CompanyLogoBox } from './CompanyBrandElements';
import { useCompanyBrand } from '../hooks/useCompanyBrand';
import { getCompanyDisplayName, resolveCompanyBrandColors } from '../utils/companyBrand';
import type { Company } from '../types/salespro';

const CompanyAdminCard: React.FC<{
  company: Company;
  isActive: boolean;
  canToggleStatus: boolean;
  onCustomize: () => void;
  onToggleStatus: () => void;
}> = ({ company, isActive, canToggleStatus, onCustomize, onToggleStatus }) => {
  const { logoDataUrl } = useCompanyBrand(company);
  const colors = resolveCompanyBrandColors(company);
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <CompanyLogoBox logoDataUrl={logoDataUrl} companyName={getCompanyDisplayName(company)} size="sm" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">{company.tradeName || company.name}</p>
            <p className="text-xs text-slate-500 truncate">{company.name}</p>
          </div>
        </div>
        <span
          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${
            company.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
          }`}
        >
          {company.status === 'active' ? 'Ativa' : 'Inativa'}
        </span>
      </div>
      <div className="text-xs text-slate-600 pt-2 border-t border-slate-100 space-y-0.5">
        {company.cnpj && <p className="font-mono">{company.cnpj}</p>}
        {company.taxRegime && <p className="font-semibold text-blue-700 uppercase text-[10px]">Regime: {company.taxRegime.replace('_', ' ')}</p>}
        {company.cnae && <p className="font-mono text-[11px]">CNAE: {company.cnae}</p>}
        {company.email && <p>{company.email}</p>}
        {company.phone && <p>{company.phone}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
        <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
          <span className="w-3 h-3 rounded-full border border-slate-200" style={{ backgroundColor: colors.primary }} />
          <span className="w-3 h-3 rounded-full border border-slate-200" style={{ backgroundColor: colors.secondary }} />
          <span className="w-3 h-3 rounded-full border border-slate-200" style={{ backgroundColor: colors.accent }} />
          <span>{isActive ? 'Empresa ativa' : 'Multi-empresa'}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {canToggleStatus && (
            <button
              type="button"
              onClick={onToggleStatus}
              className="px-2.5 py-1 rounded-md border border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
            >
              {company.status === 'active' ? 'Desativar' : 'Ativar'}
            </button>
          )}
          <button
            type="button"
            onClick={onCustomize}
            className="px-2.5 py-1 rounded-md border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            Personalizar
          </button>
        </div>
      </div>
    </div>
  );
};

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrador',
  manager: 'Gerente',
  seller: 'Vendedor',
  operator: 'Operador de Caixa',
};

export const AdminSettingsView: React.FC<{ onNavigate?: (view: string) => void }> = ({ onNavigate }) => {
  const {
    data,
    authMode,
    currentUser,
    activeCompanyId,
    setActiveCompanyId,
    updateUserRole,
    saveCompany,
    toggleCompanyStatus,
    saveRolePermission,
    restoreFromBackup,
    resetDemoWorkspace,
  } = useSalesPro();

  const [tab, setTab] = useState<'products' | 'companies' | 'platform' | 'permissions' | 'users' | 'audit' | 'backup'>('products');
  const [backupNotice, setBackupNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [platformStatus, setPlatformStatus] = useState<MercadoPagoPlatformStatus | null>(null);
  const [loadingPlatform, setLoadingPlatform] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const [auditSearch, setAuditSearch] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Company form
  const [compName, setCompName] = useState('');
  const [compTradeName, setCompTradeName] = useState('');
  const [compCnpj, setCompCnpj] = useState('');
  const [compEmail, setCompEmail] = useState('');
  const [compPhone, setCompPhone] = useState('');
  const [compTaxRegime, setCompTaxRegime] = useState<'mei' | 'simples_nacional' | 'lucro_presumido' | 'lucro_real'>('simples_nacional');
  const [compIE, setCompIE] = useState('');
  const [compIM, setCompIM] = useState('');
  const [compCnae, setCompCnae] = useState('');
  const [compFiscalEnv, setCompFiscalEnv] = useState<'homologacao' | 'producao'>('homologacao');

  const isAdmin = currentUser?.role === 'admin';

  const loadPlatformStatus = useCallback(async () => {
    setLoadingPlatform(true);
    try {
      const resp = await fetch('/api/mp/platform');
      if (!resp.ok) return;
      const json = (await resp.json()) as MercadoPagoPlatformStatus;
      setPlatformStatus(json);
    } finally {
      setLoadingPlatform(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'platform') {
      void loadPlatformStatus();
    }
  }, [tab, loadPlatformStatus]);

  const copyPlatformUrl = async (url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedMsg(`${label} copiada.`);
      window.setTimeout(() => setCopiedMsg(null), 2500);
    } catch {
      setCopiedMsg('Não foi possível copiar automaticamente.');
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setBackupNotice({ kind: 'err', text: 'Estrutura de backup inválida (esperado objeto JSON).' });
        return;
      }
      await restoreFromBackup(parsed);
      setBackupNotice({ kind: 'ok', text: 'Backup restaurado com sucesso.' });
    } catch {
      setBackupNotice({ kind: 'err', text: 'Arquivo JSON inválido para restauração.' });
    } finally {
      e.target.value = '';
    }
  };

  const handleAddCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compName.trim()) return;
    await saveCompany({
      name: compName.trim(),
      tradeName: compTradeName.trim() || undefined,
      cnpj: compCnpj.trim() || undefined,
      email: compEmail.trim() || undefined,
      phone: compPhone.trim() || undefined,
      taxRegime: compTaxRegime,
      stateRegistration: compIE.trim() || undefined,
      municipalRegistration: compIM.trim() || undefined,
      cnae: compCnae.trim() || undefined,
      fiscalEnvironment: compFiscalEnv,
      status: 'active',
    });
    setCompName('');
    setCompTradeName('');
    setCompCnpj('');
    setCompEmail('');
    setCompPhone('');
    setCompIE('');
    setCompIM('');
    setCompCnae('');
  };

  const togglePermissionFlag = (perm: RolePermission, field: keyof Omit<RolePermission, 'role' | 'maxDiscountPercent'>) => {
    if (!isAdmin) return;
    void saveRolePermission({ ...perm, [field]: !perm[field] });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Painel Administrativo & SaaS</h1>
          <p className="text-sm text-slate-500">
            Empresas (multi-tenant), permissões por perfil, usuários, produtos ERP, auditoria e backup.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            { id: 'products', label: 'Produtos' },
            { id: 'companies', label: 'Empresas' },
            ...(isAdmin ? [{ id: 'platform', label: 'Plataforma SaaS' }] : []),
            { id: 'permissions', label: 'Permissões' },
            { id: 'users', label: 'Usuários' },
            { id: 'audit', label: 'Auditoria' },
            { id: 'backup', label: 'Backup' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === item.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'products' && <ProductsView />}

      {tab === 'companies' && (
        <div className="space-y-5">
          {isAdmin && (
            <form onSubmit={(e) => void handleAddCompany(e)} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-600" />
                <h2 className="text-sm font-bold text-slate-900">Cadastrar Nova Empresa / Filial (Arquitetura SaaS)</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                <input required placeholder="Razão Social *" value={compName} onChange={(e) => setCompName(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
                <input placeholder="Nome Fantasia" value={compTradeName} onChange={(e) => setCompTradeName(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
                <input placeholder="CNPJ" value={compCnpj} onChange={(e) => setCompCnpj(formatTaxIdInput(e.target.value))} className="px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                <input type="email" placeholder="E-mail" value={compEmail} onChange={(e) => setCompEmail(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
                <select value={compTaxRegime} onChange={(e) => setCompTaxRegime(e.target.value as typeof compTaxRegime)} className="px-3 py-2 border border-slate-200 rounded-lg bg-white">
                  <option value="mei">MEI</option>
                  <option value="simples_nacional">Simples Nacional</option>
                  <option value="lucro_presumido">Lucro Presumido</option>
                  <option value="lucro_real">Lucro Real</option>
                </select>
                <input placeholder="Inscrição Estadual (IE)" value={compIE} onChange={(e) => setCompIE(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                <input placeholder="Inscrição Municipal (IM)" value={compIM} onChange={(e) => setCompIM(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                <input placeholder="CNAE Principal" value={compCnae} onChange={(e) => setCompCnae(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                <select value={compFiscalEnv} onChange={(e) => setCompFiscalEnv(e.target.value as typeof compFiscalEnv)} className="px-3 py-2 border border-slate-200 rounded-lg bg-white">
                  <option value="homologacao">Fiscal: Homologação</option>
                  <option value="producao">Fiscal: Produção</option>
                </select>
                <button type="submit" className="px-4 py-2 rounded-lg bg-navy-900 text-white font-semibold flex items-center justify-center gap-1.5 hover:bg-navy-800">
                  <Plus className="w-4 h-4" /> Adicionar Empresa
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.companies.map((c) => (
              <CompanyAdminCard
                key={c.id}
                company={c}
                isActive={c.id === activeCompanyId}
                canToggleStatus={isAdmin && data.companies.length > 1}
                onToggleStatus={() => void toggleCompanyStatus(c.id)}
                onCustomize={() => {
                  setActiveCompanyId(c.id);
                  onNavigate?.('my_company');
                }}
              />
            ))}
          </div>
        </div>
      )}

      {tab === 'platform' && isAdmin && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-navy-950 text-white flex items-center justify-center shrink-0">
                  <Server className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Configurações Globais da Plataforma (Mercado Pago SaaS)</h2>
                  <p className="text-xs text-slate-500">
                    Credenciais pertencem ao aplicativo principal SalesPro e ficam apenas em variáveis de ambiente no servidor. Nenhum segredo é exibido aqui.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadPlatformStatus()}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingPlatform ? 'animate-spin' : ''}`} /> Atualizar Status
              </button>
            </div>

            {copiedMsg && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                {copiedMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Ambiente (MERCADO_PAGO_ENV)</p>
                <p className="font-bold text-slate-900 mt-1 uppercase">
                  {platformStatus?.environment === 'production' ? 'Produção' : 'Sandbox / Testes'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">App OAuth (CLIENT_ID / SECRET)</p>
                <p className={`font-bold mt-1 flex items-center gap-1 ${platformStatus?.oauthAppConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {platformStatus?.oauthAppConfigured ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                  {platformStatus?.oauthAppConfigured ? 'Configurado' : 'Pendente'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Webhook (WEBHOOK_SECRET)</p>
                <p className={`font-bold mt-1 flex items-center gap-1 ${platformStatus?.webhookSecretConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {platformStatus?.webhookSecretConfigured ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                  {platformStatus?.webhookSecretConfigured ? 'HMAC-SHA256 ativo' : 'Pendente'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Cofre (MP_TOKEN_ENCRYPTION_KEY)</p>
                <p className={`font-bold mt-1 flex items-center gap-1 ${platformStatus?.encryptionKeyConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {platformStatus?.encryptionKeyConfigured ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                  {platformStatus?.encryptionKeyConfigured ? 'Persistente (AES-256)' : 'Efêmera (dev)'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-[11px] font-semibold text-slate-600 mb-1">Redirect URI Oficial (OAuth Callback)</p>
                <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2">
                  <code className="font-mono text-[11px] text-slate-800 truncate flex-1">
                    {platformStatus?.callbackUrl || `${window.location.origin}/auth/callback`}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyPlatformUrl(platformStatus?.callbackUrl || `${window.location.origin}/auth/callback`, 'Redirect URI')}
                    className="p-1 rounded bg-white border border-slate-200 hover:bg-slate-100"
                  >
                    <Copy className="w-3.5 h-3.5 text-slate-600" />
                  </button>
                </div>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-600 mb-1">Endpoint Global de Webhook</p>
                <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2">
                  <code className="font-mono text-[11px] text-slate-800 truncate flex-1">
                    {platformStatus?.globalWebhookUrl || `${window.location.origin}/api/mp/webhooks`}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyPlatformUrl(platformStatus?.globalWebhookUrl || `${window.location.origin}/api/mp/webhooks`, 'URL Global de Webhook')}
                    className="p-1 rounded bg-white border border-slate-200 hover:bg-slate-100"
                  >
                    <Copy className="w-3.5 h-3.5 text-slate-600" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Empresas com Mercado Pago Conectado ({platformStatus?.connectedCompaniesCount ?? 0})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[11px] text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left py-2 pr-3 font-semibold">Empresa ID</th>
                    <th className="text-left py-2 px-2 font-semibold">Conta Mercado Pago</th>
                    <th className="text-center py-2 px-2 font-semibold">Ambiente</th>
                    <th className="text-center py-2 px-2 font-semibold">Status</th>
                    <th className="text-left py-2 pl-2 font-semibold">Último Teste / Erro</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(platformStatus?.companies ?? []).map((item) => (
                    <tr key={item.companyId}>
                      <td className="py-2 pr-3 font-mono font-semibold text-slate-900">{item.companyId}</td>
                      <td className="py-2 px-2 text-slate-700">{item.mpNickname || item.mpUserId || '—'}</td>
                      <td className="py-2 px-2 text-center uppercase text-[10px] font-bold">{item.environment}</td>
                      <td className="py-2 px-2 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                            item.status === 'connected'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : item.status === 'error'
                                ? 'bg-red-50 text-red-800 border-red-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {item.status === 'connected' ? 'Conectado' : item.status === 'error' ? 'Erro' : 'Desconectado'}
                        </span>
                      </td>
                      <td className="py-2 pl-2 text-slate-500">
                        {item.lastError ? (
                          <span className="text-red-600 font-medium">{item.lastError}</span>
                        ) : item.lastTestedAt ? (
                          formatDateTimeBR(item.lastTestedAt)
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                  {(!platformStatus || platformStatus.companies.length === 0) && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        Nenhuma empresa autorizou uma conta Mercado Pago ainda.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'permissions' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
            <Lock className="w-4 h-4 text-blue-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Permissões por Perfil e Limite de Desconto</h2>
              <p className="text-xs text-slate-500">
                Controle quais módulos cada perfil pode acessar e o desconto máximo permitido no PDV.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Perfil</th>
                  <th className="py-3 px-3 font-semibold text-center">Desc. Máx (%)</th>
                  <th className="py-3 px-3 font-semibold text-center">Aprovar Devol.</th>
                  <th className="py-3 px-3 font-semibold text-center">Cancelar Vendas</th>
                  <th className="py-3 px-3 font-semibold text-center">Financeiro</th>
                  <th className="py-3 px-3 font-semibold text-center">Compras</th>
                  <th className="py-3 px-3 font-semibold text-center">Produtos</th>
                  <th className="py-3 px-3 font-semibold text-center">RH Sensível</th>
                  <th className="py-3 px-3 font-semibold text-center">Folha</th>
                  <th className="py-3 px-3 font-semibold text-center">Contabil.</th>
                  <th className="py-3 px-3 font-semibold text-center">Pagamentos</th>
                  <th className="py-3 px-3 font-semibold text-center">Fiscal</th>
                  <th className="py-3 px-3 font-semibold text-center">Config.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rolePermissions.map((perm) => (
                  <tr key={perm.role}>
                    <td className="py-3 px-4 font-bold text-slate-900">{ROLE_LABELS[perm.role]}</td>
                    <td className="py-3 px-3 text-center">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={!isAdmin}
                        value={perm.maxDiscountPercent}
                        onChange={(e) =>
                          void saveRolePermission({ ...perm, maxDiscountPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
                        }
                        className="w-16 text-center font-mono px-2 py-1 border border-slate-200 rounded bg-white"
                      />
                    </td>
                    {([
                      'canApproveReturns',
                      'canCancelSales',
                      'canAccessFinance',
                      'canManagePurchases',
                      'canManageProducts',
                      'canViewHrSensitive',
                      'canManagePayroll',
                      'canAccessAccounting',
                      'canManagePayments',
                      'canEmitFiscal',
                      'canManageSettings',
                    ] as const).map(
                      (flag) => (
                        <td key={flag} className="py-3 px-3 text-center">
                          <input
                            type="checkbox"
                            disabled={!isAdmin}
                            checked={Boolean(perm[flag])}
                            onChange={() => togglePermissionFlag(perm, flag)}
                            className="w-4 h-4 accent-blue-600 cursor-pointer"
                          />
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-blue-600" />
              <div>
                <h2 className="text-base font-bold text-slate-900">Níveis de Acesso e Usuários</h2>
                <p className="text-xs text-slate-500">
                  Administrador (acesso total), Gerente (equipe e financeiro), Operador de Caixa (PDV) e Vendedor (portal individual).
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Buscar usuário ou e-mail..."
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
              <select
                aria-label="Filtrar nível de acesso"
                value={userRoleFilter}
                onChange={(e) => setUserRoleFilter(e.target.value as 'all' | UserRole)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">Todos os perfis</option>
                <option value="admin">Administrador</option>
                <option value="manager">Gerente</option>
                <option value="operator">Operador de Caixa</option>
                <option value="seller">Vendedor</option>
              </select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Usuário</th>
                  <th className="py-3 px-4">E-mail</th>
                  <th className="py-3 px-4">Nível de Acesso</th>
                  <th className="py-3 px-4">Desc. Máx (%)</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.users
                  .filter((u) => {
                    const q = userSearch.trim().toLowerCase();
                    const matchesQ = !q || u.displayName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
                    const matchesRole = userRoleFilter === 'all' || u.role === userRoleFilter;
                    return matchesQ && matchesRole;
                  })
                  .map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-semibold text-slate-900">{u.displayName}</td>
                    <td className="py-3 px-4 text-slate-600">{u.email}</td>
                    <td className="py-3 px-4">
                      <select
                        disabled={!isAdmin}
                        aria-label={`Função de ${u.displayName}`}
                        value={u.role}
                        onChange={(e) =>
                          void updateUserRole(u.id, e.target.value as UserRole, u.status, u.sellerId, u.maxDiscountPercent)
                        }
                        className="px-2.5 py-1 text-xs border border-slate-200 rounded bg-white"
                      >
                        <option value="admin">Administrador</option>
                        <option value="manager">Gerente</option>
                        <option value="operator">Operador de Caixa</option>
                        <option value="seller">Vendedor</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={!isAdmin}
                        placeholder="Padrão"
                        value={u.maxDiscountPercent ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          void updateUserRole(
                            u.id,
                            u.role,
                            u.status,
                            u.sellerId,
                            raw === '' ? undefined : Math.max(0, Math.min(100, Number(raw) || 0)),
                          );
                        }}
                        className="w-20 px-2 py-1 text-xs font-mono border border-slate-200 rounded bg-white"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <select
                        disabled={!isAdmin}
                        aria-label={`Status de ${u.displayName}`}
                        value={u.status}
                        onChange={(e) =>
                          void updateUserRole(
                            u.id,
                            u.role,
                            e.target.value as 'active' | 'inactive',
                            u.sellerId,
                            u.maxDiscountPercent,
                          )
                        }
                        className="px-2.5 py-1 text-xs border border-slate-200 rounded bg-white"
                      >
                        <option value="active">Ativo</option>
                        <option value="inactive">Inativo</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">Histórico de Atividades do Sistema</h2>
            <input
              type="text"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Filtrar atividades..."
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          {data.activityLogs
            .filter((act) => {
              const q = auditSearch.trim().toLowerCase();
              return (
                !q ||
                act.actorName.toLowerCase().includes(q) ||
                act.summary.toLowerCase().includes(q) ||
                act.action.toLowerCase().includes(q)
              );
            })
            .map((act) => (
              <div key={act.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {act.actorName} ({ROLE_LABELS[act.actorRole] ?? act.actorRole})
                  </span>
                  <span className="font-mono text-slate-500 tabular-nums">
                    {formatDateTimeBR(act.createdAt)}
                  </span>
                </div>
                <p className="mt-1 text-slate-700">{act.summary}</p>
              </div>
            ))}
        </div>
      )}

      {tab === 'backup' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-blue-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Backup e Recuperação de Dados</h2>
              <p className="text-xs text-slate-500">
                Exporte uma cópia completa em JSON ou restaure registros salvos anteriormente.
              </p>
            </div>
          </div>

          {backupNotice && (
            <div
              className={`p-3 rounded-lg border text-xs ${
                backupNotice.kind === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {backupNotice.text}
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => exportBackupJSON(data)}
              className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 flex items-center gap-2"
            >
              <Download className="w-4 h-4" /> Baixar Backup Completo (JSON)
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={(e) => void handleImportBackup(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 text-xs font-semibold text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-2"
            >
              <Upload className="w-4 h-4" /> Restaurar Backup (JSON)
            </button>

            {authMode === 'demo' && (
              <button
                type="button"
                onClick={resetDemoWorkspace}
                className="px-4 py-2 text-xs font-semibold text-amber-800 border border-amber-200 bg-amber-50 rounded-lg hover:bg-amber-100 flex items-center gap-2"
              >
                <RefreshCw className="w-4 h-4" /> Restaurar Dados Fictícios Originais
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
