import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw, ShieldAlert, X } from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import type { SaleReturnItem } from '../types/erp';
import { formatBRL, formatDateTimeBR, roundCurrency } from '../utils/salesEngine';
import { computeRemainingReturnableQuantity } from '../utils/erpEngine';

const RESOLUTION_LABELS: Record<'refund' | 'store_credit' | 'exchange', string> = {
  refund: 'Reembolso Financeiro',
  store_credit: 'Crédito em Loja',
  exchange: 'Troca de Produto',
};

export const ReturnsView: React.FC = () => {
  const { data, activeCompanyId, currentRolePermission, createSaleReturn } = useSalesPro();

  const [originType, setOriginType] = useState<'sale' | 'pos'>('pos');
  const [selectedOriginId, setSelectedOriginId] = useState<string>('');
  const [resolution, setResolution] = useState<'refund' | 'store_credit' | 'exchange'>('refund');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [accountId, setAccountId] = useState('');
  const [qtyByProduct, setQtyByProduct] = useState<Record<string, number>>({});
  const [restockByProduct, setRestockByProduct] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const accounts = useMemo(
    () => data.bankAccounts.filter((a) => a.companyId === activeCompanyId && a.status === 'active'),
    [data.bankAccounts, activeCompanyId],
  );

  const companyReturns = useMemo(
    () =>
      data.saleReturns
        .filter((r) => r.companyId === activeCompanyId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.saleReturns, activeCompanyId],
  );

  const originCandidates = useMemo(() => {
    if (originType === 'pos') {
      return data.posSales
        .filter((p) => p.companyId === activeCompanyId && p.status !== 'cancelled')
        .map((p) => ({
          id: p.id,
          number: p.receiptNumber,
          customerName: p.customerName,
          date: p.createdAt,
          total: p.totalAmount,
          items: p.items.map((i) => ({
            productId: i.productId,
            productName: i.productName,
            soldQuantity: i.quantity,
            unitPrice: i.quantity > 0 ? roundCurrency(i.lineTotal / i.quantity) : i.unitPrice,
          })),
        }));
    }
    return data.sales
      .filter((s) => s.orderStatus !== 'cancelled')
      .map((s) => ({
        id: s.id,
        number: s.orderNumber,
        customerName: s.customerName,
        date: s.saleDate,
        total: s.totalAmount,
        items: [
          {
            productId: s.productId,
            productName: s.productName,
            soldQuantity: s.quantity,
            unitPrice: s.quantity > 0 ? roundCurrency(s.totalAmount / s.quantity) : s.unitPrice,
          },
        ],
      }));
  }, [originType, data.posSales, data.sales, activeCompanyId]);

  const selectedOrigin = originCandidates.find((c) => c.id === selectedOriginId) ?? null;

  const returnPreviewItems: SaleReturnItem[] = useMemo(() => {
    if (!selectedOrigin) return [];
    return selectedOrigin.items.map((item) => {
      const remaining = computeRemainingReturnableQuantity({
        originId: selectedOrigin.id,
        productId: item.productId,
        soldQuantity: item.soldQuantity,
        existingReturns: data.saleReturns,
      });
      const reqQty = Math.max(0, Math.min(remaining, qtyByProduct[item.productId] ?? 0));
      return {
        productId: item.productId,
        productName: item.productName,
        soldQuantity: item.soldQuantity,
        returnQuantity: reqQty,
        unitPrice: item.unitPrice,
        refundSubtotal: roundCurrency(reqQty * item.unitPrice),
        restock: restockByProduct[item.productId] ?? true,
      };
    });
  }, [selectedOrigin, qtyByProduct, restockByProduct, data.saleReturns]);

  const totalReturnValue = roundCurrency(returnPreviewItems.reduce((acc, i) => acc + i.refundSubtotal, 0));

  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrigin) {
      setFeedback({ type: 'error', text: 'Selecione uma venda ou cupom do PDV.' });
      return;
    }
    const res = await createSaleReturn({
      originType,
      originId: selectedOrigin.id,
      resolution,
      reason: reason.trim() || 'Devolução solicitada pelo cliente',
      items: returnPreviewItems,
      accountId: resolution === 'refund' ? accountId || accounts[0]?.id : undefined,
      notes: notes.trim() || undefined,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Não foi possível registrar a devolução.' });
      return;
    }
    setFeedback({
      type: 'ok',
      text: `Devolução ${res.returnRecord?.returnNumber ?? ''} registrada com sucesso! Estoque e financeiro atualizados conforme opções selecionadas.`,
    });
    setSelectedOriginId('');
    setQtyByProduct({});
    setReason('');
    setNotes('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Devoluções & Trocas</h1>
        <p className="text-sm text-slate-500">
          Validação automática de saldo disponível por item para impedir devoluções duplicadas ou acima da quantidade vendida.
        </p>
      </div>

      {!currentRolePermission.canApproveReturns && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Autorização gerencial necessária</p>
            <p>
              Seu perfil atual não possui permissão para aprovar devoluções e trocas diretamente. Solicite a um Gerente ou Administrador para concluir a operação.
            </p>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span className="flex items-center gap-2 font-medium">
            {feedback.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Return Form */}
      <form onSubmit={(e) => void handleSubmitReturn(e)} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <RotateCcw className="w-4 h-4 text-blue-600" /> Registrar Devolução ou Troca
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Origem</label>
            <select
              value={originType}
              onChange={(e) => {
                setOriginType(e.target.value as 'sale' | 'pos');
                setSelectedOriginId('');
                setQtyByProduct({});
              }}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            >
              <option value="pos">Cupom PDV</option>
              <option value="sale">Pedido Comercial</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="font-semibold text-slate-700 block mb-1">Localizar Venda / Cupom *</label>
            <select
              required
              value={selectedOriginId}
              onChange={(e) => {
                setSelectedOriginId(e.target.value);
                setQtyByProduct({});
              }}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            >
              <option value="">Selecione...</option>
              {originCandidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.number} — {c.customerName} ({formatBRL(c.total)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Resolução</label>
            <select
              value={resolution}
              onChange={(e) => setResolution(e.target.value as 'refund' | 'store_credit' | 'exchange')}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            >
              <option value="refund">Reembolso Financeiro</option>
              <option value="store_credit">Crédito em Loja</option>
              <option value="exchange">Troca</option>
            </select>
          </div>
        </div>

        {selectedOrigin && (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="text-left py-2.5 px-3 font-semibold">Produto</th>
                  <th className="text-center py-2.5 px-2 font-semibold">Qtd Vendida</th>
                  <th className="text-center py-2.5 px-2 font-semibold">Disponível p/ Devolução</th>
                  <th className="text-center py-2.5 px-2 font-semibold">Qtd Devolver</th>
                  <th className="text-center py-2.5 px-2 font-semibold">Retornar ao Estoque?</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Subtotal Estorno</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedOrigin.items.map((item) => {
                  const remaining = computeRemainingReturnableQuantity({
                    originId: selectedOrigin.id,
                    productId: item.productId,
                    soldQuantity: item.soldQuantity,
                    existingReturns: data.saleReturns,
                  });
                  const preview = returnPreviewItems.find((p) => p.productId === item.productId);
                  return (
                    <tr key={item.productId}>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{item.productName}</td>
                      <td className="py-2.5 px-2 text-center font-mono">{item.soldQuantity}</td>
                      <td className="py-2.5 px-2 text-center">
                        <span className={`font-mono font-bold ${remaining > 0 ? 'text-emerald-700' : 'text-red-600'}`}>{remaining}</span>
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <input
                          type="number"
                          min={0}
                          max={remaining}
                          disabled={remaining === 0}
                          value={qtyByProduct[item.productId] ?? 0}
                          onChange={(e) =>
                            setQtyByProduct((prev) => ({
                              ...prev,
                              [item.productId]: Math.max(0, Number(e.target.value) || 0),
                            }))
                          }
                          className="w-16 text-center font-mono px-2 py-1 border border-slate-200 rounded disabled:bg-slate-100"
                        />
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <input
                          type="checkbox"
                          checked={restockByProduct[item.productId] ?? true}
                          onChange={(e) =>
                            setRestockByProduct((prev) => ({
                              ...prev,
                              [item.productId]: e.target.checked,
                            }))
                          }
                          className="rounded border-slate-300"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-slate-900">
                        {formatBRL(preview?.refundSubtotal ?? 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Motivo da Devolução *</label>
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex: Produto com avaria, tamanho incorreto..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          {resolution === 'refund' && (
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Conta para Reembolso</label>
              <select
                value={accountId || accounts[0]?.id || ''}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.accountName}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Observações</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
          <div className="text-xs text-slate-600">
            Valor total da operação: <span className="font-mono font-bold text-base text-slate-900 ml-1 tabular-nums">{formatBRL(totalReturnValue)}</span>
          </div>
          <button
            type="submit"
            disabled={!currentRolePermission.canApproveReturns || !selectedOrigin || totalReturnValue <= 0}
            className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold"
          >
            Aprovar e Registrar Devolução
          </button>
        </div>
      </form>

      {/* History */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900">Histórico de Devoluções e Trocas</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-[11px] text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left py-2.5 pr-3 font-semibold">Nº</th>
                <th className="text-left py-2.5 px-2 font-semibold">Origem</th>
                <th className="text-left py-2.5 px-2 font-semibold">Cliente</th>
                <th className="text-left py-2.5 px-2 font-semibold">Resolução</th>
                <th className="text-left py-2.5 px-2 font-semibold">Motivo</th>
                <th className="text-left py-2.5 px-2 font-semibold">Autorizado por</th>
                <th className="text-right py-2.5 px-2 font-semibold">Valor</th>
                <th className="text-left py-2.5 pl-2 font-semibold">Data</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {companyReturns.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2.5 pr-3 font-mono font-bold text-slate-900">{r.returnNumber}</td>
                  <td className="py-2.5 px-2 text-slate-600">
                    {r.originType === 'pos' ? 'PDV' : 'Pedido'} · {r.originNumber}
                  </td>
                  <td className="py-2.5 px-2 font-medium text-slate-800">{r.customerName}</td>
                  <td className="py-2.5 px-2">
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold text-[11px]">
                      {RESOLUTION_LABELS[r.resolution]}
                    </span>
                  </td>
                  <td className="py-2.5 px-2 text-slate-600 max-w-[200px] truncate">{r.reason}</td>
                  <td className="py-2.5 px-2 text-slate-600">{r.authorizedBy}</td>
                  <td className="py-2.5 px-2 text-right font-mono font-bold tabular-nums text-slate-900">{formatBRL(r.totalAmount)}</td>
                  <td className="py-2.5 pl-2 text-slate-500">{formatDateTimeBR(r.createdAt)}</td>
                </tr>
              ))}
              {companyReturns.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Nenhuma devolução ou troca registrada.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
