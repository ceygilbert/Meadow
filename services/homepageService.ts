import { HomePageSettings } from '../types';

export const DEFAULT_HOMEPAGE_SETTINGS: HomePageSettings = {
  id: 'home',
  hero_bg_text: 'Precision Engineering',
  hero_title: 'Next-Gen Computing & Custom Builds',
  hero_subtitle: 'Explore high performance laptops, workstations, and custom PC components.',
  banners: [
    {
      id: 'banner-1',
      image_url: 'https://hxfftpvzumcvtnzbpegb.supabase.co/storage/v1/object/public/generals/banner_1.png',
      title: 'Precision Performance',
      subtitle: 'Build your dream custom rig with top hardware',
      link: '/nvidia-supplier',
      button_text: 'Start Building',
      is_active: true
    },
    {
      id: 'banner-2',
      image_url: 'https://hxfftpvzumcvtnzbpegb.supabase.co/storage/v1/object/public/generals/banner_2.jpg',
      title: 'Flagship Laptops & Monitors',
      subtitle: 'Discover top deals on laptops & displays',
      link: '/products?category=laptop',
      button_text: 'Shop Laptops',
      is_active: true
    }
  ],
  categories: [
    { id: 'cat-1', name: 'PC Component', slug: 'pc-component', image_url: 'https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&q=80', is_active: true, order: 1 },
    { id: 'cat-2', name: 'Laptop', slug: 'laptop', image_url: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&q=80', is_active: true, order: 2 },
    { id: 'cat-3', name: 'Peripheral', slug: 'peripheral', image_url: 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?auto=format&fit=crop&q=80', is_active: true, order: 3 },
    { id: 'cat-4', name: 'Monitor', slug: 'monitor', image_url: 'https://images.unsplash.com/photo-1551645120-d70bfe84c826?auto=format&fit=crop&q=80', is_active: true, order: 4 },
    { id: 'cat-5', name: 'Desktop', slug: 'desktop', image_url: 'https://images.unsplash.com/photo-1593640408182-31c70c8268f5?auto=format&fit=crop&q=80', is_active: true, order: 5 },
    { id: 'cat-6', name: 'Home & Office', slug: 'home-office', image_url: 'https://images.unsplash.com/photo-1524758631624-e2822e304c36?auto=format&fit=crop&q=80', is_active: true, order: 6 },
    { id: 'cat-7', name: 'Networking', slug: 'networking', image_url: 'https://images.unsplash.com/photo-1544197150-b99a580bb7a8?auto=format&fit=crop&q=80', is_active: true, order: 7 },
    { id: 'cat-8', name: 'Smart Home', slug: 'smart-home', image_url: 'https://hxfftpvzumcvtnzbpegb.supabase.co/storage/v1/object/public/generals/smart_house.jpg?auto=format&fit=crop&q=80', is_active: true, order: 8 }
  ],
  custom_pc_title: 'Build Your Own PC.',
  custom_pc_subtitle: 'Pick your parts step by step to build your dream PC that suits your budget and needs. Full warranty and after-sales support.',
  custom_pc_btn_text: 'Start Building',
  custom_pc_btn_link: '/customised',
  custom_pc_bg_image: 'https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&q=80',
  store_section_title: 'Visit Our Store.',
  store_card_title: 'View All Meadow\nComputer All Locations.',
  store_btn_text: 'Our Locations',
  store_btn_link: '/our-stores',
  store_video_label: 'TAMAN PELANGI ASUS STORE',
  store_media_url: '/assets/aistudio/locator_vd_bdc4e941.webm',
  store_media_type: 'video'
};

const LOCAL_STORAGE_KEY = 'meadow_homepage_settings';

function mergeHomePageSettings(raw: any): HomePageSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_HOMEPAGE_SETTINGS };
  }
  return {
    id: 'home',
    hero_bg_text: raw.hero_bg_text ?? DEFAULT_HOMEPAGE_SETTINGS.hero_bg_text,
    hero_title: raw.hero_title ?? DEFAULT_HOMEPAGE_SETTINGS.hero_title,
    hero_subtitle: raw.hero_subtitle ?? DEFAULT_HOMEPAGE_SETTINGS.hero_subtitle,
    banners: Array.isArray(raw.banners) && raw.banners.length > 0 ? raw.banners : DEFAULT_HOMEPAGE_SETTINGS.banners,
    categories: Array.isArray(raw.categories) && raw.categories.length > 0 ? raw.categories : DEFAULT_HOMEPAGE_SETTINGS.categories,
    custom_pc_title: raw.custom_pc_title ?? DEFAULT_HOMEPAGE_SETTINGS.custom_pc_title,
    custom_pc_subtitle: raw.custom_pc_subtitle ?? DEFAULT_HOMEPAGE_SETTINGS.custom_pc_subtitle,
    custom_pc_btn_text: raw.custom_pc_btn_text ?? DEFAULT_HOMEPAGE_SETTINGS.custom_pc_btn_text,
    custom_pc_btn_link: raw.custom_pc_btn_link ?? DEFAULT_HOMEPAGE_SETTINGS.custom_pc_btn_link,
    custom_pc_bg_image: raw.custom_pc_bg_image ?? DEFAULT_HOMEPAGE_SETTINGS.custom_pc_bg_image,
    store_section_title: raw.store_section_title ?? DEFAULT_HOMEPAGE_SETTINGS.store_section_title,
    store_card_title: raw.store_card_title ?? DEFAULT_HOMEPAGE_SETTINGS.store_card_title,
    store_btn_text: raw.store_btn_text ?? DEFAULT_HOMEPAGE_SETTINGS.store_btn_text,
    store_btn_link: raw.store_btn_link ?? DEFAULT_HOMEPAGE_SETTINGS.store_btn_link,
    store_video_label: raw.store_video_label ?? DEFAULT_HOMEPAGE_SETTINGS.store_video_label,
    store_media_url:
      !raw.store_media_url ||
      String(raw.store_media_url).includes('illuminatelabs.space')
        ? DEFAULT_HOMEPAGE_SETTINGS.store_media_url
        : raw.store_media_url,
    store_media_type: raw.store_media_type ?? DEFAULT_HOMEPAGE_SETTINGS.store_media_type,
    updated_at: raw.updated_at,
  };
}

export async function fetchHomePageSettings(): Promise<HomePageSettings> {
  // 1. Primary: Fetch authoritative settings from MySQL via /api/settings/homepage_settings
  try {
    const res = await fetch('/api/settings/homepage_settings', { cache: 'no-store' });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const json = await res.json();
      if (json && json.data && typeof json.data === 'object') {
        const merged = mergeHomePageSettings(json.data);
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
        } catch {}
        return merged;
      }
    }
  } catch (err) {
    console.warn('[HomePageSettings] MySQL API fetch warning:', err);
  }

  // 2. Fallback to LocalStorage cache if offline
  try {
    const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (cached) {
      return mergeHomePageSettings(JSON.parse(cached));
    }
  } catch (e) {
    console.error('Error parsing cached homepage settings:', e);
  }

  return { ...DEFAULT_HOMEPAGE_SETTINGS };
}

export async function saveHomePageSettings(settings: HomePageSettings): Promise<{ success: boolean; message?: string }> {
  const settingsToSave = {
    ...settings,
    id: 'home',
    updated_at: new Date().toISOString(),
  };

  // 1. Persist directly to MySQL `app_settings` via backend API
  const res = await fetch('/api/settings/homepage_settings', {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value: settingsToSave }),
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(`Server returned non-JSON response (HTTP ${res.status}).`);
  }
  const result = await res.json();
  if (!res.ok) {
    throw new Error(result.error || 'Failed to save Home Page settings to MySQL.');
  }

  // 2. Update local cache after MySQL save succeeds
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(settingsToSave));
  } catch {}

  return {
    success: true,
    message: result.storage === 'mysql'
      ? 'Home page settings saved to MySQL database successfully!'
      : 'Home page settings saved successfully!',
  };
}

