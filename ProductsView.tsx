import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowDownRight,
  ArrowUpRight,
  Copy,
  History,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  List,
  Package,
  Plus,
  Power,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import type { Product, ProductSupplierOption } from '../types/salespro';
import { getFileFromStore, isSafePreviewUrl, readFileAsDataUrl, saveFileToStore } from '../lib/fileStore';
import { formatBRL, formatDateTimeBR, formatPercent } from '../utils/salesEngine';
import { calculateProductFinancials } from '../utils/erpEngine';

const MOVEMENT_TYPE_LABELS: Record<string, string> = {
  in_purchase: 'Entrada (Compra)',
  out_sale: 'Saída (Venda)',
  out_pos: 'Saída (PDV)',
  in_return: 'Entrada (Devolução)',
  manual_adjustment: 'Ajuste Manual',
};

const UNIT_OPTIONS = ['UN', 'CX', 'KG', 'L', 'M', 'PCT', 'SERV'];

const ProductThumbnail: React.FC<{ product: Product; className?: string }> = ({ product, className = 'w-10 h-10' }) => {
  const [src, setSrc] = useState<string | null>(product.mainImageUrl ?? null);

  useEffect(() => {
    let active = true;
    if (product.mainImageUrl && isSafePreviewUrl(product.mainImageUrl)) {
      setSrc(product.mainImageUrl);
      return;
    }
    if (product.mainImageId) {
      void getFileFromStore(product.mainImageId).then((blob) => {
        if (active && blob && isSafePreviewUrl(blob.dataUrl)) {
          setSrc(blob.dataUrl);
        }
      });
    } else {
      setSrc(null);
    }
    return () => {
      active = false;
    };
  }, [product.mainImageId, product.mainImageUrl]);

  if (src) {
    return <img src={src} alt={product.name} className={`${className} rounded-lg object-cover border border-slate-200 shrink-0`} />;
  }
  return (
    <div className={`${className} rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 text-slate-400`}>
      <Package className="w-4 h-4" />
    </div>
  );
};

export const ProductsView: React.FC = () => {
  const {
    data,
    activeCompanyId,
    currentRolePermission,
    saveProduct,
    checkProductDeletionLinks,
    deleteProductSafely,
    archiveProduct,
    restoreArchivedProduct,
    toggleProductActive,
    duplicateProduct,
  } = useSalesPro();

  const [tab, setTab] = useState<'catalog' | 'movements'>('catalog');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | 'archived' | 'all'>('active');

  const [modalOpen, setModalOpen] = useState(false);
  const [historyModal, setHistoryModal] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);
  const [archiveReason, setArchiveReason] = useState('Produto fora de linha');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Form fields
  const [editId, setEditId] = useState<string | undefined>();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [category, setCategory] = useState('Geral');
  const [subcategory, setSubcategory] = useState('');
  const [brand, setBrand] = useState('');
  const [unitOfMeasure, setUnitOfMeasure] = useState('UN');
  const [primarySupplierId, setPrimarySupplierId] = useState('');
  const [suppliersList, setSuppliersList] = useState<ProductSupplierOption[]>([]);
  const [purchasePrice, setPurchasePrice] = useState(0);
  const [additionalCosts, setAdditionalCosts] = useState(0);
  const [unitPrice, setUnitPrice] = useState(0);
  const [stockQty, setStockQty] = useState(0);
  const [minStockQty, setMinStockQty] = useState(5);
  const [commissionPercent, setCommissionPercent] = useState(3);
  const [active, setActive] = useState(true);
  const [mainImageId, setMainImageId] = useState<string | undefined>();
  const [mainImagePreview, setMainImagePreview] = useState<string | null>(null);
  const [galleryImageIds, setGalleryImageIds] = useState<string[]>([]);
  const [historyReason, setHistoryReason] = useState('Atualização cadastral');

  const mainPhotoRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const companySuppliers = useMemo(
    () => data.suppliers.filter((s) => s.companyId === activeCompanyId),
    [data.suppliers, activeCompanyId],
  );

  const products = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.products
      .filter((p) => !p.companyId || p.companyId === activeCompanyId)
      .filter((p) => {
        if (statusFilter === 'archived') return Boolean(p.archived);
        if (statusFilter === 'inactive') return !p.archived && !p.active;
        if (statusFilter === 'active') return !p.archived && p.active;
        return true;
      })
      .filter((p) => {
        if (lowStockOnly && (p.stockQty ?? 0) > (p.minStockQty ?? 5)) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode ?? '').toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.brand ?? '').toLowerCase().includes(q)
        );
      });
  }, [data.products, activeCompanyId, search, lowStockOnly, statusFilter]);

  const movements = useMemo(
    () =>
      data.stockMovements
        .filter((m) => m.companyId === activeCompanyId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.stockMovements, activeCompanyId],
  );

  const financials = calculateProductFinancials(purchasePrice, additionalCosts, unitPrice);

  const lowStockCount = useMemo(
    () =>
      data.products.filter(
        (p) => (!p.companyId || p.companyId === activeCompanyId) && (p.stockQty ?? 0) <= (p.minStockQty ?? 5),
      ).length,
    [data.products, activeCompanyId],
  );

  const openModal = (existing?: Product) => {
    setEditId(existing?.id);
    setName(existing?.name ?? '');
    setDescription(existing?.description ?? '');
    setSku(existing?.sku ?? '');
    setBarcode(existing?.barcode ?? '');
    setCategory(existing?.category ?? 'Geral');
    setSubcategory(existing?.subcategory ?? '');
    setBrand(existing?.brand ?? '');
    setUnitOfMeasure(existing?.unitOfMeasure ?? 'UN');
    setPrimarySupplierId(existing?.primarySupplierId ?? companySuppliers[0]?.id ?? '');
    setSuppliersList(existing?.suppliers ?? []);
    setPurchasePrice(existing?.purchasePrice ?? 0);
    setAdditionalCosts(existing?.additionalCosts ?? 0);
    setUnitPrice(existing?.unitPrice ?? 0);
    setStockQty(existing?.stockQty ?? 0);
    setMinStockQty(existing?.minStockQty ?? 5);
    setCommissionPercent(existing?.commissionPercent ?? 3);
    setActive(existing?.active ?? true);
    setMainImageId(existing?.mainImageId);
    setGalleryImageIds(existing?.galleryImageIds ?? []);
    setHistoryReason(existing ? 'Ajuste manual de preço/custo' : 'Cadastro inicial');

    if (existing?.mainImageUrl && isSafePreviewUrl(existing.mainImageUrl)) {
      setMainImagePreview(existing.mainImageUrl);
    } else if (existing?.mainImageId) {
      void getFileFromStore(existing.mainImageId).then((blob) => {
        setMainImagePreview(blob && isSafePreviewUrl(blob.dataUrl) ? blob.dataUrl : null);
      });
    } else {
      setMainImagePreview(null);
    }
    setModalOpen(true);
  };

  const handleMainPhotoUpload = async (file: File) => {
    const dataUrl = await readFileAsDataUrl(file);
    const key = `prod_img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    await saveFileToStore({
      key,
      fileName: file.name,
      mimeType: file.type || 'image/jpeg',
      sizeBytes: file.size,
      dataUrl,
    });
    setMainImageId(key);
    setMainImagePreview(dataUrl);
  };

  const handleGalleryUpload = async (files: FileList) => {
    const added: string[] = [];
    for (const file of Array.from(files)) {
      const dataUrl = await readFileAsDataUrl(file);
      const key = `prod_gal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      await saveFileToStore({
        key,
        fileName: file.name,
        mimeType: file.type || 'image/jpeg',
        sizeBytes: file.size,
        dataUrl,
      });
      added.push(key);
    }
    setGalleryImageIds((prev) => [...prev, ...added]);
  };

  const addSupplierOption = () => {
    const sup = companySuppliers[0];
    if (!sup) return;
    setSuppliersList((prev) => [
      ...prev,
      {
        supplierId: sup.id,
        supplierName: sup.name,
        purchasePrice,
        leadTimeDays: 7,
        lastUpdatedAt: new Date().toISOString(),
      },
    ]);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !sku.trim()) return;
    const primarySup = companySuppliers.find((s) => s.id === primarySupplierId);
    const existing = editId ? data.products.find((p) => p.id === editId) : undefined;

    await saveProduct(
      {
        id: editId,
        companyId: activeCompanyId,
        name: name.trim(),
        description: description.trim() || undefined,
        mainImageId,
        galleryImageIds,
        sku: sku.trim().toUpperCase(),
        barcode: barcode.trim() || undefined,
        category: category.trim() || 'Geral',
        subcategory: subcategory.trim() || undefined,
        brand: brand.trim() || undefined,
        unitOfMeasure,
        primarySupplierId: primarySup?.id,
        primarySupplierName: primarySup?.name,
        suppliers: suppliersList,
        purchasePrice,
        additionalCosts,
        totalCost: financials.totalCost,
        unitPrice,
        grossProfitUnit: financials.grossProfitUnit,
        grossMarginPercent: financials.grossMarginPercent,
        stockQty,
        minStockQty,
        costHistory: existing?.costHistory ?? [],
        commissionPercent,
        active,
      },
      historyReason.trim() || 'Atualização cadastral',
    );

    setModalOpen(false);
    setFeedback(editId ? `Produto "${name}" atualizado com sucesso.` : `Produto "${name}" cadastrado com sucesso.`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Produtos & Estoque (ERP)</h1>
          <p className="text-sm text-slate-500">
            Cadastro completo com fotos, código de barras, múltiplos fornecedores, custo total, margem bruta e histórico de alterações.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setTab('catalog')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 ${
                tab === 'catalog' ? 'bg-navy-950 text-white' : 'text-slate-600'
              }`}
            >
              <Package className="w-3.5 h-3.5" /> Catálogo ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('movements')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 ${
                tab === 'movements' ? 'bg-navy-950 text-white' : 'text-slate-600'
              }`}
            >
              <Layers className="w-3.5 h-3.5" /> Movimentações ({movements.length})
            </button>
          </div>
          {currentRolePermission.canManageProducts && (
            <button
              type="button"
              onClick={() => openModal()}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Novo Produto
            </button>
          )}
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

      {tab === 'catalog' ? (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nome, SKU, código de barras ou marca..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="button"
                onClick={() => setLowStockOnly((v) => !v)}
                className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${
                  lowStockOnly
                    ? 'bg-amber-50 border-amber-300 text-amber-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" /> Estoque Baixo ({lowStockCount})
              </button>
              <select
                aria-label="Filtrar status dos produtos"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'active' | 'inactive' | 'archived' | 'all')}
                className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
              >
                <option value="active">Ativos</option>
                <option value="inactive">Inativos</option>
                <option value="archived">Arquivados</option>
                <option value="all">Todos os status</option>
              </select>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 p-1">
              <button
                type="button"
                aria-label="Visualização em tabela"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded ${viewMode === 'table' ? 'bg-slate-100 text-slate-900' : 'text-slate-400'}`}
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Visualização em grade"
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded ${viewMode === 'grid' ? 'bg-slate-100 text-slate-900' : 'text-slate-400'}`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>
          </div>

          {viewMode === 'table' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[11px] text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left py-2.5 pr-3 font-semibold">Produto</th>
                    <th className="text-left py-2.5 px-2 font-semibold">SKU / Barras</th>
                    <th className="text-left py-2.5 px-2 font-semibold">Categoria</th>
                    <th className="text-right py-2.5 px-2 font-semibold">Custo Total</th>
                    <th className="text-right py-2.5 px-2 font-semibold">Preço Venda</th>
                    <th className="text-right py-2.5 px-2 font-semibold">Margem</th>
                    <th className="text-center py-2.5 px-2 font-semibold">Estoque</th>
                    <th className="text-right py-2.5 pl-2 font-semibold">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {products.map((p) => {
                    const fin = calculateProductFinancials(p.purchasePrice ?? 0, p.additionalCosts ?? 0, p.unitPrice);
                    const stock = p.stockQty ?? 0;
                    const min = p.minStockQty ?? 5;
                    const isLow = stock <= min;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-2.5">
                            <ProductThumbnail product={p} />
                            <div>
                              <div className="flex items-center gap-1.5">
                                <p className="font-semibold text-slate-900">{p.name}</p>
                                {p.archived && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                                    Arquivado
                                  </span>
                                )}
                                {!p.archived && !p.active && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                    Inativo
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500">{p.brand || p.primarySupplierName || 'Sem marca'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 font-mono text-[11px] text-slate-600">
                          <p>{p.sku}</p>
                          {p.barcode && <p className="text-slate-400">{p.barcode}</p>}
                        </td>
                        <td className="py-2.5 px-2 text-slate-600">
                          <p>{p.category}</p>
                          {p.subcategory && <p className="text-[10px] text-slate-400">{p.subcategory}</p>}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">{formatBRL(fin.totalCost)}</td>
                        <td className="py-2.5 px-2 text-right font-mono font-bold tabular-nums text-slate-900">{formatBRL(p.unitPrice)}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          <span className={fin.grossMarginPercent >= 30 ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>
                            {formatPercent(fin.grossMarginPercent)}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full font-mono text-[11px] font-bold ${
                              isLow ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {stock} {p.unitOfMeasure || 'UN'}
                          </span>
                        </td>
                        <td className="py-2.5 pl-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setHistoryModal(p)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                              title="Histórico de custo e preço"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                            {currentRolePermission.canManageProducts && (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const copy = await duplicateProduct(p.id);
                                    if (copy) setFeedback(`Produto "${p.name}" duplicado com sucesso (estoque zerado).`);
                                  }}
                                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                                  title="Duplicar produto"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                                {!p.archived && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await toggleProductActive(p.id);
                                      setFeedback(`Produto "${p.name}" ${p.active ? 'desativado' : 'reativado'}.`);
                                    }}
                                    className={`p-1.5 rounded-lg border ${
                                      p.active
                                        ? 'border-slate-200 text-amber-700 hover:bg-amber-50'
                                        : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                    }`}
                                    title={p.active ? 'Desativar produto' : 'Reativar produto'}
                                  >
                                    <Power className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {p.archived ? (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await restoreArchivedProduct(p.id);
                                      setFeedback(`Produto "${p.name}" restaurado ao catálogo.`);
                                    }}
                                    className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                                    title="Restaurar produto arquivado"
                                  >
                                    <ArchiveRestore className="w-3.5 h-3.5" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setArchiveReason('Produto fora de linha');
                                      setArchiveTarget(p);
                                    }}
                                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                                    title="Arquivar produto"
                                  >
                                    <Archive className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(p)}
                                  className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                                  title="Excluir produto (verificação segura)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openModal(p)}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 text-blue-700 font-semibold hover:bg-blue-50"
                                >
                                  Editar
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {products.map((p) => {
                const fin = calculateProductFinancials(p.purchasePrice ?? 0, p.additionalCosts ?? 0, p.unitPrice);
                const stock = p.stockQty ?? 0;
                const isLow = stock <= (p.minStockQty ?? 5);
                return (
                  <div key={p.id} className="border border-slate-200 rounded-xl p-4 space-y-3 hover:border-blue-300 transition-colors">
                    <div className="flex items-start gap-3">
                      <ProductThumbnail product={p} className="w-14 h-14" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-900 truncate">{p.name}</p>
                        <p className="text-[11px] font-mono text-slate-500">{p.sku}</p>
                        <span className={`inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${isLow ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'}`}>
                          Estoque: {stock} {p.unitOfMeasure || 'UN'}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-lg p-2 text-[11px]">
                      <div>
                        <p className="text-slate-400">Custo</p>
                        <p className="font-mono font-semibold text-slate-800 tabular-nums">{formatBRL(fin.totalCost)}</p>
                      </div>
                      <div>
                        <p className="text-slate-400">Venda</p>
                        <p className="font-mono font-bold text-slate-900 tabular-nums">{formatBRL(p.unitPrice)}</p>
                      </div>
                      <div>
                        <p className="text-slate-400">Margem</p>
                        <p className="font-mono font-bold text-emerald-700 tabular-nums">{formatPercent(fin.grossMarginPercent)}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <button type="button" onClick={() => setHistoryModal(p)} className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] text-slate-600">
                        Histórico
                      </button>
                      {currentRolePermission.canManageProducts && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              const copy = await duplicateProduct(p.id);
                              if (copy) setFeedback(`Produto "${p.name}" duplicado.`);
                            }}
                            className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] text-slate-600 hover:bg-slate-50"
                          >
                            Duplicar
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            className="px-2 py-1 rounded-lg border border-red-200 text-[11px] text-red-600 hover:bg-red-50"
                          >
                            Excluir
                          </button>
                          <button type="button" onClick={() => openModal(p)} className="px-2.5 py-1 rounded-lg bg-navy-950 text-white text-[11px] font-semibold">
                            Editar
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Stock Movements Tab */
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Movimentações de Estoque</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="text-left py-2.5 pr-3 font-semibold">Data</th>
                  <th className="text-left py-2.5 px-2 font-semibold">Produto</th>
                  <th className="text-left py-2.5 px-2 font-semibold">Tipo</th>
                  <th className="text-right py-2.5 px-2 font-semibold">Qtd</th>
                  <th className="text-center py-2.5 px-2 font-semibold">Saldo (Ant → Novo)</th>
                  <th className="text-left py-2.5 px-2 font-semibold">Motivo</th>
                  <th className="text-left py-2.5 pl-2 font-semibold">Responsável</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 text-slate-500">{formatDateTimeBR(m.createdAt)}</td>
                    <td className="py-2.5 px-2 font-semibold text-slate-900">{m.productName}</td>
                    <td className="py-2.5 px-2">{MOVEMENT_TYPE_LABELS[m.type] ?? m.type}</td>
                    <td className="py-2.5 px-2 text-right font-mono font-bold tabular-nums">
                      <span className={`inline-flex items-center gap-0.5 ${m.quantity >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                        {m.quantity >= 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                        {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-slate-600">
                      {m.previousStock} → <strong className="text-slate-900">{m.newStock}</strong>
                    </td>
                    <td className="py-2.5 px-2 text-slate-600">{m.reason}</td>
                    <td className="py-2.5 pl-2 text-slate-500">{m.createdBy}</td>
                  </tr>
                ))}
                {movements.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      Nenhuma movimentação de estoque registrada ainda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Product Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={(e) => void handleSave(e)} className="bg-white rounded-2xl max-w-3xl w-full p-6 space-y-5 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">{editId ? 'Editar Produto (ERP)' : 'Novo Produto (ERP)'}</h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            {/* Photos + Main Info */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 text-xs">
              <div className="md:col-span-3 space-y-2">
                <div
                  onClick={() => mainPhotoRef.current?.click()}
                  className="aspect-square rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center cursor-pointer overflow-hidden hover:border-blue-400"
                >
                  {mainImagePreview ? (
                    <img src={mainImagePreview} alt="Foto principal" className="w-full h-full object-cover" />
                  ) : (
                    <>
                      <ImageIcon className="w-6 h-6 text-slate-400 mb-1" />
                      <span className="text-[11px] text-slate-500 text-center px-2">Foto principal</span>
                    </>
                  )}
                </div>
                <input
                  ref={mainPhotoRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleMainPhotoUpload(f);
                  }}
                />
                <button
                  type="button"
                  onClick={() => galleryRef.current?.click()}
                  className="w-full py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  + Galeria ({galleryImageIds.length} fotos)
                </button>
                <input
                  ref={galleryRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) void handleGalleryUpload(e.target.files);
                  }}
                />
              </div>

              <div className="md:col-span-9 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="font-semibold text-slate-700 block mb-1">Nome do Produto *</label>
                  <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Unidade</label>
                  <select value={unitOfMeasure} onChange={(e) => setUnitOfMeasure(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">SKU *</label>
                  <input required value={sku} onChange={(e) => setSku(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Código de Barras (EAN)</label>
                  <input value={barcode} onChange={(e) => setBarcode(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Marca</label>
                  <input value={brand} onChange={(e) => setBrand(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Categoria</label>
                  <input value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Subcategoria</label>
                  <input value={subcategory} onChange={(e) => setSubcategory(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Status</label>
                  <select value={active ? 'active' : 'inactive'} onChange={(e) => setActive(e.target.value === 'active')} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                    <option value="active">Ativo</option>
                    <option value="inactive">Inativo</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="font-semibold text-slate-700 block mb-1">Descrição</label>
                  <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
              </div>
            </div>

            {/* Costs & Auto Margin */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
              <p className="font-bold text-slate-900">Formação de Custo, Preço e Margem Bruta</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Preço Compra (R$)</label>
                  <input type="number" min={0} step="0.01" value={purchasePrice} onChange={(e) => setPurchasePrice(Number(e.target.value) || 0)} className="w-full px-2.5 py-2 border border-slate-200 bg-white rounded-lg font-mono tabular-nums" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Custos Extras (R$)</label>
                  <input type="number" min={0} step="0.01" value={additionalCosts} onChange={(e) => setAdditionalCosts(Number(e.target.value) || 0)} className="w-full px-2.5 py-2 border border-slate-200 bg-white rounded-lg font-mono tabular-nums" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Preço Venda (R$)</label>
                  <input type="number" min={0} step="0.01" value={unitPrice} onChange={(e) => setUnitPrice(Number(e.target.value) || 0)} className="w-full px-2.5 py-2 border border-slate-200 bg-white rounded-lg font-mono tabular-nums" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Comissão (%)</label>
                  <input type="number" min={0} max={100} step="0.1" value={commissionPercent} onChange={(e) => setCommissionPercent(Number(e.target.value) || 0)} className="w-full px-2.5 py-2 border border-slate-200 bg-white rounded-lg font-mono tabular-nums" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-200">
                <div>
                  <p className="text-[11px] text-slate-500">Custo Total Calculado</p>
                  <p className="text-sm font-bold font-mono text-slate-900 tabular-nums">{formatBRL(financials.totalCost)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Lucro Bruto Unitário</p>
                  <p className={`text-sm font-bold font-mono tabular-nums ${financials.grossProfitUnit >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                    {formatBRL(financials.grossProfitUnit)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Margem Bruta (%)</p>
                  <p className={`text-sm font-bold font-mono tabular-nums ${financials.grossMarginPercent >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                    {formatPercent(financials.grossMarginPercent)}
                  </p>
                </div>
              </div>
            </div>

            {/* Stock & Suppliers */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Estoque Atual</label>
                <input type="number" min={0} value={stockQty} onChange={(e) => setStockQty(Number(e.target.value) || 0)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Estoque Mínimo</label>
                <input type="number" min={0} value={minStockQty} onChange={(e) => setMinStockQty(Number(e.target.value) || 0)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Fornecedor Principal</label>
                <select value={primarySupplierId} onChange={(e) => setPrimarySupplierId(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                  <option value="">Nenhum</option>
                  {companySuppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Multi-supplier list */}
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">Múltiplos Fornecedores (Cotações)</span>
                <button type="button" onClick={addSupplierOption} disabled={companySuppliers.length === 0} className="text-blue-600 font-semibold hover:underline disabled:text-slate-400">
                  + Adicionar Fornecedor
                </button>
              </div>
              {suppliersList.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={row.supplierId}
                    onChange={(e) => {
                      const sup = companySuppliers.find((s) => s.id === e.target.value);
                      setSuppliersList((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, supplierId: e.target.value, supplierName: sup?.name ?? item.supplierName } : item,
                        ),
                      );
                    }}
                    className="col-span-6 px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  >
                    {companySuppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={row.purchasePrice}
                    onChange={(e) =>
                      setSuppliersList((prev) => prev.map((item, i) => (i === idx ? { ...item, purchasePrice: Number(e.target.value) || 0 } : item)))
                    }
                    className="col-span-3 px-2 py-1.5 border border-slate-200 rounded-lg font-mono text-right"
                  />
                  <input
                    type="number"
                    min={0}
                    value={row.leadTimeDays ?? 0}
                    onChange={(e) =>
                      setSuppliersList((prev) => prev.map((item, i) => (i === idx ? { ...item, leadTimeDays: Number(e.target.value) || 0 } : item)))
                    }
                    placeholder="Dias"
                    className="col-span-2 px-2 py-1.5 border border-slate-200 rounded-lg font-mono text-center"
                  />
                  <button
                    type="button"
                    onClick={() => setSuppliersList((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 text-slate-400 hover:text-red-600 flex justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="text-xs">
              <label className="font-semibold text-slate-700 block mb-1">Motivo registrado no histórico de custo/preço</label>
              <input value={historyReason} onChange={(e) => setHistoryReason(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">
                Cancelar
              </button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold">
                Salvar Produto
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cost & Price History Modal */}
      {historyModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Histórico de Custo e Preço</h3>
                <p className="text-xs text-slate-500">{historyModal.name} ({historyModal.sku})</p>
              </div>
              <button type="button" onClick={() => setHistoryModal(null)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto space-y-2">
              {(historyModal.costHistory ?? []).slice().reverse().map((h, i) => (
                <div key={i} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">{h.reason}</p>
                    <p className="text-[11px] text-slate-500">Por {h.by} · {formatDateTimeBR(h.at)}</p>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <p>Custo: <strong>{formatBRL(h.totalCost)}</strong> · Venda: <strong>{formatBRL(h.unitPrice)}</strong></p>
                    <p className="text-[11px] text-emerald-700">Margem: {formatPercent(h.grossMarginPercent)}</p>
                  </div>
                </div>
              ))}
              {(!historyModal.costHistory || historyModal.costHistory.length === 0) && (
                <p className="py-8 text-center text-xs text-slate-400">Nenhuma alteração registrada ainda.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Safe Delete Modal */}
      {deleteTarget && (() => {
        const links = checkProductDeletionLinks(deleteTarget.id);
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
              <div className="flex items-start justify-between border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Exclusão Segura de Produto</h3>
                  <p className="text-xs text-slate-500">{deleteTarget.name} ({deleteTarget.sku})</p>
                </div>
                <button type="button" onClick={() => setDeleteTarget(null)}>
                  <X className="w-4 h-4 text-slate-500" />
                </button>
              </div>
              {links.canHardDelete ? (
                <div className="space-y-3 text-xs text-slate-700">
                  <p>Nenhum vínculo encontrado em vendas, PDV, compras ou estoque. Este produto pode ser excluído definitivamente.</p>
                  <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 py-2 font-semibold text-slate-600">
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await deleteProductSafely(deleteTarget.id);
                        setDeleteTarget(null);
                        setFeedback(res.ok ? `Produto "${deleteTarget.name}" excluído definitivamente.` : (res.error ?? 'Exclusão bloqueada.'));
                      }}
                      className="px-4 py-2 rounded-lg bg-red-600 text-white font-bold hover:bg-red-700"
                    >
                      Confirmar Exclusão
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-2">
                    <p className="font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" /> Exclusão definitiva bloqueada
                    </p>
                    <p>{links.reason}</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[11px]">
                      <div className="bg-white/80 rounded p-1.5 text-center">Vendas: <strong>{links.salesCount}</strong></div>
                      <div className="bg-white/80 rounded p-1.5 text-center">PDV: <strong>{links.posSalesCount}</strong></div>
                      <div className="bg-white/80 rounded p-1.5 text-center">Compras: <strong>{links.purchaseOrdersCount}</strong></div>
                      <div className="bg-white/80 rounded p-1.5 text-center">Estoque: <strong>{links.stockMovementsCount}</strong></div>
                    </div>
                  </div>
                  <p className="text-slate-600">
                    Para preservar a integridade histórica e contábil, arquive o produto. Ele sairá da listagem ativa mas manterá todos os vínculos.
                  </p>
                  <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 py-2 font-semibold text-slate-600">
                      Fechar
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await archiveProduct(deleteTarget.id, 'Arquivado pela verificação de exclusão segura');
                        setFeedback(`Produto "${deleteTarget.name}" arquivado com histórico preservado.`);
                        setDeleteTarget(null);
                      }}
                      className="px-4 py-2 rounded-lg bg-navy-950 text-white font-bold flex items-center gap-1.5"
                    >
                      <Archive className="w-3.5 h-3.5" /> Arquivar Produto
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Archive Product Modal */}
      {archiveTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Arquivar Produto</h3>
              <button type="button" onClick={() => setArchiveTarget(null)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <p className="text-slate-600">
                Arquivar <strong>{archiveTarget.name}</strong> preserva todo o histórico de vendas, custos e estoque.
              </p>
              <label className="font-semibold text-slate-700 block">Motivo do arquivamento</label>
              <input
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setArchiveTarget(null)} className="px-4 py-2 text-xs font-semibold text-slate-600">
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await archiveProduct(archiveTarget.id, archiveReason);
                  setFeedback(`Produto "${archiveTarget.name}" arquivado.`);
                  setArchiveTarget(null);
                }}
                className="px-4 py-2 rounded-lg bg-navy-950 text-white text-xs font-bold"
              >
                Confirmar Arquivamento
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
