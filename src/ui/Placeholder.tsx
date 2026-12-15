export function Placeholder({ title, text }: { title: string; text: string }) {
  return (
    <section className="page">
      <h1>{title}</h1>
      <p className="muted">{text}</p>
      <p className="muted small">In costruzione.</p>
    </section>
  )
}
