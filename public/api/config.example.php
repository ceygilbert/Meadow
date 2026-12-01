<?php
/**
 * Optional local MySQL credentials file for shared hosting uploads where .env
 * or Hostinger Environment Variables are not available.
 *
 * Copy this file to `config.local.php` on the server (never commit secrets to Git).
 */
return [
    'DB_HOST' => 'localhost',
    'DB_PORT' => '3306',
    'DB_NAME' => 'your_database_name',
    'DB_USER' => 'your_database_user',
    'DB_PASSWORD' => 'your_database_password',
    // Optional: set a custom JWT signing secret
    'JWT_SECRET' => '',
];
