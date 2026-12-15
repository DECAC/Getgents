-- PAGES PUBLIQUES et INDEXABLES (`/p/<adresse>`, 15/12) : une page ouverte à
-- tous, sans lien privé. Coupée par défaut (ligne absente = non publiée), et
-- la plateforme ne sert rien tant que `PAGES_PUBLIQUES` ne vaut pas « 1 ».
--
-- À passer AVANT le déploiement. Sans elle : le bloc de la fiche dit
-- « migration », /p/<adresse> répond 404, rien d'autre ne change.

create table if not exists public.pages_publiques (
  page_id        uuid primary key references public.pages(id) on delete cascade,
  owner_id       uuid not null,
  -- Unique pour TOUTES les lignes : une adresse dépubliée reste à son auteur
  -- (sinon un tiers pourrait la reprendre et récupérer ses liens entrants).
  adresse        text not null unique check (adresse ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(adresse) between 3 and 48),
  -- Qui publie : NOMMÉ sur la page (la plateforme n'est que l'hébergeur).
  editeur        text not null check (char_length(editeur) between 2 and 120),
  actif          boolean not null default false,
  publiee_at     timestamptz,
  depubliee_at   timestamptz,
  -- Texte lisible par les moteurs, tiré du RENDU de la version `texte_version`.
  texte          text not null default '',
  texte_version  integer,
  texte_rendu    boolean not null default false,
  updated_at     timestamptz not null default now()
);

create index if not exists pages_publiques_actives on public.pages_publiques (adresse) where actif;
create index if not exists pages_publiques_owner on public.pages_publiques (owner_id);

-- Lu et écrit par le serveur seulement (clé de service) : aucune politique.
alter table public.pages_publiques enable row level security;
