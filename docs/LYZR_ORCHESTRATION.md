# BhoomiAI Multi-Agent Orchestration with Lyzr Agent Studio

BhoomiAI uses a **Manager + 3 Specialist Workers** orchestration pattern on top of **Lyzr Agent Studio** while strictly preserving the core safety rule: **Rules Decide, Lyzr Explains**.

## Architecture

```
Active BhoomiAI Case + Deterministic R1-R16 Findings
                       │
                       ▼
     BhoomiAI Case Orchestrator (Manager)
     • Enforces statutory & abstention guardrails
     • Maintains session memory per case/persona
        ┌──────────────┼──────────────┐
        ▼              ▼              ▼
  Kisan Sahayaka   Karnataka Law   Banker LSR &
  (Kannada/Hindi/  & R1-R16 Audit  Remedy Drafter
   Plain English)  (Citations)     (Form 21/NOC)
                       │
                       ▼
        Connected Frontend Hub (/lyzr)
```

- **Backend Orchestrator:** [`../backend/app/services/lyzr_orchestrator.py`](../backend/app/services/lyzr_orchestrator.py)
- **FastAPI Router:** [`../backend/app/api/routers/lyzr.py`](../backend/app/api/routers/lyzr.py) (`GET /api/lyzr/status`, `POST /api/lyzr/provision`, `POST /api/lyzr/orchestrate`)
- **CLI Setup Script:** [`../backend/scripts/setup_lyzr_agents.py`](../backend/scripts/setup_lyzr_agents.py)
- **Webpage Integration:** [`../webapp/src/pages/LyzrAgentsPage.tsx`](../webapp/src/pages/LyzrAgentsPage.tsx) (`/#/lyzr` / `Lyzr AI` header button)

---

## Using Your \$100 Lyzr Hackathon Credits (3-Step Setup)

### Option A: Directly From the Live Webpage (`Lyzr AI` Button)
1. Open `/#/lyzr` (click the **`Lyzr AI`** pill in the top header bar).
2. Click **`Connect $100 Lyzr Credits`** and paste your `LYZR_API_KEY` from [studio.lyzr.ai](https://studio.lyzr.ai/).
   *(The key is kept only in browser `sessionStorage` and cleared automatically when you close the tab.)*
3. Click **`Auto-Provision 4 Agents in Lyzr`** to create the Manager + 3 Workers in one click, then run any of the **One-Click Orchestration Playbooks**.

### Option B: Provision Once via Backend CLI (Recommended for Hosted Demo / Render)
1. Run the provisioning script locally:
   ```bash
   LYZR_API_KEY=sk-your-key PYTHONPATH=backend python3 backend/scripts/setup_lyzr_agents.py
   ```
2. Copy the printed `LYZR_API_KEY` and `LYZR_*_AGENT_ID` lines into `.env` (or Render Environment Variables).
3. Start FastAPI (`PYTHONPATH=backend uvicorn app.main:app --port 8000`) and Vite (`cd webapp && npm run dev`).

---

## Stretching \$100 Credits Safely
- **Use fast models:** The default configuration uses `gpt-4o-mini` / `gemini-2.0-flash`, keeping multi-agent queries low-cost so \$100 covers thousands of judge & pilot runs.
- **Deterministic pre-filtering:** Rules `R1–R16`, charge release matching, and `<3` comparable valuation abstention execute in local Python before Lyzr is called.
- **Graceful preview fallback:** Whenever no key is attached, `/api/lyzr/orchestrate` and `staticDemoApi.ts` return deterministic case-grounded explanations using the exact same trace contract.
