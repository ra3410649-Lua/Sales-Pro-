import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, CreditCard, Landmark, Plus, X } from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import {
  ACCOUNT_TYPE_LABELS,
  ERP_PAYMENT_METHOD_LABELS,
  type FinancialAccountType,
} from '../types/erp';
import { computeAllAccountBalances } from '../utils/erpEngine';
import { formatBRL } from '../utils/salesEngine';

export const BankAccountsView: React.FC = () => {
  const { data, saveBankAccount, transferBetweenAccounts } = useSalesPro();

  const [accModal, setAccModal] = useState(false);
  const [bankName, setBankName] = useState('');
  const [accountName, setAccountName] = useState('');
  const [accountType, setAccountType] = useState<FinancialAccountType>('checking');
  const [agency, setAgency] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [initialBalance, setInitialBalance] = useState(0);
  const [integrationStatus, setIntegrationStatus] = useState<'manual_only' | 'future_open_finance'>('manual_only');

  const [trfFrom, setTrfFrom] = useState(data.bankAccounts[0]?.id ?? '');
  const [trfTo, setTrfTo] = useState(data.bankAccounts[1]?.id ?? '');
  const [trfAmount, setTrfAmount] = useState(0);
  const [trfDate, setTrfDate] = useState(new Date().toISOString().slice(0, 10));
  const [trfDesc, setTrfDesc] = useState('');
  const [trfFeedback, setTrfFeedback] = useState<string | null>(null);

  const balances = useMemo(
    () => computeAllAccountBalances(data.bankAccounts, data.financialTransactions),
    [data.bankAccounts, data.financialTransactions],
  );

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankName.trim() || !accountName.trim()) return;
    await saveBankAccount({
      bankName: bankName.trim(),
      accountName: accountName.trim(),
      accountType,
      agency: agency.trim() || undefined,
      accountNumber: accountNumber.trim() || undefined,
      initialBalance,
      status: 'active',
      integrationStatus,
    });
    setAccModal(false);
    setBankName('');
    setAccountName('');
    setAgency('');
    setAccountNumber('');
    setInitialBalance(0);
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrfFeedback(null);
    try {
      await transferBetweenAccounts({
        fromAccountId: trfFrom,
        toAccountId: trfTo,
        amount: trfAmount,
        date: trfDate,
        description: trfDesc.trim() || 'Transferência interna entre contas',
      });
      setTrfAmount(0);
      setTrfDesc('');
      setTrfFeedback('Transferência registrada com partida dobrada (saída + entrada).');
    } catch (err) {
      setTrfFeedback(err instanceof Error ? err.message : 'Erro ao transferir.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Contas Bancárias & Métodos de Pagamento</h1>
          <p className="text-sm text-slate-500">
            Cadastre bancos, contas digitais, carteiras e caixa físico com saldo calculado automaticamente sobre os lançamentos liquidados.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAccModal(true)}
          className="px-4 py-2 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> Nova Conta Financeira
        </button>
      </div>

      {/* Architectural honesty notice */}
      <div className="p-4 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700 flex items-start gap-3">
        <Landmark className="w-4 h-4 text-navy-900 shrink-0 mt-0.5" />
        <p>
          <strong>Arquitetura preparada para Open Finance / APIs bancárias:</strong> todas as contas operam hoje com saldos calculados a partir dos lançamentos reais do ERP. Nenhuma conexão bancária externa fictícia é simulada.
        </p>
      </div>

      {/* Account Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {data.bankAccounts.map((acc) => {
          const currentBal = balances[acc.id] ?? acc.initialBalance;
          return (
            <div key={acc.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-blue-700">{ACCOUNT_TYPE_LABELS[acc.accountType]}</p>
                  <h2 className="text-base font-bold text-slate-900">{acc.accountName}</h2>
                  <p className="text-xs text-slate-500">
                    {acc.bankName}
                    {acc.agency || acc.accountNumber ? ` · Ag ${acc.agency || '—'} / Cc ${acc.accountNumber || '—'}` : ''}
                  </p>
                </div>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {acc.status === 'active' ? 'Ativa' : 'Inativa'}
                </span>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-end justify-between">
                <div>
                  <p className="text-[11px] text-slate-500">Saldo Atual Calculado</p>
                  <p className={`text-xl font-bold tabular-nums ${currentBal >= 0 ? 'text-slate-900' : 'text-red-700'}`}>
                    {formatBRL(currentBal)}
                  </p>
                </div>
                <div className="text-right text-[11px] text-slate-500 tabular-nums">
                  <p>Inicial: {formatBRL(acc.initialBalance)}</p>
                  <p>{acc.integrationStatus === 'future_open_finance' ? 'Pronta p/ Open Finance' : 'Controle manual'}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Transfer Form */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ArrowLeftRight className="w-4 h-4 text-blue-600" />
          <h2 className="text-base font-bold text-slate-900">Transferência entre Contas</h2>
        </div>

        {trfFeedback && (
          <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800">{trfFeedback}</div>
        )}

        <form onSubmit={handleTransfer} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Conta de Origem</label>
            <select value={trfFrom} onChange={(e) => setTrfFrom(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
              {data.bankAccounts.map((a) => <option key={a.id} value={a.id}>{a.accountName}</option>)}
            </select>
          </div>
          <div className="lg:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Conta de Destino</label>
            <select value={trfTo} onChange={(e) => setTrfTo(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
              {data.bankAccounts.map((a) => <option key={a.id} value={a.id}>{a.accountName}</option>)}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Valor (R$)</label>
            <input type="number" min={0.01} step="0.01" required value={trfAmount || ''} onChange={(e) => setTrfAmount(Number(e.target.value) || 0)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums" />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Data</label>
            <input type="date" required value={trfDate} onChange={(e) => setTrfDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div className="sm:col-span-2 lg:col-span-10">
            <input
              type="text"
              value={trfDesc}
              onChange={(e) => setTrfDesc(e.target.value)}
              placeholder="Descrição opcional da transferência (ex.: Reforço de caixa físico)"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-2">
            <button type="submit" className="w-full px-4 py-2 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800">
              Transferir
            </button>
          </div>
        </form>
      </div>

      {/* Payment Methods Reference */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-blue-600" />
          <h2 className="text-base font-bold text-slate-900">Métodos de Pagamento Habilitados no ERP</h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Object.entries(ERP_PAYMENT_METHOD_LABELS).map(([k, label]) => (
            <div key={k} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800">
              {label}
            </div>
          ))}
        </div>
      </div>

      {accModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">Cadastrar Conta Financeira</h2>
              <button type="button" aria-label="Fechar" onClick={() => setAccModal(false)} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveAccount} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nome do Banco / Instituição</label>
                <input type="text" required value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Ex.: Bradesco, Nu, Interno" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nome da Conta</label>
                <input type="text" required value={accountName} onChange={(e) => setAccountName(e.target.value)} placeholder="Ex.: Conta Movimento PJ" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo</label>
                  <select value={accountType} onChange={(e) => setAccountType(e.target.value as FinancialAccountType)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Saldo Inicial (R$)</label>
                  <input type="number" step="0.01" value={initialBalance} onChange={(e) => setInitialBalance(Number(e.target.value) || 0)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Agência (opcional)</label>
                  <input type="text" value={agency} onChange={(e) => setAgency(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Número da Conta</label>
                  <input type="text" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Integração Bancária</label>
                <select value={integrationStatus} onChange={(e) => setIntegrationStatus(e.target.value as 'manual_only' | 'future_open_finance')} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                  <option value="manual_only">Controle manual (sem API externa)</option>
                  <option value="future_open_finance">Preparada para Open Finance futuro</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setAccModal(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg">Cancelar</button>
                <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800">Salvar Conta</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
