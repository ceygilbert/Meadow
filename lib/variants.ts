import { Product, ProductVariantGroup, ProductVariantOption } from '../types';

export type SelectedVariantsMap = Record<string, string>;

function parseJsonSafe(val: any): any {
  if (typeof val !== 'string') return val;
  try {
    return JSON.parse(val);
  } catch {
    return null;
  }
}

/**
 * Normalize any raw variant groups into clean ProductVariantGroup[].
 * Filters out groups without a name or without valid non-empty options.
 */
export function normalizeVariantGroups(raw: any): ProductVariantGroup[] {
  const parsed = parseJsonSafe(raw);
  if (!Array.isArray(parsed)) return [];

  const result: ProductVariantGroup[] = [];
  for (const grp of parsed) {
    if (!grp || typeof grp !== 'object') continue;
    const name = String(grp.name || '').trim();
    if (!name) continue;

    const rawOptions = Array.isArray(grp.options) ? grp.options : [];
    const seen = new Set<string>();
    const options: ProductVariantOption[] = [];

    for (const opt of rawOptions) {
      if (typeof opt === 'string') {
        const label = opt.trim();
        if (label && !seen.has(label.toLowerCase())) {
          seen.add(label.toLowerCase());
          options.push({ label, price_delta: 0 });
        }
      } else if (opt && typeof opt === 'object') {
        const label = String(opt.label || opt.value || opt.name || '').trim();
        if (label && !seen.has(label.toLowerCase())) {
          seen.add(label.toLowerCase());
          const deltaNum = Number(opt.price_delta ?? opt.priceDelta ?? 0);
          options.push({
            label,
            price_delta: Number.isFinite(deltaNum) ? deltaNum : 0,
          });
        }
      }
    }

    if (options.length > 0) {
      result.push({ name, options });
    }
  }

  return result;
}

/**
 * Extracts configured flexible variant groups from a Product.
 * Stored in product.variants or product.specs.variants.
 * Returns [] if the product has no variants configured.
 */
export function getProductVariants(product: Partial<Product> | null | undefined): ProductVariantGroup[] {
  if (!product) return [];

  const rootVariants = normalizeVariantGroups((product as any).variants);
  if (rootVariants.length > 0) return rootVariants;

  const specs = parseJsonSafe(product.specs);
  if (specs && typeof specs === 'object') {
    const specVariants = normalizeVariantGroups(specs.variants);
    if (specVariants.length > 0) return specVariants;
  }

  // Legacy support: explicit colors array on product object
  const legacyColors = (product as any).colors;
  if (Array.isArray(legacyColors) && legacyColors.length > 0) {
    const opts = legacyColors
      .map((c: any) => String(c || '').trim())
      .filter(Boolean)
      .map((label: string) => ({ label, price_delta: 0 }));
    if (opts.length > 0) {
      return [{ name: 'Color', options: opts }];
    }
  }

  return [];
}

/**
 * Total selectable variant options count across all groups.
 */
export function getTotalVariantOptionCount(product: Partial<Product> | null | undefined): number {
  const groups = getProductVariants(product);
  return groups.reduce((acc, g) => acc + g.options.length, 0);
}

/**
 * Calculates total price adjustment from the customer's selected variant options.
 */
export function calculateVariantPriceDelta(
  groups: ProductVariantGroup[],
  selected: SelectedVariantsMap | null | undefined
): number {
  if (!selected || groups.length === 0) return 0;
  let totalDelta = 0;
  for (const grp of groups) {
    const chosenLabel = selected[grp.name];
    if (!chosenLabel) continue;
    const opt = grp.options.find((o) => o.label === chosenLabel);
    if (opt && typeof opt.price_delta === 'number' && Number.isFinite(opt.price_delta)) {
      totalDelta += opt.price_delta;
    }
  }
  return totalDelta;
}

/**
 * Cleanly normalizes a selected variants map (removes blank keys/values).
 */
export function cleanSelectedVariants(
  selected: Record<string, any> | null | undefined
): SelectedVariantsMap | null {
  const parsed = parseJsonSafe(selected);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const cleaned: SelectedVariantsMap = {};
  for (const [k, v] of Object.entries(parsed)) {
    const key = String(k || '').trim();
    const val = String(v ?? '').trim();
    if (key && val) {
      cleaned[key] = val;
    }
  }
  return Object.keys(cleaned).length > 0 ? cleaned : null;
}

/**
 * Formats selected variants into a concise readable string, e.g. "Color: Black | Size: Large".
 */
export function formatSelectedVariants(
  selected: Record<string, any> | null | undefined
): string {
  const cleaned = cleanSelectedVariants(selected);
  if (!cleaned) return '';
  return Object.entries(cleaned)
    .map(([k, v]) => `${k}: ${v}`)
    .join(' | ');
}

/**
 * Returns an array of [groupName, optionValue] pairs from a cart item or order item.
 */
export function getItemVariantEntries(item: any): Array<[string, string]> {
  if (!item) return [];
  const cleaned = cleanSelectedVariants(item.selected_variants);
  if (cleaned) {
    return Object.entries(cleaned);
  }

  const label = String(item.variant_label || item.variant || '').trim();
  if (label) {
    return label
      .split('|')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part): [string, string] => {
        const idx = part.indexOf(':');
        if (idx > 0) {
          return [part.slice(0, idx).trim(), part.slice(idx + 1).trim()];
        }
        return ['Variant', part];
      });
  }

  if (item.colour && String(item.colour).trim()) {
    return [['Color', String(item.colour).trim()]];
  }
  if (item.color && String(item.color).trim()) {
    return [['Color', String(item.color).trim()]];
  }

  return [];
}

/**
 * Generates a deterministic cart line ID so different variants of the same product
 * appear as separate rows in the cart, while products without variants keep their plain product ID.
 */
export function buildCartLineId(
  productId: string,
  selected: Record<string, any> | null | undefined
): string {
  const baseId = String(productId || '').trim();
  const cleaned = cleanSelectedVariants(selected);
  if (!cleaned) return baseId;

  const signature = Object.keys(cleaned)
    .sort((a, b) => a.localeCompare(b))
    .map((k) => `${k.toLowerCase()}=${cleaned[k].toLowerCase()}`)
    .join('&');

  return signature ? `${baseId}__v:${signature}` : baseId;
}

/**
 * Extracts the true database product_id from a cart item (strips composite variant suffix if needed).
 */
export function resolveProductIdFromCartItem(item: any): string {
  if (item?.product_id && String(item.product_id).trim()) {
    return String(item.product_id).trim();
  }
  const rawId = String(item?.id || '').trim();
  const splitIdx = rawId.indexOf('__v:');
  return splitIdx > 0 ? rawId.slice(0, splitIdx) : rawId;
}
