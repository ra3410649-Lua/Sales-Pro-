import React, { useState } from 'react';
import { Building2, CheckCircle2, LogOut, Upload, X } from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import { formatTaxIdInput } from '../utils/erpEngine';
import { saveCompanyBrandAsset } from '../hooks/useCompanyBrand';

const BR_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
];

export const CompanyOnboardingModal: React.FC = () => {
  const { currentUser, registerTenantCompany, logout } = useSalesPro();

  const [name, setName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [taxIdType, setTaxIdType] = useState<'cnpj' | 'cpf'>('cnpj');
  const [cnpj, setCnpj] = useState('');
  const [email, setEmail] = useState(currentUser?.email ?? '');
  const [phone, setPhone] = useState('');
  const [street, setStreet] = useState('');
  const [number, setNumber] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('SP');
  const [zipCode, setZipCode] = useState('');
  const [taxRegime, setTaxRegime] = useState<'mei' | 'simples_nacional' | 'lucro_presumido' | 'lucro_real'>('simples_nacional');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogoChange = (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Selecione uma imagem PNG, JPG ou WebP.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('O logotipo deve ter no máximo 2 MB.');
      return;
    }
    setError(null);
    setLogoFile(file);
    const reader = new FileReader();
    reader.onload = () => setLogoPreview(typeof reader.result === 'string' ? reader.result : null);
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !cnpj.trim() || !email.trim() || !phone.trim()) {
      setError('Preencha Razão Social / Nome, CNPJ ou CPF, e-mail e telefone.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const companyId = await registerTenantCompany({
        name: name.trim(),
        tradeName: tradeName.trim() || name.trim(),
        taxIdType,
        cnpj: cnpj.trim(),
        email: email.trim(),
        phone: phone.trim(),
        taxRegime,
        address: {
          street: street.trim() || undefined,
          number: number.trim() || undefined,
          neighborhood: neighborhood.trim() || undefined,
          city: city.trim() || undefined,
          state: state || undefined,
          zipCode: zipCode.trim() || undefined,
        },
        status: 'active',
      });
      if (logoFile && companyId) {
        try {
          await saveCompanyBrandAsset(companyId, 'logo', logoFile);
        } catch {
          // Logo is optional; user can re-upload in Minha Empresa
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar o ambiente da sua empresa.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="bg-navy-950 text-white p-6 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight">Cadastre sua Empresa no SalesPro</h1>
              <p className="text-xs text-slate-300 mt-1">
                Você terá seu próprio ambiente SaaS isolado, painel administrativo e integração Mercado Pago independente via OAuth.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="text-xs text-slate-300 hover:text-white flex items-center gap-1 shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" /> Sair
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-2">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="sm:col-span-2 flex flex-wrap items-center gap-4 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="w-16 h-16 rounded-xl border border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden shrink-0">
                {logoPreview ? (
                  <img src={logoPreview} alt="Prévia do logotipo" className="w-full h-full object-contain" />
                ) : (
                  <Building2 className="w-6 h-6 text-slate-300" />
                )}
              </div>
              <div className="flex-1 min-w-[200px]">
                <p className="font-semibold text-slate-800">Logotipo da Empresa (opcional)</p>
                <p className="text-[11px] text-slate-500 mb-2">PNG, JPG ou WebP até 2 MB. Você também pode alterar depois em Minha Empresa.</p>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer hover:bg-slate-50">
                  <Upload className="w-3.5 h-3.5" /> Escolher Imagem
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleLogoChange(e.target.files?.[0])}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Razão Social / Nome Completo *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Clínica & Comércio Alfa Ltda"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Nome Fantasia</label>
              <input
                value={tradeName}
                onChange={(e) => setTradeName(e.target.value)}
                placeholder="Ex.: Alfa Store"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Tipo de Documento</label>
              <select
                value={taxIdType}
                onChange={(e) => setTaxIdType(e.target.value as 'cnpj' | 'cpf')}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="cnpj">Pessoa Jurídica (CNPJ)</option>
                <option value="cpf">Pessoa Física / Autônomo (CPF)</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">{taxIdType === 'cnpj' ? 'CNPJ *' : 'CPF *'}</label>
              <input
                required
                value={cnpj}
                onChange={(e) => setCnpj(formatTaxIdInput(e.target.value))}
                placeholder={taxIdType === 'cnpj' ? '00.000.000/0001-00' : '000.000.000-00'}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">E-mail Comercial *</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Telefone / WhatsApp *</label>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(11) 99999-9999"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-semibold text-slate-700 block mb-1">Regime Tributário</label>
              <select
                value={taxRegime}
                onChange={(e) => setTaxRegime(e.target.value as typeof taxRegime)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="mei">MEI</option>
                <option value="simples_nacional">Simples Nacional</option>
                <option value="lucro_presumido">Lucro Presumido</option>
                <option value="lucro_real">Lucro Real</option>
              </select>
            </div>
            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-6 gap-3">
              <div className="sm:col-span-4">
                <label className="font-semibold text-slate-700 block mb-1">Endereço / Logradouro</label>
                <input
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  placeholder="Rua / Avenida"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700 block mb-1">Número</label>
                <input
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700 block mb-1">Bairro</label>
                <input
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700 block mb-1">Cidade</label>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-1">
                <label className="font-semibold text-slate-700 block mb-1">UF</label>
                <select
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  className="w-full px-2 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {BR_STATES.map((uf) => (
                    <option key={uf} value={uf}>{uf}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-1">
                <label className="font-semibold text-slate-700 block mb-1">CEP</label>
                <input
                  value={zipCode}
                  onChange={(e) => setZipCode(e.target.value)}
                  placeholder="00000-000"
                  className="w-full px-2 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>
              Seus dados, clientes, vendas, financeiro e pagamentos Mercado Pago ficarão completamente isolados das demais empresas da plataforma.
            </span>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold disabled:opacity-50"
            >
              {submitting ? 'Criando ambiente...' : 'Criar Minha Empresa e Acessar Painel'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
