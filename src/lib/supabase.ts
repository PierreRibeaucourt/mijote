import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/**
 * Sur mobile, une requête peut rester sans réponse plusieurs minutes (réseau qui décroche,
 * passage du wifi à la 4G) : elle bloquerait toute la synchro. On l'abandonne au bout d'un
 * délai, et la synchro réessaie aussitôt. Les photos ont droit à plus de temps.
 */
const fetchWithTimeout: typeof fetch = (input, init) => {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  // Lire une recette en photo peut prendre une bonne minute.
  const slow = href.includes('/functions/v1/') ? 120_000 : href.includes('/storage/v1/') ? 60_000 : 15_000
  const timeout = AbortSignal.timeout(slow)
  const own = init?.signal
  const signal = !own ? timeout : 'any' in AbortSignal ? AbortSignal.any([own, timeout]) : own
  return fetch(input, { ...init, signal })
}

/** Clé où Supabase garde la session sur l'appareil (sa valeur par défaut). */
export const AUTH_STORAGE_KEY = url ? `sb-${new URL(url).hostname.split('.')[0]}-auth-token` : ''

/** null tant que le projet Supabase n'est pas configuré : l'app marche alors en local. */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
        global: { fetch: fetchWithTimeout },
      })
    : null
