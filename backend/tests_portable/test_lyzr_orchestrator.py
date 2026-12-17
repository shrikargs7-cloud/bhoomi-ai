import sys
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.services.lyzr_orchestrator import (  # noqa: E402
    build_case_context_prompt,
    orchestrate_case_query,
    provision_lyzr_agents,
    route_orchestration_plan,
)


SAMPLE_CASE = {
    "case_id": "BHOOMI-DEMO-001",
    "survey_number": "84/1",
    "village": "Ramanagara Rural",
    "hobli": "Bidadi",
    "taluk": "Ramanagara",
    "district": "Ramanagara",
    "status": "ready_for_review",
    "documents": [
        {
            "filename": "RTC_Form16_2023.pdf",
            "doc_type": "RTC",
            "extracted_fields": [
                {
                    "field_name": "column_11_encumbrance",
                    "original_text": "Crop Loan Rs. 1,50,000 Canara Bank Bidadi Ref: MR/2019-20/41",
                }
            ],
        }
    ],
    "discrepancies": [
        {
            "rule_id": "R1",
            "rule_name": "Deceased Owner in Current Record",
            "severity": "Requires professional review",
            "review_status": "pending",
            "explanation": "Ramachandrappa died in 2016 but still appears in 2023 RTC.",
            "suggested_next_step": "Submit Form 21 for Pauti Khata inheritance mutation.",
            "evidence_refs": [
                {
                    "document_id": "doc-1",
                    "document_name": "RTC_Form16_2023.pdf",
                    "page": 1,
                    "original_text": "Sri Ramachandrappa",
                }
            ],
        }
    ],
}


class LyzrOrchestratorTests(unittest.TestCase):
    def test_route_intent_selection(self):
        self.assertEqual(
            route_orchestration_plan("Give a complete full case briefing", "banker", "en"),
            ["legal", "remedy", "kisan"],
        )
        self.assertEqual(
            route_orchestration_plan("Explain in simple words for farmer", "farmer", "kn"),
            ["kisan"],
        )
        self.assertEqual(
            route_orchestration_plan("Check KLR Section 128 statutory rule", "auditor", "en"),
            ["legal"],
        )
        self.assertEqual(
            route_orchestration_plan("Prepare Banker LSR and Form 21 checklist", "banker", "en"),
            ["remedy"],
        )

    def test_context_prompt_redacts_pii_and_preserves_citations(self):
        ctx = build_case_context_prompt(
            SAMPLE_CASE,
            query="My Aadhaar 1234 5678 9012 and key sk-secret1234567890",
            persona="farmer",
            language="en",
        )
        self.assertIn("[REDACTED-ID]", ctx["context_text"])
        self.assertIn("[REDACTED-KEY]", ctx["context_text"])
        self.assertNotIn("1234 5678 9012", ctx["context_text"])
        self.assertEqual(len(ctx["citations"]), 1)
        self.assertEqual(ctx["citations"][0]["rule_id"], "R1")

    def test_local_preview_fallback_kannada(self):
        out = orchestrate_case_query(
            case_payload=SAMPLE_CASE,
            query="Explain my RTC problem in Kannada",
            persona="farmer",
            language="kn",
        )
        self.assertEqual(out["mode"], "local_preview")
        self.assertIn("kisan", out["routed_workers"])
        self.assertIn("Survey 84/1", out["reply"])
        self.assertTrue(len(out["trace"]) >= 2)

    def test_mocked_live_manager_and_worker_inference(self):
        calls = []

        def fake_http(url, method, api_key, payload):
            calls.append((url, payload.get("agent_id")))
            if payload.get("agent_id") == "mgr-1":
                return {"response": "Manager synthesis: File Form 21 u/s 128 KLR Act.", "session_id": payload["session_id"]}
            return {"response": f"Worker {payload.get('agent_id')} analysis complete."}

        out = orchestrate_case_query(
            case_payload=SAMPLE_CASE,
            query="Prepare Banker LSR and Form 21 checklist",
            persona="banker",
            language="en",
            api_key_override="sk-test-lyzr-123456",
            manager_agent_id_override="mgr-1",
            worker_agent_ids_override={"remedy": "rem-1"},
            http_client=fake_http,
        )
        self.assertEqual(out["mode"], "lyzr_live")
        self.assertIn("Manager synthesis", out["reply"])
        self.assertEqual([c[1] for c in calls], ["rem-1", "mgr-1"])
        self.assertEqual([t["agent"] for t in out["trace"]], ["manager", "remedy"])

    def test_mocked_provision_agents(self):
        counter = {"n": 0}

        def fake_provision(url, method, api_key, payload):
            counter["n"] += 1
            return {"agent_id": f"agent-{counter['n']}"}

        res = provision_lyzr_agents(api_key="sk-test-lyzr-123456", http_client=fake_provision)
        self.assertEqual(res["status"], "provisioned")
        self.assertEqual(res["manager_agent_id"], "agent-4")
        self.assertEqual(
            res["worker_agent_ids"],
            {"kisan": "agent-1", "legal": "agent-2", "remedy": "agent-3"},
        )


if __name__ == "__main__":
    unittest.main()
