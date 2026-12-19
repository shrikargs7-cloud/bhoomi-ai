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
import {
  UploadedParsedFile,
  buildAnalyzedCaseFromUploads,
  parseSingleKarnatakaFile,
} from './karnatakaDocAnalyzer';

const BASE = import.meta.env.BASE_URL || '/';

const KANNADA_DIGITS: Record<string, string> = {
  '೦': '0', '೧': '1', '೨': '2', '೩': '3', '೪': '4',
  '೫': '5', '೬': '6', '೭': '7', '೮': '8', '೯': '9',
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
      message: `Abstaining: Only ${verified.length} verified comparable sale(s) supplied. Minimum 3 verified comparable transactions required.`,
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

interface WorkspaceStore {
  casesList: CaseSummaryItem[];
  casesById: Record<string, LandCase>;
  parsedFilesByCase: Record<string, UploadedParsedFile[]>;
  valuationById: Record<string, ValuationResponse>;
  ownershipById: Record<string, OwnershipGraphResponse>;
  gisById: Record<string, GeoJsonResponse>;
  docBlobUrls: Record<string, string>;
  evaluation: unknown;
  legalSources: LegalSourceItem[];
}

let storePromise: Promise<WorkspaceStore> | null = null;
let storeInstance: WorkspaceStore | null = null;

export function getUploadedDocUrl(docId: string): string | null {
  return storeInstance?.docBlobUrls?.[docId] || null;
}

async function fetchSnapOptional<T>(relPath: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(`${BASE}demo-snapshot/${relPath}`);
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

async function initStore(forceReset = false): Promise<WorkspaceStore> {
  if (storeInstance && !forceReset) return storeInstance;
  if (!storePromise || forceReset) {
    storePromise = (async () => {
      const [evaluation, legalSources] = await Promise.all([
        fetchSnapOptional<unknown>('evaluation.json', {}),
        fetchSnapOptional<LegalSourceItem[]>('legal_sources.json', []),
      ]);
      // Start 100% CLEAN — ZERO preloaded sample or demo cases!
      storeInstance = {
        casesList: [],
        casesById: {},
        parsedFilesByCase: {},
        valuationById: {},
        ownershipById: {},
        gisById: {},
        docBlobUrls: {},
        evaluation,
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
      explanation: 'Abstaining from legal interpretation: no curated statutory source matched your specific query.',
      jurisdiction: 'Karnataka (India)',
      source: null,
      section_or_page: null,
      retrieval_date: '2026-12-19',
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
    limitations: 'Statutory reference summary — does not replace licensed advocates or revenue officials.',
    referral: 'Verify original Karnataka Gazette / Tahsildar orders with panel counsel.',
    matched_sources: top,
  };
}

function upsertAnalyzedBundle(store: WorkspaceStore, caseId: string, parsedFiles: UploadedParsedFile[]): LandCase {
  const bundle = buildAnalyzedCaseFromUploads(caseId, parsedFiles);
  store.parsedFilesByCase[caseId] = parsedFiles;
  store.casesById[caseId] = bundle.caseData;
  store.valuationById[caseId] = bundle.valuation;
  store.ownershipById[caseId] = bundle.ownership;
  store.gisById[caseId] = bundle.gis;
  Object.assign(store.docBlobUrls, bundle.docBlobUrls);

  const summary: CaseSummaryItem = {
    case_id: bundle.caseData.case_id,
    case_name: bundle.caseData.case_name,
    village: bundle.caseData.village,
    district: bundle.caseData.district,
    survey_number: bundle.caseData.survey_number,
    documents_count: bundle.caseData.documents.length,
    discrepancies_count: bundle.caseData.discrepancies.length,
    synthetic: false,
    status: bundle.caseData.status,
    created_at: bundle.caseData.created_at,
  };
  const existingIdx = store.casesList.findIndex((c) => c.case_id === caseId);
  if (existingIdx >= 0) {
    store.casesList = store.casesList.map((c, i) => (i === existingIdx ? summary : c));
  } else {
    store.casesList = [summary, ...store.casesList];
  }
  return bundle.caseData;
}

export async function staticDemoFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const cleanPath = path.split('?')[0];
  const method = (init.method || 'GET').toUpperCase();
  const store = await initStore();

  // Direct uploaded document preview
  const pageMatch = cleanPath.match(/^\/documents\/([^/]+)\/page\/(\d+)$/);
  if (pageMatch && method === 'GET') {
    const docId = decodeURIComponent(pageMatch[1]);
    if (store.docBlobUrls[docId]) {
      return fetch(store.docBlobUrls[docId]);
    }
    return jsonResponse({ detail: 'Document preview not found' }, 404);
  }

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
    return jsonResponse({ status: 'ok', app: 'BhoomiAI', mode: 'live_upload' });
  }
  if (cleanPath === '/cases' && method === 'GET') {
    return jsonResponse(store.casesList);
  }
  if ((cleanPath === '/cases/clear-all' || cleanPath === '/cases/reset-demo') && method === 'POST') {
    const fresh = await initStore(true);
    return jsonResponse({ status: 'cleared', cases: fresh.casesList });
  }
  if (cleanPath === '/auth/login' && method === 'POST') {
    return jsonResponse({
      access_token: 'local-session-token',
      user: { id: 'usr-1', name: bodyObj.email || 'Land Owner', email: bodyObj.email || 'owner@bhoomiai.in', role: 'farmer' },
    });
  }
  if (cleanPath === '/auth/register' && method === 'POST') {
    return jsonResponse({
      access_token: 'local-session-token',
      user: { id: 'usr-1', name: bodyObj.name || 'Land Owner', email: bodyObj.email || 'owner@bhoomiai.in', role: bodyObj.role || 'farmer' },
    });
  }
  if (cleanPath === '/evaluation/run' && method === 'GET') {
    return jsonResponse(store.evaluation);
  }
  if (cleanPath === '/reviewer/queue' && method === 'GET') {
    const pending = Object.values(store.casesById).flatMap((c) =>
      c.discrepancies
        .filter((d) => d.review_status === 'pending')
        .map((d) => ({
          case_id: c.case_id,
          case_name: c.case_name,
          id: d.id,
          rule_id: d.rule_id,
          rule_name: d.rule_name,
          severity: d.severity,
          explanation: d.explanation,
        }))
    );
    return jsonResponse({
      pending_discrepancies: pending,
      low_confidence_fields: [],
      uncertain_persons: [],
      reupload_documents: [],
      summary: { pending_discrepancies_count: pending.length, low_confidence_fields_count: 0, uncertain_persons_count: 0, reupload_documents_count: 0 },
    });
  }
  if (cleanPath === '/legal/sources' && method === 'GET') {
    return jsonResponse(store.legalSources);
  }
  if (cleanPath === '/legal/query' && method === 'POST') {
    return jsonResponse(queryLegalStatic(store.legalSources, bodyObj.query || ''));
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

  // Batch multi-file upload endpoint (creates or appends to active case and analyzes immediately)
  if (cleanPath === '/cases/upload-batch' && method === 'POST') {
    if (!(init.body instanceof FormData)) {
      return jsonResponse({ detail: 'Expected FormData with uploaded files.' }, 400);
    }
    const existingCaseId = String(init.body.get('case_id') || '').trim();
    const rawFiles = init.body.getAll('files').filter((x): x is File => x instanceof File);
    if (rawFiles.length === 0) {
      return jsonResponse({ detail: 'No files attached.' }, 400);
    }
    const parsedNew = await Promise.all(rawFiles.map((f) => parseSingleKarnatakaFile(f)));
    const targetCaseId = existingCaseId && store.casesById[existingCaseId]
      ? existingCaseId
      : `BHOOMI-KA-${Date.now().toString(36).toUpperCase().slice(-4)}`;
    const prevFiles = store.parsedFilesByCase[targetCaseId] || [];
    const merged = [...prevFiles, ...parsedNew];
    const analyzedCase = upsertAnalyzedBundle(store, targetCaseId, merged);
    return jsonResponse({ status: 'processed', case: analyzedCase, uploaded_count: parsedNew.length });
  }

  // Single-file upload on an existing or fresh case
  const uploadMatch = cleanPath.match(/^\/cases\/([^/]*)\/documents\/upload$/);
  if (uploadMatch && method === 'POST') {
    const rawCid = decodeURIComponent(uploadMatch[1]);
    if (!(init.body instanceof FormData)) {
      return jsonResponse({ detail: 'Expected FormData with file.' }, 400);
    }
    const f = init.body.get('file');
    if (!(f instanceof File)) {
      return jsonResponse({ detail: 'No file attached.' }, 400);
    }
    const parsed = await parseSingleKarnatakaFile(f);
    const targetCaseId = rawCid && store.casesById[rawCid]
      ? rawCid
      : `BHOOMI-KA-${Date.now().toString(36).toUpperCase().slice(-4)}`;
    const prevFiles = store.parsedFilesByCase[targetCaseId] || [];
    const analyzedCase = upsertAnalyzedBundle(store, targetCaseId, [...prevFiles, parsed]);
    return jsonResponse({ status: 'processed', case: analyzedCase, uploaded_filename: f.name });
  }

  // Case detail & sub-routes
  const caseMatch = cleanPath.match(/^\/cases\/([^/]+)$/);
  if (caseMatch && method === 'GET') {
    const cid = decodeURIComponent(caseMatch[1]);
    const found = store.casesById[cid];
    return found ? jsonResponse(found) : jsonResponse({ detail: 'No uploaded case selected yet' }, 404);
  }
  if (caseMatch && method === 'DELETE') {
    const cid = decodeURIComponent(caseMatch[1]);
    delete store.casesById[cid];
    delete store.parsedFilesByCase[cid];
    delete store.valuationById[cid];
    delete store.ownershipById[cid];
    delete store.gisById[cid];
    store.casesList = store.casesList.filter((c) => c.case_id !== cid);
    return jsonResponse({ status: 'deleted', case_id: cid });
  }

  const pipeMatch = cleanPath.match(/^\/cases\/([^/]+)\/pipeline\/run$/);
  if (pipeMatch && method === 'POST') {
    const cid = decodeURIComponent(pipeMatch[1]);
    const prev = store.parsedFilesByCase[cid];
    if (prev && prev.length) {
      const refreshed = upsertAnalyzedBundle(store, cid, prev);
      return jsonResponse(refreshed);
    }
  }

  const signMatch = cleanPath.match(/^\/cases\/([^/]+)\/reports\/sign$/);
  if (signMatch && method === 'POST') {
    const cid = decodeURIComponent(signMatch[1]);
    const c = store.casesById[cid];
    const reportLines = [
      `BHOOMIAI LAND READINESS REPORT (${cid})`,
      `Case: ${c?.case_name || cid}`,
      `Location: ${c?.village}, ${c?.taluk}, ${c?.district} | Survey No: ${c?.survey_number}`,
      `Uploaded Documents: ${(c?.documents || []).map((d) => `${d.filename} (${d.doc_type})`).join(', ')}`,
      `Discrepancies Found: ${c?.discrepancies.length ?? 0}`,
      ...(c?.discrepancies || []).map((d) => `- [${d.rule_id}] ${d.rule_name}: ${d.explanation}`),
    ].join('\n');
    const blob = new Blob([reportLines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    return jsonResponse({ case_id: cid, token: 'live-report', download_url: url, expires_in_seconds: 300 });
  }

  const valMatch = cleanPath.match(/^\/cases\/([^/]+)\/valuation$/);
  if (valMatch && method === 'GET') {
    const cid = decodeURIComponent(valMatch[1]);
    return jsonResponse(store.valuationById[cid] || { abstained: true, comparables: [] });
  }

  const valAddMatch = cleanPath.match(/^\/cases\/([^/]+)\/comparables$/);
  if (valAddMatch && method === 'POST') {
    const cid = decodeURIComponent(valAddMatch[1]);
    const current = store.valuationById[cid];
    if (!current) return jsonResponse({ detail: 'Case not found' }, 404);
    const acres = parseExtentToAcres(String(bodyObj.extent_str || '1'));
    const price = Number(bodyObj.sale_price_inr || 0);
    if (acres <= 0 || price <= 0) return jsonResponse({ detail: 'Extent and sale price must be positive.' }, 400);
    const item: ComparableItem = {
      id: `comp-${Date.now()}`,
      label: bodyObj.label || 'Custom Comparable',
      location: bodyObj.location || 'Local Village',
      sale_date: bodyObj.sale_date || '2026-12',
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

  const ownMatch = cleanPath.match(/^\/cases\/([^/]+)\/ownership\/graph$/);
  if (ownMatch && method === 'GET') {
    const cid = decodeURIComponent(ownMatch[1]);
    return jsonResponse(store.ownershipById[cid] || { case_id: cid, nodes: [], edges: [] });
  }

  const gisMatch = cleanPath.match(/^\/cases\/([^/]+)\/gis$/);
  if (gisMatch && method === 'GET') {
    const cid = decodeURIComponent(gisMatch[1]);
    return jsonResponse(store.gisById[cid] || { has_geometry: false, qa_checks: [] });
  }

  const discReviewMatch = cleanPath.match(/^\/discrepancies\/([^/]+)\/review$/);
  if (discReviewMatch && method === 'POST') {
    const did = decodeURIComponent(discReviewMatch[1]);
    for (const c of Object.values(store.casesById)) {
      const d = c.discrepancies.find((x) => x.id === did);
      if (d) {
        d.review_status = bodyObj.decision || 'accepted';
        d.reviewer_notes = bodyObj.reviewer_notes || null;
        d.reviewed_by = 'Panel Advocate';
        d.reviewed_at = new Date().toISOString();
        return jsonResponse({ case: c });
      }
    }
  }

  if (cleanPath === '/lyzr/status' && method === 'GET') {
    return jsonResponse({
      mode: 'local_preview',
      configured: true,
      workers: ['Document Perception', 'Deterministic Legal Auditor', 'Kisan Sahayaka (KN/HI/EN)', 'Bank Collateral Officer'],
      message: 'Grounded multi-agent orchestrator ready (strictly bound to uploaded documents).',
    });
  }

  if (cleanPath === '/lyzr/orchestrate' && method === 'POST') {
    const cid = String(bodyObj.case_id || '');
    const query = String(bodyObj.query || '').trim();
    const langCode = String(bodyObj.language || 'en');
    const persona = String(bodyObj.persona || 'farmer');
    const c = store.casesById[cid] || Object.values(store.casesById)[0] || null;
    const val = c ? store.valuationById[c.case_id] : null;

    if (!c) {
      const emptyReply =
        langCode === 'kn'
          ? 'ಮೊದಲು ಹಂತ 1 ರಲ್ಲಿ ನಿಮ್ಮ ಕರ್ನಾಟಕ ಭೂ ದಾಖಲೆಗಳನ್ನು (ಪಹಣಿ / RTC Form 16, ಮ್ಯುಟೇಶನ್ MR, Kaveri EC) ಅಪ್‌ಲೋಡ್ ಮಾಡಿ. ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ದಾಖಲೆಗಳ ಆಧಾರದ ಮೇಲೆ ಮಾತ್ರ ನಾನು ಸ್ಪಷ್ಟ ಸಲಹೆ ನೀಡುತ್ತೇನೆ.'
          : langCode === 'hi'
            ? 'कृपया पहले चरण 1 में अपने कर्नाटक भूमि दस्तावेज़ (Form 16 RTC, MR, Kaveri EC) अपलोड करें। उसके बाद मैं आपके दस्तावेज़ों के आधार पर पूरी जानकारी दूँगा।'
            : 'Please upload your Karnataka land documents (Form 16 RTC, Form 12 MR, Kaveri Form 15 EC) in Step 1 first. Once uploaded, I will answer strictly from your extracted records and deterministic legal checks.';
      return jsonResponse({
        mode: 'local_preview',
        routed_workers: ['Intake Guide'],
        reply: emptyReply,
        language: langCode,
        grounded_citations: [],
        specialist_outputs: [],
      });
    }

    const discs = c.discrepancies || [];
    const owner = c.persons?.[0]?.canonical_name || 'Recorded Khatedar';
    const docsList = c.documents.map((d) => `${d.filename} (${d.doc_type})`).join(', ');
    const extent = val?.subject_extent_acres ? `${val.subject_extent_acres.toFixed(2)} acres` : 'uploaded extent';
    const estVal = val?.median_price_per_acre_inr && val?.subject_extent_acres
      ? `₹${Math.round((val.median_price_per_acre_inr * val.subject_extent_acres) / 100000)} Lakhs`
      : 'awaiting comparables';

    const citations = discs.flatMap((d) =>
      (d.evidence_refs || []).map((ev) => ({
        rule_id: d.rule_id,
        document_id: ev.document_id,
        document_name: ev.document_name,
        page: ev.page || 1,
        excerpt: ev.original_text,
      }))
    );

    let reply = '';
    if (langCode === 'kn') {
      if (discs.length === 0) {
        reply = `ಸರ್ವೆ ನಂ. ${c.survey_number} (${c.village}, ${c.taluk} ತಾಲೂಕು, ${c.district}) ಪರಿಶೀಲನೆ ಪೂರ್ಣಗೊಂಡಿದೆ.\n• ಖಾತೆದಾರರು: ${owner} (${extent})\n• ದಾಖಲೆ ಸ್ಥಿತಿ: ಸಂಪೂರ್ಣ ಸ್ಪಷ್ಟವಾಗಿದೆ (0 ಅಡೆತಡೆಗಳು). ಕಾಲಂ 11 ರಲ್ಲಿ ಯಾವುದೇ ಬಾಕಿ ಸಾಲವಿಲ್ಲ.\n• ಅಂದಾಜು ಮಾರುಕಟ್ಟೆ ಮೌಲ್ಯ: ${estVal}.\n• ಮುಂದಿನ ಹಂತ: ನೀವು 7% KCC ಬ್ಯಾಂಕ್ ಸಾಲಕ್ಕೆ ಅಥವಾ ದಲ್ಲಾಳಿ ಇಲ್ಲದೆ ನೇರ ಮಾರಾಟಕ್ಕೆ ಸುರಕ್ಷಿತವಾಗಿ ಮುಂದುವರಿಯಬಹುದು.`;
      } else {
        const bullets = discs.map((d, i) => `${i + 1}. [${d.rule_id}] ${d.rule_name} — ${d.suggested_next_step}`).join('\n');
        reply = `ಸರ್ವೆ ನಂ. ${c.survey_number} (${c.village}, ${c.taluk}) ದಾಖಲೆಗಳಲ್ಲಿ ${discs.length} ಪ್ರಮುಖ ಅಡೆತಡೆಗಳು ಕಂಡುಬಂದಿವೆ:\n${bullets}\n\nಮುಂದಿನ ಕ್ರಮ: ನಾಡಕಚೇರಿಯಲ್ಲಿ ವಂಶವೃಕ್ಷ ಮತ್ತು ಫಾರ್ಮ್ 21 ಪೌತಿ ಖಾತೆ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ, ತದನಂತರ ಪ್ಯಾನೆಲ್ ವಕೀಲರ ಸಹಿ ಪಡೆದು ಬ್ಯಾಂಕ್ ಸಾಲಕ್ಕೆ ಮುಂದುವರಿಯಿರಿ.`;
      }
    } else if (discs.length === 0) {
      reply = `**CLEAR TITLE AUDIT — Survey ${c.survey_number} (${c.village}, ${c.taluk}, ${c.district})**\n• **Verified Khatedar:** ${owner} | **Extent:** ${extent}\n• **Uploaded Documents:** ${docsList}\n• **Deterministic Audit (R1–R16):** 0 blockers detected. Prior encumbrances are formally discharged (NIL active Column 11 liability).\n• **Indicative Market Value:** ${estVal}\n• **Recommendation (${persona}):** Collateral is clear for 7% KCC / agricultural bank underwriting or zero-broker direct sale upon final panel advocate sign-off.`;
    } else {
      const bullets = discs
        .map((d, i) => `${i + 1}. **${d.rule_id} — ${d.rule_name}:** ${d.explanation}\n   *Action:* ${d.suggested_next_step}`)
        .join('\n');
      reply = `**HOLD / ${discs.length} BLOCKERS DETECTED — Survey ${c.survey_number} (${c.village}, ${c.taluk}, ${c.district})**\n• **Uploaded Files:** ${docsList}\n• **Query:** "${query}"\n\n${bullets}\n\n**Human Gate Notice:** Form 21 Pauti Khata, Registered Partition + Mojini Form 11E Phodi, and Kaveri Discharge Deed must be verified and signed by a licensed Karnataka advocate before loan sanction or sale.`;
    }

    return jsonResponse({
      mode: 'local_preview',
      routed_workers: ['Document Perception', 'Deterministic Rules (R1–R16)', persona === 'banker' ? 'Bank Collateral Officer' : 'Kisan Sahayaka'],
      reply,
      language: langCode,
      grounded_citations: citations,
      specialist_outputs: [
        { worker: 'Document Perception', summary: `Parsed ${c.documents.length} uploaded Karnataka file(s) for Survey ${c.survey_number}.` },
        { worker: 'Deterministic Rules Engine', summary: discs.length === 0 ? '0 blockers — Clear Title.' : `${discs.length} high-priority blocker(s): ${discs.map((d) => d.rule_id).join(', ')}.` },
      ],
    });
  }

  return jsonResponse({ detail: `Endpoint ${cleanPath} not available.` }, 404);
}
