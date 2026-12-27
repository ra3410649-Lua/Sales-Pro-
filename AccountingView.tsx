import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import type { AnnualDeclarationRecord, ChartOfAccountEntry, TaxObligation } from '../types/erp2';
import { computeAccountingSummary } from '../utils/erp2Engine';
import { formatBRL, formatDateBR } from '../utils/salesEngine';

const ACCOUNT_TYPE_LABELS: Record<ChartOfAccountEntry['type'], string> = {
  asset: 'Ativo',
  liability: 'Passivo',
  equity: 'Patrimônio Líquido',
  revenue: 'Receita',
  cost: 'Custo',
  expense: 'Despesa',
};

export const AccountingView: React.FC = () => {
  const {
    data,
    activeCompanyId,
    saveChartOfAccount,
    saveTaxObligation,
    generateOrSaveAnnualDeclaration,
  } = useSalesPro();

  const [tab, setTab] = useState<'accounting' | 'declarations'>('accounting');
  const [monthKey, setMonthKey] = useState(new Date().toISOString().slice(0, 7));
  const [declYear, setDeclYear] = useState(new Date().getFullYear());
  const [feedback, setFeedback] = useState<string | null>(null);

  const activeCompany = useMemo(
    () => data.companies.find((c) => c.id === activeCompanyId),
    [data.companies, activeCompanyId],
  );

  const [taxRegime, setTaxRegime] = useState<AnnualDeclarationRecord['taxRegime']>(
    activeCompany?.taxRegime ?? 'simples_nacional',
  );
  const [accountantName, setAccountantName] = useState('');
  const [declNotes, setDeclNotes] = useState('');

  // Chart of accounts modal
  const [coaModal, setCoaModal] = useState(false);
  const [coaCode, setCoaCode] = useState('');
  const [coaName, setCoaName] = useState('');
  const [coaType, setCoaType] = useState<ChartOfAccountEntry['type']>('expense');

  // Tax obligation modal
  const [obModal, setObModal] = useState(false);
  const [obName, setObName] = useState('');
  const [obDueDate, setObDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [obAmount, setObAmount] = useState(0);
  const [obResponsible, setObResponsible] = useState('Contabilidade Externa');

  const companyTxs = useMemo(
    () => data.financialTransactions.filter((t) => t.companyId === activeCompanyId),
    [data.financialTransactions, activeCompanyId],
  );

  const companyCoa = useMemo(
    () =>
      data.chartOfAccounts
        .filter((c) => c.companyId === activeCompanyId)
        .sort((a, b) => a.code.localeCompare(b.code)),
    [data.chartOfAccounts, activeCompanyId],
  );

  const companyObs = useMemo(
    () =>
      data.taxObligations
        .filter((o) => o.companyId === activeCompanyId)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [data.taxObligations, activeCompanyId],
  );

  const summary = useMemo(
    () =>
      computeAccountingSummary({
        transactions: companyTxs,
        chartOfAccounts: companyCoa,
        monthKey,
      }),
    [companyTxs, companyCoa, monthKey],
  );

  const activeDeclaration = useMemo(() => {
    const type = taxRegime === 'mei' ? 'dasn_simei' : 'defis';
    return data.annualDeclarations.find(
      (d) => d.companyId === activeCompanyId && d.year === declYear && d.declarationType === type,
    );
  }, [data.annualDeclarations, activeCompanyId, declYear, taxRegime]);

  const exportAccountantPack = (format: 'json' | 'csv') => {
    if (format === 'json') {
      const payload = {
        exportedAt: new Date().toISOString(),
        company: activeCompany,
        monthKey,
        summary,
        chartOfAccounts: companyCoa,
        obligations: companyObs,
        transactions: companyTxs.filter((t) => (t.issueDate || t.dueDate).slice(0, 7) === monthKey),
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pacote_contabil_${activeCompanyId}_${monthKey}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback('Pacote contábil JSON exportado para envio ao contador.');
      return;
    }

    const header = 'Data,Tipo,Status,Categoria,Descricao,Valor,Conta';
    const rows = companyTxs
      .filter((t) => (t.issueDate || t.dueDate).slice(0, 7) === monthKey)
      .map(
        (t) =>
          `${t.issueDate},${t.type},${t.status},"${t.categoryName}","${t.description.replace(/"/g, '""')}",${t.amount.toFixed(2)},"${t.accountName}"`,
      );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `livro_caixa_${activeCompanyId}_${monthKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback('Livro Caixa CSV exportado com sucesso.');
  };

  const handleSaveCoa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coaCode.trim() || !coaName.trim()) return;
    await saveChartOfAccount({
      code: coaCode.trim(),
      name: coaName.trim(),
      type: coaType,
      nature: coaType === 'asset' || coaType === 'cost' || coaType === 'expense' ? 'debit' : 'credit',
      acceptsEntries: true,
      active: true,
    });
    setCoaModal(false);
    setCoaCode('');
    setCoaName('');
    setFeedback('Conta contábil adicionada ao Plano de Contas.');
  };

  const handleSaveObligation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!obName.trim()) return;
    await saveTaxObligation({
      name: obName.trim(),
      regime: taxRegime,
      competenceMonth: monthKey,
      dueDate: obDueDate,
      amount: obAmount > 0 ? obAmount : undefined,
      status: 'pending',
      responsible: obResponsible.trim() || 'Contabilidade',
    });
    setObModal(false);
    setObName('');
    setObAmount(0);
    setFeedback('Obrigação contábil/fiscal registrada.');
  };

  const handleBuildDeclaration = async (status?: AnnualDeclarationRecord['status']) => {
    const rec = await generateOrSaveAnnualDeclaration({
      year: declYear,
      taxRegime,
      status,
      notes: declNotes || undefined,
      accountantName: accountantName || undefined,
    });
    setFeedback(
      status === 'confirmed_manual'
        ? `${rec.declarationType.toUpperCase()} ${rec.year} marcada como conferida manualmente (sem transmissão governamental automática).`
        : `Rascunho ${rec.declarationType.toUpperCase()} ${rec.year} gerado automaticamente a partir dos lançamentos.`,
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Contabilidade, Obrigações & Declarações Anuais</h1>
          <p className="text-sm text-slate-500">
            Plano de contas, Livro Caixa x Regime de Competência, obrigações tributárias e preparação assistida de DASN-SIMEI / DEFIS.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setTab('accounting')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 ${
              tab === 'accounting' ? 'bg-navy-950 text-white' : 'text-slate-600'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" /> Contabilidade
          </button>
          <button
            type="button"
            onClick={() => setTab('declarations')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 ${
              tab === 'declarations' ? 'bg-navy-950 text-white' : 'text-slate-600'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" /> Declarações Anuais
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {tab === 'accounting' ? (
        <div className="space-y-5">
          {/* Cash Book vs Competence */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <label className="text-xs font-bold text-slate-700">Competência:</label>
                <input
                  type="month"
                  value={monthKey}
                  onChange={(e) => setMonthKey(e.target.value)}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportAccountantPack('csv')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50 flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Livro Caixa CSV
                </button>
                <button
                  type="button"
                  onClick={() => exportAccountantPack('json')}
                  className="px-3 py-1.5 rounded-lg bg-navy-950 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Pacote Contador (JSON)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <p className="font-bold text-slate-900">Regime de Caixa (Livro Caixa — efetivamente pago/recebido)</p>
                <div className="flex justify-between"><span>Entradas realizadas</span><strong className="font-mono text-emerald-700">{formatBRL(summary.cashInflows)}</strong></div>
                <div className="flex justify-between"><span>Saídas realizadas</span><strong className="font-mono text-red-600">{formatBRL(summary.cashOutflows)}</strong></div>
                <div className="flex justify-between pt-2 border-t border-slate-200 text-sm"><span>Saldo Líquido Caixa</span><strong className="font-mono">{formatBRL(summary.cashBalance)}</strong></div>
              </div>
              <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2">
                <p className="font-bold text-blue-950">Regime de Competência (pela data de emissão)</p>
                <div className="flex justify-between"><span>Receitas faturadas</span><strong className="font-mono text-emerald-700">{formatBRL(summary.competenceRevenues)}</strong></div>
                <div className="flex justify-between"><span>Despesas / custos incorridos</span><strong className="font-mono text-red-600">{formatBRL(summary.competenceExpenses)}</strong></div>
                <div className="flex justify-between pt-2 border-t border-blue-200 text-sm"><span>Resultado de Competência</span><strong className="font-mono">{formatBRL(summary.competenceResult)}</strong></div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Plano de Contas */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Plano de Contas ({companyCoa.length})</h2>
                <button
                  type="button"
                  onClick={() => setCoaModal(true)}
                  className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Nova Conta
                </button>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
                {companyCoa.map((c) => (
                  <div key={c.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-slate-700 mr-2">{c.code}</span>
                      <span className="text-slate-900">{c.name}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-600 shrink-0">
                      {ACCOUNT_TYPE_LABELS[c.type]}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Obrigações Fiscais */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Obrigações Fiscais & Contábeis ({companyObs.length})</h2>
                <button
                  type="button"
                  onClick={() => setObModal(true)}
                  className="px-2.5 py-1 rounded-lg bg-navy-950 text-white text-xs font-bold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Obrigação
                </button>
              </div>
              <div className="max-h-72 overflow-y-auto space-y-2 text-xs">
                {companyObs.map((ob) => (
                  <div key={ob.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900">{ob.name}</p>
                      <p className="text-[11px] text-slate-500">Venc.: {formatDateBR(ob.dueDate)} · {ob.responsible}</p>
                    </div>
                    <div className="text-right">
                      {ob.amount !== undefined && <p className="font-mono font-bold text-slate-900">{formatBRL(ob.amount)}</p>}
                      <button
                        type="button"
                        onClick={() =>
                          void saveTaxObligation({
                            ...ob,
                            status: ob.status === 'paid' ? 'pending' : 'paid',
                          })
                        }
                        className={`mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          ob.status === 'paid' || ob.status === 'delivered'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {ob.status === 'paid' ? 'Pago/Entregue' : 'Pendente'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Annual Declarations Tab (DASN-SIMEI / DEFIS) */
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <div>
              <p className="font-bold">Sem transmissão governamental automática simulada</p>
              <p>
                Este painel consolida as receitas anuais por atividade e verifica pendências para apoiar o preenchimento da <strong>DASN-SIMEI (MEI)</strong> ou <strong>DEFIS (ME/Simples)</strong>. A transmissão oficial deve ser feita no Portal do Simples Nacional / e-CAC após confirmação manual do responsável/contador.
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-end gap-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Ano-Calendário</label>
                <input
                  type="number"
                  min={2020}
                  max={2030}
                  value={declYear}
                  onChange={(e) => setDeclYear(Number(e.target.value) || new Date().getFullYear())}
                  className="w-28 px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Regime Tributário</label>
                <select
                  value={taxRegime}
                  onChange={(e) => setTaxRegime(e.target.value as AnnualDeclarationRecord['taxRegime'])}
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="mei">MEI — DASN-SIMEI</option>
                  <option value="simples_nacional">Simples Nacional (ME/EPP) — DEFIS</option>
                  <option value="lucro_presumido">Lucro Presumido</option>
                  <option value="lucro_real">Lucro Real</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => void handleBuildDeclaration('draft')}
                className="px-4 py-2 rounded-lg bg-navy-950 text-white font-bold"
              >
                Gerar / Atualizar Rascunho {taxRegime === 'mei' ? 'DASN-SIMEI' : 'DEFIS'}
              </button>
            </div>

            {activeDeclaration ? (
              <div className="space-y-4 pt-3 border-t border-slate-200">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Comércio</p>
                    <p className="text-base font-bold font-mono">{formatBRL(activeDeclaration.commerceRevenue)}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Serviços</p>
                    <p className="text-base font-bold font-mono">{formatBRL(activeDeclaration.servicesRevenue)}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Receita Total Anual</p>
                    <p className="text-base font-bold font-mono text-emerald-700">{formatBRL(activeDeclaration.totalAnnualRevenue)}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Colaboradores ativos</p>
                    <p className="text-base font-bold font-mono">
                      {activeDeclaration.employeesCount} ({activeDeclaration.hadEmployee ? 'Sim' : 'Não'})
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                  <p className="font-bold text-slate-900">Checklist e Validações Automáticas</p>
                  <ul className="space-y-1.5 list-disc pl-5 text-slate-700">
                    {activeDeclaration.pendingItems.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Nome do Contador / Responsável</label>
                    <input
                      value={accountantName || activeDeclaration.accountantName || ''}
                      onChange={(e) => setAccountantName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                      placeholder="Ex.: Dr. Carlos Silva — CRC SP"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Observações de fechamento</label>
                    <input
                      value={declNotes || activeDeclaration.notes || ''}
                      onChange={(e) => setDeclNotes(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                  <span className="text-xs font-semibold text-slate-600">
                    Situação atual:{' '}
                    <strong className="text-slate-900 uppercase">
                      {activeDeclaration.status === 'confirmed_manual'
                        ? 'Conferida Manualmente'
                        : activeDeclaration.status === 'exported_for_accountant'
                          ? 'Exportada para Contador'
                          : 'Rascunho'}
                    </strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const blob = new Blob([JSON.stringify(activeDeclaration, null, 2)], { type: 'application/json' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `${activeDeclaration.declarationType}_${activeDeclaration.year}.json`;
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50 flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" /> Exportar p/ Contador
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBuildDeclaration('confirmed_manual')}
                      className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Confirmar Conferência Manual
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="py-10 text-center text-xs text-slate-400">
                Clique em "Gerar / Atualizar Rascunho" para consolidar receitas e despesas de {declYear}.
              </p>
            )}
          </div>
        </div>
      )}

      {/* CoA Modal */}
      {coaModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleSaveCoa(e)} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Nova Conta Contábil</h3>
              <button type="button" onClick={() => setCoaModal(false)}><X className="w-4 h-4 text-slate-500" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Código *</label>
                <input required placeholder="Ex.: 5.1.05" value={coaCode} onChange={(e) => setCoaCode(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Descrição *</label>
                <input required value={coaName} onChange={(e) => setCoaName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Grupo</label>
                <select value={coaType} onChange={(e) => setCoaType(e.target.value as ChartOfAccountEntry['type'])} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                  {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setCoaModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">Cancelar</button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold">Salvar Conta</button>
            </div>
          </form>
        </div>
      )}

      {/* Tax Obligation Modal */}
      {obModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleSaveObligation(e)} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Nova Obrigação Tributária</h3>
              <button type="button" onClick={() => setObModal(false)}><X className="w-4 h-4 text-slate-500" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Nome da Obrigação *</label>
                <input required value={obName} onChange={(e) => setObName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" placeholder="Ex.: DAS Simples Nacional" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Vencimento</label>
                  <input type="date" value={obDueDate} onChange={(e) => setObDueDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Valor (R$)</label>
                  <input type="number" min={0} step="0.01" value={obAmount} onChange={(e) => setObAmount(Number(e.target.value) || 0)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Responsável</label>
                <input value={obResponsible} onChange={(e) => setObResponsible(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setObModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">Cancelar</button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold">Salvar Obrigação</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
