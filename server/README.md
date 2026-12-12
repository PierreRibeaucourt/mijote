# Serveur Mijote (o2switch)

L'app garde tout sur l'appareil. Le serveur relaie les changements entre appareils et en garde une copie :
comptes, données, photos des recettes, appels à Gemini (lecture des photos, calories).

- PHP 8.3 et MariaDB, sans rien qui tourne en permanence.
- Adresse : https://mijote.ribeaucourt.fr, l'app à la racine et l'API dans `/api`.
- Rien n'est indexé (`X-Robots-Tag`, `robots.txt`). Comptes sur invitation seulement.

## Sur le serveur

| Chemin | Contenu |
|---|---|
| `~/mijote.ribeaucourt.fr/` | l'app (fichiers de `vite build`), `api/index.php`, `.htaccess` |
| `~/mijote-server/src/` | le code de l'API |
| `~/mijote-server/config.php` | base de données et clé Gemini, `chmod 600`, jamais dans le dépôt |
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

```sh
bash scripts/deploy-o2switch.sh
```

Le script fait trois choses :
- il lance les tests et construit l'app (`--mode o2switch`) ;
- il envoie l'app et le serveur par SSH (`jdr-o2switch`) et complète les tables ;
- il échange l'app d'un coup.

Il ne touche ni à `config.php` ni aux photos.

## Synchro

- Chaque écriture d'un compte reçoit le numéro suivant (`users.seq`). Le compte est verrouillé pendant l'envoi.
- Un appareil retient le dernier numéro reçu et demande la suite (`GET /api/pull?since=N`).
- Toutes les 4 s, tant que l'app est à l'écran, il relève le dernier numéro du serveur (`GET /api/head`). S'il a bougé, la synchro part.

## Déménagement depuis Supabase : la marche à suivre

Règle : **rien n'est jamais effacé chez Supabase**. La récupération ne fait que lire l'ancien compte. Elle peut être relancée sans risque : elle ne prend que ce qui est plus récent que ce qui est déjà là.

0. **Filet de sécurité.**
   - Sur chaque téléphone, ouvrir l'ancienne app : Réglages doit afficher « À jour ».
   - Sur le téléphone qui a le plus de données : Réglages › Exporter (copie de secours, sans les photos).
1. **Installation**, une fois.
   - `scp server/bin/install.sh jdr-o2switch:mijote-install.sh`, puis `ssh jdr-o2switch bash mijote-install.sh`.
   - Le script crée le sous-domaine, la base, `config.php` et demande le certificat HTTPS.
2. **Clé Gemini.**
   - Dans cPanel › Gestionnaire de fichiers, ouvrir `mijote-server/config.php`.
   - Coller la clé entre les guillemets de `gemini_key`.
3. **Mise en ligne.**
   - `bash scripts/deploy-o2switch.sh`.
   - Vérifier https://mijote.ribeaucourt.fr, puis faire un essai avec un compte de test, supprimé ensuite.
4. **Comptes.**
   - Un code d'invitation par compte Supabase existant.
   - Sur le téléphone : ouvrir https://mijote.ribeaucourt.fr, créer le compte, puis Réglages › Récupérer l'ancienne version.
5. **Contrôle.**
   - Le nombre d'éléments annoncé par la récupération doit correspondre à `php bin/code.php comptes`.
   - Vérifier aussi à l'œil les recettes, les carnets, les listes et les photos.
6. **Installer la nouvelle app** sur chaque téléphone (« Ajouter à l'écran d'accueil »).
7. **Ancienne adresse.**
   - Fusionner la branche `ancienne-adresse` dans `main` : GitHub Pages n'affiche plus que « Mijote a déménagé ».
   - Sa synchro Supabase continue dessous : ce qu'un téléphone n'avait pas encore envoyé part quand même. L'écran dit « Tout est envoyé » quand c'est fait.
   - Relancer « Récupérer l'ancienne version » si quelque chose a été modifié dans l'ancienne app entre-temps.
8. **Sauvegarde de nuit** (crontab) : `17 3 * * * /bin/bash $HOME/mijote-server/bin/sauvegarder.sh --silencieux`
9. **Plus tard**, quand tout est confirmé.
   - Fusionner `o2switch` dans `main`, en retirant d'abord le déploiement GitHub Pages du workflow : l'écran de l'ancienne adresse reste en ligne tel quel.
   - Le projet Supabase n'est supprimé que sur décision explicite.

## Essayer en local

Une copie du serveur tourne sous Docker : `php:8.3-apache`, avec `pdo_mysql`, `rewrite` et `headers`, et `mariadb:11.4`.
- Monter `server/` en `/var/www/mijote-server` et un dossier contenant `dist/` et `server/public/` en `/var/www/html`.
- Écrire un `server/config.php` local (ignoré par git).
- Construire l'app avec `npx vite build --mode o2switch`.
