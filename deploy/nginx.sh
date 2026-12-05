#!/usr/bin/env bash
# The nginx and certificate steps of DEPLOYMENT.md, as short subcommands. Run by Conrad (sudo),
# from the server, in this order:
#   bash ~/atelier-de-mode/deploy/nginx.sh avant        # backup of conf.d, fingerprints, nginx -t
#   bash ~/atelier-de-mode/deploy/nginx.sh http         # the HTTP vhost alone, the challenge reachable
#   bash ~/atelier-de-mode/deploy/nginx.sh certificat   # issue and install (Let's Encrypt)
#   bash ~/atelier-de-mode/deploy/nginx.sh https        # the real vhost; nothing else has moved
# Every nginx change: install → nginx -t → reload; a failed nginx -t removes or restores the file
# itself, without reloading. One file touched: /etc/nginx/conf.d/fashion.conf.
# Same procedure as ~/le-phare/deploy/nginx.sh.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
CONF=/etc/nginx/conf.d/fashion.conf
DOMAIN=fashion.conradgoulet.com
CERTS=/etc/letsencrypt/${DOMAIN}_ecc
ACME=/home/debian/.acme.sh/acme.sh

# acme.sh refuses to run under sudo, which it recognises by the SUDO_* variables. Without them it
# runs as if `debian` had started it, with its own HOME (-H) and installation.
acme() {
  sudo -u debian -H env -u SUDO_COMMAND -u SUDO_USER -u SUDO_UID -u SUDO_GID "$ACME" "$@"
}

fingerprints() {
  # sites-enabled/ is empty on the server, so sha256sum reports an error: only the content matters.
  { sudo sha256sum /etc/nginx/nginx.conf /etc/nginx/conf.d/*.conf /etc/nginx/sites-enabled/* 2>/dev/null || true; } \
    | grep -v '/fashion\.conf$' | sort
}

case "${1:-}" in
  avant)
    sudo -v || exit 1
    if test -e "$CONF"; then echo "ARRÊT : fashion.conf existe déjà"; exit 1; fi
    BACKUP=~/nginx-conf.d-backup-$(date +%Y%m%d-%H%M%S)
    sudo cp -a /etc/nginx/conf.d "$BACKUP" && echo "sauvegarde : $BACKUP"
    fingerprints > ~/fashion-nginx-avant.txt && wc -l ~/fashion-nginx-avant.txt
    sudo nginx -t
    ;;
  http)
    sudo -v || exit 1
    test -s ~/fashion-nginx-avant.txt || { echo "ARRÊT : roule d'abord « avant »"; exit 1; }
    sudo install -m 644 "$HERE/fashion-http.conf" "$CONF" || exit 1
    if sudo nginx -t; then
      sudo systemctl reload nginx && echo "✅ vhost HTTP en place"
    else
      sudo rm -f "$CONF" && echo "❌ nginx -t échoue : fashion.conf retiré, rien rechargé"
      exit 1
    fi
    sleep 2
    curl -s -o /dev/null -w 'défi ACME (404 attendu) : %{http_code}\n' "http://$DOMAIN/.well-known/acme-challenge/essai"
    curl -sI "http://$DOMAIN/chemin?x=1" | grep -iE '^(HTTP|location|server)'
    ;;
  certificat)
    sudo -v || exit 1
    cd /tmp || exit 1
    sudo -u debian -H mkdir -p "$CERTS"
    # Do not retry in a loop when issuing fails: Let's Encrypt limits attempts.
    acme --issue --server letsencrypt -d "$DOMAIN" -w /var/www/acme-challenge --keylength ec-256 || {
      echo "❌ émission refusée : colle le message à Claude, ne relance pas en boucle"
      exit 1
    }
    acme --install-cert --ecc -d "$DOMAIN" \
      --fullchain-file "$CERTS/fullchain.cer" \
      --key-file "$CERTS/$DOMAIN.key" \
      --reloadcmd "sudo systemctl reload nginx" || exit 1
    sudo openssl x509 -in "$CERTS/fullchain.cer" -noout -issuer -dates -ext subjectAltName
    sudo ls -l "$CERTS/"
    ;;
  https)
    sudo -v || exit 1
    sudo test -s "$CERTS/fullchain.cer" || { echo "ARRÊT : pas de certificat (roule « certificat »)"; exit 1; }
    sudo cp -a "$CONF" ~/fashion.conf.etape-http || exit 1
    sudo install -m 644 "$HERE/fashion.conf" "$CONF" || exit 1
    if sudo nginx -t; then
      sudo systemctl reload nginx && echo "✅ vhost HTTPS en place"
    else
      sudo install -m 644 "$HERE/fashion-http.conf" "$CONF" && sudo nginx -t && echo "❌ nginx -t échouait : vhost HTTP remis, rien rechargé"
      exit 1
    fi
    if fingerprints | diff ~/fashion-nginx-avant.txt -; then echo "✅ aucun autre fichier nginx n'a bougé"; else echo "⚠️ un autre fichier nginx a bougé : colle cette sortie à Claude"; fi
    curl -s -o /dev/null -w "https://$DOMAIN : %{http_code}\n" "https://$DOMAIN/"
    ;;
  *)
    sed -n '4,7p' "$0"
    exit 1
    ;;
esac
