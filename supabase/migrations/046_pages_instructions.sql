-- Pages : instructions de l'assistant, écrites ou importées par l'auteur (08/12).
--
-- Un seul texte par page (ton, sujets à éviter, informations utiles : CV
-- complet, FAQ, disponibilité…), lu par l'assistant avec la page pour TOUS
-- les destinataires, jamais montré au lecteur. Un fichier importé (PDF,
-- Word, texte) est converti en texte DANS LE NAVIGATEUR : seul le texte est
-- gardé, et le nom du fichier pour mémoire.
--
-- Table NOUVELLE : déployé avant la migration, l'assistant marche comme
-- avant (sans instructions) et la fiche dit que la migration manque.

create table if not exists public.pages_instructions (
  page_id     uuid primary key references public.pages(id) on delete cascade,
  texte       text not null,
  source      text,
  updated_at  timestamptz not null default now()
);

alter table public.pages_instructions enable row level security;
