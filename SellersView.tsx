import React, { useMemo, useState } from 'react';
import { Edit2, Plus, Search, Trash2, X } from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import type { Seller } from '../types/salespro';
import { formatBRL, formatCPFInput, formatPercent, isValidCPF, matchesCompany } from '../utils/salesEngine';
import { SellerAvatar } from './SellerAvatar';

const EMPTY_FORM: Omit<Seller, 'id'> & { id?: string } = {
  fullName: '',
  cpf: '',
  email: '',
  phone: '',
  whatsapp: '',
  avatarUrl: '',
  admissionDate: new Date().toISOString().slice(0, 10),
  jobTitle: 'Consultor Comercial',
  team: 'Enterprise',
  dailyGoal: 1500,
  weeklyGoal: 7500,
  monthlyGoal: 30000,
  commissionPercent: 3,
  status: 'active',
  loginUsername: '',
};

export const SellersView: React.FC = () => {
  const { data, currentUser, activeCompanyId, saveSeller, deleteSeller } = useSalesPro();
  const [search, setSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | Seller['status']>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Seller | null>(null);
  const [form, setForm] = useState<Omit<Seller, 'id'> & { id?: string }>(EMPTY_FORM);
  const [rawPassword, setRawPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isAdmin = currentUser?.role === 'admin';
  const companySellers = useMemo(
    () => data.sellers.filter((s) => matchesCompany(s.companyId, activeCompanyId)),
    [activeCompanyId, data.sellers],
  );
  const teams = Array.from(new Set([...companySellers.map((s) => s.team), 'Enterprise', 'Inside Sales', 'Varejo']));

  const filtered = companySellers.filter((s) => {
    const q = search.toLowerCase();
    const matchesSearch =
      s.fullName.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      s.cpf.includes(search);
    const matchesTeam = teamFilter === 'all' || s.team === teamFilter;
    const matchesStatus = statusFilter === 'all' || s.status === statusFilter;
    return matchesSearch && matchesTeam && matchesStatus;
  });

  const openNew = () => {
    setForm(EMPTY_FORM);
    setRawPassword('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (seller: Seller) => {
    setForm(seller);
    setRawPassword('');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.fullName.trim() || !form.email.trim() || !form.loginUsername.trim()) {
      setFormError('Nome completo, e-mail e login individual são obrigatórios.');
      return;
    }
    if (!isValidCPF(form.cpf)) {
      setFormError('Informe um CPF válido com 11 dígitos.');
      return;
    }
    if (!form.id && rawPassword.trim().length < 6) {
      setFormError('Defina uma senha inicial de acesso (mínimo 6 caracteres).');
      return;
    }
    setSaving(true);
    try {
      await saveSeller(form, rawPassword);
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar vendedor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Cadastro e Equipe de Vendedores</h1>
          <p className="text-sm text-slate-500">
            Dados cadastrais, metas individuais, percentual de comissão e credenciais isoladas por vendedor.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openNew}
            className="px-4 py-2 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Novo Vendedor
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, e-mail ou CPF..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <select
          aria-label="Filtrar equipe"
          value={teamFilter}
          onChange={(e) => setTeamFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="all">Todas as equipes</option>
          {teams.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtrar status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | Seller['status'])}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="all">Todos os status</option>
          <option value="active">Ativos</option>
          <option value="inactive">Inativos</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Vendedor</th>
                <th className="py-3 px-4">CPF</th>
                <th className="py-3 px-4">Contato / WhatsApp</th>
                <th className="py-3 px-4">Cargo & Equipe</th>
                <th className="py-3 px-4 text-right">Meta Mensal</th>
                <th className="py-3 px-4 text-right">Comissão</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    Nenhum vendedor encontrado com os critérios atuais.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <SellerAvatar name={s.fullName} avatarUrl={s.avatarUrl} />
                        <div>
                          <p className="font-semibold text-slate-900">{s.fullName}</p>
                          <p className="text-xs text-slate-500">
                            {s.email} · Login: <span className="font-mono">{s.loginUsername}</span>
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums">
                      {s.cpf}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 tabular-nums">
                      <p>{s.phone}</p>
                      <p className="text-emerald-700">WA: {s.whatsapp}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{s.jobTitle}</p>
                      <p className="text-xs text-slate-500">
                        {s.team} · Adm: {s.admissionDate}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">
                      {formatBRL(s.monthlyGoal)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-800 tabular-nums">
                      {formatPercent(s.commissionPercent)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          s.status === 'active' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {s.status === 'active' ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isAdmin ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Editar ${s.fullName}`}
                            onClick={() => openEdit(s)}
                            className="p-1.5 text-slate-600 hover:text-blue-700 rounded-md hover:bg-blue-50 transition-colors"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Excluir ${s.fullName}`}
                            onClick={() => setDeleteTarget(s)}
                            className="p-1.5 text-slate-600 hover:text-red-700 rounded-md hover:bg-red-50 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Somente leitura</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Form */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full p-6 shadow-xl my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-900">
                {form.id ? 'Editar Vendedor' : 'Cadastrar Novo Vendedor'}
              </h2>
              <button
                type="button"
                aria-label="Fechar modal"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nome Completo</label>
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">CPF</label>
                <input
                  type="text"
                  required
                  value={form.cpf}
                  onChange={(e) => setForm({ ...form, cpf: formatCPFInput(e.target.value) })}
                  placeholder="000.000.000-00"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail Corporativo</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Telefone</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="(11) 3000-0000"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">WhatsApp (com DDI/DDD)</label>
                <input
                  type="text"
                  value={form.whatsapp}
                  onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                  placeholder="5511999990000"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Data de Admissão</label>
                <input
                  type="date"
                  value={form.admissionDate}
                  onChange={(e) => setForm({ ...form, admissionDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Cargo</label>
                <input
                  type="text"
                  value={form.jobTitle}
                  onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Equipe / Setor</label>
                <input
                  type="text"
                  required
                  value={form.team}
                  onChange={(e) => setForm({ ...form, team: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as Seller['status'] })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="active">Ativo</option>
                  <option value="inactive">Inativo</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Meta Mensal (R$)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={form.monthlyGoal}
                  onChange={(e) => {
                    const m = Number(e.target.value) || 0;
                    setForm({
                      ...form,
                      monthlyGoal: m,
                      weeklyGoal: Math.round(m / 4),
                      dailyGoal: Math.round(m / 20),
                    });
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Percentual de Comissão (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  required
                  value={form.commissionPercent}
                  onChange={(e) => setForm({ ...form, commissionPercent: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Login Individual</label>
                <input
                  type="text"
                  required
                  value={form.loginUsername}
                  onChange={(e) => setForm({ ...form, loginUsername: e.target.value })}
                  placeholder="nome.sobrenome"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {form.id ? 'Nova Senha (deixe em branco para manter)' : 'Senha Individual'}
                </label>
                <input
                  type="password"
                  value={rawPassword}
                  onChange={(e) => setRawPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Foto de Perfil (URL opcional)</label>
                <input
                  type="url"
                  value={form.avatarUrl}
                  onChange={(e) => setForm({ ...form, avatarUrl: e.target.value })}
                  placeholder="https://... (ou deixe vazio para monograma automático)"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 disabled:opacity-60"
                >
                  {saving ? 'Salvando...' : 'Salvar Vendedor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-sm w-full p-6 shadow-xl space-y-4">
            <h2 className="text-base font-bold text-slate-900">Excluir vendedor?</h2>
            <p className="text-xs text-slate-600">
              Confirma a exclusão de <strong>{deleteTarget.fullName}</strong>? Recomendamos inativar o vendedor caso queira preservar o histórico comercial.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteSeller(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
