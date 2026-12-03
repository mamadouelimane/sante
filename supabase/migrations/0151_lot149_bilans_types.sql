-- Lot 149 : panier d'examens — bilans types (analyses et imagerie demandées en un geste depuis le dossier).
-- Rejouable. Les exemples ne sont créés que pour les établissements de démonstration ; chaque établissement crée les siens.

create table if not exists order_sets (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(trim(name)) between 3 and 80),
  lab_test_ids uuid[] not null default '{}',
  imaging_exam_ids uuid[] not null default '{}',
  shared boolean not null default true,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (clinic_id, name),
  check (cardinality(lab_test_ids) + cardinality(imaging_exam_ids) between 1 and 30)
);
alter table order_sets enable row level security;
drop policy if exists order_sets_select on order_sets;
drop policy if exists order_sets_write on order_sets;
create policy order_sets_select on order_sets for select
  using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier') and (shared or created_by = (select auth.uid())));
-- chacun gère ses bilans ; l'administrateur gère tous ceux de l'établissement
create policy order_sets_write on order_sets for all
  using (clinic_id = (select current_clinic_id()) and (has_role('admin') or (has_role('medecin','infirmier') and created_by = (select auth.uid()))))
  with check (clinic_id = (select current_clinic_id()) and (has_role('admin') or (has_role('medecin','infirmier') and created_by = (select auth.uid()))));
grant select, insert, update, delete on order_sets to authenticated;
revoke all on order_sets from anon;
grant all on order_sets to service_role;
drop trigger if exists order_sets_audit on order_sets;
create trigger order_sets_audit after insert or update or delete on order_sets for each row execute function trg_audit();

-- exemples pour la démonstration : composés à partir du catalogue de l'établissement (examens absents ignorés)
do $$
declare c record; s record; labs uuid[]; imgs uuid[];
begin
  for c in select id from clinics where is_demo loop
    for s in select * from (values
      ('Bilan de fièvre', array['%NFS%', 'TDR paludisme', 'Goutte épaisse%'], array[]::text[]),
      ('Bilan d''entrée', array['%NFS%', 'Créatinine', 'Glycémie%', 'Transaminases%'], array[]::text[]),
      ('Bilan prénatal', array['%NFS%', 'Groupe sanguin%', 'Glycémie%', '%ECBU%'], array[]::text[]),
      ('Bilan respiratoire', array['%NFS%'], array['Radiographie%thora%'])
    ) as t(name, lab_pat, img_pat) loop
      select coalesce(array_agg(distinct x.id), '{}') into labs from lab_tests x
        where x.clinic_id = c.id and x.active and x.name ilike any (s.lab_pat) and x.name !~ '\d{4,}';
      select coalesce(array_agg(distinct x.id), '{}') into imgs from imaging_exams x
        where x.clinic_id = c.id and x.active and x.name ilike any (s.img_pat);
      if cardinality(labs) + cardinality(imgs) > 0 then
        insert into order_sets (clinic_id, name, lab_test_ids, imaging_exam_ids, created_by)
        values (c.id, s.name, labs, imgs, null) on conflict (clinic_id, name) do nothing;
      end if;
    end loop;
  end loop;
end $$;
