import type { WireRefusal } from '../engine/design.ts'
import { chosen, costAt, machineOf, MACHINES, memoryOf, RESILIENCE, specOf, SPECS, SPEED, TIMING, usesMachine } from '../engine/pieces.ts'
import type { Cause, Design, PieceKind, PieceNode, SimEvent, Size } from '../engine/types.ts'
import { API_RETRY, INTERVIEW_SCALE } from '../game/levels.ts'
import type { AdvancedId, CaseId, LevelId, Tier } from '../game/levels.ts'
import type { Reach, Remedy, Scope } from '../game/scope.ts'
import { aliasOf, masked, provider } from './provider.ts'
import { SLOT_MS, WORKER_TASK_MS, cap, count, createFormat, dataOf, helped, inTen, namer, pairKey, reliefFor, requirementValue, sharesReads, worth } from './shared.ts'
import type { AdvancedText, CaseText, LevelText, Messages, PieceRef, PieceText, RequestWords, SheetWords, Vocab } from './types.ts'

/**
 * Português do Brasil: o idioma em que o jogo foi escrito.
 *
 * Os textos citam os números das peças direto de `SPECS` e `TIMING`, pra nunca
 * ficarem diferentes do que o motor simula.
 */

const format = createFormat({ tag: 'pt-BR', money: (amount) => `R$ ${amount}`, and: 'e' })
const { money, seconds, rate } = format

const { server, db, cache, queue, worker, lb, limiter, breaker, partner } = SPECS

/** 2500 → "2,5 segundos" · 1000 → "1 segundo" */
function secs(ms: number): string {
  const s = ms / 1000
  return `${format.number(s)} ${s === 1 ? 'segundo' : 'segundos'}`
}

// ───────────── peças ─────────────

const plain: Record<PieceKind, PieceText> = {
  client: {
    label: 'Usuários',
    name: 'Usuários',
    does: 'Quem faz os pedidos. Só conhecem um endereço.',
    facts: () => [`Desistem se a resposta demorar mais de ${seconds(TIMING.patience)}`],
  },
  cdn: {
    label: 'CDN',
    name: 'CDN',
    does: 'Fica entre os usuários e o sistema. Guarda cópia das fotos e repassa o resto pra origem.',
    facts: () => ['Responde foto repetida sem tocar nos servidores', 'Na primeira vez de cada foto, busca na origem'],
  },
  lb: {
    label: 'Balanceador',
    name: 'Balanceador',
    does: 'Recebe os pedidos e reveza entre os servidores ligados nele.',
    facts: () => [`Leva ${seconds(TIMING.detect)} pra perceber que um servidor caiu`, 'Depois disso, para de mandar pedidos pra ele'],
  },
  server: {
    label: 'Servidor',
    name: 'Servidor',
    does: 'Recebe o pedido, faz a parte dele e busca os dados em outra peça. Não guarda nada.',
    facts: (s) => [
      `Atende ${s.slots} pedidos por vez`,
      `Mais ${s.queue} esperam na fila, o resto é recusado`,
      'Fica com a vaga presa enquanto espera o banco',
    ],
  },
  cache: {
    label: 'Cache',
    name: 'Cache',
    does: 'Memória rápida ao lado do servidor. Responde na hora o que já foi perguntado antes.',
    facts: () => [`Guarda os ${cache.cap} itens mais recentes`, 'Começa vazio e vai enchendo com o uso'],
  },
  db: {
    label: 'Banco',
    name: 'Banco de dados',
    does: 'Guarda os dados. Toda leitura e toda gravação terminam aqui.',
    facts: (s) => [`Atende ${s.slots} operações por vez`, `Leitura leva ${seconds(db.readMs)}, gravação leva ${seconds(db.writeMs)}`],
  },
  replica: {
    label: 'Réplica',
    name: 'Réplica',
    does: 'Cópia do banco principal. Divide as leituras com ele e assume se ele cair.',
    facts: (s) => [
      'Só tem os dados se o banco principal estiver ligado nela',
      `Atende ${s.slots} leituras por vez`,
      `Leva ${seconds(TIMING.failover)} pra assumir as gravações`,
    ],
  },
  queue: {
    label: 'Fila',
    name: 'Fila',
    does: 'Guarda tarefas pra depois. O servidor deixa a tarefa e libera o cliente na hora.',
    facts: () => [`Cabem ${queue.cap} tarefas`, 'Só esvazia se tiver worker puxando'],
  },
  worker: {
    label: 'Worker',
    name: 'Worker',
    does: 'Puxa tarefas da fila e processa no ritmo dele. No fim, grava o resultado no banco.',
    facts: () => [`Processa ${worker.slots} tarefas por vez`, `Cada tarefa leva uns ${seconds(WORKER_TASK_MS)}, contando a gravação no banco`],
  },
  limiter: {
    label: 'Limitador',
    name: 'Limitador de taxa',
    does: 'Fica na entrada e conta os pedidos de cada endereço. Quem manda demais leva erro ali mesmo, sem chegar aos servidores.',
    facts: () => [`Deixa passar ${limiter.cap} pedidos por segundo de cada endereço`, 'Cliente de verdade manda pouco e passa sempre'],
  },
  breaker: {
    label: 'Disjuntor',
    name: 'Disjuntor',
    does: 'Fica entre o servidor e um serviço de fora. Como o disjuntor do quadro de luz, desarma quando o serviço começa a falhar, pra não prender as vagas do servidor.',
    facts: () => [],
    states: {
      closed: { name: 'Fechado', does: `as chamadas passam. Espera cada resposta por ${seconds(RESILIENCE.wait)}.` },
      open: { name: 'Aberto', does: `com ${breaker.cap} falhas seguidas, desarma e devolve erro na hora por ${seconds(RESILIENCE.open)}.` },
      half: { name: 'Meio aberto', does: 'depois deixa um pedido passar, de teste. Voltou bem, fecha. Falhou, abre de novo.' },
    },
    statesNote: 'Os nomes vêm da elétrica: circuito fechado deixa passar, aberto corta.',
  },
  partner: {
    label: 'Parceiro',
    name: 'Parceiro',
    does: 'Um serviço de outra empresa, que o servidor chama antes de gravar a compra. Não é seu: não dá pra tirar nem trocar de tamanho.',
    facts: () => [`Responde em ${seconds(partner.work)} quando está bem`, `Quando trava, demora ${seconds(RESILIENCE.stall)}`],
  },
}

/** Com uma máscara de provedor escolhida, o nome de cada peça é o do serviço (ver provider.ts). */
const pieces = masked(plain, 'pt')

const name = namer(pieces)

// ───────────── nomes com artigo ─────────────

type Gender = 'o' | 'a' | 'os'
const GENDER: Record<PieceKind, Gender> = {
  client: 'os',
  cdn: 'a',
  lb: 'o',
  server: 'o',
  cache: 'o',
  db: 'o',
  replica: 'a',
  queue: 'a',
  worker: 'o',
  limiter: 'o',
  breaker: 'o',
  partner: 'o',
}

/**
 * O nome dentro de uma frase. Com a máscara, a palavra do jogo vai na frente do nome do
 * serviço ("o servidor EC2 A", "a fila SQS"): a frase continua concordando, e quem lê liga o
 * conceito ao nome.
 */
function inPhrase(p: PieceRef): string {
  const alias = aliasOf(p.kind, 'pt')
  if (!alias || alias.whole) return name(p)
  const word = p.kind === 'cdn' ? plain.cdn.label : plain[p.kind].label.toLowerCase()
  return `${word} ${name(p)}`
}

/** "o Servidor A", "a Fila" */
const the = (p: PieceRef) => `${GENDER[p.kind]} ${inPhrase(p)}`
/** "O Servidor A" */
const The = (p: PieceRef) => cap(the(p))
/** "do Servidor A", "da Fila" */
const ofThe = (p: PieceRef) => `d${GENDER[p.kind]} ${inPhrase(p)}`
/** "no Servidor A", "na Fila" */
const inThe = (p: PieceRef) => `n${GENDER[p.kind]} ${inPhrase(p)}`
/** "pro Servidor A", "pra Fila" */
function toThe(p: PieceRef): string {
  const g = GENDER[p.kind]
  return `${g === 'a' ? 'pra' : g === 'o' ? 'pro' : 'pros'} ${inPhrase(p)}`
}

// ───────────── por que duas peças não se ligam ─────────────

const NOT_DB = 'Usuários não acessam o banco direto. Quem lê e grava é o servidor.'
const LB_ONLY = 'O balanceador só distribui pedidos entre servidores.'
const CDN_ONLY = 'A CDN só repassa pedidos pra um servidor ou balanceador.'
const CACHE_ALONE = 'O cache não busca no banco sozinho. O servidor consulta o cache e, se não achar, vai ao banco.'

/** Só os pares em que a explicação ensina alguma coisa. Os outros ganham a frase genérica. */
export const whyNot: Record<string, string> = {
  [pairKey('client', 'db')]: NOT_DB,
  [pairKey('client', 'replica')]: NOT_DB,
  [pairKey('client', 'cache')]: 'Usuários não consultam o cache direto. Quem consulta é o servidor.',
  [pairKey('client', 'queue')]: 'Usuários não escrevem na fila. O servidor recebe o pedido e deixa a tarefa lá.',
  [pairKey('client', 'worker')]: 'Usuários não falam com o worker. Ele só puxa tarefas da fila.',
  [pairKey('lb', 'db')]: LB_ONLY,
  [pairKey('lb', 'replica')]: LB_ONLY,
  [pairKey('lb', 'cache')]: LB_ONLY,
  [pairKey('lb', 'queue')]: LB_ONLY,
  [pairKey('lb', 'worker')]: LB_ONLY,
  [pairKey('lb', 'lb')]: 'Um balanceador atrás do outro não ajuda aqui.',
  [pairKey('cdn', 'db')]: CDN_ONLY,
  [pairKey('cdn', 'replica')]: CDN_ONLY,
  [pairKey('cdn', 'cache')]: CDN_ONLY,
  [pairKey('cdn', 'queue')]: CDN_ONLY,
  [pairKey('cdn', 'worker')]: CDN_ONLY,
  [pairKey('server', 'server')]: 'Servidores não chamam uns aos outros. Pra dividir os pedidos, coloque um balanceador na frente deles.',
  [pairKey('server', 'worker')]: 'O servidor não chama o worker. Ele deixa a tarefa na fila e o worker puxa de lá.',
  [pairKey('cache', 'db')]: CACHE_ALONE,
  [pairKey('cache', 'replica')]: CACHE_ALONE,
  [pairKey('db', 'db')]: 'Dois bancos principais não compartilham dados. Pra ter uma cópia, use uma réplica.',
  [pairKey('db', 'queue')]: 'A fila entrega tarefas pros workers. Quem grava no banco é o worker.',
  [pairKey('replica', 'replica')]: 'Réplica copia do banco principal, não de outra réplica.',
  [pairKey('client', 'breaker')]: 'O disjuntor não atende usuários. Ele fica entre o servidor e o serviço de fora.',
  [pairKey('client', 'partner')]: 'Os usuários não falam com o parceiro. Quem chama é o servidor.',
  [pairKey('lb', 'breaker')]: LB_ONLY,
  [pairKey('lb', 'partner')]: LB_ONLY,
  [pairKey('breaker', 'db')]: 'O disjuntor protege a chamada pro serviço de fora, não o banco.',
}

function refusal(why: WireRefusal): string {
  switch (why.code) {
    case 'self':
      return 'Uma peça não se liga nela mesma.'
    case 'missing':
      return 'Peça não encontrada.'
    case 'pair':
      return whyNot[pairKey(why.a, why.b)] ?? `${pieces[why.a].label} e ${pieces[why.b].label} não se ligam.`
    case 'duplicate':
      return 'Essas peças já estão ligadas.'
    case 'replica-fed':
      return 'Essa réplica já copia de outro banco.'
    case 'worker-fed':
      return 'Esse worker já puxa tarefas de outra fila.'
  }
}

// ───────────── narração do ensaio ─────────────

// ───────────── concordância com o nome dos pedidos ─────────────

/** "das consultas", "dos acessos" */
const ofThePlural = (w: RequestWords) => `${w.female ? 'das' : 'dos'} ${w.many}`
/** "as fotos", "os links" */
const thePlural = (w: RequestWords) => `${w.female ? 'as' : 'os'} ${w.many}`
/** "atendidas", "atendidos"; "processada", "processado" */
const agree = (w: RequestWords, stem: string, plural = true) => `${stem}${w.female ? 'a' : 'o'}${plural ? 's' : ''}`

function event(ev: SimEvent, design: Design, { phases, requests }: SheetWords): string {
  const at = (i: number) => design.nodes[i]
  switch (ev.code) {
    case 'phase':
      return phases[ev.index] ? `${phases[ev.index]}.` : ''
    case 'first-ok':
      return 'A primeira resposta voltou pros usuários.'
    case 'crash':
      return `${The(at(ev.node))} caiu.`
    case 'recover':
      return `${The(at(ev.node))} voltou ao ar.`
    case 'fault':
      return `${The(at(ev.node))} recebeu uma versão com defeito: continua no ar, mas responde erro na hora. Ninguém percebeu.`
    case 'fixed':
      return `${The(at(ev.node))} voltou pra versão boa.`
    case 'slow':
      if (ev.factor) return `${The(at(ev.node))} ficou ${format.number(ev.factor)} vezes mais lento. Ainda responde, mas cada ${requests.read.one} demora.`
      return `${The(at(ev.node))} ficou lento: continua respondendo, mas leva ${seconds(RESILIENCE.stall)}.`
    case 'fast':
      return `${The(at(ev.node))} voltou a responder no tempo normal.`
    case 'tripped':
      return `${The(at(ev.node))} abriu: ${the(at(ev.of))} não responde a tempo, então ele passou a recusar na hora e as vagas dos servidores ficam livres.`
    case 'reset':
      return `${The(at(ev.node))} fechou de novo: o pedido de teste voltou bem.`
    case 'limiting':
      return `${The(at(ev.node))} começou a cortar o excesso do robô.`
    case 'lured':
      return `${The(at(ev.node))} está mandando pedidos a mais ${toThe(at(ev.to))}: quem devolve erro na hora fica com poucos pedidos em andamento e parece o mais livre.`
    case 'resend':
      return 'Sem resposta, o aplicativo mandou de novo. O pedido antigo continua lá.'
    case 'flood':
      return `Dos últimos ${ev.of} pedidos que chegaram ${inThe(at(ev.node))}, ${ev.again} eram repetição.`
    case 'refill': {
      const expired = `Uma cópia venceu ${inThe(at(ev.node))}`
      if (ev.how === 'all') return `${expired}, e ${ev.others + 1} pedidos foram ao banco buscar a mesma coisa.`
      const [one, many] = ev.how === 'one' ? ['outro esperou', 'esperaram'] : ['outro recebeu a antiga', 'receberam a antiga']
      return `${expired}. Um pedido foi buscar a nova, e ${ev.others === 1 ? one : `${ev.others} ${many}`}.`
    }
    case 'detected': {
      const node = at(ev.node)
      if (ev.by.length === 1) {
        return `${The(at(ev.by[0]))} percebeu a queda ${ofThe(node)} e parou de mandar pedidos pra lá.`
      }
      return `Os vizinhos perceberam a queda ${ofThe(node)} e pararam de mandar pedidos pra lá.`
    }
    case 'promoted':
      return `${The(at(ev.node))} assumiu o lugar do banco principal e passou a aceitar ${requests.write.many}.`
    case 'cache-warm':
      return at(ev.node).kind === 'cdn'
        ? `${The(at(ev.node))} já guardou ${thePlural(requests.static)}: mais da metade ${requests.static.female ? 'delas' : 'deles'} nem chega aos servidores.`
        : `${The(at(ev.node))} esquentou: mais da metade ${ofThePlural(requests.read)} já nem chega ao banco.`
    case 'backlog': {
      const node = at(ev.node)
      const hasWorker = design.wires.some((w) => w.from === node.id)
      return hasWorker
        ? `${The(node)} está segurando as tarefas enquanto os workers trabalham.`
        : `${The(node)} está acumulando tarefas e não tem worker pra puxar.`
    }
    case 'drained':
      return `${The(at(ev.node))} zerou: os workers deram conta de tudo.`
    case 'traffic-end':
      return 'O movimento acabou. Esperando as últimas respostas.'
    case 'fail':
      return failure(ev, design)
  }
}

function failure(ev: Extract<SimEvent, { code: 'fail' }>, design: Design): string {
  const node = design.nodes[ev.node]
  const N = The(node)
  switch (ev.reason) {
    case 'no-entry':
      return 'Os pedidos não têm pra onde ir: os usuários não estão ligados a nada.'
    case 'no-db':
      return `${N} recebeu o pedido, mas não tem banco pra consultar.`
    case 'overload':
      if (node.kind === 'server') {
        return `${N} lotou: ${specOf(node).slots} vagas ocupadas e fila de espera cheia. Começou a recusar pedidos.`
      }
      return `${N} lotou: chega mais do que dá pra responder. Começou a recusar.`
    case 'memory':
      return `${N} ficou sem memória pra mais um pedido: os que estão lá dentro ocupam o resto. Começou a recusar.`
    case 'fault':
      return `${N} está com defeito: responde erro na hora.`
    case 'limited':
      return `${N} cortou um pedido: veio demais do mesmo endereço.`
    case 'breaker-open':
      return `${N} está aberto: recusa na hora, sem chamar o serviço de fora.`
    case 'breaker-timeout':
      return `${N} desistiu de esperar o serviço de fora.`
    case 'no-partner':
      return node.kind === 'breaker' ? `${N} não está ligado em nenhum serviço de fora.` : `${N} precisa do serviço de fora pra gravar e não está ligado nele.`
    case 'down':
      return `Ainda chegam pedidos ${inThe(node)}, que está fora do ar. Esses se perdem.`
    case 'db-down':
      return `${N} ficou sem banco: o que estava ligado caiu.`
    case 'lb-empty':
      return `${N} não tem nenhum servidor ligado pra repassar os pedidos.`
    case 'lb-no-healthy':
      return `${N} não tem mais nenhum servidor no ar.`
    case 'cdn-no-origin':
      return `${N} não tem de onde buscar: falta ligar num servidor ou balanceador.`
    case 'replica-empty':
      return `${N} não tem os dados: não recebe cópia de nenhum banco.`
    case 'replica-readonly':
      return `${N} só aceita leitura.`
    case 'queue-full':
      return `${N} encheu e começou a recusar tarefas.`
    case 'timeout':
      return `Um usuário desistiu de esperar. A espera mais longa foi ${inThe(node)}.`
    case 'no-answer':
      return `O aplicativo desistiu de um pedido que ninguém respondeu a tempo. A espera mais longa foi ${inThe(node)}.`
    case 'worker-no-db':
      return `${N} terminou uma tarefa e não tem banco pra gravar o resultado.`
    case 'no-handler':
    case 'job-stuck':
      return `${N} não conseguiu atender.`
  }
}

// ───────────── laudo ─────────────

function cause(c: Cause, design: Design, requests: Vocab): string {
  const node = design.nodes[c.node]
  const N = The(node)
  const pedidos = count(c.count, 'pedido', 'pedidos')
  const job = requests.job
  const notas = count(c.count, job.one, job.many)
  const one = c.count === 1
  switch (c.reason) {
    case 'no-entry':
      return `${cap(pedidos)} sem ter pra onde ir: os usuários não estão ligados a nenhuma peça.`
    case 'no-db':
      return `${N} recebeu ${pedidos} sem ter banco pra consultar.`
    case 'overload': {
      // O aplicativo tentou de novo: a peça recusou cada tentativa, e a linha conta só o pedido
      // que se perdeu de vez. Dizer "recusou N" aqui faria o número brigar com o da peça.
      if (c.tries !== undefined && c.tries > 1) {
        const lost = `${cap(pedidos)} ${one ? 'se perdeu' : 'se perderam'} ${inThe(node)}: o aplicativo tentou de novo, e na última tentativa `
        if (node.kind !== 'server') return `${lost}ainda chegava mais do que dava pra responder.`
        return c.behind === undefined ? `${lost}as vagas estavam ocupadas e a fila de espera cheia.` : `${lost}as vagas estavam presas esperando ${the(design.nodes[c.behind])}.`
      }
      if (node.kind === 'server') {
        return c.behind === undefined
          ? `${N} recusou ${pedidos}: vagas ocupadas e fila de espera cheia.`
          : `${N} recusou ${pedidos}: as vagas estavam presas esperando ${the(design.nodes[c.behind])}.`
      }
      return `${N} recusou ${count(c.count, 'operação', 'operações')}: chegou mais do que dava pra responder.`
    }
    case 'memory':
      if (c.copyAt !== undefined) return `${N} recusou ${pedidos}: a memória estava tomada por pedidos esperando a cópia nova ${ofThe(design.nodes[c.copyAt])}.`
      return c.behind === undefined
        ? `${N} recusou ${pedidos}: ${c.count === 1 ? 'ele não cabia' : 'eles não cabiam'} na memória.`
        : `${N} recusou ${pedidos}: a memória estava tomada por pedidos esperando ${the(design.nodes[c.behind])}.`
    case 'fault':
      return `${N} respondeu erro em ${pedidos}: estava com a versão com defeito.`
    case 'limited':
      return `${N} cortou ${pedidos}: vieram demais do mesmo endereço.`
    case 'breaker-open':
    case 'breaker-timeout': {
      const open = c.reason === 'breaker-open'
      // O aplicativo tentou de novo: o disjuntor recusou cada tentativa, e a linha conta só o que se perdeu de vez.
      if (c.tries !== undefined && c.tries > 1) {
        const lost = `${cap(count(c.count, requests.write.one, requests.write.many))} ${one ? 'se perdeu' : 'se perderam'} ${inThe(node)}: o aplicativo tentou de novo, e na última tentativa `
        return open ? `${lost}ele ainda estava aberto.` : `${lost}ele desistiu de esperar o serviço de fora.`
      }
      return open ? `${N} recusou ${pedidos} na hora: estava aberto, protegendo os servidores.` : `${N} desistiu de esperar o serviço de fora em ${pedidos}.`
    }
    case 'no-partner':
      return `${N} não tinha como chamar o serviço de fora em ${pedidos}.`
    case 'down':
      return `${cap(pedidos)} ${c.count === 1 ? 'foi mandado' : 'foram mandados'} ${toThe(node)} depois da queda.`
    case 'db-down':
      return `${N} ficou sem banco em ${c.job ? notas : pedidos}: o que estava ligado caiu.`
    case 'lb-empty':
      return `${N} recebeu ${pedidos} sem ter servidor pra repassar.`
    case 'lb-no-healthy':
      return `${N} ficou sem servidor no ar em ${pedidos}.`
    case 'cdn-no-origin':
      return `${N} não tinha de onde buscar em ${pedidos}: falta ligar num servidor ou balanceador.`
    case 'replica-empty':
      return `${N} respondeu erro em ${count(c.count, requests.read.one, requests.read.many)}: não recebe cópia de nenhum banco.`
    case 'replica-readonly':
      return `${N} recusou ${count(c.count, 'gravação', 'gravações')}: só aceita leitura.`
    case 'queue-full':
      return `${N} recusou ${count(c.count, 'tarefa', 'tarefas')} porque estava cheia.`
    case 'timeout':
      return `${count(c.count, 'usuário desistiu', 'usuários desistiram')} depois de ${seconds(c.after ?? TIMING.patience)}. A espera mais longa foi ${inThe(node)}.`
    case 'no-answer': {
      const { after = TIMING.patience, tries = 1 } = c
      const tried = tries === 1 ? `em ${seconds(after)}, e o aplicativo não tentou de novo` : `depois de ${tries} tentativas`
      return `${cap(pedidos)} ${one ? 'ficou' : 'ficaram'} sem resposta ${tried}. A espera mais longa foi ${inThe(node)}.`
    }
    case 'old':
      return `${N} entregou ${count(c.count, requests.read.one, requests.read.many)} de uma cópia vencida.`
    case 'late': {
      const w = c.req.kinds?.length === 1 ? requests[c.req.kinds[0]] : { one: 'resposta', many: 'respostas' }
      return `${count(c.count, w.one, w.many)} ${one ? 'demorou' : 'demoraram'} mais de ${seconds(c.req.max)}. A espera mais longa foi ${inThe(node)}.`
    }
    case 'worker-no-db':
      return `${N} processou ${notas} e não tinha banco pra gravar o resultado.`
    case 'job-stuck':
      return node.kind === 'queue'
        ? `${cap(notas)} ${one ? 'ficou' : 'ficaram'} ${inThe(node)} sem ser ${agree(job, 'processad', !one)} até o fim.`
        : `${cap(notas)} ainda ${one ? 'estava' : 'estavam'} ${inThe(node)} quando o ensaio acabou.`
    case 'no-handler':
      return `${N} não soube atender ${pedidos}.`
  }
}

function mark(c: Cause): string {
  switch (c.reason) {
    case 'no-entry':
      return 'sem ligação'
    case 'no-db':
      return 'sem banco'
    case 'overload':
      return c.tries !== undefined && c.tries > 1 ? `${c.count} ${c.count === 1 ? 'perdido' : 'perdidos'} aqui` : `recusou ${c.count}`
    case 'memory':
      return `faltou memória: ${c.count}`
    case 'fault':
      return `defeito: ${c.count} com erro`
    case 'limited':
      return `cortou ${c.count}`
    case 'breaker-open':
      return c.tries !== undefined && c.tries > 1 ? `${c.count} ${c.count === 1 ? 'perdido' : 'perdidos'} aqui` : `aberto: recusou ${c.count}`
    case 'breaker-timeout':
      return `${c.count} sem resposta`
    case 'no-partner':
      return 'sem serviço de fora'
    case 'down':
      return `${c.count} perdidos na queda`
    case 'db-down':
      return 'ficou sem banco'
    case 'lb-empty':
      return 'sem servidores'
    case 'lb-no-healthy':
      return 'ninguém no ar'
    case 'cdn-no-origin':
      return 'sem origem'
    case 'replica-empty':
      return 'sem cópia dos dados'
    case 'replica-readonly':
      return 'só leitura'
    case 'queue-full':
      return `cheia: recusou ${c.count}`
    case 'timeout':
      return `${c.count} desistiram aqui`
    case 'no-answer':
      return `${c.count} sem resposta`
    case 'old':
      return count(c.count, 'cópia vencida', 'cópias vencidas')
    case 'late':
      return `${c.count} ${c.count === 1 ? 'demorou' : 'demoraram'} aqui`
    case 'worker-no-db':
      return 'sem banco pra gravar'
    case 'job-stuck':
      return `${c.count} ${c.count === 1 ? 'parada' : 'paradas'} aqui`
    case 'no-handler':
      return 'não atende isso'
  }
}

/** O vizinho que tinha folga enquanto esta peça tinha fila. Sem nenhum, não diz nada. */
const beside = (c: Cause, design: Design) => (c.spare === undefined ? '' : ` Enquanto isso, ${the(design.nodes[c.spare])} tinha núcleo livre.`)

/** De tudo o que chegou nesta peça, quanto era repetição. Quando é pouco, não diz nada. */
function repeated(c: Cause, design: Design): string {
  if (!c.waste) return ''
  const { kind, count: n, of } = c.waste
  const out = ` De tudo o que chegou ${inThe(design.nodes[c.node])} (${count(of, 'pedido', 'pedidos')}), `
  if (kind === 'again') return `${out}${count(n, 'era tentativa repetida', 'eram tentativas repetidas')}: o aplicativo manda de novo, e a que ele largou continua na fila.`
  return `${out}${count(n, 'pedia', 'pediam')} o que outro já estava buscando.`
}

/**
 * A memória encheu sem fila por núcleo: diz o que ocupava ela. Só o servidor espera outra peça;
 * no banco, quem está lá dentro sem esperar núcleo está sendo atendido.
 */
function heldNotQueued(c: Cause, node: PieceNode): string {
  // Chega mais do que os núcleos dão conta: os pedidos se acumulam até a memória encher.
  if (c.cores === 'short') return ` Nessas horas chegava mais trabalho do que os núcleos ${ofThe(node)} dão conta: os pedidos se acumulavam lá dentro até não caber mais nenhum.`
  // Esperando a cópia do cache: a espera dura o tempo de montar, e quem espera segue na memória.
  if (c.copyAt !== undefined) {
    return ` Nessas horas quase ninguém esperava a vez num núcleo: os pedidos que enchiam a memória esperavam a cópia nova que um deles foi buscar no banco. Enquanto ela não chega, cada um continua ocupando a memória ${ofThe(node)}.`
  }
  // Com a peça que segurava identificada, quem conta isso é a frase sobre ela.
  if (c.cores !== 'free' || c.behind !== undefined) return ''
  const held = node.kind === 'server' ? 'já estavam sendo atendidos, ou aguardavam a resposta de outra peça' : 'já estavam sendo atendidos'
  return ` Nessas horas quase ninguém esperava a vez num núcleo: os pedidos que enchiam a memória ${held}.`
}

/**
 * Onde achar mais memória: na máquina de cima da mesma família e, sem pagar por núcleo, numa de
 * outra família com os mesmos núcleos. Só diz o que existe no catálogo pra máquina desta peça.
 * Vem com a pontuação, pra continuar a frase "precisa de mais memória, e não de mais núcleos".
 */
function roomier(node: PieceNode): string {
  const mine = machineOf(node)
  const others = Object.values(MACHINES).filter((m) => m.gb > mine.gb)
  const up = others.some((m) => m.family === mine.family) ? ['um tamanho acima'] : []
  const across = others.some((m) => m.vcpu === mine.vcpu) ? ['uma máquina de outra família com os mesmos núcleos e mais memória'] : []
  const where = [...up, ...across].join(', ou ')
  return where ? `: ${where}` : ', e esta já é a máquina com mais memória do catálogo'
}

/** Os nomes da escolha do cache, como aparecem na tela: o laudo cita um deles. */
const REFILL_NAMES = { all: 'Todos buscam', one: 'Um busca, os outros esperam', stale: 'Um busca, os outros recebem a antiga' }

/** Parado no cache, esperando alguém trazer do banco a cópia nova. Consultar o cache é quase de graça: a espera ali é sempre essa. */
const awaitsCopy = (node: PieceNode) => node.kind === 'cache' && chosen(node, 'refill') !== 'all'
const AWAITING = ' Estavam parados no cache, esperando a cópia nova que um deles foi buscar no banco.'

/**
 * A dica de cada causa: por que isso acontece, em poucas frases. Os números vêm do motor, e
 * o texto muda com o desenho quando o desenho muda a explicação (tem réplica? tem worker?).
 */
function explain(c: Cause, design: Design, scope: Scope): string {
  const base = explainPiece(c, design, scope)
  if (c.behind === undefined) return base
  // Lotou esperando outra peça: a explicação conta quem segurava.
  const other = design.nodes[c.behind]
  const slot = `a vaga ${ofThe(design.nodes[c.node])}`
  if (other.kind === 'partner') return `${base} Enquanto isso, ${the(other)} estava lento, levando ${secs(RESILIENCE.stall)} pra responder: cada pedido que depende dele segura ${slot} esse tempo todo.`
  // Modo avançado: esperar o banco não prende núcleo do servidor, prende memória.
  if (c.reason === 'memory') {
    return `${base} Enquanto isso, ${the(other)} estava com todos os núcleos ocupados e com fila: cada pedido continua ocupando a memória ${ofThe(design.nodes[c.node])} até ${the(other)} responder.`
  }
  return `${base} Enquanto isso, ${the(other)} estava com todas as vagas ocupadas: cada pedido segura ${slot} até ${the(other)} responder.`
}

/** O que aconteceu na peça da causa, sem olhar pras vizinhas. */
function explainPiece(c: Cause, design: Design, scope: Scope): string {
  const node = design.nodes[c.node]
  switch (c.reason) {
    case 'no-entry':
      return 'Todo pedido sai dos usuários por um fio. Sem nenhum fio saindo deles, o pedido se perde antes de chegar em qualquer peça.'
    case 'no-db':
      return 'Pra ler ou gravar dados, o servidor precisa de um banco ligado nele. Sem banco, ele responde com erro na hora.'
    case 'overload': {
      const spec = specOf(node)
      if (!Number.isFinite(spec.slots) || !spec.queue) return 'Chegou mais do que a peça consegue atender ao mesmo tempo. O que passa do limite é recusado na hora.'
      const what = node.kind === 'server' ? 'pedidos' : 'operações'
      return `${The(node)} atende ${spec.slots} ${what} de cada vez e deixa mais ${spec.queue} na espera. O que chega com tudo isso ocupado é recusado na hora.`
    }
    case 'memory':
      return `${The(node)} tem ${format.number(machineOf(node).gb)} GB de memória, e cada pedido ocupa um pedaço dela enquanto está lá dentro, esperando ou sendo atendido. Quando o próximo não cabe, é recusado na hora.${heldNotQueued(c, node)}${beside(c, design)}${repeated(c, design)}`
    case 'fault':
      return `Uma versão com defeito foi publicada ${inThe(node)}: enquanto ela está lá, tudo que chega volta com erro na hora. A peça continua no ar e responde rápido, então os vizinhos não percebem nada e seguem mandando pedidos.`
    case 'limited':
      return `O limitador conta os pedidos de cada endereço: passou de ${SPECS.limiter.cap} por segundo, corta o resto na hora. É assim que ele segura um robô sem atrapalhar quem usa o site normalmente.`
    case 'breaker-open':
      return `O disjuntor abre depois de ${SPECS.breaker.cap} falhas seguidas do serviço de fora. Aberto, recusa na hora, sem chamar o serviço: o pedido falha, mas rápido, e o servidor não fica preso esperando. Passados ${secs(RESILIENCE.open)} ele fica meio aberto: deixa um pedido só passar, pra testar se o serviço voltou.`
    case 'breaker-timeout':
      return `O disjuntor espera o serviço de fora por ${secs(RESILIENCE.wait)} e desiste. Esses são os pedidos que ele ainda deixou passar: depois de ${SPECS.breaker.cap} desistências seguidas, ele abre.`
    case 'no-partner':
      return node.kind === 'breaker'
        ? 'O disjuntor fica no meio do caminho entre o servidor e o serviço de fora. Sem fio até o serviço, ele não tem pra quem repassar.'
        : 'Nesta prancha, gravar depende de um serviço de fora. Sem fio do servidor até ele (direto ou passando por um disjuntor), a gravação volta com erro.'
    case 'down':
      if (c.stranded) return `${The(node)} caiu. Enquanto esteve fora do ar, quem manda os pedidos não tinha outro servidor pra onde mandar: eles continuaram indo ${toThe(node)}, e se perderam.`
      return `Quando uma peça cai, o que estava dentro dela se perde. E os vizinhos levam ${secs(TIMING.detect)} pra perceber a queda: até lá, continuam mandando pedidos pra ela.`
    case 'db-down': {
      const data = dataOf(design, node)
      // Há uma réplica pra assumir o lugar do banco, mas esta peça não está ligada nela.
      const stranger = data.standby && !data.heir ? data.standby : null
      if (node.kind === 'worker') {
        if (!data.primary && data.copy) {
          return `O worker só termina uma tarefa quando grava o resultado no banco, e ${the(node)} está ligado só na réplica. Ela só aceita gravação depois que assume o lugar do banco principal.`
        }
        const tries = `O worker só termina uma tarefa quando grava o resultado no banco. Com o banco fora do ar, ele tenta ${TIMING.attempts} vezes e desiste.`
        return stranger ? `${tries} ${The(stranger)} assume o lugar do banco, mas ${the(node)} não está ligado nela.` : tries
      }
      if (!data.primary) {
        return `Gravação só entra pelo banco principal, e ${the(node)} está ligado só na réplica. Ela responde leitura, mas não aceita gravar.`
      }
      if (data.heir) {
        return `Depois que ${the(node)} percebe a queda do banco, as leituras vão pra réplica. As gravações só voltam quando ela assume o lugar do principal, ${secs(TIMING.failover)} depois da queda. Nesse intervalo, cada gravação volta com erro.`
      }
      if (stranger) {
        return `Quando o banco cai, quem assume o lugar dele é ${the(stranger)}, e ${the(node)} não está ligado nela: fica sem ter onde gravar.`
      }
      return `Depois que ${the(node)} percebe a queda do banco, não tem outro pra usar: responde com erro na hora, até o banco voltar.`
    }
    case 'lb-empty':
      return 'O balanceador não atende nada sozinho: só repassa pros servidores ligados nele. Sem nenhum servidor, todo pedido volta com erro.'
    case 'lb-no-healthy':
      return 'Todos os servidores ligados no balanceador estavam fora do ar ao mesmo tempo. Sem nenhum no ar, ele recusa o que chega até um deles voltar.'
    case 'cdn-no-origin':
      return 'A CDN só guarda arquivos. O que ela ainda não guardou, e todo pedido que não é arquivo, ela busca na origem: um servidor ou balanceador ligado nela. Sem origem no ar, o pedido volta com erro.'
    case 'replica-empty':
      return 'A réplica é uma cópia: os dados chegam pelo fio que vem do banco principal. Sem esse fio ela está vazia, e toda leitura volta com erro.'
    case 'replica-readonly':
      return 'A réplica só responde leitura. Gravar é com o banco principal, a não ser que ele caia e ela assuma o lugar dele.'
    case 'queue-full':
      return `A fila guarda até ${queue.cap} tarefas. Quando elas chegam mais rápido do que os workers puxam, a fila enche e recusa as que vierem.`
    case 'timeout':
    case 'no-answer': {
      const { after = TIMING.patience } = c
      const wait = c.reason === 'timeout' ? `Cada usuário espera ${secs(after)} pela resposta e desiste.` : `O aplicativo espera cada tentativa por ${secs(after)}.`
      // Quando o que chega é repetição, é ela que explica a espera. Sem isso: com mais de uma
      // tentativa, alguma pode ter sido recusada. A última, não.
      const waited =
        c.after === undefined || c.tries === 1
          ? ' Nenhuma peça recusou esses pedidos: eles ficaram na espera, e foi aqui que passaram mais tempo.'
          : ' Ninguém recusou a última tentativa: ela ficou na espera. Somando todas, foi aqui que o pedido passou mais tempo.'
      return `${wait}${c.waste ? '' : waited}${awaitsCopy(node) ? AWAITING : ''}${beside(c, design)}${repeated(c, design)}`
    }
    case 'old':
      return 'Quando a cópia vence, um pedido vai buscar a nova, e até ela ficar pronta os outros recebem a antiga. Quanto mais o banco demora pra montar, mais gente recebe cópia vencida.'
    case 'late': {
      const out = `Os pedidos foram atendidos, mas a resposta passou dos ${seconds(c.req.max)} que a prancha pede, e foi aqui que eles ficaram mais tempo.`
      if (awaitsCopy(node)) return `${out}${AWAITING}`
      if (c.waste) return `${out}${beside(c, design)}${repeated(c, design)}`
      if (scope.machines && usesMachine(node.kind)) {
        const { vcpu } = machineOf(node)
        const busy = vcpu === 1 ? 'É um núcleo só, que cuida de um pedido por vez: com ele ocupado' : `São ${vcpu} núcleos, e cada um cuida de um pedido por vez: com todos ocupados`
        return `${out} ${busy}, quem chega espera.${beside(c, design)}`
      }
      const { slots } = specOf(node)
      return Number.isFinite(slots) ? `${out} ${The(node)} atende ${slots} de cada vez: com as vagas ocupadas, quem chega espera.` : out
    }
    case 'worker-no-db':
      return `O worker só termina uma tarefa quando grava o resultado num banco. Sem banco ligado nele, ele tenta ${TIMING.attempts} vezes e desiste: o trabalho se perde.`
    case 'job-stuck':
      if (node.kind !== 'queue') {
        return 'A tarefa foi aceita, mas ainda estava sendo processada quando o ensaio acabou. Chegou mais trabalho do que dava pra terminar a tempo.'
      }
      return design.wires.some((w) => w.from === node.id)
        ? `As tarefas entraram na fila mais rápido do que os workers deram conta. ${scope.machines ? 'Cada worker processa uma tarefa por núcleo de cada vez' : `Cada worker faz ${worker.slots} de cada vez e leva uns ${secs(WORKER_TASK_MS)} em cada uma, contando a gravação no banco`}: o que sobrou na fila no fim do ensaio não foi processado.`
        : 'A fila só guarda as tarefas: quem processa são os workers ligados nela. Sem nenhum worker, elas ficam paradas até o fim.'
    case 'no-handler':
      return 'Essa peça não sabe o que fazer com esse tipo de pedido.'
  }
}

/** O aviso sobre as saídas do conselho que a prancha não tem: se vêm mais adiante, ou se não vêm. */
function missing(items: Remedy[], scope: Scope): string {
  const kinds = (reach: Reach) => items.filter((item): item is PieceKind => item !== 'resize' && scope.has(item) === reach)
  const names = (list: PieceKind[]) => cap(format.list(list.map((kind) => the({ kind, tag: '' }))))
  const later = kinds('later')
  const never = kinds('never')
  const size = items.includes('resize') ? scope.has('resize') : 'here'
  const out: string[] = []
  if (later.length) {
    const one = later.length === 1
    out.push(`${names(later)} ${one ? 'não está' : 'não estão'} nesta prancha. Mais adiante no jogo aparecem situações em que você vai poder usar ${one ? 'essa peça' : 'essas peças'}.`)
  }
  if (never.length) out.push(`${names(never)} ${never.length === 1 ? 'não está' : 'não estão'} entre as peças desta prancha.`)
  if (size === 'later') out.push('Trocar o tamanho da máquina é algo que entra mais adiante no jogo.')
  if (size === 'never') out.push('Nesta prancha não dá pra trocar o tamanho das máquinas.')
  return out.join(' ')
}

/** Falta força num servidor que já veio comprado: só dá pra mudar o quanto chega nele. */
const SHARE_LOAD = 'Esta máquina já está comprada, e não dá pra trocar. Pra evitar, divida os pedidos dela com mais servidores atrás de um balanceador, ou com servidores maiores.'

/**
 * O servidor chama direto um serviço de fora que fica lento no ensaio, numa prancha em que o
 * aplicativo tenta de novo. Aí a espera se espalha: o que ficou pra depois volta quando o serviço
 * já melhorou, e a conta de quem segurava cada pedido não acha mais ninguém. O desenho mostra o
 * que ela não vê, e o conselho dá o nome da peça.
 */
function outsideDirectly(node: PieceNode, design: Design, scope: Scope): string {
  const direct = design.wires.some((w) => w.from === node.id && design.nodes.find((n) => n.id === w.to)?.kind === 'partner')
  if (scope.tries === undefined || !scope.stalls || !direct) return ''
  return ' E aqui o servidor chama direto o serviço de fora, que fica lento no ensaio: um disjuntor entre os dois desiste cedo e devolve a vaga.'
}

/** Um servidor sem vaga: ou ganha mais vagas, ou perde trabalho. O que tirar dele depende do que o ensaio manda. */
function relieveServer(node: PieceNode, design: Design, scope: Scope): { fix: string; needs: Remedy[] } {
  const needs: Remedy[] = node.locked ? ['lb'] : ['resize', 'lb']
  const less: string[] = []
  const guard = outsideDirectly(node, design, scope)
  if (guard) needs.push('breaker')
  if (scope.sends('read') && worth('cache', node, design, scope)) {
    needs.push('cache')
    less.push('um cache responde as leituras repetidas sem ir ao banco')
  }
  if (scope.sends('static') && worth('cdn', node, design, scope)) {
    needs.push('cdn')
    less.push('uma CDN entrega os arquivos sem passar pelo servidor')
  }
  if (scope.sends('job') && worth('queue', node, design, scope)) {
    needs.push('queue', 'worker')
    less.push('uma fila com workers tira as tarefas pesadas de dentro dele')
  }
  if (scope.flooded && worth('limiter', node, design, scope)) {
    needs.push('limiter')
    less.push('um limitador corta o excesso de pedidos de um mesmo endereço antes de chegarem nele')
  }
  // Sem máquina maior e com todos os servidores do estoque já na folha, "mais vagas" não é uma
  // saída: o que resta é tirar trabalho dele.
  if (!node.locked && scope.has('resize') !== 'here' && !scope.room('server')) {
    const stuck = 'Não há como dar mais vagas: todos os servidores desta prancha já estão na folha.'
    // Sem nada pra tirar dele, o que sobra é olhar por que as vagas não se soltam.
    const fix = less.length
      ? `${stuck} Pra evitar, tire trabalho dele: ${format.list(less)}.`
      : `${stuck} Olhe o que está segurando as vagas dele: um pedido que espera outra peça responder ocupa a vaga o tempo todo.`
    return { fix: `${fix}${guard}`, needs: needs.filter((n) => n !== 'resize' && n !== 'lb') }
  }
  const more = node.locked ? SHARE_LOAD : `Pra evitar, dá pra dar mais ${scope.machines ? 'núcleos' : 'vagas'} ao servidor: uma máquina maior, ou mais servidores atrás de um balanceador.`
  return { fix: `${less.length ? `${more} Também ajuda tirar trabalho dele: ${format.list(less)}.` : more}${guard}`, needs }
}

/** O que tira leitura do banco. Sem leitura no ensaio, nada disso serve. */
function fewerReads(node: PieceNode, design: Design, scope: Scope): { ways: string[]; needs: Remedy[] } {
  if (!scope.sends('read')) return { ways: [], needs: [] }
  const ways: [PieceKind, string][] = [
    ['cache', 'um cache responde as leituras repetidas sem chegar nele'],
    ['replica', 'uma réplica divide as leituras com o banco principal'],
  ]
  const useful = ways.filter(([kind]) => worth(kind, node, design, scope))
  // Já há uma réplica dividindo as leituras, e a prancha tem outra pra pôr: mais uma divide de novo.
  if (helped(design, node, 'replica') && scope.room('replica')) useful.push(['replica', 'mais uma réplica recebe parte das leituras'])
  return { ways: useful.map(([, way]) => way), needs: useful.map(([kind]) => kind) }
}

/**
 * O banco cheio, e a saída escolhida pelo que mais chegava nele: diz a fatia e a peça que
 * resolve ela. Sem saída que sirva na prancha, não diz nada, e fica o conselho geral.
 */
function relieveData(load: NonNullable<Cause['load']>, node: PieceNode, design: Design, scope: Scope): { fix: string; needs: Remedy[] } | null {
  const pick = reliefFor(load, node, design, scope)
  if (!pick) return null
  const tenth = inTen(pick.count, pick.of)
  const share = `Do que ${the(node)} recebeu nessa hora, ${tenth === 10 ? 'quase todos os pedidos' : `${tenth} de cada 10 pedidos`}`
  // Máquina maior pra atender robô é desperdício: só entra quando o que enche é pedido de gente.
  const bigger = !node.locked && scope.has('resize') === 'here' ? ` Uma máquina maior ${inThe(node)} também dá mais vagas.` : ''
  const fresh = `${share} eram leituras novas, que ninguém tinha feito antes: resposta guardada não serve pra elas.`
  switch (pick.remedy) {
    case 'limiter':
      return { fix: `${share} vinham de robô. Pra evitar, um limitador corta o excesso de pedidos de um mesmo endereço antes de chegarem nos servidores.`, needs: ['limiter'] }
    case 'cache':
      return { fix: `${share} eram leituras que alguém já tinha feito antes. Pra evitar, um cache guarda a resposta e entrega essas leituras sem chegar ${inThe(node)}.${bigger}`, needs: ['cache'] }
    case 'replica':
      return { fix: `${fresh} Pra evitar, uma réplica divide as leituras com o banco principal.${bigger}`, needs: ['replica'] }
    case 'another-replica':
      return { fix: `${fresh} Pra evitar, mais uma réplica recebe parte das leituras.${bigger}`, needs: ['replica'] }
  }
}

/** Muito do que chega é repetição: mandar menos vem antes de comprar máquina pra atender tudo aquilo. */
function repeatLess({ kind, short }: NonNullable<Cause['waste']>, node: PieceNode, design: Design): string {
  const more = short ? ' Mesmo assim esta peça vai precisar de mais núcleos: nem sem as repetições ela daria conta.' : ''
  if (kind === 'again') return `Pra evitar, o aplicativo precisa insistir menos: clique nos usuários pra escolher o que ele faz quando fica sem resposta.${more || ' Mais núcleos sem isso só atendem mais repetição.'}`
  return helped(design, node, 'cache')
    ? `Pra evitar, só um pedido precisa ir ao banco: clique no cache pra escolher quem busca a cópia nova quando a antiga vence.${more}`
    : `Pra evitar, um cache guarda o que o banco montou e entrega a mesma cópia pra todo mundo, em vez de montar de novo a cada pedido.${more}`
}

/**
 * O disjuntor cortou numa prancha em que o aplicativo pode tentar de novo: aí a perda tem saída,
 * e qual é depende do que o aplicativo está fazendo. Sem essa escolha na prancha, não diz nada.
 */
function tryLater(design: Design, scope: Scope): string | null {
  if (!scope.tries) return null
  const how = chosen(design.nodes.find((n) => n.kind === 'client') ?? {}, 'retry')
  // As tentativas que ficam pra depois voltam todas na mesma hora: quem segue o conselho precisa saber.
  const wave = 'As tentativas adiadas voltam juntas quando o disjuntor fecha: os servidores precisam de folga pra essa onda.'
  if (how === 'never') return `O aplicativo mostrou o erro e não tentou de novo. Pra evitar, clique nos usuários e escolha tentar de novo depois de uma pausa: uma das tentativas pode chegar com o disjuntor já fechado. ${wave}`
  if (how === 'now') return `O aplicativo tentou de novo na hora, e as ${scope.tries} tentativas acabaram antes de o disjuntor fechar de novo. Pra evitar, clique nos usuários e escolha esperar entre uma tentativa e outra. ${wave}`
  return `Não dá pra zerar: mesmo com as pausas, as ${scope.tries} tentativas destes pedidos acabaram antes de o disjuntor fechar de novo.`
}

/**
 * O conselho de cada causa: o que evitaria aquilo. Fala só do que serve na situação (não
 * sugere fila onde não tem tarefa pesada) e diz a verdade quando não dá pra zerar a perda.
 */
function advise(c: Cause, design: Design, scope: Scope): { fix: string; note: string } {
  const node = design.nodes[c.node]
  // Lotou esperando outra peça: mais vagas nesta só aumentam a espera. O conselho é o da outra,
  // sem repetir o porquê: a linha da causa e a explicação já dizem quem segurava.
  if (c.behind !== undefined) {
    const other = advise({ reason: 'overload', node: c.behind, count: c.count, job: false, ...(c.load ? { load: c.load } : {}) }, design, scope)
    // A memória também pode ser pouca pro que chega, mesmo com a outra peça respondendo a tempo.
    return c.reason === 'memory' ? { ...other, fix: `${other.fix} Se as recusas continuarem depois disso, é a memória ${ofThe(node)} que é pouca pro que chega.` } : other
  }
  const say = (fix: string, needs: Remedy[] = []) => ({ fix, note: missing(needs, scope) })
  const unavoidable = 'Não dá pra zerar: a queda sempre leva o que estava dentro da peça.'
  if (c.waste) return say(repeatLess(c.waste, node, design), c.waste.kind === 'same' ? ['cache'] : [])
  // Um servidor com fila e outro com folga: comprar mais uma máquina deixaria a divisão igual.
  if (c.spare !== undefined) {
    const split = 'Pra evitar, dá pra usar a folga que já existe antes de pôr mais máquina: o quanto cada servidor recebe depende de como o balanceador distribui os pedidos.'
    return say(node.locked ? split : `${split} Se não bastar, este servidor precisa de mais núcleos.`)
  }
  switch (c.reason) {
    case 'no-entry':
      return say('Pra evitar, puxe um fio dos usuários até a peça que vai receber os pedidos.')
    case 'no-db':
      return say('Pra evitar, puxe um fio do servidor até um banco.', ['db'])
    case 'old':
      return say(
        'Pra diminuir, a cópia nova precisa ficar pronta antes: com mais núcleos, o banco monta ela sem deixar na fila. Outra saída é clicar no cache e fazer os outros esperarem: nenhuma resposta sai vencida, mas a espera custa tempo e memória do servidor.',
      )
    case 'overload':
    case 'timeout':
    case 'no-answer':
    case 'late': {
      if (awaitsCopy(node)) {
        const sooner = 'Pra evitar, a cópia nova precisa ficar pronta antes: com mais núcleos, o banco monta ela sem deixar na fila.'
        // Quem já recebe a antiga só espera a primeira cópia, quando ainda não há nenhuma pra entregar.
        return say(chosen(node, 'refill') === 'stale' ? sooner : `${sooner} Outra saída é clicar no cache e deixar os outros receberem a antiga enquanto isso.`)
      }
      // Uma tentativa só, num banco que está devagar: o que falta não é máquina, é tentar outra vez.
      if (c.reason === 'no-answer' && c.tries === 1 && node.kind === 'db') {
        return say('Pra evitar, uma tentativa só não basta: quem chega com o banco lento fica sem resposta. Clique nos usuários pra escolher o que o aplicativo faz nessa hora.')
      }
      if (node.kind === 'server') {
        const { fix, needs } = relieveServer(node, design, scope)
        return say(fix, needs)
      }
      if (node.kind === 'db' || node.kind === 'replica') {
        const relief = c.load && relieveData(c.load, node, design, scope)
        if (relief) return say(relief.fix, relief.needs)
        const { ways, needs } = fewerReads(node, design, scope)
        return say(`Pra evitar, dá pra aliviar o banco: ${format.list([`uma máquina maior tem mais ${scope.machines ? 'núcleos' : 'vagas'}`, ...ways])}.`, ['resize', ...needs])
      }
      if (node.kind === 'partner') {
        return say(
          'O serviço de fora não é seu: não dá pra deixar ele mais rápido. Um disjuntor entre o servidor e ele desiste cedo e, depois de algumas falhas, para de chamar: o erro vem rápido e os servidores ficam livres pro resto.',
          ['breaker'],
        )
      }
      return say(`Pra evitar, essa parte do desenho precisa de menos espera: mais ${scope.machines ? 'núcleos' : 'vagas'}, ou menos pedidos chegando nela.`)
    }
    case 'memory': {
      // A memória costuma encher porque faltou núcleo: a fila cresce até não caber mais.
      const more = machineOf(node).family === 'memory' ? 'mais memória (uma máquina maior)' : 'mais memória (uma máquina maior, ou da família Memória)'
      if (node.kind === 'server') {
        if (node.locked) return say(SHARE_LOAD, ['lb'])
        // Encheu com núcleo sobrando: mais núcleos não tiram nenhum pedido de lá.
        if (c.cores === 'free') {
          const fix = `Pra evitar, o servidor precisa de mais memória, e não de mais núcleos${roomier(node)}.`
          // Esperando a cópia do cache: a outra saída é ninguém esperar, e aí a conta muda de lugar.
          const swap = c.copyAt === undefined ? '' : ` Ou clique no cache e escolha "${REFILL_NAMES.stale}": aí ninguém espera, e o que se paga é resposta vencida.`
          // Com todos os servidores da prancha já na folha, dividir com mais um não é saída.
          return scope.room('server') ? say(`${fix} Mais servidores dividindo os pedidos com ele, atrás de um balanceador, também ajudam.${swap}`, ['lb']) : say(`${fix}${swap}`)
        }
        return say(`Pra evitar, o servidor precisa de ${more}, de mais núcleos, pra que os pedidos saiam antes de encher, ou de mais servidores dividindo os pedidos com ele, atrás de um balanceador.`, ['lb'])
      }
      const { ways, needs } = fewerReads(node, design, scope)
      const piece = the({ kind: node.kind, tag: '' }).toLowerCase()
      const fewer = ways.length ? ` Também ajuda chegar menos leitura: ${format.list(ways)}.` : ''
      if (c.cores === 'short') {
        return say(`Pra evitar, ${piece} precisa de mais núcleos, pra que os pedidos saiam antes de a memória encher: uma máquina maior traz as duas coisas. Só mais memória troca a recusa por espera.${fewer}`, needs)
      }
      if (c.cores === 'free') {
        return say(`Pra evitar, ${piece} precisa de mais memória, e não de mais núcleos${roomier(node)}.${fewer}`, needs)
      }
      return say(`Pra evitar, ${piece} precisa de ${more} ou de menos espera lá dentro: ${format.list(['mais núcleos atendem mais rápido', ...ways])}.`, needs)
    }
    case 'fault':
      return say(
        `Não dá pra zerar: enquanto o defeito durar, o que chega ${inThe(node)} volta com erro. Dá pra diminuir a fatia dessa peça: com mais servidores atrás do balanceador, cada um recebe menos. E o algoritmo importa: em "menos conexões", quem erra rápido parece sempre livre e acaba recebendo mais.`,
        ['lb'],
      )
    case 'limited':
      return say('Aqui o corte é o próprio conserto: é o limitador fazendo o trabalho dele. Só seria problema se cortasse gente de verdade.')
    case 'breaker-open': {
      const later = tryLater(design, scope)
      if (later) return say(`Enquanto o serviço de fora estiver lento, o que depende dele falha: o disjuntor troca uma espera longa por um erro rápido. ${later}`)
      return say('Não dá pra zerar: enquanto o serviço de fora estiver lento, o que depende dele falha. O disjuntor troca uma espera longa por um erro rápido, e é isso que mantém o resto do site de pé.')
    }
    case 'breaker-timeout': {
      const later = tryLater(design, scope)
      if (later) return say(`São os pedidos que o disjuntor deixa passar pra perceber a lentidão e, depois, pra testar se o serviço voltou. ${later}`)
      return say('Não dá pra zerar: são os pedidos que o disjuntor precisa deixar passar pra perceber a lentidão e, depois, pra testar se o serviço voltou.')
    }
    case 'no-partner':
      return node.kind === 'breaker'
        ? say('Pra evitar, puxe um fio do disjuntor até o serviço de fora.', ['partner'])
        : say('Pra evitar, ligue o servidor no serviço de fora: direto, ou passando por um disjuntor.', ['partner'])
    case 'down':
      // Nada estava dentro dele: o que se perdeu foi por não haver outro servidor, e isso dá pra zerar.
      if (c.stranded) return say('Pra evitar, ponha mais servidores atrás de um balanceador: quando um cai, o balanceador percebe e manda os pedidos pros outros.', ['lb'])
      if (node.kind === 'server') {
        return say(`${unavoidable} Dá pra diminuir: com mais servidores atrás de um balanceador, cada um carrega menos pedidos, e os outros seguem atendendo.`, ['lb'])
      }
      if (node.kind === 'db' && sharesReads(design, node)) {
        return say(
          `${unavoidable} A réplica ligada no banco e nos servidores já diminui a perda: as leituras se dividem entre os dois, então menos pedidos estavam no principal na hora da queda.`,
        )
      }
      if (node.kind === 'db') {
        return say(
          `${unavoidable} Dá pra diminuir: com uma réplica ligada no banco e nos servidores, as leituras se dividem entre os dois, e menos pedidos estão no principal na hora em que ele cai.`,
          ['replica'],
        )
      }
      return say(`${unavoidable} O que diminui a perda é ter outra peça igual dividindo o trabalho com ela.`)
    case 'db-down': {
      const data = dataOf(design, node)
      const stranger = data.standby && !data.heir ? data.standby : null
      if (node.kind === 'worker') {
        if (!data.primary && data.copy) return say(`Pra evitar, ligue ${the(node)} também no banco principal: é nele que o worker grava enquanto ele está no ar.`, ['db'])
        if (data.heir) return say('Não dá pra zerar com estas peças: a troca leva esse tempo. Ligado na réplica, o worker volta a gravar assim que ela assume.')
        if (stranger) {
          return say(`Pra evitar, ligue ${the(node)} também ${inThe(stranger)}: quando o banco principal cai, é ela que assume, e o worker passa a gravar nela.`)
        }
        return say(
          `Pra evitar, o banco precisa de quem assuma: uma réplica ligada nele (pra copiar os dados) e ${inThe(node)} (pra ele ter onde gravar depois da queda).`,
          ['replica'],
        )
      }
      if (!data.primary) return say(`Pra evitar, ligue ${the(node)} também no banco principal: é por ele que as gravações entram.`, ['db'])
      if (data.heir) {
        return say('Não dá pra zerar com estas peças: a troca leva esse tempo. A réplica ligada no banco e no servidor é o que deixa a perda pequena assim.')
      }
      if (stranger) return say(`Pra evitar, ligue ${the(node)} também ${inThe(stranger)}: é ela que assume o lugar do banco principal quando ele cai.`)
      return say(
        `Pra evitar, o banco precisa de quem assuma: uma réplica ligada nele (pra copiar os dados) e ${inThe(node)} (pra ele ter a quem recorrer). Ela responde as leituras e, ${secs(TIMING.failover)} depois da queda, assume as gravações.`,
        ['replica'],
      )
    }
    case 'lb-empty':
      return say('Pra evitar, puxe um fio do balanceador até cada servidor que vai atender.')
    case 'lb-no-healthy':
      return say('Pra evitar, o balanceador precisa de mais de um servidor: enquanto um estiver no ar, os pedidos continuam sendo atendidos.')
    case 'cdn-no-origin':
      return say('Pra evitar, puxe um fio da CDN até um servidor ou um balanceador.')
    case 'replica-empty':
      return say('Pra evitar, puxe um fio do banco principal até a réplica: é por ele que a cópia chega.', ['db'])
    case 'replica-readonly':
      return say('Pra evitar, ligue o servidor no banco principal: é por ele que as gravações entram.', ['db'])
    case 'queue-full':
      return say('Pra evitar, a fila precisa esvaziar no ritmo em que enche: mais workers puxando dela.', ['worker'])
    case 'worker-no-db':
      return say('Pra evitar, puxe um fio do worker até o banco.', ['db'])
    case 'job-stuck':
      if (node.kind === 'server') {
        return say('Pra evitar, uma fila com workers tira as tarefas pesadas de dentro do servidor: ele anota a tarefa e libera a vaga na hora.', ['queue', 'worker'])
      }
      if (node.kind === 'queue' && !design.wires.some((w) => w.from === node.id)) return say('Pra evitar, ligue pelo menos um worker na fila.', ['worker'])
      if (scope.machines) {
        return say('Pra evitar, ponha mais workers puxando da mesma fila, ou dê a eles máquinas com mais núcleos: cada núcleo processa uma tarefa de cada vez.', ['worker'])
      }
      return say(`Pra evitar, ponha mais workers puxando da mesma fila: cada um a mais processa ${worker.slots} tarefas de cada vez.`, ['worker'])
    case 'no-handler':
      return say('')
  }
}

// ───────────── pranchas ─────────────

const levels: Record<LevelId, LevelText> = {
  'no-ar': {
    title: 'No ar',
    ask: 'Colocar o site da PãoJá no ar.',
    story: [
      'A PãoJá entrega pão quente de manhã cedo. Até ontem os pedidos chegavam por telefone. Agora a dona, Marta, quer um site.',
      'É pouca gente por enquanto. Cada visita consulta o cardápio, que fica guardado no banco de dados.',
    ],
    scenario: '15 segundos de movimento tranquilo: 2 consultas por segundo.',
    phases: ['Movimento tranquilo'],
    hints: [
      'Arraste um Servidor e um Banco da lista de peças pra folha.',
      'Toque na bolinha e depois na outra peça, ou arraste o fio. Pra soltar, selecione o fio e use o ×.',
      'Os usuários falam com o servidor, e o servidor consulta o banco.',
    ],
    lesson: {
      title: 'Três camadas',
      body: 'Quase todo sistema web começa assim: alguém pede, um servidor decide o que fazer, um banco guarda os dados. Repare que o servidor fica com a vaga ocupada enquanto espera o banco responder. Isso vai importar daqui pra frente.',
    },
  },
  'maquina-maior': {
    title: 'Máquina maior',
    ask: 'Aguentar o triplo de gente.',
    story: [
      'Deu certo: na primeira semana, o site da PãoJá encheu de pedidos. Agora, na hora do pão, chega o triplo de gente.',
      `Um servidor atende ${server.slots} pedidos por vez. Com as ${server.slots} vagas ocupadas, os próximos esperam numa fila curta. Quando a fila enche, ele recusa.`,
      'Tem dois jeitos de crescer: trocar o servidor por uma máquina maior, ou pôr mais servidores com um balanceador na frente. Os dois funcionam; o que muda é o preço. Cada peça tem um custo por mês, escrito nela, e a soma de tudo que está na folha precisa caber no orçamento.',
    ],
    scenario: 'O movimento sobe de 2 pra 6 consultas por segundo.',
    phases: ['Começo da manhã', 'Hora do pão'],
    hints: [
      `Olhe o Servidor A no pico: as ${server.slots} vagas lotam e ele começa a recusar.`,
      'Selecione o servidor na folha e procure “Tamanho da máquina” nos detalhes da peça. O tamanho G daria conta, mas não cabe no orçamento.',
      'Mais máquinas: os usuários só conhecem um endereço, então ponha um Balanceador na frente e ligue nele os servidores, e cada servidor no banco. Depois compare o custo das duas saídas.',
    ],
    lesson: {
      title: 'Vertical ou horizontal',
      body: `Os dois jeitos passam. Trocar por uma máquina maior é a escala vertical: nada muda no desenho, e aqui o projeto fica em ${money(costAt('server', 2) + db.cost)}. Pôr mais servidores atrás de um balanceador é a escala horizontal: ${money(lb.cost + 2 * server.cost + db.cost)}. Nesse tamanho a vertical sai mais barata, porque dispensa o balanceador. Mas ela tem teto: a G é a maior máquina que existe, e custa mais que quatro pequenas. A horizontal não tem teto, e se um servidor cair os outros seguem. A próxima prancha mostra quando cada uma vale a pena.`,
    },
  },
  'saiu-no-jornal': {
    title: 'Saiu no jornal',
    ask: 'Aguentar o movimento depois da reportagem.',
    story: [
      'O jornal da cidade fez uma matéria sobre a PãoJá. Amanhã cedo vai ter muito mais gente no site ao mesmo tempo: o dobro do pico da semana passada.',
      'Da última vez, dava pra escolher entre uma máquina maior e mais servidores. Desta vez, faça as contas antes: o orçamento continua curto.',
    ],
    scenario: 'O movimento sobe de 3 pra 12 consultas por segundo e fica lá.',
    phases: ['Antes da reportagem', 'Todo mundo leu o jornal'],
    hints: [
      'Experimente o Servidor A no tamanho G e rode: repare em quem lota primeiro, e no custo.',
      'Os usuários só conhecem um endereço. Um Balanceador recebe os pedidos e reveza entre os servidores ligados nele, e cada servidor novo também precisa do banco.',
      'Com os servidores divididos, o gargalo passa pro banco. Ele guarda os dados, então não dá pra ter vários iguais: o jeito é uma máquina maior.',
    ],
    lesson: {
      title: 'Escala horizontal',
      body: `Em vez de uma máquina maior, várias iguais atrás de um balanceador. Quatro servidores P e um balanceador custam ${money(4 * server.cost + lb.cost)} e têm as mesmas ${4 * server.slots} vagas de um servidor G, que custa ${money(costAt('server', 4))}. E não tem teto: precisando de mais, é só pôr mais um. Isso funciona porque servidor não guarda nada. O banco guarda, e por isso ele cresceu do outro jeito: na vertical.`,
    },
  },
  'pane-as-seis': {
    title: 'Pane às seis',
    ask: 'Continuar atendendo quando um servidor cair.',
    story: [
      'Semana passada um servidor travou às 6 da manhã, bem na hora do pão. Marta quer garantia de que isso não derruba o site de novo.',
      'Hoje o site roda em dois servidores: um M, que faz a maior parte do trabalho, e um P. E a conta do mês já está no limite do orçamento.',
      `No ensaio, um servidor cai no meio do movimento e não volta. O balanceador confere a saúde dos servidores, mas leva ${secs(TIMING.detect)} pra perceber a queda.`,
    ],
    scenario: '6 consultas por segundo. Aos 10 s, o servidor mais ocupado cai.',
    phases: ['Manhã normal', 'Um servidor a menos'],
    hints: [
      'Qual servidor é o mais ocupado? É ele que cai. O que sobra dá conta de 6 consultas por segundo?',
      'Um servidor P atende umas 3 consultas por segundo, e o M, o dobro. Pôr mais um P aguenta a queda, mas não cabe no orçamento.',
      'Troque o servidor M por um P e acrescente mais um P. Três iguais custam menos, e perder qualquer um deixa dois de pé.',
    ],
    lesson: {
      title: 'Folga pra falhar',
      body: 'Redundância não é ter duas de cada coisa: é sobrar capacidade depois que uma peça cai. Se você precisa de N servidores pra dar conta, rode N+1. Uma máquina maior no lugar de uma a mais não serve: a grande é a que mais trabalha, e quando ela cai leva junto a maior parte da capacidade. E repare no segundo em que o balanceador ainda não sabia da queda: os pedidos mandados pro servidor morto se perderam.',
    },
  },
  cardapio: {
    title: 'Cardápio na ponta da língua',
    ask: 'Aguentar a fila na porta sem estourar a conta.',
    story: [
      'A PãoJá cresceu, e quase todo mundo olha os mesmos itens: pão francês, pão de queijo, sonho.',
      'O sistema vai ser montado de novo, do zero, e desta vez você decide tudo: a folha começa só com os usuários, e a lista tem todas as peças que você já conhece e uma nova.',
    ],
    scenario: 'O movimento sobe até 14 consultas por segundo, quase todas nos mesmos itens.',
    phases: ['Padaria abrindo', 'Fila na porta'],
    hints: [
      'Comece pelo que você já sabe montar: balanceador, servidores e banco. Rode o ensaio e veja onde aperta.',
      `O banco P atende ${db.slots} consultas por vez, e todo pedido passa por ele. Mais servidores só mandam mais consultas pro mesmo banco. E um banco maior só daria conta com mais servidores, o que não cabe no orçamento.`,
      'Quase todo mundo pede os mesmos itens. Ligue cada servidor num Cache: ele responde o que se repete, e aí o banco P dá conta do resto.',
    ],
    lesson: {
      title: 'Cache',
      body: `Guardar na memória a resposta do que mais se pede. Funciona porque o acesso é desigual: poucos itens concentram a maioria das consultas. No começo o cache está vazio e tudo passa direto pro banco, e ele vai esquentando conforme os pedidos se repetem. Trocar por um banco M não bastaria: sem o cache, cada consulta segura a vaga do servidor até o banco responder, e ainda faltaria mais um servidor. Os dois juntos somam ${money(costAt('db', 2) - db.cost + server.cost)} por mês a mais, contra ${money(cache.cost)} do cache, que alivia o banco e os servidores de uma vez.`,
    },
  },
  'nota-fiscal': {
    title: 'Nota fiscal',
    ask: 'Emitir nota fiscal sem travar o site.',
    story: [
      `Agora cada compra emite nota fiscal, e isso é lento: ${secs(worker.jobMs)} de processamento por nota. Às 7 da manhã as notas chegam em rajada.`,
      'Na rajada, o cardápio não pode ficar lento pra quem só quer olhar. E o cliente não precisa esperar a nota ficar pronta, só saber que o pedido foi recebido. Mas toda nota tem que ser emitida.',
      'A folha começa só com os usuários: monte o sistema inteiro com as peças da lista.',
    ],
    scenario: '4 consultas por segundo o tempo todo. Dos 6 aos 14 s, mais 2,5 notas fiscais por segundo.',
    phases: ['Só consultas', 'Rajada de notas fiscais', 'Depois da rajada'],
    hints: [
      'Monte o que você já sabe e olhe os servidores durante a rajada: cada nota prende uma vaga por mais de 3 segundos.',
      'Mais servidores até atendem todo mundo, mas o cardápio fica lento. Com uma Fila ligada, o servidor só anota a tarefa e libera o cliente na hora.',
      'A fila precisa de Workers pra puxar as tarefas, e cada worker precisa do banco pra gravar o resultado. Um worker só não termina as notas a tempo, e três não cabem no orçamento.',
    ],
    lesson: {
      title: 'Fila e trabalho assíncrono',
      body: 'Trabalho lento não precisa acontecer enquanto o cliente espera. O servidor deixa um recado na fila e responde na hora. Os workers processam no ritmo deles. A fila absorve a rajada: enche rápido, esvazia devagar, e ninguém é recusado. Mais servidores até atenderiam todo mundo, mas o cardápio ficaria lento na rajada e eles ficariam parados o resto do dia.',
    },
  },
  'foto-de-pao': {
    title: 'Foto de pão em 4K',
    ask: 'Pôr no ar o cardápio com fotos sem estourar a conta.',
    story: [
      'O cardápio novo tem foto grande de cada pão. Cada visita carrega várias imagens, e são sempre as mesmas dez fotos.',
      'A folha começa só com os usuários, e o orçamento é curto: monte o sistema inteiro com as peças da lista.',
    ],
    scenario: '4 consultas por segundo, e as fotos sobem de 4 pra 12 por segundo.',
    phases: ['Cardápio novo no ar', 'Todo mundo vendo as fotos'],
    hints: [
      'Monte o que você já sabe e veja o que ocupa os servidores: a maior parte é pedido de foto, que nem passa pelo banco.',
      'O Cache guarda respostas do banco. Foto é arquivo: quem guarda cópia de arquivo é a CDN, e ela responde sem incomodar os servidores.',
      'Os usuários só conhecem um endereço: ligue-os na CDN, e a CDN no balanceador (ou direto num servidor).',
    ],
    lesson: {
      title: 'CDN',
      body: 'Arquivo que não muda pode ser entregue por uma rede de cópias perto do usuário. Na primeira vez que alguém pede uma foto, a CDN busca na origem e guarda. Da segunda em diante ela responde sozinha. O que é dinâmico continua passando por ela até os servidores. Cache e CDN guardam cópia, mas de coisas diferentes: o cache, do que o servidor pergunta pro banco; a CDN, do arquivo inteiro, antes de ele chegar no servidor.',
    },
  },
  'banco-tropecou': {
    title: 'O banco tropeçou',
    ask: 'Aguentar o pico da manhã mesmo com o banco principal caindo no meio.',
    story: [
      'Semana passada o banco caiu na hora de maior movimento, e o site ficou fora do ar até alguém reiniciar a máquina. A Marta não quer passar por isso de novo.',
      `Uma réplica mantém uma cópia dos dados do banco principal. Ela atende leituras desde o começo e, ${secs(TIMING.failover)} depois de o principal cair, assume também as compras. Isso quando está ligada direito.`,
      'A folha começa só com os usuários: monte o sistema inteiro. Ele precisa aguentar o pico e continuar atendendo depois da queda, dentro do orçamento.',
    ],
    scenario: 'As consultas sobem de 5 pra 12 por segundo, e as compras de 1,5 pra 2,5. Aos 14 s, no meio do pico, o banco principal cai e não volta.',
    phases: ['Manhã normal', 'Pico da manhã', 'Sem o banco principal'],
    hints: [
      'Comece pelo pico: 12 consultas por segundo não cabem num servidor só, nem em dois pequenos, e a máquina grande estoura o orçamento. E sem cache toda consulta vai até o banco.',
      'Uma Réplica só tem os dados se o banco principal estiver ligado nela. Sem esse fio, ela recebe consultas e não tem o que responder.',
      'Depois da queda, cada servidor precisa de um caminho até a réplica: ligue todos nos dois bancos. O que só conhece o principal fica sem banco.',
    ],
    lesson: {
      title: 'Réplica e failover',
      body: 'Uma réplica recebe cópia de tudo que o principal grava. Com os dois no ar, ela divide as leituras. Quando o principal cai, ela é promovida e passa a aceitar gravações. Essa troca se chama failover, e não é instantânea: por alguns segundos as compras falham. Projetar pra falha é escolher quanto dessa janela você aceita. E uma réplica que não recebe a cópia do principal é pior que nenhuma: dá a impressão de segurança e ainda responde erro nas leituras que recebe.',
    },
  },
  'dia-das-maes': {
    title: 'Dia das Mães',
    ask: 'O maior movimento do ano, com tudo junto.',
    story: [
      'Domingo de Dia das Mães: cardápio, fotos, compras e notas fiscais, tudo ao mesmo tempo. E alguma coisa sempre quebra no pior momento.',
      'Você começa só com o básico e o orçamento é justo. Use o que aprendeu nas outras pranchas.',
    ],
    scenario:
      'O movimento cresce até 12 consultas, 10 fotos e 1,5 compra por segundo. Dos 8 aos 18 s, mais 2 notas por segundo. Aos 18 s, um servidor cai.',
    phases: ['Domingo cedo', 'Café da manhã das mães', 'Um servidor a menos'],
    hints: [
      'Rode uma vez e veja o que quebra primeiro. Resolva um gargalo por vez.',
      'Fotos pedem CDN, consultas repetidas pedem cache, notas pedem fila e workers.',
      'Um servidor vai cair: sobre capacidade depois da queda, e deixe o balanceador desviar dele.',
    ],
    lesson: {
      title: 'Projeto completo',
      body: 'Nenhuma peça resolve tudo. Cada uma tira um tipo de carga de cima de outra: a CDN poupa os servidores, o cache poupa o banco, a fila poupa quem está esperando. O trabalho de projetar é achar o gargalo da vez e saber qual peça alivia ele.',
    },
  },

  'robo-na-porta': {
    title: 'Robô na porta',
    ask: 'Continuar atendendo os clientes enquanto um robô varre o cardápio.',
    story: [
      'Um concorrente pôs um robô pra copiar os preços da PãoJá. Ele pede o cardápio inteiro, item por item, sem parar, tudo do mesmo endereço. E vai começar bem na hora do almoço.',
      'O cache não ajuda contra ele: o robô pede justamente o que ninguém pede. Cada pedido dele ocupa um servidor e vai até o banco, e os clientes de verdade ficam sem vaga.',
      'A folha começa só com os usuários: monte o sistema pro movimento do almoço. Crescer pra aguentar também o robô não cabe no orçamento. E ele nem é cliente: os pedidos dele não entram na conta do que o projeto precisa atender.',
    ],
    scenario: `As consultas dos clientes sobem de 5 pra 10 por segundo, com 1 compra por segundo. Aos 8 s o robô chega: mais 14 pedidos por segundo, de um endereço só.`,
    phases: ['Manhã normal', 'Hora do almoço', 'O robô chegou'],
    hints: [
      'Monte primeiro o que atende os clientes no pico: balanceador, servidores, cache e banco. Rode e olhe os servidores quando o robô chega: os pedidos dele são os que têm uma anteninha.',
      `Um Limitador de taxa conta os pedidos de cada endereço e deixa passar só ${limiter.cap} por segundo. Cliente de verdade nunca chega nisso; o robô passa muito.`,
      'Ele tem que ficar na entrada, antes do balanceador: ligue os usuários nele, e ele no balanceador. O que é cortado ali nem chega aos servidores.',
    ],
    lesson: {
      title: 'Nem todo pedido merece resposta',
      body: 'Capacidade é pra cliente. Quando um endereço só manda mais que todos os outros juntos, a resposta barata não é crescer: é recusar na porta. O limitador de taxa conta por origem, e por isso não atrapalha quem usa o site de verdade. Ele também protege de um erro seu: um aplicativo com defeito que fica pedindo sem parar parece um robô, e recebe o mesmo tratamento.',
    },
  },
  'parceiro-travou': {
    title: 'O parceiro travou',
    ask: 'Manter o cardápio no ar quando o pagamento parar de responder.',
    story: [
      'A PãoJá passou a cobrar pelo cartão dentro do site. Quem cobra é um parceiro de pagamento: o servidor chama o parceiro e, quando ele confirma, grava a compra.',
      `Hoje, no meio do movimento, o parceiro vai ficar lento por alguns segundos: em vez de responder na hora, leva ${secs(RESILIENCE.stall)}. O servidor fica com a vaga presa esperando, e as vagas acabam.`,
      'A folha começa com os usuários e o parceiro, que é de fora: monte o resto. Enquanto o parceiro estiver lento, as compras vão falhar, e isso não tem jeito. O que não pode é o cardápio sair do ar junto.',
    ],
    scenario: 'As consultas sobem de 4 pra 9 por segundo, com 2 compras por segundo. Dos 10 aos 16 s, o parceiro de pagamento fica lento.',
    phases: ['Tudo normal', 'Movimento subindo', 'Parceiro lento', 'Parceiro de volta'],
    hints: [
      'Monte o sistema pro pico e ligue os servidores no parceiro. Rode e olhe as vagas quando ele fica lento: elas enchem de compras esperando, e as consultas ficam de fora.',
      `Um Disjuntor entra entre o servidor e o parceiro. Ele espera só ${seconds(RESILIENCE.wait)} e, com ${breaker.cap} falhas seguidas, abre: passa a recusar na hora, sem nem chamar.`,
      'Ligue cada servidor no disjuntor, e o disjuntor no parceiro, em vez de ligar os servidores direto nele. A compra falha rápido e a vaga volta pra quem quer ver o cardápio.',
    ],
    lesson: {
      title: 'Errar rápido',
      body: 'Uma peça lenta derruba mais que uma peça caída: quem cai responde erro na hora, quem trava segura todo mundo esperando. É assim que a falha de um serviço de fora vira a queda do site inteiro. O disjuntor troca espera por erro: desiste cedo, abre (para de chamar por um tempo) e, meio aberto, deixa um pedido passar pra ver se o serviço voltou. Você perde as compras daqueles segundos, a maior parte delas já perdida de qualquer jeito, e salva todo o resto.',
    },
  },

  // ───────────── entrevista: encurtador de links ─────────────

  'encurtador-1': {
    title: 'O básico',
    ask: 'Projete um encurtador de links.',
    story: [
      'A pergunta: projete um serviço que transforma um endereço comprido num curto. Quem abre o curto é mandado pro endereço original.',
      'São uns 80 milhões de links novos por mês, e cada link é aberto, em média, 10 vezes. A resposta tem que ser rápida e o serviço não pode recusar acesso.',
    ],
    scenario: `O movimento sobe até 300 acessos e 30 links novos por segundo. No ensaio, cada pedido vale ${INTERVIEW_SCALE} de verdade: 300 acessos viram 6.`,
    phases: ['Madrugada', 'Horário comercial'],
    hints: [
      'Comece pelo caminho de um acesso: usuário, servidor, banco.',
      'Um servidor P só não aguenta, e os usuários só conhecem um endereço: balanceador na frente de vários servidores.',
      'Os servidores não guardam nada, então tanto faz qual atende. O link fica no banco.',
    ],
    lesson: {
      title: 'Servidores sem estado',
      body: 'A resposta clássica começa assim: balanceador, alguns servidores iguais e um banco. Como o servidor não guarda nada, qualquer um atende qualquer acesso, e crescer é só pôr mais um. Repare na proporção das contas: são 10 leituras pra cada gravação. As próximas perguntas vão explorar isso.',
      vertical:
        'Você passou com um servidor só, maior. Aqui ele aguenta, mas tem teto: com o dobro do movimento só o G dá conta, e com o triplo nem ele. E se o servidor cair, cai o serviço inteiro. Na entrevista, diga isso antes que perguntem.',
    },
  },
  'encurtador-2': {
    title: 'Um link viralizou',
    ask: 'E se um link viralizar?',
    story: [
      'Pergunta de seguimento: alguém famoso postou um dos links, e em poucos segundos todo mundo está abrindo o mesmo endereço.',
      'O desenho é o mesmo da etapa anterior. Ele aguenta?',
    ],
    scenario: `O movimento normal continua, e um link só chega a mais 350 acessos por segundo (${350 / INTERVIEW_SCALE} no ensaio).`,
    phases: ['Dia normal', 'O link viralizou'],
    hints: [
      'Repare em quem lota primeiro: os servidores ou o banco?',
      'Todo mundo pede o mesmo link. Faz sentido perguntar pro banco toda vez?',
      'Um Cache ligado nos servidores guarda os links mais abertos. Um banco maior não resolveria sozinho: sem o cache, os servidores é que passariam a lotar.',
    ],
    lesson: {
      title: 'Cache e chave quente',
      body: 'Quando todo mundo pede a mesma coisa, guardar a resposta na memória tira a maior parte da carga do banco. Num encurtador isso funciona muito bem, porque o endereço de um link quase nunca muda: o cache não fica desatualizado. Na entrevista, esse é o problema da chave quente (hot key), e o cache é a resposta esperada.',
    },
  },
  'encurtador-3': {
    title: 'O banco caiu',
    ask: 'E se o banco cair?',
    story: [
      'Última pergunta: o banco de dados cai no meio do dia e não volta tão cedo.',
      'Quem abre um link não pode ficar sem resposta. Quem cria link novo pode esperar alguns segundos, mas não muitos.',
    ],
    scenario: '300 acessos e 30 links novos por segundo. Aos 10 s, o banco cai e não volta.',
    phases: ['Tudo no ar', 'Sem o banco principal'],
    hints: [
      'Sem banco, só o que está no cache continua respondendo.',
      'Uma Réplica mantém cópia dos dados. Ela precisa estar ligada no banco e em cada servidor.',
      'Por alguns segundos, até a réplica assumir, os links novos falham. Os acessos seguem, pela réplica e pelo cache.',
    ],
    lesson: {
      title: 'Réplica e failover',
      body: 'Com uma réplica, os acessos nem percebem a queda: ela já tinha os dados e passa a atender sozinha. Só os links novos falham por alguns segundos, até ela ser promovida. Num sistema de muita leitura, essa é uma troca boa: leitura sempre no ar, gravação com uma janela curta de falha. Na entrevista, vale dizer em voz alta qual dos dois lados você protegeu e por quê.',
    },
  },
  'notificacoes-1': {
    title: 'O básico',
    ask: 'Projete um sistema de notificações.',
    story: [
      'A pergunta: projete o sistema que manda avisos pro celular das pessoas (o pedido saiu pra entrega, alguém comentou a sua foto). Outros sistemas pedem o envio, e o aplicativo consulta a caixa de avisos de cada pessoa.',
      'São uns 5 milhões de avisos por dia. Mandar um aviso é lento: falar com o serviço de avisos do celular leva alguns segundos. Quem pediu o envio não pode ficar esperando, e abrir a caixa de avisos tem que ser rápido.',
    ],
    scenario: `O movimento sobe até 200 consultas e 60 avisos por segundo. No ensaio, cada pedido vale ${INTERVIEW_SCALE} de verdade: 200 consultas viram ${200 / INTERVIEW_SCALE}.`,
    phases: ['Madrugada', 'Dia cheio'],
    hints: [
      'Comece pelo caminho de uma consulta: usuário, servidor, banco. Depois veja o que acontece com o servidor quando chega um aviso pra mandar.',
      `Mandar um aviso prende uma vaga do servidor por ${secs(worker.jobMs)}. Enquanto isso, quem só quer consultar espera.`,
      'Com uma Fila, o servidor só anota o aviso e responde na hora. Os Workers mandam no ritmo deles: dois dão conta do movimento normal.',
    ],
    lesson: {
      title: 'Trabalho lento vai pra fila',
      body: 'A resposta clássica pra notificações é assíncrona: o servidor aceita o pedido, deixa um bilhete na fila e responde na hora, e os workers fazem o envio no ritmo deles. Assim o trabalho lento não ocupa as vagas de quem atende, e abrir a caixa de avisos continua rápido. Na entrevista, vale dizer o preço disso: o aviso sai alguns segundos depois, e quem pediu o envio só sabe que ele foi aceito, não que chegou.',
    },
  },
  'notificacoes-2': {
    title: 'A campanha',
    ask: 'E se o marketing mandar um aviso pra todo mundo?',
    story: [
      'Pergunta de seguimento: o marketing dispara uma campanha, e em poucos segundos entram mais avisos do que no minuto inteiro.',
      'Os avisos da campanha não precisam sair na hora, mas têm que sair quase todos antes do ensaio acabar. E abrir a caixa de avisos não pode ficar lento enquanto isso.',
    ],
    scenario: `Aos 6 s a campanha entra: 250 avisos por segundo durante 5 segundos (${250 / INTERVIEW_SCALE} por segundo no ensaio), por cima do movimento normal.`,
    phases: ['Dia normal', 'A campanha', 'Esvaziando a fila'],
    hints: [
      'Olhe a fila durante a campanha: ela enche rápido e esvazia devagar. É ela fazendo o trabalho dela.',
      'O que decide é se a fila esvazia a tempo. A campanha são uns 20 avisos a mais que o normal, e quem esvazia é o worker que sobra depois dela.',
      'Com dois workers quase não sobra nada depois da campanha; com três, sobra o bastante. E os servidores também recebem o pico: anotar na fila é rápido, mas são muitos pedidos juntos.',
    ],
    lesson: {
      title: 'A fila absorve o pico',
      body: 'Sem fila, o sistema teria que ser do tamanho do pico o dia inteiro. Com ela, o pico vira espera: a fila enche em segundos e os workers esvaziam no ritmo deles. O que você dimensiona deixa de ser "quantos avisos por segundo no pior momento" e passa a ser "em quanto tempo a fila tem que esvaziar". Na entrevista, esse é o momento de falar de prazo: um aviso de campanha pode atrasar um minuto, um código de login não.',
    },
  },
  'notificacoes-3': {
    title: 'Um worker caiu',
    ask: 'E se um worker cair no meio da campanha?',
    story: [
      'Última pergunta: no meio da campanha, um dos workers cai e não volta.',
      'Nenhum aviso pode se perder por causa disso, e a campanha ainda tem que terminar de sair.',
    ],
    scenario: 'A mesma campanha da etapa anterior. Aos 9 s, o worker mais ocupado cai e não volta.',
    phases: ['Dia normal', 'A campanha', 'Um worker a menos'],
    hints: [
      'Veja o que acontece com os avisos que estavam no worker que caiu: eles voltam pra fila.',
      'Nada se perde, mas agora há um worker a menos pra esvaziar a fila a tempo.',
      'Folga é ter worker sobrando depois da queda: se três davam conta da campanha, são quatro.',
    ],
    lesson: {
      title: 'A fila não esquece',
      body: 'O aviso só sai da fila quando o worker termina. Se o worker cai no meio, a tarefa volta e outro pega: por isso uma queda de worker custa tempo, e não avisos. O que sobra pra resolver é capacidade, a conta de sempre: o sistema tem que dar conta com uma máquina a menos. Na entrevista, vale citar o efeito colateral: uma tarefa que volta pode ser feita duas vezes, então o envio tem que aguentar repetição sem mandar o mesmo aviso em dobro.',
    },
  },
  'video-1': {
    title: 'O básico',
    ask: 'Projete um site de vídeos.',
    story: [
      'A pergunta: projete um site em que as pessoas enviam vídeos e assistem aos dos outros.',
      'São uns 40 milhões de visualizações e 1,3 milhão de envios por dia. Cada vídeo enviado precisa ser convertido antes de ir pro ar, e isso é demorado. Os envios chegam em ondas: quando acaba um jogo, todo mundo manda o seu ao mesmo tempo.',
    ],
    scenario: `O movimento sobe até 450 vídeos assistidos e 150 páginas por segundo. Aos 12 s vem uma onda de envios: 200 por segundo durante 4 segundos. No ensaio, cada pedido vale ${INTERVIEW_SCALE} de verdade: 450 vídeos viram ${450 / INTERVIEW_SCALE}.`,
    phases: ['Madrugada', 'Dia cheio', 'Onda de envios', 'Depois da onda'],
    hints: [
      'São dois caminhos bem diferentes. Assistir é entregar um arquivo que não muda. Enviar é trabalho pesado, que ninguém precisa esperar terminar.',
      'O vídeo é arquivo estático: a CDN entrega sem ocupar servidor. Ligue os usuários nela, e ela no balanceador.',
      'A conversão vai pra uma Fila, e os Workers puxam dali. A onda são uns 15 envios a mais: a fila segura, e dois workers esvaziam a tempo.',
    ],
    lesson: {
      title: 'Dois caminhos',
      body: 'Um site de vídeos é dois sistemas num só. O de assistir é leitura de arquivo que não muda: vai pra CDN, que entrega de perto do usuário e tira dos servidores a maior parte das visualizações. O de enviar é trabalho pesado e em ondas: vai pra fila, e os workers convertem no ritmo deles. Na entrevista, separar os dois logo no começo mostra que você leu as contas: são 30 visualizações pra cada envio, e cada envio dá muito mais trabalho.',
    },
  },
  'video-2': {
    title: 'Um vídeo viralizou',
    ask: 'E se um vídeo viralizar?',
    story: [
      'Pergunta de seguimento: um vídeo estoura, e em poucos segundos todo mundo está assistindo ao mesmo vídeo e abrindo a mesma página.',
      'O desenho é o mesmo da etapa anterior. Ele aguenta?',
    ],
    scenario: `O movimento normal continua, e um vídeo só chega a mais 400 visualizações e 250 páginas por segundo (${400 / INTERVIEW_SCALE} e ${250 / INTERVIEW_SCALE} no ensaio).`,
    phases: ['Dia normal', 'O vídeo viralizou'],
    hints: [
      'O arquivo do vídeo a CDN já entrega: depois da primeira vez, ela nem pergunta pros servidores.',
      'A página do vídeo é outra história: título, autor e contagem saem do banco, e todo mundo pede a mesma.',
      'Um Cache ligado nos servidores guarda a página mais pedida. Mais um servidor também aguentaria, mas não cabe no orçamento.',
    ],
    lesson: {
      title: 'Cada camada com a sua memória',
      body: 'O vídeo viral são dois picos. O do arquivo, a CDN absorve sozinha: é o mesmo arquivo pra todo mundo. O da página cai nos servidores e no banco, e aí quem resolve é o cache, que guarda a resposta pronta. É a mesma ideia em dois lugares: guardar perto de quem pede o que muita gente pede igual. Na entrevista, vale dizer o que cada um guarda e por quanto tempo: o arquivo não muda nunca, a contagem de visualizações muda toda hora.',
    },
  },
  'video-3': {
    title: 'Um servidor caiu',
    ask: 'E se um servidor cair com o vídeo no ar?',
    story: [
      'Última pergunta: com o vídeo viral ainda no ar, o servidor mais ocupado cai e não volta.',
      'O site pode perder os pedidos que estavam naquele servidor, mas tem que continuar atendendo.',
    ],
    scenario: 'O vídeo viral continua no ar. Aos 10 s, o servidor mais ocupado cai e não volta.',
    phases: ['Vídeo viral no ar', 'Um servidor a menos'],
    hints: [
      'A CDN e o cache continuam de pé, mas o que eles não têm guardado ainda passa pelos servidores.',
      'Com dois servidores, perder um é perder metade. O que sobrou tem que dar conta sozinho.',
      'Folga é ter servidor sobrando depois da queda: mais um ou dois, atrás do mesmo balanceador.',
    ],
    lesson: {
      title: 'Folga pra perder um',
      body: 'CDN e cache diminuem a carga, mas não substituem os servidores: o que não está guardado ainda precisa de alguém que atenda. Redundância é a conta de sempre, feita com uma máquina a menos. Com dois servidores, uma queda leva metade da capacidade; com quatro, um quarto. Na entrevista, esse é o fecho natural: depois de mostrar que o sistema é rápido, mostre que ele continua de pé quando uma peça falha.',
    },
  },
  'loja-1': {
    title: 'O básico',
    ask: 'Projete uma loja online.',
    story: [
      'A pergunta: projete uma loja online. As pessoas abrem a página de um produto, fazem buscas, veem as fotos e compram.',
      'São uns 20 milhões de consultas por dia. Quem cobra o cartão é um parceiro de pagamento, de outra empresa: o servidor chama o parceiro e, quando ele confirma, grava a compra. Ele já está na folha.',
    ],
    scenario: `O movimento sobe até 300 consultas, 300 fotos e 40 compras por segundo. No ensaio, cada pedido vale ${INTERVIEW_SCALE} de verdade: 300 fotos viram ${300 / INTERVIEW_SCALE}.`,
    phases: ['Manhã', 'Loja cheia'],
    hints: [
      'São três caminhos. A consulta lê do banco. A foto é um arquivo que não muda. A compra só fecha depois que o parceiro de pagamento confirma.',
      'A foto é arquivo estático: a CDN entrega sem ocupar servidor. Ligue os usuários nela, e ela no balanceador.',
      'Pra vender, todo servidor precisa de dois fios: um pro banco e um pro parceiro. Sem o segundo, nenhuma compra passa.',
    ],
    lesson: {
      title: 'Três pedidos, três caminhos',
      body: 'Uma loja parece um sistema só, mas cada tipo de pedido pesa num lugar. A foto é arquivo que não muda: a CDN guarda e, da segunda vez em diante, entrega sem ocupar servidor. A consulta lê do banco. A compra é a única que depende de alguém de fora: o parceiro de pagamento, que você não controla. Na entrevista, separar os caminhos logo no começo já mostra onde cada problema vai aparecer quando o movimento subir.',
    },
  },
  'loja-2': {
    title: 'A promoção',
    ask: 'E no dia da promoção?',
    story: [
      'Pergunta de seguimento: a loja anuncia uma promoção, e o movimento dobra em poucos segundos. Quase todo mundo abre as páginas dos mesmos produtos.',
      'O mesmo sistema emite a nota fiscal de todas as vendas, as do site e as das lojas, e emitir uma nota demora. No meio da promoção entra de uma vez um lote de notas que estava parado. O desenho é o da etapa anterior. Ele aguenta?',
    ],
    scenario: `O movimento sobe até 575 consultas, 500 fotos, 50 compras e 40 notas fiscais por segundo. Aos 11 s entra o lote: 175 notas por segundo durante 4 segundos (3,5 no ensaio).`,
    phases: ['Antes da promoção', 'A promoção abriu', 'Lote de notas', 'Promoção no ar'],
    hints: [
      'Com o dobro do movimento, três servidores não bastam: a promoção pede cinco. E a página de produto se repete: um Cache guarda a resposta pronta e tira esse peso dos servidores e do banco.',
      'A nota fiscal é trabalho demorado, e o lote chega todo junto. Uma Fila guarda as notas e os Workers emitem no ritmo deles, sem prender vaga de servidor.',
      'Ligue todos os servidores no cache e na fila. O servidor que fica fora da fila continua emitindo a nota ele mesmo, e o usuário dele espera a nota ficar pronta.',
    ],
    lesson: {
      title: 'O que se repete e o que demora',
      body: 'Crescer não é só pôr mais servidor. O que se repete vai pro cache: a resposta fica pronta e nem chega ao banco. O que demora e ninguém precisa esperar vai pra fila: o servidor anota, responde, e os workers fazem no ritmo deles. São dois problemas diferentes, e a peça de um não resolve o outro: cache não emite nota, fila não acelera consulta. Na entrevista, mostre qual pedido aperta qual peça: é isso que justifica cada caixa do desenho.',
    },
  },
  'loja-3': {
    title: 'Tudo junto',
    ask: 'E se tudo der errado no mesmo dia?',
    story: [
      'Última pergunta: é o maior dia do ano. O movimento passa o da promoção, e todo mundo sai procurando oferta: as buscas crescem, e cada uma é diferente da outra. No mesmo dia, duas coisas dão errado. Um concorrente põe um robô pra copiar os preços: ele faz buscas sem parar, tudo do mesmo endereço. E o parceiro de pagamento fica lento por alguns segundos.',
      'O robô não é cliente: os pedidos dele não entram na conta. Enquanto o parceiro estiver lento, as compras vão falhar, e isso não tem jeito. O que não pode é a loja inteira sair do ar junto.',
    ],
    scenario: `O movimento sobe até 750 consultas (250 delas, buscas), 500 fotos, 60 compras e 60 notas fiscais por segundo, com um lote de 200 notas por segundo aos 11 s. Aos 8 s o robô chega: mais 600 buscas por segundo, de um endereço só (${600 / INTERVIEW_SCALE} no ensaio). Dos 13 aos 18 s, o parceiro de pagamento fica lento.`,
    phases: ['A promoção abre', 'O robô chegou', 'Parceiro lento', 'Parceiro de volta'],
    hints: [
      'Rode o desenho da etapa anterior e leia o laudo: são três problemas juntos. Comece pelo movimento maior: ele pede mais um servidor e mais um worker. E a busca não se repete, então o cache não ajuda: uma Réplica divide as leituras com o banco. Ligue o banco nela, e cada servidor nos dois.',
      `Os pedidos do robô são os que têm uma anteninha. Um Limitador de taxa deixa passar só ${limiter.cap} por segundo de cada endereço. Ele fica entre a CDN e o balanceador: ligue a CDN nele, e ele no balanceador.`,
      `Com o parceiro lento, cada compra prende uma vaga esperando. Um Disjuntor espera só ${seconds(RESILIENCE.wait)} e desiste: ligue cada servidor nele, e ele no parceiro, no lugar dos fios diretos.`,
    ],
    lesson: {
      title: 'Cada defesa responde a uma falha',
      body: 'Um sistema grande não é uma ideia só: é uma pilha de respostas, cada uma pra um problema. A CDN e o cache guardam o que se repete. A réplica divide a leitura. A fila absorve a rajada. O limitador recusa quem abusa. O disjuntor não deixa a lentidão de fora virar a sua. Tire qualquer uma e as outras não cobrem o buraco. Na entrevista, esse é o fecho: dizer pra que serve cada peça do desenho e o que aconteceria sem ela.',
    },
  },
  'feed-1': {
    title: 'O básico',
    ask: 'Projete o feed de uma rede social.',
    story: [
      'A pergunta: projete o feed de uma rede social. Cada pessoa abre a sua linha do tempo, com as postagens de quem ela segue, e de vez em quando posta alguma coisa.',
      'São uns 35 milhões de leituras por dia. E a linha do tempo de cada pessoa é diferente da de todas as outras: quase nenhum pedido se repete.',
    ],
    scenario: `O movimento sobe até 400 leituras e 100 postagens por segundo. No ensaio, cada pedido vale ${INTERVIEW_SCALE} de verdade: 400 leituras viram ${400 / INTERVIEW_SCALE}.`,
    phases: ['Rede calma', 'Rede cheia'],
    hints: [
      'Quase tudo aqui é leitura, e um servidor só não dá conta. Comece pelo de sempre: um Balanceador e quatro servidores, todos ligados no banco.',
      'Com quatro servidores, quem passa a recusar é o banco: toda leitura vai parar nele. O Cache não resolve, porque só guarda o que se repete, e aqui cada pessoa lê uma linha do tempo diferente.',
      'Quem divide leitura que não se repete é a Réplica, uma cópia do banco. Ligue o banco nela, e cada servidor nos dois. Com ela, três servidores bastam: o quarto pode sair.',
    ],
    lesson: {
      title: 'Leitura que não se repete',
      body: 'Numa rede social quase todo pedido é leitura, e cada pessoa lê a sua linha do tempo. O cache só ajuda quando muita gente pede a mesma coisa: aqui ele quase nunca acerta. O que resolve é ter mais de um banco respondendo: a réplica é uma cópia que divide as leituras com o principal, e as postagens continuam entrando só por ele. Na entrevista, vale perguntar logo no começo se o que as pessoas leem é igual pra todo mundo ou é de cada um. A resposta decide entre cache e réplica.',
    },
  },
  'feed-2': {
    title: 'Alguém famoso posta',
    ask: 'E quando alguém famoso posta?',
    story: [
      'Pergunta de seguimento: toda postagem precisa ser entregue, isto é, copiada pra linha do tempo de quem segue o autor. É trabalho demorado, e ninguém fica esperando por ele. No dia a dia são poucas entregas.',
      'Aí uma conta com 800 mil seguidores posta. A entrega dela vem toda de uma vez, e em poucos segundos todo mundo está abrindo a mesma postagem. O desenho é o da etapa anterior. Ele aguenta?',
    ],
    scenario: `O movimento de antes continua (400 leituras e 100 postagens por segundo), com mais 25 entregas por segundo. Aos 8 s a postagem famosa sai, e as leituras dela sobem até 250 por segundo (${250 / INTERVIEW_SCALE} no ensaio). Aos 10 s chega a entrega dela: 200 por segundo durante 4 segundos (${200 / INTERVIEW_SCALE} no ensaio).`,
    phases: ['Rede enchendo', 'Famoso posta', 'Depois da entrega'],
    hints: [
      'São dois problemas novos. A entrega é trabalho demorado, que chega todo de uma vez. E a postagem famosa é uma leitura só, pedida por muita gente.',
      'Entrega é trabalho pra Fila e Workers: o servidor anota a entrega e responde na hora, e os workers fazem no ritmo deles. Ligue todos os servidores na fila, a fila em dois workers, e cada worker no banco.',
      'A postagem famosa se repete, e agora o Cache ajuda: ligue todos os servidores nele. E, com mais gente lendo, os servidores passam de três pra cinco.',
    ],
    lesson: {
      title: 'Gravar uma vez, entregar pra muitos',
      body: 'Numa rede social, postar não é uma gravação só: a postagem precisa aparecer na linha do tempo de cada seguidor. Pra quem tem cem seguidores, é pouco. Pra quem tem um milhão, é uma avalanche. Por isso a entrega sai do caminho do pedido: o servidor grava a postagem, põe a entrega na fila e responde. E a postagem que todo mundo abre é o caso do cache: uma resposta igual pra muita gente. Na entrevista, é a pergunta que separa quem conhece o problema: o que acontece quando a conta mais seguida posta?',
    },
  },
  'feed-3': {
    title: 'O banco cai no meio da entrega',
    ask: 'E se o banco cair no meio da entrega?',
    story: [
      'Última pergunta: a rede cresceu, e a conta famosa posta de novo. No meio da entrega, o banco principal cai e não volta.',
      'Uma réplica assume o lugar dele em poucos segundos. Nesse intervalo algumas postagens se perdem, e isso não tem jeito. O que não pode é a rede parar de mostrar a linha do tempo, nem a entrega ficar pela metade.',
    ],
    scenario: 'O movimento sobe até 550 leituras, 100 postagens e 50 entregas por segundo. A postagem famosa sai aos 8 s e a entrega dela chega aos 10 s, como antes. Aos 12 s, o banco principal cai e não volta.',
    phases: ['Rede enchendo', 'Famoso posta', 'Sem o banco principal'],
    hints: [
      'Rode o desenho da etapa anterior e leia o laudo. Quando o banco cai, a réplica assume as gravações, mas fica sozinha com todas as leituras. Uma segunda Réplica divide esse peso: ligue o banco nela, e cada servidor nela também.',
      'Quem grava precisa saber pra onde ir quando o principal cai. Os servidores já conhecem as réplicas. Os workers também gravam: ligue cada worker nas duas réplicas, senão a entrega para no meio.',
      'A rede cresceu: o movimento agora pede seis servidores, e as entregas, três workers.',
    ],
    lesson: {
      title: 'Quem grava precisa conhecer o reserva',
      body: 'A réplica não serve só pra dividir leitura: é ela que assume quando o principal cai. Mas a troca só vale pra quem conhece a réplica. O servidor ligado nos dois bancos continua gravando. O worker que só conhece o principal fica sem ter onde gravar, e a entrega para no meio. E depois da troca sobra um banco a menos: se a conta já estava justa, as leituras não cabem mais. Na entrevista, o fecho é esse: pra cada peça que pode cair, dizer quem assume, quem precisa saber disso e quanta folga sobra depois.',
    },
  },
  'api-1': {
    title: 'O básico',
    ask: 'Projete uma API pública de pagamentos.',
    story: [
      'A pergunta: projete uma API de pagamentos. Lojas de outras empresas chamam a sua API pra cobrar no cartão e, depois, pra consultar se a cobrança foi aprovada. A pessoa clica em pagar na loja, e quem fala com você é o aplicativo da loja.',
      'São uns 9 milhões de cobranças por dia. Quem aprova cada uma é a operadora do cartão, que é de outra empresa: o servidor chama a operadora e, quando ela responde, grava a cobrança. Ela já está na folha, com o nome de Parceiro.',
      'O contrato da API promete resposta rápida. E o aplicativo insiste: quando fica sem resposta, manda o pedido de novo. Clique nos usuários pra ver como ele faz isso.',
    ],
    scenario: `O movimento sobe até 125 consultas e 100 cobranças por segundo. No ensaio, cada pedido vale ${INTERVIEW_SCALE} de verdade: 100 cobranças viram ${100 / INTERVIEW_SCALE}.`,
    phases: ['Madrugada', 'Horário comercial'],
    hints: [
      'Comece pelo caminho dos dois pedidos. A consulta: usuários, servidor, banco. A cobrança passa antes pela operadora: ligue o servidor também no Parceiro.',
      `A cobrança é o pedido que mais segura o servidor: ele espera a operadora e depois o banco, e a vaga fica presa por ${seconds(SLOT_MS.charge)}, contando a ida e a volta de cada chamada. Uma consulta ocupa ${seconds(SLOT_MS.read)}. Um servidor só não dá conta, e os usuários só conhecem um endereço: balanceador na frente de vários.`,
      'Com dois servidores nada se perde, porque o aplicativo insiste, mas as consultas passam dos 3 s. São três servidores. E o Cache não ajuda aqui: quase toda consulta é de uma cobrança diferente.',
    ],
    lesson: {
      title: 'O tempo dos outros é seu',
      body: 'Numa API que depende de alguém de fora, o tempo desse alguém entra na sua conta: enquanto a operadora não responde, a vaga do servidor fica presa. Por isso uma cobrança pesa mais que o dobro de uma consulta, e é ela que mais ocupa os servidores. E repare no que acontece quando falta um servidor: como quem chama é um programa que tenta de novo, nenhum pedido se perde. O que aparece é demora. Numa API, olhe o tempo de resposta, e não só a taxa de erro.',
    },
  },
  'api-2': {
    title: 'Um cliente em laço',
    ask: 'E se o sistema de uma loja mandar cobrança sem parar?',
    story: [
      'Pergunta de seguimento: a API cresceu. Agora o aplicativo das lojas confere a mesma cobrança várias vezes, até ela ser aprovada: as consultas passaram a se repetir.',
      'E uma das lojas tem um defeito no sistema: ele entrou em laço e manda a mesma cobrança sem parar, tudo do mesmo endereço. Não é um ataque: é um cliente que paga, com um erro no programa. Mas vira um robô. Sozinho, manda cinco vezes as cobranças de todas as outras lojas juntas.',
      `O plano de cada loja dá direito a ${limiter.cap * INTERVIEW_SCALE} cobranças por segundo. O que a loja em laço mandar além disso pode voltar com erro, e os pedidos dela não entram na conta. O que não pode é o defeito de um cliente derrubar os outros. O desenho é o da etapa anterior. Ele aguenta?`,
    ],
    scenario: `As consultas sobem pra 175 por segundo, com as mesmas 100 cobranças. Aos 9 s a loja em laço começa: mais 500 cobranças por segundo, de um endereço só (${500 / INTERVIEW_SCALE} no ensaio).`,
    phases: ['API no ar', 'Loja em laço'],
    hints: [
      `Os pedidos da loja em laço são os que têm uma anteninha. Um Limitador de taxa deixa passar só ${limiter.cap} por segundo de cada endereço (${limiter.cap * INTERVIEW_SCALE} de verdade): é o limite do plano. Ele fica na entrada: ligue os usuários nele, e ele no balanceador.`,
      'O que o limitador deixa passar ainda é cobrança, e cada uma prende uma vaga esperando a operadora. Com o limitador na folha, os três servidores viram quatro.',
      'As consultas agora se repetem: um Cache guarda a resposta e tira esse peso dos servidores e do banco. Ligue todos os servidores nele. Cobrança o cache não guarda: cada uma precisa ir até a operadora.',
    ],
    lesson: {
      title: 'Limite por cliente',
      body: 'Numa API pública, o limitador não é só defesa contra inimigo: é a regra do contrato. Cada cliente tem a sua cota, e o que passa dela volta com erro da porta, sem chegar aos servidores. É isso que impede o defeito de um cliente de virar a queda de todos. Crescer pra aguentar o laço não dá: sem o limitador, nem os seis servidores da prancha seguram. Repare em duas coisas. Cache e limitador resolvem problemas diferentes: muita gente pedindo a mesma coisa é caso de cache, e um só pedindo demais é caso de limitador. E a cota não sai de graça: o que o limitador deixa passar ocupa vaga como qualquer pedido. O sistema se dimensiona pra cota de cada cliente, e não pro abuso.',
    },
  },
  'api-3': {
    title: 'A operadora engasga',
    ask: 'E se a operadora do cartão ficar lenta?',
    story: [
      `Última pergunta: a loja em laço ainda não consertou o sistema, e o movimento cresceu mais um pouco. No meio do ensaio a operadora do cartão fica lenta por alguns segundos: em vez de responder na hora, leva ${secs(RESILIENCE.stall)}.`,
      'Numa loja, a compra feita nessa hora se perde. Aqui quem chama é um programa, e ele pode tentar de novo: o contrato pede que 95% das cobranças passem mesmo assim, e que as consultas continuem rápidas.',
      'Clique nos usuários pra escolher o que o aplicativo das lojas faz quando fica sem resposta: é você quem escreve a biblioteca que ele usa pra chamar a API.',
    ],
    scenario: 'As cobranças sobem pra 115 por segundo, com as mesmas 175 consultas e a loja em laço desde os 5 s. Dos 12 aos 16 s, a operadora do cartão fica lenta.',
    phases: ['API no ar', 'Engasgo', 'Operadora de volta'],
    hints: [
      `Rode o desenho da etapa anterior e leia o laudo. Com a operadora lenta, cada cobrança prende uma vaga esperando. Um Disjuntor espera só ${seconds(RESILIENCE.wait)} e desiste: ligue cada servidor nele, e ele no Parceiro, no lugar dos fios diretos.`,
      `Com o disjuntor, a cobrança falha rápido. Agora falta ela passar: clique nos usuários. Tentando na hora, as ${API_RETRY.tries} tentativas se gastam em uns 6 segundos, e o disjuntor ainda não fechou de novo. Esperando cada vez mais (${seconds(API_RETRY.pause * 1000)}, depois ${seconds(API_RETRY.pause * 2000)}), uma delas chega depois.`,
      'Os servidores passam de quatro pra seis, por dois motivos. O movimento cresceu, e com o disjuntor no caminho cada cobrança segura a vaga um pouco mais: o quinto já faz falta com a operadora normal. O sexto é pra onda: quando o disjuntor fecha, as cobranças que esperavam voltam junto com as novas.',
    ],
    lesson: {
      title: 'Errar rápido e tentar depois',
      body: 'O disjuntor troca espera por erro: a cobrança falha rápido e a vaga volta pras consultas. Sozinho, ele só salva o resto. Quem salva a cobrança é quem chama: se o aplicativo tenta de novo depois de uma pausa, e cada pausa é o dobro da anterior, uma das tentativas chega com a operadora de volta. Tentar na hora recupera só uma parte: as tentativas acabam com o disjuntor ainda aberto. E nada disso sai de graça: quando a operadora volta, as cobranças adiadas chegam junto com as novas, e o sistema precisa de folga pra essa onda. Numa API de verdade há mais um cuidado: cada cobrança leva um número próprio (a chave de idempotência), pra uma segunda tentativa não cobrar duas vezes.',
    },
  },

  // ───────────── modo avançado ─────────────

  laboratorio: {
    title: 'Laboratório de fotos',
    ask: 'Revelar as fotos de todo mundo gastando o mínimo.',
    story: [
      'A Revela é um laboratório de fotos online. A pessoa manda as fotos, o sistema revela cada uma (corrige a cor, recorta, gera os tamanhos) e elas aparecem na galeria de quem mandou.',
      'As fotos chegam em álbuns, 4 de uma vez. Revelar é trabalho pesado, e ninguém fica olhando a foto ser revelada: pode demorar um pouco, desde que todas fiquem prontas. Já a galeria tem que abrir rápido.',
      'Aqui as máquinas saem de um catálogo, com núcleos e memória. A ficha técnica diz quanto cada uma dá conta: faça a conta antes de escolher.',
    ],
    scenario: 'O movimento sobe até 6 visitas à galeria e 1,5 foto enviada por segundo. As fotos chegam em álbuns de 4, todas de uma vez.',
    phases: ['Dia de semana', 'Fim de semana'],
    hints: [
      'Some os MB por segundo de cada tipo de pedido e divida pela velocidade de cada peça: o resultado é quantos núcleos ela precisa.',
      'Revelar: 1,5 foto por segundo, de 4 MB cada, são 6 MB por segundo. Um worker dá conta de 1 MB por segundo por núcleo, então são 6 núcleos de worker.',
      'Confira a memória: cada foto ocupa 600 MB enquanto está dentro de uma máquina, e um álbum são 4 de uma vez. São 2,4 GB no servidor quando o álbum chega, e de novo no banco quando as 4 ficam prontas juntas.',
    ],
    lesson: {
      title: 'Dimensionar pela conta',
      body: 'Capacidade é uma conta: o que chega por segundo, dividido pelo que um núcleo dá conta. A memória é a outra metade: o que está lá dentro ao mesmo tempo, vezes o que cada pedido ocupa. A conta dá o mínimo, e a folga é o que segura o pico. E a família da máquina importa: quem só processa pede núcleo, quem segura muita coisa ao mesmo tempo pede memória. E velocidade tem preço: a galeria espera no banco, atrás das fotos sendo gravadas, e é núcleo a mais nele que abre ela mais rápido. Mas aqui, onde o custo pesa mais, quase nunca paga o que custa.',
    },
  },
  embarque: {
    title: 'Portão de embarque',
    ask: 'Responder rápido quando todo mundo consulta o voo ao mesmo tempo.',
    story: [
      'A Sabiá é uma companhia aérea. No aplicativo, o passageiro consulta o voo (portão, horário, assento) e faz o check-in.',
      'Quando um voo é remarcado, o aviso chega no celular de todo mundo na mesma hora, e todo mundo abre o aplicativo junto: as consultas chegam em rajadas de 10. Passageiro com o embarque fechando não espera.',
      'Aqui a nota premia a resposta rápida: o tempo pesa mais que o custo. E no meio do movimento um servidor cai, como sempre cai.',
    ],
    scenario:
      'São 3 consultas por segundo o tempo todo. Aos 8 s um voo é remarcado e entram mais 12 por segundo, em rajadas de 10. Os check-ins são 1,5 por segundo. Aos 14 s, um servidor cai. Pode ser qualquer um: o projeto precisa aguentar a queda de cada um deles.',
    phases: ['Embarque normal', 'Voo remarcado', 'Um servidor a menos'],
    hints: [
      'Uma rajada são 10 consultas de uma vez, e cada uma ocupa um núcleo do servidor por 0,2 s (2 MB, a 10 MB por segundo). Com 10 núcleos, saem todas juntas; com 5, metade espera a outra metade.',
      'Faça a conta dos núcleos sem o seu maior servidor: é assim que o sistema passa a maior parte do pico. Várias máquinas menores perdem menos quando uma cai.',
      'As consultas são sempre dos mesmos poucos voos. Com um cache, quase nenhuma chega no banco, que fica só com os check-ins: cada um ocupa um núcleo dele por 0,5 s.',
    ],
    lesson: {
      title: 'Folga é tempo de resposta',
      body: 'Quando os pedidos chegam juntos, quem não acha núcleo livre espera, e essa espera é o tempo de resposta. Capacidade na média não basta: o que decide é quantos núcleos estão livres na hora da rajada, contando com uma máquina a menos. Num sistema em que a resposta rápida é o produto, folga não é desperdício. Mas ela tem um ponto em que para de render: depois que a rajada inteira cabe de uma vez, núcleo a mais só custa.',
    },
  },
  matricula: {
    title: 'Dia de matrícula',
    ask: 'Atender a fila da matrícula mesmo se a maior máquina da prefeitura cair.',
    story: [
      'A prefeitura abre hoje a matrícula das escolas. Cada família preenche o cadastro no portal, e o sistema monta a ficha de matrícula em PDF e grava a matrícula.',
      'Os servidores são os que a prefeitura já comprou, em licitações diferentes: um grande e dois pequenos. Não dá pra trocar nenhum deles. Dá pra comprar mais, mas é dinheiro público.',
      'No ano passado o servidor grande caiu no meio da manhã, e a matrícula parou até o dia seguinte. Este ano a secretaria quer um sistema que continue de pé se isso acontecer de novo.',
    ],
    scenario:
      'Quando a matrícula abre, o movimento sobe pra 15 fichas e 2 matrículas por segundo. Aos 15 s, um servidor cai. Pode ser qualquer um: o projeto precisa aguentar a queda de cada um deles.',
    phases: ['Antes de abrir', 'Matrícula aberta', 'Um servidor a menos'],
    hints: [
      'Montar uma ficha ocupa um núcleo por 0,6 s (6 MB, a 10 MB por segundo). A 15 por segundo, são 9 núcleos ocupados. Os três servidores da prefeitura têm 12. Sem o grande, sobram 4.',
      'O balanceador começa em rodízio simples: um pedido pra cada servidor, do tamanho que for. Com os três da prefeitura, cada um recebe 5 fichas por segundo, que pedem 3 núcleos. O pequeno só tem 2: a espera cresce até a memória acabar. Comprar mais dois servidores não salva o pequeno: quando um cai, a parte de cada um ainda pede mais de 2 núcleos. Clique no balanceador pra ver os outros jeitos de dividir.',
      'O rodízio ponderado divide pelos núcleos: um servidor com o dobro de núcleos recebe o dobro de pedidos. Com ele dá pra misturar tamanhos e comprar só o que falta pro dia sem o grande.',
    ],
    lesson: {
      title: 'Faça a conta sem a maior máquina',
      body: 'O rodízio simples conta pedidos, não capacidade: com máquinas de tamanhos diferentes, ele afoga a pequena enquanto a grande sobra. O ponderado dá a cada uma a parte que ela aguenta, e é isso que deixa misturar tamanhos. O menos conexões parece esperto, mas também não sabe o tamanho de ninguém: ele equilibra quantos pedidos estão em andamento, e a máquina pequena com a mesma quantidade está mais apertada. Só que dividir bem não basta quando a maior parte da capacidade mora numa máquina só: no dia em que ela cai, falta nas outras. O que se compra é a folga pra esse dia.',
    },
  },
  'ultimo-dia': {
    title: 'Último dia',
    ask: 'Responder a simulação na hora, no meio das declarações de última hora.',
    story: [
      'É o último dia pra entregar a declaração do imposto de renda, e o aplicativo está lotado. Uns simulam quanto vão pagar: é uma conta rápida. Outros entregam a declaração: conferir cada uma prende um núcleo do servidor por mais de 2 segundos.',
      'Quem simula quer a resposta na hora, e é esse tempo que a nota mede. Só que as simulações chegam misturadas com as declarações, e no meio do movimento um servidor cai.',
      'O balanceador começa em rodízio simples. Ele divide os pedidos em partes iguais, mas um pedido não é igual ao outro.',
    ],
    scenario: 'O movimento sobe até 8 simulações e 1,5 declaração por segundo. Aos 12 s, um servidor cai. Pode ser qualquer um: o projeto precisa aguentar a queda de cada um deles.',
    phases: ['Manhã', 'Última hora', 'Um servidor a menos'],
    hints: [
      'Cada declaração ocupa um núcleo por 2,2 s: 0,2 s pra receber e 2 s pra conferir (2 MB, a 1 MB por segundo). A 1,5 por segundo, são uns 3,3 núcleos ocupados o tempo todo. Faça a conta sem o seu maior servidor.',
      'No rodízio, um servidor pode receber duas declarações seguidas enquanto o vizinho só recebe simulações. Numa máquina de 2 núcleos, a simulação que cair ali espera uma declaração terminar.',
      'O menos conexões manda cada pedido pro servidor com menos pedidos em andamento: quem está preso em declarações para de receber. Com ele, várias máquinas pequenas funcionam como uma grande.',
    ],
    lesson: {
      title: 'Pedido não é tudo igual',
      body: 'O rodízio divide os pedidos em partes iguais, e isso só é justo quando os pedidos são iguais. Com leves e pesados misturados, um servidor fica preso nos pesados e os leves que caem ali esperam, mesmo com o vizinho livre. O menos conexões olha o que cada servidor está fazendo agora, e desvia. Máquinas maiores também resolvem, porque juntam os núcleos num lugar só, mas a folga pra aguentar uma queda sai mais cara: um servidor grande de reserva custa mais que um pequeno.',
    },
  },
  deploy: {
    title: 'Deploy de sexta',
    ask: 'Continuar vendendo quando um servidor sobe com defeito.',
    story: [
      'A Feirinha é um mercado online. O cliente busca um produto e fecha a compra, e fechar a compra é pesado: prende um núcleo do servidor por mais de 2 segundos.',
      'Toda sexta à tarde o time publica uma versão nova, um servidor de cada vez. Hoje a versão saiu com defeito: o servidor que recebe ela continua no ar, mas devolve erro na hora, até alguém perceber e voltar atrás.',
      'O balanceador já veio em menos conexões, que foi o que funcionou melhor com pedidos leves e pesados. Rode o ensaio e veja o que ele faz com o servidor com defeito.',
    ],
    scenario: 'O movimento sobe até 3 buscas e 3 compras por segundo. Aos 10 s, um servidor recebe a versão com defeito e passa 8 s respondendo erro. Pode ser qualquer um: o projeto precisa aguentar o defeito em cada um deles.',
    phases: ['Tarde de sexta', 'Movimento subindo', 'Versão com defeito', 'Versão consertada'],
    hints: [
      'O servidor com defeito responde na hora, então quase nunca tem pedido em andamento. Pro menos conexões, isso é o servidor mais livre: ele manda bem mais que a parte dele pra lá.',
      'No rodízio, o servidor com defeito recebe só a parte dele. Com 4 servidores, um quarto dos pedidos daquele trecho dá erro; com 6, um sexto.',
      'Sem o menos conexões, as buscas voltam a esperar atrás das compras. Mais servidores resolvem as duas coisas: sobra núcleo, e a fatia de cada um fica menor.',
    ],
    lesson: {
      title: 'Rápido não é saudável',
      body: 'O menos conexões mede ocupação, não saúde. Um servidor que devolve erro na hora nunca acumula pedidos, parece o mais livre e atrai bem mais que a parte dele: o balanceador vira um funil pro defeito. O rodízio não olha nada, e aqui isso protege: ele dá a cada servidor a mesma fatia, então o estrago fica do tamanho de um servidor. Quanto mais servidores, menor a fatia. Num sistema de verdade, o que resolve de vez é o balanceador julgar a saúde pelas respostas, e não só pelo servidor estar no ar.',
    },
  },
  resultado: {
    title: 'Saiu o resultado',
    ask: 'Deixar todo mundo ver a nota, mesmo quando o banco fica lento.',
    story: [
      'É dia de resultado do concurso. Na hora marcada, todo mundo abre o aplicativo e consulta a nota.',
      'No ano passado o banco ficou lento por uns segundos. O aplicativo não recebia resposta em 3 s, achava que tinha falhado e tentava de novo, até 4 vezes. O banco voltou ao normal, mas o sistema não.',
      'Clique nos usuários pra escolher o que o aplicativo faz quando fica sem resposta. É dinheiro público: aqui o custo pesa mais que o tempo.',
    ],
    scenario: 'O movimento sobe até 10 páginas e 5 consultas por segundo. As páginas chegam em lotes de 5. Aos 8 s o banco fica 10 vezes mais lento, por 6 s.',
    phases: ['Antes da hora', 'Saiu a nota', 'Banco lento', 'Banco de volta'],
    hints: [
      'Abrir uma página ocupa um núcleo do servidor por 0,3 s, e uma consulta por 0,2 s. Com 10 páginas e 5 consultas por segundo, são 4 núcleos só no movimento normal. Quando o banco volta, as consultas repetidas entram nessa conta.',
      'Uma tentativa largada não sai da fila do banco, e a nova vai pro fim da mesma fila. Quem insiste na hora mantém a fila cheia de pedidos que ninguém espera mais.',
      'Com pausas que dobram (3 s, depois 6 s), uma das tentativas chega depois que o banco voltou. Mas ele precisa de núcleo de sobra pra esvaziar o que juntou: no movimento normal as consultas já ocupam 1,25 núcleo dele, e com 2 sobra pouco.',
    ],
    lesson: {
      title: 'Insistir também é carga',
      body: 'Cada tentativa a mais é um pedido a mais, e ela chega justo quando o sistema menos aguenta. O banco melhora e encontra uma fila de pedidos que ninguém espera mais: é a tempestade de retentativas (retry storm). Não insistir evita a tempestade, mas deixa na mão quem chegou na hora ruim. O meio do caminho é insistir com pausas que dobram (exponential backoff): o banco ganha tempo pra esvaziar a fila, e uma das tentativas seguintes encontra ele de volta. Num sistema de verdade ainda se sorteia um pouco cada pausa (jitter), pra não voltar todo mundo no mesmo segundo.',
    },
  },
  placar: {
    title: 'Placar da final',
    ask: 'Mostrar o placar pra todo mundo sem derrubar o banco a cada cópia que vence.',
    story: [
      'Um jornal de esportes cobre a final ao vivo. O público inteiro abre as mesmas três telas (placar, lance a lance e estatísticas), e muita gente comenta.',
      'Montar uma tela dá trabalho: o banco lê 12 MB pra entregar 1. Com um cache dá pra montar uma vez e servir pra todo mundo. Mas o jogo muda, e cada cópia só vale por 7 s.',
      'Quando a cópia vence, quem vai buscar a nova? Clique no cache pra escolher. A redação aceita mostrar placar vencido de vez em quando, mas pra no máximo 1 em cada 5 pessoas.',
    ],
    scenario: 'O movimento sobe até 15 telas e 4 comentários por segundo. São sempre as mesmas 3 telas, e cada cópia no cache vale por 7 s.',
    phases: ['Antes do jogo', 'Bola rolando'],
    hints: [
      'Montar uma tela ocupa um núcleo do banco por 1,5 s, e chegam 5 pedidos por segundo da mesma tela. Se todo mundo que não acha a cópia for ao banco, são 7 ou 8 montando a mesma coisa ao mesmo tempo, isso se o banco entregar em 1,5 s. Com os núcleos ocupados ele demora mais, e a pilha cresce.',
      'Se um busca e os outros esperam, quem espera ocupa 200 MB de memória do servidor. São 15 pedidos por segundo, e a espera passa de 2 s: o servidor chega a uns 7 GB.',
      'Se os outros recebem a antiga, ninguém espera. Mas enquanto o banco monta a nova, todo mundo recebe placar vencido. Cada comentário prende um núcleo do banco por uns 0,4 s: com poucos núcleos, a tela nova fica na fila atrás deles.',
    ],
    lesson: {
      title: 'A cópia vence pra todo mundo junto',
      body: 'Enquanto a cópia vale, o cache segura o movimento. No instante em que ela vence, os pedidos passam direto por ele e caem todos no banco, pra montar a mesma coisa: é o estouro do cache (cache stampede). Deixar um só buscar resolve o banco, e aí a conta muda de lugar. Se os outros esperam, você paga em memória e em tempo de resposta. Se recebem a cópia antiga, ninguém espera, e você paga em placar atrasado. Nenhuma das duas é a certa sempre: depende do que o cliente aceita melhor, esperar ou ver uma coisa um pouco velha.',
    },
  },
  rastreio: {
    title: 'Cadê minha encomenda',
    ask: 'Aguentar a semana do Natal dentro do orçamento.',
    story: [
      'Uma transportadora entra na semana do Natal. Cada cliente consulta a própria encomenda, e os centros de distribuição gravam uma atualização a cada passo do pacote.',
      'No Natal passado o rastreio ficou lento, e muita gente desistiu de esperar. O orçamento deste ano é curto, e banco custa o dobro do preço do catálogo.',
      'A réplica é uma cópia do banco, e também custa o dobro. Ela só responde consulta: as atualizações ficam todas no banco principal, e as consultas se dividem entre os dois na proporção dos núcleos de cada um.',
    ],
    scenario: 'O movimento sobe até 14 consultas e 4 atualizações por segundo. As consultas chegam em lotes de 5.',
    phases: ['Semana comum', 'Semana do Natal'],
    hints: [
      'Faça a conta de cada peça no pico. O servidor trata 11 MB por segundo: 1,1 núcleo, então 1 não basta. No banco, cada consulta faz ele ler 2,4 MB, e 14 por segundo são 33,6 MB por segundo: 4,2 núcleos. Cada atualização grava 1 MB, e 4 por segundo são 1 núcleo. Somando, 5,2: não cabe em 4, e o banco de 8 núcleos custa R$ 720.',
      'Com uma réplica são duas contas. O banco fica com todas as atualizações e com a fatia dele das consultas; a réplica, só com a fatia dela. A fatia segue os núcleos: com os dois do mesmo tamanho, metade das consultas vai pra cada um. Por isso o tamanho de cada um importa: um banco pequeno demais não aguenta as atualizações mais a fatia dele, e uma réplica pequena demais deixa consulta demais no banco.',
      'Banco de 4 núcleos e réplica de 2: de cada 6 consultas 4 ficam no banco, 2,8 núcleos, mais 1 das atualizações. São 3,8 de 4, e a réplica fica com 1,4 de 2. As mesmas duas máquinas trocadas custam igual e não passam: o banco de 2 ficaria com 1,4 das consultas e 1 das atualizações. A memória sobra nesta prancha: em cada peça, a máquina mais barata com esses núcleos é a da família Computação.',
    ],
    lesson: {
      title: 'A réplica divide a leitura, não a gravação',
      body: 'Quando o banco não dá mais conta, subir a máquina é o caminho simples. Mas o catálogo anda em dobros: de 4 núcleos você pula pra 8 e paga pelos 8, mesmo precisando de pouco mais de 5. A réplica de leitura (read replica) deixa comprar menos. Em troca, ela só lê: toda gravação continua no banco principal. Por isso são duas contas. O principal precisa dar conta da gravação inteira e da fatia dele da leitura; a réplica, só da fatia dela. Aqui a fatia segue os núcleos, e é por isso que trocar as duas de lugar não funciona e que juntar réplicas não alivia a gravação. Num sistema de verdade é você quem escolhe a divisão: dá pra mandar toda a leitura pras réplicas e deixar o principal só com a gravação. E a cópia chega na réplica com um pequeno atraso (replication lag): quem acabou de gravar pode ler o dado antigo por um instante.',
    },
  },
  fechamento: {
    title: 'Fechamento do mês',
    ask: 'Entregar os relatórios do fechamento gastando o mínimo, mesmo com um servidor fora do ar.',
    story: [
      'Um sistema de contabilidade online, usado por escritórios. O mês inteiro os contadores registram lançamentos, e no último dia útil todos pedem os relatórios de fechamento.',
      'Montar um relatório dá trabalho pro banco: ele lê 8 MB pra entregar 1. E o relatório ocupa muito: 1 GB de memória em cada máquina por onde passa, enquanto está lá dentro.',
      'No fechamento passado o sistema recusou relatório o dia inteiro. E hoje um servidor amanheceu fora do ar: o fechamento inteiro roda sem ele. Aqui o custo pesa mais que o tempo.',
    ],
    scenario: 'Antes de o movimento começar, um servidor cai e não volta. Pode ser qualquer um: o projeto precisa aguentar a queda de cada um deles. No fechamento, o movimento sobe até 3 relatórios e 2 lançamentos por segundo.',
    phases: ['Manhã', 'Fechamento'],
    hints: [
      'Durante o ensaio, olhe os servidores: os núcleos passam a maior parte do tempo livres, e a memória enche até não caber mais um relatório. Tratar um relatório ocupa um núcleo do servidor por 0,1 s (1 MB, a 10 MB por segundo). O resto do tempo o relatório fica esperando o banco, e esperar não gasta núcleo: gasta memória. Por isso um servidor com o dobro de núcleos e a mesma memória recusa os mesmos pedidos.',
      'A conta da memória: o que chega por segundo, vezes o tempo que cada um passa lá dentro, vezes o que cada um ocupa. São 3 relatórios por segundo, uns 1,5 s dentro do servidor (0,1 s sendo tratado, 1 s do banco montando, e a ida e a volta pelo fio) e 1 GB cada: 4,5 GB, fora a folga do pico. Com um servidor fora do ar, quem sobra segura tudo isso. Máquina de 4 GB não dá.',
      'De 8 GB tem máquina em três famílias: compare os núcleos e o preço de cada uma. O banco é outro caso. Ele também segura os relatórios (3 por segundo, 1 s cada: 3 GB, fora a folga, e com 4 GB ele também recusa), mas trabalha: 3 núcleos pra montar os relatórios e mais meio pros lançamentos. Precisa das duas coisas.',
    ],
    lesson: {
      title: 'Núcleo trabalha, memória segura',
      body: 'Quando o sistema recusa pedido, o reflexo é comprar núcleo. Aqui não adianta: o servidor quase não trabalha, ele espera o banco, e cada relatório esperando ocupa 1 GB. Dobrar os núcleos não tira nenhum relatório da memória. A conta da memória é outra: o que chega por segundo, vezes o tempo lá dentro, vezes o que cada pedido ocupa. E a família da máquina sai da proporção entre as duas contas: a de computação tem 1 GB por núcleo, a geral tem 2, a de memória tem 4. Subir de tamanho até achar a memória que falta funciona, mas cobra por núcleos que vão ficar parados: na família de computação nem cabe no orçamento, e na geral cabe, custando mais. O servidor só segura, e sai mais barato na família de memória. O banco monta e segura ao mesmo tempo, na proporção da geral. Na nuvem as máquinas são vendidas assim: em famílias de uso geral, otimizadas pra computação e otimizadas pra memória.',
    },
  },
  rotas: {
    title: 'Caminhão das seis',
    ask: 'Deixar todas as rotas prontas até os caminhões saírem, gastando o mínimo.',
    story: [
      'Uma distribuidora de bebidas abastece centenas de bares e mercados. Todo dia, cada depósito manda a lista de entregas do dia seguinte, e o sistema calcula a rota de cada caminhão. Calcular uma rota é trabalho pesado.',
      'Quase todas as listas chegam juntas, na última hora antes do corte. Mas ninguém precisa da rota na hora: os caminhões só saem às seis da manhã. Por isso a fila já está na folha: o servidor anota a lista, responde que recebeu, e a rota fica pra depois.',
      'O banco, onde cada rota pronta fica guardada, também já está lá. Falta decidir quem tira as rotas da fila, e de que tamanho cada máquina precisa ser. O orçamento é curto: aqui o custo pesa bem mais que o tempo.',
    ],
    scenario:
      'No fim da tarde chega 1,5 rota por segundo. Aos 4 s começa a última hora antes do corte: 15 por segundo, até os 7 s. Depois não chega mais nada. O ensaio segue até os 36 s, que é a hora de os caminhões saírem: a rota que não estiver pronta até lá ficou de fora.',
    phases: ['Tarde', 'Pico', 'Madrugada'],
    hints: [
      'Pela conta do pico seriam 30 núcleos de worker: 15 rotas por segundo, de 2 MB cada, a 1 MB por segundo por núcleo. Nem as três maiores máquinas somam isso. Mas a fila guarda o que chega: os workers não precisam acompanhar o pico, só terminar antes dos 36 s.',
      'A conta dos workers é a do prazo: some o trabalho todo (são 51 rotas de 2 MB) e divida pelo tempo que vai do começo da última hora, aos 4 s, até os caminhões saírem, aos 36 s. O resultado é quantos MB por segundo os workers precisam dar conta, e cada núcleo dá conta de 1. Arredonde pra cima: cada rota ainda gasta um pouco mais que a conta, no caminho da fila até o worker, e quem fica devendo não termina.',
      'O servidor é o contrário: quem manda a lista está esperando a resposta, então a conta dele é a do pico, os MB por segundo da última hora divididos pelo que um núcleo dele trata. Cabe numa máquina só: um balanceador na frente soma 0,4 s a cada resposta, e aqui nenhum servidor cai. Já o banco só recebe o que os workers terminam, e não o que chega dos depósitos: veja se ele precisa mesmo do tamanho com que veio.',
    ],
    lesson: {
      title: 'Na frente o pico, atrás o prazo',
      body: 'A fila separa o sistema em dois ritmos. Na frente dela alguém espera a resposta: o servidor tem que ser do tamanho do pico. Atrás dela ninguém espera, e a conta muda: é o trabalho todo, dividido pelo tempo que você tem. É assim que 4 núcleos de worker fazem o que, pelo pico, pedia 30. Isso tem nome: nivelamento de carga (load leveling). O banco também fica do lado de trás: ele só vê o que os workers terminam, num ritmo constante, e por isso pode ser pequeno. Worker demais não adianta: o menor banco grava 2 rotas por segundo, e com ele, do sexto núcleo de worker em diante, eles só esperam. Com o menor banco, 5 núcleos ou 8 deixam a última rota pronta na mesma hora. O que se paga pela economia é atraso: com 4 núcleos, a última rota fica pronta uns 25 s depois de chegar. Só serve quando quem pediu pode esperar, e quando a fila guarda tudo o que se acumula: aqui chegam 51 rotas, e nela cabem 80.',
    },
  },
}

const advanced: Record<AdvancedId, AdvancedText> = {
  laboratorio: {
    requests: {
      read: { one: 'visita', many: 'visitas', female: true },
      job: { one: 'foto', many: 'fotos', female: true },
    },
  },
  embarque: {
    requests: {
      read: { one: 'consulta', many: 'consultas', female: true },
      write: { one: 'check-in', many: 'check-ins' },
    },
  },
  matricula: {
    requests: {
      static: { one: 'ficha', many: 'fichas', female: true },
      write: { one: 'matrícula', many: 'matrículas', female: true },
    },
  },
  'ultimo-dia': {
    requests: {
      static: { one: 'simulação', many: 'simulações', female: true },
      job: { one: 'declaração', many: 'declarações', female: true },
    },
  },
  deploy: {
    requests: {
      static: { one: 'busca', many: 'buscas', female: true },
      job: { one: 'compra', many: 'compras', female: true },
    },
  },
  resultado: {
    requests: {
      static: { one: 'página', many: 'páginas', female: true },
      read: { one: 'consulta', many: 'consultas', female: true },
    },
  },
  placar: {
    requests: {
      read: { one: 'tela', many: 'telas', female: true },
      write: { one: 'comentário', many: 'comentários' },
    },
  },
  rastreio: {
    requests: {
      read: { one: 'consulta', many: 'consultas', female: true },
      write: { one: 'atualização', many: 'atualizações', female: true },
    },
  },
  fechamento: {
    requests: {
      read: { one: 'relatório', many: 'relatórios' },
      write: { one: 'lançamento', many: 'lançamentos' },
    },
  },
  rotas: {
    requests: {
      job: { one: 'rota', many: 'rotas', female: true },
    },
  },
}

const cases: Record<CaseId, CaseText> = {
  encurtador: {
    title: 'Encurtador de links',
    about: 'Transformar um endereço comprido num curto, e mandar quem abre o curto pro lugar certo. Muita leitura, pouca gravação.',
    requests: {
      read: { one: 'acesso', many: 'acessos' },
      write: { one: 'link novo', many: 'links novos' },
    },
    given: [
      ['80 milhões', 'de links por mês'],
      ['10 acessos', 'por link, em média'],
      ['2,6 milhões', 'de segundos por mês'],
      ['1 bilhão', 'de bytes em 1 GB'],
    ],
    estimates: {
      writes: {
        question: 'Quantos links novos por segundo, em média?',
        unit: 'por segundo',
        how: 'Links novos por mês ÷ segundos de um mês (30 dias × 86.400 segundos).',
        explain: '80 milhões por mês ÷ (30 dias × 86.400 segundos) dá uns 31 por segundo. Arredondar pra 30 basta: o que importa é a ordem de grandeza.',
      },
      reads: {
        question: 'E quantos acessos por segundo?',
        unit: 'por segundo',
        how: 'Links novos por segundo × quantas vezes cada link é aberto.',
        explain: 'Cada link é aberto umas 10 vezes, então são 10 vezes as gravações: uns 300 por segundo. É um sistema de leitura, e isso decide o desenho.',
      },
      storage: {
        question: 'Quanto espaço ocupam os links de 5 anos, contando uns 500 bytes por link?',
        unit: 'GB',
        how: 'Links por mês × 12 meses × 5 anos × bytes por link. No fim, passe de bytes pra GB.',
        explain: '80 milhões × 12 meses × 5 anos dá 4,8 bilhões de links. Vezes 500 bytes, uns 2.400 GB (2,4 TB). Cabe num banco só: o problema aqui é o tráfego, não o tamanho.',
      },
    },
  },
  notificacoes: {
    title: 'Notificações',
    about: 'Mandar avisos pro celular de milhões de pessoas. Mandar é lento, e de vez em quando sai tudo de uma vez.',
    requests: {
      read: { one: 'consulta', many: 'consultas', female: true },
      job: { one: 'aviso', many: 'avisos' },
    },
    given: [
      ['5 milhões', 'de avisos por dia'],
      ['86.400', 'segundos por dia'],
      ['1 bilhão', 'de bytes em 1 GB'],
    ],
    estimates: {
      sends: {
        question: 'Quantos avisos por segundo, em média?',
        unit: 'por segundo',
        how: 'Avisos por dia ÷ segundos de um dia.',
        explain: '5 milhões por dia ÷ 86.400 segundos dá uns 58 por segundo. Arredondar pra 60 basta: o que importa é a ordem de grandeza.',
      },
      campaign: {
        question: 'E por segundo numa campanha de 75 mil avisos em 5 minutos?',
        unit: 'por segundo',
        how: 'Avisos da campanha ÷ segundos que ela dura (5 minutos são 300 segundos).',
        explain: '75 mil ÷ 300 segundos dá 250 por segundo: mais de quatro vezes a média. O sistema tem que aguentar esse pico sem ser montado pra ele o dia inteiro.',
      },
      storage: {
        question: 'Quanto espaço ocupam os avisos de 90 dias, contando uns 200 bytes por aviso?',
        unit: 'GB',
        how: 'Avisos por dia × 90 dias × bytes por aviso. No fim, passe de bytes pra GB.',
        explain: '5 milhões × 90 dias dá 450 milhões de avisos. Vezes 200 bytes, uns 90 GB. Cabe num banco só: o problema aqui é o ritmo, não o tamanho.',
      },
    },
  },
  video: {
    title: 'Upload de vídeo',
    about: 'Um site de vídeos: muita gente assistindo, alguns enviando. Assistir é entregar arquivo; enviar é trabalho pesado.',
    requests: {
      static: { one: 'vídeo', many: 'vídeos' },
      read: { one: 'página', many: 'páginas', female: true },
      job: { one: 'envio', many: 'envios' },
    },
    given: [
      ['40 milhões', 'de visualizações por dia'],
      ['1,3 milhão', 'de envios por dia'],
      ['86.400', 'segundos por dia'],
      ['1 milhão', 'de MB em 1 TB'],
    ],
    estimates: {
      views: {
        question: 'Quantas visualizações por segundo, em média?',
        unit: 'por segundo',
        how: 'Visualizações por dia ÷ segundos de um dia.',
        explain: '40 milhões por dia ÷ 86.400 segundos dá uns 460 por segundo. É disso que o site vive: entregar arquivo.',
      },
      uploads: {
        question: 'E quantos vídeos enviados por segundo?',
        unit: 'por segundo',
        how: 'Envios por dia ÷ segundos de um dia.',
        explain: '1,3 milhão por dia ÷ 86.400 dá uns 15 por segundo. São 30 visualizações pra cada envio, mas cada envio dá muito mais trabalho.',
      },
      storage: {
        question: 'Quanto espaço ocupam os vídeos de um dia, contando uns 50 MB por vídeo?',
        unit: 'TB',
        how: 'Envios por dia × MB por vídeo. No fim, passe de MB pra TB.',
        explain: '1,3 milhão × 50 MB dá 65 milhões de MB: uns 65 TB por dia. Isso não cabe em banco de dados: os arquivos ficam num armazenamento à parte, e o banco guarda só os dados de cada vídeo.',
      },
    },
  },
  loja: {
    title: 'Loja em promoção',
    about: 'Uma loja online no dia da promoção. Cada tipo de pedido tem o seu caminho, e a última etapa só fecha com todos os tipos de peça na folha.',
    requests: {},
    given: [
      ['20 milhões', 'de consultas por dia'],
      ['3 vezes', 'o movimento normal, no maior dia do ano'],
      ['2 milhões', 'de produtos, com 5 fotos cada'],
      ['0,4 MB', 'por foto'],
      ['86.400', 'segundos por dia'],
      ['1 milhão', 'de MB em 1 TB'],
    ],
    estimates: {
      reads: {
        question: 'Quantas consultas por segundo, num dia normal?',
        unit: 'por segundo',
        how: 'Consultas por dia ÷ segundos de um dia.',
        explain: '20 milhões por dia ÷ 86.400 segundos dá uns 230 por segundo. É o movimento de um dia comum, e quase tudo é página de produto e busca.',
      },
      peak: {
        question: 'E no pico do maior dia do ano?',
        unit: 'por segundo',
        how: 'O movimento de um dia normal × 3.',
        explain: 'Uns 230 por segundo × 3 dá perto de 700 por segundo. É pra esse número que o sistema se dimensiona, e não pra média do dia.',
      },
      photos: {
        question: 'Quanto espaço ocupam as fotos de todos os produtos?',
        unit: 'TB',
        how: 'Produtos × fotos por produto × MB por foto. No fim, passe de MB pra TB.',
        explain: '2 milhões × 5 × 0,4 MB dá 4 milhões de MB: uns 4 TB. Arquivo assim não fica no banco nem passa pelo servidor a cada visita: quem entrega é a CDN.',
      },
    },
  },
  feed: {
    title: 'Feed de rede social',
    about: 'A linha do tempo de uma rede social. Cada pessoa lê a sua, e a postagem de alguém famoso vira uma avalanche de entregas.',
    requests: {
      read: { one: 'leitura', many: 'leituras', female: true },
      write: { one: 'postagem', many: 'postagens', female: true },
      job: { one: 'entrega', many: 'entregas', female: true },
    },
    given: [
      ['35 milhões', 'de leituras por dia'],
      ['100', 'postagens por segundo'],
      ['250', 'seguidores por pessoa, em média'],
      ['800 mil', 'seguidores na conta famosa'],
      ['1.000', 'seguidores por entrega'],
      ['86.400', 'segundos por dia'],
    ],
    estimates: {
      reads: {
        question: 'Quantas leituras da linha do tempo por segundo, em média?',
        unit: 'por segundo',
        how: 'Leituras por dia ÷ segundos de um dia.',
        explain: '35 milhões por dia ÷ 86.400 segundos dá uns 400 por segundo. E cada uma é diferente da outra: é a linha do tempo de uma pessoa.',
      },
      fanout: {
        question: 'Cada postagem aparece na linha do tempo de todos os seguidores do autor. Quantas linhas do tempo recebem postagem nova por segundo?',
        unit: 'por segundo',
        how: 'Postagens por segundo × seguidores por pessoa.',
        explain: '100 postagens × 250 seguidores dá 25 mil linhas do tempo por segundo. Gravar a postagem é uma coisa só, mas entregar é 250 vezes mais trabalho. É por isso que a entrega não pode ficar no caminho do pedido.',
      },
      famous: {
        question: 'A conta famosa posta. Quantas entregas isso gera?',
        unit: 'entregas',
        how: 'Seguidores da conta ÷ seguidores por entrega.',
        explain: '800 mil ÷ 1.000 dá 800 entregas, todas de uma vez. No dia a dia são 25 por segundo: uma postagem só vale por mais de meio minuto de movimento normal.',
      },
    },
  },
  api: {
    title: 'API pública',
    about: 'Uma API de pagamentos que as lojas de outras empresas chamam. Quem chama é um programa, e programa insiste: um cliente com defeito e uma operadora lenta mostram o que isso muda.',
    requests: {
      read: { one: 'consulta', many: 'consultas', female: true },
      write: { one: 'cobrança', many: 'cobranças', female: true },
    },
    given: [
      ['9 milhões', 'de cobranças por dia'],
      ['86.400', 'segundos por dia'],
      ['0,002 s', 'entre uma cobrança e outra da loja em laço'],
      ['4 s', 'de operadora lenta'],
    ],
    estimates: {
      writes: {
        question: 'Quantas cobranças por segundo, em média?',
        unit: 'por segundo',
        how: 'Cobranças por dia ÷ segundos de um dia.',
        explain: '9 milhões por dia ÷ 86.400 segundos dá uns 104 por segundo. Arredondar pra 100 basta. E cada uma só fecha depois que a operadora do cartão responde.',
      },
      loop: {
        question: 'O sistema de uma loja entra em laço e manda uma cobrança a cada 2 milésimos de segundo. Quantas por segundo?',
        unit: 'por segundo',
        how: '1 segundo ÷ o intervalo entre duas cobranças, em segundos (2 milésimos de segundo são 0,002 s).',
        explain: '1 ÷ 0,002 dá 500 por segundo: quase cinco vezes as cobranças de todas as outras lojas juntas. Pra atender isso, o sistema teria que dar conta de quase seis vezes mais cobranças, por causa do defeito de um cliente só.',
      },
      backlog: {
        question: 'A operadora do cartão fica lenta por 4 segundos. Quantas cobranças chegam nesse tempo?',
        unit: 'cobranças',
        how: 'Cobranças por segundo × segundos de operadora lenta.',
        explain: 'Uns 104 por segundo × 4 segundos dá umas 420 cobranças. São as que chegam enquanto a operadora não responde na hora: o que acontece com elas depende do desenho.',
      },
    },
  },
}

// ───────────── tamanhos e níveis ─────────────

/** Como tamanho de roupa: P, M, G. O adjetivo concorda com "máquina". */
const SIZES_PT: Record<Size, { letter: string; name: string }> = {
  1: { letter: 'P', name: 'pequena' },
  2: { letter: 'M', name: 'média' },
  4: { letter: 'G', name: 'grande' },
}

const TIERS_PT: Record<Tier, { name: string; about: string }> = {
  tutorial: { name: 'Tutorial', about: 'Montar, ligar, rodar o ensaio e trocar o tamanho da máquina.' },
  junior: { name: 'Júnior', about: 'Crescer: várias máquinas atrás de um balanceador, e folga pra uma cair.' },
  pleno: { name: 'Pleno', about: 'Tirar carga do gargalo: cache, fila e CDN.' },
  senior: { name: 'Sênior', about: 'A queda do banco, as falhas que vêm de fora e, por último, o projeto completo.' },
}

// ───────────── tudo junto ─────────────

const REJECTED = 'Reprovado. As anotações em vermelho mostram onde os pedidos se perderam.'

export const pt: Messages = {
  locale: 'pt',
  tag: 'pt-BR',
  language: 'Português',
  meta: {
    title: 'Drawn to Scale',
    description: 'Um jogo de projeto de sistemas: monte a arquitetura com peças, rode um ensaio de carga e veja onde ela quebra.',
  },
  format,

  pieces,
  pieceName: name,
  requests: {
    read: { one: 'consulta', many: 'consultas', female: true },
    write: { one: 'compra', many: 'compras', female: true },
    static: { one: 'foto', many: 'fotos', female: true },
    job: { one: 'nota fiscal', many: 'notas fiscais', female: true },
  },
  sizes: SIZES_PT,
  tiers: TIERS_PT,

  requirement: {
    label(req, requests) {
      switch (req.type) {
        case 'success': {
          const ws = (req.kinds ?? []).map((k) => requests[k])
          if (!ws.length) return `${rate(req.min)} dos pedidos atendidos`
          // Mais de um tipo: "das consultas e das fotos atendidas". Um masculino no meio leva o plural pro masculino.
          return `${rate(req.min)} ${ws.map(ofThePlural).join(' e ')} ${ws.every((w) => w.female) ? 'atendidas' : 'atendidos'}`
        }
        case 'p95': {
          const w = req.kinds?.length === 1 ? requests[req.kinds[0]] : null
          return w ? `95% ${ofThePlural(w)} ${agree(w, 'respondid')} em até ${seconds(req.max)}` : `95% das respostas em até ${seconds(req.max)}`
        }
        case 'fresh':
          return `${rate(req.min)} ${ofThePlural(requests.read)} em dia`
        case 'jobs':
          return req.min >= 1
            ? `${cap(agree(requests.job, 'tod'))} ${thePlural(requests.job)} ${agree(requests.job, 'pront')} até o fim`
            : `${rate(req.min)} ${ofThePlural(requests.job)} ${agree(requests.job, 'pront')}`
        case 'partner':
          return `${cap(agree(requests.write, 'tod', false))} ${requests.write.one} passa pelo ${pieces.partner.name}`
        case 'budget':
          return `Custar até ${money(req.max)} por mês`
      }
    },
    // O custo sobe a cada peça que entra na folha: sem dizer o que é a conta, parece um número solto.
    note: (req) =>
      req.type === 'budget'
        ? 'soma do custo das peças na folha'
        : req.type === 'fresh'
          ? 'o resto pode ser cópia vencida do cache'
          : req.type === 'partner'
            ? 'por um fio direto ou por um disjuntor'
            : null,
    value: (type, value) => requirementValue(format, type, value),
    summary: ({ type, value }) => (type === 'success' ? `${rate(value)} atendidos` : type === 'fresh' ? `${rate(value)} em dia` : requirementValue(format, type, value)),
  },

  event,
  cause,
  mark,
  explain,
  advise,
  same(others) {
    // Muitas peças: os nomes todos fariam a linha maior do que as que ela substitui.
    if (others.length > 3) return `O mesmo em outras ${others.length} peças iguais: mais ${others.reduce((sum, o) => sum + o.count, 0)} ao todo.`
    return `O mesmo com ${format.list(others.map((o) => `${the(o.piece)} (${o.count})`))}.`
  },
  idle(nodes) {
    const names = cap(format.list(nodes.map(the)))
    return nodes.length === 1 ? `${names} não recebeu nenhum pedido.` : `${names} não receberam nenhum pedido.`
  },
  unhelpful(item, design) {
    const N = The(design.nodes[item.node])
    switch (item.why) {
      case 'no-cut':
        return `${N} deixou passar todos os ${item.passed} pedidos: neste ensaio não veio ninguém pra cortar.`
      case 'no-hit':
        return `${N} só tinha a resposta guardada em ${item.hits} de ${item.of} pedidos: aqui quase nada se repete.`
      case 'never-open':
        return `${N} não abriu nenhuma vez: o serviço de fora não travou neste ensaio.`
      case 'spare': {
        const served = item.ok === item.with ? `os mesmos ${item.ok} de ${item.total} pedidos` : `${item.ok} de ${item.total} pedidos, contra ${item.with} com ela na folha`
        return `${N} não fez falta: o ensaio refeito sem essa peça atendeu ${served}.`
      }
    }
  },
  notice(n) {
    switch (n.type) {
      case 'wire-refused':
        return refusal(n.why)
      case 'wire-moved':
        return `Os usuários só conhecem um endereço: o fio saiu de ${n.from ? name(n.from) : 'outra peça'} e foi pra ${name(n.to)}.`
      case 'none-left':
        return `Não há mais ${pieces[n.kind].name} disponível nesta prancha.`
      case 'fixed':
        return `${name(n.piece)} já fazia parte do projeto: dá pra mover e religar, não pra tirar.`
      case 'resized': {
        const spec = specOf({ kind: n.piece.kind, size: n.size })
        return `${The(n.piece)} agora é uma máquina ${SIZES_PT[n.size].name}: ${spec.slots} vagas, ${money(spec.cost)} por mês.`
      }
      case 'size-limit':
        return n.max ? `${The(n.piece)} já é do maior tamanho que existe.` : `${The(n.piece)} já é do menor tamanho.`
      case 'no-size':
        return 'Só servidor, banco e réplica têm tamanho de máquina.'
      case 'bad-link':
        return 'Este link não leva a nenhuma prancha. O jogo abriu normalmente.'
      case 'path-swapped':
        // O que mudou vem primeiro: a linha de voz corta o fim da frase quando não cabe.
        return n.count > 1
          ? `Os servidores agora ${n.direct ? 'chamam o serviço de fora direto' : 'passam pelo disjuntor'}: os fios ${n.direct ? 'do disjuntor' : 'diretos'} saíram. Um servidor usa um caminho só.`
          : `${The(n.piece)} agora ${n.direct ? 'chama o serviço de fora direto' : 'passa pelo disjuntor'}: o fio ${n.direct ? 'do disjuntor' : 'direto'} saiu. Um servidor usa um caminho só.`
    }
  },

  levels,
  cases,
  advanced,

  bench: {
    region: 'Ensaio de carga',
    run: 'Rodar ensaio',
    pause: 'Pausar',
    resume: 'Continuar',
    again: 'Ver de novo',
    spaceKey: 'Espaço',
    playback: 'Reprodução do ensaio',
    prevEvent: 'Evento anterior',
    prevEventHint: 'Evento anterior (seta pra esquerda)',
    nextEvent: 'Próximo evento',
    nextEventHint: 'Próximo evento (seta pra direita)',
    speed: 'Velocidade',
    skip: 'Pular pro laudo',
    back: 'Voltar ao desenho',
    crash: 'queda',
    fault: 'defeito',
    slow: 'lentidão',
    bot: 'robô',
    repeat: 'tentativa repetida',
    old: 'cópia vencida',
    legend: 'Legenda dos pedidos',
    request: 'pedido indo',
    reply: 'resposta',
    error: 'erro',
  },

  voice: {
    passed: 'Aprovado. O projeto cumpriu tudo que precisava.',
    failed: REJECTED,
    failedCost: (cost, max) => `Reprovado. O site aguentou, mas o projeto custa ${cost} e o orçamento é de ${max}.`,
    failedTime: 'Reprovado. As anotações em vermelho mostram onde os pedidos ficaram esperando.',
    failedOld: 'Reprovado. Saiu cópia vencida demais: a anotação em vermelho mostra de onde.',
    started: 'O ensaio começou.',
    watched: (piece, passed) => `Com problema ${inThe(piece)}, o projeto ${passed ? '' : 'não '}aguentou.`,
    untouched: 'Monte o sistema e teste se ele aguenta a carga.',
    passedKeepGoing: 'Aprovado. Dá pra continuar mexendo pra gastar menos.',
    ready: 'Quando o desenho estiver pronto, rode o ensaio.',
  },

  board: {
    region: 'Folha de desenho',
    tools: 'Edição do desenho',
    undo: 'Desfazer',
    undoHint: 'Desfazer (Ctrl+Z)',
    redo: 'Refazer',
    redoHint: 'Refazer (Ctrl+Shift+Z)',
    reset: 'Recomeçar',
    resetHint: 'Voltar ao desenho original desta prancha',
    names: 'Nomes',
    namesHint: 'Mostrar as peças com o nome que cada serviço tem na AWS, no Google Cloud ou na Azure. Só o nome muda.',
    namesPlain: 'Padrão',
    namesTitle: 'Nomes das peças',
    serverExample: plain.server.label,
    alias(kind) {
      const chosen = provider.get()
      if (!chosen || !aliasOf(kind, 'pt')) return null
      const at = { aws: 'na AWS', gcp: 'no Google Cloud', azure: 'na Azure' }[chosen]
      return `É ${GENDER[kind]} ${plain[kind].name} do jogo, com o nome que tem ${at}.`
    },
    drawingOnly: 'Só desenho',
    drawingOnlyHint: 'Esconder os nomes embaixo das peças. Eles aparecem ao passar o mouse ou escolher a peça.',
    wire: (from, to) => `Ligação de ${from} pra ${to}`,
    cut: (from, to) => `Desligar ${from} de ${to}`,
    linkRest: (count, kind) => {
      const [one, many] = kind === 'worker' ? ['worker', 'workers'] : ['servidor', 'servidores']
      return count === 1 ? `Ligar o outro ${one} também` : `Ligar os outros ${count} ${many} também`
    },
    cutSimilar: (others) => (others === 1 ? 'Tirar este fio e o outro igual' : `Tirar este fio e os outros ${others} iguais`),
    linkHint: 'Toque na bolinha ou arraste um fio até outra peça.',
    choose: (name, count) => `${name} · ${count} ${count === 1 ? 'opção' : 'opções'}`,
    several: (key) => `Segure ${key} pra marcar várias`,
    markedSeveral: (count, key) => `${count} ${count === 1 ? 'marcada' : 'marcadas'}: solte ${key} pra ligar`,
    noTarget: (name) => `${name} · Sem opções de ligação`,
    cancelLink: 'Cancelar',
    keyboard: 'L para ligar, setas para escolher, Enter para confirmar e Esc para cancelar.',
    candidate: (name) => `Ligar com ${name}`,
    empty: ['Escolha uma peça ou arraste pra folha.', 'Toque na bolinha e depois na outra peça, ou arraste um fio.'],
  },

  notes: {
    brief: 'Pedido e dicas',
    report: 'Ver laudo',
    detail: (name) => `Detalhes de ${name}`,
    region: 'Notas da prancha',
    sheet: (number, total, tier) => `Prancha ${number} de ${total}, nível ${TIERS_PT[tier].name.toLowerCase()}`,
    needs: 'O projeto precisa',
    met: 'cumprido',
    unmet: 'não cumprido',
    stampWord: (passed) => (passed ? 'APROVADO' : 'REPROVADO'),
    revision: (n) => `revisão ${n}`,
    stamp: (passed, n) => `${passed ? 'Projeto aprovado' : 'Projeto reprovado'} na revisão ${n}.`,
    stage: (number, total) => `Entrevista, etapa ${number} de ${total}`,
    advanced: (number, total) => `Modo avançado, prancha ${number} de ${total}`,
  },

  brief: {
    estimates: 'As contas',
    estimatesOpen: 'Fazer as contas',
    estimatesReview: 'Rever as contas',
    estimatesOptional: 'Treino opcional, sem nota',
    estimatesProgress: (n, total) => `${n} de ${total} conferidas`,
    estimatesLead: 'Use os dados para estimar o tamanho do sistema. É treino, sem nota.',
    estimatesGiven: 'Dados',
    estimateHow: 'Como faço essa conta?',
    estimateMargin: 'Vale de metade até o dobro do valor de referência.',
    estimateInvalid: 'Digite um número.',
    check: 'Conferir',
    estimateDone: 'Voltar à prancheta',
    estimateOk: (answer) => `Dentro da margem · ≈ ${answer}`,
    estimateOff: (answer) => `Fora da margem · ≈ ${answer}`,
    scenario: 'No ensaio',
    hints: 'Dicas',
    askHint: 'Pedir uma dica',
    askAnother: 'Pedir outra dica',
    revisions: 'Revisões',
    approved: 'aprovado',
    rejected: 'reprovado',
    best: 'melhor',
    bestRow: 'Melhor',
    onSheet: 'na folha',
    points: (points) => `nota ${points}`,
    seeRevision: (n) => (n === null ? 'Abrir na folha o desenho da melhor aprovação' : `Abrir na folha o desenho da revisão ${n}`),
  },

  detail: {
    close: 'Fechar os detalhes da peça',
    stock: (cost, left) =>
      `${cost} por mês cada. ${left > 0 ? `${count(left, 'disponível', 'disponíveis')} nesta prancha.` : 'Não há mais nesta prancha.'}`,
    made: 'Pedidos feitos',
    received: 'Recebeu',
    refused: 'Recusou',
    lost: 'Perdeu fora do ar',
    answered: 'Respondeu sem buscar adiante',
    resent: 'Mandados de novo',
    again: 'Eram tentativas repetidas',
    same: 'Pediam o que outro já buscava',
    old: 'Entregou de cópia vencida',
    longestLine: 'Maior fila de espera',
    fixed: 'Já fazia parte do projeto: dá pra mover e religar, não pra tirar.',
    remove: 'Remover peça',
    size: 'Tamanho da máquina',
    sizeSlots: (slots) => `${slots} vagas`,
    sizeNote: 'Máquina maior atende mais ao mesmo tempo, sem mexer no desenho. Mas o preço sobe mais rápido que as vagas.',
    sizes: (entries) => `Tamanhos: ${format.list(entries)}.`,
  },

  diary: {
    title: 'Diário do ensaio',
    watch: (piece) => `Falha ${inThe(piece)}`,
    seek: 'Ir para este instante',
  },

  report: {
    title: 'O que aconteceu',
    allServed: (total) => `Nenhum pedido se perdeu: os ${total} foram atendidos.`,
    overBudget: (cost, max) => `Mas o projeto custa ${cost} por mês, e o orçamento é de ${max}. Falta achar o que dá pra tirar ou diminuir sem deixar de atender.`,
    lost: (lost, total) => `${count(lost, 'pedido se perdeu', 'pedidos se perderam')} de ${total}.`,
    unfinished: 'Todos os pedidos foram aceitos, mas nem tudo ficou pronto.',
    slow: (loss) =>
      ({
        none: 'Mas parte das respostas demorou mais do que a prancha pede.',
        tolerated: 'Isso a prancha tolera. O que ela não aceita é a demora das respostas.',
        failed: 'E parte das respostas demorou mais do que a prancha pede.',
      })[loss],
    old: (loss) =>
      ({
        none: 'Mas saiu mais cópia vencida do que a prancha aceita.',
        tolerated: 'Isso a prancha tolera. O que ela não aceita é tanta cópia vencida.',
        failed: 'E saiu mais cópia vencida do que a prancha aceita.',
      })[loss],
    tolerated: 'Está dentro do que a prancha tolera: o projeto passou.',
    toleratedCase: 'Está dentro do que a prancha tolera: neste ensaio o projeto aguentou.',
    sameWay: 'A saída é a mesma de cima.',
    cases: (fault) => (fault ? 'O defeito vai pra um servidor de cada vez, e vale o pior caso.' : 'O ensaio derruba um servidor de cada vez, e vale o pior caso.'),
    pick: 'Escolha um pra assistir.',
    caseResult: (passed) => (passed ? 'aguentou' : 'não aguentou'),
    worst: 'pior',
    watch: 'Assistir a este ensaio',
    openSheet: (number) => `Abrir a prancha ${number}`,
    nextStage: (number) => `Seguir pra etapa ${number}`,
    caseDone: 'Entrevista concluída. Esse desenho responde as perguntas que costumam vir com esse caso.',
    bestScore: (points, n) => (n === null ? `Sua melhor nota nesta prancha é ${points}.` : `Sua melhor nota nesta prancha é ${points}, na revisão ${n}.`),
    isBestScore: 'É a sua melhor nota nesta prancha.',
    bestResult: (medal, cost, n) => {
      const won = { gold: 'medalha de ouro', silver: 'medalha de prata', bronze: 'medalha de bronze' }
      return `Seu melhor resultado nesta prancha: ${medal ? `${won[medal]}, ` : ''}custando ${cost}${n === null ? '' : `, na revisão ${n}`}.`
    },
    seeBest: 'Ver esse desenho',
    promoted: (from, to) => `Nível ${TIERS_PT[from].name.toLowerCase()} concluído. Você subiu pro nível ${TIERS_PT[to].name.toLowerCase()}.`,
    end: 'Era a última prancha. O projeto da PãoJá está entregue.',
  },

  review: {
    title: (n) => (n === null ? 'Desenho da sua melhor aprovação' : `Desenho da revisão ${n}`),
    back: 'Voltar pro meu desenho',
    keep: 'Continuar a partir deste',
  },

  parts: {
    title: 'Peças',
    none: 'Nenhuma peça nova nesta prancha. Dá pra trocar o tamanho das que já estão na folha.',
    left: (left, total) => `${left} de ${total}`,
    describe: (piece, left, total, cost) => `${piece}: ${left} de ${total} disponíveis, ${cost} cada. Acrescentar à folha.`,
  },

  piece: {
    down: 'fora do ar',
    faulty: 'com defeito',
    slow: 'lento',
    breaker: { closed: 'fechado', open: 'aberto', testing: 'meio aberto' },
    cut: (n) => `cortou ${n}`,
    load: (busy, slots, waiting) => `${busy} de ${slots} vagas ocupadas, ${waiting} esperando`,
    primary: 'principal',
    empty: 'vazio',
    hits: (percent) => `acerta ${percent}%`,
    held: (n) => `${n} esperando`,
    queued: (n) => `${n} na fila`,
    customers: 'clientes',
    outside: 'de fora',
    describe: (piece, down, size) => `${piece}${size > 1 ? `, máquina ${SIZES_PT[size].name}` : ''}${down ? ', fora do ar' : ''}`,
  },

  block: {
    region: 'Carimbo da prancha',
    project: 'Projeto',
    projectName: 'PãoJá, entrega de pão',
    sheet: 'Prancha',
    of: (a, b) => `${a} de ${b}`,
    approved: 'Aprovadas',
    nav: 'Pranchas',
    previous: 'Prancha anterior',
    next: 'Próxima prancha',
    nextLocked: 'Aprove esta prancha pra abrir a próxima',
    all: 'Pranchas',
    allHint: 'Ver todas as pranchas do projeto',
    language: 'Idioma',
    github: 'Código do jogo no GitHub',
    linkedin: 'Gustavo Aragão no LinkedIn',
    install: 'Instalar',
    installHint: 'Instalar o jogo como app: abre direto da tela inicial e joga sem internet.',
    installIos: {
      title: 'Pra instalar no iPhone ou iPad:',
      steps: ['No Safari, toque em Compartilhar (o quadrado com a seta pra cima).', 'Escolha "Adicionar à Tela de Início".', 'Toque em "Adicionar".'],
    },
    interview: 'Entrevista',
    stage: 'Etapa',
  },

  machines: {
    family: { general: 'Geral', compute: 'Computação', memory: 'Memória' },
    spec: (vcpu, gb) => `${count(vcpu, 'núcleo', 'núcleos')} e ${gb} GB de memória`,
    short: (vcpu, gb) => `${vcpu} · ${gb} GB`,
    pick: 'Máquina',
    pickKey: 'núcleos · memória',
    pickNote: 'Mais núcleos processam mais pacotes ao mesmo tempo. Mais memória segura mais pacotes dentro da máquina.',
    from: (cost) => `desde ${cost}`,
    stock: (cost, left) =>
      `A partir de ${cost} por mês, conforme a máquina. ${left > 0 ? `${count(left, 'disponível', 'disponíveis')} nesta prancha.` : 'Não há mais nesta prancha.'}`,
    facts(kind, m, packets) {
      const cores = count(m.vcpu, 'núcleo', 'núcleos')
      const mbps = (speed: number) => `${format.number(speed * m.vcpu)} MB por segundo`
      const memory = `Tem ${m.gb} GB de memória.`
      switch (kind) {
        case 'server':
          return [
            `Trata ${mbps(SPEED.handle)}: ${SPEED.handle} por núcleo, com ${cores}.`,
            `${memory} Cada pedido ocupa a dele enquanto está aqui dentro, inclusive esperando o banco.`,
          ]
        case 'db':
          return [`Lê ${mbps(SPEED.read)} e grava ${format.number(SPEED.write * m.vcpu)}: ${SPEED.read} e ${SPEED.write} por núcleo, com ${cores}.`, memory]
        case 'replica':
          return [
            `Lê ${mbps(SPEED.read)}: ${SPEED.read} por núcleo, com ${cores}. Não grava: só assume as gravações se o banco principal cair.`,
            'Divide as leituras com o banco na proporção dos núcleos de cada um.',
            memory,
          ]
        case 'worker':
          return [
            `Processa ${mbps(SPEED.job)} de tarefas: ${SPEED.job} por núcleo, com ${cores}.`,
            `${memory} Cada tarefa ocupa a dela até o resultado ser gravado no banco.`,
          ]
        case 'cache':
          return packets.read
            ? [`Guarda até ${format.number(Math.floor(memoryOf(m) / packets.read.mb))} respostas: ${m.gb} GB de memória, ${format.number(packets.read.mb)} MB por resposta.`]
            : [memory]
        default:
          return []
      }
    },
    load: (busy, cores, memory) => `${busy} de ${count(cores, 'núcleo ocupado', 'núcleos ocupados')}, memória em ${memory}%`,
    peakMemory: 'Pico de memória',
    memoryOf: (used, total) => `${format.number(used / 1000)} GB de ${format.number(total / 1000)} GB`,
    mb: (value) => `${format.number(value)} MB`,
    sheet: {
      open: 'Ficha técnica',
      title: 'Ficha técnica',
      lead: 'No modo avançado dá pra fazer a conta antes de testar. São duas contas, uma de núcleos e uma de memória.',
      rules: [
        'Núcleos: cada núcleo atende um pacote por vez. Some os MB por segundo que chegam e divida pela velocidade de um núcleo: o resultado é quantos núcleos a peça precisa.',
        'Memória: todo pacote dentro da máquina ocupa memória, esteja sendo processado, esperando um núcleo ou esperando o banco responder. Sem memória livre, a máquina recusa.',
        'Esperar o banco não gasta núcleo, só memória. Por isso banco lento enche a memória do servidor.',
        'A conta dá o mínimo. No pico, quem está no limite acumula espera: deixe folga.',
      ],
      catalog: 'Máquinas',
      columns: { machine: 'Máquina', cores: 'Núcleos', memory: 'Memória', cost: 'Por mês' },
      managed: 'Banco e réplica custam o dobro na mesma máquina. CDN, balanceador e fila têm preço fixo. Nas contas, 1 GB são 1.000 MB.',
      speeds: 'Quanto um núcleo dá conta',
      speed: {
        handle: 'Servidor, tratando um pedido',
        read: 'Banco ou réplica, numa leitura',
        write: 'Banco, numa escrita',
        job: 'Worker (ou servidor sem fila), numa tarefa pesada',
        lookup: 'Cache, numa consulta',
      },
      perSecond: (mb) => `${format.number(mb)} MB/s`,
      close: 'Fechar',
    },
    packets: {
      title: 'Os pacotes',
      columns: { kind: 'Pedido', size: 'Tamanho', memory: 'Memória', scan: 'Banco lê' },
      note: 'O tamanho é o que gasta núcleo. A memória é o que o pacote ocupa enquanto está dentro de uma máquina.',
      scan: 'Pra montar a resposta, o banco lê mais do que ela pesa. É essa leitura que gasta o núcleo dele.',
    },
    locked: 'Esta máquina já está comprada: não dá pra trocar.',
  },

  balance: {
    pick: 'Como distribui os pedidos',
    names: { round: 'Rodízio', weighted: 'Rodízio ponderado', least: 'Menos conexões' },
    short: { round: 'rodízio', weighted: 'ponderado', least: 'menos conexões' },
    does: {
      round: 'Um pedido pra cada servidor, em ordem, do tamanho que for.',
      weighted: 'Cada servidor recebe em proporção aos núcleos da máquina dele.',
      least: 'Cada pedido vai pro servidor com menos pedidos em andamento.',
    },
    note: 'Trocar não custa nada. Todo balanceador novo começa em rodízio.',
    sheet: 'O balanceador',
  },

  retry: {
    pick: 'Quando o aplicativo fica sem resposta',
    names: { now: 'Tenta na hora', never: 'Não tenta de novo', wait: 'Espera cada vez mais' },
    short: { now: 'tenta na hora', never: 'não insiste', wait: 'espera e tenta' },
    does: {
      now: 'Ficou sem resposta, ou deu erro: manda de novo no mesmo instante.',
      never: 'Mostra o erro na tela, e a pessoa fica sem resposta.',
      wait: 'Faz uma pausa antes de mandar de novo. Cada pausa é o dobro da anterior.',
    },
    note: 'Trocar não custa nada. O aplicativo começa tentando na hora.',
    sheet: 'O aplicativo dos usuários',
    facts: ({ retry }) =>
      retry
        ? [
            `O aplicativo espera ${seconds(retry.answer * 1000)} pela resposta`,
            `São até ${retry.tries} tentativas ao todo`,
            `A primeira pausa, se tiver, é de ${seconds(retry.pause * 1000)}`,
            `A pessoa desiste depois de ${seconds(retry.patience * 1000)}`,
          ]
        : [],
  },

  refill: {
    pick: 'Quando a cópia vence',
    names: REFILL_NAMES,
    short: { all: 'todos buscam', one: 'um busca', stale: 'usa a antiga' },
    does: {
      all: 'Quem chega e não acha cópia em dia vai ao banco, mesmo que outro já tenha ido.',
      one: 'Só o primeiro vai ao banco. Os outros esperam a cópia nova chegar.',
      stale: 'Só o primeiro vai ao banco. Enquanto isso, os outros recebem a cópia vencida.',
    },
    note: 'Trocar não custa nada. Todo cache novo começa com todos buscando.',
    sheet: 'O cache',
    facts: ({ expires }) => (expires ? [`Cada cópia vale por ${seconds(expires * 1000)}`] : []),
  },

  score: {
    name: 'Nota',
    value: (points) => `${format.number(points)} ${points === 1 ? 'ponto' : 'pontos'}`,
    time: 'Tempo',
    cost: 'Custo',
    part: (value, limit, points, weight) => `${value} de ${limit}: ${format.number(points)} pontos, com peso de ${format.number(weight * 100)}%`,
    brief: (time, cost, timeLimit, costLimit) =>
      `Aqui o projeto aprovado ganha uma nota: o tempo de resposta pesa ${format.number(time * 100)}% e o custo, ${format.number(cost * 100)}%. Cada parte vale de 0 a 100 pontos, contados a partir do limite (${timeLimit} e ${costLimit}): no limite vale 0, na metade dele vale 50.`,
  },

  rank: {
    title: 'Classificação',
    place: (position, total) => `${position}º de ${total}`,
    standing: (place) => `Você está em ${place}.`,
    medalNote: {
      gold: 'Entre os 10% de melhor nota.',
      silver: 'Entre os 35% de melhor nota.',
      bronze: 'Aprovada. Suba a nota pra passar à frente.',
    },
    dropped: (was) => `Você tinha a ${was.toLowerCase()}: alguém mandou uma solução melhor.`,
    reference: (points) => `A solução de referência do jogo faz ${points}. Ela não entra na disputa.`,
    referenceName: 'Referência do jogo',
    empty: 'Ninguém mandou uma solução ainda. A primeira nota pode ser a sua.',
    signIn: 'Entre e rode o ensaio pra sua nota entrar na classificação.',
    notYet: 'Aprove esta prancha pra sua nota entrar na classificação.',
    you: 'você',
    hidden: 'Aqui os desenhos ficam guardados: só as notas aparecem.',
    columns: { place: 'Posição', who: 'Quem', points: 'Nota', time: 'Tempo', cost: 'Custo' },
  },

  profile: {
    title: 'Suas soluções',
    open: 'Ver suas soluções',
    lead: 'A melhor solução que você mandou em cada prancha, e onde ela está hoje.',
    advanced: 'Modo avançado',
    sheets: 'Pranchas',
    cases: 'Entrevistas',
    empty: 'Você ainda não mandou nenhuma solução. Aprove uma prancha e ela aparece aqui.',
    stale: 'A prancha mudou depois. Rode o ensaio de novo pra ela voltar a valer.',
    go: 'Abrir a prancha',
    loading: 'Carregando suas soluções…',
    failed: 'Não deu pra carregar suas soluções agora.',
  },

  medals: {
    name: { gold: 'Medalha de ouro', silver: 'Medalha de prata', bronze: 'Medalha de bronze' },
    goal: (success, cost) => (success ? `${success} dos pedidos atendidos, custando até ${cost}` : `custar até ${cost}`),
    note: (medal, goal) =>
      medal === 'gold'
        ? `O ouro pede ${goal}: é o melhor que encontramos pra esta prancha.`
        : medal === 'silver'
          ? `O ouro pede ${goal}. Falta pouco.`
          : `O ouro pede ${goal}. Dá pra chegar perto?`,
  },

  share: {
    button: 'Compartilhar',
    hint: 'Compartilhar o jogo',
    title: 'Compartilhar',
    copy: 'Copiar link',
    copied: 'Copiado!',
    linkedinNote: 'O LinkedIn abre com o post escrito: é só publicar. Se vier vazio, cole: a frase vai copiada.',
    pasteOnLinkedin: 'Se o post vier vazio, cole: a frase já está copiada.',
    game: 'Drawn to Scale: um jogo de projeto de sistemas no navegador. Você monta a arquitetura com peças e vê os pedidos passando por ela.',
    result: ({ sheet, medal, success, cost, points }) => {
      const won = { gold: 'a medalha de ouro', silver: 'a medalha de prata', bronze: 'a medalha de bronze' }
      if (points) return `Fiz ${points} pontos na prancha "${sheet}" do Drawn to Scale, um jogo de projeto de sistemas. Dá pra fazer melhor?`
      const how = `${success} dos pedidos atendidos, custando ${cost} por mês`
      return medal
        ? `Ganhei ${won[medal]} na prancha "${sheet}" do Drawn to Scale, um jogo de projeto de sistemas: ${how}. Dá pra fazer melhor?`
        : `Aprovei a prancha "${sheet}" do Drawn to Scale, um jogo de projeto de sistemas: ${how}. Dá pra fazer melhor?`
    },
    card: {
      served: (rate) => `${rate} dos pedidos atendidos`,
      perMonth: (money) => `${money} por mês`,
      title: (sheet) => `${sheet}: aprovado no Drawn to Scale`,
      description: 'Um jogo de projeto de sistemas no navegador: monte a arquitetura com peças e veja se ela aguenta. Dá pra fazer melhor?',
    },
  },

  support: {
    title: 'Apoie o projeto',
    lead: 'Curtiu? O jogo é aberto e de graça. Se quiser mandar um agrado pra quem fez, fique à vontade: um cafezinho, uns R$ 5, já faz o dia.',
    pix: 'Pix:',
    copy: 'Copiar chave',
    copied: 'Copiada',
    scan: 'Aponte a câmera do celular ou abra o app do banco e leia o QR code. No celular, copie o código e cole na área Pix do app.',
    copyCode: 'Copiar código Pix',
    codeCopied: 'Código copiado',
    card: 'Prefere cartão? A página de pagamento abre em outra aba.',
    link: 'Apoiar pelo cartão',
    cardHere: 'Prefere cartão? Dá pra pagar aqui mesmo, sem sair do jogo.',
  },

  donate: {
    title: 'Apoiar pelo cartão',
    lead: 'Escolha o valor. O pagamento é feito pelo Stripe: o jogo não vê nem guarda os dados do cartão.',
    currency: 'Moeda',
    currencies: { brl: 'Real', usd: 'Dólar' },
    amounts: 'Valor',
    other: 'Outro valor',
    range: (min, max) => `De ${min} a ${max}, sem centavos.`,
    next: (amount) => `Continuar com ${amount}`,
    paying: (amount) => `Apoio de ${amount}`,
    change: 'Trocar o valor',
    opening: 'Abrindo o pagamento…',
    doneTitle: 'Muito obrigado!',
    done: 'O pagamento foi aprovado. Seu apoio fez o dia de quem fez o jogo.',
    checking: 'Conferindo o pagamento…',
    unpaid: 'O pagamento não aparece como concluído. Se quiser, tente de novo.',
    retry: 'Tentar de novo',
    close: 'Fechar',
    elsewhere: 'Abrir a página de pagamento em outra aba',
    errors: {
      off: 'O apoio pelo cartão está desligado no momento.',
      'too-many': 'Muitas tentativas em pouco tempo. Espere um minuto e tente de novo.',
      blocked: 'O formulário do Stripe não carregou. Um bloqueador de anúncios pode estar barrando: libere este site e tente de novo.',
      failed: 'Não deu pra abrir o pagamento agora. Tente de novo em instantes.',
    },
  },

  guide: {
    intro: 'Nas duas primeiras pranchas, você põe o site da PãoJá no ar e aprende a atender o triplo de visitas.',
    how: 'Como jogar',
    start: 'Começar tutorial',
    skip: 'Pular tutorial',
    replay: 'Rever tutorial',
    practice: 'Treine em uma cópia sem alterar seu projeto.',
    leave: 'Voltar ao projeto',
    finish: 'Concluir tutorial',
    part: (n) => `Tutorial · Prancha ${n}/2`,
    removeInPanel: 'Experimente “Remover peça” no fim da ficha. No próximo passo, vamos trazer o servidor de volta.',
    text: {
      server: 'Escolha o Servidor na bancada. Ele vai receber os pedidos dos usuários.',
      move: 'Arraste o Servidor A pelo meio da peça para mudar sua posição. As setas do teclado também funcionam.',
      remove: 'Arraste o Servidor A até a lixeira que aparece na prancheta. No teclado, selecione a peça e use Delete.',
      undoPart: 'Use a seta Desfazer no alto da folha para recuperar o servidor.',
      database: 'Acrescente o Banco pela bancada. É lá que o servidor vai buscar o cardápio.',
      clientWire: 'Toque na bolinha de Usuários e depois no Servidor A. No teclado, use L na peça, setas e Enter.',
      choose: 'Escolha uma peça com contorno verde para completar o fio. Toque no fundo da folha ou use Esc para cancelar.',
      noTarget: 'Nenhuma peça livre aceita esse fio. Cancele e tente outra ligação.',
      selectWire: 'Agora selecione o fio para ver como soltar uma ligação.',
      cut: 'Use o × no meio do fio para soltar a ligação. As peças ficam na folha.',
      undoWire: 'Use Desfazer para restaurar o fio. Essa seta também desfaz mudanças de posição e tamanho.',
      dbWire: 'Agora arraste da bolinha do Servidor A até o Banco. Os dois toques também funcionam.',
      run: 'O caminho está pronto. Use “Rodar ensaio” para testar o site.',
      watch: 'Acompanhe as bolinhas. Cheias, são pedidos. Vazias, são respostas. No fim, confira o laudo.',
      report: 'O laudo mostra onde os pedidos se perderam. Volte ao desenho para corrigir o caminho.',
      next: 'Site no ar! Na próxima prancha, o movimento triplica. Será que o servidor aguenta?',
      testLoad: 'Rode o ensaio com a máquina pequena. Observe o Servidor A quando chegar o pico.',
      peak: 'Observe as vagas do Servidor A. Quando a fila também enche, os novos pedidos são recusados.',
      budget: 'O site atendeu a meta, mas passou do orçamento. Volte ao desenho e compare os preços das máquinas.',
      smallDb: 'O Banco já dá conta no tamanho P. Selecione o Banco e volte para P para sobrar verba pro servidor.',
      bottleneck: 'O Servidor A recusou pedidos no pico. Volte ao desenho e procure a marca vermelha na peça.',
      inspect: 'Selecione o Servidor A na folha para comparar os tamanhos de máquina.',
      resize: 'Escolha M em “Tamanho da máquina”. São 6 vagas em vez de 3, dentro do orçamento.',
      retry: 'Rode o ensaio de novo e compare os pedidos atendidos com a meta da prancha.',
      tryDesign: 'Você mudou o projeto. Rode o ensaio para conferir a capacidade e o custo.',
      adjust: 'Confira o laudo e o orçamento. Ajuste as ligações ou o tamanho das máquinas e teste de novo.',
      done: 'Projeto aprovado! Você já sabe montar, testar e corrigir um sistema. As próximas pranchas ficam por sua conta.',
    },
    close: 'Feche a ficha no × do canto para continuar na folha.',
  },

  invite: {
    locked: 'Você ainda não desbloqueou esta prancha, mas o link vale como convite.',
    about: 'Dá pra jogar só ela agora. As outras continuam abrindo na ordem.',
    play: 'Jogar esta agora',
    start: 'Começar do início',
    resume: 'Continuar de onde parei',
  },

  welcome: {
    hello: 'Olá! Seja bem-vindo(a) ao',
    lead: 'Um jogo de projeto de sistemas. Cada prancha traz o pedido de um cliente: você monta a arquitetura com peças, roda um ensaio de carga e descobre onde ela quebra.',
    steps: [
      'Leia o pedido do cliente e os requisitos do projeto.',
      'Escolha as peças na lista ou arraste pra folha. Toque na bolinha e depois na outra peça, ou arraste um fio.',
      'Rode o ensaio. Os pedidos percorrem o desenho, e o revisor marca a lápis vermelho onde eles se perderam ou demoraram.',
    ],
    path: 'São onze pranchas em quatro níveis, do tutorial ao sênior, mais casos clássicos de entrevista. Travou? Peça uma dica.',
    saved: 'Seu progresso fica salvo neste navegador.',
    signIn: 'Entrar com o GitHub é opcional: serve pra ver como os outros resolveram e guardar o progresso na sua conta.',
    source: 'O jogo é de graça e tem código aberto.',
    brands: 'AWS, Google Cloud e Azure são marcas de suas donas: o jogo não é ligado a nenhuma delas.',
    github: 'Ver no GitHub',
    start: 'Começar',
    again: 'O que é o Drawn to Scale?',
  },

  intro: { skip: 'Clique ou aperte qualquer tecla pra pular', skipTouch: 'Toque pra pular' },

  online: {
    title: 'Soluções',
    open: 'Ver as soluções',
    signInLead: 'Entre pra ver como os outros resolveram cada prancha e guardar seu progresso na sua conta. Sem entrar, o jogo é o mesmo.',
    github: 'Entrar com GitHub',
    sending: 'Mandando sua solução pra galeria…',
    saved: 'Sua solução entrou na galeria.',
    kept: 'A galeria já tem uma solução sua igual ou mais barata.',
    failed: 'Não deu pra mandar pra galeria agora. A aprovação continua valendo aqui.',
    tooMany: 'Muitos envios em pouco tempo. Espere um minuto e rode de novo.',
    costs: 'Quanto custou',
    costsLead: (players, common) => `${count(players, 'pessoa resolveu', 'pessoas resolveram')} esta prancha. O custo mais comum é ${common}.`,
    share: (percent) => `Sua solução está entre as ${percent}% mais baratas.`,
    costsEmpty: 'Ninguém resolveu esta prancha ainda. A primeira solução pode ser a sua.',
    you: 'você',
    gallery: 'Como resolveram',
    galleryOut: 'Entre e resolva esta prancha pra ver como os outros fizeram.',
    galleryLocked: 'Resolva esta prancha pra ver como os outros fizeram.',
    galleryEmpty: 'Por enquanto, só tem a sua solução.',
    people: (n) => count(n, 'pessoa', 'pessoas'),
    yours: 'a sua',
    signedAs: (name) => `Entrou como ${name}`,
    synced: 'Seu progresso fica salvo na sua conta e continua em qualquer aparelho.',
    signOut: 'Sair',
    loading: 'Carregando as soluções…',
    loadFailed: "Não deu pra carregar as soluções agora.",
    retry: 'Tentar de novo',
    drafter: 'Desenhista',
    why: 'Entre pra salvar o progresso e ver como os outros resolveram.',
  },

  index: {
    close: 'Fechar',
    tracks: 'Trilhas',
    project: 'PãoJá',
    interviews: 'Entrevistas',
    advanced: 'Modo avançado',
    advancedTab: 'Avançado',
    advancedAbout: 'Monte o sistema com máquinas do catálogo. A nota combina custo e tempo de resposta.',
    advancedLocked: (total, left) => {
      const rule = `Aprove as ${total} pranchas do PãoJá para liberar o avançado.`
      return left === total ? rule : `${rule} ${left === 1 ? 'Falta uma' : `Faltam ${left}`}.`
    },
    challenges: (n) => `${n} ${n === 1 ? 'desafio' : 'desafios'}`,
    progress: (n, total, stages) => `${n} de ${total} ${stages ? 'etapas ' : ''}aprovadas`,
    current: 'Atual',
    locked: 'Trancada. Ver como liberar',
    lockedUntil: (title) => `Aprove “${title}” primeiro.`,
    approved: 'Aprovada',
    pending: 'Em aberto',
    search: 'Buscar',
    scope: 'Busca nas três trilhas',
    placeholder: 'Nome ou assunto',
    cancel: 'Cancelar',
    examples: 'Experimente uma busca',
    results: (n) => `${n} ${n === 1 ? 'resultado' : 'resultados'}`,
    noResults: 'Nenhuma prancha encontrada. Tente outro nome ou assunto.',
    filters: { all: 'Todas', started: 'Em andamento', new: 'Pra começar', complete: 'Concluídas' },
    filter: 'Filtrar por progresso',
    previous: 'Página anterior',
    next: 'Próxima página',
    more: 'Mais opções',
    unlock: 'Destravar todas as pranchas',
    relock: 'Voltar a seguir a ordem',
  },
}
