#!/usr/bin/env bash
# Envoie Mijote sur o2switch : l'app dans ~/mijote.ribeaucourt.fr, le serveur PHP dans ~/mijote-server.
# Ne touche jamais aux réglages (~/mijote-server/config.php) ni aux photos (~/mijote-server/data).
# Usage : bash scripts/deploy-o2switch.sh   (accès SSH « jdr-o2switch », ou MIJOTE_SSH=autre-hote)
set -euo pipefail
HOST=${MIJOTE_SSH:-jdr-o2switch}
cd "$(dirname "$0")/.."

npm test
npm run build -- --mode o2switch

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
tar -czf "$tmp/mijote-app.tgz" -C dist .
tar -czf "$tmp/mijote-public.tgz" -C server/public .
tar -czf "$tmp/mijote-server.tgz" -C server src bin schema.sql config.example.php
scp -q "$tmp"/mijote-*.tgz "$HOST":

ssh "$HOST" 'bash -s' <<'REMOTE'
set -euo pipefail
cd ~
test -f mijote-server/config.php || { echo "Pas de ~/mijote-server/config.php : lancer d'abord l'installation."; exit 1; }
tar -xzf mijote-server.tgz -C mijote-server
chmod 600 mijote-server/config.php
php mijote-server/bin/schema.php

# L'app : préparée à côté, puis échangée d'un coup. Les anciens fichiers de assets/ restent servis,
# pour un appareil qui n'a pas encore pris la mise à jour.
rm -rf mijote-site-new && mkdir mijote-site-new
tar -xzf mijote-app.tgz -C mijote-site-new
tar -xzf mijote-public.tgz -C mijote-site-new
if [ -d mijote.ribeaucourt.fr/assets ]; then cp -n mijote.ribeaucourt.fr/assets/* mijote-site-new/assets/ 2>/dev/null || true; fi
rm -rf mijote-site-old
if [ -d mijote.ribeaucourt.fr ]; then mv mijote.ribeaucourt.fr mijote-site-old; fi
mv mijote-site-new mijote.ribeaucourt.fr
rm -rf mijote-site-old mijote-app.tgz mijote-public.tgz mijote-server.tgz
echo "Déployé."
REMOTE
