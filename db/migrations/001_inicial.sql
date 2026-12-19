-- O banco do Drawn to Scale: a galeria de soluções, a distribuição de custos e o
-- progresso de quem entra com GitHub ou Google (o login é do Clerk; aqui só fica o id).
--
-- Não há disputa: ninguém é posição num ranking. Quem resolve uma prancha vê como os
-- outros resolveram e quanto custou cada solução. Por isso trapacear não compensa.
--
-- O navegador nunca fala com o banco. Tudo passa pelas funções em api/ (server/api.ts),
-- que conferem quem é quem pelo token do Clerk. As soluções entram por `submit`, que
-- roda o ensaio de novo (o simulador é determinístico) e grava o que ela mesma calculou.
--
-- Esta é a primeira migration: o banco como ele nasceu. O que mudar depois entra num
-- arquivo novo nesta pasta (002_..., 003_...), e este aqui não se edita mais.
-- `npm run db:migrate` roda só as que o banco ainda não tem.

-- ───────────── quem joga ─────────────

create table if not exists profiles (
  -- O id do usuário no Clerk ("user_...").
  id text primary key check (char_length(id) between 1 and 64),
  -- Nome e foto do GitHub ou do Google. Só pra mostrar na galeria.
  name text not null check (char_length(name) between 1 and 60),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 500),
  updated_at timestamptz not null default now()
);

-- ───────────── a melhor solução de cada um, em cada prancha ─────────────

create table if not exists scores (
  user_id text not null references profiles (id) on delete cascade,
  level_id text not null check (char_length(level_id) between 1 and 40),
  -- A versão da prancha (levelVersion em src/game/score.ts). Mudar a prancha muda a
  -- versão, e só a versão atual aparece: desenhos antigos não se misturam com os novos.
  level_version text not null check (char_length(level_version) between 1 and 20),
  passed boolean not null,
  -- Custo por mês.
  cost integer not null check (cost >= 0),
  -- Fração dos pedidos atendidos (0 a 1).
  success real not null check (success between 0 and 1),
  -- Tempo de resposta, em ms, que 95% dos pedidos atendidos não passaram.
  p95 integer check (p95 is null or p95 >= 0),
  pieces smallint not null check (pieces >= 0),
  wires smallint not null check (wires >= 0),
  -- O desenho sem as posições: soluções iguais têm o mesmo.
  fingerprint text not null,
  -- O desenho inteiro. Só sai do banco pra quem já resolveu a mesma prancha.
  design jsonb not null,
  submitted_at timestamptz not null default now(),
  primary key (user_id, level_id)
);

create index if not exists scores_level on scores (level_id, level_version, cost) where passed;

-- ───────────── o progresso de cada um ─────────────

-- O mesmo que o jogo guarda no navegador (prancheta:v1), pra continuar em outro aparelho.
create table if not exists saves (
  user_id text primary key check (char_length(user_id) between 1 and 64),
  data jsonb not null check (pg_column_size(data) <= 300000),
  updated_at timestamptz not null default now()
);

-- ───────────── envios (pra limitar) ─────────────

-- Cada envio deixa uma linha. `submit` recusa quem manda demais num minuto e apaga as
-- linhas velhas.
create table if not exists submissions (
  user_id text not null,
  at timestamptz not null default now()
);

create index if not exists submissions_recent on submissions (user_id, at);
