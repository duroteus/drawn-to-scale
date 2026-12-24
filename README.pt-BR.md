# Drawn to Scale

[English](README.md) | **Português**

[**Jogar no navegador**](https://www.drawntoscale.dev/?lang=pt) · [Ver demonstração](public/demo.gif) · [Rodar localmente](#rodar)

Um jogo de projeto de sistemas. Cada fase (uma _prancha_) traz um pedido do cliente, um conjunto de peças e um ensaio de carga. Você monta a arquitetura, roda o ensaio e acompanha os pedidos pelo desenho.

[11 pranchas do projeto](#as-pranchas) · [5 entrevistas](#entrevistas) · [10 desafios avançados](#modo-avançado)

![Na prancha Saiu no jornal, o único servidor lotou e começou a recusar pedidos](docs/ensaio.jpg)

O laudo mostra o que deu errado. Quando o projeto reprova, o revisor circula a lápis vermelho o ponto onde os pedidos se perderam ou demoraram. As marcas ficam na prancheta até você alterar o projeto.

![O laudo marca os 147 pedidos recusados pelo servidor A](docs/laudo.jpg)

Dá pra jogar sem conta. Depois da primeira visita, a versão publicada também funciona sem internet. Em aparelhos compatíveis, use **Instalar** no carimbo da prancha. Dá pra compartilhar o jogo pelo carimbo e o resultado pelo laudo de aprovação.

## Como se joga

O tutorial interativo acompanha as duas primeiras pranchas. Dá pra pular e depois treinar numa cópia pelo menu **Pranchas → Rever tutorial**, sem perder o seu desenho.

1. **Monte o sistema.** Leia o pedido do cliente e os requisitos. Toque numa peça da lista pra colocá-la na prancheta ou arraste até onde quiser.
2. **Ligue as peças.** Toque na bolinha de uma peça e depois na outra, ou arraste o fio entre elas. O jogo escolhe o sentido e explica ligações inválidas. Pra inserir uma peça no caminho, solte-a sobre um fio que acendeu.
3. **Ajuste o desenho.** Selecione um fio e use o × pra desligá-lo. Arraste uma peça até a lixeira pra removê-la. As que já vieram no projeto podem ser movidas e religadas, mas ficam na folha.
4. **Dimensione as máquinas.** A partir da segunda prancha, selecione um servidor, banco ou réplica pra escolher P, M ou G. Cada salto dobra o número de vagas e custa mais que o dobro.
5. **Rode o ensaio.** Pause, mude a velocidade ou arraste a linha do tempo. Leia o laudo pra entender as perdas. A aprovação libera a próxima prancha.

| No teclado | Ação |
| --- | --- |
| Setas com a peça em foco | Mover a peça |
| `L` na peça, setas e `Enter` | Escolher um destino compatível e ligar. `Esc` cancela |
| `Delete` ou `Backspace` | Tirar a peça ou o fio selecionado |
| `+` e `−` | Trocar o tamanho da máquina selecionada |
| `Ctrl/⌘ + Z` e `Ctrl/⌘ + Shift + Z` | Desfazer e refazer |
| Espaço, `←` / `→` e `Esc` no ensaio | Pausar ou continuar, pular entre eventos e voltar ao desenho |

### Medalhas do projeto e das entrevistas

O **ouro** exige respeitar o custo de referência e, quando a prancha define uma meta de atendimento pro ouro, alcançá-la também. Essa meta costuma ser de 99% e pode ser mais exigente que a aprovação. Entre as outras soluções aprovadas, as que custam até 20% acima da referência levam **prata** e as demais levam **bronze**. Os valores ficam em [medals.ts](src/game/medals.ts).

## As pranchas

O projeto PãoJá tem onze pranchas em quatro níveis. Você avança na ordem da tabela.

| Nível | Nº | Prancha | O que ensina |
| --- | --- | --- | --- |
| Tutorial | 1 | No ar | As três camadas: quem pede, servidor, banco |
| | 2 | Máquina maior | Escala vertical: trocar por uma máquina maior, e o preço disso |
| Júnior | 3 | Saiu no jornal | Escala horizontal com balanceador e um banco maior |
| | 4 | Pane às seis | Redundância pra perder um servidor (N+1) |
| Pleno | 5 | Cardápio na ponta da língua | Cache na frente do banco (mais barato que um banco maior) |
| | 6 | Nota fiscal | Fila e workers pra trabalho lento |
| | 7 | Foto de pão em 4K | CDN pra arquivo estático |
| Sênior | 8 | O banco tropeçou | Réplica e failover quando o banco cai no pico |
| | 9 | Robô na porta | Limitar o robô sem barrar os clientes no pico |
| | 10 | O parceiro travou | Usar um disjuntor pra proteger as consultas quando o pagamento trava |
| | 11 | Dia das Mães | Segurar o pico, terminar as notas fiscais e perder um servidor sem estourar o orçamento |

O custo mensal pra P, M e G é de R$ 100 / 220 / 500 por servidor, R$ 200 / 440 / 1.000 por banco e R$ 160 / 350 / 800 por réplica (`SIZE_COSTS` em `src/engine/pieces.ts`). O balanceador distribui os pedidos na proporção do tamanho de cada servidor.

<details>
<summary>Ver uma solução da última prancha durante o ensaio</summary>

![Dia das Mães com CDN, balanceador, servidores, cache, banco, fila e workers](docs/completo.jpg)

</details>

## Entrevistas

Cada uma das seis entrevistas começa liberada no índice de pranchas. Você desenha a solução com as peças e o orçamento disponíveis. A aprovação abre a próxima etapa do caso com o mesmo desenho e um novo problema. Cada pedido no ensaio representa 50 pedidos reais (`INTERVIEW_SCALE`).

Na primeira etapa, **Fazer as contas** abre um treino opcional, sem nota. Estime o tráfego e o armazenamento com os dados do enunciado. **Como faço essa conta?** mostra o caminho. Preencha uma ou mais respostas e escolha **Conferir**. Vale de metade até o dobro da referência. Abra a correção pra ver a conta completa ou use **Rever as contas** pra voltar depois.

![Folha de Notificações com uma estimativa conferida e a dica da segunda conta aberta](docs/contas.jpg)

| Caso | Etapas |
| --- | --- |
| Encurtador de links | O básico (balanceador e servidores sem estado) · Um link viralizou (cache e chave quente) · O banco caiu (réplica e failover) |
| Notificações | O básico (trabalho lento vai pra fila) · A campanha (a fila absorve o pico) · Um worker caiu (a tarefa volta pra fila) |
| Upload de vídeo | O básico (CDN pra assistir, fila pra enviar) · Um vídeo viralizou (CDN e cache) · Um servidor caiu (folga pra perder um) |
| Loja em promoção | O básico (três pedidos, três caminhos) · A promoção (cache pro que se repete, fila pro que demora) · Tudo junto (réplica, limitador e disjuntor: a última etapa pede os doze tipos de peça) |
| Feed de rede social | O básico (leitura que não se repete: réplica, e não cache) · Alguém famoso posta (fila pras entregas, cache pra postagem que todo mundo abre) · O banco cai no meio da entrega (segunda réplica, e os workers ligados nela) |
| API pública | O básico (cada cobrança prende a vaga esperando a operadora do cartão) · Um cliente em laço (limitador como cota por cliente, cache pras consultas que se repetem) · A operadora engasga (disjuntor, e o aplicativo tentando de novo com pausas que dobram) |

## Modo avançado

Depois de aprovar as onze pranchas do projeto, você libera o primeiro de dez desafios. Cada um tem um cliente diferente e libera o próximo quando você passa.

- **Catálogo de máquinas.** No lugar dos tamanhos P, M e G, servidor, banco, réplica, cache e worker rodam numa máquina escolhida num catálogo: três famílias (geral, computação e memória), de 1 a 8 núcleos. Cada núcleo atende um pacote por vez, e todo pacote dentro da máquina ocupa memória.
- **Pacotes com peso.** Cada prancha diz o tamanho (MB) e a memória de cada tipo de pedido. A ficha técnica, dentro do jogo, traz o catálogo e quanto um núcleo de cada peça dá conta.
- **Pedidos em rajada.** Em algumas pranchas os pedidos chegam em lotes, e quem tem núcleo livre responde na hora.
- **Algoritmo do balanceador.** O jogador escolhe como o balanceador distribui os pedidos: rodízio, rodízio ponderado (pelos núcleos) ou menos conexões.
- **Pedidos repetidos.** Em duas pranchas, o jogador também escolhe quem repete um pedido: o que o aplicativo faz quando fica sem resposta (tenta na hora, não tenta de novo ou espera cada vez mais) e quem busca a cópia nova quando a do cache vence.
- **Nota.** O projeto aprovado ganha uma nota de 0 a 100. O tempo de resposta (p95) e o custo viram pontos (no limite da prancha vale 0, na metade dele vale 50), e cada prancha diz quanto cada um pesa (`src/game/points.ts`).

| Nº | Prancha | Tempo · custo | O que ensina |
| --- | --- | --- | --- |
| 1 | Laboratório de fotos | 30 · 70 | Dimensionar pela conta: núcleos e memória, com as fotos chegando em álbuns |
| 2 | Portão de embarque | 70 · 30 | Folga é tempo de resposta: consultas em rajada e um servidor que cai |
| 3 | Dia de matrícula | 40 · 60 | Máquinas de tamanhos diferentes: rodízio simples contra ponderado |
| 4 | Último dia | 50 · 50 | Pedidos leves e pesados misturados: rodízio contra menos conexões |
| 5 | Deploy de sexta | 50 · 50 | Um servidor que erra rápido: o ponto fraco do menos conexões |
| 6 | Saiu o resultado | 30 · 70 | Insistir também é carga: a tempestade de retentativas num banco lento |
| 7 | Placar da final | 45 · 55 | A cópia do cache vence pra todo mundo junto: quem busca a nova, e o que os outros recebem |
| 8 | Cadê minha encomenda | 30 · 70 | Réplica ou banco maior: a leitura se divide pelos núcleos, a gravação fica toda no principal |
| 9 | Fechamento do mês | 30 · 70 | O gargalo é a memória, não o núcleo: quem segura pedido esperando pede memória, e a família certa custa menos |
| 10 | Caminhão das seis | 20 · 80 | A fila como amortecedor: o servidor do tamanho do pico, os workers do tamanho do prazo |

**Medalha pela posição.** Aqui a medalha sai da comparação com o que as outras pessoas mandaram: ouro pros 10% de maior nota (o primeiro lugar sempre leva), prata até 35% e bronze pro resto que passou (`src/game/rank.ts`). Ela pode mudar quando alguém manda coisa melhor. A galeria dessas pranchas mostra a classificação com as notas e não mostra os desenhos. Uma solução de referência do jogo aparece como marca na lista, sem ocupar lugar. No perfil, aberto pelo campo Desenhista do carimbo, quem entrou vê a nota, a posição e a medalha atual em cada desafio.

## Rodar

Pra jogar localmente, basta o Node.js com npm. O jogo foi testado com Node.js 24.

```bash
npm install
npm run dev      # por padrão, http://localhost:5173
```

O jogo guarda desenhos, progresso, revisões e estimativas no `localStorage` do navegador, na chave `prancheta:v1`. A API e o Postgres são opcionais. A conta, a galeria, a classificação online e as doações por cartão precisam de rede.

```bash
npm test          # testes do jogo e do servidor
npm run lint
npm run typecheck
npm run build     # gera a versão estática e o service worker em dist/
npm run preview   # serve a versão gerada
```

## Soluções e conta (opcional)

Entrar com o GitHub permite continuar em outro aparelho. Ao juntar o progresso local com o da conta, o jogo preserva as aprovações. No projeto e nas entrevistas, vale a melhor medalha e, em caso de empate, o menor custo. No modo avançado, vale a maior nota.

- **Projeto e entrevistas.** O histograma mostra quanto custaram as melhores soluções enviadas. Depois de entrar e enviar uma solução aprovada, você pode ver desenhos de outros jogadores na mesma versão da prancha. A galeria agrupa desenhos iguais e mostra quantas pessoas chegaram a eles.
- **Modo avançado.** A classificação compara as notas e mantém os desenhos em segredo. Abra o perfil pelo campo **Desenhista** do carimbo pra consultar suas posições e medalhas.

O site faz o login pelo GitHub em `server/auth.ts`. Usa os dados públicos do perfil, descarta o token do GitHub e mantém a sessão num cookie assinado e inacessível ao JavaScript da página. A API roda nas funções da Vercel em `api/` e acessa o Postgres ([Neon](https://neon.com) em produção). Sem as credenciais de login no build, a interface de conta fica oculta.

**Envio de soluções.** A rota `/api/submit` recebe o identificador da prancha e o desenho, valida as peças e as ligações e roda o mesmo ensaio determinístico no servidor. O servidor calcula o resultado e o custo e aceita até 10 envios por pessoa a cada minuto. Cada solução guarda a versão da prancha (`levelVersion` em `src/game/score.ts`). Uma mudança de versão separa os resultados novos dos antigos.

**Pacote da API.** As funções usam `api/_lib/server.js`, gerado a partir de `server/api.ts` e do motor do jogo. Depois de mudar o servidor, o motor, as pranchas ou as soluções de referência, rode `npm run build:api` e inclua o pacote atualizado no commit. O `npm test` avisa se ele estiver desatualizado.

### Testar a API localmente

Os scripts do banco local usam Docker. No desenvolvimento, o próprio Vite responde a `/api/*` com o código de `server/api.ts`. Antes da primeira migração, inclua esta linha em `.env.development.local` (fora do repositório).

```dotenv
DATABASE_URL=postgres://postgres:postgres@127.0.0.1:64432/drawn
```

```bash
npm run db:start     # sobe um Postgres no Docker (porta 64432)
npm run db:migrate   # cria as tabelas (roda as migrations de db/migrations)
DEV_AUTH=1 VITE_DEV_USER=ana npm run dev   # entra como "ana", sem GitHub
npm run db:stop
```

Com `DEV_AUTH=1`, o servidor aceita quem o navegador disser que é (pelo cabeçalho `x-dev-user`): isso só funciona fora da Vercel e serve pra testar a galeria com vários jogadores sem conta de verdade. Pra testar o login de verdade, crie um segundo OAuth App no GitHub com a callback `http://localhost:5173/api/auth/callback` (troque a porta se usar outra) e ponha `GITHUB_CLIENT_ID` e `GITHUB_CLIENT_SECRET` dele no `.env.development.local`, sem `DEV_AUTH`.

### Pôr no ar

1. Na Vercel, em **Storage**, crie um banco **Neon**. Ele já põe a `DATABASE_URL` no projeto.
2. Com a `DATABASE_URL` do Neon definida no ambiente, rode `npm run db:migrate` pra aplicar as migrations pendentes.
3. No GitHub, em **Settings → Developer settings → OAuth Apps → New OAuth App**, crie um app com a **Homepage URL** `https://www.drawntoscale.dev` e a **Authorization callback URL** `https://www.drawntoscale.dev/api/auth/callback`. Depois, gere um **client secret**. O login funciona só no endereço da callback.
4. Configure `GITHUB_CLIENT_ID` e `GITHUB_CLIENT_SECRET` nas variáveis de ambiente da Vercel. Guarde o segredo só no servidor. Se usar um domínio próprio, defina `APP_ORIGINS` com todas as origens aceitas, incluindo o protocolo e separadas por vírgula.
5. Faça o deploy de novo pra ativar o login no build.

### Contar visitas

Na Vercel, o site conta as visitas com o **Web Analytics**: visitantes, páginas vistas, país, origem e aparelho, sem cookies. Ligue em **Analytics** no projeto e faça o deploy de novo. O contador só entra no build de produção da Vercel.

### Mudar o banco

Toda mudança no banco é um arquivo SQL novo em `db/migrations`, com o número seguinte: `003_o_que_muda.sql`, `004_...`. O banco anota, na tabela `migrations`, quais já rodaram, e `npm run db:migrate` roda só as que faltam, cada uma numa transação (ou entra inteira, ou é desfeita).

Migration que já rodou não se edita: o comando compara o arquivo com o que o banco guardou e recusa se mudou. Pra corrigir, crie outra.

## Apoie o projeto

O convite pra apoiar o projeto aparece no índice de pranchas e no fim do jogo. Basta configurar uma das opções a seguir no serviço de hospedagem.

- **Pix** com `VITE_DONATE_PIX`. Use o Pix copia e cola sem valor fixo pra gerar um QR code no computador e um botão de copiar no celular. Uma chave simples também funciona.
- **Link externo** com `VITE_DONATE_URL`. Informe o endereço da página de doações.
- **Cartão no jogo** com `VITE_STRIPE_PUBLISHABLE_KEY` no build. Essa opção tem prioridade sobre o link externo.

### Cartão sem sair do jogo

O Checkout embutido do Stripe recebe os dados do cartão. Quem joga escolhe o valor em reais ou dólares. Configure `STRIPE_SECRET_KEY` só no servidor e `DATABASE_URL` pra limitar a criação de sessões por endereço. As rotas ficam em `server/donate.ts` e os valores e limites em `src/online/donation.ts`.

## Idiomas

O jogo escolhe o idioma no navegador, nesta ordem.

1. `?lang=pt` ou `?lang=en` no endereço.
2. A escolha no seletor **PT / EN** do carimbo, guardada em `prancheta:lang`.
3. O fuso horário do aparelho. Fusos brasileiros abrem em português e os demais em inglês. Se o fuso for genérico, como UTC, ou estiver indisponível, vale o primeiro idioma do navegador. `pt` e `pt-BR` abrem em português e os demais em inglês.

A detecção acontece em `src/i18n/detect.ts`, sem consultar o IP. Os textos em `pt.ts` e `en.ts` seguem o tipo `Messages` de `types.ts`. O motor devolve códigos e números, e cada idioma monta as frases. Pra incluir outro idioma, registre-o em `src/i18n/index.ts` e atualize `LOCALES` e `parseLocale` em `detect.ts`. O compilador verifica os campos obrigatórios e `npm test` confere também os textos com dados de ensaios reais.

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
    medals.ts     metas e desempate das medalhas do projeto e das entrevistas
    points.ts     a nota das pranchas do modo avançado
    rank.ts       a medalha pela posição entre as notas
    solutions.ts  soluções de referência pros testes e pra classificação do modo avançado
    catalog.ts    onde cada peça pousa na folha e em que ordem aparece na lista
  online/     login, galeria, classificação, perfil, sincronização e doações
  i18n/       tudo que o jogo diz, em cada idioma
    detect.ts     a regra de qual idioma abrir
    locale.ts     o idioma em uso e a troca pela chave PT / EN
    types.ts      o formato que todo idioma tem que entregar
    pt.ts, en.ts  os textos: interface, pranchas, narração do ensaio, laudo
  state/      estado do jogo e relógio da reprodução, fora do React
    tutorial.ts   passos do guia interativo
  ui/         os componentes e o desenho dos pedidos em canvas
    Estimates.tsx folha de contas das entrevistas
    art.tsx       as miniaturas das peças, desenhadas em SVG
  styles/     o CSS
server/       API de login, progresso, soluções, classificação e doações
api/          as funções da Vercel; _lib/server.js é o server/ empacotado (npm run build:api)
db/           as migrations do banco, numeradas (001_inicial.sql, 002_...)
```

A função `simulate()` calcula o ensaio inteiro de uma vez e devolve um registro (cada trecho de viagem de cada pedido, o estado das peças a cada 100 ms, os eventos narrados). A interface só reproduz esse registro. Por isso dá pra voltar no tempo e acelerar sem recalcular nada, e por isso os testes conseguem provar que cada prancha tem solução sem abrir um navegador.

## Criar uma prancha

1. Acrescente o `id` em `PROJECT_IDS` e um item em `LEVELS` (`src/game/levels.ts`): o nível (`tier`), o desenho inicial, o tráfego, o que quebra no meio, os requisitos, as peças disponíveis e se dá pra trocar o tamanho das máquinas (`resize`).
2. Escreva os textos dela em `src/i18n/pt.ts` e `src/i18n/en.ts`, dentro de `levels`: título, briefing, um rótulo pra cada fase do roteiro, três dicas e a lição. O compilador reclama enquanto faltar em algum idioma.
3. Escreva a solução de referência em `src/game/solutions.ts`.
4. Defina a meta do ouro em `src/game/medals.ts` e confira a busca de `src/game/par.test.ts`.
5. Rode `npm run build:api` e `npm test`. Os testes de `levels.test.ts` conferem, pra toda prancha, que o desenho inicial reprova, que a solução passa dentro do estoque e do orçamento e que ela não depende de sorte no tráfego.

Os textos das pranchas citam os números das peças direto de `SPECS`, pra não ficarem diferentes do que o motor simula.

### Entrevistas e modo avançado

- Pra criar uma entrevista, registre o caso em `CASE_IDS`, as etapas em `STAGE_IDS` e `CASES`, e as estimativas em `ESTIMATES` no arquivo `src/game/levels.ts`. Inclua os textos em `levels` e `cases` nos dois idiomas, as soluções de referência e as metas de ouro de cada etapa.
- Pra criar um desafio avançado, inclua o identificador em `ADVANCED_IDS` e a prancha em `ADVANCED`, com pacotes (`packets`) e pesos (`weights`). Escreva os textos em `levels` e `advanced` nos dois idiomas, a solução de referência e os testes. Veja `src/game/points.test.ts` e `src/game/balance.test.ts`.
- As escolhas que não são de máquina ficam em `CHOICES` (`src/engine/pieces.ts`). A do balanceador existe em todo desafio avançado. As outras só aparecem na prancha que tem a regra delas: `retry` pras tentativas do aplicativo (também na entrevista da API pública) e `expires` pra validade da cópia no cache.

## Criar uma peça

1. Acrescente o tipo em `PieceKind` (`src/engine/types.ts`). Defina os números em `SPECS` e ligações permitidas em `CAN_CALL` (`src/engine/pieces.ts`).
2. O comportamento dela ao receber uma chamada, em `simulate.ts`.
3. Nome, descrição e as frases de falha dela em `src/i18n/pt.ts` e `en.ts`; lugar na folha em `src/game/catalog.ts`; miniatura em `src/ui/art.tsx`.
4. Ponha a peça depois das outras em `SPECS`, fora de `CLASSIC_KINDS`: assim ela só entra na versão das pranchas que usam ela, e a galeria das outras não recomeça (`levelVersion` em `src/game/score.ts`; um teste em `src/engine/senior.test.ts` confere as pranchas que já estão no ar).

## Licença

O código é software livre, sob a [GNU AGPL v3](LICENSE): você pode usar, estudar, modificar e compartilhar, desde que a versão modificada continue aberta sob a mesma licença, inclusive quando só roda num servidor.

O nome "Drawn to Scale", as ilustrações e os textos das pranchas não entram nessa licença: todos os direitos reservados. Veja [NOTICE.md](NOTICE.md#em-português).
