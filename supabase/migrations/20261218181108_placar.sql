-- O placar do jogo.
--
-- Ninguém escreve aqui pelo navegador: a única porta de entrada é a função `submit`,
-- que recebe o desenho, roda o ensaio de novo (o simulador é determinístico) e grava
-- a nota que ela mesma calculou. Por isso as tabelas não têm política de escrita, e os
-- papéis públicos só podem ler.

-- ───────────── quem joga ─────────────

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  -- Nome e foto do GitHub ou do Google. Só pra mostrar: nada de permissão sai daqui.
  name text not null check (char_length(name) between 1 and 60),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 500),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'Quem aparece no placar. Escrito só pela função submit.';

-- ───────────── a melhor solução de cada um, em cada prancha ─────────────

create table public.scores (
  user_id uuid not null references public.profiles (id) on delete cascade,
  level_id text not null check (char_length(level_id) between 1 and 40),
  passed boolean not null,
  -- Custo por mês: é o que decide quem foi mais eficiente.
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

comment on table public.scores is 'A melhor nota de cada jogador em cada prancha, calculada pela função submit.';

create index scores_level_rank on public.scores (level_id, cost, p95, success desc, submitted_at) where passed;

-- O desenho fica separado da nota: a nota é pública, o desenho só abre pra quem já
-- resolveu a mesma prancha (como nos sites de desafio de programação).
create table public.solutions (
  user_id uuid not null,
  level_id text not null,
  design jsonb not null,
  primary key (user_id, level_id),
  foreign key (user_id, level_id) references public.scores (user_id, level_id) on delete cascade
);

comment on table public.solutions is 'O desenho de cada melhor solução. Só aparece pra quem já passou na mesma prancha.';

-- ───────────── acesso ─────────────

alter table public.profiles enable row level security;
alter table public.scores enable row level security;
alter table public.solutions enable row level security;

-- Leitura pública do placar; escrita, nenhuma (a função usa a chave secreta, que ignora RLS).
revoke insert, update, delete, truncate on public.profiles, public.scores, public.solutions from anon, authenticated;
grant select on public.profiles, public.scores to anon, authenticated;
grant select on public.solutions to authenticated;

create policy "placar é público" on public.profiles for select to anon, authenticated using (true);
create policy "notas são públicas" on public.scores for select to anon, authenticated using (true);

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

-- ───────────── rankings ─────────────

-- O placar de cada prancha, na mesma ordem de `compareScores` (src/game/score.ts):
-- menor custo; no empate, resposta mais rápida, mais pedidos atendidos, desenho mais
-- enxuto e, por fim, quem chegou primeiro.
create view public.level_ranking
with (security_invoker = true)
as
select
  s.level_id,
  s.user_id,
  p.name,
  p.avatar_url,
  s.cost,
  s.p95,
  s.success,
  s.pieces,
  s.wires,
  s.submitted_at,
  rank() over (
    partition by s.level_id
    order by s.cost, s.p95 nulls last, s.success desc, s.pieces + s.wires
  ) as position
from public.scores s
join public.profiles p on p.id = s.user_id
where s.passed;

-- O ranking geral: 100 pontos por prancha resolvida, mais até 100 pela eficiência
-- (igualar o menor custo já conseguido vale 200). A mesma conta de `points` em score.ts.
create view public.player_ranking
with (security_invoker = true)
as
with best as (
  select level_id, min(cost) as cost
  from public.scores
  where passed
  group by level_id
),
per_level as (
  select
    s.user_id,
    100 + round(100 * least(1.0, b.cost::numeric / greatest(s.cost, 1))) as points
  from public.scores s
  join best b on b.level_id = s.level_id
  where s.passed
)
select
  p.id as user_id,
  p.name,
  p.avatar_url,
  count(*)::integer as solved,
  sum(l.points)::integer as points,
  rank() over (order by sum(l.points) desc) as position
from per_level l
join public.profiles p on p.id = l.user_id
group by p.id, p.name, p.avatar_url;

grant select on public.level_ranking, public.player_ranking to anon, authenticated;
