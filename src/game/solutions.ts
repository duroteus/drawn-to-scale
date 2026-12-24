import { addPiece, addWire, canAdd, removeWire, resizePiece, setChoice, setMachine } from '../engine/design.ts'
import { CHOICES } from '../engine/pieces.ts'
import type { Balance, ChoiceId, Choices, Design, Level, MachineId, PieceKind, Size } from '../engine/types.ts'
import { SHEETS } from './levels.ts'

/**
 * Soluções de referência, usadas só pelos testes: provam que toda prancha tem saída
 * respeitando as peças disponíveis e o orçamento. Não entram no jogo.
 */
export class Draft {
  design: Design
  level: Level

  constructor(level: Level) {
    this.level = level
    this.design = structuredClone(level.preset)
  }

  add(kind: PieceKind, x: number, y: number): string {
    if (!canAdd(this.design, this.level, kind)) throw new Error(`prancha ${this.level.id}: não há mais ${kind} disponível`)
    const { design, id } = addPiece(this.design, kind, x, y)
    this.design = design
    return id
  }

  wire(a: string, b: string): this {
    if (this.design.wires.some((w) => (w.from === a && w.to === b) || (w.from === b && w.to === a))) return this
    const { design, verdict } = addWire(this.design, a, b)
    if (!verdict.ok) throw new Error(`prancha ${this.level.id}: ${a} × ${b}: ${verdict.why.code}`)
    this.design = design
    return this
  }

  /** Tira a ligação entre duas peças. */
  unwire(a: string, b: string): this {
    const wire = this.design.wires.find((w) => (w.from === a && w.to === b) || (w.from === b && w.to === a))
    if (!wire) throw new Error(`prancha ${this.level.id}: ${a} e ${b} não estão ligadas`)
    this.design = removeWire(this.design, wire.id)
    return this
  }

  /** Modo avançado: põe a peça numa máquina do catálogo. */
  machine(id: string, machine: MachineId): this {
    if (!this.level.packets) throw new Error(`prancha ${this.level.id}: não usa o catálogo de máquinas`)
    const next = setMachine(this.design, id, machine)
    if (next === this.design) throw new Error(`prancha ${this.level.id}: ${id} não muda pra máquina ${machine}`)
    this.design = next
    return this
  }

  /** Modo avançado: escolhe o algoritmo do balanceador. */
  balance(id: string, balance: Balance): this {
    return this.choose(id, 'balance', balance)
  }

  /** Modo avançado: troca uma escolha da peça que não é de máquina. */
  choose<K extends ChoiceId>(id: string, what: K, value: Choices[K]): this {
    if (!CHOICES[what].open(this.level)) throw new Error(`prancha ${this.level.id}: não tem a escolha ${what}`)
    const next = setChoice(this.design, id, what, value)
    if (next === this.design) throw new Error(`prancha ${this.level.id}: ${id} não muda pra ${value}`)
    this.design = next
    return this
  }

  resize(id: string, size: Size): this {
    if (!this.level.resize) throw new Error(`prancha ${this.level.id}: não dá pra trocar o tamanho das máquinas`)
    const next = resizePiece(this.design, id, size)
    if (next === this.design) throw new Error(`prancha ${this.level.id}: ${id} não muda pro tamanho ${size}`)
    this.design = next
    return this
  }

  ids(kind: PieceKind): string[] {
    return this.design.nodes.filter((n) => n.kind === kind).map((n) => n.id)
  }
}

const USERS = 'client-1'

/**
 * O esqueleto que as pranchas em branco pedem pra montar de novo: balanceador, tantos
 * servidores e um banco, com os usuários entrando pelo balanceador.
 */
export function skeleton(d: Draft, servers: number): { lb: string; servers: string[]; db: string } {
  const lb = d.add('lb', 260, 300)
  const db = d.add('db', 920, 300)
  d.wire(USERS, lb)
  const ids: string[] = []
  for (let i = 0; i < servers; i++) {
    const s = d.add('server', 480, 120 + i * 120)
    d.wire(lb, s).wire(s, db)
    ids.push(s)
  }
  return { lb, servers: ids, db }
}

export const SOLUTIONS: Record<string, (d: Draft) => void> = {
  'no-ar': (d) => {
    const server = d.add('server', 480, 300)
    const db = d.add('db', 920, 300)
    d.wire(USERS, server).wire(server, db)
  },
  'maquina-maior': (d) => {
    d.resize('server-1', 2)
  },
  'saiu-no-jornal': (d) => {
    const lb = d.add('lb', 260, 300)
    for (const y of [60, 180, 420]) d.add('server', 480, y)
    d.wire(USERS, lb)
    for (const s of d.ids('server')) d.wire(lb, s).wire(s, 'db-1')
    // Os servidores cresceram na horizontal; o banco, que guarda os dados, cresce na vertical.
    d.resize('db-1', 2)
  },
  'pane-as-seis': (d) => {
    // Três servidores iguais no lugar de um M e um P: custa menos, e cair um deixa dois.
    d.resize('server-1', 1)
    const s = d.add('server', 480, 500)
    d.wire('lb-1', s).wire(s, 'db-1')
  },
  cardapio: (d) => {
    // Do zero: o esqueleto de sempre, com três servidores, e o cache respondendo o que se repete.
    const { servers } = skeleton(d, 3)
    const cache = d.add('cache', 700, 20)
    for (const s of servers) d.wire(s, cache)
  },
  'nota-fiscal': (d) => {
    // Do zero: dois servidores, e as notas vão pra fila, com dois workers puxando.
    const { servers, db } = skeleton(d, 2)
    const queue = d.add('queue', 700, 440)
    const w1 = d.add('worker', 920, 380)
    const w2 = d.add('worker', 920, 500)
    for (const s of servers) d.wire(s, queue)
    d.wire(queue, w1).wire(queue, w2).wire(w1, db).wire(w2, db)
  },
  'foto-de-pao': (d) => {
    // Do zero: dois servidores, com a CDN na frente do balanceador entregando as fotos.
    const { lb } = skeleton(d, 2)
    const cdn = d.add('cdn', 40, 140)
    d.wire(USERS, cdn).wire(cdn, lb)
  },
  'banco-tropecou': (d) => {
    // Do zero: três servidores atrás do balanceador pro pico, cache pras consultas, e os dois
    // bancos. O principal replica pra réplica, e todo servidor conhece os dois.
    const { servers, db } = skeleton(d, 3)
    const cache = d.add('cache', 700, 20)
    const replica = d.add('replica', 920, 460)
    d.wire(db, replica)
    for (const s of servers) d.wire(s, cache).wire(s, replica)
  },
  'robo-na-porta': (d) => {
    // Do zero: o sistema do pico (balanceador, três servidores, cache e banco), com o
    // limitador na entrada, entre os usuários e o balanceador.
    const { lb, servers } = skeleton(d, 3)
    const cache = d.add('cache', 700, 20)
    for (const s of servers) d.wire(s, cache)
    const limiter = d.add('limiter', 140, 460)
    d.wire(USERS, limiter).wire(limiter, lb)
  },
  'parceiro-travou': (d) => {
    // Do zero: balanceador, quatro servidores, cache e banco. Os servidores chamam o
    // parceiro pelo disjuntor, nunca direto.
    const { servers } = skeleton(d, 4)
    const cache = d.add('cache', 700, 20)
    const breaker = d.add('breaker', 700, 220)
    d.wire(breaker, 'partner-1')
    for (const s of servers) d.wire(s, cache).wire(s, breaker)
  },
  'dia-das-maes': (d) => capstone(d, {}),
  laboratorio: (d) => {
    // A conta: revelar pede 6 núcleos de worker (C4 + C2), o servidor e o banco, 2 cada.
    // E a memória: um álbum são 4 fotos de 600 MB de uma vez, 2,4 GB. Por isso o servidor
    // e o banco são da família geral (4 GB): na de computação, com 2 GB, o álbum não cabe.
    // Dá pra fazer melhor: um cache tira as visitas do banco e deixa a galeria mais rápida.
    const server = d.add('server', 480, 300)
    const db = d.add('db', 920, 300)
    const queue = d.add('queue', 700, 480)
    const w1 = d.add('worker', 920, 460)
    const w2 = d.add('worker', 700, 60)
    d.machine(server, 'G2').machine(db, 'G2').machine(w1, 'C4').machine(w2, 'C2')
    d.wire(USERS, server).wire(server, db).wire(server, queue)
    d.wire(queue, w1).wire(queue, w2).wire(w1, db).wire(w2, db)
  },
  embarque: (d) => {
    // A conta direta: três servidores de 2 núcleos (sobram 4 quando um cai), cache pros
    // voos de sempre e um banco de 2 núcleos pros check-ins. A família geral é folga: com
    // 2 GB, três da computação enchem a memória numa rajada e recusam um pedido ou outro,
    // mas ainda passam, e custam menos. Dá pra fazer melhor.
    const lb = d.add('lb', 260, 300)
    const db = d.add('db', 920, 300)
    const cache = d.add('cache', 700, 40)
    d.machine(db, 'C2').wire(USERS, lb)
    for (const y of [140, 300, 460]) {
      const s = d.add('server', 480, y)
      d.machine(s, 'G2').wire(lb, s).wire(s, db).wire(s, cache)
    }
  },
  matricula: (d) => {
    // As três máquinas da prefeitura atrás do balanceador, em rodízio ponderado, e mais duas
    // compradas pro dia em que a grande cair: sem ela, ficam 10 núcleos pra uns 9 ocupados.
    // O banco de 2 núcleos é folga, e a compra pode ser menor: dá pra fazer melhor.
    const lb = d.add('lb', 260, 300)
    const db = d.add('db', 920, 300)
    d.machine(db, 'C2').balance(lb, 'weighted').wire(USERS, lb)
    d.machine(d.add('server', 700, 60), 'C4').machine(d.add('server', 700, 480), 'C2')
    for (const s of d.ids('server')) d.wire(lb, s).wire(s, db)
  },
  'ultimo-dia': (d) => {
    // A conta: as declarações ocupam uns 3,3 núcleos, e as simulações quase nada. Cinco
    // máquinas de 2 núcleos deixam 8 quando uma cai. O menos conexões é o que faz as
    // pequenas funcionarem: no rodízio, este mesmo desenho reprova. Dá pra fazer melhor.
    const lb = d.add('lb', 260, 300)
    const db = d.add('db', 920, 300)
    d.machine(db, 'C2').balance(lb, 'least').wire(USERS, lb)
    for (const y of [20, 140, 260, 380, 480]) {
      const s = d.add('server', 480, y)
      d.machine(s, 'C2').wire(lb, s).wire(s, db)
    }
  },
  deploy: (d) => {
    // O balanceador já veio em menos conexões: volta pro rodízio, pra o servidor com
    // defeito receber só a parte dele. Com seis servidores a parte é um sexto, e sobra
    // núcleo pras buscas não esperarem atrás das compras. Dá pra fazer melhor: os
    // servidores são da família geral, e a de computação custa menos.
    const [lb] = d.ids('lb')
    const db = d.add('db', 920, 300)
    d.machine(db, 'C2').balance(lb, 'round')
    for (const y of [0, 100, 200, 300, 400, 480]) {
      const s = d.add('server', 480 + (y % 200 === 0 ? 0 : 140), y)
      d.machine(s, 'G2').wire(lb, s).wire(s, db)
    }
    d.wire(USERS, lb)
  },
  resultado: (d) => {
    // O aplicativo espera cada vez mais entre uma tentativa e outra, e um banco de 4 núcleos
    // tem sobra pra esvaziar o atraso quando volta ao normal. As páginas e as consultas
    // ocupam 4 núcleos de servidor: com 8, o lote de 5 páginas quase não espera. Dá pra
    // fazer melhor: 6 núcleos bastam, e custam menos.
    const lb = d.add('lb', 260, 300)
    const db = d.add('db', 920, 300)
    d.choose(USERS, 'retry', 'wait').machine(db, 'C4').wire(USERS, lb)
    for (const y of [180, 420]) {
      const s = d.add('server', 480, y)
      d.machine(s, 'C4').wire(lb, s).wire(s, db)
    }
  },
  placar: (d) => {
    // Só um pedido busca a cópia nova, e os outros esperam no cache: um banco de 2 núcleos
    // monta as 3 telas e grava os comentários. Quem espera ocupa memória do servidor, uns
    // 7 GB, e por isso ele tem 8. Dá pra fazer melhor: uma máquina da família de memória
    // tem os mesmos 8 GB com menos núcleos, e custa menos.
    const server = d.add('server', 480, 300)
    const db = d.add('db', 920, 300)
    const cache = d.add('cache', 700, 60)
    d.machine(server, 'G4').machine(db, 'C2').choose(cache, 'refill', 'one')
    d.wire(USERS, server).wire(server, db).wire(server, cache)
  },
  rastreio: (d) => {
    // A conta: o banco precisa de 5,2 núcleos no pico, 4,2 de consulta e 1 de atualização.
    // Um banco de 4 com uma réplica de 2 custa R$ 500, contra R$ 720 do banco de 8. A leitura
    // se divide pelos núcleos, e a gravação fica toda no principal: ele termina com 3,8 de 4,
    // e a réplica com 1,4 de 2. O servidor trata 11 MB por segundo: 2 núcleos. Dá pra fazer
    // melhor: o servidor é da família geral, e o da computação tem os mesmos 2 núcleos por menos.
    const server = d.add('server', 480, 300)
    const db = d.add('db', 920, 200)
    const replica = d.add('replica', 920, 420)
    d.machine(server, 'G2').machine(db, 'C4').machine(replica, 'C2')
    d.wire(USERS, server).wire(server, db).wire(db, replica).wire(server, replica)
  },
  fechamento: (d) => {
    // A conta da memória, sem trocar de família: quem sobra depois da queda segura uns
    // 4,5 GB de relatório esperando o banco, e o banco, que monta e segura, uns 3 GB e 3,5
    // núcleos. Com a folga do pico, 8 GB em cada um: a máquina geral de 4 núcleos, em dois
    // servidores e no banco. Dá pra fazer melhor: o servidor não usa os núcleos, e a
    // família de memória tem os mesmos 8 GB com 2, por menos.
    const lb = d.add('lb', 260, 300)
    const db = d.add('db', 920, 300)
    d.machine(db, 'G4').wire(USERS, lb)
    for (const y of [180, 420]) {
      const s = d.add('server', 480, y)
      d.machine(s, 'G4').wire(lb, s).wire(s, db)
    }
  },
  rotas: (d) => {
    // As três contas da prancha: o servidor pelo pico (3 núcleos ocupados, máquina de 4), os
    // workers pelo prazo (uns 100 MB em 32 s: 4 núcleos, em duas máquinas de 2) e o banco pelo
    // que os workers terminam. O banco fica como veio, com 2 núcleos: é folga, e dá pra fazer
    // melhor, porque o que 4 núcleos de worker entregam cabe no que o menor banco grava.
    d.machine('server-1', 'C4')
    for (const y of [140, 460]) {
      const w = d.add('worker', 920, y)
      d.machine(w, 'C2').wire('queue-1', w).wire(w, 'db-1')
    }
  },
  'encurtador-1': (d) => shortener(d, 1),
  'encurtador-2': (d) => shortener(d, 2),
  'encurtador-3': (d) => shortener(d, 3),
  'notificacoes-1': (d) => notifier(d, 1),
  'notificacoes-2': (d) => notifier(d, 2),
  'notificacoes-3': (d) => notifier(d, 3),
  'video-1': (d) => videoSite(d, 1),
  'video-2': (d) => videoSite(d, 2),
  'video-3': (d) => videoSite(d, 3),
  'loja-1': (d) => store(d, 1),
  'loja-2': (d) => store(d, 2),
  'loja-3': (d) => store(d, 3),
  'feed-1': (d) => feed(d, 1),
  'feed-2': (d) => feed(d, 2),
  'feed-3': (d) => feed(d, 3),
  'api-1': (d) => api(d, 1),
  'api-2': (d) => api(d, 2),
  'api-3': (d) => api(d, 3),
}

/**
 * O encurtador de links até a etapa `step`, como alguém que respondeu cada pergunta na
 * ordem: balanceador e servidores (1), cache (2), réplica (3).
 */
export function shortener(d: Draft, step: number, servers = 3): void {
  const lb = d.add('lb', 260, 300)
  for (let i = 0; i < servers; i++) d.add('server', 480, 140 + i * 140)
  const db = d.add('db', 920, 300)
  d.wire(USERS, lb)
  for (const s of d.ids('server')) d.wire(lb, s).wire(s, db)
  if (step >= 2) {
    const cache = d.add('cache', 700, 40)
    for (const s of d.ids('server')) d.wire(s, cache)
  }
  if (step >= 3) {
    const replica = d.add('replica', 920, 440)
    d.wire(db, replica)
    for (const s of d.ids('server')) d.wire(s, replica)
  }
}

/**
 * O sistema de avisos até a etapa `step`, como alguém que respondeu cada pergunta na
 * ordem: fila e dois workers (1), mais um servidor e um worker pra campanha (2), e um
 * worker de sobra pra quando um cair (3).
 */
export function notifier(d: Draft, step: number, o: { servers?: number; workers?: number; queue?: boolean } = {}): void {
  const servers = o.servers ?? (step >= 2 ? 3 : 2)
  const workers = o.workers ?? step + 1
  const lb = d.add('lb', 260, 300)
  for (let i = 0; i < servers; i++) d.add('server', 480, 20 + i * 130)
  const db = d.add('db', 920, 60)
  d.wire(USERS, lb)
  for (const s of d.ids('server')) d.wire(lb, s).wire(s, db)
  if (o.queue === false) return
  const queue = d.add('queue', 680, 440)
  for (const s of d.ids('server')) d.wire(s, queue)
  for (let i = 0; i < workers; i++) {
    const w = d.add('worker', 840 + (i % 2) * 140, 240 + Math.floor(i / 2) * 120)
    d.wire(queue, w).wire(w, db)
  }
}

/**
 * A loja, o caso grande. Etapa 1: balanceador, três servidores, banco e CDN, com as compras
 * indo direto ao serviço de pagamento. Etapa 2 (a promoção): cinco servidores, cache pras
 * páginas que se repetem, fila e dois workers pras notas fiscais. Etapa 3 (tudo junto): mais
 * um servidor e um worker pro movimento maior, réplica pras buscas, limitador na entrada,
 * entre a CDN e o balanceador, e disjuntor entre os servidores e o pagamento. São os doze
 * tipos de peça, dezenove na folha.
 */
export interface StoreOptions {
  servers?: number
  workers?: number
  cdn?: boolean
  limiter?: boolean
  breaker?: boolean
  cache?: boolean
  replica?: boolean
  queue?: boolean
}

export function store(d: Draft, step: number, o: StoreOptions = {}): void {
  const PAYMENT = 'partner-1'
  // Em camadas, da esquerda pra direita: a entrada numa linha só, os servidores em duas colunas
  // desencontradas, o que eles chamam numa coluna (disjuntor, cache, banco, réplica e fila) e,
  // no canto, o parceiro e os workers.
  const spots: [number, number][] = [[560, 40], [560, 220], [560, 400], [690, 130], [690, 310], [690, 480]]
  const lb = d.add('lb', 430, 240)
  const servers = spots.slice(0, o.servers ?? [3, 5, 6][step - 1]).map(([x, y]) => d.add('server', x, y))
  const db = d.add('db', 830, 240)
  // A entrada: usuários, CDN, limitador (na última etapa) e balanceador, nessa ordem. O que a
  // CDN não tem guardado passa pelo limitador antes de chegar ao balanceador.
  let entry = USERS
  if (o.cdn ?? true) {
    const cdn = d.add('cdn', 170, 240)
    d.wire(entry, cdn)
    entry = cdn
  }
  if (o.limiter ?? step >= 3) {
    const limiter = d.add('limiter', 300, 240)
    d.wire(entry, limiter)
    entry = limiter
  }
  d.wire(entry, lb)
  // A compra depende do pagamento: os servidores chamam direto ou, na última etapa, pelo disjuntor.
  let pay = PAYMENT
  if (o.breaker ?? step >= 3) {
    pay = d.add('breaker', 830, 40)
    d.wire(pay, PAYMENT)
  }
  for (const s of servers) d.wire(lb, s).wire(s, db).wire(s, pay)
  if (step < 2) return
  if (o.cache ?? true) {
    const cache = d.add('cache', 830, 130)
    for (const s of servers) d.wire(s, cache)
  }
  if (o.replica ?? step >= 3) {
    const replica = d.add('replica', 830, 350)
    d.wire(db, replica)
    for (const s of servers) d.wire(s, replica)
  }
  if (o.queue ?? true) {
    const queue = d.add('queue', 830, 460)
    for (const s of servers) d.wire(s, queue)
    const places: [number, number][] = [[960, 240], [960, 350], [960, 460]]
    for (const [x, y] of places.slice(0, o.workers ?? (step >= 3 ? 3 : 2))) {
      const worker = d.add('worker', x, y)
      d.wire(queue, worker).wire(worker, db)
    }
  }
}

/**
 * O site de vídeos até a etapa `step`: CDN pra assistir e fila pra enviar (1), cache pra
 * página do vídeo viral (2), e mais servidores pra perder um sem cair (3).
 */
export function videoSite(d: Draft, step: number, o: { servers?: number; cdn?: boolean; queue?: boolean; cache?: boolean; workers?: number } = {}): void {
  const servers = o.servers ?? (step >= 3 ? 4 : 2)
  const lb = d.add('lb', 260, 300)
  for (let i = 0; i < servers; i++) d.add('server', 480, 20 + i * 130)
  const db = d.add('db', 920, 60)
  if (o.cdn === false) d.wire(USERS, lb)
  else {
    const cdn = d.add('cdn', 40, 140)
    d.wire(USERS, cdn).wire(cdn, lb)
  }
  for (const s of d.ids('server')) d.wire(lb, s).wire(s, db)
  if (o.cache ?? step >= 2) {
    const cache = d.add('cache', 700, 40)
    for (const s of d.ids('server')) d.wire(s, cache)
  }
  if (o.queue === false) return
  const queue = d.add('queue', 700, 460)
  for (const s of d.ids('server')) d.wire(s, queue)
  for (let i = 0; i < (o.workers ?? 2); i++) {
    const w = d.add('worker', 920, 240 + i * 120)
    d.wire(queue, w).wire(w, db)
  }
}

export interface CapstoneOptions {
  cdn?: boolean
  cache?: boolean
  queue?: boolean
  /** Total de servidores, contando o que já vem na prancha. */
  servers?: number
  workers?: number
}

/** A última prancha, com cada peça podendo ser deixada de fora (os testes usam isso). */
export function capstone(d: Draft, o: CapstoneOptions): void {
  const lb = d.add('lb', 260, 300)
  const cdn = o.cdn === false ? null : d.add('cdn', 40, 140)
  const ys = [200, 400, 500, 100]
  for (let i = 1; i < (o.servers ?? 4); i++) d.add('server', 480, ys[i - 1])
  const cache = o.cache === false ? null : d.add('cache', 700, 40)
  const queue = o.queue === false ? null : d.add('queue', 700, 500)
  const workers = queue ? [360, 440, 520].slice(0, o.workers ?? 2).map((y) => d.add('worker', 920, y)) : []
  if (cdn) d.wire(USERS, cdn).wire(cdn, lb)
  else d.wire(USERS, lb)
  for (const s of d.ids('server')) {
    d.wire(lb, s).wire(s, 'db-1')
    if (cache) d.wire(s, cache)
    if (queue) d.wire(s, queue)
  }
  for (const wk of workers) d.wire(queue!, wk).wire(wk, 'db-1')
}

export function solve(level: Level): Design {
  const draft = new Draft(level)
  SOLUTIONS[level.id](draft)
  return draft.design
}

export function solveById(id: string): Design {
  return solve(SHEETS.find((l) => l.id === id)!)
}

/**
 * O feed de rede social. Etapa 1: balanceador, três servidores, banco e uma réplica, que
 * divide as leituras (cada pessoa lê a própria linha do tempo, então o cache não ajuda).
 * Etapa 2 (alguém famoso posta): cinco servidores, cache pra postagem que todo mundo abre,
 * fila e dois workers pras entregas. Etapa 3 (o banco cai no meio da entrega): mais um
 * servidor e um worker pro movimento maior, uma segunda réplica pra sobrar leitura depois
 * que a primeira assume, e os workers ligados também nas réplicas.
 */
export interface FeedOptions {
  servers?: number
  workers?: number
  cache?: boolean
  replicas?: number
  queue?: boolean
  /** Os workers ligados também nas réplicas: é o que mantém a entrega andando depois da queda. */
  backup?: boolean
}

export function feed(d: Draft, step: number, o: FeedOptions = {}): void {
  // Em camadas, da esquerda pra direita: balanceador, os servidores em duas colunas
  // desencontradas, o que eles chamam numa coluna (cache, banco, réplicas e fila) e os workers.
  const spots: [number, number][] = [[410, 40], [410, 220], [410, 400], [540, 130], [540, 310], [540, 480]]
  const lb = d.add('lb', 230, 300)
  const servers = spots.slice(0, o.servers ?? [3, 5, 6][step - 1]).map(([x, y]) => d.add('server', x, y))
  const db = d.add('db', 700, 150)
  d.wire(USERS, lb)
  for (const s of servers) d.wire(lb, s).wire(s, db)
  if (o.cache ?? step >= 2) {
    const cache = d.add('cache', 700, 40)
    for (const s of servers) d.wire(s, cache)
  }
  const replicas = [260, 370].slice(0, o.replicas ?? (step >= 3 ? 2 : 1)).map((y) => d.add('replica', 700, y))
  for (const r of replicas) {
    d.wire(db, r)
    for (const s of servers) d.wire(s, r)
  }
  if (!(o.queue ?? step >= 2)) return
  const queue = d.add('queue', 700, 480)
  for (const s of servers) d.wire(s, queue)
  const places: [number, number][] = [[860, 260], [860, 370], [860, 480], [860, 150]]
  for (const [x, y] of places.slice(0, o.workers ?? (step >= 3 ? 3 : 2))) {
    const worker = d.add('worker', x, y)
    d.wire(queue, worker).wire(worker, db)
    if (o.backup ?? step >= 3) for (const r of replicas) d.wire(worker, r)
  }
}

/**
 * A API pública de pagamentos. Etapa 1: balanceador, três servidores e banco, com as cobranças
 * indo direto à operadora do cartão. Etapa 2 (um cliente em laço): limitador na entrada, cache
 * pras consultas que passaram a se repetir e mais um servidor, que a cota do cliente em laço
 * também ocupa. Etapa 3 (a operadora engasga): disjuntor entre os servidores e a operadora, o
 * aplicativo esperando cada vez mais entre as tentativas, e mais dois servidores: um pro
 * movimento, que cresceu, e outro pra onda de cobranças que chega quando ela volta.
 */
export interface ApiOptions {
  servers?: number
  limiter?: boolean
  cache?: boolean
  breaker?: boolean
  replica?: boolean
  /** O que o aplicativo faz sem resposta. Na última etapa, espera cada vez mais. */
  retry?: Choices['retry']
}

export function api(d: Draft, step: number, o: ApiOptions = {}): void {
  const OPERATOR = 'partner-1'
  // Em camadas, da esquerda pra direita: a entrada numa linha só, os servidores em duas colunas
  // desencontradas, e o que eles chamam numa coluna (disjuntor, cache e banco).
  const spots: [number, number][] = [[430, 60], [430, 240], [430, 420], [560, 150], [560, 330], [560, 480]]
  const lb = d.add('lb', 300, 300)
  const servers = spots.slice(0, o.servers ?? [3, 4, 6][step - 1]).map(([x, y]) => d.add('server', x, y))
  const db = d.add('db', 760, 340)
  let entry = USERS
  if (o.limiter ?? step >= 2) {
    const limiter = d.add('limiter', 170, 300)
    d.wire(entry, limiter)
    entry = limiter
  }
  d.wire(entry, lb)
  // A cobrança depende da operadora: os servidores chamam direto ou, na última etapa, pelo disjuntor.
  let pay = OPERATOR
  if (o.breaker ?? step >= 3) {
    pay = d.add('breaker', 760, 20)
    d.wire(pay, OPERATOR)
  }
  for (const s of servers) d.wire(lb, s).wire(s, db).wire(s, pay)
  if (o.cache ?? step >= 2) {
    const cache = d.add('cache', 760, 180)
    for (const s of servers) d.wire(s, cache)
  }
  if (o.replica) {
    const replica = d.add('replica', 900, 440)
    d.wire(db, replica)
    for (const s of servers) d.wire(s, replica)
  }
  const retry = o.retry ?? (step >= 3 ? 'wait' : 'now')
  if (retry !== 'now') d.choose(USERS, 'retry', retry)
}
