#!/usr/bin/env bash
# Première installation sur o2switch, à lancer une fois en SSH :
#   SUPABASE_URL=https://xxx.supabase.co SUPABASE_KEY=clé-publique bash ~/mijote-install.sh
# (l'adresse et la clé publique de l'ancien projet, celles que l'app embarque déjà : rien de secret)
# Crée le sous-domaine, la base et son utilisateur, et ~/mijote-server/config.php.
# Le mot de passe de la base est tiré au hasard ici et n'est jamais affiché.
# Idempotent : ce qui existe déjà est laissé tel quel.
set -euo pipefail
: "${SUPABASE_URL:?SUPABASE_URL manquant}" "${SUPABASE_KEY:?SUPABASE_KEY manquant}"
ACCOUNT=$(whoami)
DOMAIN=ribeaucourt.fr
SUB=mijote
DB="${ACCOUNT}_mijote"
DIR="$HOME/mijote-server"

mkdir -p "$DIR/data/photos"
chmod 700 "$DIR/data" "$DIR/data/photos"

if uapi DomainInfo list_domains | grep -q "$SUB.$DOMAIN"; then
  echo "Sous-domaine $SUB.$DOMAIN : déjà là."
else
  uapi SubDomain addsubdomain domain="$SUB" rootdomain="$DOMAIN" dir="$SUB.$DOMAIN" | grep -q "status: 1" \
    && echo "Sous-domaine $SUB.$DOMAIN : créé." || { echo "Échec de la création du sous-domaine."; exit 1; }
fi

if [ -f "$DIR/config.php" ]; then
  echo "Réglages : déjà là ($DIR/config.php)."
else
  PASS=$(openssl rand -base64 33 | tr -d '/+=' | cut -c1-32)
  # Seuls les comptes Supabase existant à l'installation pourront passer sur ce serveur.
  NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  uapi Mysql create_database name="$DB" | grep -q "status: 1" || { echo "Échec : base $DB."; exit 1; }
  uapi Mysql create_user name="$DB" password="$PASS" | grep -q "status: 1" || { echo "Échec : utilisateur $DB."; exit 1; }
  uapi Mysql set_privileges_on_database user="$DB" database="$DB" privileges="ALL PRIVILEGES" | grep -q "status: 1" \
    || { echo "Échec : droits sur $DB."; exit 1; }
  umask 077
  cat > "$DIR/config.php" <<PHP
<?php
// Réglages du serveur Mijote : lisibles par ce seul compte (chmod 600), jamais dans le dépôt.
return [
    'db' => ['host' => 'localhost', 'name' => '$DB', 'user' => '$DB', 'pass' => '$PASS'],
    // Clé Gemini (https://aistudio.google.com/apikey) : la lecture des photos et les calories.
    'gemini_key' => '',
    'gemini_models' => ['gemini-flash-lite-latest', 'gemini-flash-latest'],
    'photos_dir' => __DIR__ . '/data/photos',
    // L'app est servie par GitHub Pages : seule cette adresse peut appeler l'API.
    'origins' => ['https://pierreribeaucourt.github.io'],
    // Ancien serveur : un appareil encore connecté à Supabase passe ici sans rien retaper.
    'legacy' => ['url' => '$SUPABASE_URL', 'key' => '$SUPABASE_KEY', 'created_before' => '$NOW'],
];
PHP
  chmod 600 "$DIR/config.php"
  echo "Base $DB et réglages : créés."
fi

# Certificat HTTPS : o2switch le pose seul (AutoSSL) ; on lui demande de passer tout de suite.
uapi SSL start_autossl_check >/dev/null 2>&1 && echo "Certificat HTTPS : demandé (quelques minutes)." || echo "Certificat HTTPS : à lancer dans cPanel › SSL/TLS Status."
