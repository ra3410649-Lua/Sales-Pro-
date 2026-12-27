import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Mail,
  Plus,
  Printer,
  Search,
  X,
} from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import {
  FISCAL_DOCUMENT_TYPE_LABELS,
  type FiscalDocument,
  type FiscalDocumentType,
} from '../types/erp2';
import { isOfficialFiscalDocumentType } from '../utils/erp2Engine';
import { formatBRL, formatDateBR } from '../utils/salesEngine';
import { CompanyDocumentFooter, CompanyDocumentHeader } from './CompanyBrandElements';
import { buildCompanyDocumentFooterLines, buildCompanyDocumentHeaderLines } from '../utils/companyBrand';

export const FiscalDocumentsView: React.FC = () => {
  const { data, activeCompanyId, currentRolePermission, saveFiscalDocument } = useSalesPro();

  const [providerConfigured, setProviderConfigured] = useState(false);
  const [providerMessage, setProviderMessage] = useState('Verificando serviço fiscal no servidor...');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<FiscalDocument | null>(null);
  const [shareDoc, setShareDoc] = useState<FiscalDocument | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Form
  const [docType, setDocType] = useState<FiscalDocumentType>('commercial_receipt');
  const [customerName, setCustomerName] = useState('');
  const [customerTaxId, setCustomerTaxId] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [amount, setAmount] = useState(0);
  const [originNumber, setOriginNumber] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    void fetch('/api/fiscal/status')
      .then((r) => r.json())
      .then((j: { providerConfigured?: boolean; message?: string }) => {
        setProviderConfigured(Boolean(j.providerConfigured));
        setProviderMessage(
          j.message ||
            'Nenhum serviço fiscal autorizado conectado. Recibos comerciais são emitidos localmente sem valor fiscal.',
        );
      })
      .catch(() => {
        setProviderConfigured(false);
        setProviderMessage('Não foi possível confirmar o provedor fiscal no servidor.');
      });
  }, []);

  const activeCompany = useMemo(
    () => data.companies.find((c) => c.id === activeCompanyId),
    [data.companies, activeCompanyId],
  );

  const docs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.fiscalDocuments
      .filter((d) => d.companyId === activeCompanyId)
      .filter((d) => {
        if (!q) return true;
        return (
          d.number.toLowerCase().includes(q) ||
          d.customerName.toLowerCase().includes(q) ||
          (d.originNumber ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data.fiscalDocuments, activeCompanyId, search]);

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || amount <= 0) return;

    const needsProvider = isOfficialFiscalDocumentType(docType);
    const prefix = docType === 'commercial_receipt' ? 'REC' : docType === 'payment_receipt' ? 'CPG' : docType.toUpperCase();
    const seq = String(docs.length + 1).padStart(4, '0');
    const year = new Date().getFullYear();

    await saveFiscalDocument({
      type: docType,
      number: `${prefix}-${year}-${seq}`,
      status: needsProvider ? 'pending_provider' : 'issued_local',
      environment: activeCompany?.fiscalEnvironment ?? 'homologacao',
      originType: originNumber.trim() ? 'sale' : 'manual',
      originNumber: originNumber.trim() || undefined,
      customerName: customerName.trim(),
      customerTaxId: customerTaxId.trim() || undefined,
      customerEmail: customerEmail.trim() || undefined,
      amount,
      issueDate: new Date().toISOString().slice(0, 10),
      notes: notes.trim() || undefined,
      providerMessage: needsProvider
        ? providerConfigured
          ? 'Aguardando transmissão XML ao provedor fiscal configurado.'
          : 'Pendente de integração fiscal autorizada (FISCAL_PROVIDER_TOKEN). Não substitui NF-e/NFC-e autorizada.'
        : 'Comprovante comercial emitido localmente — SEM VALOR FISCAL (SEFAZ).',
    });

    setModalOpen(false);
    setCustomerName('');
    setCustomerTaxId('');
    setCustomerEmail('');
    setOriginNumber('');
    setAmount(0);
    setNotes('');
    setFeedback(
      needsProvider
        ? `Solicitação ${prefix}-${year}-${seq} salva como pendente de provedor fiscal (sem autorização SEFAZ simulada).`
        : `Recibo não fiscal ${prefix}-${year}-${seq} emitido com sucesso.`,
    );
  };

  const downloadReceiptTxt = (docItem: FiscalDocument) => {
    const headerLines = buildCompanyDocumentHeaderLines(activeCompany);
    const footerLines = buildCompanyDocumentFooterLines(activeCompany);
    const lines = [
      ...headerLines,
      '----------------------------------------',
      `TIPO: ${FISCAL_DOCUMENT_TYPE_LABELS[docItem.type]}`,
      `CLASSIFICAÇÃO: ${docItem.isOfficialFiscal ? 'DOCUMENTO FISCAL AUTORIZADO' : 'NÃO FISCAL — COMPROVANTE COMERCIAL'}`,
      `NÚMERO: ${docItem.number}`,
      `DATA: ${formatDateBR(docItem.issueDate)}`,
      `CLIENTE: ${docItem.customerName}`,
      docItem.customerTaxId ? `CPF/CNPJ: ${docItem.customerTaxId}` : '',
      docItem.originNumber ? `PEDIDO ORIGEM: ${docItem.originNumber}` : '',
      `VALOR TOTAL: ${formatBRL(docItem.amount)}`,
      `STATUS: ${docItem.status}`,
      docItem.providerMessage ? `OBS: ${docItem.providerMessage}` : '',
      ...(footerLines.length > 0 ? ['----------------------------------------', ...footerLines] : []),
    ].filter(Boolean);
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${docItem.number}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Recibos & Documentos Fiscais</h1>
          <p className="text-sm text-slate-500">
            Separação clara entre recibos comerciais locais (não fiscais) e solicitações de NF-e, NFC-e e NFS-e.
          </p>
        </div>
        {currentRolePermission.canEmitFiscal && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Emitir / Solicitar Documento
          </button>
        )}
      </div>

      {/* Honest Fiscal Provider Banner */}
      <div
        className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
          providerConfigured
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : 'bg-amber-50 border-amber-200 text-amber-900'
        }`}
      >
        {providerConfigured ? (
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
        ) : (
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
        )}
        <div>
          <p className="font-bold">
            {providerConfigured ? 'Provedor fiscal detectado no servidor' : 'Integração fiscal SEFAZ/Prefeitura não conectada'}
          </p>
          <p>{providerMessage}</p>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por número, cliente ou pedido..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-[11px] text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left py-2.5 pr-3 font-semibold">Número / Emissão</th>
                <th className="text-left py-2.5 px-2 font-semibold">Tipo & Classificação</th>
                <th className="text-left py-2.5 px-2 font-semibold">Cliente</th>
                <th className="text-right py-2.5 px-2 font-semibold">Valor</th>
                <th className="text-center py-2.5 px-2 font-semibold">Status</th>
                <th className="text-right py-2.5 pl-2 font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {docs.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50">
                  <td className="py-2.5 pr-3">
                    <p className="font-mono font-bold text-slate-900">{d.number}</p>
                    <p className="text-[11px] text-slate-500">{formatDateBR(d.issueDate)}</p>
                  </td>
                  <td className="py-2.5 px-2">
                    <p className="font-semibold text-slate-800">{FISCAL_DOCUMENT_TYPE_LABELS[d.type]}</p>
                    <span
                      className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        d.isOfficialFiscal
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {d.isOfficialFiscal ? 'DOCUMENTO FISCAL' : 'NÃO FISCAL'}
                    </span>
                  </td>
                  <td className="py-2.5 px-2">
                    <p className="font-medium text-slate-900">{d.customerName}</p>
                    {d.originNumber && <p className="text-[11px] text-slate-400">Ref. {d.originNumber}</p>}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono font-bold tabular-nums">{formatBRL(d.amount)}</td>
                  <td className="py-2.5 px-2 text-center">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        d.status === 'authorized'
                          ? 'bg-emerald-50 text-emerald-700'
                          : d.status === 'pending_provider'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-blue-50 text-blue-700'
                      }`}
                    >
                      {d.status === 'issued_local'
                        ? 'Emitido Local'
                        : d.status === 'pending_provider'
                          ? 'Aguardando Provedor'
                          : d.status === 'authorized'
                            ? 'Autorizado'
                            : d.status}
                    </span>
                  </td>
                  <td className="py-2.5 pl-2 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setPreviewDoc(d)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                        title="Visualizar / Imprimir"
                      >
                        <FileText className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadReceiptTxt(d)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                        title="Baixar comprovante"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShareDoc(d)}
                        className="p-1.5 rounded-lg border border-slate-200 text-blue-700 hover:bg-blue-50"
                        title="Preparar envio"
                      >
                        <Mail className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {docs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Nenhum recibo ou solicitação fiscal registrada.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Issue Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleIssue(e)} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Emitir / Solicitar Documento</h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Tipo de Documento</label>
                <select value={docType} onChange={(e) => setDocType(e.target.value as FiscalDocumentType)} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                  <option value="commercial_receipt">Recibo Comercial (Não Fiscal)</option>
                  <option value="payment_receipt">Comprovante de Pagamento (Não Fiscal)</option>
                  <option value="nfce">NFC-e (Solicitar ao Provedor Fiscal)</option>
                  <option value="nfe">NF-e (Solicitar ao Provedor Fiscal)</option>
                  <option value="nfse">NFS-e (Solicitar ao Provedor Fiscal)</option>
                </select>
              </div>
              {isOfficialFiscalDocumentType(docType) && !providerConfigured && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
                  Sem credenciais de provedor fiscal configuradas, o documento será salvo como <strong>Aguardando Provedor</strong> — sem autorização SEFAZ fictícia.
                </div>
              )}
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Cliente *</label>
                <input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">CPF / CNPJ</label>
                  <input value={customerTaxId} onChange={(e) => setCustomerTaxId(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Valor (R$) *</label>
                  <input required type="number" min={0.01} step="0.01" value={amount} onChange={(e) => setAmount(Number(e.target.value) || 0)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">E-mail</label>
                  <input type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Pedido / Ref.</label>
                  <input value={originNumber} onChange={(e) => setOriginNumber(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Observações</label>
                <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">Cancelar</button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold">Registrar Documento</button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-4">
            <div className="flex justify-end no-print">
              <button type="button" onClick={() => setPreviewDoc(null)}><X className="w-4 h-4 text-slate-500" /></button>
            </div>
            <CompanyDocumentHeader
              company={activeCompany}
              documentTitle={previewDoc.isOfficialFiscal ? 'DOCUMENTO FISCAL AUTORIZADO' : 'COMPROVANTE COMERCIAL — NÃO FISCAL'}
              documentNumber={previewDoc.number}
              subtitle={`Emissão: ${formatDateBR(previewDoc.issueDate)}`}
            />
            <div className="space-y-2 text-xs text-slate-700 border border-slate-200 rounded-xl p-4 bg-slate-50">
              <p><strong>Destinatário:</strong> {previewDoc.customerName}</p>
              {previewDoc.customerTaxId && <p><strong>CPF/CNPJ:</strong> {previewDoc.customerTaxId}</p>}
              {previewDoc.originNumber && <p><strong>Referência:</strong> {previewDoc.originNumber}</p>}
              <p className="text-base font-bold font-mono text-slate-900 pt-2 border-t border-slate-200">
                Total: {formatBRL(previewDoc.amount)}
              </p>
              <p className="text-[11px] text-slate-500 pt-1">{previewDoc.providerMessage}</p>
            </div>
            <CompanyDocumentFooter company={activeCompany} />
            <div className="flex justify-end gap-2 no-print">
              <button type="button" onClick={() => window.print()} className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5" /> Imprimir
              </button>
              <button type="button" onClick={() => downloadReceiptTxt(previewDoc)} className="px-4 py-2 rounded-lg bg-navy-950 text-white text-xs font-bold flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" /> Baixar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share Preview Modal */}
      {shareDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Preparar Envio ao Cliente</h3>
              <button type="button" onClick={() => setShareDoc(null)}><X className="w-4 h-4 text-slate-500" /></button>
            </div>
            <p className="text-slate-600">
              Para enviar por e-mail/WhatsApp, baixe o arquivo e encaminhe usando seu canal corporativo. Mensagem pronta:
            </p>
            <textarea
              readOnly
              rows={5}
              className="w-full p-3 border border-slate-200 rounded-lg bg-slate-50 font-mono text-[11px]"
              value={`Olá, ${shareDoc.customerName}!\nSegue o ${FISCAL_DOCUMENT_TYPE_LABELS[shareDoc.type]} nº ${shareDoc.number} no valor de ${formatBRL(shareDoc.amount)}, emitido em ${formatDateBR(shareDoc.issueDate)}.\n${shareDoc.isOfficialFiscal ? 'Documento fiscal autorizado.' : 'Observação: este comprovante comercial não possui valor fiscal.'}`}
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShareDoc(null)} className="px-4 py-2 font-semibold text-slate-600">Fechar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
