import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

/** Un solo utente: email e password create a mano su Supabase (iscrizioni disattivate). */
export function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await supabase!.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) setError('Email o password non corrette.')
  }

  return (
    <main className="page login">
      <img src="./pwa-192.png" alt="" width={72} height={72} className="logo" />
      <h1>Dispensa</h1>
      <form onSubmit={submit} className="stack">
        <label className="field">Email<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field">Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Accesso…' : 'Entra'}</button>
      </form>
    </main>
  )
}
