#!/bin/sh
# Télécharge les corpus de l'interface dans public/models.
# Le modèle v2 (Lite 25 Mo / Full 68 Mo) n'est pas versionné : @tilawa/core le
# télécharge depuis https://tilawa.dev/v2/ puis le garde en cache sur l'appareil.
set -e
cd "$(dirname "$0")/../public/models"
curl -L -O https://github.com/yazinsai/tilawa/releases/download/v0.3.0/zipformer_quran.json
curl -L -O https://github.com/yazinsai/tilawa/releases/download/v0.2.0/quran.json
