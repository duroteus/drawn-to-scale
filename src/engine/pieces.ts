import type { Balance, ChoiceId, Choices, Design, Level, MachineId, PieceKind, PieceNode, ReqKind, Size } from './types.ts'

/**
 * Números de cada peça. O mundo do jogo é em escala de brinquedo: poucos pedidos
 * por segundo e tempos longos, pra dar pra acompanhar cada bolinha no desenho.
 * O que importa é a proporção entre eles.
 */
export interface PieceSpec {
  kind: PieceKind
  /** Custo por mês, na moeda do jogo. */
  cost: number
  /** Atendimentos simultâneos (Infinity = sem limite). */
  slots: number
  /** Sala de espera: quantos pedidos aguardam uma vaga antes de serem recusados. */
  queue: number
  /** ms de trabalho próprio por pedido (servidor) ou por consulta (cache, CDN). */
  work: number
  /** Servidor: ms a mais pra entregar um arquivo estático. */
  staticMs: number
  /** ms pra processar uma tarefa pesada (servidor sem fila, ou worker). */
  jobMs: number
  /** Banco: ms por leitura / por escrita. */
  readMs: number
  writeMs: number
  /** Cache/CDN: quantos itens cabem. Fila: quantas mensagens cabem. */
  cap: number
}

const base = { slots: Infinity, queue: 0, work: 0, staticMs: 0, jobMs: 0, readMs: 0, writeMs: 0, cap: 0 }

export const SPECS: Record<PieceKind, PieceSpec> = {
  client: { ...base, kind: 'client', cost: 0 },
  cdn: { ...base, kind: 'cdn', cost: 50, work: 20, cap: 64 },
  lb: { ...base, kind: 'lb', cost: 40 },
  server: { ...base, kind: 'server', cost: 100, slots: 3, queue: 3, work: 150, staticMs: 250, jobMs: 2500 },
  cache: { ...base, kind: 'cache', cost: 60, slots: 16, queue: 16, work: 20, cap: 24 },
  db: { ...base, kind: 'db', cost: 200, slots: 3, queue: 3, readMs: 300, writeMs: 450 },
  replica: { ...base, kind: 'replica', cost: 160, slots: 3, queue: 3, readMs: 300, writeMs: 450 },
  queue: { ...base, kind: 'queue', cost: 30, cap: 80 },
  worker: { ...base, kind: 'worker', cost: 80, slots: 2, jobMs: 2500 },
  // As peças do fim do nível sênior. Ficam depois das outras, e fora da versão das pranchas
  // que não usam elas (ver `levelVersion`): acrescentar peça não pode recomeçar galeria.
  /** `cap`: quantos pedidos por segundo passam vindos de um mesmo endereço. */
  limiter: { ...base, kind: 'limiter', cost: 60, work: 20, cap: 2 },
  /** `cap`: quantas falhas seguidas abrem o disjuntor. */
  breaker: { ...base, kind: 'breaker', cost: 50, cap: 3 },
  /** Serviço de outra empresa: não custa nada e não dá pra mexer. `work` é o tempo normal de resposta. */
  partner: { ...base, kind: 'partner', cost: 0, work: 300 },
}

/** As peças que existiam antes das do fim do sênior, na ordem de `SPECS`. */
export const CLASSIC_KINDS: readonly PieceKind[] = ['client', 'cdn', 'lb', 'server', 'cache', 'db', 'replica', 'queue', 'worker']

/** Tempos do disjuntor e do serviço de fora, em ms. Separados de `TIMING` pelo mesmo motivo. */
export const RESILIENCE = {
  /** Quanto o serviço de fora demora pra responder quando está lento. */
  stall: 5000,
  /** Quanto o disjuntor espera uma resposta antes de desistir. */
  wait: 1200,
  /** Quanto o disjuntor fica aberto antes de deixar um pedido passar pra testar. */
  open: 3000,
} as const

/** Tempos gerais do mundo, em ms. */
export const TIMING = {
  /** Quanto o usuário espera antes de desistir. */
  patience: 6000,
  /** Quanto os vizinhos demoram pra perceber que uma peça caiu (ou voltou). */
  detect: 1000,
  /** Quanto a réplica demora pra assumir quando o banco principal cai. */
  failover: 2500,
  /** Espera antes de tentar de novo uma tarefa que falhou no worker. */
  retry: 600,
  /** Quantas tentativas uma tarefa tem no worker. */
  attempts: 3,
  /** Intervalo de amostragem do estado das peças. */
  sample: 100,
} as const

/** Tempo de viagem por um fio, em ms. Depende só dos tipos das pontas, não do desenho. */
export function hopMs(from: PieceKind, to: PieceKind): number {
  if (to === 'cdn') return 120 // a CDN fica perto do usuário
  if (to === 'cache' || to === 'breaker') return 100 // o cache e o disjuntor ficam colados no servidor
  if (to === 'partner') return 300 // o serviço de fora fica na internet
  if (from === 'client' || from === 'cdn') return 300 // internet
  return 200 // rede interna
}

/** Quem pode chamar quem. A direção do fio sai daqui: nunca existem os dois sentidos. */
export const CAN_CALL: Record<PieceKind, PieceKind[]> = {
  client: ['cdn', 'lb', 'server', 'limiter'],
  cdn: ['lb', 'server', 'limiter'],
  lb: ['server'],
  server: ['cache', 'db', 'replica', 'queue', 'breaker', 'partner'],
  cache: [],
  db: ['replica'],
  replica: [],
  queue: ['worker'],
  // O worker grava no banco. Ligado também na réplica, continua gravando nela quando ela
  // assume o lugar do principal: sem esse fio, a queda do banco para as tarefas de vez.
  worker: ['db', 'replica'],
  limiter: ['lb', 'server'],
  breaker: ['partner'],
  partner: [],
}

// ───────────── tamanhos de máquina ─────────────

/** Os tamanhos, do menor pro maior. Cada degrau dobra as vagas e a sala de espera. */
export const SIZES: readonly Size[] = [1, 2, 4]

/** As peças que existem em mais de um tamanho: as máquinas que atendem com vagas. */
export const SIZABLE: readonly PieceKind[] = ['server', 'db', 'replica']

/**
 * Custo por mês de cada tamanho, na ordem de SIZES (o primeiro é o de SPECS). Sobe mais
 * rápido que as vagas: a máquina com o dobro de vagas custa mais que duas pequenas, e a
 * grande custa mais que quatro. É o preço de não precisar mexer no desenho.
 */
export const SIZE_COSTS: Readonly<Record<string, readonly number[]>> = {
  server: [100, 220, 500],
  db: [200, 440, 1000],
  replica: [160, 350, 800],
}

export const sizeOf = (node: { size?: Size }): Size => node.size ?? 1

export function canResize(kind: PieceKind): boolean {
  return SIZABLE.includes(kind)
}

/** Custo por mês de um tipo de peça num tamanho. */
export function costAt(kind: PieceKind, size: Size): number {
  return SIZE_COSTS[kind]?.[SIZES.indexOf(size)] ?? SPECS[kind].cost
}

// ───────────── modo avançado: catálogo de máquinas ─────────────

/**
 * No modo avançado as peças que processam rodam numa máquina escolhida num catálogo,
 * como num provedor de nuvem. Cada máquina tem núcleos (vCPU) e memória, e as contas
 * fecham de cabeça:
 *
 * - CPU: cada vCPU atende um pacote por vez, na velocidade da função (`SPEED`, em MB/s).
 *   Um pacote de 2 MB num servidor (10 MB/s por vCPU) ocupa uma vCPU por 0,2 s.
 * - Memória: todo pacote dentro da máquina ocupa a memória dele (`Packet.mem`), esteja
 *   sendo processado, esperando uma vCPU ou esperando o banco responder. Sem memória
 *   livre, a máquina recusa. Nas contas, 1 GB = 1.000 MB.
 *
 * As famílias trocam memória por preço: a de computação tem menos memória por núcleo e
 * custa menos; a de memória tem mais e custa mais. E a máquina maior custa um pouco mais
 * que duas menores, como nos tamanhos do modo básico.
 */
export interface Machine {
  id: MachineId
  family: 'general' | 'compute' | 'memory'
  vcpu: number
  /** Memória, em GB. */
  gb: number
  /** Custo por mês rodando um servidor, um cache ou um worker. */
  cost: number
}

const machine = (id: MachineId, family: Machine['family'], vcpu: number, gb: number, cost: number): Machine => ({ id, family, vcpu, gb, cost })

export const MACHINES: Record<MachineId, Machine> = {
  G1: machine('G1', 'general', 1, 2, 50),
  G2: machine('G2', 'general', 2, 4, 100),
  G4: machine('G4', 'general', 4, 8, 210),
  G8: machine('G8', 'general', 8, 16, 440),
  C2: machine('C2', 'compute', 2, 2, 80),
  C4: machine('C4', 'compute', 4, 4, 170),
  C8: machine('C8', 'compute', 8, 8, 360),
  M2: machine('M2', 'memory', 2, 8, 130),
  M4: machine('M4', 'memory', 4, 16, 270),
  M8: machine('M8', 'memory', 8, 32, 560),
}

export const MACHINE_IDS = Object.keys(MACHINES) as MachineId[]

/** A máquina de toda peça nova: a menor do catálogo. */
export const DEFAULT_MACHINE: MachineId = 'G1'

/** As peças que rodam numa máquina do catálogo. CDN, balanceador e fila são serviços de preço fixo. */
export const ON_MACHINE: readonly PieceKind[] = ['server', 'cache', 'db', 'replica', 'worker']

/** Banco e réplica são serviço gerenciado: a mesma máquina custa o dobro. */
const MANAGED: Partial<Record<PieceKind, number>> = { db: 2, replica: 2 }

/** Quantos MB por segundo uma vCPU dá conta, em cada função. */
export const SPEED = {
  /** Servidor tratando um pedido. */
  handle: 10,
  /** Banco ou réplica numa leitura. */
  read: 8,
  /** Banco numa escrita. */
  write: 4,
  /** Tarefa pesada, no worker (ou no servidor, sem fila). */
  job: 1,
  /** Cache numa consulta. */
  lookup: 100,
} as const

export function usesMachine(kind: PieceKind): boolean {
  return ON_MACHINE.includes(kind)
}

export function machineOf(node: Pick<PieceNode, 'machine'>): Machine {
  return MACHINES[node.machine ?? DEFAULT_MACHINE]
}

/** Custo por mês de um tipo de peça numa máquina. */
export function machineCost(kind: PieceKind, id: MachineId): number {
  return MACHINES[id].cost * (MANAGED[kind] ?? 1)
}

// ───────────── modo avançado: as escolhas que não são de máquina ─────────────

interface Choice<T> {
  /** Em que peça a escolha fica. */
  kind: PieceKind
  /** As opções, na ordem em que aparecem pro jogador. A primeira é a de toda peça nova, e não fica escrita no desenho. */
  options: readonly T[]
  /** A prancha deixa escolher? */
  open(level: ChoiceRules): boolean
}

/** O que uma prancha tem que dizer pra se saber quais escolhas ela deixa fazer. */
export type ChoiceRules = Pick<Level, 'packets' | 'retry' | 'expires'>

/** Na ordem do caminho de um pedido: os usuários, o balanceador, o cache. */
export const CHOICES: { readonly [K in ChoiceId]: Choice<Choices[K]> } = {
  retry: { kind: 'client', options: ['now', 'never', 'wait'], open: (level) => level.retry !== undefined },
  balance: { kind: 'lb', options: ['round', 'weighted', 'least'], open: (level) => level.packets !== undefined },
  refill: { kind: 'cache', options: ['all', 'one', 'stale'], open: (level) => level.expires !== undefined },
}

export const CHOICE_IDS = Object.keys(CHOICES) as ChoiceId[]

/** A escolha que uma peça deste tipo tem nesta prancha, se tiver alguma. */
export function choiceIn(level: ChoiceRules, kind: PieceKind): ChoiceId | undefined {
  return CHOICE_IDS.find((id) => CHOICES[id].kind === kind && CHOICES[id].open(level))
}

/** O que está escolhido numa peça. */
export function chosen<K extends ChoiceId>(node: Partial<Choices>, id: K): Choices[K] {
  return node[id] ?? CHOICES[id].options[0]
}

export const balanceOf = (node: Pick<PieceNode, 'balance'>): Balance => chosen(node, 'balance')

/**
 * O aplicativo insiste na hora, sem pausa? É só aí que a repetição é um problema a contar pro
 * jogador: com pausa ela vem em ondas que um banco com sobra esvazia, e é o que salva os pedidos.
 */
export const insistsNow = (design: Design): boolean => design.nodes.some((n) => n.kind === 'client' && chosen(n, 'retry') === 'now')

/** Memória de uma máquina, em MB. */
export function memoryOf(m: Machine): number {
  return m.gb * 1000
}

/** Quantos ms uma vCPU leva pra dar conta de `mb` numa função. */
export function cpuMs(mb: number, speed: number): number {
  return (mb / speed) * 1000
}

/** Quantos ms de núcleo um pedido ocupa num servidor ou num banco, pelo peso dele na prancha. */
export function workMs(at: PieceKind, asked: ReqKind, packets: NonNullable<Level['packets']>): number {
  const { mb = 0, scan = mb } = packets[asked] ?? {}
  if (at === 'server') return cpuMs(mb, SPEED.handle)
  return asked === 'read' ? cpuMs(scan, SPEED.read) : cpuMs(mb, SPEED.write)
}

/**
 * Os números de uma peça: no tamanho dela (modo básico) ou na máquina dela (prancha do
 * modo avançado, que traz os pesos dos pacotes).
 */
export function specOf(node: Pick<PieceNode, 'kind' | 'size' | 'machine'>, packets?: Level['packets']): PieceSpec {
  const base = SPECS[node.kind]
  if (packets && usesMachine(node.kind)) {
    const m = machineOf(node)
    // Não há sala de espera com lugares contados: quem limita a espera é a memória.
    const spec = { ...base, cost: machineCost(node.kind, m.id), slots: m.vcpu, queue: Infinity }
    // O cache guarda respostas de leitura: cabem tantas quantas a memória comportar.
    if (node.kind === 'cache' && packets.read) spec.cap = Math.max(1, Math.floor(memoryOf(m) / packets.read.mb))
    return spec
  }
  const size = sizeOf(node)
  if (size === 1 || !canResize(node.kind)) return base
  return { ...base, slots: base.slots * size, queue: base.queue * size, cost: costAt(node.kind, size) }
}
