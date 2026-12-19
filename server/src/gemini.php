<?php
// Appels à Gemini, la clé restant sur le serveur (config.php) : elle n'apparaît jamais dans l'app.
// - { pages } : lit les photos d'une recette (même écrite à la main) et renvoie la recette structurée ;
// - { calories } : estime le poids et les calories de chaque ingrédient, et le poids du plat cuit.
// recipe_image() : Gemini décrit le plat fini (ou la couverture d'un carnet), le Worker Cloudflare mijote-images le dessine (gratuit).
declare(strict_types=1);

const MAX_PAGES = 8;
const MAX_BYTES = 12_000_000;

const PROMPT = <<<'TXT'
Ces photos montrent une recette de cuisine, parfois sur plusieurs pages, parfois écrite à la main, parfois découpée dans un livre ou un magazine.
Transcris-la fidèlement, en français. N'invente rien : si un mot ou une quantité est difficile à lire, écris la lecture la plus probable.
- title : le nom de la recette (s'il n'y en a pas, donne-lui un nom court et simple).
- servings : le nombre de personnes, de parts ou de portions s'il est écrit, sinon null.
- prepMinutes, cookMinutes, restMinutes : les durées en minutes si elles sont écrites, sinon null.
- ingredientGroups : un seul groupe sans nom, sauf si la recette sépare les ingrédients en parties (« Pour la pâte », « Pour la garniture »). Un ingrédient par ligne, la quantité et l'unité d'abord : « 200 g de farine », « 3 œufs », « 1 c. à soupe d'huile », « 1 pincée de sel ».
- steps : une étape par action ou paragraphe, sans numéro ni tiret au début, avec les durées et températures écrites en chiffres.
- tips : les notes, astuces et variantes écrites à côté de la recette.
Si les photos ne contiennent aucune recette, mets found à false.
TXT;

const CALORIES_PROMPT = <<<'TXT'
Estime les calories de cette recette de cuisine, d'après les tables nutritionnelles courantes (Ciqual).
- items : un élément par ligne d'ingrédient, dans l'ordre de la liste.
  - name : le nom court de l'ingrédient (« farine », « œufs », « huile d'olive »).
  - grams : le poids réellement mangé, en grammes, pour toute la recette. Convertis les pièces, cuillères, verres, sachets et pots avec des poids moyens (un œuf moyen : 50 g sans coquille). Une mesure de volume dépend de l'ingrédient : un pot de yaourt (125 ml) contient environ 70 g de farine, 110 g de sucre ou 115 g d'huile. Sans quantité écrite (« sel », « huile pour la poêle »), compte une quantité raisonnable pour cette recette. L'eau de cuisson ou l'huile de friture qu'on jette ne compte pas, seulement ce que le plat absorbe.
  - kcal100 : les kilocalories pour 100 g de l'ingrédient, dans l'état où la liste l'indique (cru, sec, cuit, égoutté).
- cookedGrams : le poids du plat fini, prêt à servir, en grammes. Pars de la somme des ingrédients, retire l'eau qui s'évapore à la cuisson (réduction, four, mijotage) et ajoute l'eau absorbée : les pâtes sèches pèsent environ 2,2 fois plus une fois cuites, le riz 2,5 à 3 fois, la semoule 2 fois. Sers-toi des étapes pour en juger.
TXT;

const IMAGE_PROMPT = <<<'TXT'
Décris en anglais, pour un générateur d'images, la photo du plat de cette recette tel qu'il est servi à la fin.
60 à 90 mots, une seule phrase descriptive, sans introduction.
- Le plat d'abord : sa forme, ses couleurs, ses textures, la sauce, la garniture, ce qu'on voit en surface, d'après les ingrédients et les étapes. Un gâteau entier ou une part, une soupe dans un bol, un plat mijoté dans une cocotte ou une assiette creuse : ce qui est le plus naturel pour cette recette.
- Seulement des ingrédients de la recette, et seulement ceux qu'on voit.
- Toujours servi dans quelque chose (assiette, plat, bol, cocotte, sur une assiette ou une planche pour un gâteau), vu d'assez près : il occupe environ la moitié de l'image, centré, avec de la marge autour.
- Le décor ensuite, sobre et un peu flou : cuisine familiale, table en bois ou plan de travail clair, lumière du jour, vue de trois quarts.
- Ni texte, ni personne, ni main.
TXT;

const COVER_PROMPT = <<<'TXT'
Décris en anglais, pour un générateur d'images, la photo de couverture d'un carnet de recettes familial.
60 à 90 mots, une seule phrase descriptive, sans introduction.
- Deux à quatre plats du carnet posés ensemble sur une table en bois, vus de dessus : les plus reconnaissables, chacun dans son plat, son assiette ou son bol.
- Pour chacun, ce qu'on voit : formes, couleurs, textures, d'après son nom.
- Quelques détails sobres qui vont avec le thème du carnet (un linge, des couverts, des branches de sapin pour Noël…), lumière du jour.
- Ni texte, ni personne, ni main.
TXT;

function recipe_schema(): array
{
    return [
        'type' => 'OBJECT',
        'properties' => [
            'found' => ['type' => 'BOOLEAN'],
            'title' => ['type' => 'STRING'],
            'servings' => ['type' => 'INTEGER', 'nullable' => true],
            'prepMinutes' => ['type' => 'INTEGER', 'nullable' => true],
            'cookMinutes' => ['type' => 'INTEGER', 'nullable' => true],
            'restMinutes' => ['type' => 'INTEGER', 'nullable' => true],
            'ingredientGroups' => [
                'type' => 'ARRAY',
                'items' => [
                    'type' => 'OBJECT',
                    'properties' => ['name' => ['type' => 'STRING', 'nullable' => true], 'items' => ['type' => 'ARRAY', 'items' => ['type' => 'STRING']]],
                    'required' => ['items'],
                ],
            ],
            'steps' => ['type' => 'ARRAY', 'items' => ['type' => 'STRING']],
            'tips' => ['type' => 'ARRAY', 'items' => ['type' => 'STRING']],
        ],
        'required' => ['found', 'title', 'ingredientGroups', 'steps', 'tips'],
        'propertyOrdering' => ['found', 'title', 'servings', 'prepMinutes', 'cookMinutes', 'restMinutes', 'ingredientGroups', 'steps', 'tips'],
    ];
}

function calories_schema(): array
{
    return [
        'type' => 'OBJECT',
        'properties' => [
            'items' => [
                'type' => 'ARRAY',
                'items' => [
                    'type' => 'OBJECT',
                    'properties' => ['name' => ['type' => 'STRING'], 'grams' => ['type' => 'NUMBER'], 'kcal100' => ['type' => 'NUMBER']],
                    'required' => ['name', 'grams', 'kcal100'],
                    'propertyOrdering' => ['name', 'grams', 'kcal100'],
                ],
            ],
            'cookedGrams' => ['type' => 'NUMBER'],
        ],
        'required' => ['items', 'cookedGrams'],
        'propertyOrdering' => ['items', 'cookedGrams'],
    ];
}

function short(mixed $v, int $max): string
{
    return is_string($v) ? mb_substr($v, 0, $max) : '';
}

function gemini(array $user): never
{
    $key = config()['gemini_key'] ?? '';
    if ($key === '') fail(503, 'config');
    set_time_limit(150);
    $in = json_decode(file_get_contents('php://input') ?: '', true);
    if (!is_array($in)) fail(400, 'input');

    // Ce qu'on demande : les photos à lire, ou la recette dont on veut les calories.
    $calories = isset($in['calories']) && is_array($in['calories']);
    if ($calories) {
        $c = $in['calories'];
        $ingredients = array_values(array_filter(array_map(fn ($l) => short($l, 300), is_array($c['ingredients'] ?? null) ? $c['ingredients'] : [])));
        $steps = array_values(array_filter(array_map(fn ($l) => short($l, 1500), is_array($c['steps'] ?? null) ? $c['steps'] : [])));
        if (!$ingredients || count($ingredients) > 150 || count($steps) > 80) fail(400, 'input');
        $servings = is_numeric($c['servings'] ?? null) && $c['servings'] > 0 ? (int) round($c['servings']) : null;
        $lines = ['Recette : ' . (short($c['title'] ?? '', 200) ?: 'sans titre'), $servings ? "Pour $servings personnes." : '', '', 'Ingrédients :'];
        foreach ($ingredients as $l) $lines[] = "- $l";
        $lines[] = '';
        $lines[] = 'Étapes :';
        foreach ($steps as $i => $l) $lines[] = ($i + 1) . ". $l";
        $parts = [['text' => CALORIES_PROMPT . "\n\n" . implode("\n", $lines)]];
        $schema = calories_schema();
    } else {
        $pages = is_array($in['pages'] ?? null) ? $in['pages'] : [];
        $valid = array_values(array_filter($pages, fn ($p) => is_array($p)
            && preg_match('#^image/(jpeg|png|webp|heic|heif)$#', (string) ($p['mimeType'] ?? ''))
            && is_string($p['data'] ?? null)));
        $size = array_sum(array_map(fn ($p) => strlen($p['data']), $valid));
        if (!$valid || count($valid) > MAX_PAGES || $size > MAX_BYTES) fail(400, 'input');
        $parts = array_map(fn ($p) => ['inlineData' => ['mimeType' => $p['mimeType'], 'data' => $p['data']]], $valid);
        $parts[] = ['text' => PROMPT];
        $schema = recipe_schema();
    }

    // Lire une page n'a pas besoin d'une longue réflexion : on la réduit pour répondre en quelques secondes.
    // Les calories, si : sans elle, Flash Lite oublie l'eau qu'absorbent les pâtes (mesuré à 260 kcal/100 g
    // pour une carbonara, contre 210 avec), pour 4 s au lieu de 1.
    // Les réglages diffèrent selon la génération du modèle ; s'il en refuse un, on essaie le suivant.
    $thinking = $calories
        ? [['thinkingLevel' => 'high'], ['thinkingBudget' => 4096], null]
        : [['thinkingLevel' => 'low'], ['thinkingBudget' => 512], null];
    $models = config()['gemini_models'] ?? ['gemini-flash-lite-latest', 'gemini-flash-latest'];
    // « tune » sert à comparer les réglages (modèles Flash seulement) ; l'app ne l'envoie jamais.
    $tune = is_array($in['tune'] ?? null) ? $in['tune'] : null;
    if ($tune) {
        if (preg_match('/^gemini-[\w.-]*flash[\w.-]*$/', (string) ($tune['model'] ?? ''))) $models = [$tune['model']];
        if (in_array($tune['thinking'] ?? null, ['minimal', 'low', 'medium', 'high'], true)) $thinking = [['thinkingLevel' => $tune['thinking']]];
        elseif (is_numeric($tune['budget'] ?? null)) $thinking = [['thinkingBudget' => max(0, min(8192, (int) $tune['budget']))]];
        elseif (($tune['thinking'] ?? null) === 'default') $thinking = [null];
    }

    // L'app abandonne au bout de 2 minutes : le serveur répond avant, quoi qu'il arrive. Le modèle de secours
    // garde au moins 40 s, car il est lent (une trentaine de secondes pour des calories).
    $until = microtime(true) + 100;
    $last = 'gemini';
    foreach ($models as $n => $model) {
        $deadline = $n < count($models) - 1 ? $until - 40 : $until;
        if ($deadline - microtime(true) < 5) continue;
        $t0 = microtime(true);
        $status = 0;
        $res = '';
        $used = null;
        foreach ($thinking as $i => $t) {
            $used = $t;
            $config = ['responseMimeType' => 'application/json', 'responseSchema' => $schema, 'temperature' => 0.2];
            if ($t) $config['thinkingConfig'] = $t;
            [$status, $res] = ask_gemini($model, ['contents' => [['role' => 'user', 'parts' => $parts]], 'generationConfig' => $config], $key, $deadline);
            if ($status !== 400 || $i === count($thinking) - 1) break;
            error_log("mijote gemini: $model refuse " . json_encode($t) . ' ' . substr($res, 0, 300));
        }
        if ($status !== 200) {
            error_log("mijote gemini: $model $status " . substr($res, 0, 500));
            if ($tune) reply(502, ['error' => 'gemini', 'status' => $status, 'detail' => substr($res, 0, 500)]);
            if ($status === 400 || $status === 403) fail(502, $status === 403 ? 'config' : 'gemini');
            // Débordé ou muet : ça reviendra dans quelques minutes. Le quota, lui, revient le lendemain.
            $last = match ($status) { 429 => 'quota', 503, 0 => 'busy', default => 'gemini' };
            continue;
        }
        $data = json_decode($res, true);
        $text = implode('', array_map(fn ($p) => $p['text'] ?? '', $data['candidates'][0]['content']['parts'] ?? []));
        $result = json_decode($text, true);
        $meta = ['model' => $data['modelVersion'] ?? $model, 'thinking' => $used, 'ms' => (int) ((microtime(true) - $t0) * 1000), 'usage' => $data['usageMetadata'] ?? null];
        if ($calories && is_array($result['items'] ?? null) && $result['items']) reply(200, ['calories' => $result] + $meta);
        if (!$calories && is_array($result)) {
            if (empty($result['found'])) fail(422, 'empty');
            reply(200, ['recipe' => $result] + $meta);
        }
        error_log("mijote gemini: $model réponse illisible " . substr($res, 0, 500));
        $last = 'gemini';
    }
    fail(['quota' => 429, 'busy' => 503][$last] ?? 502, $last);
}

/** Dessine le plat d'une recette. Répond l'image (JPEG), ou une erreur : config, quota, image. */
function recipe_image(array $user): never
{
    $img = config()['images'] ?? null;
    if (!is_array($img) || empty($img['url']) || empty($img['secret'])) fail(503, 'config');
    set_time_limit(90);
    $in = json_decode(file_get_contents('php://input') ?: '', true);
    if (!is_array($in)) fail(400, 'input');
    $title = trim(short($in['title'] ?? '', 200));
    // Une couverture de carnet : son nom et les titres de ses recettes.
    $cover = ($in['kind'] ?? '') === 'carnet';
    $recipes = array_slice(array_values(array_filter(array_map(fn ($l) => trim(short($l, 200)), is_array($in['recipes'] ?? null) ? $in['recipes'] : []))), 0, 12);
    $ingredients = array_slice(array_values(array_filter(array_map(fn ($l) => short($l, 300), is_array($in['ingredients'] ?? null) ? $in['ingredients'] : []))), 0, 80);
    $steps = array_slice(array_values(array_filter(array_map(fn ($l) => short($l, 800), is_array($in['steps'] ?? null) ? $in['steps'] : []))), 0, 40);
    if ($title === '' && !($cover ? $recipes : $ingredients)) fail(400, 'input');

    // 1. La description, par Gemini (gratuit pour le texte). S'il ne répond pas, le titre seul suffit.
    $prompt = '';
    $key = config()['gemini_key'] ?? '';
    if ($key !== '') {
        if ($cover) {
            $lines = ['Carnet : ' . ($title ?: 'sans nom'), '', 'Recettes :'];
            foreach ($recipes as $l) $lines[] = "- $l";
        } else {
            $lines = ['Recette : ' . ($title ?: 'sans titre'), '', 'Ingrédients :'];
            foreach ($ingredients as $l) $lines[] = "- $l";
            $lines[] = '';
            $lines[] = 'Étapes :';
            foreach ($steps as $i => $l) $lines[] = ($i + 1) . ". $l";
        }
        $schema = ['type' => 'OBJECT', 'properties' => ['prompt' => ['type' => 'STRING']], 'required' => ['prompt']];
        $models = config()['gemini_models'] ?? ['gemini-flash-lite-latest', 'gemini-flash-latest'];
        $until = microtime(true) + 20;
        foreach ([['thinkingLevel' => 'low'], ['thinkingBudget' => 512], null] as $t) {
            $config = ['responseMimeType' => 'application/json', 'responseSchema' => $schema, 'temperature' => 0.7];
            if ($t) $config['thinkingConfig'] = $t;
            [$status, $res] = ask_gemini(
                $models[0],
                ['contents' => [['role' => 'user', 'parts' => [['text' => ($cover ? COVER_PROMPT : IMAGE_PROMPT) . "\n\n" . implode("\n", $lines)]]]], 'generationConfig' => $config],
                $key,
                $until,
            );
            if ($status !== 400) break;
        }
        if ($status === 200) {
            $data = json_decode($res, true);
            $text = implode('', array_map(fn ($p) => $p['text'] ?? '', $data['candidates'][0]['content']['parts'] ?? []));
            $prompt = trim((string) (json_decode($text, true)['prompt'] ?? ''));
        } else {
            error_log("mijote image: description $status " . substr($res, 0, 300));
        }
    }
    if ($prompt === '' && $cover) {
        $dishes = $recipes ? ' (' . implode(', ', array_slice($recipes, 0, 4)) . ')' : '';
        $prompt = "A few home-cooked French dishes from a family recipe notebook called \"$title\"$dishes, together on a wooden table, seen from above";
    } elseif ($prompt === '') {
        $prompt = "A home-cooked dish of \"$title\" (French recipe), served on a wooden kitchen table, three-quarter view, centered with space around";
    }
    $prompt .= $cover
        ? '. Seen from above, realistic home-cooked food photography, natural daylight, appetizing, no text, no people, no hands.'
        : '. Realistic home-cooked food photography, natural daylight, appetizing, no text, no people.';

    // 2. L'image, par le Worker.
    $ch = curl_init($img['url']);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode(['prompt' => $prompt], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . $img['secret']],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 60,
    ]);
    $bytes = curl_exec($ch);
    $status = $bytes === false ? 0 : (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    if ($status !== 200 || !is_string($bytes) || image_type($bytes) === null) {
        error_log("mijote image: worker $status " . (is_string($bytes) ? substr($bytes, 0, 200) : curl_error($ch)));
        fail($status === 429 ? 429 : 502, $status === 429 ? 'quota' : 'image');
    }
    header('Content-Type: ' . image_type($bytes));
    header('Content-Length: ' . strlen($bytes));
    echo $bytes;
    exit;
}

/**
 * Un appel à un modèle Gemini. Quand il est débordé (503), il répond souvent au deuxième essai, une ou deux
 * secondes plus tard : on réessaie deux fois avant de l'abandonner, sans dépasser l'heure limite.
 * @return array{0:int,1:string}
 */
function ask_gemini(string $model, array $body, string $key, float $until): array
{
    for ($try = 0; ; $try++) {
        [$status, $res] = post_json(
            "https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent",
            $body,
            $key,
            (int) max(5, $until - microtime(true)),
        );
        if ($status !== 503 || $try === 2 || $until - microtime(true) < 10) return [$status, $res];
        error_log("mijote gemini: $model débordé, nouvel essai");
        sleep($try + 1);
    }
}

/** @return array{0:int,1:string} */
function post_json(string $url, array $body, string $key, int $timeout = 120): array
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', "x-goog-api-key: $key"],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => $timeout,
    ]);
    $res = curl_exec($ch);
    $status = $res === false ? 0 : (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    if ($res === false) error_log('mijote gemini: ' . curl_error($ch));
    return [$status, $res === false ? '' : $res];
}
