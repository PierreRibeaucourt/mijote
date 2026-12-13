# Serveur Mijote (o2switch)

L'app garde tout sur l'appareil. Le serveur relaie les changements entre appareils et en garde une copie :
comptes, données, photos des recettes, appels à Gemini (lecture des photos, calories).

- PHP 8.3 et MariaDB, sans rien qui tourne en permanence.
- L'app reste servie par GitHub Pages, à son adresse de toujours : les téléphones gardent l'app installée et leurs données.
- Le serveur : https://mijote.ribeaucourt.fr/api. Seule l'adresse de l'app peut l'appeler (`origins` dans `config.php`).
- Rien n'est indexé (`X-Robots-Tag`, `robots.txt`). Nouveaux comptes sur invitation seulement.

## Sur le serveur

| Chemin | Contenu |
|---|---|
| `~/mijote.ribeaucourt.fr/` | `api/index.php`, `.htaccess`, `robots.txt` |
| `~/mijote-server/src/` | le code de l'API |
| `~/mijote-server/config.php` | base de données, clé Gemini, ancien serveur ; `chmod 600`, jamais dans le dépôt |
| `~/mijote-server/data/photos/` | les photos, un dossier par compte |
| `~/mijote-sauvegardes/` | une archive par nuit (base et photos), gardée 30 jours |

## Commandes (en SSH, dans `~/mijote-server`)

```sh
php bin/code.php invitation            # code pour créer un compte (7 jours, une fois)
php bin/code.php mot-de-passe EMAIL    # code pour choisir un nouveau mot de passe (24 h)
php bin/code.php comptes               # comptes, nombre d'objets, appareils connectés
php bin/code.php supprimer EMAIL       # supprime un compte et ses données (compte d'essai)
bash bin/sauvegarder.sh                # sauvegarde tout de suite
```

Les codes se saisissent dans l'app, onglet « Créer un compte » ou lien « Mot de passe oublié ? ».

## Mettre à jour

- Le serveur : `bash scripts/deploy-o2switch.sh`. Il envoie le code par SSH (`jdr-o2switch`) et complète les tables, sans toucher à `config.php` ni aux photos.
- L'app : un envoi sur `main` la publie sur GitHub Pages. Les téléphones prennent la nouvelle version seuls, à l'ouverture de l'app ou quand elle passe en arrière-plan, jamais pendant une saisie ou en cuisine.

## Images des recettes

« Créer une image », dans la fiche d'une recette, la fait dessiner gratuitement :
1. le serveur (`POST /api/image`) demande à Gemini de décrire le plat fini, en anglais, d'après le titre, les ingrédients et les étapes. Le texte reste dans le quota gratuit de Gemini ;
2. le Worker Cloudflare `mijote-images` (`server/images/`) le dessine avec Workers AI (FLUX.1 schnell). C'est dans le quota gratuit du compte Cloudflare : 10 000 « neurones » par jour, environ 200 images ;
3. l'app reçoit l'image et la range comme une photo.

La couverture d'un carnet passe par le même chemin, avec `kind: "carnet"`, le nom du carnet et les titres de ses recettes : Gemini décrit quelques-uns de ces plats posés ensemble, vus de dessus.

Seul le serveur appelle le Worker, avec un secret partagé : `SECRET` côté Worker (`npx wrangler secret put SECRET`), `images.secret` dans `config.php`. Mettre à jour le Worker : `npx wrangler deploy` dans `server/images/`.

## Synchro

- Chaque écriture d'un compte reçoit le numéro suivant (`users.seq`). Le compte est verrouillé pendant l'envoi.
- Un appareil retient le dernier numéro reçu et demande la suite (`GET /api/pull?since=N`).
- Toutes les 4 s, tant que l'app est à l'écran, il relève le dernier numéro du serveur (`GET /api/head`). S'il a bougé, la synchro part.

## Passage depuis Supabase

Personne n'a rien à faire sur les téléphones. À la première ouverture de la nouvelle version, chaque appareil encore connecté à Supabase :
1. relit son compte Supabase, en lecture seule, et le fusionne avec ce qu'il a (la version la plus récente de chaque objet gagne, suppressions comprises) ;
2. télécharge les photos qui lui manquent ;
3. présente sa session Supabase au serveur (`POST /api/auth/legacy`). Supabase confirme le compte, le serveur ouvre une session sur un compte de **même identifiant**, créé au premier passage, sans mot de passe ;
4. envoie tout en mode fusion : le serveur garde, objet par objet, la version la plus récente (`updatedAt`). Un appareil en retard ne recouvre donc rien et ne fait rien revivre.

Pendant ce temps, l'app s'ouvre normalement sur les données de l'appareil. Sans réseau, le passage attend ; en cas d'échec, il réessaie.

- Rien n'est jamais écrit ni effacé chez Supabase. La session Supabase reste sur l'appareil : si la session du serveur se perd, l'appareil en rouvre une de la même façon.
- Un nouvel appareil se connecte avec l'e-mail et le mot de passe de toujours : le serveur ne les connaît pas, l'app les vérifie auprès de Supabase, et le mot de passe devient celui du compte.
- Seuls les comptes Supabase existant à l'installation passent (`legacy.created_before`).

### La marche à suivre

0. **Avant**, idéalement quelques jours plus tôt : mettre en ligne la branche `maj-auto` (fusion dans `main`). Elle fait prendre les mises à jour sans rien demander. La version actuelle affiche « Nouvelle version prête » et attend qu'on touche « Mettre à jour » : cette fois-là encore, il faut toucher le bouton, ou fermer et rouvrir l'app.
1. **Filet de sécurité.**
   - Sur chaque téléphone, Réglages doit afficher « À jour ».
   - Sur le téléphone qui a le plus de données : Réglages › Exporter (copie de secours, sans les photos).
2. **Installation**, une fois :
   `scp server/bin/install.sh jdr-o2switch:mijote-install.sh`, puis
   `ssh jdr-o2switch "SUPABASE_URL=… SUPABASE_KEY=… bash mijote-install.sh"` (adresse et clé publique du projet Supabase, celles de `.env.local`).
   Le script crée le sous-domaine, la base et `config.php`. Le certificat HTTPS ne vient pas seul (pas d'AutoSSL sur ce compte) : cPanel › Sécurité › Let's Encrypt™ SSL, ligne du sous-domaine, « + Issue ».
3. **Clé Gemini** : dans cPanel › Gestionnaire de fichiers, ouvrir `mijote-server/config.php` et coller la clé entre les guillemets de `gemini_key`.
4. **Serveur en ligne** : `bash scripts/deploy-o2switch.sh`. Vérifier que https://mijote.ribeaucourt.fr/api/head répond `{"error":"auth"}` en HTTPS.
5. **App en ligne** : fusionner `o2switch` dans `main`. Les téléphones basculent à leur prochaine ouverture.
6. **Contrôle** : `php bin/code.php comptes` montre chaque compte et son nombre d'objets ; vérifier à l'œil les recettes, carnets, listes et photos sur chaque téléphone.
7. **Sauvegarde de nuit** (crontab) : `17 3 * * * /bin/bash $HOME/mijote-server/bin/sauvegarder.sh --silencieux`
8. **Retour arrière** si besoin : republier l'ancienne version sur `main`. Les téléphones ont gardé leur session Supabase et leurs données ; ce qui a été modifié entre-temps est resté sur le téléphone et sur le nouveau serveur.

Le projet Supabase n'est supprimé que sur décision explicite.

## Essayer en local

Une copie du serveur tourne sous Docker : `php:8.3-apache`, avec `pdo_mysql`, `rewrite` et `headers`, et `mariadb:11.4`.
- Monter `server/` en `/var/www/mijote-server` et `server/public/` en `/var/www/html`.
- Écrire un `server/config.php` local (ignoré par git), avec l'adresse de l'app locale dans `origins`.
- Construire l'app avec `VITE_API_URL=http://localhost:8090/api npx vite build`.
