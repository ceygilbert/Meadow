
import React, { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { 
  ShoppingCart, 
  ArrowLeft, 
  Plus, 
  Minus, 
  Heart, 
  ShieldCheck, 
  Zap, 
  Truck, 
  Cpu, 
  Loader2, 
  AlertCircle,
  ArrowRight,
  ChevronRight,
  Star,
  CheckCircle,
  Menu,
  X,
  // Fix: Added missing ArrowUpRight import used in the navigation menu
  ArrowUpRight,
  Search,
  User as UserIcon,
  Facebook,
  Instagram,
  Eye,
  Package,
  Monitor,
  Maximize,
  HardDrive,
  Database,
  Shield,
  Wifi,
  FileText,
  Clock,
  RotateCcw,
  Wrench,
  CircuitBoard,
  Fan,
  PcCase
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { supabase } from '../../lib/supabase';
import Breadcrumbs from '../../components/Breadcrumbs';
import PublicNavbar from '../../components/PublicNavbar';
import Footer from '../../components/Footer';
import MeadowLoader from '../../components/MeadowLoader';
import SidebarCart from '../../components/SidebarCart';
import { useCart } from '../../lib/CartContext';
import { useWishlist } from '../../lib/WishlistContext';
import { Product, Brand, Category, Profile, isProductPublished } from '../../types';
import {
  buildCartLineId,
  calculateVariantPriceDelta,
  formatSelectedVariants,
  getProductVariants,
} from '../../lib/variants';

interface CartItem extends Product {
  quantity: number;
}

import { useAuth } from '../../lib/AuthContext';

const ProductDetails: React.FC = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { isInWishlist, toggleWishlist } = useWishlist();
  const [product, setProduct] = useState<Product | null>(null);
  const [brand, setBrand] = useState<Brand | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  const [subcategory, setSubcategory] = useState<any | null>(null);
  const [relatedProducts, setRelatedProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [isAdded, setIsAdded] = useState(false);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [viewingCount, setViewingCount] = useState(() => Math.floor(Math.random() * 21) + 12);
  const [activeDetailTab, setActiveDetailTab] = useState<'product' | 'warranty'>('product');
  const [activeImage, setActiveImage] = useState<string>('');

  const productImages = useMemo(() => {
    if (!product) return [];
    const imgs: string[] = [];
    const rawImages = (product as any).images || product.specs?.images;
    if (Array.isArray(rawImages)) {
      imgs.push(...rawImages.filter(Boolean));
    } else if (typeof rawImages === 'string') {
      try {
        const parsed = JSON.parse(rawImages);
        if (Array.isArray(parsed)) imgs.push(...parsed.filter(Boolean));
      } catch {
        imgs.push(...rawImages.split(',').map((s: string) => s.trim()).filter(Boolean));
      }
    }
    if (product.image_url && !imgs.includes(product.image_url)) {
      imgs.unshift(product.image_url);
    }
    return imgs.length > 0 ? imgs : (product.image_url ? [product.image_url] : []);
  }, [product]);

  useEffect(() => {
    if (productImages.length > 0) {
      setActiveImage(productImages[0]);
    } else if (product?.image_url) {
      setActiveImage(product.image_url);
    }
  }, [productImages, product?.image_url]);

  const productVariants = useMemo(() => getProductVariants(product), [product]);

  useEffect(() => {
    if (productVariants.length > 0) {
      const defaults: Record<string, string> = {};
      productVariants.forEach((grp) => {
        if (grp.options.length > 0) {
          defaults[grp.name] = grp.options[0].label;
        }
      });
      setSelectedVariants(defaults);
    } else {
      setSelectedVariants({});
    }
  }, [productVariants]);

  const variantPriceDelta = useMemo(
    () => calculateVariantPriceDelta(productVariants, selectedVariants),
    [productVariants, selectedVariants]
  );

  const selectedColorVariant = useMemo(() => {
    const colorEntry = Object.entries(selectedVariants).find(([k]) => {
      const lower = k.trim().toLowerCase();
      return lower === 'color' || lower === 'colour';
    });
    return colorEntry ? colorEntry[1] : '';
  }, [selectedVariants]);

  useEffect(() => {
    setViewingCount(Math.floor(Math.random() * 21) + 12);
  }, [slug]);

  const getEstimatedDelivery = () => {
    const start = new Date();
    start.setDate(start.getDate() + 4);
    const end = new Date();
    end.setDate(end.getDate() + 7);
    const startStr = start.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
    const endStr = end.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
    return `${startStr} - ${endStr}`;
  };

  const isDesktopOrLaptop = useMemo(() => {
    if (!product) return false;
    if (product.is_prebuilt) return true;
    const catName = (category?.name || '').toLowerCase();
    const subName = (subcategory?.name || '').toLowerCase();
    const prodName = (product.name || '').toLowerCase();

    const targetCategories = ['laptop', 'laptops', 'desktop', 'desktops'];
    const isCatMatch = targetCategories.some(tc => catName.includes(tc) || subName.includes(tc));
    const isNameMatch = prodName.includes('laptop') || prodName.includes('desktop');

    return isCatMatch || isNameMatch;
  }, [product, category, subcategory]);

  const parsedSpecs = useMemo(() => {
    if (!product?.specs) return null;
    if (typeof product.specs === 'string') {
      try {
        const parsed = JSON.parse(product.specs);
        return parsed && typeof parsed === 'object' ? parsed : null;
      } catch {
        return null;
      }
    }
    return typeof product.specs === 'object' ? product.specs : null;
  }, [product?.specs]);

  const getSpec = (keys: string[]): string | null => {
    if (!parsedSpecs) return null;
    for (const k of keys) {
      const raw = parsedSpecs[k];
      if (raw !== null && raw !== undefined) {
        const trimmed = String(raw).trim();
        if (trimmed.length > 0) {
          return trimmed;
        }
      }
    }
    return null;
  };

  const sysDisplay = getSpec(['Display', 'display', 'Screen', 'screen']);
  const sysProcessor = getSpec(['Processor', 'processor', 'CPU', 'cpu']);
  const sysMotherboard = getSpec(['Motherboard', 'motherboard', 'Mobo', 'mobo']);
  const sysCooler = getSpec(['Cooler', 'cooler', 'CPU Cooler', 'Cooling', 'cooling']);
  const sysMemory = getSpec(['Memory', 'memory', 'RAM', 'ram']);
  const sysGraphics = getSpec(['Graphics', 'graphics', 'GPU', 'gpu']);
  const sysStorage = getSpec(['Storage', 'storage', 'SSD', 'ssd']);
  const sysPsu = getSpec(['PSU', 'psu', 'Power Supply', 'power_supply', 'Power Supply Unit']);
  const sysCase = getSpec(['Case', 'case', 'Chassis', 'chassis']);

  const addOS = getSpec(['Operating System', 'OS', 'os']);
  const addColor = (selectedColorVariant && selectedColorVariant.trim()) || getSpec(['Color', 'color']);
  const addSoftware = getSpec(['Included Software', 'Software', 'software']);
  const addIncluded = getSpec(['Included Items', 'Whats Included', "What's Included?", 'Included', 'included']);
  const addSecurity = getSpec(['Security', 'security']);

  const featWeight = getSpec(['Total Weight', 'Weight', 'weight']);
  const featBattery = getSpec(['Battery & Charging', 'Battery', 'battery']);
  const featPorts = getSpec(['Ports & Slots', 'Ports', 'ports']);
  const featCamera = getSpec(['Web Camera', 'Camera', 'camera', 'Webcam']);
  const featKeyboard = getSpec(['Keyboard', 'keyboard']);
  const featWireless = getSpec(['Wireless Connectivity', 'Wireless', 'wireless']);

  const hasSystemSpecs = Boolean(
    sysDisplay ||
    sysProcessor ||
    sysMotherboard ||
    sysCooler ||
    sysMemory ||
    sysGraphics ||
    sysStorage ||
    sysPsu ||
    sysCase
  );
  const hasAdditionalInfo = Boolean(addOS || addColor || addSoftware || addIncluded || addSecurity);
  const hasFeatureSpecs = Boolean(featWeight || featBattery || featPorts || featCamera || featKeyboard || featWireless);
  const hasAnySpecs = hasSystemSpecs || hasAdditionalInfo || hasFeatureSpecs;

  // Shared UI States (Synced with Home)
  const {
    cart,
    cartCount,
    isCartOpen,
    setIsCartOpen,
    addToCart: addProductToCart,
    updateQuantity,
    removeFromCart
  } = useCart();

  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 50);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    fetchProductData();
  }, [slug]);

  const PREBUILT_FALLBACK_PRODUCTS: Record<string, Product> = {
    'unbeatable-rtx-combo': {
      id: 'd1000000-0000-0000-0000-000000000001',
      name: 'Unbeatable RTX Combo',
      slug: 'unbeatable-rtx-combo',
      category_id: '14f5d7d2-4e87-4b71-bb56-63a3a77d5c9a',
      subcategory_id: 'ab7eb263-7eb9-415d-a5e6-a73bed5230bc',
      brand_id: '64430d26-e138-4423-b3b5-63772e5fd047',
      unit_id: '67f3a75f-2ea1-482f-90e2-3f8d69bf7fbc',
      price: 2399,
      discount_type: 'none',
      discount_value: 0,
      stock: 20,
      image_url: '/assets/builds/unbeatable-rtx-combo.png',
      description: 'Built for everyday 1080p gaming and smooth daily computing. Powered by the AMD Ryzen 5 7500F 6-Core processor paired with NVIDIA GeForce RTX 3050 graphics, 16GB high-speed RAM, and a fast 1TB NVMe SSD.',
      additional_details: [
        '**AMD Ryzen 5 7500F 6-Core Processor** - High-efficiency Zen 4 architecture with 6 cores and 12 threads delivering responsive gaming and multitasking performance.',
        '**NVIDIA GeForce RTX 3050 Graphics** - Dedicated Ray Tracing Cores and NVIDIA DLSS support for smooth 1080p esports and modern gaming titles.',
        '**16GB High-Speed Memory & 1TB NVMe SSD** - Fast system responsiveness, quick game load times, and generous storage space for your library and work files.',
        '**High-Airflow ARGB Tempered Glass Chassis** - Engineered for cool, quiet operation with multi-fan ARGB airflow and clean professional cable management.',
        '**Plug & Play Ready with Full Local Warranty** - Stress-tested by Meadow Computer technicians and backed by up to 3 years component warranty.'
      ].join('\n\n'),
      ddr_type: 'DDR5',
      specs: {
        status: 'published',
        SKU: 'MDW-PC-RTXCOMBO',
        tagline: 'Everyday gaming',
        cpu: 'AMD Ryzen 5 7500F',
        gpu: 'NVIDIA GeForce RTX 3050',
        ram: '16GB RAM',
        ssd: '1TB SSD',
        Processor: 'AMD Ryzen™ 5 7500F Processor (6 Cores / 12 Threads, up to 5.0GHz, 32MB L3 Cache)',
        Graphics: 'NVIDIA® GeForce RTX™ 3050 Dedicated Graphics (DLSS & Ray Tracing Support)',
        Display: 'Supports up to 4x Displays via DisplayPort™ 1.4a & HDMI® 2.1 (Monitor Sold Separately)',
        Memory: '16GB DDR5 High-Speed Dual-Channel Memory (Expandable up to 64GB)',
        Storage: '1TB M.2 NVMe™ PCIe® Gen4 SSD',
        Security: 'Firmware TPM 2.0 (Windows 11 Ready)',
        'Operating System': 'Windows 11 Home',
        Color: 'Matte Black ARGB',
        'Included Software': 'Windows 11 Drivers & System Utilities Pre-installed',
        Included: 'Power Cord, Wi-Fi Antenna, Component Warranty Documentation',
        'Total Weight': '7.80 kg',
        Battery: '550W 80+ Certified Power Supply Unit (PSU)',
        Ports: '1x USB 3.2 Gen 2 Type-C, 4x USB 3.2 Gen 1 Type-A, 2x USB 2.0, 1x Gigabit LAN RJ45, 3x Audio Jacks, HDMI & DisplayPort',
        Camera: 'N/A (External Webcam Supported)',
        Keyboard: 'N/A (Desktop System Unit Only)',
        Wireless: 'Wi-Fi 6 (802.11ax) + Bluetooth 5.2 Ready'
      },
      is_custom_build: true,
      is_customised: false,
      is_featured: true,
      is_Promo: false,
      created_at: new Date().toISOString()
    },
    'level-0-amd': {
      id: 'd1000000-0000-0000-0000-000000000002',
      name: 'Level 0 AMD',
      slug: 'level-0-amd',
      category_id: '14f5d7d2-4e87-4b71-bb56-63a3a77d5c9a',
      subcategory_id: 'ab7eb263-7eb9-415d-a5e6-a73bed5230bc',
      brand_id: '64430d26-e138-4423-b3b5-63772e5fd047',
      unit_id: '67f3a75f-2ea1-482f-90e2-3f8d69bf7fbc',
      price: 3299,
      discount_type: 'none',
      discount_value: 0,
      stock: 15,
      image_url: '/assets/builds/level-0-amd.png',
      description: 'Designed for modern gaming and everyday productivity. Featuring the AMD Ryzen 5 7500F processor paired with next-generation NVIDIA GeForce RTX 5050 graphics, 16GB DDR5 memory, and a 1TB PCIe NVMe SSD.',
      additional_details: [
        '**AMD Ryzen 5 7500F Processor** - 6-core / 12-thread Zen 4 processor built for high frame rates and responsive creator workflows.',
        '**NVIDIA GeForce RTX 5050 Graphics** - Next-gen Blackwell architecture with DLSS 4 Multi Frame Generation and enhanced Ray Tracing performance.',
        '**16GB DDR5 Memory & 1TB NVMe SSD** - High-bandwidth DDR5 memory paired with a 1TB NVMe SSD for rapid bootups and seamless game loading.',
        '**Optimized Multi-Fan Thermal Design** - High-airflow mesh chassis with synchronized ARGB cooling fans to keep temperatures low under load.',
        '**Professionally Assembled & Tested** - Built, cable-managed, and burn-in tested by Meadow Computer specialists with full local warranty support.'
      ].join('\n\n'),
      ddr_type: 'DDR5',
      specs: {
        status: 'published',
        SKU: 'MDW-PC-LVL0AMD',
        tagline: 'Gaming & everyday tasks',
        cpu: 'AMD Ryzen 5 7500F',
        gpu: 'NVIDIA GeForce RTX 5050',
        ram: '16GB RAM',
        ssd: '1TB SSD',
        Processor: 'AMD Ryzen™ 5 7500F Processor (6 Cores / 12 Threads, up to 5.0GHz, 32MB L3 Cache)',
        Graphics: 'NVIDIA® GeForce RTX™ 5050 Dedicated Graphics (DLSS 4 & Ray Tracing)',
        Display: 'Supports up to 4x 4K Displays via DisplayPort™ 2.1 & HDMI® 2.1b (Monitor Sold Separately)',
        Memory: '16GB DDR5-5600 Dual-Channel Memory (Expandable up to 64GB)',
        Storage: '1TB M.2 NVMe™ PCIe® Gen4 SSD (Extra M.2 Slot Available)',
        Security: 'Firmware TPM 2.0 (Windows 11 Ready)',
        'Operating System': 'Windows 11 Home',
        Color: 'Stealth Black ARGB',
        'Included Software': 'Windows 11 Drivers & System Utilities Pre-installed',
        Included: 'Power Cord, Wi-Fi Antenna, Component Warranty Documentation',
        'Total Weight': '8.20 kg',
        Battery: '650W 80+ Bronze Certified Power Supply Unit (PSU)',
        Ports: '1x USB 3.2 Gen 2 Type-C, 4x USB 3.2 Gen 1 Type-A, 2x USB 2.0, 1x 2.5GbE LAN RJ45, 3x Audio Jacks, HDMI & DisplayPort',
        Camera: 'N/A (External Webcam Supported)',
        Keyboard: 'N/A (Desktop System Unit Only)',
        Wireless: 'Wi-Fi 6 (802.11ax) + Bluetooth 5.3 Ready'
      },
      is_custom_build: true,
      is_customised: false,
      is_featured: true,
      is_Promo: false,
      created_at: new Date().toISOString()
    },
    'level-1-amd': {
      id: 'd1000000-0000-0000-0000-000000000003',
      name: 'Level 1 AMD',
      slug: 'level-1-amd',
      category_id: '14f5d7d2-4e87-4b71-bb56-63a3a77d5c9a',
      subcategory_id: 'ab7eb263-7eb9-415d-a5e6-a73bed5230bc',
      brand_id: '64430d26-e138-4423-b3b5-63772e5fd047',
      unit_id: '67f3a75f-2ea1-482f-90e2-3f8d69bf7fbc',
      price: 3999,
      discount_type: 'none',
      discount_value: 0,
      stock: 12,
      image_url: '/assets/builds/level-1-amd.png',
      description: 'High-performance gaming and heavy multitasking powerhouse. Equipped with the AMD Ryzen 5 7500F processor, NVIDIA GeForce RTX 5060 graphics, 32GB DDR5 RAM, and a 1TB PCIe 4.0 NVMe SSD in a signature white panoramic showcase chassis.',
      additional_details: [
        '**AMD Ryzen 5 7500F Processor** - High-clock 6-core / 12-thread Zen 4 architecture engineered for competitive gaming, streaming, and content creation.',
        '**NVIDIA GeForce RTX 5060 Graphics** - High-FPS 1080p and 1440p gaming performance powered by NVIDIA Blackwell architecture and DLSS 4.',
        '**32GB Dual-Channel DDR5 RAM & 1TB Gen4 NVMe SSD** - Double the memory capacity for effortless multitasking, streaming, and demanding modern titles.',
        '**Panoramic White ARGB Showcase Build** - Clean white Dual-Chamber tempered glass aesthetic with high-static-pressure ARGB cooling fans.',
        '**Meadow Precision Assembly & Warranty** - Individually stress-tested, BIOS-tuned, and backed by official manufacturer warranties.'
      ].join('\n\n'),
      ddr_type: 'DDR5',
      specs: {
        status: 'published',
        SKU: 'MDW-PC-LVL1AMD',
        tagline: 'Gaming & multitasking',
        cpu: 'AMD Ryzen 5 7500F',
        gpu: 'NVIDIA GeForce RTX 5060',
        ram: '32GB RAM',
        ssd: '1TB SSD',
        Processor: 'AMD Ryzen™ 5 7500F Processor (6 Cores / 12 Threads, up to 5.0GHz, 32MB L3 Cache)',
        Graphics: 'NVIDIA® GeForce RTX™ 5060 Dedicated Graphics (DLSS 4 & Full Ray Tracing)',
        Display: 'Supports up to 4x 4K Displays via DisplayPort™ 2.1 & HDMI® 2.1b (Monitor Sold Separately)',
        Memory: '32GB (2×16GB) DDR5-6000 Dual-Channel RGB Memory',
        Storage: '1TB M.2 NVMe™ PCIe® Gen4 SSD (Extra M.2 Slot Available)',
        Security: 'Firmware TPM 2.0 (Windows 11 Ready)',
        'Operating System': 'Windows 11 Home',
        Color: 'Frost White ARGB',
        'Included Software': 'Windows 11 Drivers & System Utilities Pre-installed',
        Included: 'Power Cord, Wi-Fi Antenna, Component Warranty Documentation',
        'Total Weight': '8.60 kg',
        Battery: '650W 80+ Bronze Certified Power Supply Unit (PSU)',
        Ports: '1x USB 3.2 Gen 2 Type-C, 4x USB 3.2 Gen 1 Type-A, 2x USB 2.0, 1x 2.5GbE LAN RJ45, 3x Audio Jacks, HDMI & DisplayPort',
        Camera: 'N/A (External Webcam Supported)',
        Keyboard: 'N/A (Desktop System Unit Only)',
        Wireless: 'Wi-Fi 6E (802.11ax) + Bluetooth 5.3 Ready'
      },
      is_custom_build: true,
      is_customised: false,
      is_featured: true,
      is_Promo: false,
      created_at: new Date().toISOString()
    }
  };

  const fetchProductData = async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    try {
      let prodData = null;
      const { data, error: prodError } = await supabase
        .from('products')
        .select('*')
        .eq('slug', slug)
        .maybeSingle();

      if (data) {
        prodData = data;
      } else if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug)) {
        const { data: byId } = await supabase
          .from('products')
          .select('*')
          .eq('id', slug)
          .maybeSingle();
        if (byId) prodData = byId;
      }

      if (!prodData) {
        const fallbackBySlug = PREBUILT_FALLBACK_PRODUCTS[slug];
        const fallbackById = Object.values(PREBUILT_FALLBACK_PRODUCTS).find((p) => p.id === slug);
        if (fallbackBySlug || fallbackById) {
          prodData = fallbackBySlug || fallbackById || null;
        }
      }

      if (prodError && !prodData) throw prodError;
      if (!prodData || !isProductPublished(prodData)) {
        throw new Error("This product is currently unpublished or unavailable.");
      }

      setProduct(prodData);

      const [brandRes, catRes, subCatRes, relatedRes] = await Promise.all([
        prodData.brand_id ? supabase.from('brands').select('*').eq('id', prodData.brand_id).maybeSingle() : Promise.resolve({ data: null }),
        prodData.category_id ? supabase.from('categories').select('*').eq('id', prodData.category_id).maybeSingle() : Promise.resolve({ data: null }),
        prodData.subcategory_id ? supabase.from('subcategories').select('*').eq('id', prodData.subcategory_id).maybeSingle() : Promise.resolve({ data: null }),
        prodData.category_id ? supabase.from('products').select('*').eq('category_id', prodData.category_id).neq('id', prodData.id).limit(6) : Promise.resolve({ data: [] })
      ]);

      if (brandRes.data) {
        setBrand(brandRes.data);
      } else if (prodData.slug in PREBUILT_FALLBACK_PRODUCTS) {
        setBrand({ id: '64430d26-e138-4423-b3b5-63772e5fd047', name: 'AMD', logo_url: '', created_at: '' });
      }
      if (catRes.data) {
        setCategory(catRes.data);
      } else if (prodData.slug in PREBUILT_FALLBACK_PRODUCTS) {
        setCategory({ id: '14f5d7d2-4e87-4b71-bb56-63a3a77d5c9a', name: 'Desktop', slug: 'desktop', created_at: '' });
      }
      if (subCatRes.data) {
        setSubcategory(subCatRes.data);
      } else if (prodData.slug in PREBUILT_FALLBACK_PRODUCTS) {
        setSubcategory({ id: 'ab7eb263-7eb9-415d-a5e6-a73bed5230bc', name: 'Gaming Desktop', slug: 'gaming-desktop', category_id: '14f5d7d2-4e87-4b71-bb56-63a3a77d5c9a' });
      }
      if (relatedRes.data) setRelatedProducts(relatedRes.data.filter(isProductPublished));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const calculateDiscountedPrice = (price: number, type: string, value: number) => {
    if (type === 'percentage') return price * (1 - value / 100);
    if (type === 'fixed') return Math.max(0, price - value);
    return price;
  };

  const buildCartPayload = () => {
    if (!product) return null;
    const hasVariants = productVariants.length > 0 && Object.keys(selectedVariants).length > 0;
    const adjustedBasePrice = Math.max(0, Number(product.price || 0) + variantPriceDelta);
    const variantSummary = hasVariants ? formatSelectedVariants(selectedVariants) : undefined;
    return {
      ...product,
      id: buildCartLineId(product.id, hasVariants ? selectedVariants : null),
      product_id: product.id,
      price: adjustedBasePrice,
      selected_variants: hasVariants ? { ...selectedVariants } : undefined,
      variant: variantSummary,
      color: selectedColorVariant || undefined,
    };
  };

  const addToCart = () => {
    const payload = buildCartPayload();
    if (!payload) return;
    addProductToCart(payload, quantity);
    setIsAdded(true);
    setTimeout(() => setIsAdded(false), 2000);
  };

  const handleBuyNow = () => {
    const payload = buildCartPayload();
    if (!payload) return;
    addProductToCart(payload, quantity);
    navigate('/checkout-light');
  };

  if (loading) {
    return <MeadowLoader />;
  }

  if (error || !product) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-white p-10 text-center">
        <AlertCircle className="text-rose-500 mb-6" size={64} strokeWidth={1} />
        <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tighter mb-4">Product Not Found</h2>
        <button onClick={() => navigate('/')} className="px-10 py-4 bg-slate-900 text-white rounded-full font-black text-[11px] uppercase tracking-widest hover:scale-105 transition-all shadow-xl flex items-center gap-2">
           <ArrowLeft size={16} /> Return to Terminal
        </button>
      </div>
    );
  }

  const effectiveBasePrice = Math.max(0, Number(product.price || 0) + variantPriceDelta);
  const finalPrice = calculateDiscountedPrice(effectiveBasePrice, product.discount_type, product.discount_value);

  return (
    <div className="min-h-screen bg-white text-slate-900 font-sans selection:bg-red-100 selection:text-red-900 overflow-x-hidden">
      
      <PublicNavbar
        user={user}
        profile={profile}
        cartCount={cartCount}
        onOpenAuth={() => navigate('/customer/login')}
        onOpenCart={() => setIsCartOpen(true)}
        scrolled={scrolled}
      />

      {/* Product Content */}
      <main className="pt-24 md:pt-36 pb-20 px-4 md:px-10 max-w-[1440px] mx-auto">
        <Breadcrumbs 
          className="mb-8"
          items={[
            ...(category ? [{ label: category.name, path: `/products?category=${category.slug}` }] : []),
            ...(subcategory ? [{ label: subcategory.name, path: `/products?category=${category?.slug}&subcategory=${subcategory.slug}` }] : []),
            { label: product.name }
          ]}
        />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 md:gap-20 items-start">
          
          {/* Visual Showcase (Left - 6 Columns) */}
          <div className="lg:col-span-6 space-y-6 animate-in fade-in slide-in-from-left duration-700">
             <div className="w-full flex items-center justify-center relative group py-2 md:py-4">
                <img 
                  src={activeImage || product.image_url || undefined} 
                  className="w-full max-h-[520px] sm:max-h-[580px] lg:max-h-[640px] object-contain transition-transform duration-700 group-hover:scale-[1.03]" 
                  alt={product.name} 
                />
                <div className="absolute top-2 left-2">
                   <div className="px-4 py-2 bg-white/95 backdrop-blur-xl border border-slate-200/80 rounded-full flex items-center gap-3 shadow-sm">
                      <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></div>
                      <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">Stock Verified</span>
                   </div>
                </div>
                {product.discount_type !== 'none' && (
                  <div className="absolute top-2 right-2">
                     <div className="w-12 h-12 md:w-14 md:h-14 bg-red-600 text-white rounded-full flex items-center justify-center font-black text-[10px] uppercase tracking-widest shadow-xl rotate-12">
                        Sale
                     </div>
                  </div>
                )}
             </div>

             {productImages.length > 1 && (
               <div className="flex flex-wrap justify-center gap-3 md:gap-4">
                  {productImages.map((imgUrl, i) => (
                     <button
                       key={i}
                       type="button"
                       onClick={() => setActiveImage(imgUrl)}
                       className={`aspect-square w-[76px] sm:w-[88px] md:w-[96px] bg-white rounded-xl border p-2 flex items-center justify-center transition-all cursor-pointer ${
                         activeImage === imgUrl 
                           ? 'border-slate-900 ring-2 ring-slate-900/15 shadow-sm opacity-100' 
                           : 'border-slate-200/80 opacity-60 hover:opacity-100 hover:border-slate-400'
                       }`}
                     >
                        <img src={imgUrl} alt={`Thumbnail ${i + 1}`} className="w-full h-full object-contain" />
                     </button>
                  ))}
               </div>
             )}
          </div>

          {/* Product Info (Right - 6 Columns) */}
          <div className="lg:col-span-6 space-y-6 md:sticky md:top-36 animate-in fade-in slide-in-from-right duration-700">
             
             {/* Currently viewing banner */}
             <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-800">
                <Eye size={20} className="text-slate-900 shrink-0" />
                <span>Currently {viewingCount} people are viewing this product.</span>
             </div>

             {/* Title, Category & Price */}
             <div className="space-y-3">
                <div className="flex items-center gap-3">
                   <span className="text-[11px] font-black uppercase tracking-[0.3em] text-red-600">{category?.name || 'Hardware'}</span>
                   <div className="w-1 h-1 bg-slate-200 rounded-full"></div>
                   <span className="text-[11px] font-black uppercase tracking-[0.3em] text-slate-400">{brand?.name || 'Meadow IT'}</span>
                </div>
                <h1 className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight uppercase leading-[1.2]">
                   {product.name}
                </h1>
                <div className="flex items-baseline gap-4 pt-1">
                   <span className="text-2xl lg:text-3xl font-black text-slate-900 tracking-tight">RM{finalPrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                   {product.discount_type !== 'none' && (
                     <span className="text-lg font-bold text-slate-300 line-through">RM{effectiveBasePrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                   )}
                </div>
             </div>

             {/* Description summary */}
             <p className="text-sm text-slate-600 font-medium leading-relaxed">
                {product.description || `${product.name} features high-performance components, optimized thermal cooling, and precision engineering. Ideal for gaming, professional workstations, and high-performance custom desktop systems.`}
             </p>

             {/* Rating */}
             <div className="flex items-center gap-2 pt-1">
                <div className="flex text-amber-400 gap-0.5">
                   {[...Array(5)].map((_, i) => (
                     <Star key={i} size={16} className="text-amber-400 fill-amber-400/20" />
                   ))}
                </div>
                <span className="text-sm font-semibold text-slate-700 ml-1">No reviews</span>
             </div>

             {/* Flexible Variant Selectors - only shown if product has variants configured */}
             {productVariants.length > 0 && (
                <div className="space-y-4 pt-2">
                   {productVariants.map((group) => {
                      const activeChoice = selectedVariants[group.name] || '';
                      return (
                         <div key={group.name} className="space-y-2.5">
                            <label className="text-sm font-bold text-slate-900 flex items-center gap-2">
                               <span>{group.name}:</span>
                               {activeChoice && (
                                  <span className="text-xs font-semibold text-slate-500">{activeChoice}</span>
                               )}
                            </label>
                            <div className="flex flex-wrap items-center gap-2.5">
                               {group.options.map((opt) => {
                                  const isSelected = activeChoice === opt.label;
                                  const hasDelta = opt.price_delta !== undefined && opt.price_delta !== 0;
                                  return (
                                     <button
                                        key={opt.label}
                                        type="button"
                                        onClick={() =>
                                           setSelectedVariants((prev) => ({
                                              ...prev,
                                              [group.name]: opt.label,
                                           }))
                                        }
                                        className={`px-5 py-2.5 rounded-xl font-bold text-sm transition-all border-2 cursor-pointer flex items-center gap-1.5 ${
                                           isSelected
                                              ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                                              : 'border-slate-200/80 bg-white text-slate-700 hover:border-slate-400'
                                        }`}
                                     >
                                        <span>{opt.label}</span>
                                        {hasDelta && (
                                           <span
                                              className={`text-[11px] font-semibold ${
                                                 isSelected ? 'text-slate-300' : 'text-slate-400'
                                              }`}
                                           >
                                              ({opt.price_delta! > 0 ? `+RM${opt.price_delta}` : `-RM${Math.abs(opt.price_delta!)}`})
                                           </span>
                                        )}
                                     </button>
                                  );
                               })}
                            </div>
                         </div>
                      );
                   })}
                </div>
             )}

             {/* Quantity & Action Buttons */}
             <div className="space-y-3 pt-2">
                <label className="text-sm font-bold text-slate-900 block">Quantity</label>
                <div className="flex items-center gap-3">
                   <div className="flex items-center bg-slate-100 rounded-xl px-4 py-3 justify-between w-32 border border-slate-200/60 shrink-0">
                      <button onClick={() => setQuantity(Math.max(1, quantity - 1))} className="text-slate-500 hover:text-slate-900 transition-colors font-bold"><Minus size={16} /></button>
                      <span className="font-extrabold text-base text-slate-900">{quantity}</span>
                      <button onClick={() => setQuantity(Math.min(product.stock, quantity + 1))} className="text-slate-500 hover:text-slate-900 transition-colors font-bold"><Plus size={16} /></button>
                   </div>
                   <button 
                     onClick={addToCart}
                     disabled={product.stock <= 0}
                     className="flex-1 py-3.5 px-6 border-2 border-slate-900 bg-white rounded-xl font-black text-xs uppercase tracking-widest text-slate-900 hover:bg-slate-900 hover:text-white transition-all shadow-sm active:scale-[0.98] disabled:opacity-50"
                   >
                     {isAdded ? 'ADDED TO CART' : 'ADD TO CART'}
                   </button>
                    <button
                      onClick={(e) => product && toggleWishlist(product, e)}
                      className={`w-14 h-12 rounded-xl border flex items-center justify-center transition-all shadow-sm active:scale-95 cursor-pointer shrink-0 ${
                        product && isInWishlist(product.id)
                          ? 'bg-rose-50 border-rose-200 text-rose-600'
                          : 'bg-white border-slate-200 text-slate-400 hover:text-rose-500 hover:border-rose-200'
                      }`}
                      title={product && isInWishlist(product.id) ? "Remove from wishlist" : "Add to wishlist"}
                      aria-label={product && isInWishlist(product.id) ? "Remove from wishlist" : "Add to wishlist"}
                    >
                      <Heart size={20} className={product && isInWishlist(product.id) ? "fill-rose-600 text-rose-600" : ""} />
                    </button>
                </div>
                
                <button 
                  onClick={handleBuyNow}
                  disabled={product.stock <= 0}
                  className="w-full py-3.5 px-6 bg-slate-300 text-slate-800 rounded-xl font-black text-xs uppercase tracking-widest hover:bg-slate-900 hover:text-white transition-all shadow-sm active:scale-[0.98] disabled:opacity-50"
                >
                  BUY IT NOW
                </button>
             </div>

             {/* Product Specs Box */}
             <div className="p-6 bg-slate-100/80 rounded-2xl space-y-3">
                <div className="grid grid-cols-12 text-sm">
                   <span className="col-span-4 font-bold text-slate-900">Product Type</span>
                   <span className="col-span-8 font-bold text-slate-900">{subcategory?.name || category?.name || 'Desktop Chassis'}</span>
                </div>
                <div className="grid grid-cols-12 text-sm">
                   <span className="col-span-4 font-bold text-slate-900">Availability</span>
                   <span className="col-span-8 font-bold text-emerald-600">{product.stock > 0 ? 'Available' : 'Out of Stock'}</span>
                </div>
                <div className="grid grid-cols-12 text-sm">
                   <span className="col-span-4 font-bold text-slate-900">SKU</span>
                   <span className="col-span-8 font-bold text-slate-900">{product.specs?.sku || product.specs?.SKU || `CAS-${brand?.name ? brand.name.substring(0,4).toUpperCase() : 'MEAD'}-${product.id.substring(0,8).toUpperCase()}`}</span>
                </div>
             </div>

             {/* Logistics & Shipping Info */}
             <div className="space-y-3 pt-1 text-sm font-bold text-slate-900">
                <div className="flex items-center gap-3">
                   <Truck className="w-5 h-5 text-slate-800 shrink-0" />
                   <span>Estimated Delivery: <span className="font-extrabold text-slate-900">{getEstimatedDelivery()}</span></span>
                </div>
                <div className="flex items-center gap-3">
                   <Package className="w-5 h-5 text-slate-800 shrink-0" />
                   <span>Free Shipping on West Malaysia for above RM2,500*</span>
                </div>
             </div>
          </div>
        </div>
      </main>

      {/* Product Information & Warranty Information Tabbed Section */}
      <section className="bg-[#FAF9FB] py-12 md:py-20 border-y border-slate-200/80 font-sans relative overflow-hidden">
        {/* Subtle background red glow */}
        <div className="absolute top-0 right-1/4 w-96 h-96 bg-red-500/5 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-red-500/5 rounded-full blur-3xl pointer-events-none"></div>

        <div className="max-w-[1550px] mx-auto px-4 md:px-10 relative z-10">
          {/* Centered Tab Switcher */}
          <div className="max-w-xl mx-auto mb-10 md:mb-12 flex justify-center">
            <div className="inline-flex p-1.5 bg-slate-200/70 rounded-2xl border border-slate-300/60 shadow-inner w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setActiveDetailTab('product')}
                className={`flex-1 sm:flex-initial px-6 md:px-8 py-3 rounded-xl text-sm md:text-base font-bold transition-all duration-300 flex items-center justify-center gap-2.5 relative ${
                  activeDetailTab === 'product'
                    ? 'bg-white text-slate-900 shadow-md'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                <FileText size={18} className={activeDetailTab === 'product' ? 'text-red-600' : 'text-slate-500'} />
                <span>Product Information</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveDetailTab('warranty')}
                className={`flex-1 sm:flex-initial px-6 md:px-8 py-3 rounded-xl text-sm md:text-base font-bold transition-all duration-300 flex items-center justify-center gap-2.5 relative ${
                  activeDetailTab === 'warranty'
                    ? 'bg-white text-slate-900 shadow-md'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                <ShieldCheck size={18} className={activeDetailTab === 'warranty' ? 'text-red-600' : 'text-slate-500'} />
                <span>Warranty Information</span>
              </button>
            </div>
          </div>

          {/* Tab Content Container */}
          <div className="max-w-5xl mx-auto">
            <AnimatePresence mode="wait">
              {activeDetailTab === 'product' ? (
                <motion.div
                  key="tab-product-info"
                  initial={{ opacity: 0, x: -16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 16 }}
                  transition={{ duration: 0.25, ease: 'easeInOut' }}
                >
                  {(() => {
                    const addDetails = product?.additional_details || product?.specs?.additional_details || '';
                    if (!addDetails || !addDetails.trim()) {
                      return (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          {[
                            { label: 'Thermal Efficiency', val: 'Vortex Airflow Cooling & Optimized Heat Dissipation', icon: Zap },
                            { label: 'System Logic', val: 'Engineered V-Series Performance Architecture', icon: Cpu },
                            { label: 'Durability Matrix', val: 'Military-Grade Certified Materials', icon: ShieldCheck },
                            { label: 'Quality Assurance', val: '100% Genuine Certified Stock & Local Warranty', icon: CheckCircle }
                          ].map((spec, i) => (
                            <div key={i} className="flex gap-5 p-5 bg-white rounded-2xl shadow-sm border border-slate-200/80 group hover:border-red-500/40 hover:shadow-md transition-all">
                              <div className="w-14 h-14 bg-red-50 rounded-xl border border-red-100 flex items-center justify-center text-red-600 group-hover:bg-red-600 group-hover:text-white transition-all shrink-0">
                                <spec.icon size={24} />
                              </div>
                              <div className="space-y-1">
                                <p className="text-xs font-black uppercase tracking-wider text-red-600">{spec.label}</p>
                                <p className="text-base font-bold text-slate-900 tracking-tight leading-snug">{spec.val}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    }

                    // Render rich additional details with text paragraphs, bold headers, and images
                    const lines = addDetails.split('\n').map(l => l.trim()).filter(Boolean);

                    return (
                      <div className="bg-white rounded-3xl p-6 md:p-10 shadow-sm border border-slate-200/80 space-y-6 text-slate-800 font-sans">
                        <div className="space-y-5 text-sm md:text-base leading-relaxed">
                          {lines.map((line, idx) => {
                            // Image Detection
                            const markdownImgMatch = line.match(/^!\[(.*?)\]\((.*?)\)$/);
                            const imageTagMatch = line.match(/^<img\s+.*?src=["'](.*?)["'].*?>$/i);
                            const imageCustomMatch = line.match(/^\[image:\s*(.*?)\]$/i);
                            const isDirectImgUrl = /^https?:\/\/.*\.(png|jpg|jpeg|webp|gif|svg)(\?.*)?$/i.test(line);

                            let imgUrl = '';
                            let imgAlt = '';

                            if (markdownImgMatch) {
                              imgAlt = markdownImgMatch[1];
                              imgUrl = markdownImgMatch[2];
                            } else if (imageTagMatch) {
                              imgUrl = imageTagMatch[1];
                            } else if (imageCustomMatch) {
                              imgUrl = imageCustomMatch[1];
                            } else if (isDirectImgUrl) {
                              imgUrl = line;
                            }

                            if (imgUrl) {
                              return (
                                <div key={idx} className="my-6 overflow-hidden rounded-2xl border border-slate-200/80 shadow-sm bg-slate-50 flex items-center justify-center p-3">
                                  <img 
                                    src={imgUrl} 
                                    alt={imgAlt || "Product Detail Illustration"} 
                                    className="max-h-[500px] w-full object-contain rounded-xl"
                                    loading="lazy"
                                    onError={(e) => {
                                      (e.target as HTMLElement).style.display = 'none';
                                    }}
                                  />
                                </div>
                              );
                            }

                            // Explicit markdown bold **Text**
                            if (line.includes('**')) {
                              const parts = line.split(/(\*\*.*?\*\*)/g);
                              return (
                                <p key={idx} className="text-slate-800 text-sm md:text-base leading-relaxed font-normal">
                                  {parts.map((part, pIdx) => {
                                    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
                                      return (
                                        <strong key={pIdx} className="font-extrabold text-slate-900">
                                          {part.slice(2, -2)}
                                        </strong>
                                      );
                                    }
                                    return part;
                                  })}
                                </p>
                              );
                            }

                            // Heading with dash: "Title - Description"
                            if (line.includes(' - ')) {
                              const dashIdx = line.indexOf(' - ');
                              const title = line.slice(0, dashIdx).trim();
                              const rest = line.slice(dashIdx);
                              return (
                                <p key={idx} className="text-slate-800 text-sm md:text-base leading-relaxed font-normal">
                                  <strong className="font-extrabold text-slate-900">{title}</strong>
                                  {rest}
                                </p>
                              );
                            }

                            // Key-Value with colon: "Label: Value"
                            if (line.includes(':')) {
                              const colonIdx = line.indexOf(':');
                              const title = line.slice(0, colonIdx).trim();
                              const rest = line.slice(colonIdx);
                              return (
                                <p key={idx} className="text-slate-800 text-sm md:text-base leading-relaxed font-normal">
                                  <strong className="font-extrabold text-slate-900">{title}</strong>
                                  {rest}
                                </p>
                              );
                            }

                            // Regular paragraph
                            return (
                              <p key={idx} className="text-slate-800 text-sm md:text-base leading-relaxed font-normal">
                                {line}
                              </p>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </motion.div>
              ) : (
                <motion.div
                  key="tab-warranty-info"
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={{ duration: 0.25, ease: 'easeInOut' }}
                  className="bg-white rounded-3xl p-6 md:p-10 shadow-sm border border-slate-200/80 space-y-8 text-slate-800 font-sans"
                >
                  {/* Warranty Highlights Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-start gap-4">
                      <div className="w-12 h-12 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0 border border-red-100">
                        <CheckCircle size={22} />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-slate-900 mb-1">100% Genuine Unit</h4>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Official manufacturer warranty coverage with genuine parts and local distributor support.
                        </p>
                      </div>
                    </div>

                    <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-start gap-4">
                      <div className="w-12 h-12 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0 border border-red-100">
                        <Wrench size={22} />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-slate-900 mb-1">Authorised Service Centers</h4>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Walk in to any official brand service center nationwide or drop off at any Meadow Computer branch.
                        </p>
                      </div>
                    </div>

                    <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-start gap-4">
                      <div className="w-12 h-12 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0 border border-red-100">
                        <Clock size={22} />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-slate-900 mb-1">Fast RMA Assistance</h4>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Our technical team assists with diagnostics, warranty claims, and status tracking for hassle-free resolution.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Detailed Warranty Guidelines */}
                  <div className="space-y-6 pt-2">
                    <div className="border-l-4 border-red-600 pl-4 py-1">
                      <h4 className="text-base font-bold text-slate-900 mb-1">Warranty Period & Scope</h4>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        All brand-new laptops, desktops, monitors, and components are backed by official manufacturer warranties ranging from 1 to 3 years (depending on brand and model tier). The warranty covers manufacturing defects in materials and hardware functionality under normal usage.
                      </p>
                    </div>

                    <div className="border-l-4 border-slate-300 pl-4 py-1">
                      <h4 className="text-base font-bold text-slate-900 mb-1">Claim Process & Drop-off</h4>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        To claim warranty, simply present your invoice or order confirmation. You can bring the device to any Meadow Computer store across Johor or contact our customer care team via WhatsApp for direct RMA collection arrangements.
                      </p>
                    </div>

                    <div className="border-l-4 border-slate-300 pl-4 py-1">
                      <h4 className="text-base font-bold text-slate-900 mb-1">Exclusions</h4>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        Warranty does not cover accidental liquid spills, physical drops or impact cracks, unauthorized modifications or tampering, software or operating system corruption, or cosmetic wear and tear resulting from standard usage.
                      </p>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </section>

      {/* System Specification & Feature Specification Section (For Laptops & Desktops) */}
      {isDesktopOrLaptop && hasAnySpecs && (
        <section className="bg-[#F6F7FA] py-14 md:py-24 border-y border-slate-200/80 font-sans relative overflow-hidden">
          {/* Subtle background red gradient glow */}
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-red-500/5 rounded-full blur-3xl pointer-events-none"></div>
          <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-red-500/5 rounded-full blur-3xl pointer-events-none"></div>

          <div className="max-w-[1550px] mx-auto px-4 md:px-10 relative z-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              
              {/* Left Column: System Spec + Additional Information */}
              {(hasSystemSpecs || hasAdditionalInfo) && (
                <div className={`${hasFeatureSpecs ? 'lg:col-span-8' : 'lg:col-span-12'} flex flex-col gap-6`}>
                  
                  {hasSystemSpecs && (
                    <>
                      {/* System Specification Header Box */}
                      <div className="bg-white rounded-2xl p-6 md:p-8 shadow-sm border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-50 text-red-600 text-[11px] font-black uppercase tracking-widest mb-2 border border-red-100">
                            <Cpu size={14} className="text-red-600" />
                            Hardware Architecture
                          </div>
                          <h2 className="text-xl md:text-3xl font-bold text-slate-900 tracking-tight flex items-center gap-3">
                            <span className="w-2.5 h-6 md:h-8 bg-red-600 rounded-full inline-block shrink-0"></span>
                            System Specification
                          </h2>
                        </div>
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400 bg-slate-100 px-3 py-1.5 rounded-lg shrink-0 self-start sm:self-center">
                          Verified Specs
                        </span>
                      </div>

                      {/* Grid Cards (only render non-empty specs in sequence: Display > Processor > Motherboard > Cooler > Memory > Graphics > Storage > PSU > Case) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
                        
                        {/* 1. Display / Screen */}
                        {sysDisplay && (
                          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70 hover:border-red-500/40 hover:shadow-xl transition-all duration-300 group hover:-translate-y-1 relative overflow-hidden flex flex-col justify-between">
                            <div className="absolute top-0 left-0 right-0 h-1 bg-red-600 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                            <div>
                              <div className="flex items-center gap-3 mb-4">
                                <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center group-hover:bg-red-600 group-hover:text-white transition-colors duration-300 shrink-0">
                                  <Maximize size={22} />
                                </div>
                                <span className="text-red-600 font-bold text-lg md:text-2xl tracking-tight">Display</span>
                              </div>
                              <p className="text-slate-900 font-bold text-xs md:text-sm leading-relaxed">{sysDisplay}</p>
                            </div>
                          </div>
                        )}

                        {/* 2. Processor */}
                        {sysProcessor && (
                          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70 hover:border-red-500/40 hover:shadow-xl transition-all duration-300 group hover:-translate-y-1 relative overflow-hidden flex flex-col justify-between">
                            <div className="absolute top-0 left-0 right-0 h-1 bg-red-600 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                            <div>
                              <div className="flex items-center gap-3 mb-4">
                                <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center group-hover:bg-red-600 group-hover:text-white transition-colors duration-300 shrink-0">
                                  <Cpu size={22} />
                                </div>
                                <span className="text-red-600 font-bold text-lg md:text-2xl tracking-tight">Processor</span>
                              </div>
                              <p className="text-slate-900 font-bold text-sm md:text-base leading-snug">{sysProcessor}</p>
                            </div>
                          </div>
                        )}

                        {/* 3. Motherboard */}
                        {sysMotherboard && (
                          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70 hover:border-red-500/40 hover:shadow-xl transition-all duration-300 group hover:-translate-y-1 relative overflow-hidden flex flex-col justify-between">
                            <div className="absolute top-0 left-0 right-0 h-1 bg-red-600 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                            <div>
                              <div className="flex items-center gap-3 mb-4">
                                <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center group-hover:bg-red-600 group-hover:text-white transition-colors duration-300 shrink-0">
                                  <CircuitBoard size={22} />
                                </div>
                                <span className="text-red-600 font-bold text-lg md:text-2xl tracking-tight">Motherboard</span>
                              </div>
                              <p className="text-slate-900 font-bold text-sm md:text-base leading-snug">{sysMotherboard}</p>
                            </div>
                          </div>
                        )}

                        {/* 4. Cooler */}
                        {sysCooler && (
                          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70 hover:border-red-500/40 hover:shadow-xl transition-all duration-300 group hover:-translate-y-1 relative overflow-hidden flex flex-col justify-between">
                            <div className="absolute top-0 left-0 right-0 h-1 bg-red-600 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                            <div>
                              <div className="flex items-center gap-3 mb-4">
                                <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center group-hover:bg-red-600 group-hover:text-white transition-colors duration-300 shrink-0">
                                  <Fan size={22} />
                                </div>
                                <span className="text-red-600 font-bold text-lg md:text-2xl tracking-tight">Cooler</span>
                              </div>
                              <p className="text-slate-900 font-bold text-sm md:text-base leading-snug">{sysCooler}</p>
                            </div>
                          </div>
                        )}

                        {/* 5. Memory */}
                        {sysMemory && (
                          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70 hover:border-red-500/40 hover:shadow-xl transition-all duration-300 group hover:-translate-y-1 relative overflow-hidden flex flex-col justify-between">
                            <div className="absolute top-0 left-0 right-0 h-1 bg-red-600 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                            <div>
                              <div className="flex items-center gap-3 mb-4">
                                <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center group-hover:bg-red-600 group-hover:text-white transition-colors duration-300 shrink-0">
                                  <HardDrive size={22} />
                                </div>
                                <span className="text-red-600 font-bold text-lg md:text-2xl tracking-tight">Memory</span>
                              </div>
                              <p className="text-slate-900 font-bold text-sm md:text-base leading-snug">{sysMemory}</p>
                            </div>
                          </div>
                        )}

                        {/* 6. Graphics (GPU) */}
                        {sysGraphics && (
                          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70 hover:border-red-500/40 hover:shadow-xl transition-all duration-300 group hover:-translate-y-1 relative overflow-hidden flex flex-col justify-between">
                            <div className="absolute top-0 left-0 right-0 h-1 bg-red-600 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                            <div>
                              <div className="flex items-center gap-3 mb-4">
                                <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center group-hover:bg-red-600 group-hover:text-white transition-colors duration-300 shrink-0">
                                  <Monitor size={22} />
                                </div>
                                <span className="text-red-600 font-bold text-lg md:text-2xl tracking-tight">Graphics</span>
                              </div>
                              <p className="text-slate-900 font-bold text-sm md:text-base leading-snug">{sysGraphics}</p>
                            </div>
                          </div>
                        )}

                        {/* 7. Storage */}
                        {sysStorage && (
                          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70 hover:border-red-500/40 hover:shadow-xl transition-all duration-300 group hover:-translate-y-1 relative overflow-hidden flex flex-col justify-between">
                            <div className="absolute top-0 left-0 right-0 h-1 bg-red-600 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                            <div>
                              <div className="flex items-center gap-3 mb-4">
                                <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center group-hover:bg-red-600 group-hover:text-white transition-colors duration-300 shrink-0">
                                  <Database size={22} />
                                </div>
                                <span className="text-red-600 font-bold text-lg md:text-2xl tracking-tight">Storage</span>
                              </div>
                              <p className="text-slate-900 font-bold text-sm md:text-base leading-snug">{sysStorage}</p>
                            </div>
                          </div>
                        )}

                        {/* 8. PSU */}
                        {sysPsu && (
                          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70 hover:border-red-500/40 hover:shadow-xl transition-all duration-300 group hover:-translate-y-1 relative overflow-hidden flex flex-col justify-between">
                            <div className="absolute top-0 left-0 right-0 h-1 bg-red-600 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                            <div>
                              <div className="flex items-center gap-3 mb-4">
                                <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center group-hover:bg-red-600 group-hover:text-white transition-colors duration-300 shrink-0">
                                  <Zap size={22} />
                                </div>
                                <span className="text-red-600 font-bold text-lg md:text-2xl tracking-tight">PSU</span>
                              </div>
                              <p className="text-slate-900 font-bold text-sm md:text-base leading-snug">{sysPsu}</p>
                            </div>
                          </div>
                        )}

                        {/* 9. Case */}
                        {sysCase && (
                          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70 hover:border-red-500/40 hover:shadow-xl transition-all duration-300 group hover:-translate-y-1 relative overflow-hidden flex flex-col justify-between">
                            <div className="absolute top-0 left-0 right-0 h-1 bg-red-600 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                            <div>
                              <div className="flex items-center gap-3 mb-4">
                                <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center group-hover:bg-red-600 group-hover:text-white transition-colors duration-300 shrink-0">
                                  <PcCase size={22} />
                                </div>
                                <span className="text-red-600 font-bold text-lg md:text-2xl tracking-tight">Case</span>
                              </div>
                              <p className="text-slate-900 font-bold text-sm md:text-base leading-snug">{sysCase}</p>
                            </div>
                          </div>
                        )}

                      </div>
                    </>
                  )}

                  {/* Additional Information Box */}
                  {hasAdditionalInfo && (
                    <div className="bg-white rounded-2xl p-6 md:p-8 shadow-sm border border-slate-200/80">
                      <div className="flex items-center gap-3 pb-4 border-b border-slate-100 mb-6">
                        <span className="w-2.5 h-6 md:h-8 bg-red-600 rounded-full inline-block shrink-0"></span>
                        <h3 className="text-xl md:text-3xl font-bold text-slate-900 tracking-tight">Additional Information</h3>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {addOS && (
                          <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-100 hover:bg-slate-100/80 transition-colors">
                            <p className="text-base font-black uppercase tracking-wider text-red-600 mb-1">Operating System</p>
                            <p className="text-slate-900 text-base">{addOS}</p>
                          </div>
                        )}
                        {addColor && (
                          <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-100 hover:bg-slate-100/80 transition-colors">
                            <p className="text-base font-black uppercase tracking-wider text-red-600 mb-1">Color</p>
                            <p className="text-slate-900 text-base">{addColor}</p>
                          </div>
                        )}
                        {addSoftware && (
                          <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-100 hover:bg-slate-100/80 transition-colors">
                            <p className="text-base font-black uppercase tracking-wider text-red-600 mb-1">Included Software</p>
                            <p className="text-slate-900 text-base">{addSoftware}</p>
                          </div>
                        )}
                        {addIncluded && (
                          <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-100 hover:bg-slate-100/80 transition-colors">
                            <p className="text-base font-black uppercase tracking-wider text-red-600 mb-1">What's Included?</p>
                            <p className="text-slate-900 text-base">{addIncluded}</p>
                          </div>
                        )}
                        {addSecurity && (
                          <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-100 hover:bg-slate-100/80 transition-colors">
                            <p className="text-base font-black uppercase tracking-wider text-red-600 mb-1">Security</p>
                            <p className="text-slate-900 text-base">{addSecurity}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                </div>
              )}

              {/* Right Column: Feature Specification Box */}
              {hasFeatureSpecs && (
                <div className={`${hasSystemSpecs || hasAdditionalInfo ? 'lg:col-span-4' : 'lg:col-span-12'} flex`}>
                  <div className="bg-white rounded-2xl p-6 md:p-8 shadow-sm border border-slate-200/80 w-full flex flex-col justify-between sticky top-28">
                    <div>
                      <div className="flex items-center gap-3 pb-4 border-b border-slate-100 mb-6">
                        <span className="w-2.5 h-6 md:h-8 bg-red-600 rounded-full inline-block shrink-0"></span>
                        <h3 className="text-xl md:text-3xl font-bold text-slate-900 tracking-tight">Feature Specification</h3>
                      </div>
                      <div className="space-y-5">
                        {featWeight && (
                          <div className="border-l-2 border-red-600/40 hover:border-red-600 transition-colors pl-4 py-1">
                            <h4 className="text-base font-black uppercase tracking-wider text-red-600 mb-1">Total Weight</h4>
                            <p className="text-slate-900 text-base">{featWeight}</p>
                          </div>
                        )}
                        {featBattery && (
                          <div className="border-l-2 border-red-600/40 hover:border-red-600 transition-colors pl-4 py-1">
                            <h4 className="text-base font-black uppercase tracking-wider text-red-600 mb-1">Battery & Charging</h4>
                            <p className="text-slate-900 text-sm md:text-base leading-relaxed">{featBattery}</p>
                          </div>
                        )}
                        {featPorts && (
                          <div className="border-l-2 border-red-600/40 hover:border-red-600 transition-colors pl-4 py-1">
                            <h4 className="text-base font-black uppercase tracking-wider text-red-600 mb-1">Ports & Slots</h4>
                            <p className="text-slate-900 text-sm md:text-base leading-relaxed whitespace-pre-line">{featPorts}</p>
                          </div>
                        )}
                        {featCamera && (
                          <div className="border-l-2 border-red-600/40 hover:border-red-600 transition-colors pl-4 py-1">
                            <h4 className="text-base font-black uppercase tracking-wider text-red-600 mb-1">Web Camera</h4>
                            <p className="text-slate-900 text-base">{featCamera}</p>
                          </div>
                        )}
                        {featKeyboard && (
                          <div className="border-l-2 border-red-600/40 hover:border-red-600 transition-colors pl-4 py-1">
                            <h4 className="text-base font-black uppercase tracking-wider text-red-600 mb-1">Keyboard</h4>
                            <p className="text-slate-900 text-sm md:text-base leading-relaxed whitespace-pre-line">{featKeyboard}</p>
                          </div>
                        )}
                        {featWireless && (
                          <div className="border-l-2 border-red-600/40 hover:border-red-600 transition-colors pl-4 py-1">
                            <h4 className="text-base font-black uppercase tracking-wider text-red-600 mb-1">Wireless Connectivity</h4>
                            <p className="text-slate-900 text-base">{featWireless}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

            </div>
          </div>
        </section>
      )}

      {/* Related Products */}
      <section className="py-20 md:py-32 bg-white overflow-hidden">
        <div className="max-w-[1440px] mx-auto px-4 md:px-10">
           <div className="flex items-center justify-between mb-10 md:mb-14">
              <div>
                 <h2 className="text-xl md:text-3xl font-black text-slate-900 tracking-tight uppercase">Customer Also Viewed</h2>
              </div>
           </div>

           <div className="flex gap-6 md:gap-10 overflow-x-auto snap-x snap-mandatory scrollbar-hide pb-10 -mb-10">
              {relatedProducts.map((p) => (
                <Link key={p.id} to={`/product/${p.slug}`} className="!w-[18.4117647059rem] h-[400px] bg-white rounded-2xl p-4 md:p-6 relative flex flex-col group transition-all duration-500 hover:shadow-2xl snap-start border border-slate-100 flex-shrink-0">
                    <button 
                       onClick={(e) => toggleWishlist(p, e)}
                       className={`absolute top-4 right-4 w-8 h-8 rounded-full border transition-all duration-300 flex items-center justify-center z-10 cursor-pointer shadow-sm hover:scale-110 active:scale-90 ${
                         isInWishlist(p.id)
                           ? 'bg-rose-50 border-rose-200 text-rose-600'
                           : 'bg-white border-slate-100 text-slate-400 hover:text-rose-500 hover:border-rose-100'
                       }`}
                       title={isInWishlist(p.id) ? "Remove from wishlist" : "Add to wishlist"}
                       aria-label={isInWishlist(p.id) ? "Remove from wishlist" : "Add to wishlist"}
                    >
                       <Heart size={14} className={isInWishlist(p.id) ? "fill-rose-600 text-rose-600" : ""} />
                    </button>
                   <div className="flex-1 rounded-xl overflow-hidden mb-3 relative flex items-center justify-center">
                       <img src={p.image_url || undefined} className="w-full h-full object-contain p-3 group-hover:scale-110 transition-transform duration-1000" referrerPolicy="no-referrer" />
                   </div>
                   <div className="mb-1">
                       <h3 className="text-xs font-black text-slate-900 tracking-tight leading-tight mb-0.5 truncate">{p.name}</h3>
                       <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Meadow Tech</p>
                   </div>
                   <div>
                       <span className="text-xs font-black text-slate-900">RM{p.price.toLocaleString()}</span>
                   </div>
                </Link>
              ))}
           </div>
        </div>
      </section>

      {/* Sidebar Cart */}
      <SidebarCart
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cart}
        onUpdateQuantity={updateQuantity}
        onRemoveItem={removeFromCart}
        checkoutPath="/checkout-light"
        viewCartPath="/cart"
      />

      {/* Footer */}
      <Footer />

      {/* Sticky Bottom Purchase Bar */}
      {product && (
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/80 shadow-[0_-8px_30px_rgba(0,0,0,0.08)] py-3 px-4 md:px-10 transition-all duration-300">
          <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-3 md:gap-6">
            
            {/* Product Thumbnail & Info */}
            <div className="flex items-center gap-3 md:gap-4 min-w-0 flex-1">
              <div className="w-10 h-10 md:w-14 md:h-14 bg-slate-50 rounded-lg border border-slate-100 p-1 shrink-0 flex items-center justify-center overflow-hidden">
                <img 
                  src={product.image_url || undefined} 
                  alt={product.name} 
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="font-bold text-slate-900 text-xs md:text-sm tracking-tight truncate line-clamp-1">
                  {product.name}
                </h4>
                <div className="font-black text-slate-900 text-sm md:text-base">
                  RM {finalPrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            {/* Quantity Controls & Action Buttons */}
            <div className="flex items-center gap-2 md:gap-3 shrink-0">
              {/* Quantity Selector */}
              <div className="hidden sm:flex items-center bg-slate-100 rounded-xl px-2.5 md:px-3 py-2 justify-between w-24 md:w-28 border border-slate-200/60 shrink-0">
                <button 
                  onClick={() => setQuantity(Math.max(1, quantity - 1))} 
                  className="text-slate-500 hover:text-slate-900 transition-colors font-bold p-1"
                >
                  <Minus size={14} />
                </button>
                <span className="font-extrabold text-xs md:text-sm text-slate-900">{quantity}</span>
                <button 
                  onClick={() => setQuantity(Math.min(product.stock, quantity + 1))} 
                  className="text-slate-500 hover:text-slate-900 transition-colors font-bold p-1"
                >
                  <Plus size={14} />
                </button>
              </div>

              {/* Add to Cart */}
              <button 
                onClick={addToCart}
                disabled={product.stock <= 0}
                className="py-2.5 md:py-3 px-3 md:px-6 border-2 border-slate-900 bg-white rounded-xl font-black text-[10px] md:text-xs uppercase tracking-widest text-slate-900 hover:bg-slate-900 hover:text-white transition-all shadow-sm active:scale-[0.98] disabled:opacity-50 whitespace-nowrap"
              >
                {isAdded ? 'ADDED' : 'ADD TO CART'}
              </button>

              {/* Buy It Now */}
              <button 
                onClick={handleBuyNow}
                disabled={product.stock <= 0}
                className="py-2.5 md:py-3 px-4 md:px-8 bg-slate-900 text-white rounded-xl font-black text-[10px] md:text-xs uppercase tracking-widest hover:bg-black transition-all shadow-sm active:scale-[0.98] whitespace-nowrap disabled:opacity-50"
              >
                BUY IT NOW
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
};

export default ProductDetails;
