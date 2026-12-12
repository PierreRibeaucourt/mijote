<?php
// Outils communs à l'API et aux commandes (bin/) : réglages, base, codes.
declare(strict_types=1);

const SERVER_ROOT = __DIR__ . '/..';

function config(): array
{
    static $config;
    return $config ??= require SERVER_ROOT . '/config.php';
}

function db(): PDO
{
    static $pdo;
    if (!$pdo) {
        $c = config()['db'];
        $pdo = new PDO("mysql:host={$c['host']};dbname={$c['name']};charset=utf8mb4", $c['user'], $c['pass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        $pdo->exec("SET time_zone = '+00:00'");
    }
    return $pdo;
}

/** Exécute une requête préparée. */
function q(string $sql, array $args = []): PDOStatement
{
    $st = db()->prepare($sql);
    $st->execute($args);
    return $st;
}

function one(string $sql, array $args = []): ?array
{
    $row = q($sql, $args)->fetch();
    return $row === false ? null : $row;
}

function uuid(): string
{
    $b = random_bytes(16);
    $b[6] = chr(ord($b[6]) & 0x0f | 0x40);
    $b[8] = chr(ord($b[8]) & 0x3f | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
}

function norm_email(string $email): string
{
    return mb_strtolower(trim($email));
}

// --- Codes d'invitation et de remise du mot de passe ------------------------

/** Sans 0/O ni 1/I : un code se recopie sans hésiter. 16 signes, 80 bits de hasard. */
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function code_hash(string $code): string
{
    return hash('sha256', preg_replace('/[^A-Z0-9]/', '', strtoupper($code)), true);
}

/** Crée un code et le renvoie lisible (XXXX-XXXX-XXXX-XXXX). Seule son empreinte est gardée. */
function new_code(string $kind, ?string $email, string $validity): string
{
    $raw = '';
    for ($i = 0; $i < 16; $i++) $raw .= CODE_ALPHABET[random_int(0, 31)];
    q(
        "INSERT INTO codes (hash, kind, email, expires_at) VALUES (?, ?, ?, UTC_TIMESTAMP() + INTERVAL $validity)",
        [code_hash($raw), $kind, $email],
    );
    return implode('-', str_split($raw, 4));
}
