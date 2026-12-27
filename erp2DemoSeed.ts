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
import { DEFAULT_COMPANY_ID } from './erpDemoSeed';
import { calculatePayrollEntry } from '../utils/erp2Engine';
import { roundCurrency } from '../utils/salesEngine';

export interface Erp2DemoDataset {
  paymentCharges: PaymentCharge[];
  fiscalDocuments: FiscalDocument[];
  employees: Employee[];
  hrEvents: HrEvent[];
  payrollRuns: PayrollRun[];
  chartOfAccounts: ChartOfAccountEntry[];
  taxObligations: TaxObligation[];
  annualDeclarations: AnnualDeclarationRecord[];
}

export function buildDemoErp2Dataset(referenceDate = new Date()): Erp2DemoDataset {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const monthKey = `${year}-${month}`;
  const dayIso = (offsetDays: number) => {
    const dt = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate() + offsetDays,
    );
    return dt.toISOString().slice(0, 10);
  };

  // Never seed fake approved Mercado Pago transactions or fake tokens.
  const paymentCharges: PaymentCharge[] = [];

  // Clearly marked non-fiscal commercial receipts (no fake SEFAZ authorization).
  const fiscalDocuments: FiscalDocument[] = [
    {
      id: 'fdoc_demo_1',
      companyId: DEFAULT_COMPANY_ID,
      type: 'commercial_receipt',
      isOfficialFiscal: false,
      number: 'REC-2026-0001',
      status: 'issued_local',
      originType: 'sale',
      originId: 'sale_1001',
      originNumber: 'PED-2026-1001',
      customerName: 'Grupo Horizonte Logística S.A.',
      customerTaxId: '14.520.998/0001-40',
      customerEmail: 'financeiro@horizonte.demo.br',
      amount: 24000,
      issueDate: dayIso(-6),
      notes: 'Comprovante comercial não fiscal de demonstração.',
      providerMessage: 'Documento emitido localmente sem valor fiscal (SEFAZ).',
      createdBy: 'Administrador Geral',
      createdAt: dayIso(-6),
      isDemoData: true,
    },
    {
      id: 'fdoc_demo_2',
      companyId: DEFAULT_COMPANY_ID,
      type: 'payment_receipt',
      isOfficialFiscal: false,
      number: 'CPG-2026-0002',
      status: 'issued_local',
      originType: 'sale',
      originId: 'sale_1002',
      originNumber: 'PED-2026-1002',
      customerName: 'Construtora Atlântica Ltda',
      customerTaxId: '29.881.334/0001-19',
      customerEmail: 'pagamentos@atlantica.demo.br',
      amount: 20000,
      issueDate: dayIso(-2),
      notes: 'Recibo simples de confirmação de pagamento Pix (não substitui NF-e/NFC-e).',
      providerMessage: 'Documento emitido localmente sem valor fiscal (SEFAZ).',
      createdBy: 'Administrador Geral',
      createdAt: dayIso(-2),
      isDemoData: true,
    },
  ];

  const employees: Employee[] = [
    {
      id: 'emp_demo_1',
      companyId: DEFAULT_COMPANY_ID,
      fullName: 'Mariana Oliveira (Demo)',
      cpf: '321.654.987-01',
      rg: '42.118.902-4',
      birthDate: '1991-05-14',
      email: 'mariana.oliveira@demo.salespro.br',
      phone: '(11) 98412-0011',
      address: 'Rua Vergueiro, 1200 — São Paulo/SP',
      roleTitle: 'Coordenadora Financeira',
      department: 'Financeiro',
      baseSalary: 6800,
      dependentsCount: 1,
      admissionDate: '2024-03-04',
      contractType: 'clt',
      workSchedule: 'Seg-Sex · 08:30 às 17:30 (44h)',
      bankName: 'Itaú',
      bankAgency: '0412',
      bankAccount: '33210-4',
      pixKey: 'mariana.oliveira@demo.salespro.br',
      status: 'active',
      history: [
        {
          at: '2024-03-04T09:00:00Z',
          by: 'Administrador Geral',
          action: 'Admissão',
          details: 'Contrato CLT — Coordenadora Financeira (salário base R$ 6.800,00).',
        },
      ],
      createdAt: '2024-03-04',
      isDemoData: true,
    },
    {
      id: 'emp_demo_2',
      companyId: DEFAULT_COMPANY_ID,
      fullName: 'Rafael Santos (Demo)',
      cpf: '456.789.123-09',
      rg: '38.440.119-8',
      birthDate: '1994-11-22',
      email: 'rafael.santos@demo.salespro.br',
      phone: '(11) 97123-4490',
      address: 'Av. Paulista, 900 — São Paulo/SP',
      roleTitle: 'Executivo Comercial Pleno',
      department: 'Comercial',
      baseSalary: 4200,
      dependentsCount: 0,
      admissionDate: '2025-01-15',
      contractType: 'clt',
      workSchedule: 'Seg-Sex · 09:00 às 18:00 (44h)',
      bankName: 'Nubank',
      bankAgency: '0001',
      bankAccount: '551920-2',
      pixKey: '456.789.123-09',
      status: 'active',
      history: [
        {
          at: '2025-01-15T09:00:00Z',
          by: 'Administrador Geral',
          action: 'Admissão',
          details: 'Contrato CLT — Executivo Comercial Pleno.',
        },
      ],
      createdAt: '2025-01-15',
      isDemoData: true,
    },
    {
      id: 'emp_demo_3',
      companyId: DEFAULT_COMPANY_ID,
      fullName: 'Beatriz Almeida (Demo)',
      cpf: '789.123.456-22',
      email: 'beatriz.almeida@demo.salespro.br',
      phone: '(11) 96331-8820',
      roleTitle: 'Operadora de Caixa & Estoque',
      department: 'Operações / PDV',
      baseSalary: 2650,
      dependentsCount: 0,
      admissionDate: '2025-06-02',
      contractType: 'clt',
      workSchedule: 'Seg-Sáb · 44h semanais',
      bankName: 'Bradesco',
      bankAgency: '1234',
      bankAccount: '99812-0',
      pixKey: '(11) 96331-8820',
      status: 'active',
      history: [
        {
          at: '2025-06-02T09:00:00Z',
          by: 'Administrador Geral',
          action: 'Admissão',
          details: 'Contrato CLT — Operadora de Caixa & Estoque.',
        },
      ],
      createdAt: '2025-06-02',
      isDemoData: true,
    },
  ];

  const hrEvents: HrEvent[] = [
    {
      id: 'hrev_demo_1',
      companyId: DEFAULT_COMPANY_ID,
      employeeId: 'emp_demo_2',
      employeeName: 'Rafael Santos (Demo)',
      type: 'overtime',
      referenceMonth: monthKey,
      startDate: dayIso(-5),
      quantity: 6,
      amount: 245.5,
      description: 'Fechamento de campanha comercial trimestral (6h extras 50%)',
      status: 'approved',
      createdBy: 'Administrador Geral',
      createdAt: dayIso(-5),
      isDemoData: true,
    },
    {
      id: 'hrev_demo_2',
      companyId: DEFAULT_COMPANY_ID,
      employeeId: 'emp_demo_1',
      employeeName: 'Mariana Oliveira (Demo)',
      type: 'benefit',
      referenceMonth: monthKey,
      startDate: dayIso(-10),
      amount: 650,
      description: 'Vale Alimentação / Refeição mensal',
      status: 'approved',
      createdBy: 'Administrador Geral',
      createdAt: dayIso(-10),
      isDemoData: true,
    },
    {
      id: 'hrev_demo_3',
      companyId: DEFAULT_COMPANY_ID,
      employeeId: 'emp_demo_3',
      employeeName: 'Beatriz Almeida (Demo)',
      type: 'advance',
      referenceMonth: monthKey,
      startDate: dayIso(-8),
      amount: 400,
      description: 'Adiantamento salarial quinzenal',
      status: 'paid',
      createdBy: 'Administrador Geral',
      createdAt: dayIso(-8),
      isDemoData: true,
    },
  ];

  const payrollEntries = employees.map((emp) => {
    const empEvents = hrEvents.filter((e) => e.employeeId === emp.id && e.referenceMonth === monthKey);
    const overtimeAmount = empEvents.filter((e) => e.type === 'overtime').reduce((a, b) => a + b.amount, 0);
    const benefitsAmount = empEvents.filter((e) => e.type === 'benefit').reduce((a, b) => a + b.amount, 0);
    const advancesDiscount = empEvents.filter((e) => e.type === 'advance').reduce((a, b) => a + b.amount, 0);
    return calculatePayrollEntry({
      employee: emp,
      overtimeAmount,
      benefitsAmount,
      advancesDiscount,
    });
  });

  const payrollRuns: PayrollRun[] = [
    {
      id: `pay_${monthKey}`,
      companyId: DEFAULT_COMPANY_ID,
      referenceMonth: monthKey,
      status: 'draft',
      entries: payrollEntries,
      totalGross: roundCurrency(payrollEntries.reduce((a, e) => a + e.grossSalary, 0)),
      totalInss: roundCurrency(payrollEntries.reduce((a, e) => a + e.inssEmployee, 0)),
      totalFgts: roundCurrency(payrollEntries.reduce((a, e) => a + e.fgtsEmployer, 0)),
      totalIrrf: roundCurrency(payrollEntries.reduce((a, e) => a + e.irrfEmployee, 0)),
      totalNet: roundCurrency(payrollEntries.reduce((a, e) => a + e.netSalary, 0)),
      esocialStatus: 'pending_integration',
      disclaimerAccepted: false,
      createdAt: dayIso(0),
      isDemoData: true,
    },
  ];

  const chartOfAccounts: ChartOfAccountEntry[] = [
    { id: 'coa_1101', companyId: DEFAULT_COMPANY_ID, code: '1.1.01', name: 'Caixa Geral', type: 'asset', nature: 'debit', acceptsEntries: true, active: true, isDemoData: true },
    { id: 'coa_1102', companyId: DEFAULT_COMPANY_ID, code: '1.1.02', name: 'Bancos Conta Movimento', type: 'asset', nature: 'debit', acceptsEntries: true, active: true, isDemoData: true },
    { id: 'coa_2101', companyId: DEFAULT_COMPANY_ID, code: '2.1.01', name: 'Fornecedores a Pagar', type: 'liability', nature: 'credit', acceptsEntries: true, active: true, isDemoData: true },
    { id: 'coa_2102', companyId: DEFAULT_COMPANY_ID, code: '2.1.02', name: 'Salários e Encargos a Pagar', type: 'liability', nature: 'credit', acceptsEntries: true, active: true, isDemoData: true },
    { id: 'coa_2103', companyId: DEFAULT_COMPANY_ID, code: '2.1.03', name: 'Tributos e Contribuições a Recolher', type: 'liability', nature: 'credit', acceptsEntries: true, active: true, isDemoData: true },
    { id: 'coa_3101', companyId: DEFAULT_COMPANY_ID, code: '3.1.01', name: 'Receita de Vendas — Comércio', type: 'revenue', nature: 'credit', acceptsEntries: true, linkedCategoryId: 'cat_sales', active: true, isDemoData: true },
    { id: 'coa_3102', companyId: DEFAULT_COMPANY_ID, code: '3.1.02', name: 'Receita de Serviços e Implantações', type: 'revenue', nature: 'credit', acceptsEntries: true, active: true, isDemoData: true },
    { id: 'coa_4101', companyId: DEFAULT_COMPANY_ID, code: '4.1.01', name: 'CMV / Custo das Mercadorias Vendidas', type: 'cost', nature: 'debit', acceptsEntries: true, linkedCategoryId: 'cat_cogs', active: true, isDemoData: true },
    { id: 'coa_5101', companyId: DEFAULT_COMPANY_ID, code: '5.1.01', name: 'Despesas Administrativas e Aluguel', type: 'expense', nature: 'debit', acceptsEntries: true, linkedCategoryId: 'cat_rent', active: true, isDemoData: true },
    { id: 'coa_5102', companyId: DEFAULT_COMPANY_ID, code: '5.1.02', name: 'Folha de Pagamento e Benefícios', type: 'expense', nature: 'debit', acceptsEntries: true, active: true, isDemoData: true },
    { id: 'coa_5103', companyId: DEFAULT_COMPANY_ID, code: '5.1.03', name: 'Comissões Comerciais', type: 'expense', nature: 'debit', acceptsEntries: true, linkedCategoryId: 'cat_comm', active: true, isDemoData: true },
    { id: 'coa_5104', companyId: DEFAULT_COMPANY_ID, code: '5.1.04', name: 'Impostos sobre Faturamento', type: 'expense', nature: 'debit', acceptsEntries: true, linkedCategoryId: 'cat_tax', active: true, isDemoData: true },
  ];

  const taxObligations: TaxObligation[] = [
    {
      id: 'tax_ob_1',
      companyId: DEFAULT_COMPANY_ID,
      name: 'DAS — Simples Nacional',
      regime: 'simples_nacional',
      competenceMonth: monthKey,
      dueDate: `${year}-${month}-20`,
      amount: 2640,
      status: 'pending',
      responsible: 'Contabilidade Externa',
      notes: 'Apuração estimada com base no faturamento do mês (conferir no PGDAS-D).',
      createdAt: dayIso(-5),
      isDemoData: true,
    },
    {
      id: 'tax_ob_2',
      companyId: DEFAULT_COMPANY_ID,
      name: 'FGTS Digital',
      regime: 'all',
      competenceMonth: monthKey,
      dueDate: `${year}-${month}-20`,
      amount: roundCurrency(payrollEntries.reduce((a, e) => a + e.fgtsEmployer, 0)),
      status: 'pending',
      responsible: 'RH / Contabilidade',
      notes: 'Baseado na folha de rascunho atual — validar antes do recolhimento.',
      createdAt: dayIso(-3),
      isDemoData: true,
    },
    {
      id: 'tax_ob_3',
      companyId: DEFAULT_COMPANY_ID,
      name: 'DCTFWeb / INSS',
      regime: 'all',
      competenceMonth: monthKey,
      dueDate: `${year}-${month}-20`,
      status: 'pending',
      responsible: 'Contabilidade Externa',
      notes: 'Requer fechamento e transmissão pelo portal oficial eSocial/DCTFWeb.',
      createdAt: dayIso(-2),
      isDemoData: true,
    },
  ];

  const annualDeclarations: AnnualDeclarationRecord[] = [
    {
      id: `decl_${DEFAULT_COMPANY_ID}_${year}_defis`,
      companyId: DEFAULT_COMPANY_ID,
      year,
      declarationType: 'defis',
      taxRegime: 'simples_nacional',
      status: 'draft',
      commerceRevenue: 48800,
      servicesRevenue: 0,
      industryRevenue: 0,
      totalAnnualRevenue: 48800,
      totalAnnualExpenses: 23070.5,
      hadEmployee: true,
      employeesCount: employees.length,
      pendingItems: [
        'Conferência manual do balancete e receitas isentas/tributadas com o contador responsável.',
        'Confirmação obrigatória pelo responsável legal antes da transmissão oficial via Portal do Simples Nacional.',
      ],
      notes: 'Rascunho demonstrativo gerado automaticamente a partir dos lançamentos financeiros.',
      updatedAt: dayIso(0),
      isDemoData: true,
    },
  ];

  return {
    paymentCharges,
    fiscalDocuments,
    employees,
    hrEvents,
    payrollRuns,
    chartOfAccounts,
    taxObligations,
    annualDeclarations,
  };
}
