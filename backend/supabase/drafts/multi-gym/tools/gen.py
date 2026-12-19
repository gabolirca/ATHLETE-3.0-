import json, os, re, sys
H=os.path.expanduser('~')
meta={r['name']:r for r in json.load(open(H+'/mg/meta.json'))}
PUBLIC="""appointment_pros appointment_slots book_appointment cancel_appointment challenge_status chat_mark_read chat_messages_page chat_send chat_threads chat_unread_count coach_add_comment coach_assign_plan coach_assign_program coach_assign_routine coach_client_summary coach_create_invite coach_delete_comment coach_delete_template coach_list_client_plans coach_list_clients coach_list_comments coach_list_templates coach_remove_plan coach_save_program coach_save_template gym_info gym_live gym_routines my_appointments my_plan_files panel_stats pro_accept_invite pro_add_plan_file pro_agenda pro_assign_plan pro_book_for pro_client_health pro_create_invite pro_delete_plan_file pro_end_link pro_get_availability pro_get_client_plan pro_health_flags pro_list_clients pro_plan_files pro_set_availability pro_status pro_update_appointment staff_delete_routine staff_find_member staff_list_members staff_list_routines staff_list_team staff_order_routines staff_save_routine staff_search_people staff_set_challenge staff_set_member staff_set_roles""".split()
PUBLIC_MODE={'gym_info':'public'}
# Funciones privadas SECURITY DEFINER que leen tablas del gym: pasan al rol con reglas.
REOWN=['athlete3_private.gym_live_fresh','athlete3_private.panel_stats_fresh']

def rep(text, old, new, name):
    if old not in text: sys.exit(f'PATCH NO ENCONTRADO en {name}: {old[:80]}')
    return text.replace(old, new)

PATCH={
 'staff_set_member':[("on conflict (user_id) do update","on conflict (gym_id, user_id) do update")],
 'staff_set_challenge':[("on conflict (month) do update","on conflict (gym_id, month) do update")],
 'staff_set_roles':[
   ("delete from athlete3_private.user_roles r\n  where r.user_id = p_user_id and r.role in ('coach', 'nutritionist', 'staff') and not (r.role = any(v_roles));",
    "if v__gym is null then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'indica el gimnasio'; end if;\n  delete from athlete3_private.gym_staff r\n  where r.gym_id = v__gym and r.user_id = p_user_id and r.role in ('coach', 'nutritionist', 'staff') and not (r.role = any(v_roles));"),
   ("insert into athlete3_private.user_roles (user_id, role, granted_by)\n  select p_user_id, x, v_staff from (select distinct unnest(v_roles) as x) t\n  on conflict (user_id, role) do nothing;",
    "insert into athlete3_private.gym_staff (gym_id, user_id, role, granted_by)\n  select v__gym, p_user_id, x, v_staff from (select distinct unnest(v_roles) as x) t\n  on conflict (gym_id, user_id, role) do nothing;")],
 'staff_list_team':[("where exists (select 1 from athlete3_private.user_roles r where r.user_id = u.id and r.role <> 'admin')",
                     "where exists (select 1 from athlete3_private.gym_staff r where r.user_id = u.id)")],
 'appointment_pros':[("join athlete3_private.gym_branches b on b.slug = r.branch_slug","join athlete3_private.gym_branches b on b.gym_id = r.gym_id and b.slug = r.branch_slug")],
 'pro_accept_invite':[
   ("  v_link uuid;\n","  v_link uuid;\n  v_inv_gym uuid;\n"),
   ("select i.professional_id, i.scope into v_pro, v_scope from athlete3_private.pro_invites i","select i.professional_id, i.scope, i.gym_id into v_pro, v_scope, v_inv_gym from athlete3_private.pro_invites i"),
   ("update athlete3_private.pro_links set ended_at = now() where client_id = v_uid and scope = v_scope and ended_at is null;",
    "update athlete3_private.pro_links set ended_at = now() where gym_id = v_inv_gym and client_id = v_uid and scope = v_scope and ended_at is null;"),
   ("insert into athlete3_private.pro_links (professional_id, client_id, scope) values (v_pro, v_uid, v_scope)",
    "insert into athlete3_private.pro_links (gym_id, professional_id, client_id, scope) values (v_inv_gym, v_pro, v_uid, v_scope)")],
 'staff_search_people':[("where u.email is not null\n",
   "where u.email is not null\n        and (case when v__gym is null or v__gym = athlete3_private.mundo_fit_id()\n          then coalesce(u.raw_user_meta_data->>'app', '') <> 'athlete'\n          else exists (select 1 from athlete3_private.gym_members m where m.user_id = u.id)\n            or exists (select 1 from athlete3_private.gym_join_requests j where j.user_id = u.id and j.status = 'pending')\n            or lower(u.email) = lower(btrim(coalesce(p_query, ''))) end)\n")],
 'gym_info':[("return jsonb_build_object(","return jsonb_build_object(\n    'gym', (select jsonb_build_object('id', g.id, 'slug', g.slug, 'name', g.name, 'brand', g.brand, 'graceDays', g.grace_days, 'privacyUrl', g.privacy_url)\n      from athlete3.gyms g where g.id = coalesce(v__gym, athlete3_private.mundo_fit_id())),")],
}
SQL_TO_PLPGSQL={'chat_unread_count','pro_health_flags'}

out=["-- =====================================================================================",
"-- ATHLETE multi-gimnasio · 3/3 Funciones del gym (generado por drafts/multi-gym/gen.py desde Mundo Fit).",
"-- Cada función recibe p_gym_id (opcional). Lo primero que hace es use_gym(p_gym_id): sin él, la app de",
"-- Mundo Fit sigue funcionando igual; con él, ATHLETE trabaja con el gym elegido. Pasan al rol athlete3_gym_exec.",
"-- ====================================================================================="]
for short in PUBLIC:
    name='athlete3.'+short; r=meta[name]; d=r['def']; args=r['args']
    m=re.match(r"CREATE OR REPLACE FUNCTION (athlete3\.[a-z_]+)\((.*?)\)\n RETURNS", d, re.S)
    if not m: sys.exit('header '+name)
    a=m.group(2).strip()
    newargs=(a+', ' if a else '')+'p_gym_id uuid DEFAULT NULL'
    d=d.replace(m.group(0), f"CREATE FUNCTION {name}({newargs})\n RETURNS",1)
    mode=PUBLIC_MODE.get(short,'member')
    inject=f"  v__gym uuid := athlete3_private.use_gym(p_gym_id, '{mode}');\n"
    bstart=d.index('$function$')+len('$function$'); bend=d.rindex('$function$')
    body=d[bstart:bend]
    if short in SQL_TO_PLPGSQL:
        sel=body.strip().rstrip(';')
        sel=sel.replace('athlete3_private.require_user_id()','v__uid')
        body=f"\ndeclare\n{inject}  v__uid uuid := athlete3_private.require_user_id();\nbegin\n  return ({sel});\nend;\n"
        d=d[:bstart]+body+d[bend:]
        d=d.replace(' LANGUAGE sql',' LANGUAGE plpgsql',1)
    else:
        if r['lang']!='plpgsql': sys.exit('lang '+name)
        mdecl=re.match(r"\s*declare\b", body, re.I)
        if mdecl:
            body=body[:mdecl.end()]+"\n"+inject.rstrip('\n')+body[mdecl.end():]
        else:
            mb=re.match(r"\s*begin\b", body, re.I)
            if not mb: sys.exit('begin '+name)
            body="\ndeclare\n"+inject+body.lstrip('\n')
        for old,new in PATCH.get(short,[]): body=rep(body,old,new,name)
        d=d[:bstart]+body+d[bend:]
    out.append(f"\ndrop function {name}({args});")
    out.append(d.rstrip()+";")
    sig=newargs
    ident=re.sub(r"\s+DEFAULT\s+[^,]+","",sig)
    out.append(f"alter function {name}({ident}) owner to athlete3_gym_exec;")
    out.append(f"revoke all on function {name}({ident}) from public, anon;")
    if r['auth']: out.append(f"grant execute on function {name}({ident}) to authenticated;")
    if r['svc']: out.append(f"grant execute on function {name}({ident}) to service_role;")
for name in REOWN:
    if 'auth.' in meta[name].get('def',''):
        out.append("\n"+meta[name]['def'].rstrip()+";")
    out.append(f"alter function {name}({meta[name]['args']}) owner to athlete3_gym_exec;")
# En Supabase postgres no puede ceder el esquema auth: las funciones del rol del gym
# leen usuarios y uid por los puentes athlete3_private.auth_users / athlete3_private.uid().
out.append("\n-- Los dueños ya quedaron; el rol del gym no necesita crear nada en los esquemas.\nrevoke create on schema athlete3, athlete3_private from athlete3_gym_exec;")
txt="\n".join(out)+"\n"
txt=re.sub(r"\bauth\.users\b","athlete3_private.auth_users",txt).replace("auth.uid()","athlete3_private.uid()")
open(sys.argv[1],'w').write(txt)
print('ok', len(PUBLIC))
