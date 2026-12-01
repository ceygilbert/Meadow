<?php
declare(strict_types=1);

/**
 * MySQL PDO Connection, Env Loader, UUID v4, and HS256 JWT Utilities for Hostinger PHP 8.x
 */

function loadEnvVariables(): array
{
    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }

    $vars = [];
    $keys = [
        'DB_HOST',
        'DB_PORT',
        'DB_NAME',
        'DB_USER',
        'DB_PASSWORD',
        'JWT_SECRET',
        'SUPABASE_URL',
        'VITE_SUPABASE_URL',
        'SUPABASE_ANON_KEY',
        'VITE_SUPABASE_ANON_KEY',
    ];

    foreach ($keys as $k) {
        $val = getenv($k);
        if ($val !== false && $val !== '') {
            $vars[$k] = (string)$val;
        } elseif (isset($_ENV[$k]) && $_ENV[$k] !== '') {
            $vars[$k] = (string)$_ENV[$k];
        } elseif (isset($_SERVER[$k]) && $_SERVER[$k] !== '') {
            $vars[$k] = (string)$_SERVER[$k];
        }
    }

    // Also parse .env from API dir, web root, or parent project root (Hostinger Web Apps / public_html)
    $candidateEnvPaths = [
        __DIR__ . '/.env',
        dirname(__DIR__) . '/.env',
        dirname(__DIR__, 2) . '/.env',
        dirname(__DIR__, 3) . '/.env',
        dirname(__DIR__, 4) . '/.env',
    ];

    foreach ($candidateEnvPaths as $envPath) {
        if (!@is_file($envPath) || !@is_readable($envPath)) {
            continue;
        }
        $lines = @file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if (!is_array($lines)) {
            continue;
        }
        foreach ($lines as $line) {
            $trimmed = trim($line);
            if ($trimmed === '' || strpos($trimmed, '#') === 0) {
                continue;
            }
            $eqPos = strpos($trimmed, '=');
            if ($eqPos === false) {
                continue;
            }
            $name = trim(substr($trimmed, 0, $eqPos));
            if (strpos($name, 'export ') === 0) {
                $name = trim(substr($name, 7));
            }
            $val = trim(substr($trimmed, $eqPos + 1));
            $len = strlen($val);
            if ($len >= 2) {
                $first = $val[0];
                $last = $val[$len - 1];
                if (($first === '"' && $last === '"') || ($first === "'" && $last === "'")) {
                    $val = substr($val, 1, -1);
                }
            }
            if ($name !== '' && (!isset($vars[$name]) || $vars[$name] === '')) {
                $vars[$name] = $val;
            }
        }
        break;
    }

    // Optional untracked config.local.php override if user placed credentials directly in /api/config.local.php
    $localConfigPaths = [
        __DIR__ . '/config.local.php',
        dirname(__DIR__) . '/config.local.php',
    ];
    foreach ($localConfigPaths as $cfgPath) {
        if (@is_file($cfgPath) && @is_readable($cfgPath)) {
            $loaded = include $cfgPath;
            if (is_array($loaded)) {
                foreach ($loaded as $k => $v) {
                    if ($v !== null && $v !== '' && (!isset($vars[$k]) || $vars[$k] === '')) {
                        $vars[$k] = (string)$v;
                    }
                }
            }
        }
    }

    $cached = $vars;
    return $cached;
}

function getEnvSetting(string $key, string $default = ''): string
{
    $vars = loadEnvVariables();
    return isset($vars[$key]) && $vars[$key] !== '' ? (string)$vars[$key] : $default;
}

function isMysqlConfigured(): bool
{
    $dbName = getEnvSetting('DB_NAME');
    $dbUser = getEnvSetting('DB_USER');
    $dbHost = getEnvSetting('DB_HOST');
    $vars = loadEnvVariables();
    $hasPasswordKey = array_key_exists('DB_PASSWORD', $vars);
    return $dbName !== '' && $dbUser !== '' && ($hasPasswordKey || $dbHost !== '');
}

function getMysqlPort(): int
{
    $portRaw = getEnvSetting('DB_PORT', '3306');
    $port = (int)$portRaw;
    if ($port === 3006 || $port <= 0) {
        return 3306;
    }
    return $port;
}

function getPdo(?string &$errorOut = null): ?PDO
{
    static $pdo = null;
    static $attempted = false;
    static $lastError = null;

    if ($pdo instanceof PDO) {
        return $pdo;
    }
    if ($attempted) {
        $errorOut = $lastError;
        return null;
    }
    $attempted = true;

    if (!isMysqlConfigured()) {
        $lastError = 'MySQL credentials (DB_NAME, DB_USER, DB_PASSWORD, DB_HOST) are not configured in environment or .env.';
        $errorOut = $lastError;
        return null;
    }

    $host = getEnvSetting('DB_HOST', 'localhost');
    $port = getMysqlPort();
    $dbName = getEnvSetting('DB_NAME');
    $user = getEnvSetting('DB_USER');
    $pass = getEnvSetting('DB_PASSWORD', '');

    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $host, $port, $dbName);
    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_STRINGIFY_FETCHES => false,
        PDO::ATTR_TIMEOUT => 5,
    ];

    try {
        $pdo = new PDO($dsn, $user, $pass, $options);
        return $pdo;
    } catch (Throwable $e) {
        // If remote DB host fails from inside Hostinger shared server, retry localhost cleanly once
        if ($host !== 'localhost' && $host !== '127.0.0.1') {
            try {
                $localDsn = sprintf('mysql:host=localhost;port=%d;dbname=%s;charset=utf8mb4', $port, $dbName);
                $pdo = new PDO($localDsn, $user, $pass, $options);
                return $pdo;
            } catch (Throwable $localErr) {
                $lastError = $e->getMessage();
            }
        } else {
            $lastError = $e->getMessage();
        }
        $errorOut = $lastError;
        return null;
    }
}

function uuidV4(): string
{
    $data = random_bytes(16);
    $data[6] = chr((ord($data[6]) & 0x0f) | 0x40);
    $data[8] = chr((ord($data[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
}

function getJwtSecret(): string
{
    $secret = getEnvSetting('JWT_SECRET');
    if ($secret !== '') {
        return $secret;
    }
    // Deterministic server-side key derived from server DB config & path when JWT_SECRET is unset
    $seed = getEnvSetting('DB_NAME') . '|' . getEnvSetting('DB_USER') . '|' . getEnvSetting('DB_PASSWORD') . '|' . __FILE__;
    return hash('sha256', $seed);
}

function base64UrlEncode(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function base64UrlDecode(string $data): string
{
    $pad = strlen($data) % 4;
    if ($pad > 0) {
        $data .= str_repeat('=', 4 - $pad);
    }
    return base64_decode(strtr($data, '-_', '+/')) ?: '';
}

function jwtEncode(array $payload, int $ttlSeconds = 604800): string
{
    $now = time();
    $payload['iat'] = $now;
    $payload['exp'] = $now + $ttlSeconds;

    $headerSeg = base64UrlEncode(json_encode(['typ' => 'JWT', 'alg' => 'HS256']));
    $payloadSeg = base64UrlEncode(json_encode($payload));
    $signingInput = $headerSeg . '.' . $payloadSeg;
    $sig = hash_hmac('sha256', $signingInput, getJwtSecret(), true);
    return $signingInput . '.' . base64UrlEncode($sig);
}

function jwtDecode(string $token): ?array
{
    $parts = explode('.', $token);
    if (count($parts) !== 3) {
        return null;
    }
    [$headerSeg, $payloadSeg, $sigSeg] = $parts;
    $expectedSig = base64UrlEncode(hash_hmac('sha256', $headerSeg . '.' . $payloadSeg, getJwtSecret(), true));
    if (!hash_equals($expectedSig, $sigSeg)) {
        return null;
    }
    $decoded = json_decode(base64UrlDecode($payloadSeg), true);
    if (!is_array($decoded)) {
        return null;
    }
    if (isset($decoded['exp']) && time() > (int)$decoded['exp']) {
        return null;
    }
    return $decoded;
}

function getBearerToken(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if ($header === '' && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                if (strtolower((string)$k) === 'authorization') {
                    $header = (string)$v;
                    break;
                }
            }
        }
    }
    if (preg_match('/^Bearer\s+(.+)$/i', trim($header), $m)) {
        return trim($m[1]);
    }
    return null;
}
