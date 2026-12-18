import { addedCount, resolveWire } from '../../../src/engine/design.ts'
import { SIZES, SPECS, canResize, costAt, sizeOf, specOf } from '../../../src/engine/pieces.ts'
import type { PieceSpec } from '../../../src/engine/pieces.ts'
import type { PieceKind, PieceNode } from '../../../src/engine/types.ts'
import { useT } from '../../../src/i18n/index.ts'
import { connect, designOf, disconnect, game, levelOf, removeSelected, resize } from '../../../src/state/game.ts'
import { useStore } from '../../../src/state/store.ts'
import { Model } from './art.tsx'

/** O que a peça faz e o que vale saber dela, com os números do tamanho em que ela está. */
function About({ kind, spec }: { kind: PieceKind; spec: PieceSpec }) {
  const info = useT().pieces[kind]
  const facts = info.facts(spec)
  return (
    <>
      <p>{info.does}</p>
      {facts.length > 0 && (
        <ul className="detail__facts">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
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
  const t = useT()
  return (
    <section className="detail">
      <h2 className="detail__title">
        <Model kind={kind} size={52} />
        {t.pieces[kind].name}
      </h2>
      <About kind={kind} spec={SPECS[kind]} />
      <p className="detail__meta">
        {t.detail.stock(t.format.money(SPECS[kind].cost), left)}
      </p>
      {level.resize && canResize(kind) && (
        <p className="detail__meta">{t.detail.sizes(SIZES.map((size) => `${t.sizes[size].letter} ${t.format.money(costAt(kind, size))}`))}</p>
      )}
    </section>
  )
}

/** A peça selecionada: o que ela faz, com quem está ligada e com quem pode se ligar. */
export function PieceDetail({ id }: { id: string }) {
  const design = useStore(game, designOf)
  const editing = useStore(game, (s) => s.mode === 'edit')
  const result = useStore(game, (s) => (s.mode === 'play' && s.revealed ? s.result : null))
  const resizable = useStore(game, (s) => levelOf(s).resize === true)
  const t = useT()
  const index = design.nodes.findIndex((n) => n.id === id)
  const node = design.nodes[index]
  if (!node) return null

  const name = (other: string) => {
    const piece = design.nodes.find((n) => n.id === other)
    return piece ? t.pieceName(piece) : other
  }
  const wires = design.wires.filter((w) => w.from === id || w.to === id)
  const linked = new Set(wires.map((w) => (w.from === id ? w.to : w.from)))
  const options = editing
    ? design.nodes.filter((n) => n.id !== id && !linked.has(n.id) && resolveWire(design, id, n.id).ok)
    : []
  const stats = result ? result.stats[index] : null
  const looked = stats ? stats.hits + stats.misses : 0

  return (
    <section className="detail">
      <h2 className="detail__title">
        <Model kind={node.kind} size={52} />
        {t.pieceName(node)}
      </h2>
      <About kind={node.kind} spec={specOf(node)} />
      {resizable && canResize(node.kind) && <SizePicker node={node} editing={editing} />}

      {stats && (
        <dl className="detail__stats">
          <div>
            <dt>{node.kind === 'client' ? t.detail.made : t.detail.received}</dt>
            <dd className="num">{stats.received}</dd>
          </div>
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
          {stats.peakQueue > 0 && (
            <div>
              <dt>{t.detail.longestLine}</dt>
              <dd className="num">{stats.peakQueue}</dd>
            </div>
          )}
        </dl>
      )}

      {(wires.length > 0 || options.length > 0) && (
        <div className="detail__wires">
          <h3>{t.detail.wires}</h3>
          <ul>
            {wires.map((w) => (
              <li key={w.id}>
                <span>{w.from === id ? t.detail.sendsTo(name(w.to)) : t.detail.receivesFrom(name(w.from))}</span>
                {editing && (
                  <button type="button" className="link" onClick={() => disconnect(w.id)}>
                    {t.detail.disconnect}
                  </button>
                )}
              </li>
            ))}
            {options.map((n) => (
              <li key={n.id}>
                <button type="button" className="link" onClick={() => connect(id, n.id)}>
                  {t.detail.connectTo(t.pieceName(n))}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {editing &&
        (node.fixed ? (
          <p className="detail__meta">{t.detail.fixed}</p>
        ) : (
          <button type="button" className="btn btn--quiet pressable" onClick={removeSelected}>
            {t.detail.remove}
          </button>
        ))}
    </section>
  )
}
