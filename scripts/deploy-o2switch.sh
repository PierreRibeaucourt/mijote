#!/usr/bin/env bash
# Envoie le serveur de Mijote sur o2switch : le code PHP dans ~/mijote-server, la porte d'entrée de
# l'API dans ~/mijote.ribeaucourt.fr. L'app, elle, part sur GitHub Pages à chaque envoi sur main.
# Ne touche jamais aux réglages (~/mijote-server/config.php) ni aux photos (~/mijote-server/data).
# Usage : bash scripts/deploy-o2switch.sh   (accès SSH « jdr-o2switch », ou MIJOTE_SSH=autre-hote)
set -euo pipefail
HOST=${MIJOTE_SSH:-jdr-o2switch}
cd "$(dirname "$0")/.."

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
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
mkdir -p mijote.ribeaucourt.fr
tar -xzf mijote-public.tgz -C mijote.ribeaucourt.fr
rm -f mijote-public.tgz mijote-server.tgz
echo "Serveur déployé."
REMOTE
