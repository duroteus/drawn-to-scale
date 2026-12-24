# Fontes da imagem do resultado

Versões fixas da Recursive (github.com/arrowtype/recursive), tiradas da fonte variável que o
jogo usa (`@fontsource-variable/recursive`, arquivo latino completo). A biblioteca que desenha a
imagem no servidor só lê o estilo padrão de uma fonte variável, então cada estilo vira um arquivo:

- `recursive-pencil.ttf`: a letra de lápis do revisor (CASL 1, slnt -11, CRSV 1, peso 720);
- `recursive-sans-600.ttf`, `-800.ttf`, `-900.ttf`: a letra normal (CASL 0, slnt 0, CRSV 0,5).

Licença: SIL Open Font License 1.1 (`OFL.txt`), que permite gerar e distribuir versões derivadas.

Pra gerar de novo, com fontTools:

```python
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
f = TTFont('node_modules/@fontsource-variable/recursive/files/recursive-latin-full-normal.woff2')
f = instantiateVariableFont(f, dict(MONO=0, CASL=1, wght=720, slnt=-11, CRSV=1))
f.flavor = None
f.save('server/fonts/recursive-pencil.ttf')
```

Os nomes de família dentro dos arquivos foram trocados pra "Recursive Pencil" e "Recursive Sans",
que é como `server/card.ts` chama cada uma.
