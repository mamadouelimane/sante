begin;
do $$
declare
  clinic uuid := gen_random_uuid();
  hr uuid := gen_random_uuid();
  accountant uuid := gen_random_uuid();
  employee_account uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  worker uuid; run uuid; slip uuid; item uuid; salary_entry uuid;
  net_pay bigint;
  m date := date_trunc('month', current_date)::date;
begin
  insert into clinics(id,name) values(clinic,'Recette RH et paie');
  insert into auth.users(id,email) values
    (hr,'rh-payroll@example.invalid'), (accountant,'accountant-payroll@example.invalid'),
    (employee_account,'agent-payroll@example.invalid'), (outsider,'other-payroll@example.invalid');
  insert into profiles(id,clinic_id,full_name,role) values
    (hr,clinic,'RH fictif','rh'), (accountant,clinic,'Comptable fictif','comptable'),
    (employee_account,clinic,'Agent fictif','labo'), (outsider,clinic,'Autre agent fictif','caisse');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',hr::text,true);
  insert into employees(clinic_id, profile_id, first_name, last_name, job_title, hire_date, base_salary)
  values(clinic,employee_account,'Agent','Fictif','Agent de recette',m,310000) returning id into worker;
  run := prepare_pay_run(m);
  select id into strict slip from payslips where run_id=run and employee_id=worker;
  perform save_payslip_item(slip,null,'gain','Garde fictive',15000);
  select id into strict item from payslip_items where payslip_id=slip;
  if (select gross from payslips where id=slip) is distinct from 325000
    or (select gross from pay_runs where id=run) is distinct from 325000 then
    raise exception 'L’ajout de la prime doit recalculer le bulletin et la paie';
  end if;
  perform save_payslip_item(slip,item,null,null,null);
  if (select gross from payslips where id=slip) is distinct from 310000
    or (select gross from pay_runs where id=run) is distinct from 310000 then
    raise exception 'Le retrait de la prime doit recalculer le bulletin et la paie';
  end if;
  perform save_payslip_item(slip,null,'gain','Garde fictive',15000);
  select id into strict item from payslip_items where payslip_id=slip;

  perform set_config('request.jwt.claim.sub',employee_account::text,true);
  if exists(select from payslips where id=slip) then raise exception 'Projet visible par le salarié'; end if;
  perform set_config('request.jwt.claim.sub',hr::text,true);
  select net into strict net_pay from payslips where id=slip;
  salary_entry := validate_pay_run(run);
  begin
    perform save_payslip_item(slip,item,null,null,null);
    raise exception 'Modification acceptée après validation';
  exception when raise_exception then
    if sqlerrm not like 'Paie validée%' then raise; end if;
  end;
  if not exists(select from payslip_items where id=item) then raise exception 'Prime perdue après validation'; end if;
  perform set_config('request.jwt.claim.sub',employee_account::text,true);
  if not exists(select from payslips where id=slip) then raise exception 'Bulletin validé inaccessible au salarié'; end if;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  if exists(select from payslips where id=slip) then raise exception 'Bulletin visible par un autre salarié'; end if;

  perform set_config('request.jwt.claim.sub',accountant::text,true);
  perform pay_pay_run(run,m+27);
  if not exists(select from journal_entries where id=salary_entry and source_id=run and source_type='paie' and status='validee')
    or (select credit from entry_lines where entry_id=salary_entry and account='421') is distinct from net_pay
    or (select status from pay_runs where id=run) is distinct from 'paye'
    or (select l.debit from journal_entries j join entry_lines l on l.entry_id=j.id
        where j.clinic_id=clinic and j.source_type='paiement_paie' and l.account='421') is distinct from net_pay
    or (select count(*) from journal_entries where clinic_id=clinic and source_type in ('paie','paiement_paie')) <> 2
    or exists (
      select from journal_entries j left join entry_lines l on l.entry_id=j.id where j.clinic_id=clinic
      group by j.id having count(l.id)<2 or sum(l.debit)<>sum(l.credit)
    ) then
    raise exception 'Écritures de salaire ou de règlement incorrectes';
  end if;
end $$;
rollback;
