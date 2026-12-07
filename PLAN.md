# Mijote : plan de la V1

> État au 7 décembre 2026 : **la V1 est en ligne, avec les comptes et la synchro Supabase**. La synchro a été vérifiée de bout en bout sur deux appareils simulés. Reste l'essai complet sur le téléphone (fin de la section 8).

---

## 1. Décisions prises

| Sujet | Décision |
|---|---|
| Nom et adresse | **Mijote**, en ligne sur `https://pierreribeaucourt.github.io/mijote/` |
| Type d'app | App web installable (PWA). Une seule base de code pour l'ordi et le téléphone |
| Téléphone | **Android** : proposition d'installation, réception via le bouton Partager, bandeau « Ouvrir dans l'app » |
| Utilisateurs | **Toi seul**, un compte synchronisé entre l'ordi et le téléphone |
| Comptes et synchro | **Supabase** (gratuit) : comptes par e-mail et mot de passe, base de données, synchro en direct, photos |
| Hors ligne | L'app marche sans réseau (au magasin) et se resynchronise toute seule ensuite |
| Code | Dépôt GitHub **public** `mijote` (obligatoire pour GitHub Pages gratuit). Les données restent privées dans Supabase |
| Liste de courses | **Une liste par magasin**. Chaque magasin a ses rayons, rangés dans l'ordre de ton parcours. Rangement automatique des articles |
| Repas de la semaine | Créneaux **midi, goûter et soir**, du lundi au dimanche, plus une zone **« À caser »** |
| Extras des recettes | **Minuteurs** dans les étapes, **mode cuisine**, **photo**, **recherche** (pas de tags) |
| Import des recettes | **Format reconnu** : copier-coller ou partage depuis l'app Claude, plus une consigne à mettre dans Claude. Gratuit, sans clé API |
| Style | **Chaleureux et épuré à l'extrême** : fond crème, texte brun encre, un seul accent terracotta. **Aucun emoji** : de vraies icônes. Pas de bordure colorée à gauche des encarts. Mode sombre automatique. Voir § 6 |
| V2 | Un serveur MCP pour piloter l'app depuis Claude (voir § 10) |

**Choix par défaut, pas encore discutés** (à corriger si besoin) :
- La semaine commence le lundi.
- Une ligne cochée reste barrée à sa place. Un bouton « Vider les cochés » la retire.
- Quand on ajoute un ingrédient déjà présent dans la liste (même nom, unité compatible), les quantités s'additionnent au lieu de créer un doublon.
- Connexion par e-mail et mot de passe (pas de connexion Google, qui demande une configuration en plus).
- Les sons et la vibration sont activés, avec un interrupteur dans les réglages.

---

## 2. À faire de ton côté avant la prochaine session (10 min)

1. Va sur [supabase.com](https://supabase.com) et connecte-toi avec ton compte GitHub.
2. Crée un projet nommé `mijote` dans la région **West EU (Paris)**. Garde le mot de passe de la base quelque part.
3. Dans le projet, ouvre **SQL Editor > New query**, colle le contenu de [supabase/schema.sql](supabase/schema.sql) puis clique sur **Run**. (Ce script n'a pas encore été exécuté : s'il affiche une erreur, copie-la-moi.)
4. Va dans **Authentication > URL Configuration** :
   - **Site URL** : `https://pierreribeaucourt.github.io/mijote/`
   - **Redirect URLs** : ajoute aussi `http://localhost:5173/**` (pour les tests sur ton ordi)
5. Facultatif mais plus simple, puisque tu seras le seul utilisateur : dans **Authentication > Sign In / Providers > Email**, désactive **Confirm email**. Sinon il faudra cliquer sur un lien reçu par e-mail à la création du compte.
6. Clique sur **Connect** (ou va dans *Project Settings > API Keys*) et note le **Project URL** et la clé **publishable** (ou *anon*). Tu me les donneras en début de session. Ces deux-là sont faites pour être publiques. **Ne partage jamais** la clé *secret* ni la *service_role*.

---

## 3. Architecture

### Technologies (dernières versions relevées le 7 décembre 2026)

| Rôle | Outil |
|---|---|
| Base | Vite 8, React 19, TypeScript |
| Style | Tailwind CSS 4, avec les couleurs du thème en variables CSS (clair et sombre) |
| Polices (embarquées, donc dispo hors ligne) | Fraunces pour les titres (ton carnet de recettes), DM Sans pour le texte |
| Animations | `motion` (ex-Framer Motion) ; la célébration de fin est faite maison, sans bibliothèque de confettis ; sons générés en Web Audio (aucun fichier son) |
| Glisser-déposer (souris et tactile) | `@dnd-kit/core` et `@dnd-kit/sortable` |
| Stockage sur l'appareil | Dexie (IndexedDB) et `dexie-react-hooks` |
| Comptes et synchro | `@supabase/supabase-js` |
| Mode installable et hors ligne | `vite-plugin-pwa` (manifeste, service worker, icônes) |
| Icônes (aucun emoji) | `lucide-react`, au trait fin |
| Tests | Vitest pour la logique, Playwright pour les captures d'écran en format mobile et ordi |

### Hébergement et mise en ligne
- Le dépôt GitHub `mijote` est public et publié sur GitHub Pages par une GitHub Action à chaque `git push`.
- L'URL et la clé publishable de Supabase sont passées au build par des *variables* du dépôt (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).
- La navigation passe par l'ancre de l'URL (`#/liste`, `#/recettes/…`), ce qui évite les erreurs 404 de GitHub Pages.

### Synchronisation hors ligne
L'écran ne lit **que** la base locale (Dexie). Supabase sert de copie de référence entre les appareils.

```
 Action dans l'app ──► Dexie (enregistrement + file d'envoi) ──► écran mis à jour tout de suite
                                     │
                   en ligne et connecté ? ──► envoi à Supabase (upsert)
                                     │
 Supabase ──(temps réel : « quelque chose a changé »)──► récupération des changements ──► Dexie ──► écran
```

- **Envoi** : chaque modification entre dans une file (clé `collection:id` et numéro de révision). La file part par lots. Une entrée n'est retirée que si sa révision n'a pas bougé pendant l'envoi.
- **Récupération** : on lit les lignes dont `updated_at` dépasse le dernier curseur, avec 30 s de marge (rejouer une ligne ne casse rien). Une ligne qui attend encore d'être envoyée depuis cet appareil n'est pas écrasée.
- **Déclencheurs** : au démarrage, au retour du réseau, au retour sur l'app, une demi-seconde après une modification, à chaque événement temps réel.
- **Suppressions** : la ligne est marquée `deleted`, pas effacée, pour que les autres appareils l'apprennent.
- **Conflits** : la dernière écriture gagne. Ça suffit pour un seul utilisateur.
- **Sans compte** : l'app marche en local. Quand tu te connectes, les données locales partent sur le compte.
- **Données par défaut** (un premier magasin et ses rayons) : créées seulement après la première récupération, pour éviter les doublons sur un deuxième appareil.
- **Photos** : compressées dans le navigateur (WebP, 1 280 px max), gardées en local, puis envoyées dans Supabase Storage (`photos/<id utilisateur>/<id photo>.webp`, accès privé). Sur un autre appareil, elles sont téléchargées puis gardées en cache.
- **Indicateur** dans l'en-tête : synchronisé, en cours, hors ligne ou erreur.

---

## 4. Modèle de données

Côté Supabase, une seule table `records`. Chaque ligne contient un objet JSON, rangé dans une « collection ». Côté appareil, il y a une table Dexie par collection, avec des index.

```ts
Recipe {
  id; title; description?; servings; prepMinutes?; cookMinutes?; restMinutes?;
  ingredientGroups: { id; name?: string /* « Pour la pâte » */; items: Ingredient[] }[];
  steps: { id; title?: string; text: string; minutes?: number }[];
  tips?: string[]; notes?; photoId?; source?;   // source : « Claude », un lien…
  createdAt; updatedAt; deleted?
}
Ingredient { id; qty?: number; unit?: string; name: string; note?: string; raw: string }

Store     { id; name; order; aisles: { id; name; kind?: string }[] }  // ordre des rayons = ordre du tableau
ListItem  { id; storeId; aisleId: string | null; name; qty?; unit?; note?;
            checked; checkedAt?; order; sources?: { recipeId; recipeTitle }[]; createdAt }
ProductAisle { id: `${storeId}:${nomNormalisé}`; storeId; aisleId }  // mémoire « ce produit va dans ce rayon »
Meal      { id; weekStart: 'AAAA-MM-JJ'; date: 'AAAA-MM-JJ' | null /* null = À caser */;
            slot: 'midi' | 'gouter' | 'soir' | null; order; recipeId?; title; servings?; note? }
```

- `kind` d'un rayon par défaut (`fruits-legumes`, `frais`, `epicerie-salee`…) : relie le rayon à un petit dictionnaire de produits courants (« lait » va dans `frais`). Le rangement automatique marche donc dès le premier article, dans n'importe quel magasin.
- Rayons créés pour un nouveau magasin : Fruits et légumes, Boulangerie, Boucherie et poissonnerie, Frais, Épicerie salée, Épicerie sucrée, Boissons, Surgelés, Hygiène et maison, Divers. Les articles non reconnus vont dans « À classer ».

---

## 5. Écrans et comportements

### Navigation
- Trois onglets : **Liste**, **Recettes**, **Semaine**. En bas de l'écran sur le téléphone, sur le côté sur l'ordi.
- Les réglages s'ouvrent par l'icône engrenage de l'en-tête.

### 5.1 Liste de courses
- Une page **Listes** montre toutes les listes, une par magasin : le nom, le nombre d'articles restants et un aperçu de ces articles, plus « Nouvelle liste ». L'onglet rouvre la dernière liste ; la flèche en haut à gauche de chaque liste ramène aux Listes. Menu « ··· » d'une liste : cacher les cochés, vider les cochés, modifier le magasin et ses rayons.
- **Navigation** : la flèche en haut à gauche remonte toujours d'un niveau (une recette mène aux Recettes, une liste aux Listes), quel que soit le chemin pris pour arriver. Le bouton retour d'Android suit l'historique. Toucher l'onglet déjà ouvert ramène à sa page de départ.
- Un compteur « 7 / 12 » et une barre de progression très fine, qui avance à chaque article coché.
- Champ d'ajout fixé en bas de l'écran :
  - Il comprend « 2 kg pommes » : quantité, unité et nom.
  - Il propose les produits déjà saisis.
  - Après Entrée, le champ reste prêt pour l'article suivant.
  - L'article glisse à sa place dans le bon rayon.
- Les articles sont regroupés par rayon, dans l'ordre du magasin. Les rayons vides sont masqués.
- **Cocher** : la ligne se barre (voir § 6) et reste à sa place.
- **Déplacer** : poignée à droite. On peut glisser un article dans un autre rayon, et l'app retient alors ce rayon pour ce produit dans ce magasin.
  - Technique : une seule liste triable où les en-têtes de rayon sont des éléments fixes. Au lâcher, l'article prend le rayon de l'en-tête au-dessus de lui.
- **Modifier** : toucher le texte ouvre une fiche (nom, quantité, unité, rayon, note).
- **Supprimer** : glisser la ligne vers la gauche. Un bouton « Annuler » s'affiche quelques secondes.
- Le nom de la recette d'origine (par exemple « Lasagnes ») s'affiche en petit et en gris sous l'article. Pas de badge.
- « Vider les cochés » et « Cacher les cochés » sont dans le menu.

### 5.2 Recettes
**Liste des recettes**
- Recherche dans le titre et les ingrédients.
- Une recette = son titre, son temps total et son nombre de convives, avec sa photo si elle en a une. Sans photo, pas d'image de remplacement : le titre seul.
- Deux boutons : **Importer** (le principal) et **+ Nouvelle**.
- Quand il n'y a aucune recette : « Importer depuis Claude », « Créer une recette », « Voir un exemple ».

**Fiche recette**, présentée comme dans Claude :
- Photo, titre, phrase de description.
- Réglage du nombre de convives (− 4 personnes +, avec une animation du chiffre). Les quantités se recalculent avec des arrondis lisibles : ½, ¼, 335 g plutôt que 333,33 g. Les pluriels s'adaptent : « 1 oignon », « 2 oignons ».
- Temps de préparation, de cuisson et de repos.
- Ingrédients par groupe (« Pour la pâte », « Pour la sauce »).
- Étapes numérotées avec leur titre en gras. Chaque durée écrite dans le texte (« 10 min ») est soulignée en pointillé : la toucher lance un minuteur.
- Astuces.
- Si la recette est au programme de la semaine, une ligne discrète l'indique (« Prévu mercredi soir ») et mène à l'onglet Semaine.
- Boutons :
  - **Cuisiner** ouvre le mode cuisine.
  - **Ajouter à la semaine** ouvre une mini-grille jours × créneaux, avec aussi « À caser » et le nombre de convives.
  - **Ajouter aux courses** fait apparaître des cases devant les ingrédients. Tout est coché par défaut, et une case par groupe permet de prendre « juste la sauce ». En bas : « Ajouter 8 ingrédients à [magasin ▾] », puis les ingrédients **filent vers l'onglet Liste**.
  - Menu : Modifier, Dupliquer, Copier le texte, Supprimer.

**Éditeur**
- Un formulaire : titre, description, convives, temps, photo (appareil photo ou galerie), groupes d'ingrédients, étapes, astuces.
- Chaque ingrédient se saisit sur une ligne de texte (« 200 g farine ») et l'app la découpe toute seule.
- On réordonne les ingrédients et les étapes en les faisant glisser.
- Un onglet **Texte** permet d'éditer toute la recette au format d'import. C'est très rapide sur ordi.

**Import** (voir § 7)
- Une zone où coller le texte, plus un bouton « Coller ».
- L'aperçu de la recette lue s'affiche en direct.
- Deux boutons : « Enregistrer » et « Corriger avant d'enregistrer », qui ouvre l'éditeur prérempli.

**Minuteurs**
- Plusieurs minuteurs à la fois, affichés dans une barre discrète au-dessus des onglets. On peut les mettre en pause ou les annuler.
- À la fin : sonnerie, vibration et notification si tu l'as autorisée.
- Ils survivent à un rechargement de la page, parce que l'heure de fin est enregistrée.

**Mode cuisine**
- Plein écran, une étape à la fois en gros caractères. On passe à l'étape suivante en balayant l'écran ou avec les boutons.
- Une poignée ouvre la liste des ingrédients.
- L'écran reste allumé (Wake Lock).
- « Bon appétit » à la fin, avec la même célébration sobre que pour la liste.

### 5.3 Repas de la semaine
- En-tête : « Semaine du 7 au 13 déc. », flèches pour la semaine précédente ou suivante, bouton « Aujourd'hui ».
- Bouton **Courses de la semaine** : il réunit les ingrédients de toutes les recettes prévues, ajustés au nombre de convives de chaque repas. On coche ce qu'on veut, on choisit le magasin, et c'est ajouté.
- Zone **À caser** en haut, pour les repas prévus mais pas encore placés.
- Chaque jour (aujourd'hui mis en avant) a trois créneaux : midi, goûter et soir, écrits en texte, sans icône. Un créneau peut contenir plusieurs repas.
- Disposition : une colonne de jours sur le téléphone, une grille de 7 colonnes sur l'ordi.
- **Déplacer** un repas :
  - Appui long puis glisser vers un autre créneau ou vers « À caser ».
  - Ou toucher le repas puis « Déplacer vers… », avec une mini-grille : plus fiable sur un petit écran.
- **Toucher un repas** ouvre ses actions : Ouvrir la recette, Créer la recette (pour un repas libre), Déplacer, Convives, Ajouter les ingrédients aux courses, Supprimer.
- **« + » dans un créneau** ouvre le champ « Qu'est-ce qu'on mange ? » :
  - Les recettes correspondantes s'affichent pendant la saisie.
  - Sinon, « Ajouter "des pâtes" » crée un repas libre.
  - Ou « Créer la recette "des pâtes" » ouvre l'éditeur prérempli. Une fois la recette enregistrée, le repas lui est rattaché.

### 5.4 Réglages
- Compte : e-mail, déconnexion. La déconnexion vide l'appareil, après confirmation.
- Magasins et rayons.
- Sons et vibration.
- Bouton « Installer l'app ».
- La **consigne Claude**, avec un bouton Copier.
- Sauvegarde : exporter et importer un fichier JSON.
- Bouton « Resynchroniser tout ».

### 5.5 Compte
- Premier écran : « Créer un compte », « Se connecter », « Essayer sans compte (sur cet appareil seulement) ».

### 5.6 Installation et ouverture de l'app (Android)
- **Manifeste** :
  - Nom « Mijote », affichage plein écran (`standalone`), couleurs du thème, icônes normales et adaptatives (*maskable*).
  - Raccourcis sur l'icône : Liste, Importer une recette, Semaine.
  - `share_target` en GET (`title`, `text`, `url`) : Mijote apparaît dans le menu Partager d'Android. Au lancement, l'app lit ces paramètres et ouvre l'import prérempli.
  - `related_applications` (type `webapp`) : sert au bandeau « Ouvrir dans l'app » ci-dessous.
- **Proposition d'installation** dans Chrome (événement `beforeinstallprompt`) : une jolie carte « Installer Mijote ». Quand on la ferme, elle ne revient pas avant plusieurs jours.
- **Brave et autres navigateurs** : s'ils n'envoient pas cet événement, une carte explique « Menu ⋮ > Installer l'application » ou « Ajouter à l'écran d'accueil ».
- **Ouvrir dans l'app** : dans le navigateur, si `navigator.getInstalledRelatedApps()` détecte l'app installée, un bandeau propose de l'ouvrir. Il essaie un lien `intent://` et rappelle « Menu ⋮ > Ouvrir dans l'application ». Les liens vers Mijote touchés dans une autre app (WhatsApp, Gmail…) ouvrent directement l'app installée.
- **Mise à jour** : un petit message « Nouvelle version prête » avec un bouton. Pas de rechargement automatique en plein milieu des courses.

---

## 6. Design et animations

### Principes
> « La perfection est atteinte non quand il n'y a plus rien à ajouter, mais quand il n'y a plus rien à retirer. »

- **Épure** : chaque élément doit justifier sa présence. Dans le doute, on le retire.
- **Aucun emoji**, nulle part dans l'app. De vraies icônes vectorielles (Lucide, au trait fin), réservées aux **actions** : ajouter, déplacer, partager, supprimer… Les **informations** s'écrivent en texte (« Cuisson 30 min »), sans icône décorative.
- **Couleurs** : fond crème, texte brun encre, **un seul accent** (terracotta). Il est réservé au bouton principal, à la case cochée et à l'élément actif. Tout le reste est en nuances de gris chaud.
- **La hiérarchie vient de la typographie et de l'espace**, pas de la décoration : Fraunces pour les titres, DM Sans pour le texte, beaucoup d'air entre les blocs.
- **Encarts** : **jamais de barre colorée verticale sur la gauche**. Pas non plus d'ombres marquées ni de dégradés. On sépare les blocs par l'espace, par un fond à peine différent ou par un filet très fin.
- **Pas de badges ni de pastilles** là où un texte gris suffit.
- Tailwind sert d'outil. Les couleurs, espacements et rayons d'angle sont définis une seule fois comme jetons du thème, pour rester cohérents.

### Animations : le plaisir vient de la qualité du mouvement, pas d'effets ajoutés
- **Cocher un article** :
  - La case se remplit avec un léger ressort, puis une coche se dessine.
  - Un trait **traverse le texte de gauche à droite**, et le texte passe en gris.
  - Vibration de 10 ms.
  - Un « pop » sonore discret **dont la note monte à chaque article coché** (gamme pentatonique).
- **Dernier article coché** : une seule célébration, courte et sobre (quelques particules aux couleurs du thème), un accord final, « Courses terminées » et le bouton « Vider les cochés ».
- **Ajouter des ingrédients aux courses** : ils filent vers l'onglet Liste, dont le compteur augmente.
- **Ajouter un repas** : il glisse dans son créneau. Pendant le glisser-déposer, le créneau visé se teinte légèrement.
- **Changer le nombre de convives** : le chiffre défile, et les quantités changent en fondu.
- **Partout** : passage fluide entre les onglets, retour visuel au toucher, listes qui se réarrangent en douceur.
- Avec le réglage système « réduire les animations » (`prefers-reduced-motion`), les mouvements sont remplacés par de simples fondus.

---

## 7. Import depuis Claude

### Consigne à coller dans Claude
À mettre dans *Paramètres > Profil > Préférences personnelles*, ou dans les instructions d'un projet Claude « Cuisine ». Elle marche aussi dans ChatGPT et Gemini.

```
Quand tu me donnes une recette, présente-la toujours dans ce format, sans tableau :

# Nom de la recette
Une phrase de description.
Pour 4 personnes · Préparation : 15 min · Cuisson : 30 min · Repos : 10 min

## Ingrédients
### Pour la pâte          ← seulement si la recette a plusieurs parties
- 200 g de farine
- 2 œufs
- 1 c. à soupe d'huile d'olive

## Étapes
1. **Titre court de l'étape** : description, avec les durées écrites en chiffres (10 min).
2. ...

## Astuces
- ...
```

### Lecture du texte (le module central, testé avec Vitest)
- **Nettoyage** : retire le gras `**`, les puces (`-`, `*`, `•`, `–`), les numéros (`1.`, `1)`, « Étape 1 : ») et **tous les emojis** que Claude ajoute souvent aux titres et aux rubriques.
- **Titre** : le premier titre markdown, sinon la première ligne qui n'est pas une rubrique.
- **Infos de la recette** :
  - « pour X personnes / portions / parts », « préparation », « cuisson », « repos », y compris dans « Ingrédients (pour 4 personnes) ».
  - Ne pas confondre « Préparation : 20 min » (une durée) avec la rubrique « Préparation » (les étapes).
- **Rubriques reconnues**, en français et en anglais : ingrédients, étapes, préparation, instructions, méthode, astuces, conseils, variantes, notes.
- **Sous-groupes** : une ligne terminée par « : » sans quantité, ou un sous-titre, comme « Pour la sauce ».
- **Ingrédient** = quantité + unité + (de / d') + nom + (note).
  - Quantités : nombres décimaux à virgule, ½ ¼ ¾ ⅓ ⅔, 1/2, 1 1/2, « un, une, deux… », « demi ».
  - Pour une fourchette (« 2 à 3 »), on garde la première valeur.
  - Unités : g, kg, mg, ml, cl, dl, l, c. à s., c. à c., pincée, sachet, tranche, gousse, botte, brin, boîte, pot, verre, tasse, cup, tbsp, tsp…
  - Une unité en toutes lettres ne compte que si elle est suivie de « de » : « 2 noix de beurre » n'est pas « 100 g de noix ».
- **Étape** : une ligne numérotée commence une nouvelle étape. Un début en gras devient le titre de l'étape. Les lignes suivantes non numérotées complètent la même étape. Une durée entre parenthèses dans le titre devient la durée de l'étape.
- **Bonus** : accepter aussi le JSON (format schema.org `Recipe` des sites de cuisine, ou notre propre format).
- **Hors V1** : importer à partir d'un simple lien de site. L'app le signale et demande de coller le texte de la recette.

### Entrées possibles
- Coller le texte, ou le bouton « Coller » (lecture du presse-papiers).
- **Partager depuis l'app Claude sur Android**, grâce au `share_target`.
- Le raccourci « Importer une recette » sur l'icône de l'app.

---

## 8. Étapes de construction

Chaque phase se termine par une mise en ligne utilisable.

**Phase 0 : socle**
- [x] Projet Vite, React, TypeScript et Tailwind. Couleurs du thème en clair et en sombre, polices embarquées.
- [x] Coquille : trois onglets, navigation par ancre, transitions, fiche qui monte du bas de l'écran (*bottom sheet*), messages temporaires, petit module sons et vibration.
- [x] Dexie (tables et file d'envoi). Fonctions communes pour enregistrer et supprimer.
- [x] PWA : manifeste, icône de l'app (une marmite dessinée au trait, minimaliste, en SVG converti en PNG), service worker.
- [x] `git init`, dépôt public `mijote`, GitHub Action de build et de mise en ligne, activation de GitHub Pages.
- **Livrable : une app vide, installable, en ligne.**

**Phase 1 : liste de courses**
- [x] Magasins et rayons par défaut, gestion des magasins, rayons réordonnables.
- [x] Ajout rapide avec découpage du texte, rangement automatique (mémoire des produits, puis dictionnaire), propositions pendant la saisie.
- [x] Animation de la case cochée, son, vibration, barre de progression, célébration sobre à la fin.
- [x] Glisser-déposer, y compris d'un rayon à l'autre. Modifier, supprimer avec Annuler, vider les cochés.
- [x] Regroupement des doublons (unités compatibles : g et kg, ml, cl et l).

**Phase 2 : comptes et synchro**
- [x] Écrans de compte avec Supabase, et le mode sans compte. *(Vérifiés contre le vrai projet : connexion, temps réel, photos, hors ligne, passage d'un usage sans compte à un compte.)*
- [x] Moteur de synchro (envoi, récupération, temps réel), données par défaut créées après la première récupération, indicateur. *(Codé ; jamais essayé contre une vraie base.)*
- [x] Variables de build dans la GitHub Action.
- **Livrable : la liste de courses synchronisée entre l'ordi et le téléphone, à essayer en vrai au magasin.**

**Phase 3 : recettes**
- [x] Lecture du texte, avec ses tests (52 tests ; recettes en français, l'anglais est reconnu mais peu éprouvé), et l'écran d'import avec aperçu.
- [x] Partage depuis Android (`share_target`).
- [x] Fiche recette : convives et arrondis, pluriels, durées cliquables.
- [x] Éditeur (formulaire et onglet Texte), photo (compression et Storage), recherche.
- [x] Ajout aux courses (choix des ingrédients, choix du magasin, envol vers l'onglet Liste).
- [x] Minuteurs, mode cuisine.

**Phase 4 : semaine**
- [x] Grille semaine, navigation, zone À caser.
- [x] Ajout d'un repas (recette, repas libre, « Créer la recette »).
- [x] Glisser-déposer entre créneaux, actions d'un repas, Déplacer vers…
- [x] « Ajouter à la semaine » depuis une recette, « Courses de la semaine ».

**Phase 5 : installation et finitions**
- [x] Carte d'installation, explications pour Brave, bandeau « Ouvrir dans l'app », message de mise à jour.
- [x] Réglages : consigne Claude, sauvegarde JSON, sons.
- [x] Captures Playwright (mobile 390 × 844 et ordi 1 280 × 800, en clair et en sombre), y compris appui long et glisser au doigt.
- [ ] Audit Lighthouse PWA.
- [ ] Essai complet sur ton téléphone Android (liste ci-dessous).

### Essai complet sur le téléphone
1. Ouvrir l'adresse dans Chrome : la proposition d'installation apparaît. Installer.
2. Rouvrir l'adresse dans Chrome : le bandeau « Ouvrir dans l'app » apparaît.
3. Dans l'app Claude, partager une recette, choisir Mijote : l'import s'ouvre prérempli.
4. Mode avion : cocher et ajouter des articles. Réseau revenu : les changements apparaissent sur l'ordi.
5. Ajouter un article sur l'ordi : il apparaît en direct sur le téléphone.
6. Mettre un repas mercredi soir, le déplacer à jeudi midi, puis lancer « Courses de la semaine ».
7. Mode cuisine : l'écran reste allumé, un minuteur sonne.

---

## 9. Limites connues et points à vérifier

- **Projet Supabase gratuit mis en pause** après 7 jours sans aucune utilisation. Il se réactive en un clic depuis le tableau de bord, et l'app continue de marcher en local en attendant. Avec un usage normal, ça n'arrive pas.
- **« Ouvrir dans l'app » depuis Chrome** : la détection est fiable. En revanche, le bouton (lien `intent://`) peut faire choisir entre Chrome et Mijote, et c'est à tester sur ton téléphone. Le menu de Chrome « Ouvrir dans l'application » marche dans tous les cas.
- **Brave** : l'installation passe par son menu. Selon la version, l'app installée peut être un simple raccourci, sans partage depuis les autres apps : à vérifier.
- **Minuteurs app fermée** : Android peut retarder la sonnerie quand l'app est en arrière-plan. Au retour dans l'app, l'état est toujours juste. En mode cuisine l'écran reste allumé, donc pas de souci.
- **Dépôt public** : le code se lit librement. L'URL et la clé publishable de Supabase y figurent, ce qui est normal : les règles d'accès (RLS) protègent les données.

---

## 10. V2 : piloter Mijote depuis Claude (MCP)

- Un **serveur MCP distant** hébergé dans une *Edge Function* Supabase. Il agit sur la même table `records`, avec les mêmes règles d'accès.
- Il s'ajoute dans Claude comme **connecteur personnalisé**, avec connexion par OAuth à ton compte Mijote.
- Outils prévus : `ajouter_recette`, `chercher_recettes`, `ajouter_a_la_liste`, `voir_liste`, `planifier_repas`, `voir_semaine`, `deplacer_repas`.
- Grâce à la synchro temps réel, ce que Claude ajoute apparaît aussitôt dans l'app.
- Rien à préparer en V1, sauf garder la logique (lecture des recettes, regroupement des doublons, rangement par rayon) dans des modules indépendants de l'interface, pour pouvoir la réutiliser côté serveur.
