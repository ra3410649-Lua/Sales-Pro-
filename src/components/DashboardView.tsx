import React, { useMemo } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Clock,
  DollarSign,
  Filter,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import { computeDashboardMetrics, formatBRL, formatPercent, matchesCompany } from '../utils/salesEngine';
import { GoalProgressBar, HorizontalBarComparison, SalesEvolutionChart } from './Charts';
import { SellerAvatar } from './SellerAvatar';
import { CompanyLogoBox } from './CompanyBrandElements';
import { useCompanyBrand } from '../hooks/useCompanyBrand';
import { getCompanyDisplayName, getCompanyTaxIdLabel } from '../utils/companyBrand';

export const DashboardView: React.FC<{ onNavigate: (view: string) => void }> = ({ onNavigate }) => {
  const { data, filters, setFilters, authMode, currentUser, activeCompanyId, seedFirestoreWithDemoData } = useSalesPro();

  const activeCompany = useMemo(
    () => data.companies.find((c) => c.id === activeCompanyId) ?? null,
    [data.companies, activeCompanyId],
  );
  const { logoDataUrl, coverDataUrl, colors } = useCompanyBrand(activeCompany);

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
  const companyProducts = useMemo(
    () => data.products.filter((p) => matchesCompany(p.companyId, activeCompanyId)),
    [activeCompanyId, data.products],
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
        filters,
      }),
    [companyCommissions, companyGoals, companyOpportunities, companySales, companySellers, data.commissionSettings, filters],
  );

  const teams = useMemo(
    () => Array.from(new Set(companySellers.map((s) => s.team))),
    [companySellers],
  );

  const isEmpty = companySellers.length === 0 && companySales.length === 0;

  if (isEmpty && authMode === 'firebase') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-xl mx-auto mt-10">
        <h2 className="text-lg font-semibold text-slate-900">Banco de dados conectado e pronto</h2>
        <p className="mt-2 text-sm text-slate-600">
          Ainda não há vendedores ou vendas cadastradas para esta empresa no Firestore. Cadastre sua equipe comercial ou carregue o conjunto demonstrativo fictício para testar os cálculos.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {currentUser?.role === 'admin' && (
            <button
              type="button"
              onClick={() => void seedFirestoreWithDemoData()}
              className="px-4 py-2 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
            >
              Carregar Dados Fictícios de Demonstração
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('sellers')}
            className="px-4 py-2 text-sm font-semibold text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Cadastrar Vendedores
          </button>
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="px-4 py-2 text-sm font-semibold text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Lançar Primeira Venda
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Active Company Brand Banner */}
      {activeCompany && (
        <div
          className="relative rounded-xl overflow-hidden text-white px-5 py-4 flex flex-wrap items-center justify-between gap-4 border border-slate-200/20"
          style={{ backgroundColor: colors.primary }}
        >
          {coverDataUrl && (
            <>
              <img src={coverDataUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-30" />
              <div
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(90deg, ${colors.primary}ef 0%, ${colors.primary}aa 100%)`,
                }}
              />
            </>
          )}
          <div className="relative flex items-center gap-3.5 min-w-0">
            <CompanyLogoBox
              logoDataUrl={logoDataUrl}
              companyName={getCompanyDisplayName(activeCompany)}
              size="sm"
              invertPlaceholder
              placeholderLabel="Sem logo"
            />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold leading-tight truncate">
                {getCompanyDisplayName(activeCompany)}
              </h1>
              <p className="text-xs text-white/75 truncate">
                {activeCompany.name}
                {activeCompany.cnpj ? ` · ${getCompanyTaxIdLabel(activeCompany)}: ${activeCompany.cnpj}` : ''}
              </p>
            </div>
          </div>
          {(currentUser?.role === 'admin' || currentUser?.role === 'manager') && (
            <button
              type="button"
              onClick={() => onNavigate('my_company')}
              className="relative px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/20 transition-colors shrink-0"
            >
              Minha Empresa
            </button>
          )}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <Filter className="w-4 h-4 text-slate-500" />
            <span>Filtros do Painel</span>
          </div>

          <input
            aria-label="Mês de referência"
            type="month"
            value={filters.monthKey}
            onChange={(e) => setFilters((f) => ({ ...f, monthKey: e.target.value }))}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 tabular-nums"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                { id: 'today', label: 'Hoje' },
                { id: 'week', label: 'Semana' },
                { id: 'month', label: 'Mês' },
                { id: 'quarter', label: 'Trimestre' },
                { id: 'all', label: 'Tudo' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setFilters((f) => ({ ...f, period: p.id }))}
                className={`flex-1 sm:flex-none px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filters.period === p.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filtrar por vendedor"
            value={filters.sellerId}
            onChange={(e) => setFilters((f) => ({ ...f, sellerId: e.target.value }))}
            className="w-full sm:w-auto px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="all">Todos os vendedores</option>
            {companySellers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por equipe"
            value={filters.team}
            onChange={(e) => setFilters((f) => ({ ...f, team: e.target.value }))}
            className="w-full sm:w-auto px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="all">Todas as equipes</option>
            {teams.map((t) => (
              <option key={t} value={t}>
                Equipe {t}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por produto"
            value={filters.productId}
            onChange={(e) => setFilters((f) => ({ ...f, productId: e.target.value }))}
            className="w-full sm:w-auto px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="all">Todos os produtos</option>
            {companyProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Faturamento Mensal</span>
            <DollarSign className="w-4 h-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatBRL(metrics.monthlyRevenue)}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs tabular-nums">
            <span className="text-slate-500">
              Hoje: {formatBRL(metrics.dailyRevenue)} · Sem: {formatBRL(metrics.weeklyRevenue)}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-1 text-xs font-medium tabular-nums">
            {metrics.periodComparisonPercent >= 0 ? (
              <span className="text-emerald-700 flex items-center gap-0.5">
                <ArrowUpRight className="w-3.5 h-3.5" />
                +{formatPercent(metrics.periodComparisonPercent)} vs mês anterior
              </span>
            ) : (
              <span className="text-red-700 flex items-center gap-0.5">
                <ArrowDownRight className="w-3.5 h-3.5" />
                {formatPercent(metrics.periodComparisonPercent)} vs mês anterior
              </span>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Vendas & Ticket Médio</span>
            <ShoppingBag className="w-4 h-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatBRL(metrics.filteredRevenue)}
          </p>
          <p className="mt-2 text-xs text-slate-600 tabular-nums">
            {metrics.ordersCount} pedido{metrics.ordersCount === 1 ? '' : 's'} válido
            {metrics.ordersCount === 1 ? '' : 's'} · Ticket médio:{' '}
            <strong className="text-slate-900">{formatBRL(metrics.ticketMedio)}</strong>
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.cancelledOrReturnedCount} cancelado(s)/devolvido(s) excluído(s)
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Alcance da Meta Mensal</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatPercent(metrics.monthlyAttainmentPercent)}
          </p>
          <p className="mt-2 text-xs text-slate-600 tabular-nums">
            Meta: {formatBRL(metrics.monthlyGoal)}
          </p>
          <p
            className={`mt-1 text-xs font-medium ${
              metrics.monthlyAttainmentPercent >= 100
                ? 'text-emerald-700'
                : metrics.monthlyAttainmentPercent >= 75
                  ? 'text-blue-700'
                  : 'text-red-700'
            }`}
          >
            {metrics.monthlyAttainmentPercent >= 100
              ? 'Acima da meta esperada'
              : metrics.monthlyAttainmentPercent >= 75
                ? 'Dentro do ritmo esperado'
                : 'Abaixo da meta — atenção comercial'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Comissões do Período</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatBRL(metrics.commissionsGenerated)}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums">
            <span className="text-emerald-700 font-medium">
              Pagas: {formatBRL(metrics.commissionsPaid)}
            </span>
            <span className="text-blue-700 font-medium">
              Aprovadas: {formatBRL(metrics.commissionsApproved)}
            </span>
            <span className="text-amber-700 font-medium">
              Pendentes: {formatBRL(metrics.commissionsPending)}
            </span>
          </div>
          {metrics.conversionRate !== null && (
            <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
              Conversão de oportunidades: <strong className="text-slate-800">{formatPercent(metrics.conversionRate)}</strong>
            </p>
          )}
        </div>
      </div>

      {/* Goals Progress Row (Daily / Weekly / Monthly) */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">Acompanhamento de Metas</h2>
            <p className="text-xs text-slate-500">
              Progresso automático calculado sobre vendas válidas (pedidos cancelados ou devolvidos não contabilizam).
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('goals')}
            className="text-xs font-semibold text-blue-700 hover:text-blue-800"
          >
            Configurar metas
          </button>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <GoalProgressBar
            label="Meta Diária"
            realized={metrics.dailyRevenue}
            goal={metrics.dailyGoal}
          />
          <GoalProgressBar
            label="Meta Semanal"
            realized={metrics.weeklyRevenue}
            goal={metrics.weeklyGoal}
          />
          <GoalProgressBar
            label="Meta Mensal"
            realized={metrics.monthlyRevenue}
            goal={metrics.monthlyGoal}
          />
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Evolução das Vendas</h2>
              <p className="text-xs text-slate-500">Faturamento diário consolidado no período filtrado</p>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              Mês anterior: {formatBRL(metrics.previousPeriodRevenue)}
            </span>
          </div>
          <SalesEvolutionChart series={metrics.evolutionSeries} />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-4">
            <h2 className="text-base font-bold text-slate-900">Desempenho por Equipe</h2>
            <p className="text-xs text-slate-500">Realizado vs meta mensal da equipe (linha vertical)</p>
          </div>
          <HorizontalBarComparison
            items={metrics.teamPerformance.map((t) => ({
              label: `${t.team} (${t.orders} ped.)`,
              value: t.revenue,
              target: t.goal,
              secondaryLabel: formatPercent(t.attainmentPercent),
            }))}
            barClassName="bg-navy-900"
          />

          <div className="mt-6 pt-5 border-t border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 mb-3">Produtos Mais Vendidos</h3>
            <HorizontalBarComparison
              items={metrics.topProducts.slice(0, 4).map((p) => ({
                label: p.productName,
                value: p.revenue,
                secondaryLabel: `${p.quantity} un.`,
              }))}
              barClassName="bg-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Seller Ranking Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Ranking dos Vendedores</h2>
              <p className="text-xs text-slate-500">
                Premiação automática prevista para os 3 primeiros colocados conforme regra de comissões.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
          >
            Lançar Nova Venda
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Pos.</th>
                <th className="py-3 px-4">Vendedor</th>
                <th className="py-3 px-4">Equipe</th>
                <th className="py-3 px-4 text-right">Realizado</th>
                <th className="py-3 px-4 text-right">Meta Mensal</th>
                <th className="py-3 px-4 text-right">Alcance</th>
                <th className="py-3 px-4 text-right">Pedidos</th>
                <th className="py-3 px-4 text-right">Ticket Médio</th>
                <th className="py-3 px-4 text-right">Comissões</th>
                <th className="py-3 px-4 text-right">Prêmio Ranking</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {metrics.ranking.map((row) => {
                const isTop = row.rank <= 3 && row.revenue > 0;
                return (
                  <tr key={row.sellerId} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold">
                      <span className={isTop ? 'text-amber-600' : 'text-slate-500'}>
                        #{row.rank}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <SellerAvatar name={row.sellerName} avatarUrl={row.avatarUrl} size="sm" />
                        <span className="font-medium text-slate-900">{row.sellerName}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{row.team}</td>
                    <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">
                      {formatBRL(row.revenue)}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-600 tabular-nums">
                      {formatBRL(row.monthlyGoal)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          row.attainmentPercent >= 100
                            ? 'text-emerald-700'
                            : row.attainmentPercent >= 75
                              ? 'text-blue-700'
                              : 'text-red-700'
                        }`}
                      >
                        {row.attainmentPercent >= 100 && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {formatPercent(row.attainmentPercent)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right text-slate-700 tabular-nums">
                      {row.ordersCount}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-700 tabular-nums">
                      {formatBRL(row.ticketMedio)}
                    </td>
                    <td className="py-3 px-4 text-right font-medium text-slate-900 tabular-nums">
                      {formatBRL(row.commissionsTotal)}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums text-amber-700">
                      {row.rankingBonus > 0 ? formatBRL(row.rankingBonus) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
