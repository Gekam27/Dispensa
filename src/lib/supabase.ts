import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

/** null = Supabase non configurato: l'app usa i dati di prova in memoria (src/data/demo.ts). */
export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }) : null

export const isDemo = supabase === null

/** Indirizzo del progetto e chiave publishable (pubblici per natura): servono anche al Comando Rapido dei pagamenti. */
export const supabaseConfig = { url: url ?? '', key: key ?? '' }
