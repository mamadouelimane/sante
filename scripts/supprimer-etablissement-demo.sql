-- Gravity Santé — suppression complète de l'établissement de démonstration et de ses comptes demo.*@gravity-sante.sn.
-- À exécuter dans l'éditeur SQL (rôle propriétaire). Les verrous qui protègent les écritures validées et les bulletins
-- sont suspendus le temps de la transaction seulement, puis rétablis.
begin;
alter table entry_lines disable trigger entry_lines_guard;
alter table journal_entries disable trigger journal_entries_guard;
alter table payslip_items disable trigger payslip_items_guard;
alter table purchase_order_items disable trigger purchase_order_items_guard;
delete from clinics where name = 'Hôpital de démonstration Gravity Santé';
delete from auth.users where email like 'demo.%@gravity-sante.sn' or email = 'demo@gravity-sante.sn';
alter table entry_lines enable trigger entry_lines_guard;
alter table journal_entries enable trigger journal_entries_guard;
alter table payslip_items enable trigger payslip_items_guard;
alter table purchase_order_items enable trigger purchase_order_items_guard;
commit;
