import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  History,
  Link2,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Unplug,
  X,
} from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import type {
  MercadoPagoConnectionStatus,
  MercadoPagoVerifiedPayment,
  MpConnectionState,
  PaymentCharge,
  PaymentWebhookEvent,
} from '../types/erp2';
import { formatBRL, formatDateTimeBR } from '../utils/salesEngine';

interface MpStatusResponse extends MercadoPagoConnectionStatus {
  webhookEvents?: PaymentWebhookEvent[];
  verifiedPayments?: MercadoPagoVerifiedPayment[];
}

interface MpTransactionItem {
  externalPaymentId: string;
  description: string;
  status: string;
  method: string;
  payerEmail?: string;
  externalReference?: string;
  amount: number;
  feeAmount: number;
  netAmount: number;
  dateCreated?: string;
  dateApproved?: string;
}

const CHARGE_STATUS_LABELS: Record<PaymentCharge['status'], { label: string; cls: string }> = {
  pending: { label: 'Pendente', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  in_process: { label: 'Em análise', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  approved: { label: 'Aprovado (Servidor)', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  rejected: { label: 'Recusado', cls: 'bg-red-50 text-red-800 border-red-200' },
  cancelled: { label: 'Cancelado', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  refunded: { label: 'Estornado', cls: 'bg-purple-50 text-purple-800 border-purple-200' },
  charged_back: { label: 'Chargeback', cls: 'bg-red-100 text-red-900 border-red-300' },
};

const CONNECTION_BADGE: Record<MpConnectionState, { label: string; cls: string }> = {
  connected: { label: 'Conectado', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  disconnected: { label: 'Desconectado', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  error: { label: 'Erro', cls: 'bg-red-50 text-red-800 border-red-200' },
};

export const MercadoPagoView: React.FC = () => {
  const {
    data,
    activeCompanyId,
    currentRolePermission,
    savePaymentCharge,
    confirmServerVerifiedCharge,
    syncMpIntegrationMeta,
    reconcileServerVerifiedPayments,
  } = useSalesPro();

  const [status, setStatus] = useState<MpStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [activeTab, setActiveTab] = useState<'charges' | 'history' | 'webhooks'>('charges');
  const [mpHistory, setMpHistory] = useState<MpTransactionItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [chargeModalOpen, setChargeModalOpen] = useState(false);
  const [chargeMethod, setChargeMethod] = useState<'pix' | 'checkout_pro'>('pix');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [amount, setAmount] = useState(150);
  const [description, setDescription] = useState('Cobrança comercial SalesPro');
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [submittingCharge, setSubmittingCharge] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const activeCompany = useMemo(
    () => data.companies.find((c) => c.id === activeCompanyId),
    [data.companies, activeCompanyId],
  );

  const companyAccounts = useMemo(
    () => data.bankAccounts.filter((a) => a.status === 'active' && (a.companyId === activeCompanyId || !a.companyId)),
    [data.bankAccounts, activeCompanyId],
  );

  const companyCharges = useMemo(
    () =>
      data.paymentCharges
        .filter((c) => c.companyId === activeCompanyId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.paymentCharges, activeCompanyId],
  );

  const callbackUrl = status?.callbackUrl || `${window.location.origin}/auth/callback`;
  const companyWebhookUrl =
    status?.webhookUrl ||
    `${window.location.origin}/api/mp/webhooks?companyId=${encodeURIComponent(activeCompanyId)}`;
  const globalWebhookUrl = status?.globalWebhookUrl || `${window.location.origin}/api/mp/webhooks`;

  const connectionState: MpConnectionState = status?.connectionState ?? (status?.connected ? 'connected' : 'disconnected');
  const connBadge = CONNECTION_BADGE[connectionState];

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const resp = await fetch(`/api/mp/status?companyId=${encodeURIComponent(activeCompanyId)}`);
      if (!resp.ok) throw new Error('Falha ao consultar status da integração Mercado Pago.');
      const json = (await resp.json()) as MpStatusResponse;
      setStatus(json);
      void syncMpIntegrationMeta(activeCompanyId, json);
      if (json.verifiedPayments && json.verifiedPayments.length > 0) {
        const reconciled = await reconcileServerVerifiedPayments(activeCompanyId, json.verifiedPayments);
        if (reconciled > 0) {
          setFeedback({
            type: 'ok',
            text: `${reconciled} cobrança(s) com status atualizado. Confira na lista se está aprovada antes de entregar o produto.`,
          });
        }
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao consultar Mercado Pago.' });
    } finally {
      setLoadingStatus(false);
    }
  }, [activeCompanyId, syncMpIntegrationMeta, reconcileServerVerifiedPayments]);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const payload = event.data as { type?: string; provider?: string; error?: string } | null;
      if (!payload || payload.provider !== 'mercadopago') return;

      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
      setConnecting(false);

      if (payload.type === 'OAUTH_AUTH_SUCCESS') {
        setFeedback({ type: 'ok', text: 'Conta Mercado Pago conectada com segurança para esta empresa!' });
        void fetchStatus();
      } else if (payload.type === 'OAUTH_AUTH_ERROR') {
        setFeedback({ type: 'err', text: payload.error || 'Falha ao autorizar conta Mercado Pago.' });
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [fetchStatus]);

  const handleConnectOAuth = async () => {
    setConnecting(true);
    setFeedback(null);
    try {
      const resp = await fetch(`/api/mp/oauth/url?companyId=${encodeURIComponent(activeCompanyId)}`);
      const json = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !json.url) {
        setConnecting(false);
        setFeedback({ type: 'err', text: json.error || 'Não foi possível iniciar o OAuth do Mercado Pago.' });
        return;
      }
      const w = 540;
      const h = 680;
      const left = window.screenX + Math.max(0, (window.outerWidth - w) / 2);
      const top = window.screenY + Math.max(0, (window.outerHeight - h) / 2);
      popupRef.current = window.open(json.url, 'mp_oauth_popup', `width=${w},height=${h},left=${left},top=${top}`);
      if (!popupRef.current) {
        setConnecting(false);
        setFeedback({ type: 'err', text: 'O navegador bloqueou a janela popup. Permita popups para autorizar sua conta.' });
        return;
      }
      pollRef.current = window.setInterval(() => {
        if (popupRef.current?.closed) {
          if (pollRef.current) window.clearInterval(pollRef.current);
          pollRef.current = null;
          setConnecting(false);
          void fetchStatus();
        }
      }, 600);
    } catch {
      setConnecting(false);
      setFeedback({ type: 'err', text: 'Erro de comunicação ao solicitar autorização OAuth.' });
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/mp/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId: activeCompanyId }),
      });
      const json = (await resp.json()) as { ok?: boolean; message?: string; error?: string; status?: MpStatusResponse };
      if (json.status) {
        setStatus(json.status);
        void syncMpIntegrationMeta(activeCompanyId, json.status);
      }
      if (!resp.ok || !json.ok) {
        setFeedback({ type: 'err', text: json.error || 'Falha ao validar conexão com o Mercado Pago.' });
        return;
      }
      setFeedback({ type: 'ok', text: json.message || 'Conexão Mercado Pago validada com sucesso!' });
    } catch {
      setFeedback({ type: 'err', text: 'Erro ao testar conexão com o Mercado Pago.' });
    } finally {
      setTestingConn(false);
    }
  };

  const handleDisconnect = async () => {
    setFeedback(null);
    try {
      const resp = await fetch('/api/mp/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId: activeCompanyId }),
      });
      const json = (await resp.json()) as { ok?: boolean; status?: MpStatusResponse };
      if (!resp.ok) throw new Error('Falha ao desconectar conta.');
      if (json.status) {
        setStatus(json.status);
        void syncMpIntegrationMeta(activeCompanyId, json.status);
      }
      setMpHistory([]);
      setFeedback({ type: 'ok', text: 'Conta Mercado Pago desconectada desta empresa. Tokens removidos do servidor.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao desconectar.' });
    }
  };

  const handleFetchHistory = async () => {
    setLoadingHistory(true);
    setFeedback(null);
    try {
      const resp = await fetch(`/api/mp/transactions?companyId=${encodeURIComponent(activeCompanyId)}`);
      const json = (await resp.json()) as { ok?: boolean; transactions?: MpTransactionItem[]; error?: string };
      if (!resp.ok) {
        setFeedback({ type: 'err', text: json.error || 'Não foi possível carregar o histórico no Mercado Pago.' });
        return;
      }
      setMpHistory(json.transactions ?? []);
      setActiveTab('history');
    } catch {
      setFeedback({ type: 'err', text: 'Erro ao consultar histórico de transações no Mercado Pago.' });
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleCreateCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!status?.connected) {
      setFeedback({ type: 'err', text: 'Conecte uma conta Mercado Pago via OAuth antes de emitir cobranças reais.' });
      return;
    }
    setSubmittingCharge(true);
    setFeedback(null);
    try {
      const idempotencyKey = `sp_${activeCompanyId}_${Date.now().toString(36)}`;
      const resp = await fetch('/api/mp/charges', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyId: activeCompanyId,
          method: chargeMethod,
          amount,
          description: description.trim() || 'Cobrança SalesPro ERP',
          customerEmail: customerEmail.trim(),
          idempotencyKey,
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        charge?: {
          externalPaymentId: string;
          status: PaymentCharge['status'];
          feeAmount: number;
          netAmount: number;
          qrCode?: string;
          qrCodeBase64?: string;
          checkoutUrl?: string;
        };
      };
      if (!resp.ok || !json.charge) {
        setFeedback({ type: 'err', text: json.error || 'Erro ao criar cobrança no Mercado Pago.' });
        return;
      }

      await savePaymentCharge({
        provider: 'mercadopago',
        method: chargeMethod,
        externalPaymentId: json.charge.externalPaymentId,
        idempotencyKey,
        orderType: 'manual',
        customerName: customerName.trim() || 'Cliente Avulso',
        customerEmail: customerEmail.trim() || undefined,
        amount,
        feeAmount: json.charge.feeAmount,
        netAmount: json.charge.netAmount,
        status: json.charge.status,
        verifiedByServer: false,
        qrCode: json.charge.qrCode,
        qrCodeBase64: json.charge.qrCodeBase64,
        checkoutUrl: json.charge.checkoutUrl,
      });
      setChargeModalOpen(false);
      setCustomerName('');
      setCustomerEmail('');
      setFeedback({ type: 'ok', text: `Cobrança criada (ID ${json.charge.externalPaymentId}). Aguardando confirmação no servidor.` });
    } catch {
      setFeedback({ type: 'err', text: 'Falha ao comunicar com o servidor para criar cobrança.' });
    } finally {
      setSubmittingCharge(false);
    }
  };

  const handleCheckServerStatus = async (charge: PaymentCharge) => {
    if (!charge.externalPaymentId || !/^\d+$/.test(charge.externalPaymentId)) {
      setFeedback({ type: 'err', text: 'Apenas pagamentos com ID numérico do Mercado Pago podem ser consultados na API.' });
      return;
    }
    setCheckingId(charge.id);
    setFeedback(null);
    try {
      const resp = await fetch(
        `/api/mp/charges/${encodeURIComponent(charge.externalPaymentId)}?companyId=${encodeURIComponent(activeCompanyId)}`,
      );
      const json = (await resp.json()) as {
        verifiedByServer?: boolean;
        status?: PaymentCharge['status'];
        feeAmount?: number;
        netAmount?: number;
        error?: string;
      };
      if (!resp.ok || !json.verifiedByServer || !json.status) {
        setFeedback({ type: 'err', text: json.error || 'Falha ao validar pagamento no servidor.' });
        return;
      }
      const res = await confirmServerVerifiedCharge({
        chargeId: charge.id,
        serverStatus: json.status,
        feeAmount: json.feeAmount ?? 0,
        netAmount: json.netAmount ?? charge.amount,
        verifiedByServer: true,
        accountId: selectedAccountId || companyAccounts[0]?.id,
      });
      setFeedback(
        res.ok
          ? { type: 'ok', text: `Status confirmado no servidor: ${json.status}. Financeiro e recibo sincronizados automaticamente.` }
          : { type: 'err', text: res.error || 'Erro ao atualizar cobrança.' },
      );
    } catch {
      setFeedback({ type: 'err', text: 'Erro ao consultar API oficial de pagamentos.' });
    } finally {
      setCheckingId(null);
    }
  };

  const handleRefund = async (charge: PaymentCharge) => {
    if (!charge.externalPaymentId || !/^\d+$/.test(charge.externalPaymentId)) return;
    setCheckingId(charge.id);
    try {
      const resp = await fetch('/api/mp/refund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId: activeCompanyId, externalPaymentId: charge.externalPaymentId }),
      });
      const json = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok) {
        setFeedback({ type: 'err', text: json.error || 'Falha ao solicitar estorno no Mercado Pago.' });
        return;
      }
      await confirmServerVerifiedCharge({
        chargeId: charge.id,
        serverStatus: 'refunded',
        feeAmount: charge.feeAmount,
        netAmount: 0,
        verifiedByServer: true,
      });
      setFeedback({ type: 'ok', text: `Estorno solicitado e registrado para o pagamento #${charge.externalPaymentId}.` });
    } catch {
      setFeedback({ type: 'err', text: 'Erro de comunicação ao solicitar estorno.' });
    } finally {
      setCheckingId(null);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback({ type: 'ok', text: `${label} copiada para a área de transferência.` });
    } catch {
      setFeedback({ type: 'err', text: 'Não foi possível copiar automaticamente.' });
    }
  };

  const webhookEvents = status?.webhookEvents ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Mercado Pago — Pagamentos Multicliente</h1>
          <p className="text-sm text-slate-500">
            Conta OAuth independente de <strong>{activeCompany?.tradeName || activeCompany?.name || activeCompanyId}</strong>. Nenhuma credencial pessoal ou Client Secret é solicitado ao cliente.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchStatus()}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} /> Atualizar
          </button>
          {currentRolePermission.canManagePayments && (
            <button
              type="button"
              disabled={!status?.connected}
              onClick={() => {
                setSelectedAccountId(companyAccounts[0]?.id ?? '');
                setChargeModalOpen(true);
              }}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5"
            >
              <QrCode className="w-4 h-4" /> Nova Cobrança
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {!loadingStatus && status && !status.oauthAppConfigured && (
        <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div className="space-y-0.5">
            <p className="font-bold">Integração opcional ainda não configurada (Modo Desenvolvimento)</p>
            <p className="text-amber-800/90 leading-relaxed">
              Todos os demais módulos do SalesPro funcionam normalmente sem estas variáveis. Para ativar autorizações OAuth reais do Mercado Pago, defina apenas as credenciais globais da plataforma em <strong>Settings &gt; Secrets</strong> — nenhuma empresa cliente precisa informar Client Secret ou Access Token.
            </p>
          </div>
        </div>
      )}

      {/* Connection & Security Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  connectionState === 'connected'
                    ? 'bg-emerald-50 text-emerald-700'
                    : connectionState === 'error'
                      ? 'bg-red-50 text-red-700'
                      : 'bg-slate-100 text-slate-600'
                }`}
              >
                <CreditCard className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900">Conta Mercado Pago da Empresa</h2>
                <p className="text-xs text-slate-600 truncate">
                  {status?.connected
                    ? `${status.mpNickname || 'Conta Conectada'}${status.mpEmail ? ` · ${status.mpEmail}` : ''}`
                    : connectionState === 'error'
                      ? 'A conexão apresenta erro e precisa ser revalidada ou reconectada.'
                      : 'Clique abaixo para autorizar sua própria conta Mercado Pago com segurança.'}
                </p>
                {status?.mpUserId && (
                  <p className="text-[11px] font-mono text-slate-500 mt-0.5">ID Mercado Pago: {status.mpUserId}</p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {status?.environment && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide border bg-slate-50 text-slate-600 border-slate-200">
                  {status.environment === 'production' ? 'Produção' : 'Sandbox'}
                </span>
              )}
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${connBadge.cls}`}>
                {connBadge.label}
              </span>
            </div>
          </div>

          {status?.lastError && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{status.lastError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500 text-[11px]">Último Teste</p>
              <p className="font-semibold text-slate-800 mt-0.5">
                {status?.lastTestedAt ? formatDateTimeBR(status.lastTestedAt) : 'Ainda não testado'}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500 text-[11px]">Renovação Token</p>
              <p className="font-semibold text-slate-800 mt-0.5">
                {status?.lastRefreshAt ? formatDateTimeBR(status.lastRefreshAt) : 'Automática'}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500 text-[11px]">Cofre Criptografado</p>
              <p className={`font-semibold mt-0.5 ${status?.encryptionKeyConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
                {status?.encryptionKeyConfigured ? 'AES-256-GCM ativo' : 'Chave efêmera (dev)'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {connectionState === 'disconnected' ? (
              <button
                type="button"
                disabled={connecting || !currentRolePermission.canManagePayments}
                onClick={() => void handleConnectOAuth()}
                className="px-4 py-2 rounded-lg bg-navy-950 text-white text-xs font-bold hover:bg-navy-900 disabled:opacity-50 flex items-center gap-1.5"
              >
                <Link2 className="w-3.5 h-3.5" />
                {connecting ? 'Aguardando autorização...' : 'Conectar minha conta Mercado Pago'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={testingConn}
                  onClick={() => void handleTestConnection()}
                  className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Activity className={`w-3.5 h-3.5 ${testingConn ? 'animate-pulse' : ''}`} />
                  {testingConn ? 'Testando...' : 'Testar Conexão'}
                </button>
                <button
                  type="button"
                  disabled={connecting || !currentRolePermission.canManagePayments}
                  onClick={() => void handleConnectOAuth()}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Link2 className="w-3.5 h-3.5" /> Reconectar
                </button>
                <button
                  type="button"
                  onClick={() => void handleDisconnect()}
                  className="px-3.5 py-2 rounded-lg border border-red-200 bg-red-50 text-red-700 text-xs font-bold hover:bg-red-100 flex items-center gap-1.5"
                >
                  <Unplug className="w-3.5 h-3.5" /> Desconectar
                </button>
              </>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2 text-slate-900 font-bold">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            Segurança SaaS & URLs de Integração
          </div>
          <p className="text-slate-600 leading-relaxed">
            Os tokens OAuth ficam <strong>criptografados exclusivamente no servidor</strong> com renovação automática e nunca são expostos no navegador. O cliente apenas autoriza sua conta via OAuth oficial.
          </p>

          <div className="space-y-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Callback OAuth</p>
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-1.5">
                <code className="font-mono text-[10px] text-slate-800 truncate flex-1">{callbackUrl}</code>
                <button type="button" onClick={() => void copyText(callbackUrl, 'URL de callback')} className="p-1 rounded bg-white border border-slate-200 hover:bg-slate-100" title="Copiar URL de callback">
                  <Copy className="w-3 h-3 text-slate-600" />
                </button>
              </div>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Webhook desta Empresa</p>
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-1.5">
                <code className="font-mono text-[10px] text-slate-800 truncate flex-1">{companyWebhookUrl}</code>
                <button type="button" onClick={() => void copyText(companyWebhookUrl, 'URL de webhook')} className="p-1 rounded bg-white border border-slate-200 hover:bg-slate-100" title="Copiar webhook da empresa">
                  <Copy className="w-3 h-3 text-slate-600" />
                </button>
              </div>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Webhook Global (roteamento por user_id)</p>
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-1.5">
                <code className="font-mono text-[10px] text-slate-800 truncate flex-1">{globalWebhookUrl}</code>
                <button type="button" onClick={() => void copyText(globalWebhookUrl, 'URL de webhook global')} className="p-1 rounded bg-white border border-slate-200 hover:bg-slate-100" title="Copiar webhook global">
                  <Copy className="w-3 h-3 text-slate-600" />
                </button>
              </div>
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Aprovações ocorrem apenas por consulta oficial no servidor ou webhook HMAC-SHA256 validado, com proteção contra duplicidade.</span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('charges')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${activeTab === 'charges' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              Cobranças ({companyCharges.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${activeTab === 'history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              Histórico Mercado Pago ({mpHistory.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('webhooks')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${activeTab === 'webhooks' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              Webhooks ({webhookEvents.length})
            </button>
          </div>
          {activeTab === 'history' && (
            <button
              type="button"
              disabled={!status?.connected || loadingHistory}
              onClick={() => void handleFetchHistory()}
              className="px-3 py-1.5 rounded-lg bg-navy-950 text-white text-xs font-semibold hover:bg-navy-900 disabled:opacity-50 flex items-center gap-1.5"
            >
              <History className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
              {loadingHistory ? 'Sincronizando...' : 'Sincronizar Transações MP'}
            </button>
          )}
        </div>

        {activeTab === 'charges' && (
          <div className="p-5 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="text-left py-2.5 pr-3 font-semibold">Cliente / ID MP</th>
                  <th className="text-left py-2.5 px-2 font-semibold">Método</th>
                  <th className="text-right py-2.5 px-2 font-semibold">Bruto</th>
                  <th className="text-right py-2.5 px-2 font-semibold">Taxa / Líquido</th>
                  <th className="text-center py-2.5 px-2 font-semibold">Status</th>
                  <th className="text-right py-2.5 pl-2 font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {companyCharges.map((chg) => {
                  const badge = CHARGE_STATUS_LABELS[chg.status];
                  return (
                    <tr key={chg.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-slate-900">{chg.customerName}</p>
                        <p className="text-[11px] font-mono text-slate-500">MP: {chg.externalPaymentId || '—'}</p>
                      </td>
                      <td className="py-2.5 px-2 uppercase font-semibold text-slate-700">{chg.method}</td>
                      <td className="py-2.5 px-2 text-right font-mono font-bold tabular-nums">{formatBRL(chg.amount)}</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600">
                        <p>-{formatBRL(chg.feeAmount)}</p>
                        <p className="text-emerald-700 font-bold">{formatBRL(chg.netAmount)}</p>
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${badge.cls}`}>{badge.label}</span>
                        {chg.verifiedByServer && (
                          <span className="block text-[10px] text-emerald-700 mt-0.5 inline-flex items-center gap-0.5">
                            <CheckCircle2 className="w-3 h-3" /> Servidor verificado
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {chg.checkoutUrl && (
                            <a
                              href={chg.checkoutUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-lg border border-slate-200 text-blue-700 hover:bg-blue-50"
                              title="Abrir link de pagamento"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={checkingId === chg.id}
                            onClick={() => void handleCheckServerStatus(chg)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-100 whitespace-nowrap"
                          >
                            {checkingId === chg.id ? 'Consultando...' : 'Consultar Servidor'}
                          </button>
                          {chg.status === 'approved' && (
                            <button
                              type="button"
                              disabled={checkingId === chg.id}
                              onClick={() => void handleRefund(chg)}
                              className="p-1.5 rounded-lg border border-purple-200 text-purple-700 hover:bg-purple-50"
                              title="Solicitar estorno"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {companyCharges.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      Nenhuma cobrança registrada para esta empresa. Conecte sua conta Mercado Pago para emitir Pix ou links Checkout Pro.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'history' && (
          <div className="p-5 overflow-x-auto">
            {!status?.connected ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Conecte sua conta Mercado Pago para consultar ao vivo as últimas transações da sua conta.
              </p>
            ) : mpHistory.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-xs text-slate-500">Clique em &ldquo;Sincronizar Transações MP&rdquo; para buscar os pagamentos diretamente na API oficial.</p>
                <button
                  type="button"
                  disabled={loadingHistory}
                  onClick={() => void handleFetchHistory()}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                >
                  Buscar Transações Agora
                </button>
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead className="text-[11px] text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left py-2 pr-3 font-semibold">Data / ID</th>
                    <th className="text-left py-2 px-2 font-semibold">Descrição / Pagador</th>
                    <th className="text-left py-2 px-2 font-semibold">Método</th>
                    <th className="text-right py-2 px-2 font-semibold">Bruto</th>
                    <th className="text-right py-2 px-2 font-semibold">Taxa / Líquido</th>
                    <th className="text-center py-2 pl-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {mpHistory.map((tx) => (
                    <tr key={tx.externalPaymentId} className="hover:bg-slate-50">
                      <td className="py-2 pr-3">
                        <p className="font-mono text-slate-900 font-semibold">#{tx.externalPaymentId}</p>
                        <p className="text-[11px] text-slate-500">{tx.dateCreated ? formatDateTimeBR(tx.dateCreated) : '—'}</p>
                      </td>
                      <td className="py-2 px-2">
                        <p className="text-slate-900 font-medium">{tx.description}</p>
                        <p className="text-[11px] text-slate-500">{tx.payerEmail || tx.externalReference || '—'}</p>
                      </td>
                      <td className="py-2 px-2 uppercase text-slate-700">{tx.method}</td>
                      <td className="py-2 px-2 text-right font-mono font-bold">{formatBRL(tx.amount)}</td>
                      <td className="py-2 px-2 text-right font-mono text-slate-600">
                        <p>-{formatBRL(tx.feeAmount)}</p>
                        <p className="text-emerald-700 font-bold">{formatBRL(tx.netAmount)}</p>
                      </td>
                      <td className="py-2 pl-2 text-center font-semibold uppercase text-[11px]">{tx.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeTab === 'webhooks' && (
          <div className="p-5 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="text-left py-2 pr-3 font-semibold">Data</th>
                  <th className="text-left py-2 px-2 font-semibold">ID Pagamento</th>
                  <th className="text-left py-2 px-2 font-semibold">Tipo</th>
                  <th className="text-center py-2 px-2 font-semibold">Assinatura HMAC</th>
                  <th className="text-left py-2 pl-2 font-semibold">Status Servidor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {webhookEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2 pr-3 text-slate-500">{formatDateTimeBR(ev.processedAt)}</td>
                    <td className="py-2 px-2 font-mono">{ev.externalPaymentId}</td>
                    <td className="py-2 px-2">{ev.eventType}</td>
                    <td className="py-2 px-2 text-center">
                      <span className={ev.signatureValid ? 'text-emerald-700 font-bold' : 'text-red-600 font-bold'}>
                        {ev.signatureValid ? 'Válida' : 'Inválida'}
                      </span>
                    </td>
                    <td className="py-2 pl-2 font-semibold">{ev.resolvedStatus}</td>
                  </tr>
                ))}
                {webhookEvents.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      Nenhum evento de webhook recebido até o momento para esta empresa.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* New Charge Modal */}
      {chargeModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleCreateCharge(e)} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Gerar Cobrança Mercado Pago</h3>
              <button type="button" onClick={() => setChargeModalOpen(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Método</label>
                <select value={chargeMethod} onChange={(e) => setChargeMethod(e.target.value as 'pix' | 'checkout_pro')} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                  <option value="pix">Pix Oficial (QR Code)</option>
                  <option value="checkout_pro">Checkout Pro (Cartão / Pix / Boleto)</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Cliente *</label>
                <input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">E-mail do Pagador *</label>
                <input required type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Valor (R$) *</label>
                <input required type="number" min={1} step="0.01" value={amount} onChange={(e) => setAmount(Number(e.target.value) || 0)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Descrição</label>
                <input value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Conta Financeira para Conciliação</label>
                <select value={selectedAccountId} onChange={(e) => setSelectedAccountId(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                  {companyAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.accountName}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setChargeModalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">Cancelar</button>
              <button type="submit" disabled={submittingCharge} className="px-5 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold disabled:opacity-50">
                {submittingCharge ? 'Gerando...' : 'Gerar Cobrança'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
