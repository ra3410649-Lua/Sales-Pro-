import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import { BarChart3, ShieldCheck, TrendingUp } from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';

export const LoginScreen: React.FC = () => {
  const { loginWithGoogle } = useSalesPro();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  const messageFor = (err: unknown) => {
    const code = (err as { code?: string }).code ?? '';
    if (code === 'auth/email-already-in-use') return 'Este e-mail já tem conta. Use Entrar ou Esqueci minha senha.';
    if (code === 'auth/weak-password') return 'A senha precisa ter pelo menos 6 caracteres.';
    if (code === 'auth/invalid-email') return 'E-mail inválido.';
    if (code === 'auth/invalid-credential') return 'E-mail ou senha incorretos.';
    if (code === 'auth/operation-not-allowed') return 'Ative o login por E-mail/senha no Firebase.';
    return 'Não foi possível concluir. Tente novamente.';
  };

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      await action();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (isSignUp) {
        const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await sendEmailVerification(user);
        await signOut(auth);
        setIsSignUp(false);
        setInfo('Conta criada. Confirme pelo link enviado ao seu e-mail e depois entre.');
        return;
      }
      const { user } = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (!user.emailVerified) {
        await sendEmailVerification(user).catch(() => undefined);
        await signOut(auth);
        setInfo('Confirme seu e-mail antes de entrar. Veja a caixa de entrada e o spam.');
      }
    });
  };

  const handleReset = () => {
    if (!email.trim()) {
      setError('Digite seu e-mail para redefinir a senha.');
      return;
    }
    void run(async () => {
      await sendPasswordResetEmail(auth, email.trim());
      setInfo('Se houver uma conta com esse e-mail, você receberá o link para redefinir a senha.');
    });
  };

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
          <p className="mt-1 text-sm text-slate-500">{isSignUp ? 'Crie sua conta.' : 'Acesse com e-mail e senha.'}</p>

          {error && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {info && (
            <div className="mt-4 p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800">{info}</div>
          )}

          <form onSubmit={handleEmailSubmit} className="mt-6 space-y-3">
            <input type="email" required autoComplete="email" placeholder="E-mail" aria-label="E-mail"
              value={email} onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
            <input type="password" required minLength={6} placeholder="Senha" aria-label="Senha"
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
              value={password} onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
            <button type="submit" disabled={submitting}
              className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60">
              {submitting ? 'Aguarde...' : isSignUp ? 'Criar conta' : 'Entrar'}
            </button>
          </form>

          <div className="mt-3 flex justify-between text-xs text-blue-700 font-semibold">
            <button type="button" onClick={() => { setIsSignUp(!isSignUp); setError(null); setInfo(null); }}>
              {isSignUp ? 'Já tenho conta' : 'Criar conta'}
            </button>
            <button type="button" disabled={submitting} onClick={handleReset}>Esqueci minha senha</button>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogleSignIn}
            className="mt-6 w-full py-2.5 px-4 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <ShieldCheck className="w-4 h-4" />
            {submitting ? 'Conectando...' : 'Entrar com Google'}
          </button>
        </div>
      </div>
    </div>
  );
};
