# Boussole Présidentielle 2027 — MVP Local

Application citoyenne de rapprochement politique basée sur **30 situations concrètes** (5 par thème, répondables en totalité ou par thèmes sélectionnés), sans vocabulaire partisan, croisant **programmes officiels** et **actes vérifiables** (*Promesse vs Pratique*).

> [!NOTE]
> Les profils de candidats inclus dans cette version MVP (`web/src/data/election-2027.json`) sont des **exemples pilotes pré-campagne** destinés à valider le moteur de calcul, l'UX/UI et le pipeline RAG avant l'ingestion des programmes officiels 2027.

---

## 1. Lancer le site web en local

```bash
cd /Users/jeremy/Developer/Antigravity/Elections/web
npm install
npm run dev
```

Puis ouvrez l'URL locale affichée par Vite (en général `http://localhost:5173`).

### Commandes utiles (`web/`)
- `npm run typecheck` : vérification TypeScript stricte
- `npm test` : exécution des tests unitaires Vitest (moteur de scoring, intégrité des données, contrat UI)
- `npm run build` : compilation de production dans `web/dist/`

---

## 2. Vie privée (RGPD / CNIL)

- **100 % côté client** : aucune réponse aux situations ni aucun résultat n'est envoyé à un serveur (zéro requête réseau applicative, zéro cookie traceur).
- Seules les **préférences visuelles d'accessibilité** (thème, mode clair/sombre, taille du texte, style de formes, réduction des animations) sont sauvegardées localement dans `localStorage` sous la clé `boussole2027_ui_prefs`.

---

## 3. Modifier l'UI/UX et ajouter des thèmes facilement

L'architecture sépare strictement la logique métier du rendu visuel :

| Couche | Emplacement | Rôle |
| :--- | :--- | :--- |
| **Socle métier** | `web/src/engine/` | Scoring situation par situation, profil 6 axes, export SVG local |
| **Données** | `web/src/data/` | Fichier JSON statique + validation structurelle |
| **Design Tokens** | `web/src/styles/themes.ts` & `tokens.css` | Centralise les palettes (Pop Civique, Menthe & Lavande, Tricolore Pop, Daltonien Okabe-Ito, Contraste élevé), les couleurs d'axes, rayons et tailles |
| **Logique UI headless** | `web/src/hooks/` | Gestion de session quiz et préférences d'accessibilité |
| **Composants & Écrans** | `web/src/components/ui/` & `web/src/features/` | Primitives réutilisables et écrans indépendants |

Pour ajouter un thème :
1. Ajouter son identifiant et ses métadonnées dans `web/src/styles/themes.ts`.
2. Définir ses variables CSS sous `html[data-theme="mon-theme"]` dans `web/src/styles/tokens.css`.
3. Le menu **Accessibilité & Thèmes** le propose automatiquement, sans toucher aux écrans.

---

## 4. Pipeline RAG offline (`pipeline/`)

Le pipeline Python prépare des brouillons structurés à partir de sources locales (`.md` / `.txt`), avec **validation humaine obligatoire** avant export vers le frontend.

```bash
cd /Users/jeremy/Developer/Antigravity/Elections/pipeline

# Lancer les tests unitaires Python (sans dépendance externe)
python3 -m unittest discover -s tests -v

# Valider le dataset JSON du frontend
python3 -m boussole_pipeline.validate ../web/src/data/election-2027.json

# Tester l'extraction en mode --mock (sans clé API Gemini)
python3 -m boussole_pipeline.extract --input samples/sample_source.md --dilemma d1 --candidate-id exemple-2027 --mock --out /tmp/review_draft.json
```

Pour utiliser l'API Gemini en conditions réelles, installez `pip install -r requirements.txt`, définissez `GEMINI_API_KEY` et passez `--live`.

---

## 5. Versioning & Déploiement Cloudflare

- La version canonique du dépôt est définie dans [`VERSION`](VERSION) (actuellement `0.1.0`) et injectée au build Vite dans le pied de page *À propos*.
- Pour déployer sur Cloudflare Workers (Static Assets via [`web/wrangler.jsonc`](web/wrangler.jsonc)) :

```bash
cd /Users/jeremy/Developer/Antigravity/Elections/web
npm run build
npx wrangler deploy
```
