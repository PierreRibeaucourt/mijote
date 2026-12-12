<?php
// Crée ou complète les tables : php bin/schema.php
declare(strict_types=1);
require __DIR__ . '/../src/lib.php';

$sql = preg_replace('/^--.*$/m', '', file_get_contents(__DIR__ . '/../schema.sql'));
foreach (array_filter(array_map('trim', explode(';', $sql))) as $statement) db()->exec($statement);
echo "Tables prêtes.\n";
