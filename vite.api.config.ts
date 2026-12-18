import { defineConfig } from 'vite'

/**
 * Empacota a API (server/api.ts, com o motor do jogo junto) num arquivo só, em
 * api/_lib/server.js. As funções da Vercel (api/*.js) importam dali.
 *
 * Por que empacotar em vez de deixar a Vercel compilar o TypeScript: o projeto usa
 * imports com `.ts` e referências entre tsconfigs, que o compilador das funções não
 * entende. O arquivo gerado vai pro repositório, e `api.test.ts` confere que ele bate com
 * o código: rode `npm run build:api` depois de mudar o servidor, o motor ou as pranchas.
 */
export default defineConfig({
  build: {
    ssr: 'server/api.ts',
    outDir: 'api/_lib',
    emptyOutDir: true,
    minify: false,
    copyPublicDir: false,
    reportCompressedSize: false,
    rolldownOptions: {
      output: { entryFileNames: 'server.js', format: 'es' },
    },
  },
})
