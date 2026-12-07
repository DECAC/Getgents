-- Semur-Montbard : parcours allégé, SANS mot de passe (07/12).
-- À passer AVANT le déploiement : le code lit cette colonne, sans elle toutes
-- les routes du service répondent 503.
--
-- Une cloche par train : un e-mail dès qu'une place ou une demande y apparaît,
-- quel que soit le jour. Remplace « train habituel » + jours de voyage.
alter table covoit_comptes add column if not exists trains_suivis text[] not null default '{}';

-- Reprise : les trains habituels d'avant deviennent des trains suivis.
update covoit_comptes
   set trains_suivis = array_remove(array[train_aller, train_retour], null)
 where trains_suivis = '{}' and (train_aller is not null or train_retour is not null);

-- Les colonnes d'avant (nom, mdp_hash, frequence, rythme, jours, role,
-- train_aller, train_retour, carburant, echecs_mdp, bloque_jusqu) ne sont plus
-- lues ; gardées pour pouvoir revenir en arrière, à retirer plus tard.
-- Les hachages de mot de passe n'ont plus d'usage : on les efface.
update covoit_comptes set mdp_hash = null where mdp_hash is not null;
