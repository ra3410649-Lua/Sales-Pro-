import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  buildDuplicatedProductDraft,
  calculatePayrollEntry,
  checkProductSafeDeletion,
  computeAccountingSummary,
  computeAnnualDeclarationDraft,
} from './erp2Engine';
import { verifyMercadoPagoWebhookSignature } from '../../server/mercadoPago';
import type { Product, Sale } from '../types/salespro';
import type { FinancialTransaction, PosSaleRecord, PurchaseOrder, StockMovement } from '../types/erp';
import type { Employee } from '../types/erp2';

const baseProduct: Product = {
  id: 'prod_1',
  name: 'Notebook Pro',
  sku: 'NB-01',
  category: 'Hardware',
  unitPrice: 5000,
  purchasePrice: 3000,
  additionalCosts: 200,
  totalCost: 3200,
  commissionPercent: 4,
  stockQty: 12,
  active: true,
};

test('checkProductSafeDeletion blocks permanent deletion when sales or stock movements exist', () => {
  const sale = { id: 's1', productId: 'prod_1' } as Sale;
  const blocked = checkProductSafeDeletion('prod_1', [sale], [], [], []);
  assert.equal(blocked.canHardDelete, false);
  assert.equal(blocked.salesCount, 1);

  const pos = { id: 'p1', items: [{ productId: 'prod_1' }] } as unknown as PosSaleRecord;
  const blockedPos = checkProductSafeDeletion('prod_1', [], [pos], [], []);
  assert.equal(blockedPos.canHardDelete, false);
  assert.equal(blockedPos.posSalesCount, 1);

  const po = { id: 'po1', items: [{ productId: 'prod_1' }] } as unknown as PurchaseOrder;
  const move = { id: 'm1', productId: 'prod_1' } as StockMovement;
  assert.equal(checkProductSafeDeletion('prod_1', [], [], [po], [move]).canHardDelete, false);

  const allowed = checkProductSafeDeletion('prod_unused', [sale], [pos], [po], [move]);
  assert.equal(allowed.canHardDelete, true);
});

test('buildDuplicatedProductDraft resets stock and archived state while preserving pricing', () => {
  const draft = buildDuplicatedProductDraft({ ...baseProduct, archived: true }, 'V2');
  assert.equal(draft.sku, 'NB-01-V2');
  assert.equal(draft.stockQty, 0);
  assert.equal(draft.archived, false);
  assert.equal(draft.unitPrice, 5000);
});

test('verifyMercadoPagoWebhookSignature validates authentic HMAC-SHA256 headers and rejects tampered payloads', () => {
  const secret = 'mp_test_secret_123';
  const dataId = '987654321';
  const reqId = 'req-abc';
  const ts = '1700000000';
  const manifest = `id:${dataId};request-id:${reqId};ts:${ts};`;
  const v1 = crypto.createHmac('sha256', secret).update(manifest, 'utf8').digest('hex');

  assert.equal(
    verifyMercadoPagoWebhookSignature({
      xSignatureHeader: `ts=${ts},v1=${v1}`,
      xRequestIdHeader: reqId,
      dataId,
      secret,
    }),
    true,
  );

  assert.equal(
    verifyMercadoPagoWebhookSignature({
      xSignatureHeader: `ts=${ts},v1=${v1}`,
      xRequestIdHeader: reqId,
      dataId: '111111111', // tampered ID
      secret,
    }),
    false,
  );
});

test('calculatePayrollEntry computes CLT INSS, FGTS, IRRF, discounts, and net salary accurately', () => {
  const cltEmp: Employee = {
    id: 'emp_1',
    companyId: 'c1',
    fullName: 'Ana Costa',
    cpf: '123.456.789-00',
    email: 'ana@empresa.com',
    roleTitle: 'Analista',
    department: 'Financeiro',
    baseSalary: 5000,
    dependentsCount: 1,
    admissionDate: '2025-01-10',
    contractType: 'clt',
    workSchedule: '44h',
    status: 'active',
    history: [],
    createdAt: '2025-01-10',
  };

  const entry = calculatePayrollEntry({
    employee: cltEmp,
    overtimeAmount: 500,
    benefitsAmount: 400,
    advancesDiscount: 300,
  });

  assert.equal(entry.grossSalary, 5500);
  assert.ok(entry.inssEmployee > 0);
  assert.equal(entry.fgtsEmployer, 440); // 8% of 5500
  assert.ok(entry.irrfEmployee > 0);
  assert.equal(
    entry.netSalary,
    Math.round((5500 - entry.totalDiscounts + 400) * 100) / 100,
  );
});

test('computeAccountingSummary separates cash basis (Livro Caixa) from accrual basis (Competência)', () => {
  const txs: FinancialTransaction[] = [
    {
      id: 't1',
      companyId: 'c1',
      type: 'income',
      status: 'pending',
      categoryId: 'cat1',
      categoryName: 'Vendas',
      accountId: 'a1',
      accountName: 'Banco',
      counterpartyName: 'Cliente A',
      description: 'Venda a prazo',
      amount: 1000,
      issueDate: '2026-11-15',
      dueDate: '2026-12-15',
      paymentMethod: 'boleto',
      originModule: 'manual',
      reconciled: false,
      createdBy: 'Admin',
      createdAt: '2026-11-15',
    },
    {
      id: 't2',
      companyId: 'c1',
      type: 'income',
      status: 'paid',
      categoryId: 'cat1',
      categoryName: 'Vendas',
      accountId: 'a1',
      accountName: 'Banco',
      counterpartyName: 'Cliente B',
      description: 'Recebido em Dezembro',
      amount: 2000,
      issueDate: '2026-11-28',
      dueDate: '2026-12-05',
      paidAt: '2026-12-05',
      paymentMethod: 'pix',
      originModule: 'manual',
      reconciled: true,
      createdBy: 'Admin',
      createdAt: '2026-11-28',
    },
  ];

  const dec = computeAccountingSummary({ transactions: txs, chartOfAccounts: [], monthKey: '2026-12' });
  assert.equal(dec.cashInflows, 2000);
  assert.equal(dec.competenceRevenues, 0);

  const nov = computeAccountingSummary({ transactions: txs, chartOfAccounts: [], monthKey: '2026-11' });
  assert.equal(nov.cashInflows, 0);
  assert.equal(nov.competenceRevenues, 3000);
});

test('computeAnnualDeclarationDraft aggregates revenue by activity and flags MEI limit', () => {
  const txs: FinancialTransaction[] = [
    {
      id: 'r1',
      companyId: 'c1',
      type: 'income',
      status: 'paid',
      categoryId: 'c',
      categoryName: 'Receita de Vendas Comércio',
      accountId: 'a',
      accountName: 'Banco',
      counterpartyName: 'X',
      description: 'Produtos',
      amount: 60000,
      issueDate: '2026-06-01',
      dueDate: '2026-06-01',
      paymentMethod: 'pix',
      originModule: 'manual',
      reconciled: true,
      createdBy: 'Admin',
      createdAt: '2026-06-01',
    },
    {
      id: 'r2',
      companyId: 'c1',
      type: 'income',
      status: 'paid',
      categoryId: 's',
      categoryName: 'Serviços de Implantação',
      accountId: 'a',
      accountName: 'Banco',
      counterpartyName: 'Y',
      description: 'Serviço',
      amount: 25000,
      issueDate: '2026-08-01',
      dueDate: '2026-08-01',
      paymentMethod: 'pix',
      originModule: 'manual',
      reconciled: true,
      createdBy: 'Admin',
      createdAt: '2026-08-01',
    },
  ];

  const mei = computeAnnualDeclarationDraft({
    companyId: 'c1',
    year: 2026,
    taxRegime: 'mei',
    transactions: txs,
    employees: [],
  });

  assert.equal(mei.declarationType, 'dasn_simei');
  assert.equal(mei.commerceRevenue, 60000);
  assert.equal(mei.servicesRevenue, 25000);
  assert.equal(mei.totalAnnualRevenue, 85000);
  assert.ok(mei.pendingItems.some((item) => item.includes('81.000,00')));
});
