/**
 * ============================================================================
 * FONCTION SERVERLESS NETLIFY v2 — API CHEZ GUSTO (/api/*)
 * Stockage persistant dans Netlify Blobs :
 * - getStore("orders") : commandes (GUS-XXXXXX)
 * - getStore("reservations") : réservations (RES-XXXXXX)
 * ============================================================================
 */

import { getStore } from "@netlify/blobs";
import { timingSafeEqual } from "node:crypto";
import data from "../../data.mjs";

export const config = {
  path: "/api/*"
};

/* Alphabet de 32 caractères sans 0, O, 1, I (évite toute ambiguïté visuelle et biais modulo) */
const ALPHABET_REF = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const REGEX_REF_COMMANDE = /^GUS-[A-HJ-NP-Z2-9]{6}$/;
const REGEX_REF_RESERVATION = /^RES-[A-HJ-NP-Z2-9]{6}$/;

const MODES_AUTORISES = new Set(["Livraison", "À emporter", "Sur place"]);
const PAIEMENTS_AUTORISES = new Set(["Espèces", "MTN MoMo", "Airtel Money"]);
const STATUTS_COMMANDES_AUTORISES = new Set(["pending", "paid", "refused"]);
const STATUTS_COMMANDES_MANUELS = new Set(["pending", "paid"]);
const STATUTS_RESERVATIONS_AUTORISES = new Set(["pending", "confirmed", "declined"]);
const STATUTS_RESERVATIONS_MANUELS = new Set(["pending", "confirmed"]);

function reponseJson(donnees, statut = 200) {
  return new Response(JSON.stringify(donnees), {
    status: statut,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Vary: "x-pin"
    }
  });
}

function obtenirStaffPinAttendu() {
  if (typeof Netlify !== "undefined" && Netlify.env && typeof Netlify.env.get === "function") {
    return String(Netlify.env.get("STAFF_PIN") || "").trim();
  }
  return String(process.env.STAFF_PIN || "").trim();
}

function verifierPinEquipe(req) {
  const pinAttendu = obtenirStaffPinAttendu();
  if (!pinAttendu) return false;

  const pinRecu = String(req.headers.get("x-pin") || "").trim();
  if (!pinRecu) return false;

  const bufA = Buffer.from(pinAttendu, "utf8");
  const bufB = Buffer.from(pinRecu, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function reponseAccesEquipeRefuse() {
  if (!obtenirStaffPinAttendu()) {
    return reponseJson(
      {
        error:
          "STAFF_PIN n'est pas encore configuré sur le serveur. Ajoutez-le dans les Secrets (aperçu) ou dans Netlify (Environment variables)."
      },
      401
    );
  }
  return reponseJson({ error: "Code PIN incorrect." }, 401);
}

function nettoyerChaine(valeur, maxLongueur) {
  if (typeof valeur !== "string") return "";
  return valeur.trim().slice(0, maxLongueur);
}

function validerTelephone(telephone) {
  if (typeof telephone !== "string") return false;
  const nettoye = telephone.trim();
  if (nettoye.length < 8 || nettoye.length > 20) return false;
  if (!/^[0-9+ ]+$/.test(nettoye)) return false;
  const chiffres = nettoye.replace(/\D/g, "");
  return chiffres.length >= 8;
}

function genererReference(prefixe) {
  const octets = new Uint8Array(6);
  crypto.getRandomValues(octets);
  let code = "";
  for (let i = 0; i < octets.length; i++) {
    code += ALPHABET_REF[octets[i] & 31];
  }
  return `${prefixe}-${code}`;
}

async function genererReferenceUnique(store, prefixe) {
  for (let essai = 0; essai < 8; essai++) {
    const candidate = genererReference(prefixe);
    const existant = await store.get(candidate);
    if (!existant) return candidate;
  }
  return "";
}

function obtenirMaintenantBrazzaville() {
  const maintenant = new Date();
  const utcMs = maintenant.getTime() + maintenant.getTimezoneOffset() * 60000;
  return new Date(utcMs + 3600000); // UTC+1 (Africa/Brazzaville)
}

function formaterDateIso(d) {
  const annee = d.getFullYear();
  const mois = String(d.getMonth() + 1).padStart(2, "0");
  const jour = String(d.getDate()).padStart(2, "0");
  return `${annee}-${mois}-${jour}`;
}

function extraireDateBrazzaville(iso) {
  const ts = new Date(iso || "").getTime();
  if (!Number.isFinite(ts)) return { day: "", month: "", year: "" };
  const brazza = new Date(ts + 3600000); // UTC+1 fixe (Congo sans heure d'été)
  const year = String(brazza.getUTCFullYear());
  const month = `${year}-${String(brazza.getUTCMonth() + 1).padStart(2, "0")}`;
  const day = `${month}-${String(brazza.getUTCDate()).padStart(2, "0")}`;
  return { day, month, year };
}

function obtenirEnv(cle) {
  if (typeof Netlify !== "undefined" && Netlify.env && typeof Netlify.env.get === "function") {
    return String(Netlify.env.get(cle) || "").trim();
  }
  return String(process.env[cle] || "").trim();
}

function validerDateReelleIso(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [annee, mois, jour] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(annee, mois - 1, jour));
  return (
    dt.getUTCFullYear() === annee &&
    dt.getUTCMonth() === mois - 1 &&
    dt.getUTCDate() === jour
  );
}

function validerDateHeureReservation(dateStr, timeStr, autoriserHeurePassee = false) {
  if (!validerDateReelleIso(dateStr)) {
    return "La date de réservation est invalide (format AAAA-MM-JJ).";
  }

  const maintenantBrazza = obtenirMaintenantBrazzaville();
  const aujourdhuiIso = formaterDateIso(maintenantBrazza);

  if (dateStr < aujourdhuiIso) {
    return "La date de réservation ne peut pas être dans le passé.";
  }

  if (!/^\d{2}:\d{2}$/.test(timeStr)) {
    return "L'heure de réservation est invalide (format HH:MM).";
  }

  const [hh, mm] = timeStr.split(":").map(Number);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return "L'heure de réservation est invalide.";
  }

  const minutes = hh * 60 + mm;
  const ouvertureMin = Number(data.resto.open) * 60;
  const fermetureMin = Number(data.resto.close) * 60;

  if (minutes < ouvertureMin || minutes > fermetureMin) {
    return `Veuillez choisir un horaire entre ${String(data.resto.open).padStart(2, "0")}h00 et ${String(data.resto.close).padStart(2, "0")}h00.`;
  }

  if (!autoriserHeurePassee && dateStr === aujourdhuiIso) {
    const minutesActuelles = maintenantBrazza.getHours() * 60 + maintenantBrazza.getMinutes();
    if (minutes < minutesActuelles) {
      return "Cet horaire est déjà passé aujourd'hui à Brazzaville.";
    }
  }

  return "";
}

function construireCarteMenu() {
  const carte = new Map();
  for (const ligne of data.menu) {
    const [id, category, name, price] = ligne;
    carte.set(id, { id, category, name, price: Number(price) });
  }
  return carte;
}

async function lireCorpsJson(req) {
  try {
    const corps = await req.json();
    if (!corps || typeof corps !== "object") {
      return { erreur: "Données JSON manquantes." };
    }
    return { corps };
  } catch {
    return { erreur: "Corps JSON invalide." };
  }
}

/* --------------------------------------------------------------------------
 * COMMANDES (GUS-XXXXXX)
 * -------------------------------------------------------------------------- */

async function enregistrerNouvelleCommande(corps, store, statutInitial = "pending", origine = "web") {
  const name = nettoyerChaine(corps.name, 80);
  const phone = nettoyerChaine(corps.phone, 20);
  const mode = nettoyerChaine(corps.mode, 30);
  const address = nettoyerChaine(corps.address, 220);
  const note = nettoyerChaine(corps.note, 300);
  const pay = nettoyerChaine(corps.pay, 30);

  if (name.length < 2) {
    return { erreur: "Le nom doit contenir au moins 2 caractères.", code: 400 };
  }
  if (!validerTelephone(phone)) {
    return {
      erreur: "Numéro de téléphone invalide (8 à 20 caractères parmi chiffres, + et espaces).",
      code: 400
    };
  }
  if (!MODES_AUTORISES.has(mode)) {
    return { erreur: "Mode de commande invalide.", code: 400 };
  }
  if (mode === "Livraison" && address.length < 4) {
    return { erreur: "L'adresse de livraison est obligatoire.", code: 400 };
  }
  if (!PAIEMENTS_AUTORISES.has(pay)) {
    return { erreur: "Moyen de paiement invalide.", code: 400 };
  }

  if (!Array.isArray(corps.items) || corps.items.length === 0) {
    return { erreur: "Le panier est vide.", code: 400 };
  }
  if (corps.items.length > 40) {
    return { erreur: "Trop de lignes dans la commande.", code: 400 };
  }

  const carteMenu = construireCarteMenu();
  const quantitesParId = new Map();

  for (const entree of corps.items) {
    if (!entree || typeof entree !== "object") {
      return { erreur: "Article de commande invalide.", code: 400 };
    }
    const id = nettoyerChaine(entree.id, 60);
    const qty = Number(entree.qty);

    if (!carteMenu.has(id)) {
      return { erreur: "Plat inconnu dans la commande.", code: 400 };
    }
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) {
      return { erreur: "La quantité par plat doit être comprise entre 1 et 20.", code: 400 };
    }

    const totalPourPlat = (quantitesParId.get(id) || 0) + qty;
    if (totalPourPlat > 20) {
      return { erreur: "Quantité maximale de 20 dépassée pour un plat.", code: 400 };
    }
    quantitesParId.set(id, totalPourPlat);
  }

  /* Recalcul intégral des prix, sous-total, livraison et total depuis data.mjs */
  const items = [];
  let subtotal = 0;

  for (const [id, qty] of quantitesParId.entries()) {
    const plat = carteMenu.get(id);
    const lineTotal = plat.price * qty;
    subtotal += lineTotal;
    items.push({
      id: plat.id,
      name: plat.name,
      price: plat.price,
      qty,
      lineTotal
    });
  }

  const delivery = mode === "Livraison" ? Number(data.resto.delivery) || 0 : 0;
  const total = subtotal + delivery;

  const ref = await genererReferenceUnique(store, "GUS");
  if (!ref) {
    return { erreur: "Impossible de générer une référence unique, réessayez.", code: 500 };
  }

  const nowIso = new Date().toISOString();
  const commande = {
    ref,
    type: "order",
    source: origine,
    createdAt: nowIso,
    updatedAt: nowIso,
    status: statutInitial,
    name,
    phone,
    mode,
    address: mode === "Livraison" ? address : "",
    note,
    pay,
    items,
    subtotal,
    delivery,
    total
  };

  await store.setJSON(ref, commande);
  return { commande };
}

async function creerCommande(req, store) {
  const { corps, erreur } = await lireCorpsJson(req);
  if (erreur) return reponseJson({ error: erreur }, 400);

  const resultat = await enregistrerNouvelleCommande(corps, store, "pending", "web");
  if (resultat.erreur) {
    return reponseJson({ error: resultat.erreur }, resultat.code || 400);
  }
  return reponseJson(resultat.commande, 201);
}

async function lireCommande(req, store, refBrute) {
  const ref = String(refBrute || "").trim().toUpperCase();
  if (!REGEX_REF_COMMANDE.test(ref)) {
    return reponseJson({ error: "Référence invalide." }, 400);
  }

  const commande = await store.get(ref, { type: "json" });
  if (!commande) {
    return reponseJson({ error: "Commande introuvable." }, 404);
  }

  /* Sans PIN valide, le téléphone du client est retiré de la réponse publique */
  if (verifierPinEquipe(req)) {
    return reponseJson(commande, 200);
  }

  const { phone, ...commandePublique } = commande;
  return reponseJson(commandePublique, 200);
}

async function listerElementsStore(store, prefixe, limite = 60) {
  const cles = [];
  for await (const page of store.list({ prefix: prefixe, paginate: true })) {
    for (const blob of page.blobs) {
      if (blob && blob.key && blob.key.startsWith(prefixe)) {
        cles.push(blob.key);
      }
    }
  }

  const bruts = await Promise.all(
    cles.map(async (cle) => {
      try {
        return await store.get(cle, { type: "json" });
      } catch {
        return null;
      }
    })
  );

  return bruts
    .filter((item) => item && typeof item === "object")
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .slice(0, limite);
}

async function listerCommandesEquipe(req, store) {
  if (!verifierPinEquipe(req)) {
    return reponseAccesEquipeRefuse();
  }

  const commandes = await listerElementsStore(store, "GUS-");
  return reponseJson({ orders: commandes }, 200);
}

async function modifierStatutEquipe(req, store) {
  if (!verifierPinEquipe(req)) {
    return reponseAccesEquipeRefuse();
  }

  const { corps, erreur } = await lireCorpsJson(req);
  if (erreur) return reponseJson({ error: erreur }, 400);

  const ref = String(corps.ref || "").trim().toUpperCase();
  const status = String(corps.status || "").trim();

  if (!REGEX_REF_COMMANDE.test(ref)) {
    return reponseJson({ error: "Référence invalide." }, 400);
  }
  if (!STATUTS_COMMANDES_AUTORISES.has(status)) {
    return reponseJson({ error: "Statut invalide (pending, paid ou refused)." }, 400);
  }

  const commande = await store.get(ref, { type: "json" });
  if (!commande) {
    return reponseJson({ error: "Commande introuvable." }, 404);
  }

  commande.status = status;
  commande.updatedAt = new Date().toISOString();
  await store.setJSON(ref, commande);

  return reponseJson({ ok: true, order: commande }, 200);
}

/* --------------------------------------------------------------------------
 * RÉSERVATIONS (RES-XXXXXX)
 * -------------------------------------------------------------------------- */

async function enregistrerNouvelleReservation(
  corps,
  store,
  statutInitial = "pending",
  origine = "web"
) {
  const name = nettoyerChaine(corps.name, 80);
  const phone = nettoyerChaine(corps.phone, 20);
  const date = nettoyerChaine(corps.date, 10);
  const time = nettoyerChaine(corps.time, 5);
  const guests = Number(corps.guests);
  const note = nettoyerChaine(corps.note, 300);

  if (name.length < 2) {
    return { erreur: "Le nom doit contenir au moins 2 caractères.", code: 400 };
  }
  if (!validerTelephone(phone)) {
    return {
      erreur: "Numéro de téléphone invalide (8 à 20 caractères parmi chiffres, + et espaces).",
      code: 400
    };
  }

  const erreurHoraire = validerDateHeureReservation(date, time, origine === "staff");
  if (erreurHoraire) {
    return { erreur: erreurHoraire, code: 400 };
  }

  if (!Number.isInteger(guests) || guests < 1 || guests > 12) {
    return { erreur: "Le nombre de personnes doit être compris entre 1 et 12.", code: 400 };
  }

  const ref = await genererReferenceUnique(store, "RES");
  if (!ref) {
    return { erreur: "Impossible de générer une référence unique, réessayez.", code: 500 };
  }

  const nowIso = new Date().toISOString();
  const reservation = {
    ref,
    type: "reservation",
    source: origine,
    createdAt: nowIso,
    updatedAt: nowIso,
    status: statutInitial,
    name,
    phone,
    date,
    time,
    guests,
    note
  };

  await store.setJSON(ref, reservation);
  return { reservation };
}

async function creerReservation(req, store) {
  const { corps, erreur } = await lireCorpsJson(req);
  if (erreur) return reponseJson({ error: erreur }, 400);

  const resultat = await enregistrerNouvelleReservation(corps, store, "pending", "web");
  if (resultat.erreur) {
    return reponseJson({ error: resultat.erreur }, resultat.code || 400);
  }
  return reponseJson(resultat.reservation, 201);
}

async function lireReservation(req, store, refBrute) {
  const ref = String(refBrute || "").trim().toUpperCase();
  if (!REGEX_REF_RESERVATION.test(ref)) {
    return reponseJson({ error: "Référence de réservation invalide." }, 400);
  }

  const reservation = await store.get(ref, { type: "json" });
  if (!reservation) {
    return reponseJson({ error: "Réservation introuvable." }, 404);
  }

  /* Sans PIN valide, le téléphone du client est retiré de la réponse publique */
  if (verifierPinEquipe(req)) {
    return reponseJson(reservation, 200);
  }

  const { phone, ...reservationPublique } = reservation;
  return reponseJson(reservationPublique, 200);
}

async function listerReservationsEquipe(req, store) {
  if (!verifierPinEquipe(req)) {
    return reponseAccesEquipeRefuse();
  }

  const reservations = await listerElementsStore(store, "RES-");
  return reponseJson({ reservations }, 200);
}

async function modifierStatutReservationEquipe(req, store) {
  if (!verifierPinEquipe(req)) {
    return reponseAccesEquipeRefuse();
  }

  const { corps, erreur } = await lireCorpsJson(req);
  if (erreur) return reponseJson({ error: erreur }, 400);

  const ref = String(corps.ref || "").trim().toUpperCase();
  const status = String(corps.status || "").trim();

  if (!REGEX_REF_RESERVATION.test(ref)) {
    return reponseJson({ error: "Référence de réservation invalide." }, 400);
  }
  if (!STATUTS_RESERVATIONS_AUTORISES.has(status)) {
    return reponseJson({ error: "Statut invalide (pending, confirmed ou declined)." }, 400);
  }

  const reservation = await store.get(ref, { type: "json" });
  if (!reservation) {
    return reponseJson({ error: "Réservation introuvable." }, 404);
  }

  reservation.status = status;
  reservation.updatedAt = new Date().toISOString();
  await store.setJSON(ref, reservation);

  return reponseJson({ ok: true, reservation }, 200);
}

/* --------------------------------------------------------------------------
 * SAISIE MANUELLE ÉQUIPE (commande ou réservation)
 * -------------------------------------------------------------------------- */

async function creerSaisieManuelleEquipe(req, ordersStore, reservationsStore) {
  if (!verifierPinEquipe(req)) {
    return reponseAccesEquipeRefuse();
  }

  const { corps, erreur } = await lireCorpsJson(req);
  if (erreur) return reponseJson({ error: erreur }, 400);

  const type = nettoyerChaine(corps.type, 20).toLowerCase();

  if (type === "order") {
    const statutDemande = nettoyerChaine(corps.status, 20) || "pending";
    if (!STATUTS_COMMANDES_MANUELS.has(statutDemande)) {
      return reponseJson({ error: "Statut initial de commande invalide (pending ou paid)." }, 400);
    }

    const resultat = await enregistrerNouvelleCommande(corps, ordersStore, statutDemande, "staff");
    if (resultat.erreur) {
      return reponseJson({ error: resultat.erreur }, resultat.code || 400);
    }
    return reponseJson(
      { ok: true, type: "order", ref: resultat.commande.ref, order: resultat.commande, record: resultat.commande },
      201
    );
  }

  if (type === "reservation") {
    const statutDemande = nettoyerChaine(corps.status, 20) || "pending";
    if (!STATUTS_RESERVATIONS_MANUELS.has(statutDemande)) {
      return reponseJson(
        { error: "Statut initial de réservation invalide (pending ou confirmed)." },
        400
      );
    }

    const resultat = await enregistrerNouvelleReservation(
      corps,
      reservationsStore,
      statutDemande,
      "staff"
    );
    if (resultat.erreur) {
      return reponseJson({ error: resultat.erreur }, resultat.code || 400);
    }
    return reponseJson(
      {
        ok: true,
        type: "reservation",
        ref: resultat.reservation.ref,
        reservation: resultat.reservation,
        record: resultat.reservation
      },
      201
    );
  }

  return reponseJson({ error: "Type invalide : choisissez 'order' ou 'reservation'." }, 400);
}

/* --------------------------------------------------------------------------
 * MÉMOIRE / HISTORIQUE PAR JOUR, MOIS, ANNÉE & SAUVEGARDE GITHUB
 * -------------------------------------------------------------------------- */

const PERIODES_AUTORISEES = new Set(["day", "month", "year", "all"]);

function normaliserFiltrePeriode(periodBrut, valueBrute) {
  const maintenant = obtenirMaintenantBrazzaville();
  const aujourdhui = formaterDateIso(maintenant);
  const moisActuel = aujourdhui.slice(0, 7);
  const anneeActuelle = aujourdhui.slice(0, 4);

  const period = PERIODES_AUTORISEES.has(periodBrut) ? periodBrut : "day";
  let value = String(valueBrute || "").trim();

  if (period === "day" && !validerDateReelleIso(value)) {
    value = aujourdhui;
  } else if (period === "month" && !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    value = moisActuel;
  } else if (period === "year" && !/^\d{4}$/.test(value)) {
    value = anneeActuelle;
  } else if (period === "all") {
    value = "all";
  }

  return { period, value, today: aujourdhui, currentMonth: moisActuel, currentYear: anneeActuelle };
}

function elementCorrespondPeriode(item, period, value) {
  if (period === "all") return true;
  const d = extraireDateBrazzaville(item.createdAt);
  if (!d.day) return false;
  if (period === "day") return d.day === value;
  if (period === "month") return d.month === value;
  if (period === "year") return d.year === value;
  return true;
}

async function construireHistorique(ordersStore, reservationsStore, periodBrut, valueBrute) {
  const filtre = normaliserFiltrePeriode(periodBrut, valueBrute);
  const [toutesCommandes, toutesReservations] = await Promise.all([
    listerElementsStore(ordersStore, "GUS-", 5000),
    listerElementsStore(reservationsStore, "RES-", 5000)
  ]);

  const anneesSet = new Set([filtre.currentYear]);
  const moisSet = new Set([filtre.currentMonth]);

  for (const c of toutesCommandes) {
    const d = extraireDateBrazzaville(c.createdAt);
    if (d.year) anneesSet.add(d.year);
    if (d.month) moisSet.add(d.month);
  }
  for (const r of toutesReservations) {
    const d = extraireDateBrazzaville(r.createdAt);
    if (d.year) anneesSet.add(d.year);
    if (d.month) moisSet.add(d.month);
  }

  const orders = toutesCommandes.filter((c) => elementCorrespondPeriode(c, filtre.period, filtre.value));
  const reservations = toutesReservations.filter((r) =>
    elementCorrespondPeriode(r, filtre.period, filtre.value)
  );

  const summary = {
    totalOrders: orders.length,
    paidOrders: 0,
    pendingOrders: 0,
    refusedOrders: 0,
    revenuePaid: 0,
    totalReservations: reservations.length,
    confirmedReservations: 0,
    pendingReservations: 0,
    declinedReservations: 0
  };

  const byPayment = {
    Espèces: { count: 0, revenue: 0 },
    "MTN MoMo": { count: 0, revenue: 0 },
    "Airtel Money": { count: 0, revenue: 0 }
  };

  const platsMap = new Map();
  const bucketsMap = new Map();

  function obtenirBucket(cle) {
    if (!bucketsMap.has(cle)) {
      bucketsMap.set(cle, {
        key: cle,
        orders: 0,
        paidOrders: 0,
        revenuePaid: 0,
        reservations: 0,
        confirmedReservations: 0
      });
    }
    return bucketsMap.get(cle);
  }

  const cleBucketPour = (iso) => {
    const d = extraireDateBrazzaville(iso);
    if (!d.day) return "inconnu";
    if (filtre.period === "year" || filtre.period === "all") return d.month;
    return d.day;
  };

  for (const c of orders) {
    const b = obtenirBucket(cleBucketPour(c.createdAt));
    b.orders += 1;
    const montant = Number(c.total) || 0;

    if (c.status === "paid") {
      summary.paidOrders += 1;
      summary.revenuePaid += montant;
      b.paidOrders += 1;
      b.revenuePaid += montant;

      const payKey = byPayment[c.pay] ? c.pay : "Espèces";
      byPayment[payKey].count += 1;
      byPayment[payKey].revenue += montant;

      if (Array.isArray(c.items)) {
        for (const it of c.items) {
          const id = String(it.id || it.name || "");
          if (!id) continue;
          const prev = platsMap.get(id) || {
            id,
            name: String(it.name || id),
            qty: 0,
            revenue: 0
          };
          prev.qty += Number(it.qty) || 0;
          prev.revenue += Number(it.lineTotal) || (Number(it.price) || 0) * (Number(it.qty) || 0);
          platsMap.set(id, prev);
        }
      }
    } else if (c.status === "refused") {
      summary.refusedOrders += 1;
    } else {
      summary.pendingOrders += 1;
    }
  }

  for (const r of reservations) {
    const b = obtenirBucket(cleBucketPour(r.createdAt));
    b.reservations += 1;
    if (r.status === "confirmed") {
      summary.confirmedReservations += 1;
      b.confirmedReservations += 1;
    } else if (r.status === "declined") {
      summary.declinedReservations += 1;
    } else {
      summary.pendingReservations += 1;
    }
  }

  const topDishes = Array.from(platsMap.values())
    .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
    .slice(0, 10);

  const buckets = Array.from(bucketsMap.values()).sort((a, b) => b.key.localeCompare(a.key));

  const githubConfigured = Boolean(obtenirEnv("GITHUB_TOKEN") && obtenirEnv("GITHUB_REPO"));

  return {
    period: filtre.period,
    value: filtre.value,
    today: filtre.today,
    currentMonth: filtre.currentMonth,
    currentYear: filtre.currentYear,
    availableYears: Array.from(anneesSet).sort((a, b) => b.localeCompare(a)),
    availableMonths: Array.from(moisSet).sort((a, b) => b.localeCompare(a)),
    summary,
    byPayment,
    topDishes,
    buckets,
    orders,
    reservations,
    githubConfigured,
    totalStoredOrders: toutesCommandes.length,
    totalStoredReservations: toutesReservations.length
  };
}

async function lireHistoriqueEquipe(req, url, ordersStore, reservationsStore) {
  if (!verifierPinEquipe(req)) {
    return reponseAccesEquipeRefuse();
  }

  const period = url.searchParams.get("period") || "day";
  const value = url.searchParams.get("value") || "";
  const historique = await construireHistorique(ordersStore, reservationsStore, period, value);
  return reponseJson(historique, 200);
}

function construireCheminArchiveGithub(baseDir, period, value) {
  if (period === "day") {
    return `${baseDir}/${value.slice(0, 4)}/${value}.json`;
  }
  if (period === "month") {
    return `${baseDir}/${value.slice(0, 4)}/${value}.json`;
  }
  if (period === "year") {
    return `${baseDir}/${value}/annee-${value}.json`;
  }
  return `${baseDir}/complet-chez-gusto.json`;
}

async function sauvegarderSurGithub(req, ordersStore, reservationsStore) {
  if (!verifierPinEquipe(req)) {
    return reponseAccesEquipeRefuse();
  }

  const token = obtenirEnv("GITHUB_TOKEN");
  const repo = obtenirEnv("GITHUB_REPO");
  const branch = obtenirEnv("GITHUB_BRANCH") || "main";
  const baseDirRaw = obtenirEnv("GITHUB_PATH") || "archives";
  const baseDir = baseDirRaw.replace(/^\/+|\/+$/g, "");

  if (!token || !repo) {
    return reponseJson(
      {
        error:
          "Sauvegarde GitHub non configurée. Ajoutez GITHUB_TOKEN et GITHUB_REPO (dépôt privé) dans vos variables d'environnement Netlify."
      },
      400
    );
  }

  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    return reponseJson({ error: "Format de GITHUB_REPO invalide (attendu : proprietaire/depot)." }, 400);
  }
  if (!/^[A-Za-z0-9._/-]+$/.test(branch) || branch.includes("..")) {
    return reponseJson({ error: "Nom de branche GITHUB_BRANCH invalide." }, 400);
  }
  if (!baseDir || !/^[A-Za-z0-9._/-]+$/.test(baseDir) || baseDir.includes("..")) {
    return reponseJson({ error: "Chemin GITHUB_PATH invalide." }, 400);
  }

  const { corps, erreur } = await lireCorpsJson(req);
  if (erreur) return reponseJson({ error: erreur }, 400);

  const historique = await construireHistorique(
    ordersStore,
    reservationsStore,
    corps.period || "all",
    corps.value || ""
  );

  const archivePath = construireCheminArchiveGithub(baseDir, historique.period, historique.value);
  const encodedPath = archivePath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");

  const apiUrl = `https://api.github.com/repos/${repo}/contents/${encodedPath}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "chez-gusto-archive"
  };

  let existingSha = "";
  const checkRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
    method: "GET",
    headers
  });

  if (checkRes.status === 200) {
    const existing = await checkRes.json().catch(() => ({}));
    if (existing && typeof existing.sha === "string") {
      existingSha = existing.sha;
    }
  } else if (checkRes.status !== 404) {
    const errText = await checkRes.json().catch(() => ({}));
    return reponseJson(
      { error: errText.message || `Erreur GitHub (${checkRes.status}) lors de la vérification du fichier.` },
      502
    );
  }

  const savedAt = new Date().toISOString();
  const payloadArchive = {
    restaurant: data.resto.name,
    savedAt,
    timezone: "Africa/Brazzaville (UTC+1)",
    period: historique.period,
    value: historique.value,
    summary: historique.summary,
    byPayment: historique.byPayment,
    topDishes: historique.topDishes,
    buckets: historique.buckets,
    orders: historique.orders,
    reservations: historique.reservations
  };

  const contenuBase64 = Buffer.from(JSON.stringify(payloadArchive, null, 2), "utf8").toString(
    "base64"
  );

  const putBody = {
    message: `Archive Chez Gusto (${historique.period}: ${historique.value}) — ${historique.summary.totalOrders} cmd / ${historique.summary.totalReservations} res`,
    content: contenuBase64,
    branch
  };
  if (existingSha) putBody.sha = existingSha;

  const putRes = await fetch(apiUrl, {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(putBody)
  });

  const putJson = await putRes.json().catch(() => ({}));
  if (!putRes.ok) {
    return reponseJson(
      { error: putJson.message || `Échec de l'envoi vers GitHub (${putRes.status}).` },
      502
    );
  }

  return reponseJson(
    {
      ok: true,
      path: archivePath,
      savedAt,
      commitUrl: (putJson.commit && putJson.commit.html_url) || "",
      ordersCount: historique.summary.totalOrders,
      reservationsCount: historique.summary.totalReservations,
      revenuePaid: historique.summary.revenuePaid
    },
    200
  );
}

/* --------------------------------------------------------------------------
 * ROUTEUR PRINCIPAL
 * -------------------------------------------------------------------------- */

export default async function handler(req) {
  const url = new URL(req.url);
  const chemin = url.pathname.replace(/\/+$/, "");
  /* Cohérence forte (strong) : évite les 404 juste après une commande/réservation et les listes vides côté équipe */
  const ordersStore = getStore({ name: "orders", consistency: "strong" });
  const reservationsStore = getStore({ name: "reservations", consistency: "strong" });

  try {
    if (req.method === "POST" && chemin === "/api/orders") {
      return await creerCommande(req, ordersStore);
    }

    if (req.method === "GET" && chemin.startsWith("/api/orders/")) {
      const ref = decodeURIComponent(chemin.slice("/api/orders/".length));
      return await lireCommande(req, ordersStore, ref);
    }

    if (req.method === "POST" && chemin === "/api/reservations") {
      return await creerReservation(req, reservationsStore);
    }

    if (req.method === "GET" && chemin.startsWith("/api/reservations/")) {
      const ref = decodeURIComponent(chemin.slice("/api/reservations/".length));
      return await lireReservation(req, reservationsStore, ref);
    }

    if (req.method === "GET" && chemin === "/api/staff/list") {
      return await listerCommandesEquipe(req, ordersStore);
    }

    if (req.method === "POST" && chemin === "/api/staff/set") {
      return await modifierStatutEquipe(req, ordersStore);
    }

    if (req.method === "GET" && chemin === "/api/staff/reservations") {
      return await listerReservationsEquipe(req, reservationsStore);
    }

    if (req.method === "POST" && chemin === "/api/staff/reservations/set") {
      return await modifierStatutReservationEquipe(req, reservationsStore);
    }

    if (req.method === "POST" && chemin === "/api/staff/manual") {
      return await creerSaisieManuelleEquipe(req, ordersStore, reservationsStore);
    }

    if (req.method === "GET" && chemin === "/api/staff/history") {
      return await lireHistoriqueEquipe(req, url, ordersStore, reservationsStore);
    }

    if (req.method === "POST" && chemin === "/api/staff/backup-github") {
      return await sauvegarderSurGithub(req, ordersStore, reservationsStore);
    }

    return reponseJson({ error: "Route API introuvable." }, 404);
  } catch (erreur) {
    console.error("Erreur API Chez Gusto:", erreur);
    return reponseJson({ error: "Erreur interne du serveur." }, 500);
  }
}
