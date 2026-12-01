#!/bin/sh
# Télécharge le modèle et les corpus dans public/models (licence NPL-1.2 : usage non commercial)
set -e
cd "$(dirname "$0")/../public/models"
curl -L -O https://github.com/yazinsai/tilawa/releases/download/zipformer-a0w-ep1-a0.5/zipformer_a0w_ep1_a05.int8.onnx
curl -L -O https://github.com/yazinsai/tilawa/releases/download/v0.3.0/zipformer_quran.json
curl -L -O https://github.com/yazinsai/tilawa/releases/download/v0.2.0/quran.json
