import { useState, useEffect, useCallback } from 'react';

export interface NvidiaFeatureCard {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
}

export interface NvidiaSupplierConfig {
  // Campaign Banner Images (Desktop Wide + Mobile/Square)
  heroBannerDesktopUrl: string;
  heroBannerMobileUrl: string;

  // Hero & Intro Editorial Copy (Following NVIDIA Holiday UI Spec)
  heroTitle: string;
  heroSubtitle: string;
  heroDescription: string;
  introImageUrl: string;
  introTitle: string;
  introDescription: string;

  // Features and Benefits Section (3x2 Grid)
  featuresSectionTitle: string;
  features: NvidiaFeatureCard[];

  // Black Product Showcase Section ("Unwrap Ultimate Performance with NVIDIA")
  showcaseTitle: string;
  selectedProductIds: string[];

  // Legal Disclaimer
  legalDisclaimer: string;
}

export const NVIDIA_SUPPLIER_STORAGE_KEY = 'meadow_nvidia_supplier_config_v1';
export const NVIDIA_SUPPLIER_EVENT_NAME = 'meadow_nvidia_supplier_updated';
export const NVIDIA_SUPPLIER_CHANNEL_NAME = 'meadow_nvidia_supplier_sync';

export const DEFAULT_NVIDIA_FEATURES: NvidiaFeatureCard[] = [
  {
    id: 'feat-dlss',
    title: 'Supreme Speed. Superior Visuals. Powered by AI.',
    description:
      'NVIDIA DLSS is a revolutionary suite of neural rendering technologies that uses AI to boost FPS, reduce latency, and improve image quality. DLSS 4 brings new Multi Frame Generation and enhanced Ray Reconstruction and Super Resolution.',
    imageUrl: '',
  },
  {
    id: 'feat-studio',
    title: 'Your Creative AI-dvantage',
    description:
      'Unleash your creative passion this holiday season with NVIDIA Studio. NVIDIA products unlock transformative performance for video editing, 3D rendering, and graphic design with RTX accelerations in top creative apps, rock-solid Studio drivers, and AI-assisted workflows—a perfect reason to celebrate the season.',
    imageUrl: '',
  },
  {
    id: 'feat-local-ai',
    title: 'Advanced AI. Running Right on Your Device.',
    description:
      'Run powerful AI models and applications locally on your NVIDIA devices this holiday season. From image generation to coding assistants, enjoy accelerated performance, more control over your data, and the flexibility to explore, create, and build without cloud token limits.',
    imageUrl: '',
  },
  {
    id: 'feat-rtx',
    title: 'The Ultimate in Path Tracing and AI',
    description:
      'NVIDIA RTX is the ultimate platform to power your gaming and creative passions with full path tracing and neural rendering. Over 1,000 games and applications use RTX to deliver stunning realism and incredible speed with cutting-edge AI features like DLSS Multi Frame Generation—making this holiday the perfect time to upgrade your rig.',
    imageUrl: '',
  },
  {
    id: 'feat-broadcast',
    title: 'NVIDIA Broadcast',
    description:
      'Take your livestreams, voice chats, and video conference calls to the next level with audio and video effects like noise and room echo removal, virtual background, and more. NVIDIA Broadcast is a universal plugin that works with most live streaming, voice chat and video conferencing apps.',
    imageUrl: '',
  },
  {
    id: 'feat-ai-models',
    title: 'The Latest AI Models and Apps. Optimized for NVIDIA.',
    description:
      'Run the latest open source models locally as soon as they launch. NVIDIA collaborates with model labs, leading local AI partners, and communities so more of the models and apps you use are optimized to run their best on NVIDIA products.',
    imageUrl: '',
  },
];

export const DEFAULT_NVIDIA_SUPPLIER_CONFIG: NvidiaSupplierConfig = {
  heroBannerDesktopUrl: '/assets/aistudio/header_rect_ccc9a006.jpeg',
  heroBannerMobileUrl: '/assets/aistudio/header_square_a3397899.jpeg',

  heroTitle: 'Light Up the Holidays With NVIDIA',
  heroSubtitle: "Create, game, and explore what's next with GeForce and Spark.",
  heroDescription:
    'Unleash extraordinary possibilities this holiday season. From conquering the latest games to accelerating content creation to building and using next-generation AI applications, NVIDIA products power every passion. Discover exceptional performance across GeForce RTX laptops and desktops, RTX Spark laptops and compact desktops, DGX Spark, Jetson robotics, G-SYNC monitors, and GeForce NOW cloud gaming.',

  introImageUrl: '/assets/aistudio/-partner-social-bnr-2048x2048_a9119ec1.jpg',
  introTitle: 'Light Up The Holidays with NVIDIA',
  introDescription:
    'Unleash extraordinary possibilities this holiday season. From conquering the latest games to accelerating content creation to building and using next-generation AI applications, NVIDIA products power every passion. Discover exceptional performance across GeForce RTX laptops and desktops, RTX Spark laptops and compact desktops, DGX Spark, Jetson robotics, G-SYNC monitors, and GeForce NOW cloud gaming.',

  featuresSectionTitle: 'Features and Benefits',
  features: DEFAULT_NVIDIA_FEATURES,

  showcaseTitle: 'Unwrap Ultimate Performance with NVIDIA',
  selectedProductIds: [],

  legalDisclaimer:
    '© 2026 NVIDIA Corporation. NVIDIA, the NVIDIA logo, GeForce, GeForce Experience, GeForce RTX, and G-SYNC are registered trademarks and/or trademarks of NVIDIA corporation in the United States and other countries. Performance is measured using various systems and will vary by model. Check with the manufacturer for their particular model and specifications.',
};

let broadcastChannel: BroadcastChannel | null = null;
if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
  try {
    broadcastChannel = new BroadcastChannel(NVIDIA_SUPPLIER_CHANNEL_NAME);
  } catch (e) {
    console.warn('BroadcastChannel initialization error:', e);
  }
}

function normalizeConfig(parsed: any): NvidiaSupplierConfig {
  const mergedFeatures =
    Array.isArray(parsed?.features) && parsed.features.length > 0
      ? parsed.features.map((f: any, idx: number) => ({
          id: f?.id || DEFAULT_NVIDIA_FEATURES[idx]?.id || `feat-${idx}`,
          title: typeof f?.title === 'string' ? f.title : DEFAULT_NVIDIA_FEATURES[idx]?.title || '',
          description:
            typeof f?.description === 'string'
              ? f.description
              : DEFAULT_NVIDIA_FEATURES[idx]?.description || '',
          imageUrl: typeof f?.imageUrl === 'string' ? f.imageUrl : '',
        }))
      : DEFAULT_NVIDIA_FEATURES;

  const mergedIntroImageUrl =
    !parsed?.introImageUrl ||
    parsed.introImageUrl === '/assets/aistudio/header_square_a3397899.jpeg'
      ? DEFAULT_NVIDIA_SUPPLIER_CONFIG.introImageUrl
      : parsed.introImageUrl;

  return {
    ...DEFAULT_NVIDIA_SUPPLIER_CONFIG,
    ...(parsed && typeof parsed === 'object' ? parsed : {}),
    introImageUrl: mergedIntroImageUrl,
    features: mergedFeatures,
    selectedProductIds: Array.isArray(parsed?.selectedProductIds)
      ? parsed.selectedProductIds
      : [],
  };
}

export function getNvidiaSupplierConfig(): NvidiaSupplierConfig {
  if (typeof window === 'undefined') return DEFAULT_NVIDIA_SUPPLIER_CONFIG;
  try {
    const raw = localStorage.getItem(NVIDIA_SUPPLIER_STORAGE_KEY);
    if (!raw) return DEFAULT_NVIDIA_SUPPLIER_CONFIG;
    return normalizeConfig(JSON.parse(raw));
  } catch (err) {
    console.warn('Error reading Nvidia Supplier config from localStorage:', err);
    return DEFAULT_NVIDIA_SUPPLIER_CONFIG;
  }
}

export async function fetchNvidiaSupplierConfig(): Promise<NvidiaSupplierConfig> {
  try {
    const res = await fetch('/api/settings/nvidia_supplier_settings', { cache: 'no-store' });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const json = await res.json();
      if (json && json.data && typeof json.data === 'object') {
        const merged = normalizeConfig(json.data);
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem(NVIDIA_SUPPLIER_STORAGE_KEY, JSON.stringify(merged));
          } catch {}
        }
        return merged;
      }
    }
  } catch (err) {
    console.warn('[NvidiaSupplierConfig] Remote fetch warning:', err);
  }

  return getNvidiaSupplierConfig();
}

export async function saveNvidiaSupplierConfig(
  config: NvidiaSupplierConfig
): Promise<{ success: boolean; message?: string }> {
  const sanitizedConfig = normalizeConfig(config);

  const res = await fetch('/api/settings/nvidia_supplier_settings', {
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
    throw new Error(result.error || 'Failed to save Nvidia Supplier settings.');
  }

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(NVIDIA_SUPPLIER_STORAGE_KEY, JSON.stringify(sanitizedConfig));
      window.dispatchEvent(
        new CustomEvent(NVIDIA_SUPPLIER_EVENT_NAME, { detail: sanitizedConfig })
      );
      if (broadcastChannel) {
        broadcastChannel.postMessage({ type: 'UPDATE', config: sanitizedConfig });
      }
    } catch (err) {
      console.error('Failed to sync Nvidia Supplier config locally:', err);
    }
  }

  return {
    success: true,
    message:
      result.storage === 'mysql'
        ? 'Nvidia Supplier settings saved to MySQL & synchronized!'
        : 'Nvidia Supplier settings saved & synchronized!',
  };
}

export async function resetNvidiaSupplierConfig(): Promise<NvidiaSupplierConfig> {
  try {
    await fetch('/api/settings/nvidia_supplier_settings', {
      method: 'DELETE',
      cache: 'no-store',
    });
  } catch {}

  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(NVIDIA_SUPPLIER_STORAGE_KEY);
      window.dispatchEvent(
        new CustomEvent(NVIDIA_SUPPLIER_EVENT_NAME, {
          detail: DEFAULT_NVIDIA_SUPPLIER_CONFIG,
        })
      );
      if (broadcastChannel) {
        broadcastChannel.postMessage({
          type: 'UPDATE',
          config: DEFAULT_NVIDIA_SUPPLIER_CONFIG,
        });
      }
    } catch (err) {
      console.error('Failed to reset Nvidia Supplier config:', err);
    }
  }

  return DEFAULT_NVIDIA_SUPPLIER_CONFIG;
}

export function useNvidiaSupplierConfig() {
  const [config, setConfig] = useState<NvidiaSupplierConfig>(() => getNvidiaSupplierConfig());

  useEffect(() => {
    setConfig(getNvidiaSupplierConfig());

    fetchNvidiaSupplierConfig().then((fresh) => {
      setConfig(fresh);
    });

    const handleCustomEvent = (e: Event) => {
      const custom = e as CustomEvent<NvidiaSupplierConfig>;
      if (custom.detail) {
        setConfig(custom.detail);
      } else {
        setConfig(getNvidiaSupplierConfig());
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === NVIDIA_SUPPLIER_STORAGE_KEY || e.key === null) {
        setConfig(getNvidiaSupplierConfig());
      }
    };

    const handleChannelMessage = (e: MessageEvent) => {
      if (e.data && e.data.config) {
        setConfig(e.data.config);
      }
    };

    window.addEventListener(NVIDIA_SUPPLIER_EVENT_NAME, handleCustomEvent);
    window.addEventListener('storage', handleStorage);
    if (broadcastChannel) {
      broadcastChannel.addEventListener('message', handleChannelMessage);
    }

    return () => {
      window.removeEventListener(NVIDIA_SUPPLIER_EVENT_NAME, handleCustomEvent);
      window.removeEventListener('storage', handleStorage);
      if (broadcastChannel) {
        broadcastChannel.removeEventListener('message', handleChannelMessage);
      }
    };
  }, []);

  const save = useCallback(async (newConfig: NvidiaSupplierConfig) => {
    setConfig(newConfig);
    return await saveNvidiaSupplierConfig(newConfig);
  }, []);

  const reset = useCallback(async () => {
    const def = await resetNvidiaSupplierConfig();
    setConfig(def);
    return def;
  }, []);

  return { config, setConfig, save, reset };
}
