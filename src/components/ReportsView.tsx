import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Plus } from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import type { Opportunity } from '../types/salespro';
import { computeDashboardMetrics, formatBRL, formatDateTimeBR, formatPercent, getMonthKey, isSaleValidForRevenue, matchesCompany } from '../utils/salesEngine';
import { exportReportToExcel, exportReportToPDF, type ReportExportPayload } from '../utils/exportReports';
import { HorizontalBarComparison, SalesEvolutionChart } from './Charts';
import { useCompanyBrand } from '../hooks/useCompanyBrand';

type ReportType =
  | 'sales_by_seller'
  | 'sales_by_period'
  | 'revenue_by_product'
  | 'goals_achieved'
  | 'commissions_by_seller'
  | 'seller_comparison'
  | 'monthly_ranking'
  | 'team_performance'
  | 'average_ticket'
  | 'conversion_rate';

const REPORT_OPTIONS: Array<{ id: ReportType; label: string }> = [
  { id: 'sales_by_seller', label: 'Vendas por vendedor' },
  { id: 'sales_by_period', label: 'Vendas por período' },
  { id: 'revenue_by_product', label: 'Faturamento por produto' },
  { id: 'goals_achieved', label: 'Metas alcançadas' },
  { id: 'commissions_by_seller', label: 'Comissões por vendedor' },
  { id: 'seller_comparison', label: 'Comparativo entre vendedores' },
  { id: 'monthly_ranking', label: 'Ranking mensal' },
  { id: 'team_performance', label: 'Desempenho por equipe' },
  { id: 'average_ticket', label: 'Ticket médio' },
  { id: 'conversion_rate', label: 'Conversão de vendas' },
];

export const ReportsView: React.FC = () => {
  const { data, filters, setFilters, activeCompanyId, saveOpportunity } = useSalesPro();
  const activeCompany = useMemo(
    () => data.companies.find((c) => c.id === activeCompanyId) ?? null,
    [data.companies, activeCompanyId],
  );
  const { logoDataUrl } = useCompanyBrand(activeCompany);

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
  const companyOpps = useMemo(
    () => data.opportunities.filter((o) => matchesCompany(o.companyId, activeCompanyId)),
    [activeCompanyId, data.opportunities],
  );
  const companyProducts = useMemo(
    () => data.products.filter((p) => matchesCompany(p.companyId, activeCompanyId)),
    [activeCompanyId, data.products],
  );
  const teams = useMemo(
    () => Array.from(new Set(companySellers.map((s) => s.team))),
    [companySellers],
  );

  const [reportType, setReportType] = useState<ReportType>('sales_by_seller');
  const [oppSellerId, setOppSellerId] = useState(companySellers[0]?.id ?? '');
  const [oppLead, setOppLead] = useState('');
  const [oppStage, setOppStage] = useState<Opportunity['stage']>('won');
  const [oppVal, setOppVal] = useState(10000);

  useEffect(() => {
    if (!oppSellerId && companySellers.length > 0) {
      setOppSellerId(companySellers[0].id);
    }
  }, [companySellers, oppSellerId]);

  const metrics = useMemo(
    () =>
      computeDashboardMetrics({
        sales: companySales,
        sellers: companySellers,
        goals: companyGoals,
        commissions: companyCommissions,
        opportunities: companyOpps,
        settings: data.commissionSettings,
        filters,
      }),
    [companyCommissions, companyGoals, companyOpps, companySales, companySellers, data.commissionSettings, filters],
  );

  const activeReport: ReportExportPayload = useMemo(() => {
    const periodLabels: Record<string, string> = {
      today: 'Hoje',
      week: 'Semana',
      month: 'Mês',
      quarter: 'Trimestre',
      all: 'Tudo',
    };
    const stageLabels: Record<Opportunity['stage'], string> = {
      lead: 'Lead',
      contacted: 'Atendimento',
      proposal: 'Proposta',
      won: 'Convertida (Ganha)',
      lost: 'Perdida',
    };
    const subtitle = `Competência ${filters.monthKey} · Período: ${periodLabels[filters.period] ?? filters.period}`;
    switch (reportType) {
      case 'sales_by_seller':
      case 'seller_comparison':
      case 'monthly_ranking':
      case 'average_ticket':
        return {
          title: REPORT_OPTIONS.find((r) => r.id === reportType)?.label ?? 'Relatório Comercial',
          subtitle,
          columns: ['Pos.', 'Vendedor', 'Equipe', 'Pedidos', 'Faturamento', 'Ticket Médio', 'Meta', 'Alcance'],
          rows: metrics.ranking.map((r) => [
            `#${r.rank}`,
            r.sellerName,
            r.team,
            r.ordersCount,
            formatBRL(r.revenue),
            formatBRL(r.ticketMedio),
            formatBRL(r.monthlyGoal),
            formatPercent(r.attainmentPercent),
          ]),
          filenameBase: `salespro_${reportType}_${filters.monthKey}`,
        };

      case 'sales_by_period': {
        const validSales = companySales
          .filter((s) => {
            if (!isSaleValidForRevenue(s.orderStatus)) return false;
            if (filters.sellerId !== 'all' && s.sellerId !== filters.sellerId) return false;
            if (filters.team !== 'all' && s.team !== filters.team) return false;
            if (filters.productId !== 'all' && s.productId !== filters.productId) return false;
            if (filters.period === 'month' && getMonthKey(s.saleDate) !== filters.monthKey) return false;
            return true;
          })
          .sort((a, b) => b.saleDate.localeCompare(a.saleDate));
        return {
          title: 'Vendas por Período',
          subtitle,
          columns: ['Pedido', 'Data/Hora', 'Vendedor', 'Cliente', 'Produto', 'Total', 'Pagamento'],
          rows: validSales.map((s) => [
            s.orderNumber,
            formatDateTimeBR(s.saleDate),
            s.sellerName,
            s.customerName,
            s.productName,
            formatBRL(s.totalAmount),
            s.paymentStatus === 'paid' ? 'Pago' : s.paymentStatus === 'overdue' ? 'Inadimplente' : 'Pendente',
          ]),
          filenameBase: `salespro_vendas_periodo_${filters.monthKey}`,
        };
      }

      case 'revenue_by_product':
        return {
          title: 'Faturamento por Produto',
          subtitle,
          columns: ['Produto / Serviço', 'Pedidos', 'Quantidade', 'Faturamento Total'],
          rows: metrics.topProducts.map((p) => [
            p.productName,
            p.orders,
            p.quantity,
            formatBRL(p.revenue),
          ]),
          filenameBase: `salespro_produtos_${filters.monthKey}`,
        };

      case 'goals_achieved':
        return {
          title: 'Metas Alcançadas',
          subtitle,
          columns: ['Vendedor', 'Equipe', 'Meta Mensal', 'Realizado', 'Falta', 'Progresso', 'Situação'],
          rows: metrics.ranking.map((r) => [
            r.sellerName,
            r.team,
            formatBRL(r.monthlyGoal),
            formatBRL(r.revenue),
            formatBRL(r.remainingToGoal),
            formatPercent(r.attainmentPercent),
            r.attainmentPercent >= 100 ? 'Meta Atingida' : 'Em andamento',
          ]),
          filenameBase: `salespro_metas_${filters.monthKey}`,
        };

      case 'commissions_by_seller':
        return {
          title: 'Comissões por Vendedor',
          subtitle,
          columns: ['Vendedor', 'Equipe', 'Faturamento', 'Comissões Geradas', 'Bônus Ranking', 'Total Previsto'],
          rows: metrics.ranking.map((r) => [
            r.sellerName,
            r.team,
            formatBRL(r.revenue),
            formatBRL(r.commissionsTotal),
            formatBRL(r.rankingBonus),
            formatBRL(r.commissionsTotal + r.rankingBonus),
          ]),
          filenameBase: `salespro_comissoes_${filters.monthKey}`,
        };

      case 'team_performance':
        return {
          title: 'Desempenho por Equipe',
          subtitle,
          columns: ['Equipe', 'Pedidos', 'Meta Mensal', 'Faturamento', 'Alcance'],
          rows: metrics.teamPerformance.map((t) => [
            t.team,
            t.orders,
            formatBRL(t.goal),
            formatBRL(t.revenue),
            formatPercent(t.attainmentPercent),
          ]),
          filenameBase: `salespro_equipes_${filters.monthKey}`,
        };

      case 'conversion_rate': {
        const filteredOpps = companyOpps.filter((o) => {
          if (filters.sellerId !== 'all' && o.sellerId !== filters.sellerId) return false;
          if (filters.team !== 'all' && o.team !== filters.team) return false;
          if (filters.period === 'month' && o.monthKey !== filters.monthKey) return false;
          return true;
        });
        return {
          title: 'Conversão de Vendas e Atendimentos',
          subtitle,
          columns: ['Lead / Oportunidade', 'Vendedor', 'Equipe', 'Etapa', 'Valor Estimado'],
          rows: filteredOpps.map((o) => {
            const sName = companySellers.find((s) => s.id === o.sellerId)?.fullName ?? o.sellerId;
            return [o.leadName, sName, o.team, stageLabels[o.stage] ?? o.stage, formatBRL(o.estimatedValue)];
          }),
          filenameBase: `salespro_conversao_${filters.monthKey}`,
        };
      }
    }
  }, [companyOpps, companySales, companySellers, filters, metrics, reportType]);

  const handleAddOpportunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oppLead.trim() || !oppSellerId) return;
    const seller = data.sellers.find((s) => s.id === oppSellerId);
    if (!seller) return;
    await saveOpportunity({
      sellerId: seller.id,
      sellerUid: seller.uid || seller.id,
      team: seller.team,
      leadName: oppLead.trim(),
      stage: oppStage,
      estimatedValue: oppVal,
      monthKey: filters.monthKey,
    });
    setOppLead('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Relatórios Gerenciais e Exportação</h1>
          <p className="text-sm text-slate-500">
            Indicadores calculados sobre registros reais com exportação instantânea em PDF e Excel (.xlsx).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void exportReportToPDF({ ...activeReport, company: activeCompany, logoDataUrl })}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4" />
            Exportar PDF
          </button>
          <button
            type="button"
            onClick={() => exportReportToExcel({ ...activeReport, company: activeCompany })}
            className="px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            Exportar Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Report Selector Tabs & Month Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
            <Download className="w-4 h-4" /> Selecione o relatório
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrar relatório por vendedor"
              value={filters.sellerId}
              onChange={(e) => setFilters((f) => ({ ...f, sellerId: e.target.value }))}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Todos os vendedores</option>
              {companySellers.map((s) => (
                <option key={s.id} value={s.id}>{s.fullName}</option>
              ))}
            </select>
            <select
              aria-label="Filtrar relatório por equipe"
              value={filters.team}
              onChange={(e) => setFilters((f) => ({ ...f, team: e.target.value }))}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Todas as equipes</option>
              {teams.map((t) => (
                <option key={t} value={t}>Equipe {t}</option>
              ))}
            </select>
            <select
              aria-label="Filtrar relatório por produto"
              value={filters.productId}
              onChange={(e) => setFilters((f) => ({ ...f, productId: e.target.value }))}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Todos os produtos</option>
              {companyProducts.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <input
              type="month"
              aria-label="Mês do relatório"
              value={filters.monthKey}
              onChange={(e) => setFilters((f) => ({ ...f, monthKey: e.target.value }))}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg tabular-nums"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {REPORT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setReportType(opt.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                reportType === opt.id
                  ? 'bg-navy-900 text-white border-navy-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Chart Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-sm font-bold text-slate-900 mb-4">Comparativo de Faturamento por Vendedor</h2>
          <HorizontalBarComparison
            items={metrics.ranking.map((r) => ({
              label: r.sellerName,
              value: r.revenue,
              target: r.monthlyGoal,
              secondaryLabel: formatPercent(r.attainmentPercent),
            }))}
          />
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-sm font-bold text-slate-900 mb-4">Evolução Temporal de Receita</h2>
          <SalesEvolutionChart series={metrics.evolutionSeries} />
        </div>
      </div>

      {/* Opportunity entry when viewing conversion report */}
      {reportType === 'conversion_rate' && (
        <form onSubmit={handleAddOpportunity} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[180px]">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Lead / Atendimento</label>
            <input
              type="text"
              required
              value={oppLead}
              onChange={(e) => setOppLead(e.target.value)}
              placeholder="Nome da empresa ou cliente"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Vendedor</label>
            <select
              value={oppSellerId}
              onChange={(e) => setOppSellerId(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {companySellers.length === 0 ? (
                <option value="">Sem vendedores</option>
              ) : (
                companySellers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName}
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Etapa</label>
            <select
              value={oppStage}
              onChange={(e) => setOppStage(e.target.value as Opportunity['stage'])}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="lead">Lead</option>
              <option value="contacted">Atendimento</option>
              <option value="proposal">Proposta</option>
              <option value="won">Convertida (Ganha)</option>
              <option value="lost">Perdida</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Valor Estimado (R$)</label>
            <input
              type="number"
              min={0}
              value={oppVal}
              onChange={(e) => setOppVal(Number(e.target.value) || 0)}
              className="w-32 px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Registrar Oportunidade
          </button>
        </form>
      )}

      {/* Report Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">{activeReport.title}</h2>
            <p className="text-xs text-slate-500">{activeReport.subtitle}</p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {activeReport.rows.length} linha(s)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                {activeReport.columns.map((col) => (
                  <th key={col} className="py-3 px-4">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {activeReport.rows.length === 0 ? (
                <tr>
                  <td colSpan={activeReport.columns.length} className="py-10 text-center text-xs text-slate-500">
                    Nenhum registro encontrado para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                activeReport.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="py-3 px-4 tabular-nums text-slate-800">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
