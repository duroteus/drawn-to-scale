import type { Design, Level, MachineId, PieceKind, PieceNode, Requirement, Size, Wire } from '../engine/types.ts'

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
  'robo-na-porta',
  'parceiro-travou',
  'dia-das-maes',
] as const

/** As entrevistas: casos clássicos de entrevista de projeto de sistemas. */
export const CASE_IDS = ['encurtador', 'notificacoes', 'video', 'loja', 'feed', 'api'] as const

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
  'loja-1',
  'loja-2',
  'loja-3',
  'feed-1',
  'feed-2',
  'feed-3',
  'api-1',
  'api-2',
  'api-3',
] as const

/**
 * As pranchas do modo avançado, que abre pra quem aprovou todas as pranchas do projeto.
 * Cada uma é um desafio solto, de um cliente diferente, e usa o catálogo de máquinas
 * (CPU e memória) no lugar dos tamanhos P, M e G: dá pra fazer a conta antes de testar.
 */
export const ADVANCED_IDS = ['laboratorio', 'embarque', 'matricula', 'ultimo-dia', 'deploy', 'resultado', 'placar', 'rastreio', 'fechamento', 'rotas'] as const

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
/** Cada pessoa consulta a própria encomenda: quase nenhuma consulta se repete. */
const PARCELS = { count: 400, skew: 0 }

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
    // O banco principal cai no meio do pico: réplica e failover, num sistema montado do zero.
    // O pico pede balanceador e mais de um servidor (a máquina grande não cabe no orçamento),
    // o cache segura as consultas, e a réplica só salva se o banco replicar pra ela e todo
    // servidor conhecer os dois bancos.
    id: 'banco-tropecou',
    number: 8,
    kind: 'project',
    tier: 'senior',
    seed: 71,
    duration: 28,
    drain: 7,
    traffic: {
      [USERS]: [
        { kind: 'read', rate: [[0, 5], [4, 5], [9, 12], [28, 12]], keys: MENU },
        { kind: 'write', rate: [[0, 1.5], [4, 1.5], [9, 2.5], [28, 2.5]] },
      ],
    },
    // A folha começa em branco, então quem cai é "o banco principal", seja qual for o desenho.
    events: [{ at: 14, type: 'crash', target: { kind: 'db', pick: 'first' } }],
    phases: [
      { from: 0, to: 4, tone: 'calm' },
      { from: 4, to: 14, tone: 'peak' },
      { from: 14, to: 28, tone: 'chaos' },
    ],
    // Na troca do principal pela réplica, as compras falham por uns segundos: daí os 93%.
    requirements: [
      { type: 'success', min: 0.93 },
      { type: 'budget', max: 800 },
    ],
    inventory: { lb: 1, server: 4, cache: 1, db: 1, replica: 1 },
    resize: true,
    preset: design([p('client', 1, 40, 300)], []),
  },
  {
    // Robô na porta, bem na hora do pico: um robô varre o cardápio inteiro, 14 pedidos por
    // segundo saindo de um endereço só. Quase nada do que ele pede está no cache, então cai
    // tudo nos servidores e no banco. A folha começa em branco: o sistema tem que aguentar
    // o pico dos clientes, e crescer pra aguentar também o robô não cabe no orçamento. O
    // limitador de taxa, na entrada, corta o excesso dele por R$ 60. A CDN e a réplica estão
    // na lista, mas não resolvem: o robô não pede arquivo, e o problema não é o banco cair.
    kind: 'project',
    id: 'robo-na-porta',
    tier: 'senior',
    number: 9,
    seed: 173,
    duration: 26,
    drain: 7,
    traffic: {
      [USERS]: [
        { kind: 'read', rate: [[0, 5], [4, 5], [9, 10], [26, 10]], keys: MENU },
        { kind: 'write', rate: [[0, 1]] },
        { kind: 'read', rate: [[0, 0], [8, 0], [9, 14], [26, 14]], keys: WHOLE_MENU, bot: true },
      ],
    },
    events: [],
    phases: [
      { from: 0, to: 4, tone: 'calm' },
      { from: 4, to: 8, tone: 'peak' },
      { from: 8, to: 26, tone: 'chaos' },
    ],
    requirements: [
      { type: 'success', min: 0.96 },
      { type: 'budget', max: 700 },
    ],
    inventory: { limiter: 1, lb: 1, server: 4, cache: 1, cdn: 1, db: 1, replica: 1 },
    resize: true,
    preset: design([p('client', 1, 40, 300)], []),
  },
  {
    // O parceiro travou, no meio do movimento: toda compra passa pelo parceiro de pagamento
    // antes de ser gravada. Aos 10 s ele fica lento, e cada compra prende uma vaga do
    // servidor por 5 s. As vagas acabam, e até quem só queria ver o cardápio fica sem
    // resposta. A folha começa só com os usuários e o parceiro (que é de fora): o sistema
    // tem que aguentar o pico, e o disjuntor para de esperar o parceiro, pra compra falhar
    // rápido e o resto do site continuar no ar.
    kind: 'project',
    id: 'parceiro-travou',
    tier: 'senior',
    number: 10,
    seed: 179,
    duration: 26,
    drain: 7,
    traffic: {
      [USERS]: [
        { kind: 'read', rate: [[0, 4], [4, 4], [9, 9], [26, 9]], keys: MENU },
        { kind: 'write', rate: [[0, 2]] },
      ],
    },
    events: [{ at: 10, type: 'slow', target: { id: 'partner-1' }, recoverAfter: 6 }],
    phases: [
      { from: 0, to: 4, tone: 'calm' },
      { from: 4, to: 10, tone: 'peak' },
      { from: 10, to: 16, tone: 'chaos' },
      { from: 16, to: 26, tone: 'peak' },
    ],
    requirements: [
      { type: 'success', min: 0.99, kinds: ['read'] },
      // Enquanto o parceiro está lento as compras falham mesmo: o que se pede é que voltem depois.
      { type: 'success', min: 0.6, kinds: ['write'] },
      { type: 'budget', max: 750 },
    ],
    inventory: { breaker: 1, lb: 1, server: 4, cache: 1, db: 1 },
    resize: true,
    preset: design([p('client', 1, 40, 300), p('partner', 1, 920, 100)], []),
  },
  {
    // A última do projeto. Tudo junto, com orçamento justo e uma queda no pior momento.
    id: 'dia-das-maes',
    number: 11,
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

/**
 * A loja é o caso grande: a última etapa só fecha com todos os tipos de peça na folha. Ela
 * começa com os usuários e o serviço de pagamento, que é de fora (com ele na folha, toda
 * compra depende dele, em todas as etapas). As máquinas não mudam de tamanho: o que se treina
 * aqui é o papel de cada peça, e com seis servidores no estoque não sobra capacidade pra
 * trocar uma peça por máquina a mais.
 */
const STORE = {
  preset: design([p('client', 1, 40, 240), p('partner', 1, 960, 20)], []),
  // Um worker a mais do que o desenho completo usa: é o que o orçamento da última etapa deixa de fora.
  inventory: { cdn: 1, limiter: 1, lb: 1, server: 6, cache: 1, db: 1, replica: 1, queue: 1, worker: 4, breaker: 1 },
  resize: false,
} satisfies Pick<Level, 'preset' | 'inventory' | 'resize'>
/** As páginas de produto: os poucos produtos da promoção concentram quase todos os acessos. */
const PRODUCTS = { count: 30, skew: 1.2 }
/** As buscas: cada pessoa procura uma coisa, e quase nenhuma se repete. O cache não ajuda. */
const SEARCHES = { count: 400, skew: 0 }
/** As fotos dos produtos. */
const SHOTS = { count: 50, skew: 1 }
/** A promoção: o movimento sobe dos 6 aos 10 s e fica lá até o fim. */
const sale = (before: number, during: number): [number, number][] => [[0, before], [6, before], [10, during], [28, during]]
/** As notas fiscais de todas as vendas (as do site e as das lojas), e aos 11 s o lote que estava parado, durante 4 segundos. */
const invoices = (steady: number, batch: number): [number, number][] => [[0, steady], [11, steady], [11, batch], [15, batch], [15, steady], [28, steady]]

/**
 * O feed de uma rede social. Cada pessoa lê a própria linha do tempo, então quase nenhuma
 * leitura se repete: quem divide esse peso é a réplica, e não o cache. As máquinas não mudam
 * de tamanho, pelo mesmo motivo da loja: o que se treina é o papel de cada peça.
 */
const FEED = {
  preset: design([p('client', 1, 40, 300)], []),
  // Uma réplica e um worker a mais do que as duas primeiras etapas usam: a última usa as duas
  // réplicas, e o quarto worker é o que o orçamento dela deixa de fora.
  inventory: { lb: 1, server: 6, cache: 1, db: 1, replica: 2, queue: 1, worker: 4 },
  resize: false,
} satisfies Pick<Level, 'preset' | 'inventory' | 'resize'>
/** A linha do tempo de cada pessoa: cada uma é diferente da outra. O cache não ajuda. */
const TIMELINES = { count: 400, skew: 0 }
/** A rede enche dos 4 aos 8 s e fica cheia até o fim. */
const crowd = (before: number, during: number): [number, number][] => [[0, before], [4, before], [8, during], [26, during]]
/** A postagem famosa sai aos 8 s, e em 3 segundos todo mundo está abrindo a mesma. */
const FAMOUS: [number, number][] = [[0, 0], [8, 0], [11, 5], [26, 5]]
/** As entregas de sempre, e aos 10 s as da postagem famosa: 4 por segundo durante 4 segundos. */
const deliveries = (steady: number): [number, number][] => [[0, steady], [10, steady], [10, 4], [14, 4], [14, steady], [26, steady]]

/**
 * A API pública de pagamentos. Quem chama é o aplicativo de outras empresas, e programa insiste:
 * por isso as três etapas têm a escolha do que ele faz sem resposta (`retry`), e o desenho
 * guardado com ela vale em todas. A folha começa com os usuários e a operadora do cartão, que
 * é de fora: com ela na folha, toda cobrança depende dela. As máquinas não mudam de tamanho,
 * pelo mesmo motivo da loja.
 *
 * Com o aplicativo insistindo, quase nada dá erro: o que falta de máquina aparece como demora.
 * Por isso as três etapas medem o tempo das consultas.
 *
 * O requisito de toda cobrança passar pelo parceiro, que a loja tem, aqui não faz falta: o
 * servidor sem o fio devolve um erro que o aplicativo não repete (ver `attempt`, no motor), e a
 * cobrança que cai nele se perde ali mesmo.
 */
const API = {
  preset: design([p('client', 1, 40, 300), p('partner', 1, 960, 20)], []),
  // A réplica está na lista, mas não resolve: o que pesa aqui é cobrança, e réplica não grava.
  inventory: { limiter: 1, lb: 1, server: 6, cache: 1, db: 1, replica: 1, breaker: 1 },
  resize: false,
  // Uma cobrança sem espera leva uns 3 s: 5 s dão folga. São três tentativas, e as pausas são
  // de 2 s e 4 s: cobrem os 5 s que o disjuntor leva pra voltar a deixar passar.
  retry: { answer: 5, tries: 3, pause: 2, patience: 20 },
} satisfies Pick<Level, 'preset' | 'inventory' | 'resize' | 'retry'>
/** Como o aplicativo das lojas insiste na API pública: os textos citam estes números. */
export const API_RETRY = API.retry
/** Na primeira etapa cada consulta é de uma cobrança diferente: o cache não ajuda. */
const LOOKUPS = { count: 400, skew: 0 }
/** Da segunda em diante o aplicativo da loja confere a mesma cobrança várias vezes, até ela ser aprovada. */
const POLLING = { count: 30, skew: 1.2 }
/** O movimento da API sobe dos 4 aos 8 s e fica lá até o fim. */
const calls = (before: number, during: number, end: number): [number, number][] => [[0, before], [4, before], [8, during], [end, during]]
/** A loja em laço: o sistema dela manda a mesma cobrança sem parar, tudo do mesmo endereço. */
const loop = (from: number, end: number): [number, number][] => [[0, 0], [from, 0], [from + 1, 10], [end, 10]]
/** O que o contrato da API promete: 95% das consultas em até 3 s. */
const QUICK: Requirement = { type: 'p95', max: 3000, kinds: ['read'] }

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
  loja: [
    {
      // O básico: três tipos de pedido, três caminhos. A foto vai pela CDN, a compra passa
      // pelo pagamento, e a consulta vai ao banco.
      ...STORE,
      kind: 'case',
      case: 'loja',
      id: 'loja-1',
      number: 1,
      seed: 211,
      duration: 24,
      drain: 10,
      traffic: {
        [USERS]: [
          { kind: 'read', rate: [[0, 2], [6, 2], [10, 4], [24, 4]], keys: PRODUCTS },
          { kind: 'static', rate: [[0, 3], [6, 3], [10, 6], [24, 6]], keys: SHOTS },
          { kind: 'write', rate: [[0, 0.5], [6, 0.5], [10, 0.8], [24, 0.8]] },
          { kind: 'read', rate: [[0, 1], [6, 1], [10, 2], [24, 2]], keys: SEARCHES },
        ],
      },
      events: [],
      phases: [
        { from: 0, to: 6, tone: 'calm' },
        { from: 6, to: 24, tone: 'peak' },
      ],
      requirements: [
        { type: 'success', min: 0.99 },
        // Compra que cai num servidor sem fio pro parceiro se perde ali: isso reprova, nas três etapas.
        { type: 'partner', min: 1 },
        // Justo: com R$ 10 de folga, trocar a CDN por um cache passaria na sorte.
        { type: 'budget', max: 590 },
      ],
    },
    {
      // A promoção: o movimento dobra. A página de produto se repete (cache), e a nota fiscal é
      // demorada e chega num lote (fila e workers). A réplica fica pra última etapa, quando as
      // buscas crescem: assim sobra novidade pro fim.
      ...STORE,
      kind: 'case',
      case: 'loja',
      id: 'loja-2',
      number: 2,
      seed: 217,
      duration: 28,
      drain: 10,
      traffic: {
        [USERS]: [
          { kind: 'read', rate: sale(3, 8), keys: PRODUCTS },
          { kind: 'static', rate: sale(3, 10), keys: SHOTS },
          { kind: 'write', rate: sale(0.5, 1) },
          { kind: 'read', rate: sale(2, 3.5), keys: SEARCHES },
          { kind: 'job', rate: invoices(0.8, 3.5) },
        ],
      },
      events: [],
      phases: [
        { from: 0, to: 6, tone: 'calm' },
        { from: 6, to: 11, tone: 'peak' },
        { from: 11, to: 15, tone: 'chaos' },
        { from: 15, to: 28, tone: 'peak' },
      ],
      requirements: [
        { type: 'success', min: 0.99 },
        { type: 'partner', min: 1 },
        { type: 'jobs', min: 0.95 },
        // Com a fila, o servidor anota a nota e responde (uns 2 s). Emitindo ele mesmo, o usuário
        // espera a nota ficar pronta (quase 5 s): um servidor fora da fila não poupa um worker.
        { type: 'p95', max: 4000, kinds: ['job'] },
        { type: 'budget', max: 1040 },
      ],
    },
    {
      // Tudo junto: o maior dia do ano. O movimento passa o da promoção (mais um servidor e mais
      // um worker), as buscas crescem e o cache não segura (réplica), um robô raspa os preços
      // (limitador) e o pagamento trava no meio (disjuntor). Com os doze tipos de peça na
      // folha, nenhum sobra: sem qualquer um deles, o desenho reprova.
      ...STORE,
      kind: 'case',
      case: 'loja',
      id: 'loja-3',
      number: 3,
      seed: 223,
      duration: 28,
      drain: 10,
      traffic: {
        [USERS]: [
          { kind: 'read', rate: sale(3, 10), keys: PRODUCTS },
          { kind: 'static', rate: sale(3, 10), keys: SHOTS },
          { kind: 'write', rate: sale(0.5, 1.2) },
          { kind: 'read', rate: sale(2, 5), keys: SEARCHES },
          { kind: 'job', rate: invoices(1.2, 4) },
          { kind: 'read', rate: [[0, 0], [7, 0], [8, 12], [28, 12]], keys: SEARCHES, bot: true },
        ],
      },
      events: [{ at: 13, type: 'slow', target: { id: 'partner-1' }, recoverAfter: 5 }],
      phases: [
        { from: 0, to: 8, tone: 'calm' },
        { from: 8, to: 13, tone: 'peak' },
        { from: 13, to: 18, tone: 'chaos' },
        { from: 18, to: 28, tone: 'peak' },
      ],
      requirements: [
        { type: 'success', min: 0.97, kinds: ['read', 'static'] },
        { type: 'success', min: 0.5, kinds: ['write'] },
        // Sem isto, deixar um servidor sem o fio do parceiro o livra da espera e dispensa o disjuntor.
        { type: 'partner', min: 1 },
        { type: 'jobs', min: 0.95 },
        { type: 'p95', max: 4000, kinds: ['job'] },
        { type: 'budget', max: 1490 },
      ],
    },
  ],
  feed: [
    {
      // O básico: muita leitura, e cada pessoa lê a sua linha do tempo. O cache não acerta
      // quase nada: quem divide as leituras com o banco é a réplica.
      ...FEED,
      kind: 'case',
      case: 'feed',
      id: 'feed-1',
      number: 1,
      seed: 307,
      duration: 26,
      drain: 10,
      traffic: {
        [USERS]: [
          { kind: 'read', rate: crowd(4, 8), keys: TIMELINES },
          { kind: 'write', rate: crowd(1, 2) },
        ],
      },
      events: [],
      phases: [
        { from: 0, to: 4, tone: 'calm' },
        { from: 4, to: 26, tone: 'peak' },
      ],
      requirements: [
        { type: 'success', min: 0.99 },
        // O ouro custa R$ 700. A folga é de propósito: com três servidores o laudo ainda culpa os
        // servidores, e é com o quarto na folha que o banco aparece lotado e a réplica entra.
        // Depois dela, o quarto servidor sobra.
        { type: 'budget', max: 800 },
      ],
    },
    {
      // Alguém famoso posta. A postagem dele vira uma rajada de entregas (fila e workers), e
      // todo mundo abre a mesma postagem: essa leitura se repete, e agora o cache ajuda.
      ...FEED,
      kind: 'case',
      case: 'feed',
      id: 'feed-2',
      number: 2,
      seed: 307,
      duration: 26,
      drain: 10,
      traffic: {
        [USERS]: [
          { kind: 'read', rate: crowd(4, 8), keys: TIMELINES },
          { kind: 'write', rate: crowd(1, 2) },
          { kind: 'read', rate: FAMOUS, keys: VIRAL },
          { kind: 'job', rate: deliveries(0.5) },
        ],
      },
      events: [],
      phases: [
        { from: 0, to: 8, tone: 'calm' },
        { from: 8, to: 14, tone: 'chaos' },
        { from: 14, to: 26, tone: 'peak' },
      ],
      requirements: [
        { type: 'success', min: 0.99 },
        { type: 'jobs', min: 0.95 },
        // Com a fila, o servidor anota a entrega e responde. Entregando ele mesmo, quem pediu
        // espera a entrega ficar pronta: um servidor fora da fila não poupa um worker.
        { type: 'p95', max: 4000, kinds: ['job'] },
        { type: 'budget', max: 1150 },
      ],
    },
    {
      // O banco cai no meio da entrega. A réplica assume, e aí sobra um banco a menos pras
      // leituras (segunda réplica). E quem grava precisa conhecer a réplica: os servidores e
      // também os workers, senão a entrega para no meio. A rede cresceu: mais um servidor e
      // mais um worker.
      ...FEED,
      kind: 'case',
      case: 'feed',
      id: 'feed-3',
      number: 3,
      seed: 307,
      duration: 26,
      drain: 10,
      traffic: {
        [USERS]: [
          { kind: 'read', rate: crowd(5, 11), keys: TIMELINES },
          { kind: 'write', rate: crowd(1, 2) },
          { kind: 'read', rate: FAMOUS, keys: VIRAL },
          { kind: 'job', rate: deliveries(1) },
        ],
      },
      // A folha começa em branco, então quem cai é "o banco principal", seja qual for o desenho.
      events: [{ at: 12, type: 'crash', target: { kind: 'db', pick: 'first' } }],
      phases: [
        { from: 0, to: 8, tone: 'calm' },
        { from: 8, to: 12, tone: 'peak' },
        { from: 12, to: 26, tone: 'chaos' },
      ],
      requirements: [
        // Na queda se perde o que estava no banco, e as postagens falham até a réplica assumir.
        { type: 'success', min: 0.95, kinds: ['read'] },
        { type: 'success', min: 0.75, kinds: ['write'] },
        { type: 'jobs', min: 0.95 },
        { type: 'p95', max: 4000, kinds: ['job'] },
        { type: 'budget', max: 1490 },
      ],
    },
  ],
  api: [
    {
      // O básico: consulta e cobrança. A cobrança espera a operadora e depois o banco: ocupa a
      // vaga do servidor por quase 2 s, mais que o dobro de uma consulta. Com dois servidores
      // nada se perde (o aplicativo insiste), mas as consultas demoram.
      ...API,
      kind: 'case',
      case: 'api',
      id: 'api-1',
      number: 1,
      seed: 401,
      duration: 26,
      drain: 10,
      traffic: {
        [USERS]: [
          { kind: 'read', rate: calls(1.25, 2.5, 26), keys: LOOKUPS },
          { kind: 'write', rate: calls(1, 2, 26) },
        ],
      },
      events: [],
      phases: [
        { from: 0, to: 4, tone: 'calm' },
        { from: 4, to: 26, tone: 'peak' },
      ],
      requirements: [
        { type: 'success', min: 0.99 },
        QUICK,
        { type: 'budget', max: 560 },
      ],
    },
    {
      // Um cliente em laço: o sistema de uma loja manda a mesma cobrança sem parar. Cobrança não
      // se guarda no cache, e a réplica não grava: só o limitador segura. A cota que ele deixa
      // passar ainda ocupa vagas (mais um servidor). E as lojas passaram a conferir a mesma
      // cobrança várias vezes: essa consulta se repete, e aí é o cache.
      ...API,
      kind: 'case',
      case: 'api',
      id: 'api-2',
      number: 2,
      seed: 402,
      duration: 26,
      drain: 10,
      traffic: {
        [USERS]: [
          { kind: 'read', rate: calls(1.75, 3.5, 26), keys: POLLING },
          { kind: 'write', rate: calls(1, 2, 26) },
          { kind: 'write', rate: loop(9, 26), bot: true },
        ],
      },
      events: [],
      phases: [
        { from: 0, to: 9, tone: 'calm' },
        { from: 9, to: 26, tone: 'chaos' },
      ],
      requirements: [
        { type: 'success', min: 0.99 },
        QUICK,
        // Sem o cache, um quinto servidor no lugar dele dá o tempo, por R$ 800: é o orçamento que não deixa.
        { type: 'budget', max: 780 },
      ],
    },
    {
      // A operadora engasga. O disjuntor devolve o erro rápido, e o aplicativo tenta de novo
      // depois de uma pausa: a cobrança passa quando a operadora volta. São dois servidores a
      // mais. O quinto já faz falta sem o acidente: o movimento cresceu, e pelo disjuntor cada
      // cobrança segura a vaga um pouco mais. O sexto é pra onda: na volta, as cobranças que
      // esperavam chegam junto com as novas.
      ...API,
      kind: 'case',
      case: 'api',
      id: 'api-3',
      number: 3,
      seed: 403,
      duration: 30,
      drain: 10,
      traffic: {
        [USERS]: [
          { kind: 'read', rate: calls(1.75, 3.5, 30), keys: POLLING },
          { kind: 'write', rate: calls(1.15, 2.3, 30) },
          { kind: 'write', rate: loop(5, 30), bot: true },
        ],
      },
      events: [{ at: 12, type: 'slow', target: { id: 'partner-1' }, recoverAfter: 4 }],
      phases: [
        { from: 0, to: 12, tone: 'calm' },
        { from: 12, to: 16, tone: 'chaos' },
        { from: 16, to: 30, tone: 'peak' },
      ],
      requirements: [
        { type: 'success', min: 0.99, kinds: ['read'] },
        // Na Loja bastava metade das compras. Aqui quem chama é um programa, e ele pode tentar de novo.
        { type: 'success', min: 0.95, kinds: ['write'] },
        QUICK,
        { type: 'budget', max: 1030 },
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
  // 20 milhões de consultas por dia; a promoção triplica o movimento; 2 milhões de produtos, com 5 fotos de 0,4 MB cada (em TB).
  loja: [
    { id: 'reads', answer: 20e6 / DAY, tolerance: 2 },
    { id: 'peak', answer: (3 * 20e6) / DAY, tolerance: 2 },
    { id: 'photos', answer: (2e6 * 5 * 0.4) / 1e6, tolerance: 2 },
  ],
  // 35 milhões de aberturas da linha do tempo por dia; 100 postagens por segundo, cada uma pra 250 seguidores em média; a conta famosa tem 800 mil seguidores, e cada entrega leva a postagem a mil deles.
  feed: [
    { id: 'reads', answer: 35e6 / DAY, tolerance: 2 },
    { id: 'fanout', answer: 100 * 250, tolerance: 2 },
    { id: 'famous', answer: 800e3 / 1000, tolerance: 2 },
  ],
  // 9 milhões de cobranças por dia; a loja em laço manda uma cobrança a cada 2 milésimos de segundo; a operadora fica lenta por 4 segundos.
  api: [
    { id: 'writes', answer: 9e6 / DAY, tolerance: 2 },
    { id: 'loop', answer: 1 / 0.002, tolerance: 2 },
    { id: 'backlog', answer: (9e6 / DAY) * 4, tolerance: 2 },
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
    events: [{ at: 14, type: 'crash', target: { kind: 'server', pick: 'each' } }],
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
    // pequenas, e não dá pra trocar. A grande tem 8 dos 12 núcleos, e a matrícula aberta
    // ocupa uns 9. Com ela de pé, basta dividir pela capacidade, que é o que o ponderado
    // faz. Sem ela sobram 4, em qualquer algoritmo: a compra é pro dia da queda. E só
    // comprar também não resolve: no rodízio, com cinco servidores e um fora, a parte de
    // cada um passa dos 2 núcleos das pequenas, seja qual for a compra. É por isso que são
    // 15 fichas por segundo: com 13 essa parte ainda cabia, e duas C2 a mais no rodízio
    // aprovavam a 2 pontos da melhor nota. Antes disso nada caía, e trocar o algoritmo (ou
    // ligar só a grande) passava de primeira.
    kind: 'advanced',
    id: 'matricula',
    number: 3,
    seed: 501,
    duration: 24,
    drain: 8,
    traffic: {
      [USERS]: [
        { kind: 'static', rate: [[0, 6], [6, 6], [9, 15], [24, 15]] },
        { kind: 'write', rate: [[0, 0.8], [6, 0.8], [9, 2], [24, 2]] },
      ],
    },
    events: [{ at: 15, type: 'crash', target: { kind: 'server', pick: 'each' } }],
    phases: [
      { from: 0, to: 6, tone: 'calm' },
      { from: 6, to: 15, tone: 'peak' },
      { from: 15, to: 24, tone: 'chaos' },
    ],
    requirements: [
      { type: 'success', min: 0.95 },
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
    // o menos conexões que faz as pequenas funcionarem. Pode ser qualquer servidor: quando
    // caía sempre o mesmo, uma máquina fraca só pra cair, com duas grandes do lado no
    // rodízio, tirava nota maior que a solução que a prancha ensina.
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
    events: [{ at: 12, type: 'crash', target: { kind: 'server', pick: 'each' } }],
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
    events: [{ at: 10, type: 'fault', target: { kind: 'server', pick: 'each' }, recoverAfter: 8 }],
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
  {
    // Saiu o resultado: a tempestade de retentativas. O banco fica 10 vezes mais lento por
    // 6 s, cada consulta passa dos 3 s que o aplicativo espera, e ele manda de novo. A
    // tentativa largada continua na fila do banco: quem insiste na hora enche a fila de
    // pedidos que ninguém espera mais, e o banco volta ao normal sem conseguir esvaziar.
    // Não insistir perde menos, mas perde quem chegou na hora ruim. Com pausas que dobram,
    // as tentativas saem aos 0, 6 e 15 s, e uma delas pega o banco de volta.
    // Só trocar a escolha não basta: em dia normal as consultas ocupam 1,25 núcleo do
    // banco, e um de 2 quase não tem sobra pra esvaziar o atraso. O de 4 tem. Não há cache
    // nem réplica de propósito: tirariam as consultas do banco, e a prancha seria outra.
    kind: 'advanced',
    id: 'resultado',
    number: 6,
    seed: 820,
    duration: 24,
    drain: 10,
    traffic: {
      [USERS]: [
        // Abrir a página é só do servidor. Ver a nota passa pelo banco.
        { kind: 'static', rate: [[0, 4], [4, 4], [6, 10], [24, 10]], burst: 5 },
        { kind: 'read', rate: [[0, 2], [4, 2], [6, 5], [24, 5]] },
      ],
    },
    events: [{ at: 8, type: 'slow', target: { kind: 'db', pick: 'first' }, recoverAfter: 6, factor: 10 }],
    phases: [
      { from: 0, to: 4, tone: 'calm' },
      { from: 4, to: 8, tone: 'peak' },
      { from: 8, to: 14, tone: 'chaos' },
      { from: 14, to: 24, tone: 'peak' },
    ],
    requirements: [
      { type: 'success', min: 0.95 },
      // As consultas demoram em qualquer desenho, porque o banco está lento. O que dá pra
      // melhorar é a página, que chega em lotes de 5 e só depende dos servidores.
      { type: 'p95', max: 2500, kinds: ['static'] },
      { type: 'budget', max: 800 },
    ],
    inventory: { lb: 1, server: 4, db: 1 },
    packets: {
      static: { mb: 3, mem: 50 },
      read: { mb: 2, mem: 50 },
    },
    retry: { answer: 3, tries: 4, pause: 3, patience: 20 },
    weights: { time: 0.3, cost: 0.7 },
    preset: design([p('client', 1, 40, 300)], []),
  },
  {
    // Placar da final: o estouro do cache. São só 3 telas, e o jogo inteiro olha pra elas.
    // Montar uma custa caro: o banco lê 12 MB e ocupa um núcleo por 1,5 s. Quando a cópia
    // vence, chegam 5 pedidos por segundo da mesma tela, e se todos forem ao banco são 7
    // ou 8 montando a mesma coisa. Com um só buscando, o banco aguenta, e o que muda é
    // quem paga: se os outros esperam, eles ocupam a memória do servidor (15 por segundo,
    // mais de 2 s, 200 MB cada: no ensaio são 7,2 GB, com qualquer banco) e o tempo sobe.
    // Se recebem a cópia vencida, só esperam no começo, quando ainda não existe nenhuma:
    // 4 GB de servidor bastam, 2 não. Em troca
    // o placar atrasa: pra 80% das telas saírem em dia, o banco precisa montar rápido mesmo
    // com os comentários chegando, e aí são 4 núcleos. Cada escolha pede uma compra
    // diferente, e as notas ficam parecidas.
    kind: 'advanced',
    id: 'placar',
    number: 7,
    seed: 704,
    duration: 28,
    drain: 8,
    traffic: {
      [USERS]: [
        { kind: 'read', rate: [[0, 5], [6, 5], [8, 15], [28, 15]], keys: { count: 3, skew: 0 } },
        { kind: 'write', rate: [[0, 1], [6, 1], [8, 4], [28, 4]] },
      ],
    },
    events: [],
    phases: [
      { from: 0, to: 6, tone: 'calm' },
      { from: 6, to: 28, tone: 'peak' },
    ],
    requirements: [
      { type: 'success', min: 0.97 },
      { type: 'fresh', min: 0.8 },
      { type: 'p95', max: 4000, kinds: ['read'] },
      { type: 'budget', max: 600 },
    ],
    inventory: { lb: 1, server: 4, cache: 1, db: 1 },
    packets: {
      read: { mb: 1, mem: 200, scan: 12 },
      write: { mb: 1.5, mem: 100 },
    },
    expires: 7,
    weights: { time: 0.45, cost: 0.55 },
    preset: design([p('client', 1, 40, 300)], []),
  },
  {
    // Cadê minha encomenda: a réplica como decisão de custo. No pico o banco precisa de 5,2
    // núcleos: 4,2 de consulta (14 por segundo, 2,4 MB lidos cada) e 1 de atualização (4 por
    // segundo, 1 MB gravado cada). O de 4 não dá, e o de 8 custa R$ 720, mais que o
    // orçamento: banco gerenciado custa o dobro, e o catálogo só anda em dobros.
    // A réplica acrescenta núcleos por menos. Mas ela só lê: a gravação fica inteira no
    // principal, e a leitura se divide pelos núcleos de cada um. Então são duas contas, e o
    // tamanho de cada peça sai delas. Banco de 4 e réplica de 2: o principal fica com 2,8 de
    // consulta e 1 de atualização, 3,8 de 4. As mesmas duas máquinas trocadas custam igual e
    // reprovam: o principal de 2 fica com 1,4 e 1. Três bancos de 2 também, pela mesma conta.
    // E a réplica de 1 núcleo, a mais barata, deixa leitura demais no principal: 3,36 e 1.
    // Com 12 consultas de 2 MB ela passava com o principal em 3,9 de 4, e a menor réplica do
    // catálogo já dava a melhor nota. A história não diz o tamanho de nenhuma peça: a conta é
    // do jogador, e os números só aparecem nas dicas.
    // Não há cache de propósito (ninguém consulta a encomenda do outro) e nada cai: a réplica
    // aqui é conta, não reserva. Os pedidos ocupam pouca memória, pra nenhuma máquina encher
    // antes de o tempo estourar: no modo avançado o laudo não diz que o servidor lotou
    // esperando o banco, e a pista cairia na peça errada.
    kind: 'advanced',
    id: 'rastreio',
    number: 8,
    seed: 931,
    duration: 28,
    drain: 8,
    traffic: {
      [USERS]: [
        // As consultas chegam em lotes: sai um caminhão e todo mundo daquela rota olha junto.
        { kind: 'read', rate: [[0, 6], [6, 6], [9, 14], [28, 14]], keys: PARCELS, burst: 5 },
        { kind: 'write', rate: [[0, 2], [6, 2], [9, 4], [28, 4]] },
      ],
    },
    events: [],
    phases: [
      { from: 0, to: 6, tone: 'calm' },
      { from: 6, to: 28, tone: 'peak' },
    ],
    requirements: [
      { type: 'success', min: 0.99 },
      // Vale pra consulta e pra atualização: o principal apertado atrasa as duas. Com 2,5 s,
      // a réplica de 1 núcleo passava em 4 de 24 sorteios do tráfego.
      { type: 'p95', max: 2200 },
      { type: 'budget', max: 700 },
    ],
    inventory: { lb: 1, server: 2, db: 1, replica: 2 },
    packets: {
      read: { mb: 0.5, mem: 5, scan: 2.4 },
      write: { mb: 1, mem: 5 },
    },
    weights: { time: 0.3, cost: 0.7 },
    preset: design([p('client', 1, 40, 300)], []),
  },
  {
    // Fechamento do mês: o gargalo é a memória, não o núcleo. Um relatório quase não gasta
    // núcleo do servidor (0,1 s), mas fica lá dentro uns 1,5 s esperando o banco montar, e
    // ocupa 1 GB enquanto espera: a 3 por segundo, são 4,5 GB só de espera. Com 4 GB os
    // núcleos ficam parados e a memória enche, e dobrar os núcleos sem mexer na memória dá
    // exatamente no mesmo (quem conta isso é a primeira dica, não a história: o diagnóstico é
    // do jogador). Com 8 GB nos servidores os relatórios passam todos pro banco, e
    // aí é ele que enche: ele monta (3,5 núcleos) e segura (3 GB) ao mesmo tempo.
    // Um servidor sai do ar antes de chegar o primeiro pedido, e pode ser qualquer um: não
    // se perde nada na queda, ela só tira uma máquina da conta. Sem isso, um servidor só
    // bastava, e a prancha se resolvia trocando duas máquinas. Com isso, cada servidor
    // precisa segurar tudo sozinho, e a conta da memória tem saída em três famílias: subir
    // de tamanho na de computação até achar os 8 GB estoura o orçamento, a geral passa, e a
    // de memória, com menos núcleos, passa custando menos. Não há fila nem worker: aqui
    // ninguém refaz o que foi recusado, e toda recusa por memória é um pedido perdido.
    kind: 'advanced',
    id: 'fechamento',
    number: 9,
    seed: 931,
    duration: 24,
    drain: 10,
    traffic: {
      [USERS]: [
        { kind: 'read', rate: [[0, 0], [2, 0], [2, 1], [6, 1], [10, 3], [24, 3]] },
        { kind: 'write', rate: [[0, 0], [2, 0], [2, 0.5], [6, 0.5], [10, 2], [24, 2]] },
      ],
    },
    events: [{ at: 0.5, type: 'crash', target: { kind: 'server', pick: 'each' } }],
    phases: [
      { from: 0, to: 6, tone: 'calm' },
      { from: 6, to: 24, tone: 'peak' },
    ],
    requirements: [
      { type: 'success', min: 0.99 },
      { type: 'p95', max: 4000, kinds: ['read'] },
      { type: 'budget', max: 1100 },
    ],
    inventory: { lb: 1, server: 3, db: 1 },
    packets: {
      read: { mb: 1, mem: 1000, scan: 8 },
      write: { mb: 1, mem: 50 },
    },
    weights: { time: 0.3, cost: 0.7 },
    preset: design([p('client', 1, 40, 300)], []),
  },
  {
    // Caminhão das seis: a fila como amortecedor. As rotas do dia seguinte chegam quase todas
    // na última hora (15 por segundo, por 3 s), e os caminhões só saem aos 36 s. Pela conta do
    // Laboratório (o que chega por segundo) seriam 30 núcleos de worker, que nem as três
    // maiores máquinas somam. A conta aqui é a do prazo: uns 100 MB de trabalho em 32 s pedem
    // 4 núcleos. Com 3, a última rota fica pronta aos 41 s; com 4, aos 32 s.
    // O servidor é o contrário: quem manda a lista espera a resposta, então ele é do tamanho
    // do pico (30 MB por segundo, 3 núcleos). Com 2 a espera cresce e a resposta passa de 2 s.
    // E o banco só vê o que os workers terminam: o menor grava 2 rotas por segundo, e 4
    // núcleos de worker entregam um pouco menos que isso. O quinto ainda adianta 2 s; do
    // sexto em diante os workers só esperam por ele: com 5 ou com 8, a última rota fica
    // pronta aos 30 s.
    // O servidor, a fila e o banco já vêm na folha, os dois primeiros ligados: a prancha não é
    // sobre pôr a fila, é sobre o tamanho do que fica de cada lado dela. Sem isso, o caminho
    // mais comum de quem começa era o servidor calculando a rota ele mesmo, e o laudo pedindo
    // mais servidor, que ali não resolve. E com o banco à vista, o worker novo tem onde gravar:
    // quem punha worker antes do banco lia primeiro "ponha mais workers", com a causa de
    // verdade (o worker sem banco) na quarta linha.
    // O servidor que vem é de 2 núcleos: atende todo mundo, só que devagar, e é isso que a
    // folha mostra ao abrir. Com 1 núcleo, 8 usuários desistiam de esperar, e as rotas deles
    // (que entram na fila do mesmo jeito) saíam da conta das rotas prontas.
    // O banco vem com 2 núcleos, um a mais do que precisa: se viesse no menor, ninguém olhava
    // pra ele. Quem deixa como veio aprova; quem encolhe ganha 8 pontos. Não há tamanho de
    // banco que reprove (o menor serve pra qualquer frota de workers), então a dica só manda
    // olhar, sem prometer conta.
    // É um tipo de pedido só, leve na memória (nenhuma máquina do catálogo enche com ele), e
    // sem cache: a prancha é de ritmo, e não há o que guardar.
    // O movimento acaba aos 7 s. A terceira fase é a espera: 29 s em que só a fila anda.
    kind: 'advanced',
    id: 'rotas',
    number: 10,
    seed: 933,
    duration: 7,
    drain: 29,
    traffic: {
      [USERS]: [{ kind: 'job', rate: [[0, 1.5], [4, 1.5], [4, 15], [7, 15]] }],
    },
    events: [],
    phases: [
      { from: 0, to: 4, tone: 'calm' },
      { from: 4, to: 7, tone: 'peak' },
      { from: 7, to: 36, tone: 'calm' },
    ],
    requirements: [
      { type: 'success', min: 0.99 },
      { type: 'jobs', min: 1 },
      { type: 'p95', max: 2000 },
      { type: 'budget', max: 600 },
    ],
    inventory: { lb: 1, server: 1, worker: 3 },
    packets: {
      job: { mb: 2, mem: 50 },
    },
    weights: { time: 0.2, cost: 0.8 },
    preset: design(
      // A fila fica abaixo do servidor: no arranjo estreito os dois dividem a mesma coluna.
      // O banco vem solto: quem liga nele é o worker, que ainda não está na folha.
      [p('client', 1, 40, 300), { ...p('server', 1, 480, 300, 'A'), machine: 'C2' }, p('queue', 1, 700, 480), { ...p('db', 1, 920, 300), machine: 'C2' }],
      [[USERS, 'server-1'], ['server-1', 'queue-1']],
    ),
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
