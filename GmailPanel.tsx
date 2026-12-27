import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  Inbox,
  Loader2,
  LogOut,
  Mail,
  MailOpen,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  clearGoogleAccessToken,
  connectGmailWithGoogle,
  getGoogleAccessToken,
  getGoogleConnectedEmail,
  subscribeGoogleAccessToken,
} from '../lib/firebase';
import {
  deleteGmailMessagePermanently,
  extractEmailAddress,
  extractHtmlBody,
  extractPlainTextBody,
  formatGmailDate,
  getGmailMessage,
  getGmailProfile,
  getHeader,
  GmailApiError,
  isValidEmailAddress,
  listGmailLabels,
  listGmailMessages,
  modifyGmailMessageLabels,
  parseRecipientList,
  saveGmailDraft,
  sendGmailMessage,
  trashGmailMessage,
  type ComposeEmailInput,
  type GmailLabel,
  type GmailMessage,
  type GmailProfile,
} from '../lib/gmail';
import type { Seller } from '../types/salespro';

export interface GmailPrefill {
  key: number;
  to: string;
  subject: string;
  body: string;
}

interface GmailPanelProps {
  companySellers: Seller[];
  prefill?: GmailPrefill | null;
  onEmailSent?: (info: { to: string; subject: string; body: string }) => void;
}

interface PendingConfirmAction {
  kind: 'send' | 'trash' | 'delete_permanent' | 'save_draft' | 'toggle_read' | 'toggle_star';
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  emailPreview?: ComposeEmailInput;
  message?: GmailMessage;
}

const SYSTEM_FOLDERS: Array<{ id: string; label: string }> = [
  { id: 'INBOX', label: 'Caixa de entrada' },
  { id: 'STARRED', label: 'Com estrela' },
  { id: 'SENT', label: 'Enviados' },
  { id: 'DRAFT', label: 'Rascunhos' },
  { id: 'TRASH', label: 'Lixeira' },
];

const GoogleMark: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
    />
    <path
      fill="#34A853"
      d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
    />
  </svg>
);

export const GmailPanel: React.FC<GmailPanelProps> = ({ companySellers, prefill, onEmailSent }) => {
  const [accessToken, setAccessToken] = useState<string | null>(() => getGoogleAccessToken());
  const [connecting, setConnecting] = useState(false);
  const [profile, setProfile] = useState<GmailProfile | null>(null);
  const [labels, setLabels] = useState<GmailLabel[]>([]);
  const [activeLabelId, setActiveLabelId] = useState<string>('INBOX');
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [messages, setMessages] = useState<GmailMessage[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [selectedMessage, setSelectedMessage] = useState<GmailMessage | null>(null);
  const [loadingMessage, setLoadingMessage] = useState(false);
  const [viewHtmlMode, setViewHtmlMode] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [composeOpen, setComposeOpen] = useState(false);
  const [composeDraft, setComposeDraft] = useState<ComposeEmailInput>({
    to: '',
    cc: '',
    subject: '',
    body: '',
  });
  const [composeError, setComposeError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);
  const [executingAction, setExecutingAction] = useState(false);

  useEffect(() => {
    return subscribeGoogleAccessToken((token) => {
      setAccessToken(token);
      if (!token) {
        setProfile(null);
        setLabels([]);
        setMessages([]);
        setSelectedMessageId(null);
        setSelectedMessage(null);
      }
    });
  }, []);

  const flashStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((curr) => (curr === msg ? null : curr));
    }, 4500);
  }, []);

  const handleApiError = useCallback((err: unknown) => {
    if (err instanceof GmailApiError) {
      if (err.reason === 'unauthorized') {
        clearGoogleAccessToken();
        setNeedsReauth(true);
      }
      setError(err.message);
      return;
    }
    setError(err instanceof Error ? err.message : 'Ocorreu um erro ao acessar o Gmail.');
  }, []);

  const loadWorkspace = useCallback(
    async (token: string, labelId: string, query: string, pageToken?: string, append = false) => {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoadingList(true);
        setError(null);
      }
      try {
        const res = await listGmailMessages(token, {
          labelIds: query.trim() ? undefined : [labelId],
          q: query.trim() || undefined,
          maxResults: 20,
          pageToken,
        });
        setNeedsReauth(false);
        setMessages((prev) => (append ? [...prev, ...res.messages] : res.messages));
        setNextPageToken(res.nextPageToken);
      } catch (err) {
        handleApiError(err);
      } finally {
        setLoadingList(false);
        setLoadingMore(false);
      }
    },
    [handleApiError],
  );

  const loadAccountMeta = useCallback(
    async (token: string) => {
      try {
        const [prof, lbls] = await Promise.all([getGmailProfile(token), listGmailLabels(token)]);
        setProfile(prof);
        setLabels(lbls);
      } catch (err) {
        handleApiError(err);
      }
    },
    [handleApiError],
  );

  useEffect(() => {
    if (!accessToken) return;
    void loadAccountMeta(accessToken);
  }, [accessToken, loadAccountMeta]);

  useEffect(() => {
    if (!accessToken) return;
    void loadWorkspace(accessToken, activeLabelId, appliedQuery);
  }, [accessToken, activeLabelId, appliedQuery, loadWorkspace]);

  useEffect(() => {
    if (!prefill) return;
    setComposeDraft({
      to: prefill.to,
      cc: '',
      subject: prefill.subject,
      body: prefill.body,
    });
    setComposeError(null);
    setComposeOpen(true);
  }, [prefill]);

  const handleConnectGoogle = async () => {
    setConnecting(true);
    setError(null);
    setNeedsReauth(false);
    try {
      const { accessToken: freshToken } = await connectGmailWithGoogle();
      setAccessToken(freshToken);
      flashStatus('Conta Gmail conectada com sucesso.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível conectar sua conta Google. Verifique se o popup foi bloqueado.',
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnectSession = () => {
    clearGoogleAccessToken();
    setNeedsReauth(false);
    setError(null);
    flashStatus('Token do Gmail removido da memória desta aba.');
  };

  const openMessage = async (msg: GmailMessage) => {
    if (!accessToken) return;
    setSelectedMessageId(msg.id);
    setSelectedMessage(msg);
    setViewHtmlMode(false);
    setLoadingMessage(true);
    setError(null);
    try {
      const full = await getGmailMessage(accessToken, msg.id, 'full');
      setSelectedMessage(full);
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingMessage(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSelectedMessageId(null);
    setSelectedMessage(null);
    setAppliedQuery(searchInput.trim());
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setAppliedQuery('');
    setSelectedMessageId(null);
    setSelectedMessage(null);
  };

  const handleOpenCompose = () => {
    setComposeDraft({ to: '', cc: '', subject: '', body: '' });
    setComposeError(null);
    setComposeOpen(true);
  };

  const handleOpenReply = (msg: GmailMessage) => {
    const fromHeader = getHeader(msg.payload?.headers, 'From');
    const subject = getHeader(msg.payload?.headers, 'Subject');
    const messageIdHeader = getHeader(msg.payload?.headers, 'Message-ID');
    const refsHeader = getHeader(msg.payload?.headers, 'References');
    const replyTo = extractEmailAddress(fromHeader);
    const replySubject = subject.toLowerCase().startsWith('re:') ? subject : `Re: ${subject || '(Sem assunto)'}`;

    setComposeDraft({
      to: replyTo,
      cc: '',
      subject: replySubject,
      body: '',
      threadId: msg.threadId,
      inReplyTo: messageIdHeader || undefined,
      references: [refsHeader, messageIdHeader].filter(Boolean).join(' ') || undefined,
    });
    setComposeError(null);
    setComposeOpen(true);
  };

  const validateCompose = (): string | null => {
    const toList = parseRecipientList(composeDraft.to);
    if (toList.length === 0 || !toList.every(isValidEmailAddress)) {
      return 'Informe ao menos um endereço de destino válido (ex.: nome@empresa.com.br).';
    }
    if (composeDraft.cc?.trim()) {
      const ccList = parseRecipientList(composeDraft.cc);
      if (!ccList.every(isValidEmailAddress)) {
        return 'Verifique o endereço informado no campo Cc.';
      }
    }
    if (!composeDraft.subject.trim()) {
      return 'Informe um assunto para o e-mail.';
    }
    if (!composeDraft.body.trim()) {
      return 'Escreva o conteúdo da mensagem antes de continuar.';
    }
    return null;
  };

  const requestSendConfirm = () => {
    const validation = validateCompose();
    if (validation) {
      setComposeError(validation);
      return;
    }
    setComposeError(null);
    setConfirmAction({
      kind: 'send',
      title: 'Confirmar envio de e-mail',
      description: 'Revise os dados abaixo antes de enviar esta mensagem pela sua conta Gmail real.',
      confirmLabel: 'Confirmar e enviar',
      emailPreview: {
        ...composeDraft,
        from: profile?.emailAddress ?? getGoogleConnectedEmail() ?? undefined,
      },
    });
  };

  const requestSaveDraftConfirm = () => {
    const toList = parseRecipientList(composeDraft.to);
    if (toList.length === 0 || !toList.every(isValidEmailAddress)) {
      setComposeError('Para salvar um rascunho no Gmail, informe ao menos um destinatário válido.');
      return;
    }
    setComposeError(null);
    setConfirmAction({
      kind: 'save_draft',
      title: 'Salvar rascunho no Gmail',
      description: 'Este rascunho será gravado na sua pasta Rascunhos do Gmail.',
      confirmLabel: 'Salvar rascunho',
      emailPreview: {
        ...composeDraft,
        from: profile?.emailAddress ?? getGoogleConnectedEmail() ?? undefined,
      },
    });
  };

  const requestTrashConfirm = (msg: GmailMessage) => {
    const subject = getHeader(msg.payload?.headers, 'Subject') || '(Sem assunto)';
    setConfirmAction({
      kind: 'trash',
      title: 'Mover mensagem para a lixeira',
      description: `A mensagem "${subject}" será movida para a lixeira do seu Gmail.`,
      confirmLabel: 'Mover para a lixeira',
      destructive: true,
      message: msg,
    });
  };

  const requestDeletePermanentConfirm = (msg: GmailMessage) => {
    const subject = getHeader(msg.payload?.headers, 'Subject') || '(Sem assunto)';
    setConfirmAction({
      kind: 'delete_permanent',
      title: 'Excluir definitivamente',
      description: `A mensagem "${subject}" será apagada permanentemente do Gmail. Esta ação não pode ser desfeita.`,
      confirmLabel: 'Excluir permanentemente',
      destructive: true,
      message: msg,
    });
  };

  const requestToggleReadConfirm = (msg: GmailMessage) => {
    const isUnread = Boolean(msg.labelIds?.includes('UNREAD'));
    const subject = getHeader(msg.payload?.headers, 'Subject') || '(Sem assunto)';
    setConfirmAction({
      kind: 'toggle_read',
      title: isUnread ? 'Marcar como lida' : 'Marcar como não lida',
      description: `Deseja alterar o status de leitura da mensagem "${subject}"?`,
      confirmLabel: isUnread ? 'Marcar como lida' : 'Marcar como não lida',
      message: msg,
    });
  };

  const requestToggleStarConfirm = (msg: GmailMessage) => {
    const isStarred = Boolean(msg.labelIds?.includes('STARRED'));
    const subject = getHeader(msg.payload?.headers, 'Subject') || '(Sem assunto)';
    setConfirmAction({
      kind: 'toggle_star',
      title: isStarred ? 'Remover estrela' : 'Adicionar estrela',
      description: `Deseja ${isStarred ? 'remover a estrela de' : 'destacar com estrela'} "${subject}"?`,
      confirmLabel: isStarred ? 'Remover estrela' : 'Adicionar estrela',
      message: msg,
    });
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction || !accessToken) return;
    setExecutingAction(true);
    setError(null);
    try {
      if (confirmAction.kind === 'send' && confirmAction.emailPreview) {
        await sendGmailMessage(accessToken, confirmAction.emailPreview);
        const sentInfo = {
          to: confirmAction.emailPreview.to,
          subject: confirmAction.emailPreview.subject,
          body: confirmAction.emailPreview.body,
        };
        setComposeOpen(false);
        setComposeDraft({ to: '', cc: '', subject: '', body: '' });
        flashStatus(`E-mail enviado com sucesso para ${sentInfo.to}.`);
        onEmailSent?.(sentInfo);
        await loadWorkspace(accessToken, activeLabelId, appliedQuery);
      } else if (confirmAction.kind === 'save_draft' && confirmAction.emailPreview) {
        await saveGmailDraft(accessToken, confirmAction.emailPreview);
        setComposeOpen(false);
        flashStatus('Rascunho salvo no Gmail.');
        if (activeLabelId === 'DRAFT') {
          await loadWorkspace(accessToken, activeLabelId, appliedQuery);
        }
      } else if (confirmAction.kind === 'trash' && confirmAction.message) {
        await trashGmailMessage(accessToken, confirmAction.message.id);
        setMessages((prev) => prev.filter((m) => m.id !== confirmAction.message?.id));
        if (selectedMessageId === confirmAction.message.id) {
          setSelectedMessageId(null);
          setSelectedMessage(null);
        }
        flashStatus('Mensagem movida para a lixeira.');
      } else if (confirmAction.kind === 'delete_permanent' && confirmAction.message) {
        await deleteGmailMessagePermanently(accessToken, confirmAction.message.id);
        setMessages((prev) => prev.filter((m) => m.id !== confirmAction.message?.id));
        if (selectedMessageId === confirmAction.message.id) {
          setSelectedMessageId(null);
          setSelectedMessage(null);
        }
        flashStatus('Mensagem excluída permanentemente.');
      } else if (confirmAction.kind === 'toggle_read' && confirmAction.message) {
        const isUnread = Boolean(confirmAction.message.labelIds?.includes('UNREAD'));
        const updated = await modifyGmailMessageLabels(
          accessToken,
          confirmAction.message.id,
          isUnread ? { removeLabelIds: ['UNREAD'] } : { addLabelIds: ['UNREAD'] },
        );
        const applyLabels = (m: GmailMessage) =>
          m.id === updated.id ? { ...m, labelIds: updated.labelIds } : m;
        setMessages((prev) => prev.map(applyLabels));
        setSelectedMessage((prev) => (prev ? applyLabels(prev) : prev));
        flashStatus(isUnread ? 'Mensagem marcada como lida.' : 'Mensagem marcada como não lida.');
      } else if (confirmAction.kind === 'toggle_star' && confirmAction.message) {
        const isStarred = Boolean(confirmAction.message.labelIds?.includes('STARRED'));
        const updated = await modifyGmailMessageLabels(
          accessToken,
          confirmAction.message.id,
          isStarred ? { removeLabelIds: ['STARRED'] } : { addLabelIds: ['STARRED'] },
        );
        const applyLabels = (m: GmailMessage) =>
          m.id === updated.id ? { ...m, labelIds: updated.labelIds } : m;
        setMessages((prev) => prev.map(applyLabels));
        setSelectedMessage((prev) => (prev ? applyLabels(prev) : prev));
        flashStatus(isStarred ? 'Estrela removida.' : 'Mensagem marcada com estrela.');
      }
      setConfirmAction(null);
    } catch (err) {
      setConfirmAction(null);
      handleApiError(err);
    } finally {
      setExecutingAction(false);
    }
  };

  const userLabels = useMemo(
    () => labels.filter((l) => l.type === 'user').slice(0, 12),
    [labels],
  );

  const selectedPlainText = useMemo(
    () => extractPlainTextBody(selectedMessage?.payload),
    [selectedMessage],
  );
  const selectedHtml = useMemo(
    () => extractHtmlBody(selectedMessage?.payload),
    [selectedMessage],
  );

  if (!accessToken) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-10 space-y-6">
        <div className="max-w-xl mx-auto text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center mx-auto">
            <Mail className="w-6 h-6 text-blue-600" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900">Conecte sua conta Gmail</h2>
            <p className="text-sm text-slate-600">
              Leia sua caixa de entrada, pesquise mensagens, gerencie marcadores e envie e-mails reais diretamente pelo SalesPro usando autorização oficial Google OAuth.
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 text-left">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {needsReauth && !error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 text-left">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>Sua sessão do Gmail expirou. Conecte novamente para continuar acessando suas mensagens.</span>
            </div>
          )}

          <div className="pt-2 flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={() => void handleConnectGoogle()}
              disabled={connecting}
              className="inline-flex items-center justify-center gap-3 px-6 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 shadow-xs transition-colors disabled:opacity-60"
            >
              {connecting ? (
                <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
              ) : (
                <GoogleMark className="w-4 h-4" />
              )}
              <span>{connecting ? 'Conectando ao Google...' : 'Sign in with Google'}</span>
            </button>
            <p className="text-xs text-slate-500">
              Nenhuma mensagem fictícia é exibida. Os dados só aparecem após conectar sua conta real.
            </p>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-200 flex items-start gap-2.5 text-left text-xs text-slate-600">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <p>
              <strong>Segurança da sessão:</strong> o token OAuth do Google é mantido exclusivamente na memória desta aba e apagado ao sair ou recarregar a página. Todo envio ou exclusão pede confirmação explícita antes de executar.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const connectedEmail = profile?.emailAddress ?? getGoogleConnectedEmail() ?? 'Conta Google conectada';

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <GoogleMark className="w-4 h-4 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 truncate">{connectedEmail}</h2>
          </div>
          <p className="text-xs text-slate-500 tabular-nums mt-0.5">
            {profile
              ? `${profile.messagesTotal.toLocaleString('pt-BR')} mensagens · ${profile.threadsTotal.toLocaleString('pt-BR')} conversas`
              : 'Sincronizando informações da conta...'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenCompose}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
          >
            <PenSquare className="w-3.5 h-3.5" /> Novo E-mail
          </button>
          <button
            type="button"
            onClick={() => void loadWorkspace(accessToken, activeLabelId, appliedQuery)}
            disabled={loadingList}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} /> Atualizar
          </button>
          <button
            type="button"
            onClick={handleDisconnectSession}
            className="px-3 py-2 text-xs font-semibold text-slate-600 hover:text-red-700 hover:bg-red-50 border border-slate-200 rounded-lg inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" /> Desconectar aba
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span className="break-words">{error}</span>
          </div>
          {needsReauth && (
            <button
              type="button"
              onClick={() => void handleConnectGoogle()}
              className="px-3 py-1.5 rounded-md bg-white border border-red-200 font-semibold text-red-700 hover:bg-red-100 shrink-0"
            >
              Reconectar Google
            </button>
          )}
        </div>
      )}

      {/* Search & Folders */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-3 sm:p-4 border-b border-slate-200 space-y-3">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Pesquisar no Gmail (ex.: from:cliente@empresa.com, comissão, proposta)..."
                className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              {(searchInput || appliedQuery) && (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={handleClearSearch}
                  className="p-1 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg shrink-0"
            >
              Buscar
            </button>
          </form>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {SYSTEM_FOLDERS.map((folder) => {
              const active = !appliedQuery && activeLabelId === folder.id;
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => {
                    setAppliedQuery('');
                    setSearchInput('');
                    setActiveLabelId(folder.id);
                    setSelectedMessageId(null);
                    setSelectedMessage(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-navy-900 text-white border-navy-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {folder.label}
                </button>
              );
            })}
            {userLabels.map((lbl) => {
              const active = !appliedQuery && activeLabelId === lbl.id;
              return (
                <button
                  key={lbl.id}
                  type="button"
                  onClick={() => {
                    setAppliedQuery('');
                    setSearchInput('');
                    setActiveLabelId(lbl.id);
                    setSelectedMessageId(null);
                    setSelectedMessage(null);
                  }}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap inline-flex items-center gap-1 transition-colors ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Tag className="w-3 h-3" /> {lbl.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Master-Detail Area */}
        <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[420px]">
          {/* Message List */}
          <div
            className={`lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col ${
              selectedMessageId ? 'hidden lg:flex' : 'flex'
            }`}
          >
            {loadingList ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="animate-pulse space-y-2 pb-3 border-b border-slate-100">
                    <div className="flex justify-between gap-2">
                      <div className="h-3.5 bg-slate-200 rounded w-1/3" />
                      <div className="h-3 bg-slate-100 rounded w-1/5" />
                    </div>
                    <div className="h-3.5 bg-slate-200 rounded w-3/4" />
                    <div className="h-3 bg-slate-100 rounded w-full" />
                  </div>
                ))}
              </div>
            ) : messages.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500">
                <Inbox className="w-8 h-8 text-slate-300 mb-2" />
                <p className="text-sm font-semibold text-slate-700">Nenhuma mensagem encontrada</p>
                <p className="text-xs mt-1">
                  {appliedQuery
                    ? `Nenhum resultado para "${appliedQuery}".`
                    : 'Esta pasta não possui mensagens no momento.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 overflow-y-auto max-h-[600px]">
                {messages.map((msg) => {
                  const isUnread = Boolean(msg.labelIds?.includes('UNREAD'));
                  const isStarred = Boolean(msg.labelIds?.includes('STARRED'));
                  const from = getHeader(msg.payload?.headers, 'From') || 'Remetente desconhecido';
                  const subject = getHeader(msg.payload?.headers, 'Subject') || '(Sem assunto)';
                  const dateLabel = formatGmailDate(msg.internalDate, getHeader(msg.payload?.headers, 'Date'));
                  const selected = selectedMessageId === msg.id;

                  return (
                    <button
                      key={msg.id}
                      type="button"
                      onClick={() => void openMessage(msg)}
                      className={`w-full text-left p-3.5 hover:bg-slate-50 transition-colors ${
                        selected ? 'bg-blue-50/70' : isUnread ? 'bg-white' : 'bg-slate-50/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs truncate ${
                            isUnread ? 'font-bold text-slate-900' : 'font-medium text-slate-700'
                          }`}
                        >
                          {from}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isStarred && <Star className="w-3 h-3 text-amber-500 fill-amber-400" />}
                          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                            {dateLabel}
                          </span>
                        </div>
                      </div>
                      <p
                        className={`text-xs mt-1 truncate ${
                          isUnread ? 'font-semibold text-slate-900' : 'text-slate-700'
                        }`}
                      >
                        {subject}
                      </p>
                      {msg.snippet && (
                        <p className="text-[11px] text-slate-500 mt-1 line-clamp-2 break-words">
                          {msg.snippet}
                        </p>
                      )}
                    </button>
                  );
                })}

                {nextPageToken && (
                  <div className="p-3 text-center">
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() => void loadWorkspace(accessToken, activeLabelId, appliedQuery, nextPageToken, true)}
                      className="px-4 py-1.5 text-xs font-semibold text-blue-700 border border-blue-200 rounded-md hover:bg-blue-50 disabled:opacity-60"
                    >
                      {loadingMore ? 'Carregando...' : 'Carregar mais mensagens'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Message Detail */}
          <div className={`lg:col-span-7 flex flex-col min-w-0 ${selectedMessageId ? 'flex' : 'hidden lg:flex'}`}>
            {!selectedMessage ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400">
                <MailOpen className="w-8 h-8 text-slate-300 mb-2" />
                <p className="text-sm font-medium text-slate-600">Selecione uma mensagem para ler</p>
                <p className="text-xs mt-1">
                  O conteúdo é exibido de forma segura, sem execução de scripts externos.
                </p>
              </div>
            ) : (
              <div className="flex flex-col h-full">
                <div className="p-4 border-b border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMessageId(null);
                        setSelectedMessage(null);
                      }}
                      className="lg:hidden inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Voltar
                    </button>

                    <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                      <button
                        type="button"
                        onClick={() => handleOpenReply(selectedMessage)}
                        className="px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md inline-flex items-center gap-1"
                      >
                        <Reply className="w-3.5 h-3.5" /> Responder
                      </button>
                      <button
                        type="button"
                        onClick={() => requestToggleReadConfirm(selectedMessage)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md inline-flex items-center gap-1"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        {selectedMessage.labelIds?.includes('UNREAD') ? 'Marcar lida' : 'Não lida'}
                      </button>
                      <button
                        type="button"
                        onClick={() => requestToggleStarConfirm(selectedMessage)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md inline-flex items-center gap-1"
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            selectedMessage.labelIds?.includes('STARRED')
                              ? 'text-amber-500 fill-amber-400'
                              : 'text-slate-500'
                          }`}
                        />
                        Estrela
                      </button>
                      {activeLabelId === 'TRASH' ? (
                        <button
                          type="button"
                          onClick={() => requestDeletePermanentConfirm(selectedMessage)}
                          className="px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-md inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Excluir
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => requestTrashConfirm(selectedMessage)}
                          className="px-2.5 py-1.5 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-md inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Lixeira
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-slate-900 break-words">
                      {getHeader(selectedMessage.payload?.headers, 'Subject') || '(Sem assunto)'}
                    </h3>
                    <div className="mt-2 space-y-1 text-xs text-slate-600">
                      <p className="break-all">
                        <span className="font-semibold text-slate-800">De:</span>{' '}
                        {getHeader(selectedMessage.payload?.headers, 'From') || '—'}
                      </p>
                      <p className="break-all">
                        <span className="font-semibold text-slate-800">Para:</span>{' '}
                        {getHeader(selectedMessage.payload?.headers, 'To') || '—'}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">
                        {formatGmailDate(
                          selectedMessage.internalDate,
                          getHeader(selectedMessage.payload?.headers, 'Date'),
                        )}
                      </p>
                    </div>
                  </div>

                  {selectedHtml && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setViewHtmlMode(false)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded border ${
                          !viewHtmlMode
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        Texto simples
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewHtmlMode(true)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded border ${
                          viewHtmlMode
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        Prévia HTML isolada
                      </button>
                    </div>
                  )}
                </div>

                <div className="p-4 flex-1 overflow-auto max-h-[480px]">
                  {loadingMessage ? (
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin" /> Carregando conteúdo completo...
                    </div>
                  ) : viewHtmlMode && selectedHtml ? (
                    <iframe
                      sandbox=""
                      title="Prévia HTML segura do e-mail"
                      srcDoc={selectedHtml}
                      className="w-full min-h-[360px] border border-slate-200 rounded-lg bg-white"
                    />
                  ) : (
                    <pre className="whitespace-pre-wrap break-words font-sans text-sm text-slate-800 leading-relaxed">
                      {selectedPlainText || selectedMessage.snippet || '(Mensagem sem conteúdo textual.)'}
                    </pre>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compose / Reply Modal */}
      {composeOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PenSquare className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  {composeDraft.threadId ? 'Responder e-mail' : 'Novo e-mail via Gmail'}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Fechar janela de composição"
                onClick={() => setComposeOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 overflow-y-auto">
              {composeError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {composeError}
                </div>
              )}

              {companySellers.length > 0 && !composeDraft.threadId && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Preencher destinatário com vendedor (opcional)
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const seller = companySellers.find((s) => s.id === e.target.value);
                      if (seller?.email) {
                        setComposeDraft((prev) => ({ ...prev, to: seller.email }));
                      }
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Selecionar vendedor da equipe...</option>
                    {companySellers
                      .filter((s) => Boolean(s.email))
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.fullName} ({s.email})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Para</label>
                <input
                  type="text"
                  value={composeDraft.to}
                  onChange={(e) => setComposeDraft((prev) => ({ ...prev, to: e.target.value }))}
                  placeholder="cliente@empresa.com.br"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Cc (opcional)</label>
                <input
                  type="text"
                  value={composeDraft.cc ?? ''}
                  onChange={(e) => setComposeDraft((prev) => ({ ...prev, cc: e.target.value }))}
                  placeholder="gestor@empresa.com.br"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Assunto</label>
                <input
                  type="text"
                  value={composeDraft.subject}
                  onChange={(e) => setComposeDraft((prev) => ({ ...prev, subject: e.target.value }))}
                  placeholder="Assunto da mensagem"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mensagem</label>
                <textarea
                  rows={8}
                  value={composeDraft.body}
                  onChange={(e) => setComposeDraft((prev) => ({ ...prev, body: e.target.value }))}
                  placeholder="Escreva sua mensagem..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-y"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-200 bg-white hover:bg-slate-100 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={requestSaveDraftConfirm}
                className="px-3.5 py-2 text-xs font-semibold text-slate-800 border border-slate-300 bg-white hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" /> Salvar rascunho
              </button>
              <button
                type="button"
                onClick={requestSendConfirm}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" /> Enviar e-mail
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-5 space-y-3">
              <h3 className="text-base font-bold text-slate-900">{confirmAction.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{confirmAction.description}</p>

              {confirmAction.emailPreview && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5 max-h-48 overflow-y-auto">
                  <p className="break-all">
                    <span className="font-semibold text-slate-800">Para:</span> {confirmAction.emailPreview.to}
                  </p>
                  {confirmAction.emailPreview.cc && (
                    <p className="break-all">
                      <span className="font-semibold text-slate-800">Cc:</span> {confirmAction.emailPreview.cc}
                    </p>
                  )}
                  <p className="break-words">
                    <span className="font-semibold text-slate-800">Assunto:</span>{' '}
                    {confirmAction.emailPreview.subject}
                  </p>
                  <p className="text-slate-600 whitespace-pre-wrap pt-1 border-t border-slate-200 break-words">
                    {confirmAction.emailPreview.body}
                  </p>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={executingAction}
                onClick={() => setConfirmAction(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={executingAction}
                onClick={() => void executeConfirmedAction()}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60 ${
                  confirmAction.destructive
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {executingAction && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {confirmAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
