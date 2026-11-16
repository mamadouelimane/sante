-- Gravity Santé — préproduction, étape 1 : nouveaux rôles.
-- À exécuter seul (une valeur d'énumération ne peut pas être utilisée dans la transaction qui la crée).
alter type staff_role add value if not exists 'pharmacie';
alter type staff_role add value if not exists 'direction';
