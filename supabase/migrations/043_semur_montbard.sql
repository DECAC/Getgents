-- Semur-Montbard (03/12) : covoiturage vers les TGV de Montbard.
-- À passer AVANT le déploiement : sans ces tables, /semur-montbard répond
-- « service indisponible » (aucune autre partie de Getgents n'en dépend).
--
-- Les voyageurs ne sont PAS des comptes Supabase (auth.users) : ils se
-- connectent par un code e-mail, et le serveur seul lit ces tables (clé de
-- service). RLS activée sans politique : fermé à anon et authenticated.

create table if not exists covoit_comptes (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  complet boolean not null default false,
  prenom text not null default '',
  telephone text not null default '',
  frequence text not null default 'occasionnel' check (frequence in ('occasionnel', 'regulier')),
  rythme text check (rythme in ('fixes', 'variables')),
  jours smallint[] not null default '{}',
  role text not null default 'les2' check (role in ('conducteur', 'passager', 'les2')),
  train_aller text,
  train_retour text,
  carburant text not null default 'gazole' check (carburant in ('gazole', 'e10', 'sp98', 'electrique')),
  notif_email boolean not null default true,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);

create table if not exists covoit_codes (
  email text primary key,
  code_hash text,
  code_expire timestamptz,
  essais smallint not null default 0,
  dernier_envoi timestamptz,
  envois_jour smallint not null default 0,
  jour_envois date
);

create table if not exists covoit_annonces (
  id uuid primary key default gen_random_uuid(),
  compte_id uuid not null references covoit_comptes(id) on delete cascade,
  sorte text not null check (sorte in ('offre', 'demande')),
  jour date not null,
  train_id text not null,
  places smallint,
  depart text,
  adresse text,
  annulee boolean not null default false,
  cree_le timestamptz not null default now()
);
create index if not exists covoit_annonces_jour on covoit_annonces (jour, train_id);

create table if not exists covoit_accords (
  id uuid primary key default gen_random_uuid(),
  annonce_id uuid not null references covoit_annonces(id) on delete cascade,
  compte_id uuid not null references covoit_comptes(id) on delete cascade,
  statut text not null default 'envoyee' check (statut in ('envoyee', 'acceptee', 'refusee', 'annulee')),
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  unique (annonce_id, compte_id)
);

-- Changements d'horaire déjà annoncés (lib/covoit/horaires.ts) : une fois chacun.
create table if not exists covoit_changements_annonces (
  signature text primary key,
  annonce_le timestamptz not null default now(),
  destinataires integer not null default 0
);

alter table covoit_comptes enable row level security;
alter table covoit_codes enable row level security;
alter table covoit_annonces enable row level security;
alter table covoit_accords enable row level security;
alter table covoit_changements_annonces enable row level security;
