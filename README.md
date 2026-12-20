# Chez Gusto — Site & Commande en ligne (HTML/CSS/JS + Netlify Functions)

Site complet pour le restaurant **Chez Gusto** (cuisine congolaise et grillades à Brazzaville), conçu en HTML, CSS et JavaScript purs avec une seule fonction serverless Netlify (`netlify/functions/api.mjs`) et stockage dans `@netlify/blobs`.

---

## Structure des fichiers

- `data.mjs` : **seule source de vérité** (informations du restaurant + liste des plats), importée à la fois par le site et par l'API serverless.
- `index.html`, `app.js`, `style.css` : site principal en une page avec navigation par hash (`#accueil`, `#menu`, `#reserver`, `#commander`, `#contact`, `#parametres`). La zone **Paramètres** (accessible depuis l'en-tête) regroupe le thème (`Tomate`, `Forêt`, `Sombre`), les notifications, le son et le déverrouillage de l'espace équipe par mot de passe.
- `recu.html` : page de suivi et reçu client pour les commandes (`recu.html?r=GUS-XXXXXX`) et les réservations (`recu.html?r=RES-XXXXXX`), actualisée toutes les 6 secondes tant que la fiche est en attente, puis avec QR code et impression PDF dès validation.
- `staff.html` : espace équipe protégé par `STAFF_PIN` (`Commandes`, `Réservations`, `Saisie manuelle`, `Mémoire` par jour/mois/année et `Scanner QR` compatible `GUS-` / `RES-`).
- `netlify/functions/api.mjs` : API serverless Netlify v2 (`/api/*`) connectée à `@netlify/blobs` (`getStore('orders')` et `getStore('reservations')`).
- `netlify.toml` : configuration Netlify (`publish = "."`).
- `package.json` : module ES avec l'unique dépendance `@netlify/blobs`.

---

## Adapter le site à un autre restaurant (`data.mjs`)

Modifiez uniquement **`data.mjs`** :

1. **Objet `resto`** :
   - `name` : nom du restaurant
   - `tagline` : slogan affiché sur l'accueil
   - `address` : adresse physique
   - `maps` : lien Google Maps pour le bouton « Itinéraire »
   - `wa` : numéro WhatsApp au format international sans `+` ni espaces (ex. `"242056423090"`)
   - `tel` : numéro de téléphone affiché (ex. `"+242 05 642 30 90"`)
   - `open` et `close` : heures d'ouverture et de fermeture (heure de Brazzaville, UTC+1)
   - `delivery` : frais de livraison en FCFA (`1000`)
   - `momo` et `airtel` : numéros MTN MoMo et Airtel Money
2. **Tableau `menu`** :
   - Chaque plat suit exactement le format : `[id, catégorie, nom, prix, emoji, description]`
   - Catégories utilisées : `Entrées`, `Plats`, `Grillades`, `Accompagnements`, `Boissons`, `Desserts`.

Le serveur (`netlify/functions/api.mjs`) lit automatiquement les prix et noms depuis `data.mjs` pour tout recalculer côté serveur.

---

## Publier sur Netlify (*Import from GitHub*)

1. Poussez tous les fichiers à la racine de votre dépôt GitHub.
2. Connectez-vous sur **Netlify**, cliquez sur **Add new site > Import an existing project > Deploy with GitHub** et sélectionnez votre dépôt.
3. Laissez **Build command** vide et **Publish directory** sur `.` (géré par `netlify.toml`).
4. Définissez la variable d'environnement **`STAFF_PIN`** *(étape obligatoire ci-dessous)* puis déployez.

---

## Configurer le code PIN de l'espace équipe (`STAFF_PIN`)

Pour sécuriser `staff.html` et les routes `/api/staff/*`, aucun PIN n'est écrit dans le code :

1. Dans votre tableau de bord Netlify, ouvrez votre site.
2. Allez dans **Site configuration > Environment variables**.
3. Cliquez sur **Add a variable** :
   - **Key** : `STAFF_PIN`
   - **Value** : le code PIN secret choisi pour votre équipe (ex. un code confidentiel à 6 chiffres ou plus).
4. Redéployez le site si vous venez d'ajouter ou de modifier la variable afin que la fonction serverless prenne en compte le nouveau PIN.

> Sans la variable `STAFF_PIN` définie sur Netlify, toutes les routes d'administration renvoient automatiquement `401`.

---

## Mémoire, exports & sauvegarde GitHub (optionnelle)

Sur Netlify, toutes les commandes et réservations sont **déjà conservées de façon persistante** dans `@netlify/blobs` (l'onglet **Mémoire** dans `staff.html` les classe par **Jour**, **Mois**, **Année** ou **Tout**, avec chiffre d'affaires, répartition par paiement, top plats, export CSV et export JSON).

Pour archiver également des copies JSON dans un **dépôt GitHub PRIVÉ** (fortement recommandé afin de ne pas exposer les téléphones/adresses des clients), ajoutez ces variables dans **Netlify > Environment variables** (ou **Secrets** en test) :

- `GITHUB_TOKEN` : jeton personnel GitHub (*Fine-grained token*) avec uniquement **Contents : Read and write** sur le dépôt d'archives.
- `GITHUB_REPO` : `proprietaire/nom-du-depot` (dépôt privé).
- `GITHUB_BRANCH` : `main` (optionnel).
- `GITHUB_PATH` : `archives` (optionnel).
