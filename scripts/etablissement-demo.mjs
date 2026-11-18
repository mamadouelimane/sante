#!/usr/bin/env node
/**
 * Gravity Santé — création d'un établissement de démonstration avec trois mois d'activité fictive.
 *
 * Usage (depuis la racine du projet) :
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… SUPABASE_ANON_KEY=… DEMO_PASSWORD='…' \
 *   node scripts/etablissement-demo.mjs [--reset]
 *
 * - Crée « Hôpital de démonstration Gravity Santé » (marqué démonstration) et un compte par rôle, tous avec le mot de passe
 *   DEMO_PASSWORD (10 caractères au moins, lettres et chiffres). On se connecte avec demo@gravity-sante.sn puis on change
 *   de rôle depuis le menu ; les autres comptes (demo.<rôle>@gravity-sante.sn) portent l'activité de chaque métier.
 * - Toutes les personnes et données sont fictives. Aucune donnée réelle n'est utilisée.
 * - --reset supprime d'abord l'établissement de démonstration et ses comptes ; une fois la comptabilité validée,
 *   la suppression passe par scripts/supprimer-etablissement-demo.sql (éditeur SQL).
 * Les opérations métier (paie, comptabilité, achats, rapport mensuel) passent par les fonctions de la base
 * sous l'identité du rôle concerné, exactement comme dans l'application.
 */
import { seedDemo } from "../src/lib/demo-seed.mjs";

seedDemo({
  url: process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL,
  service: process.env.SUPABASE_SERVICE_ROLE_KEY,
  anon: process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  password: process.env.DEMO_PASSWORD,
  reset: process.argv.includes("--reset"),
}).catch((e) => { console.error(`\nÉchec : ${e.message}`); process.exit(1); });
