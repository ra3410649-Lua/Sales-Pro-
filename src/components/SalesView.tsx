import React, { useMemo, useState } from 'react';
import { Ban, Edit2, History, Plus, Printer, Trash2, Search, X } from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import type { OrderStatus, PaymentStatus, Sale } from '../types/salespro';
import {
  calculateSaleTotal,
  formatBRL,
  formatDateTimeBR,
  isSaleCommissionEligible,
  matchesCompany,
} from '../utils/salesEngine';
import { CompanyDocumentFooter, CompanyDocumentHeader } from './CompanyBrandElements';
import { resolveCompanyBrandColors } from '../utils/companyBrand';

export const SalesView: React.FC<{
  openNewSignal?: number;
}> = ({ openNewSignal }) => {
  const { data, currentUser, activeSeller, activeCompanyId, saveSale, cancelOrReturnSale, deleteSale } = useSalesPro();
  const activeCompany = useMemo(
    () => data.companies.find((c) => c.id === activeCompanyId) ?? null,
    [data.companies, activeCompanyId],
  );
  const brandColors = resolveCompanyBrandColors(activeCompany);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [historySale, setHistorySale] = useState<Sale | null>(null);
  const [printSale, setPrintSale] = useState<Sale | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Sale | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelType, setCancelType] = useState<'cancelled' | 'returned'>('cancelled');

  const isPrivileged = currentUser?.role === 'admin' || currentUser?.role === 'manager';
  const isUnlinkedSeller = currentUser?.role === 'seller' && !activeSeller;

  const companySellers = useMemo(
    () => data.sellers.filter((s) => matchesCompany(s.companyId, activeCompanyId)),
    [activeCompanyId, data.sellers],
  );
  const companyProducts = useMemo(
    () => data.products.filter((p) => matchesCompany(p.companyId, activeCompanyId) && !p.archived),
    [activeCompanyId, data.products],
  );
  const companySales = useMemo(
    () => data.sales.filter((s) => matchesCompany(s.companyId, activeCompanyId)),
    [activeCompanyId, data.sales],
  );

  const defaultSellerId = currentUser?.role === 'seller' ? activeSeller?.id ?? '' : activeSeller?.id ?? companySellers[0]?.id ?? '';
  const defaultProduct = companyProducts[0];

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [orderNumber, setOrderNumber] = useState('');
  const [sellerId, setSellerId] = useState(defaultSellerId);
  const [customerName, setCustomerName] = useState('');
  const [productId, setProductId] = useState(defaultProduct?.id ?? '');
  const [quantity, setQuantity] = useState(1);
  const [unitPrice, setUnitPrice] = useState(defaultProduct?.unitPrice ?? 0);
  const [discount, setDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('Pix');
  const [interestRate, setInterestRate] = useState(() => {
    try { return localStorage.getItem('salespro_taxa_juros') ?? ''; } catch { return ''; }
  });
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('paid');
  const [orderStatus, setOrderStatus] = useState<OrderStatus>('completed');
  const [saleDate, setSaleDate] = useState(new Date().toISOString().slice(0, 16));
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openNewSaleModal = React.useCallback(() => {
    const nextNum = `PED-${new Date().getFullYear()}-${String(Math.max(1010, ...companySales.map((x) => Number(x.orderNumber.split('-').pop()) || 0)) + 1)}`;
    const prod = companyProducts[0];
    setEditingId(undefined);
    setOrderNumber(nextNum);
    setSellerId(currentUser?.role === 'seller' ? activeSeller?.id ?? '' : activeSeller?.id ?? companySellers[0]?.id ?? '');
    setCustomerName('');
    setProductId(prod?.id ?? '');
    setQuantity(1);
    setUnitPrice(prod?.unitPrice ?? 0);
    setDiscount(0);
    setPaymentMethod('Pix');
    setPaymentStatus('paid');
    setOrderStatus('completed');
    setSaleDate(new Date().toISOString().slice(0, 16));
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  }, [activeSeller?.id, companyProducts, companySales.length, companySellers, currentUser?.role]);

  React.useEffect(() => {
    if (openNewSignal && openNewSignal > 0) {
      openNewSaleModal();
    }
  }, [openNewSignal, openNewSaleModal]);

  const openEditModal = (sale: Sale) => {
    setEditingId(sale.id);
    setOrderNumber(sale.orderNumber);
    setSellerId(sale.sellerId);
    setCustomerName(sale.customerName);
    setProductId(sale.productId);
    setQuantity(sale.quantity);
    setUnitPrice(sale.unitPrice);
    setDiscount(sale.discount);
    setPaymentMethod(sale.paymentMethod.match(/^Crédito parcelado \d+x/)?.[0] ?? sale.paymentMethod);
    const savedRate = sale.paymentMethod.match(/\(([\d.,]+)% a\.m\./)?.[1];
    if (savedRate) setInterestRate(savedRate);
    setPaymentStatus(sale.paymentStatus);
    setOrderStatus(sale.orderStatus);
    setSaleDate(sale.saleDate.slice(0, 16));
    setNotes(sale.notes ?? '');
    setFormError(null);
    setModalOpen(true);
  };

  const visibleSales = useMemo(() => {
    const base = isPrivileged
      ? companySales
      : companySales.filter((s) => activeSeller && s.sellerId === activeSeller.id);

    return base
      .filter((s) => {
        const matchesText =
          s.orderNumber.toLowerCase().includes(search.toLowerCase()) ||
          s.customerName.toLowerCase().includes(search.toLowerCase()) ||
          s.sellerName.toLowerCase().includes(search.toLowerCase()) ||
          s.productName.toLowerCase().includes(search.toLowerCase());
        const matchesStatus = statusFilter === 'all' || s.orderStatus === statusFilter;
        return matchesText && matchesStatus;
      })
      .sort((a, b) => b.saleDate.localeCompare(a.saleDate));
  }, [activeSeller, companySales, isPrivileged, search, statusFilter]);

  const previewTotal = calculateSaleTotal(quantity, unitPrice, discount);
  const previewEligible = isSaleCommissionEligible(orderStatus, paymentStatus);

  // Juros compostos (tabela Price) com a taxa mensal digitada.
  const installments = Number(paymentMethod.match(/^Crédito parcelado (\d+)x/)?.[1] ?? 0);
  const installmentValue = (n: number) => {
    const i = (Number(interestRate.replace(',', '.')) || 0) / 100;
    const value = i > 0 ? (previewTotal * i) / (1 - Math.pow(1 + i, -n)) : previewTotal / n;
    return Math.round(value * 100) / 100;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!customerName.trim() || !orderNumber.trim() || !sellerId || !productId) {
      setFormError('Preencha pedido, vendedor, cliente e produto.');
      return;
    }
    setSaving(true);
    try {
      await saveSale({
        id: editingId,
        orderNumber: orderNumber.trim(),
        sellerId,
        customerName: customerName.trim(),
        productId,
        quantity,
        unitPrice,
        discount,
        paymentMethod: installments
          ? `Crédito parcelado ${installments}x ${formatBRL(installmentValue(installments))} (${interestRate.slice(0, 5) || '0'}% a.m.)`.slice(0, 60)
          : paymentMethod,
        paymentStatus,
        orderStatus,
        saleDate,
        notes: notes.trim() || undefined,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao registrar venda.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    await cancelOrReturnSale(cancelTarget.id, cancelType, cancelReason);
    setCancelTarget(null);
    setCancelReason('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Registro e Controle de Vendas</h1>
          <p className="text-sm text-slate-500">
            Lançamento de pedidos com histórico de alterações e bloqueio automático de comissão para vendas canceladas, devolvidas ou não pagas.
          </p>
        </div>

        <button
          type="button"
          disabled={isUnlinkedSeller}
          onClick={openNewSaleModal}
          className="px-4 py-2 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors flex items-center gap-2 disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          Nova Venda
        </button>
      </div>

      {isUnlinkedSeller && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          Seu usuário ainda não está vinculado a um cadastro de vendedor ativo. Solicite ao Administrador para vincular seu perfil antes de lançar pedidos.
        </div>
      )}

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar pedido, cliente, produto ou vendedor..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
        </div>
        <select
          aria-label="Filtrar por status do pedido"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="all">Todos os status</option>
          <option value="completed">Concluído</option>
          <option value="processing">Em processamento</option>
          <option value="cancelled">Cancelado</option>
          <option value="returned">Devolvido</option>
        </select>
      </div>

      {/* Sales Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Pedido & Data</th>
                <th className="py-3 px-4">Vendedor</th>
                <th className="py-3 px-4">Cliente & Produto</th>
                <th className="py-3 px-4 text-right">Qtd / Desc.</th>
                <th className="py-3 px-4 text-right">Valor Total</th>
                <th className="py-3 px-4">Pagamento</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Comissão</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {visibleSales.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    Nenhuma venda encontrada.
                  </td>
                </tr>
              ) : (
                visibleSales.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <p className="font-mono text-xs font-semibold text-slate-900">{s.orderNumber}</p>
                      <p className="text-xs text-slate-500 tabular-nums">{formatDateTimeBR(s.saleDate)}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{s.sellerName}</p>
                      <p className="text-xs text-slate-500">{s.team}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{s.customerName}</p>
                      <p className="text-xs text-slate-500">{s.productName}</p>
                    </td>
                    <td className="py-3 px-4 text-right text-xs text-slate-600 tabular-nums">
                      <p>{s.quantity}x {formatBRL(s.unitPrice)}</p>
                      {s.discount > 0 && <p className="text-amber-700">-{formatBRL(s.discount)}</p>}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">
                      {formatBRL(s.totalAmount)}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <p className="text-slate-700">{s.paymentMethod}</p>
                      <p
                        className={`font-semibold ${
                          s.paymentStatus === 'paid'
                            ? 'text-emerald-700'
                            : s.paymentStatus === 'refunded'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {s.paymentStatus === 'paid'
                          ? 'Pago'
                          : s.paymentStatus === 'pending'
                            ? 'Pendente'
                            : s.paymentStatus === 'overdue'
                              ? 'Inadimplente'
                              : 'Estornado'}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span
                        className={
                          s.orderStatus === 'completed'
                            ? 'text-emerald-700'
                            : s.orderStatus === 'processing'
                              ? 'text-blue-700'
                              : 'text-red-700'
                        }
                      >
                        {s.orderStatus === 'completed'
                          ? 'Concluído'
                          : s.orderStatus === 'processing'
                            ? 'Em andamento'
                            : s.orderStatus === 'cancelled'
                              ? 'Cancelado'
                              : 'Devolvido'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">
                      {s.commissionEligible ? (
                        <div>
                          <p className="font-semibold text-emerald-700">{formatBRL(s.commissionAmount)}</p>
                          <p className="text-[11px] text-slate-500">{s.commissionRateApplied}%</p>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Bloqueada (R$ 0,00)</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Imprimir pedido ${s.orderNumber}`}
                          title="Visualizar / Imprimir Pedido ou Orçamento"
                          onClick={() => setPrintSale(s)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Histórico de ${s.orderNumber}`}
                          onClick={() => setHistorySale(s)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                        >
                          <History className="w-4 h-4" />
                        </button>
                        {isPrivileged && (
                          <>
                            <button
                              type="button"
                              aria-label={`Editar ${s.orderNumber}`}
                              onClick={() => openEditModal(s)}
                              className="p-1.5 text-slate-500 hover:text-blue-700 rounded-md hover:bg-blue-50"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            {currentUser?.role === 'admin' && (
                              <button
                                type="button"
                                aria-label={`Excluir ${s.orderNumber}`}
                                title="Excluir venda"
                                onClick={() => {
                                  if (window.confirm(`Excluir a venda ${s.orderNumber}? Não dá para desfazer.`)) {
                                    deleteSale(s.id).catch((err) => window.alert(err instanceof Error ? err.message : 'Erro ao excluir.'));
                                  }
                                }}
                                className="p-1.5 text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                            {s.orderStatus !== 'cancelled' && s.orderStatus !== 'returned' && (
                              <button
                                type="button"
                                aria-label={`Cancelar ${s.orderNumber}`}
                                onClick={() => setCancelTarget(s)}
                                className="p-1.5 text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50"
                              >
                                <Ban className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Sale Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full p-6 shadow-xl my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-900">
                {editingId ? `Editar Pedido ${orderNumber}` : 'Lançar Nova Venda'}
              </h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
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
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Número do Pedido</label>
                <input
                  type="text"
                  required
                  value={orderNumber}
                  onChange={(e) => setOrderNumber(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Data e Horário</label>
                <input
                  type="datetime-local"
                  required
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Vendedor Responsável</label>
                <select
                  disabled={!isPrivileged}
                  value={sellerId}
                  onChange={(e) => setSellerId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
                >
                  {(isPrivileged
                    ? companySellers
                    : companySellers.filter((s) => activeSeller && s.id === activeSeller.id)
                  ).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.team})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nome do Cliente</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Razão social ou nome completo"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Produto ou Serviço</label>
                <select
                  value={productId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setProductId(pid);
                    const p = data.products.find((item) => item.id === pid);
                    if (p) setUnitPrice(p.unitPrice);
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {(editingId && !companyProducts.some((p) => p.id === productId)
                    ? [
                        ...companyProducts,
                        ...data.products.filter(
                          (p) => p.id === productId && matchesCompany(p.companyId, activeCompanyId),
                        ),
                      ]
                    : companyProducts
                  ).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatBRL(p.unitPrice)}{p.archived ? ' (Arquivado)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Quantidade</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Valor Unit. (R$)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Desconto (R$)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={discount}
                    onChange={(e) => setDiscount(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Forma de Pagamento</label>
                <select
                  value={paymentMethod.startsWith('Crédito parcelado') ? 'Crédito parcelado' : paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value === 'Crédito parcelado' ? 'Crédito parcelado 2x' : e.target.value)
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {['Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito à vista', 'Crédito parcelado'].map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                  {!/^(Pix|Dinheiro|Cartão de débito|Cartão de crédito à vista|Crédito parcelado.*)$/.test(paymentMethod) && (
                    <option value={paymentMethod}>{paymentMethod}</option>
                  )}
                </select>
                {installments > 0 && (
                  <label className="mt-2 block text-xs font-semibold text-slate-700">
                    Taxa de juros ao mês (%)
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0"
                      value={interestRate}
                      onChange={(e) => {
                        const v = e.target.value.replace(/[^\d.,]/g, '');
                        setInterestRate(v);
                        try { localStorage.setItem('salespro_taxa_juros', v); } catch { /* sem armazenamento */ }
                      }}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                )}
                {paymentMethod.startsWith('Crédito parcelado') && (
                  <select
                    aria-label="Número de parcelas"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="mt-2 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => (
                      <option key={n} value={`Crédito parcelado ${n}x`}>
                        {n}x de {formatBRL(installmentValue(n))} (total {formatBRL(installmentValue(n) * n)})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status do Pagamento</label>
                <select
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="paid">Pago (libera comissão)</option>
                  <option value="pending">Pendente (aguardando compensação)</option>
                  <option value="overdue">Em atraso</option>
                  <option value="refunded">Estornado</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status do Pedido</label>
                <select
                  value={orderStatus}
                  onChange={(e) => setOrderStatus(e.target.value as OrderStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="completed">Concluído</option>
                  <option value="processing">Em processamento</option>
                  <option value="cancelled">Cancelado</option>
                  <option value="returned">Devolvido</option>
                </select>
              </div>

              <div className="flex flex-col justify-end">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-xs text-slate-500">Valor Total Calculado</p>
                  <p className="text-lg font-bold text-slate-900 tabular-nums">{formatBRL(previewTotal)}</p>
                  <p className={`text-[11px] font-medium ${previewEligible ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {previewEligible
                      ? 'Elegível para cálculo automático de comissão'
                      : 'Sem comissão até pagamento confirmado e pedido ativo'}
                  </p>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Observações</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end gap-3 pt-4 border-t border-slate-200">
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
                  {saving ? 'Salvando...' : 'Confirmar Pedido'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* History Modal */}
      {historySale && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                Histórico de Alterações — {historySale.orderNumber}
              </h2>
              <button
                type="button"
                aria-label="Fechar histórico"
                onClick={() => setHistorySale(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 max-h-80 overflow-y-auto">
              {historySale.history.map((h, i) => (
                <div key={i} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                  <div className="flex justify-between font-semibold text-slate-900">
                    <span>{h.action}</span>
                    <span className="font-mono text-slate-500">{formatDateTimeBR(h.at)}</span>
                  </div>
                  <p className="mt-1 text-slate-600">{h.details}</p>
                  <p className="mt-1 text-slate-500">Responsável: {h.by}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Cancel / Return Confirmation Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 shadow-xl">
            <h2 className="text-base font-bold text-slate-900">
              Cancelar ou Registrar Devolução — {cancelTarget.orderNumber}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Esta ação zera imediatamente a comissão vinculada para evitar pagamentos indevidos.
            </p>
            <form onSubmit={handleConfirmCancel} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo</label>
                <select
                  value={cancelType}
                  onChange={(e) => setCancelType(e.target.value as 'cancelled' | 'returned')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="cancelled">Venda Cancelada</option>
                  <option value="returned">Venda Devolvida / Estornada</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Motivo</label>
                <input
                  type="text"
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Ex.: Desistência do cliente antes da ativação"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                >
                  Confirmar e Zerar Comissão
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Branded Printable Order / Quote Modal */}
      {printSale && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-5 text-xs">
            <div className="flex justify-end no-print">
              <button type="button" onClick={() => setPrintSale(null)} aria-label="Fechar visualização">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            <CompanyDocumentHeader
              company={activeCompany}
              documentTitle={printSale.orderStatus === 'completed' ? 'PEDIDO COMERCIAL' : 'ORÇAMENTO / PEDIDO'}
              documentNumber={printSale.orderNumber}
              subtitle={`Emitido em ${formatDateTimeBR(printSale.saleDate)}`}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-400">Cliente</p>
                <p className="font-bold text-slate-900 text-sm">{printSale.customerName}</p>
                <p className="text-slate-600">Vendedor: {printSale.sellerName}</p>
              </div>
              <div className="sm:text-right">
                <p className="text-[10px] font-bold uppercase text-slate-400">Pagamento</p>
                <p className="font-semibold text-slate-800">{printSale.paymentMethod}</p>
                <p className="text-slate-600">
                  Status: {printSale.paymentStatus === 'paid' ? 'Pago' : printSale.paymentStatus === 'pending' ? 'Pendente' : printSale.paymentStatus === 'overdue' ? 'Inadimplente' : 'Estornado'}
                </p>
              </div>
            </div>

            <table className="w-full text-left border-collapse">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 font-semibold">Produto / Serviço</th>
                  <th className="py-2 font-semibold text-center">Qtd.</th>
                  <th className="py-2 font-semibold text-right">Unitário</th>
                  <th className="py-2 font-semibold text-right">Desconto</th>
                  <th className="py-2 font-semibold text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-3 font-medium text-slate-900">{printSale.productName}</td>
                  <td className="py-3 text-center font-mono">{printSale.quantity}</td>
                  <td className="py-3 text-right font-mono">{formatBRL(printSale.unitPrice)}</td>
                  <td className="py-3 text-right font-mono text-red-600">{printSale.discount > 0 ? `- ${formatBRL(printSale.discount)}` : '—'}</td>
                  <td className="py-3 text-right font-mono font-bold text-slate-900">{formatBRL(printSale.totalAmount)}</td>
                </tr>
              </tbody>
            </table>

            {printSale.notes && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-600">
                <strong className="text-slate-800">Observações:</strong> {printSale.notes}
              </div>
            )}

            <div className="flex items-center justify-end pt-2 border-t border-slate-200">
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase text-slate-500">Valor Total do Pedido</p>
                <p className="text-xl font-bold font-mono" style={{ color: brandColors.primary }}>
                  {formatBRL(printSale.totalAmount)}
                </p>
              </div>
            </div>

            <CompanyDocumentFooter company={activeCompany} extraNote="Comprovante comercial — não substitui documento fiscal autorizado." />

            <div className="flex justify-end gap-2 no-print pt-1">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-lg text-white font-bold flex items-center gap-1.5"
                style={{ backgroundColor: brandColors.primary }}
              >
                <Printer className="w-3.5 h-3.5" /> Imprimir Pedido
              </button>
              <button type="button" onClick={() => setPrintSale(null)} className="px-4 py-2 rounded-lg border border-slate-200 font-semibold text-slate-700">
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
