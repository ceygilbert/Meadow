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
    'is_prebuilt',
    'is_new_arrival',
    'is_best_seller',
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
    if (isset($normalized['selected_variants']) && is_string($normalized['selected_variants']) && trim($normalized['selected_variants']) !== '') {
        $decodedVariants = json_decode($normalized['selected_variants'], true);
        if (json_last_error() === JSON_ERROR_NONE && is_array($decodedVariants)) {
            $normalized['selected_variants'] = $decodedVariants;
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

function ensureOrderItemVariantColumns(PDO $pdo): void
{
    static $ensured = false;
    if ($ensured) {
        return;
    }
    try {
        $stmt = $pdo->query("SHOW COLUMNS FROM `order_items`");
        $cols = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $cols[(string)$row['Field']] = true;
        }
        if (!isset($cols['variant_label'])) {
            $pdo->exec("ALTER TABLE `order_items` ADD COLUMN `variant_label` VARCHAR(255) DEFAULT NULL");
        }
        if (!isset($cols['selected_variants'])) {
            $pdo->exec("ALTER TABLE `order_items` ADD COLUMN `selected_variants` TEXT DEFAULT NULL");
        }
    } catch (Throwable $ignore) {
    }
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
            'hero_video_url' => $pageSettings['hero_video_url'] ?? '/assets/aistudio/locator_vd_bdc4e941.webm',
            'stores' => $mysqlStores,
            'updated_at' => $pageSettings['updated_at'] ?? gmdate('c'),
        ];
    }

    return $pageSettings;
}

function ensureInboxMessagesTable(PDO $pdo): void
{
    static $ensured = false;
    if ($ensured) {
        return;
    }
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `inbox_messages` (
            `id` VARCHAR(64) NOT NULL,
            `type` VARCHAR(32) NOT NULL DEFAULT 'career',
            `full_name` VARCHAR(255) NOT NULL DEFAULT '',
            `email` VARCHAR(255) NOT NULL DEFAULT '',
            `phone` VARCHAR(100) DEFAULT '',
            `subject` VARCHAR(255) DEFAULT '',
            `position` VARCHAR(255) DEFAULT '',
            `employment_type` VARCHAR(100) DEFAULT '',
            `preferred_branch` VARCHAR(255) DEFAULT '',
            `earliest_start_date` VARCHAR(100) DEFAULT '',
            `cover_letter` TEXT DEFAULT NULL,
            `resume_json` LONGTEXT DEFAULT NULL,
            `source` VARCHAR(255) DEFAULT '',
            `is_read` TINYINT(1) NOT NULL DEFAULT 0,
            `is_starred` TINYINT(1) NOT NULL DEFAULT 0,
            `status` VARCHAR(32) NOT NULL DEFAULT 'unread',
            `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (`id`),
            INDEX `idx_inbox_type_created` (`type`, `created_at`),
            INDEX `idx_inbox_status` (`status`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $ensured = true;

    // One-time migration from legacy app_settings ('inbox_messages') or units row if table is empty
    try {
        $count = (int)$pdo->query('SELECT COUNT(*) FROM `inbox_messages`')->fetchColumn();
        if ($count === 0) {
            ensureAppSettingsTable($pdo);
            $legacyList = [];
            $stmt = $pdo->prepare('SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1');
            $stmt->execute(['inbox_messages']);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            if ($row && !empty($row['setting_value'])) {
                $parsed = json_decode((string)$row['setting_value'], true);
                if (is_array($parsed)) {
                    $legacyList = $parsed;
                }
            }
            if (empty($legacyList)) {
                $legacyStmt = $pdo->prepare('SELECT name FROM units WHERE id = ? LIMIT 1');
                $legacyStmt->execute([INBOX_LEGACY_ID]);
                $legacyRow = $legacyStmt->fetch(PDO::FETCH_ASSOC);
                if ($legacyRow && is_string($legacyRow['name']) && strpos($legacyRow['name'], INBOX_LEGACY_PREFIX) === 0) {
                    $jsonStr = substr($legacyRow['name'], strlen(INBOX_LEGACY_PREFIX));
                    $parsed = json_decode($jsonStr, true);
                    if (is_array($parsed)) {
                        $legacyList = $parsed;
                    }
                }
            }
            foreach ($legacyList as $item) {
                if (is_array($item) && !empty($item['id'])) {
                    insertInboxMessage($pdo, $item);
                }
            }
        }
    } catch (Throwable $ignore) {
    }
}

function mapInboxRowToMessage(array $row): array
{
    $resume = null;
    if (!empty($row['resume_json'])) {
        $decoded = json_decode((string)$row['resume_json'], true);
        if (is_array($decoded)) {
            $resume = $decoded;
        }
    }

    $createdAtRaw = (string)($row['created_at'] ?? '');
    $createdAtIso = $createdAtRaw !== '' ? gmdate('c', strtotime($createdAtRaw) ?: time()) : gmdate('c');
    $updatedAtRaw = (string)($row['updated_at'] ?? '');
    $updatedAtIso = $updatedAtRaw !== '' ? gmdate('c', strtotime($updatedAtRaw) ?: time()) : $createdAtIso;

    return [
        'id' => (string)($row['id'] ?? ''),
        'type' => (string)($row['type'] ?? 'career'),
        'fullName' => (string)($row['full_name'] ?? ''),
        'email' => (string)($row['email'] ?? ''),
        'phone' => (string)($row['phone'] ?? ''),
        'subject' => (string)($row['subject'] ?? ''),
        'position' => (string)($row['position'] ?? ''),
        'employmentType' => (string)($row['employment_type'] ?? ''),
        'preferredBranch' => (string)($row['preferred_branch'] ?? ''),
        'earliestStartDate' => (string)($row['earliest_start_date'] ?? ''),
        'coverLetter' => (string)($row['cover_letter'] ?? ''),
        'resume' => $resume,
        'source' => (string)($row['source'] ?? ''),
        'isRead' => (bool)($row['is_read'] ?? false),
        'isStarred' => (bool)($row['is_starred'] ?? false),
        'status' => (string)($row['status'] ?? 'unread'),
        'createdAt' => $createdAtIso,
        'submittedAt' => $createdAtIso,
        'updatedAt' => $updatedAtIso,
    ];
}

function insertInboxMessage(PDO $pdo, array $record): array
{
    ensureInboxMessagesTable($pdo);

    $id = !empty($record['id']) ? (string)$record['id'] : uuidV4();
    $type = (string)($record['type'] ?? 'career');
    $fullName = trim((string)($record['fullName'] ?? ''));
    $email = trim((string)($record['email'] ?? ''));
    $phone = trim((string)($record['phone'] ?? ''));
    $position = trim((string)($record['position'] ?? ''));
    $employmentType = trim((string)($record['employmentType'] ?? ''));
    $preferredBranch = trim((string)($record['preferredBranch'] ?? ''));
    $earliestStartDate = trim((string)($record['earliestStartDate'] ?? ''));
    $coverLetter = (string)($record['coverLetter'] ?? '');
    $resume = $record['resume'] ?? null;
    $resumeJson = is_array($resume) ? json_encode($resume, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null;
    $subject = trim((string)($record['subject'] ?? ($type === 'career' ? "Job Application: {$position}" : 'Newsletter Subscription')));
    $source = trim((string)($record['source'] ?? ''));
    $isRead = !empty($record['isRead']) ? 1 : 0;
    $isStarred = !empty($record['isStarred']) ? 1 : 0;
    $status = (string)($record['status'] ?? ($isRead ? 'read' : 'unread'));
    $createdTs = !empty($record['createdAt']) ? (strtotime((string)$record['createdAt']) ?: time()) : time();
    $createdAtMysql = gmdate('Y-m-d H:i:s', $createdTs);

    $stmt = $pdo->prepare("
        INSERT INTO `inbox_messages` (
            `id`, `type`, `full_name`, `email`, `phone`, `subject`,
            `position`, `employment_type`, `preferred_branch`, `earliest_start_date`,
            `cover_letter`, `resume_json`, `source`, `is_read`, `is_starred`, `status`,
            `created_at`, `updated_at`
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
        ON DUPLICATE KEY UPDATE
            `full_name` = VALUES(`full_name`),
            `email` = VALUES(`email`),
            `phone` = VALUES(`phone`),
            `subject` = VALUES(`subject`),
            `position` = VALUES(`position`),
            `employment_type` = VALUES(`employment_type`),
            `preferred_branch` = VALUES(`preferred_branch`),
            `earliest_start_date` = VALUES(`earliest_start_date`),
            `cover_letter` = VALUES(`cover_letter`),
            `resume_json` = VALUES(`resume_json`),
            `source` = VALUES(`source`),
            `is_read` = VALUES(`is_read`),
            `is_starred` = VALUES(`is_starred`),
            `status` = VALUES(`status`),
            `updated_at` = NOW()
    ");
    $stmt->execute([
        $id, $type, $fullName, $email, $phone, $subject,
        $position, $employmentType, $preferredBranch, $earliestStartDate,
        $coverLetter, $resumeJson, $source, $isRead, $isStarred, $status,
        $createdAtMysql,
    ]);

    $fetchStmt = $pdo->prepare('SELECT * FROM `inbox_messages` WHERE `id` = ? LIMIT 1');
    $fetchStmt->execute([$id]);
    $savedRow = $fetchStmt->fetch(PDO::FETCH_ASSOC);
    return $savedRow ? mapInboxRowToMessage($savedRow) : array_merge($record, ['id' => $id]);
}

function readInboxMessages(PDO $pdo): array
{
    ensureInboxMessagesTable($pdo);
    $stmt = $pdo->query('SELECT * FROM `inbox_messages` ORDER BY `created_at` DESC');
    $rows = $stmt ? $stmt->fetchAll(PDO::FETCH_ASSOC) : [];
    return array_map('mapInboxRowToMessage', $rows);
}

function updateInboxMessageRow(PDO $pdo, string $id, array $updates): ?array
{
    ensureInboxMessagesTable($pdo);
    $fields = [];
    $params = [];

    if (array_key_exists('isRead', $updates)) {
        $fields[] = '`is_read` = ?';
        $params[] = $updates['isRead'] ? 1 : 0;
    }
    if (array_key_exists('isStarred', $updates)) {
        $fields[] = '`is_starred` = ?';
        $params[] = $updates['isStarred'] ? 1 : 0;
    }
    if (array_key_exists('status', $updates) && is_string($updates['status'])) {
        $fields[] = '`status` = ?';
        $params[] = $updates['status'];
    }

    if (!empty($fields)) {
        $fields[] = '`updated_at` = NOW()';
        $params[] = $id;
        $sql = 'UPDATE `inbox_messages` SET ' . implode(', ', $fields) . ' WHERE `id` = ?';
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
    }

    $fetchStmt = $pdo->prepare('SELECT * FROM `inbox_messages` WHERE `id` = ? LIMIT 1');
    $fetchStmt->execute([$id]);
    $row = $fetchStmt->fetch(PDO::FETCH_ASSOC);
    return $row ? mapInboxRowToMessage($row) : null;
}

function deleteInboxMessageRow(PDO $pdo, string $id): void
{
    ensureInboxMessagesTable($pdo);
    $stmt = $pdo->prepare('DELETE FROM `inbox_messages` WHERE `id` = ?');
    $stmt->execute([$id]);
}

function batchInboxMessageRows(PDO $pdo, array $ids, string $action): array
{
    ensureInboxMessagesTable($pdo);
    $cleanIds = array_values(array_filter(array_map('strval', $ids), static fn($v) => $v !== ''));
    if (!empty($cleanIds)) {
        $placeholders = implode(', ', array_fill(0, count($cleanIds), '?'));
        if ($action === 'delete') {
            $stmt = $pdo->prepare("DELETE FROM `inbox_messages` WHERE `id` IN ({$placeholders})");
            $stmt->execute($cleanIds);
        } elseif ($action === 'mark_read') {
            $stmt = $pdo->prepare("UPDATE `inbox_messages` SET `is_read` = 1, `status` = IF(`status` = 'unread', 'read', `status`), `updated_at` = NOW() WHERE `id` IN ({$placeholders})");
            $stmt->execute($cleanIds);
        } elseif ($action === 'mark_unread') {
            $stmt = $pdo->prepare("UPDATE `inbox_messages` SET `is_read` = 0, `status` = 'unread', `updated_at` = NOW() WHERE `id` IN ({$placeholders})");
            $stmt->execute($cleanIds);
        }
    }
    return readInboxMessages($pdo);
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
