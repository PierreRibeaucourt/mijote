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
];
