# Contribuer à la Boussole Présidentielle 2027

Merci de votre intérêt pour ce projet civique open-source ! Les contributions sont les bienvenues sur deux volets distincts : le **code applicatif / pipeline** (licence [`LICENSE`](LICENSE) MIT) et les **données éditoriales sourcées** (licence [`DATA_LICENSE`](DATA_LICENSE) CC BY-SA 4.0).

Avant toute contribution, veuillez prendre connaissance de [`METHODOLOGY.md`](METHODOLOGY.md) et du [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).

---

## 1. Signaler une erreur ou proposer une source (sans écrire de code)

Utilisez directement les formulaires GitHub dédiés :
- **Erreur factuelle ou citation imprécise :** formulaire *Signaler une erreur factuelle / position sourcée*.
- **Nouvelle source primaire (programme, scrutin 2022–2027, déclaration) :** formulaire *Proposer une source officielle*.
- **Équipes de campagne / partis :** formulaire *Droit de réponse équipe de campagne* (traitement prioritaire sous 24h en période électorale).
- **Bug technique ou problème d'accessibilité :** formulaire *Signaler un bug technique*.

---

## 2. Contribuer au code (`web/` et `pipeline/`)

### Prérequis
- **Node.js 22** (voir [`.nvmrc`](.nvmrc)) pour `web/`
- **Python 3.12+** (compatible `3.9+` sans dépendances optionnelles pour les tests) pour `pipeline/`

### Vérifications locales obligatoires avant toute Pull Request
```bash
# 1. Frontend Web
cd web
npm ci
npm run typecheck
npm test
npm run build

# 2. Pipeline Python & validation du dataset split
cd ../pipeline
python3 -m unittest discover -s tests -v
python3 -m boussole_pipeline.validate ../web/src/data/split
```

### Règles techniques clés
- **Zéro télémétrie :** l'application web fonctionne 100 % côté client (`connect-src 'none'`). Ne jamais envoyer les réponses ou pondérations de l'utilisateur vers un serveur ni les encoder dans l'URL.
- **Neutralité du moteur :** ne modifiez jamais `web/src/engine/scoring.ts` sans justification mathématique documentée dans `METHODOLOGY.md` et tests unitaires associés.
- **Documentation du code :** les docstrings et commentaires *Why* dans le code source sont rédigés en anglais.
- **Accessibilité :** tout composant UI doit respecter WCAG AA (≥ 4.5:1) sur l'ensemble des 5 thèmes, la navigation au clavier et `prefers-reduced-motion`.

---

## 3. Contribuer aux données éditoriales (`editorial/`)

1. Respectez la **hiérarchie des sources** et la **fenêtre 2022–2027** définies dans [`METHODOLOGY.md`](METHODOLOGY.md).
2. Ne modifiez jamais manuellement `web/src/data/split/` sans passer par la compilation contrôlée :
   - Éditez les fiches dans `editorial/approved/<candidate_id>/<dilemma_id>.json` ou `editorial/programs/<candidate_id>.json`.
   - N'inventez jamais d'`optionScores` ni de statut `consistency` sans relecture humaine de la citation verbatim.
   - Compilez et validez :
     ```bash
     cd pipeline
     python3 -m boussole_pipeline.export --out ../web/src/data/split
     python3 -m boussole_pipeline.validate ../web/src/data/split
     ```
   - Mettez à jour `datasetVersion` (`YYYY.MM.DD`), `generatedAt` et [`DATA_CHANGELOG.md`](DATA_CHANGELOG.md).

Le workflow automatique [`data-guard.yml`](.github/workflows/data-guard.yml) vérifie ces invariants sur chaque Pull Request touchant `editorial/` ou `web/src/data/`.
