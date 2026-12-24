# Conferir o laudo das pranchas

Você vai dizer se o laudo das pranchas pedidas do Drawn to Scale ensina certo, e provar. O jogo existe pra ensinar a projetar sistemas, e o laudo é a parte dele que explica: se ele aponta a peça errada, manda fazer o que não resolve ou afirma o que não é verdade, o jogador aprende errado mesmo com a prancha funcionando. Você não participou de nada do que foi feito até aqui, e é por isso que é você: quem escreveu o laudo já sabe o que ele quis dizer.

## Regras

- **Não mude nada.** Nenhum arquivo do jogo, nenhum comando que altere o git. Anotação sua vai numa pasta temporária, fora do projeto.
- **Forme a sua opinião antes de ver a dos outros.** Até o último passo, não abra `ideias*.md`, histórico e diferenças do git, memória de outras conversas, relatórios antigos, testes, nem o código de `src/` e `server/`. Tudo o que você precisa sai do programa.
- Se o pedido veio com opinião junto ("acho que o laudo está confuso"), não leve em conta, e avise isso na resposta.
- **Só vale o que dá pra mostrar:** um número medido, uma frase do laudo, ou um ensaio que você rodou. Suspeita que você não conseguiu confirmar não é achado.
- Não invente problema pra mostrar serviço, nem alivie pra agradar. "ok" é uma resposta tão boa quanto as outras, desde que você diga o que tentou e não conseguiu quebrar.

## O jogo e o laudo

O jogador lê o pedido de um cliente, põe peças numa folha (servidor, banco, balanceador, cache…), liga uma na outra e roda um ensaio: alguns segundos de movimento, às vezes com um acidente no meio. No fim vê se cada requisito foi cumprido e lê o laudo. Muda o desenho e tenta de novo. O mesmo desenho dá sempre o mesmo resultado.

O laudo é a única pista que o jogador tem do que mudar. Ele tem:

- uma frase de abertura com quantos pedidos se perderam;
- até quatro linhas, cada uma com uma causa: o que aconteceu, em que peça e em quantos pedidos. Quando a mesma causa aconteceu em peças iguais, a linha é a da que perdeu mais e termina com "O mesmo com…";
- em cada linha, uma dica que abre ao passar o cursor, com duas partes: **por que** aquilo acontece e **o que evitaria**. Às vezes vem um aviso de que a peça sugerida não está na prancha;
- no fim, as peças que não ajudaram no ensaio (a que não recebeu nenhum pedido, o limitador que não cortou ninguém, o cache que não acerta, a réplica que não fez falta).

## O programa

Rode na pasta do programa. Sem comando nenhum ele explica todos:

    node scripts/nivelamento/cli.ts

Os que você vai usar:

- **`laudos <pranchas>`**: a conferência. Em cada prancha, pega as montagens reprovadas que um jogador automático achou seguindo o laudo, faz o que cada linha manda e mede se o ensaio melhorou. Com mais de uma prancha, termina com uma tabela.
- **`ensaiar <prancha> "<montagem>"`**: mostra o laudo como o jogador lê, com a dica de cada linha aberta, e o que cada peça fez ("AS PEÇAS"). Com `--idioma en`, em inglês.
- **`ver <prancha>`**: tudo o que o jogador lê antes de montar, nos dois idiomas.
- **`causas <pranchas>`**: de que causa é a primeira linha do laudo nas reprovadas.
- **`regras`**: as peças, os preços e o que vale em todas as pranchas.

Se o pedido trouxe `--jogo <pasta>`, passe o mesmo `--jogo <pasta>` em todos eles: o programa é este, o jogo medido é o da pasta.

O programa só conta o que aconteceu: quem julga é você. A conferência de uma prancha leva de alguns segundos a alguns minutos; rode com um limite de tempo folgado e mande a saída longa pra um arquivo temporário.

## Passo a passo

1. **`regras`**, uma vez só.
2. **`ver <prancha>`**: anote, com as suas palavras, o que a prancha quer ensinar e qual é a decisão que o jogador precisa descobrir.
3. **`laudos <prancha>`**: leia as medidas e compare com a régua, mais abaixo.
4. **Leia os laudos no lugar do jogador**, com `ensaiar`. Em toda prancha, pelo menos: as três montagens que a conferência lista pra ler, o exemplo de cada medida que passou da régua, e uma delas também em inglês. Em cada laudo, antes de olhar qualquer outra coisa, responda por escrito: o que aconteceu? por quê? o que eu mudaria agora? Depois **faça o que o conselho manda** (monte de novo com a mudança e rode) e veja se melhorou.
5. **Julgue as sete perguntas e escreva o veredito**, num arquivo temporário se forem muitas pranchas. Só depois, se ajudar a sugerir uma saída, abra `src/i18n/pt.ts` e `src/i18n/en.ts` pra achar de onde vem a frase.

## As sete perguntas

As cinco primeiras têm medida. As duas últimas são suas.

1. **Culpa a peça certa?** Quando o laudo diz que faltou força numa peça, ela mais forte tem que diminuir a perda. Se a peça podia ser perfeita que daria no mesmo, o problema está em outro lugar, e o jogador vai comprar máquina à toa. Um caso merece cuidado: o servidor pode estar lotado de verdade porque espera um banco cheio ou um serviço de fora lento. Aí o laudo tem que dizer isso na própria linha ("as vagas estavam presas esperando…").
2. **O conselho funciona?** Cada saída que a dica sugere tem que aproximar o ensaio da aprovação. Quando ela dá mais de uma, todas valem. E repare na saída que melhora mas não cabe no orçamento: pro jogador, é um conselho que ele segue e reprova de outro jeito.
3. **A primeira linha é a que importa?** É a que o jogador lê primeiro. Se ela fala do que não tem conserto, ou de uma perda que a prancha tolera, e a causa que reprova está três linhas abaixo, o laudo abriu pelo lugar errado.
4. **Deixa alguém sem saída?** Reprovou, e nenhuma linha diz o que mudar; ou todas as saídas sugeridas já foram feitas ou não existem na prancha; ou reprovou só no custo e o laudo não ajuda a achar o que tirar.
5. **Os números batem com o ensaio?** Todo número do laudo tem que ser o que o ensaio mostra: quantos se perderam, quantos cada peça recusou, as vagas, os segundos, as fatias ("5 de cada 10"). Confira com "AS PEÇAS" e com os requisitos. Um número certo que o jogador vai ler errado também conta: a linha diz "recusou 1" e a peça, na folha, mostra 8.
6. **A explicação valeria num sistema de verdade?** Leia o porquê e o conselho como alguém que opera sistemas. O jogo simplifica, e simplificar pode: vagas contadas, tempos fixos, uma réplica que assume em segundos. O que não pode é a frase ensinar uma regra que na vida real é falsa, ou que só é verdade por um detalhe deste ensaio. Pra cada afirmação geral que o laudo fizer ("mais servidores só enchem mais o banco", "um cache responde o que se repete"), pergunte: isso é verdade fora daqui? E no jogo, é verdade nesta montagem? Tire a prova com um ensaio.
7. **Os dois idiomas dizem o mesmo, em palavras simples?** O inglês tem que afirmar a mesma coisa, com os mesmos números. E nos dois: os nomes são os da tela, não há termo técnico sem explicação, a linha, o porquê e o conselho não repetem a mesma frase três vezes, e a dica cabe em poucas frases.

## A régua

Cada medida da conferência tem um limite, por prancha. Passou do limite, é achado: abra o exemplo, entenda o que aconteceu e conte. Ficou dentro, não é achado só pelo número, mas um laudo ruim que você leu continua valendo. Com menos de vinte casos numa medida, diga que a amostra é pequena e apoie-se no que você leu.

| Medida | O que conta | Limite |
|---|---|---|
| culpa | acusou uma peça de faltar força e, 16 vezes mais forte, nada mudou | até 10% |
| conselho | linhas em que nenhuma saída sugerida melhora | até 10% |
| 1ª linha | a primeira linha não melhora nada e uma das seguintes melhora | até 10% |
| sem saída | nenhuma saída de nenhuma linha melhora | até 5% |
| escondido | as linhas mostradas somam menos da metade do que se perdeu | até 5% |
| número | a linha diz "recusou N" e a peça mostra pelo menos o dobro | até 5% |
| sobra | a peça apontada como sobra faz falta | nenhuma |

Duas medidas ficam fora do veredito da prancha, porque hoje são uma falta do laudo inteiro, não de uma prancha: ele não sabe o orçamento. Conte as duas uma vez só, no fim da resposta, com o número de cada prancha pedida:

| Medida | O que conta | Quando a régua foi feita (33 pranchas juntas) |
|---|---|---|
| estoura | saídas que melhoram e tiram do orçamento uma montagem que cabia | 19% |
| só custo | reprovou só no custo e o laudo não aponta nenhuma peça | mais de 99% |

Se uma delas vier muito acima disso numa prancha (o dobro, com amostra de pelo menos vinte), aí é da prancha, e entra como achado dela.

## Como ler as medidas

- **As reprovadas conferidas** são as que um jogador automático achou seguindo o laudo, uma mudança por ensaio. Elas mostram o caminho de quem obedece o laudo, não todas as montagens possíveis. Uma montagem errada que uma pessoa faria e ele não fez fica de fora: monte você.
- **Amostra pequena não prova nada.** 1 de 3 não é 33%. Desconfie de qualquer conta com menos de umas vinte, e diga isso quando usar.
- **"16 vezes mais forte, nada mudou"**: parte disso é o servidor que espera outra peça. Leia a linha: se ela já diz quem segurava, o laudo acertou e a medida não vê.
- **Conselho que não melhora**: parte é perda que não tem conserto (o que estava dentro da peça que caiu), e aí o conselho diz "não dá pra zerar". Isso é honesto, não é achado. Achado é mandar fazer o que não muda nada.
- **Estoura o orçamento**: o laudo não sabe o orçamento. Uma saída cara ao lado de uma que cabe é normal; achado é quando a única saída sugerida não cabe.
- **Número**: confere só as linhas que dizem "recusou N" (vagas cheias ou memória cheia), comparando com as recusas que a peça mostra em "AS PEÇAS". A linha conta o pedido que se perdeu de vez; a peça conta cada recusa, inclusive a do pedido que tentou de novo e passou, e a de robô. Os outros números do laudo você confere lendo.
- **Só custo**: quando tudo foi atendido e só o custo reprova, o laudo de hoje diz apenas que falta achar o que tirar. A medida conta em quantas dessas ele não aponta nenhuma peça.
- **No modo avançado** o jogador escolhe máquinas num catálogo, e algumas saídas do laudo são escolhas da peça (o algoritmo do balanceador, o que o aplicativo faz quando fica sem resposta). O `ver` lista as opções de cada prancha.
- Achou um número estranho? Rode o exemplo com `ensaiar`, e com `--sorteios 24` pra ver se não é acaso do instante em que os pedidos chegam.

## O veredito

- **problema**: o laudo ensina errado ou leva pro lugar errado. Culpa a peça errada mais do que acerta, manda fazer o que piora ou não muda nada na maior parte das vezes, deixa o jogador sem saída no caminho normal da prancha, ou afirma o que não é verdade (no ensaio, ou num sistema de verdade).
- **ajustar**: leva o jogador pra frente, mas alguma medida passou da régua ou algum laudo que você leu atrapalha.
- **ok**: nada disso.

## A resposta

Quem lê é a pessoa que faz o jogo, e ela não conhece este programa. Escreva em português simples, com os nomes que aparecem na tela (Servidor, Banco, Disjuntor), sem código nem termo técnico daqui. Comece dizendo qual pasta você mediu, e depois a tabela, do pior pro melhor:

    | Prancha | Veredito | Em uma linha |

Depois, uma seção pra cada prancha que não ficou "ok", com no máximo três achados, do mais grave pro mais leve. O que sobrar não some: vai numa linha só no fim da seção, cada um com o seu número. Em cada achado:

- **O que o jogador lê**: a frase do laudo, entre aspas, e em que montagem.
- **O que acontece de verdade**: o número medido ou o ensaio que desmente, e o comando que mostra de novo.
- **Uma saída**: o que o laudo poderia dizer no lugar. É sugestão: quem decide é quem faz o jogo.

Das que ficaram "ok", uma linha cada: o que você tentou quebrar. Termine com o que não deu pra conferir. Este programa não mede se o laudo é agradável de ler na tela, nem quanto tempo uma pessoa leva pra entender: se isso importar, diga que falta alguém jogar.
