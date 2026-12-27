import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  logOut,
  OperationType,
  signInWithGoogle,
  testFirestoreConnection,
} from '../lib/firebase';
import { deleteFileFromStore } from '../lib/fileStore';
import {
  buildDemoDataset,
  DEFAULT_COMMISSION_SETTINGS,
  DEFAULT_NOTIFICATION_SETTINGS,
  DEMO_COMMISSION_SETTINGS,
  DEMO_NOTIFICATION_SETTINGS,
} from '../data/demoSeed';
import {
  buildDemoErpDataset,
  DEFAULT_COMPANY_ID,
  DEFAULT_ROLE_PERMISSIONS,
  enrichProductWithErpDefaults,
} from '../data/erpDemoSeed';
import { buildDemoErp2Dataset } from '../data/erp2DemoSeed';
import type {
  ActivityLog,
  AppUser,
  Commission,
  CommissionSettings,
  Company,
  DashboardFilters,
  Goal,
  NotificationLog,
  NotificationSettings,
  Opportunity,
  Product,
  RolePermission,
  Sale,
  Seller,
  UserRole,
} from '../types/salespro';
import type {
  BankAccount,
  CashRegisterSession,
  DocumentRecord,
  ErpPaymentMethod,
  ExpenseRecord,
  FinancialCategory,
  FinancialTransaction,
  PosSaleRecord,
  PosSplitPayment,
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
  MercadoPagoConnectionStatus,
  MercadoPagoVerifiedPayment,
  PaymentCharge,
  PayrollRun,
  TaxObligation,
} from '../types/erp2';
import {
  buildNotificationPreview,
  calculateSaleCommission,
  calculateSaleTotal,
  getMonthKey,
  isSaleCommissionEligible,
  isSaleValidForRevenue,
  roundCurrency,
} from '../utils/salesEngine';
import {
  allocatePurchaseCosts,
  calculateProductFinancials,
  computeExpectedDrawerCash,
  detectDuplicateExpense,
  mapLegacyPaymentMethod,
  validatePosSplitPayments,
  validateReturnItems,
} from '../utils/erpEngine';
import {
  buildDuplicatedProductDraft,
  calculatePayrollEntry,
  checkProductSafeDeletion,
  computeAnnualDeclarationDraft,
  isOfficialFiscalDocumentType,
  type ProductLinkCheck,
} from '../utils/erp2Engine';
import {
  createEmptyErpSlice,
  resolveDefaultAccount,
  resolveEffectivePermission,
  stripUndefined,
} from './erpDefaults';

const DEMO_STORAGE_KEY = 'salespro_demo_workspace_v1';
const OWNER_ADMIN_EMAIL = 'ra3410649@gmail.com';

export async function hashPasswordClient(password: string): Promise<string> {
  const encoded = new TextEncoder().encode(`salespro_salt_v1:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface WorkspaceData {
  users: AppUser[];
  sellers: Seller[];
  products: Product[];
  goals: Goal[];
  sales: Sale[];
  commissions: Commission[];
  opportunities: Opportunity[];
  commissionSettings: CommissionSettings;
  notificationSettings: NotificationSettings;
  notificationLogs: NotificationLog[];
  activityLogs: ActivityLog[];
  // ERP Extended Modules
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
  // Phase 2 ERP Modules
  paymentCharges: PaymentCharge[];
  fiscalDocuments: FiscalDocument[];
  employees: Employee[];
  hrEvents: HrEvent[];
  payrollRuns: PayrollRun[];
  chartOfAccounts: ChartOfAccountEntry[];
  taxObligations: TaxObligation[];
  annualDeclarations: AnnualDeclarationRecord[];
}

function createInitialDemoWorkspace(): WorkspaceData {
  const seed = buildDemoDataset(new Date());
  const erpSeed = buildDemoErpDataset(new Date());
  const erp2Seed = buildDemoErp2Dataset(new Date());
  const enrichedProducts = seed.products.map((p) => enrichProductWithErpDefaults(p, DEFAULT_COMPANY_ID));

  const users: AppUser[] = [
    {
      id: 'demo_admin',
      uid: 'demo_admin',
      email: 'admin@demo.salespro.br',
      displayName: 'Administrador Geral',
      role: 'admin',
      companyId: DEFAULT_COMPANY_ID,
      status: 'active',
    },
    {
      id: 'demo_manager',
      uid: 'demo_manager',
      email: 'gerente@demo.salespro.br',
      displayName: 'Marcos Viana (Gerente)',
      role: 'manager',
      companyId: DEFAULT_COMPANY_ID,
      team: 'Enterprise',
      status: 'active',
    },
    {
      id: 'demo_operator',
      uid: 'demo_operator',
      email: 'caixa@demo.salespro.br',
      displayName: 'Beatriz Souza (Operadora PDV)',
      role: 'operator',
      companyId: DEFAULT_COMPANY_ID,
      maxDiscountPercent: 8,
      status: 'active',
    },
    ...seed.sellers.map((s) => ({
      id: s.uid || s.id,
      uid: s.uid || s.id,
      email: s.email,
      displayName: s.fullName,
      role: 'seller' as UserRole,
      companyId: DEFAULT_COMPANY_ID,
      sellerId: s.id,
      team: s.team,
      status: s.status,
    })),
  ];

  return {
    users,
    sellers: seed.sellers.map((s) => ({ ...s, companyId: DEFAULT_COMPANY_ID })),
    products: enrichedProducts,
    goals: seed.goals,
    sales: seed.sales,
    commissions: seed.commissions,
    opportunities: seed.opportunities,
    commissionSettings: DEMO_COMMISSION_SETTINGS,
    notificationSettings: DEMO_NOTIFICATION_SETTINGS,
    notificationLogs: seed.notificationLogs,
    activityLogs: seed.activityLogs,
    ...erpSeed,
    ...erp2Seed,
  };
}

function hydrateLegacyDemoWorkspace(parsed: Partial<WorkspaceData>): WorkspaceData {
  const freshErp = buildDemoErpDataset(new Date());
  const freshErp2 = buildDemoErp2Dataset(new Date());
  const users = Array.isArray(parsed.users) ? parsed.users : createInitialDemoWorkspace().users;
  const hasOperator = users.some((u) => u.role === 'operator');
  return {
    users: hasOperator
      ? users
      : [
          ...users,
          {
            id: 'demo_operator',
            uid: 'demo_operator',
            email: 'caixa@demo.salespro.br',
            displayName: 'Beatriz Souza (Operadora PDV)',
            role: 'operator',
            companyId: DEFAULT_COMPANY_ID,
            maxDiscountPercent: 8,
            status: 'active',
          },
        ],
    sellers: Array.isArray(parsed.sellers) ? parsed.sellers : [],
    products: Array.isArray(parsed.products)
      ? parsed.products.map((p) => enrichProductWithErpDefaults(p, DEFAULT_COMPANY_ID))
      : [],
    goals: Array.isArray(parsed.goals) ? parsed.goals : [],
    sales: Array.isArray(parsed.sales) ? parsed.sales : [],
    commissions: Array.isArray(parsed.commissions) ? parsed.commissions : [],
    opportunities: Array.isArray(parsed.opportunities) ? parsed.opportunities : [],
    commissionSettings: parsed.commissionSettings ?? DEMO_COMMISSION_SETTINGS,
    notificationSettings: parsed.notificationSettings ?? DEMO_NOTIFICATION_SETTINGS,
    notificationLogs: Array.isArray(parsed.notificationLogs) ? parsed.notificationLogs : [],
    activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [],
    companies: Array.isArray(parsed.companies) && parsed.companies.length > 0 ? parsed.companies : freshErp.companies,
    rolePermissions:
      Array.isArray(parsed.rolePermissions) && parsed.rolePermissions.length > 0
        ? parsed.rolePermissions
        : DEFAULT_ROLE_PERMISSIONS,
    bankAccounts: Array.isArray(parsed.bankAccounts) ? parsed.bankAccounts : freshErp.bankAccounts,
    financialCategories:
      Array.isArray(parsed.financialCategories) && parsed.financialCategories.length > 0
        ? parsed.financialCategories
        : freshErp.financialCategories,
    financialTransactions: Array.isArray(parsed.financialTransactions)
      ? parsed.financialTransactions
      : freshErp.financialTransactions,
    expenses: Array.isArray(parsed.expenses) ? parsed.expenses : freshErp.expenses,
    suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : freshErp.suppliers,
    purchaseOrders: Array.isArray(parsed.purchaseOrders) ? parsed.purchaseOrders : freshErp.purchaseOrders,
    stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : freshErp.stockMovements,
    cashRegisterSessions: Array.isArray(parsed.cashRegisterSessions)
      ? parsed.cashRegisterSessions
      : freshErp.cashRegisterSessions,
    posSales: Array.isArray(parsed.posSales) ? parsed.posSales : freshErp.posSales,
    saleReturns: Array.isArray(parsed.saleReturns) ? parsed.saleReturns : freshErp.saleReturns,
    documents: Array.isArray(parsed.documents) ? parsed.documents : freshErp.documents,
    paymentCharges: Array.isArray(parsed.paymentCharges) ? parsed.paymentCharges : freshErp2.paymentCharges,
    fiscalDocuments: Array.isArray(parsed.fiscalDocuments) ? parsed.fiscalDocuments : freshErp2.fiscalDocuments,
    employees: Array.isArray(parsed.employees) ? parsed.employees : freshErp2.employees,
    hrEvents: Array.isArray(parsed.hrEvents) ? parsed.hrEvents : freshErp2.hrEvents,
    payrollRuns: Array.isArray(parsed.payrollRuns) ? parsed.payrollRuns : freshErp2.payrollRuns,
    chartOfAccounts:
      Array.isArray(parsed.chartOfAccounts) && parsed.chartOfAccounts.length > 0
        ? parsed.chartOfAccounts
        : freshErp2.chartOfAccounts,
    taxObligations: Array.isArray(parsed.taxObligations) ? parsed.taxObligations : freshErp2.taxObligations,
    annualDeclarations: Array.isArray(parsed.annualDeclarations)
      ? parsed.annualDeclarations
      : freshErp2.annualDeclarations,
  };
}

function loadDemoWorkspace(): WorkspaceData {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkspaceData>;
      if (Array.isArray(parsed.sellers) && Array.isArray(parsed.sales)) {
        return hydrateLegacyDemoWorkspace(parsed);
      }
    }
  } catch {
    // fallback to clean seed
  }
  return createInitialDemoWorkspace();
}

interface SalesProContextValue {
  authReady: boolean;
  authMode: 'none' | 'firebase' | 'demo';
  firebaseUser: FirebaseUser | null;
  currentUser: AppUser | null;
  isPlatformAdmin: boolean;
  needsCompanyOnboarding: boolean;
  activeCompanyId: string;
  setActiveCompanyId: (companyId: string) => void;
  currentRolePermission: RolePermission;
  activeSeller: Seller | null;
  loadingData: boolean;
  firestoreError: string | null;
  filters: DashboardFilters;
  setFilters: React.Dispatch<React.SetStateAction<DashboardFilters>>;
  data: WorkspaceData;
  hasDemoRecords: boolean;
  loginWithGoogle: () => Promise<void>;
  enterDemoMode: (role: UserRole, sellerId?: string) => void;
  loginWithSellerCredentials: (username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  registerTenantCompany: (company: Omit<Company, 'id' | 'ownerUid'>) => Promise<string>;
  syncMpIntegrationMeta: (companyId: string, status: MercadoPagoConnectionStatus) => Promise<void>;
  reconcileServerVerifiedPayments: (companyId: string, payments: MercadoPagoVerifiedPayment[]) => Promise<number>;
  seedFirestoreWithDemoData: () => Promise<void>;
  resetDemoWorkspace: () => void;
  restoreFromBackup: (backup: Partial<WorkspaceData>) => Promise<void>;
  // Existing commercial actions
  saveSeller: (seller: Omit<Seller, 'id'> & { id?: string }, rawPassword?: string) => Promise<void>;
  deleteSeller: (sellerId: string) => Promise<void>;
  saveProduct: (product: Omit<Product, 'id'> & { id?: string }, historyReason?: string) => Promise<void>;
  saveGoal: (goal: Omit<Goal, 'id'> & { id?: string }) => Promise<void>;
  deleteGoal: (goalId: string) => Promise<void>;
  saveSale: (input: {
    id?: string;
    orderNumber: string;
    sellerId: string;
    customerName: string;
    productId: string;
    quantity: number;
    unitPrice: number;
    discount: number;
    paymentMethod: string;
    paymentStatus: Sale['paymentStatus'];
    orderStatus: Sale['orderStatus'];
    saleDate: string;
    notes?: string;
  }) => Promise<void>;
  cancelOrReturnSale: (saleId: string, newStatus: 'cancelled' | 'returned', reason: string) => Promise<void>;
  approveCommission: (commissionId: string) => Promise<void>;
  payCommission: (commissionId: string, paymentReference: string, paidAt: string) => Promise<void>;
  saveCommissionSettings: (settings: CommissionSettings, recalculatePending: boolean) => Promise<void>;
  saveNotificationSettings: (settings: NotificationSettings) => Promise<void>;
  triggerNotification: (channel: 'email' | 'whatsapp', eventType: string, recipient: string, seller?: Seller) => Promise<void>;
  deleteNotificationLog: (logId: string) => Promise<void>;
  saveOpportunity: (opp: Omit<Opportunity, 'id'> & { id?: string }) => Promise<void>;
  updateUserRole: (
    userId: string,
    role: UserRole,
    status: 'active' | 'inactive',
    sellerId?: string,
    maxDiscountPercent?: number,
  ) => Promise<void>;
  // ERP actions
  saveCompany: (company: Omit<Company, 'id'> & { id?: string }) => Promise<void>;
  toggleCompanyStatus: (companyId: string) => Promise<void>;
  saveRolePermission: (permission: RolePermission) => Promise<void>;
  saveBankAccount: (account: Omit<BankAccount, 'id' | 'companyId' | 'createdAt'> & { id?: string }) => Promise<void>;
  saveFinancialCategory: (cat: Omit<FinancialCategory, 'id' | 'companyId'> & { id?: string }) => Promise<void>;
  saveFinancialTransaction: (tx: Omit<FinancialTransaction, 'id' | 'companyId' | 'createdBy' | 'createdAt' | 'reconciled'> & { id?: string; reconciled?: boolean }) => Promise<void>;
  settleTransaction: (transactionId: string, paidAt: string, accountId?: string) => Promise<void>;
  toggleReconcileTransaction: (transactionId: string) => Promise<void>;
  transferBetweenAccounts: (params: {
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    date: string;
    description: string;
  }) => Promise<void>;
  saveExpense: (
    exp: Omit<ExpenseRecord, 'id' | 'companyId' | 'createdBy' | 'createdAt' | 'linkedTransactionId'> & { id?: string },
    allowDuplicate?: boolean,
  ) => Promise<{ ok: boolean; error?: string; duplicateReason?: string }>;
  saveSupplier: (supplier: Omit<Supplier, 'id' | 'companyId' | 'createdAt'> & { id?: string }) => Promise<void>;
  savePurchaseOrder: (params: {
    id?: string;
    orderNumber: string;
    supplierId: string;
    status: 'draft' | 'ordered';
    items: Array<{ productId: string; quantity: number; unitPurchasePrice: number }>;
    discountReceived: number;
    freightCost: number;
    taxAndExtraCosts: number;
    paymentMethod: ErpPaymentMethod;
    installments: number;
    firstDueDate: string;
    accountId: string;
    issueDate: string;
    notes?: string;
  }) => Promise<void>;
  receivePurchaseOrder: (purchaseId: string) => Promise<{ ok: boolean; error?: string }>;
  openCashRegister: (params: { registerName: string; accountId: string; openingAmount: number }) => Promise<void>;
  recordCashMovement: (params: { sessionId: string; type: 'supply' | 'bleed'; amount: number; reason: string }) => Promise<void>;
  closeCashRegister: (params: { sessionId: string; countedAmount: number; notes?: string }) => Promise<void>;
  completePosSale: (params: {
    sessionId: string;
    customerName: string;
    items: PosSaleRecord['items'];
    generalDiscountType: 'value' | 'percent';
    generalDiscountInput: number;
    payments: PosSplitPayment[];
  }) => Promise<{ ok: boolean; error?: string; receipt?: PosSaleRecord }>;
  cancelPosSale: (posSaleId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  createSaleReturn: (params: {
    originType: 'sale' | 'pos';
    originId: string;
    resolution: 'refund' | 'store_credit' | 'exchange';
    reason: string;
    items: SaleReturnRecord['items'];
    accountId?: string;
    notes?: string;
  }) => Promise<{ ok: boolean; error?: string; returnRecord?: SaleReturnRecord }>;
  saveDocumentRecord: (docInput: Omit<DocumentRecord, 'id' | 'companyId' | 'uploadedBy' | 'createdAt'> & { id?: string }) => Promise<DocumentRecord>;
  deleteDocumentRecord: (docId: string) => Promise<void>;
  // Phase 2 ERP actions
  checkProductDeletionLinks: (productId: string) => ProductLinkCheck;
  deleteProductSafely: (productId: string) => Promise<{ ok: boolean; error?: string; links: ProductLinkCheck }>;
  archiveProduct: (productId: string, reason: string) => Promise<void>;
  restoreArchivedProduct: (productId: string) => Promise<void>;
  toggleProductActive: (productId: string) => Promise<void>;
  duplicateProduct: (productId: string) => Promise<Product | null>;
  savePaymentCharge: (charge: Omit<PaymentCharge, 'id' | 'companyId' | 'createdBy' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<PaymentCharge>;
  confirmServerVerifiedCharge: (params: {
    chargeId: string;
    serverStatus: PaymentCharge['status'];
    feeAmount: number;
    netAmount: number;
    verifiedByServer: boolean;
    accountId?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  saveFiscalDocument: (docInput: Omit<FiscalDocument, 'id' | 'companyId' | 'createdBy' | 'createdAt' | 'isOfficialFiscal'> & { id?: string }) => Promise<FiscalDocument>;
  saveEmployee: (empInput: Omit<Employee, 'id' | 'companyId' | 'createdAt' | 'history'> & { id?: string }, historyNote?: string) => Promise<Employee>;
  saveHrEvent: (eventInput: Omit<HrEvent, 'id' | 'companyId' | 'createdBy' | 'createdAt'> & { id?: string }) => Promise<HrEvent>;
  generatePayrollRun: (referenceMonth: string) => Promise<PayrollRun>;
  updatePayrollRunStatus: (runId: string, status: PayrollRun['status'], disclaimerAccepted?: boolean, accountId?: string) => Promise<{ ok: boolean; error?: string }>;
  saveChartOfAccount: (entry: Omit<ChartOfAccountEntry, 'id' | 'companyId'> & { id?: string }) => Promise<ChartOfAccountEntry>;
  saveTaxObligation: (ob: Omit<TaxObligation, 'id' | 'companyId' | 'createdAt'> & { id?: string }) => Promise<TaxObligation>;
  generateOrSaveAnnualDeclaration: (params: {
    year: number;
    taxRegime: AnnualDeclarationRecord['taxRegime'];
    status?: AnnualDeclarationRecord['status'];
    notes?: string;
    accountantName?: string;
  }) => Promise<AnnualDeclarationRecord>;
}

const SalesProContext = createContext<SalesProContextValue | null>(null);

export function useSalesPro(): SalesProContextValue {
  const ctx = useContext(SalesProContext);
  if (!ctx) throw new Error('useSalesPro deve ser utilizado dentro de SalesProProvider');
  return ctx;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export const SalesProProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<'none' | 'firebase' | 'demo'>('none');
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [needsCompanyOnboarding, setNeedsCompanyOnboarding] = useState(false);
  const [activeCompanyId, setActiveCompanyId] = useState<string>(DEFAULT_COMPANY_ID);
  const [loadingData, setLoadingData] = useState(false);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);

  const [data, setData] = useState<WorkspaceData>(() => loadDemoWorkspace());

  const [filters, setFilters] = useState<DashboardFilters>(() => ({
    period: 'month',
    sellerId: 'all',
    team: 'all',
    productId: 'all',
    monthKey: new Date().toISOString().slice(0, 7),
  }));

  // Persist demo workspace locally whenever in demo mode
  useEffect(() => {
    if (authMode === 'demo') {
      try {
        localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(data));
      } catch {
        // ignore storage quota
      }
    }
  }, [data, authMode]);

  const loadFirebaseWorkspace = useCallback(async (fbUser: FirebaseUser) => {
    setLoadingData(true);
    setFirestoreError(null);
    try {
      await testFirestoreConnection();

      const userRef = doc(db, 'users', fbUser.uid);
      const userSnap = await getDoc(userRef);
      const isBootstrapOwner =
        fbUser.email?.toLowerCase() === OWNER_ADMIN_EMAIL && fbUser.emailVerified;

      let platformAdminFlag = isBootstrapOwner;
      if (!platformAdminFlag && fbUser.emailVerified) {
        try {
          const adminMarker = await getDoc(doc(db, 'admins', fbUser.uid));
          if (adminMarker.exists()) platformAdminFlag = true;
        } catch {
          // non-platform-admin users are denied /admins read by rules
        }
      }
      setIsPlatformAdmin(platformAdminFlag);

      let resolvedUser: AppUser;
      let requireOnboarding = false;
      if (!userSnap.exists()) {
        const initialRole: UserRole = platformAdminFlag ? 'admin' : 'seller';
        const initialCompanyId = platformAdminFlag ? DEFAULT_COMPANY_ID : 'comp_pending';
        const newUserDoc = {
          uid: fbUser.uid,
          email: fbUser.email ?? '',
          displayName: fbUser.displayName ?? fbUser.email ?? 'Usuário SalesPro',
          role: initialRole,
          companyId: initialCompanyId,
          status: 'active' as const,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(userRef, newUserDoc);
        resolvedUser = {
          id: fbUser.uid,
          uid: fbUser.uid,
          email: newUserDoc.email,
          displayName: newUserDoc.displayName,
          role: initialRole,
          companyId: initialCompanyId,
          status: 'active',
        };
        if (!platformAdminFlag) requireOnboarding = true;
      } else {
        const uData = userSnap.data();
        const storedCompanyId = typeof uData.companyId === 'string' ? uData.companyId : '';
        if (!platformAdminFlag && (!storedCompanyId || storedCompanyId === 'comp_pending')) {
          requireOnboarding = true;
        }
        resolvedUser = {
          id: userSnap.id,
          uid: uData.uid,
          email: uData.email,
          displayName: uData.displayName,
          role: platformAdminFlag ? 'admin' : (uData.role as UserRole),
          companyId: storedCompanyId || (platformAdminFlag ? DEFAULT_COMPANY_ID : 'comp_pending'),
          maxDiscountPercent: uData.maxDiscountPercent,
          sellerId: uData.sellerId,
          team: uData.team,
          status: uData.status ?? 'active',
        };
      }

      setCurrentUser(resolvedUser);
      setNeedsCompanyOnboarding(requireOnboarding);
      const tenantCompanyId = resolvedUser.companyId || DEFAULT_COMPANY_ID;
      setActiveCompanyId(tenantCompanyId);

      if (requireOnboarding) {
        setData({
          users: [resolvedUser],
          sellers: [],
          products: [],
          goals: [],
          sales: [],
          commissions: [],
          opportunities: [],
          commissionSettings: DEFAULT_COMMISSION_SETTINGS,
          notificationSettings: DEFAULT_NOTIFICATION_SETTINGS,
          notificationLogs: [],
          activityLogs: [],
          ...createEmptyErpSlice(),
        });
        return;
      }

      const isPrivileged = resolvedUser.role === 'admin' || resolvedUser.role === 'manager';
      const scopeByTenant = !platformAdminFlag;

      const scopedQuery = (colName: string, maxRows: number) =>
        scopeByTenant
          ? query(collection(db, colName), where('companyId', '==', tenantCompanyId), limit(maxRows))
          : query(collection(db, colName), limit(maxRows));

      const sellersQ = isPrivileged
        ? scopedQuery('sellers', 100)
        : scopeByTenant
          ? query(collection(db, 'sellers'), where('companyId', '==', tenantCompanyId), where('uid', '==', fbUser.uid), limit(10))
          : query(collection(db, 'sellers'), where('uid', '==', fbUser.uid), limit(10));

      const salesQ = isPrivileged
        ? scopedQuery('sales', 200)
        : scopeByTenant
          ? query(collection(db, 'sales'), where('companyId', '==', tenantCompanyId), where('sellerUid', '==', fbUser.uid), limit(200))
          : query(collection(db, 'sales'), where('sellerUid', '==', fbUser.uid), limit(200));

      const commQ = isPrivileged
        ? scopedQuery('commissions', 200)
        : scopeByTenant
          ? query(collection(db, 'commissions'), where('companyId', '==', tenantCompanyId), where('sellerUid', '==', fbUser.uid), limit(200))
          : query(collection(db, 'commissions'), where('sellerUid', '==', fbUser.uid), limit(200));

      const oppQ = isPrivileged
        ? scopedQuery('opportunities', 200)
        : scopeByTenant
          ? query(collection(db, 'opportunities'), where('companyId', '==', tenantCompanyId), where('sellerUid', '==', fbUser.uid), limit(200))
          : query(collection(db, 'opportunities'), where('sellerUid', '==', fbUser.uid), limit(200));

      const goalsQ = isPrivileged
        ? scopedQuery('goals', 100)
        : scopeByTenant
          ? query(collection(db, 'goals'), where('companyId', '==', tenantCompanyId), where('targetUid', '==', fbUser.uid), limit(50))
          : query(collection(db, 'goals'), where('targetUid', '==', fbUser.uid), limit(50));

      const safeGetDocs = async (q: ReturnType<typeof query>) => {
        try {
          return await getDocs(q);
        } catch {
          return null;
        }
      };

      const [sellersSnap, productsSnap, goalsSnap, salesSnap, commSnap, oppSnap, commSettingsSnap] =
        await Promise.all([
          safeGetDocs(sellersQ),
          safeGetDocs(scopedQuery('products', 150)),
          safeGetDocs(goalsQ),
          safeGetDocs(salesQ),
          safeGetDocs(commQ),
          safeGetDocs(oppQ),
          safeGetDocs(query(collection(db, 'commissionSettings'), limit(5))),
        ]);

      let usersList: AppUser[] = [resolvedUser];
      let notifSettings: NotificationSettings = DEFAULT_NOTIFICATION_SETTINGS;
      let notifLogs: NotificationLog[] = [];
      let actLogs: ActivityLog[] = [];
      const erp = createEmptyErpSlice();

      try {
        const rpSnap = await getDocs(query(collection(db, 'rolePermissions'), limit(10)));
        if (!rpSnap.empty) {
          const remotePerms = rpSnap.docs.map((d) => {
            const raw = d.data() as RolePermission;
            return { ...raw, role: (raw.role || d.id) as UserRole };
          });
          erp.rolePermissions = DEFAULT_ROLE_PERMISSIONS.map(
            (def) => remotePerms.find((rp) => rp.role === def.role) ?? def,
          );
        }
      } catch {
        // Fallback to DEFAULT_ROLE_PERMISSIONS if collection hasn't been written yet
      }

      if (isPrivileged || resolvedUser.role === 'operator') {
        const safeGet = async <T,>(colName: string, maxRows = 150): Promise<T[]> => {
          try {
            const snap = await getDocs(scopedQuery(colName, maxRows));
            return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T & { id: string }, 'id'>) }) as T);
          } catch {
            return [];
          }
        };

        // Load company doc directly for tenant users; list all for platform admins
        if (platformAdminFlag) {
          erp.companies = await safeGet<Company>('companies', 100);
        } else {
          try {
            const compSnap = await getDoc(doc(db, 'companies', tenantCompanyId));
            if (compSnap.exists()) {
              erp.companies = [{ id: compSnap.id, ...(compSnap.data() as Omit<Company, 'id'>) }];
            }
          } catch {
            erp.companies = [];
          }
        }

        if (isPrivileged) {
          const [usersSnap, notifSettingsSnap, notifLogsSnap, actLogsSnap] = await Promise.all([
            safeGetDocs(scopedQuery('users', 100)),
            safeGetDocs(query(collection(db, 'notificationSettings'), limit(5))),
            safeGetDocs(query(collection(db, 'notificationLogs'), limit(50))),
            safeGetDocs(query(collection(db, 'activityLogs'), limit(80))),
          ]);
          if (usersSnap) {
            usersList = usersSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppUser, 'id'>) }));
          }
          if (notifSettingsSnap && !notifSettingsSnap.empty) {
            const ns = notifSettingsSnap.docs[0];
            notifSettings = { id: ns.id, ...(ns.data() as Omit<NotificationSettings, 'id'>) };
          }
          if (notifLogsSnap) {
            notifLogs = notifLogsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationLog, 'id'>) }));
          }
          if (actLogsSnap) {
            actLogs = actLogsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityLog, 'id'>) }));
          }

          erp.bankAccounts = await safeGet<BankAccount>('bankAccounts', 50);
          erp.financialCategories = await safeGet<FinancialCategory>('financialCategories', 80);
          erp.financialTransactions = await safeGet<FinancialTransaction>('financialTransactions', 250);
          erp.expenses = await safeGet<ExpenseRecord>('expenses', 150);
          erp.suppliers = await safeGet<Supplier>('suppliers', 100);
          erp.purchaseOrders = await safeGet<PurchaseOrder>('purchaseOrders', 120);
          erp.stockMovements = await safeGet<StockMovement>('stockMovements', 200);
          erp.saleReturns = await safeGet<SaleReturnRecord>('saleReturns', 120);
          erp.documents = await safeGet<DocumentRecord>('documents', 150);
          erp.paymentCharges = await safeGet<PaymentCharge>('paymentCharges', 150);
          erp.fiscalDocuments = await safeGet<FiscalDocument>('fiscalDocuments', 150);
          erp.chartOfAccounts = await safeGet<ChartOfAccountEntry>('chartOfAccounts', 120);
          erp.taxObligations = await safeGet<TaxObligation>('taxObligations', 120);
          erp.annualDeclarations = await safeGet<AnnualDeclarationRecord>('annualDeclarations', 50);
          if (resolvedUser.role === 'admin') {
            erp.employees = await safeGet<Employee>('employees', 150);
            erp.hrEvents = await safeGet<HrEvent>('hrEvents', 200);
            erp.payrollRuns = await safeGet<PayrollRun>('payrollRuns', 60);
          }
        }

        erp.cashRegisterSessions = await safeGet<CashRegisterSession>('cashRegisterSessions', 50);
        erp.posSales = await safeGet<PosSaleRecord>('posSales', 150);
      }

      const commSettingsDoc = commSettingsSnap?.docs[0];
      const commSettings: CommissionSettings = commSettingsDoc
        ? { id: commSettingsDoc.id, ...(commSettingsDoc.data() as Omit<CommissionSettings, 'id'>) }
        : DEFAULT_COMMISSION_SETTINGS;

      setData({
        users: usersList,
        sellers: sellersSnap ? sellersSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Seller, 'id'>) })) : [],
        products: productsSnap ? productsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })) : [],
        goals: goalsSnap ? goalsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Goal, 'id'>) })) : [],
        sales: salesSnap ? salesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Sale, 'id'>) })) : [],
        commissions: commSnap ? commSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Commission, 'id'>) })) : [],
        opportunities: oppSnap ? oppSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Opportunity, 'id'>) })) : [],
        commissionSettings: commSettings,
        notificationSettings: notifSettings,
        notificationLogs: notifLogs,
        activityLogs: actLogs,
        ...erp,
      });
    } catch (error) {
      setFirestoreError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (user) {
        setAuthMode('firebase');
        void loadFirebaseWorkspace(user);
      } else {
        setAuthMode((prev) => (prev === 'firebase' ? 'none' : prev));
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadFirebaseWorkspace]);

  const loginWithGoogle = async () => {
    await signInWithGoogle();
  };

  const enterDemoMode = (role: UserRole, sellerId?: string) => {
    const fresh = loadDemoWorkspace();
    setData(fresh);
    setIsPlatformAdmin(role === 'admin');
    setNeedsCompanyOnboarding(false);
    setActiveCompanyId(fresh.companies[0]?.id ?? DEFAULT_COMPANY_ID);
    if (role === 'admin') {
      setCurrentUser({
        id: 'demo_admin',
        uid: 'demo_admin',
        email: 'admin@demo.salespro.br',
        displayName: 'Administrador Geral',
        role: 'admin',
        companyId: DEFAULT_COMPANY_ID,
        status: 'active',
      });
    } else if (role === 'manager') {
      setCurrentUser({
        id: 'demo_manager',
        uid: 'demo_manager',
        email: 'gerente@demo.salespro.br',
        displayName: 'Marcos Viana (Gerente)',
        role: 'manager',
        companyId: DEFAULT_COMPANY_ID,
        team: 'Enterprise',
        status: 'active',
      });
    } else if (role === 'operator') {
      setCurrentUser({
        id: 'demo_operator',
        uid: 'demo_operator',
        email: 'caixa@demo.salespro.br',
        displayName: 'Beatriz Souza (Operadora PDV)',
        role: 'operator',
        companyId: DEFAULT_COMPANY_ID,
        maxDiscountPercent: 8,
        status: 'active',
      });
    } else {
      const target = fresh.sellers.find((s) => s.id === sellerId) ?? fresh.sellers[0];
      setCurrentUser({
        id: target.uid || target.id,
        uid: target.uid || target.id,
        email: target.email,
        displayName: target.fullName,
        role: 'seller',
        companyId: DEFAULT_COMPANY_ID,
        sellerId: target.id,
        team: target.team,
        status: target.status,
      });
    }
    setAuthMode('demo');
  };

  const loginWithSellerCredentials = async (
    username: string,
    password: string,
  ): Promise<{ ok: boolean; error?: string }> => {
    const fresh = loadDemoWorkspace();
    const cleanUser = username.trim().toLowerCase();
    const seller = fresh.sellers.find(
      (s) => s.loginUsername.toLowerCase() === cleanUser || s.email.toLowerCase() === cleanUser,
    );
    if (!seller) {
      return { ok: false, error: 'Login não encontrado. Verifique usuário ou e-mail do vendedor.' };
    }
    if (seller.status !== 'active') {
      return { ok: false, error: 'Vendedor inativo. Solicite reativação ao Administrador.' };
    }
    if (seller.passwordHash) {
      const incomingHash = await hashPasswordClient(password);
      if (incomingHash !== seller.passwordHash) {
        return { ok: false, error: 'Senha incorreta.' };
      }
    } else if (password.trim() !== 'salespro123') {
      return { ok: false, error: 'Senha incorreta. Para vendedores demo iniciais, utilize salespro123.' };
    }

    setData(fresh);
    setActiveCompanyId(seller.companyId ?? DEFAULT_COMPANY_ID);
    setCurrentUser({
      id: seller.uid || seller.id,
      uid: seller.uid || seller.id,
      email: seller.email,
      displayName: seller.fullName,
      role: 'seller',
      companyId: seller.companyId ?? DEFAULT_COMPANY_ID,
      sellerId: seller.id,
      team: seller.team,
      status: seller.status,
    });
    setAuthMode('demo');
    return { ok: true };
  };

  const logout = async () => {
    if (authMode === 'firebase') {
      await logOut();
    }
    setCurrentUser(null);
    setIsPlatformAdmin(false);
    setNeedsCompanyOnboarding(false);
    setAuthMode('none');
  };

  const currentRolePermission = useMemo(
    () =>
      resolveEffectivePermission(
        currentUser?.role ?? 'seller',
        data.rolePermissions,
        currentUser?.maxDiscountPercent,
      ),
    [currentUser?.role, currentUser?.maxDiscountPercent, data.rolePermissions],
  );

  const activeSeller = useMemo(() => {
    if (!currentUser) return null;
    return (
      data.sellers.find(
        (s) =>
          s.id === currentUser.sellerId ||
          s.uid === currentUser.uid ||
          s.email.toLowerCase() === currentUser.email.toLowerCase(),
      ) ?? null
    );
  }, [currentUser, data.sellers]);

  const hasDemoRecords = useMemo(() => {
    if (authMode === 'demo') return true;
    return (
      data.sellers.some((s) => s.isDemoData) ||
      data.sales.some((s) => s.isDemoData) ||
      data.bankAccounts.some((a) => a.isDemoData)
    );
  }, [authMode, data.sellers, data.sales, data.bankAccounts]);

  const persistErpDoc = useCallback(
    async (colName: string, id: string, payload: Record<string, unknown>, isUpdate = false) => {
      if (authMode !== 'firebase') return;
      try {
        const clean = stripUndefined(payload);
        if (isUpdate) {
          await updateDoc(doc(db, colName, id), { ...clean, updatedAt: serverTimestamp() });
        } else {
          await setDoc(doc(db, colName, id), {
            ...clean,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        console.warn(`Aviso Firestore (${colName}/${id}):`, err);
      }
    },
    [authMode],
  );

  const appendActivityLog = useCallback(
    async (action: string, entityType: string, entityId: string, summary: string) => {
      if (!currentUser) return;
      const entry: ActivityLog = {
        id: makeId('act'),
        actorUid: currentUser.uid,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action,
        entityType,
        entityId,
        summary,
        createdAt: new Date().toISOString(),
      };
      if (authMode === 'firebase') {
        try {
          await setDoc(doc(db, 'activityLogs', entry.id), {
            actorUid: entry.actorUid,
            actorName: entry.actorName,
            actorRole: entry.actorRole,
            action: entry.action,
            entityType: entry.entityType,
            entityId: entry.entityId,
            summary: entry.summary,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          console.warn('activityLog write skipped:', err);
        }
      }
      setData((prev) => ({
        ...prev,
        activityLogs: [entry, ...prev.activityLogs].slice(0, 150),
      }));
    },
    [authMode, currentUser],
  );

  const seedFirestoreWithDemoData = async () => {
    if (authMode !== 'firebase' || !currentUser || currentUser.role !== 'admin') return;
    const seed = buildDemoDataset(new Date());
    setLoadingData(true);
    try {
      for (const { id: sId, ...s } of seed.sellers) {
        await setDoc(doc(db, 'sellers', sId), stripUndefined({ ...s, companyId: activeCompanyId, uid: currentUser.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
      }
      for (const { id: pId, ...p } of seed.products) {
        await setDoc(doc(db, 'products', pId), stripUndefined({ ...p, companyId: activeCompanyId, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
      }
      for (const { id: gId, ...g } of seed.goals) {
        await setDoc(doc(db, 'goals', gId), stripUndefined({ ...g, companyId: activeCompanyId, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
      }
      for (const { id: saleId, ...sale } of seed.sales) {
        await setDoc(doc(db, 'sales', saleId), stripUndefined({ ...sale, companyId: activeCompanyId, sellerUid: currentUser.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
      }
      for (const { id: cId, ...c } of seed.commissions) {
        await setDoc(doc(db, 'commissions', cId), stripUndefined({ ...c, companyId: activeCompanyId, sellerUid: currentUser.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
      }
      for (const { id: oId, ...o } of seed.opportunities) {
        await setDoc(doc(db, 'opportunities', oId), stripUndefined({ ...o, companyId: activeCompanyId, sellerUid: currentUser.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
      }
      const { id: _csId, ...demoCommData } = DEMO_COMMISSION_SETTINGS;
      const { id: _nsId, ...demoNotifData } = DEMO_NOTIFICATION_SETTINGS;
      await setDoc(doc(db, 'commissionSettings', 'default'), stripUndefined({ ...demoCommData, updatedBy: currentUser.displayName, updatedAt: serverTimestamp() }));
      await setDoc(doc(db, 'notificationSettings', 'default'), stripUndefined({ ...demoNotifData, updatedAt: serverTimestamp() }));
      if (firebaseUser) await loadFirebaseWorkspace(firebaseUser);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'demoSeed');
    } finally {
      setLoadingData(false);
    }
  };

  const resetDemoWorkspace = () => {
    const fresh = createInitialDemoWorkspace();
    setData(fresh);
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(fresh));
  };

  const restoreFromBackup = async (backup: Partial<WorkspaceData>) => {
    setData((prev) => ({
      ...prev,
      sellers: Array.isArray(backup.sellers) ? backup.sellers : prev.sellers,
      products: Array.isArray(backup.products) ? backup.products : prev.products,
      goals: Array.isArray(backup.goals) ? backup.goals : prev.goals,
      sales: Array.isArray(backup.sales) ? backup.sales : prev.sales,
      commissions: Array.isArray(backup.commissions) ? backup.commissions : prev.commissions,
      opportunities: Array.isArray(backup.opportunities) ? backup.opportunities : prev.opportunities,
      commissionSettings: backup.commissionSettings ?? prev.commissionSettings,
      notificationSettings: backup.notificationSettings ?? prev.notificationSettings,
      companies: Array.isArray(backup.companies) ? backup.companies : prev.companies,
      rolePermissions: Array.isArray(backup.rolePermissions) ? backup.rolePermissions : prev.rolePermissions,
      bankAccounts: Array.isArray(backup.bankAccounts) ? backup.bankAccounts : prev.bankAccounts,
      financialCategories: Array.isArray(backup.financialCategories) ? backup.financialCategories : prev.financialCategories,
      financialTransactions: Array.isArray(backup.financialTransactions) ? backup.financialTransactions : prev.financialTransactions,
      expenses: Array.isArray(backup.expenses) ? backup.expenses : prev.expenses,
      suppliers: Array.isArray(backup.suppliers) ? backup.suppliers : prev.suppliers,
      purchaseOrders: Array.isArray(backup.purchaseOrders) ? backup.purchaseOrders : prev.purchaseOrders,
      stockMovements: Array.isArray(backup.stockMovements) ? backup.stockMovements : prev.stockMovements,
      cashRegisterSessions: Array.isArray(backup.cashRegisterSessions) ? backup.cashRegisterSessions : prev.cashRegisterSessions,
      posSales: Array.isArray(backup.posSales) ? backup.posSales : prev.posSales,
      saleReturns: Array.isArray(backup.saleReturns) ? backup.saleReturns : prev.saleReturns,
      documents: Array.isArray(backup.documents) ? backup.documents : prev.documents,
    }));
    await appendActivityLog('backup_restored', 'system', 'backup', 'Restaurou backup completo ERP via JSON.');
  };

  // --- EXISTING COMMERCIAL ACTIONS (PRESERVED & INTEGRATED) ---

  const saveSeller = async (sellerInput: Omit<Seller, 'id'> & { id?: string }, rawPassword?: string) => {
    const id = sellerInput.id || makeId('sel');
    const existing = data.sellers.find((s) => s.id === id);
    const passwordHash =
      rawPassword && rawPassword.trim().length > 0
        ? await hashPasswordClient(rawPassword.trim())
        : existing?.passwordHash;

    const record: Seller = {
      ...sellerInput,
      id,
      companyId: activeCompanyId,
      uid: sellerInput.uid || existing?.uid || `uid_${id}`,
      passwordHash,
      isDemoData: authMode === 'demo',
    };

    if (authMode === 'firebase') {
      try {
        const payload = stripUndefined({
          companyId: record.companyId,
          fullName: record.fullName,
          cpf: record.cpf,
          email: record.email,
          phone: record.phone,
          whatsapp: record.whatsapp,
          avatarUrl: record.avatarUrl,
          admissionDate: record.admissionDate,
          jobTitle: record.jobTitle,
          team: record.team,
          dailyGoal: record.dailyGoal,
          weeklyGoal: record.weeklyGoal,
          monthlyGoal: record.monthlyGoal,
          commissionPercent: record.commissionPercent,
          status: record.status,
          loginUsername: record.loginUsername,
          passwordHash,
          uid: record.uid,
          isDemoData: false,
          updatedAt: serverTimestamp(),
        });
        if (existing) {
          await updateDoc(doc(db, 'sellers', id), payload);
        } else {
          await setDoc(doc(db, 'sellers', id), { ...payload, createdAt: serverTimestamp() });
        }
      } catch (err) {
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, `sellers/${id}`);
      }
    }

    setData((prev) => ({
      ...prev,
      sellers: existing ? prev.sellers.map((s) => (s.id === id ? record : s)) : [record, ...prev.sellers],
    }));

    await appendActivityLog(
      existing ? 'seller_updated' : 'seller_created',
      'seller',
      id,
      `${existing ? 'Atualizou' : 'Cadastrou'} vendedor ${record.fullName} (${record.team}).`,
    );
  };

  const deleteSeller = async (sellerId: string) => {
    const target = data.sellers.find((s) => s.id === sellerId);
    if (authMode === 'firebase') {
      try {
        await deleteDoc(doc(db, 'sellers', sellerId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `sellers/${sellerId}`);
      }
    }
    setData((prev) => ({ ...prev, sellers: prev.sellers.filter((s) => s.id !== sellerId) }));
    await appendActivityLog('seller_deleted', 'seller', sellerId, `Removeu vendedor ${target?.fullName ?? sellerId}.`);
  };

  const saveProduct = async (prodInput: Omit<Product, 'id'> & { id?: string }, historyReason?: string) => {
    const id = prodInput.id || makeId('prod');
    const existing = data.products.find((p) => p.id === id);

    const purchasePrice = prodInput.purchasePrice ?? existing?.purchasePrice ?? 0;
    const additionalCosts = prodInput.additionalCosts ?? existing?.additionalCosts ?? 0;
    const fin = calculateProductFinancials(purchasePrice, additionalCosts, prodInput.unitPrice);

    const priceOrCostChanged =
      !existing ||
      existing.purchasePrice !== purchasePrice ||
      existing.additionalCosts !== additionalCosts ||
      existing.unitPrice !== prodInput.unitPrice;

    const historyEntry = {
      at: new Date().toISOString().slice(0, 10),
      by: currentUser?.displayName ?? 'Sistema',
      reason: historyReason || (existing ? 'Atualização de custo/preço' : 'Cadastro inicial'),
      purchasePrice,
      additionalCosts,
      totalCost: fin.totalCost,
      unitPrice: prodInput.unitPrice,
      grossMarginPercent: fin.grossMarginPercent,
    };

    const record: Product = {
      ...existing,
      ...prodInput,
      id,
      companyId: prodInput.companyId ?? existing?.companyId ?? activeCompanyId,
      purchasePrice,
      additionalCosts,
      totalCost: fin.totalCost,
      grossProfitUnit: fin.grossProfitUnit,
      grossMarginPercent: fin.grossMarginPercent,
      stockQty: prodInput.stockQty ?? existing?.stockQty ?? 0,
      minStockQty: prodInput.minStockQty ?? existing?.minStockQty ?? 0,
      costHistory: priceOrCostChanged
        ? [historyEntry, ...(existing?.costHistory ?? [])].slice(0, 30)
        : existing?.costHistory ?? [historyEntry],
      isDemoData: authMode === 'demo',
    };

    if (authMode === 'firebase') {
      try {
        const corePayload = stripUndefined({
          companyId: record.companyId,
          name: record.name,
          sku: record.sku,
          category: record.category,
          unitPrice: record.unitPrice,
          commissionPercent: record.commissionPercent,
          active: record.active,
          isDemoData: false,
          description: record.description,
          barcode: record.barcode,
          subcategory: record.subcategory,
          brand: record.brand,
          unitOfMeasure: record.unitOfMeasure,
          purchasePrice: record.purchasePrice,
          additionalCosts: record.additionalCosts,
          totalCost: record.totalCost,
          grossProfitUnit: record.grossProfitUnit,
          grossMarginPercent: record.grossMarginPercent,
          stockQty: record.stockQty,
          minStockQty: record.minStockQty,
          primarySupplierId: record.primarySupplierId,
          primarySupplierName: record.primarySupplierName,
          mainImageUrl: record.mainImageUrl && record.mainImageUrl.length < 400 ? record.mainImageUrl : undefined,
          updatedAt: serverTimestamp(),
        });
        if (existing) {
          await updateDoc(doc(db, 'products', id), corePayload);
        } else {
          await setDoc(doc(db, 'products', id), { ...corePayload, createdAt: serverTimestamp() });
        }
      } catch (err) {
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, `products/${id}`);
      }
    }

    setData((prev) => ({
      ...prev,
      products: existing ? prev.products.map((p) => (p.id === id ? record : p)) : [record, ...prev.products],
    }));

    await appendActivityLog(
      existing ? 'product_updated' : 'product_created',
      'product',
      id,
      `${existing ? 'Atualizou' : 'Cadastrou'} produto ${record.name} (Margem: ${fin.grossMarginPercent}%).`,
    );
  };

  const saveGoal = async (goalInput: Omit<Goal, 'id'> & { id?: string }) => {
    const id = goalInput.id || makeId('goal');
    const existing = data.goals.find((g) => g.id === id);
    const record: Goal = {
      ...goalInput,
      id,
      companyId: goalInput.companyId ?? existing?.companyId ?? activeCompanyId,
      isDemoData: authMode === 'demo',
    };

    if (authMode === 'firebase') {
      try {
        const payload = stripUndefined({
          companyId: record.companyId,
          scope: record.scope,
          period: record.period,
          targetId: record.targetId,
          targetUid: record.targetUid,
          targetName: record.targetName,
          monthKey: record.monthKey,
          targetAmount: record.targetAmount,
          updatedAt: serverTimestamp(),
        });
        if (existing) {
          await updateDoc(doc(db, 'goals', id), payload);
        } else {
          await setDoc(doc(db, 'goals', id), { ...payload, isDemoData: false, createdAt: serverTimestamp() });
        }
      } catch (err) {
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, `goals/${id}`);
      }
    }

    setData((prev) => ({
      ...prev,
      goals: existing ? prev.goals.map((g) => (g.id === id ? record : g)) : [record, ...prev.goals],
    }));
    await appendActivityLog('goal_saved', 'goal', id, `Definiu meta ${record.period} para ${record.targetName} (${record.monthKey}).`);
  };

  const deleteGoal = async (goalId: string) => {
    if (currentUser?.role !== 'admin' && currentUser?.role !== 'manager') {
      throw new Error('Somente Administradores e Gerentes podem excluir metas.');
    }
    const target = data.goals.find((g) => g.id === goalId);
    if (authMode === 'firebase') {
      try {
        await deleteDoc(doc(db, 'goals', goalId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `goals/${goalId}`);
      }
    }
    setData((prev) => ({ ...prev, goals: prev.goals.filter((g) => g.id !== goalId) }));
    await appendActivityLog('goal_deleted', 'goal', goalId, `Removeu meta ${target?.targetName ?? goalId}.`);
  };

  const saveSale = async (input: {
    id?: string;
    orderNumber: string;
    sellerId: string;
    customerName: string;
    productId: string;
    quantity: number;
    unitPrice: number;
    discount: number;
    paymentMethod: string;
    paymentStatus: Sale['paymentStatus'];
    orderStatus: Sale['orderStatus'];
    saleDate: string;
    notes?: string;
  }) => {
    if (currentUser?.role === 'seller') {
      if (!activeSeller) {
        throw new Error('Seu usuário ainda não está vinculado a um perfil de vendedor ativo.');
      }
      if (input.sellerId !== activeSeller.id) {
        throw new Error('Vendedores só podem registrar pedidos no próprio perfil.');
      }
    }
    const seller = data.sellers.find((s) => s.id === input.sellerId);
    const product = data.products.find((p) => p.id === input.productId);
    if (!seller || !product) throw new Error('Selecione um vendedor e um produto válidos.');

    const id = input.id || makeId('sale');
    const existingSale = data.sales.find((s) => s.id === id);
    const totalAmount = calculateSaleTotal(input.quantity, input.unitPrice, input.discount);
    const monthKey = getMonthKey(input.saleDate);

    const otherPaidRevenue = data.sales
      .filter(
        (s) =>
          s.id !== id &&
          s.sellerId === seller.id &&
          getMonthKey(s.saleDate) === monthKey &&
          isSaleValidForRevenue(s.orderStatus) &&
          s.paymentStatus === 'paid',
      )
      .reduce((acc, s) => acc + s.totalAmount, 0);

    const projectedMonthlyRevenue = isSaleCommissionEligible(input.orderStatus, input.paymentStatus)
      ? otherPaidRevenue + totalAmount
      : otherPaidRevenue;

    const commCalc = calculateSaleCommission({
      totalAmount,
      orderStatus: input.orderStatus,
      paymentStatus: input.paymentStatus,
      seller,
      product,
      sellerMonthlyPaidRevenue: projectedMonthlyRevenue,
      settings: data.commissionSettings,
    });

    const historyEntry = {
      at: new Date().toISOString(),
      by: currentUser?.displayName ?? 'Sistema',
      action: existingSale ? 'Pedido editado' : 'Pedido lançado',
      details: `${input.orderStatus} · Pagamento: ${input.paymentStatus} · Total: R$ ${totalAmount.toFixed(2)}`,
    };

    const saleRecord: Sale = {
      id,
      companyId: existingSale?.companyId ?? activeCompanyId,
      orderNumber: input.orderNumber,
      sellerId: seller.id,
      sellerName: seller.fullName,
      sellerUid: seller.uid || currentUser?.uid || seller.id,
      team: seller.team,
      customerName: input.customerName,
      productId: product.id,
      productName: product.name,
      quantity: input.quantity,
      unitPrice: input.unitPrice,
      discount: input.discount,
      totalAmount,
      paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentStatus,
      orderStatus: input.orderStatus,
      saleDate: input.saleDate,
      notes: input.notes,
      commissionAmount: commCalc.totalCommission,
      commissionRateApplied: commCalc.ratePercent,
      commissionEligible: commCalc.eligible,
      history: existingSale ? [historyEntry, ...existingSale.history].slice(0, 25) : [historyEntry],
      isDemoData: authMode === 'demo',
    };

    const existingComm = data.commissions.find((c) => c.saleId === id);
    const commId = existingComm?.id || `comm_${id}`;
    const commStatus: Commission['status'] = !commCalc.eligible
      ? 'cancelled'
      : existingComm?.status === 'paid'
        ? 'paid'
        : existingComm?.status === 'approved'
          ? 'approved'
          : 'pending';

    const commRecord: Commission = {
      id: commId,
      companyId: existingComm?.companyId ?? activeCompanyId,
      saleId: id,
      orderNumber: saleRecord.orderNumber,
      sellerId: seller.id,
      sellerName: seller.fullName,
      sellerUid: saleRecord.sellerUid,
      periodMonth: monthKey,
      baseAmount: commCalc.eligible ? totalAmount : 0,
      ratePercent: commCalc.ratePercent,
      fixedBonus: commCalc.fixedBonus,
      tierBonus: commCalc.tierBonus,
      totalCommission: commCalc.totalCommission,
      status: commStatus,
      approvedBy: existingComm?.approvedBy,
      approvedAt: existingComm?.approvedAt,
      paidAt: existingComm?.paidAt,
      paymentReference: existingComm?.paymentReference,
      receiptCode: existingComm?.receiptCode,
      isDemoData: authMode === 'demo',
    };

    // Integrated Financial Transaction (Idempotent — never duplicates!)
    const idempKey = `sale_income:${id}`;
    const existingTx = data.financialTransactions.find((t) => t.idempotencyKey === idempKey);
    const defaultAccount = resolveDefaultAccount(data.bankAccounts, activeCompanyId, false);
    const txStatus: FinancialTransaction['status'] =
      input.orderStatus === 'cancelled' || input.orderStatus === 'returned' || input.paymentStatus === 'refunded'
        ? 'cancelled'
        : input.paymentStatus === 'paid'
          ? 'paid'
          : input.paymentStatus === 'overdue'
            ? 'overdue'
            : 'pending';

    const saleTx: FinancialTransaction | null = defaultAccount
      ? {
          id: existingTx?.id ?? makeId('tx'),
          companyId: activeCompanyId,
          type: 'income',
          status: existingTx?.reconciled && txStatus === 'paid' ? 'reconciled' : txStatus,
          categoryId: 'cat_sales',
          categoryName: 'Receita de Vendas',
          accountId: existingTx?.accountId ?? defaultAccount.id,
          accountName: existingTx?.accountName ?? defaultAccount.accountName,
          counterpartyName: saleRecord.customerName,
          description: `Pedido ${saleRecord.orderNumber} — ${saleRecord.productName}`,
          amount: saleRecord.totalAmount,
          issueDate: saleRecord.saleDate.slice(0, 10),
          dueDate: saleRecord.saleDate.slice(0, 10),
          paidAt: txStatus === 'paid' ? saleRecord.saleDate.slice(0, 10) : undefined,
          paymentMethod: mapLegacyPaymentMethod(saleRecord.paymentMethod),
          originModule: 'sale',
          originId: id,
          idempotencyKey: idempKey,
          reconciled: existingTx?.reconciled ?? false,
          createdBy: currentUser?.displayName ?? 'Sistema',
          createdAt: existingTx?.createdAt ?? new Date().toISOString().slice(0, 10),
          isDemoData: authMode === 'demo',
        }
      : null;

    // Integrated Stock Deduction on new valid sale (Idempotent)
    const stockKey = `sale_stock:${id}`;
    const alreadyMoved = data.stockMovements.some((m) => m.idempotencyKey === stockKey);
    const shouldDeductStock = !existingSale && !alreadyMoved && isSaleValidForRevenue(input.orderStatus);
    let stockEntry: StockMovement | null = null;
    let updatedProduct: Product | null = null;
    if (shouldDeductStock) {
      const prevQty = product.stockQty ?? 0;
      const newQty = Math.max(0, prevQty - input.quantity);
      updatedProduct = { ...product, stockQty: newQty };
      stockEntry = {
        id: makeId('sm'),
        companyId: activeCompanyId,
        productId: product.id,
        productName: product.name,
        type: 'out_sale',
        quantity: -input.quantity,
        previousStock: prevQty,
        newStock: newQty,
        unitCost: product.totalCost ?? 0,
        originId: id,
        idempotencyKey: stockKey,
        reason: `Baixa automática — Pedido ${saleRecord.orderNumber}`,
        createdBy: currentUser?.displayName ?? 'Sistema',
        createdAt: new Date().toISOString().slice(0, 10),
        isDemoData: authMode === 'demo',
      };
    }

    if (authMode === 'firebase') {
      try {
        const { id: _saleDocId, ...saleWithoutId } = saleRecord;
        const sPayload = stripUndefined({ ...saleWithoutId, updatedAt: serverTimestamp() });
        if (existingSale) await updateDoc(doc(db, 'sales', id), sPayload);
        else await setDoc(doc(db, 'sales', id), { ...sPayload, createdAt: serverTimestamp() });

        const { id: _commDocId, ...commWithoutId } = commRecord;
        const cPayload = stripUndefined({ ...commWithoutId, updatedAt: serverTimestamp() });
        if (existingComm) await updateDoc(doc(db, 'commissions', commId), cPayload);
        else await setDoc(doc(db, 'commissions', commId), { ...cPayload, createdAt: serverTimestamp() });

        if (saleTx) {
          await persistErpDoc('financialTransactions', saleTx.id, saleTx as unknown as Record<string, unknown>, Boolean(existingTx));
        }
        if (stockEntry && updatedProduct) {
          await persistErpDoc('stockMovements', stockEntry.id, stockEntry as unknown as Record<string, unknown>, false);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `sales/${id}`);
      }
    }

    setData((prev) => ({
      ...prev,
      sales: existingSale ? prev.sales.map((s) => (s.id === id ? saleRecord : s)) : [saleRecord, ...prev.sales],
      commissions: existingComm
        ? prev.commissions.map((c) => (c.id === commId ? commRecord : c))
        : [commRecord, ...prev.commissions],
      financialTransactions: saleTx
        ? existingTx
          ? prev.financialTransactions.map((t) => (t.id === saleTx.id ? saleTx : t))
          : [saleTx, ...prev.financialTransactions]
        : prev.financialTransactions,
      products: updatedProduct
        ? prev.products.map((p) => (p.id === updatedProduct!.id ? updatedProduct! : p))
        : prev.products,
      stockMovements: stockEntry ? [stockEntry, ...prev.stockMovements] : prev.stockMovements,
    }));

    await appendActivityLog(
      existingSale ? 'sale_updated' : 'sale_created',
      'sale',
      id,
      `${existingSale ? 'Atualizou' : 'Registrou'} pedido ${saleRecord.orderNumber} (${saleRecord.customerName}) — Comissão: ${commCalc.eligible ? `R$ ${commCalc.totalCommission.toFixed(2)}` : 'Bloqueada (R$ 0,00)'}.`,
    );
  };

  const cancelOrReturnSale = async (saleId: string, newStatus: 'cancelled' | 'returned', reason: string) => {
    const sale = data.sales.find((s) => s.id === saleId);
    if (!sale) return;

    const historyEntry = {
      at: new Date().toISOString(),
      by: currentUser?.displayName ?? 'Sistema',
      action: newStatus === 'cancelled' ? 'Pedido cancelado' : 'Pedido devolvido',
      details: reason || 'Cancelamento/devolução registrada; comissão zerada automaticamente.',
    };

    const updatedSale: Sale = {
      ...sale,
      orderStatus: newStatus,
      paymentStatus: 'refunded',
      commissionAmount: 0,
      commissionRateApplied: 0,
      commissionEligible: false,
      history: [historyEntry, ...sale.history].slice(0, 25),
    };

    const linkedComm = data.commissions.find((c) => c.saleId === saleId);
    const linkedTx = data.financialTransactions.find((t) => t.idempotencyKey === `sale_income:${saleId}`);

    const restockKey = `sale_cancel_stock:${saleId}`;
    const alreadyRestocked = data.stockMovements.some((m) => m.idempotencyKey === restockKey);
    const prod = data.products.find((p) => p.id === sale.productId);
    let restockEntry: StockMovement | null = null;
    if (prod && !alreadyRestocked && isSaleValidForRevenue(sale.orderStatus)) {
      const prevQty = prod.stockQty ?? 0;
      restockEntry = {
        id: makeId('sm'),
        companyId: activeCompanyId,
        productId: prod.id,
        productName: prod.name,
        type: 'in_return',
        quantity: sale.quantity,
        previousStock: prevQty,
        newStock: prevQty + sale.quantity,
        unitCost: prod.totalCost ?? 0,
        originId: saleId,
        idempotencyKey: restockKey,
        reason: `Estorno de estoque (${newStatus === 'cancelled' ? 'cancelamento' : 'devolução'}) — ${sale.orderNumber}`,
        createdBy: currentUser?.displayName ?? 'Sistema',
        createdAt: new Date().toISOString().slice(0, 10),
        isDemoData: authMode === 'demo',
      };
    }

    if (authMode === 'firebase') {
      try {
        await updateDoc(doc(db, 'sales', saleId), {
          orderStatus: updatedSale.orderStatus,
          paymentStatus: updatedSale.paymentStatus,
          commissionAmount: 0,
          commissionRateApplied: 0,
          commissionEligible: false,
          history: updatedSale.history,
          updatedAt: serverTimestamp(),
        });
        if (linkedComm) {
          await updateDoc(doc(db, 'commissions', linkedComm.id), {
            status: 'cancelled',
            baseAmount: 0,
            ratePercent: 0,
            totalCommission: 0,
            updatedAt: serverTimestamp(),
          });
        }
        if (linkedTx) {
          await persistErpDoc('financialTransactions', linkedTx.id, { ...linkedTx, status: 'cancelled' }, true);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `sales/${saleId}`);
      }
    }

    setData((prev) => ({
      ...prev,
      sales: prev.sales.map((s) => (s.id === saleId ? updatedSale : s)),
      commissions: prev.commissions.map((c) =>
        c.saleId === saleId ? { ...c, status: 'cancelled', baseAmount: 0, ratePercent: 0, totalCommission: 0 } : c,
      ),
      financialTransactions: linkedTx
        ? prev.financialTransactions.map((t) => (t.id === linkedTx.id ? { ...t, status: 'cancelled' } : t))
        : prev.financialTransactions,
      products: restockEntry
        ? prev.products.map((p) => (p.id === restockEntry!.productId ? { ...p, stockQty: restockEntry!.newStock } : p))
        : prev.products,
      stockMovements: restockEntry ? [restockEntry, ...prev.stockMovements] : prev.stockMovements,
    }));

    await appendActivityLog(
      newStatus === 'cancelled' ? 'sale_cancelled' : 'sale_returned',
      'sale',
      saleId,
      `${newStatus === 'cancelled' ? 'Cancelou' : 'Marcou devolução do'} pedido ${sale.orderNumber}. Comissão cancelada e financeiro ajustado.`,
    );
  };

  const approveCommission = async (commissionId: string) => {
    if (currentUser?.role !== 'admin') throw new Error('Somente o Administrador pode aprovar comissões.');
    const comm = data.commissions.find((c) => c.id === commissionId);
    if (!comm || comm.status !== 'pending') return;

    const approvedAt = new Date().toISOString();
    const approvedBy = currentUser.displayName;
    if (authMode === 'firebase') {
      try {
        await updateDoc(doc(db, 'commissions', commissionId), { status: 'approved', approvedBy, approvedAt, updatedAt: serverTimestamp() });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `commissions/${commissionId}`);
      }
    }
    setData((prev) => ({
      ...prev,
      commissions: prev.commissions.map((c) => (c.id === commissionId ? { ...c, status: 'approved', approvedBy, approvedAt } : c)),
    }));
    await appendActivityLog('commission_approved', 'commission', commissionId, `Aprovou comissão do pedido ${comm.orderNumber} para ${comm.sellerName}.`);
  };

  const payCommission = async (commissionId: string, paymentReference: string, paidAt: string) => {
    if (currentUser?.role !== 'admin') throw new Error('Somente o Administrador pode registrar pagamentos de comissão.');
    const comm = data.commissions.find((c) => c.id === commissionId);
    if (!comm || comm.status !== 'approved') throw new Error('A comissão precisa estar aprovada antes do pagamento.');
    const receiptCode = `REC-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 900))}`;

    const defaultAccount = resolveDefaultAccount(data.bankAccounts, activeCompanyId, false);
    const idempKey = `commission_paid:${commissionId}`;
    const alreadyInFinance = data.financialTransactions.some((t) => t.idempotencyKey === idempKey);
    const txRecord: FinancialTransaction | null =
      defaultAccount && !alreadyInFinance
        ? {
            id: makeId('tx'),
            companyId: activeCompanyId,
            type: 'expense',
            status: 'paid',
            categoryId: 'cat_comm',
            categoryName: 'Comissões Comerciais',
            accountId: defaultAccount.id,
            accountName: defaultAccount.accountName,
            counterpartyName: comm.sellerName,
            description: `Comissão Pedido ${comm.orderNumber} (${receiptCode} / ${paymentReference})`,
            amount: comm.totalCommission,
            issueDate: paidAt.slice(0, 10),
            dueDate: paidAt.slice(0, 10),
            paidAt: paidAt.slice(0, 10),
            paymentMethod: mapLegacyPaymentMethod(paymentReference),
            expenseKind: 'variable',
            originModule: 'commission',
            originId: commissionId,
            idempotencyKey: idempKey,
            reconciled: false,
            createdBy: currentUser.displayName,
            createdAt: new Date().toISOString().slice(0, 10),
            isDemoData: authMode === 'demo',
          }
        : null;

    if (authMode === 'firebase') {
      try {
        await updateDoc(doc(db, 'commissions', commissionId), {
          status: 'paid',
          paidAt,
          paymentReference,
          receiptCode,
          updatedAt: serverTimestamp(),
        });
        if (txRecord) await persistErpDoc('financialTransactions', txRecord.id, txRecord as unknown as Record<string, unknown>, false);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `commissions/${commissionId}`);
      }
    }

    setData((prev) => ({
      ...prev,
      commissions: prev.commissions.map((c) =>
        c.id === commissionId ? { ...c, status: 'paid', paidAt, paymentReference, receiptCode } : c,
      ),
      financialTransactions: txRecord ? [txRecord, ...prev.financialTransactions] : prev.financialTransactions,
    }));

    await appendActivityLog('commission_paid', 'commission', commissionId, `Registrou pagamento da comissão ${comm.orderNumber} (${paymentReference} / ${receiptCode}).`);
  };

  const saveCommissionSettings = async (nextSettings: CommissionSettings, recalculatePending: boolean) => {
    if (currentUser?.role !== 'admin') return;
    if (authMode === 'firebase') {
      try {
        const { id: _csId, ...commSettingsData } = nextSettings;
        await setDoc(doc(db, 'commissionSettings', 'default'), stripUndefined({ ...commSettingsData, updatedBy: currentUser.displayName, updatedAt: serverTimestamp() }));
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'commissionSettings/default');
      }
    }
    setData((prev) => {
      if (!recalculatePending) return { ...prev, commissionSettings: nextSettings };
      const updatedCommissions = prev.commissions.map((c) => {
        if (c.status !== 'pending') return c;
        const sale = prev.sales.find((s) => s.id === c.saleId);
        const seller = prev.sellers.find((s) => s.id === c.sellerId);
        const product = sale ? prev.products.find((p) => p.id === sale.productId) : undefined;
        if (!sale || !seller) return c;
        const monthlyPaid = prev.sales
          .filter((s) => s.sellerId === seller.id && getMonthKey(s.saleDate) === c.periodMonth && isSaleCommissionEligible(s.orderStatus, s.paymentStatus))
          .reduce((acc, s) => acc + s.totalAmount, 0);
        const recalc = calculateSaleCommission({
          totalAmount: sale.totalAmount,
          orderStatus: sale.orderStatus,
          paymentStatus: sale.paymentStatus,
          seller,
          product,
          sellerMonthlyPaidRevenue: monthlyPaid,
          settings: nextSettings,
        });
        return { ...c, ratePercent: recalc.ratePercent, fixedBonus: recalc.fixedBonus, tierBonus: recalc.tierBonus, totalCommission: recalc.totalCommission };
      });
      return { ...prev, commissionSettings: nextSettings, commissions: updatedCommissions };
    });
    await appendActivityLog('commission_rules_updated', 'commissionSettings', 'default', `Atualizou regras de comissão (${nextSettings.mode}).`);
  };

  const saveNotificationSettings = async (settings: NotificationSettings) => {
    if (authMode === 'firebase') {
      try {
        const { id: _nsId, ...notifSettingsData } = settings;
        await setDoc(doc(db, 'notificationSettings', 'default'), stripUndefined({ ...notifSettingsData, updatedAt: serverTimestamp() }));
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'notificationSettings/default');
      }
    }
    setData((prev) => ({ ...prev, notificationSettings: settings }));
    await appendActivityLog('notification_settings_updated', 'notificationSettings', 'default', 'Atualizou canais e agendamentos de E-mail e WhatsApp.');
  };

  const triggerNotification = async (channel: 'email' | 'whatsapp', eventType: string, recipient: string, seller?: Seller) => {
    const sellerRevenue = seller
      ? data.sales.filter((s) => s.sellerId === seller.id && getMonthKey(s.saleDate) === filters.monthKey && isSaleValidForRevenue(s.orderStatus)).reduce((acc, s) => acc + s.totalAmount, 0)
      : undefined;
    const sellerComm = seller
      ? data.commissions.filter((c) => c.sellerId === seller.id && c.periodMonth === filters.monthKey && c.status !== 'cancelled').reduce((acc, c) => acc + c.totalCommission, 0)
      : undefined;
    const preview = buildNotificationPreview({ eventType, seller, revenue: sellerRevenue, goal: seller?.monthlyGoal, commissionTotal: sellerComm });
    const logEntry: NotificationLog = {
      id: makeId('nlog'),
      channel,
      eventType,
      recipient,
      subject: preview.subject,
      messagePreview: preview.message,
      status: authMode === 'demo' ? 'simulated' : 'queued',
      sentAt: new Date().toISOString().slice(0, 16),
    };
    if (authMode === 'firebase') {
      try {
        const { id: _nlId, ...notifLogData } = logEntry;
        await setDoc(doc(db, 'notificationLogs', logEntry.id), stripUndefined({ ...notifLogData, createdAt: serverTimestamp() }));
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `notificationLogs/${logEntry.id}`);
      }
    }
    setData((prev) => ({ ...prev, notificationLogs: [logEntry, ...prev.notificationLogs].slice(0, 50) }));
  };

  const deleteNotificationLog = async (logId: string) => {
    if (currentUser?.role !== 'admin' && currentUser?.role !== 'manager') return;
    if (authMode === 'firebase' && currentUser?.role === 'admin') {
      try {
        await deleteDoc(doc(db, 'notificationLogs', logId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `notificationLogs/${logId}`);
      }
    }
    setData((prev) => ({ ...prev, notificationLogs: prev.notificationLogs.filter((l) => l.id !== logId) }));
  };

  const saveOpportunity = async (oppInput: Omit<Opportunity, 'id'> & { id?: string }) => {
    const id = oppInput.id || makeId('opp');
    const existing = data.opportunities.find((o) => o.id === id);
    const record: Opportunity = {
      ...oppInput,
      id,
      companyId: oppInput.companyId ?? existing?.companyId ?? activeCompanyId,
      isDemoData: authMode === 'demo',
    };
    if (authMode === 'firebase') {
      try {
        const { id: _oppDocId, ...oppWithoutId } = record;
        const payload = stripUndefined({ ...oppWithoutId, updatedAt: serverTimestamp() });
        if (existing) await updateDoc(doc(db, 'opportunities', id), payload);
        else await setDoc(doc(db, 'opportunities', id), { ...payload, createdAt: serverTimestamp() });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `opportunities/${id}`);
      }
    }
    setData((prev) => ({
      ...prev,
      opportunities: existing ? prev.opportunities.map((o) => (o.id === id ? record : o)) : [record, ...prev.opportunities],
    }));
  };

  const updateUserRole = async (
    userId: string,
    role: UserRole,
    status: 'active' | 'inactive',
    sellerId?: string,
    maxDiscountPercent?: number,
  ) => {
    if (currentUser?.role !== 'admin') return;
    if (authMode === 'firebase') {
      try {
        await updateDoc(doc(db, 'users', userId), stripUndefined({
          role,
          status,
          sellerId,
          maxDiscountPercent,
          updatedAt: serverTimestamp(),
        }));
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
      }
    }
    setData((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === userId
          ? {
              ...u,
              role,
              status,
              sellerId: sellerId ?? u.sellerId,
              maxDiscountPercent: maxDiscountPercent ?? u.maxDiscountPercent,
            }
          : u,
      ),
    }));
    await appendActivityLog('user_role_updated', 'user', userId, `Alterou permissão do usuário para ${role} (${status}).`);
  };

  // --- ERP MODULE ACTIONS ---

  const saveCompany = async (compInput: Omit<Company, 'id'> & { id?: string }) => {
    if (currentUser?.role !== 'admin') throw new Error('Somente o Administrador pode gerenciar empresas.');
    const id = compInput.id || makeId('comp');
    const existing = data.companies.find((c) => c.id === id);
    const record: Company = {
      ...compInput,
      id,
      ownerUid: existing?.ownerUid ?? compInput.ownerUid ?? (authMode === 'firebase' ? firebaseUser?.uid : undefined),
      createdAt: existing?.createdAt ?? new Date().toISOString().slice(0, 10),
      isDemoData: authMode === 'demo',
    };
    await persistErpDoc('companies', id, record as unknown as Record<string, unknown>, Boolean(existing));
    setData((prev) => ({
      ...prev,
      companies: existing ? prev.companies.map((c) => (c.id === id ? record : c)) : [record, ...prev.companies],
    }));
    await appendActivityLog('company_saved', 'company', id, `${existing ? 'Atualizou' : 'Cadastrou'} empresa ${record.name}.`);
  };

  const registerTenantCompany = async (compInput: Omit<Company, 'id' | 'ownerUid'>): Promise<string> => {
    const companyId = makeId('comp');
    const today = new Date().toISOString().slice(0, 10);
    const record: Company = {
      ...compInput,
      id: companyId,
      ownerUid: firebaseUser?.uid,
      status: 'active',
      createdAt: today,
      isDemoData: authMode === 'demo',
    };

    if (authMode === 'firebase' && firebaseUser) {
      const batch = writeBatch(db);
      const companyRef = doc(db, 'companies', companyId);
      const userRef = doc(db, 'users', firebaseUser.uid);
      batch.set(
        companyRef,
        stripUndefined({
          ...record,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
      batch.update(userRef, {
        companyId,
        role: 'admin',
        displayName: currentUser?.displayName || firebaseUser.displayName || firebaseUser.email || 'Administrador',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      // Seed default cash account & primary financial category for the new tenant
      try {
        const defaultAccId = makeId('acc');
        const defaultCatId = makeId('cat');
        await setDoc(doc(db, 'bankAccounts', defaultAccId), {
          id: defaultAccId,
          companyId,
          bankName: 'Mercado Pago / Caixa',
          accountName: 'Conta Principal',
          accountType: 'digital',
          initialBalance: 0,
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'financialCategories', defaultCatId), {
          id: defaultCatId,
          companyId,
          name: 'Receita de Vendas',
          kind: 'income',
          color: '#10b981',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking seed
      }

      setNeedsCompanyOnboarding(false);
      await loadFirebaseWorkspace(firebaseUser);
      return companyId;
    }

    // Demo fallback
    setData((prev) => ({ ...prev, companies: [record, ...prev.companies] }));
    setActiveCompanyId(companyId);
    setNeedsCompanyOnboarding(false);
    return companyId;
  };

  const syncMpIntegrationMeta = async (companyId: string, status: MercadoPagoConnectionStatus): Promise<void> => {
    if (authMode !== 'firebase' || !currentUser || !['admin', 'manager'].includes(currentUser.role)) return;
    if (!companyId || companyId === 'comp_pending') return;
    try {
      const ref = doc(db, 'mpIntegrations', companyId);
      const snap = await getDoc(ref);
      const payload = stripUndefined({
        companyId,
        status: status.connectionState,
        environment: status.environment === 'production' ? 'production' : 'sandbox',
        mpUserId: status.mpUserId ?? null,
        mpNickname: status.mpNickname ?? null,
        mpEmail: status.mpEmail ?? null,
        connectedAt: status.connectedAt ?? null,
        expiresAt: status.expiresAt ? new Date(status.expiresAt).toISOString() : null,
        lastRefreshAt: status.lastRefreshAt ?? null,
        lastTestedAt: status.lastTestedAt ?? null,
        lastError: status.lastError ?? null,
        updatedBy: currentUser.uid,
        updatedAt: serverTimestamp(),
      });
      if (snap.exists()) {
        await updateDoc(ref, payload);
      } else {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      }
    } catch {
      // Non-blocking metadata sync (tokens never live in Firestore)
    }
  };

  const toggleCompanyStatus = async (companyId: string) => {
    if (currentUser?.role !== 'admin') throw new Error('Somente o Administrador pode alterar o status de empresas.');
    const target = data.companies.find((c) => c.id === companyId);
    if (!target) return;
    const nextStatus: Company['status'] = target.status === 'active' ? 'inactive' : 'active';
    const updated: Company = { ...target, status: nextStatus };
    await persistErpDoc('companies', companyId, updated as unknown as Record<string, unknown>, true);
    setData((prev) => ({
      ...prev,
      companies: prev.companies.map((c) => (c.id === companyId ? updated : c)),
    }));
    await appendActivityLog(
      'company_status_toggled',
      'company',
      companyId,
      `${nextStatus === 'active' ? 'Reativou' : 'Desativou'} empresa ${target.tradeName || target.name}.`,
    );
  };

  const saveRolePermission = async (permission: RolePermission) => {
    if (currentUser?.role !== 'admin') throw new Error('Somente o Administrador pode editar permissões.');
    if (authMode === 'firebase') {
      try {
        await setDoc(
          doc(db, 'rolePermissions', permission.role),
          stripUndefined({ ...permission, updatedAt: serverTimestamp() }),
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `rolePermissions/${permission.role}`);
      }
    }
    setData((prev) => ({
      ...prev,
      rolePermissions: prev.rolePermissions.some((p) => p.role === permission.role)
        ? prev.rolePermissions.map((p) => (p.role === permission.role ? permission : p))
        : [...prev.rolePermissions, permission],
    }));
    await appendActivityLog('role_permission_updated', 'permission', permission.role, `Atualizou permissões do perfil ${permission.role} (limite desconto: ${permission.maxDiscountPercent}%).`);
  };

  const saveBankAccount = async (input: Omit<BankAccount, 'id' | 'companyId' | 'createdAt'> & { id?: string }) => {
    const id = input.id || makeId('acc');
    const existing = data.bankAccounts.find((a) => a.id === id);
    const record: BankAccount = {
      ...input,
      id,
      companyId: activeCompanyId,
      createdAt: existing?.createdAt ?? new Date().toISOString().slice(0, 10),
      isDemoData: authMode === 'demo',
    };
    await persistErpDoc('bankAccounts', id, record as unknown as Record<string, unknown>, Boolean(existing));
    setData((prev) => ({
      ...prev,
      bankAccounts: existing ? prev.bankAccounts.map((a) => (a.id === id ? record : a)) : [record, ...prev.bankAccounts],
    }));
    await appendActivityLog(existing ? 'account_updated' : 'account_created', 'bankAccount', id, `${existing ? 'Atualizou' : 'Cadastrou'} conta financeira ${record.accountName} (${record.bankName}).`);
  };

  const saveFinancialCategory = async (catInput: Omit<FinancialCategory, 'id' | 'companyId'> & { id?: string }) => {
    const id = catInput.id || makeId('cat');
    const existing = data.financialCategories.find((c) => c.id === id);
    const record: FinancialCategory = {
      ...catInput,
      id,
      companyId: activeCompanyId,
      isDemoData: authMode === 'demo',
    };
    await persistErpDoc('financialCategories', id, record as unknown as Record<string, unknown>, Boolean(existing));
    setData((prev) => ({
      ...prev,
      financialCategories: existing
        ? prev.financialCategories.map((c) => (c.id === id ? record : c))
        : [...prev.financialCategories, record],
    }));
    await appendActivityLog('category_saved', 'financialCategory', id, `Salvou categoria financeira ${record.name}.`);
  };

  const saveFinancialTransaction = async (
    input: Omit<FinancialTransaction, 'id' | 'companyId' | 'createdBy' | 'createdAt' | 'reconciled'> & { id?: string; reconciled?: boolean },
  ) => {
    const id = input.id || makeId('tx');
    const existing = data.financialTransactions.find((t) => t.id === id);
    if (input.idempotencyKey && !existing) {
      const dup = data.financialTransactions.find((t) => t.idempotencyKey === input.idempotencyKey);
      if (dup) return;
    }
    const record: FinancialTransaction = {
      ...input,
      id,
      companyId: activeCompanyId,
      reconciled: input.reconciled ?? existing?.reconciled ?? false,
      createdBy: existing?.createdBy ?? currentUser?.displayName ?? 'Sistema',
      createdAt: existing?.createdAt ?? new Date().toISOString().slice(0, 10),
      isDemoData: authMode === 'demo',
    };
    await persistErpDoc('financialTransactions', id, record as unknown as Record<string, unknown>, Boolean(existing));
    setData((prev) => ({
      ...prev,
      financialTransactions: existing
        ? prev.financialTransactions.map((t) => (t.id === id ? record : t))
        : [record, ...prev.financialTransactions],
    }));
    await appendActivityLog(
      existing ? 'transaction_updated' : 'transaction_created',
      'financialTransaction',
      id,
      `${existing ? 'Atualizou' : 'Lançou'} ${record.type === 'income' ? 'receita' : 'despesa'} "${record.description}" (R$ ${record.amount.toFixed(2)}).`,
    );
  };

  const settleTransaction = async (transactionId: string, paidAt: string, accountId?: string) => {
    const tx = data.financialTransactions.find((t) => t.id === transactionId);
    if (!tx) return;
    const acc = accountId ? data.bankAccounts.find((a) => a.id === accountId) : undefined;
    const updated: FinancialTransaction = {
      ...tx,
      status: 'paid',
      paidAt: paidAt.slice(0, 10),
      accountId: acc?.id ?? tx.accountId,
      accountName: acc?.accountName ?? tx.accountName,
    };
    await persistErpDoc('financialTransactions', transactionId, updated as unknown as Record<string, unknown>, true);
    setData((prev) => ({
      ...prev,
      financialTransactions: prev.financialTransactions.map((t) => (t.id === transactionId ? updated : t)),
      expenses: tx.originModule === 'expense_ocr' && tx.originId
        ? prev.expenses.map((e) => (e.id === tx.originId ? { ...e, status: 'paid' } : e))
        : prev.expenses,
    }));
    await appendActivityLog('transaction_settled', 'financialTransaction', transactionId, `Liquidou lançamento "${tx.description}" em ${paidAt}.`);
  };

  const toggleReconcileTransaction = async (transactionId: string) => {
    const tx = data.financialTransactions.find((t) => t.id === transactionId);
    if (!tx || (tx.status !== 'paid' && tx.status !== 'reconciled')) return;
    const nextRec = !tx.reconciled;
    const updated: FinancialTransaction = {
      ...tx,
      reconciled: nextRec,
      status: nextRec ? 'reconciled' : 'paid',
      reconciledAt: nextRec ? new Date().toISOString().slice(0, 10) : undefined,
    };
    await persistErpDoc('financialTransactions', transactionId, updated as unknown as Record<string, unknown>, true);
    setData((prev) => ({
      ...prev,
      financialTransactions: prev.financialTransactions.map((t) => (t.id === transactionId ? updated : t)),
    }));
    await appendActivityLog('transaction_reconciled', 'financialTransaction', transactionId, `${nextRec ? 'Conciliou' : 'Desconciliou'} lançamento "${tx.description}".`);
  };

  const transferBetweenAccounts = async (params: {
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    date: string;
    description: string;
  }) => {
    const fromAcc = data.bankAccounts.find((a) => a.id === params.fromAccountId);
    const toAcc = data.bankAccounts.find((a) => a.id === params.toAccountId);
    if (!fromAcc || !toAcc || fromAcc.id === toAcc.id || params.amount <= 0) {
      throw new Error('Selecione contas distintas e informe um valor positivo.');
    }
    const transferRef = makeId('trf');
    const outTx: FinancialTransaction = {
      id: makeId('tx'),
      companyId: activeCompanyId,
      type: 'transfer_out',
      status: 'paid',
      categoryId: 'cat_transfer',
      categoryName: 'Transferência entre Contas',
      accountId: fromAcc.id,
      accountName: fromAcc.accountName,
      counterpartyAccountId: toAcc.id,
      counterpartyName: toAcc.accountName,
      description: params.description || `Transferência para ${toAcc.accountName}`,
      amount: roundCurrency(params.amount),
      issueDate: params.date,
      dueDate: params.date,
      paidAt: params.date,
      paymentMethod: 'transfer',
      originModule: 'transfer',
      originId: transferRef,
      idempotencyKey: `transfer_out:${transferRef}`,
      reconciled: true,
      reconciledAt: params.date,
      createdBy: currentUser?.displayName ?? 'Sistema',
      createdAt: new Date().toISOString().slice(0, 10),
      isDemoData: authMode === 'demo',
    };
    const inTx: FinancialTransaction = {
      ...outTx,
      id: makeId('tx'),
      type: 'transfer_in',
      accountId: toAcc.id,
      accountName: toAcc.accountName,
      counterpartyAccountId: fromAcc.id,
      counterpartyName: fromAcc.accountName,
      description: params.description || `Transferência recebida de ${fromAcc.accountName}`,
      idempotencyKey: `transfer_in:${transferRef}`,
    };
    await Promise.all([
      persistErpDoc('financialTransactions', outTx.id, outTx as unknown as Record<string, unknown>, false),
      persistErpDoc('financialTransactions', inTx.id, inTx as unknown as Record<string, unknown>, false),
    ]);
    setData((prev) => ({ ...prev, financialTransactions: [inTx, outTx, ...prev.financialTransactions] }));
    await appendActivityLog('account_transfer', 'transfer', transferRef, `Transferiu R$ ${outTx.amount.toFixed(2)} de ${fromAcc.accountName} para ${toAcc.accountName}.`);
  };

  const saveExpense = async (
    input: Omit<ExpenseRecord, 'id' | 'companyId' | 'createdBy' | 'createdAt' | 'linkedTransactionId'> & { id?: string },
    allowDuplicate = false,
  ): Promise<{ ok: boolean; error?: string; duplicateReason?: string }> => {
    if (!allowDuplicate && !input.id) {
      const check = detectDuplicateExpense(
        {
          supplierName: input.supplierName,
          supplierTaxId: input.supplierTaxId,
          documentNumber: input.documentNumber,
          issueDate: input.issueDate,
          totalAmount: input.totalAmount,
          fileHash: input.fileHash,
        },
        data.expenses,
      );
      if (check.duplicate) {
        return { ok: false, duplicateReason: check.reason };
      }
    }

    const id = input.id || makeId('exp');
    const txId = makeId('tx');
    const record: ExpenseRecord = {
      ...input,
      id,
      companyId: activeCompanyId,
      linkedTransactionId: txId,
      createdBy: currentUser?.displayName ?? 'Sistema',
      createdAt: new Date().toISOString().slice(0, 10),
      isDemoData: authMode === 'demo',
    };

    const txRecord: FinancialTransaction = {
      id: txId,
      companyId: activeCompanyId,
      type: 'expense',
      status: input.status,
      categoryId: input.categoryId,
      categoryName: input.categoryName,
      accountId: input.accountId,
      accountName: input.accountName,
      counterpartyName: input.supplierName,
      description: `${input.documentNumber ? `[${input.documentNumber}] ` : ''}${input.supplierName}`,
      amount: roundCurrency(input.totalAmount),
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      paidAt: input.status === 'paid' ? input.issueDate : undefined,
      paymentMethod: input.paymentMethod,
      expenseKind: input.expenseKind,
      originModule: 'expense_ocr',
      originId: id,
      idempotencyKey: `expense:${id}`,
      reconciled: false,
      notes: input.notes,
      createdBy: currentUser?.displayName ?? 'Sistema',
      createdAt: new Date().toISOString().slice(0, 10),
      isDemoData: authMode === 'demo',
    };

    let docRecord: DocumentRecord | null = null;
    if (input.fileId && input.fileName) {
      docRecord = {
        id: makeId('doc'),
        companyId: activeCompanyId,
        title: `Despesa ${input.documentNumber || input.supplierName}`,
        category: 'receipt',
        fileName: input.fileName,
        mimeType: input.fileMimeType ?? 'application/octet-stream',
        sizeBytes: 0,
        fileHash: input.fileHash,
        storageKey: input.fileId,
        storageProvider: 'local_indexeddb',
        supplierName: input.supplierName,
        linkedEntityType: 'expense',
        linkedEntityId: id,
        linkedEntityLabel: input.documentNumber || input.supplierName,
        documentDate: input.issueDate,
        uploadedBy: currentUser?.displayName ?? 'Sistema',
        createdAt: new Date().toISOString().slice(0, 10),
        isDemoData: authMode === 'demo',
      };
    }

    await persistErpDoc('expenses', id, record as unknown as Record<string, unknown>, false);
    await persistErpDoc('financialTransactions', txId, txRecord as unknown as Record<string, unknown>, false);
    if (docRecord) {
      await persistErpDoc('documents', docRecord.id, docRecord as unknown as Record<string, unknown>, false);
    }

    setData((prev) => ({
      ...prev,
      expenses: [record, ...prev.expenses],
      financialTransactions: [txRecord, ...prev.financialTransactions],
      documents: docRecord ? [docRecord, ...prev.documents] : prev.documents,
    }));

    await appendActivityLog(
      'expense_created',
      'expense',
      id,
      `Registrou despesa (${input.entryMode}) de ${input.supplierName} — R$ ${input.totalAmount.toFixed(2)}.`,
    );
    return { ok: true };
  };

  const saveSupplier = async (input: Omit<Supplier, 'id' | 'companyId' | 'createdAt'> & { id?: string }) => {
    const id = input.id || makeId('sup');
    const existing = data.suppliers.find((s) => s.id === id);
    const record: Supplier = {
      ...input,
      id,
      companyId: activeCompanyId,
      createdAt: existing?.createdAt ?? new Date().toISOString().slice(0, 10),
      isDemoData: authMode === 'demo',
    };
    await persistErpDoc('suppliers', id, record as unknown as Record<string, unknown>, Boolean(existing));
    setData((prev) => ({
      ...prev,
      suppliers: existing ? prev.suppliers.map((s) => (s.id === id ? record : s)) : [record, ...prev.suppliers],
    }));
    await appendActivityLog('supplier_saved', 'supplier', id, `${existing ? 'Atualizou' : 'Cadastrou'} fornecedor ${record.name}.`);
  };

  const savePurchaseOrder = async (params: {
    id?: string;
    orderNumber: string;
    supplierId: string;
    status: 'draft' | 'ordered';
    items: Array<{ productId: string; quantity: number; unitPurchasePrice: number }>;
    discountReceived: number;
    freightCost: number;
    taxAndExtraCosts: number;
    paymentMethod: ErpPaymentMethod;
    installments: number;
    firstDueDate: string;
    accountId: string;
    issueDate: string;
    notes?: string;
  }) => {
    const supplier = data.suppliers.find((s) => s.id === params.supplierId);
    if (!supplier) throw new Error('Selecione um fornecedor válido.');
    const enrichedItems = params.items
      .map((i) => {
        const prod = data.products.find((p) => p.id === i.productId);
        if (!prod) return null;
        return { productId: prod.id, productName: prod.name, sku: prod.sku, quantity: i.quantity, unitPurchasePrice: i.unitPurchasePrice };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (enrichedItems.length === 0) throw new Error('Inclua ao menos um produto na compra.');
    const allocated = allocatePurchaseCosts({
      items: enrichedItems,
      discountReceived: params.discountReceived,
      freightCost: params.freightCost,
      taxAndExtraCosts: params.taxAndExtraCosts,
    });

    const id = params.id || makeId('po');
    const existing = data.purchaseOrders.find((p) => p.id === id);
    const record: PurchaseOrder = {
      id,
      companyId: activeCompanyId,
      orderNumber: params.orderNumber,
      supplierId: supplier.id,
      supplierName: supplier.name,
      status: params.status,
      items: allocated.items,
      subtotal: allocated.subtotal,
      discountReceived: params.discountReceived,
      freightCost: params.freightCost,
      taxAndExtraCosts: params.taxAndExtraCosts,
      totalAmount: allocated.totalAmount,
      paymentMethod: params.paymentMethod,
      installments: Math.max(1, params.installments),
      firstDueDate: params.firstDueDate,
      accountId: params.accountId,
      issueDate: params.issueDate,
      notes: params.notes,
      createdBy: existing?.createdBy ?? currentUser?.displayName ?? 'Sistema',
      createdAt: existing?.createdAt ?? new Date().toISOString().slice(0, 10),
      isDemoData: authMode === 'demo',
    };

    await persistErpDoc('purchaseOrders', id, record as unknown as Record<string, unknown>, Boolean(existing));
    setData((prev) => ({
      ...prev,
      purchaseOrders: existing
        ? prev.purchaseOrders.map((p) => (p.id === id ? record : p))
        : [record, ...prev.purchaseOrders],
    }));
    await appendActivityLog('purchase_saved', 'purchaseOrder', id, `Salvou ordem de compra ${record.orderNumber} (${record.supplierName}) — aguardando recebimento.`);
  };

  const receivePurchaseOrder = async (purchaseId: string): Promise<{ ok: boolean; error?: string }> => {
    const order = data.purchaseOrders.find((p) => p.id === purchaseId);
    if (!order) return { ok: false, error: 'Compra não encontrada.' };
    if (order.status === 'received') return { ok: false, error: 'Este recebimento já foi confirmado anteriormente.' };
    if (order.status === 'cancelled') return { ok: false, error: 'Compra cancelada não pode ser recebida.' };

    const today = new Date().toISOString().slice(0, 10);
    const receivedOrder: PurchaseOrder = {
      ...order,
      status: 'received',
      receivedAt: today,
      receivedBy: currentUser?.displayName ?? 'Sistema',
    };

    const newStockMovements: StockMovement[] = [];
    const updatedProducts = data.products.map((p) => {
      const line = order.items.find((i) => i.productId === p.id);
      if (!line) return p;

      const stockKey = `po_stock:${order.id}:${p.id}`;
      if (data.stockMovements.some((m) => m.idempotencyKey === stockKey)) return p;

      const prevStock = p.stockQty ?? 0;
      const newStock = prevStock + line.quantity;
      const fin = calculateProductFinancials(line.unitPurchasePrice, line.allocatedExtraCost, p.unitPrice);

      newStockMovements.push({
        id: makeId('sm'),
        companyId: activeCompanyId,
        productId: p.id,
        productName: p.name,
        type: 'in_purchase',
        quantity: line.quantity,
        previousStock: prevStock,
        newStock,
        unitCost: line.totalUnitCost,
        originId: order.id,
        idempotencyKey: stockKey,
        reason: `Recebimento da compra ${order.orderNumber} (${order.supplierName})`,
        createdBy: currentUser?.displayName ?? 'Sistema',
        createdAt: today,
        isDemoData: authMode === 'demo',
      });

      const historyEntry = {
        at: today,
        by: currentUser?.displayName ?? 'Sistema',
        reason: `Recebimento ${order.orderNumber}`,
        purchasePrice: line.unitPurchasePrice,
        additionalCosts: line.allocatedExtraCost,
        totalCost: fin.totalCost,
        unitPrice: p.unitPrice,
        grossMarginPercent: fin.grossMarginPercent,
      };

      const suppliersList = [...(p.suppliers ?? [])];
      const supIdx = suppliersList.findIndex((s) => s.supplierId === order.supplierId);
      const supOpt = {
        supplierId: order.supplierId,
        supplierName: order.supplierName,
        purchasePrice: line.unitPurchasePrice,
        lastUpdatedAt: today,
      };
      if (supIdx >= 0) suppliersList[supIdx] = supOpt;
      else suppliersList.push(supOpt);

      return {
        ...p,
        stockQty: newStock,
        purchasePrice: line.unitPurchasePrice,
        additionalCosts: line.allocatedExtraCost,
        totalCost: fin.totalCost,
        grossProfitUnit: fin.grossProfitUnit,
        grossMarginPercent: fin.grossMarginPercent,
        suppliers: suppliersList,
        costHistory: [historyEntry, ...(p.costHistory ?? [])].slice(0, 30),
      };
    });

    // Generate Accounts Payable installments (Idempotent)
    const acc = data.bankAccounts.find((a) => a.id === order.accountId) ?? resolveDefaultAccount(data.bankAccounts, activeCompanyId, false);
    const installmentCount = Math.max(1, order.installments);
    const basePart = roundCurrency(order.totalAmount / installmentCount);
    const newPayables: FinancialTransaction[] = [];

    if (acc) {
      for (let i = 1; i <= installmentCount; i++) {
        const key = `purchase_payable:${order.id}:${i}`;
        if (data.financialTransactions.some((t) => t.idempotencyKey === key)) continue;
        const dueDt = new Date(`${order.firstDueDate}T12:00:00`);
        dueDt.setMonth(dueDt.getMonth() + (i - 1));
        const amt = i === installmentCount ? roundCurrency(order.totalAmount - basePart * (installmentCount - 1)) : basePart;

        newPayables.push({
          id: makeId('tx'),
          companyId: activeCompanyId,
          type: 'expense',
          status: 'pending',
          categoryId: 'cat_cogs',
          categoryName: 'CMV / Compra de Mercadorias',
          accountId: acc.id,
          accountName: acc.accountName,
          counterpartyName: order.supplierName,
          description: `Compra ${order.orderNumber} (Parcela ${i}/${installmentCount})`,
          amount: Math.max(0, amt),
          issueDate: today,
          dueDate: dueDt.toISOString().slice(0, 10),
          paymentMethod: order.paymentMethod,
          expenseKind: 'variable',
          originModule: 'purchase',
          originId: order.id,
          idempotencyKey: key,
          reconciled: false,
          createdBy: currentUser?.displayName ?? 'Sistema',
          createdAt: today,
          isDemoData: authMode === 'demo',
        });
      }
    }

    await persistErpDoc('purchaseOrders', order.id, receivedOrder as unknown as Record<string, unknown>, true);
    for (const sm of newStockMovements) await persistErpDoc('stockMovements', sm.id, sm as unknown as Record<string, unknown>, false);
    for (const tx of newPayables) await persistErpDoc('financialTransactions', tx.id, tx as unknown as Record<string, unknown>, false);

    setData((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((p) => (p.id === order.id ? receivedOrder : p)),
      products: updatedProducts,
      stockMovements: [...newStockMovements, ...prev.stockMovements],
      financialTransactions: [...newPayables, ...prev.financialTransactions],
    }));

    await appendActivityLog(
      'purchase_received',
      'purchaseOrder',
      order.id,
      `Confirmou recebimento de ${order.orderNumber}: estoque e custos atualizados; ${newPayables.length} título(s) a pagar gerado(s).`,
    );
    return { ok: true };
  };

  // --- POS / PDV ACTIONS ---

  const openCashRegister = async (params: { registerName: string; accountId: string; openingAmount: number }) => {
    const id = makeId('cx');
    const now = new Date().toISOString().slice(0, 16);
    const session: CashRegisterSession = {
      id,
      companyId: activeCompanyId,
      registerName: params.registerName || 'Caixa PDV 01',
      operatorUid: currentUser?.uid ?? 'op',
      operatorName: currentUser?.displayName ?? 'Operador',
      accountId: params.accountId,
      status: 'open',
      openingAmount: roundCurrency(params.openingAmount),
      expectedCashAmount: roundCurrency(params.openingAmount),
      openedAt: now,
      movements: [
        {
          id: makeId('cm'),
          type: 'opening',
          amount: roundCurrency(params.openingAmount),
          reason: 'Abertura de caixa',
          by: currentUser?.displayName ?? 'Operador',
          at: now,
        },
      ],
      isDemoData: authMode === 'demo',
    };
    await persistErpDoc('cashRegisterSessions', id, session as unknown as Record<string, unknown>, false);
    setData((prev) => ({ ...prev, cashRegisterSessions: [session, ...prev.cashRegisterSessions] }));
    await appendActivityLog('cash_opened', 'cashRegister', id, `Abriu caixa "${session.registerName}" com R$ ${session.openingAmount.toFixed(2)}.`);
  };

  const recordCashMovement = async (params: { sessionId: string; type: 'supply' | 'bleed'; amount: number; reason: string }) => {
    const session = data.cashRegisterSessions.find((s) => s.id === params.sessionId);
    if (!session || session.status !== 'open') return;
    const mov = {
      id: makeId('cm'),
      type: params.type,
      amount: roundCurrency(params.amount),
      reason: params.reason || (params.type === 'supply' ? 'Suprimento de caixa' : 'Sangria de caixa'),
      by: currentUser?.displayName ?? 'Operador',
      at: new Date().toISOString().slice(0, 16),
    };
    const nextMovs = [mov, ...session.movements];
    const updated: CashRegisterSession = {
      ...session,
      movements: nextMovs,
      expectedCashAmount: computeExpectedDrawerCash({ ...session, movements: nextMovs }),
    };
    await persistErpDoc('cashRegisterSessions', session.id, updated as unknown as Record<string, unknown>, true);
    setData((prev) => ({
      ...prev,
      cashRegisterSessions: prev.cashRegisterSessions.map((s) => (s.id === session.id ? updated : s)),
    }));
    await appendActivityLog(
      params.type === 'supply' ? 'cash_supply' : 'cash_bleed',
      'cashRegister',
      session.id,
      `${params.type === 'supply' ? 'Suprimento' : 'Sangria'} de R$ ${mov.amount.toFixed(2)} — ${mov.reason}.`,
    );
  };

  const closeCashRegister = async (params: { sessionId: string; countedAmount: number; notes?: string }) => {
    const session = data.cashRegisterSessions.find((s) => s.id === params.sessionId);
    if (!session || session.status !== 'open') return;
    const expected = computeExpectedDrawerCash(session);
    const now = new Date().toISOString().slice(0, 16);
    const updated: CashRegisterSession = {
      ...session,
      status: 'closed',
      closedAt: now,
      expectedCashAmount: expected,
      countedClosingAmount: roundCurrency(params.countedAmount),
      differenceAmount: roundCurrency(params.countedAmount - expected),
      movements: [
        {
          id: makeId('cm'),
          type: 'closing',
          amount: roundCurrency(params.countedAmount),
          reason: params.notes || 'Fechamento de caixa',
          by: currentUser?.displayName ?? 'Operador',
          at: now,
        },
        ...session.movements,
      ],
    };
    await persistErpDoc('cashRegisterSessions', session.id, updated as unknown as Record<string, unknown>, true);
    setData((prev) => ({
      ...prev,
      cashRegisterSessions: prev.cashRegisterSessions.map((s) => (s.id === session.id ? updated : s)),
    }));
    await appendActivityLog('cash_closed', 'cashRegister', session.id, `Fechou caixa "${session.registerName}" (Esperado: R$ ${expected.toFixed(2)} / Conferido: R$ ${params.countedAmount.toFixed(2)}).`);
  };

  const completePosSale = async (params: {
    sessionId: string;
    customerName: string;
    items: PosSaleRecord['items'];
    generalDiscountType: 'value' | 'percent';
    generalDiscountInput: number;
    payments: PosSplitPayment[];
  }): Promise<{ ok: boolean; error?: string; receipt?: PosSaleRecord }> => {
    const session = data.cashRegisterSessions.find((s) => s.id === params.sessionId && s.status === 'open');
    if (!session) return { ok: false, error: 'Abra um caixa antes de registrar vendas no PDV.' };
    if (params.items.length === 0) return { ok: false, error: 'Adicione ao menos um produto ao carrinho.' };

    const grossSubtotal = roundCurrency(params.items.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0));
    const itemsDiscountTotal = roundCurrency(params.items.reduce((acc, i) => acc + i.discountValue, 0));
    const afterItems = Math.max(0, grossSubtotal - itemsDiscountTotal);
    const generalDiscountValue =
      params.generalDiscountType === 'percent'
        ? Math.min(afterItems, roundCurrency((afterItems * params.generalDiscountInput) / 100))
        : Math.min(afterItems, roundCurrency(params.generalDiscountInput));
    const totalDiscount = roundCurrency(itemsDiscountTotal + generalDiscountValue);
    const totalAmount = Math.max(0, roundCurrency(grossSubtotal - totalDiscount));
    const effectiveDiscPct = grossSubtotal > 0 ? roundCurrency((totalDiscount / grossSubtotal) * 100) : 0;

    if (effectiveDiscPct > currentRolePermission.maxDiscountPercent) {
      return {
        ok: false,
        error: `Desconto de ${effectiveDiscPct.toFixed(1)}% excede o limite do seu perfil (${currentRolePermission.maxDiscountPercent}%). Solicite autorização gerencial.`,
      };
    }

    const payCheck = validatePosSplitPayments(params.payments, totalAmount);
    if (!payCheck.valid) return { ok: false, error: payCheck.error };

    const id = makeId('pos');
    const receiptNumber = `PDV-${new Date().getFullYear()}-${String(1001 + data.posSales.length).padStart(4, '0')}`;
    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);

    const receipt: PosSaleRecord = {
      id,
      companyId: activeCompanyId,
      receiptNumber,
      sessionId: session.id,
      operatorUid: currentUser?.uid ?? 'op',
      operatorName: currentUser?.displayName ?? 'Operador',
      customerName: params.customerName.trim() || 'Consumidor Final',
      items: params.items,
      grossSubtotal,
      itemsDiscountTotal,
      generalDiscountType: params.generalDiscountType,
      generalDiscountInput: params.generalDiscountInput,
      generalDiscountValue,
      totalDiscount,
      totalAmount,
      payments: params.payments,
      status: 'completed',
      createdAt: nowIso.slice(0, 16),
      isDemoData: authMode === 'demo',
    };

    // Update stock for each item
    const newStockMovs: StockMovement[] = [];
    const updatedProducts = data.products.map((p) => {
      const line = params.items.find((i) => i.productId === p.id);
      if (!line) return p;
      const prevQty = p.stockQty ?? 0;
      const newQty = Math.max(0, prevQty - line.quantity);
      newStockMovs.push({
        id: makeId('sm'),
        companyId: activeCompanyId,
        productId: p.id,
        productName: p.name,
        type: 'out_pos',
        quantity: -line.quantity,
        previousStock: prevQty,
        newStock: newQty,
        unitCost: p.totalCost ?? 0,
        originId: id,
        idempotencyKey: `pos_stock:${id}:${p.id}`,
        reason: `Venda PDV ${receiptNumber}`,
        createdBy: receipt.operatorName,
        createdAt: today,
        isDemoData: authMode === 'demo',
      });
      return { ...p, stockQty: newQty };
    });

    // Generate one FinancialTransaction per payment split
    const newTxs: FinancialTransaction[] = [];
    let cashInTotal = 0;
    params.payments.forEach((pay, idx) => {
      const acc = data.bankAccounts.find((a) => a.id === pay.accountId) ?? resolveDefaultAccount(data.bankAccounts, activeCompanyId, pay.method === 'cash');
      const isSettled = pay.method !== 'boleto' && pay.method !== 'store_credit';
      if (pay.method === 'cash') cashInTotal += pay.amount;

      newTxs.push({
        id: makeId('tx'),
        companyId: activeCompanyId,
        type: 'income',
        status: isSettled ? 'paid' : 'pending',
        categoryId: 'cat_pos',
        categoryName: 'Vendas PDV Balcão',
        accountId: acc?.id ?? session.accountId,
        accountName: acc?.accountName ?? 'Caixa Principal',
        counterpartyName: receipt.customerName,
        description: `Cupom ${receiptNumber} (${pay.method.toUpperCase()})`,
        amount: roundCurrency(pay.amount),
        issueDate: today,
        dueDate: today,
        paidAt: isSettled ? today : undefined,
        paymentMethod: pay.method,
        originModule: 'pos',
        originId: id,
        idempotencyKey: `pos_pay:${id}:${idx}`,
        reconciled: false,
        createdBy: receipt.operatorName,
        createdAt: today,
        isDemoData: authMode === 'demo',
      });
    });

    // Update cash drawer if cash was received
    let updatedSession = session;
    if (cashInTotal > 0) {
      const nextMovs = [
        {
          id: makeId('cm'),
          type: 'sale_cash' as const,
          amount: roundCurrency(cashInTotal),
          reason: `Recebimento em dinheiro — ${receiptNumber}`,
          by: receipt.operatorName,
          at: nowIso.slice(0, 16),
        },
        ...session.movements,
      ];
      updatedSession = {
        ...session,
        movements: nextMovs,
        expectedCashAmount: computeExpectedDrawerCash({ ...session, movements: nextMovs }),
      };
    }

    await persistErpDoc('posSales', id, receipt as unknown as Record<string, unknown>, false);
    for (const sm of newStockMovs) await persistErpDoc('stockMovements', sm.id, sm as unknown as Record<string, unknown>, false);
    for (const tx of newTxs) await persistErpDoc('financialTransactions', tx.id, tx as unknown as Record<string, unknown>, false);
    if (cashInTotal > 0) await persistErpDoc('cashRegisterSessions', session.id, updatedSession as unknown as Record<string, unknown>, true);

    setData((prev) => ({
      ...prev,
      posSales: [receipt, ...prev.posSales],
      products: updatedProducts,
      stockMovements: [...newStockMovs, ...prev.stockMovements],
      financialTransactions: [...newTxs, ...prev.financialTransactions],
      cashRegisterSessions: cashInTotal > 0
        ? prev.cashRegisterSessions.map((s) => (s.id === session.id ? updatedSession : s))
        : prev.cashRegisterSessions,
    }));

    await appendActivityLog('pos_sale_completed', 'posSale', id, `Confirmou venda PDV ${receiptNumber} (R$ ${totalAmount.toFixed(2)}) — estoque e financeiro atualizados.`);
    return { ok: true, receipt };
  };

  const cancelPosSale = async (posSaleId: string, reason: string): Promise<{ ok: boolean; error?: string }> => {
    if (!currentRolePermission.canCancelSales) {
      return { ok: false, error: 'Seu perfil não possui permissão para cancelar vendas do PDV.' };
    }
    const sale = data.posSales.find((s) => s.id === posSaleId);
    if (!sale || sale.status !== 'completed') return { ok: false, error: 'Venda inválida ou já cancelada.' };
    const today = new Date().toISOString().slice(0, 10);

    const restockMovs: StockMovement[] = [];
    const updatedProducts = data.products.map((p) => {
      const line = sale.items.find((i) => i.productId === p.id);
      if (!line) return p;
      const prevQty = p.stockQty ?? 0;
      const newQty = prevQty + line.quantity;
      restockMovs.push({
        id: makeId('sm'),
        companyId: activeCompanyId,
        productId: p.id,
        productName: p.name,
        type: 'in_return',
        quantity: line.quantity,
        previousStock: prevQty,
        newStock: newQty,
        unitCost: p.totalCost ?? 0,
        originId: posSaleId,
        idempotencyKey: `pos_cancel_stock:${posSaleId}:${p.id}`,
        reason: `Cancelamento PDV ${sale.receiptNumber}: ${reason}`,
        createdBy: currentUser?.displayName ?? 'Admin',
        createdAt: today,
        isDemoData: authMode === 'demo',
      });
      return { ...p, stockQty: newQty };
    });

    const updatedSale: PosSaleRecord = {
      ...sale,
      status: 'cancelled',
      cancelledAt: new Date().toISOString().slice(0, 16),
      cancelledBy: currentUser?.displayName ?? 'Admin',
      cancelReason: reason,
    };

    await persistErpDoc('posSales', posSaleId, updatedSale as unknown as Record<string, unknown>, true);
    setData((prev) => ({
      ...prev,
      posSales: prev.posSales.map((s) => (s.id === posSaleId ? updatedSale : s)),
      products: updatedProducts,
      stockMovements: [...restockMovs, ...prev.stockMovements],
      financialTransactions: prev.financialTransactions.map((t) =>
        t.originModule === 'pos' && t.originId === posSaleId ? { ...t, status: 'cancelled' } : t,
      ),
    }));
    await appendActivityLog('pos_sale_cancelled', 'posSale', posSaleId, `Cancelou cupom ${sale.receiptNumber}: ${reason}`);
    return { ok: true };
  };

  // --- RETURNS & EXCHANGES ---

  const createSaleReturn = async (params: {
    originType: 'sale' | 'pos';
    originId: string;
    resolution: 'refund' | 'store_credit' | 'exchange';
    reason: string;
    items: SaleReturnRecord['items'];
    accountId?: string;
    notes?: string;
  }): Promise<{ ok: boolean; error?: string; returnRecord?: SaleReturnRecord }> => {
    if (!currentRolePermission.canApproveReturns) {
      return {
        ok: false,
        error: 'Operação sensível: apenas Gerentes ou Administradores podem autorizar devoluções e trocas.',
      };
    }

    const validation = validateReturnItems({
      originId: params.originId,
      requestedItems: params.items,
      existingReturns: data.saleReturns,
    });
    if (!validation.valid) return { ok: false, error: validation.error };

    const activeItems = params.items.filter((i) => i.returnQuantity > 0);
    const totalAmount = roundCurrency(activeItems.reduce((acc, i) => acc + i.refundSubtotal, 0));
    const originSale = params.originType === 'sale' ? data.sales.find((s) => s.id === params.originId) : undefined;
    const originPos = params.originType === 'pos' ? data.posSales.find((s) => s.id === params.originId) : undefined;
    const originNumber = originSale?.orderNumber ?? originPos?.receiptNumber ?? params.originId;
    const customerName = originSale?.customerName ?? originPos?.customerName ?? 'Cliente';
    const today = new Date().toISOString().slice(0, 10);
    const id = makeId('ret');
    const returnNumber = `DEV-${new Date().getFullYear()}-${String(101 + data.saleReturns.length).padStart(3, '0')}`;

    const returnRecord: SaleReturnRecord = {
      id,
      companyId: activeCompanyId,
      returnNumber,
      originType: params.originType,
      originId: params.originId,
      originNumber,
      customerName,
      resolution: params.resolution,
      reason: params.reason,
      items: activeItems,
      totalAmount,
      accountId: params.accountId,
      authorizedBy: currentUser?.displayName ?? 'Admin',
      authorizedRole: currentUser?.role ?? 'admin',
      status: 'completed',
      notes: params.notes,
      createdBy: currentUser?.displayName ?? 'Admin',
      createdAt: new Date().toISOString().slice(0, 16),
      history: [
        {
          at: new Date().toISOString(),
          by: currentUser?.displayName ?? 'Admin',
          action: 'Devolução autorizada',
          details: `${params.resolution === 'refund' ? 'Estorno financeiro' : params.resolution === 'store_credit' ? 'Crédito em loja' : 'Troca de mercadoria'} — R$ ${totalAmount.toFixed(2)}.`,
        },
      ],
      isDemoData: authMode === 'demo',
    };

    const restockMovs: StockMovement[] = [];
    const updatedProducts = data.products.map((p) => {
      const line = activeItems.find((i) => i.productId === p.id && i.restock);
      if (!line) return p;
      const prevQty = p.stockQty ?? 0;
      const newQty = prevQty + line.returnQuantity;
      restockMovs.push({
        id: makeId('sm'),
        companyId: activeCompanyId,
        productId: p.id,
        productName: p.name,
        type: 'in_return',
        quantity: line.returnQuantity,
        previousStock: prevQty,
        newStock: newQty,
        unitCost: p.totalCost ?? 0,
        originId: id,
        idempotencyKey: `return_stock:${id}:${p.id}`,
        reason: `Devolução ${returnNumber} (Ref. ${originNumber})`,
        createdBy: currentUser?.displayName ?? 'Admin',
        createdAt: today,
        isDemoData: authMode === 'demo',
      });
      return { ...p, stockQty: newQty };
    });

    const acc = params.accountId
      ? data.bankAccounts.find((a) => a.id === params.accountId)
      : resolveDefaultAccount(data.bankAccounts, activeCompanyId, false);

    let finTx: FinancialTransaction | null = null;
    if (acc && totalAmount > 0 && params.resolution === 'refund') {
      finTx = {
        id: makeId('tx'),
        companyId: activeCompanyId,
        type: 'expense',
        status: 'paid',
        categoryId: 'cat_returns',
        categoryName: 'Devoluções e Estornos',
        accountId: acc.id,
        accountName: acc.accountName,
        counterpartyName: customerName,
        description: `Estorno ${returnNumber} — Origem ${originNumber}`,
        amount: totalAmount,
        issueDate: today,
        dueDate: today,
        paidAt: today,
        paymentMethod: 'transfer',
        expenseKind: 'variable',
        originModule: 'return',
        originId: id,
        idempotencyKey: `return_refund:${id}`,
        reconciled: false,
        createdBy: currentUser?.displayName ?? 'Admin',
        createdAt: today,
        isDemoData: authMode === 'demo',
      };
    }

    await persistErpDoc('saleReturns', id, returnRecord as unknown as Record<string, unknown>, false);
    if (finTx) await persistErpDoc('financialTransactions', finTx.id, finTx as unknown as Record<string, unknown>, false);
    for (const sm of restockMovs) await persistErpDoc('stockMovements', sm.id, sm as unknown as Record<string, unknown>, false);

    setData((prev) => ({
      ...prev,
      saleReturns: [returnRecord, ...prev.saleReturns],
      products: updatedProducts,
      stockMovements: [...restockMovs, ...prev.stockMovements],
      financialTransactions: finTx ? [finTx, ...prev.financialTransactions] : prev.financialTransactions,
    }));

    await appendActivityLog('sale_return_created', 'saleReturn', id, `Autorizou ${returnNumber} referente a ${originNumber} (R$ ${totalAmount.toFixed(2)}).`);
    return { ok: true, returnRecord };
  };

  // --- DOCUMENT CENTRAL ---

  const saveDocumentRecord = async (
    docInput: Omit<DocumentRecord, 'id' | 'companyId' | 'uploadedBy' | 'createdAt'> & { id?: string },
  ): Promise<DocumentRecord> => {
    const id = docInput.id || makeId('doc');
    const record: DocumentRecord = {
      ...docInput,
      id,
      companyId: activeCompanyId,
      uploadedBy: currentUser?.displayName ?? 'Sistema',
      createdAt: new Date().toISOString().slice(0, 10),
      isDemoData: authMode === 'demo',
    };
    await persistErpDoc('documents', id, record as unknown as Record<string, unknown>, Boolean(docInput.id));
    setData((prev) => ({
      ...prev,
      documents: docInput.id
        ? prev.documents.map((d) => (d.id === id ? record : d))
        : [record, ...prev.documents],
    }));
    await appendActivityLog('document_saved', 'document', id, `Armazenou documento "${record.title}" (${record.fileName}).`);
    return record;
  };

  const deleteDocumentRecord = async (docId: string) => {
    const target = data.documents.find((d) => d.id === docId);
    if (target?.storageKey) {
      await deleteFileFromStore(target.storageKey).catch(() => undefined);
    }
    if (authMode === 'firebase') {
      try {
        await deleteDoc(doc(db, 'documents', docId));
      } catch (err) {
        console.warn('document delete skipped:', err);
      }
    }
    setData((prev) => ({ ...prev, documents: prev.documents.filter((d) => d.id !== docId) }));
    await appendActivityLog('document_deleted', 'document', docId, `Removeu documento "${target?.title ?? docId}".`);
  };

  // --- PHASE 2 ERP: ITEM 15 SAFE PRODUCT MANAGEMENT ---

  const checkProductDeletionLinks = (productId: string): ProductLinkCheck =>
    checkProductSafeDeletion(
      productId,
      data.sales,
      data.posSales,
      data.purchaseOrders,
      data.stockMovements,
    );

  const deleteProductSafely = async (productId: string) => {
    const links = checkProductDeletionLinks(productId);
    if (!links.canHardDelete) {
      return { ok: false, error: links.reason, links };
    }
    const target = data.products.find((p) => p.id === productId);
    if (authMode === 'firebase') {
      try {
        await deleteDoc(doc(db, 'products', productId));
      } catch (err) {
        console.warn('product delete skipped:', err);
      }
    }
    setData((prev) => ({ ...prev, products: prev.products.filter((p) => p.id !== productId) }));
    await appendActivityLog('product_deleted', 'product', productId, `Excluiu produto sem vínculos "${target?.name ?? productId}".`);
    return { ok: true, links };
  };

  const archiveProduct = async (productId: string, reason: string) => {
    const target = data.products.find((p) => p.id === productId);
    if (!target) return;
    const archivedAt = new Date().toISOString();
    const updated: Product = { ...target, active: false, archived: true, archivedAt, archivedReason: reason.trim() || 'Arquivado pelo usuário' };
    if (authMode === 'firebase') {
      try {
        await updateDoc(doc(db, 'products', productId), stripUndefined({ active: false, archived: true, archivedAt, archivedReason: updated.archivedReason, updatedAt: serverTimestamp() }));
      } catch (err) {
        console.warn('archive product skipped:', err);
      }
    }
    setData((prev) => ({ ...prev, products: prev.products.map((p) => (p.id === productId ? updated : p)) }));
    await appendActivityLog('product_archived', 'product', productId, `Arquivou produto "${target.name}" (${updated.archivedReason}).`);
  };

  const restoreArchivedProduct = async (productId: string) => {
    const target = data.products.find((p) => p.id === productId);
    if (!target) return;
    const updated: Product = { ...target, active: true, archived: false, archivedAt: undefined, archivedReason: undefined };
    if (authMode === 'firebase') {
      try {
        await updateDoc(doc(db, 'products', productId), { active: true, archived: false, archivedAt: null, archivedReason: null, updatedAt: serverTimestamp() });
      } catch (err) {
        console.warn('restore product skipped:', err);
      }
    }
    setData((prev) => ({ ...prev, products: prev.products.map((p) => (p.id === productId ? updated : p)) }));
    await appendActivityLog('product_restored', 'product', productId, `Restaurou produto arquivado "${target.name}".`);
  };

  const toggleProductActive = async (productId: string) => {
    const target = data.products.find((p) => p.id === productId);
    if (!target) return;
    const nextActive = !target.active;
    const updated: Product = { ...target, active: nextActive };
    if (authMode === 'firebase') {
      try {
        await updateDoc(doc(db, 'products', productId), { active: nextActive, updatedAt: serverTimestamp() });
      } catch (err) {
        console.warn('toggle product active skipped:', err);
      }
    }
    setData((prev) => ({ ...prev, products: prev.products.map((p) => (p.id === productId ? updated : p)) }));
    await appendActivityLog('product_status_changed', 'product', productId, `${nextActive ? 'Reativou' : 'Desativou'} produto "${target.name}".`);
  };

  const duplicateProduct = async (productId: string): Promise<Product | null> => {
    const source = data.products.find((p) => p.id === productId);
    if (!source) return null;
    const suffix = `C${Math.floor(10 + Math.random() * 89)}`;
    const draft = buildDuplicatedProductDraft(source, suffix);
    const id = makeId('prod');
    const record: Product = { ...draft, id, companyId: source.companyId ?? activeCompanyId, isDemoData: authMode === 'demo' };
    await saveProduct(draft, `Duplicado de ${source.sku}`);
    await appendActivityLog('product_duplicated', 'product', id, `Duplicou produto "${source.name}" (${source.sku}).`);
    return record;
  };

  // --- PHASE 2 ERP: ITEM 16 MERCADO PAGO CHARGES ---

  const savePaymentCharge = async (
    chargeInput: Omit<PaymentCharge, 'id' | 'companyId' | 'createdBy' | 'createdAt' | 'updatedAt'> & { id?: string },
  ): Promise<PaymentCharge> => {
    const id = chargeInput.id || makeId('chg');
    const now = new Date().toISOString();
    const record: PaymentCharge = {
      ...chargeInput,
      id,
      companyId: activeCompanyId,
      createdBy: currentUser?.displayName ?? 'Sistema',
      createdAt: now,
      updatedAt: now,
      isDemoData: authMode === 'demo',
    };
    await persistErpDoc('paymentCharges', id, record as unknown as Record<string, unknown>, Boolean(chargeInput.id));
    setData((prev) => ({
      ...prev,
      paymentCharges: chargeInput.id
        ? prev.paymentCharges.map((c) => (c.id === id ? record : c))
        : [record, ...prev.paymentCharges],
    }));
    await appendActivityLog('payment_charge_saved', 'paymentCharge', id, `Registrou cobrança Mercado Pago (${record.method.toUpperCase()}) R$ ${record.amount.toFixed(2)}.`);
    return record;
  };

  const confirmServerVerifiedCharge = async (params: {
    chargeId: string;
    serverStatus: PaymentCharge['status'];
    feeAmount: number;
    netAmount: number;
    verifiedByServer: boolean;
    accountId?: string;
  }) => {
    if (!params.verifiedByServer) {
      return { ok: false, error: 'Confirmação recusada: status não validado pelo servidor oficial.' };
    }
    const target = data.paymentCharges.find((c) => c.id === params.chargeId);
    if (!target) return { ok: false, error: 'Cobrança não encontrada.' };

    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    let linkedTxId = target.linkedTransactionId;
    let linkedFiscalId = target.linkedFiscalDocId;
    let newTx: FinancialTransaction | null = null;
    let newDoc: FiscalDocument | null = null;

    if (params.serverStatus === 'approved' && !linkedTxId) {
      const idemKey = `mp_charge:${target.idempotencyKey}`;
      const existingTx = data.financialTransactions.find((t) => t.idempotencyKey === idemKey);
      if (existingTx) {
        linkedTxId = existingTx.id;
      } else {
        const acc =
          (params.accountId ? data.bankAccounts.find((a) => a.id === params.accountId) : undefined) ??
          resolveDefaultAccount(data.bankAccounts, activeCompanyId, false);
        if (acc) {
          linkedTxId = makeId('tx');
          newTx = {
            id: linkedTxId,
            companyId: activeCompanyId,
            type: 'income',
            status: 'paid',
            categoryId: 'cat_sales',
            categoryName: 'Receita de Vendas',
            accountId: acc.id,
            accountName: acc.accountName,
            counterpartyName: target.customerName,
            description: `Recebimento Mercado Pago #${target.externalPaymentId || target.id} (Líquido após taxa R$ ${params.feeAmount.toFixed(2)})`,
            amount: params.netAmount > 0 ? params.netAmount : target.amount,
            issueDate: today,
            dueDate: today,
            paidAt: today,
            paymentMethod: target.method === 'pix' ? 'pix' : 'credit_card',
            originModule: 'manual',
            originId: target.id,
            idempotencyKey: idemKey,
            reconciled: true,
            reconciledAt: today,
            createdBy: 'Webhook / Servidor Mercado Pago',
            createdAt: today,
            isDemoData: authMode === 'demo',
          };
        }
      }

      if (!linkedFiscalId) {
        linkedFiscalId = makeId('fdoc');
        newDoc = {
          id: linkedFiscalId,
          companyId: activeCompanyId,
          type: 'payment_receipt',
          isOfficialFiscal: false,
          number: `CPG-${new Date().getFullYear()}-${String(data.fiscalDocuments.length + 1).padStart(4, '0')}`,
          status: 'issued_local',
          originType: 'charge',
          originId: target.id,
          originNumber: target.externalPaymentId,
          customerName: target.customerName,
          customerEmail: target.customerEmail,
          amount: target.amount,
          issueDate: today,
          notes: `Comprovante comercial emitido após confirmação no servidor Mercado Pago (ID ${target.externalPaymentId}).`,
          providerMessage: 'Documento não fiscal emitido localmente.',
          createdBy: currentUser?.displayName ?? 'Sistema',
          createdAt: today,
          isDemoData: authMode === 'demo',
        };
      }
    }

    const updated: PaymentCharge = {
      ...target,
      status: params.serverStatus,
      feeAmount: params.feeAmount,
      netAmount: params.netAmount,
      verifiedByServer: true,
      confirmedAt: params.serverStatus === 'approved' ? now : target.confirmedAt,
      linkedTransactionId: linkedTxId,
      linkedFiscalDocId: linkedFiscalId,
      updatedAt: now,
    };

    await persistErpDoc('paymentCharges', updated.id, updated as unknown as Record<string, unknown>, true);
    if (newTx) await persistErpDoc('financialTransactions', newTx.id, newTx as unknown as Record<string, unknown>, false);
    if (newDoc) await persistErpDoc('fiscalDocuments', newDoc.id, newDoc as unknown as Record<string, unknown>, false);

    setData((prev) => ({
      ...prev,
      paymentCharges: prev.paymentCharges.map((c) => (c.id === updated.id ? updated : c)),
      financialTransactions: newTx ? [newTx, ...prev.financialTransactions] : prev.financialTransactions,
      fiscalDocuments: newDoc ? [newDoc, ...prev.fiscalDocuments] : prev.fiscalDocuments,
    }));

    await appendActivityLog('payment_charge_verified', 'paymentCharge', updated.id, `Status Mercado Pago verificado no servidor: ${params.serverStatus}.`);
    return { ok: true };
  };

  const reconcileServerVerifiedPayments = async (
    companyId: string,
    payments: MercadoPagoVerifiedPayment[],
  ): Promise<number> => {
    if (!payments || payments.length === 0) return 0;
    let updatedCount = 0;

    for (const vp of payments) {
      if (!vp.verifiedByServer || !vp.externalPaymentId) continue;
      const target = data.paymentCharges.find(
        (c) =>
          c.companyId === companyId &&
          (c.externalPaymentId === vp.externalPaymentId ||
            (vp.externalReference && c.idempotencyKey === vp.externalReference)),
      );
      if (!target) continue;

      const needsUpdate =
        !target.verifiedByServer ||
        target.status !== vp.status ||
        (vp.status === 'approved' && !target.linkedTransactionId);
      if (!needsUpdate) continue;

      const res = await confirmServerVerifiedCharge({
        chargeId: target.id,
        serverStatus: vp.status,
        feeAmount: vp.feeAmount,
        netAmount: vp.netAmount,
        verifiedByServer: true,
      });
      if (res.ok) updatedCount += 1;
    }

    return updatedCount;
  };

  // --- PHASE 2 ERP: ITEM 17 FISCAL DOCUMENTS ---

  const saveFiscalDocument = async (
    docInput: Omit<FiscalDocument, 'id' | 'companyId' | 'createdBy' | 'createdAt' | 'isOfficialFiscal'> & { id?: string },
  ): Promise<FiscalDocument> => {
    const id = docInput.id || makeId('fdoc');
    const isOfficial = isOfficialFiscalDocumentType(docInput.type) && docInput.status === 'authorized';
    const record: FiscalDocument = {
      ...docInput,
      id,
      companyId: activeCompanyId,
      isOfficialFiscal: isOfficial,
      createdBy: currentUser?.displayName ?? 'Sistema',
      createdAt: new Date().toISOString().slice(0, 10),
      isDemoData: authMode === 'demo',
    };
    await persistErpDoc('fiscalDocuments', id, record as unknown as Record<string, unknown>, Boolean(docInput.id));
    setData((prev) => ({
      ...prev,
      fiscalDocuments: docInput.id
        ? prev.fiscalDocuments.map((d) => (d.id === id ? record : d))
        : [record, ...prev.fiscalDocuments],
    }));
    await appendActivityLog('fiscal_document_saved', 'fiscalDocument', id, `Emitiu/registrou ${record.number} (${record.isOfficialFiscal ? 'Fiscal' : 'Não Fiscal'}).`);
    return record;
  };

  // --- PHASE 2 ERP: ITEMS 18 & 19 HR & PAYROLL ---

  const saveEmployee = async (
    empInput: Omit<Employee, 'id' | 'companyId' | 'createdAt' | 'history'> & { id?: string },
    historyNote?: string,
  ): Promise<Employee> => {
    const id = empInput.id || makeId('emp');
    const existing = data.employees.find((e) => e.id === id);
    const entry = {
      at: new Date().toISOString(),
      by: currentUser?.displayName ?? 'Admin',
      action: existing ? 'Atualização cadastral' : 'Admissão',
      details: historyNote?.trim() || (existing ? `Dados atualizados (salário R$ ${empInput.baseSalary.toFixed(2)}).` : `Admissão como ${empInput.roleTitle}.`),
    };
    const record: Employee = {
      ...existing,
      ...empInput,
      id,
      companyId: activeCompanyId,
      history: [entry, ...(existing?.history ?? [])].slice(0, 40),
      createdAt: existing?.createdAt ?? new Date().toISOString().slice(0, 10),
      isDemoData: authMode === 'demo',
    };
    await persistErpDoc('employees', id, record as unknown as Record<string, unknown>, Boolean(existing));
    setData((prev) => ({
      ...prev,
      employees: existing ? prev.employees.map((e) => (e.id === id ? record : e)) : [record, ...prev.employees],
    }));
    await appendActivityLog(existing ? 'employee_updated' : 'employee_created', 'employee', id, `${existing ? 'Atualizou' : 'Cadastrou'} colaborador ${record.fullName}.`);
    return record;
  };

  const saveHrEvent = async (
    eventInput: Omit<HrEvent, 'id' | 'companyId' | 'createdBy' | 'createdAt'> & { id?: string },
  ): Promise<HrEvent> => {
    const id = eventInput.id || makeId('hrev');
    const record: HrEvent = {
      ...eventInput,
      id,
      companyId: activeCompanyId,
      createdBy: currentUser?.displayName ?? 'Admin',
      createdAt: new Date().toISOString().slice(0, 10),
      isDemoData: authMode === 'demo',
    };
    await persistErpDoc('hrEvents', id, record as unknown as Record<string, unknown>, Boolean(eventInput.id));
    setData((prev) => ({
      ...prev,
      hrEvents: eventInput.id
        ? prev.hrEvents.map((e) => (e.id === id ? record : e))
        : [record, ...prev.hrEvents],
    }));
    await appendActivityLog('hr_event_saved', 'hrEvent', id, `Registrou evento RH (${record.type}) para ${record.employeeName}.`);
    return record;
  };

  const generatePayrollRun = async (referenceMonth: string): Promise<PayrollRun> => {
    const activeEmployees = data.employees.filter((e) => e.companyId === activeCompanyId && e.status !== 'terminated');
    const entries = activeEmployees.map((emp) => {
      const evs = data.hrEvents.filter(
        (ev) => ev.companyId === activeCompanyId && ev.employeeId === emp.id && ev.referenceMonth === referenceMonth && ev.status !== 'rejected',
      );
      const overtimeAmount = evs.filter((ev) => ev.type === 'overtime').reduce((a, b) => a + b.amount, 0);
      const additionsAmount = evs.filter((ev) => ev.type === 'thirteenth').reduce((a, b) => a + b.amount, 0);
      const benefitsAmount = evs.filter((ev) => ev.type === 'benefit').reduce((a, b) => a + b.amount, 0);
      const absencesDiscount = evs.filter((ev) => ev.type === 'absence').reduce((a, b) => a + b.amount, 0);
      const advancesDiscount = evs.filter((ev) => ev.type === 'advance').reduce((a, b) => a + b.amount, 0);
      return calculatePayrollEntry({
        employee: emp,
        overtimeAmount,
        additionsAmount,
        benefitsAmount,
        absencesDiscount,
        advancesDiscount,
      });
    });

    const existing = data.payrollRuns.find((r) => r.companyId === activeCompanyId && r.referenceMonth === referenceMonth);
    const id = existing?.id || `pay_${activeCompanyId}_${referenceMonth}`;
    const run: PayrollRun = {
      id,
      companyId: activeCompanyId,
      referenceMonth,
      status: existing?.status === 'closed' ? 'closed' : 'draft',
      entries,
      totalGross: roundCurrency(entries.reduce((a, e) => a + e.grossSalary, 0)),
      totalInss: roundCurrency(entries.reduce((a, e) => a + e.inssEmployee, 0)),
      totalFgts: roundCurrency(entries.reduce((a, e) => a + e.fgtsEmployer, 0)),
      totalIrrf: roundCurrency(entries.reduce((a, e) => a + e.irrfEmployee, 0)),
      totalNet: roundCurrency(entries.reduce((a, e) => a + e.netSalary, 0)),
      esocialStatus: 'pending_integration',
      disclaimerAccepted: existing?.disclaimerAccepted ?? false,
      linkedTransactionId: existing?.linkedTransactionId,
      createdAt: existing?.createdAt ?? new Date().toISOString().slice(0, 10),
      isDemoData: authMode === 'demo',
    };

    await persistErpDoc('payrollRuns', id, run as unknown as Record<string, unknown>, Boolean(existing));
    setData((prev) => ({
      ...prev,
      payrollRuns: existing
        ? prev.payrollRuns.map((r) => (r.id === id ? run : r))
        : [run, ...prev.payrollRuns],
    }));
    await appendActivityLog('payroll_generated', 'payrollRun', id, `Gerou prévia de folha de pagamento ${referenceMonth} (${entries.length} colaborador(es)).`);
    return run;
  };

  const updatePayrollRunStatus = async (
    runId: string,
    status: PayrollRun['status'],
    disclaimerAccepted?: boolean,
    accountId?: string,
  ) => {
    const target = data.payrollRuns.find((r) => r.id === runId);
    if (!target) return { ok: false, error: 'Folha não encontrada.' };

    const accepted = disclaimerAccepted ?? target.disclaimerAccepted;
    if ((status === 'approved' || status === 'closed') && !accepted) {
      return { ok: false, error: 'Confirme a ciência de que os cálculos são estimativas sujeitas à validação do contador.' };
    }

    let linkedTxId = target.linkedTransactionId;
    let newTx: FinancialTransaction | null = null;
    if (status === 'closed' && !linkedTxId && target.totalNet > 0) {
      const acc =
        (accountId ? data.bankAccounts.find((a) => a.id === accountId) : undefined) ??
        resolveDefaultAccount(data.bankAccounts, activeCompanyId, false);
      if (acc) {
        linkedTxId = makeId('tx');
        const today = new Date().toISOString().slice(0, 10);
        newTx = {
          id: linkedTxId,
          companyId: activeCompanyId,
          type: 'expense',
          status: 'pending',
          categoryId: 'cat_energy',
          categoryName: 'Folha de Pagamento e Encargos',
          accountId: acc.id,
          accountName: acc.accountName,
          counterpartyName: 'Colaboradores (Folha Mensal)',
          description: `Folha de Pagamento Fechada — Competência ${target.referenceMonth}`,
          amount: target.totalNet,
          issueDate: today,
          dueDate: `${target.referenceMonth}-28`,
          paymentMethod: 'transfer',
          expenseKind: 'fixed',
          originModule: 'manual',
          originId: target.id,
          idempotencyKey: `payroll_close:${target.id}`,
          reconciled: false,
          createdBy: currentUser?.displayName ?? 'Admin',
          createdAt: today,
          isDemoData: authMode === 'demo',
        };
      }
    }

    const updated: PayrollRun = {
      ...target,
      status,
      disclaimerAccepted: accepted,
      reviewedBy: status === 'reviewed' ? currentUser?.displayName ?? 'Admin' : target.reviewedBy,
      approvedBy: status === 'approved' || status === 'closed' ? currentUser?.displayName ?? 'Admin' : target.approvedBy,
      closedAt: status === 'closed' ? new Date().toISOString() : target.closedAt,
      linkedTransactionId: linkedTxId,
    };

    await persistErpDoc('payrollRuns', updated.id, updated as unknown as Record<string, unknown>, true);
    if (newTx) await persistErpDoc('financialTransactions', newTx.id, newTx as unknown as Record<string, unknown>, false);

    setData((prev) => ({
      ...prev,
      payrollRuns: prev.payrollRuns.map((r) => (r.id === updated.id ? updated : r)),
      financialTransactions: newTx ? [newTx, ...prev.financialTransactions] : prev.financialTransactions,
    }));
    await appendActivityLog('payroll_status_changed', 'payrollRun', updated.id, `Atualizou folha ${updated.referenceMonth} para "${status}".`);
    return { ok: true };
  };

  // --- PHASE 2 ERP: ITEMS 20 & 21 ACCOUNTING & ANNUAL DECLARATIONS ---

  const saveChartOfAccount = async (
    entryInput: Omit<ChartOfAccountEntry, 'id' | 'companyId'> & { id?: string },
  ): Promise<ChartOfAccountEntry> => {
    const id = entryInput.id || makeId('coa');
    const record: ChartOfAccountEntry = { ...entryInput, id, companyId: activeCompanyId, isDemoData: authMode === 'demo' };
    await persistErpDoc('chartOfAccounts', id, record as unknown as Record<string, unknown>, Boolean(entryInput.id));
    setData((prev) => ({
      ...prev,
      chartOfAccounts: entryInput.id
        ? prev.chartOfAccounts.map((c) => (c.id === id ? record : c))
        : [...prev.chartOfAccounts, record].sort((a, b) => a.code.localeCompare(b.code)),
    }));
    await appendActivityLog('coa_saved', 'chartOfAccount', id, `Salvou conta contábil ${record.code} — ${record.name}.`);
    return record;
  };

  const saveTaxObligation = async (
    obInput: Omit<TaxObligation, 'id' | 'companyId' | 'createdAt'> & { id?: string },
  ): Promise<TaxObligation> => {
    const id = obInput.id || makeId('tax_ob');
    const record: TaxObligation = {
      ...obInput,
      id,
      companyId: activeCompanyId,
      createdAt: new Date().toISOString().slice(0, 10),
      isDemoData: authMode === 'demo',
    };
    await persistErpDoc('taxObligations', id, record as unknown as Record<string, unknown>, Boolean(obInput.id));
    setData((prev) => ({
      ...prev,
      taxObligations: obInput.id
        ? prev.taxObligations.map((o) => (o.id === id ? record : o))
        : [record, ...prev.taxObligations],
    }));
    await appendActivityLog('tax_obligation_saved', 'taxObligation', id, `Atualizou obrigação tributária "${record.name}".`);
    return record;
  };

  const generateOrSaveAnnualDeclaration = async (params: {
    year: number;
    taxRegime: AnnualDeclarationRecord['taxRegime'];
    status?: AnnualDeclarationRecord['status'];
    notes?: string;
    accountantName?: string;
  }): Promise<AnnualDeclarationRecord> => {
    const draft = computeAnnualDeclarationDraft({
      companyId: activeCompanyId,
      year: params.year,
      taxRegime: params.taxRegime,
      transactions: data.financialTransactions,
      employees: data.employees,
    });
    const id = `decl_${activeCompanyId}_${params.year}_${draft.declarationType}`;
    const existing = data.annualDeclarations.find((d) => d.id === id);
    const now = new Date().toISOString();
    const record: AnnualDeclarationRecord = {
      ...draft,
      id,
      status: params.status ?? existing?.status ?? 'draft',
      notes: params.notes ?? existing?.notes,
      accountantName: params.accountantName ?? existing?.accountantName,
      accountantConfirmedAt: params.status === 'confirmed_manual' ? now : existing?.accountantConfirmedAt,
      updatedAt: now,
      isDemoData: authMode === 'demo',
    };
    await persistErpDoc('annualDeclarations', id, record as unknown as Record<string, unknown>, Boolean(existing));
    setData((prev) => ({
      ...prev,
      annualDeclarations: existing
        ? prev.annualDeclarations.map((d) => (d.id === id ? record : d))
        : [record, ...prev.annualDeclarations],
    }));
    await appendActivityLog('annual_declaration_updated', 'annualDeclaration', id, `Gerou/atualizou ${record.declarationType.toUpperCase()} ${record.year} (${record.status}).`);
    return record;
  };

  return (
    <SalesProContext.Provider
      value={{
        authReady,
        authMode,
        firebaseUser,
        currentUser,
        isPlatformAdmin,
        needsCompanyOnboarding,
        activeCompanyId,
        setActiveCompanyId,
        currentRolePermission,
        activeSeller,
        loadingData,
        firestoreError,
        filters,
        setFilters,
        data,
        hasDemoRecords,
        loginWithGoogle,
        enterDemoMode,
        loginWithSellerCredentials,
        logout,
        registerTenantCompany,
        syncMpIntegrationMeta,
        reconcileServerVerifiedPayments,
        seedFirestoreWithDemoData,
        resetDemoWorkspace,
        restoreFromBackup,
        saveSeller,
        deleteSeller,
        saveProduct,
        saveGoal,
        deleteGoal,
        saveSale,
        cancelOrReturnSale,
        approveCommission,
        payCommission,
        saveCommissionSettings,
        saveNotificationSettings,
        triggerNotification,
        deleteNotificationLog,
        saveOpportunity,
        updateUserRole,
        saveCompany,
        toggleCompanyStatus,
        saveRolePermission,
        saveBankAccount,
        saveFinancialCategory,
        saveFinancialTransaction,
        settleTransaction,
        toggleReconcileTransaction,
        transferBetweenAccounts,
        saveExpense,
        saveSupplier,
        savePurchaseOrder,
        receivePurchaseOrder,
        openCashRegister,
        recordCashMovement,
        closeCashRegister,
        completePosSale,
        cancelPosSale,
        createSaleReturn,
        saveDocumentRecord,
        deleteDocumentRecord,
        checkProductDeletionLinks,
        deleteProductSafely,
        archiveProduct,
        restoreArchivedProduct,
        toggleProductActive,
        duplicateProduct,
        savePaymentCharge,
        confirmServerVerifiedCharge,
        saveFiscalDocument,
        saveEmployee,
        saveHrEvent,
        generatePayrollRun,
        updatePayrollRunStatus,
        saveChartOfAccount,
        saveTaxObligation,
        generateOrSaveAnnualDeclaration,
      }}
    >
      {children}
    </SalesProContext.Provider>
  );
};
