/**
 * ============================================================================
 * FONCTION SERVERLESS NETLIFY v2 — API CHEZ GUSTO (/api/*)
 * Stockage persistant dans Netlify Blobs : getStore("orders")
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

const MODES_AUTORISES = new Set(["Livraison", "À emporter", "Sur place"]);
const PAIEMENTS_AUTORISES = new Set(["Espèces", "MTN MoMo", "Airtel Money"]);
const STATUTS_AUTORISES = new Set(["pending", "paid", "refused"]);

function reponseJson(donnees, statut = 200) {
  return new Response(JSON.stringify(donnees), {
    status: statut,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function obtenirStaffPinAttendu() {
  if (typeof Netlify !== "undefined" && Netlify.env && typeof Netlify.env.get === "function") {
    return Netlify.env.get("STAFF_PIN") || "";
  }
  return process.env.STAFF_PIN || "";
}

function verifierPinEquipe(req) {
  const pinAttendu = obtenirStaffPinAttendu();
  if (!pinAttendu) return false;

  const pinRecu = req.headers.get("x-pin") || "";
  if (!pinRecu) return false;

  const bufA = Buffer.from(pinAttendu, "utf8");
  const bufB = Buffer.from(pinRecu, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function nettoyerChaine(valeur, maxLongueur) {
  if (typeof valeur !== "string") return "";
  return valeur.trim().slice(0, maxLongueur);
}

function validerTelephone(telephone) {
  if (typeof telephone !== "string") return false;
  const nettoye = telephone.trim();
  if (nettoye.length < 8 || nettoye.length > 16) return false;
  if (!/^[0-9+ ]+$/.test(nettoye)) return false;
  const chiffres = nettoye.replace(/\D/g, "");
  return chiffres.length >= 8;
}

function genererReferenceGusto() {
  const octets = new Uint8Array(6);
  crypto.getRandomValues(octets);
  let code = "";
  for (let i = 0; i < octets.length; i++) {
    code += ALPHABET_REF[octets[i] & 31];
  }
  return "GUS-" + code;
}

function construireCarteMenu() {
  const carte = new Map();
  for (const ligne of data.menu) {
    const [id, category, name, price] = ligne;
    carte.set(id, { id, category, name, price: Number(price) });
  }
  return carte;
}

async function creerCommande(req, store) {
  let corps;
  try {
    corps = await req.json();
  } catch {
    return reponseJson({ error: "Corps JSON invalide." }, 400);
  }

  if (!corps || typeof corps !== "object") {
    return reponseJson({ error: "Données de commande manquantes." }, 400);
  }

  const name = nettoyerChaine(corps.name, 80);
  const phone = nettoyerChaine(corps.phone, 16);
  const mode = nettoyerChaine(corps.mode, 30);
  const address = nettoyerChaine(corps.address, 220);
  const note = nettoyerChaine(corps.note, 300);
  const pay = nettoyerChaine(corps.pay, 30);

  if (name.length < 2) {
    return reponseJson({ error: "Le nom doit contenir au moins 2 caractères." }, 400);
  }
  if (!validerTelephone(phone)) {
    return reponseJson(
      { error: "Numéro de téléphone invalide (8 à 16 caractères parmi chiffres, + et espaces)." },
      400
    );
  }
  if (!MODES_AUTORISES.has(mode)) {
    return reponseJson({ error: "Mode de commande invalide." }, 400);
  }
  if (mode === "Livraison" && address.length < 4) {
    return reponseJson({ error: "L'adresse de livraison est obligatoire." }, 400);
  }
  if (!PAIEMENTS_AUTORISES.has(pay)) {
    return reponseJson({ error: "Moyen de paiement invalide." }, 400);
  }

  if (!Array.isArray(corps.items) || corps.items.length === 0) {
    return reponseJson({ error: "Le panier est vide." }, 400);
  }
  if (corps.items.length > 40) {
    return reponseJson({ error: "Trop de lignes dans la commande." }, 400);
  }

  const carteMenu = construireCarteMenu();
  const quantitesParId = new Map();

  for (const entree of corps.items) {
    if (!entree || typeof entree !== "object") {
      return reponseJson({ error: "Article de commande invalide." }, 400);
    }
    const id = nettoyerChaine(entree.id, 60);
    const qty = Number(entree.qty);

    if (!carteMenu.has(id)) {
      return reponseJson({ error: "Plat inconnu dans la commande." }, 400);
    }
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) {
      return reponseJson({ error: "La quantité par plat doit être comprise entre 1 et 20." }, 400);
    }

    const totalPourPlat = (quantitesParId.get(id) || 0) + qty;
    if (totalPourPlat > 20) {
      return reponseJson({ error: "Quantité maximale de 20 dépassée pour un plat." }, 400);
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

  /* Génération d'une référence unique */
  let ref = "";
  for (let essai = 0; essai < 6; essai++) {
    const candidate = genererReferenceGusto();
    const existant = await store.get(candidate);
    if (!existant) {
      ref = candidate;
      break;
    }
  }
  if (!ref) {
    return reponseJson({ error: "Impossible de générer une référence unique, réessayez." }, 500);
  }

  const nowIso = new Date().toISOString();
  const commande = {
    ref,
    createdAt: nowIso,
    updatedAt: nowIso,
    status: "pending",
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
  return reponseJson(commande, 201);
}

async function lireCommande(req, store, refBrute) {
  const ref = String(refBrute || "").trim().toUpperCase();
  if (!/^GUS-[A-HJ-NP-Z2-9]{6}$/.test(ref)) {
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

async function listerCommandesEquipe(req, store) {
  if (!verifierPinEquipe(req)) {
    return reponseJson({ error: "Accès refusé : code PIN invalide ou non configuré." }, 401);
  }

  const cles = [];
  for await (const page of store.list({ paginate: true })) {
    for (const blob of page.blobs) {
      if (blob && blob.key && blob.key.startsWith("GUS-")) {
        cles.push(blob.key);
      }
    }
  }

  const commandesBrutes = await Promise.all(
    cles.map(async (cle) => {
      try {
        return await store.get(cle, { type: "json" });
      } catch {
        return null;
      }
    })
  );

  const commandes = commandesBrutes
    .filter((c) => c && typeof c === "object")
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .slice(0, 60);

  return reponseJson({ orders: commandes }, 200);
}

async function modifierStatutEquipe(req, store) {
  if (!verifierPinEquipe(req)) {
    return reponseJson({ error: "Accès refusé : code PIN invalide ou non configuré." }, 401);
  }

  let corps;
  try {
    corps = await req.json();
  } catch {
    return reponseJson({ error: "Corps JSON invalide." }, 400);
  }

  const ref = String((corps && corps.ref) || "").trim().toUpperCase();
  const status = String((corps && corps.status) || "").trim();

  if (!/^GUS-[A-HJ-NP-Z2-9]{6}$/.test(ref)) {
    return reponseJson({ error: "Référence invalide." }, 400);
  }
  if (!STATUTS_AUTORISES.has(status)) {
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

export default async function handler(req) {
  const url = new URL(req.url);
  const chemin = url.pathname.replace(/\/+$/, "");
  const store = getStore("orders");

  try {
    if (req.method === "POST" && chemin === "/api/orders") {
      return await creerCommande(req, store);
    }

    if (req.method === "GET" && chemin.startsWith("/api/orders/")) {
      const ref = decodeURIComponent(chemin.slice("/api/orders/".length));
      return await lireCommande(req, store, ref);
    }

    if (req.method === "GET" && chemin === "/api/staff/list") {
      return await listerCommandesEquipe(req, store);
    }

    if (req.method === "POST" && chemin === "/api/staff/set") {
      return await modifierStatutEquipe(req, store);
    }

    return reponseJson({ error: "Route API introuvable." }, 404);
  } catch (erreur) {
    console.error("Erreur API Chez Gusto:", erreur);
    return reponseJson({ error: "Erreur interne du serveur." }, 500);
  }
}
