"""Provision the 4 BhoomiAI agents (Manager + 3 Workers) inside Lyzr Agent Studio.

Usage:
    LYZR_API_KEY=sk-... PYTHONPATH=backend python3 backend/scripts/setup_lyzr_agents.py
"""

import os
import sys

from app.services.lyzr_orchestrator import call_lyzr_chat, provision_lyzr_agents


def main() -> int:
    api_key = (os.environ.get("LYZR_API_KEY") or "").strip()
    if not api_key:
        print("ERROR: Set LYZR_API_KEY in your environment before running this script.", file=sys.stderr)
        return 1

    provider_id = os.environ.get("LYZR_PROVIDER_ID", "OpenAI")
    model = os.environ.get("LYZR_MODEL", "gpt-4o-mini")
    cred_id = os.environ.get("LYZR_LLM_CREDENTIAL_ID", "lyzr_openai")

    print(f"Provisioning 4 BhoomiAI agents in Lyzr Agent Studio (provider={provider_id}, model={model})...")
    result = provision_lyzr_agents(
        api_key=api_key,
        provider_id=provider_id,
        model=model,
        llm_credential_id=cred_id,
    )

    print("\nProvisioning succeeded! Add these lines to your .env:\n")
    print(f"LYZR_API_KEY={api_key}")
    print(result["env_snippet"])

    print("Running smoke ping against Manager Agent...")
    ping = call_lyzr_chat(
        api_key=api_key,
        agent_id=result["manager_agent_id"],
        message="Reply with OK if BhoomiAI Case Orchestrator is ready.",
        session_id="bhoomi-setup-smoke",
    )
    print("Manager reply:", ping["text"][:200])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
