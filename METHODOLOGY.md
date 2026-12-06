# Charte Méthodologique — Boussole Présidentielle 2027

Cette charte publique décrit avec transparence les règles mathématiques, documentaires et déontologiques qui régissent la **Boussole Présidentielle 2027**. Elle est directement auditée dans le code source ([`web/src/engine/scoring.ts`](web/src/engine/scoring.ts) et [`pipeline/`](pipeline/README.md)).

---

## 1. Principes fondateurs & Confidentialité (RGPD / CNIL)

- **Neutralité non partisane :** le questionnaire repose sur **30 situations concrètes** (5 par thème sur 6 axes), rédigées sans étiquette partisane ni vocabulaire militant.
- **Calcul 100 % côté client :** aucune réponse au questionnaire, pondération prioritaire ou résultat n'est transmis à un serveur ni encodé dans l'URL. La politique de sécurité HTTP (`connect-src 'none'`) garantit techniquement l'absence totale de télémétrie ou de traceurs.
- **Égalité d'exposition :** aucune candidature n'est mise en avant par défaut ; l'ordre d'affichage des résultats dépend exclusivement des réponses de l'utilisateur et d'un départage aléatoire déterministe par session.

---

## 2. Formule de calcul sans biais (Scoring v2)

### 2.1 Isolation stricte par axe
Chaque situation `d` est rattachée à un unique axe principal `d.axisId` parmi les 6 thèmes (`services`, `ecologie`, `fiscalite`, `economie`, `europe`, `institutions`).

- **Profil utilisateur (`userAxes[axisId]`) :** moyenne arithmétique des poids `option.axisWeights[axisId]` des options choisies sur les **seules situations répondues appartenant à cet axe**. Si aucune situation de l'axe n'a reçu de réponse, la valeur retournée est `null` (affichée comme non renseignée, jamais forcée à `50`).
- **Profil candidat (`candidate.axes[axisId]`) :** calculé de façon strictement symétrique à partir des positions `positioned` du candidat sur les situations de `d.axisId === axisId` (`null` si aucune position établie sur l'axe).

### 2.2 Normalisation par distance maximale (élimination du biais centriste)
Pour une situation `d` d'axe `a = d.axisId`, soit `w_c` le poids sur l'axe `a` de la position primaire (`primaryOptionId`) d'un candidat `c`, et `w_u` le poids sur l'axe `a` de l'option `u` choisie par l'utilisateur.

On calcule l'écart maximal possible parmi toutes les options `v` de la situation `d` :

$$\text{maxDist} = \max_{v \in d.\text{options}} |w_v - w_c|$$

Le score de proximité élémentaire `score(u, c)` (dans `[0, 100]`) vaut :

$$\text{score}(u, c) = \begin{cases} 100 & \text{si } \text{maxDist} = 0 \\ \text{round}\!\left(100 \times \left(1 - \frac{|w_u - w_c|}{\text{maxDist}}\right)\right) & \text{sinon} \end{cases}$$

**Propriétés mathématiques :**
- L'accord exact (`u = c`) obtient toujours `100`.
- L'option la plus éloignée possible de `c` sur la situation obtient toujours `0`.
- Une position centrale et une position polaire conservent une espérance mathématique symétrique (~50 % face à un choix aléatoire), supprimant tout avantage artificiel aux positions médianes.

### 2.3 Pondération prioritaire (`★ ×2`)
L'utilisateur peut marquer n'importe quelle situation comme prioritaire (`★ Ce sujet compte double`). Ce choix applique un coefficient `p_d = 2` (au lieu de `1`) à la fois au **numérateur** et au **dénominateur** du score de proximité :

$$\text{rawMatchPct}(c) = \frac{\sum_{d \in \text{comparées}} p_d \cdot \text{score}(u_d, c)}{\sum_{d \in \text{comparées}} p_d}$$

### 2.4 Règle de couverture (`< 50 %`)
Les situations sans position établie (`pending_program`, `silent`, `divided` sans option primaire) ne sont jamais sanctionnées par un `0` arbitraire : elles sont exclues du dénominateur. Toutefois, pour éviter qu'un candidat n'ayant pris position que sur 1 ou 2 sujets affiche un trompeur `100 %` en tête de classement :

- Si `comparedCount === 0`, le score affiché est `N/C` (`matchPct = null`).
- Si `comparedCount === 0` ou si `comparedCount / answeredCount < 0.5` (couverture inférieure à `50 %` des situations répondues par l'utilisateur), `insufficientCoverage = true`. Le candidat est automatiquement regroupé dans une section séparée **« Couverture insuffisante »** sous le classement principal.

### 2.5 Départage & mélange des options par graine de session (`sessionSeed`)
- **Classement :** les résultats sont triés par :
  1. `insufficientCoverage` croissant (couverture ≥ 50 % avant couverture < 50 %),
  2. `rawMatchPct` (non arrondi) décroissant,
  3. `comparedCount` décroissant,
  4. Hachage déterministe `hash(candidate.id, sessionSeed)` — **aucun tri alphabétique par nom ou identifiant** n'est utilisé.
- **Ex æquo :** lorsque deux candidats adjacents partagent la même couverture suffisante/insuffisante et le même pourcentage affiché, un badge `Ex æquo` est affiché explicitement.
- **Ordre des options :** au sein de chaque situation, les options de réponse sont mélangées de manière déterministe selon `(dilemma.id, sessionSeed)` afin d'éviter le biais de position (effet de primauté).

---

## 3. Séparation « Promesse vs Pratique » & Fenêtre d'analyse

Chaque fiche positionnelle sépare de manière étanche deux registres factuels :

- **Promesses (`promises[]`) :** engagements prospectifs issus de programmes déposés (`program`), d'entretiens ou discours retranscrits (`interview`), ou de réponses officielles (`official_response`).
- **Pratiques vérifiables (`practices[]`) :** actes passés sur une **fenêtre glissante de 5 ans (`2022–2027`)** — scrutins publics de l'Assemblée nationale (XVIe et XVIIe législatures), du Sénat et du Parlement européen (`vote`), ainsi que propositions/projets de loi et amendements signés (`bill`).

### 3.1 Attribution exacte des actes parlementaires (`VoteAttribution`)
Un·e candidat·e n'est pas nécessairement parlementaire en exercice. Chaque vote référencé porte obligatoirement une mention d'attribution explicite :
- `personal` — **Vote personnel** nominatif du/de la candidat·e au scrutin indiqué.
- `group_majority` — **Position majoritaire du groupe parlementaire** de rattachement (affichée explicitement comme acte du groupe, jamais imputée à tort comme un vote individuel).
- `government_sponsored` — **Texte porté ou engagé par un gouvernement** auquel le/la candidat·e ou son parti participait.
- `no_parliamentary_record` — **Sans bilan parlementaire** : aucune donnée législative exploitable sur la période `2022–2027` ; ce statut est neutre et n'est jamais comptabilisé comme un écart.

### 3.2 Statuts de cohérence & Garde-fou anti-hallucination
- Statuts utilisés dans l'interface : **« Cohérent »** (`aligned`), **« Nuancé »** (`nuanced`), **« Écart relevé »** (`gap_detected`), **« Sans bilan parlementaire »** (`no_parliamentary_record`).
- Lorsque le pipeline RAG assisté par LLM est utilisé pour pré-analyser un corpus documentaire, le modèle est strictement cantonné à l'extraction de citations verbatim (`chunk_id` + vérification mécanique caractère par caractère ≥ 95 % + réinjection déterministe des métadonnées). **Le LLM n'est jamais autorisé à inventer des `optionScores` ni à qualifier une `consistency`** : toute qualification éditoriale relève exclusivement d'une validation humaine tracée.

---

## 4. Hiérarchie des sources & Archivage pérenne

1. **Niveau 1 — Sources primaires officielles :** Journal officiel (Légifrance), Open Data de l'Assemblée nationale, du Sénat et du Parlement européen, Conseil constitutionnel, HATVP, programmes officiels publiés par les campagnes.
2. **Niveau 2 — Observatoires open-data & institutions publiques :** Vie-publique.fr, Datan.fr, NosDéputés.fr / NosSénateurs.fr, Cour des comptes, INSEE.
3. **Niveau 3 — Presse de référence & retranscriptions datées :** uniquement en appui d'une déclaration publique verbatim datée lorsque le document source primaire n'est pas disponible.

Pour prévenir la disparition des pages web en cours de campagne (*link rot*), chaque source non-pilote fait l'objet d'un archivage pérenne via **Wayback Machine** (`archiveUrl`), vérifié hebdomadairement par un contrôle automatisé.

---

## 5. Critère objectif d'inclusion des candidatures

Le jeu de données distingue explicitement trois phases de statut (`candidacyStatus`) :

1. **Jeu pilote pré-campagne (`pilot_sample`) :** profils démonstratifs destinés à valider le moteur de calcul et l'accessibilité avant l'ouverture de la campagne officielle.
2. **Phase pré-parrainages (`potential`, `declared`, `primary`) :** sont incluses de manière transparente les personnalités répondant à au moins l'un des critères objectifs suivants :
   - investiture ou désignation officielle par une formation politique représentée à l'Assemblée nationale, au Sénat ou au Parlement européen ;
   - crédit d'intention de vote ≥ 1 % dans au moins 2 enquêtes d'opinion publiques réalisées au cours des 6 derniers mois par des instituts enregistrés auprès de la Commission des sondages ;
   - candidature publiquement déclarée d'une personnalité ayant déjà recueilli au moins 500 parrainages validés lors d'une élection présidentielle antérieure.
   Les fiches sans programme 2027 publié portent le statut `pending_program` jusqu'à publication de sources vérifiables.
3. **Phase officielle (`sponsored_500`, `official`, `withdrawn`) :** dès la publication des parrainages par le **Conseil constitutionnel**, le suivi (`endorsementsCount`) reflète les données officielles, puis la sélection finale s'aligne **exclusivement** sur la liste officielle des candidat·es habilité·es arrêtée par le Conseil constitutionnel.

---

## 6. Droit de réponse (24h) & Silence électoral (art. L.49)

### 6.1 Procédure de droit de réponse
Toute équipe de campagne, parti ou candidat·e peut signaler une erreur factuelle ou déposer un droit de réponse via le formulaire GitHub dédié (*Droit de réponse équipe de campagne*) ou le contact éditorial mentionné dans les mentions légales.
- **Délai d'engagement :** examen et publication sous **24 heures** pendant toute la période électorale officielle.
- **Modalité :** le droit de réponse est publié **verbatim** dans la fiche candidat (`rightOfReply[]`) avec sa date, son auteur et son lien source officiel. Il vient contextualiser ou rectifier les éléments programmatiques, sans effacer l'historique sourcé des votes parlementaires publics.

### 6.2 Protocole de gel électoral (article L.49 du Code électoral)
Conformément aux dispositions de l'article L.49 du Code électoral interdisant la diffusion de nouveaux éléments de propagande électorale la veille et le jour du scrutin :
- **Gel éditorial complet** dès le **vendredi précédant chaque tour à minuit (00h00, heure de Paris)** jusqu'à la clôture des derniers bureaux de vote le **dimanche à 20h00**.
- Pendant cette fenêtre, aucune nouvelle fiche, révision de position ou actualisation de score n'est publiée ; seuls d'éventuels rectificatifs matériels ordonnés par décision de justice ou par les autorités compétentes (CNCCFP / Conseil constitutionnel) peuvent être appliqués.
