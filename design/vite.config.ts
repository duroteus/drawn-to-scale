import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * Configuração só do protótipo de design. Ele reaproveita o motor, as pranchas e o
 * estado do jogo (em ../src) e troca apenas a camada visual (em ./proto).
 * O jogo de verdade continua sendo servido pelo vite.config.ts da raiz.
 */
export default defineConfig({
  root: import.meta.dirname + '/proto',
  base: './',
  plugins: [react()],
  server: { fs: { allow: [import.meta.dirname + '/..'] } },
  build: {
    outDir: import.meta.dirname + '/.build',
    emptyOutDir: true,
    // Tudo embutido (fonte incluída): o protótipo final é um arquivo HTML só.
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    modulePreload: false,
  },
})
