-- Mesure de charge (100 000 patients, 300 000 consultations et factures) : le décompte des factures impayées,
-- affiché sur l'accueil, parcourait toutes les factures de l'établissement. Index par établissement et statut.
create index if not exists invoices_clinic_status_idx on invoices(clinic_id, status);
-- sorties du mois (tableaux de bord, durée de séjour) : recherche par date de sortie
create index if not exists admissions_clinic_discharged_idx on admissions(clinic_id, discharged_at) where discharged_at is not null;
