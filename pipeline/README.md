# Pipeline RAG Offline & Open Data — Boussole Présidentielle 2027

Ce pipeline Python prépare et vérifie en local les positions sourcées des candidats à partir de documents bruts (programmes officiels, scrutins publics, interviews retranscrites) et de connecteurs open-data français, avec **validation humaine obligatoire** avant toute compilation dans `web/src/data/split/`.

Le cœur du package est compatible **Python 3.9+ sans dépendance externe** (stdlib uniquement) tout en ciblant `requires-python = ">=3.11"` dans `pyproject.toml` pour les dépendances optionnelles (`pydantic`, `google-genai`, `pymupdf`, `trafilatura`).

## Architecture v2

1. **Ingest (`ingest.py`)** : découpe les sources `.md`, `.txt`, `.html` et `.pdf` en extraits (*chunks*) à frontières de phrases avec recouvrement, empreinte `sha256` et horodatage strict (`YYYY-MM-DD`, erreur si manquant).
2. **Store (`store.py`) & Retrieve (`retrieve.py`)** : stockage local SQLite + index FTS5 BM25 (avec repli `LIKE`) et recherche stratifiée séparant les sources `program` / `official_response` des sources `vote` / `bill` / `interview`.
3. **Connecteurs Open-Data FR (`connectors/`)** : parseurs déterministes hors ligne pour l'Assemblée nationale (`assemblee.py`), Datan.fr (`datan.py`), le Sénat (`senat.py`), le Parlement européen (`europarl.py`), les parrainages du Conseil constitutionnel (`conseil_constit.py`) et Vie-publique.fr (`vie_publique.py`) sur la fenêtre 2022–2027.
4. **Extract (`extract.py` & `prompts.py`)** : génère un brouillon de revue (`approved: false`) en chargeant les vrais dilemmes et options dynamiques depuis `editorial/registry/dilemmas.json`. Le LLM est strictement cantonné à la récupération documentaire et à la citation verbatim (aucun `optionScores` ni `consistency`).
   - `--mock` : exécution déterministe 100 % locale sans clé API.
   - `--live` : appel au SDK `google-genai` (`gemini-3.5-flash-lite` par défaut, supporte `gemini-3.8-flash`) avec schéma JSON structuré.
5. **Anti-Hallucination Gate (`verify.py`)** : vérifie chaque citation dans son `chunk_id` (correspondance exacte ou floue ≥ 0.95), enregistre `charStart`/`charEnd` et réinjecte de manière déterministe les métadonnées (`sourceTitle`, `sourceDate`, `sourceType`, `sourceUrl`, `archiveUrl`, `voteRecord`).
6. **Migrate (`migrate.py`), Export (`export.py`) & Validate (`validate.py`)** : gère le workspace canonique `editorial/` et compile le dataset statique en 3 niveaux (`manifest.json`, `core.json`, `scoring-matrix.json`, `candidates/<id>/positions.json`, `candidates/<id>/program.json`) avec calcul déterministe des `optionScores` et des axes.

## Commandes

```bash
cd pipeline

# Lancer les tests unitaires (aucune dépendance tierce requise)
python3 -m unittest discover -s tests -v

# Migrer un dataset v1 vers editorial/
python3 -m boussole_pipeline.migrate --in ../web/src/data/election-2027.json --editorial-dir ../editorial

# Compiler editorial/ vers web/src/data/split/ et valider l'ensemble
python3 -m boussole_pipeline.export --editorial-dir ../editorial --out ../web/src/data/split

# Valider un dossier split/ ou un fichier JSON (v1 ou v2)
python3 -m boussole_pipeline.validate ../web/src/data/split

# Extraire un brouillon de revue en mode mock
python3 -m boussole_pipeline.extract \
  --input samples/sample_source.md \
  --dilemma d1 \
  --candidate-id central-ref \
  --mock \
  --out /tmp/review_draft.json
```

Pour activer le mode `--live` et l'ingestion PDF/HTML enrichie :

```bash
pip install -r requirements.txt
export GEMINI_API_KEY="votre-cle-api"
python3 -m boussole_pipeline.extract --input samples/sample_source.md --dilemma d1 --candidate-id central-ref --live --out /tmp/review_draft.json
```
