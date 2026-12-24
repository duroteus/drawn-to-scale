import { useEffect, useMemo, useRef } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { overBudgetOnly, tooOld, tooSlow } from '../engine/evaluate.ts'
import { rateAt } from '../engine/simulate.ts'
import type { Level, ReqKind, Verdict } from '../engine/types.ts'
import { useT, wordsOf } from '../i18n/index.ts'
import { clock, clockView, onTick, seek, skipToEnd, stepEvent, togglePlay } from '../state/clock.ts'
import { SPEEDS, backToDrawing, designOf, game, levelOf, resultIsCurrent, runSheet, setSpeed, shownRun } from '../state/game.ts'
import { tutorial } from '../state/tutorial.ts'
import { useStore } from '../state/store.ts'
import { Parts } from './Parts.tsx'
import { BotGlyph, Icon, OldGlyph, RepeatGlyph, RequestGlyph } from './Symbol.tsx'

const ORDER: ReqKind[] = ['read', 'write', 'static', 'job']
const CHART_H = 40

/** O tráfego da prancha ao longo do tempo, empilhado por tipo de pedido. */
function loadAreas(level: Level): { kinds: ReqKind[]; areas: { kind: ReqKind; d: string }[] } {
  const streams = Object.values(level.traffic).flat()
  const kinds = ORDER.filter((k) => streams.some((s) => s.kind === k))
  const step = 0.25
  const times: number[] = []
  for (let t = 0; t <= level.duration + 1e-9; t += step) times.push(t)
  const totals = times.map(() => 0)
  const layers = kinds.map((kind) => {
    const mine = streams.filter((s) => s.kind === kind)
    const base = [...totals]
    times.forEach((t, i) => {
      for (const s of mine) totals[i] += rateAt(s.rate, t)
    })
    return { kind, base, top: [...totals] }
  })
  const peak = Math.max(1, ...totals)
  const y = (v: number) => (CHART_H - (v / peak) * (CHART_H - 3)).toFixed(2)
  const areas = layers.map(({ kind, base, top }) => {
    const up = times.map((t, i) => `${t.toFixed(2)} ${y(top[i])}`).join('L')
    const down = times.map((t, i) => `${t.toFixed(2)} ${y(base[i])}`).reverse().join('L')
    return { kind, d: `M${up}L${down}Z` }
  })
  return { kinds, areas }
}

function Timeline() {
  const level = useStore(game, levelOf)
  const playing = useStore(game, (s) => s.mode === 'play')
  const result = useStore(game, (s) => (s.mode === 'play' ? shownRun(s) : null))
  const needle = useRef<HTMLDivElement>(null)
  const { areas } = useMemo(() => loadAreas(level), [level])
  const t = useT()
  const phases = t.levels[level.id].phases

  // Em segundos. No ensaio, a régua vai até onde a reprodução de fato termina. Antes dele, até o
  // fim do roteiro: a última fase pode ser só de espera, depois que o movimento acaba.
  const script = Math.max(level.duration, ...level.phases.map((ph) => ph.to))
  const span = playing && result ? clock.end / 1000 : script + 1.5
  const at = (s: number) => `${(s / span) * 100}%`

  useEffect(() => {
    if (!playing) return
    const place = (ms: number) => {
      if (needle.current) needle.current.style.left = `${(ms / clock.end) * 100}%`
    }
    place(clock.t)
    return onTick(place)
  }, [playing, result])

  function scrub(e: PointerEvent<HTMLDivElement>) {
    if (!playing || e.button !== 0) return
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const go = (clientX: number) => {
      const rect = el.getBoundingClientRect()
      seek(((clientX - rect.left) / rect.width) * clock.end)
    }
    go(e.clientX)
    el.onpointermove = (ev) => go(ev.clientX)
    el.onpointerup = el.onpointercancel = () => {
      el.onpointermove = el.onpointerup = el.onpointercancel = null
    }
  }

  // A última marca só entra se o rótulo couber antes da borda.
  const ticks: number[] = []
  for (let s = 0; s <= span - 1; s += 5) ticks.push(s)

  return (
    <div className={`timeline${playing ? ' is-live' : ''}`}>
      <div className="timeline__track" onPointerDown={scrub}>
        <svg className="timeline__load" viewBox={`0 0 ${span} ${CHART_H}`} preserveAspectRatio="none" aria-hidden="true">
          {areas.map((a) => (
            <path key={a.kind} className={`load load--${a.kind}`} d={a.d} />
          ))}
        </svg>
        {level.events.map((ev, i) => (
          <span key={i} className="timeline__crash" style={{ left: at(ev.at) }}>
            <span>{ev.type === 'fault' ? t.bench.fault : ev.type === 'slow' ? t.bench.slow : t.bench.crash}</span>
          </span>
        ))}
        {result &&
          result.events
            .filter((ev) => ev.code !== 'phase' && ev.t <= clock.end)
            .map((ev, i) => (
              <i key={i} className={`timeline__event timeline__event--${ev.tone}`} style={{ left: at(ev.t / 1000) }} />
            ))}
        {playing && <div className="timeline__needle" ref={needle} />}
      </div>
      <div className="timeline__phases" aria-hidden="true">
        {level.phases.map((ph, i) =>
          // A fase de espera vai até o fim do roteiro, e a reprodução pode acabar antes: o rótulo para na borda.
          ph.from < span ? (
            <span key={ph.from} className={`phase phase--${ph.tone}`} style={{ left: at(ph.from), width: at(Math.min(ph.to, span) - ph.from) }}>
              {phases[i]}
            </span>
          ) : null,
        )}
      </div>
      <div className="timeline__ruler num" style={{ '--second': `${100 / span}%` } as CSSProperties} aria-hidden="true">
        {ticks.map((s) => (
          <span key={s} style={{ left: at(s) }}>
            {s === 0 ? '0' : `${s} s`}
          </span>
        ))}
      </div>
    </div>
  )
}

/** O botão principal da bancada. Fica sempre no mesmo lugar: roda o ensaio, depois pausa e continua. */
function MainButton() {
  const running = useStore(game, (s) => s.mode === 'play')
  const playing = useStore(clockView, (v) => v.playing)
  const atEnd = useStore(clockView, (v) => v.done && !v.playing)
  const t = useT()

  const label = !running ? t.bench.run : playing ? t.bench.pause : atEnd ? t.bench.again : t.bench.resume
  return (
    <button type="button" className="btn btn--main btn--run pressable" onClick={running ? togglePlay : runSheet} title={running ? t.bench.spaceKey : undefined}>
      {/* A chave faz o rótulo novo entrar com um movimento curto, sem o botão sair do lugar. */}
      <span className="swap" key={label}>
        <Icon name={running && playing ? 'pause' : 'play'} size={16} />
        {label}
      </span>
    </button>
  )
}

function Transport() {
  const done = useStore(clockView, (v) => v.done)
  const speed = useStore(clockView, (v) => v.speed)
  const time = useRef<HTMLSpanElement>(null)
  const t = useT()

  useEffect(() => {
    const show = (ms: number) => {
      if (time.current) time.current.textContent = t.format.clockTime(ms)
    }
    show(clock.t)
    return onTick(show)
  }, [t])

  return (
    <div className="transport" role="group" aria-label={t.bench.playback}>
      {/* Dois grupos: andar pelo ensaio, e sair dele. Sem largura pros dois, cada um ocupa uma linha inteira. */}
      <div className="transport__nav">
        <button type="button" className="tool pressable" onClick={() => stepEvent(-1)} title={t.bench.prevEventHint}>
          <Icon name="prev" />
          <span className="sr-only">{t.bench.prevEvent}</span>
        </button>
        <button type="button" className="tool pressable" onClick={() => stepEvent(1)} title={t.bench.nextEventHint}>
          <Icon name="next" />
          <span className="sr-only">{t.bench.nextEvent}</span>
        </button>
        <span className="transport__time num" ref={time} aria-hidden="true" />
        <div className="speed" role="radiogroup" aria-label={t.bench.speed}>
          {SPEEDS.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={speed === s} onClick={() => setSpeed(s)}>
              {t.format.number(s)}×
            </button>
          ))}
        </div>
      </div>
      <div className="transport__actions">
        {!done && (
          <button type="button" className="btn btn--quiet pressable" onClick={skipToEnd}>
            <Icon name="end" size={15} />
            {t.bench.skip}
          </button>
        )}
        <button type="button" className="btn btn--quiet pressable" onClick={backToDrawing}>
          {t.bench.back}
        </button>
      </div>
    </div>
  )
}

/** A linha de voz: durante o ensaio narra o que acontece; fora dele, orienta e explica erros de ligação. */
function Voice() {
  const guiding = useStore(tutorial, (v) => v !== null)
  const playing = useStore(game, (s) => s.mode === 'play')
  const note = useStore(game, (s) => s.note)
  const result = useStore(game, (s) => s.result)
  const run = useStore(game, shownRun)
  const watching = useStore(game, (s) => (s.watching === null ? null : (s.result?.cases?.all[s.watching] ?? null)))
  const tested = useStore(game, (s) => s.resultDesign)
  const current = useStore(game, resultIsCurrent)
  const revealed = useStore(game, (s) => s.revealed)
  const untouched = useStore(game, (s) => designOf(s).nodes.length === 1)
  const noWires = useStore(game, (s) => designOf(s).wires.length === 0)
  const event = useStore(clockView, (v) => v.event)
  const atEnd = useStore(clockView, (v) => v.done && !v.playing)
  const level = useStore(game, levelOf)
  const t = useT()

  /** Reprovado: onde olhar. Se foi só o custo, a demora ou a cópia vencida, não é pedido perdido que se procura. */
  const failedVoice = (verdict: Verdict): string => {
    const over = overBudgetOnly(verdict)
    if (over) return t.voice.failedCost(t.format.money(over.cost), t.format.money(over.max))
    const slow = tooSlow(verdict)
    if (slow) return slow === 'failed' ? t.voice.failed : t.voice.failedTime
    const old = tooOld(verdict)
    return old && old !== 'failed' ? t.voice.failedOld : t.voice.failed
  }

  let text: string
  let tone = 'info'
  if (playing && watching && tested && atEnd) {
    // Assistindo a um dos ensaios da lista: fala só dele, sem repetir o carimbo.
    text = t.voice.watched(tested.nodes[watching.node], watching.verdict.passed)
    tone = watching.verdict.passed ? 'good' : 'bad'
  } else if (playing && result && revealed && atEnd) {
    // Parado no fim: em vez do último evento, o desfecho.
    text = result.verdict.passed ? t.voice.passed : failedVoice(result.verdict)
    tone = result.verdict.passed ? 'good' : 'bad'
  } else if (playing && run && tested) {
    const ev = run.events[event]
    text = ev ? t.event(ev, tested, wordsOf(t, level)) : t.voice.started
    tone = ev?.tone ?? 'info'
  } else if (note) {
    text = t.notice(note.notice)
    tone = note.tone
  } else if (guiding && !current) {
    return null
  } else if (untouched) {
    text = t.voice.untouched
  } else if (current && result) {
    text = result.verdict.passed ? t.voice.passedKeepGoing : failedVoice(result.verdict)
    tone = result.verdict.passed ? 'good' : 'bad'
  } else if (level.kind === 'project' && level.tier === 'tutorial' && noWires) {
    text = t.board.empty[1]
  } else {
    text = t.voice.ready
  }

  return (
    <p className={`voice voice--${tone}`} aria-live="polite">
      {/* Frase nova entra de baixo, como uma legenda trocando. */}
      <span className="voice__line" key={text}>
        {text}
      </span>
    </p>
  )
}

function Legend() {
  const level = useStore(game, levelOf)
  const t = useT()
  const kinds = ORDER.filter((k) => Object.values(level.traffic).some((streams) => streams.some((s) => s.kind === k)))
  const bots = Object.values(level.traffic).some((streams) => streams.some((s) => s.bot))
  return (
    <div className="legend" role="group" aria-label={t.bench.legend}>
      <ul>
        {kinds.map((kind) => (
          <li key={kind}>
            <RequestGlyph kind={kind} />
            {wordsOf(t, level).requests[kind].one}
          </li>
        ))}
        {bots && (
          <li>
            <BotGlyph />
            {t.bench.bot}
          </li>
        )}
      </ul>
      <ul className="legend__key">
        <li>
          <RequestGlyph kind="read" />
          {t.bench.request}
        </li>
        <li>
          <RequestGlyph kind="read" hollow />
          {t.bench.reply}
        </li>
        {level.retry && (
          <li>
            <RepeatGlyph />
            {t.bench.repeat}
          </li>
        )}
        {level.expires !== undefined && (
          <li>
            <OldGlyph />
            {t.bench.old}
          </li>
        )}
        <li>
          <span className="legend__err" aria-hidden="true">
            <Icon name="cross" size={13} />
          </span>
          {t.bench.error}
        </li>
      </ul>
    </div>
  )
}

/**
 * A bancada de ensaio. Em cima, as peças (desenhando) ou os controles da reprodução
 * (ensaiando). No meio, o botão principal e o roteiro do tráfego. Embaixo, a linha de voz.
 */
export function Bench() {
  const playing = useStore(game, (s) => s.mode === 'play')
  const t = useT()
  return (
    <section className="bench" aria-label={t.bench.region}>
      <div className="bench__top">{playing ? <Transport /> : <Parts />}</div>
      <div className="bench__main">
        <MainButton />
      </div>
      <Timeline />
      {/* A linha de voz e a legenda dividem a faixa de baixo; sem largura, a legenda desce inteira. */}
      <div className="bench__foot">
        <Voice />
        <Legend />
      </div>
    </section>
  )
}
