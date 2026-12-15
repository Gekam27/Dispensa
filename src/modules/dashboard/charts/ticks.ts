/** ~3-4 tacche tonde da 0 a max. */
export function niceTicks(max: number) {
  const raw = max / 3
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!
  const out = [] as number[]
  for (let v = 0; v <= max + step * 0.999; v += step) out.push(v)
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step)
  return out
}
