import { describe, expect, it } from 'vitest'
import { loadOf } from './diagnose.ts'
import type { ReqRec, SimRun } from './types.ts'

/** Um pedido que foi até a peça 2 (o banco) e voltou. */
const req = (o: Partial<ReqRec>): ReqRec => ({ id: 0, kind: 'read', client: 0, key: 0, t0: 0, t1: 100, ok: true, where: 2, held: 2, ...o })
const run = (reqs: ReqRec[]): SimRun => ({ reqs, end: 30_000 }) as SimRun

describe('o que chegava no banco cheio', () => {
  // Os pedidos perdidos enquanto o banco segurava: de 1 s a 2 s.
  const lost = [req({ t0: 1000, t1: 1500, ok: false, where: 1 }), req({ t0: 1600, t1: 2000, ok: false, where: 1 })]

  it('separa robô, leitura repetida, leitura nova e gravação, do que mais veio pro que menos veio', () => {
    const load = loadOf(
      run([
        req({ key: 7, t0: 1000, t1: 1200 }),
        // A mesma chave de novo: um cache teria a resposta.
        req({ key: 7, t0: 1100, t1: 1300 }),
        req({ key: 7, t0: 1200, t1: 1400 }),
        req({ key: 7, t0: 1300, t1: 1500 }),
        req({ key: 8, t0: 1400, t1: 1600 }),
        // Do robô, mesmo pedindo o que já foi pedido: quem corta ele é o limitador.
        req({ key: 7, t0: 1500, t1: 1700, bot: true }),
        req({ key: 9, t0: 1500, t1: 1700, bot: true }),
        req({ kind: 'write', t0: 1600, t1: 1800 }),
        // Tarefa pesada chega no banco como gravação.
        req({ kind: 'job', t0: 1700, t1: 1900 }),
      ]),
      2,
      lost,
    )
    expect(load).toEqual({
      of: 9,
      parts: [
        { kind: 'repeat', count: 3 },
        { kind: 'bot', count: 2 },
        { kind: 'unique', count: 2 },
        { kind: 'write', count: 2 },
      ],
    })
  })

  it('só conta o que foi até o banco, e só enquanto ele segurava', () => {
    const load = loadOf(
      run([
        // Antes da janela: não entra na conta, mas a chave já foi pedida.
        req({ key: 5, t0: 0, t1: 400 }),
        // Respondido pelo cache (a peça 3): não chegou no banco.
        req({ key: 6, t0: 1000, t1: 1100, where: 3 }),
        req({ key: 5, t0: 1200, t1: 1400 }),
        req({ key: 6, t0: 1300, t1: 1500 }),
        // Depois da janela.
        req({ key: 4, t0: 2500, t1: 2700 }),
      ]),
      2,
      lost,
    )
    // As duas chaves já tinham sido pedidas antes: uma fora da janela, outra respondida pelo cache.
    expect(load).toEqual({ of: 2, parts: [{ kind: 'repeat', count: 2 }] })
  })

  it('não diz nada sem pedido perdido, ou se nada chegou no banco', () => {
    expect(loadOf(run([req({ t0: 1000, t1: 1200 })]), 2, [])).toBeUndefined()
    expect(loadOf(run([req({ t0: 1000, t1: 1200, where: 3 })]), 2, lost)).toBeUndefined()
  })
})
