import type {
  Commission,
  CommissionSettings,
  DashboardFilters,
  DashboardMetrics,
  Goal,
  Opportunity,
  OrderStatus,
  PaymentStatus,
  Product,
  Sale,
  Seller,
  SellerRankingRow,
} from '../types/salespro';

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatBRL(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatPercent(value: number, decimals = 1): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe.toFixed(decimals).replace('.', ',')}%`;
}

export function formatDateTimeBR(isoString: string): string {
  if (!isoString) return '—';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return isoString;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export function formatDateBR(isoString: string): string {
  if (!isoString) return '—';
  const normalized = isoString.length === 10 ? `${isoString}T12:00:00` : isoString;
  const dt = new Date(normalized);
  if (Number.isNaN(dt.getTime())) return isoString;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(dt);
}

export function formatCPFInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

export function isValidCPF(cpf: string): boolean {
  const digits = cpf.replace(/\D/g, '');
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;
  return true;
}

export function calculateSaleTotal(quantity: number, unitPrice: number, discount: number): number {
  const safeQty = Math.max(0, Number.isFinite(quantity) ? quantity : 0);
  const safePrice = Math.max(0, Number.isFinite(unitPrice) ? unitPrice : 0);
  const safeDiscount = Math.max(0, Number.isFinite(discount) ? discount : 0);
  return Math.max(0, roundCurrency(safeQty * safePrice - safeDiscount));
}

export function isSaleValidForRevenue(orderStatus: OrderStatus): boolean {
  return orderStatus !== 'cancelled' && orderStatus !== 'returned';
}

export function isSaleCommissionEligible(
  orderStatus: OrderStatus,
  paymentStatus: PaymentStatus,
): boolean {
  return isSaleValidForRevenue(orderStatus) && paymentStatus === 'paid';
}

export function getMonthKey(isoDate: string): string {
  if (!isoDate || isoDate.length < 7) return new Date().toISOString().slice(0, 7);
  return isoDate.slice(0, 7);
}

export function resolveProgressiveTier(
  attainmentPercent: number,
  settings: CommissionSettings,
): { ratePercent: number; tierBonus: number; tierLabel: string } {
  const sorted = [...settings.tiers].sort((a, b) => a.minPercent - b.minPercent);
  for (const tier of sorted) {
    if (attainmentPercent >= tier.minPercent && attainmentPercent <= tier.maxPercent) {
      return {
        ratePercent: tier.ratePercent,
        tierBonus: tier.bonusAmount,
        tierLabel: tier.label,
      };
    }
  }
  const highest = sorted[sorted.length - 1];
  if (highest && attainmentPercent > highest.maxPercent) {
    return {
      ratePercent: highest.ratePercent,
      tierBonus: highest.bonusAmount,
      tierLabel: highest.label,
    };
  }
  return {
    ratePercent: settings.defaultPercent,
    tierBonus: 0,
    tierLabel: 'Padrão',
  };
}

export function calculateSaleCommission(params: {
  totalAmount: number;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  seller: Pick<Seller, 'monthlyGoal' | 'commissionPercent'>;
  product?: Pick<Product, 'commissionPercent'>;
  sellerMonthlyPaidRevenue: number;
  settings: CommissionSettings;
}): {
  eligible: boolean;
  ratePercent: number;
  fixedBonus: number;
  tierBonus: number;
  totalCommission: number;
  tierLabel: string;
} {
  const { totalAmount, orderStatus, paymentStatus, seller, product, sellerMonthlyPaidRevenue, settings } = params;
  const eligible = isSaleCommissionEligible(orderStatus, paymentStatus);

  if (!eligible || totalAmount <= 0) {
    return {
      eligible: false,
      ratePercent: 0,
      fixedBonus: 0,
      tierBonus: 0,
      totalCommission: 0,
      tierLabel: 'Inelegível',
    };
  }

  let ratePercent = seller.commissionPercent || settings.defaultPercent;
  let fixedBonus = 0;
  let tierBonus = 0;
  let tierLabel = 'Percentual do Vendedor';

  if (settings.mode === 'progressive_goal') {
    const goal = seller.monthlyGoal > 0 ? seller.monthlyGoal : 1;
    const attainmentPercent = (sellerMonthlyPaidRevenue / goal) * 100;
    const resolved = resolveProgressiveTier(attainmentPercent, settings);
    ratePercent = resolved.ratePercent;
    tierBonus = resolved.tierBonus;
    tierLabel = resolved.tierLabel;
  } else if (settings.mode === 'product_based') {
    ratePercent = product?.commissionPercent ?? seller.commissionPercent ?? settings.defaultPercent;
    tierLabel = 'Por Produto';
  } else if (settings.mode === 'fixed_plus_percent') {
    ratePercent = seller.commissionPercent || settings.defaultPercent;
    fixedBonus = settings.fixedPerSale;
    tierLabel = 'Fixa + Percentual';
  } else if (settings.mode === 'percentage') {
    ratePercent = seller.commissionPercent || settings.defaultPercent;
    tierLabel = 'Percentual Individual';
  }

  const variableAmount = roundCurrency((totalAmount * ratePercent) / 100);
  const totalCommission = roundCurrency(variableAmount + fixedBonus);

  return {
    eligible: true,
    ratePercent,
    fixedBonus,
    tierBonus,
    totalCommission,
    tierLabel,
  };
}

export function buildMotivationalMessage(
  sellerFirstName: string,
  monthlyGoal: number,
  realizedRevenue: number,
): string {
  if (monthlyGoal <= 0) {
    return `${sellerFirstName}, você acumula ${formatBRL(realizedRevenue)} em vendas válidas neste mês.`;
  }
  const percent = (realizedRevenue / monthlyGoal) * 100;
  const remaining = Math.max(0, roundCurrency(monthlyGoal - realizedRevenue));

  if (percent >= 120) {
    const surplus = roundCurrency(realizedRevenue - monthlyGoal);
    return `Desempenho extraordinário, ${sellerFirstName}! Você atingiu ${Math.round(percent)}% da meta mensal (+${formatBRL(surplus)} acima do objetivo) e desbloqueou a faixa máxima de comissão.`;
  }
  if (percent >= 100) {
    const surplus = roundCurrency(realizedRevenue - monthlyGoal);
    return `Parabéns, ${sellerFirstName}! Meta mensal batida com ${Math.round(percent)}% de alcance (+${formatBRL(surplus)} acima do objetivo).`;
  }
  if (percent >= 80) {
    return `Você já atingiu ${Math.round(percent)}% da sua meta mensal! Faltam apenas ${formatBRL(remaining)} para chegar ao objetivo.`;
  }
  if (percent >= 50) {
    return `Bom ritmo, ${sellerFirstName}! Você alcançou ${Math.round(percent)}% da sua meta mensal. Faltam ${formatBRL(remaining)} para bater o alvo.`;
  }
  return `Foco no objetivo, ${sellerFirstName}: você está com ${Math.round(percent)}% da meta mensal. Faltam ${formatBRL(remaining)} para completar a meta.`;
}

function getStartOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

function getStartOfWeek(d: Date): Date {
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff, 0, 0, 0, 0);
}

export function computeDashboardMetrics(params: {
  sales: Sale[];
  sellers: Seller[];
  goals: Goal[];
  commissions: Commission[];
  opportunities: Opportunity[];
  settings: CommissionSettings;
  filters: DashboardFilters;
  referenceDate?: Date;
}): DashboardMetrics {
  const {
    sales,
    sellers,
    goals,
    commissions,
    opportunities,
    settings,
    filters,
    referenceDate = new Date(),
  } = params;

  const refDayStart = getStartOfDay(referenceDate);
  const refWeekStart = getStartOfWeek(referenceDate);
  const monthKey = filters.monthKey || referenceDate.toISOString().slice(0, 7);

  const [yrStr, moStr] = monthKey.split('-');
  const yr = Number(yrStr) || referenceDate.getFullYear();
  const mo = Number(moStr) || referenceDate.getMonth() + 1;
  const prevDate = new Date(yr, mo - 2, 1);
  const prevMonthKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

  const matchesDimension = (s: { sellerId: string; team: string; productId?: string }) => {
    if (filters.sellerId !== 'all' && s.sellerId !== filters.sellerId) return false;
    if (filters.team !== 'all' && s.team !== filters.team) return false;
    if (filters.productId !== 'all' && s.productId && s.productId !== filters.productId) return false;
    return true;
  };

  const dimensionSales = sales.filter(matchesDimension);
  const validDimensionSales = dimensionSales.filter((s) => isSaleValidForRevenue(s.orderStatus));

  const dailyRevenue = roundCurrency(
    validDimensionSales
      .filter((s) => {
        const dt = new Date(s.saleDate);
        return dt >= refDayStart && dt <= new Date(refDayStart.getTime() + 86400000 - 1);
      })
      .reduce((acc, s) => acc + s.totalAmount, 0),
  );

  const weeklyRevenue = roundCurrency(
    validDimensionSales
      .filter((s) => {
        const dt = new Date(s.saleDate);
        return dt >= refWeekStart && dt <= new Date(refWeekStart.getTime() + 7 * 86400000 - 1);
      })
      .reduce((acc, s) => acc + s.totalAmount, 0),
  );

  const monthlySales = validDimensionSales.filter((s) => getMonthKey(s.saleDate) === monthKey);
  const monthlyRevenue = roundCurrency(monthlySales.reduce((acc, s) => acc + s.totalAmount, 0));

  const prevMonthSales = validDimensionSales.filter((s) => getMonthKey(s.saleDate) === prevMonthKey);
  const previousPeriodRevenue = roundCurrency(prevMonthSales.reduce((acc, s) => acc + s.totalAmount, 0));

  const periodComparisonPercent =
    previousPeriodRevenue > 0
      ? roundCurrency(((monthlyRevenue - previousPeriodRevenue) / previousPeriodRevenue) * 100)
      : monthlyRevenue > 0
        ? 100
        : 0;

  const periodFilteredSales = validDimensionSales.filter((s) => {
    const dt = new Date(s.saleDate);
    if (filters.period === 'today') {
      return dt >= refDayStart && dt <= new Date(refDayStart.getTime() + 86400000 - 1);
    }
    if (filters.period === 'week') {
      return dt >= refWeekStart && dt <= new Date(refWeekStart.getTime() + 7 * 86400000 - 1);
    }
    if (filters.period === 'month') {
      return getMonthKey(s.saleDate) === monthKey;
    }
    if (filters.period === 'quarter') {
      const m = dt.getMonth();
      const qStartMonth = Math.floor((mo - 1) / 3) * 3;
      return dt.getFullYear() === yr && m >= qStartMonth && m <= qStartMonth + 2;
    }
    return true;
  });

  const filteredRevenue = roundCurrency(periodFilteredSales.reduce((acc, s) => acc + s.totalAmount, 0));
  const ordersCount = periodFilteredSales.length;
  const cancelledOrReturnedCount = dimensionSales.filter((s) => !isSaleValidForRevenue(s.orderStatus)).length;
  const ticketMedio = ordersCount > 0 ? roundCurrency(filteredRevenue / ordersCount) : 0;

  const activeSellers = sellers.filter(
    (sel) =>
      sel.status === 'active' &&
      (filters.sellerId === 'all' || sel.id === filters.sellerId) &&
      (filters.team === 'all' || sel.team === filters.team),
  );

  const findCompanyGoal = (period: 'daily' | 'weekly' | 'monthly'): number => {
    if (filters.sellerId !== 'all') {
      const targetSeller = sellers.find((s) => s.id === filters.sellerId);
      if (targetSeller) {
        if (period === 'daily') return targetSeller.dailyGoal;
        if (period === 'weekly') return targetSeller.weeklyGoal;
        return targetSeller.monthlyGoal;
      }
    }
    if (filters.team !== 'all') {
      const explicitTeamGoal = goals.find(
        (g) => g.scope === 'team' && g.period === period && g.targetId === filters.team && g.monthKey === monthKey,
      );
      if (explicitTeamGoal) return explicitTeamGoal.targetAmount;
      return roundCurrency(
        activeSellers.reduce((acc, s) => acc + (period === 'daily' ? s.dailyGoal : period === 'weekly' ? s.weeklyGoal : s.monthlyGoal), 0),
      );
    }
    const companyGoal = goals.find(
      (g) => g.scope === 'company' && g.period === period && g.monthKey === monthKey,
    );
    if (companyGoal) return companyGoal.targetAmount;
    return roundCurrency(
      activeSellers.reduce((acc, s) => acc + (period === 'daily' ? s.dailyGoal : period === 'weekly' ? s.weeklyGoal : s.monthlyGoal), 0),
    );
  };

  const dailyGoal = findCompanyGoal('daily');
  const weeklyGoal = findCompanyGoal('weekly');
  const monthlyGoal = findCompanyGoal('monthly');

  const dailyAttainmentPercent = dailyGoal > 0 ? roundCurrency((dailyRevenue / dailyGoal) * 100) : 0;
  const weeklyAttainmentPercent = weeklyGoal > 0 ? roundCurrency((weeklyRevenue / weeklyGoal) * 100) : 0;
  const monthlyAttainmentPercent = monthlyGoal > 0 ? roundCurrency((monthlyRevenue / monthlyGoal) * 100) : 0;

  const filteredCommissions = commissions.filter((c) => {
    if (filters.sellerId !== 'all' && c.sellerId !== filters.sellerId) return false;
    if (filters.team !== 'all') {
      const seller = sellers.find((s) => s.id === c.sellerId);
      if (seller && seller.team !== filters.team) return false;
    }
    if (filters.period === 'month' && c.periodMonth !== monthKey) return false;
    return c.status !== 'cancelled';
  });

  const commissionsGenerated = roundCurrency(
    filteredCommissions.reduce((acc, c) => acc + c.totalCommission, 0),
  );
  const commissionsApproved = roundCurrency(
    filteredCommissions.filter((c) => c.status === 'approved').reduce((acc, c) => acc + c.totalCommission, 0),
  );
  const commissionsPending = roundCurrency(
    filteredCommissions.filter((c) => c.status === 'pending').reduce((acc, c) => acc + c.totalCommission, 0),
  );
  const commissionsPaid = roundCurrency(
    filteredCommissions.filter((c) => c.status === 'paid').reduce((acc, c) => acc + c.totalCommission, 0),
  );

  const filteredOpps = opportunities.filter((o) => {
    if (filters.sellerId !== 'all' && o.sellerId !== filters.sellerId) return false;
    if (filters.team !== 'all' && o.team !== filters.team) return false;
    if (filters.period === 'month' && o.monthKey !== monthKey) return false;
    return true;
  });
  const wonOpps = filteredOpps.filter((o) => o.stage === 'won').length;
  const conversionRate =
    filteredOpps.length > 0 ? roundCurrency((wonOpps / filteredOpps.length) * 100) : null;

  const rankingBase = sellers
    .filter((sel) => filters.team === 'all' || sel.team === filters.team)
    .map((sel) => {
      const selSales = periodFilteredSales.filter((s) => s.sellerId === sel.id);
      const revenue = roundCurrency(selSales.reduce((acc, s) => acc + s.totalAmount, 0));
      const orders = selSales.length;
      const selComms = filteredCommissions
        .filter((c) => c.sellerId === sel.id)
        .reduce((acc, c) => acc + c.totalCommission, 0);
      const selOpps = opportunities.filter(
        (o) => o.sellerId === sel.id && (filters.period !== 'month' || o.monthKey === monthKey),
      );
      const selWon = selOpps.filter((o) => o.stage === 'won').length;
      const attainmentPercent =
        sel.monthlyGoal > 0 ? roundCurrency((revenue / sel.monthlyGoal) * 100) : 0;

      return {
        rank: 0,
        sellerId: sel.id,
        sellerName: sel.fullName,
        avatarUrl: sel.avatarUrl,
        team: sel.team,
        revenue,
        ordersCount: orders,
        monthlyGoal: sel.monthlyGoal,
        attainmentPercent,
        remainingToGoal: Math.max(0, roundCurrency(sel.monthlyGoal - revenue)),
        commissionsTotal: roundCurrency(selComms),
        rankingBonus: 0,
        ticketMedio: orders > 0 ? roundCurrency(revenue / orders) : 0,
        conversionRate: selOpps.length > 0 ? roundCurrency((selWon / selOpps.length) * 100) : null,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const ranking: SellerRankingRow[] = rankingBase.map((row, idx) => {
    const rank = idx + 1;
    let rankingBonus = 0;
    if (row.revenue > 0) {
      if (rank === 1) rankingBonus = settings.rankingFirstPlaceBonus;
      else if (rank === 2) rankingBonus = settings.rankingSecondPlaceBonus;
      else if (rank === 3) rankingBonus = settings.rankingThirdPlaceBonus;
    }
    return { ...row, rank, rankingBonus };
  });

  const productMap = new Map<
    string,
    { productId: string; productName: string; quantity: number; revenue: number; orders: number }
  >();
  for (const s of periodFilteredSales) {
    const existing = productMap.get(s.productId) ?? {
      productId: s.productId,
      productName: s.productName,
      quantity: 0,
      revenue: 0,
      orders: 0,
    };
    existing.quantity += s.quantity;
    existing.revenue = roundCurrency(existing.revenue + s.totalAmount);
    existing.orders += 1;
    productMap.set(s.productId, existing);
  }
  const topProducts = Array.from(productMap.values()).sort((a, b) => b.revenue - a.revenue);

  const dayBuckets = new Map<string, { revenue: number; orders: number }>();
  for (const s of periodFilteredSales) {
    const dateKey = s.saleDate.slice(0, 10);
    const curr = dayBuckets.get(dateKey) ?? { revenue: 0, orders: 0 };
    curr.revenue = roundCurrency(curr.revenue + s.totalAmount);
    curr.orders += 1;
    dayBuckets.set(dateKey, curr);
  }
  const evolutionSeries = Array.from(dayBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, vals]) => {
      const [, m, d] = dateKey.split('-');
      return {
        label: d && m ? `${d}/${m}` : dateKey,
        dateKey,
        revenue: vals.revenue,
        orders: vals.orders,
      };
    });

  const teams = Array.from(new Set(sellers.map((s) => s.team)));
  const teamPerformance = teams.map((team) => {
    const teamSales = periodFilteredSales.filter((s) => s.team === team);
    const revenue = roundCurrency(teamSales.reduce((acc, s) => acc + s.totalAmount, 0));
    const explicitTeamGoal = goals.find(
      (g) => g.scope === 'team' && g.period === 'monthly' && g.targetId === team && g.monthKey === monthKey,
    );
    const goal =
      explicitTeamGoal?.targetAmount ??
      roundCurrency(
        sellers
          .filter((s) => s.team === team && s.status === 'active')
          .reduce((acc, s) => acc + s.monthlyGoal, 0),
      );
    return {
      team,
      revenue,
      goal,
      attainmentPercent: goal > 0 ? roundCurrency((revenue / goal) * 100) : 0,
      orders: teamSales.length,
    };
  });

  return {
    dailyRevenue,
    weeklyRevenue,
    monthlyRevenue,
    previousPeriodRevenue,
    periodComparisonPercent,
    filteredRevenue,
    ordersCount,
    cancelledOrReturnedCount,
    ticketMedio,
    dailyGoal,
    weeklyGoal,
    monthlyGoal,
    dailyAttainmentPercent,
    weeklyAttainmentPercent,
    monthlyAttainmentPercent,
    commissionsGenerated,
    commissionsApproved,
    commissionsPending,
    commissionsPaid,
    conversionRate,
    ranking,
    topProducts,
    evolutionSeries,
    teamPerformance,
  };
}

export function matchesCompany(recordCompanyId: string | undefined, activeCompanyId: string): boolean {
  if (!activeCompanyId) return true;
  if (!recordCompanyId) return true;
  return recordCompanyId === activeCompanyId;
}

export function buildNotificationPreview(params: {
  eventType: string;
  seller?: Seller;
  revenue?: number;
  goal?: number;
  commissionTotal?: number;
}): { subject: string; message: string } {
  const name = params.seller?.fullName.split(' ')[0] ?? 'Equipe';
  const rev = params.revenue ?? 0;
  const goal = params.goal ?? params.seller?.monthlyGoal ?? 0;
  const pct = goal > 0 ? Math.round((rev / goal) * 100) : 0;
  const missing = Math.max(0, roundCurrency(goal - rev));
  const comm = params.commissionTotal ?? 0;

  switch (params.eventType) {
    case 'goal_near':
      if (missing <= 0) {
        const surplus = roundCurrency(rev - goal);
        return {
          subject: `Meta mensal atingida (${pct}% do objetivo)!`,
          message: `Excelente, ${name}! Você já alcançou ${pct}% da meta mensal (${formatBRL(rev)} de ${formatBRL(goal)}), superando o objetivo em ${formatBRL(surplus)}.`,
        };
      }
      return {
        subject: `Você está a ${formatBRL(missing)} da sua meta mensal!`,
        message: `Olá ${name}, você já atingiu ${pct}% da sua meta (${formatBRL(rev)} de ${formatBRL(goal)}). Faltam apenas ${formatBRL(missing)} para alcançar 100%!`,
      };
    case 'goal_achieved':
      return {
        subject: `Meta atingida! Parabéns pelo resultado no SalesPro`,
        message: `Excelente trabalho, ${name}! Você bateu a meta do mês com ${formatBRL(rev)} (${pct}%). Sua faixa de comissão progressiva foi atualizada.`,
      };
    case 'commission_released':
    case 'commission_paid':
      return {
        subject: `Aviso de Comissão — SalesPro Financeiro`,
        message: `Olá ${name}, sua comissão referente ao fechamento mensal no valor de ${formatBRL(comm)} foi aprovada e atualizada no seu painel financeiro.`,
      };
    case 'weekly_ranking':
      return {
        subject: `Ranking Semanal Comercial — SalesPro`,
        message: `Confira o ranking semanal da equipe comercial: liderança em ${formatBRL(rev)} com ${pct}% da meta atingida.`,
      };
    default:
      return {
        subject: `Resumo Diário de Vendas — SalesPro`,
        message: `Resumo de desempenho para ${name}: realizado ${formatBRL(rev)} (${pct}% da meta de ${formatBRL(goal)}).`,
      };
  }
}
