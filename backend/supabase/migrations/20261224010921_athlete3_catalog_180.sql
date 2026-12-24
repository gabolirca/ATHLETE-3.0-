-- Catálogo de 140 a 180 ejercicios y reparto por plan (73 gratis, 107 de paga). Decidido por Gabo el 23-dic-2026.
-- 'pro' = de paga: en ATHLETE se abre con Pro y con el plan más alto; en Mundo Fit, con la versión completa.
-- Lo reciben ATHLETE y Mundo Fit: comparten catálogo. Mismos números y slugs que shared/data/src/catalog/catalog-data.ts.

insert into athlete3.exercises (id, slug, name, modality, load_type, primary_muscle_group_ids, secondary_muscle_group_ids, equipment_ids,
  movement_pattern, mechanics, is_unilateral, access_tier)
select ('30000000-0000-4000-8000-' || lpad(v.n::text, 12, '0'))::uuid, v.slug, v.name, 'strength', v.load_type,
  array(select ('10000000-0000-4000-8000-' || lpad(x::text, 12, '0'))::uuid from unnest(v.prim) with ordinality t(x, o) order by o),
  array(select ('10000000-0000-4000-8000-' || lpad(x::text, 12, '0'))::uuid from unnest(v.sec) with ordinality t(x, o) order by o),
  array(select ('20000000-0000-4000-8000-' || lpad(x::text, 12, '0'))::uuid from unnest(v.equip) with ordinality t(x, o) order by o),
  v.pattern, v.mechanics, v.unilateral, 'pro'
from (values
  (141, 'single-arm-pushdown', 'Extensión de tríceps en polea a una mano', 'external', '{5}'::int[], '{}'::int[], '{4}'::int[], 'elbow_extension', 'isolation', true),
  (142, 'cross-body-cable-extension', 'Extensión de tríceps cruzada en polea', 'external', '{5}', '{}', '{4}', 'elbow_extension', 'isolation', true),
  (143, 'dumbbell-skull-crusher', 'Press francés con mancuernas', 'external', '{5}', '{}', '{2,8}', 'elbow_extension', 'isolation', false),
  (144, 'single-arm-overhead-triceps-extension', 'Extensión de tríceps sobre la cabeza a una mano', 'external', '{5}', '{}', '{2}', 'elbow_extension', 'isolation', true),
  (145, 'machine-triceps-extension', 'Extensión de tríceps en máquina', 'external', '{5}', '{}', '{3}', 'elbow_extension', 'isolation', false),
  (146, 'machine-dip', 'Fondos en máquina', 'external', '{5}', '{1,3}', '{3}', 'vertical_push', 'compound', false),
  (147, 'spider-curl', 'Curl araña', 'external', '{4}', '{}', '{2,8}', 'elbow_flexion', 'isolation', false),
  (148, 'machine-curl', 'Curl de bíceps en máquina', 'external', '{4}', '{}', '{3}', 'elbow_flexion', 'isolation', false),
  (149, 'bayesian-curl', 'Curl bayesiano en polea', 'external', '{4}', '{}', '{4}', 'elbow_flexion', 'isolation', true),
  (150, 'rope-hammer-curl', 'Curl martillo con cuerda en polea', 'external', '{4,6}', '{}', '{4}', 'elbow_flexion', 'isolation', false),
  (151, 'cross-body-hammer-curl', 'Curl martillo cruzado', 'external', '{4,6}', '{}', '{2}', 'elbow_flexion', 'isolation', true),
  (152, 'decline-push-up', 'Lagartijas declinadas', 'bodyweight', '{1}', '{3,5,7}', '{5,8}', 'horizontal_push', 'compound', false),
  (153, 'incline-dumbbell-fly', 'Aperturas inclinadas con mancuernas', 'external', '{1}', '{3}', '{2,8}', 'chest_fly', 'isolation', false),
  (154, 'incline-machine-press', 'Press inclinado en máquina', 'external', '{1}', '{3,5}', '{3}', 'horizontal_push', 'compound', false),
  (155, 'dumbbell-pullover', 'Pullover con mancuerna', 'external', '{1}', '{2,5}', '{2,8}', 'vertical_pull', 'isolation', false),
  (156, 'reverse-wrist-curl', 'Curl de muñeca inverso', 'external', '{6}', '{}', '{1,2}', 'wrist', 'isolation', false),
  (157, 'copenhagen-plank', 'Plancha Copenhague', 'time', '{15}', '{7}', '{5,8}', 'hip_adduction', 'isolation', true),
  (158, 'cable-hip-adduction', 'Aducción de cadera en polea', 'external', '{15}', '{}', '{4}', 'hip_adduction', 'isolation', true),
  (159, 'cossack-squat', 'Sentadilla cosaca', 'bodyweight', '{15}', '{8,10}', '{5}', 'lunge', 'compound', true),
  (160, 'cable-hip-abduction', 'Abducción de cadera en polea', 'external', '{16}', '{10}', '{4}', 'hip_abduction', 'isolation', true),
  (161, 'banded-lateral-walk', 'Caminata lateral con banda', 'bodyweight', '{16}', '{10}', '{11}', 'hip_abduction', 'isolation', false),
  (162, 'machine-hip-thrust', 'Hip thrust en máquina', 'external', '{10}', '{9}', '{3}', 'hip_extension', 'compound', false),
  (163, 'single-leg-hip-thrust', 'Hip thrust a una pierna', 'bodyweight', '{10}', '{9}', '{5,8}', 'hip_extension', 'compound', true),
  (164, 'cable-pull-through', 'Pull-through en polea', 'external', '{10}', '{9}', '{4}', 'hinge', 'compound', false),
  (165, 'single-leg-calf-raise', 'Elevación de pantorrilla a una pierna', 'bodyweight', '{11}', '{}', '{5}', 'calf_raise', 'isolation', true),
  (166, 'donkey-calf-raise', 'Elevación de pantorrillas tipo burro', 'external', '{11}', '{}', '{3}', 'calf_raise', 'isolation', false),
  (167, 'smith-calf-raise', 'Elevación de pantorrillas en Smith', 'external', '{11}', '{}', '{9}', 'calf_raise', 'isolation', false),
  (168, 'cable-shrug', 'Encogimientos en polea', 'external', '{13}', '{6}', '{4}', 'shrug', 'isolation', false),
  (169, 'smith-shrug', 'Encogimientos en Smith', 'external', '{13}', '{6}', '{9}', 'shrug', 'isolation', false),
  (170, 'y-raise', 'Elevación en Y con mancuernas', 'external', '{13}', '{3}', '{2,8}', 'shoulder_raise', 'isolation', false),
  (171, 'bird-dog', 'Bird dog', 'bodyweight', '{14}', '{7,10}', '{5}', 'core_anti_extension', 'isolation', true),
  (172, 'reverse-hyperextension', 'Hiperextensión inversa', 'bodyweight', '{14}', '{10,9}', '{8}', 'hip_extension', 'isolation', false),
  (173, 'standing-leg-curl', 'Curl femoral de pie', 'external', '{9}', '{11}', '{3}', 'knee_flexion', 'isolation', true),
  (174, 'sliding-leg-curl', 'Curl femoral deslizante', 'bodyweight', '{9}', '{10}', '{5}', 'knee_flexion', 'isolation', false),
  (175, 'machine-lateral-raise', 'Elevación lateral en máquina', 'external', '{3}', '{13}', '{3}', 'shoulder_raise', 'isolation', false),
  (176, 'cable-rear-delt-fly', 'Pájaros en polea', 'external', '{3}', '{2,13}', '{4}', 'shoulder_raise', 'isolation', false),
  (177, 'single-arm-lat-pulldown', 'Jalón a una mano', 'external', '{2}', '{4}', '{4}', 'vertical_pull', 'compound', true),
  (178, 'single-arm-cable-row', 'Remo en polea a una mano', 'external', '{2}', '{4}', '{4}', 'horizontal_pull', 'compound', true),
  (179, 'turkish-get-up', 'Levantamiento turco', 'external', '{12}', '{3,7}', '{6}', 'power', 'compound', true),
  (180, 'dumbbell-clean-and-press', 'Cargada y press con mancuernas', 'external', '{12}', '{3,8,10}', '{2}', 'power', 'compound', false)
) as v (n, slug, name, load_type, prim, sec, equip, pattern, mechanics, unilateral)
on conflict (id) do nothing;

update athlete3.exercises set access_tier = 'free'
where user_id is null and deleted_at is null and access_tier <> 'free'
  and slug in ('wrist-curl', 'hip-adduction-machine', 'single-leg-glute-bridge', 'inverted-row', 'side-plank', 'reverse-lunge');
update athlete3.exercises set access_tier = 'pro'
where user_id is null and deleted_at is null and access_tier <> 'pro' and slug = 'wall-ball';

do $$
declare v_free int; v_pro int;
begin
  select count(*) filter (where access_tier = 'free'), count(*) filter (where access_tier = 'pro') into v_free, v_pro
  from athlete3.exercises where user_id is null and deleted_at is null and archived_at is null;
  if v_free <> 73 or v_pro <> 107 then
    raise exception 'Catálogo inesperado: % gratis y % de paga (se esperaban 73 y 107)', v_free, v_pro;
  end if;
end $$;
