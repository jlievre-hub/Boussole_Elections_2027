"""Unit tests for the Boussole 2027 offline v2 RAG pipeline and open-data connectors."""

from __future__ import annotations

import copy
import json
from pathlib import Path
import shutil
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from boussole_pipeline.connectors import (
    parse_assemblee_scrutin_json,
    parse_datan_votes_csv,
    parse_datan_votes_json,
    parse_europarl_votes_csv,
    parse_europarl_votes_json,
    parse_parrainages_csv,
    parse_parrainages_json,
    parse_senat_scrutins_csv,
    parse_senat_scrutins_json,
    parse_vie_publique_html,
    parse_vie_publique_rss,
)
from boussole_pipeline.export import (
    check_split_drift,
    compile_split_dataset,
    compute_option_scores_for_position,
    main as export_main,
    merge_approved_drafts,
)
from boussole_pipeline.extract import (
    extract_mock,
    extract_with_gemini,
    load_dilemmas_registry,
)
from boussole_pipeline.ingest import ingest_markdown_file
from boussole_pipeline.schema import (
    SourceChunk,
    validate_core_dict,
    validate_dataset_dict,
    validate_positions_dict,
    validate_program_dict,
    validate_scoring_matrix_dict,
    validate_split_directory,
)
from boussole_pipeline.validate import validate_file
from boussole_pipeline.verify import verify_draft

PIPELINE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = PIPELINE_DIR.parent
SAMPLE_MD = PIPELINE_DIR / "samples" / "sample_source.md"
FRONTEND_DATASET = REPO_ROOT / "web" / "src" / "data" / "election-2027.json"
SPLIT_DATASET_DIR = REPO_ROOT / "web" / "src" / "data" / "split"
EDITORIAL_DIR = REPO_ROOT / "editorial"


class PipelineTests(unittest.TestCase):
    """Verify ingestion, v2 schema validation, verification, extraction, connectors, and export."""

    def test_ingest_markdown_extracts_provenance(self) -> None:
        """Verify markdown ingestion preserves section provenance types and dates."""
        chunks = ingest_markdown_file(SAMPLE_MD)
        self.assertEqual(len(chunks), 2)
        self.assertEqual(chunks[0].source_type, "program")
        self.assertEqual(chunks[0].source_date, "2026-10-12")
        self.assertEqual(chunks[1].source_type, "vote")

    def test_extract_mock_requires_human_approval(self) -> None:
        """Verify deterministic offline mock leaves approved=False and grounds quotes."""
        chunks = ingest_markdown_file(SAMPLE_MD)
        draft = extract_mock("central-ref", "d1", chunks)
        self.assertFalse(draft["approved"])
        self.assertEqual(draft["position"]["dilemmaId"], "d1")
        self.assertEqual(draft["position"]["promise"]["sourceType"], "program")
        self.assertEqual(draft["position"]["practice"]["sourceType"], "vote")

    def test_validate_split_directory_and_legacy_dataset_pass(self) -> None:
        """Verify both the v2 split directory and legacy v1 JSON pass schema checks."""
        self.assertEqual(validate_split_directory(SPLIT_DATASET_DIR), [])
        self.assertEqual(validate_file(SPLIT_DATASET_DIR), [])
        if FRONTEND_DATASET.exists():
            self.assertEqual(validate_file(FRONTEND_DATASET), [])

    def test_validate_rejects_invalid_unaddressed_primary_option(self) -> None:
        """Verify v1 validator catches unaddressed stance with non-null primaryOptionId."""
        if not FRONTEND_DATASET.exists():
            self.skipTest("Legacy v1 dataset file not present")
        data = json.loads(FRONTEND_DATASET.read_text(encoding="utf-8"))
        data["candidates"][0]["positions"]["d1"]["consistency"] = "unaddressed"
        errors = validate_dataset_dict(data)
        self.assertTrue(len(errors) > 0)

    def test_v2_schema_rejections(self) -> None:
        """Verify v2 validators reject insecure URLs, invalid colorVar, bad scores, and mismatches."""
        core = json.loads((SPLIT_DATASET_DIR / "core.json").read_text(encoding="utf-8"))
        matrix = json.loads((SPLIT_DATASET_DIR / "scoring-matrix.json").read_text(encoding="utf-8"))
        first_cand_id = core["candidates"][0]["id"]
        positions = json.loads(
            (SPLIT_DATASET_DIR / "candidates" / first_cand_id / "positions.json").read_text(
                encoding="utf-8"
            )
        )

        # 1. Non-pilot candidate with http:// or missing sourceUrl must fail validation.
        real_candidate = copy.deepcopy(core["candidates"][0])
        real_candidate["candidacyStatus"] = "declared"

        bad_http_pos = copy.deepcopy(positions)
        bad_http_pos["positions"]["d1"]["promises"][0]["sourceUrl"] = "http://insecure.example.fr/doc"
        http_errors = validate_positions_dict(bad_http_pos, candidate=real_candidate, core=core)
        self.assertTrue(any("https://" in err for err in http_errors))

        missing_url_pos = copy.deepcopy(positions)
        missing_url_pos["positions"]["d1"]["promises"][0].pop("sourceUrl", None)
        missing_url_errors = validate_positions_dict(
            missing_url_pos, candidate=real_candidate, core=core
        )
        self.assertTrue(any("mandatory https://" in err for err in missing_url_errors))

        bad_prog = {
            "schemaVersion": "2",
            "candidateId": first_cand_id,
            "measures": [
                {
                    "id": "m1",
                    "candidateId": first_cand_id,
                    "axisId": "services",
                    "subTheme": "Santé",
                    "title": "Mesure",
                    "summary": "Résumé",
                    "linkedDilemmaIds": ["d1"],
                    "sourceTitle": "Programme",
                    "sourceUrl": "http://bad.example.fr",
                    "status": "active",
                }
            ],
        }
        prog_errors = validate_program_dict(bad_prog, candidate=real_candidate, core=core)
        self.assertTrue(any("https://" in err for err in prog_errors))

        # 2. Invalid colorVar must fail validate_core_dict.
        bad_color_core = copy.deepcopy(core)
        bad_color_core["axes"][0]["colorVar"] = "Invalid_Color"
        color_errors = validate_core_dict(bad_color_core)
        self.assertTrue(any("colorVar" in err for err in color_errors))

        # 3. Invalid optionScores (out-of-range or primary != 100) must fail matrix validation.
        bad_matrix = copy.deepcopy(matrix)
        primary_opt = bad_matrix["entries"][first_cand_id]["d1"]["primaryOptionId"]
        bad_matrix["entries"][first_cand_id]["d1"]["optionScores"][primary_opt] = 90
        bad_matrix["entries"][first_cand_id]["d1"]["optionScores"]["d1_o2"] = 120
        matrix_errors = validate_scoring_matrix_dict(bad_matrix, core=core)
        self.assertGreaterEqual(len(matrix_errors), 2)

        # 4. Out-of-range candidate.axes and split scoring-matrix/positions mismatch must fail.
        bad_axes_core = copy.deepcopy(core)
        bad_axes_core["candidates"][0]["axes"]["services"] = 150
        axes_errors = validate_core_dict(bad_axes_core)
        self.assertTrue(any("axis 'services'" in err for err in axes_errors))

        with tempfile.TemporaryDirectory() as tmp:
            tmp_split = Path(tmp) / "split"
            shutil.copytree(SPLIT_DATASET_DIR, tmp_split)
            # Corrupt scoring-matrix confidence relative to positions.json -> mismatch error.
            m_path = tmp_split / "scoring-matrix.json"
            m_data = json.loads(m_path.read_text(encoding="utf-8"))
            m_data["entries"][first_cand_id]["d1"]["confidence"] = "low"
            m_path.write_text(json.dumps(m_data), encoding="utf-8")
            split_errors = validate_split_directory(tmp_split)
            self.assertTrue(any("Mismatch between scoring-matrix and positions.json" in e for e in split_errors))

        # 5. validate_split_directory rejects mismatched candidate.axes and un-normalized optionScores.
        with tempfile.TemporaryDirectory() as tmp:
            tmp_split = Path(tmp) / "split"
            shutil.copytree(SPLIT_DATASET_DIR, tmp_split)
            core_path = tmp_split / "core.json"
            c_data = json.loads(core_path.read_text(encoding="utf-8"))
            c_data["candidates"][0]["axes"]["services"] = 1
            core_path.write_text(json.dumps(c_data), encoding="utf-8")
            drift_axes_errors = validate_split_directory(tmp_split)
            self.assertTrue(any("axes['services']" in e and "recomputed axis" in e for e in drift_axes_errors))

        with tempfile.TemporaryDirectory() as tmp:
            tmp_split = Path(tmp) / "split"
            shutil.copytree(SPLIT_DATASET_DIR, tmp_split)
            m_path = tmp_split / "scoring-matrix.json"
            p_path = tmp_split / "candidates" / first_cand_id / "positions.json"
            m_data = json.loads(m_path.read_text(encoding="utf-8"))
            p_data = json.loads(p_path.read_text(encoding="utf-8"))
            # Perturb non-primary score in both matrix & positions so it fails normalization check.
            m_data["entries"][first_cand_id]["d1"]["optionScores"]["d1_o2"] = 99
            p_data["positions"]["d1"]["optionScores"]["d1_o2"] = 99
            m_path.write_text(json.dumps(m_data), encoding="utf-8")
            p_path.write_text(json.dumps(p_data), encoding="utf-8")
            norm_errors = validate_split_directory(tmp_split)
            self.assertTrue(any("optionScores" in e and "normalized" in e for e in norm_errors))

        # 6. Stance parity: compromise is active (requires primaryOptionId & scores), divided is inactive.
        bad_compromise = copy.deepcopy(positions)
        bad_compromise["positions"]["d1"]["stanceStatus"] = "compromise"
        bad_compromise["positions"]["d1"]["primaryOptionId"] = None
        bad_compromise["positions"]["d1"]["optionScores"] = {}
        comp_errors = validate_positions_dict(bad_compromise, core=core)
        self.assertTrue(any("compromise" in e and "primaryOptionId" in e for e in comp_errors))

        bad_divided = copy.deepcopy(positions)
        bad_divided["positions"]["d1"]["stanceStatus"] = "divided"
        div_errors = validate_positions_dict(bad_divided, core=core)
        self.assertTrue(any("divided" in e and "primaryOptionId=null" in e for e in div_errors))

    def test_verify_draft_anti_hallucination_and_metadata_injection(self) -> None:
        """Verify exact/fuzzy quote grounding, rejection of fabrications, and metadata overwrite."""
        chunk_text = (
            "Nous proposons de réguler l'installation des médecins dans les zones déjà sur-dotées "
            "afin de garantir l'accès aux soins dans chaque bassin de vie rural."
        )
        chunk = SourceChunk(
            chunk_id="doc_p1_c1",
            source_title="Programme Officiel 2027",
            source_type="program",
            source_date="2026-11-15",
            text=chunk_text,
            source_url="https://example.fr/programme-2027",
            archive_url="https://web.archive.org/web/20261115/https://example.fr/programme-2027",
            scrutin_ref="AN-17-scrutin-42",
        )
        chunks_by_id = {chunk.chunk_id: chunk}
        votes_by_ref = {
            "AN-17-scrutin-42": {
                "chamber": "assemblee_nationale",
                "scrutinRef": "AN-17-scrutin-42",
                "voteValue": "for",
                "attribution": "personal",
            }
        }

        # Exact match + forged LLM metadata must pass and overwrite metadata from SourceChunk.
        exact_quote = "réguler l'installation des médecins dans les zones déjà sur-dotées"
        draft_exact = {
            "candidateId": "test-cand",
            "dilemmaId": "d1",
            "optionScores": {"d1_o1": 100},
            "consistency": "gap_detected",
            "promises": [
                {
                    "chunkId": "doc_p1_c1",
                    "quote": f"« {exact_quote} »",
                    "summary": "Régulation ciblée de l'installation médicale.",
                    "sourceTitle": "FORGED TITLE",
                    "sourceDate": "1999-01-01",
                    "sourceType": "interview",
                    "sourceUrl": "http://evil.example/forged",
                }
            ],
            "practices": [],
        }
        res_exact = verify_draft(draft_exact, chunks_by_id, votes_by_ref=votes_by_ref)
        self.assertTrue(res_exact.passed)
        claim = res_exact.verified_draft["promises"][0]
        self.assertEqual(claim["sourceTitle"], "Programme Officiel 2027")
        self.assertEqual(claim["sourceDate"], "2026-11-15")
        self.assertEqual(claim["sourceType"], "program")
        self.assertEqual(claim["sourceUrl"], "https://example.fr/programme-2027")
        self.assertEqual(
            claim["archiveUrl"],
            "https://web.archive.org/web/20261115/https://example.fr/programme-2027",
        )
        self.assertEqual(claim["voteRecord"]["scrutinRef"], "AN-17-scrutin-42")
        self.assertEqual(
            chunk_text[claim["charStart"] : claim["charEnd"]],
            exact_quote,
        )
        # Disallowed root keys must be stripped with warnings.
        self.assertNotIn("optionScores", res_exact.verified_draft)
        self.assertNotIn("consistency", res_exact.verified_draft)
        self.assertTrue(len(res_exact.warnings) >= 2)

        # Fuzzy match (>= 0.95 similarity) must pass with charStart/charEnd and a warning.
        fuzzy_quote = (
            "Nous proposons de réguler l'installation des médecins dans les zones déjà sur-dotées "
            "afin de garantir l'accès aux soins dans chaque bassin de vie rurale."
        )
        draft_fuzzy = {
            "candidateId": "test-cand",
            "dilemmaId": "d1",
            "promises": [
                {
                    "chunkId": "doc_p1_c1",
                    "quote": fuzzy_quote,
                    "summary": "Accès aux soins en zone rurale.",
                }
            ],
            "practices": [],
        }
        res_fuzzy = verify_draft(draft_fuzzy, chunks_by_id)
        self.assertTrue(res_fuzzy.passed)
        fuzzy_claim = res_fuzzy.verified_draft["promises"][0]
        self.assertIsNotNone(fuzzy_claim["charStart"])
        self.assertIsNotNone(fuzzy_claim["charEnd"])
        self.assertTrue(any("fuzzy match" in w for w in res_fuzzy.warnings))
        # Verbatim integrity: fuzzy match stores the exact source slice, not the perturbed LLM string.
        self.assertEqual(
            fuzzy_claim["quote"],
            chunk_text[fuzzy_claim["charStart"] : fuzzy_claim["charEnd"]],
        )
        self.assertNotEqual(fuzzy_claim["quote"], fuzzy_quote)

        # Fabricated quote absent from chunk must fail verification.
        draft_fake = {
            "candidateId": "test-cand",
            "dilemmaId": "d1",
            "promises": [
                {
                    "chunkId": "doc_p1_c1",
                    "quote": "Suppression totale des impôts locaux dès 2027 pour tous les ménages.",
                    "summary": "Citation inventée.",
                }
            ],
            "practices": [],
        }
        res_fake = verify_draft(draft_fake, chunks_by_id)
        self.assertFalse(res_fake.passed)
        self.assertTrue(any("not grounded" in err for err in res_fake.errors))
        self.assertEqual(res_fake.verified_draft["promises"], [])

    def test_extract_with_gemini_mocked_no_temperature_real_options_no_scores(self) -> None:
        """Verify Gemini extraction omits temperature, sends real dilemma options, and forbids scores."""
        registry = load_dilemmas_registry(EDITORIAL_DIR / "registry" / "dilemmas.json")
        d1 = registry["d1"]
        real_options = [{"id": o["id"], "label": o["label"]} for o in d1["options"]]

        chunk = SourceChunk(
            chunk_id="real_c1",
            source_title="Programme Santé 2027",
            source_type="program",
            source_date="2026-11-20",
            text="Nous instaurons un conventionnement sélectif dans les zones sur-dotées.",
            source_url="https://example.fr/sante",
        )

        captured_config_kwargs: dict[str, object] = {}
        captured_generate_kwargs: dict[str, object] = {}

        def fake_generate_config(**kwargs: object) -> SimpleNamespace:
            captured_config_kwargs.update(kwargs)
            return SimpleNamespace(**kwargs)

        def fake_generate_content(**kwargs: object) -> SimpleNamespace:
            captured_generate_kwargs.update(kwargs)
            # Even if the model tries to smuggle optionScores/consistency, extract.py must strip them.
            payload = {
                "stanceStatus": "positioned",
                "suggestedPrimaryOptionId": real_options[0]["id"],
                "optionScores": {real_options[0]["id"]: 100},
                "consistency": "gap_detected",
                "promises": [
                    {
                        "chunkId": "real_c1",
                        "quote": "conventionnement sélectif dans les zones sur-dotées",
                        "summary": "Conventionnement sélectif ciblé.",
                    }
                ],
                "practices": [],
            }
            return SimpleNamespace(text=json.dumps(payload))

        fake_client_instance = SimpleNamespace(
            models=SimpleNamespace(generate_content=fake_generate_content)
        )
        fake_types = SimpleNamespace(GenerateContentConfig=fake_generate_config)
        fake_genai = SimpleNamespace(
            Client=lambda: fake_client_instance,
            types=fake_types,
        )
        fake_google = SimpleNamespace(genai=fake_genai)

        with patch.dict(
            sys.modules,
            {
                "google": fake_google,
                "google.genai": fake_genai,
                "google.genai.types": fake_types,
            },
        ):
            draft = extract_with_gemini(
                candidate_id="test-cand",
                dilemma_id="d1",
                dilemma_title=d1["title"],
                options=real_options,
                chunks=[chunk],
                dilemma_context=d1["context"],
                axis_id=d1["axisId"],
            )

        # Temperature must NEVER be passed (incompatible with Gemini 3.6+/3.8).
        self.assertNotIn("temperature", captured_config_kwargs)
        self.assertIn("response_json_schema", captured_config_kwargs)
        schema_str = json.dumps(captured_config_kwargs["response_json_schema"])
        self.assertNotIn("optionScores", schema_str)
        self.assertNotIn("consistency", schema_str)

        # Real dilemma options from editorial/registry/dilemmas.json must be in the prompt.
        prompt_sent = str(captured_generate_kwargs["contents"])
        for opt in real_options:
            self.assertIn(opt["id"], prompt_sent)
            self.assertIn(opt["label"], prompt_sent)
        self.assertNotIn("Option 1", prompt_sent)

        # Returned draft must remain unapproved and free of LLM-invented scores/consistency.
        self.assertFalse(draft["approved"])
        self.assertTrue(draft["verificationPassed"])
        self.assertNotIn("optionScores", draft)
        self.assertNotIn("consistency", draft)

    def test_open_data_connectors_offline_parsers(self) -> None:
        """Verify all 6 French open-data connector parsers deterministically offline."""
        # 1. Assemblée nationale: personal deputy vote + group majority fallback
        an_payload = {
            "scrutin": {
                "legislature": "17",
                "numero": "512",
                "dateScrutin": "2025-03-18",
                "titre": "Projet de loi de simplification de la vie économique",
                "ventilationVotes": {
                    "organe": {
                        "groupes": {
                            "groupe": [
                                {
                                    "organeRef": "PO845401",
                                    "vote": {
                                        "positionMajoritaire": "pour",
                                        "decompteNominatif": {
                                            "pours": {"votant": [{"acteurRef": "PA720100"}]},
                                            "contres": None,
                                        },
                                    },
                                },
                                {
                                    "organeRef": "PO845419",
                                    "vote": {
                                        "positionMajoritaire": "contre",
                                        "decompteNominatif": {},
                                    },
                                },
                            ]
                        }
                    }
                },
            }
        }
        an_personal = parse_assemblee_scrutin_json(
            an_payload, candidate_actor_id="PA720100", group_ref="PO845401"
        )
        self.assertEqual(len(an_personal), 1)
        self.assertEqual(an_personal[0]["voteRecord"]["attribution"], "personal")
        self.assertEqual(an_personal[0]["voteRecord"]["voteValue"], "for")

        an_group = parse_assemblee_scrutin_json(
            an_payload, candidate_actor_id="PA999999", group_ref="PO845419"
        )
        self.assertEqual(len(an_group), 1)
        self.assertEqual(an_group[0]["voteRecord"]["attribution"], "group_majority")
        self.assertEqual(an_group[0]["voteRecord"]["voteValue"], "against")

        # 2. Datan.fr CSV & JSON
        datan_csv = (
            "scrutin_num,legislature,dateScrutin,titre,vote,url\n"
            "120,17,2024-11-10,PLF 2025 recettes,pour,https://datan.fr/votes/legislature-17/vote_120\n"
            "99,15,2020-05-01,Hors fenêtre 2022-2027,contre,https://datan.fr/votes/legislature-15/vote_99\n"
        )
        datan_csv_claims = parse_datan_votes_csv(datan_csv)
        self.assertEqual(len(datan_csv_claims), 1)
        self.assertEqual(datan_csv_claims[0]["voteRecord"]["scrutinRef"], "AN-17-scrutin-120")

        datan_json_claims = parse_datan_votes_json(
            {"votes": [{"numero": "121", "date": "15/01/2025", "titre": "Test", "vote": "contre"}]}
        )
        self.assertEqual(len(datan_json_claims), 1)
        self.assertEqual(datan_json_claims[0]["sourceDate"], "2025-01-15")
        self.assertEqual(datan_json_claims[0]["voteRecord"]["voteValue"], "against")

        # 3. Sénat JSON & CSV
        senat_json = {
            "scrutins": [
                {"senateurId": "S001", "numero": "45", "date": "2024-06-12", "intitule": "Loi agricole", "vote": "pour"},
                {"senateurId": "S002", "numero": "45", "date": "2024-06-12", "intitule": "Loi agricole", "vote": "contre"},
            ]
        }
        senat_claims = parse_senat_scrutins_json(senat_json, senator_id="S001")
        self.assertEqual(len(senat_claims), 1)
        self.assertEqual(senat_claims[0]["voteRecord"]["chamber"], "senat")
        self.assertEqual(senat_claims[0]["voteRecord"]["voteValue"], "for")

        senat_csv = "numero,date,intitule,vote\n88,2025-02-01,Texte énergie,abstention\n"
        self.assertEqual(parse_senat_scrutins_csv(senat_csv)[0]["voteRecord"]["voteValue"], "abstain")

        # 4. Parlement européen / HowTheyVote JSON & CSV
        ep_json = {
            "results": [
                {"id": "17001", "mep_id": "MEP1", "timestamp": "2024-10-20T11:00:00Z", "display_title": "Pacte vert", "position": "FOR"},
                {"id": "17002", "mep_id": "MEP2", "timestamp": "2024-10-20T11:00:00Z", "display_title": "Pacte vert", "position": "AGAINST"},
            ]
        }
        ep_claims = parse_europarl_votes_json(ep_json, mep_id="MEP1")
        self.assertEqual(len(ep_claims), 1)
        self.assertEqual(ep_claims[0]["voteRecord"]["chamber"], "parlement_europeen")
        self.assertEqual(ep_claims[0]["voteRecord"]["scrutinRef"], "EP-17001")

        ep_csv = "id,date,title,position\n17003,2025-04-02,Budget UE,-\n"
        self.assertEqual(parse_europarl_votes_csv(ep_csv)[0]["voteRecord"]["voteValue"], "against")

        # 5. Conseil constitutionnel parrainages CSV & JSON
        rows = ["Candidat;Département;Date de publication"]
        for idx in range(505):
            dept = f"{(idx % 35) + 1:02d}"
            rows.append(f"Candidate Test;{dept};2027-03-01")
        parr_csv = parse_parrainages_csv("\n".join(rows))
        self.assertEqual(parr_csv["Candidate Test"]["endorsementsCount"], 505)
        self.assertEqual(parr_csv["Candidate Test"]["departmentsCount"], 35)
        self.assertTrue(parr_csv["Candidate Test"]["meets500Threshold"])

        parr_json = parse_parrainages_json(
            {"candidates": [{"candidat": "Autre", "count": 120, "departments": 18, "date": "2027-02-20"}]}
        )
        self.assertFalse(parr_json["Autre"]["meets500Threshold"])

        # 6. Vie-publique.fr RSS & HTML
        rss_xml = """<?xml version="1.0" encoding="UTF-8"?>
        <rss version="2.0"><channel>
          <item>
            <title>Déclaration sur la réindustrialisation</title>
            <link>https://www.vie-publique.fr/discours/12345</link>
            <pubDate>Tue, 10 Nov 2026 10:00:00 +0100</pubDate>
            <description>&lt;p&gt;Nous soutenons la relocalisation industrielle.&lt;/p&gt;</description>
          </item>
        </channel></rss>"""
        vp_rss = parse_vie_publique_rss(rss_xml)
        self.assertEqual(len(vp_rss), 1)
        self.assertEqual(vp_rss[0]["sourceDate"], "2026-11-10")
        self.assertEqual(vp_rss[0]["sourceUrl"], "https://www.vie-publique.fr/discours/12345")

        vp_html_doc = """<html><head>
          <title>Discours de politique générale</title>
          <meta property="article:published_time" content="2026-10-05T09:30:00Z" />
        </head><body>
          <nav>Menu ignoré</nav>
          <p>Priorité à l'école et aux services publics de proximité.</p>
        </body></html>"""
        vp_html = parse_vie_publique_html(
            vp_html_doc, url="https://www.vie-publique.fr/discours/999"
        )
        self.assertIsNotNone(vp_html)
        assert vp_html is not None
        self.assertEqual(vp_html["sourceDate"], "2026-10-05")
        self.assertIn("services publics", vp_html["quote"])

    def test_compile_split_dataset_recalculates_axes_normalizes_scores_and_reports_all_errors(self) -> None:
        """Verify export.py produces 3-tier split output, recalculates axes, normalizes scores, and reports all errors."""
        with tempfile.TemporaryDirectory() as tmp:
            tmp_editorial = Path(tmp) / "editorial"
            tmp_split = Path(tmp) / "split"
            shutil.copytree(EDITORIAL_DIR, tmp_editorial)

            # Corrupt candidate.axes on purpose and remove all approved positions on 'institutions'
            # for territoires-indep to verify export.py recalculates axes and emits None when 0 positioned.
            cands_path = tmp_editorial / "registry" / "candidates.json"
            cands = json.loads(cands_path.read_text(encoding="utf-8"))
            for cand in cands:
                cand["axes"] = {k: 0 for k in cand["axes"]}
            cands_path.write_text(json.dumps(cands, ensure_ascii=False, indent=2), encoding="utf-8")

            dilemmas = json.loads(
                (tmp_editorial / "registry" / "dilemmas.json").read_text(encoding="utf-8")
            )
            inst_ids = [d["id"] for d in dilemmas if d["axisId"] == "institutions"]
            for d_id in inst_ids:
                p = tmp_editorial / "approved" / "territoires-indep" / f"{d_id}.json"
                if p.exists():
                    p.unlink()

            manifest = compile_split_dataset(
                tmp_editorial,
                tmp_split,
                dataset_version="2027.0-test.1",
                generated_at="2026-12-06",
            )
            self.assertEqual(manifest["datasetVersion"], "2027.0-test.1")
            self.assertEqual(manifest["generatedAt"], "2026-12-06")
            self.assertTrue((tmp_split / "manifest.json").exists())
            self.assertTrue((tmp_split / "core.json").exists())
            self.assertTrue((tmp_split / "scoring-matrix.json").exists())

            # Verify --check passes when matching and fails on drift without modifying disk.
            self.assertEqual(
                check_split_drift(
                    tmp_editorial,
                    tmp_split,
                    dataset_version="2027.0-test.1",
                    generated_at="2026-12-06",
                ),
                [],
            )
            self.assertEqual(
                export_main(
                    [
                        "--editorial-dir",
                        str(tmp_editorial),
                        "--out",
                        str(tmp_split),
                        "--version",
                        "2027.0-test.1",
                        "--date",
                        "2026-12-06",
                        "--check",
                    ]
                ),
                0,
            )

            # Verify stance parity in export.py (compromise active vs divided inactive) and stripping of internal keys.
            comp_file = tmp_editorial / "approved" / "gauche-rupture" / "d1.json"
            comp_raw = json.loads(comp_file.read_text(encoding="utf-8"))
            comp_raw["stanceStatus"] = "compromise"
            comp_raw["promises"][0]["chunkId"] = "internal_c1"
            comp_raw["promises"][0]["charStart"] = 0
            comp_raw["promises"][0]["charEnd"] = 10
            comp_raw["promises"][0]["autoVerificationStatus"] = "verified"
            comp_file.write_text(json.dumps(comp_raw, ensure_ascii=False, indent=2), encoding="utf-8")

            div_file = tmp_editorial / "approved" / "gauche-rupture" / "d6.json"
            div_raw = json.loads(div_file.read_text(encoding="utf-8"))
            div_raw["stanceStatus"] = "divided"
            div_file.write_text(json.dumps(div_raw, ensure_ascii=False, indent=2), encoding="utf-8")

            # Existing tmp_split should now report drift under --check before recompiling.
            self.assertEqual(
                export_main(
                    [
                        "--editorial-dir",
                        str(tmp_editorial),
                        "--out",
                        str(tmp_split),
                        "--version",
                        "2027.0-test.1",
                        "--date",
                        "2026-12-06",
                        "--check",
                    ]
                ),
                1,
            )

            compile_split_dataset(
                tmp_editorial,
                tmp_split,
                dataset_version="2027.0-test.1",
                generated_at="2026-12-06",
            )
            gauche_pos_out = json.loads(
                (tmp_split / "candidates" / "gauche-rupture" / "positions.json").read_text(
                    encoding="utf-8"
                )
            )["positions"]
            self.assertEqual(gauche_pos_out["d1"]["stanceStatus"], "compromise")
            self.assertIsNotNone(gauche_pos_out["d1"]["primaryOptionId"])
            for internal_key in ("chunkId", "chunk_id", "charStart", "charEnd", "autoVerificationStatus"):
                self.assertNotIn(internal_key, gauche_pos_out["d1"]["promises"][0])

            self.assertEqual(gauche_pos_out["d6"]["stanceStatus"], "divided")
            self.assertIsNone(gauche_pos_out["d6"]["primaryOptionId"])
            self.assertEqual(gauche_pos_out["d6"]["optionScores"], {})

            compiled_core = json.loads((tmp_split / "core.json").read_text(encoding="utf-8"))
            compiled_matrix = json.loads(
                (tmp_split / "scoring-matrix.json").read_text(encoding="utf-8")
            )

            gauche = next(c for c in compiled_core["candidates"] if c["id"] == "gauche-rupture")
            self.assertGreater(gauche["axes"]["services"], 0)
            # d1 (compromise) counts as active; d6 (divided) does not -> 29/30 positionedCount.
            self.assertEqual(gauche["coverageStats"]["positionedCount"], 29)

            terr = next(c for c in compiled_core["candidates"] if c["id"] == "territoires-indep")
            self.assertIsNone(terr["axes"]["institutions"])

            # Verify max-distance normalization (exact match = 100, furthest = 0) across all active entries.
            for c_id, d_map in compiled_matrix["entries"].items():
                pos_file = tmp_split / "candidates" / c_id / "positions.json"
                prog_file = tmp_split / "candidates" / c_id / "program.json"
                self.assertTrue(pos_file.exists())
                self.assertTrue(prog_file.exists())
                for d_id, entry in d_map.items():
                    if entry["stanceStatus"] in ("positioned", "compromise"):
                        scores = entry["optionScores"]
                        self.assertEqual(scores[entry["primaryOptionId"]], 100)
                        self.assertEqual(min(scores.values()), 0)

            # Verify single dilemma helper matches formula directly.
            d1 = dilemmas[0]
            computed = compute_option_scores_for_position(d1, d1["options"][1]["id"])
            self.assertEqual(computed[d1["options"][1]["id"]], 100)
            self.assertEqual(min(computed.values()), 0)

            # Verify full multi-error reporting (not truncated to errors[0]).
            bad_reg_axes = tmp_editorial / "registry" / "axes.json"
            axes_data = json.loads(bad_reg_axes.read_text(encoding="utf-8"))
            axes_data[0]["colorVar"] = "NOT_VALID"
            axes_data[1]["leftPole"] = ""
            bad_reg_axes.write_text(json.dumps(axes_data, ensure_ascii=False), encoding="utf-8")

            with self.assertRaises(ValueError) as ctx:
                compile_split_dataset(tmp_editorial, Path(tmp) / "broken_split")
            err_msg = str(ctx.exception)
            self.assertIn("colorVar", err_msg)
            self.assertIn("leftPole", err_msg)

    def test_merge_approved_drafts_ignores_unapproved(self) -> None:
        """Verify legacy v1 merge_approved_drafts skips drafts with approved=False."""
        if not FRONTEND_DATASET.exists():
            self.skipTest("Legacy v1 dataset file not present")
        base = json.loads(FRONTEND_DATASET.read_text(encoding="utf-8"))
        chunks = ingest_markdown_file(SAMPLE_MD)
        draft = extract_mock("central-ref", "d1", chunks)

        with tempfile.TemporaryDirectory() as tmp:
            unapproved_path = Path(tmp) / "unapproved.json"
            unapproved_path.write_text(json.dumps(draft), encoding="utf-8")

            merged_skip = merge_approved_drafts(base, [unapproved_path])
            self.assertEqual(merged_skip, base)

            draft["approved"] = True
            draft["position"]["promise"]["summary"] = "Updated approved summary"
            approved_path = Path(tmp) / "approved.json"
            approved_path.write_text(json.dumps(draft), encoding="utf-8")

            merged_apply = merge_approved_drafts(base, [approved_path])
            central = next(c for c in merged_apply["candidates"] if c["id"] == "central-ref")
            self.assertEqual(
                central["positions"]["d1"]["promise"]["summary"],
                "Updated approved summary",
            )
            self.assertEqual(validate_dataset_dict(merged_apply), [])


if __name__ == "__main__":
    unittest.main()
