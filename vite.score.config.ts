import { defineConfig } from 'vite'

/**
 * Empacota a nota das soluções (src/game/score.ts, com o motor junto) num arquivo só,
 * pra função `submit` do Supabase rodar exatamente o mesmo ensaio que o navegador.
 * As funções só enxergam o que está dentro de supabase/functions, por isso a cópia.
 * Rode `npm run build:score` depois de mudar o motor ou as pranchas.
 */
export default defineConfig({
  build: {
    lib: {
      entry: 'src/game/score.ts',
      formats: ['es'],
      fileName: () => 'score.js',
    },
    outDir: 'supabase/functions/_shared',
    emptyOutDir: false,
    minify: false,
    copyPublicDir: false,
  },
})
