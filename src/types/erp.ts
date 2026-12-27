import type { AccountStatus, SaleHistoryEntry } from './salespro';

export type ErpPaymentMethod =
  | 'pix'
  | 'cash'
  | 'debit_card'
  | 'credit_card'
  | 'boleto'
  | 'transfer'
  | 'store_credit'
  | 'split';

export const ERP_PAYMENT_METHOD_LABELS: Record<ErpPaymentMethod, string> = {
  pix: 'Pix',
  cash: 'Dinheiro',
  debit_card: 'Cartão de Débito',
  credit_card: 'Cartão de Crédito',
  boleto: 'Boleto',
  transfer: 'Transferência',
  store_credit: 'Crediário',
  split: 'Pagamento Dividido',
};

export type FinancialAccountType =
  | 'bank'
  | 'checking'
  | 'digital_bank'
  | 'digital_wallet'
  | 'physical_cash'
  | 'custom';

export const ACCOUNT_TYPE_LABELS: Record<FinancialAccountType, string> = {
  bank: 'Banco',
  checking: 'Conta Corrente',
  digital_bank: 'Conta Digital',
  digital_wallet: 'Carteira Digital',
  physical_cash: 'Caixa Físico',
  custom: 'Personalizada',
};

export interface BankAccount {
  id: string;
  companyId: string;
  bankName: string;
  accountName: string;
  accountType: FinancialAccountType;
  agency?: string;
  accountNumber?: string;
  initialBalance: number;
  status: AccountStatus;
  integrationStatus: 'manual_only' | 'future_open_finance';
  createdAt: string;
  isDemoData?: boolean;
}

export type FinancialCategoryKind = 'income' | 'fixed_expense' | 'variable_expense' | 'cogs' | 'tax' | 'commission';

export interface FinancialCategory {
  id: string;
  companyId: string;
  name: string;
  kind: FinancialCategoryKind;
  color: string;
  isSystem?: boolean;
  isDemoData?: boolean;
}

export type TransactionType = 'income' | 'expense' | 'transfer_out' | 'transfer_in';
export type TransactionStatus = 'paid' | 'pending' | 'overdue' | 'cancelled' | 'reconciled';

export interface FinancialTransaction {
  id: string;
  companyId: string;
  type: TransactionType;
  status: TransactionStatus;
  categoryId: string;
  categoryName: string;
  accountId: string;
  accountName: string;
  counterpartyAccountId?: string;
  counterpartyName: string;
  description: string;
  amount: number;
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  paidAt?: string; // YYYY-MM-DD
  paymentMethod: ErpPaymentMethod;
  expenseKind?: 'fixed' | 'variable';
  originModule: 'manual' | 'sale' | 'pos' | 'purchase' | 'expense_ocr' | 'commission' | 'return' | 'transfer' | 'cash_register';
  originId?: string;
  idempotencyKey?: string;
  reconciled: boolean;
  reconciledAt?: string;
  documentId?: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
  isDemoData?: boolean;
}

export interface ExpenseLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface ExpenseOcrExtraction {
  supplierName: string;
  supplierTaxId: string; // CNPJ or CPF
  issueDate: string; // YYYY-MM-DD
  documentNumber: string;
  totalAmount: number;
  dueDate: string; // YYYY-MM-DD
  suggestedCategory: string;
  paymentMethod: ErpPaymentMethod;
  expenseKind: 'fixed' | 'variable';
  items: ExpenseLineItem[];
  rawTextSummary?: string;
  confidenceNote?: string;
}

export interface ExpenseRecord {
  id: string;
  companyId: string;
  entryMode: 'manual' | 'image_ocr' | 'pdf_ocr';
  supplierName: string;
  supplierTaxId?: string;
  documentNumber?: string;
  issueDate: string;
  dueDate: string;
  totalAmount: number;
  categoryId: string;
  categoryName: string;
  accountId: string;
  accountName: string;
  paymentMethod: ErpPaymentMethod;
  expenseKind: 'fixed' | 'variable';
  status: 'paid' | 'pending' | 'overdue' | 'cancelled';
  items: ExpenseLineItem[];
  fileId?: string;
  fileName?: string;
  fileMimeType?: string;
  fileHash?: string;
  linkedTransactionId?: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
  isDemoData?: boolean;
}

export interface Supplier {
  id: string;
  companyId: string;
  name: string;
  tradeName?: string;
  taxId: string; // CNPJ or CPF
  email?: string;
  phone?: string;
  address?: string;
  contactName?: string;
  paymentTerms?: string;
  status: AccountStatus;
  createdAt: string;
  isDemoData?: boolean;
}

export interface PurchaseOrderItem {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPurchasePrice: number;
  allocatedExtraCost: number;
  totalUnitCost: number;
  subtotal: number;
}

export interface PurchaseOrder {
  id: string;
  companyId: string;
  orderNumber: string;
  supplierId: string;
  supplierName: string;
  status: 'draft' | 'ordered' | 'received' | 'cancelled';
  items: PurchaseOrderItem[];
  subtotal: number;
  discountReceived: number;
  freightCost: number;
  taxAndExtraCosts: number;
  totalAmount: number;
  paymentMethod: ErpPaymentMethod;
  installments: number;
  firstDueDate: string;
  accountId: string;
  issueDate: string;
  receivedAt?: string;
  receivedBy?: string;
  notes?: string;
  documentId?: string;
  createdBy: string;
  createdAt: string;
  isDemoData?: boolean;
}

export type StockMovementType = 'in_purchase' | 'out_sale' | 'out_pos' | 'in_return' | 'manual_adjustment';

export interface StockMovement {
  id: string;
  companyId: string;
  productId: string;
  productName: string;
  type: StockMovementType;
  quantity: number; // positive for entry, negative for exit
  previousStock: number;
  newStock: number;
  unitCost?: number;
  originId?: string;
  idempotencyKey?: string;
  reason: string;
  createdBy: string;
  createdAt: string;
  isDemoData?: boolean;
}

export interface PosSplitPayment {
  method: ErpPaymentMethod;
  amount: number;
  accountId: string;
}

export interface CashRegisterMovement {
  id: string;
  type: 'opening' | 'sale_cash' | 'supply' | 'bleed' | 'refund_cash' | 'closing';
  amount: number;
  reason: string;
  by: string;
  at: string;
}

export interface CashRegisterSession {
  id: string;
  companyId: string;
  registerName: string;
  operatorUid: string;
  operatorName: string;
  accountId: string;
  status: 'open' | 'closed';
  openingAmount: number;
  expectedCashAmount: number;
  countedClosingAmount?: number;
  differenceAmount?: number;
  openedAt: string;
  closedAt?: string;
  movements: CashRegisterMovement[];
  isDemoData?: boolean;
}

export interface PosSaleItem {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  discountType: 'value' | 'percent';
  discountInput: number;
  discountValue: number;
  lineTotal: number;
  unitCost: number;
}

export interface PosSaleRecord {
  id: string;
  companyId: string;
  receiptNumber: string;
  sessionId: string;
  operatorUid: string;
  operatorName: string;
  customerName: string;
  items: PosSaleItem[];
  grossSubtotal: number;
  itemsDiscountTotal: number;
  generalDiscountType: 'value' | 'percent';
  generalDiscountInput: number;
  generalDiscountValue: number;
  totalDiscount: number;
  totalAmount: number;
  payments: PosSplitPayment[];
  status: 'completed' | 'cancelled' | 'returned';
  linkedSaleIds?: string[];
  createdAt: string;
  cancelledAt?: string;
  cancelledBy?: string;
  cancelReason?: string;
  isDemoData?: boolean;
}

export interface SaleReturnItem {
  productId: string;
  productName: string;
  soldQuantity: number;
  returnQuantity: number;
  unitPrice: number;
  refundSubtotal: number;
  restock: boolean;
}

export interface SaleReturnRecord {
  id: string;
  companyId: string;
  returnNumber: string;
  originType: 'sale' | 'pos';
  originId: string;
  originNumber: string;
  customerName: string;
  resolution: 'refund' | 'store_credit' | 'exchange';
  reason: string;
  items: SaleReturnItem[];
  totalAmount: number;
  accountId?: string;
  authorizedBy: string;
  authorizedRole: string;
  status: 'completed' | 'cancelled';
  notes?: string;
  createdBy: string;
  createdAt: string;
  history: SaleHistoryEntry[];
  isDemoData?: boolean;
}

export type DocumentCategory =
  | 'invoice'
  | 'receipt'
  | 'payment_proof'
  | 'purchase_proof'
  | 'quote'
  | 'order'
  | 'financial'
  | 'other';

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  invoice: 'Nota Fiscal',
  receipt: 'Recibo',
  payment_proof: 'Comprovante de Pagamento',
  purchase_proof: 'Comprovante de Compra',
  quote: 'Orçamento',
  order: 'Pedido',
  financial: 'Documento Financeiro',
  other: 'Outros',
};

export interface DocumentRecord {
  id: string;
  companyId: string;
  title: string;
  category: DocumentCategory;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  fileHash?: string;
  storageKey: string; // IndexedDB key (or future cloud storage path)
  storageProvider: 'local_indexeddb' | 'firebase_storage';
  supplierName?: string;
  customerName?: string;
  linkedEntityType?: 'sale' | 'purchase' | 'expense' | 'return' | 'customer' | 'product';
  linkedEntityId?: string;
  linkedEntityLabel?: string;
  documentDate: string; // YYYY-MM-DD
  uploadedBy: string;
  createdAt: string;
  notes?: string;
  isDemoData?: boolean;
}
