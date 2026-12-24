/// <reference types="vitest/config" />
import type { IncomingMessage } from 'node:http'
import react from '@vitejs/plugin-react'
import { defineConfig, isRunnableDevEnvironment, loadEnv } from 'vite'
import type { Plugin } from 'vite'
import { previews } from './scripts/previews.ts'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * No desenvolvimento, o próprio Vite responde /api/* com o código de server/api.ts (o
 * mesmo que as funções da Vercel rodam em produção), lido direto do TypeScript.
 */
function devApi(): Plugin {
  return {
    name: 'drawn-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next()
        const ssr = server.environments.ssr
        if (!isRunnableDevEnvironment(ssr)) return next()
        try {
          const { handle } = (await ssr.runner.import('/server/api.ts')) as { handle: (r: Request) => Promise<Response> }
          const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req)
          const headers = new Headers()
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
          const response = await handle(new Request(new URL(req.url, `http://${req.headers.host}`), { method: req.method, headers, body }))
          res.statusCode = response.status
          response.headers.forEach((v, k) => res.setHeader(k, v))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (err) {
          next(err)
        }
      })
    },
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = ''
    req.setEncoding('utf8')
    req.on('data', (chunk: string) => (data += chunk))
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

/**
 * O jogo como app instalável (PWA). Tudo roda no navegador, então depois da primeira
 * visita ele abre e joga sem internet; só a parte online (login, galeria, doação) precisa
 * de rede, e /api nunca passa pelo cache.
 *
 * Versão nova não interrompe ninguém: ela baixa em segundo plano e entra na próxima vez
 * que o jogo for aberto (sem recarregar a página no meio de um ensaio).
 */
function installable(): Plugin[] {
  return VitePWA({
    registerType: 'prompt',
    injectRegister: 'script-defer',
    manifest: {
      id: '/',
      name: 'Drawn to Scale',
      short_name: 'Drawn to Scale',
      description: 'Um jogo de projeto de sistemas: monte a arquitetura com peças, rode um ensaio de carga e veja onde ela quebra.',
      lang: 'pt-BR',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      background_color: '#eceef6',
      theme_color: '#eceef6',
      icons: [
        { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
        { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    workbox: {
      // O jogo inteiro, com as fontes: é o que permite jogar sem internet.
      globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      // A imagem da prévia de link só serve pra quem compartilha: não precisa ficar no aparelho.
      // Nem as cópias da página de cada prancha: aqui o index.html atende todas.
      globIgnores: ['**/og.png', 'p/**', 'old-shell.js'],
      navigateFallback: 'index.html',
      // Login, galeria e doação vão sempre pro servidor. O link de um resultado também: é o
      // servidor que monta a página dele e leva pra prancha.
      navigateFallbackDenylist: [/^\/api\//, /^\/r\//],
      cleanupOutdatedCaches: true,
    },
  })
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // O servidor da API lê process.env (DATABASE_URL, DEV_AUTH…), como na Vercel.
  if (command === 'serve') Object.assign(process.env, loadEnv(mode, process.cwd(), ''), process.env)
  return {
    // Caminhos a partir da raiz: a mesma página atende / e o endereço de cada prancha (/p/embarque).
    base: '/',
    plugins: [react(), devApi(), installable(), previews()],
    // A Vercel avisa o build de que é ela: só lá o site conta as visitas (src/main.tsx).
    // E se o servidor tem o login do GitHub: sem ele, a parte online nem aparece (src/online/online.ts).
    define: {
      'import.meta.env.VITE_ON_VERCEL': JSON.stringify(process.env.VERCEL ?? ''),
      'import.meta.env.VITE_LOGIN': JSON.stringify(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET ? '1' : ''),
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts', 'server/**/*.test.ts', 'scripts/**/*.test.ts'],
    },
  }
})
