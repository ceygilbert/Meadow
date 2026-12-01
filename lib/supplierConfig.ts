import { useState, useEffect, useCallback } from 'react';

export interface SupplierPageConfig {
  // Top Banner
  bannerImageUrl: string;
  bannerTitle: string;
  bannerSubtitle: string;
  bannerBadge: string;
  bannerButtonText: string;
  bannerButtonLink: string;
  bannerOverlayOpacity: number; // e.g. 65
  bannerHeight?: number; // e.g. 680 (height in px)
  bannerImageFit?: 'cover' | 'contain'; // 'cover' or 'contain'

  // Showcase Section (Text above products grid)
  sectionBadge: string;
  sectionTitle: string;
  sectionDescription: string;

  // Selected Product IDs (Strict: ONLY these products are displayed)
  selectedProductIds: string[];
}

export const SUPPLIER_STORAGE_KEY = 'meadow_supplier_page_config_v1';
export const SUPPLIER_EVENT_NAME = 'meadow_supplier_page_updated';
export const SUPPLIER_CHANNEL_NAME = 'meadow_supplier_sync';

export const DEFAULT_SUPPLIER_CONFIG: SupplierPageConfig = {
  bannerImageUrl: "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=2000&q=80",
  bannerTitle: "Authorized Direct Supplier & Distribution",
  bannerSubtitle: "Direct supply of premier computing hardware, enterprise systems, and components with official manufacturer warranties.",
  bannerBadge: "OFFICIAL DISTRIBUTION & SUPPLY NETWORK",
  bannerButtonText: "Explore Supplier Products",
  bannerButtonLink: "#supplier-products",
  bannerOverlayOpacity: 65,
  bannerHeight: 680,
  bannerImageFit: 'cover',

  sectionBadge: "VERIFIED HARDWARE",
  sectionTitle: "Official Supplier Products",
  sectionDescription: "Explore our verified catalog of distributor-sourced desktop systems, enterprise laptops, high-performance parts, and displays.",
  
  selectedProductIds: [],
};

// Create or reuse BroadcastChannel if available in browser
let broadcastChannel: BroadcastChannel | null = null;
if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
  try {
    broadcastChannel = new BroadcastChannel(SUPPLIER_CHANNEL_NAME);
  } catch (e) {
    console.warn('BroadcastChannel initialization error:', e);
  }
}

/**
 * Synchronous read from localStorage for instant zero-flicker UI render.
 */
export function getSupplierConfig(): SupplierPageConfig {
  if (typeof window === 'undefined') return DEFAULT_SUPPLIER_CONFIG;
  try {
    const raw = localStorage.getItem(SUPPLIER_STORAGE_KEY);
    if (!raw) return DEFAULT_SUPPLIER_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SUPPLIER_CONFIG,
      ...parsed,
      selectedProductIds: Array.isArray(parsed.selectedProductIds) ? parsed.selectedProductIds : []
    };
  } catch (err) {
    console.warn('Error reading supplier page config from localStorage:', err);
    return DEFAULT_SUPPLIER_CONFIG;
  }
}

/**
 * Fetch latest supplier configuration directly from MySQL via /api/settings/supplier_settings.
 */
export async function fetchSupplierConfig(): Promise<SupplierPageConfig> {
  try {
    const res = await fetch('/api/settings/supplier_settings', { cache: 'no-store' });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const json = await res.json();
      if (json && json.data && typeof json.data === 'object') {
        const merged: SupplierPageConfig = {
          ...DEFAULT_SUPPLIER_CONFIG,
          ...json.data,
          selectedProductIds: Array.isArray(json.data.selectedProductIds) ? json.data.selectedProductIds : [],
        };
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem(SUPPLIER_STORAGE_KEY, JSON.stringify(merged));
          } catch {}
        }
        return merged;
      }
    }
  } catch (err) {
    console.warn('[SupplierConfig] MySQL API fetch warning:', err);
  }

  return getSupplierConfig();
}

/**
 * Save supplier page configuration directly to MySQL and synchronize across tabs.
 */
export async function saveSupplierConfig(config: SupplierPageConfig): Promise<{ success: boolean; message?: string }> {
  const sanitizedConfig: SupplierPageConfig = {
    ...DEFAULT_SUPPLIER_CONFIG,
    ...config,
    selectedProductIds: Array.isArray(config.selectedProductIds) ? config.selectedProductIds : [],
  };

  // 1. Persist directly to MySQL `app_settings` via backend API
  const res = await fetch('/api/settings/supplier_settings', {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value: sanitizedConfig }),
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(`Server returned non-JSON response (HTTP ${res.status}).`);
  }
  const result = await res.json();
  if (!res.ok) {
    throw new Error(result.error || 'Failed to save supplier settings to MySQL.');
  }

  // 2. Update local cache & broadcast to open tabs
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(SUPPLIER_STORAGE_KEY, JSON.stringify(sanitizedConfig));
      window.dispatchEvent(new CustomEvent(SUPPLIER_EVENT_NAME, { detail: sanitizedConfig }));
      if (broadcastChannel) {
        broadcastChannel.postMessage({ type: 'UPDATE', config: sanitizedConfig });
      }
    } catch (err) {
      console.error('Failed to sync supplier page config locally:', err);
    }
  }

  return {
    success: true,
    message: result.storage === 'mysql'
      ? 'Saved to MySQL database & synchronized!'
      : 'Settings saved & synchronized!',
  };
}

/**
 * Reset supplier page configuration to default values in MySQL and locally.
 */
export async function resetSupplierConfig(): Promise<SupplierPageConfig> {
  try {
    await fetch('/api/settings/supplier_settings', { method: 'DELETE', cache: 'no-store' });
  } catch {}

  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(SUPPLIER_STORAGE_KEY);
      window.dispatchEvent(new CustomEvent(SUPPLIER_EVENT_NAME, { detail: DEFAULT_SUPPLIER_CONFIG }));
      if (broadcastChannel) {
        broadcastChannel.postMessage({ type: 'UPDATE', config: DEFAULT_SUPPLIER_CONFIG });
      }
    } catch (err) {
      console.error('Failed to reset supplier page config:', err);
    }
  }

  return DEFAULT_SUPPLIER_CONFIG;
}

/**
 * React hook for consuming and updating supplier page configuration with real-time sync.
 */
export function useSupplierConfig() {
  const [config, setConfig] = useState<SupplierPageConfig>(() => getSupplierConfig());
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // 1. Read immediate local value
    setConfig(getSupplierConfig());

    // 2. Fetch remote DB value asynchronously to ensure sync across devices/browsers
    fetchSupplierConfig().then((fresh) => {
      setConfig(fresh);
    });

    // 3. Listen to CustomEvent in current window
    const handleCustomEvent = (e: Event) => {
      const custom = e as CustomEvent<SupplierPageConfig>;
      if (custom.detail) {
        setConfig(custom.detail);
      } else {
        setConfig(getSupplierConfig());
      }
    };

    // 4. Listen to StorageEvent (other windows with same origin)
    const handleStorage = (e: StorageEvent) => {
      if (e.key === SUPPLIER_STORAGE_KEY || e.key === null) {
        setConfig(getSupplierConfig());
      }
    };

    // 5. Listen to BroadcastChannel (real-time cross-tab message)
    const handleChannelMessage = (e: MessageEvent) => {
      if (e.data && e.data.config) {
        setConfig(e.data.config);
      }
    };

    window.addEventListener(SUPPLIER_EVENT_NAME, handleCustomEvent);
    window.addEventListener('storage', handleStorage);
    if (broadcastChannel) {
      broadcastChannel.addEventListener('message', handleChannelMessage);
    }

    return () => {
      window.removeEventListener(SUPPLIER_EVENT_NAME, handleCustomEvent);
      window.removeEventListener('storage', handleStorage);
      if (broadcastChannel) {
        broadcastChannel.removeEventListener('message', handleChannelMessage);
      }
    };
  }, []);

  const save = useCallback(async (newConfig: SupplierPageConfig) => {
    setConfig(newConfig);
    return await saveSupplierConfig(newConfig);
  }, []);

  const reset = useCallback(async () => {
    const def = await resetSupplierConfig();
    setConfig(def);
    return def;
  }, []);

  return { config, setConfig, save, reset, loading };
}
