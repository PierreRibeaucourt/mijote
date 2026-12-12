<?php
// Appels à Gemini, la clé restant sur le serveur (config.php) : elle n'apparaît jamais dans l'app.
// - { pages } : lit les photos d'une recette (même écrite à la main) et renvoie la recette structurée ;
// - { calories } : estime le poids et les calories de chaque ingrédient, et le poids du plat cuit.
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

    $last = 'gemini';
    foreach ($models as $model) {
        $t0 = microtime(true);
        $status = 0;
        $res = '';
        $used = null;
        foreach ($thinking as $i => $t) {
            $used = $t;
            $config = ['responseMimeType' => 'application/json', 'responseSchema' => $schema, 'temperature' => 0.2];
            if ($t) $config['thinkingConfig'] = $t;
            [$status, $res] = post_json(
                "https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent",
                ['contents' => [['role' => 'user', 'parts' => $parts]], 'generationConfig' => $config],
                $key,
            );
            if ($status !== 400 || $i === count($thinking) - 1) break;
            error_log("mijote gemini: $model refuse " . json_encode($t) . ' ' . substr($res, 0, 300));
        }
        if ($status !== 200) {
            error_log("mijote gemini: $model $status " . substr($res, 0, 500));
            if ($tune) reply(502, ['error' => 'gemini', 'status' => $status, 'detail' => substr($res, 0, 500)]);
            if ($status === 429) $last = 'quota';
            if ($status === 400 || $status === 403) fail(502, $status === 403 ? 'config' : 'gemini');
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
    fail($last === 'quota' ? 429 : 502, $last);
}

/** @return array{0:int,1:string} */
function post_json(string $url, array $body, string $key): array
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', "x-goog-api-key: $key"],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 120,
    ]);
    $res = curl_exec($ch);
    $status = $res === false ? 0 : (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    if ($res === false) error_log('mijote gemini: ' . curl_error($ch));
    return [$status, $res === false ? '' : $res];
}
