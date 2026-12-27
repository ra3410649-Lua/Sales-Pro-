import type {
  BankAccount,
  CashRegisterSession,
  ErpPaymentMethod,
  ExpenseRecord,
  FinancialTransaction,
  PosSplitPayment,
  PurchaseOrder,
  PurchaseOrderItem,
  SaleReturnRecord,
} from '../types/erp';
import type { RolePermission, UserRole } from '../types/salespro';
import { roundCurrency } from './salesEngine';

export function calculateProductFinancials(
  purchasePrice: number,
  additionalCosts: number,
  salePrice: number,
): {
  totalCost: number;
  grossProfitUnit: number;
  grossMarginPercent: number;
} {
  const safePurchase = Math.max(0, Number.isFinite(purchasePrice) ? purchasePrice : 0);
  const safeExtra = Math.max(0, Number.isFinite(additionalCosts) ? additionalCosts : 0);
  const safeSale = Math.max(0, Number.isFinite(salePrice) ? salePrice : 0);

  const totalCost = roundCurrency(safePurchase + safeExtra);
  const grossProfitUnit = roundCurrency(safeSale - totalCost);
  const grossMarginPercent = safeSale > 0 ? roundCurrency((grossProfitUnit / safeSale) * 100) : 0;

  return { totalCost, grossProfitUnit, grossMarginPercent };
}

export function mapLegacyPaymentMethod(label: string): ErpPaymentMethod {
  const lower = label.toLowerCase();
  if (lower.includes('pix')) return 'pix';
  if (lower.includes('dinheiro')) return 'cash';
  if (lower.includes('débito') || lower.includes('debito')) return 'debit_card';
  if (lower.includes('crédito') || lower.includes('credito') || lower.includes('cartão') || lower.includes('cartao')) return 'credit_card';
  if (lower.includes('boleto')) return 'boleto';
  if (lower.includes('crediário') || lower.includes('crediario')) return 'store_credit';
  if (lower.includes('dividido')) return 'split';
  return 'transfer';
}

export function computeAccountBalance(
  account: Pick<BankAccount, 'id' | 'initialBalance'>,
  transactions: FinancialTransaction[],
): number {
  let balance = account.initialBalance;
  for (const tx of transactions) {
    if (tx.accountId !== account.id) continue;
    if (tx.status !== 'paid' && tx.status !== 'reconciled') continue;
    if (tx.type === 'income' || tx.type === 'transfer_in') {
      balance += tx.amount;
    } else if (tx.type === 'expense' || tx.type === 'transfer_out') {
      balance -= tx.amount;
    }
  }
  return roundCurrency(balance);
}

export function computeAllAccountBalances(
  accounts: BankAccount[],
  transactions: FinancialTransaction[],
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const acc of accounts) {
    map[acc.id] = computeAccountBalance(acc, transactions);
  }
  return map;
}

export interface FinancialSummaryMetrics {
  totalBalance: number;
  paidIncomes: number;
  paidExpenses: number;
  netCashResult: number;
  accountsReceivablePending: number;
  accountsPayablePending: number;
  overdueReceivables: number;
  overduePayables: number;
  delinquencyRatePercent: number;
  projectedBalance: number;
  fixedExpensesTotal: number;
  variableExpensesTotal: number;
  reconciledCount: number;
  unreconciledCount: number;
}

export function computeFinancialSummary(params: {
  accounts: BankAccount[];
  transactions: FinancialTransaction[];
  monthKey?: string;
  todayIso?: string;
}): FinancialSummaryMetrics {
  const { accounts, transactions, monthKey, todayIso = new Date().toISOString().slice(0, 10) } = params;
  const activeAccounts = accounts.filter((a) => a.status === 'active');
  const balances = computeAllAccountBalances(activeAccounts, transactions);
  const totalBalance = roundCurrency(Object.values(balances).reduce((acc, v) => acc + v, 0));

  const scoped = monthKey
    ? transactions.filter((t) => (t.paidAt || t.dueDate || t.issueDate).slice(0, 7) === monthKey)
    : transactions;

  let paidIncomes = 0;
  let paidExpenses = 0;
  let accountsReceivablePending = 0;
  let accountsPayablePending = 0;
  let overdueReceivables = 0;
  let overduePayables = 0;
  let fixedExpensesTotal = 0;
  let variableExpensesTotal = 0;
  let reconciledCount = 0;
  let unreconciledCount = 0;

  for (const tx of scoped) {
    if (tx.status === 'cancelled') continue;
    const isTransfer = tx.type === 'transfer_in' || tx.type === 'transfer_out';
    const isSettled = tx.status === 'paid' || tx.status === 'reconciled';
    const isOverdue = !isSettled && (tx.status === 'overdue' || tx.dueDate < todayIso);

    if (isSettled) {
      if (tx.reconciled) reconciledCount += 1;
      else unreconciledCount += 1;
    }

    if (isTransfer) continue;

    if (tx.type === 'income') {
      if (isSettled) {
        paidIncomes += tx.amount;
      } else {
        accountsReceivablePending += tx.amount;
        if (isOverdue) overdueReceivables += tx.amount;
      }
    } else if (tx.type === 'expense') {
      if (isSettled) {
        paidExpenses += tx.amount;
      } else {
        accountsPayablePending += tx.amount;
        if (isOverdue) overduePayables += tx.amount;
      }
      if (tx.expenseKind === 'fixed') fixedExpensesTotal += tx.amount;
      else variableExpensesTotal += tx.amount;
    }
  }

  const totalOpenAndPaidReceivables = paidIncomes + accountsReceivablePending;
  const delinquencyRatePercent =
    totalOpenAndPaidReceivables > 0
      ? roundCurrency((overdueReceivables / totalOpenAndPaidReceivables) * 100)
      : 0;

  const projectedBalance = roundCurrency(
    totalBalance + accountsReceivablePending - accountsPayablePending,
  );

  return {
    totalBalance,
    paidIncomes: roundCurrency(paidIncomes),
    paidExpenses: roundCurrency(paidExpenses),
    netCashResult: roundCurrency(paidIncomes - paidExpenses),
    accountsReceivablePending: roundCurrency(accountsReceivablePending),
    accountsPayablePending: roundCurrency(accountsPayablePending),
    overdueReceivables: roundCurrency(overdueReceivables),
    overduePayables: roundCurrency(overduePayables),
    delinquencyRatePercent,
    projectedBalance,
    fixedExpensesTotal: roundCurrency(fixedExpensesTotal),
    variableExpensesTotal: roundCurrency(variableExpensesTotal),
    reconciledCount,
    unreconciledCount,
  };
}

export interface CashFlowBucket {
  key: string;
  label: string;
  inflows: number;
  outflows: number;
  net: number;
  cumulativeBalance: number;
}

export function buildCashFlowSeries(params: {
  transactions: FinancialTransaction[];
  granularity: 'daily' | 'weekly' | 'monthly';
  openingBalance: number;
  includePending?: boolean;
}): CashFlowBucket[] {
  const { transactions, granularity, openingBalance, includePending = false } = params;
  const buckets = new Map<string, { label: string; inflows: number; outflows: number }>();

  for (const tx of transactions) {
    if (tx.status === 'cancelled') continue;
    if (tx.type === 'transfer_in' || tx.type === 'transfer_out') continue;
    const settled = tx.status === 'paid' || tx.status === 'reconciled';
    if (!settled && !includePending) continue;

    const rawDate = (settled && tx.paidAt ? tx.paidAt : tx.dueDate || tx.issueDate).slice(0, 10);
    if (!rawDate || rawDate.length < 10) continue;

    let key = rawDate;
    let label = rawDate;

    if (granularity === 'daily') {
      const [, m, d] = rawDate.split('-');
      label = `${d}/${m}`;
    } else if (granularity === 'weekly') {
      const dt = new Date(`${rawDate}T12:00:00`);
      const day = dt.getDay();
      const diff = day === 0 ? -6 : 1 - day;
      dt.setDate(dt.getDate() + diff);
      key = dt.toISOString().slice(0, 10);
      const [, m, d] = key.split('-');
      label = `Sem ${d}/${m}`;
    } else {
      key = rawDate.slice(0, 7);
      const [y, m] = key.split('-');
      label = `${m}/${y}`;
    }

    const curr = buckets.get(key) ?? { label, inflows: 0, outflows: 0 };
    if (tx.type === 'income') curr.inflows = roundCurrency(curr.inflows + tx.amount);
    if (tx.type === 'expense') curr.outflows = roundCurrency(curr.outflows + tx.amount);
    buckets.set(key, curr);
  }

  let running = openingBalance;
  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, val]) => {
      const net = roundCurrency(val.inflows - val.outflows);
      running = roundCurrency(running + net);
      return {
        key,
        label: val.label,
        inflows: val.inflows,
        outflows: val.outflows,
        net,
        cumulativeBalance: running,
      };
    });
}

export interface DreReport {
  grossRevenue: number;
  deductionsAndReturns: number;
  netRevenue: number;
  cogs: number; // CMV / Custos de mercadorias/compras
  grossProfit: number;
  grossMarginPercent: number;
  fixedExpenses: number;
  variableExpenses: number;
  commissionsExpense: number;
  taxesExpense: number;
  netProfit: number;
  netMarginPercent: number;
}

export function computeDreReport(params: {
  transactions: FinancialTransaction[];
  monthKey?: string;
}): DreReport {
  const { transactions, monthKey } = params;
  const scoped = transactions.filter((t) => {
    if (t.status === 'cancelled') return false;
    if (t.type === 'transfer_in' || t.type === 'transfer_out') return false;
    if (monthKey && (t.issueDate || t.dueDate).slice(0, 7) !== monthKey) return false;
    return true;
  });

  let grossRevenue = 0;
  let deductionsAndReturns = 0;
  let cogs = 0;
  let fixedExpenses = 0;
  let variableExpenses = 0;
  let commissionsExpense = 0;
  let taxesExpense = 0;

  for (const tx of scoped) {
    if (tx.type === 'income') {
      grossRevenue += tx.amount;
    } else if (tx.type === 'expense') {
      if (tx.originModule === 'return') {
        deductionsAndReturns += tx.amount;
      } else if (tx.originModule === 'purchase' || tx.categoryName.toLowerCase().includes('cmv') || tx.categoryName.toLowerCase().includes('compra')) {
        cogs += tx.amount;
      } else if (tx.originModule === 'commission' || tx.categoryName.toLowerCase().includes('comiss')) {
        commissionsExpense += tx.amount;
      } else if (tx.categoryName.toLowerCase().includes('imposto') || tx.categoryName.toLowerCase().includes('tribut')) {
        taxesExpense += tx.amount;
      } else if (tx.expenseKind === 'fixed') {
        fixedExpenses += tx.amount;
      } else {
        variableExpenses += tx.amount;
      }
    }
  }

  grossRevenue = roundCurrency(grossRevenue);
  deductionsAndReturns = roundCurrency(deductionsAndReturns);
  const netRevenue = roundCurrency(Math.max(0, grossRevenue - deductionsAndReturns));
  cogs = roundCurrency(cogs);
  const grossProfit = roundCurrency(netRevenue - cogs);
  const grossMarginPercent = netRevenue > 0 ? roundCurrency((grossProfit / netRevenue) * 100) : 0;

  fixedExpenses = roundCurrency(fixedExpenses);
  variableExpenses = roundCurrency(variableExpenses);
  commissionsExpense = roundCurrency(commissionsExpense);
  taxesExpense = roundCurrency(taxesExpense);

  const netProfit = roundCurrency(
    grossProfit - fixedExpenses - variableExpenses - commissionsExpense - taxesExpense,
  );
  const netMarginPercent = netRevenue > 0 ? roundCurrency((netProfit / netRevenue) * 100) : 0;

  return {
    grossRevenue,
    deductionsAndReturns,
    netRevenue,
    cogs,
    grossProfit,
    grossMarginPercent,
    fixedExpenses,
    variableExpenses,
    commissionsExpense,
    taxesExpense,
    netProfit,
    netMarginPercent,
  };
}

export function normalizeTaxId(raw: string): string {
  return (raw || '').replace(/\D/g, '');
}

export function normalizeTextKey(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function detectDuplicateExpense(
  candidate: {
    supplierName: string;
    supplierTaxId?: string;
    documentNumber?: string;
    issueDate: string;
    totalAmount: number;
    fileHash?: string;
  },
  existingExpenses: ExpenseRecord[],
): { duplicate: boolean; matchedExpense?: ExpenseRecord; reason?: string } {
  const candHash = candidate.fileHash?.trim();
  const candTax = normalizeTaxId(candidate.supplierTaxId ?? '');
  const candDoc = normalizeTextKey(candidate.documentNumber ?? '');
  const candVendor = normalizeTextKey(candidate.supplierName);
  const candAmount = roundCurrency(candidate.totalAmount);

  for (const exp of existingExpenses) {
    if (exp.status === 'cancelled') continue;
    if (candHash && exp.fileHash && exp.fileHash === candHash) {
      return {
        duplicate: true,
        matchedExpense: exp,
        reason: `O mesmo arquivo já foi enviado no lançamento ${exp.documentNumber || exp.supplierName}.`,
      };
    }

    const expTax = normalizeTaxId(exp.supplierTaxId ?? '');
    const expDoc = normalizeTextKey(exp.documentNumber ?? '');
    if (candTax && candDoc && expTax === candTax && expDoc === candDoc) {
      return {
        duplicate: true,
        matchedExpense: exp,
        reason: `Documento nº ${exp.documentNumber} já registrado para o CNPJ/CPF ${exp.supplierTaxId}.`,
      };
    }

    const expVendor = normalizeTextKey(exp.supplierName);
    if (
      candVendor &&
      expVendor === candVendor &&
      exp.issueDate === candidate.issueDate &&
      Math.abs(roundCurrency(exp.totalAmount) - candAmount) < 0.01 &&
      candAmount > 0
    ) {
      return {
        duplicate: true,
        matchedExpense: exp,
        reason: `Lançamento idêntico encontrado (${exp.supplierName}, ${exp.issueDate}, R$ ${candAmount.toFixed(2)}).`,
      };
    }
  }

  return { duplicate: false };
}

export function allocatePurchaseCosts(params: {
  items: Array<{ productId: string; productName: string; sku: string; quantity: number; unitPurchasePrice: number }>;
  discountReceived: number;
  freightCost: number;
  taxAndExtraCosts: number;
}): {
  items: PurchaseOrderItem[];
  subtotal: number;
  totalAmount: number;
} {
  const { items, discountReceived, freightCost, taxAndExtraCosts } = params;
  const subtotal = roundCurrency(
    items.reduce((acc, i) => acc + Math.max(0, i.quantity) * Math.max(0, i.unitPurchasePrice), 0),
  );
  const netExtraPool = roundCurrency(
    Math.max(0, freightCost) + Math.max(0, taxAndExtraCosts) - Math.max(0, discountReceived),
  );

  const allocatedItems: PurchaseOrderItem[] = items.map((item) => {
    const qty = Math.max(1, item.quantity);
    const lineSub = roundCurrency(qty * Math.max(0, item.unitPurchasePrice));
    const weight = subtotal > 0 ? lineSub / subtotal : 0;
    const allocatedLineExtra = roundCurrency(netExtraPool * weight);
    const allocatedExtraCost = roundCurrency(allocatedLineExtra / qty);
    const totalUnitCost = Math.max(0, roundCurrency(item.unitPurchasePrice + allocatedExtraCost));
    return {
      productId: item.productId,
      productName: item.productName,
      sku: item.sku,
      quantity: qty,
      unitPurchasePrice: roundCurrency(item.unitPurchasePrice),
      allocatedExtraCost,
      totalUnitCost,
      subtotal: lineSub,
    };
  });

  const totalAmount = Math.max(
    0,
    roundCurrency(subtotal + Math.max(0, freightCost) + Math.max(0, taxAndExtraCosts) - Math.max(0, discountReceived)),
  );

  return { items: allocatedItems, subtotal, totalAmount };
}

export function computeRemainingReturnableQuantity(params: {
  originId: string;
  productId: string;
  soldQuantity: number;
  existingReturns: SaleReturnRecord[];
}): number {
  const { originId, productId, soldQuantity, existingReturns } = params;
  const alreadyReturned = existingReturns
    .filter((r) => r.originId === originId && r.status !== 'cancelled')
    .flatMap((r) => r.items)
    .filter((i) => i.productId === productId)
    .reduce((acc, i) => acc + i.returnQuantity, 0);

  return Math.max(0, soldQuantity - alreadyReturned);
}

export function validateReturnItems(params: {
  originId: string;
  requestedItems: Array<{ productId: string; productName: string; soldQuantity: number; returnQuantity: number }>;
  existingReturns: SaleReturnRecord[];
}): { valid: boolean; error?: string } {
  const { originId, requestedItems, existingReturns } = params;
  const activeCount = requestedItems.filter((i) => i.returnQuantity > 0).length;
  if (activeCount === 0) {
    return { valid: false, error: 'Informe pelo menos 1 produto com quantidade maior que zero para devolução.' };
  }

  for (const item of requestedItems) {
    if (item.returnQuantity <= 0) continue;
    const remaining = computeRemainingReturnableQuantity({
      originId,
      productId: item.productId,
      soldQuantity: item.soldQuantity,
      existingReturns,
    });
    if (item.returnQuantity > remaining) {
      return {
        valid: false,
        error: `Quantidade excede o saldo disponível para devolução de "${item.productName}". Restante permitido: ${remaining}.`,
      };
    }
  }
  return { valid: true };
}

export function computePosDiscountAndTotal(params: {
  grossSubtotal: number;
  itemsDiscountTotal: number;
  generalDiscountType: 'value' | 'percent';
  generalDiscountInput: number;
}): {
  generalDiscountValue: number;
  totalDiscount: number;
  totalAmount: number;
  effectiveDiscountPercent: number;
} {
  const gross = Math.max(0, roundCurrency(params.grossSubtotal));
  const itemsDisc = Math.min(gross, Math.max(0, roundCurrency(params.itemsDiscountTotal)));
  const afterItems = Math.max(0, roundCurrency(gross - itemsDisc));

  const rawInput = Math.max(0, Number.isFinite(params.generalDiscountInput) ? params.generalDiscountInput : 0);
  const generalDiscountValue =
    params.generalDiscountType === 'percent'
      ? Math.min(afterItems, roundCurrency((afterItems * Math.min(100, rawInput)) / 100))
      : Math.min(afterItems, roundCurrency(rawInput));

  const totalDiscount = roundCurrency(itemsDisc + generalDiscountValue);
  const totalAmount = Math.max(0, roundCurrency(gross - totalDiscount));
  const effectiveDiscountPercent = gross > 0 ? roundCurrency((totalDiscount / gross) * 100) : 0;

  return { generalDiscountValue, totalDiscount, totalAmount, effectiveDiscountPercent };
}

export function validatePosSplitPayments(
  payments: PosSplitPayment[],
  expectedTotal: number,
): { valid: boolean; paidSum: number; difference: number; error?: string } {
  const paidSum = roundCurrency(payments.reduce((acc, p) => acc + Math.max(0, p.amount), 0));
  const difference = roundCurrency(expectedTotal - paidSum);
  if (payments.length === 0) {
    return { valid: false, paidSum: 0, difference, error: 'Adicione ao menos uma forma de pagamento.' };
  }
  if (Math.abs(difference) > 0.01) {
    return {
      valid: false,
      paidSum,
      difference,
      error:
        difference > 0
          ? `Faltam R$ ${difference.toFixed(2)} para completar o pagamento.`
          : `Valor informado excede o total em R$ ${Math.abs(difference).toFixed(2)}.`,
    };
  }
  return { valid: true, paidSum, difference: 0 };
}

export function computeExpectedDrawerCash(session: CashRegisterSession): number {
  let cash = session.openingAmount;
  for (const m of session.movements) {
    if (m.type === 'sale_cash' || m.type === 'supply') cash += m.amount;
    if (m.type === 'bleed' || m.type === 'refund_cash') cash -= m.amount;
  }
  return roundCurrency(cash);
}

export function getRoleDefaultPermission(role: UserRole): RolePermission {
  switch (role) {
    case 'admin':
      return {
        role: 'admin',
        maxDiscountPercent: 100,
        canApproveReturns: true,
        canCancelSales: true,
        canAccessFinance: true,
        canManagePurchases: true,
        canManageProducts: true,
        canManageSettings: true,
        canViewHrSensitive: true,
        canManagePayroll: true,
        canAccessAccounting: true,
        canManagePayments: true,
        canEmitFiscal: true,
      };
    case 'manager':
      return {
        role: 'manager',
        maxDiscountPercent: 20,
        canApproveReturns: true,
        canCancelSales: true,
        canAccessFinance: true,
        canManagePurchases: true,
        canManageProducts: true,
        canManageSettings: false,
        canViewHrSensitive: false,
        canManagePayroll: false,
        canAccessAccounting: true,
        canManagePayments: true,
        canEmitFiscal: true,
      };
    case 'operator':
      return {
        role: 'operator',
        maxDiscountPercent: 8,
        canApproveReturns: false,
        canCancelSales: false,
        canAccessFinance: false,
        canManagePurchases: false,
        canManageProducts: false,
        canManageSettings: false,
        canViewHrSensitive: false,
        canManagePayroll: false,
        canAccessAccounting: false,
        canManagePayments: false,
        canEmitFiscal: false,
      };
    case 'seller':
    default:
      return {
        role: 'seller',
        maxDiscountPercent: 10,
        canApproveReturns: false,
        canCancelSales: false,
        canAccessFinance: false,
        canManagePurchases: false,
        canManageProducts: false,
        canManageSettings: false,
        canViewHrSensitive: false,
        canManagePayroll: false,
        canAccessAccounting: false,
        canManagePayments: false,
        canEmitFiscal: false,
      };
  }
}

export function hasPurchaseBeenReceived(order: Pick<PurchaseOrder, 'status'>): boolean {
  return order.status === 'received';
}

export function formatTaxIdInput(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 14);
  if (d.length <= 11) {
    if (d.length <= 3) return d;
    if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
    if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }
  if (d.length <= 12) {
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  }
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}
