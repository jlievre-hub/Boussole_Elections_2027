# Changelog

Toutes les évolutions notables du code source et de l'infrastructure de la **Boussole Présidentielle 2027** sont documentées dans ce fichier.

Le format s'appuie sur [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et ce projet suit le [Versioning Sémantique (SemVer)](https://semver.org/lang/fr/).
Les mises à jour du jeu de données éditorial sont suivies séparément dans [`DATA_CHANGELOG.md`](DATA_CHANGELOG.md).

## [Unreleased]

## [0.2.0] - 2026-12-15

### Added
- Architecture statique 3-tiers sans `fetch()` (`manifest.json`, `core.json`, `scoring-matrix.json`, `candidates/<id>/positions.json` et `program.json`).
- Moteur de scoring v2 sans biais : isolation stricte par axe, normalisation par distance maximale, pondération prioritaire (`★ ×2`), règle de couverture `< 50 %`, mélange et départage déterministes par graine de session (`sessionSeed`).
- Nouvelles vues accessibles sans passer par le quiz : annuaire `/candidats`, fiche détaillée `/candidats/:slug`, comparateur face-à-face `/comparer/:a/:b`, explorateur thématique `/programmes/:axe` et charte `/methodologie`.
- Export d'image sociale PNG `1080×1350` côté client avec option d'anonymisation de la boussole 6 axes.
- Pipeline Python v2 avec garde-fou anti-hallucination (`verify.py`), stockage SQLite/FTS5 (`store.py`), recherche stratifiée (`retrieve.py`), connecteurs open-data français (Assemblée nationale, Datan, Sénat, Parlement européen, Conseil constitutionnel, Vie-publique) et espace éditorial `editorial/`.
- Gouvernance, charte méthodologique (`METHODOLOGY.md`), licences (`LICENSE` MIT + `DATA_LICENSE` CC BY-SA 4.0), templates GitHub et workflows CI/CD (`ci.yml`, `data-guard.yml`, `links-check.yml`).
- Workflow GitHub Actions de déploiement automatique de Preview Cloudflare Workers par PR (preview.yml).

### Changed
- Séparation explicite dans l'UI entre *Promesse* et *Pratique*, avec libellés factuels (« Écart relevé », « Sans bilan parlementaire »).
- Durcissement sécurité Cloudflare Workers (`_headers` CSP strict avec `connect-src 'none'`, script anti-FOUC externe `theme-init.js`) et accessibilité WCAG AA sur les 5 thèmes.
- Améliorations d'accessibilité, modales <dialog>, color-scheme et accordéons de preuves conformes à modern-web-guidance.

## [0.1.0] - 2026-12-04

### Added
- MVP local initial : questionnaire à 30 situations concrètes sur 6 axes, scoring côté client, 5 thèmes accessibles, export SVG local et pipeline RAG offline initial.
