<?php
declare(strict_types=1);

/**
 * Shared Response, Schema Introspection, Table Ensure, Stores & Inbox Helpers
 */

const ALLOWED_TABLES = [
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
];

const NULLABLE_FK_COLUMNS = [
    'category_id',
    'subcategory_id',
    'brand_id',
    'unit_id',
    'customer_id',
    'product_id',
    'order_id',
    'performed_by',
];

const BOOLEAN_COLUMNS = [
    'is_custom_build',
    'is_customised',
    'is_Featured',
    'is_Promo',
    'on_list',
    'is_active',
    'is_published',
];

const FLOAT_COLUMNS = [
    'price',
    'cost_price',
    'original_price',
    'sale_price',
    'discount_price',
    'discount_value',
    'total_amount',
    'total_spent',
    'unit_price',
    'subtotal',
    'shipping_fee',
    'tax',
    'weight',
];

const INT_COLUMNS = [
    'stock',
    'order_count',
    'sort_order',
    'quantity',
    'change_amount',
    'previous_stock',
    'new_stock',
];

const LEGACY_UNIT_SETTINGS_MAP = [
    'homepage_settings' => [
        'id' => '00000000-0000-0000-0000-000000000001',
        'prefix' => 'HOMEPAGE_SETTINGS:',
    ],
    'our_story' => [
        'id' => '00000000-0000-0000-0000-000000000002',
        'prefix' => 'OUR_STORY_SETTINGS:',
    ],
    'supplier_settings' => [
        'id' => '00000000-0000-0000-0000-000000000003',
        'prefix' => 'SUPPLIER_SETTINGS:',
    ],
];

const INBOX_LEGACY_ID = '00000000-0000-0000-0000-000000000004';
const INBOX_LEGACY_PREFIX = 'INBOX_MESSAGES:';

function setNoCacheHeaders(): void
{
    header('Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate');
    header('Pragma: no-cache');
    header('Expires: 0');
}

function jsonResponse($data, int $status = 200, bool $noCache = true): void
{
    if (ob_get_level() > 0) {
        ob_clean();
    }
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    if ($noCache) {
        setNoCacheHeaders();
    }
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function getJsonBody(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function getTableColumns(PDO $pdo, string $table): array
{
    static $cache = [];
    if (isset($cache[$table])) {
        return $cache[$table];
    }
    if (!in_array($table, ALLOWED_TABLES, true)) {
        return [];
    }
    $stmt = $pdo->query("SHOW COLUMNS FROM `{$table}`");
    $cols = [];
    foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $field = (string)$row['Field'];
        $cols[$field] = strtoupper((string)$row['Null']) === 'YES';
    }
    $cache[$table] = $cols;
    return $cols;
}

function sanitizeWriteRecord(array $record, array $allowedCols): array
{
    $cleaned = [];
    foreach ($record as $k => $rawVal) {
        $key = (string)$k;
        if (!preg_match('/^[a-zA-Z0-9_]+$/', $key)) {
            continue;
        }
        if (!array_key_exists($key, $allowedCols)) {
            continue;
        }
        $isNullable = $allowedCols[$key] === true;
        if (in_array($key, NULLABLE_FK_COLUMNS, true) && ($rawVal === '' || $rawVal === null)) {
            $cleaned[$key] = $isNullable ? null : '';
        } elseif (is_bool($rawVal)) {
            $cleaned[$key] = $rawVal ? 1 : 0;
        } else {
            $cleaned[$key] = $rawVal;
        }
    }
    return $cleaned;
}

function serializeDbValue($val)
{
    if (is_array($val) || is_object($val)) {
        return json_encode($val, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
    return $val;
}

function normalizeReadRow(array $row, string $table = ''): array
{
    $normalized = $row;
    if ($table === 'profiles') {
        unset($normalized['password_hash']);
    }
    if (isset($normalized['specs']) && is_string($normalized['specs'])) {
        $decodedSpecs = json_decode($normalized['specs'], true);
        if (json_last_error() === JSON_ERROR_NONE && is_array($decodedSpecs)) {
            $normalized['specs'] = $decodedSpecs;
        }
    }
    foreach (BOOLEAN_COLUMNS as $col) {
        if (array_key_exists($col, $normalized) && $normalized[$col] !== null) {
            $normalized[$col] = (bool)$normalized[$col];
        }
    }
    foreach (FLOAT_COLUMNS as $col) {
        if (array_key_exists($col, $normalized) && $normalized[$col] !== null && is_numeric($normalized[$col])) {
            $normalized[$col] = (float)$normalized[$col];
        }
    }
    foreach (INT_COLUMNS as $col) {
        if (array_key_exists($col, $normalized) && $normalized[$col] !== null && is_numeric($normalized[$col])) {
            $normalized[$col] = (int)$normalized[$col];
        }
    }
    return $normalized;
}

function ensureAppSettingsTable(PDO $pdo): void
{
    static $ensured = false;
    if ($ensured) {
        return;
    }
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `app_settings` (
            `setting_key` VARCHAR(100) NOT NULL,
            `setting_value` LONGTEXT NOT NULL,
            `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (`setting_key`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $ensured = true;
}

function ensureMediaMysqlTable(PDO $pdo): void
{
    static $ensured = false;
    if ($ensured) {
        return;
    }
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `media_files` (
            `id` VARCHAR(64) NOT NULL,
            `bucket` VARCHAR(64) NOT NULL DEFAULT 'general',
            `filename` VARCHAR(255) NOT NULL,
            `mimetype` VARCHAR(100) NOT NULL DEFAULT 'application/octet-stream',
            `file_size` INT NOT NULL DEFAULT 0,
            `data` LONGBLOB NOT NULL,
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (`id`),
            INDEX `idx_media_files_bucket` (`bucket`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $ensured = true;
}

function ensureStoresMysqlTables(PDO $pdo): void
{
    static $ensured = false;
    if ($ensured) {
        return;
    }
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `stores` (
            `id` VARCHAR(64) NOT NULL,
            `name` VARCHAR(255) NOT NULL,
            `badge` VARCHAR(100) DEFAULT '',
            `badge_type` VARCHAR(50) DEFAULT 'meadow',
            `category` VARCHAR(100) DEFAULT 'Meadow Computer',
            `address` TEXT NOT NULL,
            `phone` VARCHAR(100) DEFAULT '',
            `hours` VARCHAR(255) DEFAULT '',
            `google_maps_url` TEXT DEFAULT NULL,
            `embed_map_url` TEXT DEFAULT NULL,
            `image_url` LONGTEXT DEFAULT NULL,
            `description` TEXT DEFAULT NULL,
            `tags` LONGTEXT DEFAULT NULL,
            `features` LONGTEXT DEFAULT NULL,
            `is_active` TINYINT(1) DEFAULT 1,
            `sort_order` INT DEFAULT 0,
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (`id`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `store_images` (
            `id` VARCHAR(64) NOT NULL,
            `filename` VARCHAR(255) NOT NULL,
            `mimetype` VARCHAR(100) NOT NULL DEFAULT 'image/jpeg',
            `file_size` INT NOT NULL DEFAULT 0,
            `data` LONGBLOB NOT NULL,
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (`id`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    ensureAppSettingsTable($pdo);
    $ensured = true;
}

function sanitizeStoreUrl($url): string
{
    if (!is_string($url)) {
        return '';
    }
    $trimmed = trim($url);
    if ($trimmed === '') {
        return '';
    }
    if (
        strpos($trimmed, '/api/stores/image/') === 0 ||
        strpos($trimmed, '/api/media/') === 0 ||
        strpos($trimmed, '/uploads/') === 0 ||
        strpos($trimmed, '/assets/') === 0
    ) {
        return $trimmed;
    }
    $parts = @parse_url($trimmed);
    if (is_array($parts) && isset($parts['scheme'])) {
        $scheme = strtolower((string)$parts['scheme']);
        if ($scheme === 'http' || $scheme === 'https') {
            return $trimmed;
        }
    }
    return '';
}

function parseJsonArrayField($val): array
{
    if (is_array($val)) {
        return array_map('strval', $val);
    }
    if (is_string($val)) {
        $decoded = json_decode($val, true);
        if (is_array($decoded)) {
            return array_map('strval', $decoded);
        }
    }
    return [];
}

function mapStoreRow(array $r): array
{
    return [
        'id' => (string)$r['id'],
        'name' => (string)$r['name'],
        'badge' => (string)($r['badge'] ?? ''),
        'badgeType' => (string)($r['badge_type'] ?? 'meadow'),
        'category' => (string)($r['category'] ?? 'Meadow Computer'),
        'address' => (string)($r['address'] ?? ''),
        'phone' => (string)($r['phone'] ?? ''),
        'hours' => (string)($r['hours'] ?? ''),
        'googleMapsUrl' => (string)($r['google_maps_url'] ?? ''),
        'embedMapUrl' => (string)($r['embed_map_url'] ?? ''),
        'image' => (string)($r['image_url'] ?? ''),
        'description' => (string)($r['description'] ?? ''),
        'tags' => parseJsonArrayField($r['tags'] ?? null),
        'features' => parseJsonArrayField($r['features'] ?? null),
        'isActive' => ((int)($r['is_active'] ?? 1)) !== 0,
        'order' => isset($r['sort_order']) ? (int)$r['sort_order'] : 0,
    ];
}

function readOurStoresFromMysql(PDO $pdo): ?array
{
    ensureStoresMysqlTables($pdo);

    $pageSettings = null;
    try {
        $stmt = $pdo->prepare('SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1');
        $stmt->execute(['our_stores']);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($row && !empty($row['setting_value'])) {
            $decoded = json_decode((string)$row['setting_value'], true);
            if (is_array($decoded)) {
                $pageSettings = $decoded;
            }
        }
    } catch (Throwable $e) {
        // Ignore non-fatal setting read warning
    }

    $mysqlStores = [];
    try {
        $storeRows = $pdo->query('SELECT * FROM stores ORDER BY sort_order ASC, name ASC')->fetchAll(PDO::FETCH_ASSOC);
        foreach ($storeRows as $r) {
            $mysqlStores[] = mapStoreRow($r);
        }
    } catch (Throwable $e) {
        // Ignore if stores read fails
    }

    if (count($mysqlStores) > 0) {
        return [
            'hero_eyebrow' => $pageSettings['hero_eyebrow'] ?? 'Store Locator',
            'hero_title' => $pageSettings['hero_title'] ?? 'Find a Meadow Store Near You',
            'hero_subtitle' => $pageSettings['hero_subtitle'] ?? "Discover Meadow's physical spaces across Johor",
            'hero_video_url' => $pageSettings['hero_video_url'] ?? 'https://illuminatelabs.space/assets/locator_vd.mp4',
            'stores' => $mysqlStores,
            'updated_at' => $pageSettings['updated_at'] ?? gmdate('c'),
        ];
    }

    return $pageSettings;
}

function readInboxMessages(PDO $pdo): array
{
    ensureAppSettingsTable($pdo);
    $dbList = [];

    try {
        $stmt = $pdo->prepare('SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1');
        $stmt->execute(['inbox_messages']);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($row && !empty($row['setting_value'])) {
            $parsed = json_decode((string)$row['setting_value'], true);
            if (is_array($parsed)) {
                $dbList = $parsed;
            }
        } else {
            // One-time fallback migration from legacy units row
            $legacyStmt = $pdo->prepare('SELECT name FROM units WHERE id = ? LIMIT 1');
            $legacyStmt->execute([INBOX_LEGACY_ID]);
            $legacyRow = $legacyStmt->fetch(PDO::FETCH_ASSOC);
            if ($legacyRow && is_string($legacyRow['name']) && strpos($legacyRow['name'], INBOX_LEGACY_PREFIX) === 0) {
                $jsonStr = substr($legacyRow['name'], strlen(INBOX_LEGACY_PREFIX));
                $parsed = json_decode($jsonStr, true);
                if (is_array($parsed)) {
                    $dbList = $parsed;
                }
            }
        }
    } catch (Throwable $e) {
        // Ignore
    }

    usort($dbList, static function ($a, $b) {
        $ta = strtotime((string)($a['createdAt'] ?? '')) ?: 0;
        $tb = strtotime((string)($b['createdAt'] ?? '')) ?: 0;
        return $tb <=> $ta;
    });

    return $dbList;
}

function saveInboxMessages(PDO $pdo, array $messages): void
{
    ensureAppSettingsTable($pdo);
    $stmt = $pdo->prepare("
        INSERT INTO app_settings (setting_key, setting_value, updated_at)
        VALUES ('inbox_messages', ?, NOW())
        ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = NOW()
    ");
    $stmt->execute([json_encode($messages, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
}

function verifySupabaseLegacyPassword(string $email, string $password): ?array
{
    $sbUrl = getEnvSetting('SUPABASE_URL', getEnvSetting('VITE_SUPABASE_URL'));
    $sbKey = getEnvSetting('SUPABASE_ANON_KEY', getEnvSetting('VITE_SUPABASE_ANON_KEY'));
    if ($sbUrl === '' || $sbKey === '' || !function_exists('curl_init')) {
        return null;
    }

    $endpoint = rtrim($sbUrl, '/') . '/auth/v1/token?grant_type=password';
    $ch = curl_init($endpoint);
    if ($ch === false) {
        return null;
    }

    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_TIMEOUT => 5,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'apikey: ' . $sbKey,
        ],
        CURLOPT_POSTFIELDS => json_encode(['email' => $email, 'password' => $password]),
    ]);

    $resp = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($code === 200 && is_string($resp)) {
        $decoded = json_decode($resp, true);
        if (is_array($decoded) && isset($decoded['user'])) {
            return $decoded['user'];
        }
    }
    return null;
}
