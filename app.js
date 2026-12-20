/**
 * ============================================================================
 * LOGIQUE CLIENT DE L'APPLICATION — CHEZ GUSTO (index.html)
 * Module ES pur important data.mjs comme source de vérité unique.
 * ============================================================================
 */

import data from "./data.mjs";

const CLE_PANIER = "chez_gusto_panier_v2";
const CLE_PREFS = "chez_gusto_prefs_v1";
const CLE_SESSION_PIN = "chez_gusto_staff_pin";
const CATEGORIES = ["Tout", "Entrées", "Plats", "Grillades", "Accompagnements", "Boissons", "Desserts"];
const VUES_VALIDES = new Set(["accueil", "menu", "reserver", "commander", "contact", "parametres"]);
const THEMES_VALIDES = new Set(["tomate", "emeraude", "sombre"]);

let panierMemoire = [];
let prefsMemoire = { theme: "tomate", notifications: true, sound: true };
let categorieActive = "Tout";
let timerToast = null;
let contexteAudio = null;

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
  const nettoye = String(valeur || "").replace(/[\s.-]+/g, "");
  if (!nettoye) return false;
  return /^(?:\+242\d{9}|0\d{9}|\d{9})$/.test(nettoye);
}

function lirePrefs() {
  try {
    const brut = window.localStorage.getItem(CLE_PREFS);
    if (brut) {
      const parsed = JSON.parse(brut);
      if (parsed && typeof parsed === "object") {
        prefsMemoire = {
          theme: THEMES_VALIDES.has(parsed.theme) ? parsed.theme : "tomate",
          notifications: parsed.notifications !== false,
          sound: parsed.sound !== false
        };
      }
    }
  } catch {
    // Fallback en mémoire
  }
  return { ...prefsMemoire };
}

function ecrirePrefs(prefs) {
  prefsMemoire = {
    theme: THEMES_VALIDES.has(prefs.theme) ? prefs.theme : "tomate",
    notifications: Boolean(prefs.notifications),
    sound: Boolean(prefs.sound)
  };
  try {
    window.localStorage.setItem(CLE_PREFS, JSON.stringify(prefsMemoire));
  } catch {
    // Fallback en mémoire
  }
}

function appliquerTheme(theme) {
  const valide = THEMES_VALIDES.has(theme) ? theme : "tomate";
  if (valide === "tomate") {
    document.documentElement.removeAttribute("data-theme");
  } else {
    document.documentElement.setAttribute("data-theme", valide);
  }
  document.querySelectorAll("[data-theme-choix]").forEach((btn) => {
    const actif = btn.getAttribute("data-theme-choix") === valide;
    btn.classList.toggle("est-actif", actif);
    btn.setAttribute("aria-pressed", String(actif));
  });
}

function jouerSon(type = "ajout") {
  if (!lirePrefs().sound) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!contexteAudio) contexteAudio = new AudioCtx();
    if (contexteAudio.state === "suspended") contexteAudio.resume();

    const osc = contexteAudio.createOscillator();
    const gain = contexteAudio.createGain();
    osc.type = "sine";
    const maintenant = contexteAudio.currentTime;
    const freq = type === "succes" ? 660 : 520;
    osc.frequency.setValueAtTime(freq, maintenant);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.25, maintenant + 0.09);

    gain.gain.setValueAtTime(0.001, maintenant);
    gain.gain.linearRampToValueAtTime(0.06, maintenant + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, maintenant + 0.14);

    osc.connect(gain);
    gain.connect(contexteAudio.destination);
    osc.start(maintenant);
    osc.stop(maintenant + 0.15);
  } catch {
    // Ignorer si l'audio est bloqué par le navigateur
  }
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
  for (const [id, category, name, price, emoji, description, image] of data.menu) {
    carte.set(id, {
      id,
      category,
      name,
      price: Number(price),
      emoji: emoji || "",
      description,
      image: typeof image === "string" ? image.trim() : ""
    });
  }
  return carte;
}

function actualiserBadgePanier() {
  const badge = document.getElementById("nav-badge-panier");
  if (!badge) return;
  const total = lirePanier().reduce((s, item) => s + (Number(item.qty) || 0), 0);
  badge.textContent = String(total);
}

function afficherToast(texte, forcer = false) {
  if (!forcer && !lirePrefs().notifications) return;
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
      afficherToast("Maximum 20 par plat atteint", true);
      return;
    }
    existant.qty += 1;
  } else {
    panier.push({ id: platId, qty: 1 });
  }
  ecrirePanier(panier);
  jouerSon("ajout");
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

  const blocMedia = plat.image
    ? `<div class="plat-media">
        <img
          src="${echapperHtml(plat.image)}"
          alt="${echapperHtml(plat.name)}"
          loading="lazy"
          decoding="async"
          data-plat-img
        />
        <span class="plat-media-fallback" aria-hidden="true">${echapperHtml(plat.name)}</span>
      </div>`
    : `<div class="plat-media plat-media--vide" aria-hidden="true">
        <span class="plat-media-fallback">${echapperHtml(plat.name)}</span>
      </div>`;

  return `
    <article class="carte-relief carte-relief--interactive carte-plat">
      ${blocMedia}
      <div class="plat-corps">
        <div>
          <span class="plat-categorie">${echapperHtml(plat.category)}</span>
          <h3 class="plat-titre">${echapperHtml(plat.name)}</h3>
          <p class="plat-description">${echapperHtml(plat.description)}</p>
        </div>
        <div class="plat-pied">
          <span class="plat-prix tabular-nums">${formaterPrix(plat.price)}</span>
          ${boutonAction}
        </div>
      </div>
    </article>
  `;
}

function activerFallbackImagesPlats(conteneur) {
  if (!conteneur) return;
  conteneur.querySelectorAll("img[data-plat-img]").forEach((img) => {
    const marquerErreur = () => {
      const parent = img.parentElement;
      if (parent) parent.classList.add("plat-media--vide");
      img.remove();
    };
    if (img.complete && img.naturalWidth === 0) {
      marquerErreur();
    } else {
      img.addEventListener("error", marquerErreur, { once: true });
    }
  });
}

function rendreVedettes() {
  const conteneur = document.getElementById("grille-vedettes");
  if (!conteneur) return;
  const carte = obtenirCartePlats();
  const idsVedettes = ["pla-moambe", "pla-liboke-ngolo", "gri-tilapia"];
  const vedettes = idsVedettes.map((id) => carte.get(id)).filter(Boolean);
  conteneur.innerHTML = vedettes.map(htmlCartePlat).join("");
  activerFallbackImagesPlats(conteneur);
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
  activerFallbackImagesPlats(grille);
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
            <h3>${echapperHtml(plat.name)}</h3>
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

  function setErr(inputId, errId, msg) {
    const input = document.getElementById(inputId);
    const err = document.getElementById(errId);
    if (input) {
      if (msg) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
    if (err) err.textContent = msg || "";
  }

  form.addEventListener("change", (e) => {
    if (e.target && e.target.name === "mode") {
      if (e.target.value !== "Livraison") {
        setErr("cmd-adresse", "err-cmd-adresse", "");
      }
      rendreCommander();
    }
  });

  const inputNom = document.getElementById("cmd-nom");
  const inputTel = document.getElementById("cmd-tel");
  const inputAdresse = document.getElementById("cmd-adresse");

  if (inputNom) {
    inputNom.addEventListener("input", () => {
      if (inputNom.value.trim().length > 0) setErr("cmd-nom", "err-cmd-nom", "");
    });
  }
  if (inputTel) {
    inputTel.addEventListener("input", () => {
      if (validerTelephone(inputTel.value)) setErr("cmd-tel", "err-cmd-tel", "");
    });
  }
  if (inputAdresse) {
    inputAdresse.addEventListener("input", () => {
      if (inputAdresse.value.trim().length > 0) setErr("cmd-adresse", "err-cmd-adresse", "");
    });
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errServeur = document.getElementById("err-cmd-serveur");
    if (errServeur) errServeur.textContent = "";

    const champNom = document.getElementById("cmd-nom");
    const champTel = document.getElementById("cmd-tel");
    const champAdresse = document.getElementById("cmd-adresse");
    const name = champNom ? champNom.value.trim() : "";
    const phone = champTel ? champTel.value.trim() : "";
    const mode = form.querySelector('input[name="mode"]:checked')?.value || "Livraison";
    const address = champAdresse ? champAdresse.value.trim() : "";
    const pay = form.querySelector('input[name="pay"]:checked')?.value || "Espèces";
    const note = document.getElementById("cmd-note").value.trim();
    const items = lirePanier();

    let invalide = null;
    if (name.length < 2) {
      setErr("cmd-nom", "err-cmd-nom", "Veuillez saisir votre nom (minimum 2 caractères).");
      invalide = invalide || champNom;
    } else {
      setErr("cmd-nom", "err-cmd-nom", "");
    }

    if (!validerTelephone(phone)) {
      setErr("cmd-tel", "err-cmd-tel", "Numéro invalide. Exemple : +242 06 886 65 16");
      invalide = invalide || champTel;
    } else {
      setErr("cmd-tel", "err-cmd-tel", "");
    }

    if (mode === "Livraison") {
      if (!address) {
        setErr("cmd-adresse", "err-cmd-adresse", "L'adresse de livraison est obligatoire");
        invalide = invalide || champAdresse;
      } else {
        setErr("cmd-adresse", "err-cmd-adresse", "");
      }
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
        body: JSON.stringify({
          name,
          phone,
          mode,
          address: mode === "Livraison" ? address : "",
          note,
          pay,
          items
        })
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

  const resNomEl = document.getElementById("res-nom");
  const resTelEl = document.getElementById("res-tel");
  if (resNomEl) {
    resNomEl.addEventListener("input", () => {
      if (resNomEl.value.trim().length > 0) setErr("res-nom", "err-res-nom", "");
    });
  }
  if (resTelEl) {
    resTelEl.addEventListener("input", () => {
      if (validerTelephone(resTelEl.value)) setErr("res-tel", "err-res-tel", "");
    });
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errServeur = document.getElementById("err-res-serveur");
    if (errServeur) errServeur.textContent = "";

    const name = document.getElementById("res-nom").value.trim();
    const phone = document.getElementById("res-tel").value.trim();
    const date = dateInput.value;
    const time = document.getElementById("res-heure").value;
    const guests = Number(document.getElementById("res-personnes").value);
    const note = document.getElementById("res-note").value.trim();

    const brazzaNow = obtenirHeureBrazzaville();
    const todayIso = formaterDateIso(brazzaNow);
    let invalide = null;

    if (name.length < 2) {
      setErr("res-nom", "err-res-nom", "Veuillez saisir votre nom.");
      invalide = invalide || document.getElementById("res-nom");
    } else {
      setErr("res-nom", "err-res-nom", "");
    }

    if (!validerTelephone(phone)) {
      setErr("res-tel", "err-res-tel", "Numéro invalide. Exemple : +242 06 886 65 16");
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
    if (time && time.includes(":")) {
      const [hh, mm] = time.split(":").map(Number);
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

    if (!Number.isInteger(guests) || guests < 1 || guests > 12) {
      setErr("res-personnes", "err-res-personnes", "Entre 1 et 12 personnes.");
      invalide = invalide || document.getElementById("res-personnes");
    } else {
      setErr("res-personnes", "err-res-personnes", "");
    }

    if (invalide) {
      invalide.focus();
      return;
    }

    const bouton = document.getElementById("btn-valider-reservation");
    const texteInitial = bouton ? bouton.textContent : "";
    if (bouton) {
      bouton.disabled = true;
      bouton.textContent = "Enregistrement en cours...";
    }

    try {
      const res = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone, date, time, guests, note })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ref) {
        throw new Error(json.error || "Erreur lors de l'enregistrement de la réservation.");
      }

      jouerSon("succes");
      window.location.href = `recu.html?r=${encodeURIComponent(json.ref)}`;
    } catch (err) {
      if (errServeur) {
        errServeur.textContent = err.message || "Impossible de joindre le serveur de réservation.";
      }
      if (bouton) {
        bouton.disabled = false;
        bouton.textContent = texteInitial;
      }
    }
  });
}

/* --------------------------------------------------------------------------
 * 5bis. PAGE PARAMÈTRES (#parametres) & ACCÈS ÉQUIPE (STAFF)
 * -------------------------------------------------------------------------- */

function lirePinSession() {
  try {
    return window.sessionStorage.getItem(CLE_SESSION_PIN) || "";
  } catch {
    return "";
  }
}

function ecrirePinSession(pin) {
  try {
    if (pin) window.sessionStorage.setItem(CLE_SESSION_PIN, pin);
    else window.sessionStorage.removeItem(CLE_SESSION_PIN);
  } catch {
    // Ignorer si sessionStorage bloqué
  }
}

function actualiserEtatStaffParametres() {
  const blocDeverrouille = document.getElementById("staff-deverrouille");
  const formStaff = document.getElementById("form-param-staff");
  if (!blocDeverrouille || !formStaff) return;

  const actif = Boolean(lirePinSession());
  blocDeverrouille.hidden = !actif;
  blocDeverrouille.style.display = actif ? "grid" : "none";
  formStaff.hidden = actif;
}

function initialiserParametres() {
  const inputNotif = document.getElementById("param-notifications");
  const inputSon = document.getElementById("param-son");
  const btnReset = document.getElementById("btn-reset-params");
  const formStaff = document.getElementById("form-param-staff");
  const btnVerrouiller = document.getElementById("btn-verrouiller-staff");
  const errStaff = document.getElementById("err-param-staff");

  const prefs = lirePrefs();
  appliquerTheme(prefs.theme);
  if (inputNotif) inputNotif.checked = prefs.notifications;
  if (inputSon) inputSon.checked = prefs.sound;

  document.querySelectorAll("[data-theme-choix]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const courant = lirePrefs();
      const nouveauTheme = btn.getAttribute("data-theme-choix");
      ecrirePrefs({ ...courant, theme: nouveauTheme });
      appliquerTheme(nouveauTheme);
      jouerSon("ajout");
      afficherToast(`Thème « ${btn.textContent.trim()} » appliqué`, true);
    });
  });

  if (inputNotif) {
    inputNotif.addEventListener("change", () => {
      const courant = lirePrefs();
      ecrirePrefs({ ...courant, notifications: inputNotif.checked });
      afficherToast(
        inputNotif.checked ? "Notifications activées" : "Notifications désactivées",
        true
      );
    });
  }

  if (inputSon) {
    inputSon.addEventListener("change", () => {
      const courant = lirePrefs();
      ecrirePrefs({ ...courant, sound: inputSon.checked });
      if (inputSon.checked) jouerSon("succes");
      afficherToast(inputSon.checked ? "Son activé" : "Son désactivé", true);
    });
  }

  if (btnReset) {
    btnReset.addEventListener("click", () => {
      const defaut = { theme: "tomate", notifications: true, sound: true };
      ecrirePrefs(defaut);
      appliquerTheme(defaut.theme);
      if (inputNotif) inputNotif.checked = true;
      if (inputSon) inputSon.checked = true;
      jouerSon("succes");
      afficherToast("Préférences réinitialisées", true);
    });
  }

  if (btnVerrouiller) {
    btnVerrouiller.addEventListener("click", () => {
      ecrirePinSession("");
      actualiserEtatStaffParametres();
      afficherToast("Session équipe verrouillée", true);
    });
  }

  const btnToggleParamPin = document.getElementById("btn-toggle-param-pin");
  if (btnToggleParamPin) {
    btnToggleParamPin.addEventListener("click", () => {
      const champPin = document.getElementById("param-staff-pin");
      if (!champPin) return;
      const visible = champPin.type === "text";
      champPin.type = visible ? "password" : "text";
      btnToggleParamPin.textContent = visible ? "Voir" : "Cacher";
      btnToggleParamPin.setAttribute(
        "aria-label",
        visible ? "Afficher le mot de passe" : "Masquer le mot de passe"
      );
    });
  }

  if (formStaff) {
    formStaff.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (errStaff) errStaff.textContent = "";
      const champPin = document.getElementById("param-staff-pin");
      const pin = champPin ? champPin.value.trim() : "";

      if (!pin) {
        if (errStaff) errStaff.textContent = "Saisissez le mot de passe du personnel.";
        return;
      }

      const btn = document.getElementById("btn-ouvrir-staff");
      const texteInitial = btn ? btn.textContent : "";
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Vérification...";
      }

      try {
        const res = await fetch("/api/staff/list", {
          headers: { "x-pin": pin },
          cache: "no-store"
        });
        const json = await res.json().catch(() => ({}));
        if (res.status === 401) {
          if (errStaff) {
            errStaff.textContent =
              json.error || "Mot de passe incorrect ou STAFF_PIN non configuré sur le serveur.";
          }
          if (btn) {
            btn.disabled = false;
            btn.textContent = texteInitial;
          }
          return;
        }
        if (res.status === 404) {
          throw new Error("L'API serveur (/api) est introuvable sur cet hébergement.");
        }
        if (!res.ok) {
          throw new Error(json.error || "Erreur serveur lors de la vérification.");
        }

        ecrirePinSession(pin);
        if (champPin) champPin.value = "";
        actualiserEtatStaffParametres();
        jouerSon("succes");
        window.location.href = "staff.html";
      } catch (err) {
        if (errStaff) {
          errStaff.textContent =
            (err && err.message) || "Impossible de joindre le serveur pour vérifier l'accès équipe.";
        }
        if (btn) {
          btn.disabled = false;
          btn.textContent = texteInitial;
        }
      }
    });
  }

  actualiserEtatStaffParametres();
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
  if (vue === "parametres") actualiserEtatStaffParametres();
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
  initialiserParametres();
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
