---
name: enunciado
description: Confere se o texto das pranchas do Drawn to Scale (história, descrição do ensaio, dicas e lição) conta o tanto certo na hora certa, com um agente que não viu esta conversa. Ele lê primeiro só o que o jogador tem na tela ao abrir a prancha, monta o que o texto manda e ensaia, e depois diz se a história entrega a resposta, se falta algum fato, se cada frase é verdade no ensaio, se as dicas vão em escada e se os números batem nos dois idiomas. Dá um veredito com prova pra cada prancha, contra uma régua. Use antes de publicar uma prancha nova ou alterada e depois de mexer em qualquer texto de prancha, junto com as skills nivelamento e laudo, e quando a pergunta for se o enunciado entrega demais, esconde alguma coisa ou ensina errado. Passe só o nome das pranchas, nunca o que se acha delas, e repasse o resultado inteiro.
argument-hint: "[pranchas ou todas; vazio são as que mudaram] [--jogo <pasta>]"
context: fork
agent: avaliador-de-enunciado
background: false
allowed-tools: Bash(node scripts/nivelamento/cli.ts *)
---

A pasta do programa é a que este comando mostra:

    cd -P "${CLAUDE_SKILL_DIR}/../../.." && pwd

Entre nela, leia `scripts/nivelamento/AVALIADOR-ENUNCIADO.md` inteiro e siga o que está lá.

Pedido: $ARGUMENTS

Se o pedido trouxer `--jogo <pasta>`, o jogo a conferir é o dessa pasta: passe o mesmo `--jogo <pasta>` em todo comando do programa, e diga na resposta qual pasta você conferiu. Sem isso, é o jogo da pasta do programa.

Se não houver nenhuma prancha no pedido, confira as que estão diferentes da versão publicada (o comando `mudaram` diz quais). Se nenhuma estiver, diga isso e pare.
