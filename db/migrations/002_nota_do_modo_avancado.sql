-- A nota das pranchas do modo avançado.
--
-- Nas pranchas comuns, a melhor solução é a mais barata. Nas avançadas, tempo e custo
-- viram pontos e a prancha diz quanto cada um pesa (src/game/points.ts): a melhor é a de
-- maior nota, e a medalha sai da posição entre as soluções enviadas. A coluna fica vazia
-- nas pranchas comuns.
--
-- A nota vai em décimos (87,5 pontos é 875), pra comparar e ordenar sem erro de casa decimal.

alter table scores add column if not exists points integer check (points is null or points between 0 and 1000);

create index if not exists scores_points on scores (level_id, level_version, points desc) where passed and points is not null;
