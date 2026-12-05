# Mise en ligne

L'application tourne sur votre propre serveur : un processus Node, une base SQLite, un dossier de fichiers. Pas de Docker.

## Prérequis

- Node 22 ou plus récent.
- Un proxy inverse avec HTTPS (Caddy ou nginx) devant le serveur, pour l'accès depuis le téléphone.

## Installation

```bash
git clone <dépôt> atelier-de-mode && cd atelier-de-mode
npm ci
npm run build
cp .env.example .env    # puis remplir
npm start
```

## Configuration (`.env`)

| Variable | Rôle | Requis |
|---|---|---|
| `APP_PASSWORD` | Mot de passe de connexion | Oui |
| `SESSION_SECRET` | Chaîne aléatoire longue, signe la session | Oui |
| `PORT` | Port d'écoute (3000 par défaut) | Non |
| `HOST` | Adresse d'écoute ; `127.0.0.1` derrière un proxy inverse. Sans elle, le serveur écoute sur toutes les interfaces | Non |
| `DATA_DIR` | Dossier de la base et des fichiers (`./data` par défaut) | Non |
| `PACKS_DIR` | Dossier des paquets de vêtements (`./garment-packs` par défaut) ; à définir si le serveur n'est pas lancé depuis la racine du dépôt | Non |

| `OPENAI_API_KEY` | Clé de l'API OpenAI (platform.openai.com) ; active l'assistante, les estimations et la génération d'images | Non |
| `OPENAI_MODEL` | Modèle de texte (`gpt-6.2-sol` par défaut) | Non |
| `OPENAI_IMAGE_MODEL` | Modèle d'images (`gpt-image-2.6-sunburst` par défaut) | Non |

Sans `OPENAI_API_KEY`, l'application fonctionne entièrement ; seuls l'assistante, les boutons d'estimation et de proposition, et la génération d'images sont absents. Les appels sont facturés à l'usage sur votre compte OpenAI : quelques cents par image en qualité moyenne (tarifs sur developers.openai.com/api/docs/pricing). Fixez un plafond de dépense mensuel dans la console OpenAI.

### Requêtes sortantes

Le serveur ne contacte l'extérieur que dans deux cas : l'API OpenAI, si une clé est configurée, et la page d'un lien ajouté à un tableau d'idées, pour en lire le titre et l'image d'aperçu. Dans ce second cas il n'envoie rien d'autre que la requête, ne suit que des adresses publiques (jamais `localhost` ni le réseau local) et limite la taille de ce qu'il télécharge.

### Ce qui est envoyé à OpenAI

À chaque question, le serveur envoie à l'API OpenAI une description en texte du modèle ouvert : nom, code, type de vêtement, tailles, description, exigences de qualité, nomenclature (matières, compositions, consommations), tableau de mesures, coloris et résultat des vérifications, ainsi que le nom de la marque. Il n'envoie ni les croquis, ni les images, ni les prix, ni les fournisseurs, ni les coordonnées.

Un rendu réaliste, demandé depuis l'étape Coloris, envoie l'image du croquis coloré de la vue choisie (avec ses placements), le type de vêtement, la description du modèle, le nom, la composition et le grammage des tissus de la nomenclature, et les précisions saisies. Un motif généré n'envoie que la description saisie. Dans les deux cas, ni prix, ni fournisseurs, ni coordonnées.

## Lancement permanent (systemd)

```ini
# /etc/systemd/system/atelier-de-mode.service
[Unit]
Description=Atelier de Mode
After=network.target

[Service]
WorkingDirectory=/srv/atelier-de-mode
EnvironmentFile=/srv/atelier-de-mode/.env
ExecStart=/usr/bin/node dist-server/index.js
Restart=on-failure
User=atelier

[Install]
WantedBy=multi-user.target
```

Avec pm2 : `pm2 start dist-server/index.js --name atelier-de-mode`.

## Proxy inverse (exemple Caddy)

```
atelier.exemple.com {
    reverse_proxy localhost:3000
}
```

## Sauvegarde

Tout l'état est dans `DATA_DIR` : `atelier.db` et `files/`. Sauvegarder ce dossier suffit. Pour une copie cohérente pendant que le serveur tourne : `sqlite3 data/atelier.db ".backup sauvegarde.db"`.

## Mise à jour

```bash
git pull && npm ci && npm run build && sudo systemctl restart atelier-de-mode
```

## Ancienne application

L'éditeur pour enfants est toujours déployé par Vercel depuis la branche `master` (fashion-studio-peach.vercel.app). Il le reste tant que `refonte` n'est pas fusionnée dans `master`.

## Installation sur le serveur de la famille (fashion.conradgoulet.com)

Le serveur héberge d'autres applications derrière nginx, lancées par PM2 sous l'utilisateur `conrad`. L'application suit les mêmes conventions ; ses fichiers sont dans `deploy/`.

| Élément | Valeur |
|---|---|
| Dossier | `~/atelier-de-mode` (branche `refonte`) |
| Processus PM2 | `atelier-de-mode`, sur `127.0.0.1:3011` (`deploy/ecosystem.config.cjs`) |
| nginx | un seul fichier, `/etc/nginx/conf.d/fashion.conf` (`deploy/fashion.conf`) |
| Certificat | Let's Encrypt par acme.sh sous l'utilisateur `debian`, dans `/etc/letsencrypt/fashion.conradgoulet.com_ecc/` |
| Données | `~/atelier-de-mode/data` ; sauvegarde nocturne par `deploy/backup.sh` dans `~/backups/atelier-de-mode` |

Avant de commencer, le sous-domaine doit pointer vers le serveur : enregistrement A `fashion` → adresse du serveur, en « DNS seulement » (nuage gris) chez Cloudflare, comme les autres sous-domaines.

```bash
# 1. L'application (sans sudo)
git clone -b refonte https://github.com/csvconrad/fashion-studio.git ~/atelier-de-mode && cd ~/atelier-de-mode
npm ci && npm run build
cp .env.example .env && chmod 600 .env    # puis remplir APP_PASSWORD, SESSION_SECRET, OPENAI_API_KEY
pm2 start deploy/ecosystem.config.cjs && pm2 save
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3011/    # 200 attendu

# 2. nginx et certificat (sudo), une sous-commande à la fois
bash deploy/nginx.sh avant
bash deploy/nginx.sh http
bash deploy/nginx.sh certificat
bash deploy/nginx.sh https

# 3. Sauvegarde nocturne : ajouter à `crontab -e`
# 30 3 * * * /home/conrad/atelier-de-mode/deploy/backup.sh >> /home/conrad/atelier-de-mode-backup.log 2>&1
```

Mise à jour : `cd ~/atelier-de-mode && git pull && npm ci && npm run build && pm2 restart deploy/ecosystem.config.cjs --update-env`.
