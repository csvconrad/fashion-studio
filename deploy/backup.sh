#!/usr/bin/env bash
# Nightly backup of Atelier de Mode: a consistent copy of the database and the uploaded files,
# kept 14 days in ~/backups/atelier-de-mode. Cron line (user conrad):
#   30 3 * * * /home/conrad/atelier-de-mode/deploy/backup.sh >> /home/conrad/atelier-de-mode-backup.log 2>&1
set -euo pipefail
DATA="$(cd "$(dirname "$0")/.." && pwd)/data"
DEST=~/backups/atelier-de-mode
STAMP=$(date +%Y%m%d-%H%M%S)
mkdir -p "$DEST"
sqlite3 "$DATA/atelier.db" ".backup '$DEST/atelier-$STAMP.db'"
tar -czf "$DEST/files-$STAMP.tar.gz" -C "$DATA" files
find "$DEST" -type f -mtime +14 -delete
echo "$(date -Is) sauvegarde $STAMP : $(du -sh "$DEST" | cut -f1) au total"
