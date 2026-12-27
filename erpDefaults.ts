import type {
  BankAccount,
  CashRegisterSession,
  DocumentRecord,
  ExpenseRecord,
  FinancialCategory,
  FinancialTransaction,
  PosSaleRecord,
  PurchaseOrder,
  SaleReturnRecord,
  StockMovement,
  Supplier,
} from '../types/erp';
import type {
  AnnualDeclarationRecord,
  ChartOfAccountEntry,
  Employee,
  FiscalDocument,
  HrEvent,
  PaymentCharge,
  PayrollRun,
  TaxObligation,
} from '../types/erp2';
import type { Company, Product, RolePermission, UserRole } from '../types/salespro';
import { getRoleDefaultPermission } from '../utils/erpEngine';
import { DEFAULT_COMPANY_ID, DEFAULT_ROLE_PERMISSIONS } from '../data/erpDemoSeed';

export interface ErpSliceState {
  companies: Company[];
  rolePermissions: RolePermission[];
  bankAccounts: BankAccount[];
  financialCategories: FinancialCategory[];
  financialTransactions: FinancialTransaction[];
  expenses: ExpenseRecord[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  stockMovements: StockMovement[];
  cashRegisterSessions: CashRegisterSession[];
  posSales: PosSaleRecord[];
  saleReturns: SaleReturnRecord[];
  documents: DocumentRecord[];
  // Phase 2 ERP collections
  paymentCharges: PaymentCharge[];
  fiscalDocuments: FiscalDocument[];
  employees: Employee[];
  hrEvents: HrEvent[];
  payrollRuns: PayrollRun[];
  chartOfAccounts: ChartOfAccountEntry[];
  taxObligations: TaxObligation[];
  annualDeclarations: AnnualDeclarationRecord[];
}

export function createEmptyErpSlice(): ErpSliceState {
  return {
    companies: [],
    rolePermissions: DEFAULT_ROLE_PERMISSIONS,
    bankAccounts: [],
    financialCategories: [],
    financialTransactions: [],
    expenses: [],
    suppliers: [],
    purchaseOrders: [],
    stockMovements: [],
    cashRegisterSessions: [],
    posSales: [],
    saleReturns: [],
    documents: [],
    paymentCharges: [],
    fiscalDocuments: [],
    employees: [],
    hrEvents: [],
    payrollRuns: [],
    chartOfAccounts: [],
    taxObligations: [],
    annualDeclarations: [],
  };
}

export function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export function resolveEffectivePermission(
  role: UserRole,
  rolePermissions: RolePermission[],
  userMaxDiscountOverride?: number,
): RolePermission {
  const found = rolePermissions.find((r) => r.role === role) ?? getRoleDefaultPermission(role);
  if (typeof userMaxDiscountOverride === 'number' && Number.isFinite(userMaxDiscountOverride)) {
    return { ...found, maxDiscountPercent: userMaxDiscountOverride };
  }
  return found;
}

export function resolveDefaultAccount(
  accounts: BankAccount[],
  companyId: string,
  preferCash = false,
): BankAccount | undefined {
  const scoped = accounts.filter((a) => a.status === 'active' && (a.companyId === companyId || !a.companyId));
  if (preferCash) {
    return scoped.find((a) => a.accountType === 'physical_cash') ?? scoped[0];
  }
  return scoped.find((a) => a.accountType !== 'physical_cash') ?? scoped[0];
}

export function ensureProductCostFields(product: Product, companyId = DEFAULT_COMPANY_ID): Product {
  const purchasePrice = product.purchasePrice ?? 0;
  const additionalCosts = product.additionalCosts ?? 0;
  const totalCost = Math.round((purchasePrice + additionalCosts) * 100) / 100;
  const grossProfitUnit = Math.round((product.unitPrice - totalCost) * 100) / 100;
  const grossMarginPercent =
    product.unitPrice > 0 ? Math.round((grossProfitUnit / product.unitPrice) * 1000) / 10 : 0;
  return {
    ...product,
    companyId: product.companyId ?? companyId,
    purchasePrice,
    additionalCosts,
    totalCost,
    grossProfitUnit,
    grossMarginPercent,
    stockQty: product.stockQty ?? 0,
    minStockQty: product.minStockQty ?? 0,
  };
}
