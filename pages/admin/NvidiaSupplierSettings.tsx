import React, { useState, useEffect, useMemo } from 'react';
import {
  Save,
  Plus,
  Trash2,
  MoveUp,
  MoveDown,
  ExternalLink,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  Search,
  Upload,
  Cpu,
  Layers,
  Package,
  X,
  Loader2,
  Info,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Product, Category, Brand } from '../../types';
import MeadowLoader from '../../components/MeadowLoader';
import {
  NvidiaSupplierConfig,
  getNvidiaSupplierConfig,
  fetchNvidiaSupplierConfig,
  saveNvidiaSupplierConfig,
} from '../../lib/nvidiaSupplierConfig';

const NvidiaSupplierSettingsPage: React.FC = () => {
  const [config, setConfig] = useState<NvidiaSupplierConfig>(() => getNvidiaSupplierConfig());
  const [originalConfig, setOriginalConfig] = useState<NvidiaSupplierConfig>(() =>
    getNvidiaSupplierConfig()
  );
  const [activeTab, setActiveTab] = useState<'banner' | 'features' | 'products'>('banner');
  const [toast, setToast] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);

  // Catalog data
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [searchCatalog, setSearchCatalog] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterBrand, setFilterBrand] = useState('all');

  useEffect(() => {
    fetchNvidiaSupplierConfig().then((latest) => {
      setConfig(latest);
      setOriginalConfig(JSON.parse(JSON.stringify(latest)));
    });
    fetchCatalogData();
  }, []);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchCatalogData = async () => {
    setLoadingProducts(true);
    try {
      const [prodsRes, catsRes, brandsRes] = await Promise.all([
        supabase.from('products').select('*').order('created_at', { ascending: false }),
        supabase.from('categories').select('*'),
        supabase.from('brands').select('*'),
      ]);
      if (prodsRes.data) setAllProducts(prodsRes.data);
      if (catsRes.data) setCategories(catsRes.data);
      if (brandsRes.data) setBrands(brandsRes.data);
    } catch (err: any) {
      showToast('Failed to load products: ' + err.message, 'error');
    } finally {
      setLoadingProducts(false);
    }
  };

  const updateField = <K extends keyof NvidiaSupplierConfig>(
    key: K,
    value: NvidiaSupplierConfig[K]
  ) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
  };

  const updateFeature = (
    idx: number,
    patch: Partial<{ title: string; description: string; imageUrl: string }>
  ) => {
    setConfig((prev) => {
      const nextFeatures = prev.features.map((f, i) => (i === idx ? { ...f, ...patch } : f));
      return { ...prev, features: nextFeatures };
    });
    setIsDirty(true);
  };

  const uploadImage = async (file: File, slotId: string, onSuccess: (url: string) => void) => {
    setUploadingSlot(slotId);
    try {
      const ext = file.name.split('.').pop() || 'png';
      const fileName = `nvidia_supplier_${slotId}_${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from('products')
        .upload(fileName, file);
      if (uploadError) throw uploadError;
      const {
        data: { publicUrl },
      } = supabase.storage.from('products').getPublicUrl(fileName);
      onSuccess(publicUrl);
      showToast('Image uploaded! Click Save Changes to publish.', 'success');
    } catch (err: any) {
      showToast('Upload failed: ' + (err?.message || 'Unknown error'), 'error');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await saveNvidiaSupplierConfig(config);
      setOriginalConfig(JSON.parse(JSON.stringify(config)));
      setIsDirty(false);
      showToast(res.message || 'Nvidia Supplier page saved!', 'success');
    } catch (err: any) {
      showToast('Error saving: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setConfig(JSON.parse(JSON.stringify(originalConfig)));
    setIsDirty(false);
    showToast('Unsaved changes reverted.', 'info');
  };

  const brandMap = useMemo(() => {
    const map = new Map<string, string>();
    brands.forEach((b) => map.set(String(b.id), b.name || ''));
    return map;
  }, [brands]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => map.set(String(c.id), c.name || ''));
    return map;
  }, [categories]);

  // Selected product management (purely manual — any product added by admin)
  const selectedProducts = useMemo(() => {
    const map = new Map<string, Product>();
    allProducts.forEach((p) => map.set(p.id, p));
    return (config.selectedProductIds || [])
      .map((id) => map.get(id))
      .filter((p): p is Product => Boolean(p));
  }, [allProducts, config.selectedProductIds]);

  const availableCatalog = useMemo(() => {
    const selectedSet = new Set(config.selectedProductIds || []);
    const q = searchCatalog.trim().toLowerCase();
    return allProducts.filter((p) => {
      if (selectedSet.has(p.id)) return false;
      const brandName = (brandMap.get(String(p.brand_id || '')) || '').toLowerCase();
      const catName = (categoryMap.get(String(p.category_id || '')) || '').toLowerCase();
      const specsText =
        typeof p.specs === 'object' && p.specs !== null
          ? Object.values(p.specs)
              .filter((v) => typeof v === 'string')
              .join(' ')
              .toLowerCase()
          : '';
      const matchSearch =
        !q ||
        (p.name || '').toLowerCase().includes(q) ||
        brandName.includes(q) ||
        catName.includes(q) ||
        specsText.includes(q);
      const matchCat = filterCategory === 'all' || String(p.category_id) === String(filterCategory);
      const matchBrand = filterBrand === 'all' || String(p.brand_id) === String(filterBrand);
      return matchSearch && matchCat && matchBrand;
    });
  }, [
    allProducts,
    brandMap,
    categoryMap,
    config.selectedProductIds,
    searchCatalog,
    filterCategory,
    filterBrand,
  ]);

  const addProductId = (id: string) => {
    updateField('selectedProductIds', [...(config.selectedProductIds || []), id]);
  };

  const removeProductId = (id: string) => {
    updateField(
      'selectedProductIds',
      (config.selectedProductIds || []).filter((pid) => pid !== id)
    );
  };

  const moveProductId = (idx: number, dir: -1 | 1) => {
    const arr = [...(config.selectedProductIds || [])];
    const target = idx + dir;
    if (target < 0 || target >= arr.length) return;
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    updateField('selectedProductIds', arr);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-20 right-6 z-50 px-5 py-3 rounded-2xl shadow-xl border flex items-center gap-2.5 text-xs font-semibold ${
            toast.type === 'success'
              ? 'bg-emerald-950 text-white border-emerald-800'
              : toast.type === 'error'
              ? 'bg-rose-950 text-white border-rose-800'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle size={15} className="text-rose-400" />
          ) : (
            <CheckCircle2 size={15} className="text-[#76B900]" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-black text-[#76B900] flex items-center justify-center shrink-0">
            <Cpu size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Nvidia Supplier Page
            </h1>
            <p className="text-slate-500 text-xs mt-0.5">
              Manage banners, feature card visuals, and featured NVIDIA products at{' '}
              <code className="text-slate-700 font-semibold">/nvidia-supplier</code>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="/nvidia-supplier"
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <ExternalLink size={14} />
            <span>Open Live Page</span>
          </a>

          {isDirty && (
            <button
              type="button"
              onClick={handleCancel}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Revert
            </button>
          )}

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2 shadow-sm cursor-pointer"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 bg-white p-1.5 rounded-xl border border-slate-200/80 w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('banner')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'banner'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <ImageIcon size={14} />
          <span>Hero & Banner Copy</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('features')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'features'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Layers size={14} />
          <span>Features & Benefits ({config.features.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('products')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'products'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Package size={14} />
          <span>Featured Products ({selectedProducts.length})</span>
        </button>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: HERO & BANNER COPY                                         */}
      {/* ================================================================= */}
      {activeTab === 'banner' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Banner Visuals Card */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200/80 space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">Campaign Banner Visuals</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Desktop wide banner, mobile square banner, and square editorial image.
              </p>
            </div>

            {/* Desktop Wide Banner */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 block">
                Desktop Wide Banner URL
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={config.heroBannerDesktopUrl}
                  onChange={(e) => updateField('heroBannerDesktopUrl', e.target.value)}
                  placeholder="/assets/aistudio/header_rect_ccc9a006.jpeg"
                  className="flex-1 h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:border-slate-900"
                />
                <label className="h-10 px-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                  {uploadingSlot === 'desktop' ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Upload size={14} />
                  )}
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        uploadImage(f, 'desktop', (url) =>
                          updateField('heroBannerDesktopUrl', url)
                        );
                      }
                    }}
                  />
                </label>
              </div>
              {config.heroBannerDesktopUrl && (
                <img
                  src={config.heroBannerDesktopUrl}
                  alt="Desktop Banner Preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-36 object-cover rounded-xl border border-slate-200 mt-2"
                />
              )}
            </div>

            {/* Mobile Square Banner */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 block">
                Mobile Square Banner URL
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={config.heroBannerMobileUrl}
                  onChange={(e) => updateField('heroBannerMobileUrl', e.target.value)}
                  placeholder="/assets/aistudio/header_square_a3397899.jpeg"
                  className="flex-1 h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:border-slate-900"
                />
                <label className="h-10 px-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                  {uploadingSlot === 'mobile' ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Upload size={14} />
                  )}
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        uploadImage(f, 'mobile', (url) => updateField('heroBannerMobileUrl', url));
                      }
                    }}
                  />
                </label>
              </div>
            </div>

            {/* Intro Square Visual */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 block">
                Editorial Intro Square Visual URL
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={config.introImageUrl}
                  onChange={(e) => updateField('introImageUrl', e.target.value)}
                  placeholder="/assets/aistudio/-partner-social-bnr-2048x2048_a9119ec1.jpg"
                  className="flex-1 h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:border-slate-900"
                />
                <label className="h-10 px-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                  {uploadingSlot === 'intro' ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Upload size={14} />
                  )}
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        uploadImage(f, 'intro', (url) => updateField('introImageUrl', url));
                      }
                    }}
                  />
                </label>
              </div>
              {config.introImageUrl && (
                <img
                  src={config.introImageUrl}
                  alt="Intro Visual Preview"
                  referrerPolicy="no-referrer"
                  className="w-32 h-32 object-cover rounded-xl border border-slate-200 mt-2"
                />
              )}
            </div>
          </div>

          {/* Copywriting Card */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200/80 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Headings & Campaign Copy</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Follows the NVIDIA Holiday landing page typography hierarchy.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Hero Heading (H2 36/45)</label>
              <input
                type="text"
                value={config.heroTitle}
                onChange={(e) => updateField('heroTitle', e.target.value)}
                className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:border-slate-900"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Hero Subheading (H4 24/30)</label>
              <input
                type="text"
                value={config.heroSubtitle}
                onChange={(e) => updateField('heroSubtitle', e.target.value)}
                className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:border-slate-900"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Editorial Description</label>
              <textarea
                rows={4}
                value={config.heroDescription}
                onChange={(e) => updateField('heroDescription', e.target.value)}
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:border-slate-900 leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Features Section Heading</label>
                <input
                  type="text"
                  value={config.featuresSectionTitle}
                  onChange={(e) => updateField('featuresSectionTitle', e.target.value)}
                  className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:border-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Black Showcase Heading</label>
                <input
                  type="text"
                  value={config.showcaseTitle}
                  onChange={(e) => updateField('showcaseTitle', e.target.value)}
                  className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:border-slate-900"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">NVIDIA Legal Disclaimer</label>
              <textarea
                rows={3}
                value={config.legalDisclaimer}
                onChange={(e) => updateField('legalDisclaimer', e.target.value)}
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:border-slate-900 leading-relaxed"
              />
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: FEATURES & BENEFITS (6 SQUARE CARDS)                       */}
      {/* ================================================================= */}
      {activeTab === 'features' && (
        <div className="space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-slate-600">
            <Info size={16} className="text-slate-500 shrink-0 mt-0.5" />
            <p>
              Leave an image URL blank to display the built-in placeholder card on the public page.
              Upload or paste the official NVIDIA square graphic whenever ready to replace any
              placeholder.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {config.features.map((feat, idx) => (
              <div
                key={feat.id}
                className="bg-white p-5 rounded-2xl border border-slate-200/80 space-y-3.5 flex flex-col"
              >
                <div className="aspect-square w-full rounded-xl overflow-hidden bg-slate-950 border border-slate-200 flex items-center justify-center relative">
                  {feat.imageUrl ? (
                    <>
                      <img
                        src={feat.imageUrl}
                        alt={feat.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => updateFeature(idx, { imageUrl: '' })}
                        className="absolute top-2 right-2 p-1.5 bg-black/70 hover:bg-rose-600 text-white rounded-lg cursor-pointer"
                        title="Revert to placeholder"
                      >
                        <X size={14} />
                      </button>
                    </>
                  ) : (
                    <div className="text-center p-4 text-slate-400">
                      <ImageIcon size={28} className="mx-auto mb-2 text-[#76B900]" />
                      <p className="text-xs font-semibold text-slate-300">Placeholder Active</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">Card #{idx + 1}</p>
                    </div>
                  )}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={feat.imageUrl}
                    onChange={(e) => updateFeature(idx, { imageUrl: e.target.value })}
                    placeholder="Image URL (blank = placeholder)"
                    className="flex-1 h-9 px-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 outline-none focus:border-slate-900"
                  />
                  <label className="h-9 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0">
                    {uploadingSlot === feat.id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Upload size={13} />
                    )}
                    <span>Upload</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          uploadImage(f, feat.id, (url) => updateFeature(idx, { imageUrl: url }));
                        }
                      }}
                    />
                  </label>
                </div>

                <input
                  type="text"
                  value={feat.title}
                  onChange={(e) => updateFeature(idx, { title: e.target.value })}
                  className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-slate-900"
                />

                <textarea
                  rows={4}
                  value={feat.description}
                  onChange={(e) => updateFeature(idx, { description: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-slate-900 leading-relaxed flex-1"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: FEATURED PRODUCTS FOR BLACK SHOWCASE                       */}
      {/* ================================================================= */}
      {activeTab === 'products' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Selected Products */}
          <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-slate-200/80 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Selected Showcase Products ({selectedProducts.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose any products from the catalog to display on the Nvidia Supplier page and reorder or remove them anytime.
                </p>
              </div>
              {selectedProducts.length > 0 && (
                <button
                  type="button"
                  onClick={() => updateField('selectedProductIds', [])}
                  className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer shrink-0"
                >
                  Clear All
                </button>
              )}
            </div>

            {selectedProducts.length === 0 ? (
              <div className="py-12 px-4 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70">
                <Package size={30} className="mx-auto text-slate-300 mb-2" />
                <p className="text-xs font-semibold text-slate-700">
                  No Featured Products Selected
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Click &ldquo;Add&rdquo; next to any product on the right, then click Save Changes to publish.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
                {selectedProducts.map((p, idx) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/60"
                  >
                    <div className="w-12 h-12 rounded-lg bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                      {p.image_url ? (
                        <img
                          src={p.image_url}
                          alt={p.name}
                          className="w-full h-full object-contain p-1"
                        />
                      ) : (
                        <Package size={16} className="text-slate-300" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{p.name}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        RM {Number(p.price || 0).toLocaleString('en-MY', { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveProductId(idx, -1)}
                        disabled={idx === 0}
                        className="p-1.5 rounded-lg hover:bg-slate-200 disabled:opacity-30 text-slate-600 cursor-pointer"
                        title="Move up"
                      >
                        <MoveUp size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveProductId(idx, 1)}
                        disabled={idx === selectedProducts.length - 1}
                        className="p-1.5 rounded-lg hover:bg-slate-200 disabled:opacity-30 text-slate-600 cursor-pointer"
                        title="Move down"
                      >
                        <MoveDown size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeProductId(p.id)}
                        className="p-1.5 rounded-lg hover:bg-rose-100 text-rose-600 cursor-pointer"
                        title="Remove"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right: Catalog Picker */}
          <div className="lg:col-span-7 bg-white p-6 rounded-2xl border border-slate-200/80 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Add Products from Catalog ({availableCatalog.length})
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="relative sm:col-span-1">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchCatalog}
                  onChange={(e) => setSearchCatalog(e.target.value)}
                  placeholder="Search products..."
                  className="w-full h-9 pl-9 pr-3 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:border-slate-900"
                />
              </div>

              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="h-9 px-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={filterBrand}
                onChange={(e) => setFilterBrand(e.target.value)}
                className="h-9 px-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none"
              >
                <option value="all">All Brands</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            {loadingProducts ? (
              <MeadowLoader fullScreen={false} />
            ) : availableCatalog.length === 0 ? (
              <div className="py-12 px-4 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70">
                <Search size={24} className="mx-auto text-slate-300 mb-2" />
                <p className="text-xs font-semibold text-slate-700">No matching products found</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Try a different search keyword or reset the category and brand filters.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                {availableCatalog.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-100 hover:border-slate-300 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                        {p.image_url ? (
                          <img
                            src={p.image_url}
                            alt={p.name}
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <Package size={15} className="text-slate-300" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">{p.name}</p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {brandMap.get(String(p.brand_id || '')) ? `${brandMap.get(String(p.brand_id || ''))} • ` : ''}
                          RM {Number(p.price || 0).toLocaleString('en-MY', { minimumFractionDigits: 2 })}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => addProductId(p.id)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-[#76B900] hover:text-black text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
                    >
                      <Plus size={13} />
                      <span>Add</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default NvidiaSupplierSettingsPage;
