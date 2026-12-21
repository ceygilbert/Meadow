
import React, { useEffect, useState, useMemo } from 'react';
import { useSearchParams, useParams, Link, useNavigate } from 'react-router-dom';
import { 
  ShoppingCart, 
  Menu, 
  X, 
  Search, 
  Filter, 
  ChevronDown, 
  ChevronLeft,
  ChevronRight,
  ArrowUpRight, 
  Loader2, 
  AlertCircle,
  ArrowLeft,
  SlidersHorizontal,
  LayoutGrid,
  List,
  Star,
  Zap,
  User as UserIcon,
  Facebook,
  Instagram,
  ArrowRight,
  Heart
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import PublicNavbar from '../../components/PublicNavbar';
import Breadcrumbs from '../../components/Breadcrumbs';
import Footer from '../../components/Footer';
import SidebarCart from '../../components/SidebarCart';
import MeadowLoader from '../../components/MeadowLoader';
import { supabase } from '../../lib/supabase';
import { Product, Category, SubCategory, Brand, Profile, isProductPublished } from '../../types';

const LOGO_URL = "/assets/aistudio/Meadow_Full_Logo_a6cde55f.png";
const PREBUILT_CATEGORY_SLUG = 'pre-built-pc-packages';
const PREBUILT_CATEGORY_NAME = 'Pre-Built PC Packages';

interface CartItem extends Product {
  quantity: number;
}

import { useAuth } from '../../lib/AuthContext';
import { useCart } from '../../lib/CartContext';
import { useWishlist } from '../../lib/WishlistContext';

const ProductListing: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { categoryParam } = useParams<{ categoryParam?: string }>();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const {
    cart,
    cartCount,
    isCartOpen,
    setIsCartOpen,
    addToCart: addProductToCart,
    updateQuantity,
    removeFromCart
  } = useCart();
  const { isInWishlist, toggleWishlist } = useWishlist();
  
  const rawCategorySlug = searchParams.get('category') || categoryParam || null;
  const categorySlug = rawCategorySlug
    ? (rawCategorySlug.trim().toLowerCase() === 'pc-component'
        ? 'pc-components'
        : rawCategorySlug.trim().toLowerCase())
    : null;
  const subcategorySlug = searchParams.get('subcategory')
    ? searchParams.get('subcategory')!.trim().toLowerCase()
    : null;

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subCategories, setSubCategories] = useState<SubCategory[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Sorting
  const [searchQuery, setSearchQuery] = useState(searchParams.get('search') || '');
  const [selectedBrandId, setSelectedBrandId] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'price-asc' | 'price-desc' | 'name-asc' | 'newest'>('newest');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 20; // 4 products per row x 5 rows = 20 products per page

  // Shared UI States
  const [isFullMenuOpen, setIsFullMenuOpen] = useState(false);
  const [headerSearch, setHeaderSearch] = useState('');

  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 50);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    fetchInitialData();
    
    // Update search query if it changes in URL
    const searchFromUrl = searchParams.get('search');
    if (searchFromUrl) setSearchQuery(searchFromUrl);
  }, [searchParams]);

  useEffect(() => {
    fetchProducts();
  }, [categorySlug, subcategorySlug]);

  const fetchInitialData = async () => {
    try {
      const [catRes, subRes, brandRes] = await Promise.all([
        supabase.from('categories').select('*'),
        supabase.from('subcategories').select('*'),
        supabase.from('brands').select('*')
      ]);
      if (catRes.data) {
        setCategories(catRes.data.filter(cat => {
          const name = cat.name.toLowerCase();
          return name !== 'accessories' && name !== 'gadget' && name !== 'gadgets';
        }));
      }
      if (subRes.data) setSubCategories(subRes.data);
      if (brandRes.data) setBrands(brandRes.data);
    } catch (err) {
      console.error('Error fetching initial data:', err);
    }
  };

  const fetchProducts = async () => {
    setLoading(true);
    try {
      const [prodRes, catRes, subRes] = await Promise.all([
        supabase.from('products').select('*'),
        supabase.from('categories').select('*'),
        supabase.from('subcategories').select('*')
      ]);

      if (prodRes.error) throw prodRes.error;

      const categoriesData = catRes.data || [];
      const subcategoriesData = subRes.data || [];
      const catMap = new Map(categoriesData.map(c => [c.id, c]));
      const subMap = new Map(subcategoriesData.map(s => [s.id, s]));

      let allData = (prodRes.data || [])
        .filter(isProductPublished)
        .map(p => ({
          ...p,
          categories: p.category_id ? catMap.get(p.category_id) : undefined,
          subcategories: p.subcategory_id ? subMap.get(p.subcategory_id) : undefined
        }));

      if (categorySlug === PREBUILT_CATEGORY_SLUG) {
        allData = allData.filter(p => Boolean(p.is_prebuilt));
      } else if (categorySlug) {
        const matchedCat = categoriesData.find(
          c => (c.slug || '').trim().toLowerCase() === categorySlug ||
               (c.name || '').trim().toLowerCase() === categorySlug
        );
        if (matchedCat) {
          allData = allData.filter(p => p.category_id === matchedCat.id);
        } else {
          allData = [];
        }
      }
      if (subcategorySlug) {
        const matchedSub = subcategoriesData.find(
          s => (s.slug || '').trim().toLowerCase() === subcategorySlug
        );
        if (matchedSub) {
          allData = allData.filter(p => p.subcategory_id === matchedSub.id);
        } else {
          allData = [];
        }
      }

      setProducts(allData);
    } catch (err: any) {
      console.error('Error fetching products:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const isPrebuiltCategory = categorySlug === PREBUILT_CATEGORY_SLUG;
  const currentCategory = categories.find(
    c => (c.slug || '').trim().toLowerCase() === categorySlug ||
         (c.name || '').trim().toLowerCase() === categorySlug
  );
  const currentSubCategory = subCategories.find(
    s => (s.slug || '').trim().toLowerCase() === subcategorySlug
  );

  const filteredProducts = useMemo(() => {
    let result = [...products];

    if (searchQuery) {
      result = result.filter(p => p.name.toLowerCase().includes(searchQuery.toLowerCase()));
    }

    if (selectedBrandId !== 'all') {
      result = result.filter(p => p.brand_id === selectedBrandId);
    }

    switch (sortBy) {
      case 'price-asc':
        result.sort((a, b) => a.price - b.price);
        break;
      case 'price-desc':
        result.sort((a, b) => b.price - a.price);
        break;
      case 'name-asc':
        result.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case 'newest':
        result.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
        break;
    }

    return result;
  }, [products, searchQuery, selectedBrandId, sortBy]);

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedBrandId, sortBy, categorySlug, subcategorySlug]);

  const totalPages = Math.ceil(filteredProducts.length / ITEMS_PER_PAGE) || 1;

  const paginatedProducts = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredProducts.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredProducts, currentPage]);

  const handleHeaderSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (headerSearch.trim()) {
      navigate(`/products?search=${encodeURIComponent(headerSearch.trim())}`);
    }
  };

  const addToCart = (product: Product) => {
    addProductToCart(product, 1);
  };

  if (loading) {
    return <MeadowLoader />;
  }

  return (
    <div className="min-h-screen bg-white text-slate-900 font-sans selection:bg-blue-100 selection:text-blue-900 overflow-x-hidden">
      
      <PublicNavbar 
        user={user}
        profile={profile}
        cartCount={cart.length}
        onOpenAuth={() => navigate('/')} 
        onOpenCart={() => setIsCartOpen(true)}
        scrolled={scrolled}
      />

      <main className="pt-24 md:pt-32 pb-20 px-4 md:px-10 max-w-[1440px] mx-auto">
        {/* Breadcrumbs & Title */}
        <div className="mb-12">
          <Breadcrumbs 
            className="mb-6 md:mb-8"
            items={[
              ...(isPrebuiltCategory
                ? [{ label: PREBUILT_CATEGORY_NAME, path: `/products?category=${PREBUILT_CATEGORY_SLUG}` }]
                : currentCategory
                  ? [{ label: currentCategory.name, path: `/products?category=${currentCategory.slug}` }]
                  : []),
              ...(currentSubCategory ? [{ label: currentSubCategory.name }] : [])
            ]}
          />
          <h1 className="text-5xl md:text-7xl font-black text-slate-900 tracking-tighter uppercase leading-none">
            {isPrebuiltCategory
              ? PREBUILT_CATEGORY_NAME
              : (currentSubCategory?.name || currentCategory?.name || 'All Products')}
          </h1>
        </div>

        {/* Main Content Layout (Sidebar + Products) */}
        <div className="flex flex-col lg:flex-row gap-10 items-start">
          
          {/* Floating Sidebar (Left) */}
          <aside className="w-full lg:w-[320px] shrink-0 lg:sticky lg:top-32 space-y-6 z-10">
            {/* Search */}
            <div className="relative w-full">
              <Search className="absolute left-6 top-1/2 -translate-y-1/2 text-slate-300" size={20} />
              <input 
                type="text" 
                placeholder="Search matrix..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-16 pl-16 pr-6 bg-slate-50 border border-slate-100 rounded-[2rem] text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-all shadow-sm"
              />
            </div>

            {/* Filter Group */}
            <div className="p-6 md:p-8 bg-slate-50 border border-slate-100 rounded-[2rem] space-y-6">
              
              <div>
                <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3 px-2">Category</h3>
                <div className="relative">
                  <select 
                    value={categorySlug || 'all'}
                    onChange={(e) => {
                      if (e.target.value === 'all') {
                        searchParams.delete('category');
                        searchParams.delete('subcategory');
                        navigate(`/products?${searchParams.toString()}`);
                      } else {
                        searchParams.set('category', e.target.value);
                        searchParams.delete('subcategory');
                        navigate(`/products?${searchParams.toString()}`);
                      }
                    }}
                    className="w-full h-14 pl-4 pr-10 bg-white border border-slate-100 rounded-2xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/20 appearance-none shadow-sm text-slate-700"
                  >
                    <option value="all">All Categories</option>
                    <option value={PREBUILT_CATEGORY_SLUG}>{PREBUILT_CATEGORY_NAME}</option>
                    {categories.map(c => (
                      <option key={c.id} value={c.slug}>{c.name}</option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
                </div>
              </div>

              <div>
                <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3 px-2">Subcategory</h3>
                <div className="relative">
                  <select 
                    value={subcategorySlug || 'all'}
                    onChange={(e) => {
                      if (e.target.value === 'all') {
                        searchParams.delete('subcategory');
                        navigate(`/products?${searchParams.toString()}`);
                      } else {
                        searchParams.set('subcategory', e.target.value);
                        // Also auto-select parent category
                        const selectedSubCat = subCategories.find(s => s.slug === e.target.value);
                        if (selectedSubCat) {
                          const parentCat = categories.find(c => c.id === selectedSubCat.category_id);
                          if (parentCat) {
                            searchParams.set('category', parentCat.slug);
                          }
                        }
                        navigate(`/products?${searchParams.toString()}`);
                      }
                    }}
                    className="w-full h-14 pl-4 pr-10 bg-white border border-slate-100 rounded-2xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/20 appearance-none shadow-sm text-slate-700"
                  >
                    <option value="all">All Subcategories</option>
                    {(categorySlug && currentCategory 
                      ? subCategories.filter(s => s.category_id === currentCategory.id)
                      : subCategories
                    ).map(s => (
                      <option key={s.id} value={s.slug}>{s.name}</option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
                </div>
              </div>

              <div>
                <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3 px-2">Brand</h3>
                <div className="relative">
                  <select 
                    value={selectedBrandId}
                    onChange={(e) => setSelectedBrandId(e.target.value)}
                    className="w-full h-14 pl-4 pr-10 bg-white border border-slate-100 rounded-2xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/20 appearance-none shadow-sm text-slate-700"
                  >
                    <option value="all">All Brands</option>
                    {brands.map(b => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
                </div>
              </div>

              <div>
                <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3 px-2">Sort By</h3>
                <div className="relative">
                  <select 
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                    className="w-full h-14 pl-4 pr-10 bg-white border border-slate-100 rounded-2xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/20 appearance-none shadow-sm text-slate-700"
                  >
                    <option value="newest">Newest First</option>
                    <option value="price-asc">Price: Low to High</option>
                    <option value="price-desc">Price: High to Low</option>
                    <option value="name-asc">Name: A-Z</option>
                  </select>
                  <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
                </div>
              </div>

            </div>
          </aside>

          {/* Product Listing Area (Right) */}
          <div className="flex-1 w-full min-w-0">
            
            {/* Controls Bar */}
            <div className="flex flex-col sm:flex-row gap-4 mb-8 items-center justify-between pb-6 border-b border-slate-100">
              <span className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-400">
                Showing {filteredProducts.length > 0 ? (currentPage - 1) * ITEMS_PER_PAGE + 1 : 0} - {Math.min(currentPage * ITEMS_PER_PAGE, filteredProducts.length)} of {filteredProducts.length} Items
              </span>

              <div className="flex items-center gap-4">
                <div className="flex bg-slate-50 p-1.5 rounded-2xl border border-slate-100">
                  <button 
                    onClick={() => setViewMode('grid')}
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all ${viewMode === 'grid' ? 'bg-white shadow-sm text-red-600' : 'text-slate-400 hover:text-slate-600'}`}
                  >
                    <LayoutGrid size={16} />
                  </button>
                  <button 
                    onClick={() => setViewMode('list')}
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all ${viewMode === 'list' ? 'bg-white shadow-sm text-red-600' : 'text-slate-400 hover:text-slate-600'}`}
                  >
                    <List size={16} />
                  </button>
                </div>
              </div>
            </div>

            {/* Product Grid */}
            <div className={viewMode === 'grid' ? "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-5" : "flex flex-col gap-4"}>
          <AnimatePresence mode="popLayout">
            {paginatedProducts.map((product) => (
              <motion.div 
                key={product.id}
                layout
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.4 }}
                className={`group bg-white border border-slate-100 rounded-2xl overflow-hidden hover:shadow-xl hover:border-red-500/20 transition-all duration-500 ${viewMode === 'list' ? 'flex flex-row h-52' : 'flex flex-col'}`}
              >
                <div className={`relative bg-slate-50 overflow-hidden ${viewMode === 'list' ? 'w-52 shrink-0' : 'aspect-square'}`}>
                  <Link to={`/product/${product.slug}`} className="block w-full h-full">
                    <img 
                      src={product.image_url || undefined} 
                      alt={product.name}
                      className="w-full h-full object-contain p-5 transition-transform duration-700 group-hover:scale-110"
                    />
                  </Link>

                  <button 
                    onClick={(e) => toggleWishlist(product, e)}
                    className={`absolute top-4 right-4 w-8 h-8 rounded-full border transition-all duration-300 flex items-center justify-center z-10 cursor-pointer shadow-sm hover:scale-110 active:scale-90 ${
                      isInWishlist(product.id)
                        ? 'bg-rose-50 border-rose-200 text-rose-600'
                        : 'bg-white border-slate-100 text-slate-400 hover:text-rose-500 hover:border-rose-100'
                    }`}
                    title={isInWishlist(product.id) ? "Remove from wishlist" : "Add to wishlist"}
                    aria-label={isInWishlist(product.id) ? "Remove from wishlist" : "Add to wishlist"}
                  >
                    <Heart size={14} className={isInWishlist(product.id) ? "fill-rose-600 text-rose-600" : ""} />
                  </button>

                  {product.discount_value > 0 && (
                    <div className="absolute top-4 left-4 px-3 py-1.5 bg-red-600 text-white text-[8px] font-black uppercase tracking-widest rounded-full shadow-md">
                      {product.discount_type === 'percentage' ? `-${product.discount_value}%` : `OFF RM${product.discount_value}`}
                    </div>
                  )}
                </div>

                <div className="p-5 flex flex-col flex-1">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[9px] font-black text-red-600 uppercase tracking-widest">
                      {brands.find(b => b.id === product.brand_id)?.name}
                    </span>
                    <div className="flex items-center gap-1">
                      <Star size={10} className="text-amber-400 fill-amber-400" />
                      <span className="text-[10px] font-bold text-slate-400">4.8</span>
                    </div>
                  </div>
                  
                  <Link to={`/product/${product.slug}`} className="text-xs md:text-sm font-black text-slate-900 uppercase tracking-tight leading-snug mb-3 group-hover:text-red-600 transition-colors line-clamp-2">
                    {product.name}
                  </Link>

                  <div className="mt-auto flex items-center justify-between pt-2">
                    <div className="flex flex-col">
                      {product.discount_value > 0 && (
                        <span className="text-[10px] text-slate-300 font-bold line-through">
                          RM{(product.price + (product.discount_type === 'fixed' ? product.discount_value : (product.price * product.discount_value / 100))).toLocaleString()}
                        </span>
                      )}
                      <span className="text-base font-black text-slate-900">
                        RM{product.price.toLocaleString()}
                      </span>
                    </div>
                    <button 
                      onClick={() => addToCart(product)}
                      className="w-10 h-10 bg-slate-50 text-slate-400 rounded-xl flex items-center justify-center hover:bg-slate-900 hover:text-white transition-all shadow-sm"
                    >
                      <ShoppingCart size={16} />
                    </button>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div className="mt-12 pt-8 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-6">
            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">
              Page <span className="text-slate-900 font-black">{currentPage}</span> of <span className="text-slate-900 font-black">{totalPages}</span>
            </p>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (currentPage > 1) {
                    setCurrentPage(prev => prev - 1);
                    window.scrollTo({ top: 250, behavior: 'smooth' });
                  }
                }}
                disabled={currentPage === 1}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-black uppercase tracking-wider text-slate-700 hover:bg-slate-900 hover:text-white hover:border-slate-900 disabled:opacity-30 disabled:pointer-events-none transition-all flex items-center gap-1"
              >
                <ChevronLeft size={16} />
                Prev
              </button>

              <div className="flex items-center gap-1.5 px-2">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
                  if (
                    totalPages <= 7 ||
                    pageNum === 1 ||
                    pageNum === totalPages ||
                    (pageNum >= currentPage - 1 && pageNum <= currentPage + 1)
                  ) {
                    return (
                      <button
                        key={pageNum}
                        onClick={() => {
                          setCurrentPage(pageNum);
                          window.scrollTo({ top: 250, behavior: 'smooth' });
                        }}
                        className={`w-10 h-10 rounded-xl text-xs font-black transition-all ${
                          currentPage === pageNum
                            ? 'bg-slate-900 text-white shadow-md'
                            : 'bg-slate-50 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {pageNum}
                      </button>
                    );
                  } else if (
                    (pageNum === currentPage - 2 && pageNum > 1) ||
                    (pageNum === currentPage + 2 && pageNum < totalPages)
                  ) {
                    return (
                      <span key={pageNum} className="text-xs text-slate-300 font-bold px-1">
                        ...
                      </span>
                    );
                  }
                  return null;
                })}
              </div>

              <button
                onClick={() => {
                  if (currentPage < totalPages) {
                    setCurrentPage(prev => prev + 1);
                    window.scrollTo({ top: 250, behavior: 'smooth' });
                  }
                }}
                disabled={currentPage === totalPages}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-black uppercase tracking-wider text-slate-700 hover:bg-slate-900 hover:text-white hover:border-slate-900 disabled:opacity-30 disabled:pointer-events-none transition-all flex items-center gap-1"
              >
                Next
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}

        {filteredProducts.length === 0 && (
          <div className="py-40 text-center opacity-30">
            <AlertCircle className="mx-auto mb-6" size={64} strokeWidth={1} />
            <h3 className="text-xl font-black uppercase tracking-[0.3em]">No Hardware Found</h3>
            <p className="text-xs font-bold uppercase tracking-widest mt-4">Adjust your search or filter parameters</p>
          </div>
        )}
        </div>
        </div>
      </main>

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

      <Footer />
    </div>
  );
};

export default ProductListing;
