import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  PackageCheck,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import { ERP_PAYMENT_METHOD_LABELS, type ErpPaymentMethod, type PurchaseOrder, type Supplier } from '../types/erp';
import { formatBRL, formatDateBR } from '../utils/salesEngine';
import { allocatePurchaseCosts, formatTaxIdInput } from '../utils/erpEngine';

const PAYMENT_OPTIONS: ErpPaymentMethod[] = ['boleto', 'pix', 'transfer', 'credit_card', 'debit_card', 'cash'];

export const PurchasesView: React.FC = () => {
  const { data, activeCompanyId, currentRolePermission, saveSupplier, savePurchaseOrder, receivePurchaseOrder } = useSalesPro();

  const [tab, setTab] = useState<'orders' | 'suppliers'>('orders');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Supplier modal
  const [supplierModal, setSupplierModal] = useState(false);
  const [supId, setSupId] = useState<string | undefined>();
  const [supName, setSupName] = useState('');
  const [supTradeName, setSupTradeName] = useState('');
  const [supTaxId, setSupTaxId] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supTerms, setSupTerms] = useState('30 dias');

  // Purchase Order modal
  const [poModal, setPoModal] = useState(false);
  const [poNumber, setPoNumber] = useState('');
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poIssueDate, setPoIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [poFirstDueDate, setPoFirstDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [poPaymentMethod, setPoPaymentMethod] = useState<ErpPaymentMethod>('boleto');
  const [poInstallments, setPoInstallments] = useState(1);
  const [poAccountId, setPoAccountId] = useState('');
  const [poDiscount, setPoDiscount] = useState(0);
  const [poFreight, setPoFreight] = useState(0);
  const [poTaxes, setPoTaxes] = useState(0);
  const [poNotes, setPoNotes] = useState('');
  const [poItems, setPoItems] = useState<Array<{ productId: string; quantity: number; unitPurchasePrice: number }>>([]);

  const suppliers = useMemo(
    () =>
      data.suppliers
        .filter((s) => s.companyId === activeCompanyId)
        .filter((s) => {
          const q = search.trim().toLowerCase();
          if (!q) return true;
          return s.name.toLowerCase().includes(q) || s.taxId.toLowerCase().includes(q);
        }),
    [data.suppliers, activeCompanyId, search],
  );

  const orders = useMemo(
    () =>
      data.purchaseOrders
        .filter((o) => o.companyId === activeCompanyId)
        .filter((o) => {
          const q = search.trim().toLowerCase();
          if (!q) return true;
          return o.orderNumber.toLowerCase().includes(q) || o.supplierName.toLowerCase().includes(q);
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.purchaseOrders, activeCompanyId, search],
  );

  const products = useMemo(
    () => data.products.filter((p) => !p.companyId || p.companyId === activeCompanyId),
    [data.products, activeCompanyId],
  );

  const accounts = useMemo(
    () => data.bankAccounts.filter((a) => a.companyId === activeCompanyId && a.status === 'active'),
    [data.bankAccounts, activeCompanyId],
  );

  const allocatedPreview = useMemo(() => {
    const resolved = poItems
      .map((item) => {
        const prod = products.find((p) => p.id === item.productId);
        if (!prod) return null;
        return {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          quantity: item.quantity,
          unitPurchasePrice: item.unitPurchasePrice,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    return allocatePurchaseCosts({
      items: resolved,
      discountReceived: poDiscount,
      freightCost: poFreight,
      taxAndExtraCosts: poTaxes,
    });
  }, [poItems, products, poDiscount, poFreight, poTaxes]);

  const openNewSupplier = (existing?: Supplier) => {
    setSupId(existing?.id);
    setSupName(existing?.name ?? '');
    setSupTradeName(existing?.tradeName ?? '');
    setSupTaxId(existing?.taxId ?? '');
    setSupEmail(existing?.email ?? '');
    setSupPhone(existing?.phone ?? '');
    setSupAddress(existing?.address ?? '');
    setSupContact(existing?.contactName ?? '');
    setSupTerms(existing?.paymentTerms ?? '30 dias');
    setSupplierModal(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim() || !supTaxId.trim()) return;
    await saveSupplier({
      id: supId,
      name: supName.trim(),
      tradeName: supTradeName.trim() || undefined,
      taxId: supTaxId.trim(),
      email: supEmail.trim() || undefined,
      phone: supPhone.trim() || undefined,
      address: supAddress.trim() || undefined,
      contactName: supContact.trim() || undefined,
      paymentTerms: supTerms.trim() || undefined,
      status: 'active',
    });
    setSupplierModal(false);
    setFeedback({ type: 'ok', text: supId ? 'Fornecedor atualizado.' : 'Fornecedor cadastrado com sucesso.' });
  };

  const openNewPo = () => {
    const nextNum = `OC-${new Date().getFullYear()}-${String(orders.length + 101).padStart(3, '0')}`;
    setPoNumber(nextNum);
    setPoSupplierId(suppliers[0]?.id ?? data.suppliers.find((s) => s.companyId === activeCompanyId)?.id ?? '');
    setPoAccountId(accounts[0]?.id ?? '');
    setPoIssueDate(new Date().toISOString().slice(0, 10));
    setPoFirstDueDate(new Date().toISOString().slice(0, 10));
    setPoPaymentMethod('boleto');
    setPoInstallments(1);
    setPoDiscount(0);
    setPoFreight(0);
    setPoTaxes(0);
    setPoNotes('');
    setPoItems(
      products[0]
        ? [{ productId: products[0].id, quantity: 10, unitPurchasePrice: products[0].purchasePrice ?? products[0].unitPrice * 0.5 }]
        : [],
    );
    setPoModal(true);
  };

  const handleSavePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!poSupplierId || poItems.length === 0 || !poAccountId) {
      setFeedback({ type: 'error', text: 'Selecione fornecedor, conta financeira e ao menos 1 produto.' });
      return;
    }
    await savePurchaseOrder({
      orderNumber: poNumber.trim(),
      supplierId: poSupplierId,
      status: 'ordered',
      items: poItems,
      discountReceived: poDiscount,
      freightCost: poFreight,
      taxAndExtraCosts: poTaxes,
      paymentMethod: poPaymentMethod,
      installments: Math.max(1, poInstallments),
      firstDueDate: poFirstDueDate,
      accountId: poAccountId,
      issueDate: poIssueDate,
      notes: poNotes.trim() || undefined,
    });
    setPoModal(false);
    setFeedback({
      type: 'ok',
      text: `Ordem de Compra ${poNumber} salva como "Pedida". Estoque, custo e contas a pagar serão gerados somente ao confirmar o recebimento.`,
    });
  };

  const handleReceivePo = async (order: PurchaseOrder) => {
    const res = await receivePurchaseOrder(order.id);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Não foi possível confirmar recebimento.' });
      return;
    }
    setFeedback({
      type: 'ok',
      text: `Recebimento de ${order.orderNumber} confirmado! Estoque atualizado, custos rateados nos produtos e ${order.installments} parcela(s) lançada(s) em Contas a Pagar.`,
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Compras & Fornecedores</h1>
          <p className="text-sm text-slate-500">
            Estoque, histórico de custo dos produtos e contas a pagar são atualizados automaticamente apenas após a confirmação de recebimento.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 ${
                tab === 'orders' ? 'bg-navy-950 text-white' : 'text-slate-600'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" /> Ordens de Compra ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('suppliers')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 ${
                tab === 'suppliers' ? 'bg-navy-950 text-white' : 'text-slate-600'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" /> Fornecedores ({suppliers.length})
            </button>
          </div>
          {currentRolePermission.canManagePurchases && (
            <button
              type="button"
              onClick={() => (tab === 'orders' ? openNewPo() : openNewSupplier())}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> {tab === 'orders' ? 'Nova Ordem de Compra' : 'Novo Fornecedor'}
            </button>
          )}
        </div>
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
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tab === 'orders' ? 'Buscar número da OC ou fornecedor...' : 'Buscar nome ou CNPJ/CPF...'}
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>

        {tab === 'orders' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="text-left py-2.5 pr-3 font-semibold">Ordem</th>
                  <th className="text-left py-2.5 px-2 font-semibold">Fornecedor</th>
                  <th className="text-left py-2.5 px-2 font-semibold">Emissão</th>
                  <th className="text-center py-2.5 px-2 font-semibold">Itens</th>
                  <th className="text-right py-2.5 px-2 font-semibold">Frete / Extras</th>
                  <th className="text-right py-2.5 px-2 font-semibold">Total</th>
                  <th className="text-left py-2.5 px-2 font-semibold">Pagamento</th>
                  <th className="text-center py-2.5 px-2 font-semibold">Status</th>
                  <th className="text-right py-2.5 pl-2 font-semibold">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-3 font-mono font-bold text-slate-900">{o.orderNumber}</td>
                    <td className="py-3 px-2 font-medium text-slate-800">{o.supplierName}</td>
                    <td className="py-3 px-2 text-slate-600">{formatDateBR(o.issueDate)}</td>
                    <td className="py-3 px-2 text-center font-mono">{o.items.reduce((a, b) => a + b.quantity, 0)} un</td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600">
                      {formatBRL(o.freightCost + o.taxAndExtraCosts - o.discountReceived)}
                    </td>
                    <td className="py-3 px-2 text-right font-mono font-bold tabular-nums text-slate-900">{formatBRL(o.totalAmount)}</td>
                    <td className="py-3 px-2 text-slate-600">
                      {ERP_PAYMENT_METHOD_LABELS[o.paymentMethod]} ({o.installments}x)
                    </td>
                    <td className="py-3 px-2 text-center">
                      <span
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                          o.status === 'received'
                            ? 'bg-emerald-50 text-emerald-700'
                            : o.status === 'ordered'
                              ? 'bg-blue-50 text-blue-700'
                              : o.status === 'draft'
                                ? 'bg-slate-100 text-slate-700'
                                : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {o.status === 'received'
                          ? 'Recebida'
                          : o.status === 'ordered'
                            ? 'Pedida'
                            : o.status === 'draft'
                              ? 'Rascunho'
                              : 'Cancelada'}
                      </span>
                    </td>
                    <td className="py-3 pl-2 text-right">
                      {(o.status === 'ordered' || o.status === 'draft') && currentRolePermission.canManagePurchases ? (
                        <button
                          type="button"
                          onClick={() => void handleReceivePo(o)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <PackageCheck className="w-3.5 h-3.5" /> Confirmar Recebimento
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {o.receivedAt ? `Recebido em ${formatDateBR(o.receivedAt)}` : '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {orders.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-400">
                      Nenhuma ordem de compra cadastrada.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {suppliers.map((s) => (
              <div key={s.id} className="border border-slate-200 rounded-xl p-4 space-y-2 hover:border-blue-300 transition-colors">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{s.name}</p>
                    <p className="text-[11px] font-mono text-slate-500">{s.taxId}</p>
                  </div>
                  {currentRolePermission.canManagePurchases && (
                    <button
                      type="button"
                      onClick={() => openNewSupplier(s)}
                      className="text-[11px] font-semibold text-blue-600 hover:underline"
                    >
                      Editar
                    </button>
                  )}
                </div>
                <div className="text-xs text-slate-600 space-y-0.5 pt-1 border-t border-slate-100">
                  {s.contactName && <p>Contato: {s.contactName}</p>}
                  {s.email && <p>{s.email}</p>}
                  {s.phone && <p>{s.phone}</p>}
                  {s.paymentTerms && <p className="text-[11px] text-slate-500">Condição: {s.paymentTerms}</p>}
                </div>
              </div>
            ))}
            {suppliers.length === 0 && (
              <p className="col-span-full py-8 text-center text-xs text-slate-400">Nenhum fornecedor encontrado.</p>
            )}
          </div>
        )}
      </div>

      {/* Supplier Modal */}
      {supplierModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleSaveSupplier(e)} className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">{supId ? 'Editar Fornecedor' : 'Novo Fornecedor'}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700 block mb-1">Razão Social / Nome *</label>
                <input required value={supName} onChange={(e) => setSupName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Nome Fantasia</label>
                <input value={supTradeName} onChange={(e) => setSupTradeName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">CNPJ ou CPF *</label>
                <input
                  required
                  value={supTaxId}
                  onChange={(e) => setSupTaxId(formatTaxIdInput(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">E-mail</label>
                <input type="email" value={supEmail} onChange={(e) => setSupEmail(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Telefone</label>
                <input value={supPhone} onChange={(e) => setSupPhone(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Contato Comercial</label>
                <input value={supContact} onChange={(e) => setSupContact(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Prazo / Condição</label>
                <input value={supTerms} onChange={(e) => setSupTerms(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700 block mb-1">Endereço</label>
                <input value={supAddress} onChange={(e) => setSupAddress(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setSupplierModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">
                Cancelar
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold">
                Salvar Fornecedor
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Purchase Order Modal */}
      {poModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={(e) => void handleSavePo(e)} className="bg-white rounded-2xl max-w-3xl w-full p-6 space-y-4 my-8">
            <h3 className="text-base font-bold text-slate-900">Nova Ordem de Compra</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Número da OC</label>
                <input required value={poNumber} onChange={(e) => setPoNumber(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700 block mb-1">Fornecedor *</label>
                <select required value={poSupplierId} onChange={(e) => setPoSupplierId(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                  <option value="">Selecione...</option>
                  {data.suppliers
                    .filter((s) => s.companyId === activeCompanyId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.taxId})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Data de Emissão</label>
                <input type="date" required value={poIssueDate} onChange={(e) => setPoIssueDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">1º Vencimento</label>
                <input type="date" required value={poFirstDueDate} onChange={(e) => setPoFirstDueDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Conta Financeira</label>
                <select required value={poAccountId} onChange={(e) => setPoAccountId(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Items */}
            <div className="space-y-2 border-t border-slate-200 pt-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-slate-900">Itens do Pedido</p>
                <button
                  type="button"
                  onClick={() =>
                    products[0] &&
                    setPoItems((prev) => [
                      ...prev,
                      { productId: products[0].id, quantity: 1, unitPurchasePrice: products[0].purchasePrice ?? products[0].unitPrice * 0.5 },
                    ])
                  }
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  + Adicionar Produto
                </button>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {poItems.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center text-xs">
                    <select
                      value={item.productId}
                      onChange={(e) => {
                        const prod = products.find((p) => p.id === e.target.value);
                        setPoItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, productId: e.target.value, unitPurchasePrice: prod?.purchasePrice ?? row.unitPurchasePrice }
                              : row,
                          ),
                        );
                      }}
                      className="col-span-6 px-2.5 py-1.5 border border-slate-200 rounded-lg"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.sku})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={item.quantity}
                      onChange={(e) =>
                        setPoItems((prev) => prev.map((row, i) => (i === idx ? { ...row, quantity: Math.max(1, Number(e.target.value) || 1) } : row)))
                      }
                      placeholder="Qtd"
                      className="col-span-2 px-2 py-1.5 border border-slate-200 rounded-lg text-right font-mono tabular-nums"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={item.unitPurchasePrice}
                      onChange={(e) =>
                        setPoItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, unitPurchasePrice: Math.max(0, Number(e.target.value) || 0) } : row)),
                        )
                      }
                      placeholder="Custo unit."
                      className="col-span-3 px-2 py-1.5 border border-slate-200 rounded-lg text-right font-mono tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setPoItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-slate-400 hover:text-red-600 flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs border-t border-slate-200 pt-3">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Desconto (R$)</label>
                <input type="number" min={0} step="0.01" value={poDiscount} onChange={(e) => setPoDiscount(Number(e.target.value) || 0)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono tabular-nums" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Frete (R$)</label>
                <input type="number" min={0} step="0.01" value={poFreight} onChange={(e) => setPoFreight(Number(e.target.value) || 0)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono tabular-nums" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Impostos/Extras</label>
                <input type="number" min={0} step="0.01" value={poTaxes} onChange={(e) => setPoTaxes(Number(e.target.value) || 0)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono tabular-nums" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Forma Pgto</label>
                <select value={poPaymentMethod} onChange={(e) => setPoPaymentMethod(e.target.value as ErpPaymentMethod)} className="w-full px-2 py-1.5 border border-slate-200 rounded-lg">
                  {PAYMENT_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {ERP_PAYMENT_METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Parcelas</label>
                <input type="number" min={1} max={24} value={poInstallments} onChange={(e) => setPoInstallments(Math.max(1, Number(e.target.value) || 1))} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono" />
              </div>
            </div>

            {/* Cost Allocation Preview */}
            {allocatedPreview.items.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-2">
                <div className="flex justify-between font-semibold text-slate-800">
                  <span>Prévia do Rateio de Custos</span>
                  <span className="font-mono text-blue-700">Total OC: {formatBRL(allocatedPreview.totalAmount)}</span>
                </div>
                <div className="space-y-1 text-[11px] text-slate-600">
                  {allocatedPreview.items.map((row) => (
                    <div key={row.productId} className="flex justify-between">
                      <span>{row.quantity}x {row.productName}</span>
                      <span className="font-mono tabular-nums">
                        Custo unitário final: <strong className="text-slate-900">{formatBRL(row.totalUnitCost)}</strong> (rateio {formatBRL(row.allocatedExtraCost)}/un)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="text-xs">
              <label className="font-semibold text-slate-700 block mb-1">Observações</label>
              <input value={poNotes} onChange={(e) => setPoNotes(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPoModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">
                Cancelar
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold">
                Salvar Ordem de Compra
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
