// Junta o protótipo num arquivo HTML só: o script e o estilo gerados pelo Vite entram
// embutidos na página (a fonte já vem embutida no estilo). O resultado abre com dois
// cliques, sem servidor e sem internet.
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const build = join(here, '.build')
let html = readFileSync(join(build, 'index.html'), 'utf8')

const asset = (ref) => readFileSync(join(build, ref.replace(/^\.\//, '')), 'utf8')

html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/, (_, href) => `<style>${asset(href)}</style>`)
// Um "</script" dentro do código fecharia a tag antes da hora.
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/, (_, src) => `<script type="module">${asset(src).replaceAll('</script', '<\\/script')}</script>`)

if (/(src|href)="\.\/assets\//.test(html)) throw new Error('sobrou referência a arquivo externo no protótipo')

const out = join(here, 'prototype.html')
writeFileSync(out, html)
rmSync(build, { recursive: true, force: true })
console.log(`${out} (${Math.round(html.length / 1024)} KB)`)
