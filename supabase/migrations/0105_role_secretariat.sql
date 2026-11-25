-- Rôle « secrétariat médical » (valeur ajoutée seule, avant tout usage : contrainte de PostgreSQL sur les énumérations).
alter type staff_role add value if not exists 'secretariat';
