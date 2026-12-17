/**
 * ============================================================================
 * LOGIQUE CLIENT DE L'APPLICATION — CHEZ GUSTO (index.html)
 * Module ES pur important data.mjs comme source de vérité unique.
 * ============================================================================
 */

import data from "./data.mjs";

const CLE_PANIER = "chez_gusto_panier_v2";
const ALPHABET_REF = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CATEGORIES = ["Tout", "Entrées", "Plats", "Grillades", "Accompagnements", "Boissons", "Desserts"];
const VUES_VALIDES = new Set(["accueil", "menu", "reserver", "commander", "contact"]);

let panierMemoire = [];
let categorieActive = "Tout";
let timerToast = null;

/* --------------------------------------------------------------------------
 * 1. UTILITAIRES : FORMATAGE, SÉCURITÉ & PANIER LOCALSTORAGE
 * -------------------------------------------------------------------------- */

function echapperHtml(chaine) {
  return String(chaine || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/'/g, "&#39;")
    .replace(/"/g, "&quot;");
}

function formaterPrix(montant) {
  const n = Math.round(Number(montant) || 0);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + "\u00A0FCFA";
}

function obtenirHeureBrazzaville() {
  const maintenant = new Date();
  const utcMs = maintenant.getTime() + maintenant.getTimezoneOffset() * 60000;
  return new Date(utcMs + 3600000); // UTC+1
}

function formaterDateIso(d) {
  const annee = d.getFullYear();
  const mois = String(d.getMonth() + 1).padStart(2, "0");
  const jour = String(d.getDate()).padStart(2, "0");
  return `${annee}-${mois}-${jour}`;
}

function validerTelephone(valeur) {
  const nettoye = String(valeur || "").trim();
  if (nettoye.length < 8 || nettoye.length > 16) return false;
  if (!/^[0-9+ ]+$/.test(nettoye)) return false;
  return nettoye.replace(/\D/g, "").length >= 8;
}

function genererReferenceReservation() {
  const octets = new Uint8Array(6);
  crypto.getRandomValues(octets);
  let code = "";
  for (let i = 0; i < octets.length; i++) {
    code += ALPHABET_REF[octets[i] & 31];
  }
  return "RES-" + code;
}

function lirePanier() {
  try {
    const brut = window.localStorage.getItem(CLE_PANIER);
    if (!brut) return panierMemoire.slice();
    const parsed = JSON.parse(brut);
    if (Array.isArray(parsed)) {
      panierMemoire = parsed;
      return parsed;
    }
  } catch {
    // Fallback en mémoire si localStorage est indisponible
  }
  return panierMemoire.slice();
}

function ecrirePanier(panier) {
  panierMemoire = Array.isArray(panier) ? panier.slice() : [];
  try {
    window.localStorage.setItem(CLE_PANIER, JSON.stringify(panierMemoire));
  } catch {
    // Fallback en mémoire
  }
  actualiserBadgePanier();
}

function obtenirCartePlats() {
  const carte = new Map();
  for (const [id, category, name, price, emoji, description] of data.menu) {
    carte.set(id, { id, category, name, price: Number(price), emoji, description });
  }
  return carte;
}

function actualiserBadgePanier() {
  const badge = document.getElementById("nav-badge-panier");
  if (!badge) return;
  const total = lirePanier().reduce((s, item) => s + (Number(item.qty) || 0), 0);
  badge.textContent = String(total);
}

function afficherToast(texte) {
  const toast = document.getElementById("toast-panier");
  if (!toast) return;
  toast.textContent = texte;
  toast.classList.add("est-visible");
  if (timerToast) clearTimeout(timerToast);
  timerToast = setTimeout(() => toast.classList.remove("est-visible"), 2200);
}

function ajouterPlat(platId) {
  const carte = obtenirCartePlats();
  const plat = carte.get(platId);
  if (!plat) return;

  const panier = lirePanier();
  const existant = panier.find((p) => p.id === platId);
  if (existant) {
    if (existant.qty >= 20) {
      afficherToast("Maximum 20 par plat atteint");
      return;
    }
    existant.qty += 1;
  } else {
    panier.push({ id: platId, qty: 1 });
  }
  ecrirePanier(panier);
  afficherToast(`${plat.name} ajouté au panier`);
  rendreVedettes();
  rendreMenu();
  rendreCommander();
}

function modifierQuantite(platId, delta) {
  const panier = lirePanier();
  const suivant = [];
  for (const item of panier) {
    if (item.id === platId) {
      const nq = Math.min(20, (Number(item.qty) || 0) + delta);
      if (nq > 0) suivant.push({ id: item.id, qty: nq });
    } else {
      suivant.push(item);
    }
  }
  ecrirePanier(suivant);
  rendreVedettes();
  rendreMenu();
  rendreCommander();
}

/* --------------------------------------------------------------------------
 * 2. STATUT OUVERT / FERMÉ À L'HEURE DE BRAZZAVILLE (UTC+1)
 * -------------------------------------------------------------------------- */

function actualiserStatutHoraire() {
  const d = obtenirHeureBrazzaville();
  const h = d.getHours();
  const estOuvert = h >= data.resto.open && h < data.resto.close;
  const openStr = `${String(data.resto.open).padStart(2, "0")}h00`;
  const closeStr = `${String(data.resto.close).padStart(2, "0")}h00`;

  const texte = estOuvert
    ? `Ouvert maintenant · ferme à ${closeStr}`
    : `Fermé · ouvre à ${openStr}`;

  [
    ["statut-direct", "statut-direct-texte"],
    ["accueil-statut-badge", "accueil-statut-texte"],
    ["contact-statut-badge", "contact-statut-texte"]
  ].forEach(([boxId, textId]) => {
    const box = document.getElementById(boxId);
    const span = document.getElementById(textId);
    if (box) box.classList.toggle("statut-horaire--ferme", !estOuvert);
    if (span) span.textContent = texte;
  });
}

/* --------------------------------------------------------------------------
 * 3. RENDU DES CARTES DE PLATS (ACCUEIL & MENU)
 * -------------------------------------------------------------------------- */

function htmlCartePlat(plat) {
  const panier = lirePanier();
  const ligne = panier.find((p) => p.id === plat.id);
  const qte = ligne ? ligne.qty : 0;

  const boutonAction =
    qte > 0
      ? `<div class="controles-quantite">
          <button type="button" class="btn-qte btn-qte--neutre" data-plat-moins="${echapperHtml(plat.id)}" aria-label="Retirer ${echapperHtml(plat.name)}">−</button>
          <span class="valeur-qte tabular-nums">${qte}</span>
          <button type="button" class="btn-qte" data-plat-plus="${echapperHtml(plat.id)}" aria-label="Ajouter ${echapperHtml(plat.name)}">+</button>
        </div>`
      : `<button type="button" class="btn-relief btn-primaire btn-petit" data-plat-ajout="${echapperHtml(plat.id)}">Ajouter</button>`;

  return `
    <article class="carte-relief carte-relief--interactive carte-plat">
      <div>
        <div class="plat-entete">
          <span class="plat-badge-emoji" aria-hidden="true">${echapperHtml(plat.emoji)}</span>
          <span class="plat-categorie">${echapperHtml(plat.category)}</span>
        </div>
        <h3 class="plat-titre" style="margin-top: 12px;">${echapperHtml(plat.name)}</h3>
        <p class="plat-description">${echapperHtml(plat.description)}</p>
      </div>
      <div class="plat-pied">
        <span class="plat-prix tabular-nums">${formaterPrix(plat.price)}</span>
        ${boutonAction}
      </div>
    </article>
  `;
}

function rendreVedettes() {
  const conteneur = document.getElementById("grille-vedettes");
  if (!conteneur) return;
  const carte = obtenirCartePlats();
  const idsVedettes = ["pla-moambe", "pla-liboke-ngolo", "gri-tilapia"];
  const vedettes = idsVedettes.map((id) => carte.get(id)).filter(Boolean);
  conteneur.innerHTML = vedettes.map(htmlCartePlat).join("");
}

function rendreMenu() {
  const onglets = document.getElementById("onglets-categories");
  const grille = document.getElementById("grille-menu");
  if (!onglets || !grille) return;

  onglets.innerHTML = CATEGORIES.map((cat) => {
    const actif = cat === categorieActive;
    return `<button type="button" role="tab" class="onglet-btn${actif ? " est-actif" : ""}" aria-selected="${actif}" data-cat="${echapperHtml(cat)}">${echapperHtml(cat)}</button>`;
  }).join("");

  const carte = Array.from(obtenirCartePlats().values());
  const filtres = categorieActive === "Tout" ? carte : carte.filter((p) => p.category === categorieActive);
  grille.innerHTML = filtres.map(htmlCartePlat).join("");
}

/* --------------------------------------------------------------------------
 * 4. PAGE COMMANDER & ENVOI VERS POST /api/orders
 * -------------------------------------------------------------------------- */

function rendreCommander() {
  const blocVide = document.getElementById("panier-vide");
  const blocRempli = document.getElementById("panier-rempli");
  const lignesEl = document.getElementById("panier-lignes");
  const form = document.getElementById("form-commander");
  if (!blocVide || !blocRempli || !lignesEl || !form) return;

  const carte = obtenirCartePlats();
  const panier = lirePanier().filter((item) => carte.has(item.id) && item.qty > 0);

  if (panier.length === 0) {
    blocVide.hidden = false;
    blocRempli.hidden = true;
    return;
  }

  blocVide.hidden = true;
  blocRempli.hidden = false;

  let sousTotal = 0;
  lignesEl.innerHTML = panier
    .map((item) => {
      const plat = carte.get(item.id);
      const totalLigne = plat.price * item.qty;
      sousTotal += totalLigne;
      return `
        <div class="panier-ligne">
          <div>
            <h3>${echapperHtml(plat.emoji)} ${echapperHtml(plat.name)}</h3>
            <div class="tabular-nums" style="font-size: 0.92rem; color: var(--encre-douce); font-weight: 700;">
              ${formaterPrix(plat.price)} × ${item.qty} = <strong>${formaterPrix(totalLigne)}</strong>
            </div>
          </div>
          <div class="controles-quantite">
            <button type="button" class="btn-qte btn-qte--neutre" data-plat-moins="${echapperHtml(plat.id)}" aria-label="Retirer ${echapperHtml(plat.name)}">−</button>
            <span class="valeur-qte tabular-nums">${item.qty}</span>
            <button type="button" class="btn-qte" data-plat-plus="${echapperHtml(plat.id)}" aria-label="Ajouter ${echapperHtml(plat.name)}">+</button>
          </div>
        </div>
      `;
    })
    .join("");

  const mode = form.querySelector('input[name="mode"]:checked')?.value || "Livraison";
  const estLivraison = mode === "Livraison";
  const frais = estLivraison ? Number(data.resto.delivery) || 0 : 0;

  const grpAdresse = document.getElementById("groupe-adresse");
  const ligneLivraison = document.getElementById("cmd-ligne-livraison");
  if (grpAdresse) grpAdresse.hidden = !estLivraison;
  if (ligneLivraison) ligneLivraison.style.display = estLivraison ? "flex" : "none";

  document.getElementById("cmd-sous-total").textContent = formaterPrix(sousTotal);
  document.getElementById("cmd-frais-livraison").textContent = formaterPrix(frais);
  document.getElementById("cmd-total").textContent = formaterPrix(sousTotal + frais);
}

function initialiserFormulaireCommande() {
  const form = document.getElementById("form-commander");
  if (!form) return;

  form.addEventListener("change", (e) => {
    if (e.target && e.target.name === "mode") {
      rendreCommander();
    }
  });

  function setErr(inputId, errId, msg) {
    const input = document.getElementById(inputId);
    const err = document.getElementById(errId);
    if (input) {
      if (msg) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
    if (err) err.textContent = msg || "";
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errServeur = document.getElementById("err-cmd-serveur");
    if (errServeur) errServeur.textContent = "";

    const name = document.getElementById("cmd-nom").value.trim();
    const phone = document.getElementById("cmd-tel").value.trim();
    const mode = form.querySelector('input[name="mode"]:checked')?.value || "Livraison";
    const address = document.getElementById("cmd-adresse").value.trim();
    const pay = form.querySelector('input[name="pay"]:checked')?.value || "Espèces";
    const note = document.getElementById("cmd-note").value.trim();
    const items = lirePanier();

    let invalide = null;
    if (name.length < 2) {
      setErr("cmd-nom", "err-cmd-nom", "Veuillez saisir votre nom (minimum 2 caractères).");
      invalide = invalide || document.getElementById("cmd-nom");
    } else {
      setErr("cmd-nom", "err-cmd-nom", "");
    }

    if (!validerTelephone(phone)) {
      setErr(
        "cmd-tel",
        "err-cmd-tel",
        "Téléphone invalide : 8 à 16 caractères parmi chiffres, + et espaces."
      );
      invalide = invalide || document.getElementById("cmd-tel");
    } else {
      setErr("cmd-tel", "err-cmd-tel", "");
    }

    if (mode === "Livraison" && address.length < 4) {
      setErr("cmd-adresse", "err-cmd-adresse", "L'adresse de livraison est obligatoire.");
      invalide = invalide || document.getElementById("cmd-adresse");
    } else {
      setErr("cmd-adresse", "err-cmd-adresse", "");
    }

    if (invalide) {
      invalide.focus();
      return;
    }

    if (items.length === 0) {
      rendreCommander();
      return;
    }

    const bouton = document.getElementById("btn-valider-commande");
    const texteInitial = bouton.textContent;
    bouton.disabled = true;
    bouton.textContent = "Enregistrement en cours...";

    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone, mode, address, note, pay, items })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ref) {
        throw new Error(json.error || "Erreur lors de l'enregistrement de la commande.");
      }

      ecrirePanier([]);
      window.location.href = `recu.html?r=${encodeURIComponent(json.ref)}`;
    } catch (err) {
      if (errServeur) {
        errServeur.textContent = err.message || "Impossible de joindre le serveur de commande.";
      }
      bouton.disabled = false;
      bouton.textContent = texteInitial;
    }
  });
}

/* --------------------------------------------------------------------------
 * 5. PAGE RÉSERVATION (#reserver)
 * -------------------------------------------------------------------------- */

function initialiserReservation() {
  const form = document.getElementById("form-reserver");
  const dateInput = document.getElementById("res-date");
  if (!form || !dateInput) return;

  const aujourdhui = formaterDateIso(obtenirHeureBrazzaville());
  dateInput.setAttribute("min", aujourdhui);
  dateInput.value = aujourdhui;

  function setErr(inputId, errId, msg) {
    const input = document.getElementById(inputId);
    const err = document.getElementById(errId);
    if (input) {
      if (msg) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
    if (err) err.textContent = msg || "";
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const nom = document.getElementById("res-nom").value.trim();
    const tel = document.getElementById("res-tel").value.trim();
    const date = dateInput.value;
    const heure = document.getElementById("res-heure").value;
    const personnes = Number(document.getElementById("res-personnes").value);
    const note = document.getElementById("res-note").value.trim();

    const brazzaNow = obtenirHeureBrazzaville();
    const todayIso = formaterDateIso(brazzaNow);
    let invalide = null;

    if (nom.length < 2) {
      setErr("res-nom", "err-res-nom", "Veuillez saisir votre nom.");
      invalide = invalide || document.getElementById("res-nom");
    } else {
      setErr("res-nom", "err-res-nom", "");
    }

    if (!validerTelephone(tel)) {
      setErr("res-tel", "err-res-tel", "Téléphone invalide (8 à 16 caractères : chiffres, +, espaces).");
      invalide = invalide || document.getElementById("res-tel");
    } else {
      setErr("res-tel", "err-res-tel", "");
    }

    if (!date || date < todayIso) {
      setErr("res-date", "err-res-date", "Choisissez une date à partir d'aujourd'hui.");
      invalide = invalide || dateInput;
    } else {
      setErr("res-date", "err-res-date", "");
    }

    let heureOk = false;
    let errHeure = "";
    if (heure && heure.includes(":")) {
      const [hh, mm] = heure.split(":").map(Number);
      const mins = hh * 60 + mm;
      const minOpen = data.resto.open * 60;
      const maxClose = data.resto.close * 60;
      if (mins < minOpen || mins > maxClose) {
        errHeure = `Choisissez un horaire entre ${data.resto.open}h00 et ${data.resto.close}h00.`;
      } else if (date === todayIso && mins < brazzaNow.getHours() * 60 + brazzaNow.getMinutes()) {
        errHeure = "Cet horaire est déjà passé aujourd'hui à Brazzaville.";
      } else {
        heureOk = true;
      }
    } else {
      errHeure = "Indiquez une heure.";
    }

    if (!heureOk) {
      setErr("res-heure", "err-res-heure", errHeure);
      invalide = invalide || document.getElementById("res-heure");
    } else {
      setErr("res-heure", "err-res-heure", "");
    }

    if (!Number.isInteger(personnes) || personnes < 1 || personnes > 12) {
      setErr("res-personnes", "err-res-personnes", "Entre 1 et 12 personnes.");
      invalide = invalide || document.getElementById("res-personnes");
    } else {
      setErr("res-personnes", "err-res-personnes", "");
    }

    if (invalide) {
      invalide.focus();
      return;
    }

    const ref = genererReferenceReservation();
    const msg = [
      `*RÉSERVATION — ${data.resto.name}*`,
      `Référence : ${ref}`,
      `Nom : ${nom}`,
      `Téléphone : ${tel}`,
      `Date : ${date}`,
      `Heure : ${heure}`,
      `Convives : ${personnes}`,
      note ? `Note : ${note}` : ""
    ]
      .filter(Boolean)
      .join("\n");

    const waUrl = `https://wa.me/${data.resto.wa}?text=${encodeURIComponent(msg)}`;
    document.getElementById("res-ref-valeur").textContent = ref;
    document.getElementById("res-recap-texte").textContent =
      `${nom} · ${personnes} ${personnes > 1 ? "personnes" : "personne"} le ${date} à ${heure}.`;
    document.getElementById("res-lien-wa").setAttribute("href", waUrl);
    document.getElementById("res-confirmation").hidden = false;

    try {
      window.open(waUrl, "_blank", "noopener,noreferrer");
    } catch {
      // Le bouton sur la confirmation reste cliquable
    }
  });
}

/* --------------------------------------------------------------------------
 * 6. ROUTEUR PAR HASH & HYDRATATION INITIALE
 * -------------------------------------------------------------------------- */

function afficherVue(nomVue) {
  const vue = VUES_VALIDES.has(nomVue) ? nomVue : "accueil";

  document.querySelectorAll(".page-vue").forEach((section) => {
    section.hidden = section.getAttribute("data-vue") !== vue;
  });

  document.querySelectorAll("[data-nav]").forEach((lien) => {
    const actif = lien.getAttribute("data-nav") === vue;
    lien.classList.toggle("est-actif", actif);
    if (actif) lien.setAttribute("aria-current", "page");
    else lien.removeAttribute("aria-current");
  });

  if (vue === "commander") rendreCommander();
  window.scrollTo({ top: 0, behavior: "auto" });
}

function hydraterContenuStatique() {
  const r = data.resto;
  const horaires = `Tous les jours de ${String(r.open).padStart(2, "0")}h00 à ${String(r.close).padStart(2, "0")}h00`;

  document.getElementById("header-nom").textContent = r.name;
  document.getElementById("accueil-nom").textContent = r.name;
  document.getElementById("accueil-slogan").textContent = r.tagline;
  document.getElementById("accueil-livraison").textContent = formaterPrix(r.delivery);
  document.getElementById("accueil-adresse").textContent = r.address;
  document.getElementById("accueil-maps").setAttribute("href", r.maps);
  document.getElementById("accueil-horaires").textContent = horaires;

  document.getElementById("contact-adresse").textContent = r.address;
  document.getElementById("contact-maps").setAttribute("href", r.maps);
  document.getElementById("contact-horaires").textContent = horaires;
  document.getElementById("contact-tel-texte").textContent = r.tel;
  document.getElementById("contact-appeler").setAttribute("href", `tel:${r.tel.replace(/\s+/g, "")}`);
  document.getElementById("contact-wa").setAttribute("href", `https://wa.me/${r.wa}`);
}

document.addEventListener("DOMContentLoaded", () => {
  hydraterContenuStatique();
  actualiserStatutHoraire();
  actualiserBadgePanier();
  setInterval(actualiserStatutHoraire, 60000);

  rendreVedettes();
  rendreMenu();
  rendreCommander();
  initialiserReservation();
  initialiserFormulaireCommande();

  /* Délégation des clics sur les cartes et onglets */
  document.getElementById("contenu-principal").addEventListener("click", (e) => {
    const tab = e.target.closest("[data-cat]");
    if (tab) {
      categorieActive = tab.getAttribute("data-cat");
      rendreMenu();
      return;
    }
    const ajout = e.target.closest("[data-plat-ajout]");
    if (ajout) {
      ajouterPlat(ajout.getAttribute("data-plat-ajout"));
      return;
    }
    const plus = e.target.closest("[data-plat-plus]");
    if (plus) {
      modifierQuantite(plus.getAttribute("data-plat-plus"), 1);
      return;
    }
    const moins = e.target.closest("[data-plat-moins]");
    if (moins) {
      modifierQuantite(moins.getAttribute("data-plat-moins"), -1);
    }
  });

  const gererHash = () => {
    const brut = window.location.hash.replace(/^#/, "").trim();
    afficherVue(brut || "accueil");
  };

  window.addEventListener("hashchange", gererHash);
  gererHash();
});
