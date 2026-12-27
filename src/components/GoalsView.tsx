import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Edit2, Plus, Search, Target, Trash2, X } from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import type { Goal, GoalPeriod, GoalScope } from '../types/salespro';
import { computeDashboardMetrics, formatBRL, formatPercent, isSaleValidForRevenue, matchesCompany } from '../utils/salesEngine';
import { GoalProgressBar } from './Charts';

const SCOPE_LABELS: Record<GoalScope, string> = {
  individual: 'Individual',
  team: 'Equipe',
  company: 'Empresa',
};

const PERIOD_LABELS: Record<GoalPeriod, string> = {
  daily: 'Diária',
  weekly: 'Semanal',
  monthly: 'Mensal',
};

export const GoalsView: React.FC = () => {
  const { data, filters, activeCompanyId, currentUser, saveGoal, deleteGoal, saveSeller } = useSalesPro();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | undefined>(undefined);
  const [scope, setScope] = useState<GoalScope>('individual');
  const [period, setPeriod] = useState<GoalPeriod>('monthly');
  const [targetId, setTargetId] = useState('');
  const [monthKey, setMonthKey] = useState(filters.monthKey);
  const [targetAmount, setTargetAmount] = useState(30000);
  const [saving, setSaving] = useState(false);
  const [goalSearch, setGoalSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | GoalScope>('all');
  const [periodFilter, setPeriodFilter] = useState<'all' | GoalPeriod>('all');
  const [deleteTarget, setDeleteTarget] = useState<Goal | null>(null);

  const canEdit = currentUser?.role === 'admin' || currentUser?.role === 'manager';

  const companySellers = useMemo(
    () => data.sellers.filter((s) => matchesCompany(s.companyId, activeCompanyId)),
    [activeCompanyId, data.sellers],
  );
  const companySales = useMemo(
    () => data.sales.filter((s) => matchesCompany(s.companyId, activeCompanyId)),
    [activeCompanyId, data.sales],
  );
  const companyGoals = useMemo(
    () => data.goals.filter((g) => matchesCompany(g.companyId, activeCompanyId)),
    [activeCompanyId, data.goals],
  );
  const companyCommissions = useMemo(
    () => data.commissions.filter((c) => matchesCompany(c.companyId, activeCompanyId)),
    [activeCompanyId, data.commissions],
  );
  const companyOpportunities = useMemo(
    () => data.opportunities.filter((o) => matchesCompany(o.companyId, activeCompanyId)),
    [activeCompanyId, data.opportunities],
  );

  const metrics = useMemo(
    () =>
      computeDashboardMetrics({
        sales: companySales,
        sellers: companySellers,
        goals: companyGoals,
        commissions: companyCommissions,
        opportunities: companyOpportunities,
        settings: data.commissionSettings,
        filters: { ...filters, sellerId: 'all', team: 'all', productId: 'all' },
      }),
    [companyCommissions, companyGoals, companyOpportunities, companySales, companySellers, data.commissionSettings, filters],
  );

  const teams = useMemo(
    () => Array.from(new Set(companySellers.map((s) => s.team))),
    [companySellers],
  );

  const filteredGoals = useMemo(() => {
    const q = goalSearch.trim().toLowerCase();
    return companyGoals
      .filter((g) => {
        if (scopeFilter !== 'all' && g.scope !== scopeFilter) return false;
        if (periodFilter !== 'all' && g.period !== periodFilter) return false;
        if (q && !g.targetName.toLowerCase().includes(q) && !g.monthKey.includes(q)) return false;
        return true;
      })
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [companyGoals, goalSearch, periodFilter, scopeFilter]);

  const openNewGoal = () => {
    setEditingGoalId(undefined);
    const defaultScope: GoalScope = companySellers.length > 0 ? 'individual' : 'company';
    setScope(defaultScope);
    setPeriod('monthly');
    setTargetId(defaultScope === 'individual' ? companySellers[0]?.id ?? '' : 'company');
    setMonthKey(filters.monthKey);
    setTargetAmount(30000);
    setModalOpen(true);
  };

  const openEditGoal = (g: Goal) => {
    setEditingGoalId(g.id);
    setScope(g.scope);
    setPeriod(g.period);
    setTargetId(g.targetId);
    setMonthKey(g.monthKey);
    setTargetAmount(g.targetAmount);
    setModalOpen(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      let targetName = 'Meta Geral da Empresa';
      let targetUid: string | undefined;

      if (scope === 'individual') {
        const seller = companySellers.find((s) => s.id === targetId);
        if (!seller) return;
        targetName = seller.fullName;
        targetUid = seller.uid;
        await saveSeller({
          ...seller,
          dailyGoal: period === 'daily' ? targetAmount : seller.dailyGoal,
          weeklyGoal: period === 'weekly' ? targetAmount : seller.weeklyGoal,
          monthlyGoal: period === 'monthly' ? targetAmount : seller.monthlyGoal,
        });
      } else if (scope === 'team') {
        targetName = `Equipe ${targetId}`;
      }

      const existing = editingGoalId
        ? companyGoals.find((g) => g.id === editingGoalId)
        : companyGoals.find(
            (g) => g.scope === scope && g.period === period && g.targetId === targetId && g.monthKey === monthKey,
          );

      await saveGoal({
        id: existing?.id,
        companyId: activeCompanyId,
        scope,
        period,
        targetId: scope === 'company' ? 'company' : targetId,
        targetUid,
        targetName,
        monthKey,
        targetAmount,
      });
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Controle de Metas Comerciais</h1>
          <p className="text-sm text-slate-500">
            Metas diárias, semanais e mensais por vendedor, equipe e empresa com alertas automáticos de alcance.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={openNewGoal}
            className="px-4 py-2 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Configurar Meta
          </button>
        )}
      </div>

      {/* Company-wide targets */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center gap-2 mb-5">
          <Target className="w-5 h-5 text-blue-600" />
          <h2 className="text-base font-bold text-slate-900">Metas Gerais da Empresa ({filters.monthKey})</h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <GoalProgressBar label="Meta Diária Geral" realized={metrics.dailyRevenue} goal={metrics.dailyGoal} />
          <GoalProgressBar label="Meta Semanal Geral" realized={metrics.weeklyRevenue} goal={metrics.weeklyGoal} />
          <GoalProgressBar label="Meta Mensal Geral" realized={metrics.monthlyRevenue} goal={metrics.monthlyGoal} />
        </div>
      </div>

      {/* Team targets */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-bold text-slate-900 mb-5">Metas por Equipe</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {metrics.teamPerformance.map((tp) => (
            <GoalProgressBar
              key={tp.team}
              label={`Equipe ${tp.team}`}
              subtitle={`${tp.orders} pedidos no período`}
              realized={tp.revenue}
              goal={tp.goal}
            />
          ))}
        </div>
      </div>

      {/* Individual seller targets */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">Metas Individuais por Vendedor</h2>
        </div>
        <div className="divide-y divide-slate-100">
          {companySellers.length === 0 ? (
            <p className="p-6 text-sm text-slate-500 text-center">Nenhum vendedor cadastrado para esta empresa.</p>
          ) : (
            companySellers.map((s) => {
              const realizedMonth = companySales
                .filter(
                  (sale) =>
                    sale.sellerId === s.id &&
                    sale.saleDate.startsWith(filters.monthKey) &&
                    isSaleValidForRevenue(sale.orderStatus),
                )
                .reduce((acc, sale) => acc + sale.totalAmount, 0);
              const pct = s.monthlyGoal > 0 ? (realizedMonth / s.monthlyGoal) * 100 : 0;
              const remaining = Math.max(0, s.monthlyGoal - realizedMonth);

              return (
                <div key={s.id} className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                  <div className="lg:col-span-3">
                    <p className="font-semibold text-slate-900">{s.fullName}</p>
                    <p className="text-xs text-slate-500">
                      Equipe {s.team} · Diária: {formatBRL(s.dailyGoal)} · Semanal: {formatBRL(s.weeklyGoal)}
                    </p>
                  </div>
                  <div className="lg:col-span-6">
                    <GoalProgressBar label="Progresso Mensal" realized={realizedMonth} goal={s.monthlyGoal} />
                  </div>
                  <div className="lg:col-span-3 flex items-center justify-end gap-2 text-xs font-semibold tabular-nums">
                    {pct >= 100 ? (
                      <span className="text-emerald-700 flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4" /> Meta atingida ({formatPercent(pct)})
                      </span>
                    ) : pct < 60 ? (
                      <span className="text-red-700 flex items-center gap-1">
                        <AlertTriangle className="w-4 h-4" /> Alerta: faltam {formatBRL(remaining)}
                      </span>
                    ) : (
                      <span className="text-blue-700">Faltam {formatBRL(remaining)}</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Registered Goals Table with Search, Filter, Edit & Delete */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Metas Cadastradas</h2>
            <p className="text-xs text-slate-500">Pesquise, edite ou exclua metas por vendedor, equipe ou empresa.</p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">{filteredGoals.length} registro(s)</span>
        </div>
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={goalSearch}
              onChange={(e) => setGoalSearch(e.target.value)}
              placeholder="Buscar por alvo ou mês (AAAA-MM)..."
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <select
            aria-label="Filtrar nível da meta"
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value as 'all' | GoalScope)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Todos os níveis</option>
            <option value="individual">Individual</option>
            <option value="team">Equipe</option>
            <option value="company">Empresa</option>
          </select>
          <select
            aria-label="Filtrar período da meta"
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value as 'all' | GoalPeriod)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Todos os períodos</option>
            <option value="daily">Diária</option>
            <option value="weekly">Semanal</option>
            <option value="monthly">Mensal</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Alvo</th>
                <th className="py-3 px-4">Nível</th>
                <th className="py-3 px-4">Período</th>
                <th className="py-3 px-4">Competência</th>
                <th className="py-3 px-4 text-right">Valor da Meta</th>
                {canEdit && <th className="py-3 px-4 text-right">Ações</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredGoals.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 6 : 5} className="py-8 text-center text-xs text-slate-500">
                    Nenhuma meta encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                filteredGoals.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-slate-900">{g.targetName}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{SCOPE_LABELS[g.scope]}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{PERIOD_LABELS[g.period]}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">{g.monthKey}</td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums text-slate-900">
                      {formatBRL(g.targetAmount)}
                    </td>
                    {canEdit && (
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Editar meta ${g.targetName}`}
                            onClick={() => openEditGoal(g)}
                            className="p-1.5 text-slate-500 hover:text-blue-700 rounded-md hover:bg-blue-50"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Excluir meta ${g.targetName}`}
                            onClick={() => setDeleteTarget(g)}
                            className="p-1.5 text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-900">Definir Meta Comercial</h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGoal} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nível da Meta</label>
                <select
                  value={scope}
                  onChange={(e) => {
                    const nextScope = e.target.value as GoalScope;
                    setScope(nextScope);
                    if (nextScope === 'individual') setTargetId(companySellers[0]?.id ?? '');
                    else if (nextScope === 'team') setTargetId(teams[0] ?? 'Enterprise');
                    else setTargetId('company');
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="individual">Individual (Vendedor)</option>
                  <option value="team">Equipe / Setor</option>
                  <option value="company">Geral da Empresa</option>
                </select>
              </div>

              {scope !== 'company' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {scope === 'individual' ? 'Vendedor' : 'Equipe'}
                  </label>
                  <select
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {scope === 'individual'
                      ? companySellers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.fullName}
                          </option>
                        ))
                      : teams.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Período</label>
                  <select
                    value={period}
                    onChange={(e) => setPeriod(e.target.value as GoalPeriod)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="daily">Diária</option>
                    <option value="weekly">Semanal</option>
                    <option value="monthly">Mensal</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mês de Referência</label>
                  <input
                    type="month"
                    value={monthKey}
                    onChange={(e) => setMonthKey(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Valor da Meta (R$)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={targetAmount}
                  onChange={(e) => setTargetAmount(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800"
                >
                  {saving ? 'Salvando...' : 'Salvar Meta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-sm w-full p-6 shadow-xl space-y-4">
            <h2 className="text-base font-bold text-slate-900">Excluir meta?</h2>
            <p className="text-xs text-slate-600">
              Confirma a exclusão da meta <strong>{deleteTarget.targetName}</strong> ({PERIOD_LABELS[deleteTarget.period]} · {deleteTarget.monthKey})?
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
                  await deleteGoal(deleteTarget.id);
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
