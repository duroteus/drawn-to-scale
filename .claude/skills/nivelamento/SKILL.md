---
name: nivelamento
description: Confere se as pranchas do Drawn to Scale estão no nível certo, com um agente que não viu esta conversa. Mede dificuldade, atalhos, sorte, se a prancha exige o que ensina e se o laudo culpa a peça certa, e dá um veredito com prova pra cada uma. Use antes de publicar uma prancha nova ou alterada, depois de mexer no motor ou nos textos do laudo, e quando a pergunta for se uma prancha está fácil, difícil, injusta ou tem atalho. Passe só o nome das pranchas, nunca o que se acha delas, e repasse o resultado inteiro.
argument-hint: "[pranchas ou todas; vazio são as que mudaram] [--jogo <pasta>]"
context: fork
agent: avaliador-de-nivel
background: false
allowed-tools: Bash(node scripts/nivelamento/cli.ts *)
---

A pasta do jogo é a que este comando mostra:

    cd -P "${CLAUDE_SKILL_DIR}/../../.." && pwd

Entre nela, leia `scripts/nivelamento/AVALIADOR.md` inteiro e siga o que está lá.

Pranchas pedidas: $ARGUMENTS

Se essa linha trouxer `--jogo <pasta>`, o jogo a avaliar é o dessa pasta: passe o mesmo `--jogo <pasta>` em todo comando do programa, e diga na resposta qual pasta você mediu. Sem isso, é o jogo da pasta do programa.

Se não houver nenhuma prancha nessa linha, avalie as que estão diferentes da versão publicada (o comando `mudaram` diz quais). Se nenhuma estiver, diga isso e pare.
