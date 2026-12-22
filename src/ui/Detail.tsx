import type { ReactNode } from 'react'
import { addedCount } from '../engine/design.ts'
import { DEFAULT_MACHINE, SIZES, SPECS, canResize, choiceIn, costAt, machineCost, machineOf, memoryOf, sizeOf, specOf, usesMachine } from '../engine/pieces.ts'
import type { PieceSpec } from '../engine/pieces.ts'
import type { Level, PieceKind, PieceNode } from '../engine/types.ts'
import { useT } from '../i18n/index.ts'
import { PIECE_STATES } from '../i18n/shared.ts'
import type { ChoiceTexts, PieceStateId } from '../i18n/types.ts'
import { designOf, game, levelOf, removeSelected, resize, shownRun } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { Icon } from './Symbol.tsx'
import { Model } from './art.tsx'
import { ChoicePicker, MachinePicker } from './Machines.tsx'

/**
 * Uma chave elétrica, pra cada estado do disjuntor: fechada, a alavanca encosta nos dois
 * contatos e deixa passar; aberta, levanta e corta; meio aberta, fica a meio caminho, com
 * o pedido de teste passando por baixo.
 */
function Switch({ state }: { state: PieceStateId }) {
  const [x, y] = state === 'closed' ? [27, 13] : state === 'open' ? [23.5, 2.5] : [26, 7.5]
  return (
    <svg className={`switch switch--${state}`} viewBox="0 0 36 18" width="36" height="18" aria-hidden="true">
      <path d="M1 13h5.5M29.5 13H35" />
      <path className="switch__lever" d={`M9 13L${x} ${y}`} />
      <circle cx="9" cy="13" r="2.4" />
      <circle cx="27" cy="13" r="2.4" />
      {state === 'half' && <circle className="switch__probe" cx="18" cy="13" r="1.7" />}
    </svg>
  )
}

/**
 * O que a peça faz e o que vale saber dela, com os números do tamanho em que ela está.
 * No modo avançado, a peça que roda numa máquina mostra os números da máquina (`node`), e a que
 * tem uma escolha a fazer diz também o que a prancha fixa (quanto o aplicativo espera, quanto
 * vale uma cópia). Nos usuários isso toma o lugar do que se diz deles nas outras pranchas.
 * `children` entra entre o que a peça faz e os números.
 */
function About({ kind, spec, level, node, children }: { kind: PieceKind; spec: PieceSpec; level: Level; node: Pick<PieceNode, 'machine'>; children?: ReactNode }) {
  const t = useT()
  const info = t.pieces[kind]
  const choice = choiceIn(level, kind)
  const texts: ChoiceTexts = t
  const fixed = (choice && texts[choice].facts?.(level)) ?? []
  const usual = level.packets && usesMachine(kind) ? t.machines.facts(kind, machineOf(node), level.packets) : info.facts(spec)
  const facts = kind === 'client' && fixed.length ? fixed : [...usual, ...fixed]
  return (
    <>
      <p>{info.does}</p>
      {children}
      {facts.length > 0 && (
        <ul className="detail__facts">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
      {info.states && (
        <ul className="detail__states">
          {PIECE_STATES.map((id) => (
            <li key={id}>
              <Switch state={id} />
              <span>
                <strong>{info.states![id].name}:</strong> {info.states![id].does}
              </span>
            </li>
          ))}
        </ul>
      )}
      {info.statesNote && <p className="detail__meta">{info.statesNote}</p>}
    </>
  )
}

/**
 * O tamanho da máquina: as três opções lado a lado, com as vagas e o preço de cada uma,
 * pra comparar antes de escolher. No ensaio só mostra o tamanho, sem deixar trocar.
 */
function SizePicker({ node, editing }: { node: PieceNode; editing: boolean }) {
  const t = useT()
  const current = sizeOf(node)
  const title = `size-${node.id}`
  return (
    <div className="detail__size">
      <h3 id={title}>{t.detail.size}</h3>
      <div className="sizes" role="radiogroup" aria-labelledby={title}>
        {SIZES.map((size) => {
          const spec = specOf({ kind: node.kind, size })
          return (
            <button
              key={size}
              type="button"
              role="radio"
              className="pressable"
              aria-checked={size === current}
              disabled={!editing}
              onClick={() => resize(node.id, size)}
            >
              <span className="sizes__letter">{t.sizes[size].letter}</span>
              <span className="sizes__slots">{t.detail.sizeSlots(spec.slots)}</span>
              <span className="sizes__cost num">{t.format.money(spec.cost)}</span>
            </button>
          )
        })}
      </div>
      <p className="detail__meta">{t.detail.sizeNote}</p>
    </div>
  )
}

/** A descrição de um tipo de peça, enquanto o cursor está sobre ela na lista. */
export function KindDetail({ kind }: { kind: PieceKind }) {
  const level = useStore(game, levelOf)
  const design = useStore(game, designOf)
  const left = (level.inventory[kind] ?? 0) - addedCount(design, kind)
  // Modo avançado: o preço e os números dependem da máquina; aqui vão os da menor.
  const onMachine = level.packets !== undefined && usesMachine(kind)
  const t = useT()
  return (
    <section className="detail">
      <h2 className="detail__title">
        <Model kind={kind} size={52} />
        {t.pieces[kind].name}
      </h2>
      {t.board.alias(kind) && <p className="detail__meta detail__alias">{t.board.alias(kind)}</p>}
      <About kind={kind} spec={SPECS[kind]} level={level} node={{}} />
      <p className="detail__meta">
        {onMachine
          ? t.machines.stock(t.format.money(machineCost(kind, DEFAULT_MACHINE)), left)
          : t.detail.stock(t.format.money(SPECS[kind].cost), left)}
      </p>
      {level.resize && canResize(kind) && (
        <p className="detail__meta">{t.detail.sizes(SIZES.map((size) => `${t.sizes[size].letter} ${t.format.money(costAt(kind, size))}`))}</p>
      )}
    </section>
  )
}

/** Configuração e números da peça. Os fios são editados na folha. */
export function PieceDetail({ id }: { id: string }) {
  const design = useStore(game, designOf)
  const editing = useStore(game, (s) => s.mode === 'edit')
  const result = useStore(game, (s) => (s.mode === 'play' && s.revealed ? shownRun(s) : null))
  const level = useStore(game, levelOf)
  const t = useT()
  const index = design.nodes.findIndex((n) => n.id === id)
  const node = design.nodes[index]
  if (!node) return null

  const stats = result ? result.stats[index] : null
  const onMachine = level.packets !== undefined && usesMachine(node.kind)
  const choice = choiceIn(level, node.kind)
  const picker = choice && <ChoicePicker node={node} what={choice} editing={editing} />
  // Nos usuários e no cache, a escolha é a decisão da prancha: vem antes dos números, pra não ficar
  // escondida embaixo deles numa tela baixa.
  const decides = choice === 'retry' || choice === 'refill'
  const looked = stats ? stats.hits + stats.misses : 0

  return (
    <section className="detail">
      <h2 className="detail__title">
        <Model kind={node.kind} size={52} />
        {t.pieceName(node)}
      </h2>
      {t.board.alias(node.kind) && <p className="detail__meta detail__alias">{t.board.alias(node.kind)}</p>}
      <About kind={node.kind} spec={specOf(node, level.packets)} level={level} node={node}>
        {decides && picker}
      </About>
      {level.resize && canResize(node.kind) && <SizePicker node={node} editing={editing} />}
      {onMachine && <MachinePicker node={node} editing={editing} />}
      {!decides && picker}

      {stats && (
        <dl className="detail__stats">
          <div>
            <dt>{node.kind === 'client' ? t.detail.made : t.detail.received}</dt>
            <dd className="num">{stats.received}</dd>
          </div>
          {!!stats.again && (
            <div>
              <dt>{node.kind === 'client' ? t.detail.resent : t.detail.again}</dt>
              <dd className="num">{stats.again}</dd>
            </div>
          )}
          {!!stats.same && (
            <div>
              <dt>{t.detail.same}</dt>
              <dd className="num">{stats.same}</dd>
            </div>
          )}
          {stats.rejected > 0 && (
            <div className="is-bad">
              <dt>{t.detail.refused}</dt>
              <dd className="num">{stats.rejected}</dd>
            </div>
          )}
          {stats.lost > 0 && (
            <div className="is-bad">
              <dt>{t.detail.lost}</dt>
              <dd className="num">{stats.lost}</dd>
            </div>
          )}
          {looked > 0 && (
            <div>
              <dt>{t.detail.answered}</dt>
              <dd className="num">{Math.round((stats.hits / looked) * 100)}%</dd>
            </div>
          )}
          {!!stats.old && (
            <div>
              <dt>{t.detail.old}</dt>
              <dd className="num">{stats.old}</dd>
            </div>
          )}
          {stats.peakQueue > 0 && (
            <div>
              <dt>{t.detail.longestLine}</dt>
              <dd className="num">{stats.peakQueue}</dd>
            </div>
          )}
          {onMachine && stats.peakMem > 0 && (
            <div className={stats.peakMem >= memoryOf(machineOf(node)) * 0.95 ? 'is-bad' : undefined}>
              <dt>{t.machines.peakMemory}</dt>
              <dd className="num">{t.machines.memoryOf(stats.peakMem, memoryOf(machineOf(node)))}</dd>
            </div>
          )}
        </dl>
      )}

      {editing &&
        (node.fixed ? (
          <p className="detail__meta">{t.detail.fixed}</p>
        ) : (
          <div className="detail__footer">
            <button type="button" className="detail__remove pressable" onClick={removeSelected}>
              <Icon name="trash" size={17} />
              {t.detail.remove}
            </button>
          </div>
        ))}
    </section>
  )
}
