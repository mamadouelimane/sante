-- Rôle « Archiviste » (valeur d'énumération ajoutée seule, avant usage).
alter type staff_role add value if not exists 'archives';
