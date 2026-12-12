#!/usr/bin/env bash
# Sauvegarde de Mijote : la base et les photos, une archive par nuit, gardée 30 jours.
# Crontab (o2switch) : 17 3 * * * /bin/bash $HOME/mijote-server/bin/sauvegarder.sh --silencieux
# Le crontab ne connaît que /usr/bin:/bin ; php et mariadb-dump sont aussi dans /usr/local/bin.
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin
DIR="$HOME/mijote-server"
OUT="$HOME/mijote-sauvegardes"
STAMP=$(date +%Y-%m-%d)
mkdir -p "$OUT"
chmod 700 "$OUT"

# Identifiants de la base lus dans config.php, passés par un fichier temporaire privé : jamais en argument visible.
CNF=$(mktemp)
trap 'rm -f "$CNF"' EXIT
chmod 600 "$CNF"
php -r '$c = (require $argv[1])["db"]; printf("[client]\nhost=%s\nuser=%s\npassword=\"%s\"\n", $c["host"], $c["user"], $c["pass"]);' "$DIR/config.php" > "$CNF"
DB=$(php -r 'echo (require $argv[1])["db"]["name"];' "$DIR/config.php")

TMP=$(mktemp -d)
trap 'rm -f "$CNF"; rm -rf "$TMP"' EXIT
mariadb-dump --defaults-extra-file="$CNF" --single-transaction --quick "$DB" > "$TMP/base.sql"
tar -czf "$OUT/mijote-$STAMP.tgz" -C "$TMP" base.sql -C "$DIR" data
chmod 600 "$OUT/mijote-$STAMP.tgz"
find "$OUT" -name 'mijote-*.tgz' -mtime +30 -delete

[ "${1:-}" = "--silencieux" ] || echo "Sauvegarde : $OUT/mijote-$STAMP.tgz ($(du -h "$OUT/mijote-$STAMP.tgz" | cut -f1))"
