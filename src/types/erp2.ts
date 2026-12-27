// --- Item 16: Mercado Pago Official Integration ---

export type PaymentChargeStatus =
  | 'pending'
  | 'in_process'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'refunded'
  | 'charged_back';

export type MpConnectionState = 'connected' | 'disconnected' | 'error';

export interface MercadoPagoConnectionStatus {
  companyId: string;
  oauthAppConfigured: boolean;
  webhookSecretConfigured: boolean;
  encryptionKeyConfigured?: boolean;
  connected: boolean;
  connectionState: MpConnectionState;
  mpUserId?: string;
  mpNickname?: string;
  mpEmail?: string;
  connectedAt?: string;
  expiresAt?: number;
  lastRefreshAt?: string;
  lastTestedAt?: string;
  lastError?: string;
  callbackUrl?: string;
  webhookUrl?: string;
  globalWebhookUrl?: string;
  environment?: 'production' | 'sandbox';
}

export interface MercadoPagoPlatformStatus {
  environment: 'production' | 'sandbox';
  oauthAppConfigured: boolean;
  webhookSecretConfigured: boolean;
  encryptionKeyConfigured: boolean;
  callbackUrl: string;
  globalWebhookUrl: string;
  connectedCompaniesCount: number;
  companies: Array<{
    companyId: string;
    status: MpConnectionState;
    environment: 'production' | 'sandbox';
    mpUserId?: string;
    mpNickname?: string;
    connectedAt?: string;
    lastRefreshAt?: string;
    lastTestedAt?: string;
    lastError?: string;
  }>;
}

export interface MercadoPagoVerifiedPayment {
  companyId: string;
  externalPaymentId: string;
  status: PaymentChargeStatus;
  amount: number;
  feeAmount: number;
  netAmount: number;
  externalReference?: string;
  payerEmail?: string;
  dateApproved?: string;
  updatedAt: string;
  verifiedByServer: true;
}

export interface PaymentCharge {
  id: string;
  companyId: string;
  provider: 'mercadopago';
  method: 'pix' | 'credit_card' | 'debit_card' | 'checkout_pro';
  externalPaymentId?: string;
  idempotencyKey: string;
  orderType: 'sale' | 'pos' | 'manual';
  orderId?: string;
  orderNumber?: string;
  customerName: string;
  customerEmail?: string;
  amount: number;
  feeAmount: number;
  netAmount: number;
  status: PaymentChargeStatus;
  verifiedByServer: boolean;
  qrCode?: string;
  qrCodeBase64?: string;
  checkoutUrl?: string;
  linkedTransactionId?: string;
  linkedFiscalDocId?: string;
  refundedAmount?: number;
  createdBy: string;
  createdAt: string;
  confirmedAt?: string;
  updatedAt: string;
  isDemoData?: boolean;
}

export interface PaymentWebhookEvent {
  id: string;
  companyId: string;
  provider: 'mercadopago';
  eventType: string;
  externalPaymentId: string;
  signatureValid: boolean;
  resolvedStatus: string;
  processedAt: string;
  idempotencyKey: string;
}

// --- Item 17: Receipts & Fiscal Documents ---

export type FiscalDocumentType =
  | 'commercial_receipt'
  | 'payment_receipt'
  | 'nfce'
  | 'nfe'
  | 'nfse';

export const FISCAL_DOCUMENT_TYPE_LABELS: Record<FiscalDocumentType, string> = {
  commercial_receipt: 'Recibo Comercial (Não Fiscal)',
  payment_receipt: 'Comprovante de Pagamento (Não Fiscal)',
  nfce: 'NFC-e (Documento Fiscal)',
  nfe: 'NF-e (Documento Fiscal)',
  nfse: 'NFS-e (Documento Fiscal)',
};

export interface FiscalDocument {
  id: string;
  companyId: string;
  type: FiscalDocumentType;
  isOfficialFiscal: boolean; // true ONLY for authorized SEFAZ/Prefeitura XML
  number: string;
  series?: string;
  accessKey?: string;
  protocol?: string;
  status: 'issued_local' | 'pending_provider' | 'authorized' | 'cancelled' | 'rejected';
  environment?: 'homologacao' | 'producao';
  originType?: 'sale' | 'pos' | 'charge' | 'manual';
  originId?: string;
  originNumber?: string;
  customerName: string;
  customerTaxId?: string;
  customerEmail?: string;
  amount: number;
  issueDate: string;
  notes?: string;
  providerMessage?: string;
  createdBy: string;
  createdAt: string;
  isDemoData?: boolean;
}

// --- Item 18: Human Resources ---

export type EmployeeContractType = 'clt' | 'pj' | 'estagio' | 'temporario' | 'socio_pro_labore';
export type EmployeeStatus = 'active' | 'vacation' | 'leave' | 'terminated';

export interface EmployeeHistoryEntry {
  at: string;
  by: string;
  action: string;
  details: string;
}

export interface Employee {
  id: string;
  companyId: string;
  fullName: string;
  cpf: string;
  rg?: string;
  birthDate?: string;
  email: string;
  phone?: string;
  address?: string;
  roleTitle: string;
  department: string;
  baseSalary: number;
  dependentsCount: number;
  admissionDate: string;
  contractType: EmployeeContractType;
  workSchedule: string;
  bankName?: string;
  bankAgency?: string;
  bankAccount?: string;
  pixKey?: string;
  status: EmployeeStatus;
  terminationDate?: string;
  history: EmployeeHistoryEntry[];
  createdAt: string;
  isDemoData?: boolean;
}

export type HrEventType =
  | 'vacation'
  | 'absence'
  | 'overtime'
  | 'advance'
  | 'benefit'
  | 'thirteenth'
  | 'termination'
  | 'document';

export const HR_EVENT_TYPE_LABELS: Record<HrEventType, string> = {
  vacation: 'Férias',
  absence: 'Faltas',
  overtime: 'Horas Extras',
  advance: 'Adiantamento',
  benefit: 'Benefícios',
  thirteenth: '13º Salário',
  termination: 'Rescisão',
  document: 'Documento',
};

export interface HrEvent {
  id: string;
  companyId: string;
  employeeId: string;
  employeeName: string;
  type: HrEventType;
  referenceMonth: string; // YYYY-MM
  startDate: string;
  endDate?: string;
  quantity?: number; // hours or days
  amount: number;
  description: string;
  documentId?: string;
  status: 'pending' | 'approved' | 'rejected' | 'paid';
  createdBy: string;
  createdAt: string;
  isDemoData?: boolean;
}

// --- Item 19: Payroll ---

export interface PayrollEntry {
  employeeId: string;
  employeeName: string;
  roleTitle: string;
  department: string;
  contractType: EmployeeContractType;
  baseSalary: number;
  overtimeAmount: number;
  additionsAmount: number;
  benefitsAmount: number;
  grossSalary: number;
  absencesDiscount: number;
  advancesDiscount: number;
  otherDiscounts: number;
  inssEmployee: number;
  irrfEmployee: number;
  fgtsEmployer: number;
  totalDiscounts: number;
  netSalary: number;
}

export interface PayrollRun {
  id: string;
  companyId: string;
  referenceMonth: string; // YYYY-MM
  status: 'draft' | 'reviewed' | 'approved' | 'closed';
  entries: PayrollEntry[];
  totalGross: number;
  totalInss: number;
  totalFgts: number;
  totalIrrf: number;
  totalNet: number;
  esocialStatus: 'pending_integration' | 'ready_export' | 'transmitted';
  disclaimerAccepted: boolean;
  reviewedBy?: string;
  approvedBy?: string;
  closedAt?: string;
  linkedTransactionId?: string;
  createdAt: string;
  isDemoData?: boolean;
}

// --- Item 20: Accounting & Tax Obligations ---

export interface ChartOfAccountEntry {
  id: string;
  companyId: string;
  code: string; // e.g., 1.1.01
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'revenue' | 'expense' | 'cost';
  nature: 'debit' | 'credit';
  acceptsEntries: boolean;
  linkedCategoryId?: string;
  active: boolean;
  isDemoData?: boolean;
}

export interface TaxObligation {
  id: string;
  companyId: string;
  name: string;
  regime: 'mei' | 'simples_nacional' | 'lucro_presumido' | 'lucro_real' | 'all';
  competenceMonth: string; // YYYY-MM
  dueDate: string; // YYYY-MM-DD
  amount?: number;
  status: 'pending' | 'delivered' | 'paid' | 'overdue';
  responsible: string;
  notes?: string;
  createdAt: string;
  isDemoData?: boolean;
}

// --- Item 21: Annual Declarations (DASN-SIMEI / DEFIS) ---

export interface AnnualDeclarationRecord {
  id: string;
  companyId: string;
  year: number;
  declarationType: 'dasn_simei' | 'defis';
  taxRegime: 'mei' | 'simples_nacional' | 'lucro_presumido' | 'lucro_real';
  status: 'draft' | 'checked' | 'exported_for_accountant' | 'confirmed_manual';
  commerceRevenue: number;
  servicesRevenue: number;
  industryRevenue: number;
  totalAnnualRevenue: number;
  totalAnnualExpenses: number;
  hadEmployee: boolean;
  employeesCount: number;
  pendingItems: string[];
  notes?: string;
  accountantConfirmedAt?: string;
  accountantName?: string;
  updatedAt: string;
  isDemoData?: boolean;
}
