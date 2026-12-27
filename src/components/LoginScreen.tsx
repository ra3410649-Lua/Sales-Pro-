import React, { useState } from 'react';
import { BarChart3, Lock, ShieldCheck, TrendingUp, UserCheck } from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';

export const LoginScreen: React.FC = () => {
  const { loginWithGoogle, enterDemoMode, loginWithSellerCredentials } = useSalesPro();
  const [tab, setTab] = useState<'workspace' | 'seller_login'>('workspace');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleGoogleSignIn = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir o login com o Google.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSellerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password.trim()) {
      setError('Informe usuário/e-mail e senha do vendedor.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await loginWithSellerCredentials(username, password);
      if (!res.ok) {
        setError(res.error ?? 'Falha na autenticação.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left executive showcase panel */}
      <div className="lg:w-[46%] bg-navy-950 text-white p-8 lg:p-14 flex flex-col justify-between relative overflow-hidden">
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center font-bold text-lg tracking-tight">
              SP
            </div>
            <span className="text-xl font-bold tracking-tight">SalesPro</span>
          </div>

          <h1 className="mt-12 text-3xl lg:text-4xl font-bold tracking-tight leading-tight text-balance">
            Gestão comercial, metas progressivas e comissões sem planilhas paralelas.
          </h1>
          <p className="mt-4 text-slate-300 text-base leading-relaxed max-w-md">
            Controle faturamento diário, semanal e mensal, acompanhe o ranking da equipe em tempo real e aprove comissões com trilha completa de auditoria.
          </p>
        </div>

        <div className="relative z-10 mt-10 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-white/10 pt-8">
          <div>
            <BarChart3 className="w-5 h-5 text-blue-400" />
            <p className="mt-2 text-sm font-semibold">Indicadores ao vivo</p>
            <p className="mt-1 text-xs text-slate-400">Ticket médio, conversão e evolução diária.</p>
          </div>
          <div>
            <TrendingUp className="w-5 h-5 text-emerald-400" />
            <p className="mt-2 text-sm font-semibold">Motor de Comissões</p>
            <p className="mt-1 text-xs text-slate-400">Faixas editáveis, bônus e bloqueio de estornos.</p>
          </div>
          <div>
            <ShieldCheck className="w-5 h-5 text-amber-400" />
            <p className="mt-2 text-sm font-semibold">Acesso por Função</p>
            <p className="mt-1 text-xs text-slate-400">Administrador, Gerente e Portal do Vendedor.</p>
          </div>
        </div>
      </div>

      {/* Right authentication panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-[480px] bg-white border border-slate-200 rounded-xl p-7 shadow-sm">
          <h2 className="text-2xl font-bold text-slate-900">Entrar no SalesPro</h2>
          <p className="mt-1 text-sm text-slate-500">
            Acesse sua conta corporativa ou explore o ambiente com dados fictícios de demonstração.
          </p>

          <div className="mt-6 flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setTab('workspace');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'workspace'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Acesso Corporativo / Demo
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('seller_login');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'seller_login'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Login de Vendedor
            </button>
          </div>

          {error && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {tab === 'workspace' ? (
            <div className="mt-6 space-y-5">
              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleSignIn}
                className="w-full py-2.5 px-4 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4" />
                {submitting ? 'Conectando...' : 'Entrar com Google (Nuvem Firebase)'}
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="mx-3 text-xs text-slate-400">ou testar com dados fictícios</span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => enterDemoMode('admin')}
                  className="w-full py-2.5 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 text-sm font-medium transition-colors flex items-center justify-between gap-3"
                >
                  <span className="whitespace-nowrap">Entrar como Administrador (Demo)</span>
                  <span className="text-xs text-blue-700 font-semibold whitespace-nowrap shrink-0">Acesso total</span>
                </button>
                <button
                  type="button"
                  onClick={() => enterDemoMode('manager')}
                  className="w-full py-2.5 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 text-sm font-medium transition-colors flex items-center justify-between gap-3"
                >
                  <span className="whitespace-nowrap">Entrar como Gerente (Demo)</span>
                  <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">Equipe & Metas</span>
                </button>
                <button
                  type="button"
                  onClick={() => enterDemoMode('seller', 'sel_camila')}
                  className="w-full py-2.5 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 text-sm font-medium transition-colors flex items-center justify-between gap-3"
                >
                  <span className="whitespace-nowrap">Entrar como Vendedor — Camila</span>
                  <span className="text-xs text-emerald-700 font-semibold whitespace-nowrap shrink-0">Portal individual</span>
                </button>
                <button
                  type="button"
                  onClick={() => enterDemoMode('operator')}
                  className="w-full py-2.5 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 text-sm font-medium transition-colors flex items-center justify-between gap-3"
                >
                  <span className="whitespace-nowrap">Entrar como Operador de Caixa — Beatriz</span>
                  <span className="text-xs text-amber-700 font-semibold whitespace-nowrap shrink-0">PDV / Frente Caixa</span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSellerSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="seller-username" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Usuário ou E-mail do Vendedor
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="seller-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="camila.demo"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="seller-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Senha Individual
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="seller-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
              >
                {submitting ? 'Validando...' : 'Acessar Painel do Vendedor'}
              </button>

              <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-200">
                Credenciais fictícias para teste: usuário <strong>camila.demo</strong> (ou{' '}
                <strong>rafael.demo</strong>, <strong>juliana.demo</strong>) e senha{' '}
                <strong>salespro123</strong>.
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
