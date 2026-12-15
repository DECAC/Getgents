-- SIGNALEMENTS des lecteurs d'une page (15/12) : la page dessine son propre
-- formulaire et appelle `window.getgents.signaler({titre, description,
-- source})`. Plusieurs signalements par lien, sans nom ni adresse.
--
-- À passer AVANT le déploiement pour que le réglage s'enregistre. Sans elle :
-- le bloc de la fiche dit « migration », les envois répondent « indisponible »,
-- rien d'autre ne change.

create table if not exists public.pages_signalements_reglage (
  page_id     uuid primary key references public.pages(id) on delete cascade,
  actif       boolean not null default false,
  updated_at  timestamptz not null default now()
);

create table if not exists public.pages_signalements (
  id            uuid primary key default gen_random_uuid(),
  page_id       uuid not null references public.pages(id) on delete cascade,
  -- Le lien d'où vient le signalement ; gardé s'il est supprimé.
  jeton         text references public.artefacts_partages(jeton) on delete set null,
  titre         text not null,
  description   text not null,
  source        text,
  statut        text not null default 'nouveau' check (statut in ('nouveau', 'retenu', 'ecarte')),
  -- Doublon exact refusé (même texte sur la même page).
  empreinte     text not null,
  -- Empreinte SALÉE de l'IP, pour le débit seulement ; effacée après 48 h.
  empreinte_ip  text,
  created_at    timestamptz not null default now(),
  vue_at        timestamptz,
  unique (page_id, empreinte)
);

create index if not exists pages_signalements_page_idx on public.pages_signalements (page_id, created_at desc);
create index if not exists pages_signalements_ip_idx on public.pages_signalements (page_id, empreinte_ip, created_at desc) where empreinte_ip is not null;

alter table public.pages_signalements_reglage enable row level security;
alter table public.pages_signalements enable row level security;
