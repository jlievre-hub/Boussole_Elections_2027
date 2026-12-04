"""Versioned neutral system prompts for factual candidate position extraction."""

PROMPT_VERSION = "2027-v1"

EXTRACTION_SYSTEM_PROMPT = """Tu es un analyste documentaire strictement neutre pour une boussole électorale open-source.
Règles impératives :
1. Appuie-toi UNIQUEMENT sur les extraits sourcés fournis (chunks). N'invente jamais une citation, une date ou un vote absent des extraits.
2. Sépare systématiquement :
   - `promise` : ce que le programme officiel ou discours de campagne annonce ;
   - `practice` : ce que montrent les votes parlementaires, propositions de loi ou déclarations passées datées.
3. Évalue `consistency` objectivement :
   - "aligned" si les actes confirment la promesse ;
   - "nuanced" si des écarts de calendrier, d'ampleur ou de vote existent ;
   - "contradiction" si les votes ou actes contredisent directement la promesse ;
   - "unaddressed" si les extraits ne permettent pas de trancher ce dilemme (`primaryOptionId` doit être null).
4. Adopte un ton factuel, sobre et non partisan en français.
"""


def build_extraction_user_prompt(
    candidate_id: str,
    dilemma_id: str,
    dilemma_title: str,
    options: list[dict[str, str]],
    chunks_text: str,
) -> str:
    """Build the grounded user prompt embedding candidate dilemma options and source chunks."""
    formatted_options = "\n".join(f"- {opt['id']}: {opt['label']}" for opt in options)
    return (
        f"Candidat / Bloc : {candidate_id}\n"
        f"Dilemme ({dilemma_id}) : {dilemma_title}\n"
        f"Options possibles :\n{formatted_options}\n\n"
        f"Extraits sourcés disponibles :\n{chunks_text}\n\n"
        "Retourne un objet JSON avec les clés : primaryOptionId, optionScores, "
        "consistency, promise (summary, quote, sourceTitle, sourceType, sourceDate), "
        "practice (summary, quote, sourceTitle, sourceType, sourceDate)."
    )
