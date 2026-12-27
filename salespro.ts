export type UserRole = 'admin' | 'manager' | 'seller' | 'operator';
export type AccountStatus = 'active' | 'inactive';
export type PaymentStatus = 'paid' | 'pending' | 'overdue' | 'refunded';
export type OrderStatus = 'completed' | 'processing' | 'cancelled' | 'returned';
export type CommissionStatus = 'pending' | 'approved' | 'paid' | 'cancelled';
export type CommissionMode = 'progressive_goal' | 'percentage' | 'fixed_plus_percent' | 'product_based';
export type GoalScope = 'individual' | 'team' | 'company';
export type GoalPeriod = 'daily' | 'weekly' | 'monthly';

export interface CompanyAddress {
  street?: string;
  number?: string;
  complement?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  zipCode?: string;
}

export interface CompanySocialLinks {
  instagram?: string;
  facebook?: string;
  linkedin?: string;
  youtube?: string;
  other?: string;
}

export interface CompanyFiscalDetails {
  seriesNf?: string;
  nextNfNumber?: number;
  defaultCsosnOrCst?: string;
  defaultCfop?: string;
  taxNotes?: string;
}

export interface CompanyBrandColors {
  primary: string;
  secondary: string;
  accent: string;
}

export interface CompanyBrandAssetMeta {
  storageKey: string;
  fileName: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  sizeBytes: number;
  updatedAt: string;
}

export interface CompanyBranding {
  logo?: CompanyBrandAssetMeta;
  cover?: CompanyBrandAssetMeta;
  colors?: CompanyBrandColors;
}

export interface CompanyDocumentSettings {
  contactLine?: string;
  footerText?: string;
  showAddress?: boolean;
  showSocial?: boolean;
  showTaxId?: boolean;
}

export interface Company {
  id: string;
  name: string;
  tradeName?: string;
  taxIdType?: 'cnpj' | 'cpf';
  cnpj?: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  website?: string;
  address?: CompanyAddress;
  socialLinks?: CompanySocialLinks;
  taxRegime?: 'mei' | 'simples_nacional' | 'lucro_presumido' | 'lucro_real';
  stateRegistration?: string;
  municipalRegistration?: string;
  cnae?: string;
  fiscalEnvironment?: 'homologacao' | 'producao';
  fiscalDetails?: CompanyFiscalDetails;
  branding?: CompanyBranding;
  documentSettings?: CompanyDocumentSettings;
  status: AccountStatus;
  ownerUid?: string;
  createdAt?: string;
  updatedAt?: string;
  isDemoData?: boolean;
}

export interface RolePermission {
  role: UserRole;
  maxDiscountPercent: number;
  canApproveReturns: boolean;
  canCancelSales: boolean;
  canAccessFinance: boolean;
  canManagePurchases: boolean;
  canManageProducts: boolean;
  canManageSettings: boolean;
  canViewHrSensitive?: boolean;
  canManagePayroll?: boolean;
  canAccessAccounting?: boolean;
  canManagePayments?: boolean;
  canEmitFiscal?: boolean;
}

export interface AppUser {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  companyId?: string;
  maxDiscountPercent?: number;
  sellerId?: string;
  team?: string;
  status: AccountStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface Seller {
  id: string;
  companyId?: string;
  fullName: string;
  cpf: string;
  email: string;
  phone: string;
  whatsapp: string;
  avatarUrl: string;
  admissionDate: string;
  jobTitle: string;
  team: string;
  dailyGoal: number;
  weeklyGoal: number;
  monthlyGoal: number;
  commissionPercent: number;
  status: AccountStatus;
  loginUsername: string;
  passwordHash?: string;
  uid?: string;
  isDemoData?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductCostPriceHistoryEntry {
  at: string;
  by: string;
  reason: string;
  purchasePrice: number;
  additionalCosts: number;
  totalCost: number;
  unitPrice: number;
  grossMarginPercent: number;
}

export interface ProductSupplierOption {
  supplierId: string;
  supplierName: string;
  purchasePrice: number;
  leadTimeDays?: number;
  supplierSku?: string;
  lastUpdatedAt: string;
}

export interface Product {
  id: string;
  companyId?: string;
  name: string;
  description?: string;
  mainImageId?: string;
  mainImageUrl?: string;
  galleryImageIds?: string[];
  sku: string;
  barcode?: string;
  category: string;
  subcategory?: string;
  brand?: string;
  unitOfMeasure?: string;
  primarySupplierId?: string;
  primarySupplierName?: string;
  suppliers?: ProductSupplierOption[];
  purchasePrice?: number;
  additionalCosts?: number;
  totalCost?: number;
  unitPrice: number;
  grossProfitUnit?: number;
  grossMarginPercent?: number;
  stockQty?: number;
  minStockQty?: number;
  costHistory?: ProductCostPriceHistoryEntry[];
  commissionPercent: number;
  active: boolean;
  archived?: boolean;
  archivedAt?: string;
  archivedReason?: string;
  isDemoData?: boolean;
}

export interface Goal {
  id: string;
  companyId?: string;
  scope: GoalScope;
  period: GoalPeriod;
  targetId: string;
  targetUid?: string;
  targetName: string;
  monthKey: string;
  targetAmount: number;
  isDemoData?: boolean;
}

export interface SaleHistoryEntry {
  at: string;
  by: string;
  action: string;
  details: string;
}

export interface Sale {
  id: string;
  companyId?: string;
  orderNumber: string;
  sellerId: string;
  sellerName: string;
  sellerUid: string;
  team: string;
  customerName: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  totalAmount: number;
  paymentMethod: string;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  saleDate: string;
  notes?: string;
  commissionAmount: number;
  commissionRateApplied: number;
  commissionEligible: boolean;
  history: SaleHistoryEntry[];
  isDemoData?: boolean;
}

export interface Commission {
  id: string;
  companyId?: string;
  saleId: string;
  orderNumber: string;
  sellerId: string;
  sellerName: string;
  sellerUid: string;
  periodMonth: string;
  baseAmount: number;
  ratePercent: number;
  fixedBonus: number;
  tierBonus: number;
  totalCommission: number;
  status: CommissionStatus;
  approvedBy?: string;
  approvedAt?: string;
  paidAt?: string;
  paymentReference?: string;
  receiptCode?: string;
  isDemoData?: boolean;
}

export interface CommissionTier {
  label: string;
  minPercent: number;
  maxPercent: number;
  ratePercent: number;
  bonusAmount: number;
}

export interface CommissionSettings {
  id: string;
  mode: CommissionMode;
  fixedPerSale: number;
  defaultPercent: number;
  rankingFirstPlaceBonus: number;
  rankingSecondPlaceBonus: number;
  rankingThirdPlaceBonus: number;
  tiers: CommissionTier[];
  updatedBy: string;
}

export interface NotificationSchedule {
  id: string;
  channel: 'email' | 'whatsapp';
  eventType:
    | 'daily_summary'
    | 'weekly_report'
    | 'monthly_closing'
    | 'individual_performance'
    | 'goal_near'
    | 'goal_achieved'
    | 'goal_missed_alert'
    | 'commission_summary'
    | 'commission_released'
    | 'commission_paid'
    | 'weekly_ranking'
    | 'manager_report';
  label: string;
  enabled: boolean;
  time: string;
  recipients: 'sellers' | 'managers' | 'admins' | 'all';
}

export interface NotificationSettings {
  id: string;
  emailEnabled: boolean;
  smtpHost: string;
  smtpPort: number;
  senderEmail: string;
  whatsappEnabled: boolean;
  whatsappProvider: string;
  whatsappPhoneNumberId: string;
  schedules: NotificationSchedule[];
}

export interface NotificationLog {
  id: string;
  channel: 'email' | 'whatsapp';
  eventType: string;
  recipient: string;
  subject: string;
  messagePreview: string;
  status: 'queued' | 'sent' | 'simulated';
  sentAt: string;
}

export interface ActivityLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface Opportunity {
  id: string;
  companyId?: string;
  sellerId: string;
  sellerUid: string;
  team: string;
  leadName: string;
  stage: 'lead' | 'contacted' | 'proposal' | 'won' | 'lost';
  estimatedValue: number;
  monthKey: string;
  isDemoData?: boolean;
}

export interface DashboardFilters {
  period: 'today' | 'week' | 'month' | 'quarter' | 'all';
  sellerId: string;
  team: string;
  productId: string;
  monthKey: string;
}

export interface SellerRankingRow {
  rank: number;
  sellerId: string;
  sellerName: string;
  avatarUrl: string;
  team: string;
  revenue: number;
  ordersCount: number;
  monthlyGoal: number;
  attainmentPercent: number;
  remainingToGoal: number;
  commissionsTotal: number;
  rankingBonus: number;
  ticketMedio: number;
  conversionRate: number | null;
}

export interface DashboardMetrics {
  dailyRevenue: number;
  weeklyRevenue: number;
  monthlyRevenue: number;
  previousPeriodRevenue: number;
  periodComparisonPercent: number;
  filteredRevenue: number;
  ordersCount: number;
  cancelledOrReturnedCount: number;
  ticketMedio: number;
  dailyGoal: number;
  weeklyGoal: number;
  monthlyGoal: number;
  dailyAttainmentPercent: number;
  weeklyAttainmentPercent: number;
  monthlyAttainmentPercent: number;
  commissionsGenerated: number;
  commissionsApproved: number;
  commissionsPending: number;
  commissionsPaid: number;
  conversionRate: number | null;
  ranking: SellerRankingRow[];
  topProducts: Array<{
    productId: string;
    productName: string;
    quantity: number;
    revenue: number;
    orders: number;
  }>;
  evolutionSeries: Array<{
    label: string;
    dateKey: string;
    revenue: number;
    orders: number;
  }>;
  teamPerformance: Array<{
    team: string;
    revenue: number;
    goal: number;
    attainmentPercent: number;
    orders: number;
  }>;
}
