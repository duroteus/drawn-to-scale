import type { WireRefusal } from '../engine/design.ts'
import type { LossBeside, Unhelpful } from '../engine/evaluate.ts'
import type { ChoiceRules, Machine, PieceSpec, SPEED } from '../engine/pieces.ts'
import type { Cause, ChoiceId, Choices, Design, Level, PieceKind, PieceNode, ReqKind, Requirement, SimEvent, Size } from '../engine/types.ts'
import type { AdvancedId, CaseId, LevelId, Tier } from '../game/levels.ts'
import type { Medal } from '../game/medals.ts'
import type { Scope } from '../game/scope.ts'
import type { Locale } from './detect.ts'

/**
 * O contrato dos textos do jogo. Cada idioma (`pt.ts`, `en.ts`) entrega um objeto
 * deste formato, então o compilador acusa qualquer texto que falte numa tradução.
 *
 * Tem de tudo aqui: palavra solta, frase com número no meio e frase que depende de
 * gramática (gênero, plural, artigo). Por isso boa parte são funções: cada idioma
 * monta a frase do jeito dele em vez de preencher lacunas de um molde comum.
 */

/** O bastante de uma peça pra dizer o nome dela. */
export type PieceRef = Pick<PieceNode, 'kind' | 'tag'>

/** O que o jogador lê sobre um tipo de peça. Os números vêm de SPECS, nunca escritos à mão. */
export interface PieceText {
  /** Nome curto, que vai na peça desenhada: "Banco", e daí "Banco 2". */
  label: string
  /** Nome por extenso, na lista de peças: "Banco de dados". */
  name: string
  /** O que ela faz, em uma ou duas frases. */
  does: string
  /** O que vale saber antes de usar, com os números da peça no tamanho dela. */
  facts(spec: PieceSpec): string[]
  /** Peça que muda de estado no ensaio (o disjuntor): o que ela faz em cada um. */
  states?: Record<PieceStateId, PieceState>
  /** Uma frase que fecha a explicação dos estados. */
  statesNote?: string
}

/** Os estados do disjuntor. */
export type PieceStateId = 'closed' | 'open' | 'half'

/** Um estado de uma peça: o nome que aparece embaixo dela no ensaio e o que ela faz nele. */
export interface PieceState {
  name: string
  does: string
}

/**
 * Como se chama um tipo de pedido. Cada sistema tem o seu vocabulário (na padaria é
 * "compra", no encurtador é "link novo"), e em português o gênero muda o resto da frase:
 * "das consultas atendidas", "dos acessos atendidos".
 */
export interface RequestWords {
  one: string
  many: string
  female?: boolean
}

export type Vocab = Record<ReqKind, RequestWords>

/** O que uma frase do ensaio precisa saber da folha: o nome de cada fase e de cada tipo de pedido. */
export interface SheetWords {
  phases: string[]
  requests: Vocab
}

/** O peso de cada tipo de pedido numa prancha do modo avançado. */
export type Packets = NonNullable<Level['packets']>

/** O que uma prancha do modo avançado tem a mais: o nome dos pedidos no sistema daquele cliente. */
export interface AdvancedText {
  /** O que não estiver aqui fica com o nome da padaria. */
  requests: Partial<Vocab>
}

/** Os textos de uma entrevista que valem pra todas as etapas. */
export interface CaseText {
  title: string
  /** Uma linha sobre o caso, no índice. */
  about: string
  /** O nome dos pedidos nesse sistema. O que não estiver aqui fica com o nome da padaria. */
  requests: Partial<Vocab>
  /** Os números do enunciado que entram nas contas, e as conversões que ninguém precisa saber de cor. */
  given: [figure: string, description: string][]
  /**
   * As contas do começo da entrevista, pelo `id` de ESTIMATES. `how` é o caminho da conta,
   * sem o resultado, pra quem não sabe por onde começar; `explain` aparece depois de conferir.
   */
  estimates: Record<string, { question: string; unit: string; how: string; explain: string }>
}

export interface LevelText {
  title: string
  /** Uma linha: o que o cliente quer. */
  ask: string
  /** O briefing, em parágrafos curtos. */
  story: string[]
  /** O que o ensaio vai fazer, em uma frase. */
  scenario: string
  /** O rótulo de cada fase do roteiro, na mesma ordem de `level.phases`. */
  phases: string[]
  hints: string[]
  lesson: {
    title: string
    body: string
    /** Pra quem passou sem balanceador, só com máquina maior: o que a lição não disse. */
    vertical?: string
  }
}

/** Os passos do tutorial guiado. Ficam aqui, e não em state/, porque o build lê os textos sem carregar a tela. */
export type TutorialStep =
  | 'server' | 'move' | 'remove' | 'undoPart' | 'database' | 'clientWire' | 'choose' | 'noTarget' | 'selectWire'
  | 'cut' | 'undoWire' | 'dbWire' | 'run' | 'watch' | 'report' | 'next' | 'testLoad' | 'peak' | 'budget'
  | 'smallDb' | 'bottleneck' | 'inspect' | 'resize' | 'retry' | 'tryDesign' | 'adjust' | 'done'

/** Um aviso da linha de voz enquanto o jogador desenha. O estado guarda isto, não a frase pronta. */
export type Notice =
  | { type: 'wire-refused'; why: WireRefusal }
  /** O fio dos usuários saiu de uma peça e foi pra outra. */
  | { type: 'wire-moved'; from: PieceRef | null; to: PieceRef }
  /** Acabou o estoque desse tipo de peça na prancha. */
  | { type: 'none-left'; kind: PieceKind }
  /** Tentou tirar uma peça que já veio na prancha. */
  | { type: 'fixed'; piece: PieceRef }
  /** A máquina mudou de tamanho. */
  | { type: 'resized'; piece: PieceRef; size: Size }
  /** Já está no maior (`max`) ou no menor tamanho. */
  | { type: 'size-limit'; piece: PieceRef; max: boolean }
  /** Tentou mudar o tamanho de uma peça que não tem tamanho. */
  | { type: 'no-size'; kind: PieceKind }
  /** O link que trouxe o jogador é de uma prancha que não existe. */
  | { type: 'bad-link' }
  /**
   * O servidor passou a chamar o serviço de fora por outro caminho, e o fio antigo saiu.
   * `direct`: agora chama direto (saiu o fio do disjuntor). `count`: em quantos servidores.
   */
  | { type: 'path-swapped'; piece: PieceRef; count: number; direct: boolean }

/** O número que resume uma revisão: o requisito principal e quanto ele mediu. */
export interface Measure {
  type: Requirement['type']
  value: number
}

export interface Format {
  /** 540 → "R$ 540" */
  money(value: number): string
  /** 2500 → "2,5 s" */
  seconds(ms: number): string
  /** Instante do ensaio, sempre com uma casa: 18090 → "18,0 s" */
  clockTime(ms: number): string
  /** Taxa ao lado de um mínimo exigido. Arredonda pra baixo: 0.9696 → "96,9%" */
  rate(value: number): string
  /** Número solto, com até uma casa: 0.5 → "0,5" */
  number(value: number): string
  /** "a", "a e b", "a, b e c" */
  list(items: string[]): string
}

/** Modo avançado: os textos de uma escolha que não é de máquina (`CHOICES`), como o algoritmo do balanceador. */
export interface ChoiceText<T extends string> {
  /** O título do seletor, no painel da peça. */
  pick: string
  names: Record<T, string>
  /** O nome curto, que cabe embaixo da peça na folha. */
  short: Record<T, string>
  /** O que cada opção faz, em uma ou duas frases. */
  does: Record<T, string>
  note: string
  /** O título da seção na ficha técnica. */
  sheet: string
  /** O que a prancha fixa e não dá pra escolher: quanto o aplicativo espera, quanto vale uma cópia. */
  facts?(level: ChoiceRules): string[]
}

/** Uma escolha nova no motor sem texto aqui não compila. */
export type ChoiceTexts = { [K in ChoiceId]: ChoiceText<Choices[K]> }

export interface Messages extends ChoiceTexts {
  locale: Locale
  /** Código do idioma pro atributo `lang` da página. */
  tag: string
  /** Nome do idioma, escrito nele mesmo. */
  language: string
  meta: { title: string; description: string }
  format: Format

  pieces: Record<PieceKind, PieceText>
  /** "Servidor A": o nome de uma peça que está na folha. */
  pieceName(piece: PieceRef): string
  /** Os tipos de pedido que os usuários fazem, com os nomes da padaria. */
  requests: Vocab
  /** Os tamanhos de máquina: a letra que vai na peça e o adjetivo ("máquina média"). */
  sizes: Record<Size, { letter: string; name: string }>
  /** Os níveis do jogo: o nome e uma linha sobre o que ele ensina. */
  tiers: Record<Tier, { name: string; about: string }>

  requirement: {
    /** "97% dos pedidos atendidos" */
    label(req: Requirement, requests: Vocab): string
    /** Uma linha embaixo do requisito dizendo o que está sendo medido, quando só o rótulo não basta. */
    note(req: Requirement): string | null
    /** O valor medido, no mesmo formato do alvo. */
    value(type: Requirement['type'], value: number): string
    /** O resultado em poucas palavras, pra tabela de revisões. */
    summary(measure: Measure): string
  }

  /** Uma linha da narração do ensaio. */
  event(ev: SimEvent, design: Design, words: SheetWords): string
  /** Uma linha do laudo: o que aconteceu, onde, e quantas vezes. */
  cause(cause: Cause, design: Design, requests: Vocab): string
  /** A mesma causa, do jeito que o revisor rabisca no desenho. */
  mark(cause: Cause): string
  /**
   * O que a causa quer dizer: por que isso acontece, com os números do motor. É o texto da
   * dica que aparece ao passar o cursor num recado do desenho ou numa linha do laudo.
   */
  explain(cause: Cause, design: Design, scope: Scope): string
  /**
   * A segunda parte da dica: o que evitaria aquilo (`fix`). Quando a saída passa por uma
   * peça que a prancha não tem, `note` diz isso, e que ela aparece mais adiante no jogo.
   * Qualquer um dos dois pode vir vazio.
   */
  advise(cause: Cause, design: Design, scope: Scope): { fix: string; note: string }
  /**
   * O fim da linha de uma causa que se repetiu em outras peças iguais: quais, e com quantos
   * pedidos cada. O laudo mostra uma linha só, a da peça que perdeu mais.
   */
  same(others: { piece: PieceRef; count: number }[]): string
  /** Peças que passaram o ensaio inteiro sem receber nada: ou estão soltas, ou sobrando. */
  idle(nodes: PieceRef[]): string
  /** Uma peça que recebeu pedidos e mesmo assim não ajudou: o que ela (não) fez no ensaio. */
  unhelpful(item: Exclude<Unhelpful, { why: 'idle' }>, design: Design): string
  notice(notice: Notice): string

  levels: Record<LevelId, LevelText>
  cases: Record<CaseId, CaseText>
  advanced: Record<AdvancedId, AdvancedText>

  // ───────────── a interface, tela por tela ─────────────

  bench: {
    /** Nome da região, pra leitor de tela. */
    region: string
    run: string
    pause: string
    resume: string
    again: string
    /** O atalho do botão principal, como aparece na dica dele. */
    spaceKey: string
    playback: string
    prevEvent: string
    prevEventHint: string
    nextEvent: string
    nextEventHint: string
    speed: string
    skip: string
    back: string
    /** Marca na linha do tempo onde uma peça cai. */
    crash: string
    /** Marca na linha do tempo onde uma peça recebe a versão com defeito. */
    fault: string
    /** Marca na linha do tempo onde um serviço de fora fica lento. */
    slow: string
    /** Na legenda: o pedido que vem de um robô. */
    bot: string
    /** Na legenda: outra tentativa de um pedido que já tinha ido. */
    repeat: string
    /** Na legenda: a resposta que saiu de uma cópia vencida do cache. */
    old: string
    legend: string
    request: string
    reply: string
    error: string
  }

  voice: {
    /** O ensaio acabou de terminar. */
    passed: string
    failed: string
    /** Reprovou só pelo custo: nenhum pedido se perdeu. */
    failedCost(cost: string, max: string): string
    /** Reprovou pela demora, e não pelo que se perdeu. */
    failedTime: string
    /** Reprovou por entregar cópia vencida demais, e não pelo que se perdeu. */
    failedOld: string
    started: string
    /** Acabou de assistir a um dos ensaios da lista do laudo. */
    watched(piece: PieceRef, passed: boolean): string
    /** A folha ainda está como veio. */
    untouched: string
    /** Passou e o jogador voltou a desenhar. */
    passedKeepGoing: string
    ready: string
  }

  board: {
    region: string
    tools: string
    undo: string
    undoHint: string
    redo: string
    redoHint: string
    reset: string
    resetHint: string
    /** A chave que esconde os nomes embaixo das peças. */
    /** A máscara de nomes: o rótulo do seletor, a explicação e a opção sem máscara. */
    names: string
    namesHint: string
    namesPlain: string
    namesTitle: string
    serverExample: string
    /** Com a máscara ligada, na ficha da peça: de que peça do jogo é aquele nome. `null` se o nome não mudou. */
    alias(kind: PieceKind): string | null
    drawingOnly: string
    drawingOnlyHint: string
    wire(from: string, to: string): string
    cut(from: string, to: string): string
    /** O botão que faz, nas outras peças iguais, a ligação que acabou de ser feita. */
    linkRest(count: number, kind: PieceKind): string
    /** O botão que tira o fio escolhido e os outros iguais a ele (`others`: quantos são os outros). */
    cutSimilar(others: number): string
    linkHint: string
    choose: (name: string, count: number) => string
    /** A dica de que dá pra ligar em várias de uma vez, com o nome da tecla. */
    several: (key: string) => string
    /** Quantas peças já estão marcadas com a tecla apertada. */
    markedSeveral: (count: number, key: string) => string
    noTarget: (name: string) => string
    cancelLink: string
    keyboard: string
    candidate: (name: string) => string
    /** A instrução da folha vazia, em duas linhas. */
    empty: [string, string]
  }

  notes: {
    brief: string
    report: string
    detail(name: string): string
    region: string
    /** "Prancha 3 de 9, nível júnior" */
    sheet(number: number, total: number, tier: Tier): string
    /** "Entrevista, etapa 2 de 3" */
    stage(number: number, total: number): string
    /** "Modo avançado, prancha 1 de 3" */
    advanced(number: number, total: number): string
    needs: string
    met: string
    unmet: string
    /** A palavra do carimbo. Em caixa alta porque é assim que carimbo é. */
    stampWord(passed: boolean): string
    revision(n: number): string
    stamp(passed: boolean, n: number): string
  }

  brief: {
    /** As contas do começo da entrevista. */
    estimates: string
    estimatesOpen: string
    estimatesReview: string
    estimatesOptional: string
    estimatesProgress(n: number, total: number): string
    estimatesLead: string
    /** O título da lista de números do enunciado, em cima das contas. */
    estimatesGiven: string
    /** O que abre o caminho da conta, sem o resultado. */
    estimateHow: string
    estimateMargin: string
    estimateInvalid: string
    estimateDone: string
    check: string
    /** A conta ficou dentro da margem, ou longe dela. `answer` já vem formatado. */
    estimateOk(answer: string): string
    estimateOff(answer: string): string
    scenario: string
    hints: string
    askHint: string
    askAnother: string
    revisions: string
    approved: string
    rejected: string
    /** A marca da melhor aprovação na lista de revisões. */
    best: string
    /** O que fica no lugar do número quando não se sabe em que revisão saiu a melhor aprovação. */
    bestRow: string
    /** O desenho desta linha é o que está na folha. */
    onSheet: string
    seeRevision(n: number | null): string
    /** A nota de uma revisão, na lista. */
    points(points: string): string
  }

  detail: {
    /** O botão que fecha o painel da peça, no celular. */
    close: string
    /** "R$ 100 por mês cada. 2 disponíveis nesta prancha." */
    stock(cost: string, left: number): string
    made: string
    received: string
    refused: string
    lost: string
    answered: string
    /** Nos usuários: quantas vezes o aplicativo mandou um pedido de novo. */
    resent: string
    /** Nas outras peças: dos recebidos, quantos eram outra tentativa. */
    again: string
    /** No banco: dos recebidos, quantos buscavam o que outro já estava buscando. */
    same: string
    /** No cache: quantas respostas saíram de uma cópia vencida. */
    old: string
    longestLine: string
    fixed: string
    remove: string
    /** O título do seletor de tamanho. */
    size: string
    /** "6 vagas", embaixo da letra de cada tamanho. */
    sizeSlots(slots: number): string
    /** Uma linha embaixo do seletor: o que muda com uma máquina maior. */
    sizeNote: string
    /** Na descrição de um tipo de peça: "Tamanhos: P R$ 100, M R$ 220 e G R$ 500." */
    sizes(entries: string[]): string
  }

  diary: { title: string; watch(piece: PieceRef): string; seek: string }

  report: {
    title: string
    allServed(total: number): string
    /** Tudo foi atendido, mas o projeto custa mais que o orçamento. */
    overBudget(cost: string, max: string): string
    lost(lost: number, total: number): string
    unfinished: string
    /** Depois de contar o que se perdeu: as respostas também demoraram mais do que a prancha pede. */
    slow(loss: LossBeside): string
    /** A mesma coisa, quando saiu mais cópia vencida do cache do que a prancha aceita. */
    old(loss: LossBeside): string
    /** Depois das perdas, quando o projeto passou mesmo assim: elas cabem no que a prancha pede. */
    tolerated: string
    /** A mesma coisa, numa prancha com um ensaio pra cada servidor: fala só do ensaio na tela. */
    toleratedCase: string
    /** Duas causas da mesma peça na mesma dica, com o mesmo conselho: ele aparece só na primeira. */
    sameWay: string
    /** Em cima da lista de ensaios. `fault`: em vez de cair, a peça sobe com defeito. */
    cases(fault: boolean): string
    /** Depois de `cases`, quando dá pra abrir cada ensaio. */
    pick: string
    /** Pra quem ouve a tela: o resultado de uma linha da lista. */
    caseResult(passed: boolean): string
    /** A linha do ensaio que decide o carimbo e a nota. */
    worst: string
    watch: string
    openSheet(number: number): string
    /** Fechou a última prancha de um nível. */
    promoted(from: Tier, to: Tier): string
    /** Botão pra seguir pra próxima etapa da entrevista. */
    nextStage(number: number): string
    /** Fechou a última etapa da entrevista. */
    caseDone: string
    end: string
    /** A melhor nota da prancha e a revisão em que saiu (`null`: não se sabe qual). */
    bestScore(points: string, n: number | null): string
    isBestScore: string
    bestResult(medal: Medal | null, cost: string, n: number | null): string
    seeBest: string
  }

  /** A faixa na folha enquanto o jogador olha o desenho de uma revisão antiga. */
  review: {
    title(n: number | null): string
    back: string
    keep: string
  }

  parts: {
    title: string
    /** A bandeja vazia: a prancha não tem peça nova pra acrescentar. */
    none: string
    /** "2 de 3" */
    left(left: number, total: number): string
    describe(name: string, left: number, total: number, cost: string): string
  }

  piece: {
    down: string
    /** No ar, mas respondendo erro. */
    faulty: string
    /** No ar, mas demorando pra responder. */
    slow: string
    /** O estado do disjuntor durante o ensaio. */
    breaker: { closed: string; open: string; testing: string }
    /** No limitador: quantos pedidos já cortou. */
    cut(n: number): string
    load(busy: number, slots: number, waiting: number): string
    primary: string
    empty: string
    hits(percent: number): string
    /** No cache cuja cópia venceu: os pedidos parados até chegar a nova, que um deles foi buscar. */
    held(n: number): string
    queued(n: number): string
    /** O que aparece no lugar do custo na peça dos usuários. */
    customers: string
    /** Embaixo do serviço de fora, no lugar do preço: ele não é do jogador e não custa nada. */
    outside: string
    describe(name: string, down: boolean, size: Size): string
  }

  block: {
    region: string
    project: string
    projectName: string
    sheet: string
    /** "02 de 08" */
    of(a: string, b: string): string
    approved: string
    nav: string
    previous: string
    next: string
    nextLocked: string
    all: string
    allHint: string
    /** Nome da chave de idioma, pra leitor de tela. */
    language: string
    github: string
    linkedin: string
    /** O botão de instalar o jogo como app, e a explicação dele. */
    install: string
    installHint: string
    /** No iPhone e no iPad: o caminho pelo menu, passo a passo. */
    installIos: { title: string; steps: string[] }
    /** Os campos do carimbo quando a folha é de uma entrevista. */
    interview: string
    stage: string
  }

  /** As medalhas de cada folha aprovada: o nome e a frase do laudo (com o menor custo já formatado). */
  /** Modo avançado: o catálogo de máquinas, a ficha técnica e o peso dos pacotes. */
  machines: {
    family: Record<Machine['family'], string>
    /** "4 núcleos e 8 GB de memória" */
    spec(vcpu: number, gb: number): string
    /** A mesma coisa no botão do seletor, sem as palavras: "4 · 8 GB" */
    short(vcpu: number, gb: number): string
    /** O título do seletor de máquina. */
    pick: string
    /** O que os dois números de cada botão querem dizer. */
    pickKey: string
    pickNote: string
    /** O preço na lista de peças, de uma peça que depende da máquina: "desde R$ 50" */
    from(cost: string): string
    /** Na descrição de um tipo de peça: quanto custa e quantas há. */
    stock(cost: string, left: number): string
    /** Os números de uma peça na máquina em que ela está, em frases curtas. */
    facts(kind: PieceKind, machine: Machine, packets: Packets): string[]
    /** Pro leitor de tela, o estado de uma máquina durante o ensaio. */
    load(busy: number, cores: number, memory: number): string
    peakMemory: string
    /** "1,8 GB de 4 GB" */
    memoryOf(used: number, total: number): string
    /** Um tamanho em MB: "0,5 MB". */
    mb(value: number): string
    sheet: {
      /** O botão que abre a ficha, e o título dela. */
      open: string
      title: string
      lead: string
      /** As regras da conta, uma por linha. */
      rules: string[]
      catalog: string
      columns: { machine: string; cores: string; memory: string; cost: string }
      managed: string
      speeds: string
      speed: Record<keyof typeof SPEED, string>
      /** "10 MB/s" */
      perSecond(mb: number): string
      close: string
    }
    packets: {
      title: string
      columns: { kind: string; size: string; memory: string; scan: string }
      note: string
      /** Só onde o banco lê mais do que a resposta pesa: o que a coluna a mais quer dizer. */
      scan: string
    }
    /** Na peça que veio na prancha com a máquina comprada: por que não dá pra trocar. */
    locked: string
  }

  /** Modo avançado: a nota de uma solução aprovada, com as duas partes que a formam. */
  score: {
    name: string
    /** "40,7 pontos" */
    value(points: number): string
    time: string
    cost: string
    /** Uma parte da nota, por extenso: "1,5 s de 2 s: 23,6 pontos, com peso de 30%". */
    part(value: string, limit: string, points: number, weight: number): string
    /** No enunciado: quanto pesa cada parte e de onde cada uma conta. */
    brief(time: number, cost: number, timeLimit: string, costLimit: string): string
  }

  /** Modo avançado: a classificação por nota e a medalha que sai da posição. */
  rank: {
    title: string
    /** "2º de 14" */
    place(position: number, total: number): string
    /** "Você está em 2º de 14." */
    standing(place: string): string
    medalNote: Record<Medal, string>
    /** A medalha caiu desde a última vez: "Você tinha a medalha de ouro…". */
    dropped(was: string): string
    reference(points: string): string
    referenceName: string
    empty: string
    signIn: string
    notYet: string
    you: string
    hidden: string
    columns: { place: string; who: string; points: string; time: string; cost: string }
  }

  /** O perfil: as soluções guardadas na conta de quem entrou. */
  profile: {
    title: string
    open: string
    lead: string
    advanced: string
    sheets: string
    cases: string
    empty: string
    stale: string
    go: string
    loading: string
    failed: string
  }

  medals: {
    name: Record<Medal, string>
    /** O que o ouro pede, já formatado: "99% dos pedidos, custando até R$ 470" (sem a fração quando a folha só pede custo). */
    goal(success: string | null, cost: string): string
    /** A frase do laudo embaixo da medalha, com o que o ouro pede (`goal`). */
    note(medal: Medal, goal: string): string
  }

  /** O botão de compartilhar: no carimbo (o jogo) e no laudo (o resultado). */
  share: {
    button: string
    /** O nome do ícone no carimbo, ao passar o cursor. */
    hint: string
    /** O título do cartão com os jeitos de compartilhar. */
    title: string
    copy: string
    copied: string
    /** Embaixo dos botões: o LinkedIn não aceita o texto, então ele vai copiado. */
    linkedinNote: string
    /** Depois de abrir o LinkedIn: a frase já está copiada. */
    pasteOnLinkedin: string
    /** A frase pra divulgar o jogo (o link vai depois dela). */
    game: string
    /**
     * A frase de um resultado aprovado, com os números já formatados. `points` só no modo
     * avançado; `medal` só nas outras pranchas.
     */
    result(r: { sheet: string; medal: Medal | null; success: string; cost: string; points: string | null }): string
    /**
     * A imagem do resultado, que aparece no cartão do link (LinkedIn, WhatsApp). Os números
     * já vêm formatados.
     */
    card: {
      served(rate: string): string
      perMonth(money: string): string
      /** O título da página do link, que o cartão mostra embaixo da imagem. */
      title(sheet: string): string
      description: string
    }
  }


  /** O convite pra apoiar o projeto. */
  support: {
    title: string
    lead: string
    pix: string
    copy: string
    copied: string
    /** Com o "Pix copia e cola": o QR code e o botão de copiar o código. */
    scan: string
    copyCode: string
    codeCopied: string
    /** O outro jeito, pelo cartão: o que acontece ao clicar e o rótulo do botão. */
    card: string
    link: string
    /** O mesmo convite quando o pagamento abre dentro do jogo, sem outra aba. */
    cardHere: string
  }

  /** O diálogo do apoio pelo cartão: escolher o valor, pagar e o agradecimento. */
  donate: {
    title: string
    lead: string
    /** A chave de moeda. */
    currency: string
    currencies: Record<'brl' | 'usd', string>
    /** O grupo de valores sugeridos. */
    amounts: string
    other: string
    /** "De R$ 2 a R$ 1.000." */
    range(min: string, max: string): string
    next(amount: string): string
    /** O título da etapa de pagamento: "Apoio de R$ 10". */
    paying(amount: string): string
    change: string
    opening: string
    doneTitle: string
    done: string
    checking: string
    unpaid: string
    retry: string
    close: string
    /** O link pra página de pagamento de fora, quando o formulário não abre. */
    elsewhere: string
    errors: Record<'off' | 'too-many' | 'blocked' | 'failed', string>
  }

  guide: {
    intro: string
    how: string
    start: string
    skip: string
    replay: string
    practice: string
    leave: string
    finish: string
    part: (n: number) => string
    text: Record<TutorialStep, string>
    removeInPanel: string
    close: string
  }

  /** As boas-vindas do primeiro acesso: o que é o jogo e como se joga. */
  /** O convite de quem abre o link de uma prancha que ainda está trancada. */
  invite: {
    locked: string
    /** O que cada botão faz com o progresso. */
    about: string
    play: string
    start: string
    resume: string
  }

  welcome: {
    /** A saudação, logo antes do nome do jogo. */
    hello: string
    lead: string
    /** Os passos de uma prancha, em ordem. */
    steps: string[]
    path: string
    saved: string
    /** Só com o placar ligado: o login é opcional. */
    signIn: string
    source: string
    /** As marcas dos provedores de nuvem não são do jogo. */
    brands: string
    github: string
    start: string
    /** O link no índice de pranchas que abre as boas-vindas de novo. */
    again: string
  }

  /** A abertura: como pular, com mouse e teclado ou no toque. */
  intro: { skip: string; skipTouch: string }

  /** As soluções e a conta. Só aparecem quando o build tem o login do GitHub. */
  online: {
    /** O título do modal de soluções, e o botão que abre. */
    title: string
    open: string
    /** Convite pra entrar, pra quem joga como visitante. */
    signInLead: string
    github: string
    /** O que aconteceu com a solução que acabou de passar. */
    sending: string
    saved: string
    kept: string
    failed: string
    tooMany: string
    /** A distribuição de custos da prancha. */
    costs: string
    costsLead(players: number, common: string): string
    share(percent: number): string
    costsEmpty: string
    you: string
    /** A galeria de desenhos. */
    gallery: string
    galleryOut: string
    galleryLocked: string
    galleryEmpty: string
    people(n: number): string
    yours: string
    signedAs(name: string): string
    synced: string
    signOut: string
    /** Enquanto as soluções da prancha não chegam. */
    loading: string
    /** Quando o servidor não respondeu. */
    loadFailed: string
    retry: string
    /** O campo do carimbo com quem está jogando, e o porquê de entrar. */
    drafter: string
    why: string
  }

  index: {
    close: string
    tracks: string
    project: string
    interviews: string
    advanced: string
    advancedTab: string
    advancedAbout: string
    advancedLocked(total: number, left: number): string
    challenges(total: number): string
    progress(passed: number, total: number, stages?: boolean): string
    current: string
    locked: string
    lockedUntil(title: string): string
    approved: string
    pending: string
    search: string
    scope: string
    placeholder: string
    cancel: string
    examples: string
    results(count: number): string
    noResults: string
    filters: { all: string; started: string; new: string; complete: string }
    filter: string
    previous: string
    next: string
    more: string
    unlock: string
    relock: string
  }
}
