-- Semur-Montbard : compte avec mot de passe (03/12).
-- À passer AVANT le déploiement : le code lit ces colonnes, sans elles toutes
-- les routes du service répondent 503.
--
-- Première fois : e-mail → code → prénom, nom, mot de passe. Ensuite : e-mail
-- + mot de passe. Le code ne sert plus qu'à l'inscription et à l'oubli.
alter table covoit_comptes add column if not exists nom text not null default '';
-- scrypt$N$r$p$sel$empreinte (lib/covoit/motDePasse.ts) ; null = compte
-- d'avant, connecté par code, invité à choisir un mot de passe.
alter table covoit_comptes add column if not exists mdp_hash text;
-- Incrémentée à chaque nouveau mot de passe : les sessions des autres
-- appareils (qui portent l'ancienne valeur) tombent.
alter table covoit_comptes add column if not exists session_version integer not null default 0;
alter table covoit_comptes add column if not exists echecs_mdp smallint not null default 0;
alter table covoit_comptes add column if not exists bloque_jusqu timestamptz;
