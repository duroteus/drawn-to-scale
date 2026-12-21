# Drawn to Scale

[English](README.md) | **Português**

Um jogo de projeto de sistemas que roda inteiro no navegador. Cada fase (uma _prancha_) traz um pedido do cliente, um conjunto de peças e um ensaio de carga. Você monta a arquitetura ligando as peças, roda o ensaio, vê os pedidos percorrendo o desenho e recebe um laudo dizendo onde quebrou.

![Um ensaio em andamento: o servidor único lotou e começou a recusar pedidos](docs/ensaio.jpg)

Quando o projeto reprova, o revisor marca a lápis vermelho a peça onde os pedidos se perderam. As anotações ficam no desenho enquanto você conserta.

![O laudo: carimbo de reprovado e a peça que recusou pedidos circulada em vermelho](docs/laudo.jpg)

## Rodar

```bash
npm install
npm run dev      # abre em http://localhost:5173
npm test         # testes do motor e das pranchas
npm run build    # gera o site estático em dist/
```

Não tem servidor nem banco: é um site estático. O progresso e os desenhos ficam no `localStorage` do navegador (chave `prancheta:v1`).

## Soluções e conta (opcional)

Nas pranchas do projeto e nas entrevistas não há ranking nem disputa. Cada prancha aprovada ganha uma medalha contra o próprio jogo (veja "Como se joga"), e quem entra com o GitHub ganha duas coisas:

- **As soluções dos outros.** Depois de resolver uma prancha, dá pra ver quanto custaram as soluções de todo mundo (um histograma, com a sua marcada) e como elas foram desenhadas. Desenhos iguais aparecem uma vez só, com quantas pessoas chegaram neles. Como copiar não tira nada de ninguém, trapacear não compensa.
- **O progresso na conta.** O que foi jogado num aparelho continua no outro. Ao entrar, o progresso do aparelho e o da conta se juntam: nenhuma aprovação se perde, e em cada prancha fica a mais barata.

No modo avançado é diferente: lá a medalha sai da posição entre as notas de quem jogou (veja "Modo avançado").

Sem entrar, o jogo é o mesmo. E num build sem o login configurado, essa parte simplesmente não existe.

**Como é feito.** O login é com o GitHub, feito pelo próprio site, sem serviço no meio (`server/auth.ts`). O site só pede os dados públicos da pessoa (id, nome e foto), não guarda o token do GitHub e mantém a sessão num cookie assinado que o JavaScript da página não lê. O banco é um Postgres ([Neon](https://neon.com), em produção) e o resto é a API do próprio site: funções da Vercel em `api/`, com o código em `server/api.ts`. O navegador nunca fala com o banco.

**Como o custo é conferido.** O navegador nunca manda custo nem resultado: manda só o desenho. A rota `/api/submit` roda o ensaio de novo, com o mesmo motor do jogo, e grava o que ela mesma calculou. Como o ensaio é determinístico, não dá pra mandar um resultado inventado, e desenho que não vale pra prancha (peça a mais, ligação proibida) é recusado. Quem é quem sai da sessão, conferida no servidor, e pedidos que mudam algo só valem vindos do próprio site. Cada pessoa pode mandar até 10 soluções por minuto. O desenho de outra pessoa só sai do servidor pra quem já resolveu a mesma prancha.

Cada solução guarda a versão da prancha (`levelVersion` em `src/game/score.ts`). Se uma prancha mudar (tráfego, requisitos, preço das peças), a galeria dela recomeça, e desenhos antigos não se misturam com os novos.

**O pacote da API.** As funções rodam `api/_lib/server.js`, que é o `server/api.ts` empacotado junto com o motor do jogo. Ele vai pro repositório, porque o compilador das funções da Vercel não entende os imports com `.ts` do projeto. Depois de mudar o servidor, o motor ou as pranchas, rode `npm run build:api`; o `npm test` acusa se ele ficar desatualizado.

### Rodar localmente

Precisa do Docker. No desenvolvimento, o próprio `npm run dev` responde `/api/*` com o código de `server/api.ts`.

```bash
npm run db:start     # sobe um Postgres no Docker (porta 64432)
npm run db:migrate   # cria as tabelas (roda as migrations de db/migrations)
DEV_AUTH=1 VITE_DEV_USER=ana npm run dev   # entra como "ana", sem GitHub
npm run db:stop
```

O `.env.development.local` (fora do repositório) precisa de `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:64432/drawn`. Com `DEV_AUTH=1`, o servidor aceita quem o navegador disser que é (pelo cabeçalho `x-dev-user`): isso só funciona fora da Vercel e serve pra testar a galeria com vários jogadores sem conta de verdade. Pra testar o login de verdade, crie um segundo OAuth App no GitHub com a callback `http://localhost:5173/api/auth/callback` (troque a porta se usar outra) e ponha `GITHUB_CLIENT_ID` e `GITHUB_CLIENT_SECRET` dele no `.env.development.local`, sem `DEV_AUTH`.

### Pôr no ar

1. Na Vercel, em **Storage**, crie um banco **Neon**. Ele já põe a `DATABASE_URL` no projeto.
2. Crie as tabelas: `DATABASE_URL=<a do Neon> npm run db:migrate`. O mesmo comando serve depois, a cada mudança no banco: ele roda só as migrations que o banco ainda não tem.
3. No GitHub, em **Settings → Developer settings → OAuth Apps → New OAuth App**, crie um app com a **Homepage URL** `https://www.drawntoscale.dev` e a **Authorization callback URL** `https://www.drawntoscale.dev/api/auth/callback`. Depois, gere um **client secret**. O login funciona só no endereço da callback.
4. Na Vercel, em **Environment Variables**: `GITHUB_CLIENT_ID` e `GITHUB_CLIENT_SECRET` (este como Secret). Se o site tiver outro endereço além de `drawntoscale.dev`, ponha todos em `APP_ORIGINS`, separados por vírgula.
5. Faça o deploy de novo: o build vê as duas variáveis e liga a parte online.

### Contar visitas

Na Vercel, o site conta as visitas com o **Web Analytics**: visitantes, páginas vistas, país, origem e aparelho, sem cookies. Ligue em **Analytics** no projeto e faça o deploy de novo. Um build feito em qualquer outro lugar fica sem o contador.

### Mudar o banco

Toda mudança no banco é um arquivo SQL novo em `db/migrations`, com o número seguinte: `002_o_que_muda.sql`, `003_...`. O banco anota, na tabela `migrations`, quais já rodaram, e `npm run db:migrate` roda só as que faltam, cada uma numa transação (ou entra inteira, ou é desfeita).

Migration que já rodou não se edita: o comando compara o arquivo com o que o banco guardou e recusa se mudou. Pra corrigir, crie outra.

## Apoie o projeto

No índice de pranchas e no fim do jogo aparece um convite discreto pra doar. Ele só existe se o build tiver as variáveis:

- `VITE_DONATE_PIX`: o "Pix copia e cola" gerado no app do banco (de chave aleatória e sem valor fixo). O jogo desenha o QR code a partir dele; no celular, mostra o botão de copiar o código. Também aceita só a chave.
- `VITE_DONATE_URL`: uma página de doação pra quem está fora do Brasil (Ko-fi, Buy Me a Coffee…).

Configure as duas no serviço que hospeda o site.

### Cartão sem sair do jogo

Com uma conta no Stripe, o botão do cartão abre o formulário de pagamento num diálogo, em vez de mandar o jogador pra outra página. A pessoa escolhe o valor (em reais ou em dólares) e o Checkout embutido do Stripe recebe o cartão: o jogo nunca vê os dados dele. Precisa de mais duas variáveis:

- `VITE_STRIPE_PUBLISHABLE_KEY`: a chave pública (`pk_…`), usada pelo navegador.
- `STRIPE_SECRET_KEY`: a chave secreta (`sk_…`), usada só pelo servidor (`server/donate.ts`) pra criar a sessão de pagamento. Nunca vai pro repositório.

Sem elas, o botão volta a abrir a `VITE_DONATE_URL`. Os valores oferecidos e os limites ficam em `src/online/donation.ts`. A rota limita quantas sessões o mesmo endereço pode abrir, usando o mesmo banco da galeria: por isso precisa também da `DATABASE_URL`.

## Idiomas

O jogo existe em português e em inglês, e abre sozinho no idioma certo:

1. `?lang=en` ou `?lang=pt` no endereço manda mais que tudo. Serve pra mandar um link já num idioma.
2. Depois vale o que a pessoa escolheu na chave **PT / EN** do carimbo, que fica guardado no navegador (chave `prancheta:lang`).
3. Sem nenhum dos dois, é automático: **português pra quem está no Brasil, inglês pro resto do mundo.**

"Estar no Brasil" sai do fuso horário do aparelho (`America/Sao_Paulo`, `America/Manaus` e os outros fusos brasileiros). Como o jogo é só arquivo estático, não há servidor pra olhar o IP, e o fuso responde a mesma pergunta sem mandar dado nenhum pra fora. Duas consequências práticas:

- Pra ver a versão em inglês daqui do Brasil, use `?lang=en` ou a chave PT / EN. VPN não muda o fuso do aparelho, então não muda o idioma.
- Navegador que esconde o fuso (informa sempre UTC) cai no idioma do próprio navegador: `pt-BR` abre em português, o resto em inglês.

Se um dia o site for servido por uma plataforma que informa o país do visitante (Vercel, Cloudflare), dá pra trocar o fuso por esse dado em `src/i18n/locale.ts` sem mexer em mais nada.

Os textos ficam em `src/i18n/`, um arquivo por idioma (`pt.ts`, `en.ts`), os dois no formato de `Messages` (`types.ts`). O motor não tem texto nenhum: ele devolve códigos e números, e cada idioma monta a frase do jeito dele, com o gênero, o plural e o artigo certos. Pra acrescentar um idioma, crie o arquivo dele, registre em `src/i18n/index.ts` e em `LOCALES` (`detect.ts`). O compilador acusa o texto que faltar, e `npm test` confere o resto (lista com tamanho diferente, texto esquecido sem traduzir, frase quebrada com os dados de um ensaio de verdade).

## Como se joga

1. Leia o pedido e os requisitos na coluna da esquerda.
2. Clique numa peça da lista pra acrescentar à folha, ou arraste até onde quiser.
3. Ligue duas peças puxando da bolinha ao lado de uma até a outra. O sentido certo do fio sai sozinho, e se as peças não se ligam o jogo explica por quê.
4. A partir da prancha 2, servidor, banco e réplica têm tamanho de máquina (P, M, G). Selecione a peça e escolha o tamanho na coluna da esquerda: cada degrau dobra as vagas, mas o preço sobe mais rápido que isso.
5. Rode o ensaio. Dá pra pausar, mudar a velocidade, pular de evento em evento e arrastar a linha do tempo.
6. No fim sai o laudo. Aprovou, abre a próxima prancha. Fechou a última de um nível, sobe pro seguinte.
7. Toda prancha aprovada ganha uma medalha: ouro se custou o mínimo que se conhece pra ela, prata até 20% acima disso, bronze se só passou. Os mínimos ficam em `src/game/medals.ts`, e `par.test.ts` refaz a busca que achou cada um.

Atalhos: `Ctrl/⌘+Z` desfaz, `Ctrl/⌘+Shift+Z` refaz, `Delete` tira a peça ou o fio selecionado, setas movem a peça em foco, `+` e `−` trocam o tamanho da máquina selecionada. No ensaio: espaço pausa, setas pulam entre eventos, `Esc` volta ao desenho.

## As pranchas

São onze, em quatro níveis. Cada nível traz peças novas, e só abre depois do anterior.

| Nível | Nº | Prancha | O que ensina |
| --- | --- | --- | --- |
| Tutorial | 1 | No ar | As três camadas: quem pede, servidor, banco |
| | 2 | Máquina maior | Escala vertical: trocar por uma máquina maior, e o preço disso |
| Júnior | 3 | Saiu no jornal | Escala horizontal com balanceador; o banco cresce na vertical |
| | 4 | Pane às seis | Folga pra perder um servidor (N+1); máquina grande não é redundância |
| Pleno | 5 | Cardápio na ponta da língua | Cache na frente do banco (mais barato que um banco maior) |
| | 6 | Nota fiscal | Fila e workers pra trabalho lento |
| | 7 | Foto de pão em 4K | CDN pra arquivo estático |
| Sênior | 8 | O banco tropeçou | Réplica e failover, num sistema montado do zero pra aguentar o pico |
| | 9 | Robô na porta | Limitador de taxa: recusar na entrada o excesso de um robô |
| | 10 | O parceiro travou | Disjuntor: um serviço de fora lento não pode travar o site inteiro |
| | 11 | Dia das Mães | Tudo junto, com orçamento justo |

Os tamanhos de máquina custam: servidor R$ 100 / 220 / 500, banco R$ 200 / 440 / 1.000, réplica R$ 160 / 350 / 800 (`SIZE_COSTS` em `src/engine/pieces.ts`). O balanceador manda pra cada servidor na proporção do tamanho dele.

![A última prancha resolvida, no meio do ensaio](docs/completo.jpg)

## Entrevistas

Casos clássicos de entrevista de projeto de sistemas, em etapas. Ficam no índice de pranchas, numa seção própria, e estão sempre abertos (o recomendado é jogar depois do nível pleno).

Cada caso segue o roteiro de uma entrevista: o enunciado com os números, **as contas** (estimar pedidos por segundo e espaço antes de desenhar; o jogo confere se ficou na ordem de grandeza certa), o desenho e as **perguntas de seguimento**. As etapas dividem o mesmo desenho: a resposta de uma é o começo da próxima. Toda peça está liberada, como num quadro branco, e quem aperta é o orçamento. No ensaio, cada pedido vale 50 de verdade (`INTERVIEW_SCALE`).

| Caso | Etapas |
| --- | --- |
| Encurtador de links | O básico (balanceador e servidores sem estado) · Um link viralizou (cache e chave quente) · O banco caiu (réplica e failover) |
| Notificações | O básico (trabalho lento vai pra fila) · A campanha (a fila absorve o pico) · Um worker caiu (a tarefa volta pra fila) |
| Upload de vídeo | O básico (CDN pra assistir, fila pra enviar) · Um vídeo viralizou (CDN e cache) · Um servidor caiu (folga pra perder um) |

Pra criar um caso: as etapas em `CASES` e as contas em `ESTIMATES` (`src/game/levels.ts`), os textos em `levels` e `cases` dos dois idiomas, e a solução de referência de cada etapa em `src/game/solutions.ts`. Cada sistema dá o nome dele aos pedidos (no encurtador, "acesso" e "link novo"), e a narração e o laudo usam esse nome.

## Modo avançado

Abre pra quem aprovou as onze pranchas. São desafios soltos, cada um de um cliente diferente, em que dá pra fazer a conta antes de testar:

- **Catálogo de máquinas.** No lugar dos tamanhos P, M e G, servidor, banco, cache e worker rodam numa máquina escolhida num catálogo: três famílias (geral, computação e memória), de 1 a 8 núcleos. Cada núcleo atende um pacote por vez, e todo pacote dentro da máquina ocupa memória.
- **Pacotes com peso.** Cada prancha diz o tamanho (MB) e a memória de cada tipo de pedido. A ficha técnica, dentro do jogo, traz o catálogo e quanto um núcleo de cada peça dá conta.
- **Pedidos em rajada.** Em algumas pranchas os pedidos chegam em lotes, e quem tem núcleo livre responde na hora.
- **Algoritmo do balanceador.** O jogador escolhe como o balanceador distribui os pedidos: rodízio, rodízio ponderado (pelos núcleos) ou menos conexões.
- **Nota.** O projeto aprovado ganha uma nota de 0 a 100. O tempo de resposta e o custo viram pontos (no limite da prancha vale 0, na metade dele vale 50), e cada prancha diz quanto cada um pesa (`src/game/points.ts`).

| Nº | Prancha | Tempo · custo | O que ensina |
| --- | --- | --- | --- |
| 1 | Laboratório de fotos | 30 · 70 | Dimensionar pela conta: núcleos e memória, com as fotos chegando em álbuns |
| 2 | Portão de embarque | 70 · 30 | Folga é tempo de resposta: consultas em rajada e um servidor que cai |
| 3 | Dia de matrícula | 40 · 60 | Máquinas de tamanhos diferentes: rodízio simples contra ponderado |
| 4 | Último dia | 50 · 50 | Pedidos leves e pesados misturados: rodízio contra menos conexões |
| 5 | Deploy de sexta | 50 · 50 | Um servidor que erra rápido: o ponto fraco do menos conexões |

**Medalha pela posição.** Aqui a medalha sai da comparação com o que as outras pessoas mandaram: ouro pros 10% de maior nota (o primeiro lugar sempre leva), prata até 35% e bronze pro resto que passou (`src/game/rank.ts`). Ela pode mudar quando alguém manda coisa melhor. A galeria dessas pranchas mostra a classificação com as notas e não mostra os desenhos. Uma solução de referência do jogo aparece como marca na lista, sem ocupar lugar. No perfil, aberto pelo campo Desenhista do carimbo, quem entrou vê a nota, a posição e a medalha atual em cada desafio.

Pra criar uma prancha avançada: um item em `ADVANCED` (`src/game/levels.ts`) com os pacotes (`packets`) e os pesos (`weights`), os textos nos dois idiomas, a solução de referência e testes que travem o que ela promete (veja `src/game/points.test.ts` e `src/game/balance.test.ts`).

## Como está organizado

```
src/
  engine/     o motor, sem React nem navegador (roda em Node, é o que os testes usam)
    pieces.ts     números de cada peça e quem pode chamar quem
    simulate.ts   simulação por eventos discretos de um ensaio inteiro
    evaluate.ts   mede os requisitos e agrupa as causas das falhas
    design.ts     regras de edição do desenho (ligar, mover, marcar, validar)
  game/       o conteúdo, sem texto
    levels.ts     as pranchas, como dados
    points.ts     a nota das pranchas do modo avançado
    rank.ts       a medalha pela posição entre as notas
    solutions.ts  soluções de referência (só os testes usam)
    catalog.ts    onde cada peça pousa na folha e em que ordem aparece na lista
  online/     login (GitHub), galeria de soluções, classificação, perfil e progresso na conta; desligado sem o login
  i18n/       tudo que o jogo diz, em cada idioma
    detect.ts     a regra de qual idioma abrir
    locale.ts     o idioma em uso e a troca pela chave PT / EN
    types.ts      o formato que todo idioma tem que entregar
    pt.ts, en.ts  os textos: interface, pranchas, narração do ensaio, laudo
  state/      estado do jogo e relógio da reprodução, fora do React
  ui/         os componentes e o desenho dos pedidos em canvas
    art.tsx       as miniaturas das peças, desenhadas em SVG
  styles/     o CSS
server/       a API do site (galeria, progresso, envio de soluções), em TypeScript
api/          as funções da Vercel; _lib/server.js é o server/ empacotado (npm run build:api)
db/           as migrations do banco, numeradas (001_inicial.sql, 002_...)
```

A ideia central: `simulate()` calcula o ensaio inteiro de uma vez e devolve um registro (cada trecho de viagem de cada pedido, o estado das peças a cada 100 ms, os eventos narrados). A interface só reproduz esse registro. Por isso dá pra voltar no tempo e acelerar sem recalcular nada, e por isso os testes conseguem provar que cada prancha tem solução sem abrir um navegador.

## Criar uma prancha

1. Acrescente o `id` em `LEVEL_IDS` e um item em `LEVELS` (`src/game/levels.ts`): o nível (`tier`), o desenho inicial, o tráfego, o que quebra no meio, os requisitos, as peças disponíveis e se dá pra trocar o tamanho das máquinas (`resize`).
2. Escreva os textos dela em `src/i18n/pt.ts` e `src/i18n/en.ts`, dentro de `levels`: título, briefing, um rótulo pra cada fase do roteiro, três dicas e a lição. O compilador reclama enquanto faltar em algum idioma.
3. Escreva a solução de referência em `src/game/solutions.ts`.
4. Rode `npm test`. Os testes de `levels.test.ts` conferem, pra toda prancha, que o desenho inicial reprova, que a solução passa dentro do estoque e do orçamento e que ela não depende de sorte no tráfego.

Os textos das pranchas citam os números das peças direto de `SPECS`, pra não ficarem diferentes do que o motor simula.

## Criar uma peça

1. Números em `SPECS` e ligações permitidas em `CAN_CALL` (`src/engine/pieces.ts`).
2. O comportamento dela ao receber uma chamada, em `simulate.ts`.
3. Nome, descrição e as frases de falha dela em `src/i18n/pt.ts` e `en.ts`; lugar na folha em `src/game/catalog.ts`; miniatura em `src/ui/art.tsx`.
4. Ponha a peça depois das outras em `SPECS`, fora de `CLASSIC_KINDS`: assim ela só entra na versão das pranchas que usam ela, e a galeria das outras não recomeça (`levelVersion` em `src/game/score.ts`; um teste em `src/engine/senior.test.ts` confere as pranchas que já estão no ar).

## Licença

O código é software livre, sob a [GNU AGPL v3](LICENSE): você pode usar, estudar, modificar e compartilhar, desde que a versão modificada continue aberta sob a mesma licença, inclusive quando só roda num servidor.

O nome "Drawn to Scale", as ilustrações e os textos das pranchas não entram nessa licença: todos os direitos reservados. Veja [NOTICE.md](NOTICE.md#em-português).
