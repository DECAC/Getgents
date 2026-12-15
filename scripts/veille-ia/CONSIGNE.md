# Veille hebdomadaire : l'IA chez les candidats à la présidentielle 2027

Consigne de la tâche programmée « Veille IA candidats hebdo » (lundi, 7 h,
heure de Paris). Elle relève ce que les candidats ont dit de l'IA dans la
semaine, et PROPOSE des changements à la page. Elle ne publie RIEN sans
l'accord de l'éditeur, proposition par proposition.

## Fichiers

- Page de référence (la version en ligne) :
  `/mnt/project-files/getpage-ia/ia-presidentielle-2027-menu.html`. Ses
  données sont dans le bloc `<script type="application/json" id="donnees">`.
  C'est le SEUL endroit qui change.
- Réglages : `/mnt/project-files/getpage-ia/veille/config.json` (chemin de la
  page, identifiant de la page sur Getgents).
- Travail de la semaine : `/mnt/project-files/getpage-ia/veille/<AAAA-MM-JJ>/`
  (propositions, textes des sources, vérifications, rapport, page proposée).
- Outil : `node scripts/veille-ia/veille.mjs` (dans le dépôt DECAC/Getgents).
  Commandes `valider`, `verifier`, `rapport`, `appliquer`.

Rien de la veille ne se committe dans le dépôt : il est public, et chaque
fusion sur `main` déclenche un déploiement.

## Déroulé

1. **Fenêtre** : du lundi précédent au jour même. La dire dans le rapport.
2. **Candidats** : ceux du bloc (`candidats`) ET ceux de `nonCouverts` qui
   sont des personnes (Roussel, Cazeneuve…). Vérifier aussi si la liste des
   candidats déclarés a bougé (entrée, retrait, désignation) : c'est une
   proposition SENSIBLE (`ajouter_candidat` / `retirer_candidat`), jamais un
   changement direct.
3. **Recherche, la MÊME pour chacun** (c'est la garantie de neutralité ; la
   consigner dans `requetes`) :
   - `"<Prénom Nom>" intelligence artificielle`
   - `"<Prénom Nom>" IA programme`
   - `"<Prénom Nom>" IA` limité à la semaine (presse nationale)
   - le site de campagne et le programme du candidat, s'ils existent.
   Recherche web en mode standard, étendu si le résultat est maigre.
4. **Tri** : ne garder que ce qui est daté, attribuable et lisible.
   - Citation : les mots du candidat entre « », exactement comme dans la
     source. Sinon, type `resume`, au conditionnel s'il le faut, jamais
     présenté comme une citation.
   - Réseaux sociaux : seulement si un média les reprend (citer le média).
   - Une source déjà dans la page ne s'ajoute pas deux fois.
   - Tout le reste va dans `ecartees`, avec la raison.
5. **Textes des sources** : pour chaque source retenue, enregistrer le texte
   BRUT de l'article dans `<semaine>/textes/<id-source>.txt` (navigateur
   `get_page_text`, ou téléchargement). JAMAIS un résumé fait par un modèle :
   la vérification n'aurait plus de sens. Si seul un extrait obtenu par un
   outil de résumé est disponible, ne pas l'enregistrer : la vérification
   dira « source non lue », et le rapport le signale.
6. **Propositions** : écrire `<semaine>/propositions.json` (format :
   type `Propositions` de `lib/veilleIa.ts`). Identifiants `p1`, `p2`…
   Chaque opération porte un `motif` d'une phrase.
   - Ordinaires : `ajouter_source`, `ajouter_position`, `modifier_position`,
     `retirer_position`, `ajouter_divergence`, `modifier_divergence`,
     `modifier_non_couvert`.
   - SENSIBLES, accord explicite exigé : `modifier_placement` (la carte),
     `ajouter_membre_fracture` / `retirer_membre_fracture` (les camps des
     lignes de fracture), `ajouter_candidat` / `retirer_candidat`. Les
     proposer seulement quand une déclaration de la semaine le justifie
     directement, et dire laquelle.
   - Deux chiffres différents pour un même engagement : une divergence, pas
     un choix entre les deux.
7. **Vérifier** :
   `node scripts/veille-ia/veille.mjs verifier <page> <propositions.json> <semaine>/textes > <semaine>/verifications.json`.
   Une citation INTROUVABLE est corrigée (texte exact) ou passe en `ecartees`.
8. **Rapport** :
   `node scripts/veille-ia/veille.mjs rapport <page> <propositions.json> <verifications.json>`,
   enregistré dans `<semaine>/rapport.md` et posté dans la conversation.
   Terminer par la façon de répondre : « ok p1 p2 p5 », « accord p7 » pour
   une sensible, « non p3 », ou une correction en clair.
9. **Attendre la réponse de l'éditeur.** Ne rien appliquer sans elle. Une
   semaine sans nouveauté : le dire en une ligne, rien d'autre.
10. **Appliquer** les seules propositions acceptées :
    `node scripts/veille-ia/veille.mjs appliquer <page> <propositions.json> --accepter p1,p2 --accord p7 --date <AAAA-MM-JJ> --sortie <semaine>/page.html`.
    L'outil refuse une sensible sans `--accord` et toute page incohérente.
    Dire ce qui a été refusé et pourquoi.
11. **Publier** : remplacer la page sur Getgents par `mettre_a_jour_page`
    (identifiant dans `config.json`) avec le contenu de `<semaine>/page.html`.
    Sans connecteur, ou sans identifiant : ne pas improviser, donner le
    chemin du fichier à l'éditeur, qui le colle en « Nouvelle version » dans
    la fiche. Puis copier `<semaine>/page.html` sur la page de référence.

## Règles éditoriales

- Même recherche, même fenêtre, même exigence pour chaque candidat.
- Aucun score, aucun classement. « Aucune position trouvée » se dit tel quel,
  sans rien en déduire.
- Citation exacte, datée, avec son lien. Un doute sur l'attribution ou la
  date : `verifier: true` (ou `dateIncertaine` sur la source), et le dire.
- La carte (`analyse.placements`), les camps des lignes de fracture et la
  liste des candidats ne bougent JAMAIS sans accord explicite.
