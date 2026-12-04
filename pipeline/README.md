# Pipeline RAG Offline — Boussole Présidentielle 2027

Ce pipeline Python prépare en local les positions sourcées des candidats à partir de documents bruts (programmes officiels, scrutins publics, interviews retranscrites), avec **validation humaine obligatoire** avant toute publication dans `web/src/data/election-2027.json`.

## Principe de fonctionnement

1. **Ingest (`ingest.py`)** : découpe les sources `.md` / `.txt` en extraits (*chunks*) horodatés et tracés.
2. **Extract (`extract.py`)** : génère un brouillon de revue (`review_draft.json`, champ `approved: false`) en séparant strictement **Promesse** (*program*) et **Pratique** (*vote* / *interview* / *bill*).
   - `--mock` : exécution déterministe 100 % locale sans clé API (pour tests et CI).
   - `--live` : appel au SDK officiel `google-genai` (`gemini-3.8-flash`) en sortie JSON structurée.
3. **Revue humaine** : un éditeur vérifie les citations et bascule `"approved": true`.
4. **Export (`export.py`)** & **Validate (`validate.py`)** : compile les fiches approuvées et vérifie la conformité au schéma TypeScript du frontend.

## Commandes

```bash
cd /Users/jeremy/Documents/Antigravity/Elections/pipeline

# Lancer les tests unitaires (aucune dépendance tierce requise)
python3 -m unittest discover -s tests -v

# Valider le dataset JSON du frontend
python3 -m boussole_pipeline.validate ../web/src/data/election-2027.json

# Extraire un brouillon de revue en mode mock
python3 -m boussole_pipeline.extract \
  --input samples/sample_source.md \
  --dilemma d1 \
  --candidate-id exemple-2027 \
  --mock \
  --out /tmp/review_draft.json
```

Pour activer le mode `--live` :

```bash
pip install -r requirements.txt
export GEMINI_API_KEY="votre-cle-api"
python3 -m boussole_pipeline.extract --input samples/sample_source.md --dilemma d1 --candidate-id exemple-2027 --live --out /tmp/review_draft.json
```
