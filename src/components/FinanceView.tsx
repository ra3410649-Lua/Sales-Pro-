import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  Search,
  Tags,
  Wallet,
  X,
} from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import {
  ERP_PAYMENT_METHOD_LABELS,
  type ErpPaymentMethod,
  type FinancialCategoryKind,
  type TransactionType,
} from '../types/erp';
import {
  buildCashFlowSeries,
  computeAllAccountBalances,
  computeDreReport,
  computeFinancialSummary,
} from '../utils/erpEngine';
import { formatBRL, formatDateBR, formatPercent } from '../utils/salesEngine';
import { exportReportToExcel, exportReportToPDF } from '../utils/exportReports';

type FinanceTab =
  | 'overview'
  | 'payables'
  | 'receivables'
  | 'ledger'
  | 'delinquency'
  | 'dre'
  | 'categories';

const CATEGORY_KIND_LABELS: Record<FinancialCategoryKind, string> = {
  income: 'Receita',
  fixed_expense: 'Despesa Fixa',
  variable_expense: 'Despesa Variável',
  cogs: 'CMV / Compras',
  tax: 'Impostos e Tributos',
  commission: 'Comissões',
};

export const FinanceView: React.FC = () => {
  const {
    data,
    filters,
    saveFinancialTransaction,
    settleTransaction,
    toggleReconcileTransaction,
    saveFinancialCategory,
  } = useSalesPro();

  const [tab, setTab] = useState<FinanceTab>('overview');
  const [monthKey, setMonthKey] = useState(filters.monthKey);
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [search, setSearch] = useState('');
  const [accountFilter, setAccountFilter] = useState('all');

  // New Transaction Modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txType, setTxType] = useState<'income' | 'expense'>('expense');
  const [txDesc, setTxDesc] = useState('');
  const [txCounterparty, setTxCounterparty] = useState('');
  const [txAmount, setTxAmount] = useState(0);
  const [txCategoryId, setTxCategoryId] = useState(data.financialCategories[0]?.id ?? '');
  const [txAccountId, setTxAccountId] = useState(data.bankAccounts[0]?.id ?? '');
  const [txMethod, setTxMethod] = useState<ErpPaymentMethod>('pix');
  const [txExpenseKind, setTxExpenseKind] = useState<'fixed' | 'variable'>('variable');
  const [txIssueDate, setTxIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [txDueDate, setTxDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [txPaidNow, setTxPaidNow] = useState(false);

  // New Category Form
  const [catName, setCatName] = useState('');
  const [catKind, setCatKind] = useState<FinancialCategoryKind>('variable_expense');
  const [catColor, setCatColor] = useState('#2563EB');

  const todayIso = new Date().toISOString().slice(0, 10);

  const summary = useMemo(
    () =>
      computeFinancialSummary({
        accounts: data.bankAccounts,
        transactions: data.financialTransactions,
        monthKey,
        todayIso,
      }),
    [data.bankAccounts, data.financialTransactions, monthKey, todayIso],
  );

  const accountBalances = useMemo(
    () => computeAllAccountBalances(data.bankAccounts, data.financialTransactions),
    [data.bankAccounts, data.financialTransactions],
  );

  const totalInitial = useMemo(
    () => data.bankAccounts.filter((a) => a.status === 'active').reduce((acc, a) => acc + a.initialBalance, 0),
    [data.bankAccounts],
  );

  const cashFlowSeries = useMemo(
    () =>
      buildCashFlowSeries({
        transactions: data.financialTransactions.filter((t) => accountFilter === 'all' || t.accountId === accountFilter),
        granularity,
        openingBalance: totalInitial,
        includePending: false,
      }),
    [accountFilter, data.financialTransactions, granularity, totalInitial],
  );

  const forecastSeries = useMemo(
    () =>
      buildCashFlowSeries({
        transactions: data.financialTransactions,
        granularity: 'weekly',
        openingBalance: totalInitial,
        includePending: true,
      }),
    [data.financialTransactions, totalInitial],
  );

  const dre = useMemo(
    () => computeDreReport({ transactions: data.financialTransactions, monthKey }),
    [data.financialTransactions, monthKey],
  );

  const filteredTxs = useMemo(() => {
    return data.financialTransactions
      .filter((t) => {
        if (accountFilter !== 'all' && t.accountId !== accountFilter) return false;
        const term = search.trim().toLowerCase();
        if (term) {
          const hit =
            t.description.toLowerCase().includes(term) ||
            t.counterpartyName.toLowerCase().includes(term) ||
            t.categoryName.toLowerCase().includes(term);
          if (!hit) return false;
        }
        if (tab === 'payables') return t.type === 'expense' && t.status !== 'cancelled';
        if (tab === 'receivables') return t.type === 'income' && t.status !== 'cancelled';
        if (tab === 'delinquency') {
          const settled = t.status === 'paid' || t.status === 'reconciled';
          return !settled && t.status !== 'cancelled' && (t.status === 'overdue' || t.dueDate < todayIso);
        }
        return true;
      })
      .sort((a, b) => (b.dueDate || b.issueDate).localeCompare(a.dueDate || a.issueDate));
  }, [accountFilter, data.financialTransactions, search, tab, todayIso]);

  const handleOpenNewTx = (defaultType: 'income' | 'expense') => {
    setTxType(defaultType);
    const matchingCat = data.financialCategories.find((c) =>
      defaultType === 'income' ? c.kind === 'income' : c.kind !== 'income',
    );
    setTxCategoryId(matchingCat?.id ?? data.financialCategories[0]?.id ?? '');
    setTxAccountId(data.bankAccounts[0]?.id ?? '');
    setTxDesc('');
    setTxCounterparty('');
    setTxAmount(0);
    setTxPaidNow(false);
    setTxModalOpen(true);
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txDesc.trim() || txAmount <= 0 || !txAccountId) return;
    const cat = data.financialCategories.find((c) => c.id === txCategoryId);
    const acc = data.bankAccounts.find((a) => a.id === txAccountId);
    await saveFinancialTransaction({
      type: txType as TransactionType,
      status: txPaidNow ? 'paid' : txDueDate < todayIso ? 'overdue' : 'pending',
      categoryId: cat?.id ?? 'cat_other',
      categoryName: cat?.name ?? 'Geral',
      accountId: txAccountId,
      accountName: acc?.accountName ?? 'Conta',
      counterpartyName: txCounterparty.trim() || 'Não informado',
      description: txDesc.trim(),
      amount: txAmount,
      issueDate: txIssueDate,
      dueDate: txDueDate,
      paidAt: txPaidNow ? txIssueDate : undefined,
      paymentMethod: txMethod,
      expenseKind: txType === 'expense' ? txExpenseKind : undefined,
      originModule: 'manual',
    });
    setTxModalOpen(false);
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    await saveFinancialCategory({ name: catName.trim(), kind: catKind, color: catColor });
    setCatName('');
  };

  const buildExportPayload = () => {
    if (tab === 'dre') {
      return {
        title: `DRE Gerencial (${monthKey})`,
        subtitle: `Demonstrativo de Resultado do Exercício · Competência ${monthKey}`,
        columns: ['Linha do DRE', 'Valor (R$)', '% sobre Rec. Líquida'],
        rows: [
          ['Receita Operacional Bruta', formatBRL(dre.grossRevenue), '—'],
          ['(-) Deduções e Devoluções', formatBRL(dre.deductionsAndReturns), '—'],
          ['(=) Receita Líquida', formatBRL(dre.netRevenue), '100,0%'],
          ['(-) CMV / Custos de Compras', formatBRL(dre.cogs), dre.netRevenue > 0 ? formatPercent((dre.cogs / dre.netRevenue) * 100) : '0,0%'],
          ['(=) Lucro Bruto', formatBRL(dre.grossProfit), formatPercent(dre.grossMarginPercent)],
          ['(-) Despesas Fixas', formatBRL(dre.fixedExpenses), dre.netRevenue > 0 ? formatPercent((dre.fixedExpenses / dre.netRevenue) * 100) : '0,0%'],
          ['(-) Despesas Variáveis', formatBRL(dre.variableExpenses), dre.netRevenue > 0 ? formatPercent((dre.variableExpenses / dre.netRevenue) * 100) : '0,0%'],
          ['(-) Comissões Comerciais', formatBRL(dre.commissionsExpense), dre.netRevenue > 0 ? formatPercent((dre.commissionsExpense / dre.netRevenue) * 100) : '0,0%'],
          ['(-) Impostos e Tributos', formatBRL(dre.taxesExpense), dre.netRevenue > 0 ? formatPercent((dre.taxesExpense / dre.netRevenue) * 100) : '0,0%'],
          ['(=) Lucro Líquido do Período', formatBRL(dre.netProfit), formatPercent(dre.netMarginPercent)],
        ],
        filenameBase: `salespro_dre_${monthKey}`,
      };
    }

    return {
      title: `Movimentações Financeiras (${monthKey})`,
      subtitle: `Total exibido: ${filteredTxs.length} lançamento(s)`,
      columns: ['Vencimento', 'Tipo', 'Descrição', 'Contraparte', 'Categoria', 'Conta', 'Valor', 'Status', 'Conciliado'],
      rows: filteredTxs.map((t) => [
        formatDateBR(t.dueDate),
        t.type === 'income' ? 'Entrada' : t.type === 'expense' ? 'Saída' : t.type === 'transfer_in' ? 'Transf. Entrada' : 'Transf. Saída',
        t.description,
        t.counterpartyName,
        t.categoryName,
        t.accountName,
        formatBRL(t.amount),
        t.status,
        t.reconciled ? 'Sim' : 'Não',
      ]),
      filenameBase: `salespro_financeiro_${monthKey}`,
    };
  };

  const maxBar = Math.max(...cashFlowSeries.map((b) => Math.max(b.inflows, b.outflows)), 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Módulo Financeiro & DRE</h1>
          <p className="text-sm text-slate-500">
            Fluxo de caixa integrado às vendas, PDV, compras, devoluções e comissões sem duplicação de lançamentos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            aria-label="Competência financeira"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
          />
          <button
            type="button"
            onClick={() => exportReportToPDF(buildExportPayload())}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            type="button"
            onClick={() => exportReportToExcel(buildExportPayload())}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={() => handleOpenNewTx('income')}
            className="px-3 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Receita
          </button>
          <button
            type="button"
            onClick={() => handleOpenNewTx('expense')}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Despesa
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Saldo Consolidado</span>
            <Wallet className="w-4 h-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{formatBRL(summary.totalBalance)}</p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Previsão: <strong className="text-slate-800">{formatBRL(summary.projectedBalance)}</strong>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Entradas Realizadas ({monthKey})</span>
            <ArrowUpRight className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">{formatBRL(summary.paidIncomes)}</p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            A receber: <strong className="text-slate-800">{formatBRL(summary.accountsReceivablePending)}</strong>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Saídas Realizadas ({monthKey})</span>
            <ArrowDownRight className="w-4 h-4 text-red-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{formatBRL(summary.paidExpenses)}</p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            A pagar: <strong className="text-slate-800">{formatBRL(summary.accountsPayablePending)}</strong>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Lucro Líquido (DRE) & Inadimplência</span>
            <AlertTriangle className={`w-4 h-4 ${summary.overdueReceivables > 0 ? 'text-amber-600' : 'text-emerald-600'}`} />
          </div>
          <p className={`mt-2 text-2xl font-bold tabular-nums ${dre.netProfit >= 0 ? 'text-slate-900' : 'text-red-700'}`}>
            {formatBRL(dre.netProfit)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Inadimplência: <strong className={summary.delinquencyRatePercent > 0 ? 'text-amber-700' : 'text-emerald-700'}>{formatPercent(summary.delinquencyRatePercent)}</strong>
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
        {(
          [
            ['overview', 'Fluxo de Caixa'],
            ['receivables', 'Contas a Receber'],
            ['payables', 'Contas a Pagar'],
            ['ledger', 'Movimentações & Conciliação'],
            ['delinquency', 'Inadimplência & Previsão'],
            ['dre', 'DRE'],
            ['categories', 'Categorias'],
          ] as Array<[FinanceTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Cash Flow Overview */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 min-w-0 bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Fluxo de Caixa Realizado</h2>
                <p className="text-xs text-slate-500">Comparativo de entradas e saídas liquidadas por período</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 max-w-full">
                <select
                  aria-label="Filtrar conta no fluxo"
                  value={accountFilter}
                  onChange={(e) => setAccountFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="all">Todas as contas</option>
                  {data.bankAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.accountName}</option>
                  ))}
                </select>
                <div className="flex bg-slate-100 p-0.5 rounded-lg">
                  {(['daily', 'weekly', 'monthly'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGranularity(g)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded ${granularity === g ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
                    >
                      {g === 'daily' ? 'Diário' : g === 'weekly' ? 'Semanal' : 'Mensal'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {cashFlowSeries.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
                Nenhuma movimentação liquidada para os filtros atuais.
              </div>
            ) : (
              <div className="space-y-3 overflow-x-auto">
                <div className="flex items-end gap-4 min-w-[420px] h-52 pt-4 pb-2 border-b border-slate-200">
                  {cashFlowSeries.map((b) => (
                    <div key={b.key} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                      <div className="flex items-end gap-1 w-full justify-center h-full">
                        <div
                          title={`Entradas: ${formatBRL(b.inflows)}`}
                          className="w-3.5 sm:w-5 bg-emerald-500 rounded-t"
                          style={{ height: `${Math.max(4, (b.inflows / maxBar) * 100)}%` }}
                        />
                        <div
                          title={`Saídas: ${formatBRL(b.outflows)}`}
                          className="w-3.5 sm:w-5 bg-red-500 rounded-t"
                          style={{ height: `${Math.max(4, (b.outflows / maxBar) * 100)}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-mono text-slate-600 whitespace-nowrap">{b.label}</span>
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-600">
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-emerald-500" /> Entradas</span>
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-red-500" /> Saídas</span>
                  <span className="ml-auto tabular-nums">
                    Desp. Fixas: <strong>{formatBRL(summary.fixedExpensesTotal)}</strong> · Variáveis: <strong>{formatBRL(summary.variableExpensesTotal)}</strong>
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">Saldos por Conta</h2>
            <div className="space-y-3">
              {data.bankAccounts.length === 0 ? (
                <p className="text-xs text-slate-500">Cadastre uma conta bancária no menu Contas Bancárias.</p>
              ) : (
                data.bankAccounts.map((acc) => (
                  <div key={acc.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{acc.accountName}</p>
                      <p className="text-xs text-slate-500 truncate">{acc.bankName}</p>
                    </div>
                    <p className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                      {formatBRL(accountBalances[acc.id] ?? acc.initialBalance)}
                    </p>
                  </div>
                ))
              )}
            </div>
            <div className="pt-3 border-t border-slate-200 text-xs text-slate-600 flex justify-between">
              <span>Conciliados: <strong>{summary.reconciledCount}</strong></span>
              <span>A conciliar: <strong>{summary.unreconciledCount}</strong></span>
            </div>
          </div>
        </div>
      )}

      {/* Tables: Payables / Receivables / Ledger / Delinquency */}
      {(tab === 'payables' || tab === 'receivables' || tab === 'ledger' || tab === 'delinquency') && (
        <div className="space-y-4">
          {tab === 'delinquency' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-5">
                <p className="text-xs font-semibold text-amber-800">Recebíveis em Atraso (Inadimplência)</p>
                <p className="mt-1 text-2xl font-bold text-amber-900 tabular-nums">{formatBRL(summary.overdueReceivables)}</p>
                <p className="mt-1 text-xs text-amber-800">Taxa de inadimplência do mês: {formatPercent(summary.delinquencyRatePercent)}</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                <p className="text-xs font-semibold text-slate-700">Previsão Semanal de Saldo (inclui pendentes)</p>
                <div className="space-y-1.5 max-h-28 overflow-y-auto text-xs tabular-nums">
                  {forecastSeries.map((f) => (
                    <div key={f.key} className="flex justify-between">
                      <span className="font-mono text-slate-600">{f.label}</span>
                      <span className="text-emerald-700">+{formatBRL(f.inflows)}</span>
                      <span className="text-red-700">-{formatBRL(f.outflows)}</span>
                      <span className="font-semibold text-slate-900">{formatBRL(f.cumulativeBalance)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar descrição, cliente, fornecedor ou categoria..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <select
              aria-label="Filtrar por conta"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Todas as contas</option>
              {data.bankAccounts.map((a) => (
                <option key={a.id} value={a.id}>{a.accountName}</option>
              ))}
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Vencimento</th>
                    <th className="py-3 px-4">Descrição & Origem</th>
                    <th className="py-3 px-4">Contraparte</th>
                    <th className="py-3 px-4">Categoria</th>
                    <th className="py-3 px-4">Conta / Método</th>
                    <th className="py-3 px-4 text-right">Valor</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredTxs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-500">
                        Nenhum lançamento encontrado nesta visão.
                      </td>
                    </tr>
                  ) : (
                    filteredTxs.map((tx) => {
                      const isSettled = tx.status === 'paid' || tx.status === 'reconciled';
                      const isOverdue = !isSettled && tx.status !== 'cancelled' && (tx.status === 'overdue' || tx.dueDate < todayIso);
                      return (
                        <tr key={tx.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">{formatDateBR(tx.dueDate)}</td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">{tx.description}</p>
                            <p className="text-[11px] text-slate-500 uppercase">Origem: {tx.originModule}</p>
                          </td>
                          <td className="py-3 px-4 text-slate-700">{tx.counterpartyName}</td>
                          <td className="py-3 px-4 text-xs text-slate-600">{tx.categoryName}</td>
                          <td className="py-3 px-4 text-xs">
                            <p className="text-slate-800 font-medium">{tx.accountName}</p>
                            <p className="text-slate-500">{ERP_PAYMENT_METHOD_LABELS[tx.paymentMethod]}</p>
                          </td>
                          <td className={`py-3 px-4 text-right font-semibold tabular-nums whitespace-nowrap ${
                            tx.type === 'income' || tx.type === 'transfer_in' ? 'text-emerald-700' : 'text-red-700'
                          }`}>
                            {tx.type === 'income' || tx.type === 'transfer_in' ? '+' : '-'}{formatBRL(tx.amount)}
                          </td>
                          <td className="py-3 px-4 text-xs font-semibold">
                            {tx.status === 'cancelled' ? (
                              <span className="text-slate-400">Cancelado</span>
                            ) : tx.reconciled ? (
                              <span className="text-blue-700">Conciliado</span>
                            ) : isSettled ? (
                              <span className="text-emerald-700">Liquidado</span>
                            ) : isOverdue ? (
                              <span className="text-red-700">Vencido</span>
                            ) : (
                              <span className="text-amber-700">Em aberto</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {!isSettled && tx.status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={() => void settleTransaction(tx.id, todayIso)}
                                className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                              >
                                {tx.type === 'income' ? 'Receber' : 'Pagar'}
                              </button>
                            )}
                            {isSettled && (
                              <button
                                type="button"
                                onClick={() => void toggleReconcileTransaction(tx.id)}
                                className={`px-2.5 py-1 text-xs font-semibold rounded border inline-flex items-center gap-1 ${
                                  tx.reconciled
                                    ? 'text-blue-700 bg-blue-50 border-blue-200'
                                    : 'text-slate-600 bg-white border-slate-200 hover:bg-slate-50'
                                }`}
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                {tx.reconciled ? 'Conciliado' : 'Conciliar'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* DRE Tab */}
      {tab === 'dre' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">Demonstrativo do Resultado do Exercício (DRE) — {monthKey}</h2>
            <p className="text-xs text-slate-500">Apuração automática sobre receitas, devoluções, compras/CMV, despesas e comissões.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-6">Conta Gerencial</th>
                  <th className="py-3 px-6 text-right">Valor (R$)</th>
                  <th className="py-3 px-6 text-right">% Rec. Líquida</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm tabular-nums">
                <tr>
                  <td className="py-3 px-6 font-semibold text-slate-900">(+) Receita Operacional Bruta</td>
                  <td className="py-3 px-6 text-right text-emerald-700 font-semibold">{formatBRL(dre.grossRevenue)}</td>
                  <td className="py-3 px-6 text-right text-slate-500">—</td>
                </tr>
                <tr>
                  <td className="py-3 px-6 text-slate-700 pl-10">(-) Deduções, Estornos e Devoluções</td>
                  <td className="py-3 px-6 text-right text-red-700">-{formatBRL(dre.deductionsAndReturns)}</td>
                  <td className="py-3 px-6 text-right text-slate-500">—</td>
                </tr>
                <tr className="bg-slate-50 font-semibold">
                  <td className="py-3 px-6 text-slate-900">(=) Receita Operacional Líquida</td>
                  <td className="py-3 px-6 text-right text-slate-900">{formatBRL(dre.netRevenue)}</td>
                  <td className="py-3 px-6 text-right text-slate-700">100,0%</td>
                </tr>
                <tr>
                  <td className="py-3 px-6 text-slate-700 pl-10">(-) CMV / Compras de Mercadorias</td>
                  <td className="py-3 px-6 text-right text-red-700">-{formatBRL(dre.cogs)}</td>
                  <td className="py-3 px-6 text-right text-slate-500">{dre.netRevenue > 0 ? formatPercent((dre.cogs / dre.netRevenue) * 100) : '0,0%'}</td>
                </tr>
                <tr className="bg-blue-50/50 font-semibold">
                  <td className="py-3 px-6 text-navy-950">(=) Lucro Bruto</td>
                  <td className="py-3 px-6 text-right text-navy-950">{formatBRL(dre.grossProfit)}</td>
                  <td className="py-3 px-6 text-right text-blue-700">{formatPercent(dre.grossMarginPercent)}</td>
                </tr>
                <tr>
                  <td className="py-3 px-6 text-slate-700 pl-10">(-) Despesas Operacionais Fixas</td>
                  <td className="py-3 px-6 text-right text-red-700">-{formatBRL(dre.fixedExpenses)}</td>
                  <td className="py-3 px-6 text-right text-slate-500">{dre.netRevenue > 0 ? formatPercent((dre.fixedExpenses / dre.netRevenue) * 100) : '0,0%'}</td>
                </tr>
                <tr>
                  <td className="py-3 px-6 text-slate-700 pl-10">(-) Despesas Operacionais Variáveis</td>
                  <td className="py-3 px-6 text-right text-red-700">-{formatBRL(dre.variableExpenses)}</td>
                  <td className="py-3 px-6 text-right text-slate-500">{dre.netRevenue > 0 ? formatPercent((dre.variableExpenses / dre.netRevenue) * 100) : '0,0%'}</td>
                </tr>
                <tr>
                  <td className="py-3 px-6 text-slate-700 pl-10">(-) Comissões Comerciais</td>
                  <td className="py-3 px-6 text-right text-red-700">-{formatBRL(dre.commissionsExpense)}</td>
                  <td className="py-3 px-6 text-right text-slate-500">{dre.netRevenue > 0 ? formatPercent((dre.commissionsExpense / dre.netRevenue) * 100) : '0,0%'}</td>
                </tr>
                <tr>
                  <td className="py-3 px-6 text-slate-700 pl-10">(-) Impostos e Tributos</td>
                  <td className="py-3 px-6 text-right text-red-700">-{formatBRL(dre.taxesExpense)}</td>
                  <td className="py-3 px-6 text-right text-slate-500">{dre.netRevenue > 0 ? formatPercent((dre.taxesExpense / dre.netRevenue) * 100) : '0,0%'}</td>
                </tr>
                <tr className="bg-navy-950 text-white font-bold text-base">
                  <td className="py-4 px-6">(=) Lucro Líquido do Período</td>
                  <td className="py-4 px-6 text-right">{formatBRL(dre.netProfit)}</td>
                  <td className="py-4 px-6 text-right">{formatPercent(dre.netMarginPercent)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Categories Tab */}
      {tab === 'categories' && (
        <div className="space-y-4">
          <form onSubmit={handleAddCategory} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nome da Categoria</label>
              <input
                type="text"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Ex.: Logística e Entregas"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Natureza</label>
              <select
                value={catKind}
                onChange={(e) => setCatKind(e.target.value as FinancialCategoryKind)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {Object.entries(CATEGORY_KIND_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Cor</label>
              <input
                type="color"
                value={catColor}
                onChange={(e) => setCatColor(e.target.value)}
                className="h-9 w-14 border border-slate-200 rounded-lg p-1 cursor-pointer"
              />
            </div>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 flex items-center gap-1.5">
              <Tags className="w-4 h-4" /> Adicionar Categoria
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.financialCategories.map((c) => (
              <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{c.name}</p>
                    <p className="text-xs text-slate-500">{CATEGORY_KIND_LABELS[c.kind]}</p>
                  </div>
                </div>
                {c.isSystem && <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">Padrão</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* New Transaction Modal */}
      {txModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                {txType === 'income' ? 'Nova Receita' : 'Nova Despesa'}
              </h2>
              <button type="button" aria-label="Fechar" onClick={() => setTxModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveTx} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Descrição</label>
                <input type="text" required value={txDesc} onChange={(e) => setTxDesc(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{txType === 'income' ? 'Cliente' : 'Fornecedor'}</label>
                  <input type="text" value={txCounterparty} onChange={(e) => setTxCounterparty(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Valor (R$)</label>
                  <input type="number" min={0.01} step="0.01" required value={txAmount || ''} onChange={(e) => setTxAmount(Number(e.target.value) || 0)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Categoria</label>
                  <select value={txCategoryId} onChange={(e) => setTxCategoryId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    {data.financialCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Conta Financeira</label>
                  <select required value={txAccountId} onChange={(e) => setTxAccountId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    {data.bankAccounts.map((a) => <option key={a.id} value={a.id}>{a.accountName}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Emissão</label>
                  <input type="date" value={txIssueDate} onChange={(e) => setTxIssueDate(e.target.value)} className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vencimento</label>
                  <input type="date" value={txDueDate} onChange={(e) => setTxDueDate(e.target.value)} className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Método</label>
                  <select value={txMethod} onChange={(e) => setTxMethod(e.target.value as ErpPaymentMethod)} className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white">
                    {Object.entries(ERP_PAYMENT_METHOD_LABELS).filter(([k]) => k !== 'split').map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
              </div>
              {txType === 'expense' && (
                <div className="flex items-center gap-4 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input type="radio" checked={txExpenseKind === 'fixed'} onChange={() => setTxExpenseKind('fixed')} /> Fixa
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="radio" checked={txExpenseKind === 'variable'} onChange={() => setTxExpenseKind('variable')} /> Variável
                  </label>
                </div>
              )}
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input type="checkbox" checked={txPaidNow} onChange={(e) => setTxPaidNow(e.target.checked)} />
                Já foi pago / recebido nesta data
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setTxModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg">Cancelar</button>
                <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800">Salvar Lançamento</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
