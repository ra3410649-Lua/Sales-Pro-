import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMotivationalMessage,
  buildNotificationPreview,
  calculateSaleCommission,
  calculateSaleTotal,
  computeDashboardMetrics,
  isSaleCommissionEligible,
  matchesCompany,
  resolveProgressiveTier,
} from './salesEngine';
import type { Commission, CommissionSettings, Goal, Opportunity, Product, Sale, Seller } from '../types/salespro';

const defaultSettings: CommissionSettings = {
  id: 'default',
  mode: 'progressive_goal',
  fixedPerSale: 100,
  defaultPercent: 2,
  rankingFirstPlaceBonus: 1500,
  rankingSecondPlaceBonus: 800,
  rankingThirdPlaceBonus: 400,
  tiers: [
    { label: 'Faixa 1 (Até 79%)', minPercent: 0, maxPercent: 79.99, ratePercent: 1, bonusAmount: 0 },
    { label: 'Faixa 2 (80% a 99%)', minPercent: 80, maxPercent: 99.99, ratePercent: 2, bonusAmount: 0 },
    { label: 'Faixa 3 (100% a 119%)', minPercent: 100, maxPercent: 119.99, ratePercent: 3, bonusAmount: 500 },
    { label: 'Faixa 4 (Acima de 120%)', minPercent: 120, maxPercent: 9999, ratePercent: 5, bonusAmount: 1200 },
  ],
  updatedBy: 'Admin',
};

const sampleSeller: Seller = {
  id: 'sel_1',
  fullName: 'Camila Andrade',
  cpf: '123.456.789-00',
  email: 'camila@salespro.com.br',
  phone: '(11) 3000-1000',
  whatsapp: '5511999991000',
  avatarUrl: '',
  admissionDate: '2024-02-01',
  jobTitle: 'Executiva Enterprise',
  team: 'Enterprise',
  dailyGoal: 1500,
  weeklyGoal: 7500,
  monthlyGoal: 30000,
  commissionPercent: 3,
  status: 'active',
  loginUsername: 'camila.andrade',
};

const sampleProduct: Product = {
  id: 'prod_1',
  name: 'Plano Corporativo Anual',
  sku: 'SP-ENT-01',
  category: 'SaaS',
  unitPrice: 10000,
  commissionPercent: 4,
  active: true,
};

test('calculateSaleTotal deducts discount and prevents negative totals', () => {
  assert.equal(calculateSaleTotal(2, 1500, 300), 2700);
  assert.equal(calculateSaleTotal(1, 500, 900), 0);
});

test('cancelled, returned, or unpaid sales are never eligible for commission', () => {
  assert.equal(isSaleCommissionEligible('completed', 'paid'), true);
  assert.equal(isSaleCommissionEligible('cancelled', 'paid'), false);
  assert.equal(isSaleCommissionEligible('returned', 'paid'), false);
  assert.equal(isSaleCommissionEligible('completed', 'pending'), false);
  assert.equal(isSaleCommissionEligible('completed', 'overdue'), false);
  assert.equal(isSaleCommissionEligible('completed', 'refunded'), false);

  const cancelledCalc = calculateSaleCommission({
    totalAmount: 10000,
    orderStatus: 'cancelled',
    paymentStatus: 'paid',
    seller: sampleSeller,
    product: sampleProduct,
    sellerMonthlyPaidRevenue: 30000,
    settings: defaultSettings,
  });
  assert.equal(cancelledCalc.eligible, false);
  assert.equal(cancelledCalc.totalCommission, 0);
});

test('progressive goal commission tiers resolve 1%, 2%, 3%, and 5% accurately', () => {
  assert.equal(resolveProgressiveTier(70, defaultSettings).ratePercent, 1);
  assert.equal(resolveProgressiveTier(85, defaultSettings).ratePercent, 2);
  assert.equal(resolveProgressiveTier(105, defaultSettings).ratePercent, 3);
  assert.equal(resolveProgressiveTier(125, defaultSettings).ratePercent, 5);

  const at85Percent = calculateSaleCommission({
    totalAmount: 10000,
    orderStatus: 'completed',
    paymentStatus: 'paid',
    seller: sampleSeller,
    product: sampleProduct,
    sellerMonthlyPaidRevenue: 25500,
    settings: defaultSettings,
  });
  assert.equal(at85Percent.eligible, true);
  assert.equal(at85Percent.ratePercent, 2);
  assert.equal(at85Percent.totalCommission, 200);
});

test('product-based and fixed+percent commission modes work properly', () => {
  const productMode: CommissionSettings = { ...defaultSettings, mode: 'product_based' };
  const prodRes = calculateSaleCommission({
    totalAmount: 5000,
    orderStatus: 'completed',
    paymentStatus: 'paid',
    seller: sampleSeller,
    product: sampleProduct,
    sellerMonthlyPaidRevenue: 5000,
    settings: productMode,
  });
  assert.equal(prodRes.ratePercent, 4);
  assert.equal(prodRes.totalCommission, 200);

  const fixedPlusMode: CommissionSettings = { ...defaultSettings, mode: 'fixed_plus_percent', fixedPerSale: 150 };
  const fixedRes = calculateSaleCommission({
    totalAmount: 10000,
    orderStatus: 'completed',
    paymentStatus: 'paid',
    seller: sampleSeller,
    product: sampleProduct,
    sellerMonthlyPaidRevenue: 10000,
    settings: fixedPlusMode,
  });
  assert.equal(fixedRes.totalCommission, 450);
});

test('computeDashboardMetrics aggregates revenue, average ticket, conversion, and excludes cancelled orders', () => {
  const refDate = new Date('2026-12-09T14:00:00');
  const sales: Sale[] = [
    {
      id: 's1',
      orderNumber: 'PED-1001',
      sellerId: 'sel_1',
      sellerName: 'Camila Andrade',
      sellerUid: 'u1',
      team: 'Enterprise',
      customerName: 'TechSul Ltda',
      productId: 'prod_1',
      productName: 'Plano Corporativo Anual',
      quantity: 2,
      unitPrice: 10500,
      discount: 0,
      totalAmount: 21000,
      paymentMethod: 'PIX',
      paymentStatus: 'paid',
      orderStatus: 'completed',
      saleDate: '2026-12-09T10:30:00',
      commissionAmount: 420,
      commissionRateApplied: 2,
      commissionEligible: true,
      history: [],
    },
    {
      id: 's2',
      orderNumber: 'PED-1002',
      sellerId: 'sel_1',
      sellerName: 'Camila Andrade',
      sellerUid: 'u1',
      team: 'Enterprise',
      customerName: 'Cancelada SA',
      productId: 'prod_1',
      productName: 'Plano Corporativo Anual',
      quantity: 1,
      unitPrice: 5000,
      discount: 0,
      totalAmount: 5000,
      paymentMethod: 'Boleto',
      paymentStatus: 'refunded',
      orderStatus: 'cancelled',
      saleDate: '2026-12-09T11:00:00',
      commissionAmount: 0,
      commissionRateApplied: 0,
      commissionEligible: false,
      history: [],
    },
  ];
  const goals: Goal[] = [
    {
      id: 'g1',
      scope: 'company',
      period: 'monthly',
      targetId: 'company',
      targetName: 'Empresa',
      monthKey: '2026-12',
      targetAmount: 30000,
    },
  ];
  const commissions: Commission[] = [
    {
      id: 'c1',
      saleId: 's1',
      orderNumber: 'PED-1001',
      sellerId: 'sel_1',
      sellerName: 'Camila Andrade',
      sellerUid: 'u1',
      periodMonth: '2026-12',
      baseAmount: 21000,
      ratePercent: 2,
      fixedBonus: 0,
      tierBonus: 0,
      totalCommission: 420,
      status: 'approved',
    },
  ];
  const opportunities: Opportunity[] = [
    { id: 'o1', sellerId: 'sel_1', sellerUid: 'u1', team: 'Enterprise', leadName: 'Lead 1', stage: 'won', estimatedValue: 21000, monthKey: '2026-12' },
    { id: 'o2', sellerId: 'sel_1', sellerUid: 'u1', team: 'Enterprise', leadName: 'Lead 2', stage: 'proposal', estimatedValue: 15000, monthKey: '2026-12' },
  ];

  const metrics = computeDashboardMetrics({
    sales,
    sellers: [sampleSeller],
    goals,
    commissions,
    opportunities,
    settings: defaultSettings,
    filters: { period: 'month', sellerId: 'all', team: 'all', productId: 'all', monthKey: '2026-12' },
    referenceDate: refDate,
  });

  assert.equal(metrics.monthlyRevenue, 21000);
  assert.equal(metrics.ordersCount, 1);
  assert.equal(metrics.cancelledOrReturnedCount, 1);
  assert.equal(metrics.ticketMedio, 21000);
  assert.equal(metrics.monthlyAttainmentPercent, 70);
  assert.equal(metrics.commissionsApproved, 420);
  assert.equal(metrics.conversionRate, 50);
  assert.equal(metrics.ranking[0].rankingBonus, 1500);
});

test('buildMotivationalMessage creates contextual Portuguese progress text', () => {
  const msg = buildMotivationalMessage('Camila', 30000, 25500);
  assert.match(msg, /85%/);
  assert.match(msg, /4\.500,00/);
});

test('buildNotificationPreview handles both near-goal and exceeded-goal states cleanly', () => {
  const near = buildNotificationPreview({
    eventType: 'goal_near',
    seller: sampleSeller,
    revenue: 25500,
    goal: 30000,
  });
  assert.match(near.message, /85%/);
  assert.match(near.message, /4\.500,00/);

  const exceeded = buildNotificationPreview({
    eventType: 'goal_near',
    seller: sampleSeller,
    revenue: 36000,
    goal: 30000,
  });
  assert.match(exceeded.message, /120%/);
  assert.doesNotMatch(exceeded.message, /Faltam apenas R\$ 0,00/);
});

test('matchesCompany isolates records per tenant while keeping legacy unscoped docs', () => {
  assert.equal(matchesCompany('comp_1', 'comp_1'), true);
  assert.equal(matchesCompany('comp_2', 'comp_1'), false);
  assert.equal(matchesCompany(undefined, 'comp_1'), true);
  assert.equal(matchesCompany('', 'comp_1'), true);
});

test('buildNotificationPreview uses zero defaults instead of fabricated revenue/goal numbers', () => {
  const withoutSeller = buildNotificationPreview({
    eventType: 'commission_approved',
  });
  assert.doesNotMatch(withoutSeller.message, /21\.000/);
  assert.doesNotMatch(withoutSeller.message, /30\.000/);
  assert.doesNotMatch(withoutSeller.message, /1\.260/);
  assert.match(withoutSeller.message, /0,00/);

  const withSeller = buildNotificationPreview({
    eventType: 'commission_approved',
    seller: sampleSeller,
  });
  assert.doesNotMatch(withSeller.message, /21\.000/);
  assert.doesNotMatch(withSeller.message, /1\.260/);
  assert.match(withSeller.message, /realizado R\$\s0,00/);
  assert.match(withSeller.message, /30\.000,00/);
});
