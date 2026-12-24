---
name: laudo
description: Confere se o laudo das pranchas do Drawn to Scale ensina certo, com um agente que não viu esta conversa. Mede se ele culpa a peça certa, se o conselho funciona, se a primeira linha é a que importa, se alguém fica sem saída e se os números batem, e lê os laudos pra dizer se a explicação valeria num sistema de verdade. Dá um veredito com prova pra cada prancha, contra uma régua. Use antes de publicar uma prancha nova ou alterada e depois de mexer no motor ou nos textos do laudo, junto com as skills nivelamento e enunciado, e quando a pergunta for se o laudo está ajudando, confundindo ou ensinando errado. Passe só o nome das pranchas, nunca o que se acha delas, e repasse o resultado inteiro.
argument-hint: "[pranchas ou todas; vazio são as que mudaram] [--jogo <pasta>]"
context: fork
agent: avaliador-de-laudo
background: false
allowed-tools: Bash(node scripts/nivelamento/cli.ts *)
---

A pasta do programa é a que este comando mostra:

    cd -P "${CLAUDE_SKILL_DIR}/../../.." && pwd

Entre nela, leia `scripts/nivelamento/AVALIADOR-LAUDO.md` inteiro e siga o que está lá.

Pedido: $ARGUMENTS

Se o pedido trouxer `--jogo <pasta>`, o jogo a conferir é o dessa pasta: passe o mesmo `--jogo <pasta>` em todo comando do programa, e diga na resposta qual pasta você mediu. Sem isso, é o jogo da pasta do programa.

Se não houver nenhuma prancha no pedido, confira as que estão diferentes da versão publicada (o comando `mudaram` diz quais). Se nenhuma estiver, diga isso e pare.
