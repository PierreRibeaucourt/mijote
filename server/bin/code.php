<?php
// Codes à usage unique, à donner de vive voix ou par message :
//   php bin/code.php invitation            un code pour créer un compte (valable 7 jours)
//   php bin/code.php mot-de-passe EMAIL    un code pour choisir un nouveau mot de passe (24 heures)
//   php bin/code.php comptes               les comptes existants
//   php bin/code.php supprimer EMAIL       supprime un compte et ses données (compte d'essai)
// Dans l'app : « Créer un compte », puis l'e-mail, le mot de passe voulu et le code.
declare(strict_types=1);
require __DIR__ . '/../src/lib.php';

if (PHP_SAPI !== 'cli') exit;
$what = $argv[1] ?? '';

if ($what === 'invitation') {
    echo new_code('invite', null, '7 DAY'), "\n";
} elseif ($what === 'mot-de-passe') {
    $email = norm_email($argv[2] ?? '');
    if (!one('SELECT id FROM users WHERE email = ?', [$email])) {
        fwrite(STDERR, "Aucun compte avec cet e-mail.\n");
        exit(1);
    }
    echo new_code('reset', $email, '1 DAY'), "\n";
} elseif ($what === 'comptes') {
    foreach (q('SELECT u.email, u.created_at, u.pass_hash IS NULL sans_mdp, COUNT(DISTINCT t.hash) sessions, (SELECT COUNT(*) FROM records r WHERE r.user_id = u.id AND r.deleted = 0) objets
                FROM users u LEFT JOIN tokens t ON t.user_id = u.id GROUP BY u.id ORDER BY u.created_at') as $u) {
        $mdp = $u['sans_mdp'] ? '  (pas encore de mot de passe ici : connexion par la session Supabase)' : '';
        echo "{$u['email']}  créé le {$u['created_at']}  {$u['objets']} objets  {$u['sessions']} appareil(s) connecté(s)$mdp\n";
    }
} elseif ($what === 'supprimer') {
    $email = norm_email($argv[2] ?? '');
    $u = one('SELECT id FROM users WHERE email = ?', [$email]);
    if (!$u) {
        fwrite(STDERR, "Aucun compte avec cet e-mail.\n");
        exit(1);
    }
    q('DELETE FROM users WHERE id = ?', [$u['id']]);
    $dir = rtrim(config()['photos_dir'], '/') . '/' . $u['id'];
    foreach (glob("$dir/*") ?: [] as $f) unlink($f);
    if (is_dir($dir)) rmdir($dir);
    echo "Compte $email supprimé, avec ses données et ses photos.\n";
} else {
    fwrite(STDERR, "Usage : php bin/code.php invitation | mot-de-passe EMAIL | comptes | supprimer EMAIL\n");
    exit(1);
}
