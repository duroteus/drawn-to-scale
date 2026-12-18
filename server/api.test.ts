import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite'
import { expect, it } from 'vitest'

/**
 * As funções da Vercel rodam api/_lib/server.js, que vai pro repositório já empacotado.
 * Se alguém mexer no servidor, no motor ou nas pranchas e esquecer o `npm run build:api`,
 * produção roda o código velho. Este teste empacota de novo e compara.
 */
it('o pacote da API no repositório bate com o código', async () => {
  const out = mkdtempSync(join(tmpdir(), 'drawn-api-'))
  try {
    await build({ configFile: 'vite.api.config.ts', logLevel: 'silent', build: { outDir: out } })
    const fresh = readFileSync(join(out, 'server.js'), 'utf8')
    const committed = readFileSync('api/_lib/server.js', 'utf8')
    expect(committed === fresh, 'api/_lib/server.js está desatualizado: rode `npm run build:api`').toBe(true)
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}, 60_000)
