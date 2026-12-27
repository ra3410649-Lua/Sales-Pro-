import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import { DOCUMENT_CATEGORY_LABELS, type DocumentCategory, type DocumentRecord } from '../types/erp';
import {
  computeSha256Hex,
  getFileFromStore,
  isSafePreviewUrl,
  readFileAsDataUrl,
  saveFileToStore,
  triggerDataUrlDownload,
} from '../lib/fileStore';
import { formatDateBR } from '../utils/salesEngine';

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DocumentsView: React.FC = () => {
  const { data, activeCompanyId, saveDocumentRecord, deleteDocumentRecord } = useSalesPro();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  const [uploadModal, setUploadModal] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('invoice');
  const [docDate, setDocDate] = useState(new Date().toISOString().slice(0, 10));
  const [supplierName, setSupplierName] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [linkedEntityType, setLinkedEntityType] = useState<DocumentRecord['linkedEntityType'] | ''>('');
  const [linkedEntityLabel, setLinkedEntityLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [previewDoc, setPreviewDoc] = useState<{ record: DocumentRecord; url: string } | null>(null);

  const companyDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sup = supplierFilter.trim().toLowerCase();
    return data.documents
      .filter((d) => d.companyId === activeCompanyId)
      .filter((d) => (categoryFilter === 'all' ? true : d.category === categoryFilter))
      .filter((d) => (!sup ? true : (d.supplierName ?? '').toLowerCase().includes(sup)))
      .filter((d) => (!dateFilter ? true : d.documentDate === dateFilter))
      .filter((d) => {
        if (!q) return true;
        return (
          d.title.toLowerCase().includes(q) ||
          d.fileName.toLowerCase().includes(q) ||
          (d.supplierName ?? '').toLowerCase().includes(q) ||
          (d.linkedEntityLabel ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data.documents, activeCompanyId, categoryFilter, supplierFilter, dateFilter, search]);

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !title.trim()) return;
    setSaving(true);
    try {
      const dataUrl = await readFileAsDataUrl(selectedFile);
      const hash = await computeSha256Hex(selectedFile);
      const storageKey = `doc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

      await saveFileToStore({
        key: storageKey,
        fileName: selectedFile.name,
        mimeType: selectedFile.type || 'application/octet-stream',
        sizeBytes: selectedFile.size,
        dataUrl,
      });

      await saveDocumentRecord({
        title: title.trim(),
        category,
        fileName: selectedFile.name,
        mimeType: selectedFile.type || 'application/octet-stream',
        sizeBytes: selectedFile.size,
        fileHash: hash,
        storageKey,
        storageProvider: 'local_indexeddb',
        supplierName: supplierName.trim() || undefined,
        customerName: customerName.trim() || undefined,
        linkedEntityType: linkedEntityType || undefined,
        linkedEntityLabel: linkedEntityLabel.trim() || undefined,
        documentDate: docDate,
        notes: notes.trim() || undefined,
      });

      setUploadModal(false);
      setTitle('');
      setSupplierName('');
      setCustomerName('');
      setLinkedEntityType('');
      setLinkedEntityLabel('');
      setNotes('');
      setSelectedFile(null);
      setFeedback('Documento armazenado com sucesso na Central de Documentos.');
    } finally {
      setSaving(false);
    }
  };

  const handlePreview = async (record: DocumentRecord) => {
    const blob = await getFileFromStore(record.storageKey);
    if (!blob || !isSafePreviewUrl(blob.dataUrl)) {
      setFeedback('Pré-visualização disponível apenas para PDFs e imagens armazenados localmente neste navegador.');
      return;
    }
    setPreviewDoc({ record, url: blob.dataUrl });
  };

  const handleDownload = async (record: DocumentRecord) => {
    const blob = await getFileFromStore(record.storageKey);
    if (!blob) {
      setFeedback('Arquivo físico não encontrado no armazenamento local deste navegador (pode ser um registro demonstrativo).');
      return;
    }
    triggerDataUrlDownload(blob.dataUrl, record.fileName || blob.fileName);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Central de Documentos</h1>
          <p className="text-sm text-slate-500">
            Arquivo digital organizado por empresa para notas fiscais, recibos, comprovantes, orçamentos e documentos financeiros (PDFs e imagens salvos localmente em IndexedDB).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setUploadModal(true)}
          className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Enviar Documento
        </button>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar título, arquivo ou vínculo..."
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg">
          <option value="all">Todas as Categorias</option>
          {Object.entries(DOCUMENT_CATEGORY_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <input
          value={supplierFilter}
          onChange={(e) => setSupplierFilter(e.target.value)}
          placeholder="Filtrar por fornecedor..."
          className="px-3 py-2 border border-slate-200 rounded-lg"
        />
        <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
      </div>

      {/* Document Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {companyDocs.map((doc) => {
          const isImage = doc.mimeType.startsWith('image/');
          return (
            <div key={doc.id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                  {isImage ? <ImageIcon className="w-5 h-5 text-emerald-600" /> : <FileText className="w-5 h-5 text-blue-600" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900 truncate">{doc.title}</p>
                  <p className="text-[11px] text-slate-500 truncate">{doc.fileName}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                      {DOCUMENT_CATEGORY_LABELS[doc.category]}
                    </span>
                    <span className="text-[10px] text-slate-400">{formatFileSize(doc.sizeBytes)}</span>
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-slate-600 space-y-0.5 border-t border-slate-100 pt-2">
                <p>Data: <span className="font-medium">{formatDateBR(doc.documentDate)}</span></p>
                {doc.supplierName && <p>Fornecedor: <span className="font-medium">{doc.supplierName}</span></p>}
                {doc.linkedEntityLabel && <p>Vínculo: <span className="font-medium text-blue-700">{doc.linkedEntityLabel}</span></p>}
              </div>

              <div className="flex items-center justify-end gap-1.5 mt-auto pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => void handlePreview(doc)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" /> Visualizar
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownload(doc)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> Baixar
                </button>
                <button
                  type="button"
                  onClick={() => void deleteDocumentRecord(doc.id)}
                  className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                  title="Excluir documento"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
        {companyDocs.length === 0 && (
          <div className="col-span-full bg-white border border-dashed border-slate-300 rounded-xl py-12 text-center text-slate-400">
            <FolderOpen className="w-8 h-8 mx-auto mb-2 opacity-60" />
            <p className="text-sm font-medium">Nenhum documento encontrado com os filtros atuais.</p>
          </div>
        )}
      </div>

      {/* Upload Modal */}
      {uploadModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleUploadSubmit(e)} className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Enviar Novo Documento</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Arquivo (PDF ou Imagem) *</label>
                <input
                  ref={fileInputRef}
                  type="file"
                  required
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setSelectedFile(f);
                    if (f && !title) setTitle(f.name.replace(/\.[^/.]+$/, ''));
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Título *</label>
                <input required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Categoria</label>
                  <select value={category} onChange={(e) => setCategory(e.target.value as DocumentCategory)} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                    {Object.entries(DOCUMENT_CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Data do Documento</label>
                  <input type="date" required value={docDate} onChange={(e) => setDocDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Fornecedor</label>
                  <input value={supplierName} onChange={(e) => setSupplierName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Cliente</label>
                  <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Vincular a</label>
                  <select
                    value={linkedEntityType}
                    onChange={(e) => setLinkedEntityType(e.target.value as DocumentRecord['linkedEntityType'] | '')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  >
                    <option value="">Sem vínculo</option>
                    <option value="sale">Venda</option>
                    <option value="purchase">Compra</option>
                    <option value="expense">Despesa</option>
                    <option value="return">Devolução</option>
                    <option value="customer">Cliente</option>
                    <option value="product">Produto</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Referência / Nº</label>
                  <input value={linkedEntityLabel} onChange={(e) => setLinkedEntityLabel(e.target.value)} placeholder="Ex: NF 4520" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Observações</label>
                <input value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setUploadModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">
                Cancelar
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold disabled:bg-slate-300">
                {saving ? 'Salvando...' : 'Armazenar Documento'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-900">{previewDoc.record.title}</p>
                <p className="text-[11px] text-slate-500">{previewDoc.record.fileName}</p>
              </div>
              <button type="button" onClick={() => setPreviewDoc(null)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex-1 overflow-auto bg-slate-100 flex items-center justify-center">
              {previewDoc.record.mimeType.startsWith('image/') ? (
                <img src={previewDoc.url} alt={previewDoc.record.title} className="max-h-[70vh] rounded-lg shadow" />
              ) : (
                <iframe src={previewDoc.url} title={previewDoc.record.title} className="w-full h-[70vh] bg-white rounded-lg" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
