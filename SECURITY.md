# Politique de Sécurité — Boussole Présidentielle 2027

La sécurité, l'intégrité des données éditoriales et la protection absolue de la vie privée des électeurs sont des priorités critiques de ce projet.

## 1. Garanties architecturales
- L'application web est **100 % statique et exécutée côté client**, déployée derrière une politique stricte `Content-Security-Policy` incluant `connect-src 'none'`, `frame-ancestors 'none'`, `object-src 'none'` et sans aucun script inline.
- Aucune réponse au questionnaire n'est collectée, stockée côté serveur ou transmise sur le réseau.

## 2. Signaler une vulnérabilité (Divulgation responsable)

**N'ouvrez jamais d'issue GitHub publique pour signaler une faille de sécurité.**

Veuillez utiliser en priorité l'onglet **Security → Advisories → Report a vulnerability** du dépôt GitHub (`https://github.com/jlievre-hub/Boussole_Elections_2027/security/advisories/new`).

Merci d'inclure dans votre signalement :
- le composant affecté (`web/`, `pipeline/`, en-têtes HTTP Cloudflare `_headers`, chaîne CI/CD `.github/workflows/`) ;
- une description technique précise et les étapes de reproduction (Preuve de Concept) ;
- l'impact potentiel (XSS, contournement CSP, injection lors du parsing PDF/HTML dans `pipeline/`, altération de données, etc.).

## 3. Délais de prise en charge
- **Accusé de réception :** sous 48 heures ouvrées.
- **Évaluation & correctif :** objectif de correction sous 7 jours pour les vulnérabilités critiques ou élevées (et sous 24 heures en période électorale officielle).

## 4. Périmètre hors garantie sécurité
Les signalements portant sur une erreur factuelle, un lien source mort ou un droit de réponse politique relèvent des formulaires dédiés dans `.github/ISSUE_TEMPLATE/` et non de la politique de sécurité.
