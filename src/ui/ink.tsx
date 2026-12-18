import type { ReactNode } from 'react'
import { EMOJI } from './inkMap'

/**
 * Disegni a inchiostro dello stile "Washi di primavera": icone a tratto sottile e illustrazioni.
 * Al posto delle emoji. Usano currentColor (l'inchiostro) e le variabili sakura/foglia/pomodoro.
 */

const P = (d: string) => <path d={d} />

/** Icone 24×24, tratto 1.3. */
const ICONS: Record<string, ReactNode> = {
  receipt: <>{P('M6.5 3.5h11v17l-1.8-1.3-1.9 1.3-1.8-1.3-1.8 1.3-1.9-1.3-1.8 1.3z')}{P('M9.5 8h5M9.5 11.5h5M9.5 15h3')}</>,
  receipts: <>{P('M8 4h11v16l-1.8-1.2-1.8 1.2-1.9-1.2-1.8 1.2-1.9-1.2L8 20z')}{P('M5 7v15l1.8-1.2')}{P('M11 8.5h5M11 12h3.5')}</>,
  camera: <>{P('M4 8.5A2 2 0 0 1 6 6.5h1.8L9.2 4.5h5.6L16.2 6.5H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z')}<circle cx="12" cy="12.6" r="3.4" /></>,
  file: <>{P('M7 3.5h7l4 4v13H7z')}{P('M14 3.5v4h4M9.5 12h6M9.5 15.5h6')}</>,
  clipboard: <>{P('M8 5H6.5v15.5h11V5H16')}{P('M9 3.5h6v3H9z')}{P('M9 11h6M9 14.5h4')}</>,
  folder: <>{P('M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2h8A1.5 1.5 0 0 1 20.5 9v9A1.5 1.5 0 0 1 19 19.5H5A1.5 1.5 0 0 1 3.5 18z')}</>,
  close: <>{P('M6.5 6.5l11 11M17.5 6.5l-11 11')}</>,
  check: <>{P('M5 12.5l4.5 4.5L19 7.5')}</>,
  basket: <>{P('M3.5 9.5h17l-2 9.2a1.6 1.6 0 0 1-1.6 1.3H7.1a1.6 1.6 0 0 1-1.6-1.3z')}{P('M8.5 9.5l3.5-5.5 3.5 5.5M9.5 13v3.5M14.5 13v3.5')}</>,
  ghost: <>{P('M3.5 9.5h17l-2 9.2a1.6 1.6 0 0 1-1.6 1.3H7.1a1.6 1.6 0 0 1-1.6-1.3z')}{P('M8.5 9.5l3.5-5.5 3.5 5.5')}</>,
  bowl: <>{P('M3.5 11h17a8.5 8.5 0 0 1-17 0z')}{P('M7 8c1-1 2-1 3 0s2 1 3 0 2-1 3 0M15 4l4 5.5M18 3.5l2.5 6')}</>,
  spoon: <>{P('M12 3.5c2.2 0 3.5 2 3.5 4.3S14 12 12 12s-3.5-1.9-3.5-4.2S9.8 3.5 12 3.5zM12 12v8.5')}</>,
  search: <><circle cx="11" cy="11" r="6" />{P('M15.5 15.5l4.5 4.5')}</>,
  clock: <><circle cx="12" cy="12" r="8" />{P('M12 7.5V12l3 2')}</>,
  target: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r="0.8" fill="currentColor" /></>,
  repeat: <>{P('M5 10a6 6 0 0 1 10.5-4l2 2M19 14a6 6 0 0 1-10.5 4l-2-2')}{P('M17.5 4.5V8h-3.5M6.5 19.5V16H10')}</>,
  tag: <>{P('M4 12.5 11.5 5h7v7L11 19.5z')}<circle cx="15.5" cy="8.5" r="1.2" /></>,
  chart: <>{P('M4 20h16M7 17v-5M12 17V6M17 17v-8')}</>,
  card: <><rect x="3.5" y="6" width="17" height="12.5" rx="1.5" />{P('M3.5 10h17M15 15h2.5')}</>,
  people: <><circle cx="9" cy="9" r="3" />{P('M3.5 19a5.5 5.5 0 0 1 11 0')}<circle cx="16.5" cy="9.5" r="2.4" />{P('M15 14.3a4.5 4.5 0 0 1 5.5 4.7')}</>,
  crystal: <><circle cx="12" cy="10.5" r="6" />{P('M7.5 20h9M9 16.5l-1.5 3.5M15 16.5l1.5 3.5M9.5 8.5a3 3 0 0 1 2.5-1.5')}</>,
  flag: <>{P('M6 20.5V4M6 4.5h11l-2.5 4 2.5 4H6')}</>,
  cart: <>{P('M3.5 9.5h17l-2 9.2a1.6 1.6 0 0 1-1.6 1.3H7.1a1.6 1.6 0 0 1-1.6-1.3z')}{P('M8.5 9.5l3.5-5.5 3.5 5.5')}</>,
  warn: <>{P('M12 4 21 19.5H3z')}{P('M12 10v4.5M12 17v.3')}</>,
  coins: <><ellipse cx="10" cy="8" rx="5.5" ry="2.5" />{P('M4.5 8v4c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5V8')}{P('M9 16.5c.8.3 1.9.5 3 .5 3 0 5.5-1.1 5.5-2.5v-4M15.8 9.8c1.5.4 2.7 1.1 2.7 2')}</>,
  // categorie
  house: <>{P('M4 11 12 4.5l8 6.5M6 9.5V19.5h12V9.5')}{P('M10 19.5v-5h4v5')}</>,
  bulb: <>{P('M9 16.5h6M9.5 19.5h5M12 3.5a5.5 5.5 0 0 0-3.3 9.9c.5.4.8 1 .8 1.6v1.5h5V15c0-.6.3-1.2.8-1.6A5.5 5.5 0 0 0 12 3.5z')}</>,
  train: <><rect x="6" y="3.5" width="12" height="13" rx="2.5" />{P('M6 10.5h12M9 20.5l1.5-4M15 20.5l-1.5-4')}<circle cx="9" cy="13.5" r="0.6" fill="currentColor" /><circle cx="15" cy="13.5" r="0.6" fill="currentColor" /></>,
  cup: <>{P('M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z')}{P('M16 10.5h1.5a2 2 0 0 1 0 4H16M8 6c0-1 1-1 1-2M11.5 6c0-1 1-1 1-2')}</>,
  bag: <>{P('M5.5 8h13l-1 12.5h-11z')}{P('M9 10V6.5a3 3 0 0 1 6 0V10')}</>,
  ticket: <>{P('M3.5 8V6.5h17V8a2.5 2.5 0 0 0 0 5v4.5h-17V13a2.5 2.5 0 0 0 0-5z')}{P('M14 6.5v11')}</>,
  heart: <>{P('M12 19.5S4 14.8 4 9.3A3.8 3.8 0 0 1 12 7a3.8 3.8 0 0 1 8 2.3c0 5.5-8 10.2-8 10.2z')}</>,
  bottle: <>{P('M10 3.5h4v3c1.8.8 3 2.3 3 4.3v8.7a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-8.7c0-2 1.2-3.5 3-4.3z')}{P('M7 13h10')}</>,
  book: <>{P('M12 6.5c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13')}</>,
  plane: <>{P('M3.5 13.5 10 12l4-7.5h2l-1.5 7 5-.5 1-2h1.5l-.5 3.5.5 3.5H20l-1-2-5-.5 1.5 7h-2L9.5 13.5z')}</>,
  gift: <><rect x="4" y="9" width="16" height="11" rx="1" />{P('M3.5 9h17M12 9v11M12 9c-1.5-3.5-5.5-4-5.5-1.5S10 9 12 9zM12 9c1.5-3.5 5.5-4 5.5-1.5S14 9 12 9z')}</>,
  box: <>{P('M4 8 12 4l8 4v8.5l-8 4-8-4z')}{P('M4 8l8 4 8-4M12 12v8.5')}</>,
  briefcase: <><rect x="3.5" y="7.5" width="17" height="11.5" rx="1.5" />{P('M9 7.5V5.5h6v2M3.5 12.5h17')}</>,
  cap: <>{P('M2.5 9.5 12 5l9.5 4.5L12 14z')}{P('M6.5 11.5v4c3 2 8 2 11 0v-4M21.5 9.5v5')}</>,
  homeheart: <>{P('M4 11 12 4.5l8 6.5M6 9.5V19.5h12V9.5')}{P('M12 17s-3-1.8-3-3.8a1.5 1.5 0 0 1 3-.6 1.5 1.5 0 0 1 3 .6c0 2-3 3.8-3 3.8z')}</>,
  dumbbell: <>{P('M3.5 10v4M6.5 7.5v9M17.5 7.5v9M20.5 10v4M6.5 12h11')}</>,
  paw: <><ellipse cx="12" cy="15.5" rx="4" ry="3.5" /><circle cx="6.5" cy="10.5" r="1.6" /><circle cx="9.5" cy="6.5" r="1.6" /><circle cx="14.5" cy="6.5" r="1.6" /><circle cx="17.5" cy="10.5" r="1.6" /></>,
  game: <>{P('M7 8h10a4 4 0 0 1 3.8 5.2l-1 3.2a2 2 0 0 1-3.4.7L14.5 15h-5l-1.9 2.1a2 2 0 0 1-3.4-.7l-1-3.2A4 4 0 0 1 7 8z')}{P('M8 10.5v3M6.5 12h3M15.5 11.5h.1M17 13h.1')}</>,
  music: <>{P('M9 17.5V5.5l10-2v12')}<circle cx="6.5" cy="17.5" r="2.5" /><circle cx="16.5" cy="15.5" r="2.5" /></>,
  wine: <>{P('M7.5 3.5h9c0 4-1 8-4.5 8s-4.5-4-4.5-8zM12 11.5v8M8.5 20.5h7M7.8 7h8.4')}</>,
  car: <>{P('M4 15.5v-3l2-5h12l2 5v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4 12.5h16')}<circle cx="7.5" cy="16.5" r="1.8" /><circle cx="16.5" cy="16.5" r="1.8" /></>,
  bike: <><circle cx="6" cy="15.5" r="3.5" /><circle cx="18" cy="15.5" r="3.5" />{P('M6 15.5 9.5 9h6l2.5 6.5M9.5 9l3 6.5h-6M14.5 6.5h2')}</>,
  laptop: <><rect x="5" y="5.5" width="14" height="10" rx="1" />{P('M3 18.5h18')}</>,
  phone: <><rect x="7" y="3" width="10" height="18" rx="2" />{P('M11 18h2')}</>,
  baby: <><circle cx="12" cy="12" r="7.5" />{P('M9.5 11h.1M14.5 11h.1M10 14.5c1.2 1 2.8 1 4 0M12 4.5c1.5 0 2 1.5.5 2')}</>,
  scissors: <><circle cx="6.5" cy="17" r="2.5" /><circle cx="17.5" cy="17" r="2.5" />{P('M8.3 15.3 17 4.5M15.7 15.3 7 4.5')}</>,
  palette: <>{P('M12 3.5a8.5 8.5 0 1 0 0 17c1.5 0 1.8-1.3 1-2.2-.8-.9-.4-2.3 1-2.3h2.5a4 4 0 0 0 4-4A8.5 8.5 0 0 0 12 3.5z')}<circle cx="8" cy="10" r="1" /><circle cx="12" cy="7.5" r="1" /><circle cx="16" cy="10" r="1" /></>,
  ball: <><circle cx="12" cy="12" r="8" />{P('M12 8l3 2.2-1.2 3.6h-3.6L9 10.2zM12 8V4M15 10.2l3.8-1.3M13.8 13.8l2.3 3.3M10.2 13.8l-2.3 3.3M9 10.2 5.2 8.9')}</>,
  cross: <><rect x="4" y="4" width="16" height="16" rx="2" />{P('M12 8v8M8 12h8')}</>,
  bank: <>{P('M3.5 9 12 4.5 20.5 9M5 9.5h14M6.5 10v7M10.5 10v7M13.5 10v7M17.5 10v7M4 19.5h16')}</>,
  sprout: <>{P('M12 20.5V11M12 13c0-4-3-6-7-6 0 4 3 6 7 6zM12 11c0-3 2.5-5.5 6.5-5.5 0 3.5-2.5 5.5-6.5 5.5z')}</>,
  pizza: <>{P('M12 20.5 4 6.5c5-3 11-3 16 0z')}{P('M5.5 9c4-2 9-2 13 0')}<circle cx="11" cy="11.5" r="1" /><circle cx="14" cy="14" r="1" /></>,
}

export type InkName = keyof typeof ICONS | string

export function Ink({ name, size = 24, className, label }: { name: InkName; size?: number; className?: string; label?: string }) {
  const body = ICONS[name] ?? ICONS.box
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.3}
      strokeLinecap="round" strokeLinejoin="round" className={className ?? 'ink-ico'}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true, focusable: 'false' })}>
      {body}
    </svg>
  )
}

/** Icona di una categoria: il disegno se c'è, altrimenti un sigillo con l'iniziale. */
export function CatIcon({ icon, label, size = 24 }: { icon?: string | null; label?: string; size?: number }) {
  const name = icon ? EMOJI[icon] ?? (ICONS[icon] ? icon : undefined) : undefined
  if (name) return <Ink name={name} size={size} />
  return <span className="ink-seal" aria-hidden="true" style={{ width: size, height: size }}>{(label ?? '?').trim().charAt(0).toUpperCase() || '?'}</span>
}

/** Home: natura morta a inchiostro con ramo di ciliegio, barattolo, pomodoro e bottiglia d'olio. */
export function StillLife() {
  return (
    <svg className="ink-art" viewBox="0 0 342 170" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-6 34c26 6 48 20 64 40 10 12 22 22 38 28" strokeWidth="2" />
        <path d="M24 42c6-12 16-20 28-24M54 74c-2-12 2-24 10-32M78 94c8-6 18-8 28-6" strokeWidth="1.3" />
        <path d="M122 54c0-4 3-6 8-6h26c5 0 8 2 8 6v6c12 6 18 18 18 34v56c0 10-6 14-14 14h-50c-8 0-14-4-14-14v-56c0-16 6-28 18-34z" strokeWidth="1.5" />
        <path d="M124 60h38" strokeWidth="1.1" />
        <path d="M112 100c18-2 44-2 62 0M112 130c18 2 44 2 62 0" strokeWidth="1" opacity="0.55" />
        <path d="M122 146c4-3 8-3 12 0M140 150c4-3 8-3 12 0M158 146c4-3 8-3 12 0" strokeWidth="1.1" opacity="0.7" />
        <path d="M288 14h10v20c8 6 12 14 12 24v98c0 5-3 8-8 8h-18c-5 0-8-3-8-8v-98c0-10 4-18 12-24z" strokeWidth="1.4" />
        <path d="M288 10h10" strokeWidth="3" />
        <path d="M278 100h28" strokeWidth="1" opacity="0.6" />
        <path d="M6 166c80-3 220-4 334-1" strokeWidth="2.2" />
      </g>
      <g>
        <circle cx="52" cy="16" r="7" fill="var(--color-blossom)" />
        <circle cx="52" cy="16" r="2.2" fill="var(--color-accent)" />
        <circle cx="66" cy="40" r="6" fill="var(--color-blossom)" />
        <circle cx="66" cy="40" r="2" fill="var(--color-accent)" />
        <circle cx="106" cy="88" r="6.5" fill="var(--color-blossom)" />
        <circle cx="106" cy="88" r="2" fill="var(--color-accent)" />
        <circle cx="34" cy="58" r="4.5" fill="var(--color-blossom)" />
        <path d="M16 46c4-4 8-4 10 0-4 3-8 3-10 0z" fill="var(--color-leaf)" />
      </g>
      <circle cx="228" cy="128" r="36" fill="var(--color-tomato)" />
      <path d="M228 94c-4-6-10-8-16-6 4 4 9 6 14 7-6 2-10 6-11 11 6-1 10-4 13-9 2 5 6 8 12 9-2-5-6-9-11-11 5-1 9-4 12-8-6-1-11 1-13 7z" fill="#5e7a3a" />
      <path d="M214 118c3-5 8-8 13-9" stroke="#fff" strokeOpacity="0.35" strokeWidth="2.5" strokeLinecap="round" fill="none" />
    </svg>
  )
}

/** Prezzi: una bilancia, con un pomodoro su un piatto. */
export function ScaleArt() {
  return (
    <svg viewBox="0 0 120 100" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.4">
        <path d="M60 6v84M38 90h44M14 24c28-6 64-6 92 0M20 24 8 54M20 24l12 30M100 24 88 56M100 24l12 32M2 54c4 12 32 12 36 0zM82 62c4 12 32 12 36 0z" />
        <path d="M88 60c2-6 8-10 14-10s12 4 14 10" strokeWidth="1.1" />
      </g>
      <circle cx="20" cy="46" r="10" fill="var(--color-tomato)" />
      <path d="M20 36c-2-3-5-4-8-3 2 2 4 3 7 3-3 1-5 3-5 5 3 0 5-2 6-4 1 2 3 4 6 4-1-2-3-4-5-5 3 0 5-1 6-3-3 0-6 1-7 3z" fill="#5e7a3a" />
    </svg>
  )
}

/** Soldi: un borsellino giapponese a scatto (gamaguchi) e una moneta. */
export function PurseArt() {
  return (
    <svg viewBox="0 0 140 104" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.4">
        <path d="M36 32c-6 0-10 4-10 10l4 44c1 10 8 14 18 14h44c10 0 17-4 18-14l4-44c0-6-4-10-10-10z" />
        <path d="M36 32c10-12 26-18 44-18s34 6 44 18" strokeWidth="1.2" />
        <path d="M34 50c28 4 60 4 88 0" strokeWidth="1" opacity="0.6" />
        <circle cx="73" cy="14" r="5" /><circle cx="87" cy="14" r="5" />
      </g>
      <circle cx="16" cy="84" r="13" fill="var(--color-accent)" />
      <circle cx="16" cy="84" r="4.5" fill="var(--color-bg)" />
    </svg>
  )
}
