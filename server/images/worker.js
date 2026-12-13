// Reçoit { prompt, seed } du serveur de Mijote et renvoie l'image (JPEG).
const MODEL = '@cf/black-forest-labs/flux-1-schnell'

async function same(a, b) {
  const enc = new TextEncoder()
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))))
  return crypto.subtle.timingSafeEqual(x, y)
}

export default {
  async fetch(request, env) {
    if (request.method !== 'POST') return new Response(null, { status: 405 })
    const auth = request.headers.get('Authorization') ?? ''
    if (!env.SECRET || !(await same(auth, `Bearer ${env.SECRET}`))) return new Response(null, { status: 401 })
    const input = await request.json().catch(() => null)
    const prompt = typeof input?.prompt === 'string' ? input.prompt.slice(0, 2000) : ''
    if (!prompt) return Response.json({ error: 'input' }, { status: 400 })
    const seed = Number.isInteger(input.seed) ? input.seed : undefined
    try {
      const out = await env.AI.run(MODEL, { prompt, steps: 4, ...(seed !== undefined ? { seed } : {}) })
      const bytes = Uint8Array.from(atob(out.image), (c) => c.charCodeAt(0))
      return new Response(bytes, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' } })
    } catch (e) {
      const text = String(e?.message ?? e)
      // Quota gratuit du jour épuisé (« 4006 ») ou trop de demandes à la fois.
      const quota = /4006|neuron|quota|limit|429/i.test(text)
      console.log('mijote-images', text)
      return Response.json({ error: quota ? 'quota' : 'ai' }, { status: quota ? 429 : 502 })
    }
  },
}
