import React, { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, CreditCard, DollarSign, Lock, Settings2, X } from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import type { Commission, CommissionMode, CommissionSettings } from '../types/salespro';
import { formatBRL, formatDateBR, formatPercent, matchesCompany } from '../utils/salesEngine';

export const CommissionsView: React.FC = () => {
  const { data, currentUser, activeSeller, activeCompanyId, approveCommission, payCommission, saveCommissionSettings } =
    useSalesPro();
  const [tab, setTab] = useState<'ledger' | 'rules' | 'payments'>('ledger');
  const [statusFilter, setStatusFilter] = useState<'all' | Commission['status']>('all');
  const [payModal, setPayModal] = useState<Commission | null>(null);
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [rulesDraft, setRulesDraft] = useState<CommissionSettings>(data.commissionSettings);
  const [recalcPending, setRecalcPending] = useState(true);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setRulesDraft(data.commissionSettings);
  }, [data.commissionSettings]);

  const isAdmin = currentUser?.role === 'admin';
  const isPrivileged = currentUser?.role === 'admin' || currentUser?.role === 'manager';

  const companyCommissions = useMemo(
    () => data.commissions.filter((c) => matchesCompany(c.companyId, activeCompanyId)),
    [activeCompanyId, data.commissions],
  );

  const visibleCommissions = useMemo(() => {
    const base = isPrivileged
      ? companyCommissions
      : companyCommissions.filter((c) => activeSeller && c.sellerId === activeSeller.id);
    return base.filter((c) => statusFilter === 'all' || c.status === statusFilter);
  }, [activeSeller, companyCommissions, isPrivileged, statusFilter]);

  const totals = useMemo(() => {
    const base = isPrivileged
      ? companyCommissions
      : companyCommissions.filter((c) => activeSeller && c.sellerId === activeSeller.id);
    return {
      generated: base.filter((c) => c.status !== 'cancelled').reduce((a, c) => a + c.totalCommission, 0),
      approved: base.filter((c) => c.status === 'approved').reduce((a, c) => a + c.totalCommission, 0),
      pending: base.filter((c) => c.status === 'pending').reduce((a, c) => a + c.totalCommission, 0),
      paid: base.filter((c) => c.status === 'paid').reduce((a, c) => a + c.totalCommission, 0),
    };
  }, [activeSeller, companyCommissions, isPrivileged]);

  const paymentHistory = visibleCommissions.filter((c) => c.status === 'paid');

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModal || !payRef.trim()) return;
    await payCommission(payModal.id, payRef.trim(), payDate);
    setPayModal(null);
    setPayRef('');
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveCommissionSettings(rulesDraft, recalcPending);
    setSavedMsg('Regras de comissão atualizadas com sucesso.');
    setTimeout(() => setSavedMsg(null), 3500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Sistema Automático e Financeiro de Comissões</h1>
          <p className="text-sm text-slate-500">
            Cálculo automático por metas progressivas, produto ou valor fixo. Pagamentos exigem aprovação explícita do Administrador.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-full overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === 'ledger' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Painel Financeiro
          </button>
          <button
            type="button"
            onClick={() => setTab('payments')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === 'payments' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Histórico de Pagamentos
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setRulesDraft(data.commissionSettings);
                setTab('rules');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'rules' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Configurar Regras
            </button>
          )}
        </div>
      </div>

      {/* Financial Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Comissão Gerada</span>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{formatBRL(totals.generated)}</p>
          <p className="mt-1 text-xs text-slate-500">Total elegível (exclui canceladas)</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Comissão Pendente</span>
          <p className="mt-2 text-2xl font-bold text-amber-700 tabular-nums">{formatBRL(totals.pending)}</p>
          <p className="mt-1 text-xs text-slate-500">Aguardando conferência do Admin</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Comissão Aprovada</span>
          <p className="mt-2 text-2xl font-bold text-blue-700 tabular-nums">{formatBRL(totals.approved)}</p>
          <p className="mt-1 text-xs text-slate-500">Liberada para pagamento manual</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Comissão Paga</span>
          <p className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">{formatBRL(totals.paid)}</p>
          <p className="mt-1 text-xs text-slate-500">Com comprovante registrado</p>
        </div>
      </div>

      {tab === 'ledger' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Lock className="w-4 h-4 text-slate-500" />
              <span>Nenhum pagamento é liquidado automaticamente sem autorização explícita do Administrador.</span>
            </div>
            <select
              aria-label="Filtrar status da comissão"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | Commission['status'])}
              className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Todos os status</option>
              <option value="pending">Pendente</option>
              <option value="approved">Aprovada</option>
              <option value="paid">Paga</option>
              <option value="cancelled">Cancelada</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Pedido</th>
                  <th className="py-3 px-4">Vendedor</th>
                  <th className="py-3 px-4">Competência</th>
                  <th className="py-3 px-4 text-right">Base Venda</th>
                  <th className="py-3 px-4 text-right">Alíquota</th>
                  <th className="py-3 px-4 text-right">Comissão</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Ações Financeiras</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {visibleCommissions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      Nenhuma comissão encontrada para o filtro selecionado.
                    </td>
                  </tr>
                ) : (
                visibleCommissions.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">
                      {c.orderNumber}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{c.sellerName}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">{c.periodMonth}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-slate-700">
                      {formatBRL(c.baseAmount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatPercent(c.ratePercent)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums text-slate-900">
                      {formatBRL(c.totalCommission)}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span
                        className={
                          c.status === 'paid'
                            ? 'text-emerald-700'
                            : c.status === 'approved'
                              ? 'text-blue-700'
                              : c.status === 'pending'
                                ? 'text-amber-700'
                                : 'text-red-700'
                        }
                      >
                        {c.status === 'paid'
                          ? 'Paga'
                          : c.status === 'approved'
                            ? 'Aprovada'
                            : c.status === 'pending'
                              ? 'Pendente'
                              : 'Cancelada'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isAdmin ? (
                        <div className="inline-flex items-center gap-2">
                          {c.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => void approveCommission(c.id)}
                              className="px-2.5 py-1 text-xs font-semibold text-blue-700 border border-blue-200 bg-blue-50 rounded-md hover:bg-blue-100"
                            >
                              Aprovar
                            </button>
                          )}
                          {c.status === 'approved' && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayModal(c);
                                setPayRef('');
                                setPayDate(new Date().toISOString().slice(0, 10));
                              }}
                              className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 flex items-center gap-1"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              Registrar Pagamento
                            </button>
                          )}
                          {c.status === 'paid' && (
                            <span className="text-xs font-mono text-slate-500">
                              {c.receiptCode ?? 'Pago'}
                            </span>
                          )}
                          {c.status === 'cancelled' && (
                            <span className="text-xs text-slate-400">Sem repasse</span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {c.status === 'paid' ? c.receiptCode : 'Conferência Admin'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'payments' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">Histórico de Pagamentos e Comprovantes</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Recibo</th>
                  <th className="py-3 px-4">Data Pagamento</th>
                  <th className="py-3 px-4">Vendedor</th>
                  <th className="py-3 px-4">Pedido</th>
                  <th className="py-3 px-4">Comprovante / Referência</th>
                  <th className="py-3 px-4">Aprovado Por</th>
                  <th className="py-3 px-4 text-right">Valor Pago</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paymentHistory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      Nenhum pagamento registrado até o momento.
                    </td>
                  </tr>
                ) : (
                  paymentHistory.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-emerald-700">
                        {p.receiptCode ?? '—'}
                      </td>
                      <td className="py-3 px-4 text-xs tabular-nums text-slate-600">
                        {p.paidAt ? formatDateBR(p.paidAt) : '—'}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{p.sellerName}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700">{p.orderNumber}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-800">{p.paymentReference ?? '—'}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{p.approvedBy ?? '—'}</td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums text-slate-900">
                        {formatBRL(p.totalCommission)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'rules' && isAdmin && (
        <form onSubmit={handleSaveRules} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div className="flex items-center gap-2">
              <Settings2 className="w-5 h-5 text-blue-600" />
              <div>
                <h2 className="text-base font-bold text-slate-900">Motor de Cálculo de Comissões</h2>
                <p className="text-xs text-slate-500">
                  Personalize o modelo de comissão, faixas progressivas por meta e prêmios de ranking.
                </p>
              </div>
            </div>
            {savedMsg && (
              <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> {savedMsg}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Modelo de Cálculo</label>
              <select
                value={rulesDraft.mode}
                onChange={(e) => setRulesDraft({ ...rulesDraft, mode: e.target.value as CommissionMode })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="progressive_goal">Comissão Progressiva por Faixa de Meta</option>
                <option value="percentage">Percentual Diferenciado por Vendedor</option>
                <option value="fixed_plus_percent">Fixa por Venda + Percentual</option>
                <option value="product_based">Comissão por Produto / Serviço</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Valor Fixo por Venda (R$)</label>
              <input
                type="number"
                min={0}
                value={rulesDraft.fixedPerSale}
                onChange={(e) => setRulesDraft({ ...rulesDraft, fixedPerSale: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Percentual Padrão (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.1"
                value={rulesDraft.defaultPercent}
                onChange={(e) => setRulesDraft({ ...rulesDraft, defaultPercent: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold text-slate-900 mb-3">Faixas Progressivas por Alcance da Meta</h3>
            <div className="space-y-3">
              {rulesDraft.tiers.map((tier, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-5 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg items-center">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-slate-500 mb-1">Descrição da Faixa</label>
                    <input
                      type="text"
                      value={tier.label}
                      onChange={(e) => {
                        const next = [...rulesDraft.tiers];
                        next[idx] = { ...tier, label: e.target.value };
                        setRulesDraft({ ...rulesDraft, tiers: next });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Mín. (%)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={tier.minPercent}
                      onChange={(e) => {
                        const next = [...rulesDraft.tiers];
                        next[idx] = { ...tier, minPercent: Number(e.target.value) || 0 };
                        setRulesDraft({ ...rulesDraft, tiers: next });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Comissão (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={tier.ratePercent}
                      onChange={(e) => {
                        const next = [...rulesDraft.tiers];
                        next[idx] = { ...tier, ratePercent: Number(e.target.value) || 0 };
                        setRulesDraft({ ...rulesDraft, tiers: next });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Bônus Superação (R$)</label>
                    <input
                      type="number"
                      min={0}
                      value={tier.bonusAmount}
                      onChange={(e) => {
                        const next = [...rulesDraft.tiers];
                        next[idx] = { ...tier, bonusAmount: Number(e.target.value) || 0 };
                        setRulesDraft({ ...rulesDraft, tiers: next });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white tabular-nums"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200">
            <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-600" /> Premiação por Ranking Mensal
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">1º Lugar (R$)</label>
                <input
                  type="number"
                  min={0}
                  value={rulesDraft.rankingFirstPlaceBonus}
                  onChange={(e) => setRulesDraft({ ...rulesDraft, rankingFirstPlaceBonus: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">2º Lugar (R$)</label>
                <input
                  type="number"
                  min={0}
                  value={rulesDraft.rankingSecondPlaceBonus}
                  onChange={(e) => setRulesDraft({ ...rulesDraft, rankingSecondPlaceBonus: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">3º Lugar (R$)</label>
                <input
                  type="number"
                  min={0}
                  value={rulesDraft.rankingThirdPlaceBonus}
                  onChange={(e) => setRulesDraft({ ...rulesDraft, rankingThirdPlaceBonus: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-200">
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={recalcPending}
                onChange={(e) => setRecalcPending(e.target.checked)}
                className="rounded border-slate-300"
              />
              Recalcular automaticamente comissões ainda pendentes com as novas faixas
            </label>
            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800"
            >
              Salvar Regras de Comissão
            </button>
          </div>
        </form>
      )}

      {/* Manual Payment Authorization Modal */}
      {payModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-700" />
                Autorizar e Registrar Pagamento
              </h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setPayModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="mt-3 text-xs text-slate-600">
              Vendedor: <strong>{payModal.sellerName}</strong> · Pedido{' '}
              <strong className="font-mono">{payModal.orderNumber}</strong> · Valor:{' '}
              <strong>{formatBRL(payModal.totalCommission)}</strong>
            </p>
            <form onSubmit={handleConfirmPay} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Data do Pagamento</label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Comprovante / Referência Bancária
                </label>
                <input
                  type="text"
                  required
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Ex.: PIX-ITAU-982341 ou TED-BB-1042"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayModal(null)}
                  className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  Confirmar Pagamento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
