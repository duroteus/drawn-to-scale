/** Gerador pseudoaleatório com semente: o mesmo ensaio dá sempre o mesmo resultado. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Sorteia itens de 0 a count-1 com popularidade desigual (Zipf):
 * poucos itens concentram a maior parte dos acessos. skew 0 = todos iguais.
 */
export function zipfSampler(count: number, skew: number): (rng: () => number) => number {
  const cum: number[] = []
  let sum = 0
  for (let i = 0; i < count; i++) {
    sum += 1 / Math.pow(i + 1, skew)
    cum.push(sum)
  }
  return (rng) => {
    const x = rng() * sum
    let lo = 0
    let hi = count - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (cum[mid] < x) lo = mid + 1
      else hi = mid
    }
    return lo
  }
}
