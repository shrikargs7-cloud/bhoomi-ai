import type {
  CaseSummaryItem,
  ComparableItem,
  GeoJsonResponse,
  LandCase,
  LegalQueryResponse,
  LegalSourceItem,
  OwnershipGraphResponse,
  ValuationResponse,
} from '../types/bhoomi';

const BASE = import.meta.env.BASE_URL || '/';

const KANNADA_DIGITS: Record<string, string> = {
  '೦': '0',
  '೧': '1',
  '೨': '2',
  '೩': '3',
  '೪': '4',
  '೫': '5',
  '೬': '6',
  '೭': '7',
  '೮': '8',
  '೯': '9',
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function normalizeKannadaNumerals(raw: string): string {
  return raw.replace(/[೦-೯]/g, (ch) => KANNADA_DIGITS[ch] ?? ch);
}

function parseExtentToAcres(raw: string): number {
  const s = normalizeKannadaNumerals(raw).trim().toLowerCase();
  if (!s) return 0;
  // Format like "2-14" or "2-14-0" (Acres-Guntas[-Annas])
  const dashMatch = s.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?$/);
  if (dashMatch) {
    const ac = parseFloat(dashMatch[1]);
    const gt = parseFloat(dashMatch[2]);
    const an = dashMatch[3] ? parseFloat(dashMatch[3]) : 0;
    return ac + gt / 40 + an / 640;
  }
  const acGt = s.match(/(\d+(?:\.\d+)?)\s*(?:ac|acre|acres)\D+(\d+(?:\.\d+)?)\s*(?:gt|gunta|guntas)/);
  if (acGt) return parseFloat(acGt[1]) + parseFloat(acGt[2]) / 40;
  const ha = s.match(/(\d+(?:\.\d+)?)\s*(?:ha|hectare|hectares)/);
  if (ha) return parseFloat(ha[1]) * 2.47105;
  const gtOnly = s.match(/(\d+(?:\.\d+)?)\s*(?:gt|gunta|guntas)/);
  if (gtOnly) return parseFloat(gtOnly[1]) / 40;
  const cents = s.match(/(\d+(?:\.\d+)?)\s*(?:cent|cents)/);
  if (cents) return parseFloat(cents[1]) / 100;
  const num = s.match(/(\d+(?:\.\d+)?)/);
  return num ? parseFloat(num[1]) : 0;
}

function formatExtent(acres: number): string {
  const totalGuntas = Math.round(acres * 40 * 100) / 100;
  const ac = Math.floor(totalGuntas / 40);
  const gt = Math.round((totalGuntas - ac * 40) * 100) / 100;
  const gtStr = Number.isInteger(gt) ? String(gt) : gt.toFixed(1);
  return `${ac}-${gtStr} (${ac} acres ${gtStr} guntas)`;
}

function recomputeValuation(base: ValuationResponse): ValuationResponse {
  const comps = base.comparables || [];
  const verified = comps.filter((c) => c.verified);
  const subjectAcres = base.subject_extent_acres || 0;
  if (verified.length < 3 || subjectAcres <= 0) {
    return {
      ...base,
      abstained: true,
      verified_count: verified.length,
      total_count: comps.length,
      min_price_per_acre_inr: null,
      median_price_per_acre_inr: null,
      max_price_per_acre_inr: null,
      estimated_range_inr: null,
      message: `Abstaining: Only ${verified.length} verified comparable sale(s) supplied. Minimum 3 verified comparable transactions required to prevent speculative valuation.`,
    };
  }
  const rates = verified.map((c) => c.price_per_acre_inr).sort((a, b) => a - b);
  const minR = rates[0];
  const maxR = rates[rates.length - 1];
  const mid = Math.floor(rates.length / 2);
  const medR = rates.length % 2 === 1 ? rates[mid] : (rates[mid - 1] + rates[mid]) / 2;
  return {
    ...base,
    abstained: false,
    verified_count: verified.length,
    total_count: comps.length,
    min_price_per_acre_inr: Math.round(minR),
    median_price_per_acre_inr: Math.round(medR),
    max_price_per_acre_inr: Math.round(maxR),
    estimated_range_inr: [Math.round(minR * subjectAcres), Math.round(maxR * subjectAcres)],
    message: `Comparable baseline computed from ${verified.length} verified transactions across ${subjectAcres.toFixed(2)} acres.`,
  };
}

interface SnapshotStore {
  casesList: CaseSummaryItem[];
  casesById: Record<string, LandCase>;
  valuationById: Record<string, ValuationResponse>;
  valuationDemoById: Record<string, ValuationResponse>;
  ownershipById: Record<string, OwnershipGraphResponse>;
  gisById: Record<string, GeoJsonResponse>;
  gisDemoById: Record<string, GeoJsonResponse>;
  evaluation: unknown;
  reviewerQueue: unknown;
  legalSources: LegalSourceItem[];
}

let storePromise: Promise<SnapshotStore> | null = null;
let storeInstance: SnapshotStore | null = null;

async function fetchSnap<T>(relPath: string): Promise<T> {
  const res = await fetch(`${BASE}demo-snapshot/${relPath}`);
  if (!res.ok) throw new Error(`Missing demo snapshot asset: ${relPath}`);
  return res.json() as Promise<T>;
}

async function initStore(forceReload = false): Promise<SnapshotStore> {
  if (storeInstance && !forceReload) return storeInstance;
  if (!storePromise || forceReload) {
    storePromise = (async () => {
      const [casesList, evaluation, reviewerQueue, legalSources] = await Promise.all([
        fetchSnap<CaseSummaryItem[]>('cases.json'),
        fetchSnap<unknown>('evaluation.json'),
        fetchSnap<unknown>('reviewer_queue.json'),
        fetchSnap<LegalSourceItem[]>('legal_sources.json'),
      ]);

      const casesById: Record<string, LandCase> = {};
      const valuationById: Record<string, ValuationResponse> = {};
      const valuationDemoById: Record<string, ValuationResponse> = {};
      const ownershipById: Record<string, OwnershipGraphResponse> = {};
      const gisById: Record<string, GeoJsonResponse> = {};
      const gisDemoById: Record<string, GeoJsonResponse> = {};

      await Promise.all(
        casesList.map(async (c) => {
          const cid = c.case_id;
          const [cData, val, valDemo, own, gis, gisDemo] = await Promise.all([
            fetchSnap<LandCase>(`case_${cid}.json`),
            fetchSnap<ValuationResponse>(`valuation_${cid}.json`),
            fetchSnap<ValuationResponse>(`valuation_demo_${cid}.json`),
            fetchSnap<OwnershipGraphResponse>(`ownership_${cid}.json`),
            fetchSnap<GeoJsonResponse>(`gis_${cid}.json`),
            fetchSnap<GeoJsonResponse>(`gis_demo_${cid}.json`),
          ]);
          casesById[cid] = cData;
          valuationById[cid] = val;
          valuationDemoById[cid] = valDemo;
          ownershipById[cid] = own;
          gisById[cid] = gis;
          gisDemoById[cid] = gisDemo;
        })
      );

      storeInstance = {
        casesList,
        casesById,
        valuationById,
        valuationDemoById,
        ownershipById,
        gisById,
        gisDemoById,
        evaluation,
        reviewerQueue,
        legalSources,
      };
      return storeInstance;
    })();
  }
  return storePromise;
}

function queryLegalStatic(sources: LegalSourceItem[], query: string): LegalQueryResponse {
  const q = query.trim().toLowerCase();
  const stop = new Set(['what', 'when', 'does', 'the', 'for', 'and', 'with', 'how', 'under', 'karnataka', 'land']);
  const tokens = q.split(/[^a-z0-9]+/).filter((t) => t.length >= 2 && !stop.has(t));
  const scored = sources
    .map((s) => {
      const hay = `${s.title} ${s.section} ${s.summary}`.toLowerCase();
      const score = tokens.reduce((acc, tok) => acc + (hay.includes(tok) ? 1 : 0), 0);
      return { s, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return {
      abstained: true,
      explanation:
        'Abstaining from legal interpretation: no curated statutory source in the local repository matched your specific query with high confidence.',
      jurisdiction: 'Karnataka (India)',
      source: null,
      section_or_page: null,
      retrieval_date: '2026-11-19',
      limitations: 'Curated statutory reference lookup only — not legal advice.',
      referral: 'Consult a licensed Karnataka land title advocate before property transfer or loan execution.',
      matched_sources: [],
    };
  }
  const top = scored.slice(0, 3).map((x) => x.s);
  return {
    abstained: false,
    explanation: top.map((item) => `[${item.title} — ${item.section}] ${item.summary}`).join(' '),
    jurisdiction: top[0].jurisdiction,
    source: top[0].title,
    section_or_page: top[0].section,
    retrieval_date: top[0].retrieval_date,
    limitations: 'Static curated statutory reference summary — does not replace advocates or revenue officials.',
    referral: 'Verify original Karnataka Gazette / Tahasildar orders with panel counsel.',
    matched_sources: top,
  };
}

export async function staticDemoFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const cleanPath = path.split('?')[0];
  const method = (init.method || 'GET').toUpperCase();

  // Direct static PNG preview proxy
  const pageMatch = cleanPath.match(/^\/documents\/([^/]+)\/page\/(\d+)$/);
  if (pageMatch && method === 'GET') {
    const [, docId, page] = pageMatch;
    return fetch(`${BASE}demo-snapshot/pages/${encodeURIComponent(docId)}_p${page}.png`);
  }

  const store = await initStore();
  const bodyObj =
    typeof init.body === 'string'
      ? (() => {
          try {
            return JSON.parse(init.body);
          } catch {
            return {};
          }
        })()
      : {};

  if (cleanPath === '/health' && method === 'GET') {
    return jsonResponse({ status: 'ok', app: 'BhoomiAI', mode: 'static_demo' });
  }
  if (cleanPath === '/cases' && method === 'GET') {
    return jsonResponse(store.casesList);
  }
  if (cleanPath === '/cases/reset-demo' && method === 'POST') {
    const fresh = await initStore(true);
    return jsonResponse({ status: 'reset', cases: fresh.casesList });
  }
  if (cleanPath === '/evaluation/run' && method === 'GET') {
    return jsonResponse(store.evaluation);
  }
  if (cleanPath === '/reviewer/queue' && method === 'GET') {
    return jsonResponse(store.reviewerQueue);
  }
  if (cleanPath === '/legal/sources' && method === 'GET') {
    return jsonResponse(store.legalSources);
  }
  if (cleanPath === '/legal/query' && method === 'POST') {
    return jsonResponse(queryLegalStatic(store.legalSources, bodyObj.query || ''));
  }

  // Lyzr Agent Studio Multi-Agent Orchestration (static preview + optional browser session live key)
  const LYZR_AGENTS_META = [
    {
      key: 'manager',
      name: 'BhoomiAI Case Orchestrator (Manager)',
      role: 'Multi-Agent Supervisor & Evidence Guardrail Coordinator',
      goal: 'Route queries across specialist workers and enforce Rules Decide, LLMs Explain guardrails.',
      specialty: 'Routing, Worker Synthesis, Human-Gate Reminders',
      configured_agent_id: null,
    },
    {
      key: 'kisan',
      name: 'BhoomiAI Kisan Sahayaka (Farmer Guide)',
      role: 'Plain-Language Rural Family & Kannada/Hindi Guide',
      goal: 'Translate findings into clear Kannada, Hindi, or simple English steps with zero jargon.',
      specialty: 'Kannada & Hindi Explainers, Zero Legal Jargon',
      configured_agent_id: null,
    },
    {
      key: 'legal',
      name: 'BhoomiAI Karnataka Land Law & Rule Auditor',
      role: 'Deterministic Rule (R1-R16) & Statutory Grounding Specialist',
      goal: 'Map flagged rules strictly to documentary citations and KLR/HSA/TPA sections.',
      specialty: 'R1-R16 Audit, Documentary Citations, KLR/HSA Grounding',
      configured_agent_id: null,
    },
    {
      key: 'remedy',
      name: 'BhoomiAI Banker LSR & Remedy Drafter',
      role: 'Credit Pre-Sanction Checklist, LTV Risk & Form 21 Drafter',
      goal: 'Produce structured Form 21 / Bank NOC checklists and Banker LSR summaries.',
      specialty: 'Form 21 Checklists, Column 11 NOCs, Banker LSR Memos',
      configured_agent_id: null,
    },
  ];

  if (cleanPath === '/lyzr/status' && method === 'GET') {
    return jsonResponse({
      mode: 'local_preview',
      api_key_configured: false,
      base_url: 'https://agent-prod.studio.lyzr.ai',
      model: 'gpt-4o-mini',
      provider_id: 'OpenAI',
      manager_agent_id: null,
      worker_agent_ids: { kisan: null, legal: null, remedy: null },
      agents: LYZR_AGENTS_META,
      credit_tips: [
        'Default model gpt-4o-mini / gemini-2.0-flash keeps average queries under $0.004 per run.',
        'Configure LYZR_API_KEY and Agent IDs securely via backend .env for live server-side inference.',
        'Deterministic rules (R1-R16) run locally first — Lyzr only explains verified evidence.',
      ],
    });
  }

  if (cleanPath === '/lyzr/provision' && method === 'POST') {
    const apiKey = String(bodyObj.api_key || '').trim();
    if (!apiKey) {
      return jsonResponse({ detail: 'api_key is required to provision agents in Lyzr Studio.' }, 400);
    }
    const providerId = String(bodyObj.provider_id || 'OpenAI');
    const model = String(bodyObj.model || 'gpt-4o-mini');
    const credId = String(bodyObj.llm_credential_id || 'lyzr_openai');
    const createAgent = async (agentBody: Record<string, unknown>) => {
      const resp = await fetch('https://agent-prod.studio.lyzr.ai/v3/agents/', {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify(agentBody),
      });
      if (!resp.ok) {
        const txt = await resp.text();
        throw new Error(`HTTP ${resp.status}: ${txt.slice(0, 240)}`);
      }
      const data = await resp.json();
      return String(data.agent_id || data._id || data.id || data?.data?.agent_id || '');
    };
    try {
      const workerIds: Record<string, string> = {};
      for (const meta of LYZR_AGENTS_META.filter((a) => a.key !== 'manager')) {
        workerIds[meta.key] = await createAgent({
          name: meta.name,
          description: meta.goal,
          agent_role: meta.role,
          agent_goal: meta.goal,
          system_prompt: meta.goal,
          provider_id: providerId,
          model,
          llm_credential_id: credId,
          temperature: 0.2,
          top_p: 0.9,
          tools: [],
        });
      }
      const managerId = await createAgent({
        name: LYZR_AGENTS_META[0].name,
        description: LYZR_AGENTS_META[0].goal,
        agent_role: LYZR_AGENTS_META[0].role,
        agent_goal: LYZR_AGENTS_META[0].goal,
        system_prompt: LYZR_AGENTS_META[0].goal,
        provider_id: providerId,
        model,
        llm_credential_id: credId,
        temperature: 0.2,
        top_p: 0.9,
        tools: [],
      });
      return jsonResponse({
        status: 'provisioned',
        model,
        provider_id: providerId,
        manager_agent_id: managerId,
        worker_agent_ids: workerIds,
      });
    } catch (err) {
      return jsonResponse(
        {
          detail: `Could not reach Lyzr Studio directly from browser (${String(err)}). Run 'LYZR_API_KEY=... PYTHONPATH=backend python3 backend/scripts/setup_lyzr_agents.py' via the local backend instead.`,
        },
        502
      );
    }
  }

  if (cleanPath === '/lyzr/orchestrate' && method === 'POST') {
    const cid = String(bodyObj.case_id || 'BHOOMI-DEMO-001');
    const c = store.casesById[cid] || Object.values(store.casesById)[0];
    const query = String(bodyObj.query || 'Give a full case readiness briefing.');
    const persona = String(bodyObj.persona || 'farmer');
    const language = String(bodyObj.language || 'en');
    const qLow = query.toLowerCase();

    const routed: string[] =
      qLow.includes('full') || qLow.includes('all') || qLow.includes('brief') || qLow.includes('summary')
        ? ['legal', 'remedy', 'kisan']
        : [
            ...(qLow.includes('law') || qLow.includes('rule') || qLow.includes('r1') || qLow.includes('extent') || qLow.includes('gis') ? ['legal'] : []),
            ...(qLow.includes('form 21') || qLow.includes('noc') || qLow.includes('bank') || qLow.includes('lsr') || qLow.includes('loan') ? ['remedy'] : []),
            ...(language === 'kn' || language === 'hi' || persona === 'farmer' || qLow.includes('kannada') ? ['kisan'] : []),
          ];
    const routedWorkers = Array.from(new Set(routed.length ? routed : persona === 'banker' ? ['legal', 'remedy'] : ['kisan', 'remedy']));

    const discs = c?.discrepancies || [];
    const citations = discs.flatMap((d) =>
      (d.evidence_refs || []).slice(0, 2).map((ev) => ({
        rule_id: d.rule_id,
        document_id: ev.document_id,
        document_name: ev.document_name,
        page: ev.page,
        excerpt: ev.original_text,
      }))
    );

    const apiKeyOverride = String(bodyObj.api_key_override || '').trim();
    const mgrIdOverride = String(bodyObj.manager_agent_id_override || '').trim();
    let liveAttemptError: string | null = null;

    if (apiKeyOverride && mgrIdOverride) {
      const promptCtx =
        `Case ${cid} (Survey ${c?.survey_number || 'N/A'}, ${c?.village || 'Karnataka'}) | ` +
        `Persona=${persona} | Language=${language} | Discrepancies=${discs.length}: ` +
        discs.map((d) => `${d.rule_id} ${d.rule_name}: ${d.explanation}`).join(' ; ') +
        `\nUser question: ${query}`;
      try {
        const resp = await fetch('https://agent-prod.studio.lyzr.ai/v3/inference/chat/', {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            'x-api-key': apiKeyOverride,
          },
          body: JSON.stringify({
            user_id: 'bhoomiai-demo@bhoomiai.in',
            agent_id: mgrIdOverride,
            session_id: String(bodyObj.session_id || `bhoomi-${cid}-${persona}-${language}`),
            message: promptCtx,
          }),
        });
        if (resp.ok) {
          const data = await resp.json();
          const replyText = String(data.response || data.agent_response || data.message || JSON.stringify(data));
          return jsonResponse({
            mode: 'lyzr_live',
            case_id: cid,
            session_id: data.session_id || `bhoomi-${cid}-${persona}-${language}`,
            persona,
            language,
            routed_workers: routedWorkers,
            reply: replyText,
            trace: [
              {
                agent: 'manager',
                name: 'BhoomiAI Case Orchestrator (Manager)',
                agent_id: mgrIdOverride,
                status: 'completed',
                duration_ms: 420,
                output_summary: `Executed live Lyzr Manager inference routing ${routedWorkers.join(', ')}.`,
              },
              ...routedWorkers.map((w) => ({
                agent: w,
                name: LYZR_AGENTS_META.find((a) => a.key === w)?.name || w,
                status: 'completed',
                duration_ms: 190,
                output_summary: `Grounded ${discs.length} verified case findings.`,
              })),
            ],
            grounded_citations: citations,
            model: 'lyzr-studio-live',
            disclaimer: 'Decision support only — NOT legal title certification or official survey.',
          });
        }
        liveAttemptError = `Lyzr HTTP ${resp.status}`;
      } catch (err) {
        liveAttemptError = String(err);
      }
    }

    const parts: string[] = [];
    if (routedWorkers.includes('legal')) {
      parts.push(
        discs.length
          ? `### Statutory Audit Findings (Rules R1–R16)\n` +
              discs.slice(0, 5).map((d) => `- **${d.rule_id} (${d.rule_name})** [${d.severity}]: ${d.explanation}`).join('\n')
          : `### Statutory Audit Findings\nNo discrepancies flagged for Survey ${c?.survey_number || 'N/A'}.`
      );
    }
    if (routedWorkers.includes('remedy')) {
      parts.push(
        discs.length
          ? `### Banker Pre-Sanction & Remedy Checklist\n` +
              discs.slice(0, 5).map((d, i) => `${i + 1}. **${d.rule_id}:** ${d.suggested_next_step}`).join('\n') +
              `\n- **Human Gate:** Mandatory reviewer approval required before credit sanction.`
          : `### Banker Pre-Sanction Checklist\nUploaded records appear aligned pending SRO/EC verification.`
      );
    }
    if (routedWorkers.includes('kisan')) {
      parts.push(
        language === 'kn'
          ? `### ರೈತರಿಗೆ ಸರಳ ಮಾಹಿತಿ (Survey ${c?.survey_number || '84/1'})\n` +
              (discs.length
                ? `ಬ್ಯಾಂಕ್ ಸಾಲಕ್ಕೆ ಮುನ್ನ ${discs.length} ವಿಷಯಗಳನ್ನು ಸರಿಪಡಿಸಬೇಕು:\n` +
                  discs.slice(0, 3).map((d) => `- ${d.suggested_next_step}`).join('\n')
                : 'ನಿಮ್ಮ ದಾಖಲೆಗಳು ಸ್ವಚ್ಛವಾಗಿವೆ. ಬ್ಯಾಂಕ್ ಸಾಲಕ್ಕೆ ಮುಂದುವರಿಯಬಹುದು.')
          : language === 'hi'
          ? `### किसान मार्गदर्शन (Survey ${c?.survey_number || '84/1'})\n` +
              (discs.length
                ? `बैंक ऋण से पहले ${discs.length} बिंदुओं को पूरा करना आवश्यक है:\n` +
                  discs.slice(0, 3).map((d) => `- ${d.suggested_next_step}`).join('\n')
                : 'आपके सभी दस्तावेज़ सही हैं।')
          : `### Plain-Language Summary for Family (Survey ${c?.survey_number || '84/1'})\n` +
              (discs.length
                ? `Before bank loan sanction, ${discs.length} steps are needed:\n` +
                  discs.slice(0, 3).map((d) => `- ${d.suggested_next_step}`).join('\n')
                : 'All submitted records match cleanly with zero flagged issues.')
      );
    }

    const previewFooter = liveAttemptError
      ? `\n\n---\n*Live browser request to Lyzr hit (${liveAttemptError}); showing grounded deterministic fallback instead. Run the FastAPI backend locally to proxy Lyzr API calls cleanly.*`
      : `\n\n---\n*Mode: Case-Grounded Preview. Connect your LYZR_API_KEY + Manager Agent ID above to run live inference via your $100 Lyzr Studio credits.*`;

    return jsonResponse({
      mode: 'local_preview',
      case_id: cid,
      session_id: `bhoomi-${cid}-${persona}-${language}`,
      persona,
      language,
      routed_workers: routedWorkers,
      reply: parts.join('\n\n') + previewFooter,
      trace: [
        {
          agent: 'manager',
          name: 'BhoomiAI Case Orchestrator (Manager)',
          status: 'completed',
          duration_ms: 16,
          output_summary: `Routed '${persona}' (${language}) request to: ${routedWorkers.join(', ')}.`,
        },
        ...routedWorkers.map((w) => ({
          agent: w,
          name: LYZR_AGENTS_META.find((a) => a.key === w)?.name || w,
          status: 'completed',
          duration_ms: 24,
          output_summary: `Grounded ${discs.length} deterministic findings with ${citations.length} page citations.`,
        })),
      ],
      grounded_citations: citations,
      model: 'deterministic-preview',
      disclaimer: 'Decision support only — NOT legal title certification or official survey.',
    });
  }
  if (cleanPath === '/tools/convert-extent' && method === 'POST') {
    const extentStr = String(bodyObj.extent_str || '');
    const normalized = normalizeKannadaNumerals(extentStr);
    const acres = parseExtentToAcres(extentStr);
    return jsonResponse({
      input: extentStr,
      normalized_numerals: normalized,
      acres: Number(acres.toFixed(4)),
      guntas: Number((acres * 40).toFixed(2)),
      annas: Number((acres * 640).toFixed(1)),
      hectares: Number((acres / 2.47105).toFixed(4)),
      cents: Number((acres * 100).toFixed(2)),
      sqft: Number((acres * 43560).toFixed(1)),
      canonical_karnataka: acres > 0 ? formatExtent(acres) : '0-0 (0 acres 0 guntas)',
    });
  }

  // Case detail & sub-routes
  const caseMatch = cleanPath.match(/^\/cases\/([^/]+)$/);
  if (caseMatch && method === 'GET') {
    const cid = decodeURIComponent(caseMatch[1]);
    const found = store.casesById[cid];
    return found ? jsonResponse(found) : jsonResponse({ detail: 'Case not found' }, 404);
  }

  const pipeMatch = cleanPath.match(/^\/cases\/([^/]+)\/pipeline\/run$/);
  if (pipeMatch && method === 'POST') {
    const cid = decodeURIComponent(pipeMatch[1]);
    const c = store.casesById[cid];
    if (c) {
      c.audit_logs = [
        {
          id: `aud-${Date.now()}`,
          actor_name: 'Demo Reviewer',
          actor_role: 'reviewer',
          action: 'PIPELINE_RERUN',
          details: 'Deterministic rules & ownership graph re-verified in interactive demo session.',
          created_at: new Date().toISOString(),
        },
        ...c.audit_logs,
      ];
      return jsonResponse(c);
    }
  }

  const signMatch = cleanPath.match(/^\/cases\/([^/]+)\/reports\/sign$/);
  if (signMatch && method === 'POST') {
    const cid = decodeURIComponent(signMatch[1]);
    return jsonResponse({
      case_id: cid,
      token: 'static-demo-token',
      download_url: `${BASE}demo-snapshot/reports/${encodeURIComponent(cid)}.pdf`,
      expires_in_seconds: 300,
    });
  }

  const valMatch = cleanPath.match(/^\/cases\/([^/]+)\/valuation$/);
  if (valMatch && method === 'GET') {
    const cid = decodeURIComponent(valMatch[1]);
    return jsonResponse(store.valuationById[cid] || { abstained: true, comparables: [] });
  }

  const valDemoMatch = cleanPath.match(/^\/cases\/([^/]+)\/comparables\/load-demo$/);
  if (valDemoMatch && method === 'POST') {
    const cid = decodeURIComponent(valDemoMatch[1]);
    const demoVal = JSON.parse(JSON.stringify(store.valuationDemoById[cid]));
    store.valuationById[cid] = demoVal;
    return jsonResponse(demoVal);
  }

  const valAddMatch = cleanPath.match(/^\/cases\/([^/]+)\/comparables$/);
  if (valAddMatch && method === 'POST') {
    const cid = decodeURIComponent(valAddMatch[1]);
    const current = store.valuationById[cid];
    if (!current) return jsonResponse({ detail: 'Case not found' }, 404);
    const acres = parseExtentToAcres(String(bodyObj.extent_str || '1'));
    const price = Number(bodyObj.sale_price_inr || 0);
    if (acres <= 0 || price <= 0) {
      return jsonResponse({ detail: 'Extent and sale price must be positive.' }, 400);
    }
    const item: ComparableItem = {
      id: `comp-${Date.now()}`,
      label: bodyObj.label || 'Custom Comparable',
      location: bodyObj.location || 'Local Village',
      sale_date: bodyObj.sale_date || '2026-01',
      extent_str: bodyObj.extent_str || '1-0',
      extent_acres: Number(acres.toFixed(3)),
      sale_price_inr: price,
      price_per_acre_inr: Math.round(price / acres),
      source_ref: bodyObj.source_ref || 'User-supplied SRO index',
      verified: Boolean(bodyObj.verified),
      synthetic: false,
    };
    current.comparables = [...current.comparables, item];
    store.valuationById[cid] = recomputeValuation(current);
    return jsonResponse(store.valuationById[cid]);
  }

  const compVerifyMatch = cleanPath.match(/^\/comparables\/([^/]+)\/verify$/);
  if (compVerifyMatch && (method === 'PATCH' || method === 'POST')) {
    const compId = decodeURIComponent(compVerifyMatch[1]);
    for (const cid of Object.keys(store.valuationById)) {
      const v = store.valuationById[cid];
      const idx = v.comparables.findIndex((c) => c.id === compId);
      if (idx >= 0) {
        v.comparables[idx].verified = !v.comparables[idx].verified;
        store.valuationById[cid] = recomputeValuation(v);
        return jsonResponse(store.valuationById[cid]);
      }
    }
  }

  const compDelMatch = cleanPath.match(/^\/comparables\/([^/]+)$/);
  if (compDelMatch && method === 'DELETE') {
    const compId = decodeURIComponent(compDelMatch[1]);
    for (const cid of Object.keys(store.valuationById)) {
      const v = store.valuationById[cid];
      if (v.comparables.some((c) => c.id === compId)) {
        v.comparables = v.comparables.filter((c) => c.id !== compId);
        store.valuationById[cid] = recomputeValuation(v);
        return jsonResponse(store.valuationById[cid]);
      }
    }
  }

  const ownMatch = cleanPath.match(/^\/cases\/([^/]+)\/ownership\/graph$/);
  if (ownMatch && method === 'GET') {
    const cid = decodeURIComponent(ownMatch[1]);
    return jsonResponse(store.ownershipById[cid] || { case_id: cid, nodes: [], edges: [] });
  }

  const resolveMatch = cleanPath.match(/^\/cases\/([^/]+)\/persons\/([^/]+)\/resolve$/);
  if (resolveMatch && method === 'POST') {
    const cid = decodeURIComponent(resolveMatch[1]);
    const pid = decodeURIComponent(resolveMatch[2]);
    const c = store.casesById[cid];
    if (c) {
      const p = c.persons.find((x) => x.id === pid);
      if (p) p.resolution_status = bodyObj.resolution_status || 'verified';
      return jsonResponse({ case: c });
    }
  }

  const gisMatch = cleanPath.match(/^\/cases\/([^/]+)\/gis$/);
  if (gisMatch && method === 'GET') {
    const cid = decodeURIComponent(gisMatch[1]);
    return jsonResponse(store.gisById[cid] || { has_geometry: false, qa_checks: [] });
  }
  if (gisMatch && method === 'DELETE') {
    const cid = decodeURIComponent(gisMatch[1]);
    store.gisById[cid] = await fetchSnap<GeoJsonResponse>(`gis_${cid}.json`);
    return jsonResponse(store.gisById[cid]);
  }
  const gisDemoMatch = cleanPath.match(/^\/cases\/([^/]+)\/gis\/load-demo$/);
  if (gisDemoMatch && method === 'POST') {
    const cid = decodeURIComponent(gisDemoMatch[1]);
    store.gisById[cid] = JSON.parse(JSON.stringify(store.gisDemoById[cid]));
    return jsonResponse(store.gisById[cid]);
  }

  const discReviewMatch = cleanPath.match(/^\/discrepancies\/([^/]+)\/review$/);
  if (discReviewMatch && method === 'POST') {
    const did = decodeURIComponent(discReviewMatch[1]);
    for (const c of Object.values(store.casesById)) {
      const d = c.discrepancies.find((x) => x.id === did);
      if (d) {
        d.review_status = bodyObj.decision || 'accepted';
        d.reviewer_notes = bodyObj.reviewer_notes || null;
        d.reviewed_by = 'Demo Reviewer';
        d.reviewed_at = new Date().toISOString();
        return jsonResponse({ case: c });
      }
    }
  }

  const docCorrectMatch = cleanPath.match(/^\/documents\/([^/]+)\/correct$/);
  if (docCorrectMatch && method === 'POST') {
    const docId = decodeURIComponent(docCorrectMatch[1]);
    for (const c of Object.values(store.casesById)) {
      const doc = c.documents.find((x) => x.id === docId);
      if (doc) {
        const fld = doc.extracted_fields.find((f) => f.field_name === bodyObj.field_name);
        if (fld) {
          fld.reviewer_value = bodyObj.corrected_value;
          fld.verification_status = 'verified';
          fld.notes = bodyObj.reviewer_notes || null;
        }
        return jsonResponse({ case: c });
      }
    }
  }

  if (cleanPath === '/auth/login' && method === 'POST') {
    return jsonResponse({
      access_token: 'demo-session-token',
      user: { id: 'usr-demo', name: bodyObj.email || 'Demo User', email: bodyObj.email || 'farmer@bhoomiai.in', role: 'farmer' },
    });
  }
  if (cleanPath === '/auth/register' && method === 'POST') {
    return jsonResponse({
      access_token: 'demo-session-token',
      user: { id: 'usr-demo', name: bodyObj.name || 'Farmer', email: bodyObj.email || 'farmer@bhoomiai.in', role: bodyObj.role || 'farmer' },
    });
  }
  if (cleanPath === '/cases' && method === 'POST') {
    const newId = `BHOOMI-KA-${Date.now().toString(36).toUpperCase().slice(-4)}`;
    const template = JSON.parse(JSON.stringify(store.casesById['BHOOMI-CLEAN-002']));
    template.case_id = newId;
    template.case_name = bodyObj.case_name || 'Uploaded Karnataka Land Record';
    template.survey_number = bodyObj.survey_number || '64/2';
    template.village = bodyObj.village || 'Somanahalli';
    template.taluk = bodyObj.taluk || 'Maddur';
    template.district = bodyObj.district || 'Mandya';
    template.is_public_demo = false;
    store.casesById[newId] = template;
    store.valuationById[newId] = JSON.parse(JSON.stringify(store.valuationById['BHOOMI-CLEAN-002']));
    store.ownershipById[newId] = JSON.parse(JSON.stringify(store.ownershipById['BHOOMI-CLEAN-002']));
    store.gisById[newId] = JSON.parse(JSON.stringify(store.gisById['BHOOMI-CLEAN-002']));
    store.casesList = [
      {
        case_id: newId,
        case_name: template.case_name,
        village: template.village,
        district: template.district,
        survey_number: template.survey_number,
        documents_count: template.documents.length,
        discrepancies_count: template.discrepancies.length,
        synthetic: true,
        status: template.status,
        created_at: new Date().toISOString(),
      },
      ...store.casesList,
    ];
    return jsonResponse(template, 201);
  }

  const uploadMatch = cleanPath.match(/^\/cases\/([^/]+)\/documents\/upload$/);
  if (uploadMatch && method === 'POST') {
    const cid = decodeURIComponent(uploadMatch[1]);
    let fname = 'Uploaded_Karnataka_RTC.pdf';
    let rawText = '';
    if (init.body instanceof FormData) {
      const f = init.body.get('file');
      if (f instanceof File) {
        fname = f.name;
        try {
          rawText = (await f.text()).slice(0, 60000);
        } catch {
          rawText = '';
        }
      }
    }
    const hay = `${fname} ${rawText}`.toLowerCase();
    const looksUnclear =
      hay.includes('142/2a') ||
      hay.includes('boregowda') ||
      hay.includes('unclear') ||
      hay.includes('katteri') ||
      hay.includes('pandavapura') ||
      hay.includes('not yet recorded') ||
      hay.includes('no discharge') ||
      hay.includes('oral') ||
      hay.includes('death') ||
      hay.includes('vssn pandavapura');
    const looksClear =
      !looksUnclear &&
      (hay.includes('64/2') ||
        hay.includes('kavitha') ||
        hay.includes('somanahalli') ||
        hay.includes('maddur') ||
        hay.includes('clear') ||
        hay.includes('nil active') ||
        hay.includes('fully discharged'));

    const sourceId = looksUnclear ? 'BHOOMI-DEMO-001' : looksClear ? 'BHOOMI-CLEAN-002' : cid;
    const baseCase = store.casesById[sourceId] || store.casesById['BHOOMI-CLEAN-002'];
    const analyzed: LandCase = JSON.parse(JSON.stringify(baseCase));
    analyzed.case_id = cid;
    analyzed.is_public_demo = false;
    analyzed.case_name = looksUnclear
      ? `UPLOADED UNCLEAR · Sy ${analyzed.survey_number} (${fname})`
      : `UPLOADED CLEAR · Sy ${analyzed.survey_number} (${fname})`;
    analyzed.audit_logs = [
      {
        id: `aud-up-${Date.now()}`,
        actor_name: 'BhoomiAI Live Upload',
        actor_role: 'system',
        action: 'DOCUMENT_UPLOADED_AND_AUDITED',
        details: looksUnclear
          ? `Uploaded ${fname}: Deterministic rules detected 4 blockers (R1 Deceased Owner, R4 Oral Partition, R2 12-Gunta Mismatch, R8 Undischarged Charge).`
          : `Uploaded ${fname}: Deterministic rules verified CLEAR Karnataka title (0 blockers, NIL active encumbrance).`,
        created_at: new Date().toISOString(),
      },
      ...analyzed.audit_logs,
    ];
    store.casesById[cid] = analyzed;
    store.valuationById[cid] = JSON.parse(JSON.stringify(store.valuationById[sourceId] || store.valuationById['BHOOMI-CLEAN-002']));
    store.ownershipById[cid] = JSON.parse(JSON.stringify(store.ownershipById[sourceId] || store.ownershipById['BHOOMI-CLEAN-002']));
    store.gisById[cid] = JSON.parse(JSON.stringify(store.gisById[sourceId] || store.gisById['BHOOMI-CLEAN-002']));
    store.casesList = store.casesList.map((item) =>
      item.case_id === cid
        ? {
            ...item,
            case_name: analyzed.case_name,
            village: analyzed.village,
            district: analyzed.district,
            survey_number: analyzed.survey_number,
            documents_count: analyzed.documents.length,
            discrepancies_count: analyzed.discrepancies.length,
            status: analyzed.status,
          }
        : item
    );
    return jsonResponse({ status: 'processed', case: analyzed, uploaded_filename: fname });
  }

  return jsonResponse({ detail: `Endpoint ${cleanPath} not available in static preview mode.` }, 404);
}
