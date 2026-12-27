import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocatePurchaseCosts,
  buildCashFlowSeries,
  calculateProductFinancials,
  computeAccountBalance,
  computeDreReport,
  computeExpectedDrawerCash,
  computeFinancialSummary,
  computePosDiscountAndTotal,
  detectDuplicateExpense,
  validatePosSplitPayments,
  validateReturnItems,
} from './erpEngine';
import type {
  BankAccount,
  CashRegisterSession,
  ExpenseRecord,
  FinancialTransaction,
  SaleReturnRecord,
} from '../types/erp';

test('calculateProductFinancials computes total cost, unit gross profit, and gross margin', () => {
  const res = calculateProductFinancials(100, 25, 250);
  assert.equal(res.totalCost, 125);
  assert.equal(res.grossProfitUnit, 125);
  assert.equal(res.grossMarginPercent, 50);

  const zeroSale = calculateProductFinancials(50, 10, 0);
  assert.equal(zeroSale.totalCost, 60);
  assert.equal(zeroSale.grossProfitUnit, -60);
  assert.equal(zeroSale.grossMarginPercent, 0);
});

test('computeAccountBalance ignores pending/cancelled and handles transfers accurately', () => {
  const account: BankAccount = {
    id: 'acc_1',
    companyId: 'comp_1',
    bankName: 'Banco Exemplo',
    accountName: 'Conta Corrente',
    accountType: 'checking',
    initialBalance: 10000,
    status: 'active',
    integrationStatus: 'manual_only',
    createdAt: '2026-12-01',
  };

  const txs: FinancialTransaction[] = [
    {
      id: 't1',
      companyId: 'comp_1',
      type: 'income',
      status: 'paid',
      categoryId: 'c1',
      categoryName: 'Vendas',
      accountId: 'acc_1',
      accountName: 'Conta Corrente',
      counterpartyName: 'Cliente A',
      description: 'Venda 1',
      amount: 5000,
      issueDate: '2026-12-05',
      dueDate: '2026-12-05',
      paidAt: '2026-12-05',
      paymentMethod: 'pix',
      originModule: 'sale',
      reconciled: true,
      createdBy: 'Admin',
      createdAt: '2026-12-05',
    },
    {
      id: 't2',
      companyId: 'comp_1',
      type: 'expense',
      status: 'reconciled',
      categoryId: 'c2',
      categoryName: 'Aluguel',
      accountId: 'acc_1',
      accountName: 'Conta Corrente',
      counterpartyName: 'Imobiliária',
      description: 'Aluguel Dez',
      amount: 2000,
      issueDate: '2026-12-06',
      dueDate: '2026-12-06',
      paidAt: '2026-12-06',
      paymentMethod: 'boleto',
      expenseKind: 'fixed',
      originModule: 'manual',
      reconciled: true,
      createdBy: 'Admin',
      createdAt: '2026-12-06',
    },
    {
      id: 't3',
      companyId: 'comp_1',
      type: 'transfer_out',
      status: 'paid',
      categoryId: 'c3',
      categoryName: 'Transferência',
      accountId: 'acc_1',
      accountName: 'Conta Corrente',
      counterpartyName: 'Caixa Físico',
      description: 'Saque caixa',
      amount: 500,
      issueDate: '2026-12-07',
      dueDate: '2026-12-07',
      paidAt: '2026-12-07',
      paymentMethod: 'transfer',
      originModule: 'transfer',
      reconciled: false,
      createdBy: 'Admin',
      createdAt: '2026-12-07',
    },
    {
      id: 't4',
      companyId: 'comp_1',
      type: 'income',
      status: 'pending',
      categoryId: 'c1',
      categoryName: 'Vendas',
      accountId: 'acc_1',
      accountName: 'Conta Corrente',
      counterpartyName: 'Cliente B',
      description: 'Boleto aberto',
      amount: 3000,
      issueDate: '2026-12-08',
      dueDate: '2026-12-10',
      paymentMethod: 'boleto',
      originModule: 'sale',
      reconciled: false,
      createdBy: 'Admin',
      createdAt: '2026-12-08',
    },
  ];

  assert.equal(computeAccountBalance(account, txs), 12500);

  const summary = computeFinancialSummary({
    accounts: [account],
    transactions: txs,
    monthKey: '2026-12',
    todayIso: '2026-12-26',
  });
  assert.equal(summary.totalBalance, 12500);
  assert.equal(summary.paidIncomes, 5000);
  assert.equal(summary.paidExpenses, 2000);
  assert.equal(summary.overdueReceivables, 3000);
  assert.equal(summary.projectedBalance, 15500);
  assert.equal(summary.fixedExpensesTotal, 2000);

  const flow = buildCashFlowSeries({
    transactions: txs,
    granularity: 'daily',
    openingBalance: 10000,
  });
  assert.equal(flow.length, 2);
  assert.equal(flow[1].cumulativeBalance, 13000);

  const dre = computeDreReport({ transactions: txs, monthKey: '2026-12' });
  assert.equal(dre.grossRevenue, 8000);
  assert.equal(dre.fixedExpenses, 2000);
  assert.equal(dre.netProfit, 6000);
});

test('detectDuplicateExpense catches hash, CNPJ+docNumber, and identical vendor+date+amount', () => {
  const existing: ExpenseRecord[] = [
    {
      id: 'exp_1',
      companyId: 'comp_1',
      entryMode: 'pdf_ocr',
      supplierName: 'Energia Paulista S.A.',
      supplierTaxId: '12.345.678/0001-99',
      documentNumber: 'NF-9988',
      issueDate: '2026-12-10',
      dueDate: '2026-12-20',
      totalAmount: 450.5,
      categoryId: 'cat_1',
      categoryName: 'Energia',
      accountId: 'acc_1',
      accountName: 'Conta 1',
      paymentMethod: 'boleto',
      expenseKind: 'fixed',
      status: 'pending',
      items: [],
      fileHash: 'abc123sha',
      createdBy: 'Admin',
      createdAt: '2026-12-10',
    },
  ];

  assert.equal(
    detectDuplicateExpense(
      { supplierName: 'Outra', issueDate: '2026-12-11', totalAmount: 10, fileHash: 'abc123sha' },
      existing,
    ).duplicate,
    true,
  );
  assert.equal(
    detectDuplicateExpense(
      {
        supplierName: 'Energia Paulista',
        supplierTaxId: '12345678000199',
        documentNumber: 'nf9988',
        issueDate: '2026-12-15',
        totalAmount: 999,
      },
      existing,
    ).duplicate,
    true,
  );
  assert.equal(
    detectDuplicateExpense(
      {
        supplierName: 'Energia Paulista S.A.',
        issueDate: '2026-12-10',
        totalAmount: 450.5,
      },
      existing,
    ).duplicate,
    true,
  );
  assert.equal(
    detectDuplicateExpense(
      {
        supplierName: 'Energia Paulista S.A.',
        documentNumber: 'NF-9989',
        issueDate: '2026-12-22',
        totalAmount: 480,
      },
      existing,
    ).duplicate,
    false,
  );
});

test('allocatePurchaseCosts distributes freight, taxes, and discounts proportionally', () => {
  const allocated = allocatePurchaseCosts({
    items: [
      { productId: 'p1', productName: 'Item A', sku: 'A', quantity: 2, unitPurchasePrice: 100 },
      { productId: 'p2', productName: 'Item B', sku: 'B', quantity: 2, unitPurchasePrice: 200 },
    ],
    discountReceived: 60,
    freightCost: 90,
    taxAndExtraCosts: 30,
  });

  // subtotal = 600; netExtra = 90 + 30 - 60 = +60 (+10%)
  assert.equal(allocated.subtotal, 600);
  assert.equal(allocated.totalAmount, 660);
  assert.equal(allocated.items[0].totalUnitCost, 110);
  assert.equal(allocated.items[1].totalUnitCost, 220);
});

test('validateReturnItems prevents duplicate returns exceeding sold quantity', () => {
  const existingReturns: SaleReturnRecord[] = [
    {
      id: 'ret_1',
      companyId: 'comp_1',
      returnNumber: 'DEV-001',
      originType: 'sale',
      originId: 'sale_1',
      originNumber: 'PED-1',
      customerName: 'Cliente',
      resolution: 'refund',
      reason: 'Avaria',
      items: [
        { productId: 'p1', productName: 'Produto X', soldQuantity: 3, returnQuantity: 2, unitPrice: 100, refundSubtotal: 200, restock: true },
      ],
      totalAmount: 200,
      authorizedBy: 'Admin',
      authorizedRole: 'admin',
      status: 'completed',
      createdBy: 'Admin',
      createdAt: '2026-12-12',
      history: [],
    },
  ];

  const tooMuch = validateReturnItems({
    originId: 'sale_1',
    requestedItems: [{ productId: 'p1', productName: 'Produto X', soldQuantity: 3, returnQuantity: 2 }],
    existingReturns,
  });
  assert.equal(tooMuch.valid, false);

  const ok = validateReturnItems({
    originId: 'sale_1',
    requestedItems: [{ productId: 'p1', productName: 'Produto X', soldQuantity: 3, returnQuantity: 1 }],
    existingReturns,
  });
  assert.equal(ok.valid, true);
});

test('POS discount calculation, split payments, and expected cash drawer balance work correctly', () => {
  const disc = computePosDiscountAndTotal({
    grossSubtotal: 1000,
    itemsDiscountTotal: 100,
    generalDiscountType: 'percent',
    generalDiscountInput: 10,
  });
  assert.equal(disc.generalDiscountValue, 90);
  assert.equal(disc.totalDiscount, 190);
  assert.equal(disc.totalAmount, 810);
  assert.equal(disc.effectiveDiscountPercent, 19);

  assert.equal(
    validatePosSplitPayments(
      [
        { method: 'pix', amount: 500, accountId: 'acc_1' },
        { method: 'cash', amount: 310, accountId: 'acc_cash' },
      ],
      810,
    ).valid,
    true,
  );
  assert.equal(
    validatePosSplitPayments([{ method: 'pix', amount: 500, accountId: 'acc_1' }], 810).valid,
    false,
  );

  const session: CashRegisterSession = {
    id: 'cx_1',
    companyId: 'comp_1',
    registerName: 'PDV 01',
    operatorUid: 'u1',
    operatorName: 'Operador',
    accountId: 'acc_cash',
    status: 'open',
    openingAmount: 200,
    expectedCashAmount: 200,
    openedAt: '2026-12-26T08:00',
    movements: [
      { id: 'm1', type: 'sale_cash', amount: 310, reason: 'Venda', by: 'Op', at: '2026-12-26T09:00' },
      { id: 'm2', type: 'supply', amount: 100, reason: 'Troco', by: 'Op', at: '2026-12-26T10:00' },
      { id: 'm3', type: 'bleed', amount: 150, reason: 'Cofre', by: 'Op', at: '2026-12-26T11:00' },
    ],
  };
  assert.equal(computeExpectedDrawerCash(session), 460);
});
