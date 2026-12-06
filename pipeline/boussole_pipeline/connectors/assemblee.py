"""Assemblée nationale open-data scrutin parser (JSON roll-call records)."""

from __future__ import annotations

import json
from typing import Any

from . import (
    DEFAULT_WINDOW_END,
    DEFAULT_WINDOW_START,
    fetch_https_text,
    is_in_mandate_window,
    normalize_iso_date,
)

_AN_POSITION_MAP: dict[str, str] = {
    "pour": "for",
    "pours": "for",
    "for": "for",
    "contre": "against",
    "contres": "against",
    "against": "against",
    "abstention": "abstain",
    "abstentions": "abstain",
    "abstain": "abstain",
    "nonvotant": "non_voting",
    "nonvotants": "non_voting",
    "non-votant": "non_voting",
    "non_voting": "non_voting",
    "absent": "absent",
}


def map_an_vote_value(raw_position: str) -> str:
    """Map an Assemblée nationale position label into canonical VoteValue."""
    key = (raw_position or "").strip().lower().replace("_", "").replace(" ", "")
    return _AN_POSITION_MAP.get(key, "absent")


def _extract_group_voters(group_obj: dict[str, Any]) -> list[tuple[str, str]]:
    """Extract `(actor_ref, vote_value)` pairs from a group's `vote.decompteNominatif` block."""
    results: list[tuple[str, str]] = []
    vote_block = group_obj.get("vote", {})
    decompte = vote_block.get("decompteNominatif", {}) if isinstance(vote_block, dict) else {}
    if not isinstance(decompte, dict):
        return results

    bucket_map = {
        "pours": "for",
        "contres": "against",
        "abstentions": "abstain",
        "nonVotants": "non_voting",
    }
    for bucket_key, vote_val in bucket_map.items():
        bucket = decompte.get(bucket_key)
        if not isinstance(bucket, dict):
            continue
        votants = bucket.get("votant")
        if isinstance(votants, dict):
            votants = [votants]
        if isinstance(votants, list):
            for v in votants:
                if isinstance(v, dict) and isinstance(v.get("acteurRef"), str):
                    results.append((v["acteurRef"], vote_val))
    return results


def parse_assemblee_scrutin_json(
    payload: dict[str, Any] | str,
    *,
    candidate_actor_id: str | None = None,
    group_ref: str | None = None,
    window_start: str = DEFAULT_WINDOW_START,
    window_end: str = DEFAULT_WINDOW_END,
) -> list[dict[str, Any]]:
    """Parse an Assemblée nationale scrutin JSON payload into SourcedClaim-ready vote records.

    Prioritizes personal deputy vote (`attribution="personal"`) when
    `candidate_actor_id` is found in the roll call, and falls back to the
    parliamentary group's majority position (`attribution="group_majority"`)
    when `group_ref` is supplied.
    """
    data = json.loads(payload) if isinstance(payload, str) else payload
    if not isinstance(data, dict):
        return []

    scrutin = data.get("scrutin", data)
    if not isinstance(scrutin, dict):
        return []

    iso_date = normalize_iso_date(scrutin.get("dateScrutin"))
    if not is_in_mandate_window(iso_date, window_start, window_end):
        return []

    legislature = str(scrutin.get("legislature") or "17").strip()
    numero = str(scrutin.get("numero") or scrutin.get("uid") or "").strip()
    scrutin_ref = f"AN-{legislature}-scrutin-{numero}" if numero else str(scrutin.get("uid") or "AN-unknown")
    title = str(scrutin.get("titre") or scrutin.get("objet", {}).get("libelle") or "Scrutin Assemblée nationale").strip()

    source_url = (
        f"https://www.assemblee-nationale.fr/dyn/{legislature}/scrutins/{numero}"
        if numero.isdigit()
        else "https://data.assemblee-nationale.fr/"
    )

    ventilation = scrutin.get("ventilationVotes", {})
    organe = ventilation.get("organe", {}) if isinstance(ventilation, dict) else {}
    groupes = organe.get("groupes", {}).get("groupe", []) if isinstance(organe, dict) else []
    if isinstance(groupes, dict):
        groupes = [groupes]

    records: list[dict[str, Any]] = []
    matched_personal = False

    if isinstance(groupes, list):
        for grp in groupes:
            if not isinstance(grp, dict):
                continue
            grp_id = grp.get("organeRef")
            if candidate_actor_id:
                for actor_id, vote_val in _extract_group_voters(grp):
                    if actor_id == candidate_actor_id:
                        matched_personal = True
                        records.append(
                            {
                                "summary": f"Vote personnel ({vote_val}) lors du scrutin {scrutin_ref}.",
                                "quote": title,
                                "sourceTitle": f"Assemblée nationale · Scrutin n° {numero or scrutin_ref}",
                                "sourceType": "vote",
                                "sourceDate": iso_date,
                                "sourceUrl": source_url,
                                "voteRecord": {
                                    "chamber": "assemblee_nationale",
                                    "scrutinRef": scrutin_ref,
                                    "voteValue": vote_val,
                                    "attribution": "personal",
                                },
                            }
                        )
            if group_ref and grp_id == group_ref and not matched_personal:
                pos_maj = grp.get("vote", {}).get("positionMajoritaire")
                if isinstance(pos_maj, str) and pos_maj.strip():
                    vote_val = map_an_vote_value(pos_maj)
                    records.append(
                        {
                            "summary": f"Position majoritaire du groupe {group_ref} ({vote_val}) sur {scrutin_ref}.",
                            "quote": title,
                            "sourceTitle": f"Assemblée nationale · Scrutin n° {numero or scrutin_ref}",
                            "sourceType": "vote",
                            "sourceDate": iso_date,
                            "sourceUrl": source_url,
                            "voteRecord": {
                                "chamber": "assemblee_nationale",
                                "scrutinRef": scrutin_ref,
                                "voteValue": vote_val,
                                "attribution": "group_majority",
                            },
                        }
                    )

    # When no specific deputy/group filter was given, return the overall chamber outcome.
    if not candidate_actor_id and not group_ref:
        sort_code = str(scrutin.get("sort", {}).get("code") or "")
        overall_val = "for" if "adopt" in sort_code.lower() else "against"
        records.append(
            {
                "summary": f"Scrutin {scrutin_ref} : {sort_code or 'enregistré'}.",
                "quote": title,
                "sourceTitle": f"Assemblée nationale · Scrutin n° {numero or scrutin_ref}",
                "sourceType": "vote",
                "sourceDate": iso_date,
                "sourceUrl": source_url,
                "voteRecord": {
                    "chamber": "assemblee_nationale",
                    "scrutinRef": scrutin_ref,
                    "voteValue": overall_val,
                    "attribution": "group_majority",
                },
            }
        )

    return records


def fetch_assemblee_scrutin(url: str, **kwargs: Any) -> list[dict[str, Any]]:
    """Download and parse an Assemblée nationale scrutin JSON URL (HTTPS only)."""
    return parse_assemblee_scrutin_json(fetch_https_text(url), **kwargs)
