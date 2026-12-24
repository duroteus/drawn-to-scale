/**
 * Tipos do motor. Nada aqui depende de React nem do navegador:
 * o motor inteiro roda em Node (é assim que os testes validam as pranchas).
 *
 * O motor também não tem nenhum texto pro jogador: ele produz códigos e números, e
 * quem escreve as frases, em cada idioma, é a camada de `src/i18n`.
 *
 * Tempo: os dados das pranchas usam segundos; dentro do motor tudo é em ms.
 */

export type PieceKind =
  | 'client'
  | 'cdn'
  | 'lb'
  | 'server'
  | 'cache'
  | 'db'
  | 'replica'
  | 'queue'
  | 'worker'
  /** Limitador de taxa: fica na entrada e corta o excesso de quem manda pedido demais. */
  | 'limiter'
  /** Disjuntor: fica entre o servidor e um serviço de fora, e para de esperar quando ele trava. */
  | 'breaker'
  /** Serviço de fora (de outra empresa): o servidor chama, mas não manda nele. */
  | 'partner'

/** O que os usuários pedem. */
export type ReqKind = 'read' | 'write' | 'static' | 'job'

/**
 * Tamanho de máquina, pelo quanto multiplica as vagas: 1 é a pequena, 2 a média, 4 a
 * grande (a maior que existe). Só servidor, banco e réplica têm tamanho.
 */
export type Size = 1 | 2 | 4

/** Uma máquina do catálogo do modo avançado (os números de cada uma ficam em `pieces.ts`). */
export type MachineId = 'G1' | 'G2' | 'G4' | 'G8' | 'C2' | 'C4' | 'C8' | 'M2' | 'M4' | 'M8'

/**
 * Modo avançado: como o balanceador escolhe o servidor de cada pedido.
 * - round: rodízio simples, um pedido pra cada servidor, em ordem.
 * - weighted: rodízio ponderado, cada servidor recebe em proporção aos núcleos da máquina.
 * - least: menos conexões, o pedido vai pro servidor com menos pedidos em andamento.
 */
export type Balance = 'round' | 'weighted' | 'least'

/**
 * O que o aplicativo dos usuários faz quando uma tentativa fica sem resposta ou volta com erro,
 * nas pranchas que deixam escolher (as do modo avançado e a entrevista da API pública).
 * - now: manda de novo na hora.
 * - never: não manda de novo, mostra o erro.
 * - wait: manda de novo, mas faz uma pausa antes, e cada pausa é o dobro da anterior.
 */
export type Retry = 'now' | 'never' | 'wait'

/**
 * Modo avançado: quem vai ao banco quando a cópia do cache vence.
 * - all: todos os que chegam enquanto a cópia nova não fica pronta.
 * - one: só o primeiro. Os outros esperam no cache pela cópia nova.
 * - stale: só o primeiro. Os outros recebem a cópia vencida.
 */
export type Refill = 'all' | 'one' | 'stale'

/** As escolhas de uma peça que não são de máquina (as opções de cada uma ficam em `pieces.ts`). */
export interface Choices {
  balance: Balance
  retry: Retry
  refill: Refill
}

export type ChoiceId = keyof Choices

/**
 * Modo avançado: quanto pesa um tipo de pedido. O tamanho decide quanto tempo de CPU
 * ele gasta em cada máquina; a memória é o que ele ocupa enquanto está dentro de uma.
 */
export interface Packet {
  /** Tamanho, em MB. */
  mb: number
  /** Memória ocupada enquanto está dentro de uma máquina, em MB. */
  mem: number
  /**
   * Consulta pesada: quantos MB o banco lê pra montar a resposta (somar os gols de um
   * campeonato lê bem mais do que a tabela pronta pesa). Ausente: só o tamanho dela.
   */
  scan?: number
}

export interface PieceNode extends Partial<Choices> {
  id: string
  kind: PieceKind
  /**
   * O que distingue esta peça das outras do mesmo tipo: "A", "B"… ou "2", "3"…
   * Vazio quando é a primeira. O nome que o jogador lê ("Servidor A", "Server A")
   * é montado com isso, no idioma dele.
   */
  tag: string
  x: number
  y: number
  /** Tamanho da máquina. Ausente é a pequena (1): é assim que toda peça começa. */
  size?: Size
  /** Modo avançado: a máquina do catálogo em que a peça roda. Ausente é a menor (G1). */
  machine?: MachineId
  /** Peça que já veio na prancha: pode mover, religar e trocar de tamanho, não pode remover. */
  fixed?: boolean
  /** Peça que já veio na prancha numa máquina que não dá pra trocar (já está comprada). */
  locked?: boolean
}

/** Ligação dirigida: `from` chama `to`, e a resposta volta pelo mesmo fio. */
export interface Wire {
  id: string
  from: string
  to: string
}

export interface Design {
  nodes: PieceNode[]
  wires: Wire[]
}

// ───────────────────────────── Prancha (fase) ─────────────────────────────

export interface Stream {
  kind: ReqKind
  /** Pontos [segundo, pedidos/s], interpolados linearmente. */
  rate: [number, number][]
  /** Quantos itens distintos existem e quão concentrado é o acesso (Zipf). */
  keys?: { count: number; skew: number }
  /**
   * Os pedidos chegam em rajadas de tantos de uma vez (todo mundo abrindo o aplicativo na
   * mesma hora), em vez de espaçados. A média por segundo continua a de `rate`. Com rajada,
   * quem tem mais núcleos esvazia o lote mais rápido: é o que liga o tamanho da máquina ao
   * tempo de resposta.
   */
  burst?: number
  /**
   * Pedidos de um robô: saem todos do mesmo endereço, sem parar. Não são clientes: não
   * contam nos requisitos nem no total de pedidos. O limitador de taxa corta o excesso deles.
   */
  bot?: boolean
}

/**
 * Quem o acontecimento atinge. `each`: qualquer uma das peças daquele tipo. O ensaio roda
 * uma vez pra cada uma, e o projeto só passa se aguentar todas (ver `runTest`). Sem isso,
 * dá pra saber de antemão quem cai e deixar uma máquina fraca só pra cair.
 */
export type CrashTarget = { id: string } | { kind: PieceKind; pick: 'busiest' | 'first' | 'each' }

export interface ScenarioEvent {
  /** Segundo em que acontece. */
  at: number
  /**
   * crash: a peça sai do ar, e os vizinhos percebem depois de um tempo.
   * fault: a peça continua no ar, mas responde tudo com erro na hora (subiu uma versão
   * com defeito). Como ela responde, quem chama não percebe que ela está ruim.
   * slow: a peça continua respondendo certo, mas demora muito (um serviço de fora travado).
   */
  type: 'crash' | 'fault' | 'slow'
  target: CrashTarget
  /** Volta ao normal depois de tantos segundos. Ausente: não volta durante o ensaio. */
  recoverAfter?: number
  /** `slow` num banco: quantas vezes mais devagar ele trabalha. O serviço de fora tem o tempo dele. */
  factor?: number
}

/** Como o aplicativo dos usuários insiste, em segundos. O que ele faz entre as tentativas é o jogador quem escolhe. */
export interface RetryRules {
  /** Quanto o aplicativo espera a resposta de uma tentativa. */
  answer: number
  /** Quantas vezes ele tenta, contando a primeira. */
  tries: number
  /** A pausa antes da segunda tentativa. As seguintes dobram. */
  pause: number
  /** Quanto o usuário espera ao todo antes de desistir. */
  patience: number
}

/** Um trecho do roteiro do ensaio. O rótulo de cada fase fica com os textos da prancha. */
export interface Phase {
  from: number
  to: number
  tone: 'calm' | 'peak' | 'chaos'
}

/** 95% das respostas em até `max` ms. */
export interface TimeLimit {
  type: 'p95'
  max: number
  kinds?: ReqKind[]
}

export type Requirement =
  | { type: 'success'; min: number; kinds?: ReqKind[] }
  | TimeLimit
  /** Das respostas, quantas não saíram de uma cópia vencida do cache. */
  | { type: 'fresh'; min: number }
  | { type: 'jobs'; min: number }
  /**
   * Das gravações, quantas tinham caminho até o serviço de fora (direto ou pelo disjuntor). A
   * que cai num servidor sem esse fio se perde ali mesmo: com `min: 1`, um servidor que não
   * sabe cobrar reprova o projeto, em vez de virar um jeito de escapar da espera pelo serviço.
   */
  | { type: 'partner'; min: number }
  | { type: 'budget'; max: number }

/**
 * Os dados de uma prancha. Os textos (título, briefing, dicas, lição) ficam em
 * `src/i18n`, um conjunto por idioma, com a mesma chave `id`.
 */
export interface Level {
  id: string
  number: number
  seed: number
  /** Segundos de tráfego. */
  duration: number
  /** Segundos extras pra esperar as últimas respostas e a fila esvaziar. */
  drain: number
  /** Tráfego por peça "Usuários" (id da peça). */
  traffic: Record<string, Stream[]>
  events: ScenarioEvent[]
  phases: Phase[]
  requirements: Requirement[]
  /** Quantas peças de cada tipo o jogador pode acrescentar. */
  inventory: Partial<Record<PieceKind, number>>
  /** O jogador pode trocar o tamanho das máquinas (servidor, banco, réplica). */
  resize?: boolean
  /**
   * Modo avançado: o peso de cada tipo de pedido. Com isto, a prancha usa o catálogo de
   * máquinas (CPU e memória) no lugar dos tamanhos P, M e G.
   */
  packets?: Partial<Record<ReqKind, Packet>>
  /** O aplicativo dos usuários tenta de novo, e o jogador escolhe como (`Retry`). */
  retry?: RetryRules
  /** Modo avançado: a cópia do cache vence depois de tantos segundos, e o jogador escolhe quem busca a nova (`Refill`). */
  expires?: number
  /** O que já vem desenhado. */
  preset: Design
}

// ───────────────────────────── Saída do ensaio ─────────────────────────────

export type FailReason =
  | 'no-entry' // usuários sem ligação
  | 'down' // a peça estava fora do ar
  | 'overload' // a peça estava lotada e recusou
  | 'memory' // modo avançado: a máquina ficou sem memória e recusou
  | 'fault' // a peça está com defeito: respondeu com erro na hora
  | 'limited' // o limitador de taxa cortou: pedido demais do mesmo endereço
  | 'breaker-open' // o disjuntor está aberto: recusou na hora, sem chamar o serviço de fora
  | 'breaker-timeout' // o disjuntor desistiu de esperar o serviço de fora
  | 'no-partner' // o servidor precisa do serviço de fora e não está ligado nele
  | 'no-db' // servidor sem banco ligado
  | 'db-down' // servidor tem banco, mas nenhum respondendo
  | 'lb-empty' // balanceador sem servidores ligados
  | 'lb-no-healthy' // balanceador sem servidores no ar
  | 'cdn-no-origin' // CDN sem origem pra buscar
  | 'replica-empty' // réplica sem replicação: não tem os dados
  | 'replica-readonly' // escrita mandada pra réplica
  | 'queue-full' // fila cheia
  | 'no-handler' // a peça não sabe atender isso
  | 'timeout' // o usuário desistiu de esperar
  | 'no-answer' // o aplicativo desistiu: nenhuma tentativa voltou a tempo
  | 'worker-no-db' // worker sem banco pra gravar o resultado
  | 'job-stuck' // tarefa aceita, mas não processada até o fim

/** Um trecho de viagem de um pedido (ou resposta) por um fio. */
export interface Hop {
  wire: number
  /** 1: no sentido do fio (ida). -1: voltando (resposta). */
  dir: 1 | -1
  t0: number
  t1: number
  req: number
  kind: ReqKind
  shape: HopShape
  /** O pedido é de um robô: a animação desenha diferente. */
  bot?: boolean
  /** Outra tentativa de um pedido que já tinha ido. */
  again?: boolean
  /** Até quando o aplicativo espera esta tentativa. Depois disso ela segue viagem, mas ninguém está esperando. */
  until?: number
  /** A resposta saiu de uma cópia vencida do cache. */
  old?: boolean
}

/**
 * req: pedido do usuário indo · sub: chamada interna (banco, cache, fila)
 * ok: resposta boa · err: erro · miss: cache não tinha · aux: aviso sem resposta
 */
export type HopShape = 'req' | 'sub' | 'ok' | 'err' | 'miss' | 'aux'

export type FxType = 'reject' | 'lost' | 'timeout' | 'crash' | 'recover' | 'fault' | 'trip'

/** Efeito pontual numa peça (um X vermelho quando ela recusa um pedido, etc.). */
export interface Fx {
  t: number
  node: number
  type: FxType
}

export type SimEvent = { t: number; tone: 'info' | 'good' | 'warn' | 'bad' } & SimEventBody

export type SimEventBody =
  /** Começou a fase de número `index` do roteiro da prancha. */
  | { code: 'phase'; index: number }
  | { code: 'first-ok' }
  | { code: 'fail'; reason: FailReason; node: number }
  | { code: 'crash'; node: number }
  | { code: 'recover'; node: number }
  /** A peça começou a responder tudo com erro (versão com defeito). */
  | { code: 'fault'; node: number }
  /** A peça com defeito voltou ao normal. */
  | { code: 'fixed'; node: number }
  /** O balanceador `node`, no menos conexões, está mandando pedidos a mais pra peça com defeito `to`. */
  | { code: 'lured'; node: number; to: number }
  /** O serviço de fora ficou lento. Se foi o banco, `factor` diz quantas vezes. */
  | { code: 'slow'; node: number; factor?: number }
  /** O serviço de fora, ou o banco, voltou ao tempo normal. */
  | { code: 'fast'; node: number }
  /** O aplicativo dos usuários mandou de novo o primeiro pedido que ficou sem resposta. */
  | { code: 'resend'; node: number }
  /** Pelo menos metade do que chega no banco é repetição: `again` dos últimos `of` pedidos. */
  | { code: 'flood'; node: number; again: number; of: number }
  /** Venceu a primeira cópia do cache que tinha gente querendo: até a nova chegar, `others` pedidos fizeram o que `how` manda. */
  | { code: 'refill'; node: number; how: Refill; others: number }
  /** O disjuntor abriu: passa a recusar na hora, sem chamar o serviço `of`. */
  | { code: 'tripped'; node: number; of: number }
  /** O disjuntor fechou de novo: o serviço voltou a responder. */
  | { code: 'reset'; node: number }
  /** O limitador começou a cortar o excesso do robô. */
  | { code: 'limiting'; node: number }
  | { code: 'detected'; node: number; by: number[] }
  | { code: 'promoted'; node: number; from: number }
  | { code: 'cache-warm'; node: number }
  | { code: 'backlog'; node: number; depth: number }
  | { code: 'drained'; node: number }
  | { code: 'traffic-end' }

export interface ReqRec {
  id: number
  kind: ReqKind
  /** Índice da peça "Usuários" que mandou. */
  client: number
  /** Pedido de robô: não conta como cliente. */
  bot?: boolean
  key: number
  t0: number
  /** Quando o usuário recebeu a resposta final (ou desistiu). -1 enquanto pendente. */
  t1: number
  ok: boolean
  reason?: FailReason
  /** Índice da peça onde o pedido morreu. */
  at?: number
  /** Última peça em que o pedido chegou. */
  where: number
  /** Índice da peça que mais segurou o pedido, até a resposta chegar ou o usuário desistir. */
  held: number
  /** Quantas vezes o aplicativo mandou este pedido. Só nas pranchas em que ele tenta de novo. */
  tries?: number
  /** A resposta saiu de uma cópia vencida do cache. */
  old?: boolean
  /** Tarefas: quando terminou de ser processada. */
  jobDone?: number
  jobFail?: FailReason
  jobAt?: number
}

export interface NodeStats {
  received: number
  done: number
  rejected: number
  lost: number
  hits: number
  misses: number
  peakQueue: number
  /** Modo avançado: o máximo de memória ocupada, em MB. */
  peakMem: number
  /** Dos recebidos, quantos eram outra tentativa de um pedido que já tinha vindo. Nos usuários, quantas vezes o aplicativo mandou de novo. */
  again?: number
  /** Banco: dos recebidos, quantos pediam o que outro já estava buscando. */
  same?: number
  /** Cache: quantas respostas saíram de cópia vencida. */
  old?: number
}

/** Estado das peças amostrado a cada `dt` ms, em arrays achatados [quadro * n + peça]. */
export interface Frames {
  dt: number
  count: number
  n: number
  busy: Uint16Array
  queue: Uint16Array
  /** 0: fora do ar. 1: no ar. 2: no ar, mas com defeito (respondendo erro). 3: no ar, mas lento. */
  up: Uint8Array
  /**
   * Cache/CDN: taxa de acerto acumulada (0..1, ou -1 sem consultas). Réplica: 1 se promovida.
   * Disjuntor: 0 fechado, 1 aberto, 0,5 testando. Limitador: quantos pedidos já cortou.
   */
  aux: Float32Array
  /** Modo avançado: memória ocupada, em MB. */
  mem: Uint16Array
}

export interface SimRun {
  /** Duração total simulada em ms (tráfego + espera final). */
  end: number
  /** Fim do tráfego em ms. */
  trafficEnd: number
  /** Momento do último movimento: depois disso não acontece mais nada. */
  quiet: number
  hops: Hop[]
  /** Maior duração de um trecho, pra busca rápida dos trechos ativos. */
  maxHop: number
  fx: Fx[]
  events: SimEvent[]
  reqs: ReqRec[]
  stats: NodeStats[]
  frames: Frames
}

export interface Check {
  req: Requirement
  /** Valor medido: taxa 0..1, ms, ou R$. NaN se não deu pra medir. */
  value: number
  pass: boolean
  /** Valor acumulado em cada quadro, pra mostrar ao vivo. */
  series: Float32Array
}

/** O que o laudo conta: um motivo, a peça onde aconteceu e em quantos pedidos. */
export type Cause = Loss | Delay | Stale

export interface Blame {
  node: number
  count: number
  /**
   * Modo avançado: enquanto esta peça tinha fila, este vizinho, ligado no mesmo balanceador,
   * tinha núcleo livre (posição dele no desenho). Não faltava máquina: faltava dividir.
   */
  spare?: number
  /**
   * De tudo o que chegou nesta peça, quanto era repetição: outra tentativa, ou a mesma busca que
   * outro já fazia. `short`: nem sem a repetição os núcleos dela dariam conta do que chega.
   */
  waste?: { kind: 'again' | 'same'; count: number; of: number; short?: true }
  /**
   * Esta peça lotou esperando outra: enquanto os pedidos dela se perdiam (ou demoravam), a
   * peça que ela chama (posição no desenho) estava segurando. Um banco ou uma réplica, com
   * todas as vagas ocupadas, ou o serviço de fora, lento. Quem precisa de conserto é a outra.
   * No modo avançado, só quando a memória de um servidor enche de pedidos esperando um banco
   * que está com todos os núcleos ocupados.
   */
  behind?: number
  /**
   * O que a peça de `behind` atendia enquanto segurava: quantos pedidos de cada tipo chegaram
   * nela nesse intervalo, do tipo que mais veio pro que menos veio. É o que escolhe a saída.
   */
  load?: { of: number; parts: { kind: Load; count: number }[] }
  /**
   * Modo avançado, memória cheia: o que os núcleos desta peça têm a ver com isso.
   * - `free`: nas horas em que ela recusou, quase ninguém lá dentro esperava a vez num núcleo,
   *   e o trabalho que chegava cabia nos núcleos dela. O que enchia a memória eram pedidos
   *   esperando outra peça responder, ou sendo atendidos: mais núcleos não tiram nenhum de lá.
   * - `short`: banco ou réplica em que chegava mais trabalho do que os núcleos dão conta. Os
   *   pedidos se acumulam até não caber mais nenhum: só mais memória troca a recusa por espera.
   * Sem nenhum dos dois, podem faltar as duas coisas (uma rajada no servidor, por exemplo):
   * valem as duas saídas.
   */
  cores?: 'free' | 'short'
  /**
   * Modo avançado, memória cheia de um servidor: o cache (posição no desenho) onde os pedidos
   * que enchiam a memória esperavam a cópia nova que um deles foi buscar no banco. Quem espera
   * ali continua dentro do servidor. A espera dura o tempo de montar a cópia: um banco maior
   * não encurta isso, então aqui não vale `behind`. Só com a escolha "um busca, os outros
   * esperam".
   */
  copyAt?: number
  /**
   * Queda de um servidor: nenhum destes pedidos estava dentro dele quando caiu, nem foi mandado
   * antes de dar tempo de perceber. Continuaram indo pra ele porque quem manda não tinha outro
   * pra onde mandar. Essa perda dá pra zerar: não é a que a queda sempre leva.
   */
  stranded?: true
}

/**
 * De quem era o trabalho que enchia uma peça: pedido de robô (`bot`), leitura que alguém já
 * tinha feito antes (`repeat`), leitura que ninguém tinha feito (`unique`) ou gravação (`write`).
 * Cada um tem a sua saída: limitador, cache, réplica, e nenhuma das três.
 */
export type Load = 'bot' | 'repeat' | 'unique' | 'write'

/**
 * Por que a perda aconteceu, pra além de onde. É o que decide o conselho:
 * - `wiring`: faltou um fio, e a peça não tinha pra quem mandar;
 * - `crash`: uma peça caiu, ou deu defeito, e ninguém assumiu a tempo;
 * - `guard`: corte de propósito, de uma peça que está ali pra cortar (limitador, disjuntor);
 * - `waiting`: a peça lotou esperando outra, que estava cheia;
 * - `capacity`: faltou força na própria peça.
 */
export type Root = 'wiring' | 'crash' | 'guard' | 'waiting' | 'capacity'

/** Pedidos que se perderam pelo mesmo motivo, na mesma peça. */
export interface Loss extends Blame {
  reason: FailReason
  /** true: são tarefas que não foram processadas (não pedidos recusados). */
  job: boolean
  /**
   * Numa prancha em que o aplicativo tenta de novo. Na desistência: quantos ms se esperou, e em
   * quantas tentativas. Na recusa por lotação: só as tentativas, que é o que diz que o pedido
   * foi recusado mais de uma vez antes de se perder.
   */
  after?: number
  tries?: number
}

/** Respostas que saíram de uma cópia vencida do cache, quando a prancha limita quantas podem. */
export interface Stale extends Blame {
  reason: 'old'
  job: false
}

/** Pedidos que foram atendidos, mas depois do tempo que a prancha pede, e a peça que mais segurou eles. */
export interface Delay extends Blame {
  reason: 'late'
  job: false
  req: TimeLimit
}

export interface Verdict {
  passed: boolean
  checks: Check[]
  causes: Cause[]
  total: number
  ok: number
  cost: number
}

/** Um dos ensaios de uma prancha em que qualquer uma das peças pode cair. */
export interface CrashCase {
  /** A peça atingida: posição dela no desenho. */
  node: number
  run: SimRun
  verdict: Verdict
}

export interface SimResult extends SimRun {
  verdict: Verdict
  /**
   * Só nas pranchas com alvo `each`: todos os ensaios, na ordem do desenho. O resultado
   * em si (o que passa na tela, o laudo e a nota) é o do pior deles, na posição `worst`.
   */
  cases?: { all: CrashCase[]; worst: number }
}
