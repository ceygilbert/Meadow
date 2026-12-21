
import React, { useState, useEffect, useRef } from 'react';
import MeadowLoader from '../../components/MeadowLoader';
import { 
  Plus, 
  Search, 
  Upload,
  CloudUpload,
  Edit2, 
  Trash2, 
  Check, 
  X, 
  Sparkles,
  Loader2,
  AlertCircle,
  AlertTriangle,
  ImageIcon,
  Banknote,
  Package,
  Settings2,
  Percent,
  ToggleLeft,
  ToggleRight,
  ArrowRight,
  Info,
  Ruler,
  Layers,
  Cpu,
  Monitor,
  HardDrive,
  Shield,
  Laptop,
  Wifi,
  Camera,
  Keyboard,
  Plug,
  Gift,
  FileText,
  Sliders,
  Eye,
  SlidersHorizontal,
  ArrowDownAZ,
  MoreHorizontal,
  Tag,
  ChevronDown,
  EyeOff,
  Award
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { generateProductDescription } from '../../services/geminiService';
import { Product, ProductVariantGroup, Category, Brand, Unit, SubCategory, getProductStatus, isProductPublished } from '../../types';
import { supabase } from '../../lib/supabase';
import { AdminTablePagination } from '../../components/AdminTablePagination';
import { getProductVariants, getTotalVariantOptionCount, normalizeVariantGroups } from '../../lib/variants';

const ProductManagement: React.FC = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subCategories, setSubCategories] = useState<SubCategory[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [itemToDelete, setItemToDelete] = useState<Product | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Table pagination and filter states matching reference screenshot
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBatchDeleting, setIsBatchDeleting] = useState(false);
  const [showBatchDeleteModal, setShowBatchDeleteModal] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'unpublished' | 'out_of_stock' | 'prebuilt' | 'new_arrival' | 'best_seller' | 'promo'>('all');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [actionDropdownId, setActionDropdownId] = useState<string | null>(null);
  
  const [isUploading, setIsUploading] = useState(false);
  const [showDetailsPreview, setShowDetailsPreview] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState<Partial<Product> & { images?: string[]; status?: 'published' | 'unpublished' }>({
    name: '',
    category_id: '',
    subcategory_id: '',
    brand_id: '',
    unit_id: '',
    price: 0,
    discount_type: 'none',
    discount_value: 0,
    stock: 0,
    description: '',
    additional_details: '',
    image_url: '',
    images: [],
    ddr_type: '',
    status: 'published',
    is_custom_build: false,
    is_customised: false,
    is_prebuilt: false,
    is_new_arrival: false,
    is_best_seller: false,
    is_Promo: false
  });
  const [variantGroups, setVariantGroups] = useState<ProductVariantGroup[]>([]);
  const [variantDrafts, setVariantDrafts] = useState<Record<number, { label: string; priceDelta: string }>>({});

  const insertSampleDetails = () => {
    const productName = formData.name || 'ASUS ExpertBook P1';
    const sample = `The ${productName} combines high-performance processing, a crisp anti-glare display, expandable high-speed memory, and business-class security in a reliable device built for professionals and hybrid work.

**Business Grade Performance** - Powered by multi-core processing architecture delivering responsive performance for office productivity, multitasking, video conferencing, and daily computing.

**15.6-inch Full HD Anti-Glare Display** - Features 300 nits brightness, wide viewing angles, and high screen-to-body ratio for comfortable viewing throughout the workday.

**16GB DDR5 Memory & 512GB PCIe® 4.0 SSD** - High-speed memory and fast NVMe SSD storage provide smooth multitasking, rapid boot times, and ample storage for files.

**Business Security & Comprehensive Connectivity** - Includes dual USB-C with DisplayPort™ and Power Delivery, HDMI, RJ-45 LAN, Wi-Fi 6E, Bluetooth® 5.4, TPM 2.0, fingerprint sensor, and webcam privacy shutter.

![Product Highlight Graphic](https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?w=1000)`;

    setFormData(prev => ({
      ...prev,
      additional_details: sample
    }));
  };

  const insertFeatureLine = () => {
    const line = `\n**Feature Title** - Enter description of the feature or spec highlight here.`;
    setFormData(prev => ({
      ...prev,
      additional_details: (prev.additional_details || '') + line
    }));
  };

  const insertImageTemplate = () => {
    const imgUrl = prompt('Enter Image URL (or paste external image link):', 'https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?w=1000');
    if (imgUrl && imgUrl.trim()) {
      const markdown = `\n![Product Illustration](${imgUrl.trim()})\n`;
      setFormData(prev => ({
        ...prev,
        additional_details: (prev.additional_details || '') + markdown
      }));
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [prodRes, catRes, subRes, brandRes, unitRes] = await Promise.all([
        supabase.from('products').select('*').order('created_at', { ascending: false }),
        supabase.from('categories').select('*').order('name'),
        supabase.from('subcategories').select('*').order('name'),
        supabase.from('brands').select('*').order('name'),
        supabase.from('units').select('*').order('name')
      ]);

      if (prodRes.error) throw prodRes.error;
      if (catRes.error) throw catRes.error;
      if (subRes.error) throw subRes.error;
      if (brandRes.error) throw brandRes.error;
      if (unitRes.error) throw unitRes.error;

      const normalized = (prodRes.data || []).map((p: any) => ({
        ...p,
        status: getProductStatus(p)
      }));
      setProducts(normalized);
      setCategories(catRes.data || []);
      setSubCategories(subRes.data || []);
      setBrands(brandRes.data || []);
      const filteredUnits = (unitRes.data || []).filter(
        u =>
          !String(u.name || '').includes('_SETTINGS:') &&
          !String(u.name || '').startsWith('INBOX_MESSAGES:') &&
          !String(u.id || '').startsWith('00000000-0000-0000-0000-')
      );
      setUnits(filteredUnits);
      
      if (!editingId && catRes.data?.[0]) {
        setFormData(prev => ({ 
          ...prev, 
          category_id: prev.category_id || catRes.data[0].id,
          brand_id: prev.brand_id || (brandRes.data?.[0]?.id || ''),
          unit_id: prev.unit_id || (filteredUnits[0]?.id || '')
        }));
      }
    } catch (err: any) {
      setError(err.message || "Failed to load inventory.");
    } finally {
      setLoading(false);
    }
  };

  const [isDragging, setIsDragging] = useState(false);

  const uploadFiles = async (filesList: File[]) => {
    const validFiles = filesList.filter(f => f.type.startsWith('image/'));
    if (validFiles.length === 0) {
      alert('Please upload valid image files (JPG, PNG, WEBP).');
      return;
    }

    setIsUploading(true);
    try {
      const uploadPromises = validFiles.map(async (file) => {
        const fileExt = file.name.split('.').pop() || 'png';
        const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}.${fileExt}`;
        const filePath = `product-images/${fileName}`;

        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('products')
          .upload(filePath, file);

        if (uploadError) throw uploadError;

        if ((uploadData as any)?.publicUrl) {
          return (uploadData as any).publicUrl as string;
        }

        const { data: { publicUrl } } = supabase.storage
          .from('products')
          .getPublicUrl(uploadData?.path || filePath);

        return publicUrl;
      });

      const uploadedUrls = await Promise.all(uploadPromises);

      setFormData(prev => {
        const currentImages = (prev as any).images && Array.isArray((prev as any).images)
          ? [...(prev as any).images]
          : (prev.image_url ? [prev.image_url] : []);
        
        const updatedImages = [...currentImages, ...uploadedUrls];
        return {
          ...prev,
          image_url: prev.image_url || updatedImages[0] || '',
          images: updatedImages
        };
      });
    } catch (err: any) {
      alert('Error uploading images: ' + err.message);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    await uploadFiles(Array.from(e.target.files));
  };

  const handleRemoveImage = (indexToRemove: number) => {
    setFormData(prev => {
      const currentImages = (prev as any).images && Array.isArray((prev as any).images)
        ? [...(prev as any).images]
        : (prev.image_url ? [prev.image_url] : []);
      
      const updated = currentImages.filter((_, idx) => idx !== indexToRemove);
      return {
        ...prev,
        images: updated,
        image_url: updated[0] || ''
      };
    });
  };

  const handleSetCoverImage = (url: string) => {
    setFormData(prev => {
      const currentImages = (prev as any).images && Array.isArray((prev as any).images)
        ? [...(prev as any).images]
        : (prev.image_url ? [prev.image_url] : []);
      
      const filtered = currentImages.filter(u => u !== url);
      const updated = [url, ...filtered];
      return {
        ...prev,
        images: updated,
        image_url: url
      };
    });
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await uploadFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleGenerateAI = async () => {
    if (!formData.name) return alert('Please enter product name first');
    setIsGenerating(true);
    try {
      const catName = categories.find(c => c.id === formData.category_id)?.name || 'IT Component';
      const brandName = brands.find(b => b.id === formData.brand_id)?.name || 'Generic';
      const description = await generateProductDescription(formData.name || '', catName, brandName);
      setFormData(prev => ({ ...prev, description }));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name) return;
    setModalError(null);
    const slug = formData.name.toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]+/g, '');

    const imagesList = (formData as any).images && Array.isArray((formData as any).images) && (formData as any).images.length > 0
      ? (formData as any).images
      : (formData.image_url ? [formData.image_url] : []);
    const primaryImage = imagesList[0] || formData.image_url || '';

    const statusVal = formData.status || 'published';
    const isPubVal = statusVal === 'published';

    const cleanedVariants = normalizeVariantGroups(variantGroups);
    const specsWithExtra: Record<string, any> = {
      ...(formData.specs || {}),
      additional_details: formData.additional_details || '',
      ddr_type: formData.ddr_type || '',
      images: imagesList,
      status: statusVal,
      is_published: isPubVal,
    };
    if (cleanedVariants.length > 0) {
      specsWithExtra.variants = cleanedVariants;
    } else {
      delete specsWithExtra.variants;
    }

    const { images: _ignoreRootImages, variants: _ignoreRootVariants, ...restFormData } = formData as any;

    const fullPayload: any = {
      ...restFormData,
      slug,
      category_id: formData.category_id || '',
      subcategory_id: formData.subcategory_id || null,
      brand_id: formData.brand_id || '',
      unit_id: formData.unit_id || null,
      price: Number(formData.price) || 0,
      discount_value: Number(formData.discount_value) || 0,
      stock: Number(formData.stock) || 0,
      image_url: primaryImage,
      specs: specsWithExtra,
      additional_details: formData.additional_details || '',
      ddr_type: formData.ddr_type || '',
      status: statusVal,
      is_published: isPubVal,
      is_prebuilt: Boolean(formData.is_prebuilt),
      is_new_arrival: Boolean(formData.is_new_arrival),
      is_best_seller: Boolean(formData.is_best_seller),
      is_Promo: Boolean(formData.is_Promo),
    };

    const saveToDatabase = async (payloadToSave: any) => {
      if (editingId) {
        const { stock, id, created_at, images, ...updatePayload } = payloadToSave;
        const { error: updateError } = await supabase
          .from('products')
          .update(updatePayload)
          .eq('id', editingId);
        if (updateError) throw updateError;
      } else {
        const { images, ...insertPayload } = payloadToSave;
        const { error: insertError } = await supabase
          .from('products')
          .insert([insertPayload]);
        if (insertError) throw insertError;
      }
    };

    try {
      try {
        await saveToDatabase(fullPayload);
      } catch (firstErr: any) {
        const errMsg = firstErr?.message || '';
        // If database schema does not have root status/is_published columns, retry while preserving additional_details & ddr_type
        if (errMsg.includes('status') || errMsg.includes('is_published') || errMsg.includes('images') || errMsg.includes('Unknown column') || errMsg.includes('schema cache') || errMsg.includes('column')) {
          console.warn("Retrying save without optional status root columns (safely stored in specs)...", errMsg);
          const safePayload = { ...fullPayload };
          delete safePayload.images;
          delete safePayload.status;
          delete safePayload.is_published;
          if (errMsg.includes('additional_details')) delete safePayload.additional_details;
          if (errMsg.includes('ddr_type')) delete safePayload.ddr_type;
          if (errMsg.includes('is_prebuilt')) delete safePayload.is_prebuilt;
          if (errMsg.includes('is_new_arrival')) delete safePayload.is_new_arrival;
          if (errMsg.includes('is_best_seller')) delete safePayload.is_best_seller;

          await saveToDatabase(safePayload);
        } else {
          throw firstErr;
        }
      }

      setIsModalOpen(false);
      setEditingId(null);
      resetForm();
      fetchData();
    } catch (err: any) {
      console.error("Error saving product:", err);
      setModalError(err.message || "Failed to save product. Please check connection or database schema.");
    }
  };

  const handleToggleStatus = async (product: Product, newStatus: 'published' | 'unpublished') => {
    try {
      const isPub = newStatus === 'published';
      const updatedSpecs = {
        ...(typeof product.specs === 'object' && product.specs !== null ? product.specs : {}),
        status: newStatus,
        is_published: isPub,
      };

      try {
        const { error } = await supabase
          .from('products')
          .update({ status: newStatus, is_published: isPub, specs: updatedSpecs })
          .eq('id', product.id);
        if (error) throw error;
      } catch (err: any) {
        // Fallback to updating specs only if root status column does not exist in schema
        const { error: fallbackErr } = await supabase
          .from('products')
          .update({ specs: updatedSpecs })
          .eq('id', product.id);
        if (fallbackErr) throw fallbackErr;
      }

      setProducts(prev => prev.map(p => p.id === product.id ? { ...p, status: newStatus, specs: updatedSpecs } : p));
    } catch (err: any) {
      console.error('Failed to toggle product status:', err);
      alert('Failed to update status: ' + err.message);
    }
  };

  const handleBatchStatus = async (newStatus: 'published' | 'unpublished') => {
    if (selectedIds.length === 0) return;
    try {
      const isPub = newStatus === 'published';
      for (const id of selectedIds) {
        const prod = products.find(p => p.id === id);
        if (!prod) continue;
        const updatedSpecs = {
          ...(typeof prod.specs === 'object' && prod.specs !== null ? prod.specs : {}),
          status: newStatus,
          is_published: isPub,
        };
        try {
          await supabase.from('products').update({ status: newStatus, is_published: isPub, specs: updatedSpecs }).eq('id', id);
        } catch {
          await supabase.from('products').update({ specs: updatedSpecs }).eq('id', id);
        }
      }

      setProducts(prev => prev.map(p => selectedIds.includes(p.id) ? {
        ...p,
        status: newStatus,
        specs: { ...(p.specs || {}), status: newStatus, is_published: isPub }
      } : p));
      setSelectedIds([]);
    } catch (err: any) {
      console.error('Batch status update failed:', err);
      alert('Failed to update status for selected products.');
    }
  };

  const handleToggleHomeSectionFlag = async (
    product: Product,
    field: 'is_prebuilt' | 'is_new_arrival' | 'is_best_seller' | 'is_Promo',
    label: string
  ) => {
    try {
      const nextVal = !Boolean((product as any)[field]);
      const { error } = await supabase
        .from('products')
        .update({ [field]: nextVal })
        .eq('id', product.id);
      if (error) throw error;

      setProducts(prev => prev.map(p => p.id === product.id ? { ...p, [field]: nextVal } : p));
    } catch (err: any) {
      console.error(`Failed to toggle ${label} status:`, err);
      alert(`Failed to update ${label} status: ` + err.message);
    }
  };

  const resetForm = () => {
    setModalError(null);
    setFormData({
      name: '',
      category_id: categories[0]?.id || '',
      subcategory_id: '',
      brand_id: brands[0]?.id || '',
      unit_id: units[0]?.id || '',
      price: 0,
      discount_type: 'none',
      discount_value: 0,
      stock: 0,
      description: '',
      additional_details: '',
      image_url: '',
      images: [],
      ddr_type: '',
      status: 'published',
      specs: {},
      is_custom_build: false,
      is_customised: false,
      is_prebuilt: false,
      is_new_arrival: false,
      is_best_seller: false,
      is_Promo: false
    });
    setVariantGroups([]);
    setVariantDrafts({});
  };

  const handleEdit = (product: Product) => {
    setModalError(null);
    const rawImages = (product as any).images || product.specs?.images;
    let initialImages: string[] = [];
    if (Array.isArray(rawImages)) {
      initialImages = rawImages.filter(Boolean);
    } else if (typeof rawImages === 'string') {
      try {
        const parsed = JSON.parse(rawImages);
        if (Array.isArray(parsed)) initialImages = parsed.filter(Boolean);
      } catch {
        initialImages = rawImages.split(',').map((s: string) => s.trim()).filter(Boolean);
      }
    }
    if (product.image_url && !initialImages.includes(product.image_url)) {
      initialImages.unshift(product.image_url);
    }

    const prodStatus = getProductStatus(product);

    setFormData({
      name: product.name,
      category_id: product.category_id,
      subcategory_id: product.subcategory_id || '',
      brand_id: product.brand_id,
      unit_id: product.unit_id || '',
      price: product.price,
      discount_type: product.discount_type || 'none',
      discount_value: product.discount_value || 0,
      stock: product.stock,
      description: product.description,
      additional_details: (product as any).additional_details || '',
      image_url: product.image_url || initialImages[0] || '',
      images: initialImages,
      ddr_type: product.ddr_type || '',
      status: prodStatus,
      specs: product.specs || {},
      is_custom_build: product.is_custom_build,
      is_customised: product.is_customised,
      is_prebuilt: Boolean(product.is_prebuilt),
      is_new_arrival: Boolean(product.is_new_arrival),
      is_best_seller: Boolean(product.is_best_seller),
      is_Promo: Boolean(product.is_Promo)
    });
    setVariantGroups(getProductVariants(product));
    setVariantDrafts({});
    setEditingId(product.id);
    setIsModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!itemToDelete || isDeleting) return;
    const id = itemToDelete.id;
    setIsDeleting(id);
    try {
      const { error: delError } = await supabase.from('products').delete().eq('id', id);
      if (delError) throw delError;
      setProducts(products.filter(p => p.id !== id));
      setSelectedIds(prev => prev.filter(item => item !== id));
    } catch (err: any) {
      alert("Error deleting product: " + err.message);
    } finally {
      setIsDeleting(null);
      setItemToDelete(null);
    }
  };

  const confirmBatchDelete = async () => {
    if (selectedIds.length === 0 || isBatchDeleting) return;
    setIsBatchDeleting(true);
    try {
      // 1. Attempt batch delete via Supabase .in() filter
      const { error: delError } = await supabase
        .from('products')
        .delete()
        .in('id', selectedIds);

      if (delError) {
        console.warn("Batch delete with in() returned error, falling back to sequential delete:", delError);
        // Fallback: sequential delete for individual items
        for (const id of selectedIds) {
          const { error: singleErr } = await supabase.from('products').delete().eq('id', id);
          if (singleErr) throw singleErr;
        }
      }

      // 2. Remove deleted products from state
      const deletedSet = new Set(selectedIds);
      setProducts(prev => prev.filter(p => !deletedSet.has(p.id)));
      setSelectedIds([]);
      setShowBatchDeleteModal(false);
    } catch (err: any) {
      console.error("Error executing batch delete:", err);
      alert("Error deleting selected products: " + (err.message || 'Unknown error occurred.'));
    } finally {
      setIsBatchDeleting(false);
    }
  };

  const calculateDiscountedPrice = (price: number, type: string, value: number) => {
    if (type === 'percentage') return price * (1 - value / 100);
    if (type === 'fixed') return Math.max(0, price - value);
    return price;
  };

  // Filter, sort and pagination calculations matching reference pattern
  const filteredProducts = products.filter(p => {
    const matchesSearch = 
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      categories.find(c => c.id === p.category_id)?.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      brands.find(b => b.id === p.brand_id)?.name.toLowerCase().includes(searchTerm.toLowerCase());
    
    if (!matchesSearch) return false;

    const pStatus = getProductStatus(p);
    if (statusFilter === 'published' && pStatus !== 'published') return false;
    if (statusFilter === 'unpublished' && pStatus !== 'unpublished') return false;
    if (statusFilter === 'out_of_stock' && (p.stock || 0) > 0) return false;
    if (statusFilter === 'prebuilt' && !p.is_prebuilt) return false;
    if (statusFilter === 'new_arrival' && !p.is_new_arrival) return false;
    if (statusFilter === 'best_seller' && !p.is_best_seller) return false;
    if (statusFilter === 'promo' && !p.is_Promo) return false;

    if (brandFilter !== 'all') {
      if (p.brand_id !== brandFilter) return false;
    }

    return true;
  }).sort((a, b) => {
    if (sortOrder === 'asc') return a.name.localeCompare(b.name);
    return b.name.localeCompare(a.name);
  });

  const totalPages = Math.ceil(filteredProducts.length / pageSize) || 1;
  const paginatedProducts = filteredProducts.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const isAllPaginatedSelected = paginatedProducts.length > 0 && paginatedProducts.every(p => selectedIds.includes(p.id));
  const isSomePaginatedSelected = paginatedProducts.some(p => selectedIds.includes(p.id)) && !isAllPaginatedSelected;

  const toggleSelectAll = () => {
    if (isAllPaginatedSelected) {
      const pageIds = new Set(paginatedProducts.map(p => p.id));
      setSelectedIds(selectedIds.filter(id => !pageIds.has(id)));
    } else {
      const pageIds = paginatedProducts.map(p => p.id);
      setSelectedIds(Array.from(new Set([...selectedIds, ...pageIds])));
    }
  };

  const selectAllFiltered = () => {
    setSelectedIds(filteredProducts.map(p => p.id));
  };

  const clearSelection = () => {
    setSelectedIds([]);
  };

  const toggleSelectOne = (id: string) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter(item => item !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const availableSubCategories = subCategories.filter(s => s.category_id === formData.category_id);
  const selectedSubCategory = subCategories.find(s => s.id === formData.subcategory_id);
  const selectedCategory = categories.find(c => c.id === formData.category_id);
  const showDDRDropdown = selectedSubCategory && ['ram', 'motherboard', 'processor'].includes(selectedSubCategory.name.toLowerCase());

  const isDesktopOrLaptopCategory = React.useMemo(() => {
    if (!selectedCategory) return false;
    const catName = (selectedCategory.name || '').trim().toLowerCase();
    const catSlug = (selectedCategory.slug || '').trim().toLowerCase();

    return (
      catName.includes('desktop') ||
      catName.includes('laptop') ||
      catSlug.includes('desktop') ||
      catSlug.includes('laptop')
    );
  }, [selectedCategory]);

  const getSpecValue = (key: string) => {
    return formData.specs?.[key] || '';
  };

  const updateSpecField = (key: string, val: string) => {
    setFormData(prev => ({
      ...prev,
      specs: {
        ...(prev.specs || {}),
        [key]: val
      }
    }));
  };

  const addVariantGroup = (presetName = '') => {
    setVariantGroups(prev => [...prev, { name: presetName, options: [] }]);
  };

  const updateVariantGroupName = (groupIdx: number, name: string) => {
    setVariantGroups(prev => prev.map((g, i) => (i === groupIdx ? { ...g, name } : g)));
  };

  const removeVariantGroup = (groupIdx: number) => {
    setVariantGroups(prev => prev.filter((_, i) => i !== groupIdx));
    setVariantDrafts(prev => {
      const next: Record<number, { label: string; priceDelta: string }> = {};
      (Object.entries(prev) as Array<[string, { label: string; priceDelta: string }]>).forEach(([k, v]) => {
        const idx = Number(k);
        if (idx < groupIdx) next[idx] = v;
        else if (idx > groupIdx) next[idx - 1] = v;
      });
      return next;
    });
  };

  const addVariantOption = (groupIdx: number) => {
    const draft = variantDrafts[groupIdx] || { label: '', priceDelta: '' };
    const cleanLabel = draft.label.trim();
    if (!cleanLabel) return;
    const parsedDelta = draft.priceDelta.trim() === '' ? 0 : parseFloat(draft.priceDelta);
    const safeDelta = Number.isFinite(parsedDelta) ? parsedDelta : 0;

    setVariantGroups(prev =>
      prev.map((g, i) => {
        if (i !== groupIdx) return g;
        if (g.options.some(o => o.label.toLowerCase() === cleanLabel.toLowerCase())) {
          return g;
        }
        return {
          ...g,
          options: [...g.options, { label: cleanLabel, price_delta: safeDelta }],
        };
      })
    );
    setVariantDrafts(prev => ({ ...prev, [groupIdx]: { label: '', priceDelta: '' } }));
  };

  const removeVariantOption = (groupIdx: number, optIdx: number) => {
    setVariantGroups(prev =>
      prev.map((g, i) => (i === groupIdx ? { ...g, options: g.options.filter((_, oi) => oi !== optIdx) } : g))
    );
  };

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto pb-12">
      {/* Top Header Row Matching Screenshot */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Products</h1>
        <button 
          onClick={() => {
            setEditingId(null);
            resetForm();
            setIsModalOpen(true);
          }} 
          className="bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all shadow-md shadow-emerald-600/20 flex items-center gap-1.5 cursor-pointer"
        >
          <Plus size={15} />
          <span>Add</span>
        </button>
      </div>

      {/* Filter & Search Bar Row Matching Screenshot */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Search Pill Input */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <input 
            type="text"
            placeholder="Search products"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full pl-11 pr-4 py-2.5 bg-white border border-slate-200/90 rounded-full text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 shadow-xs transition-all font-medium"
          />
        </div>

        {/* Filter & Sort Pills */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-end sm:self-auto">
          {/* Brand Filter Dropdown */}
          <div className="relative">
            <select
              value={brandFilter}
              onChange={(e) => {
                setBrandFilter(e.target.value);
                setCurrentPage(1);
              }}
              className={`appearance-none bg-white border ${
                brandFilter !== 'all' 
                  ? 'border-slate-800 text-slate-900 font-bold bg-slate-50 ring-1 ring-slate-800/10' 
                  : 'border-slate-200/90 hover:border-slate-300 text-slate-700 font-semibold'
              } pl-9 pr-8 py-2.5 rounded-full text-xs shadow-xs focus:outline-none cursor-pointer transition-all max-w-[210px] truncate`}
              title="Filter by brand"
            >
              <option value="all">All Brands</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <Tag size={13} className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${brandFilter !== 'all' ? 'text-slate-900' : 'text-slate-400'} pointer-events-none`} />
            <ChevronDown size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>

          {/* Status Filter Dropdown */}
          <div className="relative">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as any);
                setCurrentPage(1);
              }}
              className={`appearance-none bg-white border ${
                statusFilter !== 'all' 
                  ? 'border-slate-800 text-slate-900 font-bold bg-slate-50 ring-1 ring-slate-800/10' 
                  : 'border-slate-200/90 hover:border-slate-300 text-slate-700 font-semibold'
              } pl-9 pr-8 py-2.5 rounded-full text-xs shadow-xs focus:outline-none cursor-pointer transition-all`}
              title="Filter by status"
            >
              <option value="all">All Status</option>
              <option value="published">Published Only</option>
              <option value="unpublished">Unpublished Only</option>
              <option value="out_of_stock">Out of Stock</option>
              <option value="prebuilt">Pre-built PCs Only</option>
              <option value="new_arrival">New Arrivals Only</option>
              <option value="best_seller">Best Sellers Only</option>
              <option value="promo">Featured Promo Deals Only</option>
            </select>
            <SlidersHorizontal size={13} className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${statusFilter !== 'all' ? 'text-slate-900' : 'text-slate-400'} pointer-events-none`} />
            <ChevronDown size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>

          {/* Sort Pill */}
          <button
            onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
            className="bg-white border border-slate-200/90 hover:border-slate-300 text-slate-700 px-4 py-2.5 rounded-full text-xs font-semibold flex items-center gap-2 shadow-xs transition-all"
          >
            <ArrowDownAZ size={14} className="text-slate-500" />
            <span>Sort by name {sortOrder === 'asc' ? 'A-Z' : 'Z-A'}</span>
          </button>
        </div>
      </div>

      {/* Main Table Container */}
      {loading ? (
        <MeadowLoader fullScreen={false} />
      ) : error ? (
        <div className="p-8 bg-red-50 text-red-600 rounded-2xl text-center border border-red-100 shadow-xs">
          <AlertCircle className="mx-auto mb-3" size={32} />
          <h3 className="text-sm font-bold mb-1">Error Loading Products</h3>
          <p className="text-xs font-medium opacity-80 mb-4">{error}</p>
          <button onClick={fetchData} className="px-4 py-1.5 bg-red-600 text-white rounded-xl text-xs font-semibold">Retry</button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Batch Selection Banner */}
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-900 text-white rounded-2xl shadow-sm border border-slate-800 animate-in fade-in slide-in-from-top-2 duration-200">
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-black">
                  {selectedIds.length}
                </span>
                <span className="text-xs font-semibold text-slate-100">
                  {selectedIds.length} {selectedIds.length === 1 ? 'product' : 'products'} selected
                </span>
                {filteredProducts.length > selectedIds.length && (
                  <button
                    type="button"
                    onClick={selectAllFiltered}
                    className="text-xs text-sky-400 hover:text-sky-300 font-medium underline underline-offset-2 transition-colors"
                  >
                    Select all {filteredProducts.length} matching products
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={clearSelection}
                  className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
                >
                  Clear Selection
                </button>
                <button
                  type="button"
                  onClick={() => handleBatchStatus('published')}
                  className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-xs flex items-center gap-1.5"
                  title="Publish selected products"
                >
                  <Eye size={13} />
                  <span>Publish</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleBatchStatus('unpublished')}
                  className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-slate-700 hover:bg-slate-600 text-white transition-all shadow-xs flex items-center gap-1.5"
                  title="Unpublish selected products"
                >
                  <EyeOff size={13} />
                  <span>Unpublish</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowBatchDeleteModal(true)}
                  className="px-4 py-1.5 rounded-full text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-all shadow-xs flex items-center gap-1.5"
                >
                  <Trash2 size={13} />
                  <span>Batch Delete ({selectedIds.length})</span>
                </button>
              </div>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/50">
                    <th className="py-4 pl-6 pr-3 w-10">
                      <input 
                        type="checkbox"
                        checked={paginatedProducts.length > 0 && isAllPaginatedSelected}
                        ref={el => {
                          if (el) el.indeterminate = isSomePaginatedSelected;
                        }}
                        onChange={toggleSelectAll}
                        className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-0 cursor-pointer"
                        title={isAllPaginatedSelected ? "Deselect current page" : "Select all on current page"}
                      />
                    </th>
                    <th className="py-4 px-4 text-xs font-semibold text-slate-900">
                      {selectedIds.length > 0 ? (
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">{selectedIds.length} Selected</span>
                          <button
                            type="button"
                            onClick={() => setShowBatchDeleteModal(true)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200/80 transition-colors shadow-2xs"
                            title="Delete selected products"
                          >
                            <Trash2 size={12} />
                            <span>Delete ({selectedIds.length})</span>
                          </button>
                        </div>
                      ) : (
                        'Product'
                      )}
                    </th>
                    <th className="py-4 px-4 text-xs font-semibold text-slate-900">Status</th>
                    <th className="py-4 px-4 text-xs font-semibold text-slate-900">Price</th>
                    <th className="py-4 px-4 text-xs font-semibold text-slate-900">Inventory</th>
                    <th className="py-4 pr-6 pl-4 w-12 text-right"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedProducts.map((p) => {
                    const brand = brands.find(b => b.id === p.brand_id);
                    const unit = units.find(u => u.id === p.unit_id);
                    const finalPrice = calculateDiscountedPrice(p.price, p.discount_type, p.discount_value);
                    const isSelected = selectedIds.includes(p.id);
                    const isOutOfStock = p.stock === 0;
                    const productStatus = getProductStatus(p);

                    return (
                      <tr 
                        key={p.id} 
                        className={`hover:bg-slate-50/70 transition-colors ${isSelected ? 'bg-slate-50/50' : ''}`}
                      >
                        {/* Checkbox */}
                        <td className="py-4 pl-6 pr-3">
                          <input 
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectOne(p.id)}
                            className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-0 cursor-pointer"
                          />
                        </td>

                        {/* Product Thumbnail + Name */}
                        <td className="py-4 px-4">
                          <div className="flex items-center gap-3.5 min-w-[220px]">
                            <div className="w-12 h-12 rounded-xl bg-slate-100 overflow-hidden border border-slate-200/70 flex items-center justify-center shrink-0">
                              {p.image_url ? (
                                <img src={p.image_url} className="w-full h-full object-cover" alt={p.name} />
                              ) : (
                                <ImageIcon className="text-slate-300" size={20} />
                              )}
                            </div>
                            <div className="min-w-0">
                              <span className="block text-xs font-bold text-slate-900 truncate">
                                {p.name}
                              </span>
                              <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                <span className="text-[11px] font-medium text-slate-400">
                                  {brand?.name || 'Standard'} {p.is_customised ? '• Custom' : ''}
                                </span>
                                {p.is_prebuilt && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 border border-rose-200/70 text-[10px] font-bold uppercase tracking-wide">
                                    Pre-built
                                  </span>
                                )}
                                {p.is_new_arrival && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-sky-50 text-sky-600 border border-sky-200/70 text-[10px] font-bold uppercase tracking-wide">
                                    New Arrival
                                  </span>
                                )}
                                {p.is_best_seller && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200/70 text-[10px] font-bold uppercase tracking-wide">
                                    Best Seller
                                  </span>
                                )}
                                {p.is_Promo && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[10px] font-bold uppercase tracking-wide">
                                    Promo Deal
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Status Pill Badge */}
                        <td className="py-4 px-4 whitespace-nowrap">
                          {productStatus === 'unpublished' ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200/80">
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                              Unpublished
                            </span>
                          ) : isOutOfStock ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-600 border border-rose-200/40">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                              Sold out
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-600 border border-emerald-200/40">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Published
                            </span>
                          )}
                        </td>

                        {/* Price */}
                        <td className="py-4 px-4 whitespace-nowrap">
                          <span className="text-xs font-semibold text-slate-900">
                            RM{finalPrice.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                          </span>
                        </td>

                        {/* Inventory */}
                        <td className="py-4 px-4 whitespace-nowrap">
                          {(() => {
                            const variantOptionCount = getTotalVariantOptionCount(p);
                            return (
                              <span className="text-xs font-medium text-slate-600">
                                {variantOptionCount > 0
                                  ? `${p.stock} stock • ${variantOptionCount} variant${variantOptionCount === 1 ? '' : 's'}`
                                  : `${p.stock} in stock`}
                              </span>
                            );
                          })()}
                        </td>

                        {/* Actions (••• button with dropdown) */}
                        <td className="py-4 pr-6 pl-4 text-right relative">
                          <div className="flex items-center justify-end">
                            <button 
                              onClick={() => setActionDropdownId(actionDropdownId === p.id ? null : p.id)}
                              className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/60 transition-all"
                              title="Options"
                            >
                              <MoreHorizontal size={15} />
                            </button>
                          </div>

                          {actionDropdownId === p.id && (
                            <div className="absolute right-6 top-12 w-52 bg-white border border-slate-200/90 rounded-2xl shadow-lg py-1.5 z-20 text-left animate-in fade-in zoom-in-95 duration-100">
                              <button
                                onClick={() => {
                                  setActionDropdownId(null);
                                  handleToggleStatus(p, productStatus === 'published' ? 'unpublished' : 'published');
                                }}
                                className="w-full px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors"
                              >
                                {productStatus === 'published' ? (
                                  <>
                                    <EyeOff size={13} className="text-slate-500" />
                                    <span>Unpublish</span>
                                  </>
                                ) : (
                                  <>
                                    <Eye size={13} className="text-emerald-600" />
                                    <span className="text-emerald-700">Publish</span>
                                  </>
                                )}
                              </button>
                              <button
                                onClick={() => {
                                  setActionDropdownId(null);
                                  handleToggleHomeSectionFlag(p, 'is_prebuilt', 'Pre-built');
                                }}
                                className="w-full px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors"
                              >
                                <Monitor size={13} className={p.is_prebuilt ? 'text-rose-600' : 'text-slate-400'} />
                                <span className={p.is_prebuilt ? 'text-rose-600' : ''}>
                                  {p.is_prebuilt ? 'Remove Pre-built' : 'Set as Pre-built'}
                                </span>
                              </button>
                              <button
                                onClick={() => {
                                  setActionDropdownId(null);
                                  handleToggleHomeSectionFlag(p, 'is_new_arrival', 'New Arrivals');
                                }}
                                className="w-full px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors"
                              >
                                <Sparkles size={13} className={p.is_new_arrival ? 'text-sky-600' : 'text-slate-400'} />
                                <span className={p.is_new_arrival ? 'text-sky-600' : ''}>
                                  {p.is_new_arrival ? 'Remove New Arrival' : 'Set as New Arrival'}
                                </span>
                              </button>
                              <button
                                onClick={() => {
                                  setActionDropdownId(null);
                                  handleToggleHomeSectionFlag(p, 'is_best_seller', 'Best Sellers');
                                }}
                                className="w-full px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors"
                              >
                                <Award size={13} className={p.is_best_seller ? 'text-amber-600' : 'text-slate-400'} />
                                <span className={p.is_best_seller ? 'text-amber-700' : ''}>
                                  {p.is_best_seller ? 'Remove Best Seller' : 'Set as Best Seller'}
                                </span>
                              </button>
                              <button
                                onClick={() => {
                                  setActionDropdownId(null);
                                  handleToggleHomeSectionFlag(p, 'is_Promo', 'Featured Promotion Deal');
                                }}
                                className="w-full px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors"
                              >
                                <Tag size={13} className={p.is_Promo ? 'text-emerald-600' : 'text-slate-400'} />
                                <span className={p.is_Promo ? 'text-emerald-700' : ''}>
                                  {p.is_Promo ? 'Remove Promo Deal' : 'Set as Promo Deal'}
                                </span>
                              </button>
                              <button
                                onClick={() => {
                                  setActionDropdownId(null);
                                  handleEdit(p);
                                }}
                                className="w-full px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors"
                              >
                                <Edit2 size={13} />
                                <span>Edit</span>
                              </button>
                              <button
                                onClick={() => {
                                  setActionDropdownId(null);
                                  setItemToDelete(p);
                                }}
                                className="w-full px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2 transition-colors"
                              >
                                <Trash2 size={13} />
                                <span>Delete</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {paginatedProducts.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-16 text-center text-xs font-medium text-slate-400">
                        <p className="mb-2">No products found matching your filters.</p>
                        {(searchTerm || statusFilter !== 'all' || brandFilter !== 'all') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchTerm('');
                              setStatusFilter('all');
                              setBrandFilter('all');
                              setCurrentPage(1);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 transition-colors shadow-2xs"
                          >
                            Reset all filters
                          </button>
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bottom Pagination Bar */}
          <AdminTablePagination
            currentPage={currentPage}
            totalPages={totalPages}
            pageSize={pageSize}
            totalItems={filteredProducts.length}
            onPageChange={setCurrentPage}
            onPageSizeChange={(newSize) => {
              setPageSize(newSize);
              setCurrentPage(1);
            }}
          />
        </div>
      )}

      {/* Delete Confirmation */}
      {itemToDelete && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[100] flex items-center justify-center p-6">
          <div className="bg-white w-full max-w-md rounded-[2.5rem] shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-300">
            <div className="p-8 text-center">
              <div className="w-20 h-20 bg-rose-50 text-rose-600 rounded-3xl flex items-center justify-center mx-auto mb-6">
                <AlertTriangle size={40} />
              </div>
              <h3 className="text-2xl font-black text-slate-900 mb-2">Delete Product?</h3>
              <p className="text-slate-500 text-sm mb-8 leading-relaxed">
                You are about to remove <span className="font-bold text-slate-900">"{itemToDelete.name}"</span>. This action is permanent.
              </p>
              <div className="flex gap-4">
                <button onClick={() => setItemToDelete(null)} className="flex-1 py-4 bg-slate-100 text-slate-500 font-bold rounded-2xl hover:bg-slate-200 uppercase tracking-widest text-[10px]">Cancel</button>
                <button onClick={confirmDelete} disabled={isDeleting !== null} className="flex-1 py-4 bg-rose-600 text-white font-bold rounded-2xl hover:bg-rose-700 shadow-lg shadow-rose-600/20 uppercase tracking-widest text-[10px] flex items-center justify-center gap-2">
                  {isDeleting ? <Loader2 size={14} className="animate-spin" /> : 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Batch Delete Confirmation Modal */}
      {showBatchDeleteModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[100] flex items-center justify-center p-6">
          <div className="bg-white w-full max-w-lg rounded-[2.5rem] shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-300">
            <div className="p-8 text-center">
              <div className="w-20 h-20 bg-rose-50 text-rose-600 rounded-3xl flex items-center justify-center mx-auto mb-6">
                <Trash2 size={38} />
              </div>
              <h3 className="text-2xl font-black text-slate-900 mb-2">
                Delete {selectedIds.length} {selectedIds.length === 1 ? 'Product' : 'Products'}?
              </h3>
              <p className="text-slate-500 text-sm mb-6 leading-relaxed">
                You are about to permanently delete <span className="font-bold text-slate-900">{selectedIds.length} selected products</span> from your inventory. This action cannot be reversed.
              </p>

              {/* Selected items preview list */}
              <div className="max-h-48 overflow-y-auto mb-6 bg-slate-50 border border-slate-100 rounded-2xl p-3 text-left space-y-2">
                {products
                  .filter(p => selectedIds.includes(p.id))
                  .slice(0, 6)
                  .map(p => (
                    <div key={p.id} className="flex items-center gap-3 p-1.5 bg-white border border-slate-200/60 rounded-xl">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center border border-slate-200/50">
                        {p.image_url ? (
                          <img src={p.image_url} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <ImageIcon size={14} className="text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 truncate">{p.name}</p>
                        <p className="text-[10px] text-slate-400">Stock: {p.stock}</p>
                      </div>
                    </div>
                  ))}
                {selectedIds.length > 6 && (
                  <p className="text-[11px] font-bold text-slate-500 pt-1 text-center">
                    + {selectedIds.length - 6} more products selected
                  </p>
                )}
              </div>

              <div className="flex gap-4">
                <button
                  type="button"
                  onClick={() => setShowBatchDeleteModal(false)}
                  disabled={isBatchDeleting}
                  className="flex-1 py-4 bg-slate-100 text-slate-600 font-bold rounded-2xl hover:bg-slate-200 uppercase tracking-widest text-[10px] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmBatchDelete}
                  disabled={isBatchDeleting}
                  className="flex-1 py-4 bg-rose-600 text-white font-bold rounded-2xl hover:bg-rose-700 shadow-lg shadow-rose-600/20 uppercase tracking-widest text-[10px] flex items-center justify-center gap-2 transition-all"
                >
                  {isBatchDeleting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <span>Delete {selectedIds.length} Products</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Form Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[60] flex items-center justify-center p-4 sm:p-6">
          <div className="bg-slate-50 w-full max-w-6xl rounded-xl shadow-2xl overflow-hidden max-h-[95vh] flex flex-col animate-in fade-in zoom-in duration-200 border border-slate-200">
            <div className="px-6 py-4 bg-white border-b border-slate-200 flex flex-wrap gap-4 items-center justify-between shrink-0">
              <h3 className="text-lg md:text-xl font-bold text-slate-900">
                {editingId ? 'Edit Product' : 'Add New Product'}
              </h3>
              <div className="flex items-center gap-2.5">
                <button 
                  type="button" 
                  onClick={() => setIsModalOpen(false)} 
                  className="px-4 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-bold rounded-lg transition-colors text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  form="product-form" 
                  className="px-5 py-1.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold rounded-lg transition-all text-xs shadow-md shadow-emerald-600/20 cursor-pointer"
                >
                  Save
                </button>
              </div>
            </div>
            
            <form id="product-form" onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 md:p-6">
              {modalError && (
                <div className="mb-5 p-4 bg-rose-50 border border-rose-100 rounded-xl flex items-center gap-3 text-rose-600 animate-in fade-in slide-in-from-top-4 duration-300">
                  <AlertCircle size={20} className="shrink-0" />
                  <div className="flex-1">
                    <p className="font-bold text-xs uppercase tracking-wider">Critical Fault Detected</p>
                    <p className="text-xs opacity-80 font-medium">{modalError}</p>
                    {modalError.includes('column') && (
                      <p className="text-[10px] mt-1 font-black uppercase text-rose-400">Action Required: Add 'ddr_type' column to 'products' table in Supabase.</p>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 md:gap-6">
                {/* Left Column */}
                <div className="lg:col-span-2 space-y-5 md:space-y-6">
                  
                  {/* Product */}
                  <div className="bg-white p-5 md:p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
                    <h4 className="text-base font-bold text-slate-900">Product</h4>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">Product Name</label>
                      <input 
                        className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 text-slate-900 placeholder:text-slate-400 transition-all text-sm" 
                        required 
                        value={formData.name || ''} 
                        onChange={e => setFormData({...formData, name: e.target.value})}
                        placeholder="Enter title"
                      />
                    </div>
                    
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">Description</label>
                        <button 
                          type="button"
                          onClick={handleGenerateAI}
                          disabled={isGenerating || !formData.name}
                          className="flex items-center gap-1.5 text-slate-500 hover:text-slate-900 text-xs font-medium transition-all"
                        >
                          {isGenerating ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                          Auto-Generate
                        </button>
                      </div>
                      <textarea 
                        rows={4}
                        className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 text-slate-600 text-sm leading-relaxed"
                        placeholder="Product description..."
                        value={formData.description || ''}
                        onChange={e => setFormData({...formData, description: e.target.value})}
                      />
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                          Additional Details (Text & Images)
                        </label>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button type="button" onClick={insertSampleDetails} className="px-2 py-0.5 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-md transition-all border border-slate-200">+ Sample</button>
                          <button type="button" onClick={insertFeatureLine} className="px-2 py-0.5 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-md transition-all border border-slate-200">+ Bold</button>
                          <button type="button" onClick={insertImageTemplate} className="px-2 py-0.5 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-md transition-all border border-slate-200">+ Image</button>
                          <button type="button" onClick={() => setShowDetailsPreview(!showDetailsPreview)} className={`px-2.5 py-0.5 text-xs font-medium rounded-md transition-all flex items-center gap-1 border border-slate-200 ${showDetailsPreview ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 hover:bg-slate-50'}`}>
                            <Eye size={12} /> {showDetailsPreview ? 'Edit Text' : 'Preview'}
                          </button>
                        </div>
                      </div>

                      {showDetailsPreview ? (
                        <div className="p-3.5 bg-white border border-slate-200 rounded-lg min-h-[140px] space-y-3">
                          <div className="text-xs font-semibold text-slate-500 pb-2 border-b border-slate-100">Live Preview</div>
                          {formData.additional_details ? (
                            <div className="space-y-3 text-sm text-slate-800 leading-relaxed font-sans">
                              {formData.additional_details.split('\n').map((line, idx) => {
                                const lineTrim = line.trim();
                                if (!lineTrim) return null;
                                const imgMatch = lineTrim.match(/^!\[(.*?)\]\((.*?)\)$/) || lineTrim.match(/^\[image:\s*(.*?)\]$/i);
                                const isDirectImg = /^https?:\/\/.*\.(png|jpg|jpeg|webp|gif|svg)(\?.*)?$/i.test(lineTrim);
                                const url = imgMatch ? (imgMatch[2] || imgMatch[1]) : (isDirectImg ? lineTrim : '');
                                if (url) {
                                  return (
                                    <div key={idx} className="my-2 p-2 bg-slate-50 border border-slate-200 rounded-lg flex justify-center">
                                      <img src={url} alt="Preview" className="max-h-48 object-contain rounded-md" />
                                    </div>
                                  );
                                }
                                if (lineTrim.includes('**')) {
                                  const parts = lineTrim.split(/(\*\*.*?\*\*)/g);
                                  return (
                                    <p key={idx}>
                                      {parts.map((p, pI) => p.startsWith('**') && p.endsWith('**') ? <strong key={pI} className="font-bold text-slate-900">{p.slice(2, -2)}</strong> : p)}
                                    </p>
                                  );
                                }
                                if (lineTrim.includes(' - ')) {
                                  const dIdx = lineTrim.indexOf(' - ');
                                  return (
                                    <p key={idx}>
                                      <strong className="font-bold text-slate-900">{lineTrim.slice(0, dIdx)}</strong>
                                      {lineTrim.slice(dIdx)}
                                    </p>
                                  );
                                }
                                if (lineTrim.includes(':')) {
                                  const cIdx = lineTrim.indexOf(':');
                                  return (
                                    <p key={idx}>
                                      <strong className="font-bold text-slate-900">{lineTrim.slice(0, cIdx)}</strong>
                                      {lineTrim.slice(cIdx)}
                                    </p>
                                  );
                                }
                                return <p key={idx}>{lineTrim}</p>;
                              })}
                            </div>
                          ) : (
                            <p className="text-slate-400 text-xs italic">No details entered.</p>
                          )}
                        </div>
                      ) : (
                        <textarea 
                          rows={5}
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 text-slate-600 text-sm leading-relaxed"
                          placeholder="Supports **Bold Title** - Description or ![Image](https://...)"
                          value={formData.additional_details || ''}
                          onChange={e => setFormData({...formData, additional_details: e.target.value})}
                        />
                      )}
                    </div>
                  </div>

                  {/* Media */}
                  <div className="bg-white p-5 md:p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-base font-bold text-slate-900">Media</h4>
                        <p className="text-xs text-slate-500 mt-0.5">Upload multiple product images. The cover image will be used as the primary display.</p>
                      </div>
                      {((formData as any).images?.length > 0 || formData.image_url) && (
                        <span className="text-xs font-bold px-2.5 py-0.5 bg-slate-100 text-slate-700 rounded-full">
                          {((formData as any).images?.length || (formData.image_url ? 1 : 0))} {(((formData as any).images?.length || (formData.image_url ? 1 : 0)) === 1 ? 'image' : 'images')}
                        </span>
                      )}
                    </div>

                    {/* Drag & Drop Upload Zone */}
                    <div 
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      className={`w-full rounded-xl bg-white border border-dashed transition-all p-6 md:p-8 flex flex-col items-center justify-center relative overflow-hidden group ${
                        isDragging ? 'border-slate-900 bg-slate-50 scale-[0.99]' : 'border-slate-300 hover:border-slate-400'
                      }`}
                    >
                      <div className="text-center flex flex-col items-center">
                        <CloudUpload className={`mb-2.5 transition-transform ${isDragging ? 'scale-110 text-slate-900' : 'text-slate-800'}`} size={32} />
                        <p className="text-xs font-semibold text-slate-900 mb-1">
                          {isDragging ? 'Drop images here to upload' : 'Choose files or drag & drop them here'}
                        </p>
                        <p className="text-[11px] text-slate-400 mb-4">JPG, PNG, or WEBP formats, up to 5MB each (select multiple)</p>
                        <button 
                          type="button" 
                          onClick={() => fileInputRef.current?.click()} 
                          className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg font-medium text-xs shadow-sm hover:bg-slate-50 transition-all cursor-pointer"
                        >
                          Browse Files
                        </button>
                      </div>

                      {isUploading && (
                        <div className="absolute inset-0 bg-white/90 backdrop-blur-sm flex flex-col items-center justify-center gap-2 z-30">
                          <Loader2 className="animate-spin text-slate-900" size={24} />
                          <span className="text-xs font-semibold text-slate-900">Uploading media files...</span>
                        </div>
                      )}
                    </div>

                    <input 
                      type="file" 
                      ref={fileInputRef} 
                      onChange={handleFileUpload} 
                      className="hidden" 
                      accept="image/*" 
                      multiple 
                    />

                    {/* Uploaded Images Gallery Grid */}
                    {(() => {
                      const imagesList: string[] = (formData as any).images && Array.isArray((formData as any).images) && (formData as any).images.length > 0
                        ? (formData as any).images
                        : (formData.image_url ? [formData.image_url] : []);

                      if (imagesList.length === 0) return null;

                      return (
                        <div className="space-y-2.5 pt-1">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                              Product Gallery ({imagesList.length})
                            </label>
                            <span className="text-[11px] text-slate-400">First image or designated cover is shown on listings</span>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                            {imagesList.map((url, idx) => {
                              const isCover = (formData.image_url === url) || (!formData.image_url && idx === 0);
                              return (
                                <div 
                                  key={idx} 
                                  className={`group relative aspect-square rounded-lg border bg-slate-50 p-2 flex items-center justify-center overflow-hidden transition-all shadow-sm ${
                                    isCover ? 'border-slate-900 ring-2 ring-slate-900/15' : 'border-slate-200 hover:border-slate-300'
                                  }`}
                                >
                                  <img 
                                    src={url} 
                                    alt={`Product media ${idx + 1}`} 
                                    className="w-full h-full object-contain"
                                  />

                                  {isCover && (
                                    <div className="absolute top-1.5 left-1.5 z-10">
                                      <span className="px-1.5 py-0.5 bg-slate-900 text-white text-[9px] font-bold rounded shadow-sm flex items-center gap-1">
                                        <Check size={9} /> Cover
                                      </span>
                                    </div>
                                  )}

                                  {/* Hover Actions Overlay */}
                                  <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px] opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1.5 p-2 z-20">
                                    {!isCover && (
                                      <button
                                        type="button"
                                        onClick={() => handleSetCoverImage(url)}
                                        className="px-2.5 py-1 bg-white text-slate-900 hover:bg-slate-100 rounded-md text-[11px] font-bold shadow transition-all cursor-pointer"
                                      >
                                        Set as Cover
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveImage(idx)}
                                      className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-md text-[11px] font-medium shadow transition-all cursor-pointer flex items-center gap-1"
                                      title="Remove image"
                                    >
                                      <Trash2 size={11} />
                                      <span>Remove</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}

                            {/* Add More Button in Grid */}
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="aspect-square rounded-lg border-2 border-dashed border-slate-200 hover:border-slate-400 bg-slate-50/50 hover:bg-slate-100/50 flex flex-col items-center justify-center gap-1.5 transition-all text-slate-500 hover:text-slate-800 cursor-pointer"
                              title="Upload more images"
                            >
                              <Plus size={20} />
                              <span className="text-[11px] font-semibold">Add More</span>
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Pricing */}
                  <div className="bg-white p-5 md:p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
                    <h4 className="text-base font-bold text-slate-900">Pricing</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">Base Price</label>
                        <input 
                          type="number" 
                          className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 text-slate-900 transition-all text-sm" 
                          required 
                          value={formData.price || 0} 
                          onChange={e => setFormData({...formData, price: parseFloat(e.target.value)})} 
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">Discount Type</label>
                        <select 
                          className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 text-slate-900 transition-all text-sm"
                          value={formData.discount_type || 'none'}
                          onChange={e => setFormData({...formData, discount_type: e.target.value as any})}
                        >
                          <option value="none">No Discount</option>
                          <option value="percentage">Percentage (%)</option>
                          <option value="fixed">Fixed Amount</option>
                        </select>
                      </div>
                      {formData.discount_type !== 'none' && (
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">Discount Value</label>
                          <input 
                            type="number" 
                            className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 text-slate-900 transition-all text-sm" 
                            value={formData.discount_value || 0} 
                            onChange={e => setFormData({...formData, discount_value: parseFloat(e.target.value)})} 
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Variation */}
                  <div className="bg-white p-5 md:p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
                    <h4 className="text-base font-bold text-slate-900">Variation</h4>
                    
                    <label className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-100 transition-all">
                      <div>
                        <span className="block font-bold text-slate-900 text-xs">Allow Customised Options</span>
                        <span className="text-[11px] text-slate-500">Enable unique hardware variations</span>
                      </div>
                      <button type="button" onClick={() => setFormData({...formData, is_customised: !formData.is_customised})}>
                        {formData.is_customised ? <ToggleRight size={26} className="text-slate-900" /> : <ToggleLeft size={26} className="text-slate-300" />}
                      </button>
                    </label>

                    {/* Flexible Product Variants Builder (Available for ALL Categories, Optional) */}
                    <div className="pt-4 border-t border-slate-100 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h5 className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                            <Layers size={14} className="text-slate-700" />
                            Product Variants (Optional)
                          </h5>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Add selectable options like Color, Size, Storage, Switch Type, etc. Leave empty if this product has no variants.
                          </p>
                        </div>
                      </div>

                      {/* Quick-add Variant Presets */}
                      <div className="flex flex-wrap items-center gap-2">
                        {['Color', 'Size', 'Storage', 'Switch Type'].map((preset) => {
                          const alreadyAdded = variantGroups.some(
                            (g) => g.name.trim().toLowerCase() === preset.toLowerCase()
                          );
                          return (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => addVariantGroup(preset)}
                              disabled={alreadyAdded}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <Plus size={12} />
                              {preset}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => addVariantGroup('')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-slate-900 text-white hover:bg-black transition-colors cursor-pointer"
                        >
                          <Plus size={12} />
                          Custom Variant
                        </button>
                      </div>

                      {/* Variant Groups List */}
                      {variantGroups.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-3 text-xs text-slate-500">
                          No variants configured — customers will purchase this product directly without selecting options.
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {variantGroups.map((group, groupIdx) => {
                            const draft = variantDrafts[groupIdx] || { label: '', priceDelta: '' };
                            return (
                              <div
                                key={groupIdx}
                                className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-3"
                              >
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    placeholder="Variant name (e.g. Color, Size, Material)"
                                    className="flex-1 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-slate-900"
                                    value={group.name}
                                    onChange={(e) => updateVariantGroupName(groupIdx, e.target.value)}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => removeVariantGroup(groupIdx)}
                                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                    title="Remove variant group"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>

                                {/* Added Options Pills */}
                                {group.options.length > 0 && (
                                  <div className="flex flex-wrap gap-2">
                                    {group.options.map((opt, optIdx) => (
                                      <span
                                        key={`${opt.label}-${optIdx}`}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-800 shadow-2xs"
                                      >
                                        <span>{opt.label}</span>
                                        {opt.price_delta !== undefined && opt.price_delta !== 0 && (
                                          <span className={`text-[10px] font-bold ${opt.price_delta > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                            ({opt.price_delta > 0 ? `+RM${opt.price_delta}` : `-RM${Math.abs(opt.price_delta)}`})
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => removeVariantOption(groupIdx, optIdx)}
                                          className="text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                                          title="Remove option"
                                        >
                                          <X size={12} />
                                        </button>
                                      </span>
                                    ))}
                                  </div>
                                )}

                                {/* Add Option Input Row */}
                                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                  <input
                                    type="text"
                                    placeholder={`Add ${group.name || 'variant'} option (e.g. Black, M, 1TB)...`}
                                    className="flex-1 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-slate-900"
                                    value={draft.label}
                                    onChange={(e) =>
                                      setVariantDrafts((prev) => ({
                                        ...prev,
                                        [groupIdx]: { ...draft, label: e.target.value },
                                      }))
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        addVariantOption(groupIdx);
                                      }
                                    }}
                                  />
                                  <input
                                    type="number"
                                    step="0.01"
                                    placeholder="Price +/- RM (0)"
                                    className="w-full sm:w-36 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-slate-900"
                                    value={draft.priceDelta}
                                    onChange={(e) =>
                                      setVariantDrafts((prev) => ({
                                        ...prev,
                                        [groupIdx]: { ...draft, priceDelta: e.target.value },
                                      }))
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        addVariantOption(groupIdx);
                                      }
                                    }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => addVariantOption(groupIdx)}
                                    className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold transition-colors shrink-0 cursor-pointer"
                                  >
                                    Add
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {(isDesktopOrLaptopCategory || Boolean(formData.is_prebuilt)) && (
                      <div className="pt-4 border-t border-slate-100 space-y-4 mt-4">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-3">1. SYSTEM SPECIFICATION</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {[
                            {l: 'DISPLAY / SCREEN', k: 'Display', placeholder: 'e.g. 15.6-inch, FHD (1920x1080) 144Hz'},
                            {l: 'PROCESSOR (CPU)', k: 'Processor', placeholder: 'e.g. AMD Ryzen™ 5 7535HS Processor'},
                            {l: 'MOTHERBOARD', k: 'Motherboard', placeholder: 'e.g. Gigabyte B850M C WIFI7'},
                            {l: 'COOLER', k: 'Cooler', placeholder: 'e.g. AMD Wraith Stealth / 360mm AIO Liquid Cooler'},
                            {l: 'MEMORY (RAM)', k: 'Memory', placeholder: 'e.g. 16GB DDR5 SO-DIMM, Max 64GB'},
                            {l: 'GRAPHICS (GPU)', k: 'Graphics', placeholder: 'e.g. AMD Radeon™ 660M'},
                            {l: 'STORAGE (SSD / HDD)', k: 'Storage', placeholder: 'e.g. 512GB M.2 NVMe PCIe 4.0 SSD'},
                            {l: 'PSU', k: 'PSU', placeholder: 'e.g. 650W 80+ Bronze (ATX 3.0)'},
                            {l: 'CASE', k: 'Case', placeholder: 'e.g. ATX Tempered Glass Mid-Tower'}
                          ].map(spec => (
                            <div key={spec.k}>
                              <label className="block text-[11px] font-bold text-slate-500 mb-1 uppercase tracking-wide">{spec.l}</label>
                              <input 
                                type="text"
                                placeholder={spec.placeholder}
                                className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-slate-900 transition-all placeholder:text-slate-400"
                                value={getSpecValue(spec.k)}
                                onChange={e => updateSpecField(spec.k, e.target.value)}
                              />
                            </div>
                          ))}
                        </div>

                        <div className="my-5 border-t border-slate-100"></div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-3 flex items-center gap-1.5">
                          <svg className="w-3.5 h-3.5 text-rose-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                          2. ADDITIONAL INFORMATION
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {[
                            {l: 'OPERATING SYSTEM', k: 'Operating System', placeholder: 'e.g. Windows 11 Home'},
                            {l: 'COLOR', k: 'Color', placeholder: 'e.g. Misty Grey / Eclipse Gray'},
                            {l: 'INCLUDED SOFTWARE', k: 'Included Software', placeholder: 'e.g. Microsoft Office Home 2024'},
                            {l: "WHAT'S INCLUDED?", k: 'Included Items', placeholder: 'e.g. Backpack, 65W Power Adapter'},
                            {l: 'SECURITY', k: 'Security', placeholder: 'e.g. Firmware TPM, Fingerprint'}
                          ].map(spec => (
                            <div key={spec.k}>
                              <label className="block text-[11px] font-bold text-slate-500 mb-1 uppercase tracking-wide">{spec.l}</label>
                              <input 
                                type="text"
                                placeholder={spec.placeholder}
                                className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-slate-900 transition-all placeholder:text-slate-400"
                                value={getSpecValue(spec.k)}
                                onChange={e => updateSpecField(spec.k, e.target.value)}
                              />
                            </div>
                          ))}
                        </div>

                        <div className="my-5 border-t border-slate-100"></div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-3 flex items-center gap-1.5">
                          <svg className="w-3.5 h-3.5 text-rose-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" /></svg>
                          3. ADDITIONAL SPECIFICATION / FEATURE SPECIFICATION
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                          {[
                            {l: 'TOTAL WEIGHT', k: 'Total Weight', placeholder: 'e.g. 1.60 kg'},
                            {l: 'BATTERY & CHARGING', k: 'Battery', placeholder: 'e.g. 50WHrs, 3-cell Li-ion'},
                            {l: 'PORTS & SLOTS', k: 'Ports', placeholder: 'e.g. 2x USB Type-C, 1x HDMI, 1x RJ45'},
                            {l: 'WEB CAMERA', k: 'Web Camera', placeholder: 'e.g. 720P HD camera'},
                            {l: 'KEYBOARD', k: 'Keyboard', placeholder: 'e.g. Backlit Chiclet Keyboard'},
                            {l: 'WIRELESS CONNECTIVITY', k: 'Wireless', placeholder: 'e.g. Wi-Fi 6E(802.11ax) (Dual band) 2*2 + Bluetooth® 5.3'}
                          ].map(spec => (
                            <div key={spec.k}>
                              <label className="block text-[11px] font-bold text-slate-500 mb-1 uppercase tracking-wide">{spec.l}</label>
                              {spec.k === 'Ports' || spec.k === 'Wireless' ? (
                                <textarea 
                                  rows={2}
                                  placeholder={spec.placeholder}
                                  className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-slate-900 transition-all placeholder:text-slate-400"
                                  value={getSpecValue(spec.k)}
                                  onChange={e => updateSpecField(spec.k, e.target.value)}
                                />
                              ) : (
                                <input 
                                  type="text"
                                  placeholder={spec.placeholder}
                                  className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-slate-900 transition-all placeholder:text-slate-400"
                                  value={getSpecValue(spec.k)}
                                  onChange={e => updateSpecField(spec.k, e.target.value)}
                                />
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Column */}
                <div className="space-y-5 md:space-y-6">
                  {/* Status & Visibility */}
                  <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-base font-bold text-slate-900">Product Status</h4>
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        (formData.status || 'published') === 'published'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-300'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${
                          (formData.status || 'published') === 'published' ? 'bg-emerald-500' : 'bg-slate-400'
                        }`} />
                        {(formData.status || 'published') === 'published' ? 'Published' : 'Unpublished'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-500">
                      Unpublished products are saved in the backend but completely hidden from customers on the website.
                    </p>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">Visibility</label>
                      <select 
                        className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 text-slate-900 transition-all text-sm font-semibold cursor-pointer"
                        value={formData.status || 'published'}
                        onChange={e => setFormData({ ...formData, status: e.target.value as 'published' | 'unpublished' })}
                      >
                        <option value="published">Published (Show on frontend)</option>
                        <option value="unpublished">Unpublished (Hide from frontend)</option>
                      </select>
                    </div>

                    <div className="pt-3 border-t border-slate-100 space-y-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                            Pre-built PC Section
                          </label>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                            Show this product in the Pre-built PC packages section.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(formData.is_prebuilt)}
                          onClick={() => setFormData({ ...formData, is_prebuilt: !formData.is_prebuilt })}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                            formData.is_prebuilt ? 'bg-rose-600' : 'bg-slate-200'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ${
                              formData.is_prebuilt ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                            New Arrivals
                          </label>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                            Show this product in the New Arrivals section on Home.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(formData.is_new_arrival)}
                          onClick={() => setFormData({ ...formData, is_new_arrival: !formData.is_new_arrival })}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                            formData.is_new_arrival ? 'bg-rose-600' : 'bg-slate-200'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ${
                              formData.is_new_arrival ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                            Best Sellers
                          </label>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                            Show this product in the Best Sellers section on Home.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(formData.is_best_seller)}
                          onClick={() => setFormData({ ...formData, is_best_seller: !formData.is_best_seller })}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                            formData.is_best_seller ? 'bg-rose-600' : 'bg-slate-200'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ${
                              formData.is_best_seller ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                            Featured Promotion Deal
                          </label>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                            Show this product in the Featured Promotion Deals section on Home.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(formData.is_Promo)}
                          onClick={() => setFormData({ ...formData, is_Promo: !formData.is_Promo })}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                            formData.is_Promo ? 'bg-rose-600' : 'bg-slate-200'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ${
                              formData.is_Promo ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Organization */}
                  <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
                    <h4 className="text-base font-bold text-slate-900">Organization</h4>
                    
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">Main Category</label>
                      <select 
                        className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 text-slate-900 transition-all appearance-none text-sm"
                        value={formData.category_id || ''}
                        onChange={e => setFormData({...formData, category_id: e.target.value, subcategory_id: ''})}
                        required
                      >
                        <option value="">Select Category</option>
                        {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">Sub-category</label>
                      <select 
                        className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 text-slate-900 transition-all appearance-none disabled:bg-slate-50 disabled:text-slate-400 text-sm"
                        value={formData.subcategory_id || ''}
                        onChange={e => {
                          const subId = e.target.value;
                          const sub = subCategories.find(s => s.id === subId);
                          const isDDRCategory = sub && ['ram', 'motherboard', 'processor'].includes(sub.name.toLowerCase());
                          setFormData({
                            ...formData, 
                            subcategory_id: subId,
                            ddr_type: isDDRCategory ? formData.ddr_type : ''
                          });
                        }}
                        disabled={!formData.category_id || availableSubCategories.length === 0}
                      >
                        <option value="">No Sub-category</option>
                        {availableSubCategories.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">Manufacturer</label>
                      <select 
                        className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 text-slate-900 transition-all appearance-none text-sm"
                        value={formData.brand_id || ''}
                        onChange={e => setFormData({...formData, brand_id: e.target.value})}
                        required
                      >
                        <option value="">Brand</option>
                        {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                      </select>
                    </div>
                  </div>

                  {/* Inventory & Tags */}
                  <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
                    <h4 className="text-base font-bold text-slate-900">Inventory</h4>
                    
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">Initial Stock</label>
                      <input 
                        type="number" 
                        disabled={!!editingId}
                        className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 text-slate-900 transition-all disabled:bg-slate-50 disabled:text-slate-400 text-sm" 
                        required 
                        value={formData.stock || 0} 
                        onChange={e => setFormData({...formData, stock: parseInt(e.target.value)})} 
                      />
                      {editingId && (
                        <p className="text-[11px] text-slate-500 mt-1.5">
                          Use the Stock Take Module to adjust inventory.
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">Stock Unit</label>
                      <select 
                        className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 text-slate-900 transition-all appearance-none text-sm"
                        value={formData.unit_id || ''}
                        onChange={e => setFormData({...formData, unit_id: e.target.value})}
                        required
                      >
                        <option value="">Select Unit</option>
                        {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                      </select>
                    </div>

                    {showDDRDropdown && (
                      <div className="animate-in fade-in slide-in-from-top-2 duration-300">
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">Memory Standard (DDR)</label>
                        <select 
                          className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 text-slate-900 transition-all appearance-none text-sm"
                          value={formData.ddr_type || ''}
                          onChange={e => setFormData({...formData, ddr_type: e.target.value as any})}
                          required
                        >
                          <option value="">Select DDR Type</option>
                          <option value="DDR4">DDR4</option>
                          <option value="DDR5">DDR5</option>
                        </select>
                      </div>
                    )}
                  </div>

                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Bottom Batch Action Bar */}
      {selectedIds.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-950/95 backdrop-blur-md text-white border border-slate-800 rounded-full py-2.5 px-5 shadow-2xl flex items-center gap-3.5 sm:gap-4 animate-in fade-in slide-in-from-bottom-5 duration-200 max-w-[90vw]">
          <div className="flex items-center gap-2 text-xs font-semibold shrink-0">
            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-white flex items-center justify-center text-[10px] font-black">
              {selectedIds.length}
            </span>
            <span className="hidden sm:inline">Selected</span>
          </div>

          <div className="h-4 w-px bg-slate-800 shrink-0" />

          {filteredProducts.length > selectedIds.length && (
            <button
              type="button"
              onClick={selectAllFiltered}
              className="text-xs text-sky-400 hover:text-sky-300 font-medium whitespace-nowrap hidden sm:inline"
            >
              Select all {filteredProducts.length}
            </button>
          )}

          <button
            type="button"
            onClick={clearSelection}
            className="text-xs text-slate-400 hover:text-white font-medium whitespace-nowrap"
          >
            Clear
          </button>

          <button
            type="button"
            onClick={() => setShowBatchDeleteModal(true)}
            className="px-4 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-full text-xs font-bold flex items-center gap-1.5 shadow-md shadow-rose-600/30 transition-all shrink-0"
          >
            <Trash2 size={13} />
            <span>Delete Selected ({selectedIds.length})</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default ProductManagement;
