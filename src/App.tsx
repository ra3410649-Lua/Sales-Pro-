import React, { useState } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CreditCard,
  FileCheck2,
  FileSpreadsheet,
  FolderOpen,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  QrCode,
  RotateCcw,
  ScanLine,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Target,
  UserCheck,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { DashboardView } from './components/DashboardView';
import { SellerPortalView } from './components/SellerPortalView';
import { SellersView } from './components/SellersView';
import { GoalsView } from './components/GoalsView';
import { SalesView } from './components/SalesView';
import { CommissionsView } from './components/CommissionsView';
import { ReportsView } from './components/ReportsView';
import { NotificationsView } from './components/NotificationsView';
import { AdminSettingsView } from './components/AdminSettingsView';
import { FinanceView } from './components/FinanceView';
import { BankAccountsView } from './components/BankAccountsView';
import { ExpensesScannerView } from './components/ExpensesScannerView';
import { PosView } from './components/PosView';
import { PurchasesView } from './components/PurchasesView';
import { ReturnsView } from './components/ReturnsView';
import { DocumentsView } from './components/DocumentsView';
import { ProductsView } from './components/ProductsView';
import { MercadoPagoView } from './components/MercadoPagoView';
import { FiscalDocumentsView } from './components/FiscalDocumentsView';
import { HrPayrollView } from './components/HrPayrollView';
import { AccountingView } from './components/AccountingView';
import { MyCompanyView } from './components/MyCompanyView';
import { CompanyOnboardingModal } from './components/CompanyOnboardingModal';
import { CompanyLogoBox } from './components/CompanyBrandElements';
import { useCompanyBrand } from './hooks/useCompanyBrand';
import { getCompanyDisplayName } from './utils/companyBrand';
import { SalesProProvider, useSalesPro } from './context/SalesProContext';
import type { UserRole } from './types/salespro';

type ViewId =
  | 'dashboard'
  | 'seller_portal'
  | 'pos'
  | 'sales'
  | 'returns'
  | 'sellers'
  | 'goals'
  | 'commissions'
  | 'products'
  | 'purchases'
  | 'documents'
  | 'finance'
  | 'banks'
  | 'expenses'
  | 'mercado_pago'
  | 'fiscal'
  | 'hr_payroll'
  | 'accounting'
  | 'my_company'
  | 'reports'
  | 'notifications'
  | 'admin';

interface NavGroup {
  title: string;
  items: Array<{ id: ViewId; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrador',
  manager: 'Gerente',
  seller: 'Vendedor',
  operator: 'Operador de Caixa',
};

const SalesProShell: React.FC = () => {
  const {
    authReady,
    authMode,
    currentUser,
    isPlatformAdmin,
    needsCompanyOnboarding,
    activeCompanyId,
    setActiveCompanyId,
    currentRolePermission,
    data,
    loadingData,
    firestoreError,
    hasDemoRecords,
    enterDemoMode,
    logout,
  } = useSalesPro();

  const [activeView, setActiveView] = useState<ViewId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [newSaleSignal, setNewSaleSignal] = useState(0);

  const activeCompany = data.companies.find((c) => c.id === activeCompanyId) ?? null;
  const { logoDataUrl: activeLogoUrl, colors: activeBrandColors } = useCompanyBrand(activeCompany);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">Inicializando SalesPro...</div>
      </div>
    );
  }

  if (authMode === 'none' || !currentUser) {
    return <LoginScreen />;
  }

  if (needsCompanyOnboarding) {
    return <CompanyOnboardingModal />;
  }

  const isSeller = currentUser.role === 'seller';
  const isOperator = currentUser.role === 'operator';
  const isAdmin = currentUser.role === 'admin';
  const isManager = currentUser.role === 'manager';

  const navGroups: NavGroup[] = isSeller
    ? [
        {
          title: 'Meu Espaço',
          items: [
            { id: 'seller_portal', label: 'Meu Painel', icon: UserCheck },
            { id: 'sales', label: 'Minhas Vendas', icon: ShoppingCart },
            { id: 'commissions', label: 'Minhas Comissões', icon: Award },
          ],
        },
      ]
    : isOperator
      ? [
          {
            title: 'Frente de Caixa',
            items: [
              { id: 'pos', label: 'PDV — Ponto de Venda', icon: CreditCard },
              { id: 'returns', label: 'Devoluções & Trocas', icon: RotateCcw },
            ],
          },
        ]
      : [
          {
            title: 'Comercial',
            items: [
              { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
              { id: 'pos', label: 'PDV (Frente Caixa)', icon: CreditCard },
              { id: 'sales', label: 'Vendas', icon: ShoppingCart },
              { id: 'returns', label: 'Devoluções & Trocas', icon: RotateCcw },
              { id: 'sellers', label: 'Vendedores', icon: Users },
              { id: 'goals', label: 'Metas', icon: Target },
              { id: 'commissions', label: 'Comissões', icon: Award },
            ],
          },
          {
            title: 'Suprimentos',
            items: [
              { id: 'products', label: 'Produtos & Estoque', icon: Package },
              ...(currentRolePermission.canManagePurchases
                ? [{ id: 'purchases' as ViewId, label: 'Compras & Fornec.', icon: ShoppingBag }]
                : []),
              { id: 'documents', label: 'Central Documentos', icon: FolderOpen },
            ],
          },
          ...(currentRolePermission.canAccessFinance
            ? [
                {
                  title: 'Financeiro',
                  items: [
                    { id: 'finance' as ViewId, label: 'Módulo Financeiro', icon: Wallet },
                    { id: 'banks' as ViewId, label: 'Contas Bancárias', icon: Landmark },
                    { id: 'expenses' as ViewId, label: 'Despesas (OCR)', icon: ScanLine },
                    ...(currentRolePermission.canManagePayments || isAdmin
                      ? [{ id: 'mercado_pago' as ViewId, label: 'Mercado Pago', icon: QrCode }]
                      : []),
                    ...(currentRolePermission.canEmitFiscal || isAdmin
                      ? [{ id: 'fiscal' as ViewId, label: 'Recibos & Fiscal', icon: FileCheck2 }]
                      : []),
                  ],
                },
              ]
            : []),
          {
            title: 'Gestão',
            items: [
              ...(isAdmin || currentRolePermission.canViewHrSensitive || currentRolePermission.canManagePayroll
                ? [{ id: 'hr_payroll' as ViewId, label: 'RH & Folha', icon: UserCog }]
                : []),
              ...(isAdmin || currentRolePermission.canAccessAccounting
                ? [{ id: 'accounting' as ViewId, label: 'Contabilidade & Anual', icon: BookOpen }]
                : []),
              ...(isAdmin || isManager ? [{ id: 'my_company' as ViewId, label: 'Minha Empresa', icon: Building2 }] : []),
              { id: 'reports', label: 'Relatórios', icon: FileSpreadsheet },
              { id: 'notifications', label: 'Notificações', icon: Bell },
              ...(isAdmin || isManager ? [{ id: 'admin' as ViewId, label: 'Administração', icon: Settings }] : []),
            ],
          },
        ];

  const allAllowedItems = navGroups.flatMap((g) => g.items);
  const allowedIds = new Set<ViewId>(allAllowedItems.map((i) => i.id));
  const fallbackView: ViewId = isSeller ? 'seller_portal' : isOperator ? 'pos' : 'dashboard';
  const effectiveView: ViewId = allowedIds.has(activeView) ? activeView : fallbackView;

  const handleNavigate = (view: string) => {
    setActiveView(view as ViewId);
    setMobileMenuOpen(false);
  };

  const currentLabel = allAllowedItems.find((n) => n.id === effectiveView)?.label ?? 'Dashboard';

  const renderNavGroups = (closeOnSelect = false) => (
    <div className="space-y-5">
      {navGroups.map((group) => (
        <div key={group.title} className="space-y-1">
          <p className="px-3.5 text-[10px] font-bold uppercase tracking-wider text-slate-400/80 mb-1.5">
            {group.title}
          </p>
          {group.items.map((item) => {
            const Icon = item.icon;
            const active = effectiveView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  handleNavigate(item.id);
                  if (closeOnSelect) setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto bg-navy-950 text-white shrink-0">
        <div className="h-16 px-6 flex items-center gap-3 border-b border-white/10 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center font-bold text-sm">
            SP
          </div>
          <div className="min-w-0">
            <span className="font-bold text-base tracking-tight block leading-none">SalesPro</span>
            <span className="text-[10px] text-slate-400 tracking-wide">ERP & Gestão Comercial</span>
          </div>
        </div>

        {(data.companies.length > 1 || isAdmin || isManager) && data.companies.length > 0 && !isSeller && !isOperator && (
          <div className="px-4 pt-3 pb-1 space-y-2">
            <div className="flex items-center gap-2.5 p-2 rounded-lg bg-white/5 border border-white/10">
              <CompanyLogoBox
                logoDataUrl={activeLogoUrl}
                companyName={getCompanyDisplayName(activeCompany)}
                size="xs"
                invertPlaceholder
              />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold text-white truncate leading-tight">
                  {getCompanyDisplayName(activeCompany)}
                </p>
                <span
                  className="inline-block w-8 h-1 rounded-full mt-1"
                  style={{ backgroundColor: activeBrandColors.secondary }}
                />
              </div>
            </div>
            {(isPlatformAdmin || data.companies.length > 1) && (
              <div>
                <label htmlFor="company-selector" className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-semibold text-slate-400 mb-1">
                  <Building2 className="w-3 h-3" /> Empresa Ativa
                </label>
                <select
                  id="company-selector"
                  value={activeCompanyId}
                  onChange={(e) => setActiveCompanyId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-navy-900 border border-white/15 rounded-md text-white truncate"
                >
                  {data.companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.tradeName || c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        <nav aria-label="Navegação principal" className="flex-1 px-3 py-4 overflow-y-auto">
          {renderNavGroups()}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3 shrink-0">
          {authMode === 'demo' && (
            <div>
              <label htmlFor="demo-role-switch" className="block text-[11px] text-slate-400 mb-1">
                Alternar Perfil (Demo)
              </label>
              <select
                id="demo-role-switch"
                value={currentUser.role}
                onChange={(e) => {
                  const role = e.target.value as UserRole;
                  enterDemoMode(role, role === 'seller' ? 'sel_camila' : undefined);
                  setActiveView(role === 'seller' ? 'seller_portal' : role === 'operator' ? 'pos' : 'dashboard');
                }}
                className="w-full px-2.5 py-1.5 text-xs bg-navy-900 border border-white/15 rounded-md text-white"
              >
                <option value="admin">Administrador</option>
                <option value="manager">Gerente Comercial</option>
                <option value="operator">Operador de Caixa (PDV)</option>
                <option value="seller">Vendedor (Camila)</option>
              </select>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{currentUser.displayName}</p>
              <p className="text-[11px] text-slate-400 truncate">{ROLE_LABELS[currentUser.role]}</p>
            </div>
            <button
              type="button"
              aria-label="Sair da conta"
              onClick={() => void logout()}
              className="p-2 text-slate-300 hover:text-white rounded-lg hover:bg-white/10"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-64 max-w-[82vw] bg-navy-950 text-white flex flex-col h-full z-10 overflow-y-auto">
            <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
              <span className="font-bold text-lg">SalesPro ERP</span>
              <button
                type="button"
                aria-label="Fechar menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 overflow-y-auto">{renderNavGroups(true)}</nav>
            <div className="p-4 border-t border-white/10 shrink-0 space-y-2">
              {authMode === 'demo' && (
                <select
                  value={currentUser.role}
                  onChange={(e) => {
                    const role = e.target.value as UserRole;
                    enterDemoMode(role, role === 'seller' ? 'sel_camila' : undefined);
                    setActiveView(role === 'seller' ? 'seller_portal' : role === 'operator' ? 'pos' : 'dashboard');
                    setMobileMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs bg-navy-900 border border-white/15 rounded-md text-white"
                >
                  <option value="admin">Administrador</option>
                  <option value="manager">Gerente Comercial</option>
                  <option value="operator">Operador de Caixa (PDV)</option>
                  <option value="seller">Vendedor (Camila)</option>
                </select>
              )}
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full py-2 px-3 text-xs font-semibold text-white bg-white/10 rounded-lg flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" /> Sair
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Abrir menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <BarChart3 className="w-4 h-4 text-navy-900 hidden sm:block shrink-0" />
              <span className="text-slate-500 hidden sm:inline">SalesPro</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">{currentLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {hasDemoRecords && (
              <span className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md whitespace-nowrap">
                <span className="hidden sm:inline">Dados Fictícios de Demonstração</span>
                <span className="sm:hidden">Demo</span>
              </span>
            )}
            {!isOperator && (
              <button
                type="button"
                onClick={() => {
                  setActiveView('sales');
                  setNewSaleSignal((n) => n + 1);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
              >
                Lançar Venda
              </button>
            )}
            {isOperator && (
              <button
                type="button"
                onClick={() => setActiveView('pos')}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
              >
                Abrir PDV
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">
          {firestoreError && (
            <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              Erro de sincronização: {firestoreError}
            </div>
          )}

          {loadingData ? (
            <div className="space-y-4">
              <div className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((k) => (
                  <div key={k} className="h-32 bg-white border border-slate-200 rounded-xl animate-pulse" />
                ))}
              </div>
            </div>
          ) : (
            <>
              {effectiveView === 'dashboard' && <DashboardView onNavigate={handleNavigate} />}
              {effectiveView === 'seller_portal' && (
                <SellerPortalView
                  onNewSale={() => {
                    setActiveView('sales');
                    setNewSaleSignal((n) => n + 1);
                  }}
                />
              )}
              {effectiveView === 'pos' && <PosView />}
              {effectiveView === 'sales' && <SalesView openNewSignal={newSaleSignal} />}
              {effectiveView === 'returns' && <ReturnsView />}
              {effectiveView === 'sellers' && <SellersView />}
              {effectiveView === 'goals' && <GoalsView />}
              {effectiveView === 'commissions' && <CommissionsView />}
              {effectiveView === 'products' && <ProductsView />}
              {effectiveView === 'purchases' && <PurchasesView />}
              {effectiveView === 'documents' && <DocumentsView />}
              {effectiveView === 'finance' && <FinanceView />}
              {effectiveView === 'banks' && <BankAccountsView />}
              {effectiveView === 'expenses' && <ExpensesScannerView />}
              {effectiveView === 'mercado_pago' && <MercadoPagoView />}
              {effectiveView === 'fiscal' && <FiscalDocumentsView />}
              {effectiveView === 'hr_payroll' && <HrPayrollView />}
              {effectiveView === 'accounting' && <AccountingView />}
              {effectiveView === 'my_company' && <MyCompanyView />}
              {effectiveView === 'reports' && <ReportsView />}
              {effectiveView === 'notifications' && <NotificationsView />}
              {effectiveView === 'admin' && <AdminSettingsView onNavigate={handleNavigate} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <SalesProProvider>
        <SalesProShell />
      </SalesProProvider>
    </ErrorBoundary>
  );
}
