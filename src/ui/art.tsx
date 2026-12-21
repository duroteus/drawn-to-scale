import type { CSSProperties, ReactNode } from 'react'
import type { PieceKind } from '../engine/types.ts'

/**
 * A família de miniaturas do jogo: maquete branca sobre a prancha.
 *
 * Tudo é SVG gerado por código, na mesma projeção isométrica e com as mesmas regras:
 *   - uma luz só, de cima e da esquerda: face de cima clara, frente-esquerda no meio-tom,
 *     frente-direita na sombra;
 *   - contorno a tinta, com cantos arredondados;
 *   - um único acento (o verde de "ligado"), em pontos pequenos;
 *   - sombra de contato no papel, na cor da tinta e bem leve.
 * As cores vêm de variáveis CSS (--m-*), então um estado da peça muda a miniatura inteira.
 */

const C = 0.866 // cos 30°
const S = 0.5 // sen 30°

type V2 = [number, number]
type V3 = [number, number, number]

const f = (n: number) => Math.round(n * 100) / 100

/** Projeção: x desce pra direita, y desce pra esquerda, z sobe. */
function iso(o: V2, x: number, y: number, z: number): V2 {
  return [o[0] + (x - y) * C, o[1] + (x + y) * S - z]
}

function poly(list: V2[]): string {
  return list.map(([x, y]) => `${f(x)},${f(y)}`).join(' ')
}

interface BoxProps {
  /** Onde cai na tela o canto de trás do chão da cena. */
  o: V2
  /** Largura (x), profundidade (y), altura (z). */
  size: V3
  /** Posição do bloco dentro da cena. */
  at?: V3
  className?: string
  /** Desenhos aplicados sobre cada face visível, nas coordenadas da própria face. */
  left?: ReactNode
  right?: ReactNode
  top?: ReactNode
}

/**
 * Um bloco isométrico com as três faces visíveis. Os desenhos de `left`, `right` e `top`
 * usam coordenadas planas da face (u pra direita, v pra cima; em `top`, u e w no chão).
 */
function Box({ o, size: [a, b, c], at = [0, 0, 0], className, left, right, top }: BoxProps) {
  const p = (x: number, y: number, z: number) => iso(o, at[0] + x, at[1] + y, at[2] + z)
  const L = p(0, b, 0)
  const R = p(a, b, 0)
  const T = p(0, 0, c)
  return (
    <g className={className}>
      <polygon className="m-right" points={poly([p(a, 0, c), p(a, b, c), p(a, b, 0), p(a, 0, 0)])} />
      <polygon className="m-left" points={poly([p(0, b, c), p(a, b, c), p(a, b, 0), p(0, b, 0)])} />
      <polygon className="m-top" points={poly([p(0, 0, c), p(a, 0, c), p(a, b, c), p(0, b, c)])} />
      {left && <g transform={`matrix(${C} ${S} 0 -1 ${f(L[0])} ${f(L[1])})`}>{left}</g>}
      {right && <g transform={`matrix(${C} ${-S} 0 -1 ${f(R[0])} ${f(R[1])})`}>{right}</g>}
      {top && <g transform={`matrix(${C} ${S} ${-C} ${S} ${f(T[0])} ${f(T[1])})`}>{top}</g>}
    </g>
  )
}

/** O envelope desenhado na frente de cada tarefa: é o que liga a fila ao worker. */
const flap = <path className="m-ink" d="M1.4 6L4.5 3.6L7.6 6" />

/** Um boneco de tabuleiro: os usuários. */
function Pawn({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path className="m-body" d="M-6.6 0C-6.6 -5.4 -4.4 -10.6 0 -11.4C4.4 -10.6 6.6 -5.4 6.6 0Z" />
      <circle className="m-top" cx="0" cy="-15.4" r="4.7" />
    </g>
  )
}

const MODELS: Record<PieceKind, ReactNode> = {
  client: (
    <>
      <Pawn x={20} y={44.5} s={1.04} />
      <Pawn x={44} y={44.5} s={1.04} />
      <Pawn x={32} y={53.5} s={1.24} />
    </>
  ),

  // Um globo num pedestal, com dois pontos de presença acesos.
  cdn: (
    <>
      <path className="m-body" d="M23 49.5v2.6a9 4.5 0 0 0 18 0v-2.6" />
      <ellipse className="m-top" cx="32" cy="49.5" rx="9" ry="4.5" />
      <circle className="m-top" cx="32" cy="27" r="17" />
      <path className="m-shade" d="M41.85 13.15A17 17 0 1 1 18.15 36.85A17 17 0 0 0 41.85 13.15z" />
      <ellipse className="m-ink" cx="32" cy="27" rx="17" ry="6.2" />
      <ellipse className="m-ink" cx="32" cy="27" rx="7.2" ry="17" />
      <circle className="m-outline" cx="32" cy="27" r="17" />
      <circle className="m-led" cx="21.5" cy="21.5" r="1.9" />
      <circle className="m-led" cx="40.5" cy="32.5" r="1.9" />
    </>
  ),

  // Um switch baixo: portas na frente, a bifurcação desenhada em cima.
  lb: (
    <Box
      o={[28.95, 28.5]}
      size={[30, 23, 13]}
      top={<path className="m-ink m-ink--bold" d="M4 11.5H12M12 11.5L25 4.6M12 11.5H26M12 11.5L25 18.4" />}
      left={<path className="m-fill" d="M3.5 4h4v5h-4zM10 4h4v5h-4zM16.5 4h4v5h-4zM23 4h4v5h-4z" />}
    />
  ),

  // Um rack de três unidades, cada uma com a fenda e a luz.
  server: (
    <Box
      o={[32, 38]}
      size={[17, 17, 30]}
      left={
        <>
          <path className="m-ink" d="M0 10H17M0 20H17" />
          <path className="m-ink" d="M3 5H9.6M3 15H9.6M3 25H9.6" />
          <circle className="m-led" cx="13.4" cy="5" r="1.45" />
          <circle className="m-led" cx="13.4" cy="15" r="1.45" />
          <circle className="m-led" cx="13.4" cy="25" r="1.45" />
        </>
      }
      right={<path className="m-ink" d="M4 5H13M4 9H13" />}
    />
  ),

  // Um chip no soquete, com o raio em cima: memória rápida.
  cache: (
    <>
      <Box
        o={[32, 31]}
        size={[24, 24, 6]}
        left={<path className="m-ink" d="M4 1.4V4.6M9.3 1.4V4.6M14.7 1.4V4.6M20 1.4V4.6" />}
        right={<path className="m-ink" d="M4 1.4V4.6M9.3 1.4V4.6M14.7 1.4V4.6M20 1.4V4.6" />}
      />
      <Box o={[32, 31]} size={[16, 16, 8]} at={[4, 4, 6]} top={<path className="m-fill" d="M9.6 1.6L4.6 8.6H8.2L6.4 14.4L11.6 7.2H8z" />} />
    </>
  ),

  // O tambor clássico de banco de dados.
  db: (
    <>
      <path className="m-body" d="M16 17v30a16 8 0 0 0 32 0V17" />
      <path className="m-ink" d="M16 27a16 8 0 0 0 32 0M16 37a16 8 0 0 0 32 0" />
      <ellipse className="m-top" cx="32" cy="17" rx="16" ry="8" />
    </>
  ),

  // O mesmo tambor, menor, com o gêmeo tracejado atrás: uma cópia.
  replica: (
    <>
      <g className="m-ghost">
        <path d="M27 14v22a13 6.5 0 0 0 26 0V14" />
        <ellipse cx="40" cy="14" rx="13" ry="6.5" />
      </g>
      <path className="m-body" d="M11 26v22a13 6.5 0 0 0 26 0V26" />
      <path className="m-ink" d="M11 37a13 6.5 0 0 0 26 0" />
      <ellipse className="m-top" cx="24" cy="26" rx="13" ry="6.5" />
    </>
  ),

  // Uma esteira com três tarefas esperando a vez.
  queue: (
    <>
      <Box o={[21.2, 27.5]} size={[40, 15, 5]} />
      <Box o={[21.2, 27.5]} size={[9, 11, 8]} at={[3.5, 2, 5]} left={flap} />
      <Box o={[21.2, 27.5]} size={[9, 11, 8]} at={[15.5, 2, 5]} left={flap} />
      <Box o={[21.2, 27.5]} size={[9, 11, 8]} at={[27.5, 2, 5]} left={flap} />
    </>
  ),

  // Uma máquina com a engrenagem na frente e uma tarefa em cima, sendo processada.
  worker: (
    <>
      <Box
        o={[32, 37]}
        size={[18, 18, 20]}
        left={
          <>
            <circle className="m-ink" cx="9" cy="10" r="4.4" />
            <circle className="m-fill" cx="9" cy="10" r="1.5" />
            <path className="m-ink" d="M9 3.4v2.2M9 14.4v2.2M2.4 10h2.2M13.4 10h2.2M4.3 5.3l1.6 1.6M12.1 13.1l1.6 1.6M4.3 14.7l1.6-1.6M12.1 6.9l1.6-1.6" />
          </>
        }
        right={<path className="m-ink" d="M4 5H14M4 9H14M4 13H14" />}
      />
      <Box o={[32, 37]} size={[9, 9, 7]} at={[4.5, 4.5, 20]} left={flap} />
    </>
  ),

  // Um portão baixo: o medidor na frente conta quem passa, e em cima o caminho afunila.
  limiter: (
    <Box
      o={[30, 27]}
      size={[26, 20, 15]}
      top={<path className="m-ink m-ink--bold" d="M3.5 3.5L12 8.6M3.5 16.5L12 11.4M12 10H23M19.6 6.8L23 10L19.6 13.2" />}
      left={
        <>
          <circle className="m-ink" cx="9" cy="7.5" r="5.2" />
          <path className="m-ink m-ink--bold" d="M9 7.5L12.4 10.6" />
          <circle className="m-fill" cx="9" cy="7.5" r="1.2" />
          <path className="m-ink" d="M17.5 5H22.5M17.5 8.5H22.5" />
        </>
      }
      right={<circle className="m-led" cx="10" cy="7.5" r="1.6" />}
    />
  ),

  // Uma chave de disjuntor em pé: a janela na frente, com a alavanca levantada.
  breaker: (
    <Box
      o={[32, 36]}
      size={[15, 13, 30]}
      left={
        <>
          <path className="m-ink" d="M3.5 6.5H11.5V23.5H3.5Z" />
          <path className="m-fill" d="M5.3 14.5H9.7V21.5H5.3Z" />
          <path className="m-ink" d="M6 10H9" />
        </>
      }
      right={<circle className="m-led" cx="6.5" cy="24.5" r="1.5" />}
      top={<path className="m-ink" d="M4 6.5H11" />}
    />
  ),

  // Uma nuvem com um cartão: um serviço que roda fora daqui, na casa de outra empresa.
  partner: (
    <>
      <path className="m-body" d="M17 46h30a9.5 9.5 0 0 0 1.6-18.9A13 13 0 0 0 23.6 24.6A10.8 10.8 0 0 0 17 46z" />
      <rect className="m-top" x="23" y="31.5" width="18" height="11" rx="1.6" />
      <path className="m-fill" d="M23 34.4h18v2.6H23z" />
      <rect className="m-ink" x="23" y="31.5" width="18" height="11" rx="1.6" />
      <path className="m-ink" d="M26 39.8h5" />
    </>
  ),
}

/** O ponto do chão em que cada miniatura "pisa", pra posicionar numa cena maior. */
const GROUND: Record<PieceKind, V2> = {
  client: [32, 50],
  cdn: [32, 51.5],
  lb: [32, 41.75],
  server: [32, 46.5],
  cache: [32, 43],
  db: [32, 47],
  replica: [28, 46],
  queue: [32, 41.25],
  worker: [32, 46],
  limiter: [32, 41.5],
  breaker: [32, 46],
  partner: [32, 46.5],
}

/** Sombra de contato de cada miniatura: [cx, cy, rx, ry]. Cai um pouco pra direita, longe da luz. */
const SHADOW: Record<PieceKind, [number, number, number, number]> = {
  client: [33.5, 54.4, 23, 5.4],
  cdn: [34, 54.8, 13, 3.6],
  lb: [35, 53.6, 27, 6.6],
  server: [35, 53.8, 19, 5.8],
  cache: [35, 53.4, 24, 6.6],
  db: [35, 53.6, 19.5, 6],
  replica: [33, 53.2, 23, 6],
  queue: [35, 53.4, 28, 6.4],
  worker: [35, 53.8, 20, 5.8],
  limiter: [35, 53.4, 26, 6.4],
  breaker: [35, 53.8, 17, 5.4],
  partner: [34, 53.6, 23, 5],
}

/**
 * Definições compartilhadas por todas as miniaturas. Renderizado uma vez na raiz:
 * o degradê tem um id só no documento inteiro.
 */
export function ArtDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        {/* Volume de peças redondas: luz na esquerda, sombra na direita. */}
        <linearGradient id="prancheta-luz" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" style={{ stopColor: 'var(--m-top)' }} />
          <stop offset="0.42" style={{ stopColor: 'var(--m-left)' }} />
          <stop offset="1" style={{ stopColor: 'var(--m-right)' }} />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** A calculadora da folha de contas, com a mesma projeção das peças. */
export function Calculator({ size }: { size: number }) {
  const o: V2 = [38, 15]
  return (
    <svg className="model" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <ellipse className="model__shadow" cx="32" cy="39" rx="22" ry="9" />
      <Box
        o={o}
        size={[25, 37, 6]}
        top={
          <>
            <rect className="m-fill" x="3" y="3" width="19" height="8" />
            <path className="m-top" d="M17 5h3v4h-3zM13 7h2v2h-2z" />
            <path className="m-ink" d="M3 14h4v4H3zM10.5 14h4v4h-4zM18 14h4v4h-4zM3 22h4v4H3zM10.5 22h4v4h-4zM18 22h4v4h-4zM3 30h4v4H3zM10.5 30h4v4h-4z" />
            <rect className="m-led" x="17" y="29" width="6" height="6" />
          </>
        }
      />
    </svg>
  )
}

/** Uma miniatura. Decorativa: o nome da peça sempre vem em texto ao lado. */
export function Model({ kind, size = 60 }: { kind: PieceKind; size?: number }) {
  const [cx, cy, rx, ry] = SHADOW[kind]
  return (
    <svg className={`model model--${kind}`} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <ellipse className="model__shadow" cx={cx} cy={cy} rx={rx} ry={ry} />
      <g className="model__body">{MODELS[kind]}</g>
    </svg>
  )
}

/**
 * A lixeira: o alvo que aparece na folha enquanto uma peça é arrastada. É da mesma família
 * das miniaturas: contorno a tinta, a luz vindo da esquerda, sombra de contato no papel.
 * A tampa é uma camada própria, pra abrir quando a peça chega em cima (ver .wastebasket no
 * CSS), e os risquinhos a lápis aparecem junto.
 */
export function Wastebasket({ size = 56 }: { size?: number }) {
  return (
    <svg className="model wastebasket" width={size} height={f((size * 68) / 64)} viewBox="0 -4 64 68" aria-hidden="true" focusable="false">
      <ellipse className="model__shadow" cx="35" cy="54" rx="19" ry="6.5" />
      {/* O balde, mais estreito embaixo, com as caneluras e as duas alças. */}
      <path className="m-body" d="M15 24l3.8 28a13.2 6.2 0 0 0 26.4 0L49 24Z" />
      <path className="m-ink" d="M18.5 49.5a13.5 6.2 0 0 0 27 0M21 34l1.9 14.6M26.4 35.8l.9 15M32 36.5V51.7M37.6 35.8l-.9 15M43 34l-1.9 14.6" />
      <path className="m-ink m-ink--bold" d="M15.5 29q-6-2-4.2 5l1 3.8q.6 2.1 4.8 1.5M48.5 29q6-2 4.2 5l-1 3.8q-.6 2.1-4.8 1.5" />
      {/* A boca: a borda, e o escuro de dentro, que só se vê com a tampa aberta. */}
      <path className="m-body" d="M14 23v3a18 8 0 0 0 36 0v-3" />
      <ellipse className="m-top" cx="32" cy="23" rx="18" ry="8" />
      <ellipse className="m-fill" cx="32" cy="23" rx="14.6" ry="5.8" />
      <path className="m-shade" d="M18.2 25q13.8-5 27.6 0a14.6 5.8 0 0 1-27.6 0" />
      <g className="wastebasket__lid">
        <path className="m-body" d="M13 20.5V24a19 8.4 0 0 0 38 0v-3.5" />
        <ellipse className="m-top" cx="32" cy="20.5" rx="19" ry="8.4" />
        <ellipse className="m-ink" cx="32" cy="20.5" rx="14.5" ry="5.8" />
        <path className="m-body" d="M26.5 19v-6.4q0-2 2-2h7q2 0 2 2V19l-2.7.8v-6.2h-5.6v6.2z" />
      </g>
      <path className="wastebasket__lines" d="M47 11l3-5m1 8 6-3m-3 7 5 1" />
    </svg>
  )
}

/** Marca de registro: a cruzinha de desenho técnico que amarra as ilustrações maiores. */
function Mark({ x, y }: { x: number; y: number }) {
  return <path className="hero__mark" d={`M${x - 3.5} ${y}H${x + 3.5}M${x} ${y - 3.5}V${y + 3.5}`} />
}

/**
 * A ilustração-assinatura: a maquete de um sistema pequeno em cima da prancha, com o
 * lápis do revisor ao lado e o carimbo de aprovado na folha. A base é parada; as peças,
 * os pedidos e o carimbo são camadas próprias, pra poderem pousar uma de cada vez.
 */
export function Hero({ width = 240 }: { width?: number }) {
  const o: V2 = [96.6, 24]
  const on = (u: number, w: number): V2 => iso(o, u, w, 2.5)

  const piece = (kind: PieceKind, u: number, w: number, i: number, s = 0.6) => {
    const [x, y] = on(u, w)
    const [gx, gy] = GROUND[kind]
    return (
      <g transform={`translate(${f(x - gx * s)} ${f(y - gy * s)}) scale(${s})`}>
        <g className="hero__pop" style={{ '--i': i } as CSSProperties}>
          {MODELS[kind]}
        </g>
      </g>
    )
  }

  const dot = (u: number, w: number, kind: 'read' | 'write' | 'job', hollow: boolean, i: number) => {
    const [x, y] = on(u, w)
    return (
      <g transform={`translate(${f(x)} ${f(y - 1)})`}>
        <g className="hero__pop" style={{ '--i': i } as CSSProperties}>
          {kind === 'write' ? (
            <rect className={`hero__packet hero__packet--${kind}${hollow ? ' is-hollow' : ''}`} x="-2.8" y="-2.8" width="5.6" height="5.6" />
          ) : (
            <circle className={`hero__packet hero__packet--${kind}${hollow ? ' is-hollow' : ''}`} r="3.1" />
          )}
        </g>
      </g>
    )
  }

  // O lápis fica na mesa, na frente da folha, com a ponta pra direita.
  const tip = iso(o, 96, 105.5, 2.5)
  const tipTop = poly([iso(o, 86, 103, 5), iso(o, 86, 108, 5), tip])
  const tipSide = poly([iso(o, 86, 108, 5), iso(o, 86, 108, 0), tip])
  const lead = poly([iso(o, 92.5, 104.6, 3.4), iso(o, 92.5, 106.4, 3.4), iso(o, 92.5, 106.4, 1.6), tip])

  return (
    <svg className="hero" viewBox="0 0 240 150" width={width} aria-hidden="true" focusable="false">
      <ellipse className="model__shadow" cx="126" cy="96" rx="112" ry="52" />
      <Mark x={22} y={24} />
      <Mark x={222} y={132} />

      <Box
        o={o}
        size={[150, 96, 2.5]}
        className="hero__sheet"
        top={
          <>
            <path className="hero__grid" d="M30 0V96M60 0V96M90 0V96M120 0V96M0 24H150M0 48H150M0 72H150" />
            <path className="hero__wire" d="M24 48H58M58 48L98 26M58 48L98 70M98 26L134 48M98 70L134 48" />
            <g className="hero__pop hero__stamp" style={{ '--i': 9 } as CSSProperties}>
              <rect x="104" y="74" width="38" height="16" rx="2" />
              <path d="M112 82.5l3.6 3.6L122 78.6M127 80h10M127 84.5h7" />
            </g>
          </>
        }
      />

      {piece('client', 20, 48, 0)}
      {piece('lb', 58, 48, 1)}
      {piece('server', 98, 26, 2)}
      {dot(40, 48, 'read', false, 5)}
      {dot(79, 36.5, 'read', true, 6)}
      {piece('server', 98, 70, 3)}
      {dot(116, 59, 'write', false, 7)}
      {piece('db', 136, 48, 4)}

      <g className="hero__pop" style={{ '--i': 8 } as CSSProperties}>
        <Box o={o} size={[62, 5, 5]} at={[24, 103, 0]} className="hero__pencil" />
        <polygon className="hero__wood" points={tipSide} />
        <polygon className="hero__wood hero__wood--top" points={tipTop} />
        <polygon className="hero__lead" points={lead} />
      </g>
    </svg>
  )
}

// ───────────── vinhetas de estado ─────────────

/** Os estados que têm vinheta própria. */
export type VignetteKind = 'loading' | 'error' | 'empty' | 'alone' | 'locked'

/** O canto de trás do chão da folha, dentro da vinheta. */
const VO: V2 = [66, 12]
/** A folha da vinheta: largura (u), profundidade (w), espessura. */
const VSHEET: V3 = [112, 66, 2.5]

/** Uma miniatura pousada na folha da vinheta, no ponto (u, w) do papel. */
function placed(kind: PieceKind, u: number, w: number, ghost = false, s = 0.62, z = VSHEET[2]) {
  const [x, y] = iso(VO, u, w, z)
  const [gx, gy] = GROUND[kind]
  return (
    <g transform={`translate(${f(x - gx * s)} ${f(y - gy * s)}) scale(${s})`} className={ghost ? 'vignette__ghost' : undefined}>
      {MODELS[kind]}
    </g>
  )
}

/**
 * O lápis do revisor, de pé na mesa apontando pra trás da folha: a ponta encosta no
 * papel em (u, w) e o corpo vem na direção de quem olha.
 */
function Pencil({ u, w, z = VSHEET[2] }: { u: number; w: number; z?: number }) {
  const tip = iso(VO, u, w, z)
  const r = 2.2
  const tipTop = poly([iso(VO, u - r, w + 8, z + 2 * r), iso(VO, u + r, w + 8, z + 2 * r), tip])
  const tipSide = poly([iso(VO, u + r, w + 8, z + 2 * r), iso(VO, u + r, w + 8, z), tip])
  const lead = poly([iso(VO, u - 0.8, w + 2.8, z + 1.6), iso(VO, u + 0.8, w + 2.8, z + 1.6), iso(VO, u + 0.8, w + 2.8, z), tip])
  return (
    <g className="vignette__pencil">
      <Box o={VO} size={[2 * r, 28, 2 * r]} at={[u - r, w + 8, z]} className="hero__pencil" />
      <polygon className="hero__wood" points={tipSide} />
      <polygon className="hero__wood hero__wood--top" points={tipTop} />
      <polygon className="hero__lead" points={lead} />
    </g>
  )
}

const VGRID = 'M28 0V66M56 0V66M84 0V66M0 22H112M0 44H112'

/**
 * As vinhetas dos estados (carregando, erro, vazio, só a sua, trancado), na mesma
 * família da ilustração-assinatura: a mesma folha, as mesmas miniaturas, o mesmo lápis.
 * Decorativas: o texto ao lado sempre diz o que está acontecendo.
 */
export function Vignette({ kind, width = 132 }: { kind: VignetteKind; width?: number }) {
  const sheet = (top?: ReactNode, at: V3 = [0, 0, 0], className = 'hero__sheet') => (
    <Box
      o={VO}
      size={VSHEET}
      at={at}
      className={className}
      top={
        <>
          <path className="hero__grid" d={VGRID} />
          {top}
        </>
      }
    />
  )

  let scene: ReactNode
  if (kind === 'loading') {
    // O lápis traça a ligação do usuário até as peças que ainda não chegaram.
    scene = (
      <>
        {sheet(<path className="hero__wire vignette__draw" pathLength="1" d="M16 33H96" />)}
        {placed('client', 16, 33)}
        {placed('server', 56, 33, true)}
        {placed('db', 96, 33, true)}
        <g className="vignette__travel">
          <Pencil u={16} w={34} />
        </g>
      </>
    )
  } else if (kind === 'error') {
    // A ligação partida, marcada pelo revisor com o X a lápis vermelho.
    scene = (
      <>
        {sheet(
          <>
            <path className="hero__wire" d="M16 33H56M56 33H70M82 33H96" />
            <path className="vignette__cross" d="M72 28L80 38M80 28L72 38" />
          </>,
        )}
        {placed('client', 16, 33)}
        {placed('server', 56, 33)}
        {placed('db', 96, 33)}
        <Pencil u={80} w={40} />
      </>
    )
  } else if (kind === 'empty') {
    // Folha em branco: só os usuários, e o resto ainda pontilhado.
    scene = (
      <>
        {sheet()}
        {placed('client', 16, 33)}
        {placed('server', 56, 33, true)}
        {placed('db', 96, 33, true)}
        <Pencil u={76} w={50} />
      </>
    )
  } else if (kind === 'alone') {
    // Uma prancha resolvida, carimbada, sozinha na mesa.
    scene = (
      <>
        {sheet(
          <>
            <path className="hero__wire" d="M16 26H56M56 26H96" />
            <g className="hero__stamp vignette__stamp">
              <rect x="70" y="44" width="34" height="15" rx="2" />
              <path d="M77 51.5l3.2 3.2L86 48.8M90 50h9M90 54h6" />
            </g>
          </>,
        )}
        {placed('client', 16, 26)}
        {placed('server', 56, 26)}
        {placed('db', 96, 26)}
      </>
    )
  } else {
    // A pilha de pranchas dos outros, com o cadeado em cima.
    const [lx, ly] = iso(VO, 60, 33, 9)
    scene = (
      <>
        {sheet(undefined, [-6, 6, 0], 'hero__sheet vignette__under')}
        {sheet(undefined, [-3, 3, 3], 'hero__sheet vignette__under')}
        {sheet(<path className="hero__wire vignette__faint" d="M16 33H56M56 33H96" />, [0, 0, 6])}
        <g transform={`translate(${f(lx)} ${f(ly)}) scale(1.25)`} className="vignette__lock">
          <g className="vignette__swing">
            <path className="m-outline" d="M-6 -12V-17A6 6 0 0 1 6 -17V-12" strokeWidth="2.4" />
            <rect className="m-left" x="-9.5" y="-13" width="19" height="15" rx="2.5" />
            <rect className="m-top" x="-9.5" y="-13" width="19" height="4" rx="2" />
            <path className="m-ink m-ink--bold" d="M0 -6.5V-2.5" />
            <circle className="m-fill" cx="0" cy="-7" r="1.6" />
          </g>
        </g>
      </>
    )
  }

  return (
    <svg className={`hero vignette vignette--${kind}`} viewBox="0 0 172 116" width={width} aria-hidden="true" focusable="false">
      <ellipse className="model__shadow" cx="92" cy="70" rx="82" ry="38" />
      {scene}
    </svg>
  )
}
