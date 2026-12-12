// Lit les photos d'une recette (même écrite à la main) avec Gemini et renvoie la recette structurée.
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

  let input: { pages?: Page[]; tune?: { model?: string; thinking?: string; budget?: number } }
  try {
    input = await req.json()
  } catch {
    return reply(400, { error: 'input' })
  }
  const pages = input.pages ?? []
  const valid = pages.filter((p) => /^image\/(jpeg|png|webp|heic|heif)$/.test(p?.mimeType) && typeof p.data === 'string')
  const size = valid.reduce((n, p) => n + p.data.length, 0)
  if (!valid.length || valid.length > MAX_PAGES || size > MAX_BYTES) return reply(400, { error: 'input' })

  // Lire une page n'a pas besoin d'une longue réflexion : on la réduit pour répondre en quelques secondes.
  // Les réglages diffèrent selon la génération du modèle ; s'il en refuse un, on essaie le suivant.
  let THINKING: (object | undefined)[] = [{ thinkingLevel: 'low' }, { thinkingBudget: 512 }, undefined]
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
    contents: [
      {
        role: 'user',
        parts: [...valid.map((p) => ({ inlineData: { mimeType: p.mimeType, data: p.data } })), { text: PROMPT }],
      },
    ],
    generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.2, thinkingConfig },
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
      const recipe = JSON.parse(text ?? '')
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
