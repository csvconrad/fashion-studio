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
| `DATA_DIR` | Dossier de la base et des fichiers (`./data` par défaut) | Non |
| `PACKS_DIR` | Dossier des paquets de vêtements (`./garment-packs` par défaut) ; à définir si le serveur n'est pas lancé depuis la racine du dépôt | Non |

| `ANTHROPIC_API_KEY` | Clé de l'API Claude (console.anthropic.com) ; active l'assistante et les estimations | Non |

Sans `ANTHROPIC_API_KEY`, l'application fonctionne entièrement ; seuls l'assistante et le bouton d'estimation sont désactivés. Les appels sont facturés à l'usage sur votre compte Anthropic.

### Requêtes sortantes

Le serveur ne contacte l'extérieur que dans deux cas : l'API Claude, si l'assistante est activée, et la page d'un lien ajouté à un tableau d'idées, pour en lire le titre et l'image d'aperçu. Dans ce second cas il n'envoie rien d'autre que la requête, ne suit que des adresses publiques (jamais `localhost` ni le réseau local) et limite la taille de ce qu'il télécharge.

### Ce que l'assistante envoie

À chaque question, le serveur envoie à l'API Claude une description en texte du modèle ouvert : nom, code, type de vêtement, tailles, description, exigences de qualité, nomenclature (matières, compositions, consommations), tableau de mesures, coloris et résultat des vérifications, ainsi que le nom de la marque. Il n'envoie ni les croquis, ni les images, ni les prix, ni les fournisseurs, ni les coordonnées.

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
