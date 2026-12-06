# Boussole Présidentielle 2027

Application citoyenne open-source de rapprochement politique basée sur **30 situations concrètes** (6 axes × 5 situations, répondables en totalité ou par thèmes sélectionnés), sans vocabulaire partisan, croisant **programmes officiels** et **actes vérifiables sur 5 ans (2022–2027)** (*Promesse vs Pratique*).

> [!NOTE]
> Les profils pilotes initiaux (`pilot_sample`) coexistent avec le registre pré-campagne (`pending_program`) en attente des programmes officiels 2027 et du suivi des parrainages du Conseil constitutionnel. Consultez [`METHODOLOGY.md`](METHODOLOGY.md) pour la charte complète d'inclusion et de calcul.

---

## 1. Architecture statique 3-tiers & Vie privée (RGPD / CNIL)

- **100 % côté client & zéro télémétrie :** aucune réponse ni pondération n'est envoyée à un serveur ou placée dans l'URL. Les en-têtes Cloudflare ([`web/public/_headers`](web/public/_headers)) imposent `connect-src 'none'`.
- **Chargement statique 3-tiers (`web/src/data/split/`) sans `fetch()` :**
  1. `manifest.json` — métadonnées de version (`datasetVersion`, `generatedAt`, `periodAnalyzed`) et index des candidats ;
  2. `core.json` + `scoring-matrix.json` — axes, 30 situations et matrice de scoring légère chargée pour le calcul immédiat ;
  3. `candidates/<id>/positions.json` & `program.json` — fiches sourcées détaillées et mesures programmatiques importées à la demande par Vite.
- **Vues dédiées accessibles directement :** `/`, `/quiz`, `/resultats`, `/candidats`, `/candidats/:slug`, `/comparer/:a/:b`, `/programmes/:axe` et `/methodologie`.

---

## 2. Moteur de calcul sans biais (aperçu)

- **Isolation par axe :** chaque situation appartient à un unique axe principal (`d.axisId`) ; les axes utilisateur et candidat sont calculés symétriquement (`null` si aucune réponse sur l'axe).
- **Normalisation par distance maximale :** `round(100 * (1 - |w_u - w_c| / max_v |w_v - w_c|))` garantissant `100` sur accord exact, `0` sur la position la plus éloignée et aucune prime aux positions centrales.
- **Pondération `★ ×2` & couverture `< 50 %` :** les sujets marqués prioritaires comptent double au numérateur et au dénominateur ; un candidat couvrant moins de `50 %` des situations répondues est classé dans *Couverture insuffisante*.
- **Neutralité d'ordre :** mélange des options et départage des égalités déterministes par graine de session (`sessionSeed`), sans tri alphabétique.

Détails mathématiques, séparation *Promesse vs Pratique*, droit de réponse (24h) et gel électoral (art. L.49) dans [`METHODOLOGY.md`](METHODOLOGY.md).

---

## 3. Lancer le site web en local (`web/`)

Prérequis : **Node.js 22** (voir [`.nvmrc`](.nvmrc)).

```bash
cd web
npm ci
npm run dev
```

Puis ouvrez l'URL locale affichée par Vite (par défaut `http://localhost:5173`).

### Commandes utiles (`web/`)
- `npm run typecheck` : vérification TypeScript stricte (`tsc --noEmit`)
- `npm test` : exécution des tests unitaires Vitest (moteur v2, intégrité des données split, accessibilité, contrat UI)
- `npm run build` : compilation de production dans `web/dist/`

---

## 4. Pipeline RAG & Connecteurs Open-Data (`pipeline/` & `editorial/`)

Le pipeline Python prépare des brouillons structurés à partir de sources officielles (Assemblée nationale, Datan, Sénat, Parlement européen, Conseil constitutionnel, Vie-publique), avec **vérification anti-hallucination** (`verify.py`) et **validation humaine obligatoire** avant compilation vers `web/src/data/split/`.

```bash
cd pipeline

# Lancer les tests unitaires Python (stdlib compatible Python 3.9+)
python3 -m unittest discover -s tests -v

# Valider le dataset split 3-tiers du frontend
python3 -m boussole_pipeline.validate ../web/src/data/split

# Compiler les fiches approuvées de editorial/ vers web/src/data/split/
python3 -m boussole_pipeline.export --out ../web/src/data/split
```

Consultez [`pipeline/README.md`](pipeline/README.md) pour le détail des commandes d'ingestion, recherche hybride SQLite/FTS5 et extraction `--mock` / `--live`.

---

## 5. Versioning & Déploiement Cloudflare

- La version applicative canonique est définie dans [`VERSION`](VERSION) (synchronisée en CI avec `web/package.json` et `pipeline/boussole_pipeline/__init__.py`).
- La version du jeu de données éditorial est suivie dans [`DATA_CHANGELOG.md`](DATA_CHANGELOG.md) (format CalVer `YYYY.MM.DD`).
- Déploiement statique sur Cloudflare Workers ([`web/wrangler.jsonc`](web/wrangler.jsonc)) :

```bash
cd web
npm run build
npx wrangler deploy
```

---

## 6. Gouvernance, Licences & Contribution

- **Charte méthodologique :** [`METHODOLOGY.md`](METHODOLOGY.md)
- **Guide de contribution :** [`CONTRIBUTING.md`](CONTRIBUTING.md) · **Code de conduite :** [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)
- **Sécurité :** [`SECURITY.md`](SECURITY.md)
- **Licences distinctes :**
  - Code source (`web/`, `pipeline/`, `.github/`) : licence **MIT** — [`LICENSE`](LICENSE)
  - Données éditoriales (`editorial/`, `web/src/data/`) : licence **CC BY-SA 4.0** — [`DATA_LICENSE`](DATA_LICENSE)
- **Journaux des changements :** [`CHANGELOG.md`](CHANGELOG.md) (code) · [`DATA_CHANGELOG.md`](DATA_CHANGELOG.md) (données)
