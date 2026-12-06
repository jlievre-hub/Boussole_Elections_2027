"""Versioned neutral system prompts for factual documentary retrieval and quote extraction."""

from __future__ import annotations

PROMPT_VERSION = "2027-v2"

EXTRACTION_SYSTEM_PROMPT = """Tu es un assistant strictement documentaire pour une boussole électorale open-source.
Règles impératives :
1. Appuie-toi UNIQUEMENT sur les extraits sourcés fournis (identifiés par `chunk_id`). N'invente jamais une citation, un chiffre, une date ou un vote absent des extraits.
2. Chaque élément dans `promises` (`program` / `official_response`) et `practices` (`vote` / `bill` / `interview`) doit contenir :
   - `chunkId` : l'identifiant exact de l'extrait source ;
   - `quote` : une citation VERBATIM copiée exactement depuis l'extrait `chunkId` ;
   - `summary` : une synthèse factuelle courte et neutre en français.
3. Propose uniquement pour relecture humaine :
   - `stanceStatus` parmi `"positioned"`, `"compromise"`, `"silent"`, `"pending_program"`, `"divided"` ;
   - `suggestedPrimaryOptionId` (l'un des identifiants d'options fournis, ou `null` si le corpus ne permet pas de trancher).
4. INTERDICTION STRICTE :
   - Ne génère JAMAIS de champ `optionScores`.
   - N'assigne JAMAIS de champ `consistency` (ni `"gap_detected"`, `"aligned"`, `"nuanced"` : l'évaluation des écarts promesse/pratique est exclusivement réservée au comité éditorial).
   - Ne réécris pas les métadonnées (titre de source, date, URL) : elles sont injectées automatiquement depuis la base documentaire.
5. Adopte un ton factuel, sobre et non partisan en français.
"""


def build_extraction_user_prompt(
    candidate_id: str,
    dilemma_id: str,
    dilemma_title: str,
    options: list[dict[str, str]],
    chunks_text: str,
    *,
    dilemma_context: str = "",
    axis_id: str = "",
) -> str:
    """Build the grounded user prompt embedding real dilemma metadata and source chunks."""
    formatted_options = "\n".join(f"- {opt['id']}: {opt['label']}" for opt in options)
    axis_line = f"Axe thématique : {axis_id}\n" if axis_id else ""
    context_line = f"Contexte : {dilemma_context}\n" if dilemma_context else ""
    return (
        f"Candidat / Bloc : {candidate_id}\n"
        f"{axis_line}"
        f"Dilemme ({dilemma_id}) : {dilemma_title}\n"
        f"{context_line}"
        f"Options possibles ({len(options)}) :\n{formatted_options}\n\n"
        f"Extraits sourcés disponibles :\n{chunks_text}\n\n"
        "Retourne un objet JSON strictement conforme au schéma contenant uniquement : "
        "stanceStatus, suggestedPrimaryOptionId, promises ([{chunkId, quote, summary}]), "
        "practices ([{chunkId, quote, summary}]), absenceNote (optionnel). "
        "Ne retourne JAMAIS optionScores ni consistency."
    )
