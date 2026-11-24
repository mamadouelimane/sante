-- Démonstration : équipe fictive complète (médecins spécialistes, chefs de service, majors, administratifs, financiers, techniques).
-- Ces comptes ne peuvent pas se connecter (mot de passe aléatoire inconnu) : ils peuplent l'annuaire, les plannings et la gestion des droits.
create or replace function seed_demo_staff(p_clinic uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare r record; uid uuid; d uuid; t staff_templates; n int := 0; heads int := 0; i int := 0;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Établissement de démonstration uniquement'; end if;
  if exists (select 1 from profiles where clinic_id = p_clinic and email like '%@equipe.gravity-sante.sn') then return 'déjà fait'; end if;
  for r in select * from (values
    -- nom, profil type, service, spécialité, n° d'ordre
    ('Pr Ousmane Ndiaye', 'directeur_medical', 'DIR', 'Médecine interne', 'CNOMS-1042'),
    ('M. Abdoulaye Sow', 'directeur_general', 'DIR', null, null),
    ('Mme Ndèye Fatou Diop', 'daf', 'FIN', null, null),
    ('Mme Khady Mbaye', 'directeur_soins', 'DIR', 'Soins infirmiers', 'ONIIS-2210'),
    ('Dr Aïssatou Ba', 'medecin_chef_service', 'CAR', 'Cardiologie', 'CNOMS-2318'),
    ('Dr Moustapha Gueye', 'medecin_chef_service', 'URG', 'Médecine d''urgence', 'CNOMS-2774'),
    ('Dr Rokhaya Faye', 'medecin_chef_service', 'GYN', 'Gynécologie-obstétrique', 'CNOMS-1988'),
    ('Dr Ibrahima Kane', 'medecin_chef_service', 'REA', 'Anesthésie-réanimation', 'CNOMS-2051'),
    ('Pr Seynabou Diagne', 'medecin_chef_service', 'NEP', 'Néphrologie', 'CNOMS-1530'),
    ('Dr Lamine Cissé', 'medecin_chef_service', 'ORT', 'Chirurgie orthopédique', 'CNOMS-2402'),
    ('Dr Mariama Sall', 'medecin_chef_service', 'ONC', 'Oncologie médicale', 'CNOMS-2650'),
    ('Dr Babacar Thiam', 'medecin_chef_service', 'MIT', 'Maladies infectieuses', 'CNOMS-2199'),
    ('Dr Fatimata Ly', 'medecin_chef_service', 'NEO', 'Néonatologie', 'CNOMS-2533'),
    ('Dr Pape Samba Diouf', 'medecin_chef_service', 'IMG', 'Radiologie', 'CNOMS-2287'),
    ('Dr Coumba Ndour', 'medecin_specialiste', 'CAR', 'Cardiologie', 'CNOMS-3011'),
    ('Dr Alioune Badara Mbengue', 'medecin_specialiste', 'NEU', 'Neurologie', 'CNOMS-3120'),
    ('Dr Awa Seck', 'medecin_specialiste', 'END', 'Diabétologie', 'CNOMS-3245'),
    ('Dr Mamadou Lamine Diatta', 'chirurgien', 'CGD', 'Chirurgie viscérale', 'CNOMS-2890'),
    ('Dr Yacine Wade', 'medecin_specialiste', 'PSY', 'Psychiatrie', 'CNOMS-3302'),
    ('Dr El Hadji Fall', 'medecin_specialiste', 'PNE', 'Pneumologie', 'CNOMS-3077'),
    ('Dr Astou Gning', 'medecin_generaliste', 'CEX', 'Médecine générale', 'CNOMS-3518'),
    ('Mme Bineta Sarr', 'sage_femme', 'GYN', 'Maternité', 'ONSFS-0871'),
    ('M. Modou Faye', 'major', 'CAR', 'Cadre de santé', 'ONIIS-1765'),
    ('Mme Sokhna Diallo', 'major', 'URG', 'Cadre de santé', 'ONIIS-1690'),
    ('Mme Adama Ndiaye', 'major', 'REA', 'Cadre de santé', 'ONIIS-1702'),
    ('M. Ousseynou Mbodj', 'infirmier', 'URG', null, 'ONIIS-3311'),
    ('M. Cheikh Tidiane Ba', 'biologiste', 'LAB', 'Biologie médicale', null),
    ('Dr Nafissatou Touré', 'pharmacien', 'PHA', 'Pharmacie hospitalière', 'ONPS-0455'),
    ('M. Serigne Mbaye', 'comptable', 'FIN', null, null),
    ('Mme Aminata Kébé', 'agent_facturation', 'ADM', null, null),
    ('M. Pathé Ndao', 'caissier', 'ADM', null, null),
    ('Mme Dieynaba Camara', 'drh', 'GRH', null, null),
    ('M. Amadou Barry', 'achats', 'FIN', null, null),
    ('Mme Marème Sy', 'qualite', 'QUA', null, null),
    ('M. Malick Diop', 'ingenieur_biomedical', 'TEC', null, null),
    ('M. Idrissa Coly', 'responsable_si', 'INF', null, null),
    ('Mme Oumou Sankharé', 'accueil', 'ADM', null, null)
  ) v(nom, tpl, dep, spec, ordre) loop
    i := i + 1;
    select * into t from staff_templates where code = r.tpl;
    select id into d from departments where clinic_id = p_clinic and code = r.dep;
    uid := gen_random_uuid();
    insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change, last_sign_in_at)
      values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated',
        lower(translate(regexp_replace(r.nom, '^(Pr|Dr|M\.|Mme) ', ''), ' ''éèêëàâîïôöûüçÉ', '.-eeeeaaiioouucE')) || '@equipe.gravity-sante.sn',
        crypt(encode(gen_random_bytes(24), 'hex'), gen_salt('bf')), now() - interval '200 days', '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', r.nom),
        now() - make_interval(days => 120 + i), now(), '', '', '', '',
        case when i % 9 = 0 then null when i % 7 = 0 then now() - interval '120 days' else now() - make_interval(hours => (i * 37) % 200) end);
    insert into auth.identities(id, provider_id, user_id, identity_data, provider, created_at, updated_at)
      select gen_random_uuid(), uid::text, uid, jsonb_build_object('sub', uid::text, 'email', u.email, 'email_verified', true), 'email', now(), now() from auth.users u where u.id = uid;
    insert into profiles(id, clinic_id, email, full_name, role, extra_roles, department_id, profession, specialty, order_body, order_number, order_verified_at,
        license_until, unit_scope, template_code, active, consultation_fee, access_reviewed_at, created_at)
      select uid, p_clinic, u.email, r.nom, t.role, t.extra_roles, d, t.profession, r.spec,
        case when r.ordre like 'CNOMS%' then 'Ordre national des médecins du Sénégal' when r.ordre like 'ONIIS%' then 'Ordre national des infirmiers et infirmières du Sénégal'
             when r.ordre like 'ONSFS%' then 'Ordre national des sages-femmes du Sénégal' when r.ordre like 'ONPS%' then 'Ordre national des pharmaciens du Sénégal' end,
        r.ordre, case when r.ordre is not null and i % 5 <> 0 then now() - interval '90 days' end,
        case when r.ordre is null then null when i = 20 then current_date - 12 else current_date + make_interval(years => 1 + i % 3) end,
        t.unit_scope, t.code, true, case when t.role = 'medecin' then 10000 + (i % 3) * 5000 else 0 end,
        case when i % 4 = 0 then now() - interval '40 days' end, now() - make_interval(days => 120 + i)
      from auth.users u where u.id = uid;
    if t.head_of_department and d is not null then update departments set head_id = uid where id = d and head_id is null; heads := heads + 1; end if;
    if t.nurse_manager and d is not null then update departments set nurse_manager_id = uid where id = d and nurse_manager_id is null; end if;
    n := n + 1;
  end loop;
  -- quelques actions d'administration passées, pour que le journal ne soit pas vide
  insert into admin_actions(at, actor_email, clinic_id, action, target_type, target_label, details)
    select now() - make_interval(days => g), 'demo@gravity-sante.sn', p_clinic, a, 'compte', nm, dt from (values
      (45, 'compte_invite', 'Dr Coumba Ndour', '{"profil":"Médecin spécialiste"}'::jsonb), (30, 'profil_type_applique', 'Dr Aïssatou Ba', '{"profil":"Médecin chef de service","service":"Cardiologie"}'::jsonb),
      (21, 'droits_modifies', 'Mme Ndèye Fatou Diop', '{"avant":{"complementaires":["direction"]},"apres":{"complementaires":["direction","achats"]}}'::jsonb),
      (12, 'mfa_retiree', 'Dr Awa Seck', '{"motif":"Téléphone perdu"}'::jsonb), (6, 'politique_securite', 'Hôpital de démonstration', '{"apres":{"roles":["admin","direction","comptable"]}}'::jsonb),
      (2, 'acces_reinitialise', 'M. Pathé Ndao', '{}'::jsonb)) x(g, a, nm, dt);
  return format('%s comptes fictifs, %s chef(s) de service désigné(s)', n, heads);
end $$;
revoke all on function seed_demo_staff(uuid) from public, anon, authenticated;
grant execute on function seed_demo_staff(uuid) to service_role;
