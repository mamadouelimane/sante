-- Lot 154 : bloc en temps réel — étapes horodatées complètes (arrivée, induction, réveil) et code de suivi pour les familles.
-- Rejouable.

alter table surgeries add column if not exists arrived_at timestamptz;
alter table surgeries add column if not exists induction_at timestamptz;
alter table surgeries add column if not exists pacu_in_at timestamptz;
alter table surgeries add column if not exists pacu_out_at timestamptz;
alter table surgeries add column if not exists tracking_code text;

-- code de suivi remis à la famille (affiché sur l'écran des familles à la place du nom) : 5 caractères sans ambiguïté
create or replace function surgery_tracking_code() returns text language plpgsql volatile as $$
declare a text := 'ACDEFGHJKLMNPQRTUVWXY34679'; c text := '';
begin
  for i in 1..5 loop c := c || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
  return c;
end $$;
create or replace function surgeries_tracking() returns trigger language plpgsql as $$
begin
  if new.tracking_code is null then
    loop
      new.tracking_code := surgery_tracking_code();
      exit when not exists (select 1 from surgeries where clinic_id = new.clinic_id and tracking_code = new.tracking_code);
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists surgeries_tracking on surgeries;
create trigger surgeries_tracking before insert on surgeries for each row execute function surgeries_tracking();
do $$
declare r record; c text;
begin
  for r in select id, clinic_id from surgeries where tracking_code is null loop
    loop c := surgery_tracking_code(); exit when not exists (select 1 from surgeries where clinic_id = r.clinic_id and tracking_code = c); end loop;
    update surgeries set tracking_code = c where id = r.id;
  end loop;
end $$;
create unique index if not exists surgeries_tracking_idx on surgeries (clinic_id, tracking_code);
create index if not exists surgeries_day_idx on surgeries (clinic_id, scheduled_at);
