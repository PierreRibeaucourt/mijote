# Mijote

Recettes, liste de courses et repas de la semaine. Une app web installable (PWA), pensée pour Android et l'ordinateur.

**En ligne :** https://pierreribeaucourt.github.io/mijote/

- **Liste** : une liste par magasin, rangée par rayons dans l'ordre du parcours, cases à cocher animées, glisser-déposer.
- **Recettes** : import depuis Claude, ChatGPT ou Gemini (copier-coller ou partage Android), nombre de personnes ajustable, minuteurs dans les étapes, mode cuisine, ajout de tout ou partie des ingrédients aux courses.
- **Semaine** : midi, goûter et soir pour chaque jour, plus une zone « À caser » ; on déplace un repas en le glissant.

Tout fonctionne hors ligne. Avec un compte, les données se synchronisent entre appareils via Supabase.

## Importer depuis Claude

Colle cette consigne dans Claude, dans *Paramètres > Profil > Préférences personnelles*. Elle est aussi dans l'app, dans *Réglages*.

```
Quand tu me donnes une recette, présente-la toujours dans ce format, sans tableau :

# Nom de la recette
Une phrase de description.
Pour 4 personnes · Préparation : 15 min · Cuisson : 30 min · Repos : 10 min

## Ingrédients
### Pour la pâte (seulement si la recette a plusieurs parties)
- 200 g de farine
- 2 œufs
- 1 c. à soupe d'huile d'olive

## Étapes
1. **Titre court de l'étape** : description, avec les durées écrites en chiffres (10 min).
2. …

## Astuces
- …
```

Sans la consigne, l'import fonctionne quand même sur la plupart des recettes ; « Corriger avant » ouvre l'éditeur.

## Développement

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # tests de lecture des recettes et des quantités
npm run build      # vérification des types puis build dans dist/
```

Sans fichier `.env.local`, l'app tourne sans compte : les données restent dans le navigateur.

## Synchronisation (Supabase)

1. Créer un projet sur [supabase.com](https://supabase.com).
2. Dans *SQL Editor*, exécuter [supabase/schema.sql](supabase/schema.sql) : une table `records`, ses règles d'accès par utilisateur, le temps réel et le stockage des photos.
3. Dans *Authentication > URL Configuration* : Site URL `https://pierreribeaucourt.github.io/mijote/`, et en Redirect URL `http://localhost:5173/**`.
4. Récupérer le *Project URL* et la clé *publishable* (ou *anon*), puis :
   - en local, les mettre dans `.env.local` (voir [.env.example](.env.example)) ;
   - pour le site, les déclarer en variables du dépôt : `gh variable set VITE_SUPABASE_URL` et `gh variable set VITE_SUPABASE_ANON_KEY`.

Ces deux valeurs sont faites pour être publiques : la sécurité repose sur les règles d'accès de la base. Ne jamais utiliser la clé *secret* ni *service_role*.

## Mise en ligne

Chaque push sur `main` lance [.github/workflows/deploy.yml](.github/workflows/deploy.yml) : tests, build, publication sur GitHub Pages.
