import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  PenLine,
  ScanLine,
  Upload,
} from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import {
  ERP_PAYMENT_METHOD_LABELS,
  type ErpPaymentMethod,
  type ExpenseLineItem,
  type ExpenseOcrExtraction,
} from '../types/erp';
import {
  computeSha256Hex,
  getFileFromStore,
  readFileAsDataUrl,
  saveFileToStore,
  triggerDataUrlDownload,
} from '../lib/fileStore';
import { formatTaxIdInput } from '../utils/erpEngine';
import { formatBRL, formatDateBR } from '../utils/salesEngine';

export const ExpensesScannerView: React.FC = () => {
  const { data, saveExpense } = useSalesPro();

  const [mode, setMode] = useState<'manual' | 'image_ocr' | 'pdf_ocr'>('manual');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrSuccess, setOcrSuccess] = useState<string | null>(null);

  // Uploaded file metadata
  const [fileKey, setFileKey] = useState<string | undefined>(undefined);
  const [fileName, setFileName] = useState<string | undefined>(undefined);
  const [fileMime, setFileMime] = useState<string | undefined>(undefined);
  const [fileHash, setFileHash] = useState<string | undefined>(undefined);
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(undefined);

  // Editable review form
  const today = new Date().toISOString().slice(0, 10);
  const [supplierName, setSupplierName] = useState('');
  const [supplierTaxId, setSupplierTaxId] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [issueDate, setIssueDate] = useState(today);
  const [dueDate, setDueDate] = useState(today);
  const [totalAmount, setTotalAmount] = useState(0);
  const [categoryId, setCategoryId] = useState(
    data.financialCategories.find((c) => c.kind !== 'income')?.id ?? data.financialCategories[0]?.id ?? '',
  );
  const [accountId, setAccountId] = useState(data.bankAccounts[0]?.id ?? '');
  const [paymentMethod, setPaymentMethod] = useState<ErpPaymentMethod>('boleto');
  const [expenseKind, setExpenseKind] = useState<'fixed' | 'variable'>('variable');
  const [status, setStatus] = useState<'paid' | 'pending'>('pending');
  const [items, setItems] = useState<ExpenseLineItem[]>([]);
  const [notes, setNotes] = useState('');

  const [duplicateAlert, setDuplicateAlert] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  const resetForm = () => {
    setSupplierName('');
    setSupplierTaxId('');
    setDocumentNumber('');
    setIssueDate(today);
    setDueDate(today);
    setTotalAmount(0);
    setItems([]);
    setNotes('');
    setFileKey(undefined);
    setFileName(undefined);
    setFileMime(undefined);
    setFileHash(undefined);
    setPreviewUrl(undefined);
    setOcrError(null);
    setOcrSuccess(null);
    setDuplicateAlert(null);
  };

  const handleFileUpload = async (file: File, targetMode: 'image_ocr' | 'pdf_ocr') => {
    setMode(targetMode);
    setOcrError(null);
    setOcrSuccess(null);
    setDuplicateAlert(null);
    setSaveFeedback(null);

    try {
      const [dataUrl, hash] = await Promise.all([readFileAsDataUrl(file), computeSha256Hex(file)]);
      const storageKey = `expfile_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await saveFileToStore({
        key: storageKey,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        dataUrl,
      });

      setFileKey(storageKey);
      setFileName(file.name);
      setFileMime(file.type);
      setFileHash(hash);
      setPreviewUrl(dataUrl);

      setOcrLoading(true);
      const response = await fetch('/api/ocr/extract-expense', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base64Data: dataUrl,
          mimeType: file.type,
          fileName: file.name,
        }),
      });
      const json = (await response.json()) as { ok?: boolean; data?: ExpenseOcrExtraction; error?: string };

      if (!response.ok || !json.ok || !json.data) {
        setOcrError(
          json.error ??
            'Não foi possível extrair os dados automaticamente. O arquivo foi anexado; revise e preencha os campos abaixo.',
        );
        return;
      }

      const ext = json.data;
      if (ext.supplierName) setSupplierName(ext.supplierName);
      if (ext.supplierTaxId) setSupplierTaxId(formatTaxIdInput(ext.supplierTaxId));
      if (ext.documentNumber) setDocumentNumber(ext.documentNumber);
      if (ext.issueDate && ext.issueDate.length >= 10) setIssueDate(ext.issueDate.slice(0, 10));
      if (ext.dueDate && ext.dueDate.length >= 10) setDueDate(ext.dueDate.slice(0, 10));
      if (typeof ext.totalAmount === 'number' && ext.totalAmount > 0) setTotalAmount(ext.totalAmount);
      if (Array.isArray(ext.items)) setItems(ext.items);
      if (ext.paymentMethod && ext.paymentMethod in ERP_PAYMENT_METHOD_LABELS) {
        setPaymentMethod(ext.paymentMethod);
      }
      if (ext.expenseKind === 'fixed' || ext.expenseKind === 'variable') {
        setExpenseKind(ext.expenseKind);
      }
      if (ext.suggestedCategory) {
        const lower = ext.suggestedCategory.toLowerCase();
        const match = data.financialCategories.find((c) =>
          c.name.toLowerCase().includes(lower) || lower.includes(c.name.toLowerCase().split(' ')[0]),
        );
        if (match) setCategoryId(match.id);
      }
      setOcrSuccess(
        'Leitura OCR concluída! Confira atentamente os dados extraídos antes de confirmar o lançamento.',
      );
    } catch (err) {
      setOcrError(
        err instanceof Error
          ? `Falha ao enviar documento para leitura OCR: ${err.message}`
          : 'Erro ao processar arquivo.',
      );
    } finally {
      setOcrLoading(false);
    }
  };

  const handleConfirmExpense = async (e: React.SyntheticEvent, allowDuplicate = false) => {
    e.preventDefault();
    setSaveFeedback(null);
    if (!supplierName.trim() || totalAmount <= 0 || !accountId) {
      setOcrError('Informe fornecedor, conta financeira e valor maior que zero.');
      return;
    }

    const cat = data.financialCategories.find((c) => c.id === categoryId);
    const acc = data.bankAccounts.find((a) => a.id === accountId);

    const res = await saveExpense(
      {
        entryMode: mode,
        supplierName: supplierName.trim(),
        supplierTaxId: supplierTaxId.trim() || undefined,
        documentNumber: documentNumber.trim() || undefined,
        issueDate,
        dueDate,
        totalAmount,
        categoryId: cat?.id ?? 'cat_other',
        categoryName: cat?.name ?? 'Despesa Geral',
        accountId,
        accountName: acc?.accountName ?? 'Conta',
        paymentMethod,
        expenseKind,
        status,
        items,
        fileId: fileKey,
        fileName,
        fileMimeType: fileMime,
        fileHash,
        notes: notes.trim() || undefined,
      },
      allowDuplicate,
    );

    if (!res.ok && res.duplicateReason) {
      setDuplicateAlert(res.duplicateReason);
      return;
    }

    setSaveFeedback('Despesa registrada com sucesso, vinculada ao financeiro e ao arquivo original.');
    resetForm();
  };

  const handleDownloadAttachment = async (storageKey?: string, fallbackName?: string) => {
    if (!storageKey) return;
    const blob = await getFileFromStore(storageKey);
    if (blob) {
      triggerDataUrlDownload(blob.dataUrl, fallbackName || blob.fileName);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Despesas & Scanner Inteligente (OCR)</h1>
        <p className="text-sm text-slate-500">
          Lance despesas manualmente, por fotografia/imagem ou upload de PDF com extração OCR assistida e detecção automática de duplicidade.
        </p>
      </div>

      {/* Mode Selection Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => setMode('manual')}
          className={`p-4 rounded-xl border text-left transition-colors flex items-start gap-3 ${
            mode === 'manual' ? 'bg-navy-950 text-white border-navy-950' : 'bg-white text-slate-900 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <PenLine className="w-5 h-5 shrink-0 mt-0.5 text-blue-400" />
          <div>
            <p className="text-sm font-bold">1. Cadastro Manual</p>
            <p className={`text-xs mt-0.5 ${mode === 'manual' ? 'text-slate-300' : 'text-slate-500'}`}>
              Preencha os campos diretamente sem anexo.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          className={`p-4 rounded-xl border text-left transition-colors flex items-start gap-3 ${
            mode === 'image_ocr' ? 'bg-navy-950 text-white border-navy-950' : 'bg-white text-slate-900 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Camera className="w-5 h-5 shrink-0 mt-0.5 text-emerald-400" />
          <div>
            <p className="text-sm font-bold">2. Fotografia ou Imagem (OCR)</p>
            <p className={`text-xs mt-0.5 ${mode === 'image_ocr' ? 'text-slate-300' : 'text-slate-500'}`}>
              Envie PNG, JPG ou WEBP de cupom ou nota fiscal.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => pdfInputRef.current?.click()}
          className={`p-4 rounded-xl border text-left transition-colors flex items-start gap-3 ${
            mode === 'pdf_ocr' ? 'bg-navy-950 text-white border-navy-950' : 'bg-white text-slate-900 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <FileText className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" />
          <div>
            <p className="text-sm font-bold">3. Upload de PDF (OCR)</p>
            <p className={`text-xs mt-0.5 ${mode === 'pdf_ocr' ? 'text-slate-300' : 'text-slate-500'}`}>
              Importe boletos, DANFE ou faturas em PDF.
            </p>
          </div>
        </button>

        <input
          ref={imageInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFileUpload(f, 'image_ocr');
            e.target.value = '';
          }}
        />
        <input
          ref={pdfInputRef}
          type="file"
          accept="application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFileUpload(f, 'pdf_ocr');
            e.target.value = '';
          }}
        />
      </div>

      {/* Status alerts */}
      {ocrLoading && (
        <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-sm text-blue-800 flex items-center gap-3">
          <Loader2 className="w-4 h-4 animate-spin" />
          Processando leitura OCR inteligente do documento no servidor...
        </div>
      )}
      {ocrError && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <span>{ocrError}</span>
        </div>
      )}
      {ocrSuccess && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{ocrSuccess}</span>
        </div>
      )}
      {saveFeedback && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {saveFeedback}
        </div>
      )}
      {duplicateAlert && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Possível documento duplicado detectado!</p>
              <p>{duplicateAlert}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setDuplicateAlert(null)} className="px-3 py-1.5 bg-white border border-red-200 rounded-lg font-semibold">
              Cancelar
            </button>
            <button
              type="button"
              onClick={(e) => void handleConfirmExpense(e, true)}
              className="px-3 py-1.5 bg-red-700 text-white rounded-lg font-semibold"
            >
              Lançar mesmo assim
            </button>
          </div>
        </div>
      )}

      {/* Review & Confirm Form */}
      <form onSubmit={(e) => void handleConfirmExpense(e, false)} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <ScanLine className="w-4 h-4 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">Conferência e Lançamento da Despesa</h2>
          </div>
          {fileName && (
            <span className="text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" /> {fileName}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className={previewUrl ? 'lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4' : 'lg:col-span-3 grid grid-cols-1 sm:grid-cols-3 gap-4'}>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Fornecedor / Emissor</label>
              <input
                type="text"
                required
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="Razão social ou nome do estabelecimento"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">CNPJ / CPF</label>
              <input
                type="text"
                value={supplierTaxId}
                onChange={(e) => setSupplierTaxId(formatTaxIdInput(e.target.value))}
                placeholder="00.000.000/0001-00"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nº do Documento / NF</label>
              <input
                type="text"
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                placeholder="NF-12345"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Data de Emissão</label>
              <input type="date" required value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Vencimento</label>
              <input type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Valor Total (R$)</label>
              <input
                type="number"
                required
                min={0.01}
                step="0.01"
                value={totalAmount || ''}
                onChange={(e) => setTotalAmount(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-bold tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Categoria Financeira</label>
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                {data.financialCategories.filter((c) => c.kind !== 'income').map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Conta de Pagamento</label>
              <select required value={accountId} onChange={(e) => setAccountId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                {data.bankAccounts.map((a) => <option key={a.id} value={a.id}>{a.accountName}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Forma de Pagamento</label>
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as ErpPaymentMethod)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                {Object.entries(ERP_PAYMENT_METHOD_LABELS).filter(([k]) => k !== 'split').map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo & Situação</label>
              <div className="flex gap-2">
                <select value={expenseKind} onChange={(e) => setExpenseKind(e.target.value as 'fixed' | 'variable')} className="flex-1 px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white">
                  <option value="fixed">Fixa</option>
                  <option value="variable">Variável</option>
                </select>
                <select value={status} onChange={(e) => setStatus(e.target.value as 'paid' | 'pending')} className="flex-1 px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white">
                  <option value="pending">A pagar</option>
                  <option value="paid">Pago</option>
                </select>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Observações</label>
              <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
            </div>
          </div>

          {previewUrl && (
            <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 flex flex-col gap-2">
              <p className="text-xs font-semibold text-slate-700">Documento Original Anexado</p>
              {fileMime?.startsWith('image/') ? (
                <img src={previewUrl} alt="Comprovante enviado" className="w-full max-h-64 object-contain rounded border border-slate-200 bg-white" />
              ) : (
                <div className="h-40 flex flex-col items-center justify-center bg-white border border-dashed border-slate-300 rounded text-xs text-slate-600 gap-2">
                  <FileText className="w-8 h-8 text-amber-600" />
                  <span className="truncate max-w-full px-2">{fileName}</span>
                </div>
              )}
              <button
                type="button"
                onClick={() => triggerDataUrlDownload(previewUrl, fileName || 'comprovante')}
                className="text-xs font-semibold text-blue-700 hover:underline flex items-center gap-1 justify-center"
              >
                <Download className="w-3.5 h-3.5" /> Baixar arquivo original
              </button>
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2 bg-slate-50 text-xs font-semibold text-slate-700 border-b border-slate-200">
              Itens Identificados no Documento ({items.length})
            </div>
            <table className="w-full text-left text-xs">
              <tbody className="divide-y divide-slate-100">
                {items.map((it, idx) => (
                  <tr key={idx}>
                    <td className="py-2 px-4 text-slate-800">{it.description}</td>
                    <td className="py-2 px-4 text-right tabular-nums">{it.quantity}x</td>
                    <td className="py-2 px-4 text-right tabular-nums">{formatBRL(it.unitPrice)}</td>
                    <td className="py-2 px-4 text-right font-semibold tabular-nums">{formatBRL(it.totalPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
          <button type="button" onClick={resetForm} className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg">Limpar</button>
          <button type="submit" className="px-5 py-2 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800">
            Confirmar e Registrar Despesa
          </button>
        </div>
      </form>

      {/* Launched Expenses Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">Despesas Registradas ({data.expenses.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Emissão / Venc.</th>
                <th className="py-3 px-4">Fornecedor & Documento</th>
                <th className="py-3 px-4">Origem</th>
                <th className="py-3 px-4">Categoria</th>
                <th className="py-3 px-4 text-right">Valor</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Anexo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {data.expenses.map((exp) => (
                <tr key={exp.id}>
                  <td className="py-3 px-4 text-xs tabular-nums">
                    <p>{formatDateBR(exp.issueDate)}</p>
                    <p className="text-slate-500">Venc: {formatDateBR(exp.dueDate)}</p>
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900">{exp.supplierName}</p>
                    <p className="text-xs text-slate-500 font-mono">
                      {exp.documentNumber || 'Sem nº'} {exp.supplierTaxId ? `· ${exp.supplierTaxId}` : ''}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    {exp.entryMode === 'manual' ? 'Manual' : exp.entryMode === 'image_ocr' ? 'OCR Imagem' : 'OCR PDF'}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">{exp.categoryName}</td>
                  <td className="py-3 px-4 text-right font-semibold tabular-nums text-slate-900">{formatBRL(exp.totalAmount)}</td>
                  <td className="py-3 px-4 text-xs font-semibold">
                    <span className={exp.status === 'paid' ? 'text-emerald-700' : 'text-amber-700'}>
                      {exp.status === 'paid' ? 'Pago' : 'Pendente'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    {exp.fileId ? (
                      <button
                        type="button"
                        onClick={() => void handleDownloadAttachment(exp.fileId, exp.fileName)}
                        className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" /> Baixar
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
