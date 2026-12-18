-- A parte online do jogo: a galeria de soluções, a distribuição de custos e o
-- progresso de quem entra com GitHub ou Google.
--
-- Não há disputa: ninguém é posição num ranking. Quem resolve uma prancha vê como os
-- outros resolveram e quanto custou cada solução. Por isso trapacear não compensa.
--
-- As soluções só entram pela função `submit`, que recebe o desenho, roda o ensaio de
-- novo (o simulador é determinístico) e grava o que ela mesma calculou. O navegador
-- só escreve numa tabela: o próprio progresso.

-- ───────────── quem joga ─────────────

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  -- Nome e foto do GitHub ou do Google. Só pra mostrar: nada de permissão sai daqui.
  name text not null check (char_length(name) between 1 and 60),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 500),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'Quem aparece na galeria. Escrito só pela função submit.';

-- ───────────── a melhor solução de cada um, em cada prancha ─────────────

create table public.scores (
  user_id uuid not null references public.profiles (id) on delete cascade,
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
  submitted_at timestamptz not null default now(),
  primary key (user_id, level_id)
);

comment on table public.scores is 'A melhor solução de cada jogador em cada prancha (os números), calculada pela função submit.';

create index scores_level on public.scores (level_id, level_version, cost) where passed;

-- O desenho fica separado dos números: os números são públicos (a distribuição de
-- custos), o desenho só abre pra quem já resolveu a mesma prancha.
create table public.solutions (
  user_id uuid not null,
  level_id text not null,
  design jsonb not null,
  primary key (user_id, level_id),
  foreign key (user_id, level_id) references public.scores (user_id, level_id) on delete cascade
);

comment on table public.solutions is 'O desenho de cada melhor solução. Só aparece pra quem já passou na mesma prancha.';

-- ───────────── o progresso de cada um ─────────────

-- O mesmo que o jogo guarda no navegador (prancheta:v1), pra continuar em outro aparelho.
-- É a única tabela que o navegador escreve, e cada um só a própria linha.
create table public.saves (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null check (pg_column_size(data) <= 300000),
  updated_at timestamptz not null default now()
);

comment on table public.saves is 'O progresso de cada jogador, sincronizado entre aparelhos.';

-- ───────────── envios (pra limitar) ─────────────

-- Cada chamada da função submit deixa uma linha. A função recusa quem manda demais num
-- minuto e apaga as linhas velhas. Ninguém mais lê nem escreve aqui.
create table public.submissions (
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);

create index submissions_recent on public.submissions (user_id, at);

comment on table public.submissions is 'Registro curto dos envios, pra função submit limitar a frequência.';

-- ───────────── acesso ─────────────

alter table public.profiles enable row level security;
alter table public.scores enable row level security;
alter table public.solutions enable row level security;
alter table public.saves enable row level security;
alter table public.submissions enable row level security;

-- Escrita só pela função (ela usa a chave secreta, que ignora RLS); o progresso é a exceção.
revoke all on public.profiles, public.scores, public.solutions, public.saves, public.submissions from anon, authenticated;
grant select on public.profiles, public.scores to anon, authenticated;
grant select on public.solutions to authenticated;
grant select, insert, update on public.saves to authenticated;

create policy "perfis são públicos" on public.profiles for select to anon, authenticated using (true);
create policy "custos são públicos" on public.scores for select to anon, authenticated using (true);

create policy "desenho abre pra quem já resolveu a prancha" on public.solutions for select to authenticated
using (
  exists (
    select 1
    from public.scores mine
    where mine.user_id = (select auth.uid())
      and mine.level_id = solutions.level_id
      and mine.passed
  )
);

create policy "cada um lê o próprio progresso" on public.saves for select to authenticated
using ((select auth.uid()) = user_id);

create policy "cada um grava o próprio progresso" on public.saves for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy "cada um atualiza o próprio progresso" on public.saves for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

-- ───────────── distribuição de custos ─────────────

-- Quantas pessoas resolveram cada prancha com cada custo. O jogo desenha o histograma
-- e diz em que parte dele a solução de quem joga caiu.
create view public.level_costs
with (security_invoker = true)
as
select level_id, level_version, cost, count(*)::integer as players
from public.scores
where passed
group by level_id, level_version, cost;

grant select on public.level_costs to anon, authenticated;
