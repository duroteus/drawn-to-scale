import type { Cause, ChoiceId, Choices, Design, MachineId, PieceKind, PieceNode, Requirement, SimResult, Size, Wire } from '../../src/engine/types.ts'
import type { GameLevel } from '../../src/game/levels.ts'
import type { Medal } from '../../src/game/medals.ts'
import type { Game } from './game.ts'

/** Uma opção de uma escolha que não é de máquina: um algoritmo do balanceador, por exemplo. */
export type Option = Choices[ChoiceId]

/** Uma escolha que a prancha deixa fazer, em que peça, e as opções. A primeira é a de toda peça nova. */
export interface Choice {
  id: ChoiceId
  kind: PieceKind
  options: readonly Option[]
}

/** Uma peça de uma montagem. A posição na folha não muda o ensaio, então não aparece aqui. */
export interface Part {
  kind: PieceKind
  /** O tamanho (1, 2 ou 4) ou a máquina do catálogo. `null` em peça que não tem escolha. */
  power: Size | MachineId | null
  /** O que está escolhido nela fora a máquina, como o algoritmo do balanceador. `null` em peça que não tem isso. */
  option: Option | null
  /** Já vem na folha: não dá pra tirar. */
  fixed: boolean
  /** Já vem na folha numa máquina que não troca. */
  locked: boolean
  /** Já vem na folha e ficou sem fio nenhum. Continua custando. */
  loose: boolean
}

/** Um projeto visto só pelas peças: quantas de cada, em que tamanho. As ligações são todas as que as regras deixam. */
export type Build = Part[]

/** O que um ensaio disse, sem o registro da animação (que pesa e aqui não serve). */
export interface Result {
  passed: boolean
  cost: number
  total: number
  ok: number
  checks: { req: Requirement; value: number; pass: boolean }[]
  causes: Cause[]
  /** As linhas que o laudo mostra: uma por grupo de causas iguais, com os pedidos do grupo somados. */
  shown: { cause: Cause; total: number }[]
  /** A classe da primeira linha: por que o ensaio perdeu mais. `null` sem causa, ou num jogo que ainda não classifica. */
  root: CauseClass | null
  /**
   * As peças que o laudo diz que não ajudaram, pelo tipo. A que não recebeu nenhum pedido fica
   * de fora: o recado dela é que está solta, e a saída costuma ser ligar, não tirar.
   */
  useless: PieceKind[]
  /** A nota, no modo avançado. */
  points: number | null
  medal: Medal | null
}

/**
 * Por que os pedidos se perderam, do jeito que a tabela de causas separa: falta um fio, uma
 * peça caiu ou deu defeito, o corte é de propósito (limitador, disjuntor), a peça lotou
 * esperando o banco ou o serviço de fora, ou faltou força nela mesma (servidor, dados, outra).
 */
export const CAUSE_CLASSES = ['fio', 'queda', 'corte', 'espera-banco', 'espera-parceiro', 'forca-servidor', 'forca-dados', 'forca-outra'] as const
export type CauseClass = (typeof CAUSE_CLASSES)[number]

export interface Tried {
  /** Na ordem em que foi ensaiada: às vezes é ela que decide quem cai. */
  build: Build
  result: Result
}

const ORDER: PieceKind[] = ['client', 'cdn', 'limiter', 'lb', 'server', 'cache', 'db', 'replica', 'queue', 'worker', 'breaker', 'partner']
const LETTERS: Record<Size, string> = { 1: 'P', 2: 'M', 4: 'G' }

/** Quantas causas o laudo mostra pro jogador (ver `Laudo.tsx`). */
export const SHOWN = 4

/** Quanto falta pra passar, somando o que cada requisito deve em proporção do limite dele. Zero é aprovado. */
export function debt(result: Result, budget = true): number {
  let sum = 0
  for (const { req, value, pass } of result.checks) {
    if (pass || (req.type === 'budget' && !budget)) continue
    if (Number.isNaN(value)) sum += 2
    else if ('min' in req) sum += (req.min - value) / req.min
    else sum += value / req.max - 1
  }
  return sum
}

/** Reprovou neste requisito? */
export const failed = (result: Result, type: Requirement['type']): boolean => result.checks.some((c) => !c.pass && c.req.type === type)

export class Sheet {
  readonly game: Game
  readonly level: GameLevel
  readonly budget: number
  /** Modo avançado: catálogo de máquinas no lugar dos três tamanhos. */
  readonly advanced: boolean
  /** As escolhas que não são de máquina, no modo avançado. */
  readonly choices: Choice[]
  /** A folha como ela abre. */
  readonly start: Build
  /** Tudo o que já foi ensaiado, pra uma prova não repetir o ensaio da outra. */
  readonly seen = new Map<string, Tried>()
  /** A peça atingida sai de uma regra que dá pra prever olhando o desenho. */
  private readonly orderPicks: boolean

  constructor(game: Game, level: GameLevel) {
    this.game = game
    this.level = level
    this.advanced = level.packets !== undefined
    const ids = Object.keys(game.CHOICES) as ChoiceId[]
    this.choices = ids.filter((id) => game.CHOICES[id].open(level)).map((id) => ({ id, kind: game.CHOICES[id].kind, options: game.CHOICES[id].options }))
    this.budget = Math.min(Infinity, ...level.requirements.flatMap((r) => (r.type === 'budget' ? [r.max] : [])))
    this.start = this.fromDesign(level.preset, false)
    this.orderPicks = level.events.some((e) => 'pick' in e.target && e.target.pick !== 'each' && !this.single(e.target.kind))
  }

  // ───────────── peças ─────────────

  /** Esta peça tem tamanho ou máquina pra escolher? */
  hasPower(kind: PieceKind): boolean {
    return this.advanced ? this.game.usesMachine(kind) : this.level.resize === true && this.game.canResize(kind)
  }

  powers(): readonly (Size | MachineId)[] {
    return this.advanced ? this.game.MACHINE_IDS : this.game.SIZES
  }

  /** Pra comparar duas escolhas: mais núcleos primeiro, e no empate mais memória. */
  strength(power: Part['power']): number {
    if (power === null) return 0
    if (typeof power === 'number') return power
    const { vcpu, gb } = this.game.MACHINES[power]
    return vcpu * 1000 + gb
  }

  /** A escolha que uma peça deste tipo tem, se tiver alguma. */
  choiceOf(kind: PieceKind): Choice | undefined {
    return this.choices.find((c) => c.kind === kind)
  }

  /** Só cabe uma peça deste tipo na prancha? Então não há dúvida de qual é. */
  single(kind: PieceKind): boolean {
    return this.level.preset.nodes.filter((n) => n.kind === kind).length + (this.level.inventory[kind] ?? 0) <= 1
  }

  /** Uma peça nova, como ela sai da lista. */
  piece(kind: PieceKind): Part {
    const power = !this.hasPower(kind) ? null : this.advanced ? this.game.DEFAULT_MACHINE : 1
    return { kind, power, option: this.choiceOf(kind)?.options[0] ?? null, fixed: false, locked: false, loose: false }
  }

  /** Quantas peças deste tipo ainda dá pra acrescentar. */
  left(build: Build, kind: PieceKind): number {
    return (this.level.inventory[kind] ?? 0) - build.filter((p) => p.kind === kind && !p.fixed).length
  }

  /** Junta as peças por tipo, com as que já vêm na folha na frente. Entre as outras, fica a ordem em que vieram. */
  group(build: Build, tie: (a: Part, b: Part) => number = () => 0): Build {
    const rank = (p: Part) => ORDER.indexOf(p.kind) * 2 + (p.fixed ? 0 : 1)
    return [...build].sort((a, b) => rank(a) - rank(b) || (a.fixed ? 0 : tie(a, b)))
  }

  /** A ordem de sempre, das mais fortes pras mais fracas: o mesmo conjunto de peças é sempre a mesma montagem. */
  tidy(build: Build, weakFirst = false): Build {
    return this.group(build, (a, b) => (this.strength(b.power) - this.strength(a.power)) * (weakFirst ? -1 : 1))
  }

  // ───────────── do desenho pra montagem, e de volta ─────────────

  fromDesign(design: Design, wired = true): Build {
    const linked = new Set(design.wires.flatMap((w) => [w.from, w.to]))
    return this.group(
      design.nodes.map((node) => {
        const [piece, choice] = [this.piece(node.kind), this.choiceOf(node.kind)]
        return {
          ...piece,
          ...(this.hasPower(node.kind) ? { power: this.advanced ? this.game.machineOf(node).id : this.game.sizeOf(node) } : {}),
          option: (choice && node[choice.id]) ?? piece.option,
          fixed: node.fixed === true,
          locked: node.locked === true,
          loose: wired && node.fixed === true && node.kind === 'server' && !linked.has(node.id),
        }
      }),
    )
  }

  toDesign(build: Build): Design {
    const count: Partial<Record<PieceKind, number>> = {}
    const loose = new Set<string>()
    const nodes = this.group(build).map((part): PieceNode => {
      const n = (count[part.kind] = (count[part.kind] ?? 0) + 1)
      const tag = part.kind === 'server' || part.kind === 'worker' ? String.fromCharCode(64 + n) : n > 1 ? String(n) : ''
      const node: PieceNode = { id: `${part.kind}-${n}`, kind: part.kind, tag, x: 0, y: 0 }
      if (typeof part.power === 'string') node.machine = part.power
      else if (part.power !== null && part.power !== 1) node.size = part.power
      if (part.option) Object.assign(node, { [this.choiceOf(part.kind)!.id]: part.option })
      if (part.fixed) node.fixed = true
      if (part.locked) node.locked = true
      if (part.loose) loose.add(node.id)
      return node
    })
    return { nodes, wires: wireAll(nodes.filter((n) => !loose.has(n.id))) }
  }

  /**
   * "lb(least) server(C4+G1) cache(G1:one) db(C2)": a montagem numa linha, que `parse` lê de volta.
   * `~` é a peça que ficou sem fio. Os usuários só aparecem quando há o que escolher neles.
   */
  say(build: Build): string {
    const groups = new Map<PieceKind, Part[]>()
    for (const part of this.group(build)) if (part.kind !== 'client' || part.option) groups.set(part.kind, [...(groups.get(part.kind) ?? []), part])
    return [...groups]
      .map(([kind, parts]) => {
        const labels = parts.map((p) => `${[p.power === null ? '' : this.label(p.power), p.option].filter(Boolean).join(':')}${p.loose ? '~' : ''}`)
        if (labels.some(Boolean)) return `${kind}(${labels.join('+')})`
        return parts.length > 1 ? `${kind}(${parts.length})` : kind
      })
      .join(' ')
  }

  private label(power: Size | MachineId): string {
    return typeof power === 'number' ? LETTERS[power] : power
  }

  /** Lê uma montagem escrita como a de `say`. O que já vem na folha e não foi citado fica como veio. */
  parse(text: string): Build {
    const build: Build = []
    const cited = new Set<PieceKind>()
    const rest = text.replace(/([a-z]+)(?:\(([^)]*)\))?/g, (_, name: string, inside: string | undefined) => {
      const kind = name as PieceKind
      if (!ORDER.includes(kind)) throw new Error(`Peça desconhecida: "${name}". As que existem: ${ORDER.slice(1).join(', ')}.`)
      cited.add(kind)
      const plain = !this.hasPower(kind) && !this.choiceOf(kind)
      const values = inside === undefined ? [''] : plain && /^\d+$/.test(inside) ? Array<string>(Number(inside)).fill('') : inside.split('+').map((v) => v.trim())
      const fixed = this.start.filter((p) => p.kind === kind)
      for (const part of fixed) {
        // Máquina que não troca: procura ela pelo nome. As outras pegam os primeiros valores, na ordem da folha.
        const at = part.locked ? values.findIndex((v) => v.replace('~', '') === part.power) : 0
        if (at < 0 || !values.length) throw new Error(`A folha já vem com ${this.say(fixed)}: essas peças têm que aparecer (com ~ pra ficar sem fio).`)
        const [value] = values.splice(at, 1)
        build.push({ ...this.choose(part, value.replace('~', '')), loose: value.includes('~') })
      }
      for (const value of values) build.push(this.choose(this.piece(kind), value))
      return ''
    })
    if (rest.trim()) throw new Error(`Não entendi "${rest.trim()}". Escreva como em: ${this.say(this.fromDesign(this.game.solve(this.level)))}`)
    for (const part of this.start) if (!cited.has(part.kind)) build.push(part)
    for (const kind of Object.keys(this.level.inventory) as PieceKind[]) {
      if (this.left(build, kind) < 0) throw new Error(`Esta prancha só deixa acrescentar ${this.level.inventory[kind]} de ${kind}.`)
    }
    for (const part of build) if (!part.fixed && !(part.kind in this.level.inventory)) throw new Error(`Esta prancha não tem ${part.kind}.`)
    return this.group(build)
  }

  /** A mesma peça com o que está escrito nela: a máquina, a opção, ou as duas, separadas por dois-pontos. */
  private choose(part: Part, value: string): Part {
    const powers = this.hasPower(part.kind) ? this.powers() : []
    const options = this.choiceOf(part.kind)?.options ?? []
    let out = part
    for (const word of value.split(':').filter(Boolean)) {
      const power = powers.find((p) => this.label(p) === word)
      const option = options.find((o) => o === word)
      if (power === undefined && !option) throw new Error(`${part.kind} não tem "${word}". Aqui se escolhe entre ${[...powers.map((p) => this.label(p)), ...options].join(', ') || 'nada'}.`)
      out = { ...out, power: power ?? out.power, option: option ?? out.option }
    }
    return out
  }

  // ───────────── ensaio ─────────────

  costOf(build: Build): number {
    return this.game.costOf({ nodes: this.toNodes(build), wires: [] }, this.level)
  }

  private toNodes(build: Build): PieceNode[] {
    return build.map((p, i) => ({
      id: String(i),
      kind: p.kind,
      tag: '',
      x: 0,
      y: 0,
      ...(typeof p.power === 'string' ? { machine: p.power } : p.power ? { size: p.power } : {}),
    }))
  }

  /** Resume um ensaio no que as provas usam. */
  read(run: SimResult, design: Design): Result {
    const { verdict } = run
    const { level, game } = this
    return {
      passed: verdict.passed,
      cost: verdict.cost,
      total: verdict.total,
      ok: verdict.ok,
      checks: verdict.checks.map(({ req, value, pass }) => ({ req, value, pass })),
      causes: verdict.causes,
      shown: game.grouped(verdict.causes, design).slice(0, SHOWN).map(({ cause, total }) => ({ cause, total })),
      root: verdict.causes.length && game.classified ? this.classOf(verdict.causes[0], design) : null,
      useless: game.unhelpful(run, design, level).flatMap((u) => (u.why === 'idle' ? [] : [design.nodes[u.node].kind])),
      points: level.kind === 'advanced' ? (this.game.pointsOf(level, verdict)?.total ?? null) : null,
      medal: verdict.passed ? this.game.medalOf(level.id, verdict.cost, verdict.total ? verdict.ok / verdict.total : 1) : null,
    }
  }

  /** A classe de uma causa, pra tabela: a do motor, separada por quem segurava ou por onde faltou força. */
  classOf(cause: Cause, design: Design): CauseClass {
    const kind = design.nodes[cause.node].kind
    switch (this.game.rootOf(cause, design)) {
      case 'wiring':
        return 'fio'
      case 'crash':
        return 'queda'
      case 'guard':
        return 'corte'
      case 'waiting':
        return design.nodes[cause.behind!].kind === 'partner' ? 'espera-parceiro' : 'espera-banco'
      case 'capacity':
        // Quem desistiu com a espera mais longa no serviço de fora estava esperando por ele.
        return kind === 'partner' ? 'espera-parceiro' : kind === 'server' ? 'forca-servidor' : kind === 'db' || kind === 'replica' ? 'forca-dados' : 'forca-outra'
    }
  }

  /** O ensaio de uma montagem exatamente na ordem em que ela está, com a regra da prancha. */
  run(build: Build, level: GameLevel = this.level): Result {
    const design = this.toDesign(build)
    return this.read(this.game.runTest(design, level), design)
  }

  /**
   * O ensaio oficial de um conjunto de peças. Roda uma vez só: o mesmo desenho dá sempre o
   * mesmo resultado. Quando a prancha escolhe quem cai pela ordem ou pelo movimento, a ordem
   * das peças decide quem é, e o jogador é quem põe elas em ordem: vale a melhor das duas.
   */
  test(build: Build): Tried {
    const strong = this.tidy(build)
    const key = this.say(strong)
    const known = this.seen.get(key)
    if (known) return known
    let best: Tried = { build: strong, result: this.run(strong) }
    if (!best.result.passed && this.orderPicks) {
      const weak = this.tidy(build, true)
      if (this.say(weak) !== key) {
        const other = { build: weak, result: this.run(weak) }
        if (debt(other.result) < debt(best.result)) best = other
      }
    }
    this.seen.set(key, best)
    return best
  }

  passing(): Tried[] {
    return [...this.seen.values()].filter((t) => t.result.passed)
  }

  /** Das melhores pras piores: pela nota no modo avançado, pela medalha e pelo custo no básico. */
  byWorth(list: Tried[]): Tried[] {
    const { level, game } = this
    const served = (r: Result) => (r.total ? r.ok / r.total : 1)
    return [...list].sort((a, b) =>
      this.advanced
        ? (b.result.points ?? 0) - (a.result.points ?? 0) || a.result.cost - b.result.cost
        : game.compareApproved(level.id, { cost: a.result.cost, success: served(a.result) }, { cost: b.result.cost, success: served(b.result) }),
    )
  }

  // ───────────── o que dá pra mudar ─────────────

  /** Todas as montagens a uma mudança desta: pôr, tirar, trocar a máquina ou outra escolha da peça, soltar o que já veio. */
  moves(build: Build): Build[] {
    const out: Build[] = []
    const swap = (i: number, part: Part) => out.push(build.map((p, j) => (j === i ? part : p)))
    for (const kind of Object.keys(this.level.inventory) as PieceKind[]) if (this.left(build, kind) > 0) out.push([...build, this.twin(build, kind)])
    const done = new Set<string>()
    build.forEach((part, i) => {
      const same = JSON.stringify(part)
      if (done.has(same)) return
      done.add(same)
      if (!part.fixed) out.push(build.filter((_, j) => j !== i))
      if (this.hasPower(part.kind) && !part.locked) for (const power of this.powers()) if (power !== part.power) swap(i, { ...part, power })
      for (const option of this.choiceOf(part.kind)?.options ?? []) if (option !== part.option) swap(i, { ...part, option })
      // Deixar um servidor sem fio só muda alguma coisa quando há quem divida os pedidos entre os outros.
      if (part.fixed && part.kind === 'server' && build.some((p) => p.kind === 'lb') && build.filter((p) => p.kind === 'server' && !p.loose).length > (part.loose ? 0 : 1)) swap(i, { ...part, loose: !part.loose })
    })
    return out
  }

  /** Uma peça a mais, igual à última do mesmo tipo que o jogador pôs: quem acrescenta um servidor repete o que já escolheu. */
  twin(build: Build, kind: PieceKind): Part {
    const mine = build.filter((p) => p.kind === kind && !p.locked)
    return { ...this.piece(kind), power: mine.length ? mine[mine.length - 1].power : this.piece(kind).power }
  }

  /** O que separa a folha como ela abre desta montagem, uma decisão por linha. */
  decisions(build: Build): string[] {
    const out: string[] = []
    const name = (p: Part) => (p.power === null ? p.kind : `${p.kind} ${this.label(p.power)}`)
    const sorted = this.group(build)
    for (const kind of ORDER) {
      const now = sorted.filter((p) => p.kind === kind)
      const was = this.start.filter((p) => p.kind === kind)
      now.forEach((part, i) => {
        const before = part.fixed ? was[i] : undefined
        if (!before) out.push(`pôr ${name(part)}`)
        else if (before.power !== part.power) out.push(`trocar ${name(before)} por ${name(part)}`)
        if (part.option !== (before ?? this.piece(kind)).option) out.push(`escolher ${part.option} no ${kind}`)
        if (part.loose) out.push(`deixar ${name(part)} sem fio`)
      })
    }
    return out
  }

  // ───────────── a mesma prancha, com uma coisa diferente ─────────────

  /** Com outra sorte: o mesmo movimento por segundo, chegando em instantes diferentes. */
  reseeded(offset: number, level: GameLevel = this.level): GameLevel {
    return { ...level, seed: level.seed + offset * 7919 }
  }

  /** Com a peça atingida escolhida de antemão, no lugar da regra da prancha. */
  aimedAt(id: string): GameLevel {
    return { ...this.level, events: this.level.events.map((e) => ('pick' in e.target ? { ...e, target: { id } } : e)) }
  }

  /** A peça que a regra da prancha atingiu neste ensaio (a do pior caso, quando pode ser qualquer uma). */
  victimOf(design: Design, run: SimResult): string | null {
    if (run.cases) return design.nodes[run.cases.all[run.cases.worst].node].id
    const hit = run.events.find((e) => e.code === 'crash' || e.code === 'fault' || e.code === 'slow')
    return hit && 'node' in hit ? design.nodes[hit.node].id : null
  }
}

/**
 * Liga tudo o que as regras deixam, em camadas: usuários, CDN, limitador, balanceador,
 * servidores e o resto. Os usuários só conhecem um endereço: sem balanceador, falam com o
 * primeiro servidor, e os outros ficam sem receber nada.
 */
export function wireAll(nodes: PieceNode[]): Wire[] {
  const of = (kind: PieceKind) => nodes.filter((n) => n.kind === kind)
  const wires: Wire[] = []
  const link = (from: PieceNode[], to: PieceNode[]) => {
    for (const a of from) for (const b of to) wires.push({ id: `${a.id}>${b.id}`, from: a.id, to: b.id })
  }
  const servers = of('server')
  const front = of('lb').length ? of('lb') : servers.slice(0, 1)
  const gate = of('limiter').length ? of('limiter') : front
  if (of('cdn').length) {
    link(of('client'), of('cdn'))
    link(of('cdn'), gate)
  } else link(of('client'), gate)
  if (of('limiter').length) link(of('limiter'), front)
  link(of('lb'), servers)
  // O serviço de fora é chamado pelo disjuntor, quando há um.
  if (of('breaker').length) {
    link(servers, of('breaker'))
    link(of('breaker'), of('partner'))
  } else link(servers, of('partner'))
  for (const kind of ['cache', 'db', 'replica', 'queue'] as const) link(servers, of(kind))
  link(of('db'), of('replica'))
  link(of('queue'), of('worker'))
  link(of('worker'), of('db'))
  // Ligado também nas réplicas, o worker continua gravando quando uma delas assume o lugar do banco.
  link(of('worker'), of('replica'))
  return wires
}
