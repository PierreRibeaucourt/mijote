<?php
// Réglages du serveur Mijote. Copié en config.php à l'installation, hors du dossier public,
// lisible par le seul compte (chmod 600). Ce fichier d'exemple ne contient aucun secret.
return [
    'db' => [
        'host' => 'localhost',
        'name' => '',
        'user' => '',
        'pass' => '',
    ],
    // Clé créée sur https://aistudio.google.com/apikey : la lecture des photos et les calories.
    'gemini_key' => '',
    // Modèles essayés dans l'ordre : Flash Lite d'abord (2 s par page), Flash s'il échoue.
    'gemini_models' => ['gemini-flash-lite-latest', 'gemini-flash-latest'],
    // Dossier des photos de recettes (hors du dossier public).
    'photos_dir' => __DIR__ . '/data/photos',
    // Adresses d'où l'app a le droit d'appeler l'API (l'app est servie par GitHub Pages).
    'origins' => ['https://pierreribeaucourt.github.io'],
    // Ancien serveur : un appareil connecté à Supabase passe ici sans rien retaper. L'adresse et la
    // clé publique du projet (celles que l'app embarque déjà) ; seuls les comptes Supabase créés
    // avant « created_before » sont acceptés.
    'legacy' => ['url' => '', 'key' => '', 'created_before' => ''],
    // Images des recettes : le Worker Cloudflare mijote-images (server/images) et son secret partagé.
    'images' => ['url' => '', 'secret' => ''],
];
