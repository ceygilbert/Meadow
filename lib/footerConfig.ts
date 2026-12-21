import { useState, useEffect, useCallback } from 'react';

export interface FooterMenuItem {
  id: string;
  name: string;
  url: string;
  openInNewTab?: boolean;
  isVisible?: boolean;
}

export interface FooterColumn {
  id: string;
  title: string;
  items: FooterMenuItem[];
  isVisible?: boolean;
}

export interface FooterSocialLinks {
  facebook: string;
  instagram: string;
  tiktok: string;
  whatsapp: string;
  xiaohongshu: string;
}

export interface FooterConfig {
  description: string;
  paymentTitle: string;
  logisticTitle: string;
  newsletterTitle: string;
  newsletterText: string;
  copyrightText: string;
  ssmNumber?: string;
  columns: FooterColumn[];
  socialLinks: FooterSocialLinks;
}

export const STORAGE_KEY = 'meadow_footer_config_v1';
export const FOOTER_EVENT_NAME = 'meadow_footer_updated';

export const DEFAULT_FOOTER_CONFIG: FooterConfig = {
  description: "IT retail, distribution and custom PC solutions, serving customers across Johor since 1995.",
  paymentTitle: "Payment Method",
  logisticTitle: "Logistic Services",
  newsletterTitle: "Newsletter",
  newsletterText: "Subscribe our newsletter on for received the latest promotion and campaign on IT Products",
  copyrightText: "© {year} MEADOW COMPUTER - ALL RIGHT RESERVED",
  ssmNumber: "201001037969 [921893-M]",
  socialLinks: {
    facebook: "https://www.facebook.com/share/1K7NghHPxP/?mibextid=wwXIfr",
    instagram: "https://www.instagram.com/meadow.it?igsh=MTBxejNkcmc5ZHJ6cw%3D%3D&utm_source=qr",
    tiktok: "https://www.tiktok.com/@meadowit.my?_r=1&_t=ZS-98nOPPqLcFF",
    whatsapp: "https://wa.me/message/SWV2JDRGAAHHK1",
    xiaohongshu: "https://xhslink.cn/m/1CKc6WkV0ZJ",
  },
  columns: [
    {
      id: "col-company",
      title: "Company",
      isVisible: true,
      items: [
        { id: "c-1", name: "Our Story", url: "/our-story", isVisible: true },
        { id: "c-2", name: "Our Store", url: "/our-stores", isVisible: true },
        { id: "c-3", name: "Events", url: "/events", isVisible: true },
        { id: "c-4", name: "Suppliers", url: "/suppliers", isVisible: true },
        { id: "c-nvidia", name: "Nvidia Supplier", url: "/nvidia-supplier", isVisible: true },
        { id: "c-5", name: "Career", url: "/career", isVisible: true },
      ],
    },
    {
      id: "col-shop",
      title: "Shop With Us",
      isVisible: true,
      items: [
        { id: "s-1", name: "BUILD YOUR OWN PC", url: "/customised", isVisible: true },
        { id: "s-2", name: "Desktop", url: "/products?category=desktop", isVisible: true },
        { id: "s-3", name: "Display", url: "/products?category=display", isVisible: true },
        { id: "s-4", name: "Laptop", url: "/products?category=laptop", isVisible: true },
        { id: "s-5", name: "Networking", url: "/products?category=networking", isVisible: true },
        { id: "s-6", name: "PC Component", url: "/products?category=pc-components", isVisible: true },
      ],
    },
    {
      id: "col-support",
      title: "Support",
      isVisible: true,
      items: [
        { id: "sp-1", name: "Track Your Order", url: "/track-order", isVisible: true },
        { id: "sp-2", name: "Warranty", url: "/warranty", isVisible: true },
        { id: "sp-3", name: "Terms & Conditions", url: "/product-policy", isVisible: true },
        { id: "sp-4", name: "Contact Us", url: "/contact", isVisible: true },
        { id: "sp-5", name: "Customer Portal", url: "/customer/login", isVisible: true },
      ],
    },
  ],
};

function formatParsedConfig(parsed: any): FooterConfig {
  const parsedColumns = Array.isArray(parsed?.columns) ? parsed.columns : DEFAULT_FOOTER_CONFIG.columns;

  // Check if a supplier link exists in any column; if not, inject it
  const hasSupplierLink = parsedColumns.some((col: FooterColumn) =>
    Array.isArray(col.items) && col.items.some((item) => item.url === '/suppliers' || item.url === '/supplier')
  );

  // Check if Nvidia Supplier link exists in any column; if not, inject it
  const hasNvidiaSupplierLink = parsedColumns.some((col: FooterColumn) =>
    Array.isArray(col.items) && col.items.some((item) => item.url === '/nvidia-supplier' || item.url === '/suppliers/nvidia')
  );

  // Check if a career link exists in any column; if not, inject it
  const hasCareerLink = parsedColumns.some((col: FooterColumn) =>
    Array.isArray(col.items) && col.items.some((item) => item.url === '/career' || item.url === '/careers')
  );

  let finalColumns = parsedColumns;
  if ((!hasSupplierLink || !hasNvidiaSupplierLink || !hasCareerLink) && finalColumns.length > 0) {
    finalColumns = finalColumns.map((col: FooterColumn, idx: number) => {
      if (idx === 0 || col.id === 'col-company') {
        const extraItems: FooterMenuItem[] = [];
        if (!hasSupplierLink) {
          extraItems.push({ id: "c-supplier", name: "Suppliers", url: "/suppliers", isVisible: true });
        }
        if (!hasNvidiaSupplierLink) {
          extraItems.push({ id: "c-nvidia", name: "Nvidia Supplier", url: "/nvidia-supplier", isVisible: true });
        }
        if (!hasCareerLink) {
          extraItems.push({ id: "c-career", name: "Career", url: "/career", isVisible: true });
        }
        return {
          ...col,
          items: [
            ...(col.items || []),
            ...extraItems,
          ],
        };
      }
      return col;
    });
  }

  const normalizeFooterUrl = (rawUrl: string): string => {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return trimmed;
    const categoryAlias = (slug: string) => {
      const lower = slug.trim().toLowerCase();
      if (lower === 'pc-component') return 'pc-components';
      return lower;
    };
    const pathMatch = trimmed.match(/^\/products\/([^/?#]+)$/i);
    if (pathMatch) {
      return `/products?category=${categoryAlias(decodeURIComponent(pathMatch[1]))}`;
    }
    const queryMatch = trimmed.match(/^\/products\?category=([^&#]+)(.*)$/i);
    if (queryMatch) {
      return `/products?category=${categoryAlias(decodeURIComponent(queryMatch[1]))}${queryMatch[2] || ''}`;
    }
    return trimmed;
  };

  finalColumns = finalColumns.map((col: FooterColumn) => ({
    ...col,
    items: (col.items || []).map((item) => ({
      ...item,
      url: normalizeFooterUrl(item.url),
    })),
  }));

  return {
    ...DEFAULT_FOOTER_CONFIG,
    ...parsed,
    ssmNumber: parsed?.ssmNumber !== undefined ? parsed.ssmNumber : (DEFAULT_FOOTER_CONFIG.ssmNumber || ''),
    socialLinks: {
      ...DEFAULT_FOOTER_CONFIG.socialLinks,
      ...(parsed?.socialLinks || {}),
    },
    columns: finalColumns,
  };
}

/**
 * Retrieve the cached footer configuration from localStorage for instantaneous rendering.
 * Falls back safely to DEFAULT_FOOTER_CONFIG.
 */
export function getFooterConfig(): FooterConfig {
  if (typeof window === 'undefined') return DEFAULT_FOOTER_CONFIG;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_FOOTER_CONFIG;
    const parsed = JSON.parse(raw);
    return formatParsedConfig(parsed);
  } catch (err) {
    console.warn('Error reading footer config from localStorage:', err);
    return DEFAULT_FOOTER_CONFIG;
  }
}

/**
 * Asynchronously fetch the authoritative footer configuration from the server and database.
 * Updates local cache and notifies all tabs/components.
 */
export async function fetchFooterConfig(): Promise<FooterConfig> {
  try {
    const res = await fetch('/api/settings/footer_config', { cache: 'no-store' });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const result = await res.json();
      if (result && result.data && typeof result.data === 'object' && Array.isArray(result.data.columns)) {
        const formatted = formatParsedConfig(result.data);
        if (typeof window !== 'undefined') {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(formatted));
          window.dispatchEvent(new CustomEvent(FOOTER_EVENT_NAME, { detail: formatted }));
        }
        return formatted;
      }
    }
  } catch (err) {
    console.warn('[FooterConfig] Remote fetch failed, falling back to local cache:', err);
  }
  return getFooterConfig();
}

/**
 * Save footer configuration to localStorage and asynchronously sync to server/database.
 */
export function saveFooterConfig(config: FooterConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    window.dispatchEvent(new CustomEvent(FOOTER_EVENT_NAME, { detail: config }));
  } catch (err) {
    console.error('Failed to save footer config to localStorage:', err);
  }

  // Persist to server / database asynchronously
  fetch('/api/settings/footer_config', {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value: config }),
  }).catch((err) => {
    console.warn('[FooterConfig] Background save to server failed:', err);
  });
}

/**
 * Save footer configuration and await confirmation from the database/server.
 */
export async function saveFooterConfigAsync(config: FooterConfig): Promise<boolean> {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
      window.dispatchEvent(new CustomEvent(FOOTER_EVENT_NAME, { detail: config }));
    } catch (err) {
      console.error('Failed to save footer config to localStorage:', err);
    }
  }

  try {
    const res = await fetch('/api/settings/footer_config', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: config }),
    });
    const contentType = res.headers.get('content-type') || '';
    return res.ok && contentType.includes('application/json');
  } catch (err) {
    console.error('[FooterConfig] Failed to persist footer config to server:', err);
    return false;
  }
}

/**
 * Reset footer configuration to factory defaults in localStorage and on the server.
 */
export async function resetFooterConfig(): Promise<FooterConfig> {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(STORAGE_KEY);
      window.dispatchEvent(new CustomEvent(FOOTER_EVENT_NAME, { detail: DEFAULT_FOOTER_CONFIG }));
    } catch (err) {
      console.error('Failed to reset footer config:', err);
    }
  }

  try {
    await fetch('/api/settings/footer_config', { method: 'DELETE', cache: 'no-store' });
  } catch (err) {
    console.warn('[FooterConfig] Failed to reset footer config on server:', err);
  }

  return DEFAULT_FOOTER_CONFIG;
}

/**
 * React hook for consuming and dynamically synchronizing the footer configuration across all browsers.
 */
export function useFooterConfig() {
  const [config, setConfig] = useState<FooterConfig>(() => getFooterConfig());

  useEffect(() => {
    // 1. Initial cached state
    setConfig(getFooterConfig());

    // 2. Fetch authoritative configuration from server/database
    fetchFooterConfig().then((serverConfig) => {
      if (serverConfig) {
        setConfig(serverConfig);
      }
    });

    const handleCustomEvent = (e: Event) => {
      const custom = e as CustomEvent<FooterConfig>;
      if (custom.detail) {
        setConfig(custom.detail);
      } else {
        setConfig(getFooterConfig());
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY || e.key === null) {
        setConfig(getFooterConfig());
      }
    };

    window.addEventListener(FOOTER_EVENT_NAME, handleCustomEvent);
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener(FOOTER_EVENT_NAME, handleCustomEvent);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const save = useCallback((newConfig: FooterConfig) => {
    saveFooterConfig(newConfig);
    setConfig(newConfig);
  }, []);

  const reset = useCallback(async () => {
    const def = await resetFooterConfig();
    setConfig(def);
  }, []);

  return { config, setConfig, save, reset };
}
