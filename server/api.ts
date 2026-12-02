import { Router, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { randomUUID as uuidv4 } from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { query, execute, getDbPool, isMysqlConfigured, getDbStatus } from './db';

export const apiRouter = Router();

// Allowed tables whitelist for SQL injection prevention
const ALLOWED_TABLES = new Set([
  'products',
  'categories',
  'subcategories',
  'brands',
  'units',
  'orders',
  'order_items',
  'stock_logs',
  'profiles',
  'app_settings',
  'stores',
]);

// Prevent browser/CDN caching on dynamic database API responses
function setNoCacheHeaders(res: Response) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

// Cache real MySQL column metadata per whitelisted table so extra frontend fields never crash INSERT/UPDATE
// Map<columnName, isNullable>
const tableColumnsCache = new Map<string, Map<string, boolean>>();

async function getTableColumns(table: string): Promise<Map<string, boolean>> {
  const cached = tableColumnsCache.get(table);
  if (cached) return cached;
  const rows = await query<any>(`SHOW COLUMNS FROM \`${table}\``);
  const cols = new Map<string, boolean>();
  for (const r of rows) {
    cols.set(String(r.Field), String(r.Null).toUpperCase() === 'YES');
  }
  tableColumnsCache.set(table, cols);
  return cols;
}

const NULLABLE_FK_COLUMNS = new Set([
  'category_id',
  'subcategory_id',
  'brand_id',
  'unit_id',
  'customer_id',
  'product_id',
  'order_id',
  'performed_by',
]);

const BOOLEAN_COLUMNS = new Set([
  'is_custom_build',
  'is_customised',
  'is_Featured',
  'is_Promo',
  'on_list',
  'is_active',
]);

function sanitizeWriteRecord(record: Record<string, any>, allowedCols: Map<string, boolean>): Record<string, any> {
  const cleaned: Record<string, any> = {};
  for (const [k, rawVal] of Object.entries(record || {})) {
    if (!/^[a-zA-Z0-9_]+$/.test(k)) continue;
    if (!allowedCols.has(k)) continue;
    if (rawVal === undefined) continue;

    const isColNullable = allowedCols.get(k) === true;
    if (NULLABLE_FK_COLUMNS.has(k) && (rawVal === '' || rawVal === null)) {
      cleaned[k] = isColNullable ? null : '';
    } else if (typeof rawVal === 'boolean') {
      cleaned[k] = rawVal ? 1 : 0;
    } else {
      cleaned[k] = rawVal;
    }
  }
  return cleaned;
}

function normalizeReadRow(row: Record<string, any>): Record<string, any> {
  const normalized: Record<string, any> = { ...row };
  if (normalized.specs && typeof normalized.specs === 'string') {
    try {
      normalized.specs = JSON.parse(normalized.specs);
    } catch {}
  }
  if (normalized.selected_variants && typeof normalized.selected_variants === 'string') {
    try {
      normalized.selected_variants = JSON.parse(normalized.selected_variants);
    } catch {}
  }
  for (const col of BOOLEAN_COLUMNS) {
    if (col in normalized && normalized[col] !== null && normalized[col] !== undefined) {
      normalized[col] = Boolean(normalized[col]);
    }
  }
  return normalized;
}

let appSettingsTableEnsured = false;
async function ensureAppSettingsTable(): Promise<void> {
  if (!isMysqlConfigured() || appSettingsTableEnsured) return;
  await execute(`
    CREATE TABLE IF NOT EXISTS \`app_settings\` (
      \`setting_key\` VARCHAR(100) NOT NULL,
      \`setting_value\` LONGTEXT NOT NULL,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`setting_key\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  appSettingsTableEnsured = true;
}

let orderItemVariantsEnsured = false;
async function ensureOrderItemVariantColumns(): Promise<void> {
  if (!isMysqlConfigured() || orderItemVariantsEnsured) return;
  try {
    const cols = await query<any>('SHOW COLUMNS FROM `order_items`');
    const colNames = new Set(cols.map((c: any) => String(c.Field)));
    let altered = false;
    if (!colNames.has('variant_label')) {
      await execute('ALTER TABLE `order_items` ADD COLUMN `variant_label` VARCHAR(255) DEFAULT NULL');
      altered = true;
    }
    if (!colNames.has('selected_variants')) {
      await execute('ALTER TABLE `order_items` ADD COLUMN `selected_variants` TEXT DEFAULT NULL');
      altered = true;
    }
    if (altered) {
      tableColumnsCache.delete('order_items');
    }
  } catch (e: any) {
    console.warn('[OrderItem Variants Schema Ensure]:', e?.message || e);
  }
  orderItemVariantsEnsured = true;
}

// GET /api/db-status
apiRouter.get('/db-status', async (_req: Request, res: Response) => {
  setNoCacheHeaders(res);
  const status = getDbStatus();
  let tableCounts: Record<string, number> = {};

  if (status.connected) {
    try {
      for (const tbl of ['products', 'categories', 'subcategories', 'brands', 'units', 'orders', 'profiles']) {
        const rows = await query<any>(`SELECT COUNT(*) as cnt FROM \`${tbl}\``);
        tableCounts[tbl] = rows[0]?.cnt || 0;
      }
    } catch (e: any) {
      console.warn('[DB Status count error]:', e.message);
    }
  }

  res.json({
    ...status,
    tableCounts,
  });
});

// POST /api/db/query - Universal query handler compatible with Supabase Client operations
apiRouter.post('/db/query', async (req: Request, res: Response) => {
  setNoCacheHeaders(res);
  try {
    if (!isMysqlConfigured()) {
      return res.status(503).json({ error: 'MySQL is not configured on server', data: null });
    }

    const {
      table,
      action = 'select',
      select = '*',
      filters = [],
      order,
      limit,
      offset,
      data: payload,
    } = req.body;

    if (!table || !ALLOWED_TABLES.has(table)) {
      return res.status(400).json({ error: `Invalid or disallowed table: ${table}`, data: null });
    }

    // --- 1. SELECT ---
    if (action === 'select') {
      let sql = `SELECT * FROM \`${table}\``;
      const params: any[] = [];
      const whereClauses: string[] = [];

      if (Array.isArray(filters)) {
        for (const f of filters) {
          const { column, op, value } = f;
          if (!/^[a-zA-Z0-9_]+$/.test(column)) continue;

          switch (op) {
            case 'eq':
              whereClauses.push(`\`${column}\` = ?`);
              params.push(value);
              break;
            case 'neq':
              whereClauses.push(`\`${column}\` != ?`);
              params.push(value);
              break;
            case 'gt':
              whereClauses.push(`\`${column}\` > ?`);
              params.push(value);
              break;
            case 'gte':
              whereClauses.push(`\`${column}\` >= ?`);
              params.push(value);
              break;
            case 'lt':
              whereClauses.push(`\`${column}\` < ?`);
              params.push(value);
              break;
            case 'lte':
              whereClauses.push(`\`${column}\` <= ?`);
              params.push(value);
              break;
            case 'like':
            case 'ilike':
              whereClauses.push(`\`${column}\` LIKE ?`);
              params.push(value);
              break;
            case 'in':
              if (Array.isArray(value) && value.length > 0) {
                const placeholders = value.map(() => '?').join(',');
                whereClauses.push(`\`${column}\` IN (${placeholders})`);
                params.push(...value);
              }
              break;
            case 'is':
              if (value === null) {
                whereClauses.push(`\`${column}\` IS NULL`);
              } else {
                whereClauses.push(`\`${column}\` = ?`);
                params.push(value);
              }
              break;
          }
        }
      }

      if (whereClauses.length > 0) {
        sql += ` WHERE ` + whereClauses.join(' AND ');
      }

      if (order && order.column && /^[a-zA-Z0-9_]+$/.test(order.column)) {
        const dir = order.ascending ? 'ASC' : 'DESC';
        sql += ` ORDER BY \`${order.column}\` ${dir}`;
      }

      if (typeof limit === 'number' && limit > 0) {
        sql += ` LIMIT ${Math.min(limit, 1000)}`;
      }

      if (typeof offset === 'number' && offset > 0) {
        sql += ` OFFSET ${offset}`;
      }

      const rows = await query<any>(sql, params);
      const sanitizedRows = rows.map(normalizeReadRow);

      // Hydrate Supabase-style relationship selects for Orders & Profiles
      const selectStr = String(select || '*');
      if (table === 'orders' && selectStr.includes('order_items') && sanitizedRows.length > 0) {
        const orderIds = sanitizedRows.map((r) => r.id).filter(Boolean);
        if (orderIds.length > 0) {
          const placeholders = orderIds.map(() => '?').join(',');
          const orderItems = await query<any>(
            `SELECT * FROM \`order_items\` WHERE \`order_id\` IN (${placeholders})`,
            orderIds
          );

          const productMap = new Map<string, any>();
          if (selectStr.includes('products') && orderItems.length > 0) {
            const productIds = Array.from(new Set(orderItems.map((oi) => oi.product_id).filter(Boolean)));
            if (productIds.length > 0) {
              const prodPlaceholders = productIds.map(() => '?').join(',');
              const prods = await query<any>(
                `SELECT * FROM \`products\` WHERE \`id\` IN (${prodPlaceholders})`,
                productIds
              );
              for (const p of prods) {
                productMap.set(p.id, normalizeReadRow(p));
              }
            }
          }

          const itemsByOrder = new Map<string, any[]>();
          for (const rawOi of orderItems) {
            const oi = normalizeReadRow(rawOi);
            const enriched = selectStr.includes('products')
              ? { ...oi, products: productMap.get(oi.product_id) || null }
              : oi;
            const list = itemsByOrder.get(oi.order_id) || [];
            list.push(enriched);
            itemsByOrder.set(oi.order_id, list);
          }

          for (const orderRow of sanitizedRows) {
            orderRow.order_items = itemsByOrder.get(orderRow.id) || [];
          }
        }
      } else if (table === 'profiles' && selectStr.includes('orders') && sanitizedRows.length > 0) {
        const profileIds = sanitizedRows.map((r) => r.id).filter(Boolean);
        if (profileIds.length > 0) {
          const placeholders = profileIds.map(() => '?').join(',');
          const customerOrders = await query<any>(
            `SELECT id, customer_id, total_amount, status, created_at FROM \`orders\` WHERE \`customer_id\` IN (${placeholders})`,
            profileIds
          );
          const ordersByCustomer = new Map<string, any[]>();
          for (const ord of customerOrders) {
            if (!ord.customer_id) continue;
            const list = ordersByCustomer.get(ord.customer_id) || [];
            list.push(ord);
            ordersByCustomer.set(ord.customer_id, list);
          }
          for (const prof of sanitizedRows) {
            prof.orders = ordersByCustomer.get(prof.id) || [];
          }
        }
      }

      return res.json({ data: sanitizedRows, error: null });
    }

    if (table === 'order_items') {
      await ensureOrderItemVariantColumns();
    }
    const allowedCols = await getTableColumns(table);

    // --- 2. INSERT ---
    if (action === 'insert') {
      const records = Array.isArray(payload) ? payload : [payload];
      if (records.length === 0) {
        return res.json({ data: [], error: null });
      }

      const insertedRecords: any[] = [];
      for (const rec of records) {
        const rawItem = { ...(rec || {}) };
        if (!rawItem.id && allowedCols.has('id')) {
          rawItem.id = uuidv4();
        }
        const item = sanitizeWriteRecord(rawItem, allowedCols);
        const keys = Object.keys(item);
        if (keys.length === 0) continue;

        const placeholders = keys.map(() => '?').join(', ');
        const values = keys.map((k) => {
          const val = item[k];
          if (typeof val === 'object' && val !== null) {
            return JSON.stringify(val);
          }
          return val;
        });

        const sql = `INSERT INTO \`${table}\` (${keys.map((k) => `\`${k}\``).join(', ')}) VALUES (${placeholders})`;
        await execute(sql, values);
        insertedRecords.push(normalizeReadRow({ ...rawItem, ...item }));
      }

      return res.json({ data: Array.isArray(payload) ? insertedRecords : insertedRecords[0], error: null });
    }

    // --- 2b. UPSERT (INSERT ... ON DUPLICATE KEY UPDATE) ---
    if (action === 'upsert') {
      const records = Array.isArray(payload) ? payload : [payload];
      if (records.length === 0) {
        return res.json({ data: [], error: null });
      }

      const upsertedRecords: any[] = [];
      for (const rec of records) {
        const rawItem = { ...(rec || {}) };
        if (!rawItem.id && allowedCols.has('id')) {
          rawItem.id = uuidv4();
        }
        const item = sanitizeWriteRecord(rawItem, allowedCols);
        const keys = Object.keys(item);
        if (keys.length === 0) continue;

        const placeholders = keys.map(() => '?').join(', ');
        const updateClauses = keys.filter((k) => k !== 'id').map((k) => `\`${k}\` = VALUES(\`${k}\`)`).join(', ');
        const values = keys.map((k) => {
          const val = item[k];
          if (typeof val === 'object' && val !== null) {
            return JSON.stringify(val);
          }
          return val;
        });

        const sql = `INSERT INTO \`${table}\` (${keys.map((k) => `\`${k}\``).join(', ')}) VALUES (${placeholders}) ${updateClauses.length > 0 ? `ON DUPLICATE KEY UPDATE ${updateClauses}` : ''}`;
        await execute(sql, values);
        upsertedRecords.push(normalizeReadRow({ ...rawItem, ...item }));
      }

      return res.json({ data: Array.isArray(payload) ? upsertedRecords : upsertedRecords[0], error: null });
    }

    // --- 3. UPDATE ---
    if (action === 'update') {
      const sanitizedPayload = sanitizeWriteRecord(payload || {}, allowedCols);
      delete sanitizedPayload.id;
      const keys = Object.keys(sanitizedPayload);
      if (keys.length === 0) {
        return res.json({ data: payload, error: null });
      }

      const setClauses = keys.map((k) => `\`${k}\` = ?`).join(', ');
      const values = keys.map((k) => {
        const val = sanitizedPayload[k];
        if (typeof val === 'object' && val !== null) {
          return JSON.stringify(val);
        }
        return val;
      });

      let sql = `UPDATE \`${table}\` SET ${setClauses}`;
      const params = [...values];
      const whereClauses: string[] = [];

      if (Array.isArray(filters)) {
        for (const f of filters) {
          const { column, op, value } = f;
          if (!/^[a-zA-Z0-9_]+$/.test(column)) continue;
          if (op === 'eq') {
            whereClauses.push(`\`${column}\` = ?`);
            params.push(value);
          } else if (op === 'in' && Array.isArray(value) && value.length > 0) {
            const placeholders = value.map(() => '?').join(',');
            whereClauses.push(`\`${column}\` IN (${placeholders})`);
            params.push(...value);
          }
        }
      }

      if (whereClauses.length > 0) {
        sql += ` WHERE ` + whereClauses.join(' AND ');
      } else {
        return res.status(400).json({ error: 'Update requires at least one filter clause', data: null });
      }

      await execute(sql, params);
      return res.json({ data: [normalizeReadRow({ ...payload, ...sanitizedPayload })], error: null });
    }

    // --- 4. DELETE ---
    if (action === 'delete') {
      const params: any[] = [];
      const whereClauses: string[] = [];

      if (Array.isArray(filters)) {
        for (const f of filters) {
          const { column, op, value } = f;
          if (!/^[a-zA-Z0-9_]+$/.test(column)) continue;
          if (op === 'eq') {
            whereClauses.push(`\`${column}\` = ?`);
            params.push(value);
          } else if (op === 'in' && Array.isArray(value) && value.length > 0) {
            const placeholders = value.map(() => '?').join(',');
            whereClauses.push(`\`${column}\` IN (${placeholders})`);
            params.push(...value);
          }
        }
      }

      if (whereClauses.length === 0) {
        return res.status(400).json({ error: 'Delete requires at least one filter clause', data: null });
      }

      const whereSql = whereClauses.join(' AND ');
      const pkCol = allowedCols.has('id') ? 'id' : '*';
      const matchingRows = await query<any>(`SELECT ${pkCol === '*' ? '*' : `\`${pkCol}\``} FROM \`${table}\` WHERE ${whereSql}`, params);

      if (matchingRows.length > 0) {
        await execute(`DELETE FROM \`${table}\` WHERE ${whereSql}`, params);
      }

      return res.json({ data: matchingRows, error: null });
    }

    res.status(400).json({ error: `Unsupported action: ${action}`, data: null });
  } catch (err: any) {
    console.error('[DB Query Error]:', err);
    res.status(500).json({ error: err.message || 'Database query failed', data: null });
  }
});

// GET /api/products
apiRouter.get('/products', async (req: Request, res: Response) => {
  setNoCacheHeaders(res);
  try {
    if (!isMysqlConfigured()) {
      return res.status(503).json({ error: 'MySQL not configured' });
    }

    const { category, brand, search, featured, promo, limit = 50, offset = 0 } = req.query;
    let sql = `SELECT p.*, c.name as category_name, b.name as brand_name 
               FROM products p
               LEFT JOIN categories c ON p.category_id = c.id
               LEFT JOIN brands b ON p.brand_id = b.id
               WHERE 1=1`;
    const params: any[] = [];

    if (category) {
      sql += ` AND (p.category_id = ? OR c.slug = ?)`;
      params.push(category, category);
    }

    if (brand) {
      sql += ` AND p.brand_id = ?`;
      params.push(brand);
    }

    if (featured === 'true' || featured === '1') {
      sql += ` AND p.is_Featured = 1`;
    }

    if (promo === 'true' || promo === '1') {
      sql += ` AND p.is_Promo = 1`;
    }

    if (search) {
      sql += ` AND (p.name LIKE ? OR p.description LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`);
    }

    sql += ` ORDER BY p.created_at DESC LIMIT ? OFFSET ?`;
    params.push(parseInt(String(limit), 10), parseInt(String(offset), 10));

    const rows = await query<any>(sql, params);
    res.json({ success: true, data: rows });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/orders (Transaction-based checkout)
apiRouter.post('/orders', async (req: Request, res: Response) => {
  const pool = getDbPool();
  if (!pool) {
    return res.status(503).json({ error: 'MySQL not configured' });
  }

  await ensureOrderItemVariantColumns();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const {
      id: requestedId,
      customer_id,
      customer_name,
      customer_email,
      customer_phone,
      shipping_address,
      total_amount,
      payment_status,
      payment_method,
      notes,
      items,
    } = req.body;

    const cleanReqId = typeof requestedId === 'string' ? requestedId.trim() : '';
    const orderId = /^[a-zA-Z0-9_-]{4,36}$/.test(cleanReqId) ? cleanReqId : uuidv4();
    const numericTotal = Number(total_amount || 0);

    await conn.execute(
      `INSERT INTO orders (id, customer_id, customer_name, customer_email, customer_phone, shipping_address, total_amount, payment_status, payment_method, status, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, NOW())`,
      [
        orderId,
        customer_id || null,
        customer_name || 'Guest',
        customer_email || '',
        customer_phone || '',
        shipping_address || '',
        numericTotal,
        payment_status || 'unpaid',
        payment_method || 'manual',
        notes || null,
      ]
    );

    if (Array.isArray(items)) {
      for (const item of items) {
        if (!item?.product_id) continue;
        const [prodRows] = await conn.query<any[]>('SELECT id FROM products WHERE id = ? LIMIT 1', [item.product_id]);
        if (!prodRows || prodRows.length === 0) continue;

        const qty = Math.max(1, Number(item.quantity || 1));
        const itemId = uuidv4();
        let variantLabel: string | null = null;
        if (typeof item.variant_label === 'string' && item.variant_label.trim()) {
          variantLabel = item.variant_label.trim().slice(0, 255);
        } else if (typeof item.variant === 'string' && item.variant.trim()) {
          variantLabel = item.variant.trim().slice(0, 255);
        }
        let selectedVariantsJson: string | null = null;
        if (item.selected_variants && typeof item.selected_variants === 'object' && !Array.isArray(item.selected_variants)) {
          const entries = Object.entries(item.selected_variants).filter(([k, v]) => String(k).trim() && String(v ?? '').trim());
          if (entries.length > 0) {
            selectedVariantsJson = JSON.stringify(Object.fromEntries(entries));
            if (!variantLabel) {
              variantLabel = entries.map(([k, v]) => `${String(k).trim()}: ${String(v).trim()}`).join(' | ').slice(0, 255);
            }
          }
        }

        await conn.execute(
          `INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, variant_label, selected_variants, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
          [itemId, orderId, item.product_id, qty, Number(item.unit_price || 0), variantLabel, selectedVariantsJson]
        );

        // Deduct stock
        await conn.execute(
          `UPDATE products SET stock = GREATEST(0, stock - ?) WHERE id = ?`,
          [qty, item.product_id]
        );
      }
    }

    if (customer_id) {
      try {
        await conn.execute(
          'UPDATE profiles SET order_count = COALESCE(order_count, 0) + 1, total_spent = COALESCE(total_spent, 0) + ? WHERE id = ?',
          [numericTotal, customer_id]
        );
      } catch {}
    }

    await conn.commit();
    res.json({ success: true, orderId, message: 'Order created successfully' });
  } catch (err: any) {
    await conn.rollback();
    console.error('[Create Order Error]:', err);
    res.status(500).json({ error: err.message || 'Failed to create order' });
  } finally {
    conn.release();
  }
});

// Helper to manage persistent settings file fallback
const SETTINGS_FILE = path.join(process.cwd(), 'data', 'app_settings.json');

function readSettingsFile(): Record<string, any> {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
    }
  } catch (e) {
    console.warn('[Settings File] Read error:', e);
  }
  return {};
}

function writeSettingsFile(key: string, value: any) {
  try {
    const dir = path.dirname(SETTINGS_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const current = readSettingsFile();
    current[key] = value;
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(current, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[Settings File] Write error:', e);
  }
}

// =========================================================================
// OUR STORES - MYSQL DATABASE & IMAGE STORAGE (NO SUPABASE)
// =========================================================================
const storeUploadsDir = path.join(process.cwd(), 'public', 'uploads');
try {
  if (!fs.existsSync(storeUploadsDir)) {
    fs.mkdirSync(storeUploadsDir, { recursive: true });
  }
} catch (err: any) {
  console.warn('[Stores] Could not initialize local uploads dir:', err?.message || err);
}

const ALLOWED_STORE_MEDIA_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
]);

const ALLOWED_STORE_MEDIA_EXTS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.mp4',
  '.webm',
]);

const storeMediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB max
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ALLOWED_STORE_MEDIA_MIMES.has(file.mimetype) && ALLOWED_STORE_MEDIA_EXTS.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file format. Allowed: JPG, PNG, WEBP, GIF, MP4, WEBM.'));
    }
  },
});

function sanitizeStoreUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('/api/stores/image/') ||
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/assets/')
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

let storesTablesEnsured = false;

async function ensureStoresMysqlTables(): Promise<void> {
  if (!isMysqlConfigured() || storesTablesEnsured) return;
  await execute(`
    CREATE TABLE IF NOT EXISTS \`stores\` (
      \`id\` VARCHAR(64) NOT NULL,
      \`name\` VARCHAR(255) NOT NULL,
      \`badge\` VARCHAR(100) DEFAULT '',
      \`badge_type\` VARCHAR(50) DEFAULT 'meadow',
      \`category\` VARCHAR(100) DEFAULT 'Meadow Computer',
      \`address\` TEXT NOT NULL,
      \`phone\` VARCHAR(100) DEFAULT '',
      \`hours\` VARCHAR(255) DEFAULT '',
      \`google_maps_url\` TEXT DEFAULT NULL,
      \`embed_map_url\` TEXT DEFAULT NULL,
      \`image_url\` LONGTEXT DEFAULT NULL,
      \`description\` TEXT DEFAULT NULL,
      \`tags\` LONGTEXT DEFAULT NULL,
      \`features\` LONGTEXT DEFAULT NULL,
      \`is_active\` TINYINT(1) DEFAULT 1,
      \`sort_order\` INT DEFAULT 0,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await execute(`
    CREATE TABLE IF NOT EXISTS \`store_images\` (
      \`id\` VARCHAR(64) NOT NULL,
      \`filename\` VARCHAR(255) NOT NULL,
      \`mimetype\` VARCHAR(100) NOT NULL DEFAULT 'image/jpeg',
      \`file_size\` INT NOT NULL DEFAULT 0,
      \`data\` LONGBLOB NOT NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await execute(`
    CREATE TABLE IF NOT EXISTS \`app_settings\` (
      \`setting_key\` VARCHAR(100) NOT NULL,
      \`setting_value\` LONGTEXT NOT NULL,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`setting_key\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  storesTablesEnsured = true;
}

function parseJsonArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map(String);
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

async function readOurStoresFromMysql(): Promise<any | null> {
  if (!isMysqlConfigured()) return null;
  await ensureStoresMysqlTables();

  let pageSettings: any = null;
  try {
    const settingRows = await query<any>(
      'SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1',
      ['our_stores']
    );
    if (settingRows.length > 0 && settingRows[0].setting_value) {
      try {
        pageSettings = JSON.parse(settingRows[0].setting_value);
      } catch {
        pageSettings = null;
      }
    }
  } catch (err: any) {
    console.warn('[OurStores MySQL] app_settings read warning:', err.message);
  }

  let mysqlStores: any[] = [];
  try {
    const storeRows = await query<any>('SELECT * FROM stores ORDER BY sort_order ASC, name ASC');
    if (storeRows && storeRows.length > 0) {
      mysqlStores = storeRows.map((r: any) => ({
        id: r.id,
        name: r.name,
        badge: r.badge || '',
        badgeType: r.badge_type || 'meadow',
        category: r.category || 'Meadow Computer',
        address: r.address || '',
        phone: r.phone || '',
        hours: r.hours || '',
        googleMapsUrl: r.google_maps_url || '',
        embedMapUrl: r.embed_map_url || '',
        image: r.image_url || '',
        description: r.description || '',
        tags: parseJsonArray(r.tags),
        features: parseJsonArray(r.features),
        isActive: r.is_active !== 0,
        order: r.sort_order ?? 0,
      }));
    }
  } catch (err: any) {
    console.warn('[OurStores MySQL] stores table read warning:', err.message);
  }

  if (mysqlStores.length > 0) {
    return {
      hero_eyebrow: pageSettings?.hero_eyebrow || 'Store Locator',
      hero_title: pageSettings?.hero_title || 'Find a Meadow Store Near You',
      hero_subtitle: pageSettings?.hero_subtitle || "Discover Meadow's physical spaces across Johor",
      hero_video_url: pageSettings?.hero_video_url || 'https://illuminatelabs.space/assets/locator_vd.mp4',
      stores: mysqlStores,
      updated_at: pageSettings?.updated_at || new Date().toISOString(),
    };
  }

  return pageSettings;
}

// POST /api/stores/upload - Save uploaded store image/video directly into MySQL `store_images` table (NO Supabase)
apiRouter.post('/stores/upload', (req: Request, res: Response) => {
  storeMediaUpload.single('file')(req, res, async (uploadErr: any) => {
    if (uploadErr) {
      return res.status(400).json({ error: uploadErr.message || 'Invalid file upload' });
    }
    try {
      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ error: 'No file uploaded' });
      }

      const ext = path.extname(req.file.originalname || '').toLowerCase() || '.png';
      const safeOriginal = path
        .basename(req.file.originalname || 'store_image', ext)
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 60);
      const imageId = uuidv4();
      const safeFilename = `${safeOriginal}_${Date.now()}${ext}`;
      const mimetype = ALLOWED_STORE_MEDIA_MIMES.has(req.file.mimetype)
        ? req.file.mimetype
        : 'image/jpeg';

      // 1. Primary: Store binary file directly inside MySQL `store_images` table
      if (isMysqlConfigured()) {
        await ensureStoresMysqlTables();
        await execute(
          `INSERT INTO store_images (id, filename, mimetype, file_size, data)
           VALUES (?, ?, ?, ?, ?)`,
          [imageId, safeFilename, mimetype, req.file.size, req.file.buffer]
        );

        return res.json({
          success: true,
          storage: 'mysql',
          id: imageId,
          publicUrl: `/api/stores/image/${imageId}`,
          filename: safeFilename,
          originalName: req.file.originalname,
          size: req.file.size,
          mimetype,
        });
      }

      // 2. Local disk fallback ONLY when MySQL is not configured (never Supabase)
      if (!fs.existsSync(storeUploadsDir)) {
        fs.mkdirSync(storeUploadsDir, { recursive: true });
      }
      const localName = `${imageId}${ext}`;
      const targetPath = path.resolve(storeUploadsDir, localName);
      if (!targetPath.startsWith(storeUploadsDir + path.sep)) {
        return res.status(400).json({ error: 'Invalid upload path' });
      }
      fs.writeFileSync(targetPath, req.file.buffer);

      return res.json({
        success: true,
        storage: 'local',
        id: imageId,
        publicUrl: `/api/stores/image/${imageId}`,
        localUrl: `/uploads/${localName}`,
        filename: localName,
        originalName: req.file.originalname,
        size: req.file.size,
        mimetype,
      });
    } catch (err: any) {
      console.error('[Store Image Upload Error]:', err);
      res.status(500).json({ error: err.message || 'Failed to save store image to MySQL' });
    }
  });
});

// GET /api/stores/image/:id - Serve store image/video directly from MySQL `store_images` table
apiRouter.get('/stores/image/:id', async (req: Request, res: Response) => {
  try {
    const rawId = String(req.params.id || '');
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(rawId)) {
      return res.status(400).json({ error: 'Invalid image ID' });
    }

    // 1. Read directly from MySQL `store_images` table
    if (isMysqlConfigured()) {
      try {
        await ensureStoresMysqlTables();
        const rows = await query<any>(
          'SELECT mimetype, data, filename FROM store_images WHERE id = ? LIMIT 1',
          [rawId]
        );
        if (rows.length > 0 && rows[0].data) {
          const safeMime = ALLOWED_STORE_MEDIA_MIMES.has(rows[0].mimetype)
            ? rows[0].mimetype
            : 'application/octet-stream';
          res.setHeader('Content-Type', safeMime);
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          return res.send(rows[0].data);
        }
      } catch (dbErr: any) {
        console.warn('[Store Image MySQL Read Error]:', dbErr.message);
      }
    }

    // 2. Fallback to local uploads directory (for non-MySQL local preview)
    if (fs.existsSync(storeUploadsDir)) {
      const files = fs.readdirSync(storeUploadsDir);
      const match = files.find((f) => f.startsWith(`${rawId}.`));
      if (match) {
        const resolved = path.resolve(storeUploadsDir, match);
        if (resolved.startsWith(storeUploadsDir + path.sep) && fs.existsSync(resolved)) {
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          return res.sendFile(resolved);
        }
      }
    }

    return res.status(404).json({ error: 'Store image not found' });
  } catch (err: any) {
    console.error('[Store Image GET Error]:', err);
    res.status(500).json({ error: 'Failed to load store image' });
  }
});

// GET /api/stores/page-data - Authoritative endpoint for Our Stores page (reads from MySQL)
apiRouter.get('/stores/page-data', async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  try {
    if (isMysqlConfigured()) {
      const mysqlData = await readOurStoresFromMysql();
      if (mysqlData) {
        writeSettingsFile('our_stores', mysqlData);
        return res.json({ data: mysqlData, source: 'mysql' });
      }
    }

    const fileData = readSettingsFile();
    if ('our_stores' in fileData && fileData['our_stores']) {
      return res.json({ data: fileData['our_stores'], source: 'local' });
    }

    return res.json({ data: null, source: 'empty' });
  } catch (err: any) {
    console.error('[Stores Page Data Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

// Legacy MySQL `units` rows used previously for page settings (auto-migrated to `app_settings`)
const LEGACY_UNIT_SETTINGS_MAP: Record<string, { id: string; prefix: string }> = {
  homepage_settings: { id: '00000000-0000-0000-0000-000000000001', prefix: 'HOMEPAGE_SETTINGS:' },
  our_story: { id: '00000000-0000-0000-0000-000000000002', prefix: 'OUR_STORY_SETTINGS:' },
  supplier_settings: { id: '00000000-0000-0000-0000-000000000003', prefix: 'SUPPLIER_SETTINGS:' },
};

// GET & POST & DELETE /api/settings/:key
apiRouter.get('/settings/:key', async (req: Request, res: Response) => {
  setNoCacheHeaders(res);
  try {
    const key = String(req.params.key);
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(key)) {
      return res.status(400).json({ error: 'Invalid setting key' });
    }

    // Special MySQL-first handling for `our_stores` (merges `stores` table + `app_settings`, zero Supabase)
    if (key === 'our_stores') {
      if (isMysqlConfigured()) {
        try {
          const mysqlData = await readOurStoresFromMysql();
          if (mysqlData) {
            writeSettingsFile(key, mysqlData);
            return res.json({ data: mysqlData, source: 'mysql' });
          }
        } catch (dbErr: any) {
          console.warn('[Settings] MySQL read warning for our_stores:', dbErr.message);
        }
      }

      const fileData = readSettingsFile();
      if (key in fileData) {
        return res.json({ data: fileData[key], source: 'local' });
      }
      return res.json({ data: null });
    }

    // 1. Try MySQL app_settings first if configured
    if (isMysqlConfigured()) {
      try {
        await ensureAppSettingsTable();
        const rows = await query<any>('SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1', [key]);
        if (rows.length > 0) {
          let parsed: any;
          try {
            parsed = JSON.parse(rows[0].setting_value);
          } catch {
            parsed = rows[0].setting_value;
          }
          writeSettingsFile(key, parsed);
          return res.json({ data: parsed, source: 'mysql' });
        }

        // One-time migration from legacy `units` row in MySQL if present
        const legacy = LEGACY_UNIT_SETTINGS_MAP[key];
        if (legacy) {
          const unitRows = await query<any>('SELECT name FROM units WHERE id = ? LIMIT 1', [legacy.id]);
          if (unitRows.length > 0 && typeof unitRows[0].name === 'string' && unitRows[0].name.startsWith(legacy.prefix)) {
            const jsonStr = unitRows[0].name.substring(legacy.prefix.length);
            const parsed = JSON.parse(jsonStr);
            await execute(
              `INSERT INTO app_settings (setting_key, setting_value, updated_at)
               VALUES (?, ?, NOW())
               ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = NOW()`,
              [key, JSON.stringify(parsed)]
            );
            writeSettingsFile(key, parsed);
            return res.json({ data: parsed, source: 'mysql' });
          }
        }
      } catch (dbErr: any) {
        console.warn(`[Settings] DB read warning for ${key}:`, dbErr.message);
      }
    }

    // 2. Fallback to file storage
    const fileData = readSettingsFile();
    if (key in fileData) {
      return res.json({ data: fileData[key], source: 'local' });
    }

    return res.json({ data: null });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/settings/:key', async (req: Request, res: Response) => {
  setNoCacheHeaders(res);
  try {
    const key = String(req.params.key);
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(key)) {
      return res.status(400).json({ error: 'Invalid setting key' });
    }
    const { value } = req.body;

    // 1. Persist to MySQL app_settings if configured
    if (isMysqlConfigured()) {
      await ensureAppSettingsTable();
      const valStr = typeof value === 'object' ? JSON.stringify(value) : String(value);
      await execute(
        `INSERT INTO app_settings (setting_key, setting_value, updated_at)
         VALUES (?, ?, NOW())
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = NOW()`,
        [key, valStr]
      );
    }

    // 2. Write local JSON backup
    writeSettingsFile(key, value);

    res.json({ success: true, key, value, storage: isMysqlConfigured() ? 'mysql' : 'local' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.delete('/settings/:key', async (req: Request, res: Response) => {
  setNoCacheHeaders(res);
  try {
    const key = String(req.params.key);
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(key)) {
      return res.status(400).json({ error: 'Invalid setting key' });
    }
    try {
      const fileData = readSettingsFile();
      delete fileData[key];
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(fileData, null, 2), 'utf-8');
    } catch {}

    if (isMysqlConfigured()) {
      try {
        await ensureAppSettingsTable();
        await execute('DELETE FROM app_settings WHERE setting_key = ?', [key]);
        if (key === 'our_stores') {
          await execute('DELETE FROM stores');
        }
        const legacy = LEGACY_UNIT_SETTINGS_MAP[key];
        if (legacy) {
          await execute('DELETE FROM units WHERE id = ?', [legacy.id]);
        }
      } catch (e: any) {
        console.warn(`[Settings] DB delete warning for ${key}:`, e.message);
      }
    }

    res.json({ success: true, key });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/stores - Fetch all stores directly from MySQL/MariaDB `stores` table (NO Supabase)
apiRouter.get('/stores', async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  try {
    if (isMysqlConfigured()) {
      try {
        await ensureStoresMysqlTables();
        const rows = await query<any>('SELECT * FROM stores ORDER BY sort_order ASC, name ASC');
        if (rows && rows.length > 0) {
          const parsed = rows.map((r: any) => ({
            id: r.id,
            name: r.name,
            badge: r.badge || '',
            badgeType: r.badge_type || 'meadow',
            category: r.category || 'Meadow Computer',
            address: r.address || '',
            phone: r.phone || '',
            hours: r.hours || '',
            googleMapsUrl: r.google_maps_url || '',
            embedMapUrl: r.embed_map_url || '',
            image: r.image_url || '',
            description: r.description || '',
            tags: parseJsonArray(r.tags),
            features: parseJsonArray(r.features),
            isActive: r.is_active !== 0,
            order: r.sort_order ?? 0,
          }));
          return res.json({ data: parsed, source: 'mysql' });
        }
      } catch (dbErr: any) {
        console.warn('[Stores GET] MySQL error:', dbErr.message);
      }
    }

    // Fallback to local settings file only when MySQL is not configured
    const fileData = readSettingsFile();
    if (fileData['our_stores'] && Array.isArray(fileData['our_stores'].stores)) {
      return res.json({ data: fileData['our_stores'].stores, source: 'local' });
    }

    return res.json({ data: [] });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/stores/sync - Persist Our Stores directly to MySQL `stores` & `app_settings` tables (NO Supabase)
apiRouter.post('/stores/sync', async (req: Request, res: Response) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ error: 'Invalid payload' });
    }

    const sanitizedStores = Array.isArray(payload.stores)
      ? payload.stores.map((st: any, idx: number) => ({
          ...st,
          id: String(st.id || `store-${Date.now()}-${idx}`),
          name: String(st.name || 'Store'),
          badge: String(st.badge || ''),
          badgeType: String(st.badgeType || 'meadow'),
          category: String(st.category || 'Meadow Computer'),
          address: String(st.address || ''),
          phone: String(st.phone || ''),
          hours: String(st.hours || ''),
          googleMapsUrl: sanitizeStoreUrl(st.googleMapsUrl),
          embedMapUrl: sanitizeStoreUrl(st.embedMapUrl),
          image: sanitizeStoreUrl(st.image),
          description: String(st.description || ''),
          tags: Array.isArray(st.tags) ? st.tags.map(String) : [],
          features: Array.isArray(st.features) ? st.features.map(String) : [],
          isActive: st.isActive !== false,
          order: typeof st.order === 'number' ? st.order : idx + 1,
        }))
      : [];

    const enrichedPayload = {
      hero_eyebrow: String(payload.hero_eyebrow || 'Store Locator'),
      hero_title: String(payload.hero_title || 'Find a Meadow Store Near You'),
      hero_subtitle: String(payload.hero_subtitle || "Discover Meadow's physical spaces across Johor"),
      hero_video_url: sanitizeStoreUrl(payload.hero_video_url) || 'https://illuminatelabs.space/assets/locator_vd.mp4',
      stores: sanitizedStores,
      updated_at: new Date().toISOString(),
    };

    if (isMysqlConfigured()) {
      await ensureStoresMysqlTables();

      // 1. Persist page settings to MySQL `app_settings`
      await execute(
        `INSERT INTO app_settings (setting_key, setting_value, updated_at)
         VALUES ('our_stores', ?, NOW())
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = NOW()`,
        [JSON.stringify(enrichedPayload)]
      );

      // 2. Persist each store item into MySQL `stores` table
      const storeIds: string[] = [];
      for (const st of sanitizedStores) {
        storeIds.push(st.id);

        await execute(
          `INSERT INTO stores (
            id, name, badge, badge_type, category, address, phone, hours, 
            google_maps_url, embed_map_url, image_url, description, tags, features, 
            is_active, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            name = VALUES(name),
            badge = VALUES(badge),
            badge_type = VALUES(badge_type),
            category = VALUES(category),
            address = VALUES(address),
            phone = VALUES(phone),
            hours = VALUES(hours),
            google_maps_url = VALUES(google_maps_url),
            embed_map_url = VALUES(embed_map_url),
            image_url = VALUES(image_url),
            description = VALUES(description),
            tags = VALUES(tags),
            features = VALUES(features),
            is_active = VALUES(is_active),
            sort_order = VALUES(sort_order),
            updated_at = NOW()`,
          [
            st.id,
            st.name,
            st.badge,
            st.badgeType,
            st.category,
            st.address,
            st.phone,
            st.hours,
            st.googleMapsUrl,
            st.embedMapUrl,
            st.image,
            st.description,
            JSON.stringify(st.tags),
            JSON.stringify(st.features),
            st.isActive ? 1 : 0,
            st.order,
          ]
        );
      }

      // 3. Remove stores deleted from Admin UI
      if (storeIds.length > 0) {
        const placeholders = storeIds.map(() => '?').join(', ');
        await execute(
          `DELETE FROM stores WHERE id NOT IN (${placeholders})`,
          storeIds
        );
      } else {
        await execute('DELETE FROM stores');
      }

      // Update local JSON cache after MySQL commit succeeds
      writeSettingsFile('our_stores', enrichedPayload);

      return res.json({
        success: true,
        storage: 'mysql',
        message: 'All stores and images saved to MySQL database successfully.',
        data: enrichedPayload,
      });
    }

    // Local fallback when MySQL env vars are not set yet
    writeSettingsFile('our_stores', enrichedPayload);

    return res.json({
      success: true,
      storage: 'local',
      message: 'Saved locally (MySQL credentials DB_HOST/DB_USER/DB_PASSWORD/DB_NAME not yet configured in .env).',
      data: enrichedPayload,
    });
  } catch (err: any) {
    console.error('[Stores Sync MySQL Error]:', err);
    res.status(500).json({ error: err.message || 'Failed to save stores to MySQL database' });
  }
});

// =========================================================================
// INBOX / MAILBOX DATABASE PERSISTENCE (Newsletter & Career Applications)
// =========================================================================
const INBOX_DB_ID = '00000000-0000-0000-0000-000000000008';
const INBOX_DB_PREFIX = 'INBOX_MESSAGES:';

function getSupabaseServerClient() {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) return null;
  return createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

let inboxTableEnsured = false;

async function ensureInboxMessagesTable(): Promise<void> {
  if (!isMysqlConfigured() || inboxTableEnsured) return;
  await execute(`
    CREATE TABLE IF NOT EXISTS \`inbox_messages\` (
      \`id\` VARCHAR(64) NOT NULL,
      \`type\` VARCHAR(32) NOT NULL DEFAULT 'career',
      \`full_name\` VARCHAR(255) NOT NULL DEFAULT '',
      \`email\` VARCHAR(255) NOT NULL DEFAULT '',
      \`phone\` VARCHAR(100) DEFAULT '',
      \`subject\` VARCHAR(255) DEFAULT '',
      \`position\` VARCHAR(255) DEFAULT '',
      \`employment_type\` VARCHAR(100) DEFAULT '',
      \`preferred_branch\` VARCHAR(255) DEFAULT '',
      \`earliest_start_date\` VARCHAR(100) DEFAULT '',
      \`cover_letter\` TEXT DEFAULT NULL,
      \`resume_json\` LONGTEXT DEFAULT NULL,
      \`source\` VARCHAR(255) DEFAULT '',
      \`is_read\` TINYINT(1) NOT NULL DEFAULT 0,
      \`is_starred\` TINYINT(1) NOT NULL DEFAULT 0,
      \`status\` VARCHAR(32) NOT NULL DEFAULT 'unread',
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      INDEX \`idx_inbox_type_created\` (\`type\`, \`created_at\`),
      INDEX \`idx_inbox_status\` (\`status\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  inboxTableEnsured = true;

  // One-time migration from legacy app_settings ('inbox_messages') or units row if table is empty
  try {
    const countRows = await query<any>('SELECT COUNT(*) AS cnt FROM `inbox_messages`');
    const existingCount = Number(countRows[0]?.cnt || 0);
    if (existingCount === 0) {
      await ensureAppSettingsTable();
      let legacyList: any[] = [];
      const rows = await query<any>("SELECT setting_value FROM app_settings WHERE setting_key = 'inbox_messages' LIMIT 1");
      if (rows.length > 0 && rows[0].setting_value) {
        const parsed = JSON.parse(rows[0].setting_value);
        if (Array.isArray(parsed)) legacyList = parsed;
      }
      if (legacyList.length === 0) {
        const legacyRows = await query<any>('SELECT name FROM units WHERE id = ? LIMIT 1', [INBOX_DB_ID]);
        if (legacyRows.length > 0 && typeof legacyRows[0].name === 'string' && legacyRows[0].name.startsWith(INBOX_DB_PREFIX)) {
          const parsed = JSON.parse(legacyRows[0].name.substring(INBOX_DB_PREFIX.length));
          if (Array.isArray(parsed)) legacyList = parsed;
        }
      }
      for (const item of legacyList) {
        if (item && item.id) {
          await insertInboxMessage(item);
        }
      }
    }
  } catch (e: any) {
    console.warn('[Inbox] Migration warning:', e?.message || e);
  }
}

function mapInboxRowToMessage(row: any) {
  let resume = null;
  if (row.resume_json) {
    try {
      resume = JSON.parse(row.resume_json);
    } catch {
      resume = null;
    }
  }
  const createdAtIso = row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString();
  const updatedAtIso = row.updated_at ? new Date(row.updated_at).toISOString() : createdAtIso;
  return {
    id: String(row.id || ''),
    type: String(row.type || 'career'),
    fullName: String(row.full_name || ''),
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    subject: String(row.subject || ''),
    position: String(row.position || ''),
    employmentType: String(row.employment_type || ''),
    preferredBranch: String(row.preferred_branch || ''),
    earliestStartDate: String(row.earliest_start_date || ''),
    coverLetter: String(row.cover_letter || ''),
    resume,
    source: String(row.source || ''),
    isRead: Boolean(row.is_read),
    isStarred: Boolean(row.is_starred),
    status: String(row.status || 'unread'),
    createdAt: createdAtIso,
    submittedAt: createdAtIso,
    updatedAt: updatedAtIso,
  };
}

async function insertInboxMessage(record: any): Promise<any> {
  if (isMysqlConfigured()) {
    await ensureInboxMessagesTable();
    const id = record.id || uuidv4();
    const type = String(record.type || 'career');
    const fullName = String(record.fullName || '').trim();
    const email = String(record.email || '').trim();
    const phone = String(record.phone || '').trim();
    const position = String(record.position || '').trim();
    const employmentType = String(record.employmentType || '').trim();
    const preferredBranch = String(record.preferredBranch || '').trim();
    const earliestStartDate = String(record.earliestStartDate || '').trim();
    const coverLetter = String(record.coverLetter || '');
    const resumeJson = record.resume ? JSON.stringify(record.resume) : null;
    const subject = String(record.subject || (type === 'career' ? `Job Application: ${position || 'General Application'}` : 'Newsletter Subscription'));
    const source = String(record.source || '');
    const isRead = record.isRead ? 1 : 0;
    const isStarred = record.isStarred ? 1 : 0;
    const status = String(record.status || (isRead ? 'read' : 'unread'));
    const createdDate = record.createdAt ? new Date(record.createdAt) : new Date();
    const createdAtMysql = (isNaN(createdDate.getTime()) ? new Date() : createdDate)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' ');

    await execute(
      `INSERT INTO \`inbox_messages\` (
        \`id\`, \`type\`, \`full_name\`, \`email\`, \`phone\`, \`subject\`,
        \`position\`, \`employment_type\`, \`preferred_branch\`, \`earliest_start_date\`,
        \`cover_letter\`, \`resume_json\`, \`source\`, \`is_read\`, \`is_starred\`, \`status\`,
        \`created_at\`, \`updated_at\`
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        \`full_name\` = VALUES(\`full_name\`),
        \`email\` = VALUES(\`email\`),
        \`phone\` = VALUES(\`phone\`),
        \`subject\` = VALUES(\`subject\`),
        \`position\` = VALUES(\`position\`),
        \`employment_type\` = VALUES(\`employment_type\`),
        \`preferred_branch\` = VALUES(\`preferred_branch\`),
        \`earliest_start_date\` = VALUES(\`earliest_start_date\`),
        \`cover_letter\` = VALUES(\`cover_letter\`),
        \`resume_json\` = VALUES(\`resume_json\`),
        \`source\` = VALUES(\`source\`),
        \`is_read\` = VALUES(\`is_read\`),
        \`is_starred\` = VALUES(\`is_starred\`),
        \`status\` = VALUES(\`status\`),
        \`updated_at\` = NOW()`,
      [
        id, type, fullName, email, phone, subject,
        position, employmentType, preferredBranch, earliestStartDate,
        coverLetter, resumeJson, source, isRead, isStarred, status,
        createdAtMysql,
      ]
    );

    const rows = await query<any>('SELECT * FROM `inbox_messages` WHERE `id` = ? LIMIT 1', [id]);
    return rows.length > 0 ? mapInboxRowToMessage(rows[0]) : { ...record, id };
  }

  // Local fallback only when MySQL is not configured
  const existing = await readInboxMessages();
  const saved = { ...record, id: record.id || uuidv4() };
  writeSettingsFile('inbox_messages', [saved, ...existing]);
  return saved;
}

async function readInboxMessages(): Promise<any[]> {
  if (isMysqlConfigured()) {
    await ensureInboxMessagesTable();
    const rows = await query<any>('SELECT * FROM `inbox_messages` ORDER BY `created_at` DESC');
    return rows.map(mapInboxRowToMessage);
  }

  const fileData = readSettingsFile();
  const localInbox = Array.isArray(fileData['inbox_messages']) ? fileData['inbox_messages'] : [];
  return [...localInbox].sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
}

// GET /api/inbox - Retrieve all inbox messages (Career Resumes + Newsletter Subscriptions)
apiRouter.get('/inbox', async (_req: Request, res: Response) => {
  setNoCacheHeaders(res);
  try {
    const messages = await readInboxMessages();
    res.json({ data: messages });
  } catch (err: any) {
    console.error('[Inbox GET Error]:', err);
    res.status(500).json({ error: err.message || 'Failed to load inbox messages' });
  }
});

// POST /api/inbox/newsletter - Save a newsletter subscription to database
apiRouter.post('/inbox/newsletter', async (req: Request, res: Response) => {
  try {
    const { email, source } = req.body;
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return res.status(400).json({ error: 'Valid email address is required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const record = await insertInboxMessage({
      id: uuidv4(),
      type: 'newsletter',
      fullName: cleanEmail.split('@')[0],
      email: cleanEmail,
      subject: 'Newsletter Subscription',
      source: source || 'Website Footer',
      isRead: false,
      isStarred: false,
      status: 'unread',
      createdAt: new Date().toISOString(),
    });

    res.json({
      success: true,
      message: 'Subscribed to newsletter successfully.',
      data: record,
    });
  } catch (err: any) {
    console.error('[Newsletter Subscribe Error]:', err);
    res.status(500).json({ error: err.message || 'Failed to subscribe' });
  }
});

// POST /api/inbox/career & POST /api/career/apply - Save a career application + resume to database
const handleCareerApply = async (req: Request, res: Response) => {
  try {
    const application = req.body;
    if (!application || !String(application.fullName || '').trim() || !String(application.email || '').trim()) {
      return res.status(400).json({ error: 'Full name and email are required.' });
    }

    const position = String(application.position || 'General Application').trim() || 'General Application';
    const record = await insertInboxMessage({
      id: uuidv4(),
      type: 'career',
      fullName: String(application.fullName).trim(),
      email: String(application.email).trim(),
      phone: String(application.phone || '').trim(),
      position,
      employmentType: String(application.employmentType || 'Full-Time').trim() || 'Full-Time',
      preferredBranch: String(application.preferredBranch || 'Any Johor Branch').trim() || 'Any Johor Branch',
      earliestStartDate: String(application.earliestStartDate || '').trim(),
      coverLetter: String(application.coverLetter || ''),
      resume: application.resume || null,
      subject: `Job Application: ${position}`,
      isRead: false,
      isStarred: false,
      status: 'unread',
      createdAt: new Date().toISOString(),
    });

    res.json({
      success: true,
      message: 'Career application submitted and saved to database.',
      data: record,
    });
  } catch (err: any) {
    console.error('[Career Apply Error]:', err);
    res.status(500).json({ error: err.message || 'Failed to submit application' });
  }
};

apiRouter.post('/inbox/career', handleCareerApply);
apiRouter.post('/career/apply', handleCareerApply);

// PATCH /api/inbox/:id - Update read/starred/status state of a message
apiRouter.patch('/inbox/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const updates = req.body || {};

    if (isMysqlConfigured()) {
      await ensureInboxMessagesTable();
      const fields: string[] = [];
      const params: any[] = [];
      if (updates.isRead !== undefined) {
        fields.push('`is_read` = ?');
        params.push(updates.isRead ? 1 : 0);
      }
      if (updates.isStarred !== undefined) {
        fields.push('`is_starred` = ?');
        params.push(updates.isStarred ? 1 : 0);
      }
      if (typeof updates.status === 'string') {
        fields.push('`status` = ?');
        params.push(updates.status);
      }
      if (fields.length > 0) {
        fields.push('`updated_at` = NOW()');
        params.push(id);
        await execute(`UPDATE \`inbox_messages\` SET ${fields.join(', ')} WHERE \`id\` = ?`, params);
      }
      const rows = await query<any>('SELECT * FROM `inbox_messages` WHERE `id` = ? LIMIT 1', [id]);
      return res.json({ success: true, data: rows.length > 0 ? mapInboxRowToMessage(rows[0]) : null });
    }

    const existing = await readInboxMessages();
    let updatedRecord: any = null;
    const updatedList = existing.map((item) => {
      if (item.id === id) {
        updatedRecord = { ...item, ...updates, updatedAt: new Date().toISOString() };
        return updatedRecord;
      }
      return item;
    });
    writeSettingsFile('inbox_messages', updatedList);
    res.json({ success: true, data: updatedRecord });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/inbox/batch - Batch mark read/unread or delete
apiRouter.post('/inbox/batch', async (req: Request, res: Response) => {
  try {
    const { ids, action } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'No message IDs provided' });
    }

    if (isMysqlConfigured()) {
      await ensureInboxMessagesTable();
      const cleanIds = ids.map(String).filter(Boolean);
      if (cleanIds.length > 0) {
        const placeholders = cleanIds.map(() => '?').join(', ');
        if (action === 'delete') {
          await execute(`DELETE FROM \`inbox_messages\` WHERE \`id\` IN (${placeholders})`, cleanIds);
        } else if (action === 'mark_read') {
          await execute(
            `UPDATE \`inbox_messages\` SET \`is_read\` = 1, \`status\` = IF(\`status\` = 'unread', 'read', \`status\`), \`updated_at\` = NOW() WHERE \`id\` IN (${placeholders})`,
            cleanIds
          );
        } else if (action === 'mark_unread') {
          await execute(
            `UPDATE \`inbox_messages\` SET \`is_read\` = 0, \`status\` = 'unread', \`updated_at\` = NOW() WHERE \`id\` IN (${placeholders})`,
            cleanIds
          );
        }
      }
      const updatedList = await readInboxMessages();
      return res.json({ success: true, data: updatedList });
    }

    const idSet = new Set(ids);
    const existing = await readInboxMessages();
    let updatedList: any[] = [];
    if (action === 'delete') {
      updatedList = existing.filter((item) => !idSet.has(item.id));
    } else if (action === 'mark_read') {
      updatedList = existing.map((item) =>
        idSet.has(item.id) ? { ...item, isRead: true, status: item.status === 'unread' ? 'read' : item.status } : item
      );
    } else if (action === 'mark_unread') {
      updatedList = existing.map((item) =>
        idSet.has(item.id) ? { ...item, isRead: false, status: 'unread' } : item
      );
    } else {
      updatedList = existing;
    }
    writeSettingsFile('inbox_messages', updatedList);
    res.json({ success: true, data: updatedList });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/inbox/:id - Delete a single inbox message
apiRouter.delete('/inbox/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (isMysqlConfigured()) {
      await ensureInboxMessagesTable();
      await execute('DELETE FROM `inbox_messages` WHERE `id` = ?', [id]);
      return res.json({ success: true });
    }

    const existing = await readInboxMessages();
    writeSettingsFile('inbox_messages', existing.filter((item) => item.id !== id));
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/career/applications - Retrieve submitted career applications
apiRouter.get('/career/applications', async (_req: Request, res: Response) => {
  setNoCacheHeaders(res);
  try {
    const all = await readInboxMessages();
    res.json({ data: all.filter((m) => m.type === 'career') });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});


