// Les appels de Mijote à Gemini :
// - { pages } : lit les photos d'une recette (même écrite à la main) et renvoie la recette structurée ;
// - { calories } : estime le poids et les calories de chaque ingrédient, et le poids du plat cuit.
// La clé Gemini reste ici, dans les secrets Supabase : elle n'apparaît jamais dans l'app.
//
// Secrets à définir dans Supabase (Edge Functions > Secrets) :
//   GEMINI_API_KEY  clé créée sur https://aistudio.google.com/apikey
//   GEMINI_MODEL    facultatif : modèles à essayer dans l'ordre, séparés par des virgules

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

// Les alias « latest » suivent les nouvelles versions : pas de nom de modèle qui vieillit.
// Flash Lite d'abord : mesuré à 2 s par page, même sur une écriture difficile, contre 20 à 60 s
// pour Flash, souvent surchargé. Si le premier échoue (quota, surcharge), on passe au suivant.
const MODELS = (Deno.env.get('GEMINI_MODEL') ?? 'gemini-flash-lite-latest,gemini-flash-latest')
  .split(',')
  .map((m) => m.trim())
  .filter(Boolean)

const MAX_PAGES = 8
const MAX_BYTES = 12_000_000

const PROMPT = `Ces photos montrent une recette de cuisine, parfois sur plusieurs pages, parfois écrite à la main, parfois découpée dans un livre ou un magazine.
Transcris-la fidèlement, en français. N'invente rien : si un mot ou une quantité est difficile à lire, écris la lecture la plus probable.
- title : le nom de la recette (s'il n'y en a pas, donne-lui un nom court et simple).
- servings : le nombre de personnes, de parts ou de portions s'il est écrit, sinon null.
- prepMinutes, cookMinutes, restMinutes : les durées en minutes si elles sont écrites, sinon null.
- ingredientGroups : un seul groupe sans nom, sauf si la recette sépare les ingrédients en parties (« Pour la pâte », « Pour la garniture »). Un ingrédient par ligne, la quantité et l'unité d'abord : « 200 g de farine », « 3 œufs », « 1 c. à soupe d'huile », « 1 pincée de sel ».
- steps : une étape par action ou paragraphe, sans numéro ni tiret au début, avec les durées et températures écrites en chiffres.
- tips : les notes, astuces et variantes écrites à côté de la recette.
Si les photos ne contiennent aucune recette, mets found à false.`

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    found: { type: 'BOOLEAN' },
    title: { type: 'STRING' },
    servings: { type: 'INTEGER', nullable: true },
    prepMinutes: { type: 'INTEGER', nullable: true },
    cookMinutes: { type: 'INTEGER', nullable: true },
    restMinutes: { type: 'INTEGER', nullable: true },
    ingredientGroups: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { name: { type: 'STRING', nullable: true }, items: { type: 'ARRAY', items: { type: 'STRING' } } },
        required: ['items'],
      },
    },
    steps: { type: 'ARRAY', items: { type: 'STRING' } },
    tips: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['found', 'title', 'ingredientGroups', 'steps', 'tips'],
  propertyOrdering: ['found', 'title', 'servings', 'prepMinutes', 'cookMinutes', 'restMinutes', 'ingredientGroups', 'steps', 'tips'],
}

const CALORIES_PROMPT = `Estime les calories de cette recette de cuisine, d'après les tables nutritionnelles courantes (Ciqual).
- items : un élément par ligne d'ingrédient, dans l'ordre de la liste.
  - name : le nom court de l'ingrédient (« farine », « œufs », « huile d'olive »).
  - grams : le poids réellement mangé, en grammes, pour toute la recette. Convertis les pièces, cuillères, verres, sachets et pots avec des poids moyens (un œuf moyen : 50 g sans coquille). Une mesure de volume dépend de l'ingrédient : un pot de yaourt (125 ml) contient environ 70 g de farine, 110 g de sucre ou 115 g d'huile. Sans quantité écrite (« sel », « huile pour la poêle »), compte une quantité raisonnable pour cette recette. L'eau de cuisson ou l'huile de friture qu'on jette ne compte pas, seulement ce que le plat absorbe.
  - kcal100 : les kilocalories pour 100 g de l'ingrédient, dans l'état où la liste l'indique (cru, sec, cuit, égoutté).
- cookedGrams : le poids du plat fini, prêt à servir, en grammes. Pars de la somme des ingrédients, retire l'eau qui s'évapore à la cuisson (réduction, four, mijotage) et ajoute l'eau absorbée : les pâtes sèches pèsent environ 2,2 fois plus une fois cuites, le riz 2,5 à 3 fois, la semoule 2 fois. Sers-toi des étapes pour en juger.`

const CALORIES_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { name: { type: 'STRING' }, grams: { type: 'NUMBER' }, kcal100: { type: 'NUMBER' } },
        required: ['name', 'grams', 'kcal100'],
        propertyOrdering: ['name', 'grams', 'kcal100'],
      },
    },
    cookedGrams: { type: 'NUMBER' },
  },
  required: ['items', 'cookedGrams'],
  propertyOrdering: ['items', 'cookedGrams'],
}

interface CaloriesInput {
  title?: string
  servings?: number
  ingredients?: string[]
  steps?: string[]
}

const short = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

interface Page {
  mimeType: string
  data: string
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { error: 'method' })

  // Seul un compte connecté à Mijote peut s'en servir.
  const auth = req.headers.get('Authorization') ?? ''
  const apikey = req.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const who = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, { headers: { Authorization: auth, apikey } })
  if (!who.ok) return reply(401, { error: 'auth' })

  const key = Deno.env.get('GEMINI_API_KEY')
  if (!key) return reply(503, { error: 'config' })

  let input: { pages?: Page[]; calories?: CaloriesInput; tune?: { model?: string; thinking?: string; budget?: number } }
  try {
    input = await req.json()
  } catch {
    return reply(400, { error: 'input' })
  }

  // Ce qu'on demande à Gemini : les photos à lire, ou la recette dont on veut les calories.
  let parts: object[]
  let schema: object
  if (input.calories) {
    const c = input.calories
    const ingredients = (Array.isArray(c.ingredients) ? c.ingredients : []).map((l) => short(l, 300)).filter(Boolean)
    const steps = (Array.isArray(c.steps) ? c.steps : []).map((l) => short(l, 1500)).filter(Boolean)
    if (!ingredients.length || ingredients.length > 150 || steps.length > 80) return reply(400, { error: 'input' })
    const servings = typeof c.servings === 'number' && c.servings > 0 ? Math.round(c.servings) : null
    const recipe = [
      `Recette : ${short(c.title, 200) || 'sans titre'}`,
      servings ? `Pour ${servings} personnes.` : '',
      '',
      'Ingrédients :',
      ...ingredients.map((l) => `- ${l}`),
      '',
      'Étapes :',
      ...steps.map((l, i) => `${i + 1}. ${l}`),
    ].join('\n')
    parts = [{ text: `${CALORIES_PROMPT}\n\n${recipe}` }]
    schema = CALORIES_SCHEMA
  } else {
    const pages = input.pages ?? []
    const valid = pages.filter((p) => /^image\/(jpeg|png|webp|heic|heif)$/.test(p?.mimeType) && typeof p.data === 'string')
    const size = valid.reduce((n, p) => n + p.data.length, 0)
    if (!valid.length || valid.length > MAX_PAGES || size > MAX_BYTES) return reply(400, { error: 'input' })
    parts = [...valid.map((p) => ({ inlineData: { mimeType: p.mimeType, data: p.data } })), { text: PROMPT }]
    schema = SCHEMA
  }

  // Lire une page n'a pas besoin d'une longue réflexion : on la réduit pour répondre en quelques secondes.
  // Les calories, si : sans elle, Flash Lite oublie l'eau qu'absorbent les pâtes (mesuré à 260 kcal/100 g
  // pour une carbonara, contre 210 avec), pour 4 s au lieu de 1.
  // Les réglages diffèrent selon la génération du modèle ; s'il en refuse un, on essaie le suivant.
  let THINKING: (object | undefined)[] = input.calories
    ? [{ thinkingLevel: 'high' }, { thinkingBudget: 4096 }, undefined]
    : [{ thinkingLevel: 'low' }, { thinkingBudget: 512 }, undefined]
  let models = MODELS
  // « tune » sert à comparer les réglages (modèles Flash seulement) ; l'app ne l'envoie jamais.
  const tune = input.tune
  if (tune) {
    if (tune.model && /^gemini-[\w.-]*flash[\w.-]*$/.test(tune.model)) models = [tune.model]
    if (tune.thinking && ['minimal', 'low', 'medium', 'high'].includes(tune.thinking)) THINKING = [{ thinkingLevel: tune.thinking }]
    else if (typeof tune.budget === 'number') THINKING = [{ thinkingBudget: Math.max(0, Math.min(8192, tune.budget)) }]
    else if (tune.thinking === 'default') THINKING = [undefined]
  }
  const request = (thinkingConfig?: object) => JSON.stringify({
    contents: [{ role: 'user', parts }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.2, thinkingConfig },
  })

  let last = 'gemini'
  for (const model of models) {
    let res: Response | undefined
    let used: object | undefined
    const t0 = Date.now()
    for (const thinking of THINKING) {
      used = thinking
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: request(thinking),
      })
      if (res.status !== 400 || thinking === THINKING[THINKING.length - 1]) break
      console.error(model, 'refuse', JSON.stringify(thinking), (await res.text()).slice(0, 300))
    }
    if (!res) continue
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 500)
      console.error(model, res.status, detail)
      if (tune) return reply(502, { error: 'gemini', status: res.status, detail })
      if (res.status === 429) last = 'quota'
      if (res.status === 400 || res.status === 403) return reply(502, { error: res.status === 403 ? 'config' : 'gemini' })
      continue
    }
    const data = await res.json()
    const text: string | undefined = data?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text ?? '')
      .join('')
    try {
      const result = JSON.parse(text ?? '')
      const meta = { model: data.modelVersion ?? model, thinking: used ?? null, ms: Date.now() - t0, usage: data.usageMetadata }
      if (input.calories) {
        if (!Array.isArray(result.items) || !result.items.length) throw new Error('vide')
        return reply(200, { calories: result, ...meta })
      }
      const recipe = result
      if (!recipe.found) return reply(422, { error: 'empty' })
      return reply(200, {
        recipe,
        model: data.modelVersion ?? model,
        thinking: used ?? null,
        ms: Date.now() - t0,
        usage: data.usageMetadata,
      })
    } catch {
      console.error(model, 'réponse illisible', JSON.stringify(data).slice(0, 500))
      last = 'gemini'
    }
  }
  return reply(last === 'quota' ? 429 : 502, { error: last })
})
