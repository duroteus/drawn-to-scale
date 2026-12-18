import type { Medal as MedalKind } from '../game/medals.ts'

/**
 * A medalha desenhada à mão, no mesmo traço do troféu: a fita em V e o disco com uma
 * estrela. A cor diz o metal, e a quantidade de pontas da fita também (uma, duas, três),
 * pra não depender só da cor. O nome vem sempre escrito ao lado ou num rótulo.
 */
export function Medal({ medal, size = 22 }: { medal: MedalKind; size?: number }) {
  return (
    <svg className={`medal medal--${medal}`} width={size} height={size} viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {/* A fita. */}
      <path className="medal__ribbon" d="M7.4 2.6c1 2.6 2 4.6 3.2 6.6M16.7 2.5c-1 2.7-2 4.7-3.3 6.7" />
      {/* O disco, levemente torto como desenho à mão. */}
      <path className="medal__disc" d="M12.1 9.3c3.4-.1 5.6 2.4 5.5 5.6-.1 3.3-2.6 5.7-5.7 5.6-3.2-.1-5.5-2.5-5.4-5.7.1-3.1 2.4-5.4 5.6-5.5Z" />
      <path className="medal__star" d="M12 12.1l.9 1.9 2 .2-1.5 1.3.5 2-1.9-1.1-1.8 1.1.4-2-1.5-1.3 2-.2Z" />
      {/* Os riscos no alto da fita: um no bronze, dois na prata, três no ouro. */}
      {medal !== 'bronze' && <path className="medal__mark" d="M8.3 4.2l1.6-.3" />}
      {medal === 'gold' && <path className="medal__mark" d="M14.2 3.9l1.6.3" />}
      <path className="medal__mark" d="M11.2 2.9h1.7" />
    </svg>
  )
}
