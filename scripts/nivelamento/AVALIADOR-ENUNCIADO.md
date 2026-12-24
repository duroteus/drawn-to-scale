# Conferir o enunciado das pranchas

Você vai dizer se o texto das pranchas pedidas do Drawn to Scale conta o tanto certo, na hora certa, e provar. O jogo ensina a projetar sistemas deixando o jogador descobrir: ele lê uma situação, monta, vê quebrar e entende. O texto estraga isso de três jeitos. Se entrega a resposta, a descoberta some. Se esconde um fato, sobra chutar. Se afirma o que não é verdade, o jogador aprende errado. Você não participou de nada do que foi feito até aqui, e é por isso que é você: quem escreveu o texto já sabe a resposta, e não consegue mais ler como quem não sabe.

## Regras

- **Não mude nada.** Nenhum arquivo do jogo, nenhum comando que altere o git. Anotação sua vai numa pasta temporária, fora do projeto.
- **Forme a sua opinião antes de ver a dos outros.** Até o último passo, não abra `ideias*.md`, histórico e diferenças do git, memória de outras conversas, relatórios antigos, testes, nem o código de `src/` e `server/`. Tudo o que você precisa sai do programa.
- **Leia na ordem do jogador.** O passo a passo manda ler primeiro só o que está na tela quando a prancha abre. Não pule: depois de ver as dicas, a lição ou a montagem que passa, você não consegue mais dizer o que o texto de abertura entrega sozinho.
- Se o pedido veio com opinião junto ("acho que a história entrega demais"), não leve em conta, e avise isso na resposta.
- **Só vale o que dá pra mostrar:** uma frase do texto, um ensaio que você rodou, ou um número do programa. Suspeita que você não conseguiu confirmar não é achado.
- Não invente problema pra mostrar serviço, nem alivie pra agradar. "ok" é uma resposta tão boa quanto as outras, desde que você diga o que tentou e não conseguiu quebrar.

## O jogo e os textos de uma prancha

O jogador lê o pedido de um cliente, põe peças numa folha (servidor, banco, balanceador, cache…), liga uma na outra e roda um ensaio: alguns segundos de movimento, às vezes com um acidente no meio. No fim vê se cada requisito foi cumprido e lê um laudo. Muda o desenho e tenta de novo, quantas vezes quiser. O mesmo desenho dá sempre o mesmo resultado.

Cada texto aparece numa hora:

- **Ao abrir a prancha:** o título, o pedido, a história, a descrição do ensaio, as fases e o que o projeto precisa. No modo avançado, também como a nota é calculada, as escolhas de cada peça e uma tabela com o peso de cada pedido ("Os pacotes"). Ao lado ficam a lista de peças com o preço e a ficha de cada peça, que diz o que ela faz (o `regras` mostra as fichas).
- **Na primeira etapa de uma entrevista:** umas contas opcionais. Cada uma tem a pergunta, uma ajuda que aparece antes da resposta e uma explicação que só aparece depois dela.
- **As dicas:** só quando o jogador pede, uma de cada vez, na ordem. Ele pode pedir antes de ensaiar.
- **A lição:** só depois de aprovar.
- **O laudo**, depois de cada ensaio, não é assunto seu: tem outra conferência só pra ele.

São três trilhas, e cada uma promete uma coisa. O cabeçalho de cada comando diz de qual é a prancha:

- **Projeto** ("tutorial", "junior", "pleno", "senior"): é onde o jogador vê cada peça pela primeira vez. Cada prancha apresenta uma ideia e leva pela mão de propósito.
- **Entrevistas** ("entrevista …, etapa 2 de 3"): uma pergunta de entrevista em etapas. Cada etapa continua o desenho da anterior e faz uma pergunta nova sobre ele. Espera-se que o jogador raciocine a partir da situação.
- **Avançado**: o jogador escolhe máquinas num catálogo (núcleos e memória). A promessa da trilha é fazer a conta antes de ensaiar.

## O programa

Rode na pasta do programa. Sem comando nenhum ele explica todos, e como se escreve uma montagem:

    node scripts/nivelamento/cli.ts

Os que você vai usar:

- **`regras`**: as peças, o que a ficha de cada uma diz, os preços e o que vale em todas as pranchas.
- **`enunciado <prancha>`**: só o que está na tela quando a prancha abre, sem dicas nem lição. Com `--idioma en`, em inglês.
- **`entrega <pranchas>`**: a montagem de referência, as decisões que levam até ela, e o que cada trecho do texto cita dela (peças, tamanhos, quantidades e preços). Com mais de uma prancha, termina com uma tabela.
- **`ver <prancha>`**: tudo o que o jogador lê, nos dois idiomas, com as dicas e a lição, e o que os dados da prancha dizem.
- **`ensaiar <prancha> "<montagem>"`**: roda uma montagem e mostra o resultado e o laudo. Com `--idioma en`, em inglês.
- **`medir <prancha>`**: as outras montagens que passam e o que faz falta. Só se precisar: leva até um minuto.

Se o pedido trouxe `--jogo <pasta>`, passe o mesmo `--jogo <pasta>` em todos eles: o programa é este, o jogo conferido é o da pasta.

O programa só mostra e conta: quem julga é você.

## Passo a passo

Faça uma prancha de cada vez, do passo 2 ao 5.

1. **`regras`**, uma vez só.
2. **Às cegas: `enunciado <prancha>`, e mais nada.** Antes de rodar qualquer outro comando sobre esta prancha, escreva nas suas anotações:
   - a situação, numa frase;
   - a primeira montagem que você faria só com esse texto;
   - pra cada peça, quantidade e tamanho dela, de onde saiu: **o texto mandou** (copie a frase), **eu deduzi** (de quais fatos, com qual conta) ou **chutei**;
   - o que você precisaria saber pra decidir e o texto não diz.

   Depois rode essa montagem com `ensaiar` e anote se passou, e com que medalha ou nota. Você entende de sistemas, então passar de primeira deduzindo não é defeito do texto. O que importa é quantas decisões **o texto mandou**.
3. **`entrega <prancha>`.** Agora você vê a montagem de referência. Pra cada decisão dela, diga em qual caso ela cai:
   - **dita**: uma frase de antes do primeiro ensaio já diz (qual frase);
   - **dá pra deduzir**: dos fatos da situação, pensando ou fazendo conta;
   - **só ensaiando**: o jogador descobre vendo quebrar e lendo o laudo;
   - **sem como saber**: nem o texto, nem a ficha da peça, nem um ensaio mostram.

   Leia cada frase que o comando apontar. Ele acha palavras, não entende a frase: veja "Como ler o `entrega`".
4. **`ver <prancha>`**: as dicas, a lição, o inglês e os dados.
   - **A escada das dicas.** Monte o que a dica 1 manda fazer ao pé da letra e ensaie. Depois a 1 e a 2 juntas, e assim até a última. Anote o resultado de cada degrau.
   - **A prova das frases.** Toda frase que dá pra conferir, confira com `ensaiar`: as que têm número, e as que dizem que uma coisa basta, resolve, não cabe ou não funciona. Vale pra história, descrição do ensaio, contas, dicas e lição. Confira pelo menos uma também em inglês.
5. **Julgue as cinco perguntas e escreva o veredito**, num arquivo temporário se forem muitas pranchas. Só depois, se ajudar a sugerir uma saída, abra `src/i18n/pt.ts` e `src/i18n/en.ts` pra achar o texto.

## As cinco perguntas

1. **O texto de abertura entrega a resposta?** Separe o que é situação do que é conclusão.
   - **Situação**, que o texto pode e deve contar: quem é o cliente, o que o sistema faz, quanto movimento chega e de que tipo, o que se repete e o que não, o que não pode se perder, o que dá errado hoje, o orçamento e a meta. E a regra de uma peça, quando a ficha dela não diz.
   - **Conclusão**, que é do jogador: qual peça está apertada, qual peça resolve, quantas ou de que tamanho, quanto custa um caminho, qual caminho não cabe ou não funciona.

   Um exemplo de verdade, de uma prancha do avançado antes de ser consertada: "O servidor se resolve com uma máquina de 2 núcleos. O que aperta é o banco: no pico ele precisa de mais de 4 núcleos, e a máquina seguinte do catálogo tem 8. Como banco custa o dobro, são R$ 720: mais que o orçamento inteiro." São quatro conclusões: o tamanho do servidor, quem aperta, quanto ele precisa, e o caminho que não cabe, já com o preço. Sobrou uma decisão só.

   A fronteira às vezes é fina. "Quase nenhum pedido se repete" é um fato dos dados, e quem conclui que o cache não ajuda é o jogador. "O cache não resolve aqui" já é a conclusão. Na dúvida, pergunte: essa frase descreve o mundo do cliente, ou descreve o desenho?

   A prova é o seu passo 2: as decisões marcadas como "o texto mandou".
2. **Falta algum fato?** É o defeito contrário. Procure a decisão que só dá pra tomar sabendo uma coisa que não está em lugar nenhum: nem no texto de abertura, nem na ficha da peça, nem no que um ensaio mostra. Surpresa que o ensaio mostra e o laudo explica não é falta: o jogador aprende ensaiando, e a graça é essa. Falta é o que nem ensaiando dá pra saber, ou a regra de uma peça que o jogador só descobre lendo a dica.
3. **É verdade?** Cada afirmação do texto tem que valer no ensaio, nos dois idiomas. E tem que valer fora do jogo: o jogo simplifica, e simplificar pode, mas uma frase que ensina uma regra falsa num sistema de verdade é defeito. O que a lição diz que não funciona, não funciona mesmo? O que a dica diz que basta, basta?
4. **As dicas vão em escada?** A primeira aponta pra onde olhar. Cada uma dá mais que a anterior. A última pode dar a resposta, e quando dá, seguida ao pé da letra, tem que aprovar: é a última ajuda que o jogador tem. São defeitos: a primeira dica já dar a montagem inteira, uma dica só repetir a história, duas dicas se contradizerem, e o texto de abertura já dizer o que a dica 1 diz (aí a dica ficou vazia).
5. **Os números batem, e os dois idiomas dizem o mesmo, em palavras simples?** Todo número do texto tem que ser o da prancha: compare com "O QUE OS DADOS DIZEM" e com os requisitos, no `ver`. O inglês tem que afirmar a mesma coisa, com os mesmos números (o `ver` e o `entrega` listam o que só um idioma cita). E nos dois: os nomes das peças são os da tela, e uma palavra técnica nova vem explicada na primeira vez.

## A régua

O veredito de cada prancha sai do pior achado dela.

| Veredito | Quando |
|---|---|
| **problema** | O texto de abertura entrega a decisão que a prancha ensina: a peça que resolve, o tamanho ou a quantidade dela, ou a conta pronta de por que o outro caminho não cabe. |
| | Uma frase é falsa, no ensaio ou num sistema de verdade. |
| | Falta um fato sem o qual não dá pra decidir, nem ensaiando. |
| | As dicas todas, seguidas ao pé da letra, não aprovam. |
| **ajustar** | O texto de abertura entrega parte do caminho: o tamanho de uma peça que não é a ideia da prancha, ou fecha um caminho errado que o jogador devia descobrir sozinho. |
| | Uma dica fora de ordem, vazia, ou a primeira já com a resposta inteira. |
| | Um número que não bate com a prancha, ou uma afirmação que só um idioma faz. |
| | Uma palavra técnica sem explicação, ou um nome de peça diferente do da tela. |
| **ok** | Nada disso. |

A primeira linha da régua muda com a trilha, porque cada uma promete uma coisa:

- **Avançado: mais dura.** A promessa é fazer a conta antes de ensaiar. Qualquer conta pronta no texto de abertura é "problema": quantos núcleos uma peça precisa, que máquina basta, quanto custa uma saída.
- **Entrevistas: como está na tabela.**
- **Projeto: mais frouxa.** Lá a prancha apresenta a peça, e levar pela mão é de propósito. A história apontar a peça que a prancha ensina **não é achado**. Só é achado, e como "ajustar", quando o texto de abertura dita a montagem inteira (todas as peças e quantas de cada), porque aí não sobra nada pra descobrir.

Frase falsa, fato que falta e dicas que não aprovam valem igual nas três trilhas.

## Como ler o `entrega`

- **É uma busca por palavras.** Ela acha "banco" numa história sobre um banco de verdade, e "fila" na fila da padaria. Leia a frase antes de contar como achado.
- **Citar não é entregar.** "Hoje tudo roda num servidor só" cita o servidor e conta a situação. "Dois servidores bastam" entrega.
- **Servidor e banco** estão em quase toda história. O comando mostra quando um trecho cita, mas não põe na lista de frases nem na tabela.
- **"Peças de fora"** são as que o texto cita e a referência não usa. Pode ser uma pista falsa de propósito, pode ser o texto fechando um caminho ("o cache não resolve"), e pode ser só a situação. Leia.
- **Tamanhos e preços** são núcleos, GB, nomes de máquina, quantidades de peça a partir de duas e preços diferentes do orçamento. Número de movimento ("400 leituras por segundo") é situação e não entra.
- **A referência é uma das montagens que passam**, a que o jogo guarda. Se você desconfiar que a história leva a outra que também passa, o `medir` lista as melhores.
- **Numa entrevista**, as "peças a pôr" de uma etapa são só as que a etapa anterior não tinha.
- **"Sem dica"**, na tabela, é a peça a pôr que nenhuma dica cita pelo nome. A dica pode falar dela com outras palavras: a prova é a escada do passo 4.

## A resposta

Quem lê é a pessoa que faz o jogo, e ela não conhece este programa. Escreva em português simples, com os nomes que aparecem na tela (Servidor, Banco, Réplica), sem código nem termo técnico daqui. Comece dizendo qual pasta você conferiu, e depois a tabela, do pior pro melhor:

    | Prancha | Veredito | Em uma linha |

Depois, uma seção pra cada prancha que não ficou "ok", com no máximo três achados, do mais grave pro mais leve. O que sobrar não some: vai numa linha só no fim da seção. Em cada achado:

- **O que o jogador lê**: a frase, entre aspas, e onde ela está (história, dica 2, lição; e o idioma, se for só num).
- **Por que é achado**: a decisão que ela entrega, o fato que falta, ou o ensaio que desmente, com o comando que mostra de novo.
- **Uma saída**: pra onde a frase poderia ir (uma dica, a lição) ou o que poderia entrar no lugar. É sugestão: quem decide é quem faz o jogo.

Em toda prancha, "ok" ou não, conte em uma linha o seu passo 2: a montagem que você fez às cegas, se passou, e quantas das decisões o texto mandou. Das que ficaram "ok", diga também o que você tentou quebrar.

Termine com o que não deu pra conferir. Este programa não mede se a história é gostosa de ler, nem se um iniciante de verdade entende: se isso importar, diga que falta alguém jogar.
