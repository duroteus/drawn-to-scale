---
name: nivelamento
description: Confere se as pranchas do Drawn to Scale estão no nível certo, com um agente que não viu esta conversa. Mede dificuldade, atalhos, sorte, se a prancha exige o que ensina e se o laudo culpa a peça certa, e dá um veredito com prova pra cada uma. Use antes de publicar uma prancha nova ou alterada, depois de mexer no motor ou nos textos do laudo, e quando a pergunta for se uma prancha está fácil, difícil, injusta ou tem atalho.
---

Quem avalia não pode saber o que foi conversado aqui: você já conhece a prancha e não enxerga mais o atalho dela. Então **não avalie você**. Abra um agente limpo e repasse o que ele disser.

1. Ache a pasta do jogo: é a que tem `scripts/nivelamento/AVALIADOR.md`, três níveis acima desta skill (`cd -P <pasta desta skill>/../../..`).
2. Abra **um** agente com `spawn_agent` e `fork_turns: "none"`. O padrão é ele herdar a conversa, e aí a avaliação não vale.
3. Mande só este texto, trocando o que está entre colchetes:

   > Entre em [pasta do jogo], leia scripts/nivelamento/AVALIADOR.md inteiro e siga o que está lá. Pranchas pedidas: [nomes, "todas", ou "as que mudaram"]. Responda em português do Brasil.

   Não conte o que mudou, o que você acha, nem o que espera que ele encontre.
4. Espere ele terminar e repasse a resposta inteira, sem resumir nem amenizar. Se você discordar de algum ponto, diga depois, separado, com o número que mostra o contrário.

Se não der pra abrir um agente limpo, não faça a avaliação no lugar dele: diga isso e peça pra rodar numa conversa nova.
