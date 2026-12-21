<?php
declare(strict_types=1);

/**
 * Meadow IT — Hostinger PHP 8.x + MySQL PDO API Router
 * Mirrors Express backend endpoints so Hostinger Vite hosting works natively with MySQL.
 */

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/helpers.php';

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

// Same-origin / configured host CORS handling
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$host = $_SERVER['HTTP_HOST'] ?? '';
if ($origin !== '') {
    $originHost = parse_url($origin, PHP_URL_HOST);
    $serverHost = explode(':', $host)[0];
    if ($originHost && $serverHost && strcasecmp($originHost, $serverHost) === 0) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Methods: GET, POST, PATCH, PUT, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');
    }
}

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// Parse normalized route relative to /api
$rawUriPath = (string)(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/');
if (strpos($rawUriPath, '/api/') === 0) {
    $route = substr($rawUriPath, 4);
} elseif ($rawUriPath === '/api') {
    $route = '/';
} else {
    $route = $rawUriPath;
}
if (strpos($route, '/index.php') === 0) {
    $route = substr($route, 10) ?: '/';
}
$route = '/' . ltrim($route, '/');

// ============================================================================
// 1. GET /api/db-status
// ============================================================================
if ($method === 'GET' && $route === '/db-status') {
    $errMsg = null;
    $configured = isMysqlConfigured();
    $connected = false;
    $tableCounts = [];

    if ($configured) {
        $pdo = getPdo($errMsg);
        if ($pdo) {
            try {
                $pdo->query('SELECT 1');
                $connected = true;
                try {
                    $pdo->exec('CREATE OR REPLACE VIEW auth_users AS SELECT id, email, password_hash, role, created_at FROM profiles');
                } catch (Throwable $ignore) {
                }
                foreach (['products', 'categories', 'subcategories', 'brands', 'units', 'orders', 'profiles', 'inbox_messages'] as $tbl) {
                    try {
                        $cnt = $pdo->query("SELECT COUNT(*) FROM `{$tbl}`")->fetchColumn();
                        $tableCounts[$tbl] = (int)$cnt;
                    } catch (Throwable $ignore) {
                    }
                }
            } catch (Throwable $e) {
                $errMsg = $e->getMessage();
                $connected = false;
            }
        }
    }

    jsonResponse([
        'configured' => $configured,
        'connected' => $connected,
        'runtime' => 'php',
        'host' => getEnvSetting('DB_HOST', 'localhost'),
        'port' => getMysqlPort(),
        'database' => getEnvSetting('DB_NAME') ?: null,
        'tableCounts' => $tableCounts,
        'error' => $connected ? null : $errMsg,
    ]);
}

// ============================================================================
// 2. POST /api/db/query (Universal Supabase-compatible MySQL Query Builder)
// ============================================================================
if ($method === 'POST' && $route === '/db/query') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL is not configured on server', 'data' => null], 503);
    }

    try {
        $body = getJsonBody();
        $table = (string)($body['table'] ?? '');
        $action = (string)($body['action'] ?? 'select');
        $select = (string)($body['select'] ?? '*');
        $filters = is_array($body['filters'] ?? null) ? $body['filters'] : [];
        $order = is_array($body['order'] ?? null) ? $body['order'] : null;
        $limit = $body['limit'] ?? null;
        $offset = $body['offset'] ?? null;
        $payload = $body['data'] ?? null;

        if ($table === '' || !in_array($table, ALLOWED_TABLES, true)) {
            jsonResponse(['error' => "Invalid or disallowed table: {$table}", 'data' => null], 400);
        }

        // --- SELECT ---
        if ($action === 'select') {
            $sql = "SELECT * FROM `{$table}`";
            $params = [];
            $whereClauses = [];

            foreach ($filters as $f) {
                if (!is_array($f)) {
                    continue;
                }
                $column = (string)($f['column'] ?? '');
                $op = (string)($f['op'] ?? '');
                $value = $f['value'] ?? null;
                if (!preg_match('/^[a-zA-Z0-9_]+$/', $column)) {
                    continue;
                }

                switch ($op) {
                    case 'eq':
                        $whereClauses[] = "`{$column}` = ?";
                        $params[] = is_bool($value) ? ($value ? 1 : 0) : $value;
                        break;
                    case 'neq':
                        $whereClauses[] = "`{$column}` != ?";
                        $params[] = is_bool($value) ? ($value ? 1 : 0) : $value;
                        break;
                    case 'gt':
                        $whereClauses[] = "`{$column}` > ?";
                        $params[] = $value;
                        break;
                    case 'gte':
                        $whereClauses[] = "`{$column}` >= ?";
                        $params[] = $value;
                        break;
                    case 'lt':
                        $whereClauses[] = "`{$column}` < ?";
                        $params[] = $value;
                        break;
                    case 'lte':
                        $whereClauses[] = "`{$column}` <= ?";
                        $params[] = $value;
                        break;
                    case 'like':
                    case 'ilike':
                        $whereClauses[] = "`{$column}` LIKE ?";
                        $params[] = (string)$value;
                        break;
                    case 'in':
                        if (is_array($value) && count($value) > 0) {
                            $placeholders = implode(',', array_fill(0, count($value), '?'));
                            $whereClauses[] = "`{$column}` IN ({$placeholders})";
                            foreach ($value as $itemVal) {
                                $params[] = $itemVal;
                            }
                        }
                        break;
                    case 'is':
                        if ($value === null) {
                            $whereClauses[] = "`{$column}` IS NULL";
                        } else {
                            $whereClauses[] = "`{$column}` = ?";
                            $params[] = is_bool($value) ? ($value ? 1 : 0) : $value;
                        }
                        break;
                }
            }

            if (count($whereClauses) > 0) {
                $sql .= ' WHERE ' . implode(' AND ', $whereClauses);
            }

            if ($order && !empty($order['column']) && preg_match('/^[a-zA-Z0-9_]+$/', (string)$order['column'])) {
                $dir = !empty($order['ascending']) ? 'ASC' : 'DESC';
                $sql .= " ORDER BY `{$order['column']}` {$dir}";
            }

            if (is_numeric($limit) && (int)$limit > 0) {
                $safeLimit = min((int)$limit, 1000);
                $sql .= " LIMIT {$safeLimit}";
            }

            if (is_numeric($offset) && (int)$offset > 0) {
                $safeOffset = max(0, (int)$offset);
                $sql .= " OFFSET {$safeOffset}";
            }

            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
            $sanitizedRows = array_map(static fn($r) => normalizeReadRow($r, $table), $rows);

            // Relationship hydration for Orders & Profiles
            if ($table === 'orders' && strpos($select, 'order_items') !== false && count($sanitizedRows) > 0) {
                $orderIds = array_values(array_filter(array_column($sanitizedRows, 'id')));
                if (count($orderIds) > 0) {
                    $placeholders = implode(',', array_fill(0, count($orderIds), '?'));
                    $oiStmt = $pdo->prepare("SELECT * FROM `order_items` WHERE `order_id` IN ({$placeholders})");
                    $oiStmt->execute($orderIds);
                    $orderItems = array_map(static fn($oi) => normalizeReadRow($oi, 'order_items'), $oiStmt->fetchAll(PDO::FETCH_ASSOC));

                    $productMap = [];
                    if (strpos($select, 'products') !== false && count($orderItems) > 0) {
                        $productIds = array_values(array_unique(array_filter(array_column($orderItems, 'product_id'))));
                        if (count($productIds) > 0) {
                            $pPlaceholders = implode(',', array_fill(0, count($productIds), '?'));
                            $pStmt = $pdo->prepare("SELECT * FROM `products` WHERE `id` IN ({$pPlaceholders})");
                            $pStmt->execute($productIds);
                            foreach ($pStmt->fetchAll(PDO::FETCH_ASSOC) as $p) {
                                $productMap[$p['id']] = normalizeReadRow($p, 'products');
                            }
                        }
                    }

                    $itemsByOrder = [];
                    foreach ($orderItems as $oi) {
                        $enriched = strpos($select, 'products') !== false
                            ? array_merge($oi, ['products' => $productMap[$oi['product_id']] ?? null])
                            : $oi;
                        $itemsByOrder[$oi['order_id']][] = $enriched;
                    }

                    foreach ($sanitizedRows as &$orderRow) {
                        $orderRow['order_items'] = $itemsByOrder[$orderRow['id']] ?? [];
                    }
                    unset($orderRow);
                }
            } elseif ($table === 'profiles' && strpos($select, 'orders') !== false && count($sanitizedRows) > 0) {
                $profileIds = array_values(array_filter(array_column($sanitizedRows, 'id')));
                if (count($profileIds) > 0) {
                    $placeholders = implode(',', array_fill(0, count($profileIds), '?'));
                    $oStmt = $pdo->prepare("SELECT id, customer_id, total_amount, status, created_at FROM `orders` WHERE `customer_id` IN ({$placeholders})");
                    $oStmt->execute($profileIds);
                    $ordersByCustomer = [];
                    foreach ($oStmt->fetchAll(PDO::FETCH_ASSOC) as $ord) {
                        if (empty($ord['customer_id'])) {
                            continue;
                        }
                        $ordersByCustomer[$ord['customer_id']][] = normalizeReadRow($ord, 'orders');
                    }
                    foreach ($sanitizedRows as &$prof) {
                        $prof['orders'] = $ordersByCustomer[$prof['id']] ?? [];
                    }
                    unset($prof);
                }
            }

            jsonResponse(['data' => $sanitizedRows, 'error' => null]);
        }

        if ($table === 'order_items') {
            ensureOrderItemVariantColumns($pdo);
        }

        $allowedCols = getTableColumns($pdo, $table);

        // --- INSERT ---
        if ($action === 'insert') {
            $isArrayPayload = is_array($payload) && ($payload === [] || array_keys($payload) === range(0, count($payload) - 1));
            $records = $isArrayPayload ? $payload : (is_array($payload) ? [$payload] : []);
            if (count($records) === 0) {
                jsonResponse(['data' => [], 'error' => null]);
            }

            $insertedRecords = [];
            foreach ($records as $rec) {
                if (!is_array($rec)) {
                    continue;
                }
                $rawItem = $rec;
                if (empty($rawItem['id']) && array_key_exists('id', $allowedCols)) {
                    $rawItem['id'] = uuidV4();
                }
                $item = sanitizeWriteRecord($rawItem, $allowedCols);
                $keys = array_keys($item);
                if (count($keys) === 0) {
                    continue;
                }
                $colsSql = implode(', ', array_map(static fn($k) => "`{$k}`", $keys));
                $placeholders = implode(', ', array_fill(0, count($keys), '?'));
                $values = array_map(static fn($k) => serializeDbValue($item[$k]), $keys);

                $stmt = $pdo->prepare("INSERT INTO `{$table}` ({$colsSql}) VALUES ({$placeholders})");
                $stmt->execute($values);
                $insertedRecords[] = normalizeReadRow(array_merge($rawItem, $item), $table);
            }

            $resultData = $isArrayPayload ? $insertedRecords : ($insertedRecords[0] ?? null);
            jsonResponse(['data' => $resultData, 'error' => null]);
        }

        // --- UPSERT ---
        if ($action === 'upsert') {
            $isArrayPayload = is_array($payload) && ($payload === [] || array_keys($payload) === range(0, count($payload) - 1));
            $records = $isArrayPayload ? $payload : (is_array($payload) ? [$payload] : []);
            if (count($records) === 0) {
                jsonResponse(['data' => [], 'error' => null]);
            }

            $upsertedRecords = [];
            foreach ($records as $rec) {
                if (!is_array($rec)) {
                    continue;
                }
                $rawItem = $rec;
                if (empty($rawItem['id']) && array_key_exists('id', $allowedCols)) {
                    $rawItem['id'] = uuidV4();
                }
                $item = sanitizeWriteRecord($rawItem, $allowedCols);
                $keys = array_keys($item);
                if (count($keys) === 0) {
                    continue;
                }
                $colsSql = implode(', ', array_map(static fn($k) => "`{$k}`", $keys));
                $placeholders = implode(', ', array_fill(0, count($keys), '?'));
                $updateParts = [];
                foreach ($keys as $k) {
                    if ($k !== 'id') {
                        $updateParts[] = "`{$k}` = VALUES(`{$k}`)";
                    }
                }
                $onDup = count($updateParts) > 0 ? ' ON DUPLICATE KEY UPDATE ' . implode(', ', $updateParts) : '';
                $values = array_map(static fn($k) => serializeDbValue($item[$k]), $keys);

                $stmt = $pdo->prepare("INSERT INTO `{$table}` ({$colsSql}) VALUES ({$placeholders}){$onDup}");
                $stmt->execute($values);
                $upsertedRecords[] = normalizeReadRow(array_merge($rawItem, $item), $table);
            }

            $resultData = $isArrayPayload ? $upsertedRecords : ($upsertedRecords[0] ?? null);
            jsonResponse(['data' => $resultData, 'error' => null]);
        }

        // --- UPDATE ---
        if ($action === 'update') {
            $rawPayload = is_array($payload) ? $payload : [];
            $sanitizedPayload = sanitizeWriteRecord($rawPayload, $allowedCols);
            unset($sanitizedPayload['id']);
            $keys = array_keys($sanitizedPayload);
            if (count($keys) === 0) {
                jsonResponse(['data' => $rawPayload, 'error' => null]);
            }

            $setClauses = implode(', ', array_map(static fn($k) => "`{$k}` = ?", $keys));
            $params = array_map(static fn($k) => serializeDbValue($sanitizedPayload[$k]), $keys);
            $whereClauses = [];

            foreach ($filters as $f) {
                if (!is_array($f)) {
                    continue;
                }
                $column = (string)($f['column'] ?? '');
                $op = (string)($f['op'] ?? '');
                $value = $f['value'] ?? null;
                if (!preg_match('/^[a-zA-Z0-9_]+$/', $column)) {
                    continue;
                }
                if ($op === 'eq') {
                    $whereClauses[] = "`{$column}` = ?";
                    $params[] = is_bool($value) ? ($value ? 1 : 0) : $value;
                } elseif ($op === 'in' && is_array($value) && count($value) > 0) {
                    $placeholders = implode(',', array_fill(0, count($value), '?'));
                    $whereClauses[] = "`{$column}` IN ({$placeholders})";
                    foreach ($value as $itemVal) {
                        $params[] = $itemVal;
                    }
                }
            }

            if (count($whereClauses) === 0) {
                jsonResponse(['error' => 'Update requires at least one filter clause', 'data' => null], 400);
            }

            $sql = "UPDATE `{$table}` SET {$setClauses} WHERE " . implode(' AND ', $whereClauses);
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);

            jsonResponse(['data' => [normalizeReadRow(array_merge($rawPayload, $sanitizedPayload), $table)], 'error' => null]);
        }

        // --- DELETE ---
        if ($action === 'delete') {
            $params = [];
            $whereClauses = [];

            foreach ($filters as $f) {
                if (!is_array($f)) {
                    continue;
                }
                $column = (string)($f['column'] ?? '');
                $op = (string)($f['op'] ?? '');
                $value = $f['value'] ?? null;
                if (!preg_match('/^[a-zA-Z0-9_]+$/', $column)) {
                    continue;
                }
                if ($op === 'eq') {
                    $whereClauses[] = "`{$column}` = ?";
                    $params[] = $value;
                } elseif ($op === 'in' && is_array($value) && count($value) > 0) {
                    $placeholders = implode(',', array_fill(0, count($value), '?'));
                    $whereClauses[] = "`{$column}` IN ({$placeholders})";
                    foreach ($value as $itemVal) {
                        $params[] = $itemVal;
                    }
                }
            }

            if (count($whereClauses) === 0) {
                jsonResponse(['error' => 'Delete requires at least one filter clause', 'data' => null], 400);
            }

            $whereSql = implode(' AND ', $whereClauses);
            $pkExpr = array_key_exists('id', $allowedCols) ? '`id`' : '*';
            $selStmt = $pdo->prepare("SELECT {$pkExpr} FROM `{$table}` WHERE {$whereSql}");
            $selStmt->execute($params);
            $matchingRows = $selStmt->fetchAll(PDO::FETCH_ASSOC);

            if (count($matchingRows) > 0) {
                $delStmt = $pdo->prepare("DELETE FROM `{$table}` WHERE {$whereSql}");
                $delStmt->execute($params);
            }

            jsonResponse(['data' => $matchingRows, 'error' => null]);
        }

        jsonResponse(['error' => "Unsupported action: {$action}", 'data' => null], 400);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage() ?: 'Database query failed', 'data' => null], 500);
    }
}

// ============================================================================
// 3. GET /api/products
// ============================================================================
if ($method === 'GET' && $route === '/products') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL not configured'], 503);
    }
    try {
        $category = $_GET['category'] ?? null;
        $brand = $_GET['brand'] ?? null;
        $search = $_GET['search'] ?? null;
        $featured = $_GET['featured'] ?? null;
        $promo = $_GET['promo'] ?? null;
        $limit = max(1, min((int)($_GET['limit'] ?? 50), 1000));
        $offset = max(0, (int)($_GET['offset'] ?? 0));

        $sql = 'SELECT p.*, c.name as category_name, b.name as brand_name
                FROM products p
                LEFT JOIN categories c ON p.category_id = c.id
                LEFT JOIN brands b ON p.brand_id = b.id
                WHERE 1=1';
        $params = [];

        if ($category !== null && $category !== '') {
            $sql .= ' AND (p.category_id = ? OR c.slug = ?)';
            $params[] = $category;
            $params[] = $category;
        }
        if ($brand !== null && $brand !== '') {
            $sql .= ' AND p.brand_id = ?';
            $params[] = $brand;
        }
        if ($featured === 'true' || $featured === '1') {
            $sql .= ' AND p.is_Featured = 1';
        }
        if ($promo === 'true' || $promo === '1') {
            $sql .= ' AND p.is_Promo = 1';
        }
        $prebuilt = queryParam('prebuilt');
        if ($prebuilt === 'true' || $prebuilt === '1') {
            $sql .= ' AND p.is_prebuilt = 1';
        }
        $newArrival = queryParam('new_arrival');
        if ($newArrival === 'true' || $newArrival === '1') {
            $sql .= ' AND p.is_new_arrival = 1';
        }
        $bestSeller = queryParam('best_seller');
        if ($bestSeller === 'true' || $bestSeller === '1') {
            $sql .= ' AND p.is_best_seller = 1';
        }
        if ($search !== null && $search !== '') {
            $sql .= ' AND (p.name LIKE ? OR p.description LIKE ?)';
            $params[] = '%' . $search . '%';
            $params[] = '%' . $search . '%';
        }

        $sql .= " ORDER BY p.created_at DESC LIMIT {$limit} OFFSET {$offset}";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = array_map(static fn($r) => normalizeReadRow($r, 'products'), $stmt->fetchAll(PDO::FETCH_ASSOC));
        jsonResponse(['success' => true, 'data' => $rows]);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage()], 500);
    }
}

// ============================================================================
// 4. POST /api/orders
// ============================================================================
if ($method === 'POST' && $route === '/orders') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL not configured'], 503);
    }
    try {
        ensureOrderItemVariantColumns($pdo);
        $pdo->beginTransaction();
        $body = getJsonBody();
        $requestedId = isset($body['id']) ? trim((string)$body['id']) : '';
        $orderId = ($requestedId !== '' && preg_match('/^[a-zA-Z0-9_-]{4,36}$/', $requestedId))
            ? $requestedId
            : uuidV4();

        $customerId = !empty($body['customer_id']) ? (string)$body['customer_id'] : null;
        $totalAmount = isset($body['total_amount']) ? (float)$body['total_amount'] : 0.0;
        $paymentStatus = !empty($body['payment_status']) ? substr((string)$body['payment_status'], 0, 50) : 'unpaid';
        $notes = isset($body['notes']) ? (string)$body['notes'] : null;

        $ordStmt = $pdo->prepare(
            "INSERT INTO orders (id, customer_id, customer_name, customer_email, customer_phone, shipping_address, total_amount, payment_status, payment_method, status, notes, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, NOW())"
        );
        $ordStmt->execute([
            $orderId,
            $customerId,
            $body['customer_name'] ?? 'Guest',
            $body['customer_email'] ?? '',
            $body['customer_phone'] ?? '',
            $body['shipping_address'] ?? '',
            $totalAmount,
            $paymentStatus,
            $body['payment_method'] ?? 'manual',
            $notes,
        ]);

        if (isset($body['items']) && is_array($body['items'])) {
            $checkProdStmt = $pdo->prepare('SELECT id FROM products WHERE id = ? LIMIT 1');
            $itemStmt = $pdo->prepare(
                'INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, variant_label, selected_variants, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, NOW())'
            );
            $stockStmt = $pdo->prepare('UPDATE products SET stock = GREATEST(0, stock - ?) WHERE id = ?');
            foreach ($body['items'] as $item) {
                if (!is_array($item)) {
                    continue;
                }
                $qty = max(1, (int)($item['quantity'] ?? 1));
                $prodId = !empty($item['product_id']) ? (string)$item['product_id'] : null;
                if (!$prodId) {
                    continue;
                }
                $checkProdStmt->execute([$prodId]);
                if (!$checkProdStmt->fetch()) {
                    continue;
                }
                $variantLabel = null;
                if (isset($item['variant_label']) && trim((string)$item['variant_label']) !== '') {
                    $variantLabel = substr(trim((string)$item['variant_label']), 0, 255);
                } elseif (isset($item['variant']) && trim((string)$item['variant']) !== '') {
                    $variantLabel = substr(trim((string)$item['variant']), 0, 255);
                }
                $selectedVariantsJson = null;
                if (isset($item['selected_variants']) && is_array($item['selected_variants']) && count($item['selected_variants']) > 0) {
                    $selectedVariantsJson = json_encode($item['selected_variants'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                    if ($variantLabel === null) {
                        $parts = [];
                        foreach ($item['selected_variants'] as $vk => $vv) {
                            $parts[] = trim((string)$vk) . ': ' . trim((string)$vv);
                        }
                        $variantLabel = substr(implode(' | ', $parts), 0, 255);
                    }
                }
                $itemStmt->execute([
                    uuidV4(),
                    $orderId,
                    $prodId,
                    $qty,
                    isset($item['unit_price']) ? (float)$item['unit_price'] : 0.0,
                    $variantLabel,
                    $selectedVariantsJson,
                ]);
                $stockStmt->execute([$qty, $prodId]);
            }
        }

        if ($customerId) {
            try {
                $profStmt = $pdo->prepare('UPDATE profiles SET order_count = COALESCE(order_count, 0) + 1, total_spent = COALESCE(total_spent, 0) + ? WHERE id = ?');
                $profStmt->execute([$totalAmount, $customerId]);
            } catch (Throwable $ignore) {
            }
        }

        $pdo->commit();
        jsonResponse(['success' => true, 'orderId' => $orderId, 'message' => 'Order created successfully']);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        jsonResponse(['error' => $e->getMessage() ?: 'Failed to create order'], 500);
    }
}

// ============================================================================
// 5. AUTH ROUTES (/api/auth/register, /login, /reset-password, /me, /logout)
// ============================================================================
if ($method === 'POST' && $route === '/auth/register') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL database not configured on server'], 503);
    }
    try {
        $body = getJsonBody();
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $password = (string)($body['password'] ?? '');
        if ($email === '' || $password === '') {
            jsonResponse(['error' => 'Email and password are required'], 400);
        }

        $chk = $pdo->prepare('SELECT id FROM profiles WHERE email = ? LIMIT 1');
        $chk->execute([$email]);
        if ($chk->fetch()) {
            jsonResponse(['error' => 'An account with this email already exists'], 400);
        }

        $hashedPassword = password_hash($password, PASSWORD_BCRYPT);
        $userId = uuidV4();
        // Public registration always assigns 'customer'
        $assignedRole = 'customer';
        $fullName = (string)($body['full_name'] ?? '');
        $phone = (string)($body['phone'] ?? '');
        $address = (string)($body['address'] ?? '');

        $ins = $pdo->prepare(
            'INSERT INTO profiles (id, email, password_hash, full_name, phone, address, role, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, NOW())'
        );
        $ins->execute([$userId, $email, $hashedPassword, $fullName, $phone, $address, $assignedRole]);

        $userObj = [
            'id' => $userId,
            'email' => $email,
            'role' => $assignedRole,
            'full_name' => $fullName,
            'phone' => $phone,
            'address' => $address,
        ];
        $token = jwtEncode(['id' => $userId, 'email' => $email, 'role' => $assignedRole], 604800);

        jsonResponse([
            'success' => true,
            'user' => $userObj,
            'session' => [
                'access_token' => $token,
                'token_type' => 'bearer',
                'expires_in' => 604800,
                'user' => $userObj,
            ],
        ]);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage() ?: 'Failed to register account'], 500);
    }
}

if ($method === 'POST' && $route === '/auth/login') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL database not configured on server'], 503);
    }
    try {
        $body = getJsonBody();
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $password = (string)($body['password'] ?? '');
        if ($email === '' || $password === '') {
            jsonResponse(['error' => 'Email and password are required'], 400);
        }

        $stmt = $pdo->prepare('SELECT id, email, password_hash, full_name, phone, address, avatar_url, role FROM profiles WHERE email = ? LIMIT 1');
        $stmt->execute([$email]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$user) {
            $sbUser = verifySupabaseLegacyPassword($email, $password);
            if ($sbUser) {
                $newHash = password_hash($password, PASSWORD_BCRYPT);
                $newId = !empty($sbUser['id']) ? (string)$sbUser['id'] : uuidV4();
                $userRole = strpos($email, 'admin') !== false ? 'admin' : 'customer';
                $sbFullName = (string)($sbUser['user_metadata']['full_name'] ?? '');

                $ins = $pdo->prepare(
                    'INSERT INTO profiles (id, email, password_hash, full_name, role, created_at)
                     VALUES (?, ?, ?, ?, ?, NOW())
                     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)'
                );
                $ins->execute([$newId, $email, $newHash, $sbFullName, $userRole]);

                $newUserObj = [
                    'id' => $newId,
                    'email' => $email,
                    'role' => $userRole,
                    'full_name' => $sbFullName,
                    'phone' => '',
                    'address' => '',
                    'avatar_url' => '',
                ];
                $token = jwtEncode(['id' => $newId, 'email' => $email, 'role' => $userRole], 604800);
                jsonResponse([
                    'success' => true,
                    'user' => $newUserObj,
                    'session' => [
                        'access_token' => $token,
                        'token_type' => 'bearer',
                        'expires_in' => 604800,
                        'user' => $newUserObj,
                    ],
                ]);
            }
            jsonResponse(['error' => 'Invalid email or password'], 401);
        }

        $passwordMatch = false;
        if (!empty($user['password_hash'])) {
            $passwordMatch = password_verify($password, (string)$user['password_hash']);
        } else {
            // Bootstrap password on first login for exported profiles without password_hash
            $newHash = password_hash($password, PASSWORD_BCRYPT);
            $upd = $pdo->prepare('UPDATE profiles SET password_hash = ? WHERE id = ?');
            $upd->execute([$newHash, $user['id']]);
            $passwordMatch = true;
        }

        if (!$passwordMatch) {
            $sbUser = verifySupabaseLegacyPassword($email, $password);
            if ($sbUser) {
                $newHash = password_hash($password, PASSWORD_BCRYPT);
                $upd = $pdo->prepare('UPDATE profiles SET password_hash = ? WHERE id = ?');
                $upd->execute([$newHash, $user['id']]);
                $passwordMatch = true;
            }
        }

        if (!$passwordMatch) {
            jsonResponse(['error' => 'Invalid email or password'], 401);
        }

        $userObj = [
            'id' => (string)$user['id'],
            'email' => (string)$user['email'],
            'role' => (string)$user['role'],
            'full_name' => (string)($user['full_name'] ?? ''),
            'phone' => (string)($user['phone'] ?? ''),
            'address' => (string)($user['address'] ?? ''),
            'avatar_url' => (string)($user['avatar_url'] ?? ''),
        ];
        $token = jwtEncode(['id' => $userObj['id'], 'email' => $userObj['email'], 'role' => $userObj['role']], 604800);

        jsonResponse([
            'success' => true,
            'user' => $userObj,
            'session' => [
                'access_token' => $token,
                'token_type' => 'bearer',
                'expires_in' => 604800,
                'user' => $userObj,
            ],
        ]);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage() ?: 'Login failed'], 500);
    }
}

if ($method === 'POST' && $route === '/auth/reset-password') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL database not configured'], 503);
    }
    try {
        $body = getJsonBody();
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $newPassword = (string)($body['new_password'] ?? '');
        if ($email === '' || $newPassword === '') {
            jsonResponse(['error' => 'Email and new password are required'], 400);
        }

        $newHash = password_hash($newPassword, PASSWORD_BCRYPT);
        $stmt = $pdo->prepare('UPDATE profiles SET password_hash = ? WHERE email = ?');
        $stmt->execute([$newHash, $email]);
        if ($stmt->rowCount() === 0) {
            jsonResponse(['error' => 'User profile not found for this email'], 404);
        }
        jsonResponse(['success' => true, 'message' => "Password for {$email} updated successfully in MySQL profiles."]);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage()], 500);
    }
}

if ($method === 'GET' && $route === '/auth/me') {
    $token = getBearerToken();
    if (!$token) {
        jsonResponse(['error' => 'No authorization token provided'], 401);
    }
    $decoded = jwtDecode($token);
    if (!$decoded || empty($decoded['id'])) {
        jsonResponse(['error' => 'Invalid or expired token'], 401);
    }

    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL database not configured'], 503);
    }

    $stmt = $pdo->prepare('SELECT id, email, full_name, phone, address, avatar_url, role, total_spent, order_count, created_at FROM profiles WHERE id = ? LIMIT 1');
    $stmt->execute([$decoded['id']]);
    $profile = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$profile) {
        jsonResponse(['error' => 'User profile not found'], 404);
    }
    jsonResponse(['success' => true, 'profile' => normalizeReadRow($profile, 'profiles'), 'user' => $decoded]);
}

if ($method === 'POST' && $route === '/auth/logout') {
    jsonResponse(['success' => true, 'message' => 'Logged out successfully']);
}

// ============================================================================
// 6. ADMIN USER MANAGEMENT (/api/admin/create-user, /api/admin/update-user) & /log-login
// ============================================================================
if ($method === 'POST' && $route === '/admin/create-user') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['success' => false, 'error' => $errMsg ?: 'MySQL database is not configured on the server.'], 503);
    }
    try {
        $body = getJsonBody();
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $password = (string)($body['password'] ?? '');
        if ($email === '' || $password === '') {
            jsonResponse(['success' => false, 'error' => 'Email and password are required.'], 400);
        }

        $chk = $pdo->prepare('SELECT id FROM profiles WHERE email = ? LIMIT 1');
        $chk->execute([$email]);
        if ($chk->fetch()) {
            jsonResponse(['success' => false, 'error' => 'An account with this email already exists.'], 400);
        }

        $roleRaw = (string)($body['role'] ?? 'customer');
        $assignedRole = ($roleRaw === 'admin' || $roleRaw === 'superadmin') ? $roleRaw : 'customer';
        $newId = uuidV4();
        $hashed = password_hash($password, PASSWORD_BCRYPT);
        $fullName = (string)($body['full_name'] ?? '');
        $phone = (string)($body['phone'] ?? '');
        $address = (string)($body['address'] ?? '');

        $ins = $pdo->prepare(
            'INSERT INTO profiles (id, email, password_hash, full_name, phone, address, role, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, NOW())'
        );
        $ins->execute([$newId, $email, $hashed, $fullName, $phone, $address, $assignedRole]);

        jsonResponse([
            'success' => true,
            'user' => [
                'id' => $newId,
                'email' => $email,
                'full_name' => $fullName,
                'phone' => $phone,
                'address' => $address,
                'role' => $assignedRole,
            ],
        ]);
    } catch (Throwable $e) {
        jsonResponse(['success' => false, 'error' => $e->getMessage()], 400);
    }
}

if ($method === 'POST' && $route === '/admin/update-user') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['success' => false, 'error' => $errMsg ?: 'MySQL database is not configured on the server.'], 503);
    }
    try {
        $body = getJsonBody();
        $id = (string)($body['id'] ?? '');
        if ($id === '') {
            jsonResponse(['success' => false, 'error' => 'User ID is required.'], 400);
        }

        $updates = [];
        $params = [];
        if (array_key_exists('full_name', $body)) {
            $updates[] = 'full_name = ?';
            $params[] = $body['full_name'];
        }
        if (array_key_exists('phone', $body)) {
            $updates[] = 'phone = ?';
            $params[] = $body['phone'];
        }
        if (isset($body['role']) && in_array($body['role'], ['admin', 'superadmin', 'customer'], true)) {
            $updates[] = 'role = ?';
            $params[] = $body['role'];
        }
        if (array_key_exists('address', $body)) {
            $updates[] = 'address = ?';
            $params[] = $body['address'];
        }
        if (!empty($body['password']) && trim((string)$body['password']) !== '') {
            $updates[] = 'password_hash = ?';
            $params[] = password_hash((string)$body['password'], PASSWORD_BCRYPT);
        }

        if (count($updates) > 0) {
            $params[] = $id;
            $sql = 'UPDATE profiles SET ' . implode(', ', $updates) . ', updated_at = NOW() WHERE id = ?';
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
        }

        jsonResponse(['success' => true]);
    } catch (Throwable $e) {
        jsonResponse(['success' => false, 'error' => $e->getMessage()], 400);
    }
}

if ($method === 'POST' && $route === '/log-login') {
    jsonResponse(['success' => true, 'message' => 'Log saved successfully']);
}

// ============================================================================
// 7. MEDIA UPLOAD & SERVING (/api/upload, /api/media/:id)
// ============================================================================
if ($method === 'POST' && $route === '/upload') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL database not configured'], 503);
    }

    try {
        if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
            jsonResponse(['error' => 'No file uploaded'], 400);
        }
        $file = $_FILES['file'];
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            jsonResponse(['error' => 'File upload error code: ' . (int)$file['error']], 400);
        }

        $tmpPath = (string)($file['tmp_name'] ?? '');
        $origName = (string)($file['name'] ?? 'file.png');
        $fileSize = (int)($file['size'] ?? 0);
        if ($tmpPath === '' || !is_uploaded_file($tmpPath) || $fileSize <= 0) {
            jsonResponse(['error' => 'Invalid uploaded file'], 400);
        }
        if ($fileSize > 50 * 1024 * 1024) {
            jsonResponse(['error' => 'File exceeds 50MB limit'], 400);
        }

        $canonicalMimeByExt = [
            'jpg' => 'image/jpeg',
            'jpeg' => 'image/jpeg',
            'png' => 'image/png',
            'webp' => 'image/webp',
            'gif' => 'image/gif',
            'svg' => 'image/svg+xml',
            'mp4' => 'video/mp4',
            'webm' => 'video/webm',
            'pdf' => 'application/pdf',
            'doc' => 'application/msword',
            'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'rtf' => 'application/rtf',
            'txt' => 'text/plain',
        ];
        $allowedDetectedMimesByExt = [
            'jpg' => ['image/jpeg', 'image/pjpeg'],
            'jpeg' => ['image/jpeg', 'image/pjpeg'],
            'png' => ['image/png'],
            'webp' => ['image/webp'],
            'gif' => ['image/gif'],
            'svg' => ['image/svg+xml', 'text/plain', 'text/xml', 'application/xml'],
            'mp4' => ['video/mp4', 'application/octet-stream'],
            'webm' => ['video/webm', 'application/octet-stream'],
            'pdf' => ['application/pdf', 'application/x-pdf', 'application/octet-stream'],
            'doc' => ['application/msword', 'application/x-ole-storage', 'application/CDFV2', 'application/octet-stream'],
            'docx' => ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
            'rtf' => ['application/rtf', 'text/rtf', 'text/plain', 'application/octet-stream'],
            'txt' => ['text/plain', 'application/octet-stream'],
        ];

        $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
        if (!isset($canonicalMimeByExt[$ext])) {
            jsonResponse(['error' => 'Unsupported file format. Allowed: JPG, PNG, WEBP, GIF, SVG, MP4, WEBM, PDF, DOC, DOCX, RTF, TXT.'], 400);
        }

        $detectedMime = (string)($file['type'] ?? 'application/octet-stream');
        if (function_exists('finfo_open')) {
            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            if ($finfo) {
                $realMime = finfo_file($finfo, $tmpPath);
                finfo_close($finfo);
                if (is_string($realMime) && $realMime !== '') {
                    $detectedMime = $realMime;
                }
            }
        }
        $allowedForExt = $allowedDetectedMimesByExt[$ext];
        $browserMime = (string)($file['type'] ?? '');
        if (!in_array($detectedMime, $allowedForExt, true) && !in_array($browserMime, $allowedForExt, true)) {
            jsonResponse(['error' => "Unsupported file MIME type ({$detectedMime}) for .{$ext} file."], 400);
        }
        $safeMime = $canonicalMimeByExt[$ext];

        $rawBucket = (string)($_GET['bucket'] ?? $_POST['bucket'] ?? 'general');
        $safeBucket = substr(preg_replace('/[^a-zA-Z0-9_-]/', '_', $rawBucket) ?: 'general', 0, 50);
        $baseName = pathinfo($origName, PATHINFO_FILENAME);
        $safeBase = substr(preg_replace('/[^a-zA-Z0-9_-]/', '_', $baseName) ?: 'file', 0, 60);
        $mediaId = uuidV4();
        $safeFilename = $safeBase . '_' . time() . '.' . $ext;
        $binaryData = file_get_contents($tmpPath);
        if ($binaryData === false) {
            jsonResponse(['error' => 'Failed to read uploaded file'], 500);
        }

        ensureMediaMysqlTable($pdo);
        $stmt = $pdo->prepare('INSERT INTO media_files (id, bucket, filename, mimetype, file_size, data) VALUES (?, ?, ?, ?, ?, ?)');
        $stmt->bindValue(1, $mediaId);
        $stmt->bindValue(2, $safeBucket);
        $stmt->bindValue(3, $safeFilename);
        $stmt->bindValue(4, $safeMime);
        $stmt->bindValue(5, $fileSize, PDO::PARAM_INT);
        $stmt->bindValue(6, $binaryData, PDO::PARAM_LOB);
        $stmt->execute();

        jsonResponse([
            'success' => true,
            'storage' => 'mysql',
            'id' => $mediaId,
            'bucket' => $safeBucket,
            'publicUrl' => "/api/media/{$mediaId}",
            'filename' => $safeFilename,
            'originalName' => $origName,
            'size' => $fileSize,
            'mimetype' => $safeMime,
        ]);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage() ?: 'File upload failed'], 500);
    }
}

if (($method === 'GET' || $method === 'HEAD') && preg_match('#^/media/([a-zA-Z0-9_-]{8,64})$#', $route, $matches)) {
    $rawId = $matches[1];
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if ($pdo) {
        try {
            ensureMediaMysqlTable($pdo);
            $stmt = $pdo->prepare('SELECT mimetype, data, filename FROM media_files WHERE id = ? LIMIT 1');
            $stmt->execute([$rawId]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$row || empty($row['data'])) {
                ensureStoresMysqlTables($pdo);
                $stStmt = $pdo->prepare('SELECT mimetype, data, filename FROM store_images WHERE id = ? LIMIT 1');
                $stStmt->execute([$rawId]);
                $row = $stStmt->fetch(PDO::FETCH_ASSOC);
            }

            if ($row && isset($row['data']) && $row['data'] !== '') {
                $mime = (string)($row['mimetype'] ?? 'application/octet-stream');
                $safeDispName = preg_replace('/[^a-zA-Z0-9._-]/', '_', (string)($row['filename'] ?? 'file')) ?: 'file';
                if (ob_get_level() > 0) {
                    ob_end_clean();
                }
                header('Content-Type: ' . $mime);
                header('X-Content-Type-Options: nosniff');
                if ($mime === 'image/svg+xml') {
                    header("Content-Security-Policy: default-src 'none'; sandbox");
                }
                if ($mime === 'application/pdf' || strpos($mime, 'image/') === 0 || strpos($mime, 'video/') === 0) {
                    header('Content-Disposition: inline; filename="' . $safeDispName . '"');
                } else {
                    header('Content-Disposition: attachment; filename="' . $safeDispName . '"');
                }
                header('Cache-Control: public, max-age=31536000, immutable');
                header('Content-Length: ' . strlen((string)$row['data']));
                if ($method !== 'HEAD') {
                    echo $row['data'];
                }
                exit;
            }
        } catch (Throwable $e) {
            // Fall through to 404
        }
    }
    jsonResponse(['error' => 'Media file not found'], 404);
}

// ============================================================================
// 8. OUR STORES ROUTES (/api/stores/upload, /stores/image/:id, /stores/page-data, /stores, /stores/sync)
// ============================================================================
if ($method === 'POST' && $route === '/stores/upload') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL database not configured'], 503);
    }

    try {
        if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
            jsonResponse(['error' => 'No file uploaded'], 400);
        }
        $file = $_FILES['file'];
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            jsonResponse(['error' => 'Upload error code: ' . (int)$file['error']], 400);
        }

        $tmpPath = (string)($file['tmp_name'] ?? '');
        $origName = (string)($file['name'] ?? 'store.jpg');
        $fileSize = (int)($file['size'] ?? 0);
        if ($tmpPath === '' || !is_uploaded_file($tmpPath) || $fileSize <= 0) {
            jsonResponse(['error' => 'Invalid file'], 400);
        }
        if ($fileSize > 50 * 1024 * 1024) {
            jsonResponse(['error' => 'File exceeds 50MB limit'], 400);
        }

        $allowedExts = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'webm'];
        $allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'];
        $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
        if (!in_array($ext, $allowedExts, true)) {
            jsonResponse(['error' => 'Unsupported file format. Allowed: JPG, PNG, WEBP, GIF, MP4, WEBM.'], 400);
        }

        $detectedMime = (string)($file['type'] ?? 'image/jpeg');
        if (function_exists('finfo_open')) {
            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            if ($finfo) {
                $realMime = finfo_file($finfo, $tmpPath);
                finfo_close($finfo);
                if (is_string($realMime) && $realMime !== '') {
                    $detectedMime = $realMime;
                }
            }
        }
        if (!in_array($detectedMime, $allowedMimes, true) && !in_array((string)($file['type'] ?? ''), $allowedMimes, true)) {
            jsonResponse(['error' => 'Unsupported file MIME type.'], 400);
        }
        $safeMime = in_array($detectedMime, $allowedMimes, true) ? $detectedMime : 'image/jpeg';

        $baseName = pathinfo($origName, PATHINFO_FILENAME);
        $safeBase = substr(preg_replace('/[^a-zA-Z0-9_-]/', '_', $baseName) ?: 'store_image', 0, 60);
        $imageId = uuidV4();
        $safeFilename = $safeBase . '_' . time() . '.' . $ext;
        $binaryData = file_get_contents($tmpPath);
        if ($binaryData === false) {
            jsonResponse(['error' => 'Failed to read uploaded file'], 500);
        }

        ensureStoresMysqlTables($pdo);
        $stmt = $pdo->prepare('INSERT INTO store_images (id, filename, mimetype, file_size, data) VALUES (?, ?, ?, ?, ?)');
        $stmt->bindValue(1, $imageId);
        $stmt->bindValue(2, $safeFilename);
        $stmt->bindValue(3, $safeMime);
        $stmt->bindValue(4, $fileSize, PDO::PARAM_INT);
        $stmt->bindValue(5, $binaryData, PDO::PARAM_LOB);
        $stmt->execute();

        jsonResponse([
            'success' => true,
            'storage' => 'mysql',
            'id' => $imageId,
            'publicUrl' => "/api/stores/image/{$imageId}",
            'filename' => $safeFilename,
            'originalName' => $origName,
            'size' => $fileSize,
            'mimetype' => $safeMime,
        ]);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage() ?: 'Failed to save store image to MySQL'], 500);
    }
}

if ($method === 'GET' && preg_match('#^/stores/image/([a-zA-Z0-9_-]{8,64})$#', $route, $matches)) {
    $rawId = $matches[1];
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if ($pdo) {
        try {
            ensureStoresMysqlTables($pdo);
            $stmt = $pdo->prepare('SELECT mimetype, data, filename FROM store_images WHERE id = ? LIMIT 1');
            $stmt->execute([$rawId]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            if ($row && !empty($row['data'])) {
                $mime = (string)($row['mimetype'] ?? 'image/jpeg');
                if (ob_get_level() > 0) {
                    ob_end_clean();
                }
                header('Content-Type: ' . $mime);
                header('X-Content-Type-Options: nosniff');
                if ($mime === 'image/svg+xml' || strpos($mime, 'image/') !== 0) {
                    header("Content-Security-Policy: default-src 'none'; sandbox");
                }
                header('Cache-Control: public, max-age=31536000, immutable');
                header('Content-Length: ' . strlen((string)$row['data']));
                echo $row['data'];
                exit;
            }
        } catch (Throwable $e) {
            // Fall through to 404
        }
    }
    jsonResponse(['error' => 'Store image not found'], 404);
}

if ($method === 'GET' && $route === '/stores/page-data') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL not configured'], 503);
    }
    try {
        $mysqlData = readOurStoresFromMysql($pdo);
        if ($mysqlData) {
            jsonResponse(['data' => $mysqlData, 'source' => 'mysql']);
        }
        jsonResponse(['data' => null, 'source' => 'empty']);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage()], 500);
    }
}

if ($method === 'GET' && $route === '/stores') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL not configured'], 503);
    }
    try {
        ensureStoresMysqlTables($pdo);
        $rows = $pdo->query('SELECT * FROM stores ORDER BY sort_order ASC, name ASC')->fetchAll(PDO::FETCH_ASSOC);
        $parsed = array_map('mapStoreRow', $rows);
        jsonResponse(['data' => $parsed, 'source' => 'mysql']);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage()], 500);
    }
}

if ($method === 'POST' && $route === '/stores/sync') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL not configured'], 503);
    }
    try {
        $payload = getJsonBody();
        if (empty($payload)) {
            jsonResponse(['error' => 'Invalid payload'], 400);
        }

        $rawStores = is_array($payload['stores'] ?? null) ? $payload['stores'] : [];
        $sanitizedStores = [];
        foreach ($rawStores as $idx => $st) {
            if (!is_array($st)) {
                continue;
            }
            $stId = !empty($st['id']) ? (string)$st['id'] : ('store-' . time() . '-' . $idx);
            $sanitizedStores[] = array_merge($st, [
                'id' => $stId,
                'name' => (string)($st['name'] ?? 'Store'),
                'badge' => (string)($st['badge'] ?? ''),
                'badgeType' => (string)($st['badgeType'] ?? 'meadow'),
                'category' => (string)($st['category'] ?? 'Meadow Computer'),
                'address' => (string)($st['address'] ?? ''),
                'phone' => (string)($st['phone'] ?? ''),
                'hours' => (string)($st['hours'] ?? ''),
                'googleMapsUrl' => sanitizeStoreUrl($st['googleMapsUrl'] ?? ''),
                'embedMapUrl' => sanitizeStoreUrl($st['embedMapUrl'] ?? ''),
                'image' => sanitizeStoreUrl($st['image'] ?? ''),
                'description' => (string)($st['description'] ?? ''),
                'tags' => is_array($st['tags'] ?? null) ? array_map('strval', $st['tags']) : [],
                'features' => is_array($st['features'] ?? null) ? array_map('strval', $st['features']) : [],
                'isActive' => ($st['isActive'] ?? true) !== false,
                'order' => isset($st['order']) && is_numeric($st['order']) ? (int)$st['order'] : ($idx + 1),
            ]);
        }

        $enrichedPayload = [
            'hero_eyebrow' => (string)($payload['hero_eyebrow'] ?? 'Store Locator'),
            'hero_title' => (string)($payload['hero_title'] ?? 'Find a Meadow Store Near You'),
            'hero_subtitle' => (string)($payload['hero_subtitle'] ?? "Discover Meadow's physical spaces across Johor"),
            'hero_video_url' => sanitizeStoreUrl($payload['hero_video_url'] ?? '') ?: '/assets/aistudio/locator_vd_bdc4e941.webm',
            'stores' => $sanitizedStores,
            'updated_at' => gmdate('c'),
        ];

        ensureStoresMysqlTables($pdo);

        $setStmt = $pdo->prepare("
            INSERT INTO app_settings (setting_key, setting_value, updated_at)
            VALUES ('our_stores', ?, NOW())
            ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = NOW()
        ");
        $setStmt->execute([json_encode($enrichedPayload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);

        $upsertStoreStmt = $pdo->prepare("
            INSERT INTO stores (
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
                sort_order = VALUES(sort_order)
        ");

        $storeIds = [];
        foreach ($sanitizedStores as $st) {
            $storeIds[] = $st['id'];
            $upsertStoreStmt->execute([
                $st['id'],
                $st['name'],
                $st['badge'],
                $st['badgeType'],
                $st['category'],
                $st['address'],
                $st['phone'],
                $st['hours'],
                $st['googleMapsUrl'],
                $st['embedMapUrl'],
                $st['image'],
                $st['description'],
                json_encode($st['tags'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                json_encode($st['features'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                $st['isActive'] ? 1 : 0,
                $st['order'],
            ]);
        }

        if (count($storeIds) > 0) {
            $placeholders = implode(',', array_fill(0, count($storeIds), '?'));
            $delStmt = $pdo->prepare("DELETE FROM stores WHERE id NOT IN ({$placeholders})");
            $delStmt->execute($storeIds);
        } else {
            $pdo->exec('DELETE FROM stores');
        }

        jsonResponse(['success' => true, 'data' => $enrichedPayload, 'storage' => 'mysql']);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage() ?: 'Failed to sync stores'], 500);
    }
}

// ============================================================================
// 9. SETTINGS ROUTES (/api/settings/:key GET, POST, DELETE)
// ============================================================================
if (preg_match('#^/settings/([a-zA-Z0-9_-]{1,100})$#', $route, $matches)) {
    $key = $matches[1];
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL database not configured'], 503);
    }

    if ($method === 'GET') {
        try {
            if ($key === 'our_stores') {
                $mysqlData = readOurStoresFromMysql($pdo);
                jsonResponse(['data' => $mysqlData, 'source' => $mysqlData ? 'mysql' : 'empty']);
            }

            ensureAppSettingsTable($pdo);
            $stmt = $pdo->prepare('SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1');
            $stmt->execute([$key]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);

            if ($row) {
                $parsed = json_decode((string)$row['setting_value'], true);
                $val = (json_last_error() === JSON_ERROR_NONE) ? $parsed : $row['setting_value'];
                jsonResponse(['data' => $val, 'source' => 'mysql']);
            }

            // Legacy migration from `units` table
            if (isset(LEGACY_UNIT_SETTINGS_MAP[$key])) {
                $legacy = LEGACY_UNIT_SETTINGS_MAP[$key];
                $uStmt = $pdo->prepare('SELECT name FROM units WHERE id = ? LIMIT 1');
                $uStmt->execute([$legacy['id']]);
                $uRow = $uStmt->fetch(PDO::FETCH_ASSOC);
                if ($uRow && is_string($uRow['name']) && strpos($uRow['name'], $legacy['prefix']) === 0) {
                    $jsonStr = substr($uRow['name'], strlen($legacy['prefix']));
                    $parsed = json_decode($jsonStr, true);
                    if ($parsed !== null) {
                        $ins = $pdo->prepare(
                            'INSERT INTO app_settings (setting_key, setting_value, updated_at)
                             VALUES (?, ?, NOW())
                             ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = NOW()'
                        );
                        $ins->execute([$key, json_encode($parsed, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
                        jsonResponse(['data' => $parsed, 'source' => 'mysql']);
                    }
                }
            }

            jsonResponse(['data' => null]);
        } catch (Throwable $e) {
            jsonResponse(['error' => $e->getMessage()], 500);
        }
    }

    if ($method === 'POST') {
        try {
            $body = getJsonBody();
            $value = $body['value'] ?? null;
            ensureAppSettingsTable($pdo);
            $valStr = (is_array($value) || is_object($value))
                ? json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
                : (string)$value;
            $stmt = $pdo->prepare(
                'INSERT INTO app_settings (setting_key, setting_value, updated_at)
                 VALUES (?, ?, NOW())
                 ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = NOW()'
            );
            $stmt->execute([$key, $valStr]);
            jsonResponse(['success' => true, 'key' => $key, 'value' => $value, 'storage' => 'mysql']);
        } catch (Throwable $e) {
            jsonResponse(['error' => $e->getMessage()], 500);
        }
    }

    if ($method === 'DELETE') {
        try {
            ensureAppSettingsTable($pdo);
            $stmt = $pdo->prepare('DELETE FROM app_settings WHERE setting_key = ?');
            $stmt->execute([$key]);
            if ($key === 'our_stores') {
                $pdo->exec('DELETE FROM stores');
            }
            if (isset(LEGACY_UNIT_SETTINGS_MAP[$key])) {
                $delLegacy = $pdo->prepare('DELETE FROM units WHERE id = ?');
                $delLegacy->execute([LEGACY_UNIT_SETTINGS_MAP[$key]['id']]);
            }
            jsonResponse(['success' => true, 'key' => $key]);
        } catch (Throwable $e) {
            jsonResponse(['error' => $e->getMessage()], 500);
        }
    }
}

// ============================================================================
// 10. INBOX & CAREER ROUTES
// ============================================================================
if ($method === 'GET' && $route === '/inbox') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL database not configured'], 503);
    }
    try {
        jsonResponse(['data' => readInboxMessages($pdo)]);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage()], 500);
    }
}

if ($method === 'POST' && $route === '/inbox/newsletter') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL database not configured'], 503);
    }
    try {
        $body = getJsonBody();
        $email = trim(strtolower((string)($body['email'] ?? '')));
        if ($email === '' || strpos($email, '@') === false) {
            jsonResponse(['error' => 'Valid email address is required.'], 400);
        }
        $record = insertInboxMessage($pdo, [
            'id' => uuidV4(),
            'type' => 'newsletter',
            'fullName' => explode('@', $email)[0],
            'email' => $email,
            'subject' => 'Newsletter Subscription',
            'source' => (string)($body['source'] ?? 'Website Footer'),
            'isRead' => false,
            'isStarred' => false,
            'status' => 'unread',
            'createdAt' => gmdate('c'),
        ]);
        jsonResponse(['success' => true, 'message' => 'Subscribed to newsletter successfully.', 'data' => $record]);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage()], 500);
    }
}

if ($method === 'POST' && ($route === '/inbox/career' || $route === '/career/apply')) {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL database not configured'], 503);
    }
    try {
        $app = getJsonBody();
        $fullName = trim((string)($app['fullName'] ?? ''));
        $email = trim((string)($app['email'] ?? ''));
        if ($fullName === '' || $email === '') {
            jsonResponse(['error' => 'Full name and email are required.'], 400);
        }
        $position = trim((string)($app['position'] ?? 'General Application')) ?: 'General Application';
        $record = insertInboxMessage($pdo, [
            'id' => uuidV4(),
            'type' => 'career',
            'fullName' => $fullName,
            'email' => $email,
            'phone' => trim((string)($app['phone'] ?? '')),
            'position' => $position,
            'employmentType' => trim((string)($app['employmentType'] ?? 'Full-Time')) ?: 'Full-Time',
            'preferredBranch' => trim((string)($app['preferredBranch'] ?? 'Any Johor Branch')) ?: 'Any Johor Branch',
            'earliestStartDate' => trim((string)($app['earliestStartDate'] ?? '')),
            'coverLetter' => (string)($app['coverLetter'] ?? ''),
            'resume' => $app['resume'] ?? null,
            'subject' => "Job Application: {$position}",
            'isRead' => false,
            'isStarred' => false,
            'status' => 'unread',
            'createdAt' => gmdate('c'),
        ]);
        jsonResponse(['success' => true, 'message' => 'Career application submitted and saved to database.', 'data' => $record]);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage()], 500);
    }
}

if ($method === 'POST' && $route === '/inbox/batch') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL database not configured'], 503);
    }
    try {
        $body = getJsonBody();
        $ids = $body['ids'] ?? [];
        $action = (string)($body['action'] ?? '');
        if (!is_array($ids) || count($ids) === 0) {
            jsonResponse(['error' => 'No message IDs provided'], 400);
        }

        $updated = batchInboxMessageRows($pdo, $ids, $action);
        jsonResponse(['success' => true, 'data' => $updated]);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage()], 500);
    }
}

if ($method === 'PATCH' && preg_match('#^/inbox/([^/]+)$#', $route, $matches)) {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL database not configured'], 503);
    }
    try {
        $targetId = urldecode($matches[1]);
        $updates = getJsonBody();
        $updatedRecord = updateInboxMessageRow($pdo, $targetId, $updates);
        jsonResponse(['success' => true, 'data' => $updatedRecord]);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage()], 500);
    }
}

if ($method === 'DELETE' && preg_match('#^/inbox/([^/]+)$#', $route, $matches)) {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL database not configured'], 503);
    }
    try {
        $targetId = urldecode($matches[1]);
        deleteInboxMessageRow($pdo, $targetId);
        jsonResponse(['success' => true]);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage()], 500);
    }
}

if ($method === 'GET' && $route === '/career/applications') {
    $errMsg = null;
    $pdo = getPdo($errMsg);
    if (!$pdo) {
        jsonResponse(['error' => $errMsg ?: 'MySQL database not configured'], 503);
    }
    try {
        $all = readInboxMessages($pdo);
        $career = array_values(array_filter($all, static fn($m) => ($m['type'] ?? '') === 'career'));
        jsonResponse(['data' => $career]);
    } catch (Throwable $e) {
        jsonResponse(['error' => $e->getMessage()], 500);
    }
}

jsonResponse(['error' => "API route not found: {$method} {$route}"], 404);
