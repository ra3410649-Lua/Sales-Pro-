import React, { useMemo } from 'react';
import { Award, CheckCircle2, Clock, PlusCircle, Sparkles, TrendingUp } from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import {
  buildMotivationalMessage,
  computeDashboardMetrics,
  formatBRL,
  formatDateTimeBR,
  formatPercent,
  isSaleValidForRevenue,
} from '../utils/salesEngine';
import { GoalProgressBar, SalesEvolutionChart } from './Charts';
import { SellerAvatar } from './SellerAvatar';

export const SellerPortalView: React.FC<{
  onNewSale: () => void;
}> = ({ onNewSale }) => {
  const { data, activeSeller, activeCompanyId, currentUser, filters } = useSalesPro();

  // Never fall back to another seller's profile when a seller account is unlinked
  const targetSeller = useMemo(
    () => (currentUser?.role === 'seller' ? activeSeller : activeSeller ?? data.sellers[0] ?? null),
    [activeSeller, currentUser?.role, data.sellers],
  );

  const companySales = useMemo(
    () =>
      data.sales.filter(
        (s) => (!activeCompanyId || !s.companyId || s.companyId === activeCompanyId),
      ),
    [activeCompanyId, data.sales],
  );

  const fullMetrics = useMemo(
    () =>
      computeDashboardMetrics({
        sales: companySales,
        sellers: data.sellers,
        goals: data.goals,
        commissions: data.commissions,
        opportunities: data.opportunities,
        settings: data.commissionSettings,
        filters: { ...filters, sellerId: 'all', team: 'all', productId: 'all' },
      }),
    [companySales, data, filters],
  );

  const personalMetrics = useMemo(() => {
    if (!targetSeller) return null;
    return computeDashboardMetrics({
      sales: companySales,
      sellers: data.sellers,
      goals: data.goals,
      commissions: data.commissions,
      opportunities: data.opportunities,
      settings: data.commissionSettings,
      filters: { ...filters, sellerId: targetSeller.id, team: 'all', productId: 'all' },
    });
  }, [companySales, data, filters, targetSeller]);

  if (!targetSeller || !personalMetrics) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <h2 className="text-lg font-semibold text-slate-900">Perfil de Vendedor não vinculado</h2>
        <p className="mt-2 text-sm text-slate-600">
          Solicite ao Administrador o vínculo da sua conta ({currentUser?.email}) a um cadastro de vendedor ativo.
        </p>
      </div>
    );
  }

  const myRankingRow = fullMetrics.ranking.find((r) => r.sellerId === targetSeller.id);
  const mySales = data.sales
    .filter((s) => s.sellerId === targetSeller.id)
    .sort((a, b) => b.saleDate.localeCompare(a.saleDate));
  const myCommissions = data.commissions.filter((c) => c.sellerId === targetSeller.id);

  const accumulatedCommission = myCommissions
    .filter((c) => c.status === 'paid' || c.status === 'approved')
    .reduce((acc, c) => acc + c.totalCommission, 0);
  const expectedCommission = myCommissions
    .filter((c) => c.status === 'pending')
    .reduce((acc, c) => acc + c.totalCommission, 0);

  const motivationalText = buildMotivationalMessage(
    targetSeller.fullName.split(' ')[0],
    targetSeller.monthlyGoal,
    personalMetrics.monthlyRevenue,
  );

  const remainingMonthly = Math.max(0, targetSeller.monthlyGoal - personalMetrics.monthlyRevenue);

  return (
    <div className="space-y-6">
      {/* Seller Header & Motivational Banner */}
      <div className="bg-navy-900 text-white rounded-xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="flex items-start gap-4">
          <SellerAvatar name={targetSeller.fullName} avatarUrl={targetSeller.avatarUrl} size="lg" />
          <div>
            <p className="text-xs text-slate-300">
              {targetSeller.jobTitle} · Equipe {targetSeller.team}
            </p>
            <h1 className="text-2xl font-bold tracking-tight mt-0.5">{targetSeller.fullName}</h1>
            <div className="mt-3 flex items-start gap-2 bg-white/10 border border-white/15 rounded-lg px-3.5 py-2.5 max-w-2xl">
              <Sparkles className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <p className="text-sm text-slate-100 leading-relaxed">{motivationalText}</p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onNewSale}
          className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-lg transition-colors flex items-center gap-2 self-start lg:self-center shrink-0"
        >
          <PlusCircle className="w-4 h-4" />
          Registrar Nova Venda
        </button>
      </div>

      {/* Personal KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Total Vendido no Mês</span>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatBRL(personalMetrics.monthlyRevenue)}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            {remainingMonthly > 0
              ? `Falta ${formatBRL(remainingMonthly)} para a meta`
              : 'Meta mensal concluída'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Desempenho da Meta</span>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatPercent(personalMetrics.monthlyAttainmentPercent)}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            Meta mensal: {formatBRL(targetSeller.monthlyGoal)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Comissão Acumulada</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
            {formatBRL(accumulatedCommission)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Aprovada e paga · Prevista (pendente): {formatBRL(expectedCommission)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Posição no Ranking</span>
            <Award className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            #{myRankingRow?.rank ?? '—'} de {fullMetrics.ranking.length}
          </p>
          <p className="mt-1.5 text-xs text-amber-700 font-medium tabular-nums">
            {myRankingRow && myRankingRow.rankingBonus > 0
              ? `Bônus previsto: ${formatBRL(myRankingRow.rankingBonus)}`
              : 'Suba para o Top 3 para ganhar premiação'}
          </p>
        </div>
      </div>

      {/* Individual Daily, Weekly, Monthly Goals */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-bold text-slate-900 mb-5">Suas Metas Individuais</h2>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <GoalProgressBar
            label="Meta Diária"
            realized={personalMetrics.dailyRevenue}
            goal={targetSeller.dailyGoal}
          />
          <GoalProgressBar
            label="Meta Semanal"
            realized={personalMetrics.weeklyRevenue}
            goal={targetSeller.weeklyGoal}
          />
          <GoalProgressBar
            label="Meta Mensal"
            realized={personalMetrics.monthlyRevenue}
            goal={targetSeller.monthlyGoal}
          />
        </div>
      </div>

      {/* Performance Chart + Mini Ranking */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">Evolução do Seu Desempenho</h2>
          </div>
          <SalesEvolutionChart series={personalMetrics.evolutionSeries} />
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-slate-900 mb-4">
            {fullMetrics.ranking.length > 1 ? 'Ranking Geral da Equipe' : 'Seu Posicionamento Individual'}
          </h2>
          <div className="space-y-3">
            {fullMetrics.ranking.map((r) => {
              const isMe = r.sellerId === targetSeller.id;
              return (
                <div
                  key={r.sellerId}
                  className={`flex items-center justify-between p-3 rounded-lg border ${
                    isMe ? 'bg-blue-50/70 border-blue-200' : 'bg-slate-50/60 border-slate-200/70'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs font-bold text-slate-500 w-5">#{r.rank}</span>
                    <SellerAvatar name={r.sellerName} avatarUrl={r.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {r.sellerName} {isMe ? '(Você)' : ''}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {formatPercent(r.attainmentPercent)} da meta
                      </p>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                    {formatBRL(r.revenue)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Personal Sales History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Seu Histórico de Vendas</h2>
            <p className="text-xs text-slate-500">
              Vendas canceladas, devolvidas ou com pagamento pendente não geram comissão até quitação.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {mySales.length} registro(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Pedido</th>
                <th className="py-3 px-4">Data</th>
                <th className="py-3 px-4">Cliente</th>
                <th className="py-3 px-4">Produto</th>
                <th className="py-3 px-4 text-right">Valor Total</th>
                <th className="py-3 px-4">Pagamento</th>
                <th className="py-3 px-4">Status Pedido</th>
                <th className="py-3 px-4 text-right">Comissão</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {mySales.map((s) => {
                const valid = isSaleValidForRevenue(s.orderStatus);
                return (
                  <tr key={s.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">
                      {s.orderNumber}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 tabular-nums">
                      {formatDateTimeBR(s.saleDate)}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{s.customerName}</td>
                    <td className="py-3 px-4 text-slate-600">{s.productName}</td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums text-slate-900">
                      {formatBRL(s.totalAmount)}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={
                          s.paymentStatus === 'paid'
                            ? 'text-emerald-700 font-medium'
                            : 'text-amber-700 font-medium'
                        }
                      >
                        {s.paymentStatus === 'paid'
                          ? 'Pago'
                          : s.paymentStatus === 'pending'
                            ? 'Pendente'
                            : s.paymentStatus === 'overdue'
                              ? 'Atrasado'
                              : 'Estornado'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span className={valid ? 'text-slate-700' : 'text-red-700 font-medium'}>
                        {s.orderStatus === 'completed'
                          ? 'Concluído'
                          : s.orderStatus === 'processing'
                            ? 'Em processamento'
                            : s.orderStatus === 'cancelled'
                              ? 'Cancelado'
                              : 'Devolvido'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums">
                      {s.commissionEligible ? (
                        <span className="text-emerald-700">{formatBRL(s.commissionAmount)}</span>
                      ) : (
                        <span className="text-slate-400 flex items-center justify-end gap-1">
                          <Clock className="w-3.5 h-3.5" /> R$ 0,00
                        </span>
                      )}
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
