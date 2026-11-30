"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./StudioPubliciste.module.css";
import { apiFetchInit } from "@/lib/apiFetch";
import { Lecteur } from "./Lecteur";
import { Visionneuse } from "./Animatique";
import { arreterLecture, enchainer, lignesManquantes, preparerLignes, urlFichier } from "./lignesVoix";
import { avancer, brancherSon, caler, capacites, dessinerImage, fabriquerMp4, mixer, preparerImage, preparerVideo, type ImageScene } from "./rendu";
import { calendrier, sceneA, nomFichierFilm, FORMAT_VERTICAL, GAIN_VOIX_GEMINI, GAIN_VOIX_MISTRAL, type Calendrier, type SceneFilm } from "@/lib/filmRendu";
import type { EtatProjet, FichePubliciste } from "@/lib/publiciste";
import { MA_VOIX, VOIX_GEMINI, JEUX_VOIX, type IdVoix } from "@/lib/publicisteDirection";
import { dureeTotale, type Scene } from "@/lib/publicisteStoryboard";
import {
  COUT_IMAGE_ESTIME,
  COUT_MUSIQUE_ESTIME,
  dureePlan,
  fichiersAReprendre,
  imagePerimee,
  planAFilmer,
  planPret,
  prixPlan,
  qualitesPlans,
  restant,
  type EtatProduction,
  type PlanImages,
  type QualitePlan,
} from "@/lib/publicisteProduction";

/**
 * Publiciste, étape « Production » (8ᵉ), conforme à la maquette validée le
 * 30/11 (`mockups/recit/publiciste/production.html`) : on y SUIT et on y
 * RETOUCHE ce que le clic « Valider et lancer la production » a lancé — pas
 * de second devis, pas de second bouton de lancement.
 *
 * Générations pilotées par la PAGE (décision du 27/11) : plan des images,
 * puis images trois par trois, musique complète et répliques en parallèle.
 * Un onglet fermé en cours de route reprend ce qui manque à la réouverture.
 * Le film est monté et encodé ICI (WebCodecs), et reste sur l'appareil.
 */

const VOIX_DEFAUT: IdVoix = "charon";
const euros = (x: number) => x.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " $";
const nomVoix = (id: string) => (id === MA_VOIX ? "Ma voix" : (VOIX_GEMINI.find((v) => v.id === id)?.nom ?? id));
const arrondi = (x: number) => Math.round(x * 10000) / 10000;

export function EtapeProduction({
  projetId,
  etat,
  modifier,
  fiche,
  coutDirection,
}: {
  projetId: string | null;
  etat: EtatProjet;
  modifier: (f: (e: EtatProjet) => EtatProjet) => void;
  fiche: FichePubliciste;
  coutDirection: number;
}) {
  const scenes = etat.storyboard?.scenes ?? [];
  const p = etat.production;
  const voix = (etat.choix.voix as IdVoix | undefined) ?? VOIX_DEFAUT;
  const [planEnCours, setPlanEnCours] = useState(false);
  const [enCours, setEnCours] = useState<Record<string, boolean>>({});
  const [echecs, setEchecs] = useState<Record<string, string>>({});
  const [voixProgres, setVoixProgres] = useState<string | null>(null);
  const [remarques, setRemarques] = useState<Record<string, string | undefined>>({});
  const [vue, setVue] = useState<number | null>(null);
  const lance = useRef(false);
  const video = etat.livrable === "film-video";
  const qualites = qualitesPlans(scenes, etat.qualites);
  /** Plans en cours d'envoi (avant que le travail n'ait un identifiant). */
  const envois = useRef(new Set<string>());

  const mettre = (f: (p: EtatProduction) => EtatProduction) => modifier((e) => (e.production ? { ...e, production: f(e.production) } : e));
  const marquer = (cle: string, v: boolean) => setEnCours((s) => ({ ...s, [cle]: v }));
  const echouer = (cle: string, m: string) => setEchecs((s) => ({ ...s, [cle]: m }));

  const poster = async (chemin: string, corps: object) => {
    const r = await fetch(`/api/publiciste/projets/${projetId}/production/${chemin}`, apiFetchInit({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }));
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error(j?.message ?? `réf. ${r.status}`);
    return j;
  };

  const faireImage = async (plan: PlanImages, s: Scene, remarque?: string) => {
    marquer(s.id, true);
    echouer(s.id, "");
    try {
      const j = await poster("image", { scene: s.id, plan, remarque });
      mettre((x) => ({
        ...x,
        images: { ...x.images, [s.id]: { fichier: j.nom, cout: j.cout, voit: s.voit, ...(remarque ? { remarque } : {}) } },
        depense: arrondi(x.depense + (j.cout ?? 0)),
      }));
      setRemarques((r) => ({ ...r, [s.id]: undefined }));
    } catch (e) {
      echouer(s.id, (e as Error).message);
    } finally {
      marquer(s.id, false);
    }
  };

  const faireMusique = async () => {
    marquer("musique", true);
    echouer("musique", "");
    try {
      const j = await poster("musique", { duree: dureeTotale(scenes) });
      mettre((x) => ({ ...x, musique: { fichier: j.nom, cout: j.cout }, depense: arrondi(x.depense + (j.cout ?? 0)) }));
    } catch (e) {
      echouer("musique", (e as Error).message);
    } finally {
      marquer("musique", false);
    }
  };

  const faireVoix = async () => {
    if (!projetId) return;
    const manquantes = lignesManquantes(etat, voix, scenes);
    if (!manquantes.length) return;
    setVoixProgres(`0 sur ${manquantes.length}`);
    const r = await preparerLignes(projetId, voix, manquantes, modifier, (k) => setVoixProgres(`${k} sur ${manquantes.length}`));
    setVoixProgres(null);
    if (r.echecs) echouer("voix", `${r.echecs} réplique${r.echecs > 1 ? "s" : ""} non dite${r.echecs > 1 ? "s" : ""} (${r.message})`);
  };

  /** Film vidéo : confie le plan d'une scène à Veo. Le travail est gardé dans le projet, interrogé ensuite. */
  const filmer = async (s: Scene, opts: { qualite?: QualitePlan; remarque?: string } = {}) => {
    const img = p?.images[s.id]?.fichier;
    if (!projetId || !p || !img || envois.current.has(s.id)) return;
    const qualite = opts.qualite ?? qualites[s.id] ?? "std";
    const duree = dureePlan(s.duree);
    envois.current.add(s.id);
    marquer(`v-${s.id}`, true);
    echouer(`v-${s.id}`, "");
    try {
      const j = await poster("video", { scene: s.id, image: img, qualite, duree, plan: p.plan, remarque: opts.remarque });
      mettre((x) => ({ ...x, videos: { ...x.videos, [s.id]: { job: j.job, qualite, duree, image: img, ...(opts.remarque ? { remarque: opts.remarque } : {}) } } }));
    } catch (e) {
      echouer(`v-${s.id}`, (e as Error).message);
    } finally {
      envois.current.delete(s.id);
      marquer(`v-${s.id}`, false);
    }
  };

  /** Interroge les plans en cours ; range ceux qui sont faits. */
  const suivre = async () => {
    if (!projetId || !p?.videos) return;
    for (const [id, v] of Object.entries(p.videos)) {
      if (!v.job || v.fichier) continue;
      try {
        const r = await fetch(`/api/publiciste/projets/${projetId}/production/video?job=${encodeURIComponent(v.job)}&scene=${id}`, apiFetchInit());
        const j = await r.json().catch(() => null);
        if (!r.ok) continue;
        if (j?.statut === "fait") {
          mettre((x) => {
            const cur = x.videos?.[id];
            if (!cur || cur.job !== v.job) return x; // déjà rangé, ou remplacé entre-temps
            return { ...x, videos: { ...x.videos, [id]: { qualite: cur.qualite, duree: cur.duree, image: cur.image, fichier: j.nom, cout: j.cout, ...(cur.remarque ? { remarque: cur.remarque } : {}) } }, depense: arrondi(x.depense + (j.cout ?? 0)) };
          });
        } else if (j?.statut === "echec") {
          echouer(`v-${id}`, j.message ?? "échec");
          mettre((x) => {
            const cur = x.videos?.[id];
            if (!cur || cur.job !== v.job) return x;
            return { ...x, videos: { ...x.videos, [id]: { qualite: cur.qualite, duree: cur.duree, image: cur.image } } };
          });
        }
      } catch {
        /* réseau : on réessaie au prochain tour */
      }
    }
  };
  const suivreRef = useRef(suivre);
  suivreRef.current = suivre;
  const enAttente = video && Object.values(p?.videos ?? {}).some((v) => v.job && !v.fichier);
  useEffect(() => {
    if (!enAttente) return;
    void suivreRef.current();
    const t = window.setInterval(() => void suivreRef.current(), 10_000);
    return () => window.clearInterval(t);
  }, [enAttente]);

  // Film vidéo : chaque image prête part au tournage, trois plans à la fois au plus. Un plan en échec attend un clic.
  useEffect(() => {
    if (!video || !p || !projetId) return;
    const enCoursN = Object.values(p.videos ?? {}).filter((v) => v.job && !v.fichier).length + envois.current.size;
    const candidats = scenes.filter((s) => planAFilmer(p, s.id) && !envois.current.has(s.id) && !echecs[`v-${s.id}`] && !p.videos?.[s.id]?.job);
    for (const s of candidats.slice(0, Math.max(0, 3 - enCoursN))) void filmer(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video, p?.images, p?.videos, p?.figes, echecs]);

  /** Produit ce qui manque : plan, puis images trois par trois ; musique et voix en parallèle. */
  const produire = async () => {
    if (!projetId || !p) return;
    let reste = restant(p, scenes);
    // D'abord, reprendre ce qui a été payé par un onglet fermé trop tôt (fichier rangé, projet pas mis à jour).
    if (reste.images.length || reste.musique) {
      try {
        const lire = async (prefixe: string) =>
          ((await (await fetch(`/api/publiciste/projets/${projetId}/fichiers?prefixe=${prefixe}`, apiFetchInit())).json()).fichiers ?? []) as { nom: string; cout: number }[];
        const [imgs, mus] = await Promise.all([lire("image-"), lire("musique-complete-")]);
        const r = fichiersAReprendre(p, reste.images, imgs, mus);
        const ids = Object.keys(r.images);
        if (ids.length || r.musique) {
          mettre((x) => ({
            ...x,
            images: { ...x.images, ...Object.fromEntries(ids.map((id) => [id, { fichier: r.images[id].nom, cout: r.images[id].cout, voit: scenes.find((s) => s.id === id)?.voit }])) },
            ...(r.musique && !x.musique ? { musique: { fichier: r.musique.nom, cout: r.musique.cout } } : {}),
            depense: arrondi(x.depense + ids.reduce((a, id) => a + r.images[id].cout, 0) + (r.musique && !x.musique ? r.musique.cout : 0)),
          }));
          reste = { ...reste, images: reste.images.filter((id) => !ids.includes(id)), musique: reste.musique && !r.musique };
        }
      } catch {
        /* sans liste, on produit ce qui manque */
      }
    }
    const taches: Promise<unknown>[] = [];
    if (reste.musique) taches.push(faireMusique());
    taches.push(faireVoix());
    let plan = p.plan;
    if (reste.plan) {
      setPlanEnCours(true);
      echouer("plan", "");
      try {
        const j = await poster("plan", {});
        plan = j.plan as PlanImages;
        mettre((x) => ({ ...x, plan: j.plan, depense: arrondi(x.depense + (j.cout ?? 0)) }));
      } catch (e) {
        echouer("plan", (e as Error).message);
        plan = undefined;
      } finally {
        setPlanEnCours(false);
      }
    }
    if (plan) {
      const file = scenes.filter((s) => reste.images.includes(s.id));
      const travailleur = async () => {
        for (let s = file.shift(); s; s = file.shift()) await faireImage(plan!, s);
      };
      taches.push(travailleur(), travailleur(), travailleur());
    }
    await Promise.all(taches);
  };

  // À l'ouverture : ce que « Valider et lancer » a commandé et qui manque encore est produit (une fois par visite).
  useEffect(() => {
    if (lance.current || !projetId || !p || !scenes.length) return;
    lance.current = true;
    void produire();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projetId, !!p]);

  useEffect(() => () => arreterLecture(), []);

  if (!p) {
    return (
      <>
        <Intro />
        <div className={styles.aVenir}>La production n&apos;est pas lancée : validez d&apos;abord la direction à l&apos;étape « Résumé ».</div>
      </>
    );
  }

  const faites = scenes.filter((s) => p.images[s.id]?.fichier).length;
  const imagesEnCours = scenes.filter((s) => enCours[s.id]).length;
  const lignes = etat.voix?.lignes?.[voix] ?? {};
  const voixPrete = scenes.every((s) => !s.vo || lignes[s.id]?.texte === s.vo);
  const figes = p.figes ?? [];
  const plansFaits = video ? scenes.filter((s) => planPret(p, s.id) || figes.includes(s.id)).length : scenes.length;
  const plansEnCours = video ? scenes.filter((s) => (p.videos?.[s.id]?.job && !p.videos[s.id].fichier) || enCours[`v-${s.id}`]).length : 0;
  const tout = faites === scenes.length && !!p.musique && voixPrete && plansFaits === scenes.length;
  const occupe = planEnCours || imagesEnCours > 0 || !!enCours.musique || !!voixProgres;
  const reste = restant(p, scenes);
  const aReprendre = !occupe && (reste.images.length > 0 || reste.musique || !voixPrete);

  const bulle = video
    ? tout
      ? [
          `Les ${scenes.length} plans sont prêts. Regardez-les jusqu'au bout : la qualité standard peut dériver en fin de plan, et le montage n'en garde que la durée de la scène.`,
          "Un plan ne vous va pas ? Refaites-le, passez-le en soigné, ou gardez l'image animée à sa place : le film se remonte tout seul.",
        ]
      : [
          faites < scenes.length
            ? "Les images de départ arrivent. Regardez-les dès qu'elles sont là : une image refaite avant d'être filmée coûte 0,14 $, un plan refait coûte son prix entier."
            : "Les images de départ sont prêtes.",
          "Les plans se filment au fur et à mesure que leur image est prête, trois à la fois : comptez deux minutes par plan.",
        ]
    : tout
    ? [
        "Le film est prêt : toutes les images, la voix et la musique. Regardez-le ici, puis fabriquez la vidéo.",
        "Une image ou la musique ne vous va pas ? Refaites-la : seul ce morceau est régénéré, et le film se remonte tout seul.",
      ]
    : [
        planEnCours
          ? "Je prépare les images : je décide, scène par scène, dessin ou photo, et je fixe l'apparence des personnages pour qu'on les reconnaisse d'une image à l'autre."
          : "Les images arrivent trois par trois. Regardez-les dès qu'elles sont là : si l'une ne vous va pas, refaites-la seule, avec un mot sur ce qui cloche.",
        p.musique ? "La musique complète est prête. Le montage commencera quand toutes les images seront faites." : "La musique complète se compose en même temps.",
      ];

  const imgProd = scenes.reduce((a, s) => a + (p.images[s.id]?.cout ?? 0), 0);
  const plansProd = Object.values(p.videos ?? {}).reduce((a, v) => a + (v.cout ?? 0), 0);
  const autres = Math.max(0, p.depense - imgProd - (p.musique?.cout ?? 0) - plansProd);

  return (
    <>
      <Intro />
      <div className={styles.bulle}>
        <span className={styles.avatar} aria-hidden="true">
          P
        </span>
        <div className={styles.bulleTxt}>
          {bulle.map((b, i) => (
            <p key={i}>{b}</p>
          ))}
        </div>
      </div>
      {aReprendre && projetId && (
        <div className={styles.lancer}>
          <button type="button" className={[styles.bouton, styles.corail].join(" ")} onClick={() => void produire()}>
            Reprendre la production
          </button>
          <span className={styles.note}>
            Il manque {[reste.images.length ? `${reste.images.length} image${reste.images.length > 1 ? "s" : ""}` : "", reste.musique ? "la musique" : "", !voixPrete ? "des répliques" : ""].filter(Boolean).join(", ")} (≈{" "}
            {euros(reste.images.length * COUT_IMAGE_ESTIME + (reste.musique ? COUT_MUSIQUE_ESTIME : 0))}).
          </span>
        </div>
      )}

      <section className={styles.bloc} aria-labelledby="t-images">
        <div className={styles.blocTete}>
          <h3 id="t-images">
            <span className={styles.numBloc}>1</span>
            {video ? "Images de départ" : "Images finales"}
          </h3>
          <span className={[styles.puceEtat, faites === scenes.length ? styles.puceOk : occupe ? styles.puceCours : ""].join(" ")}>
            {faites === scenes.length ? `${faites} sur ${scenes.length}` : `${faites} sur ${scenes.length}${imagesEnCours ? ` · ${imagesEnCours} en cours` : planEnCours ? " · plan en cours" : ""}`}
          </span>
        </div>
        {faites < scenes.length && (
          <div className={styles.avance}>
            <i style={{ width: `${(faites / Math.max(1, scenes.length)) * 100}%` }} />
          </div>
        )}
        {echecs.plan && (
          <p className={styles.alerte} role="status">
            Le plan des images n&apos;a pas pu être fait ({echecs.plan}).
          </p>
        )}
        <p className={styles.note} style={{ margin: 0 }}>
          {video
            ? "L'image finale de chaque scène, dans le style et la palette choisis. C'est la première image de son plan : refaites-la avant qu'il soit filmé, c'est moins cher."
            : "Une image par scène, d'après le storyboard, dans le style et la palette choisis. Touchez une image pour la comparer à son croquis."}
        </p>
        <div className={styles.images}>
          {scenes.map((s, i) => {
            const img = p.images[s.id];
            const perimee = imagePerimee(img, s);
            const zone = remarques[s.id];
            return (
              <div key={s.id} className={styles.imgScene}>
                <div className={styles.cadre}>
                  {img?.fichier && projetId ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={urlFichier(projetId, img.fichier)} alt={`Scène ${i + 1} : ${s.titre}`} loading="lazy" />
                  ) : s.croquis && projetId ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={urlFichier(projetId, s.croquis)} alt={`Croquis de la scène ${i + 1}`} className={styles.croquisGris} loading="lazy" />
                  ) : null}
                  {enCours[s.id] ? (
                    <span className={styles.etatImg}>Je peins…</span>
                  ) : echecs[s.id] ? (
                    <span className={styles.etatImg}>Échec</span>
                  ) : !img?.fichier ? (
                    <span className={styles.etatImg}>En attente</span>
                  ) : perimee ? (
                    <span className={styles.etatImg}>Scène modifiée depuis</span>
                  ) : null}
                  {img?.fichier && <button type="button" className={styles.voir} aria-label={`Comparer l'image et le croquis de la scène ${i + 1}`} onClick={() => setVue(i)} />}
                </div>
                <div className={styles.tImg}>
                  <b>{String(i + 1).padStart(2, "0")}</b>
                  <span>{s.titre}</span>
                </div>
                {echecs[s.id] && <span className={styles.note}>{echecs[s.id]}</span>}
                {(img?.fichier || echecs[s.id]) && !enCours[s.id] && p.plan && projetId && (
                  <>
                    <button type="button" className={styles.refaire} onClick={() => setRemarques((r) => ({ ...r, [s.id]: r[s.id] === undefined ? (img?.remarque ?? "") : undefined }))}>
                      {img?.fichier ? "Refaire cette image" : "Réessayer"}
                    </button>
                    {zone !== undefined && (
                      <div className={styles.refaireZone}>
                        <textarea
                          id={`refaire-${s.id}`}
                          placeholder="Ce qui ne va pas (facultatif) : la lumière, un objet, le cadrage…"
                          maxLength={400}
                          value={zone}
                          onChange={(e) => setRemarques((r) => ({ ...r, [s.id]: e.target.value }))}
                        />
                        {video && p.videos?.[s.id] && !figes.includes(s.id) && (
                          <span className={styles.note}>Le plan, déjà filmé, sera refait aussi (≈ {euros(prixPlan(s.duree, qualites[s.id]))}).</span>
                        )}
                        <button type="button" className={styles.bouton} style={{ padding: "7px 14px", fontSize: 13 }} onClick={() => void faireImage(p.plan!, s, zone.trim() || undefined)}>
                          Refaire (≈ {euros(COUT_IMAGE_ESTIME + (video && p.videos?.[s.id] && !figes.includes(s.id) ? prixPlan(s.duree, qualites[s.id]) : 0))})
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {video && (
        <PlansFilmes
          scenes={scenes}
          p={p}
          projetId={projetId}
          qualites={qualites}
          enCours={enCours}
          echecs={echecs}
          plansFaits={plansFaits}
          plansEnCours={plansEnCours}
          filmer={(s, o) => {
            if (o?.qualite) modifier((e) => ({ ...e, qualites: { ...qualitesPlans(e.storyboard?.scenes ?? [], e.qualites), [s.id]: o.qualite! } }));
            echouer(`v-${s.id}`, "");
            void filmer(s, o);
          }}
          figer={(id, oui) => mettre((x) => ({ ...x, figes: oui ? [...new Set([...(x.figes ?? []), id])] : (x.figes ?? []).filter((f) => f !== id) }))}
        />
      )}

      <section className={styles.bloc} aria-labelledby="t-son">
        <div className={styles.blocTete}>
          <h3 id="t-son">
            <span className={styles.numBloc}>{video ? 3 : 2}</span>Le son
          </h3>
          <span className={[styles.puceEtat, p.musique && voixPrete ? styles.puceOk : styles.puceCours].join(" ")}>{p.musique && voixPrete ? "Prêt" : "En cours"}</span>
        </div>
        <div className={styles.son}>
          <div className={styles.pisteSon}>
            <span className={styles.lab}>Musique complète</span>
            <h4>{nomMusique(etat) ?? "—"}</h4>
            {p.musique && projetId ? (
              <Lecteur src={urlFichier(projetId, p.musique.fichier)} libelle="la musique complète" petit />
            ) : (
              <span className={styles.note}>{enCours.musique ? "Le compositeur joue le morceau…" : echecs.musique ? `Échec (${echecs.musique}).` : "En attente."}</span>
            )}
            {p.musique && <p className={styles.note} style={{ margin: 0 }}>Coupée à la durée du film, avec un fondu de fin.</p>}
            {!enCours.musique && projetId && (p.musique || echecs.musique) && (
              <button type="button" className={styles.refaire} onClick={() => void faireMusique()}>
                {p.musique ? `Refaire la musique (≈ ${euros(COUT_MUSIQUE_ESTIME)})` : "Réessayer"}
              </button>
            )}
          </div>
          <div className={styles.pisteSon}>
            <span className={styles.lab}>Voix</span>
            <h4>
              {nomVoix(voix)}
              {etat.voix?.jeu ? ` · jeu « ${JEUX_VOIX.find((j) => j.id === etat.voix?.jeu)?.nom} »` : ""}
            </h4>
            {voixProgres ? (
              <span className={styles.note}>Répliques dites : {voixProgres}…</span>
            ) : voixPrete && projetId ? (
              <TexteEntier urls={scenes.filter((s) => s.vo).map((s) => urlFichier(projetId, lignes[s.id].fichier))} />
            ) : (
              <span className={styles.note}>{echecs.voix ? `Échec : ${echecs.voix}.` : "En attente."}</span>
            )}
            <p className={styles.note} style={{ margin: 0 }}>
              Les {scenes.filter((s) => s.vo).length} répliques du storyboard : elles ne sont redites que si leur texte a changé.
            </p>
          </div>
        </div>
      </section>

      <Montage projetId={projetId} etat={etat} scenes={scenes} pret={tout} voix={voix} titre={fiche.projet || fiche.marque || "film"} video={video} />

      <div className={styles.couts}>
        <b>Ce que coûte le projet (déjà engagé)</b>
        <div>
          <span>Direction artistique</span>
          <span>{euros(coutDirection)}</span>
        </div>
        {faites > 0 && (
          <div>
            <span>
              Production · {faites} image{faites > 1 ? "s" : ""} finale{faites > 1 ? "s" : ""}
            </span>
            <span>{euros(imgProd)}</span>
          </div>
        )}
        {video && Object.values(p.videos ?? {}).some((v) => v.cout) && (
          <div>
            <span>Production · plans filmés</span>
            <span>{euros(Object.values(p.videos ?? {}).reduce((a, v) => a + (v.cout ?? 0), 0))}</span>
          </div>
        )}
        {p.musique && (
          <div>
            <span>Production · musique complète</span>
            <span>{euros(p.musique.cout)}</span>
          </div>
        )}
        {autres > 0.005 && (
          <div>
            <span>Production · plan des images, images et plans refaits</span>
            <span>{euros(autres)}</span>
          </div>
        )}
        <div>
          <span>Voix (facturées par Google et Mistral)</span>
          <span>non relevé</span>
        </div>
        <div className={styles.tot}>
          <span>Total hors voix</span>
          <span>{euros(coutDirection + p.depense)}</span>
        </div>
      </div>

      {vue !== null && (
        <Comparer scenes={scenes} index={vue} projetId={projetId} etat={etat} aller={setVue} fermer={() => setVue(null)} />
      )}
    </>
  );
}

function Intro() {
  return (
    <div className={styles.intro}>
      <span className={styles.mono}>Étape 8 sur 8</span>
      <h2 className={styles.titre}>Production</h2>
      <p className={styles.sous}>Le film se fabrique. Suivez l&apos;avancement, revoyez chaque image, refaites ce qui ne vous va pas, puis récupérez la vidéo.</p>
    </div>
  );
}

function nomMusique(etat: EtatProjet): string | null {
  const m = etat.direction?.musique;
  return (m?.musique?.find((p) => p.id === etat.choix.musique) ?? m?.musique?.find((p) => p.id === m.recommandee))?.nom ?? null;
}

function TexteEntier({ urls }: { urls: string[] }) {
  const [joue, setJoue] = useState(false);
  return (
    <button
      type="button"
      className={styles.miniB}
      style={{ justifySelf: "start" }}
      onClick={() => {
        if (joue) {
          arreterLecture();
          return setJoue(false);
        }
        setJoue(true);
        enchainer(urls, 0.8, () => setJoue(false));
      }}
    >
      {joue ? "Arrêter" : "▶ Texte entier"}
    </button>
  );
}

const LECTURE_SVG = (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8 5.5v13l11-6.5z" />
  </svg>
);

/**
 * Film vidéo (maquette production-video.html) : un plan filmé par scène.
 * Chaque plan se regarde à côté de son image de départ ; il se refait (avec
 * un mot), passe en soigné, ou cède la place à l'image animée (gratuit).
 */
function PlansFilmes({
  scenes,
  p,
  projetId,
  qualites,
  enCours,
  echecs,
  plansFaits,
  plansEnCours,
  filmer,
  figer,
}: {
  scenes: Scene[];
  p: EtatProduction;
  projetId: string | null;
  qualites: Record<string, QualitePlan>;
  enCours: Record<string, boolean>;
  echecs: Record<string, string>;
  plansFaits: number;
  plansEnCours: number;
  filmer: (s: Scene, o?: { qualite?: QualitePlan; remarque?: string }) => void;
  figer: (id: string, oui: boolean) => void;
}) {
  const [zones, setZones] = useState<Record<string, string | undefined>>({});
  const [vue, setVue] = useState<number | null>(null);
  const figes = p.figes ?? [];
  const n = scenes.length;
  return (
    <section className={styles.bloc} aria-labelledby="t-plans-f">
      <div className={styles.blocTete}>
        <h3 id="t-plans-f">
          <span className={styles.numBloc}>2</span>Plans filmés
        </h3>
        <span className={[styles.puceEtat, plansFaits === n ? styles.puceOk : plansEnCours ? styles.puceCours : ""].join(" ")}>
          {plansFaits} sur {n}
          {plansEnCours ? ` · ${plansEnCours} en cours` : ""}
        </span>
      </div>
      {plansFaits < n && (
        <div className={styles.avance}>
          <i style={{ width: `${(plansFaits / Math.max(1, n)) * 100}%` }} />
        </div>
      )}
      <p className={styles.note} style={{ margin: 0 }}>
        Chaque image s&apos;anime en un plan de 4 à 8 s. Touchez un plan pour le regarder. S&apos;il dérive, refaites-le avec un mot sur ce qui cloche, passez-le en soigné, ou gardez
        l&apos;image animée, comme dans le film d&apos;images.
      </p>
      <div className={styles.images}>
        {scenes.map((s, i) => {
          const v = p.videos?.[s.id];
          const pret = planPret(p, s.id);
          const fige = figes.includes(s.id);
          const img = p.images[s.id]?.fichier;
          const q = v?.qualite ?? qualites[s.id] ?? "std";
          const filme = !!(v?.job && !v.fichier) || !!enCours[`v-${s.id}`];
          const echec = echecs[`v-${s.id}`];
          const zone = zones[s.id];
          return (
            <div key={s.id} className={styles.imgScene}>
              <div className={styles.cadre}>
                {pret && projetId ? (
                  <video src={urlFichier(projetId, pret.fichier!)} poster={img ? urlFichier(projetId, img) : undefined} muted loop playsInline preload="metadata" aria-label={`Plan ${i + 1} : ${s.titre}`} />
                ) : img && projetId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={urlFichier(projetId, img)} alt={`Scène ${i + 1} : ${s.titre}`} className={fige ? undefined : styles.croquisGris} loading="lazy" />
                ) : s.croquis && projetId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={urlFichier(projetId, s.croquis)} alt={`Croquis de la scène ${i + 1}`} className={styles.croquisGris} loading="lazy" />
                ) : null}
                <span className={[styles.qBadge, q === "soigne" && !fige ? styles.qBadgeS : ""].join(" ")}>{fige ? "Image animée" : q === "soigne" ? "Soigné" : "Standard"}</span>
                {filme ? (
                  <span className={styles.etatImg}>{q === "soigne" ? "Je filme… ≈ 3 min" : "Je filme… ≈ 2 min"}</span>
                ) : echec ? (
                  <span className={styles.etatImg}>Échec</span>
                ) : !img && !fige ? (
                  <span className={styles.etatImg}>Attend son image</span>
                ) : !pret && !fige ? (
                  <span className={styles.etatImg}>En attente</span>
                ) : null}
                {(pret || fige) && (
                  <button type="button" className={styles.lireP} aria-label={`Regarder le plan ${i + 1}`} onClick={() => setVue(i)}>
                    {LECTURE_SVG}
                  </button>
                )}
              </div>
              <div className={styles.tImg}>
                <b>{String(i + 1).padStart(2, "0")}</b>
                <span>{s.titre}</span>
              </div>
              <span className={styles.garde}>{fige ? `image · ${s.duree} s` : `${v?.duree ?? dureePlan(s.duree)} s · gardé ${s.duree} s`}</span>
              {echec && <span className={styles.note}>{echec}</span>}
              {projetId && img && !filme && (
                <div className={styles.liensPlan}>
                  {fige ? (
                    <button type="button" onClick={() => figer(s.id, false)}>
                      Revenir au plan filmé
                    </button>
                  ) : (
                    <>
                      {(pret || echec) && (
                        <button type="button" onClick={() => setZones((z) => ({ ...z, [s.id]: z[s.id] === undefined ? (v?.remarque ?? "") : undefined }))}>
                          {pret ? "Refaire ce plan" : "Réessayer"}
                        </button>
                      )}
                      {q === "std" && (pret || echec) && (
                        <button type="button" onClick={() => filmer(s, { qualite: "soigne" })}>
                          En soigné (≈ {euros(prixPlan(s.duree, "soigne"))})
                        </button>
                      )}
                      <button type="button" className={styles.disc} onClick={() => figer(s.id, true)}>
                        Garder l&apos;image (gratuit)
                      </button>
                    </>
                  )}
                </div>
              )}
              {zone !== undefined && !filme && (
                <div className={styles.refaireZone}>
                  <textarea
                    id={`refaire-plan-${s.id}`}
                    placeholder="Ce qui cloche : un geste, un objet qui flotte, la fin du plan…"
                    maxLength={400}
                    value={zone}
                    onChange={(e) => setZones((z) => ({ ...z, [s.id]: e.target.value }))}
                  />
                  <button
                    type="button"
                    className={styles.bouton}
                    style={{ padding: "7px 14px", fontSize: 13 }}
                    onClick={() => {
                      setZones((z) => ({ ...z, [s.id]: undefined }));
                      filmer(s, { remarque: zone.trim() || undefined });
                    }}
                  >
                    Refaire (≈ {euros(prixPlan(s.duree, q))})
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {vue !== null && projetId && <VoirPlan scenes={scenes} p={p} projetId={projetId} index={vue} aller={setVue} fermer={() => setVue(null)} />}
    </section>
  );
}

/** Le plan filmé à côté de son image de départ ; Échap, flèches. */
function VoirPlan({ scenes, p, projetId, index, aller, fermer }: { scenes: Scene[]; p: EtatProduction; projetId: string; index: number; aller: (i: number) => void; fermer: () => void }) {
  const n = scenes.length;
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") fermer();
      else if (e.key === "ArrowLeft") aller((index - 1 + n) % n);
      else if (e.key === "ArrowRight") aller((index + 1) % n);
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [index, n, aller, fermer]);
  const s = scenes[index];
  const img = p.images[s.id]?.fichier;
  const pret = planPret(p, s.id);
  const fige = p.figes?.includes(s.id);
  return (
    <div className={styles.visionneuse} role="dialog" aria-modal="true" aria-label="Plan filmé et image de départ" onClick={(e) => e.target === e.currentTarget && fermer()}>
      <div className={styles.vHaut}>
        <span className={styles.mono} style={{ color: "#cfc4bc" }}>
          Plan {index + 1} sur {n}
          {fige ? " · image animée" : pret ? ` · ${pret.qualite === "soigne" ? "soigné" : "standard"}, ${pret.duree} s` : ""}
        </span>
        <button type="button" onClick={fermer} autoFocus>
          Fermer
        </button>
      </div>
      <div className={styles.duo}>
        <figure>
          <figcaption>Image de départ</figcaption>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {img ? <img src={urlFichier(projetId, img)} alt={`Image de départ de la scène ${index + 1}`} /> : <span />}
        </figure>
        <figure>
          <figcaption>{fige ? "Gardée en image animée" : "Plan filmé"}</figcaption>
          {pret && !fige ? (
            <video key={pret.fichier} src={urlFichier(projetId, pret.fichier!)} controls autoPlay muted loop playsInline style={{ justifySelf: "center", maxWidth: "100%", maxHeight: "100%", borderRadius: 10, minHeight: 0, background: "#000" }} />
          ) : (
            <span>{fige ? "Le montage anime l'image : zoom lent et fondu." : "Pas encore filmé."}</span>
          )}
        </figure>
      </div>
      <div className={styles.vHaut}>
        <button type="button" aria-label="Plan précédent" onClick={() => aller((index - 1 + n) % n)}>
          ‹ Précédent
        </button>
        <span className={styles.vLegende}>{s.titre}</span>
        <button type="button" aria-label="Plan suivant" onClick={() => aller((index + 1) % n)}>
          Suivant ›
        </button>
      </div>
    </div>
  );
}

/** La visionneuse de la maquette : le croquis à côté de l'image finale. */
function Comparer({ scenes, index, projetId, etat, aller, fermer }: { scenes: Scene[]; index: number; projetId: string | null; etat: EtatProjet; aller: (i: number) => void; fermer: () => void }) {
  const s = scenes[index];
  const img = etat.production?.images[s.id]?.fichier;
  return (
    <Visionneuse
      scenes={scenes}
      index={index}
      aller={aller}
      fermer={fermer}
      src={() => null}
      double={{
        croquis: s.croquis && projetId ? urlFichier(projetId, s.croquis) : null,
        finale: img && projetId ? urlFichier(projetId, img) : null,
      }}
    />
  );
}

/** Le montage : aperçu joué dans la page (même dessin que le fichier), puis la vidéo MP4 9:16. */
function Montage({ projetId, etat, scenes, pret, voix, titre, video }: { projetId: string | null; etat: EtatProjet; scenes: Scene[]; pret: boolean; voix: IdVoix; titre: string; video: boolean }) {
  const toile = useRef<HTMLCanvasElement>(null);
  const [charge, setCharge] = useState<{ images: (ImageScene | null)[]; voix: (AudioBuffer | undefined)[]; musique: AudioBuffer | null; cal: Calendrier; cle: string } | null>(null);
  const [etatMontage, setEtatMontage] = useState<string | null>(null);
  const [joue, setJoue] = useState(false);
  const [progres, setProgres] = useState<number | null>(null);
  const [film, setFilm] = useState<{ url: string; nom: string; taille: number; blob: Blob; opus: boolean } | null>(null);
  const lecture = useRef<{ ctx: AudioContext; sources: AudioScheduledSourceNode[]; raf: number } | null>(null);
  const annule = useRef(false);
  const p = etat.production!;
  const lignes = etat.voix?.lignes?.[voix] ?? {};
  const scenesFilm: SceneFilm[] = scenes.map((s) => ({ titre: s.titre, voit: s.voit, voix: s.vo, duree: s.duree }));
  // Ce qui compose le film : si une image, une réplique ou la musique change, le montage est rechargé.
  const planDe = (id: string) => (video ? planPret(p, id)?.fichier : undefined);
  const cle = [...scenes.map((s) => `${p.images[s.id]?.fichier}:${planDe(s.id)}:${lignes[s.id]?.fichier}`), p.musique?.fichier].join("|");
  const gainVoix = voix === MA_VOIX ? GAIN_VOIX_MISTRAL : GAIN_VOIX_GEMINI;

  const arreter = () => {
    const l = lecture.current;
    if (!l) return;
    charge?.images.forEach((im) => im?.video?.pause());
    cancelAnimationFrame(l.raf);
    l.sources.forEach((s) => {
      try {
        s.stop();
      } catch {
        /* déjà arrêtée */
      }
    });
    void l.ctx.close();
    lecture.current = null;
    setJoue(false);
  };
  useEffect(() => () => {
    arreter();
    annule.current = true;
  }, []);
  useEffect(() => () => {
    if (film) URL.revokeObjectURL(film.url);
  }, [film]);

  // Un seul chargement à la fois : à la fin de la production, l'écran et un clic « Regarder » en lançaient deux,
  // et le cache du navigateur refusait des plans (ERR_CACHE_WRITE_FAILURE, vu à l'essai du 30/11).
  const enCharge = useRef<{ cle: string; p: Promise<typeof charge> } | null>(null);
  const charger = async () => {
    if (!projetId) return null;
    if (charge && charge.cle === cle) return charge;
    if (enCharge.current?.cle === cle) return enCharge.current.p;
    const p2 = chargerVraiment();
    enCharge.current = { cle, p: p2 };
    return p2.finally(() => {
      if (enCharge.current?.p === p2) enCharge.current = null;
    });
  };
  const chargerVraiment = async () => {
    if (!projetId) return null;
    setEtatMontage("Je rassemble les images, la voix et la musique…");
    const decode = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    // Hors cache (des plans de 10 à 20 Mo le saturent), et une seconde tentative.
    const blob = async (nom: string) => {
      for (let essai = 1; ; essai++) {
        try {
          const r = await fetch(urlFichier(projetId, nom), { cache: "no-store" });
          if (!r.ok) throw new Error(`fichier ${r.status}`);
          return await r.blob();
        } catch (e) {
          if (essai >= 2) throw e;
        }
      }
    };
    const audio = async (nom: string | undefined) => (nom ? decode.decodeAudioData(await (await blob(nom)).arrayBuffer()) : undefined);
    try {
      const [images, vx, musique] = await Promise.all([
        Promise.all(
          scenes.map(async (s): Promise<ImageScene | null> => {
            if (!p.images[s.id]?.fichier) return null;
            const plan = planDe(s.id);
            const [im, v] = await Promise.all([preparerImage(await blob(p.images[s.id].fichier!)), plan ? blob(plan).then(preparerVideo) : Promise.resolve(undefined)]);
            return v ? { ...im, video: v } : im;
          })
        ),
        Promise.all(scenes.map((s) => (s.vo && lignes[s.id]?.texte === s.vo ? audio(lignes[s.id].fichier) : Promise.resolve(undefined)))),
        p.musique ? audio(p.musique.fichier) : Promise.resolve(undefined),
      ]);
      const c = { images, voix: vx, musique: musique ?? null, cal: calendrier(scenesFilm, vx.map((b) => b?.duration)), cle };
      setCharge(c);
      setEtatMontage(null);
      return c;
    } catch (e) {
      setEtatMontage(`Le montage n'a pas pu rassembler ses fichiers (${(e as Error).message}). Réessayez.`);
      return null;
    } finally {
      void decode.close();
    }
  };

  const dessinerRepos = (c = charge) => {
    const t = toile.current;
    if (!t || !c) return;
    const g = t.getContext("2d")!;
    dessinerImage(g, t.width, t.height, 0.9, c.cal, scenesFilm, c.images, false);
  };
  useEffect(() => {
    if (pret && !charge) void charger().then((c) => c && dessinerRepos(c));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pret, cle]);

  const jouer = async () => {
    if (joue) return arreter();
    const c = await charger();
    const t = toile.current;
    if (!c || !t) return;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    await ctx.resume();
    const t0 = ctx.currentTime + 0.15;
    const sources = brancherSon(ctx, ctx.destination, c.cal, c.voix, c.musique, t0, 0, 1, gainVoix);
    const g = t.getContext("2d")!;
    let active = -1;
    const boucle = () => {
      const l = lecture.current;
      if (!l) return;
      const temps = Math.max(0, ctx.currentTime - t0);
      // Film vidéo : le plan de la scène courante joue en même temps, recalé s'il prend du retard.
      const i = sceneA(c.cal, temps);
      const v = c.images[i]?.video;
      if (i !== active) {
        c.images[active]?.video?.pause();
        active = i;
      }
      if (v) {
        const local = temps - c.cal.scenes[i].debut;
        if (local < v.duration - 0.05) {
          if (Math.abs(v.currentTime - local) > 0.3) v.currentTime = local;
          if (v.paused) void v.play().catch(() => {});
        } else v.pause();
      }
      dessinerImage(g, t.width, t.height, temps, c.cal, scenesFilm, c.images, true);
      if (temps >= c.cal.total) return arreter();
      l.raf = requestAnimationFrame(boucle);
    };
    lecture.current = { ctx, sources, raf: 0 };
    setJoue(true);
    boucle();
  };

  const fabriquer = async () => {
    arreter();
    const c = await charger();
    if (!c) return;
    annule.current = false;
    setProgres(0);
    setEtatMontage(null);
    try {
      const { largeur, hauteur } = FORMAT_VERTICAL;
      const caps = await capacites(largeur, hauteur);
      if (!caps.video) throw new Error("Ce navigateur ne sait pas fabriquer de vidéo H.264. Essayez Chrome ou Safari récents, sur ordinateur.");
      const son = await mixer(c.cal, c.voix, c.musique, 1, gainVoix);
      // Film vidéo : chaque plan repart de son début, puis est JOUÉ au rythme de la fabrication (`avancer`).
      await Promise.all(c.images.map((im) => (im?.video ? (im.video.pause(), caler(im.video, 0)) : undefined)));
      const avantImage = c.images.some((im) => im?.video)
        ? async (t: number) => {
            const i = sceneA(c.cal, t);
            const sc = c.cal.scenes;
            const vp = i > 0 ? c.images[i - 1]?.video : undefined;
            if (vp && !vp.paused) vp.pause(); // la scène précédente reste sur l'image où elle s'est arrêtée, sous le fondu
            const vi = c.images[i]?.video;
            if (vi) await avancer(vi, t - sc[i].debut);
          }
        : undefined;
      const blob = await fabriquerMp4({ largeur, hauteur, cal: c.cal, scenes: scenesFilm, images: c.images, son, caps, sousTitres: true, progression: setProgres, annule: () => annule.current, avantImage });
      const nom = nomFichierFilm(titre, new Date());
      setFilm({ url: URL.createObjectURL(blob), nom, taille: blob.size, blob, opus: caps.audioOpus });
    } catch (e) {
      if ((e as Error).message !== "annule") setEtatMontage(`La vidéo n'a pas pu être fabriquée : ${(e as Error).message}`);
    } finally {
      setProgres(null);
    }
  };

  const partager = async () => {
    if (!film) return;
    const f = new File([film.blob], film.nom, { type: "video/mp4" });
    try {
      await navigator.share({ files: [f], title: film.nom });
    } catch {
      /* annulé par l'auteur */
    }
  };
  const peutPartager = typeof navigator !== "undefined" && !!film && !!navigator.canShare?.({ files: [new File([], "x.mp4", { type: "video/mp4" })] });

  const total = charge ? Math.round(charge.cal.total) : dureeTotale(scenes);
  return (
    <section className={styles.bloc} aria-labelledby="t-montage">
      <div className={styles.blocTete}>
        <h3 id="t-montage">
          <span className={styles.numBloc}>{video ? 4 : 3}</span>Montage et vidéo
        </h3>
        <span className={[styles.puceEtat, pret ? styles.puceOk : ""].join(" ")}>{pret ? "Prêt" : video ? "En attente des plans" : "En attente des images"}</span>
      </div>
      <div className={styles.montage}>
        <div className={[styles.ecran, pret ? "" : styles.verrou].join(" ")}>
          <canvas ref={toile} width={540} height={960} aria-hidden="true" />
          {pret && !joue && (
            <button type="button" className={styles.jouer} aria-label="Regarder le film" onClick={() => void jouer()}>
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M8 5.5v13l11-6.5z" />
              </svg>
            </button>
          )}
          {joue && <button type="button" className={styles.voir} aria-label="Arrêter le film" onClick={arreter} />}
        </div>
        <div className={styles.ficheFilm}>
          <dl>
            <dt>Format</dt>
            <dd>Vertical 9:16, 1080 × 1920, 30 images/s</dd>
            <dt>Durée</dt>
            <dd>
              {total} s, {scenes.length} scènes
            </dd>
            <dt>Vidéo</dt>
            <dd>MP4, H.264 et son AAC : accepté par LinkedIn, Instagram, WhatsApp</dd>
            <dt>Où</dt>
            <dd>Fabriqué dans votre navigateur, gardé sur votre appareil : rien n&apos;est stocké en ligne pour l&apos;instant.</dd>
          </dl>
          {etatMontage && <p className={styles.note} style={{ margin: 0 }}>{etatMontage}</p>}
          {!pret ? (
            <p className={styles.note} style={{ margin: 0 }}>
              {video ? "Le montage commence quand tous les plans, la musique et les répliques sont faits." : "Le montage commence quand toutes les images, la musique et les répliques sont faites."}
            </p>
          ) : progres !== null ? (
            <div className={styles.mvActions}>
              <div className={styles.avance} style={{ flex: 1, minWidth: 160 }}>
                <i style={{ width: `${progres * 100}%` }} />
              </div>
              <span className={styles.note}>{Math.round(progres * 100)} %</span>
              <button type="button" className={[styles.bouton, styles.leger].join(" ")} onClick={() => (annule.current = true)}>
                Arrêter
              </button>
            </div>
          ) : film ? (
            <div className={styles.pret}>
              <b>
                Votre film est prêt : {film.nom} · {(film.taille / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} Mo
              </b>
              {film.opus && <span>Ce navigateur n&apos;a pas d&apos;encodeur AAC : le son est en Opus, que certains réseaux refusent. Fabriquez-la plutôt dans Safari ou Chrome sur Mac.</span>}
              <div className={styles.mvActions}>
                <a className={styles.bouton} href={film.url} download={film.nom}>
                  Télécharger le film
                </a>
                {peutPartager && (
                  <button type="button" className={[styles.bouton, styles.leger].join(" ")} onClick={() => void partager()}>
                    Enregistrer / partager
                  </button>
                )}
                <button type="button" className={[styles.bouton, styles.leger].join(" ")} onClick={() => void fabriquer()}>
                  Refaire la vidéo
                </button>
              </div>
            </div>
          ) : (
            <div className={styles.mvActions}>
              <button type="button" className={[styles.bouton, styles.corail].join(" ")} onClick={() => void fabriquer()}>
                Fabriquer la vidéo MP4
              </button>
              <span className={styles.note}>{video ? "Quelques minutes sur un Mac. Gardez cet onglet ouvert." : "Environ une minute sur un Mac. Gardez cet onglet ouvert."}</span>
            </div>
          )}
          <p className={styles.note} style={{ margin: 0 }}>
            Le carré 1:1 et le paysage 16:9 viendront ensuite. Les sous-titres sont incrustés : le film se comprend sans le son.
          </p>
        </div>
      </div>
    </section>
  );
}
