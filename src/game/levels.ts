import type { Design, Level, MachineId, PieceKind, PieceNode, Size, Wire } from '../engine/types.ts'

/**
 * As pranchas do jogo. Cada uma é só dado: o que já vem desenhado, o tráfego do
 * ensaio, o que quebra no meio e o que o projeto precisa cumprir.
 *
 * Os números foram calibrados contra os testes em `levels.test.ts`: toda prancha
 * tem uma solução de referência que passa, o desenho inicial reprova e os atalhos
 * mais óbvios (peça a menos, ligação pela metade) também reprovam.
 *
 * Os textos de cada prancha (título, briefing, rótulo das fases, dicas, lição) ficam
 * em `src/i18n`, um conjunto por idioma, guardados pelo mesmo `id`.
 */

/** As pranchas do projeto PãoJá. A ordem aqui é a ordem no jogo. */
export const PROJECT_IDS = [
  'no-ar',
  'maquina-maior',
  'saiu-no-jornal',
  'pane-as-seis',
  'cardapio',
  'nota-fiscal',
  'foto-de-pao',
  'banco-tropecou',
  'dia-das-maes',
  'robo-na-porta',
  'parceiro-travou',
] as const

/** As entrevistas: casos clássicos de entrevista de projeto de sistemas. */
export const CASE_IDS = ['encurtador', 'notificacoes', 'video'] as const

export type CaseId = (typeof CASE_IDS)[number]

/** As etapas de cada entrevista, em ordem. */
export const STAGE_IDS = [
  'encurtador-1',
  'encurtador-2',
  'encurtador-3',
  'notificacoes-1',
  'notificacoes-2',
  'notificacoes-3',
  'video-1',
  'video-2',
  'video-3',
] as const

/**
 * As pranchas do modo avançado, que abre pra quem aprovou todas as pranchas do projeto.
 * Cada uma é um desafio solto, de um cliente diferente, e usa o catálogo de máquinas
 * (CPU e memória) no lugar dos tamanhos P, M e G: dá pra fazer a conta antes de testar.
 */
export const ADVANCED_IDS = ['laboratorio', 'embarque', 'matricula', 'ultimo-dia', 'deploy'] as const

export type AdvancedId = (typeof ADVANCED_IDS)[number]

/** Toda folha que se joga: prancha do projeto, etapa de entrevista ou prancha avançada. Os textos são guardados por este id. */
export type LevelId = (typeof PROJECT_IDS)[number] | (typeof STAGE_IDS)[number] | AdvancedId

/**
 * Os níveis do jogo, como numa carreira: cada um junta pranchas da mesma dificuldade e
 * traz peças novas. Terminar a última prancha de um nível sobe o jogador pro seguinte.
 */
export const TIERS = ['tutorial', 'junior', 'pleno', 'senior'] as const

export type Tier = (typeof TIERS)[number]

/** Uma prancha do projeto: os dados do motor, com um `id` que tem texto em todo idioma. */
export interface ProjectLevel extends Level {
  kind: 'project'
  id: LevelId
  tier: Tier
}

/**
 * Uma etapa de entrevista. As etapas de um caso compartilham o desenho: cada uma é uma
 * pergunta de seguimento ("e se um link viralizar?") feita sobre o que já foi montado.
 * Por isso todas começam do mesmo jeito e liberam as mesmas peças; o que muda é o
 * tráfego, o que quebra no meio e o que o projeto precisa cumprir.
 */
export interface CaseStage extends Level {
  kind: 'case'
  id: LevelId
  case: CaseId
}

/**
 * Uma prancha do modo avançado. Traz o peso de cada tipo de pedido (é o que liga o
 * catálogo de máquinas no motor) e o quanto o tempo e o custo pesam na nota: num sistema
 * em que a resposta rápida é tudo, o tempo pesa mais; num que roda em lote, o custo.
 */
export interface AdvancedLevel extends Level {
  kind: 'advanced'
  id: AdvancedId
  packets: NonNullable<Level['packets']>
  /** As duas partes da nota. Somam 1. */
  weights: { time: number; cost: number }
}

export type GameLevel = ProjectLevel | CaseStage | AdvancedLevel

/** Peça que já vem na prancha. `tag` é a letra do nome: p('server', 2, …, 'B') → "Servidor B". */
function p(kind: PieceKind, n: number, x: number, y: number, tag = '', size: Size = 1): PieceNode {
  return { id: `${kind}-${n}`, kind, tag, x, y, fixed: true, ...(size > 1 ? { size } : {}) }
}

/** Servidor que já vem na prancha numa máquina comprada: não dá pra trocar nem remover. */
function owned(n: number, x: number, y: number, tag: string, machine: MachineId): PieceNode {
  return { ...p('server', n, x, y, tag), machine, locked: true }
}

function w(from: string, to: string): Wire {
  return { id: `${from}>${to}`, from, to }
}

function design(nodes: PieceNode[], wires: [string, string][]): Design {
  return { nodes, wires: wires.map(([a, b]) => w(a, b)) }
}

const USERS = 'client-1'

/** Poucos itens concentram quase todos os acessos ao cardápio. */
const MENU = { count: 40, skew: 1.15 }
/** As consultas do aeroporto são sempre dos mesmos poucos voos. */
const FLIGHTS = { count: 6, skew: 0.8 }
/** São sempre as mesmas dez fotos. */
const PHOTOS = { count: 10, skew: 0.6 }
/** O robô varre o cardápio inteiro, item por item: quase nada do que ele pede está no cache. */
const WHOLE_MENU = { count: 400, skew: 0 }

export const LEVELS: ProjectLevel[] = [
  {
    // Colocar o site no ar: usuários, um servidor, um banco.
    id: 'no-ar',
    number: 1,
    kind: 'project',
    tier: 'tutorial',
    seed: 11,
    duration: 15,
    drain: 7,
    traffic: { [USERS]: [{ kind: 'read', rate: [[0, 2]], keys: MENU }] },
    events: [],
    phases: [{ from: 0, to: 15, tone: 'calm' }],
    requirements: [{ type: 'success', min: 0.99 }],
    inventory: { server: 1, db: 1 },
    preset: design([p('client', 1, 40, 300)], []),
  },
  {
    // O movimento triplica e não há peça nova: a saída é uma máquina maior (escala vertical).
    id: 'maquina-maior',
    number: 2,
    kind: 'project',
    tier: 'tutorial',
    seed: 17,
    duration: 24,
    drain: 7,
    traffic: { [USERS]: [{ kind: 'read', rate: [[0, 2], [4, 2], [9, 6], [24, 6]], keys: MENU }] },
    events: [],
    phases: [
      { from: 0, to: 4, tone: 'calm' },
      { from: 4, to: 24, tone: 'peak' },
    ],
    requirements: [
      { type: 'success', min: 0.97 },
      { type: 'budget', max: 560 },
    ],
    inventory: { lb: 1, server: 2 },
    resize: true,
    preset: design(
      [p('client', 1, 40, 300), p('server', 1, 480, 300, 'A'), p('db', 1, 920, 300)],
      [[USERS, 'server-1'], ['server-1', 'db-1']],
    ),
  },
  {
    // Pico maior do que a máquina grande aguenta pelo preço: os servidores crescem na
    // horizontal, atrás de um balanceador. E o banco, que guarda os dados, cresce na vertical.
    id: 'saiu-no-jornal',
    number: 3,
    kind: 'project',
    tier: 'junior',
    seed: 23,
    duration: 26,
    drain: 7,
    traffic: { [USERS]: [{ kind: 'read', rate: [[0, 3], [5, 3], [11, 12], [26, 12]], keys: MENU }] },
    events: [],
    phases: [
      { from: 0, to: 5, tone: 'calm' },
      { from: 5, to: 26, tone: 'peak' },
    ],
    requirements: [
      { type: 'success', min: 0.97 },
      { type: 'budget', max: 900 },
    ],
    inventory: { server: 3, lb: 1 },
    resize: true,
    preset: design(
      [p('client', 1, 40, 300), p('server', 1, 480, 300, 'A'), p('db', 1, 920, 300)],
      [[USERS, 'server-1'], ['server-1', 'db-1']],
    ),
  },
  {
    // Um servidor cai no meio do movimento: folga pra falhar.
    id: 'pane-as-seis',
    number: 4,
    kind: 'project',
    tier: 'junior',
    seed: 37,
    duration: 26,
    drain: 7,
    traffic: { [USERS]: [{ kind: 'read', rate: [[0, 6]], keys: MENU }] },
    events: [{ at: 10, type: 'crash', target: { kind: 'server', pick: 'busiest' } }],
    phases: [
      { from: 0, to: 10, tone: 'calm' },
      { from: 10, to: 26, tone: 'chaos' },
    ],
    requirements: [
      { type: 'success', min: 0.94 },
      { type: 'budget', max: 560 },
    ],
    inventory: { server: 2 },
    resize: true,
    preset: design(
      [
        p('client', 1, 40, 300),
        p('lb', 1, 260, 300),
        // O servidor A é um M: faz a maior parte do trabalho, e é ele que cai.
        p('server', 1, 480, 220, 'A', 2),
        p('server', 2, 480, 380, 'B'),
        p('db', 1, 920, 300),
      ],
      [[USERS, 'lb-1'], ['lb-1', 'server-1'], ['lb-1', 'server-2'], ['server-1', 'db-1'], ['server-2', 'db-1']],
    ),
  },
  {
    // O gargalo é o banco, e quase todo mundo pede os mesmos itens: cache.
    id: 'cardapio',
    number: 5,
    kind: 'project',
    tier: 'pleno',
    seed: 41,
    duration: 28,
    drain: 7,
    traffic: { [USERS]: [{ kind: 'read', rate: [[0, 4], [4, 4], [12, 14], [28, 14]], keys: MENU }] },
    events: [],
    phases: [
      { from: 0, to: 4, tone: 'calm' },
      { from: 4, to: 28, tone: 'peak' },
    ],
    requirements: [
      { type: 'success', min: 0.97 },
      { type: 'p95', max: 2500 },
      { type: 'budget', max: 700 },
    ],
    // A folha começa em branco, com tudo o que já se aprendeu na lista: o cache é uma peça entre várias.
    inventory: { lb: 1, server: 5, db: 1, cache: 1 },
    resize: true,
    preset: design([p('client', 1, 40, 300)], []),
  },
  {
    // Trabalho lento em rajada: fila e workers.
    id: 'nota-fiscal',
    number: 6,
    kind: 'project',
    tier: 'pleno',
    seed: 53,
    duration: 26,
    drain: 7,
    traffic: {
      [USERS]: [
        { kind: 'read', rate: [[0, 4]], keys: MENU },
        { kind: 'job', rate: [[0, 0], [6, 0], [6, 2.5], [14, 2.5], [14, 0]] },
      ],
    },
    events: [],
    phases: [
      { from: 0, to: 6, tone: 'calm' },
      { from: 6, to: 14, tone: 'peak' },
      { from: 14, to: 26, tone: 'calm' },
    ],
    requirements: [
      { type: 'success', min: 0.97 },
      { type: 'jobs', min: 1 },
      // O cardápio tem que seguir rápido durante a rajada: é o que separa a fila de só pôr mais servidor.
      { type: 'p95', max: 2500, kinds: ['read'] },
      { type: 'budget', max: 660 },
    ],
    // Em branco, com tudo o que já se aprendeu na lista. Servidores a mais também seguram a rajada; a fila sai mais barata.
    inventory: { lb: 1, server: 5, db: 1, cache: 1, queue: 1, worker: 3 },
    resize: true,
    preset: design([p('client', 1, 40, 300)], []),
  },
  {
    // Arquivos estáticos ocupando os servidores: CDN.
    id: 'foto-de-pao',
    number: 7,
    kind: 'project',
    tier: 'pleno',
    seed: 67,
    duration: 26,
    drain: 7,
    traffic: {
      [USERS]: [
        { kind: 'read', rate: [[0, 4]], keys: MENU },
        { kind: 'static', rate: [[0, 4], [4, 4], [10, 12], [26, 12]], keys: PHOTOS },
      ],
    },
    events: [],
    phases: [
      { from: 0, to: 4, tone: 'calm' },
      { from: 4, to: 26, tone: 'peak' },
    ],
    requirements: [
      { type: 'success', min: 0.97 },
      { type: 'budget', max: 500 },
    ],
    // Em branco, com tudo o que já se aprendeu na lista. O cache guarda cópia como a CDN, mas não serve arquivo.
    inventory: { cdn: 1, lb: 1, server: 5, db: 1, cache: 1, queue: 1, worker: 3 },
    resize: true,
    preset: design([p('client', 1, 40, 300)], []),
  },
  {
    // O banco principal cai: réplica e failover.
    id: 'banco-tropecou',
    number: 8,
    kind: 'project',
    tier: 'senior',
    seed: 71,
    duration: 28,
    drain: 7,
    traffic: {
      [USERS]: [
        { kind: 'read', rate: [[0, 5]], keys: MENU },
        { kind: 'write', rate: [[0, 1.5]] },
      ],
    },
    events: [{ at: 12, type: 'crash', target: { id: 'db-1' } }],
    phases: [
      { from: 0, to: 12, tone: 'calm' },
      { from: 12, to: 28, tone: 'chaos' },
    ],
    requirements: [
      { type: 'success', min: 0.9 },
      { type: 'budget', max: 700 },
    ],
    // Nada pra comprar: a réplica já está na folha, só que ligada errado.
    inventory: {},
    resize: true,
    preset: design(
      [
        p('client', 1, 40, 300),
        p('lb', 1, 260, 300),
        p('server', 1, 480, 160, 'A'),
        p('server', 2, 480, 300, 'B'),
        p('server', 3, 480, 440, 'C'),
        p('db', 1, 920, 200),
        p('replica', 1, 920, 400),
      ],
      // A réplica veio ligada errado, em dois pontos: o banco não replica pra ela (então
      // ela não tem os dados), e o servidor C não está ligado nela.
      [
        [USERS, 'lb-1'],
        ['lb-1', 'server-1'],
        ['lb-1', 'server-2'],
        ['lb-1', 'server-3'],
        ['server-1', 'db-1'],
        ['server-2', 'db-1'],
        ['server-3', 'db-1'],
        ['server-1', 'replica-1'],
        ['server-2', 'replica-1'],
      ],
    ),
  },
  {
    // Tudo junto, com orçamento justo e uma queda no pior momento.
    id: 'dia-das-maes',
    number: 9,
    kind: 'project',
    tier: 'senior',
    seed: 89,
    duration: 32,
    drain: 7,
    traffic: {
      [USERS]: [
        { kind: 'read', rate: [[0, 3], [6, 3], [14, 12], [32, 12]], keys: MENU },
        { kind: 'static', rate: [[0, 3], [6, 3], [14, 10], [32, 10]], keys: PHOTOS },
        { kind: 'write', rate: [[0, 0.5], [6, 0.5], [14, 1.5], [32, 1.5]] },
        { kind: 'job', rate: [[0, 0], [8, 0], [8, 2], [18, 2], [18, 0]] },
      ],
    },
    events: [{ at: 18, type: 'crash', target: { kind: 'server', pick: 'busiest' } }],
    phases: [
      { from: 0, to: 6, tone: 'calm' },
      { from: 6, to: 18, tone: 'peak' },
      { from: 18, to: 32, tone: 'chaos' },
    ],
    requirements: [
      { type: 'success', min: 0.97 },
      { type: 'jobs', min: 1 },
      { type: 'budget', max: 960 },
    ],
    inventory: { lb: 1, server: 3, cache: 1, cdn: 1, queue: 1, worker: 3 },
    resize: true,
    preset: design(
      [p('client', 1, 40, 300), p('server', 1, 480, 300, 'A'), p('db', 1, 920, 260)],
      [[USERS, 'server-1'], ['server-1', 'db-1']],
    ),
  },
  {
    // Robô na porta: um robô varre o cardápio inteiro, 14 pedidos por segundo saindo de um
    // endereço só. Quase nada do que ele pede está no cache, então cai tudo nos servidores
    // e no banco, e os clientes ficam sem resposta. Crescer pra aguentar o robô não cabe no
    // orçamento: o limitador de taxa, na entrada, corta o excesso dele por R$ 60.
    kind: 'project',
    id: 'robo-na-porta',
    tier: 'senior',
    number: 10,
    seed: 173,
    duration: 26,
    drain: 7,
    traffic: {
      [USERS]: [
        { kind: 'read', rate: [[0, 5]], keys: MENU },
        { kind: 'write', rate: [[0, 1]] },
        { kind: 'read', rate: [[0, 0], [8, 0], [9, 14], [26, 14]], keys: WHOLE_MENU, bot: true },
      ],
    },
    events: [],
    phases: [
      { from: 0, to: 8, tone: 'calm' },
      { from: 8, to: 26, tone: 'chaos' },
    ],
    requirements: [
      { type: 'success', min: 0.98 },
      { type: 'budget', max: 720 },
    ],
    inventory: { limiter: 1, server: 3, cdn: 1, replica: 1 },
    resize: true,
    // A entrada fica mais pra direita que nas outras pranchas: sobra lugar pro limitador
    // entre os usuários e o balanceador.
    preset: design(
      [
        p('client', 1, 40, 300),
        p('lb', 1, 380, 300),
        p('server', 1, 580, 100, 'A'),
        p('server', 2, 580, 280, 'B'),
        p('server', 3, 580, 460, 'C'),
        p('cache', 1, 780, 40),
        p('db', 1, 980, 300),
      ],
      [
        [USERS, 'lb-1'],
        ['lb-1', 'server-1'],
        ['lb-1', 'server-2'],
        ['lb-1', 'server-3'],
        ['server-1', 'cache-1'],
        ['server-2', 'cache-1'],
        ['server-3', 'cache-1'],
        ['server-1', 'db-1'],
        ['server-2', 'db-1'],
        ['server-3', 'db-1'],
      ],
    ),
  },
  {
    // O parceiro travou: toda compra passa pelo parceiro de pagamento antes de ser gravada.
    // Aos 10 s ele fica lento, e cada compra prende uma vaga do servidor por 5 s. As vagas
    // acabam, e até quem só queria ver o cardápio fica sem resposta. O disjuntor para de
    // esperar: a compra falha rápido e o resto do site continua no ar.
    kind: 'project',
    id: 'parceiro-travou',
    tier: 'senior',
    number: 11,
    seed: 179,
    duration: 26,
    drain: 7,
    traffic: {
      [USERS]: [
        { kind: 'read', rate: [[0, 4]], keys: MENU },
        { kind: 'write', rate: [[0, 1.5]] },
      ],
    },
    events: [{ at: 10, type: 'slow', target: { id: 'partner-1' }, recoverAfter: 6 }],
    phases: [
      { from: 0, to: 10, tone: 'calm' },
      { from: 10, to: 16, tone: 'chaos' },
      { from: 16, to: 26, tone: 'calm' },
    ],
    requirements: [
      { type: 'success', min: 0.99, kinds: ['read'] },
      // Enquanto o parceiro está lento as compras falham mesmo: o que se pede é que voltem depois.
      { type: 'success', min: 0.6, kinds: ['write'] },
      { type: 'budget', max: 620 },
    ],
    inventory: { breaker: 1, server: 3, cache: 1 },
    resize: true,
    preset: design(
      [
        p('client', 1, 40, 300),
        p('lb', 1, 260, 300),
        p('server', 1, 480, 100, 'A'),
        p('server', 2, 480, 280, 'B'),
        p('server', 3, 480, 460, 'C'),
        p('db', 1, 920, 440),
        p('partner', 1, 920, 100),
      ],
      [
        [USERS, 'lb-1'],
        ['lb-1', 'server-1'],
        ['lb-1', 'server-2'],
        ['lb-1', 'server-3'],
        ['server-1', 'db-1'],
        ['server-2', 'db-1'],
        ['server-3', 'db-1'],
        ['server-1', 'partner-1'],
        ['server-2', 'partner-1'],
        ['server-3', 'partner-1'],
      ],
    ),
  },
]

// ───────────── entrevistas ─────────────

/**
 * O que toda etapa de entrevista tem: a folha começa só com os usuários, toda peça está
 * liberada (como num quadro branco) e as máquinas mudam de tamanho. Quem limita é o orçamento.
 */
const INTERVIEW = {
  preset: design([p('client', 1, 40, 300)], []),
  inventory: { cdn: 1, lb: 1, server: 6, cache: 1, db: 1, replica: 1, queue: 1, worker: 3 },
  resize: true,
} satisfies Pick<Level, 'preset' | 'inventory' | 'resize'>

/** Links encurtados: muitos links, e poucos concentram quase todos os acessos. */
const LINKS = { count: 300, skew: 1.05 }
/** O link (ou o vídeo) que viralizou: um só, aberto por todo mundo. */
const VIRAL = { count: 1, skew: 0 }

/** Notificações: a campanha vai até o worker de sobra, então o estoque tem um worker a mais. */
const NOTIFIER = { ...INTERVIEW, inventory: { ...INTERVIEW.inventory, worker: 4 } } satisfies Pick<Level, 'preset' | 'inventory' | 'resize'>
/** A caixa de avisos de cada pessoa: muita gente, e cada um olha a sua. */
const INBOXES = { count: 200, skew: 0.9 }
/** Os avisos de sempre, e aos 6 s a campanha: 5 por segundo durante 5 segundos. */
const CAMPAIGN: [number, number][] = [[0, 1.2], [6, 1.2], [6, 5], [11, 5], [11, 1.2], [24, 1.2]]

/** O catálogo de vídeos: uns poucos concentram boa parte das visualizações. */
const VIDEOS = { count: 60, skew: 1 }
/** Os envios de sempre, e aos 12 s uma onda: 4 por segundo durante 4 segundos. */
const UPLOADS: [number, number][] = [[0, 0.3], [12, 0.3], [12, 4], [16, 4], [16, 0.3], [24, 0.3]]

export const CASES: Record<CaseId, CaseStage[]> = {
  encurtador: [
    {
      // O básico: muita leitura, pouca gravação. Servidores sem estado atrás de um balanceador.
      ...INTERVIEW,
      kind: 'case',
      case: 'encurtador',
      id: 'encurtador-1',
      number: 1,
      seed: 101,
      duration: 24,
      drain: 7,
      traffic: {
        [USERS]: [
          { kind: 'read', rate: [[0, 2], [4, 2], [9, 6], [24, 6]], keys: LINKS },
          { kind: 'write', rate: [[0, 0.2], [4, 0.2], [9, 0.6], [24, 0.6]] },
        ],
      },
      events: [],
      phases: [
        { from: 0, to: 4, tone: 'calm' },
        { from: 4, to: 24, tone: 'peak' },
      ],
      requirements: [
        { type: 'success', min: 0.99 },
        { type: 'budget', max: 560 },
      ],
    },
    {
      // Um link viralizou: todo mundo abre o mesmo. Cache na frente do banco.
      ...INTERVIEW,
      kind: 'case',
      case: 'encurtador',
      id: 'encurtador-2',
      number: 2,
      seed: 103,
      duration: 26,
      drain: 7,
      traffic: {
        [USERS]: [
          { kind: 'read', rate: [[0, 6]], keys: LINKS },
          { kind: 'write', rate: [[0, 0.6]] },
          { kind: 'read', rate: [[0, 0], [6, 0], [11, 7], [26, 7]], keys: VIRAL },
        ],
      },
      events: [],
      phases: [
        { from: 0, to: 6, tone: 'calm' },
        { from: 6, to: 26, tone: 'peak' },
      ],
      requirements: [
        { type: 'success', min: 0.99 },
        { type: 'budget', max: 640 },
      ],
    },
    {
      // O banco caiu: réplica pronta pra assumir. O cache segura boa parte dos acessos enquanto isso.
      ...INTERVIEW,
      kind: 'case',
      case: 'encurtador',
      id: 'encurtador-3',
      number: 3,
      seed: 107,
      duration: 26,
      drain: 7,
      traffic: {
        [USERS]: [
          { kind: 'read', rate: [[0, 6]], keys: LINKS },
          { kind: 'write', rate: [[0, 0.6]] },
        ],
      },
      events: [{ at: 10, type: 'crash', target: { id: 'db-1' } }],
      phases: [
        { from: 0, to: 10, tone: 'calm' },
        { from: 10, to: 26, tone: 'chaos' },
      ],
      requirements: [
        { type: 'success', min: 0.95, kinds: ['read'] },
        { type: 'success', min: 0.75, kinds: ['write'] },
        { type: 'budget', max: 800 },
      ],
    },
  ],
  notificacoes: [
    {
      // O básico: mandar um aviso é lento. Fila e workers, pra o servidor responder na hora
      // e a consulta à caixa de avisos não esperar atrás de um envio.
      ...NOTIFIER,
      kind: 'case',
      case: 'notificacoes',
      id: 'notificacoes-1',
      number: 1,
      seed: 131,
      duration: 24,
      drain: 10,
      traffic: {
        [USERS]: [
          { kind: 'read', rate: [[0, 2], [4, 2], [9, 4], [24, 4]], keys: INBOXES },
          { kind: 'job', rate: [[0, 0.4], [4, 0.4], [9, 1.2], [24, 1.2]] },
        ],
      },
      events: [],
      phases: [
        { from: 0, to: 4, tone: 'calm' },
        { from: 4, to: 24, tone: 'peak' },
      ],
      requirements: [
        { type: 'success', min: 0.99 },
        { type: 'jobs', min: 0.95 },
        { type: 'p95', max: 2500, kinds: ['read'] },
        { type: 'budget', max: 630 },
      ],
    },
    {
      // A campanha: em 5 segundos entram uns 20 avisos a mais que o normal. A fila absorve,
      // e o que decide é se os workers esvaziam a tempo: dois não dão, três dão.
      ...NOTIFIER,
      kind: 'case',
      case: 'notificacoes',
      id: 'notificacoes-2',
      number: 2,
      seed: 137,
      duration: 24,
      drain: 10,
      traffic: {
        [USERS]: [
          { kind: 'read', rate: [[0, 4]], keys: INBOXES },
          { kind: 'job', rate: CAMPAIGN },
        ],
      },
      events: [],
      phases: [
        { from: 0, to: 6, tone: 'calm' },
        { from: 6, to: 11, tone: 'peak' },
        { from: 11, to: 24, tone: 'calm' },
      ],
      requirements: [
        { type: 'success', min: 0.99 },
        { type: 'jobs', min: 0.95 },
        { type: 'p95', max: 2500, kinds: ['read'] },
        { type: 'budget', max: 850 },
      ],
    },
    {
      // Um worker cai no meio da campanha. As tarefas dele voltam pra fila: nada se perde,
      // mas agora falta braço pra esvaziar a tempo. Folga de worker.
      ...NOTIFIER,
      kind: 'case',
      case: 'notificacoes',
      id: 'notificacoes-3',
      number: 3,
      seed: 139,
      duration: 24,
      drain: 10,
      traffic: {
        [USERS]: [
          { kind: 'read', rate: [[0, 4]], keys: INBOXES },
          { kind: 'job', rate: CAMPAIGN },
        ],
      },
      events: [{ at: 9, type: 'crash', target: { kind: 'worker', pick: 'busiest' } }],
      phases: [
        { from: 0, to: 6, tone: 'calm' },
        { from: 6, to: 9, tone: 'peak' },
        { from: 9, to: 24, tone: 'chaos' },
      ],
      requirements: [
        { type: 'success', min: 0.99 },
        { type: 'jobs', min: 0.95 },
        { type: 'p95', max: 2500, kinds: ['read'] },
        { type: 'budget', max: 950 },
      ],
    },
  ],
  video: [
    {
      // O básico: dois caminhos. Assistir é arquivo estático (CDN). Enviar é trabalho pesado,
      // que chega em onda (fila e workers): sem a fila, a onda trava os servidores.
      ...INTERVIEW,
      kind: 'case',
      case: 'video',
      id: 'video-1',
      number: 1,
      seed: 151,
      duration: 24,
      drain: 10,
      traffic: {
        [USERS]: [
          { kind: 'static', rate: [[0, 4], [4, 4], [9, 9], [24, 9]], keys: VIDEOS },
          { kind: 'read', rate: [[0, 1.5], [4, 1.5], [9, 3], [24, 3]], keys: VIDEOS },
          { kind: 'job', rate: UPLOADS },
        ],
      },
      events: [],
      phases: [
        { from: 0, to: 4, tone: 'calm' },
        { from: 4, to: 12, tone: 'peak' },
        { from: 12, to: 16, tone: 'chaos' },
        { from: 16, to: 24, tone: 'peak' },
      ],
      requirements: [
        { type: 'success', min: 0.99 },
        { type: 'jobs', min: 0.95 },
        { type: 'budget', max: 690 },
      ],
    },
    {
      // Um vídeo viralizou: o arquivo a CDN absorve sozinha, mas a página dele cai nos
      // servidores e no banco. Cache. Mais um servidor também aguentaria, mas estoura o orçamento.
      ...INTERVIEW,
      kind: 'case',
      case: 'video',
      id: 'video-2',
      number: 2,
      seed: 157,
      duration: 24,
      drain: 10,
      traffic: {
        [USERS]: [
          { kind: 'static', rate: [[0, 9]], keys: VIDEOS },
          { kind: 'read', rate: [[0, 3]], keys: VIDEOS },
          { kind: 'job', rate: UPLOADS },
          { kind: 'static', rate: [[0, 0], [6, 0], [10, 8], [24, 8]], keys: VIRAL },
          { kind: 'read', rate: [[0, 0], [6, 0], [10, 5], [24, 5]], keys: VIRAL },
        ],
      },
      events: [],
      phases: [
        { from: 0, to: 6, tone: 'calm' },
        { from: 6, to: 24, tone: 'peak' },
      ],
      requirements: [
        { type: 'success', min: 0.98 },
        { type: 'jobs', min: 0.95 },
        { type: 'budget', max: 740 },
      ],
    },
    {
      // Com o vídeo viral no ar, o servidor mais ocupado cai. Com dois servidores, é perder
      // metade: folga pra perder um.
      ...INTERVIEW,
      kind: 'case',
      case: 'video',
      id: 'video-3',
      number: 3,
      seed: 163,
      duration: 24,
      drain: 10,
      traffic: {
        [USERS]: [
          { kind: 'static', rate: [[0, 9]], keys: VIDEOS },
          { kind: 'read', rate: [[0, 3]], keys: VIDEOS },
          { kind: 'job', rate: UPLOADS },
          { kind: 'static', rate: [[0, 8]], keys: VIRAL },
          { kind: 'read', rate: [[0, 5]], keys: VIRAL },
        ],
      },
      events: [{ at: 10, type: 'crash', target: { kind: 'server', pick: 'busiest' } }],
      phases: [
        { from: 0, to: 10, tone: 'peak' },
        { from: 10, to: 24, tone: 'chaos' },
      ],
      requirements: [
        { type: 'success', min: 0.97 },
        { type: 'jobs', min: 0.95 },
        { type: 'budget', max: 940 },
      ],
    },
  ],
}

/**
 * As contas do começo da entrevista: o resultado certo e quanto pode errar pra mais ou
 * pra menos (2 quer dizer "metade até o dobro"). Em entrevista o que conta é a ordem de
 * grandeza, não a casa decimal.
 */
export interface Estimate {
  id: string
  answer: number
  tolerance: number
}

/** 80 milhões de links por mês, 10 acessos por link, 500 bytes por link, guardados por 5 anos. */
const MONTH = 30 * 24 * 3600
const DAY = 24 * 3600
export const ESTIMATES: Record<CaseId, Estimate[]> = {
  encurtador: [
    { id: 'writes', answer: 80e6 / MONTH, tolerance: 2 },
    { id: 'reads', answer: (10 * 80e6) / MONTH, tolerance: 2 },
    { id: 'storage', answer: (80e6 * 12 * 5 * 500) / 1e9, tolerance: 2 },
  ],
  // 5 milhões de avisos por dia; uma campanha manda 75 mil em 5 minutos; 200 bytes por aviso, guardados por 90 dias.
  notificacoes: [
    { id: 'sends', answer: 5e6 / DAY, tolerance: 2 },
    { id: 'campaign', answer: 75e3 / (5 * 60), tolerance: 2 },
    { id: 'storage', answer: (5e6 * 90 * 200) / 1e9, tolerance: 2 },
  ],
  // 40 milhões de visualizações e 1,3 milhão de envios por dia; 50 MB por vídeo (em TB por dia).
  video: [
    { id: 'views', answer: 40e6 / DAY, tolerance: 2 },
    { id: 'uploads', answer: 1.3e6 / DAY, tolerance: 2 },
    { id: 'storage', answer: (1.3e6 * 50) / 1e6, tolerance: 2 },
  ],
}

/** Cada pedido no ensaio de uma entrevista vale tantos pedidos de verdade. */
export const INTERVIEW_SCALE = 50

export const ADVANCED: AdvancedLevel[] = [
  {
    // Laboratório de fotos: revelar é tarefa pesada (fila e workers), a galeria é leitura
    // leve. O custo pesa mais que o tempo: ninguém fica olhando a foto ser revelada.
    // As fotos chegam em álbuns de 4. O álbum inteiro ocupa memória de uma vez (no servidor
    // que recebe, e no banco quando as 4 ficam prontas juntas), e enquanto ele passa as
    // visitas à galeria esperam a vez: é o que faz o tempo mudar de um desenho pro outro.
    kind: 'advanced',
    id: 'laboratorio',
    number: 1,
    seed: 225,
    duration: 24,
    drain: 12,
    traffic: {
      [USERS]: [
        { kind: 'read', rate: [[0, 3], [6, 3], [10, 6], [24, 6]] },
        { kind: 'job', rate: [[0, 0.5], [6, 0.5], [10, 1.5], [24, 1.5]], burst: 4 },
      ],
    },
    events: [],
    phases: [
      { from: 0, to: 6, tone: 'calm' },
      { from: 6, to: 24, tone: 'peak' },
    ],
    requirements: [
      { type: 'success', min: 0.99 },
      { type: 'jobs', min: 0.95 },
      // Sem cache, a visita espera no banco atrás de um álbum sendo gravado: uns 2,5 s.
      { type: 'p95', max: 3000, kinds: ['read'] },
      { type: 'budget', max: 1000 },
    ],
    inventory: { lb: 1, server: 3, cache: 1, db: 1, queue: 1, worker: 3 },
    packets: {
      read: { mb: 0.5, mem: 80 },
      job: { mb: 4, mem: 600 },
    },
    weights: { time: 0.3, cost: 0.7 },
    preset: design([p('client', 1, 40, 300)], []),
  },
  {
    // Portão de embarque: o contrário do laboratório. O passageiro está esperando a resposta,
    // então o tempo pesa mais que o custo. Um voo é remarcado e as consultas passam a chegar
    // em rajadas: quem tem núcleo livre responde na hora, quem não tem deixa esperando. E um
    // servidor cai no meio, então a conta dos núcleos é com uma máquina a menos.
    kind: 'advanced',
    id: 'embarque',
    number: 2,
    seed: 307,
    duration: 24,
    drain: 8,
    traffic: {
      [USERS]: [
        // As consultas de sempre, espaçadas: é o que aquece o cache antes da rajada.
        { kind: 'read', rate: [[0, 3]], keys: FLIGHTS },
        { kind: 'read', rate: [[0, 0], [8, 0], [9, 12], [20, 12], [24, 4]], keys: FLIGHTS, burst: 10 },
        { kind: 'write', rate: [[0, 1.5]] },
      ],
    },
    events: [{ at: 14, type: 'crash', target: { kind: 'server', pick: 'busiest' } }],
    phases: [
      { from: 0, to: 8, tone: 'calm' },
      { from: 8, to: 14, tone: 'peak' },
      { from: 14, to: 24, tone: 'chaos' },
    ],
    requirements: [
      // A queda leva junto o que estava no servidor: com quatro deles, uns 3% dos pedidos.
      { type: 'success', min: 0.95 },
      { type: 'p95', max: 3000, kinds: ['read'] },
      { type: 'budget', max: 2000 },
    ],
    inventory: { lb: 1, server: 4, cache: 1, db: 1 },
    packets: {
      read: { mb: 2, mem: 200 },
      write: { mb: 2, mem: 200 },
    },
    weights: { time: 0.7, cost: 0.3 },
    preset: design([p('client', 1, 40, 300)], []),
  },
  {
    // Dia de matrícula: as máquinas são as que a prefeitura já tem, uma grande e duas
    // pequenas, e não dá pra trocar. O rodízio simples manda um terço pra cada uma: as
    // pequenas afogam e a grande sobra. O ponderado divide pelos núcleos. O menos conexões
    // não sabe o tamanho de ninguém, e sozinho também não dá conta. Comprar mais um
    // servidor salva qualquer um dos dois, só que custa.
    kind: 'advanced',
    id: 'matricula',
    number: 3,
    seed: 501,
    duration: 24,
    drain: 8,
    traffic: {
      [USERS]: [
        { kind: 'static', rate: [[0, 5.2], [6, 5.2], [9, 13], [24, 13]] },
        { kind: 'write', rate: [[0, 0.8], [6, 0.8], [9, 2], [24, 2]] },
      ],
    },
    events: [],
    phases: [
      { from: 0, to: 6, tone: 'calm' },
      { from: 6, to: 24, tone: 'peak' },
    ],
    requirements: [
      { type: 'success', min: 0.99 },
      { type: 'p95', max: 2500 },
      { type: 'budget', max: 1500 },
    ],
    inventory: { lb: 1, server: 2, db: 1 },
    packets: {
      static: { mb: 6, mem: 150 },
      write: { mb: 1, mem: 100 },
    },
    weights: { time: 0.4, cost: 0.6 },
    preset: design([p('client', 1, 40, 300), owned(1, 480, 60, 'A', 'C8'), owned(2, 480, 240, 'B', 'C2'), owned(3, 480, 420, 'C', 'C2')], []),
  },
  {
    // Último dia: simulações leves misturadas com declarações pesadas, que o servidor
    // confere ali mesmo (mais de 2 s de núcleo). O rodízio empilha declarações num servidor
    // enquanto o vizinho está livre, e a simulação que cai ali espera. O menos conexões
    // desvia. Um servidor cai no meio: sem isso, uma máquina grande sozinha ganhava de
    // qualquer balanceador. Com a queda, a folga em máquinas pequenas sai mais barata, e é
    // o menos conexões que faz as pequenas funcionarem.
    kind: 'advanced',
    id: 'ultimo-dia',
    number: 4,
    seed: 412,
    duration: 24,
    drain: 8,
    traffic: {
      [USERS]: [
        { kind: 'static', rate: [[0, 4], [6, 4], [10, 8], [24, 8]] },
        { kind: 'job', rate: [[0, 0.75], [6, 0.75], [10, 1.5], [24, 1.5]] },
      ],
    },
    events: [{ at: 12, type: 'crash', target: { kind: 'server', pick: 'busiest' } }],
    phases: [
      { from: 0, to: 6, tone: 'calm' },
      { from: 6, to: 12, tone: 'peak' },
      { from: 12, to: 24, tone: 'chaos' },
    ],
    requirements: [
      { type: 'success', min: 0.95 },
      { type: 'p95', max: 1500, kinds: ['static'] },
      { type: 'budget', max: 1000 },
    ],
    inventory: { lb: 1, server: 6, db: 1 },
    packets: {
      static: { mb: 0.5, mem: 80 },
      job: { mb: 2, mem: 400 },
    },
    weights: { time: 0.5, cost: 0.5 },
    preset: design([p('client', 1, 40, 300)], []),
  },
  {
    // Deploy de sexta: o ponto fraco do menos conexões. Um servidor recebe uma versão com
    // defeito e passa 8 s devolvendo erro na hora. Como nunca acumula pedidos, parece o
    // mais livre, e o menos conexões manda bem mais que a parte dele pra lá. O rodízio dá
    // a cada servidor a mesma fatia: o estrago fica do tamanho de um servidor, e com mais
    // servidores a fatia diminui. A prancha já vem com o menos conexões escolhido.
    kind: 'advanced',
    id: 'deploy',
    number: 5,
    seed: 618,
    duration: 24,
    drain: 8,
    traffic: {
      [USERS]: [
        { kind: 'static', rate: [[0, 1.5], [6, 1.5], [10, 3], [24, 3]] },
        { kind: 'job', rate: [[0, 1.5], [6, 1.5], [10, 3], [24, 3]] },
      ],
    },
    events: [{ at: 10, type: 'fault', target: { kind: 'server', pick: 'busiest' }, recoverAfter: 8 }],
    phases: [
      { from: 0, to: 6, tone: 'calm' },
      { from: 6, to: 10, tone: 'peak' },
      { from: 10, to: 18, tone: 'chaos' },
      { from: 18, to: 24, tone: 'peak' },
    ],
    requirements: [
      // Com 5 servidores no rodízio, um quinto dos pedidos do trecho com defeito dá erro: uns 8% do total.
      { type: 'success', min: 0.91 },
      { type: 'p95', max: 2000, kinds: ['static'] },
      { type: 'budget', max: 1500 },
    ],
    inventory: { server: 6, db: 1 },
    packets: {
      static: { mb: 0.5, mem: 80 },
      job: { mb: 2, mem: 400 },
    },
    weights: { time: 0.5, cost: 0.5 },
    preset: design([p('client', 1, 40, 300), { ...p('lb', 1, 260, 300), balance: 'least' }], []),
  },
]

/** Toda folha que se joga: as pranchas, as etapas de entrevista e as pranchas avançadas. */
export const SHEETS: GameLevel[] = [...LEVELS, ...CASE_IDS.flatMap((id) => CASES[id]), ...ADVANCED]

export function levelById(id: string): GameLevel {
  return SHEETS.find((l) => l.id === id) ?? LEVELS[0]
}

/** As folhas da mesma trilha, em ordem: as pranchas do projeto, ou as etapas da mesma entrevista. */
export function trackOf(level: GameLevel): GameLevel[] {
  if (level.kind === 'case') return CASES[level.case]
  return level.kind === 'advanced' ? ADVANCED : LEVELS
}

/** Onde fica guardado o desenho: cada prancha tem o seu; as etapas de uma entrevista dividem um só. */
export function designKey(level: GameLevel): string {
  return level.kind === 'case' ? level.case : level.id
}
