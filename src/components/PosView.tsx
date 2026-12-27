import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Barcode,
  CheckCircle2,
  CreditCard,
  History,
  Lock,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingCart,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import { ERP_PAYMENT_METHOD_LABELS, type ErpPaymentMethod, type PosSaleItem, type PosSaleRecord, type PosSplitPayment } from '../types/erp';
import { formatBRL, formatDateTimeBR, roundCurrency } from '../utils/salesEngine';
import { computeExpectedDrawerCash, computePosDiscountAndTotal, validatePosSplitPayments } from '../utils/erpEngine';
import { CompanyDocumentFooter, CompanyLogoBox } from './CompanyBrandElements';
import { useCompanyBrand } from '../hooks/useCompanyBrand';
import {
  formatCompanyAddressLine,
  formatCompanyContactLine,
  getCompanyDisplayName,
  getCompanyTaxIdLabel,
} from '../utils/companyBrand';

const POS_METHODS: ErpPaymentMethod[] = ['pix', 'cash', 'debit_card', 'credit_card', 'store_credit', 'boleto', 'transfer'];

export const PosView: React.FC = () => {
  const {
    data,
    activeCompanyId,
    currentUser,
    currentRolePermission,
    openCashRegister,
    recordCashMovement,
    closeCashRegister,
    completePosSale,
    cancelPosSale,
  } = useSalesPro();

  const [tab, setTab] = useState<'register' | 'history'>('register');
  const [search, setSearch] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [customerName, setCustomerName] = useState('Consumidor Final');
  const [cart, setCart] = useState<PosSaleItem[]>([]);
  const [generalDiscountType, setGeneralDiscountType] = useState<'value' | 'percent'>('value');
  const [generalDiscountInput, setGeneralDiscountInput] = useState<number>(0);

  const companyAccounts = useMemo(
    () => data.bankAccounts.filter((a) => a.companyId === activeCompanyId && a.status === 'active'),
    [data.bankAccounts, activeCompanyId],
  );
  const cashAccount = companyAccounts.find((a) => a.accountType === 'physical_cash') ?? companyAccounts[0];

  const [payments, setPayments] = useState<PosSplitPayment[]>([]);
  const [newPayMethod, setNewPayMethod] = useState<ErpPaymentMethod>('pix');
  const [newPayAmount, setNewPayAmount] = useState<string>('');
  const [newPayAccountId, setNewPayAccountId] = useState<string>(companyAccounts[0]?.id ?? '');

  // Cash register modals
  const [openModal, setOpenModal] = useState(false);
  const [registerName, setRegisterName] = useState('Caixa Principal 01');
  const [openAccountId, setOpenAccountId] = useState(cashAccount?.id ?? companyAccounts[0]?.id ?? '');
  const [openingAmount, setOpeningAmount] = useState<number>(300);

  const [movementModal, setMovementModal] = useState<'supply' | 'bleed' | null>(null);
  const [movementAmount, setMovementAmount] = useState<number>(0);
  const [movementReason, setMovementReason] = useState('');

  const [closeModal, setCloseModal] = useState(false);
  const [countedAmount, setCountedAmount] = useState<string>('');
  const [closeNotes, setCloseNotes] = useState('');

  // Receipt & cancel modals
  const [receiptModal, setReceiptModal] = useState<PosSaleRecord | null>(null);
  const [cancelTarget, setCancelTarget] = useState<PosSaleRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [historySearch, setHistorySearch] = useState('');

  const companyProducts = useMemo(
    () => data.products.filter((p) => (!p.companyId || p.companyId === activeCompanyId) && p.active),
    [data.products, activeCompanyId],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return companyProducts;
    return companyProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q),
    );
  }, [companyProducts, search]);

  const activeSession = useMemo(
    () => data.cashRegisterSessions.find((s) => s.companyId === activeCompanyId && s.status === 'open') ?? null,
    [data.cashRegisterSessions, activeCompanyId],
  );

  const expectedCash = activeSession ? computeExpectedDrawerCash(activeSession) : 0;

  const companyPosSales = useMemo(
    () =>
      data.posSales
        .filter((s) => s.companyId === activeCompanyId)
        .filter((s) => {
          const q = historySearch.trim().toLowerCase();
          if (!q) return true;
          return (
            s.receiptNumber.toLowerCase().includes(q) ||
            s.customerName.toLowerCase().includes(q) ||
            s.operatorName.toLowerCase().includes(q)
          );
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.posSales, activeCompanyId, historySearch],
  );

  const recalcCartItem = (item: PosSaleItem): PosSaleItem => {
    const qty = Math.max(1, item.quantity);
    const gross = roundCurrency(qty * Math.max(0, item.unitPrice));
    const rawDisc = Math.max(0, Number.isFinite(item.discountInput) ? item.discountInput : 0);
    const discValue =
      item.discountType === 'percent'
        ? Math.min(gross, roundCurrency((gross * Math.min(100, rawDisc)) / 100))
        : Math.min(gross, roundCurrency(rawDisc));
    const lineTotal = Math.max(0, roundCurrency(gross - discValue));
    return { ...item, quantity: qty, discountValue: discValue, lineTotal };
  };

  const addProductToCart = (productId: string) => {
    const prod = companyProducts.find((p) => p.id === productId);
    if (!prod) return;
    setFeedback(null);
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === prod.id);
      if (existing) {
        return prev.map((i) => (i.productId === prod.id ? recalcCartItem({ ...i, quantity: i.quantity + 1 }) : i));
      }
      const next: PosSaleItem = recalcCartItem({
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        quantity: 1,
        unitPrice: prod.unitPrice,
        discountType: 'value',
        discountInput: 0,
        discountValue: 0,
        lineTotal: prod.unitPrice,
        unitCost: prod.totalCost ?? prod.purchasePrice ?? 0,
      });
      return [...prev, next];
    });
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = barcodeInput.trim().toLowerCase();
    if (!code) return;
    const match = companyProducts.find(
      (p) => (p.barcode ?? '').toLowerCase() === code || p.sku.toLowerCase() === code,
    );
    if (!match) {
      setFeedback({ type: 'error', text: `Nenhum produto encontrado para o código "${barcodeInput}".` });
      return;
    }
    addProductToCart(match.id);
    setBarcodeInput('');
  };

  const updateCartItem = (productId: string, patch: Partial<PosSaleItem>) => {
    setCart((prev) => prev.map((i) => (i.productId === productId ? recalcCartItem({ ...i, ...patch }) : i)));
  };

  const removeCartItem = (productId: string) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  };

  const grossSubtotal = roundCurrency(cart.reduce((acc, i) => acc + i.quantity * i.unitPrice, 0));
  const itemsDiscountTotal = roundCurrency(cart.reduce((acc, i) => acc + i.discountValue, 0));
  const discountSummary = computePosDiscountAndTotal({
    grossSubtotal,
    itemsDiscountTotal,
    generalDiscountType,
    generalDiscountInput,
  });

  const maxAllowedDiscount = currentUser?.maxDiscountPercent ?? currentRolePermission.maxDiscountPercent;
  const exceedsDiscountLimit = discountSummary.effectiveDiscountPercent > maxAllowedDiscount + 0.01;

  const splitValidation = validatePosSplitPayments(payments, discountSummary.totalAmount);

  const handleAddPayment = () => {
    const fallbackAccount = newPayAccountId || companyAccounts[0]?.id || '';
    if (!fallbackAccount) {
      setFeedback({ type: 'error', text: 'Cadastre ao menos uma conta financeira ativa.' });
      return;
    }
    const parsed = parseFloat(newPayAmount.replace(',', '.'));
    const amount = Number.isFinite(parsed) && parsed > 0 ? roundCurrency(parsed) : Math.max(0, splitValidation.difference);
    if (amount <= 0) return;
    setPayments((prev) => [...prev, { method: newPayMethod, amount, accountId: fallbackAccount }]);
    setNewPayAmount('');
    setFeedback(null);
  };

  const handleFillRemainingSinglePayment = () => {
    const accId = newPayAccountId || (newPayMethod === 'cash' ? cashAccount?.id : companyAccounts[0]?.id) || '';
    if (!accId || discountSummary.totalAmount <= 0) return;
    setPayments([{ method: newPayMethod, amount: discountSummary.totalAmount, accountId: accId }]);
    setFeedback(null);
  };

  const handleFinalizeSale = async () => {
    if (!activeSession) {
      setFeedback({ type: 'error', text: 'Abra um caixa antes de registrar vendas no PDV.' });
      return;
    }
    if (cart.length === 0) {
      setFeedback({ type: 'error', text: 'Adicione pelo menos um produto ao carrinho.' });
      return;
    }
    if (exceedsDiscountLimit) {
      setFeedback({
        type: 'error',
        text: `Desconto de ${discountSummary.effectiveDiscountPercent.toFixed(1)}% excede o limite do seu perfil (${maxAllowedDiscount}%).`,
      });
      return;
    }

    const effectivePayments =
      payments.length > 0
        ? payments
        : newPayAccountId || companyAccounts[0]?.id
          ? [{ method: newPayMethod, amount: discountSummary.totalAmount, accountId: newPayAccountId || companyAccounts[0].id }]
          : [];

    const check = validatePosSplitPayments(effectivePayments, discountSummary.totalAmount);
    if (!check.valid) {
      setFeedback({ type: 'error', text: check.error ?? 'Pagamento inválido.' });
      return;
    }

    const res = await completePosSale({
      sessionId: activeSession.id,
      customerName: customerName.trim() || 'Consumidor Final',
      items: cart,
      generalDiscountType,
      generalDiscountInput,
      payments: effectivePayments,
    });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Não foi possível concluir a venda.' });
      return;
    }

    setCart([]);
    setPayments([]);
    setGeneralDiscountInput(0);
    setCustomerName('Consumidor Final');
    setFeedback({ type: 'ok', text: `Venda ${res.receipt?.receiptNumber ?? ''} concluída com baixa de estoque e lançamento financeiro.` });
    if (res.receipt) setReceiptModal(res.receipt);
  };

  const handleOpenCash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openAccountId) return;
    await openCashRegister({ registerName: registerName.trim() || 'Caixa 01', accountId: openAccountId, openingAmount: Math.max(0, openingAmount) });
    setOpenModal(false);
    setFeedback({ type: 'ok', text: 'Caixa aberto com sucesso.' });
  };

  const handleCashMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !movementModal || movementAmount <= 0) return;
    await recordCashMovement({
      sessionId: activeSession.id,
      type: movementModal,
      amount: movementAmount,
      reason: movementReason.trim() || (movementModal === 'supply' ? 'Suprimento de troco' : 'Sangria de segurança'),
    });
    setMovementModal(null);
    setMovementAmount(0);
    setMovementReason('');
    setFeedback({ type: 'ok', text: movementModal === 'supply' ? 'Suprimento registrado.' : 'Sangria registrada.' });
  };

  const handleCloseCash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const counted = parseFloat(countedAmount.replace(',', '.'));
    await closeCashRegister({
      sessionId: activeSession.id,
      countedAmount: Number.isFinite(counted) ? Math.max(0, counted) : expectedCash,
      notes: closeNotes.trim() || undefined,
    });
    setCloseModal(false);
    setCountedAmount('');
    setCloseNotes('');
    setFeedback({ type: 'ok', text: 'Caixa fechado e conferido com sucesso.' });
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    const res = await cancelPosSale(cancelTarget.id, cancelReason.trim() || 'Cancelamento autorizado');
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Erro ao cancelar venda.' });
    } else {
      setFeedback({ type: 'ok', text: `Venda ${cancelTarget.receiptNumber} cancelada com estorno de estoque.` });
    }
    setCancelTarget(null);
    setCancelReason('');
  };

  const activeCompany = useMemo(
    () => data.companies.find((c) => c.id === activeCompanyId) ?? null,
    [data.companies, activeCompanyId],
  );
  const { logoDataUrl: companyLogoUrl, colors: companyBrandColors } = useCompanyBrand(activeCompany);
  const companyName = getCompanyDisplayName(activeCompany);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">PDV — Ponto de Venda</h1>
          <p className="text-sm text-slate-500">
            Operador: <span className="font-semibold text-slate-700">{currentUser?.displayName}</span> · Limite de desconto:{' '}
            <span className="font-mono font-semibold text-slate-700 tabular-nums">{maxAllowedDiscount}%</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setTab('register')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                tab === 'register' ? 'bg-navy-950 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShoppingCart className="w-3.5 h-3.5" /> Caixa / Venda
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                tab === 'history' ? 'bg-navy-950 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5" /> Histórico ({companyPosSales.length})
            </button>
          </div>
        </div>
      </div>

      {/* Cash Register Status Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        {activeSession ? (
          <>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <Unlock className="w-4 h-4 text-emerald-600" />
                <div>
                  <p className="text-xs font-bold text-slate-900">{activeSession.registerName} — Aberto</p>
                  <p className="text-[11px] text-slate-500">
                    Por {activeSession.operatorName} em {formatDateTimeBR(activeSession.openedAt)}
                  </p>
                </div>
              </div>
              <div className="h-8 w-px bg-slate-200 hidden sm:block" />
              <div>
                <p className="text-[11px] text-slate-500">Abertura</p>
                <p className="text-sm font-bold font-mono text-slate-900 tabular-nums">{formatBRL(activeSession.openingAmount)}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Esperado em Gaveta</p>
                <p className="text-sm font-bold font-mono text-emerald-700 tabular-nums">{formatBRL(expectedCash)}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setMovementModal('supply')}
                className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold flex items-center gap-1 hover:bg-emerald-100"
              >
                <ArrowUpRight className="w-3.5 h-3.5" /> Suprimento
              </button>
              <button
                type="button"
                onClick={() => setMovementModal('bleed')}
                className="px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold flex items-center gap-1 hover:bg-amber-100"
              >
                <ArrowDownRight className="w-3.5 h-3.5" /> Sangria
              </button>
              <button
                type="button"
                onClick={() => {
                  setCountedAmount(expectedCash.toFixed(2));
                  setCloseModal(true);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center gap-1 hover:bg-slate-800"
              >
                <Lock className="w-3.5 h-3.5" /> Fechar Caixa
              </button>
            </div>
          </>
        ) : (
          <div className="w-full flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-amber-800">
              <Lock className="w-4 h-4" />
              <span className="text-sm font-semibold">Nenhum caixa aberto para esta empresa. Abra o caixa para registrar vendas no PDV.</span>
            </div>
            <button
              type="button"
              onClick={() => setOpenModal(true)}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 flex items-center gap-1.5"
            >
              <Unlock className="w-3.5 h-3.5" /> Abrir Caixa
            </button>
          </div>
        )}
      </div>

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
          <button type="button" onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {tab === 'register' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Product Catalog + Barcode */}
          <div className="xl:col-span-5 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <form onSubmit={handleBarcodeSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <Barcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    placeholder="Código de barras ou SKU + Enter"
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3 py-2 rounded-lg bg-navy-950 text-white text-xs font-semibold hover:bg-slate-800"
                >
                  Ler
                </button>
              </form>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar produto por nome, categoria ou SKU..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>

              <div className="max-h-[480px] overflow-y-auto divide-y divide-slate-100 pr-1">
                {filteredProducts.map((p) => {
                  const stock = p.stockQty ?? 0;
                  const low = stock <= (p.minStockQty ?? 5);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addProductToCart(p.id)}
                      className="w-full py-2.5 px-2 flex items-center justify-between gap-3 text-left hover:bg-blue-50/60 rounded-lg transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">{p.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          SKU: {p.sku} · Estoque:{' '}
                          <span className={low ? 'font-bold text-amber-700' : 'text-slate-700'}>{stock}</span>
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-bold font-mono text-slate-900 tabular-nums">{formatBRL(p.unitPrice)}</p>
                        <span className="text-[10px] font-semibold text-blue-600">+ Adicionar</span>
                      </div>
                    </button>
                  );
                })}
                {filteredProducts.length === 0 && (
                  <p className="py-8 text-center text-xs text-slate-400">Nenhum produto encontrado.</p>
                )}
              </div>
            </div>
          </div>

          {/* Cart & Checkout */}
          <div className="xl:col-span-7 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4 text-blue-600" /> Carrinho ({cart.reduce((a, b) => a + b.quantity, 0)} itens)
                </h2>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Nome do cliente"
                  className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg w-56"
                />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-[11px] text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="text-left py-2 pr-2 font-semibold">Produto</th>
                      <th className="text-center py-2 px-1 font-semibold">Qtd</th>
                      <th className="text-right py-2 px-2 font-semibold">Unitário</th>
                      <th className="text-center py-2 px-2 font-semibold">Desc. Item</th>
                      <th className="text-right py-2 px-2 font-semibold">Subtotal</th>
                      <th className="py-2 w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cart.map((item) => (
                      <tr key={item.productId}>
                        <td className="py-2.5 pr-2">
                          <p className="font-semibold text-slate-900">{item.productName}</p>
                          <p className="text-[10px] text-slate-400">{item.sku}</p>
                        </td>
                        <td className="py-2.5 px-1">
                          <div className="inline-flex items-center border border-slate-200 rounded-lg">
                            <button
                              type="button"
                              onClick={() => updateCartItem(item.productId, { quantity: Math.max(1, item.quantity - 1) })}
                              className="p-1 hover:bg-slate-100 rounded-l-lg"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              value={item.quantity}
                              onChange={(e) => updateCartItem(item.productId, { quantity: Number(e.target.value) || 1 })}
                              className="w-10 text-center font-mono text-xs tabular-nums focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => updateCartItem(item.productId, { quantity: item.quantity + 1 })}
                              className="p-1 hover:bg-slate-100 rounded-r-lg"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={item.unitPrice}
                            onChange={(e) => updateCartItem(item.productId, { unitPrice: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-20 text-right font-mono tabular-nums px-1.5 py-1 border border-slate-200 rounded"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center justify-center gap-1">
                            <select
                              value={item.discountType}
                              onChange={(e) => updateCartItem(item.productId, { discountType: e.target.value as 'value' | 'percent' })}
                              className="text-[11px] border border-slate-200 rounded px-1 py-1 bg-slate-50"
                            >
                              <option value="value">R$</option>
                              <option value="percent">%</option>
                            </select>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={item.discountInput}
                              onChange={(e) => updateCartItem(item.productId, { discountInput: Math.max(0, Number(e.target.value) || 0) })}
                              className="w-16 text-right font-mono tabular-nums px-1.5 py-1 border border-slate-200 rounded"
                            />
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right font-bold font-mono text-slate-900 tabular-nums">
                          {formatBRL(item.lineTotal)}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => removeCartItem(item.productId)}
                            className="p-1 text-slate-400 hover:text-red-600"
                            title="Remover item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {cart.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-400">
                          Selecione produtos ao lado ou leia o código de barras para iniciar a venda.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Totals & General Discount */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-200">
                <div className="space-y-2">
                  <label className="text-[11px] font-semibold text-slate-600 block">Desconto Geral na Venda</label>
                  <div className="flex gap-2 min-w-0">
                    <select
                      value={generalDiscountType}
                      onChange={(e) => setGeneralDiscountType(e.target.value as 'value' | 'percent')}
                      className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-slate-50 shrink-0"
                    >
                      <option value="value">Valor (R$)</option>
                      <option value="percent">Percentual (%)</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={generalDiscountInput}
                      onChange={(e) => setGeneralDiscountInput(Math.max(0, Number(e.target.value) || 0))}
                      className="flex-1 min-w-0 w-full text-right font-mono tabular-nums text-xs border border-slate-200 rounded-lg px-3 py-1.5"
                    />
                  </div>
                  {exceedsDiscountLimit && (
                    <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-[11px] text-red-700 flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        Desconto efetivo ({discountSummary.effectiveDiscountPercent.toFixed(1)}%) acima do limite do seu perfil ({maxAllowedDiscount}%).
                      </span>
                    </div>
                  )}
                </div>

                <div className="bg-slate-50 rounded-xl p-3 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal Bruto</span>
                    <span className="font-mono tabular-nums">{formatBRL(grossSubtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Desconto Total ({discountSummary.effectiveDiscountPercent.toFixed(1)}%)</span>
                    <span className="font-mono tabular-nums text-red-600">- {formatBRL(discountSummary.totalDiscount)}</span>
                  </div>
                  <div className="flex justify-between text-base font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                    <span>Total a Pagar</span>
                    <span className="font-mono tabular-nums text-blue-700">{formatBRL(discountSummary.totalAmount)}</span>
                  </div>
                </div>
              </div>

              {/* Split Payment Builder */}
              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-slate-600" /> Pagamentos (Suporta Pagamento Dividido)
                  </h3>
                  <button
                    type="button"
                    onClick={handleFillRemainingSinglePayment}
                    className="text-[11px] font-semibold text-blue-600 hover:underline"
                  >
                    Preencher total único
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <select
                    value={newPayMethod}
                    onChange={(e) => setNewPayMethod(e.target.value as ErpPaymentMethod)}
                    className="sm:col-span-4 text-xs border border-slate-200 rounded-lg px-2.5 py-2"
                  >
                    {POS_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {ERP_PAYMENT_METHOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newPayAccountId || companyAccounts[0]?.id || ''}
                    onChange={(e) => setNewPayAccountId(e.target.value)}
                    className="sm:col-span-4 text-xs border border-slate-200 rounded-lg px-2.5 py-2"
                  >
                    {companyAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.accountName}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={newPayAmount}
                    onChange={(e) => setNewPayAmount(e.target.value)}
                    placeholder={splitValidation.difference > 0 ? splitValidation.difference.toFixed(2) : 'Valor'}
                    className="sm:col-span-2 text-xs font-mono tabular-nums text-right border border-slate-200 rounded-lg px-2.5 py-2"
                  />
                  <button
                    type="button"
                    onClick={handleAddPayment}
                    className="sm:col-span-2 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                  >
                    + Incluir
                  </button>
                </div>

                {payments.length > 0 && (
                  <div className="space-y-1.5">
                    {payments.map((p, idx) => {
                      const acc = companyAccounts.find((a) => a.id === p.accountId);
                      return (
                        <div key={idx} className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                          <span>
                            <span className="font-semibold text-slate-900">{ERP_PAYMENT_METHOD_LABELS[p.method]}</span>
                            <span className="text-slate-500 ml-2">→ {acc?.accountName ?? 'Conta'}</span>
                          </span>
                          <div className="flex items-center gap-3">
                            <span className="font-mono font-bold tabular-nums text-slate-900">{formatBRL(p.amount)}</span>
                            <button
                              type="button"
                              onClick={() => setPayments((prev) => prev.filter((_, i) => i !== idx))}
                              className="text-slate-400 hover:text-red-600"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    <div className="flex justify-between text-[11px] px-1">
                      <span className="text-slate-500">Soma informada: {formatBRL(splitValidation.paidSum)}</span>
                      <span className={Math.abs(splitValidation.difference) <= 0.01 ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>
                        {Math.abs(splitValidation.difference) <= 0.01
                          ? 'Pagamento quitado'
                          : splitValidation.difference > 0
                            ? `Restante: ${formatBRL(splitValidation.difference)}`
                            : `Excedente: ${formatBRL(Math.abs(splitValidation.difference))}`}
                      </span>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleFinalizeSale()}
                  disabled={!activeSession || cart.length === 0 || exceedsDiscountLimit}
                  className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-sm font-bold transition-colors"
                >
                  Finalizar Venda no PDV · {formatBRL(discountSummary.totalAmount)}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* POS Sales History */
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">Histórico de Vendas do PDV</h2>
            <div className="relative w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Buscar cupom, cliente ou operador..."
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="text-left py-2.5 pr-3 font-semibold">Cupom</th>
                  <th className="text-left py-2.5 px-2 font-semibold">Data</th>
                  <th className="text-left py-2.5 px-2 font-semibold">Cliente</th>
                  <th className="text-left py-2.5 px-2 font-semibold">Operador</th>
                  <th className="text-left py-2.5 px-2 font-semibold">Pagamentos</th>
                  <th className="text-right py-2.5 px-2 font-semibold">Total</th>
                  <th className="text-center py-2.5 px-2 font-semibold">Status</th>
                  <th className="text-right py-2.5 pl-2 font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {companyPosSales.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-mono font-bold text-slate-900">{s.receiptNumber}</td>
                    <td className="py-2.5 px-2 text-slate-600">{formatDateTimeBR(s.createdAt)}</td>
                    <td className="py-2.5 px-2 text-slate-900 font-medium">{s.customerName}</td>
                    <td className="py-2.5 px-2 text-slate-600">{s.operatorName}</td>
                    <td className="py-2.5 px-2 text-slate-600">
                      {s.payments.map((p) => ERP_PAYMENT_METHOD_LABELS[p.method]).join(' + ')}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-bold tabular-nums text-slate-900">{formatBRL(s.totalAmount)}</td>
                    <td className="py-2.5 px-2 text-center">
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          s.status === 'completed'
                            ? 'bg-emerald-50 text-emerald-700'
                            : s.status === 'returned'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {s.status === 'completed' ? 'Concluída' : s.status === 'returned' ? 'Devolvida' : 'Cancelada'}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setReceiptModal(s)}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                          title="Imprimir comprovante"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {s.status === 'completed' && currentRolePermission.canCancelSales && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(s)}
                            className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                            title="Cancelar venda autorizada"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {companyPosSales.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      Nenhuma venda registrada no PDV ainda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Open Cash Register Modal */}
      {openModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleOpenCash(e)} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Abrir Caixa</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Identificação do Caixa</label>
                <input
                  required
                  value={registerName}
                  onChange={(e) => setRegisterName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Conta de Caixa Físico</label>
                <select
                  required
                  value={openAccountId}
                  onChange={(e) => setOpenAccountId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  {companyAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Fundo de Troco Inicial (R$)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={openingAmount}
                  onChange={(e) => setOpeningAmount(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpenModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">
                Cancelar
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold">
                Confirmar Abertura
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Supply / Bleed Modal */}
      {movementModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleCashMovement(e)} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              {movementModal === 'supply' ? 'Suprimento de Caixa' : 'Sangria de Caixa'}
            </h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Valor (R$)</label>
                <input
                  required
                  type="number"
                  min={0.01}
                  step="0.01"
                  value={movementAmount}
                  onChange={(e) => setMovementAmount(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Motivo / Observação</label>
                <input
                  required
                  value={movementReason}
                  onChange={(e) => setMovementReason(e.target.value)}
                  placeholder={movementModal === 'supply' ? 'Reforço de troco' : 'Retirada para cofre'}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setMovementModal(null)} className="px-4 py-2 text-xs font-semibold text-slate-600">
                Cancelar
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold">
                Registrar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Close Cash Register Modal */}
      {closeModal && activeSession && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleCloseCash(e)} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Fechamento de Caixa</h3>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-600">Saldo esperado em gaveta</span>
                <span className="font-mono font-bold tabular-nums">{formatBRL(expectedCash)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Movimentos registrados</span>
                <span className="font-mono font-bold">{activeSession.movements.length}</span>
              </div>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Valor Contado na Gaveta (R$)</label>
                <input
                  required
                  type="text"
                  value={countedAmount}
                  onChange={(e) => setCountedAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Observações do Fechamento</label>
                <input
                  value={closeNotes}
                  onChange={(e) => setCloseNotes(e.target.value)}
                  placeholder="Conferência sem divergências"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCloseModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">
                Cancelar
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold">
                Encerrar Caixa
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Receipt Modal */}
      {receiptModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4">
            <div className="h-1 w-full rounded-full" style={{ backgroundColor: companyBrandColors.primary }} />
            <div className="text-center border-b border-dashed border-slate-300 pb-3 space-y-1">
              <div className="flex justify-center mb-1.5">
                <CompanyLogoBox logoDataUrl={companyLogoUrl} companyName={companyName} size="sm" placeholderLabel="Sem logo" />
              </div>
              <p className="font-bold text-sm text-slate-900">{companyName}</p>
              {activeCompany?.cnpj && activeCompany.documentSettings?.showTaxId !== false && (
                <p className="text-[10px] font-mono text-slate-500">
                  {getCompanyTaxIdLabel(activeCompany)}: {activeCompany.cnpj}
                </p>
              )}
              {activeCompany && activeCompany.documentSettings?.showAddress !== false && formatCompanyAddressLine(activeCompany) && (
                <p className="text-[10px] text-slate-500 leading-tight">{formatCompanyAddressLine(activeCompany)}</p>
              )}
              {activeCompany && (activeCompany.documentSettings?.contactLine || formatCompanyContactLine(activeCompany)) && (
                <p className="text-[10px] text-slate-500 leading-tight">
                  {activeCompany.documentSettings?.contactLine || formatCompanyContactLine(activeCompany)}
                </p>
              )}
              <p className="text-[11px] font-semibold text-slate-700 pt-1">Comprovante Não Fiscal · {receiptModal.receiptNumber}</p>
              <p className="text-[11px] text-slate-500">{formatDateTimeBR(receiptModal.createdAt)}</p>
              <p className="text-[11px] text-slate-600 mt-1">Cliente: {receiptModal.customerName}</p>
              <p className="text-[11px] text-slate-600">Operador: {receiptModal.operatorName}</p>
            </div>
            <div className="space-y-1.5 text-xs border-b border-dashed border-slate-300 pb-3">
              {receiptModal.items.map((item, i) => (
                <div key={i} className="flex justify-between gap-2">
                  <span className="text-slate-700 truncate">
                    {item.quantity}x {item.productName}
                  </span>
                  <span className="font-mono tabular-nums text-slate-900 shrink-0">{formatBRL(item.lineTotal)}</span>
                </div>
              ))}
            </div>
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-500">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatBRL(receiptModal.grossSubtotal)}</span>
              </div>
              {receiptModal.totalDiscount > 0 && (
                <div className="flex justify-between text-red-600">
                  <span>Desconto</span>
                  <span className="font-mono tabular-nums">- {formatBRL(receiptModal.totalDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm pt-1" style={{ color: companyBrandColors.primary }}>
                <span>TOTAL</span>
                <span className="font-mono tabular-nums">{formatBRL(receiptModal.totalAmount)}</span>
              </div>
              <div className="pt-2 space-y-0.5 text-[11px] text-slate-600">
                {receiptModal.payments.map((p, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span>{ERP_PAYMENT_METHOD_LABELS[p.method]}</span>
                    <span className="font-mono tabular-nums">{formatBRL(p.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
            <CompanyDocumentFooter company={activeCompany} />
            <div className="flex justify-end gap-2 pt-2 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50"
              >
                <Printer className="w-3.5 h-3.5" /> Imprimir
              </button>
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="px-4 py-2 rounded-lg text-white text-xs font-bold"
                style={{ backgroundColor: companyBrandColors.primary }}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Authorized Cancel Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleConfirmCancel(e)} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Cancelar Venda {cancelTarget.receiptNumber}</h3>
            <p className="text-xs text-slate-600">
              O cancelamento devolverá os itens ao estoque e estornará os lançamentos financeiros vinculados.
            </p>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Motivo do Cancelamento</label>
              <input
                required
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Ex: Desistência do cliente no balcão"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCancelTarget(null)} className="px-4 py-2 text-xs font-semibold text-slate-600">
                Voltar
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold">
                Confirmar Cancelamento
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
