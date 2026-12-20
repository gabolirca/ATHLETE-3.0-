-- Solo socios: tras vencer, 7 días de gracia en la app. El día 7 llega un aviso (informativo, no promocional):
-- "Hoy es tu último día en la app". El aviso del día siguiente al vencimiento ahora dice cuántos días le quedan.

alter table athlete3_private.notice_log drop constraint notice_log_kind_check;
alter table athlete3_private.notice_log add constraint notice_log_kind_check
  check (kind in ('membership_3d', 'membership_today', 'membership_expired', 'access_ends', 'birthday'));

create or replace function athlete3_private.daily_notices(p_today date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := coalesce(p_today, (now() at time zone 'America/Mexico_City')::date);
  r record;
  v_n integer := 0;
  v_first text;
begin
  -- Mensualidad: 3 días antes, el día, el día siguiente y el último día de gracia (7 días después; al octavo la app
  -- muestra la pantalla de membresía). Recepción la renueva.
  for r in
    select m.user_id, m.valid_until,
      case m.valid_until - v_today when 3 then 'membership_3d' when 0 then 'membership_today' when -1 then 'membership_expired' when -7 then 'access_ends' end as kind
    from athlete3_private.gym_members m
    where m.valid_until in (v_today + 3, v_today, v_today - 1, v_today - 7)
  loop
    insert into athlete3_private.notice_log (user_id, kind, ref_date) values (r.user_id, r.kind, r.valid_until) on conflict do nothing;
    if not found then continue; end if;
    perform athlete3_private.push_enqueue(r.user_id,
      case r.kind when 'membership_3d' then 'Tu mensualidad vence en 3 días' when 'membership_today' then 'Tu mensualidad vence hoy'
        when 'access_ends' then 'Hoy es tu último día en la app' else 'Tu mensualidad venció' end,
      case r.kind when 'membership_expired' then 'Tienes 7 días más en la app. Renuévala en recepción y no pierdas tu racha.'
        when 'access_ends' then 'Renueva en tu sede para seguir. Tus rutinas y tu progreso quedan guardados.'
        else 'Renuévala en recepción y no pierdas tu racha. 💪' end,
      '/gym');
    v_n := v_n + 1;
  end loop;

  -- Cumpleaños (el 29 de febrero se festeja el 28 en años no bisiestos).
  for r in
    select h.user_id from athlete3_private.health_profiles h
    where h.birth_date is not null and (
      (extract(month from h.birth_date) = extract(month from v_today) and extract(day from h.birth_date) = extract(day from v_today))
      or (extract(month from h.birth_date) = 2 and extract(day from h.birth_date) = 29 and extract(month from v_today) = 2 and extract(day from v_today) = 28
          and not (extract(year from v_today)::int % 4 = 0 and (extract(year from v_today)::int % 100 <> 0 or extract(year from v_today)::int % 400 = 0))))
  loop
    insert into athlete3_private.notice_log (user_id, kind, ref_date) values (r.user_id, 'birthday', v_today) on conflict do nothing;
    if not found then continue; end if;
    v_first := split_part(coalesce(athlete3_private.display_name_of(r.user_id), ''), ' ', 1);
    perform athlete3_private.push_enqueue(r.user_id, '¡Feliz cumpleaños' || case when v_first <> '' then ', ' || v_first else '' end || '! 🎂',
      'Todo el equipo de Mundo Fit te desea un gran día. Hoy el mejor regalo es tu entrenamiento. 💪', '/');
    v_n := v_n + 1;
  end loop;

  delete from athlete3_private.notice_log where ref_date < v_today - 30;
  return jsonb_build_object('today', v_today, 'notices', v_n);
end;
$$;
