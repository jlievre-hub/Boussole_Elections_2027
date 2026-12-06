# Changelog des Données Éditoriales

Ce journal trace exclusivement l'évolution du jeu de données politiques (`editorial/` et `web/src/data/`).
Les versions éditoriales utilisent le format **CalVer `YYYY.MM.DD`** (ex. `2027.03.15`, avec suffixe `.N` si plusieurs publications ont lieu le même jour) à compter du lancement de l'ingestion officielle 2027.

Pour les règles de vérification des sources et le protocole de silence électoral (art. L.49), voir [`METHODOLOGY.md`](METHODOLOGY.md).

## [Unreleased]

- Préparation du registre structuré pré-campagne (`editorial/registry/parties_2027_real.json`, `candidates_2027_real.json`) en statut `pending_program` prêt pour l'ingestion des programmes officiels et scrutins `2022–2027`.

## [2027.0-pilot.1] - 2026-12-06

### Added
- Migration du jeu de données pilote v1 (`0.2.0-pilot`) vers la structure statique 3-tiers v2 (`web/src/data/split/`).
- Recalibration déterministe de tous les `optionScores` par normalisation de distance maximale et recalcul des profils `axes` par isolation d'axe.
- Séparation systématique `promises[]` / `practices[]` et introduction du champ `periodAnalyzed` (`2022–2027`).
