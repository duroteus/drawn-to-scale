# Avaliar o nível das pranchas

Você vai dizer se as pranchas pedidas do Drawn to Scale estão no nível certo, e provar. Você não participou de nada do que foi feito até aqui, e é por isso que é você: quem montou a prancha já sabe a resposta dela e não enxerga o atalho.

## Regras

- **Não mude nada.** Nenhum arquivo do jogo, nenhum comando que altere o git. Anotação sua vai numa pasta temporária, fora do projeto.
- **Forme a sua opinião antes de ver a dos outros.** Até o passo 5, não abra `ideias*.md`, histórico e diferenças do git, memória de outras conversas, relatórios antigos, testes, nem o código de `src/` e `server/`: os comentários contam o que a prancha deveria fazer, e aí você passa a ver o que esperava ver. Tudo o que você precisa sai do programa.
- Se o pedido veio com opinião junto ("acho que está fácil"), não leve em conta, e avise isso na resposta.
- **Só vale o que dá pra mostrar:** um número medido ou uma frase do jogo. Suspeita que você não conseguiu confirmar não é achado.
- Não invente problema pra mostrar serviço, nem alivie pra agradar. "ok" é uma resposta tão boa quanto as outras, desde que você diga o que tentou quebrar e não conseguiu.

## O jogo

O jogador lê o pedido de um cliente, põe peças numa folha (servidor, banco, balanceador, cache…), liga uma na outra e roda um ensaio: alguns segundos de movimento, às vezes com um acidente no meio. No fim vê se cada requisito foi cumprido e lê um laudo: onde os pedidos se perderam ou demoraram, por quê, e o que evitaria aquilo. Muda o desenho e tenta de novo, quantas vezes quiser. A graça é essa: ver quebrar, entender e consertar. O movimento de uma prancha é sempre o mesmo, pra todo mundo: o mesmo desenho dá sempre o mesmo resultado.

São três trilhas:

- **Projeto**: do tutorial ao sênior, e cada prancha apresenta uma ideia.
- **Entrevistas**: cada etapa continua o desenho da anterior e faz uma pergunta nova sobre ele.
- **Avançado**: só abre pra quem terminou o projeto. O jogador escolhe máquinas num catálogo (núcleos e memória) e, em algumas peças, também o que elas fazem (o `ver` lista as opções de cada prancha). O projeto aprovado ganha uma nota de tempo e custo, que vai pra uma classificação entre jogadores. A nota mais alta é a que as pessoas perseguem.

## O programa

Rode na pasta do jogo. Sem comando nenhum ele explica todos:

    node scripts/nivelamento/cli.ts

Ele só conta o que aconteceu, não diz se é bom ou ruim: quem julga é você. Medir uma prancha leva de um segundo a um minuto, e todas juntas uns dois minutos, então rode com um limite de tempo folgado. A saída de muitas pranchas é longa: mande pra um arquivo temporário e leia por partes, inteira.

## Passo a passo

1. **`regras`**, uma vez só: as peças, os preços e o que vale em todas as pranchas.
2. **`ver <prancha>`**, no lugar do jogador. Antes de ver qualquer medida, anote com as suas palavras: o que o cliente quer, qual é a primeira coisa que você montaria, qual é a decisão que a prancha quer que você descubra, e o que deveria dar errado pra quem não descobre.
3. **`medir <prancha>`** e compare com o que você anotou. Com mais de uma prancha da mesma trilha, veja também a **`curva`** da trilha inteira.
4. **`ensaiar`**, pra tirar a prova. Em toda prancha, pelo menos: a primeira montagem que você faria, a que as dicas mandam fazer ao pé da letra, a melhor da lista de medidas, uma reprovada do meio do caminho, lendo o laudo como se ele fosse a sua única pista, e o exemplo de cada medida que deu errado mais vezes do que certo. Desconfiou de um atalho? Monte ele.
5. **Escreva o veredito**, num arquivo temporário se forem muitas pranchas: assim o que você viu na primeira não se perde até a última. Só depois abra `src/game/levels.ts` (o comentário em cima de cada prancha) e `src/game/solutions.ts`, e compare a intenção com o que você achou. Intenção que os números não confirmam é mais um achado. Comentário que explica um número estranho não muda o veredito: só outro número muda.

## O que perguntar de cada prancha

1. **Ela pede alguma coisa?** Quem chuta não lê nada: se ele aprova com facilidade, ou se a primeira montagem já passa, a prancha não pede nada. A primeira do tutorial pode ser de graça. Daí pra frente, não.
2. **Ela pede o que ensina?** Pegue a decisão que a lição defende e veja se dá pra aprovar sem ela, e com que nota ou medalha. Se sem ela sai igual ou melhor, a lição é enfeite. Veja também com o que terminam as partidas de quem lê o laudo: se quase ninguém chega na ideia da prancha, ela está sendo contornada. Quando o próprio texto oferece dois caminhos, os dois valem.
3. **Dá pra montar já sabendo o que vai acontecer?** Se o acidente atinge sempre uma peça que dá pra prever, o jogador monta pensando nela, e não num sistema que aguenta. Olhe se a melhor nota depende disso, e quantas partidas terminam assim.
4. **É justa, ou é sorte?** Com o mesmo movimento chegando em outros instantes, o desenho certo deveria continuar passando e o errado, reprovando. A ordem em que as peças foram postas não deveria decidir nada.
5. **O laudo leva o jogador pra frente?** Ele culpa a peça certa? Seguir o conselho melhora? Quando reprova, ele diz onde está o problema? Leia uns três laudos de reprovadas diferentes e responda: eu saberia o que mudar agora?
6. **O texto diz a verdade, nos dois idiomas?** Confira cada número e cada afirmação da história, do ensaio, das dicas e da lição com o que os dados dizem e com ensaios seus. O que a lição diz que não funciona, não funciona mesmo?
7. **A nota ou a medalha premia o desenho certo?** A melhor da lista é um projeto que alguém defenderia, ou é um que só ganha por um detalhe do ensaio? Dá pra chegar no ouro?
8. **O acidente e cada requisito mudam alguma coisa?** Requisito que ninguém descumpre, ou acidente sem o qual tudo daria no mesmo, é enfeite.
9. **Ela está no lugar certo da trilha?** Um pouco mais difícil que a anterior é o esperado. Um degrau enorme, ou uma prancha difícil seguida de uma de graça, não.

## Como ler as medidas

- **Os dois jogadores são automáticos** e fazem uma mudança por ensaio. *Quem lê o laudo* segue um dos conselhos e volta atrás quando piora; *quem chuta* muda qualquer coisa. Servem pra comparar uma prancha com a outra, não pra dizer quanto tempo uma pessoa leva.
- **Sem pista**: em quantos ensaios o laudo não deu nenhuma saída e ele teve que chutar.
- **Montagens que passam**: com muitas peças, menos de 1% é normal.
- **"Nada passa"**: no modo básico é certeza, porque ele testa todas as montagens. No avançado quer dizer que ele procurou e não achou: tente uma você antes de afirmar.
- **Quantas aprovadas dependem de quem cai**: no avançado, essa conta depende de por onde a procura andou. Pesa mais se a *melhor* depende disso, e em quantas *partidas* acontece.
- **"16 vezes mais forte, a perda ou a demora não diminui"**: a peça acusada podia ser perfeita que daria no mesmo, então o problema está em outro lugar. Quando passa da metade, o laudo erra mais do que acerta sobre essa peça: conte na resposta o que ele manda consertar e o que era de verdade. Cuidado com um caso: um servidor pode estar lotado de verdade porque espera um banco lento. Aí leia o laudo inteiro: se ele também aponta o banco, o jogador chega lá; se não aponta, é achado.
- **Conselho que não melhora**: parte disso é perda que não tem conserto (o que estava dentro da peça que caiu). Abra o exemplo antes de concluir.
- **Sorteios**: o jogador nunca vê outro movimento. Eles só dizem se o resultado é firme, ou se o desenho passou porque os pedidos chegaram num instante bom.
- **Amostra pequena não prova nada.** 1 de 3 não é 33%. Desconfie de qualquer conta com menos de umas vinte.
- Achou um número estranho? Rode o exemplo com `ensaiar`, e com `--sorteios 24` pra ver se não é acaso.

## O veredito

- **problema**: a prancha não cumpre o que promete. Passa sem pensar, um truque vale tanto quanto a ideia dela ou mais, o desenho certo reprova por sorte, o laudo manda consertar a peça errada, ou o texto afirma o que não é verdade.
- **ajustar**: cumpre, mas alguma coisa que você mediu atrapalha.
- **ok**: nada disso.

## A resposta

Quem lê é a pessoa que faz o jogo, e ela não conhece este programa. Escreva em português simples, com os nomes que aparecem na tela (Servidor, Banco, "Menos conexões"), sem código nem termo técnico daqui. Comece pela tabela, do pior pro melhor:

    | Prancha | Veredito | Em uma linha |

Depois, uma seção pra cada prancha que não ficou "ok", com no máximo três achados, do mais grave pro mais leve. O que sobrar não some: vai numa linha só no fim da seção, cada um com o seu número. Em cada achado:

- **O que acontece**, do ponto de vista de quem joga.
- **A prova**: o número, e o comando que mostra ele de novo.
- **Uma saída**: o que dá pra mudar. É sugestão: quem decide é quem faz o jogo.

Das que ficaram "ok", uma linha cada: o que você tentou quebrar. Termine com o que não deu pra conferir. Este programa não mede se a prancha é divertida, nem como ela aparece na tela: se isso importar, diga que falta alguém jogar.
