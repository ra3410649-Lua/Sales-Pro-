import React, { useEffect, useMemo, useState } from 'react';
import { Bell, CheckCircle2, Info, Mail, MessageSquare, Search, Send, Trash2 } from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import type { NotificationSettings } from '../types/salespro';
import { buildNotificationPreview, formatDateTimeBR, getMonthKey, isSaleValidForRevenue, matchesCompany } from '../utils/salesEngine';
import { GmailPanel, type GmailPrefill } from './GmailPanel';

export const NotificationsView: React.FC = () => {
  const { data, filters, authMode, activeCompanyId, currentUser, saveNotificationSettings, triggerNotification, deleteNotificationLog } = useSalesPro();
  const companySellers = useMemo(
    () => data.sellers.filter((s) => matchesCompany(s.companyId, activeCompanyId)),
    [activeCompanyId, data.sellers],
  );
  const [activeTab, setActiveTab] = useState<'gmail' | 'channels'>('gmail');
  const [gmailPrefill, setGmailPrefill] = useState<GmailPrefill | null>(null);
  const [draft, setDraft] = useState<NotificationSettings>(data.notificationSettings);
  const [savedNotice, setSavedNotice] = useState(false);
  const [testSellerId, setTestSellerId] = useState(companySellers[0]?.id ?? '');
  const [testEvent, setTestEvent] = useState('goal_near');
  const [testFeedback, setTestFeedback] = useState<string | null>(null);
  const [logSearch, setLogSearch] = useState('');
  const [logChannelFilter, setLogChannelFilter] = useState<'all' | 'email' | 'whatsapp'>('all');

  useEffect(() => {
    setDraft(data.notificationSettings);
  }, [data.notificationSettings]);

  useEffect(() => {
    if (!testSellerId && companySellers.length > 0) {
      setTestSellerId(companySellers[0].id);
    }
  }, [companySellers, testSellerId]);

  const filteredLogs = useMemo(
    () =>
      data.notificationLogs.filter((log) => {
        const matchesChannel = logChannelFilter === 'all' || log.channel === logChannelFilter;
        const q = logSearch.trim().toLowerCase();
        const matchesText =
          !q ||
          log.subject.toLowerCase().includes(q) ||
          log.recipient.toLowerCase().includes(q) ||
          log.messagePreview.toLowerCase().includes(q);
        return matchesChannel && matchesText;
      }),
    [data.notificationLogs, logChannelFilter, logSearch],
  );

  const canDeleteLog = currentUser?.role === 'admin' || currentUser?.role === 'manager';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveNotificationSettings(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  const handleTestSend = async (channel: 'email' | 'whatsapp') => {
    const seller = companySellers.find((s) => s.id === testSellerId);
    const recipient =
      channel === 'email'
        ? seller?.email || draft.senderEmail || 'sem-email-configurado'
        : `${seller?.fullName ?? 'Equipe'} (${seller?.whatsapp || 'WhatsApp não informado'})`;
    await triggerNotification(channel, testEvent, recipient, seller);
    setTestFeedback(
      authMode === 'demo'
        ? `Prévia simulada registrada para ${channel === 'email' ? 'E-mail' : 'WhatsApp'} (nenhuma mensagem real foi enviada).`
        : `Solicitação registrada na fila (${channel === 'email' ? 'E-mail' : 'WhatsApp'}). O envio real depende das credenciais externas do provedor.`,
    );
    setTimeout(() => setTestFeedback(null), 4500);
  };

  const handleOpenInGmail = () => {
    const seller = companySellers.find((s) => s.id === testSellerId);
    const sellerRevenue = seller
      ? data.sales
          .filter(
            (s) =>
              s.sellerId === seller.id &&
              getMonthKey(s.saleDate) === filters.monthKey &&
              isSaleValidForRevenue(s.orderStatus),
          )
          .reduce((acc, s) => acc + s.totalAmount, 0)
      : undefined;
    const sellerComm = seller
      ? data.commissions
          .filter(
            (c) =>
              c.sellerId === seller.id &&
              c.periodMonth === filters.monthKey &&
              c.status !== 'cancelled',
          )
          .reduce((acc, c) => acc + c.totalCommission, 0)
      : undefined;
    const preview = buildNotificationPreview({
      eventType: testEvent,
      seller,
      revenue: sellerRevenue,
      goal: seller?.monthlyGoal,
      commissionTotal: sellerComm,
    });
    setGmailPrefill({
      key: Date.now(),
      to: seller?.email || draft.senderEmail || '',
      subject: preview.subject,
      body: preview.message,
    });
    setActiveTab('gmail');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Notificações e Gmail</h1>
          <p className="text-sm text-slate-500">
            Acesse sua conta Gmail oficial ou configure provedores SMTP/WhatsApp, eventos e horários de envio.
          </p>
        </div>
        {savedNotice && (
          <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> Configurações salvas
          </span>
        )}
      </div>

      {/* Tab Bar */}
      <div className="flex items-center gap-1 sm:gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('gmail')}
          className={`flex-1 sm:flex-none justify-center px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap inline-flex items-center gap-1.5 sm:gap-2 transition-colors ${
            activeTab === 'gmail'
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Mail className="w-4 h-4 shrink-0" />
          <span className="sm:hidden">Gmail</span>
          <span className="hidden sm:inline">Gmail (Google OAuth)</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('channels')}
          className={`flex-1 sm:flex-none justify-center px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap inline-flex items-center gap-1.5 sm:gap-2 transition-colors ${
            activeTab === 'channels'
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Bell className="w-4 h-4 shrink-0" />
          <span className="sm:hidden">SMTP e WhatsApp</span>
          <span className="hidden sm:inline">SMTP, WhatsApp e Regras</span>
        </button>
      </div>

      {activeTab === 'gmail' ? (
        <GmailPanel companySellers={companySellers} prefill={gmailPrefill} />
      ) : (
        <>
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900">
            <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <p>
              As preferências e agendamentos ficam salvos no banco de dados. Para envios reais imediatos de e-mail pela sua conta Google, utilize a aba <strong>Gmail (Google OAuth)</strong>. Já os disparos automáticos SMTP e da <strong>WhatsApp Business Cloud API (Meta)</strong> dependem das credenciais externas no servidor.
            </p>
          </div>

      <form onSubmit={handleSave} className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Email SMTP / API Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mail className="w-5 h-5 text-blue-600" />
                <h2 className="text-base font-bold text-slate-900">Integração de E-mail (SMTP / API)</h2>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.emailEnabled}
                  onChange={(e) => setDraft({ ...draft, emailEnabled: e.target.checked })}
                />
                Ativo
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Servidor SMTP / Provedor</label>
                <input
                  type="text"
                  value={draft.smtpHost}
                  onChange={(e) => setDraft({ ...draft, smtpHost: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Porta SMTP</label>
                <input
                  type="number"
                  value={draft.smtpPort}
                  onChange={(e) => setDraft({ ...draft, smtpPort: Number(e.target.value) || 587 })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail Remetente</label>
                <input
                  type="email"
                  value={draft.senderEmail}
                  onChange={(e) => setDraft({ ...draft, senderEmail: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* WhatsApp Business Platform Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-emerald-600" />
                <h2 className="text-base font-bold text-slate-900">WhatsApp Business Platform</h2>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.whatsappEnabled}
                  onChange={(e) => setDraft({ ...draft, whatsappEnabled: e.target.checked })}
                />
                Ativo
              </label>
            </div>
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Provedor Autorizado</label>
                <input
                  type="text"
                  value={draft.whatsappProvider}
                  onChange={(e) => setDraft({ ...draft, whatsappProvider: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number ID (Meta Cloud API)</label>
                <input
                  type="text"
                  value={draft.whatsappPhoneNumberId}
                  onChange={(e) => setDraft({ ...draft, whatsappPhoneNumberId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Schedules Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900">Regras, Destinatários e Horários</h2>
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800"
            >
              Salvar Configurações
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Ativo</th>
                  <th className="py-3 px-4">Canal</th>
                  <th className="py-3 px-4">Evento / Notificação</th>
                  <th className="py-3 px-4">Destinatários</th>
                  <th className="py-3 px-4">Horário</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {draft.schedules.map((sch, idx) => (
                  <tr key={sch.id}>
                    <td className="py-3 px-4">
                      <input
                        type="checkbox"
                        aria-label={`Ativar ${sch.label}`}
                        checked={sch.enabled}
                        onChange={(e) => {
                          const next = [...draft.schedules];
                          next[idx] = { ...sch, enabled: e.target.checked };
                          setDraft({ ...draft, schedules: next });
                        }}
                      />
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span className={sch.channel === 'whatsapp' ? 'text-emerald-700' : 'text-blue-700'}>
                        {sch.channel === 'whatsapp' ? 'WhatsApp' : 'E-mail'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{sch.label}</td>
                    <td className="py-3 px-4">
                      <select
                        aria-label={`Destinatários de ${sch.label}`}
                        value={sch.recipients}
                        onChange={(e) => {
                          const next = [...draft.schedules];
                          next[idx] = {
                            ...sch,
                            recipients: e.target.value as 'sellers' | 'managers' | 'admins' | 'all',
                          };
                          setDraft({ ...draft, schedules: next });
                        }}
                        className="px-2.5 py-1 text-xs border border-slate-200 rounded bg-white"
                      >
                        <option value="sellers">Vendedores</option>
                        <option value="managers">Gestores / Gerentes</option>
                        <option value="admins">Administradores</option>
                        <option value="all">Toda a Equipe</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="time"
                        aria-label={`Horário de ${sch.label}`}
                        value={sch.time}
                        onChange={(e) => {
                          const next = [...draft.schedules];
                          next[idx] = { ...sch, time: e.target.value };
                          setDraft({ ...draft, schedules: next });
                        }}
                        className="px-2.5 py-1 text-xs border border-slate-200 rounded tabular-nums"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </form>

      {/* Manual Trigger & Log */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">Disparo de Teste e Histórico de Envios</h2>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {filteredLogs.length} registro(s)
          </span>
        </div>

        {testFeedback && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {testFeedback}
          </div>
        )}

        <div className="flex flex-wrap items-end gap-3 pb-4 border-b border-slate-200">
          <div className="w-full sm:w-auto min-w-[200px]">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Vendedor Alvo</label>
            <select
              value={testSellerId}
              onChange={(e) => setTestSellerId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {companySellers.length === 0 ? (
                <option value="">Nenhum vendedor cadastrado</option>
              ) : (
                companySellers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="w-full sm:w-auto min-w-[200px]">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Modelo de Mensagem</label>
            <select
              value={testEvent}
              onChange={(e) => setTestEvent(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="goal_near">Aviso de aproximação da meta</option>
              <option value="goal_achieved">Notificação de meta atingida</option>
              <option value="commission_released">Aviso de comissão liberada</option>
              <option value="weekly_ranking">Ranking semanal</option>
              <option value="daily_summary">Resumo diário de vendas</option>
            </select>
          </div>
          <button
            type="button"
            onClick={handleOpenInGmail}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg flex items-center gap-1.5"
          >
            <Mail className="w-3.5 h-3.5" /> Preparar no Gmail
          </button>
          <button
            type="button"
            onClick={() => void handleTestSend('email')}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" /> Testar E-mail
          </button>
          <button
            type="button"
            onClick={() => void handleTestSend('whatsapp')}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" /> Testar WhatsApp
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Pesquisar por assunto, destinatário ou mensagem..."
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <select
            aria-label="Filtrar canal"
            value={logChannelFilter}
            onChange={(e) => setLogChannelFilter(e.target.value as 'all' | 'email' | 'whatsapp')}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Todos os canais</option>
            <option value="email">E-mail</option>
            <option value="whatsapp">WhatsApp</option>
          </select>
        </div>

        <div className="space-y-2.5">
          {filteredLogs.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Nenhum registro de notificação encontrado.
            </div>
          ) : (
            filteredLogs.map((log) => (
              <div key={log.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    [{log.channel === 'whatsapp' ? 'WhatsApp' : 'E-mail'}] {log.subject}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-slate-500 tabular-nums">
                      {formatDateTimeBR(log.sentAt)} · {log.recipient} ·{' '}
                      {log.status === 'sent' ? 'Enviado' : log.status === 'queued' ? 'Na fila' : 'Simulado'}
                    </span>
                    {canDeleteLog && (
                      <button
                        type="button"
                        aria-label={`Remover registro ${log.subject}`}
                        onClick={() => void deleteNotificationLog(log.id)}
                        className="p-1 text-slate-400 hover:text-red-700 rounded hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="mt-1.5 text-slate-600">{log.messagePreview}</p>
              </div>
            ))
          )}
        </div>
      </div>
        </>
      )}
    </div>
  );
};
