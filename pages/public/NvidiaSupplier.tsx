import React, { useEffect, useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Laptop,
  Image as ImageIcon,
  Loader2,
} from 'lucide-react';
import PublicNavbar from '../../components/PublicNavbar';
import Breadcrumbs from '../../components/Breadcrumbs';
import Footer from '../../components/Footer';
import SidebarCart from '../../components/SidebarCart';
import { supabase } from '../../lib/supabase';
import { Product, Brand, isProductPublished } from '../../types';
import { useAuth } from '../../lib/AuthContext';
import { useCart } from '../../lib/CartContext';
import { useNvidiaSupplierConfig } from '../../lib/nvidiaSupplierConfig';

const RED_LOGO_URL = '/assets/aistudio/Meadow_Full_Logo_a6cde55f.png';
const WHITE_LOGO_URL = '/assets/aistudio/Meadow_Full_Logo__White__51de8500.png';
const NVIDIA_LIGHT_LOGO_URL = '/assets/aistudio/nvidia-logo-horiz-light.png';
const NVIDIA_DARK_LOGO_URL = '/assets/aistudio/nvidia-logo-horiz-wht-16x9_b4937f65.png';

const isNvidiaBrand = (brand: Brand): boolean => {
  return (brand.name || '').trim().toLowerCase() === 'nvidia';
};

const NvidiaSupplierPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { config } = useNvidiaSupplierConfig();

  const [products, setProducts] = useState<Product[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [scrolled, setScrolled] = useState(false);

  const {
    cart,
    isCartOpen,
    setIsCartOpen,
    updateQuantity: updateCartQuantity,
    removeFromCart: removeCartItem,
  } = useCart();

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 50);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    let active = true;
    const loadProducts = async () => {
      setLoadingProducts(true);
      try {
        const [prodsRes, brandsRes] = await Promise.all([
          supabase.from('products').select('*').order('created_at', { ascending: false }),
          supabase.from('brands').select('*'),
        ]);
        if (!prodsRes.error && prodsRes.data && active) {
          setProducts(prodsRes.data.filter(isProductPublished));
        }
        if (!brandsRes.error && brandsRes.data && active) {
          setBrands(brandsRes.data);
        }
      } catch (err) {
        console.error('Error loading Nvidia Supplier products:', err);
      } finally {
        if (active) setLoadingProducts(false);
      }
    };
    loadProducts();
    return () => {
      active = false;
    };
  }, []);

  const displayedProducts = useMemo(() => {
    const nvidiaBrandIds = new Set(
      brands.filter(isNvidiaBrand).map((b) => String(b.id))
    );
    if (nvidiaBrandIds.size === 0) return [];

    const nvidiaProducts = products.filter(
      (p) => p.brand_id && nvidiaBrandIds.has(String(p.brand_id))
    );

    const selectedIds = config.selectedProductIds || [];
    if (selectedIds.length === 0) {
      return nvidiaProducts;
    }

    const nvidiaMap = new Map<string, Product>();
    nvidiaProducts.forEach((p) => nvidiaMap.set(p.id, p));
    const curated = selectedIds
      .map((id) => nvidiaMap.get(id))
      .filter((p): p is Product => Boolean(p));

    return curated.length > 0 ? curated : nvidiaProducts;
  }, [products, brands, config.selectedProductIds]);

  const calculateFinalPrice = (p: Product) => {
    if (p.discount_type === 'percentage') {
      return p.price * (1 - p.discount_value / 100);
    }
    if (p.discount_type === 'fixed') {
      return Math.max(0, p.price - p.discount_value);
    }
    return p.price;
  };

  return (
    <div className="min-h-screen bg-white text-black font-sans selection:bg-[#76B900] selection:text-black overflow-x-hidden">
      {/* Main Storefront Navbar */}
      <PublicNavbar
        user={user}
        profile={profile}
        cartCount={cart.reduce((sum, item) => sum + item.quantity, 0)}
        onOpenAuth={() => navigate('/customer/login')}
        onOpenCart={() => setIsCartOpen(true)}
        scrolled={scrolled}
      />

      {/* Breadcrumbs Bar */}
      <div className="bg-white pt-28 md:pt-32 pb-3 border-b border-neutral-100">
        <div className="max-w-[1440px] mx-auto px-4 md:px-10">
          <Breadcrumbs
            homePath="/"
            items={[
              { label: 'Suppliers', path: '/suppliers' },
              { label: 'Nvidia Supplier' },
            ]}
          />
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 1. CAMPAIGN HEADER BANNER (Desktop Rect + Mobile Square)              */}
      {/* ===================================================================== */}
      {(config.heroBannerDesktopUrl || config.heroBannerMobileUrl) && (
        <section className="w-full bg-white border-b border-neutral-100">
          <div className="max-w-[1440px] mx-auto">
            {config.heroBannerDesktopUrl && (
              <img
                src={config.heroBannerDesktopUrl}
                alt={config.heroTitle || 'Light Up the Holidays With NVIDIA'}
                referrerPolicy="no-referrer"
                className="hidden md:block w-full h-auto object-cover"
              />
            )}
            {(config.heroBannerMobileUrl || config.heroBannerDesktopUrl) && (
              <img
                src={config.heroBannerMobileUrl || config.heroBannerDesktopUrl}
                alt={config.heroTitle || 'Light Up the Holidays With NVIDIA'}
                referrerPolicy="no-referrer"
                className="block md:hidden w-full h-auto object-cover"
              />
            )}
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* 2. HERO EDITORIAL & PARTNER CO-BRAND SECTION (UI Spec 1 & 2 Top)      */}
      {/* ===================================================================== */}
      <section className="w-full bg-white py-[60px]">
        <div className="max-w-[1120px] mx-auto px-6 md:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Square Visual (from UI_design_05551035.jpg) */}
            <div className="lg:col-span-5">
              {config.introImageUrl ? (
                <div className="w-full aspect-square overflow-hidden bg-neutral-100">
                  <img
                    src={config.introImageUrl}
                    alt={config.introTitle || 'Light Up The Holidays with NVIDIA'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="w-full aspect-square bg-neutral-100 border border-dashed border-neutral-300 flex flex-col items-center justify-center gap-3 text-neutral-400 p-6 text-center">
                  <ImageIcon size={36} strokeWidth={1.5} />
                  <span className="text-xs font-semibold tracking-wide text-neutral-500">
                    Campaign Visual Placeholder
                  </span>
                </div>
              )}
            </div>

            {/* Right Editorial Copy + Partner Co-Brand Lockup (60px / 30px Spec) */}
            <div className="lg:col-span-7">
              <h1 className="text-[30px] sm:text-[36px] leading-[1.25] font-bold text-black tracking-tight text-balance">
                {config.heroTitle}
              </h1>

              {config.heroSubtitle && (
                <h2 className="mt-[30px] text-[20px] sm:text-[24px] leading-[1.25] font-bold text-black text-balance">
                  {config.heroSubtitle}
                </h2>
              )}

              {config.heroDescription && (
                <p className="mt-[30px] text-[15px] leading-[1.7] text-[#333333] font-normal">
                  {config.heroDescription}
                </p>
              )}

              {/* Partner + NVIDIA Co-Branding Row */}
              <div className="mt-[30px] flex flex-wrap items-center gap-6 sm:gap-8">
                <div className="relative w-[122px] h-[40px] overflow-hidden shrink-0">
                  <img
                    src={RED_LOGO_URL}
                    alt="Meadow Computer"
                    referrerPolicy="no-referrer"
                    className="absolute -left-[5px] -top-[73px] w-[130px] h-[174px] max-w-none select-none"
                  />
                </div>
                <span className="h-9 w-px bg-neutral-200 shrink-0" aria-hidden="true" />
                <img
                  src={NVIDIA_LIGHT_LOGO_URL}
                  alt="NVIDIA"
                  referrerPolicy="no-referrer"
                  className="h-[36px] w-auto object-contain select-none shrink-0"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 3. BLACK PRODUCT SHOWCASE + CO-BRAND LEGAL FOOTER (UI_design2)        */}
      {/* ===================================================================== */}
      <section id="nvidia-products" className="w-full bg-black text-white pt-[60px] pb-[90px]">
        <div className="max-w-[1160px] mx-auto px-6 md:px-10">
          {/* H3 28/35 Centered Heading */}
          <h2 className="text-[24px] sm:text-[28px] leading-[35px] font-bold text-white text-center tracking-tight">
            {config.showcaseTitle || 'Unwrap Ultimate Performance with NVIDIA'}
          </h2>

          {/* 60px top spacing -> 3-Column Live NVIDIA Product Showcase */}
          <div className="mt-[60px]">
            {loadingProducts ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3">
                <Loader2 size={32} className="animate-spin text-[#76B900]" />
                <p className="text-xs font-semibold text-neutral-400">
                  Loading NVIDIA products...
                </p>
              </div>
            ) : displayedProducts.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-x-10 gap-y-14">
                {displayedProducts.map((product) => {
                  const finalPrice = calculateFinalPrice(product);
                  const hasDiscount =
                    product.discount_type !== 'none' && product.discount_value > 0;

                  return (
                    <div
                      key={product.id}
                      className="flex flex-col items-center text-center group"
                    >
                      {/* Clean Product Visual */}
                      <Link
                        to={`/product/${product.slug}`}
                        className="w-full h-[180px] flex items-center justify-center px-4"
                      >
                        {product.image_url ? (
                          <img
                            src={product.image_url}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                          />
                        ) : (
                          <Laptop
                            size={112}
                            strokeWidth={1.4}
                            className="text-white/90 group-hover:text-[#76B900] transition-colors"
                          />
                        )}
                      </Link>

                      {/* 30px spacing -> H5 20/25 Product Title */}
                      <Link
                        to={`/product/${product.slug}`}
                        className="mt-[30px] block max-w-[320px]"
                      >
                        <h3 className="text-[19px] sm:text-[20px] leading-[25px] font-bold text-white group-hover:text-[#76B900] transition-colors line-clamp-2">
                          {product.name}
                        </h3>
                      </Link>

                      {/* Clean Price Line */}
                      {finalPrice > 0 && (
                        <div className="mt-2.5 flex items-baseline justify-center gap-2 tabular-nums">
                          <span className="text-sm font-bold text-neutral-200">
                            RM{' '}
                            {finalPrice.toLocaleString('en-MY', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                          {hasDiscount && (
                            <span className="text-xs text-neutral-500 line-through">
                              RM{' '}
                              {product.price.toLocaleString('en-MY', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                          )}
                        </div>
                      )}

                      {/* 30px spacing -> Official #76B900 Buy Now Button */}
                      <Link
                        to={`/product/${product.slug}`}
                        className="mt-[30px] inline-flex items-center justify-center bg-[#76B900] hover:bg-[#86CF00] active:scale-[0.98] text-black font-bold text-[14px] leading-none px-7 py-3 transition-all whitespace-nowrap"
                      >
                        Buy Now
                      </Link>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-12 text-center">
                <p className="text-sm font-semibold text-neutral-300">
                  No NVIDIA brand products are currently listed.
                </p>
                <p className="mt-2 text-xs text-neutral-500">
                  Products assigned to the NVIDIA brand in your catalog will appear here automatically.
                </p>
              </div>
            )}
          </div>

          {/* 60px spacing -> Horizontal Hairline Divider */}
          <hr className="mt-[60px] border-0 border-t border-white/25" />

          {/* 60px spacing -> Centered Partner + NVIDIA Logo Lockup */}
          <div className="mt-[60px] flex flex-wrap items-center justify-center gap-6 sm:gap-8">
            <div className="relative w-[122px] h-[40px] overflow-hidden shrink-0">
              <img
                src={WHITE_LOGO_URL}
                alt="Meadow Computer"
                referrerPolicy="no-referrer"
                className="absolute -left-[5px] -top-[73px] w-[130px] h-[174px] max-w-none select-none"
              />
            </div>
            <span className="h-9 w-px bg-white/25 shrink-0" aria-hidden="true" />
            <div className="relative w-[194px] h-[40px] overflow-hidden shrink-0">
              <img
                src={NVIDIA_DARK_LOGO_URL}
                alt="NVIDIA"
                referrerPolicy="no-referrer"
                className="absolute -left-[36px] -top-[55px] w-[266px] h-[150px] max-w-none select-none"
              />
            </div>
          </div>

          {/* 30px spacing -> Legal Disclaimer */}
          {config.legalDisclaimer && (
            <p className="mt-[30px] text-[11px] leading-[1.6] text-neutral-400 text-center max-w-[920px] mx-auto">
              {config.legalDisclaimer}
            </p>
          )}
        </div>
      </section>

      {/* Sidebar Cart */}
      <SidebarCart
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cart}
        onUpdateQuantity={updateCartQuantity}
        onRemoveItem={removeCartItem}
        checkoutPath="/checkout-light"
        viewCartPath="/cart"
      />

      {/* Storefront Footer */}
      <Footer theme="light" />
    </div>
  );
};

export default NvidiaSupplierPage;
