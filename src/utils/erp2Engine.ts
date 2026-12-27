import type { Product, Sale } from '../types/salespro';
import type { FinancialTransaction, PosSaleRecord, PurchaseOrder, StockMovement } from '../types/erp';
import type {
  AnnualDeclarationRecord,
  ChartOfAccountEntry,
  Employee,
  FiscalDocumentType,
  PayrollEntry,
} from '../types/erp2';
import { roundCurrency } from './salesEngine';

// --- Item 15: Safe Product Deletion & Duplication ---

export interface ProductLinkCheck {
  canHardDelete: boolean;
  salesCount: number;
  posSalesCount: number;
  purchaseOrdersCount: number;
  stockMovementsCount: number;
  reason?: string;
}

export function checkProductSafeDeletion(
  productId: string,
  sales: Sale[],
  posSales: PosSaleRecord[],
  purchaseOrders: PurchaseOrder[],
  stockMovements: StockMovement[],
): ProductLinkCheck {
  const salesCount = sales.filter((s) => s.productId === productId).length;
  const posSalesCount = posSales.filter((p) => p.items.some((i) => i.productId === productId)).length;
  const purchaseOrdersCount = purchaseOrders.filter((o) => o.items.some((i) => i.productId === productId)).length;
  const stockMovementsCount = stockMovements.filter((m) => m.productId === productId).length;

  const totalLinks = salesCount + posSalesCount + purchaseOrdersCount + stockMovementsCount;
  if (totalLinks > 0) {
    const parts: string[] = [];
    if (salesCount > 0) parts.push(`${salesCount} venda(s)`);
    if (posSalesCount > 0) parts.push(`${posSalesCount} cupom(ns) PDV`);
    if (purchaseOrdersCount > 0) parts.push(`${purchaseOrdersCount} ordem(ns) de compra`);
    if (stockMovementsCount > 0) parts.push(`${stockMovementsCount} movimentação(ões) de estoque`);
    return {
      canHardDelete: false,
      salesCount,
      posSalesCount,
      purchaseOrdersCount,
      stockMovementsCount,
      reason: `Exclusão definitiva bloqueada para preservar histórico: há ${parts.join(', ')} vinculadas. Use Arquivar ou Desativar.`,
    };
  }

  return {
    canHardDelete: true,
    salesCount: 0,
    posSalesCount: 0,
    purchaseOrdersCount: 0,
    stockMovementsCount: 0,
  };
}

export function buildDuplicatedProductDraft(
  source: Product,
  skuSuffix = 'COPIA',
): Omit<Product, 'id'> {
  return {
    ...source,
    name: `${source.name} (Cópia)`,
    sku: `${source.sku}-${skuSuffix}`.slice(0, 40),
    barcode: '',
    active: true,
    archived: false,
    archivedAt: undefined,
    archivedReason: undefined,
    stockQty: 0,
    costHistory: [
      {
        at: new Date().toISOString(),
        by: 'Duplicação de Catálogo',
        reason: `Duplicado de ${source.sku}`,
        purchasePrice: source.purchasePrice ?? 0,
        additionalCosts: source.additionalCosts ?? 0,
        totalCost: source.totalCost ?? source.purchasePrice ?? 0,
        unitPrice: source.unitPrice,
        grossMarginPercent: source.grossMarginPercent ?? 0,
      },
    ],
  };
}

// (Mercado Pago HMAC webhook verification lives exclusively in server/mercadoPago.ts)

// --- Item 17: Fiscal vs Commercial Receipt Classification ---

export function isOfficialFiscalDocumentType(type: FiscalDocumentType): boolean {
  return type === 'nfce' || type === 'nfe' || type === 'nfse';
}

// --- Item 19: Payroll Reference Estimator (Requires Legal/Accountant Validation) ---

export function estimateInssProgressive(grossSalary: number): number {
  const base = Math.max(0, grossSalary);
  // Reference progressive table (Brazilian CLT illustrative model — validate annually with accountant)
  const brackets = [
    { limit: 1518.0, rate: 0.075 },
    { limit: 2793.88, rate: 0.09 },
    { limit: 4190.83, rate: 0.12 },
    { limit: 8157.41, rate: 0.14 },
  ];

  let prevLimit = 0;
  let total = 0;
  for (const b of brackets) {
    if (base <= prevLimit) break;
    const slice = Math.min(base, b.limit) - prevLimit;
    total += slice * b.rate;
    prevLimit = b.limit;
  }
  return roundCurrency(total);
}

export function estimateIrrfProgressive(taxableBase: number, dependentsCount = 0): number {
  const depDeduction = Math.max(0, dependentsCount) * 189.59;
  const base = Math.max(0, taxableBase - depDeduction);

  // Reference IRRF monthly progressive brackets (validate annually with accountant)
  if (base <= 2259.2) return 0;
  if (base <= 2826.65) return roundCurrency(Math.max(0, base * 0.075 - 169.44));
  if (base <= 3751.05) return roundCurrency(Math.max(0, base * 0.15 - 381.44));
  if (base <= 4664.68) return roundCurrency(Math.max(0, base * 0.225 - 662.77));
  return roundCurrency(Math.max(0, base * 0.275 - 896.0));
}

export function calculatePayrollEntry(params: {
  employee: Employee;
  overtimeAmount?: number;
  additionsAmount?: number;
  benefitsAmount?: number;
  absencesDiscount?: number;
  advancesDiscount?: number;
  otherDiscounts?: number;
}): PayrollEntry {
  const {
    employee,
    overtimeAmount = 0,
    additionsAmount = 0,
    benefitsAmount = 0,
    absencesDiscount = 0,
    advancesDiscount = 0,
    otherDiscounts = 0,
  } = params;

  const isPj = employee.contractType === 'pj';
  const grossSalary = roundCurrency(
    Math.max(0, employee.baseSalary) + Math.max(0, overtimeAmount) + Math.max(0, additionsAmount),
  );

  const taxableBase = Math.max(0, roundCurrency(grossSalary - Math.max(0, absencesDiscount)));
  const inssEmployee = isPj ? 0 : estimateInssProgressive(taxableBase);
  const fgtsEmployer = isPj || employee.contractType === 'socio_pro_labore' || employee.contractType === 'estagio'
    ? 0
    : roundCurrency(taxableBase * 0.08);
  const irrfEmployee = isPj ? 0 : estimateIrrfProgressive(Math.max(0, taxableBase - inssEmployee), employee.dependentsCount);

  const totalDiscounts = roundCurrency(
    Math.max(0, absencesDiscount) +
      Math.max(0, advancesDiscount) +
      Math.max(0, otherDiscounts) +
      inssEmployee +
      irrfEmployee,
  );

  const netSalary = Math.max(0, roundCurrency(grossSalary - totalDiscounts + Math.max(0, benefitsAmount)));

  return {
    employeeId: employee.id,
    employeeName: employee.fullName,
    roleTitle: employee.roleTitle,
    department: employee.department,
    contractType: employee.contractType,
    baseSalary: roundCurrency(employee.baseSalary),
    overtimeAmount: roundCurrency(overtimeAmount),
    additionsAmount: roundCurrency(additionsAmount),
    benefitsAmount: roundCurrency(benefitsAmount),
    grossSalary,
    absencesDiscount: roundCurrency(absencesDiscount),
    advancesDiscount: roundCurrency(advancesDiscount),
    otherDiscounts: roundCurrency(otherDiscounts),
    inssEmployee,
    irrfEmployee,
    fgtsEmployer,
    totalDiscounts,
    netSalary,
  };
}

// --- Item 20: Accounting Cash Book & Competence ---

export function computeAccountingSummary(params: {
  transactions: FinancialTransaction[];
  chartOfAccounts: ChartOfAccountEntry[];
  monthKey?: string;
}): {
  cashInflows: number;
  cashOutflows: number;
  cashBalance: number;
  competenceRevenues: number;
  competenceExpenses: number;
  competenceResult: number;
  activeAccountsCount: number;
} {
  const { transactions, chartOfAccounts, monthKey } = params;

  let cashInflows = 0;
  let cashOutflows = 0;
  let competenceRevenues = 0;
  let competenceExpenses = 0;

  for (const tx of transactions) {
    if (tx.status === 'cancelled') continue;
    if (tx.type === 'transfer_in' || tx.type === 'transfer_out') continue;

    // Cash basis (Livro Caixa) uses settlement date
    const isSettled = tx.status === 'paid' || tx.status === 'reconciled';
    if (isSettled) {
      const cashMonth = (tx.paidAt || tx.dueDate || tx.issueDate).slice(0, 7);
      if (!monthKey || cashMonth === monthKey) {
        if (tx.type === 'income') cashInflows += tx.amount;
        if (tx.type === 'expense') cashOutflows += tx.amount;
      }
    }

    // Accrual basis (Competência) uses issue date
    const compMonth = (tx.issueDate || tx.dueDate).slice(0, 7);
    if (!monthKey || compMonth === monthKey) {
      if (tx.type === 'income') competenceRevenues += tx.amount;
      if (tx.type === 'expense') competenceExpenses += tx.amount;
    }
  }

  return {
    cashInflows: roundCurrency(cashInflows),
    cashOutflows: roundCurrency(cashOutflows),
    cashBalance: roundCurrency(cashInflows - cashOutflows),
    competenceRevenues: roundCurrency(competenceRevenues),
    competenceExpenses: roundCurrency(competenceExpenses),
    competenceResult: roundCurrency(competenceRevenues - competenceExpenses),
    activeAccountsCount: chartOfAccounts.filter((c) => c.active).length,
  };
}

// --- Item 21: Annual Declarations Builder (DASN-SIMEI / DEFIS) ---

export function computeAnnualDeclarationDraft(params: {
  companyId: string;
  year: number;
  taxRegime: 'mei' | 'simples_nacional' | 'lucro_presumido' | 'lucro_real';
  transactions: FinancialTransaction[];
  employees: Employee[];
}): Omit<AnnualDeclarationRecord, 'id' | 'updatedAt'> {
  const { companyId, year, taxRegime, transactions, employees } = params;
  const yearPrefix = `${year}-`;

  let commerceRevenue = 0;
  let servicesRevenue = 0;
  let industryRevenue = 0;
  let totalAnnualExpenses = 0;

  for (const tx of transactions) {
    if (tx.companyId !== companyId || tx.status === 'cancelled') continue;
    if (tx.type === 'transfer_in' || tx.type === 'transfer_out') continue;
    const txYear = (tx.issueDate || tx.dueDate).slice(0, 5);
    if (txYear !== yearPrefix) continue;

    if (tx.type === 'income') {
      const cat = (tx.categoryName || '').toLowerCase();
      if (cat.includes('servi') || cat.includes('implanta') || cat.includes('consult')) {
        servicesRevenue += tx.amount;
      } else if (cat.includes('indús') || cat.includes('indus') || cat.includes('fabric')) {
        industryRevenue += tx.amount;
      } else {
        commerceRevenue += tx.amount;
      }
    } else if (tx.type === 'expense') {
      totalAnnualExpenses += tx.amount;
    }
  }

  commerceRevenue = roundCurrency(commerceRevenue);
  servicesRevenue = roundCurrency(servicesRevenue);
  industryRevenue = roundCurrency(industryRevenue);
  const totalAnnualRevenue = roundCurrency(commerceRevenue + servicesRevenue + industryRevenue);
  totalAnnualExpenses = roundCurrency(totalAnnualExpenses);

  const companyEmployees = employees.filter((e) => e.companyId === companyId && e.status !== 'terminated');
  const hadEmployee = companyEmployees.length > 0;
  const declarationType = taxRegime === 'mei' ? 'dasn_simei' : 'defis';

  const pendingItems: string[] = [];
  if (taxRegime === 'mei' && totalAnnualRevenue > 81000) {
    pendingItems.push('Receita anual ultrapassa o teto de referência do MEI (R$ 81.000,00) — consulte seu contador para possível desenquadramento.');
  }
  if (taxRegime === 'mei' && companyEmployees.length > 1) {
    pendingItems.push('MEI permite no máximo 1 funcionário contratado — verifique o quadro de colaboradores com o contador.');
  }
  if (totalAnnualRevenue === 0) {
    pendingItems.push(`Nenhuma receita registrada no ano-calendário ${year}. Confirme se a declaração será transmitida zerada (sem movimento).`);
  }
  pendingItems.push('Conferência e confirmação manual obrigatória pelo responsável legal/contador antes da transmissão oficial.');

  return {
    companyId,
    year,
    declarationType,
    taxRegime,
    status: 'draft',
    commerceRevenue,
    servicesRevenue,
    industryRevenue,
    totalAnnualRevenue,
    totalAnnualExpenses,
    hadEmployee,
    employeesCount: companyEmployees.length,
    pendingItems,
  };
}
