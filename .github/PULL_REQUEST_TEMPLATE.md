## Résumé des modifications

<!-- Décrivez brièvement l'objectif de cette PR et les tickets associés (ex. Closes #12). -->

### Type de modification
- [ ] Code applicatif (`web/` ou `pipeline/`)
- [ ] Données éditoriales (`editorial/` ou `web/src/data/`)
- [ ] Gouvernance / CI / Documentation (`.github/`, racine)

---

## Section A — Checklist Code (`web/` & `pipeline/`)
*(À compléter si la PR modifie le code source)*

- [ ] `cd web && npm run typecheck && npm test && npm run build` passent sans erreur
- [ ] `cd pipeline && python3 -m unittest discover -s tests -v` passe sans erreur
- [ ] Aucune donnée utilisateur ou réponse au quiz n'est transmise sur le réseau ni placée dans l'URL (`connect-src 'none'` respecté)
- [ ] Tous les nouveaux fichiers/fonctions respectent les docstrings et commentaires *Why* en anglais
- [ ] Accessibilité vérifiée (contraste WCAG AA, navigation clavier, `reduced-motion`) si l'IHM est modifiée
- [ ] `VERSION` synchronisé avec `web/package.json` et `pipeline/boussole_pipeline/__init__.py` (et `CHANGELOG.md` mis à jour si release)

---

## Section B — Checklist Données éditoriales (`editorial/` & `web/src/data/`)
*(À compléter si la PR modifie `editorial/` ou `web/src/data/`)*

- [ ] Séparation stricte **Promesse** (`promises[]`) vs **Pratique** (`practices[]`) respectée (fenêtre 2022–2027)
- [ ] Chaque affirmation non-pilote possède une source primaire `https://` vérifiable (et `archiveUrl` Wayback Machine si applicable)
- [ ] Attribution des votes parlementaires renseignée exactement (`personal` vs `group_majority` vs `government_sponsored`)
- [ ] Aucun `optionScores` ni statut `consistency` généré automatiquement sans validation humaine éditoriale
- [ ] Compilation et validation exécutées (`python3 -m boussole_pipeline.export` puis `python3 -m boussole_pipeline.validate ../web/src/data/split`)
- [ ] `datasetVersion` et `generatedAt` mis à jour dans `web/src/data/split/manifest.json` et `core.json`
- [ ] `DATA_CHANGELOG.md` mis à jour
