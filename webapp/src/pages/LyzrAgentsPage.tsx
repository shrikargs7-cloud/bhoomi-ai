import React, { useCallback, useEffect, useState } from 'react';
import {
  Sparkles,
  Bot,
  Send,
  Settings2,
  CheckCircle2,
  Clock,
  FileText,
  Volume2,
  ShieldCheck,
  KeyRound,
  Cpu,
  Users,
  Landmark,
  Scale,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import { useBhoomi } from '../context/BhoomiContext';

interface AgentBlueprint {
  key: 'manager' | 'kisan' | 'legal' | 'remedy';
  name: string;
  role: string;
  goal: string;
  specialty: string;
  configured_agent_id: string | null;
}

interface TraceItem {
  agent: string;
  name: string;
  agent_id?: string | null;
  status: string;
  duration_ms: number;
  output_summary: string;
}

interface CitationItem {
  rule_id: string;
  document_id?: string | null;
  document_name?: string | null;
  page?: number;
  excerpt: string;
}

interface OrchestrateResult {
  mode: 'lyzr_live' | 'local_preview';
  case_id: string;
  session_id: string;
  persona: string;
  language: string;
  routed_workers: string[];
  reply: string;
  trace: TraceItem[];
  grounded_citations: CitationItem[];
  model: string;
  disclaimer: string;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'lyzr';
  text: string;
  result?: OrchestrateResult;
}

const PLAYBOOKS: Array<{
  label: string;
  persona: 'farmer' | 'banker' | 'auditor';
  language: 'en' | 'kn' | 'hi';
  query: string;
}> = [
  {
    label: 'Full 4-Agent Case Briefing',
    persona: 'banker',
    language: 'en',
    query: 'Give a complete 4-agent end-to-end case briefing covering legal rules, banker LSR checklist, and plain farmer steps.',
  },
  {
    label: 'Explain to Farmer in Kannada (ಕನ್ನಡ)',
    persona: 'farmer',
    language: 'kn',
    query: 'Explain my land status and exact steps needed at Nadakacheri or Bank in simple spoken Kannada.',
  },
  {
    label: 'Form 21 + Co-Heir Checklist',
    persona: 'farmer',
    language: 'en',
    query: 'Draft a plain checklist for Form 21 inheritance mutation and surviving co-heir affidavits.',
  },
  {
    label: 'Banker LSR & Credit Risk Memo',
    persona: 'banker',
    language: 'en',
    query: 'Prepare a Banker Legal Scrutiny Report (LSR) memo detailing loan blockers, LTV risks, and pre-disbursement conditions.',
  },
  {
    label: 'Column 11 Mortgage Clearance Audit',
    persona: 'auditor',
    language: 'en',
    query: 'Audit Column 11 mortgage charges, TPA Section 60 discharge rules, and what exact proof is required.',
  },
  {
    label: 'Hindi Farmer Guide (हिन्दी)',
    persona: 'farmer',
    language: 'hi',
    query: 'Explain the parcel issues and next steps in simple conversational Hindi for the landowner.',
  },
];

const DEFAULT_BLUEPRINTS: AgentBlueprint[] = [
  {
    key: 'manager',
    name: 'BhoomiAI Case Orchestrator (Manager)',
    role: 'Multi-Agent Supervisor & Evidence Guardrail Coordinator',
    goal: 'Routes queries across workers and enforces Rules Decide, LLMs Explain guardrails.',
    specialty: 'Intent Routing • Synthesis',
    configured_agent_id: null,
  },
  {
    key: 'kisan',
    name: 'Kisan Sahayaka (Farmer Guide)',
    role: 'Plain-Language Kannada, Hindi & English Guide',
    goal: 'Explains Pahani, Form 21 & bank steps clearly with zero technical jargon.',
    specialty: 'Kannada / Hindi • Farmer UX',
    configured_agent_id: null,
  },
  {
    key: 'legal',
    name: 'Karnataka Land Law & R1–R16 Auditor',
    role: 'Deterministic Rule & Statutory Specialist',
    goal: 'Explains triggered rules strictly from verified page citations & KLR/HSA/TPA.',
    specialty: 'Rules R1–R16 • Citations',
    configured_agent_id: null,
  },
  {
    key: 'remedy',
    name: 'Banker LSR & Remedy Drafter',
    role: 'Credit Pre-Sanction & Form 21 Specialist',
    goal: 'Produces Form 21 checklists, Bank NOC letters & Banker LSR scrutiny memos.',
    specialty: 'LSR • Form 21 • Bank NOC',
    configured_agent_id: null,
  },
];

export const LyzrAgentsPage: React.FC = () => {
  const { activeCase, casesList, selectCase, apiFetch, openEvidence, showToast } = useBhoomi();

  const [blueprints, setBlueprints] = useState<AgentBlueprint[]>(DEFAULT_BLUEPRINTS);
  const [serverMode, setServerMode] = useState<'lyzr_live' | 'local_preview'>('local_preview');

  // Session-only browser credentials (stored only in sessionStorage, never localStorage/git)
  const [showConfig, setShowConfig] = useState<boolean>(false);
  const [apiKey, setApiKey] = useState<string>(() => sessionStorage.getItem('lyzr_api_key') || '');
  const [managerId, setManagerId] = useState<string>(
    () => sessionStorage.getItem('lyzr_manager_id') || ''
  );
  const [kisanId, setKisanId] = useState<string>(() => sessionStorage.getItem('lyzr_kisan_id') || '');
  const [legalId, setLegalId] = useState<string>(() => sessionStorage.getItem('lyzr_legal_id') || '');
  const [remedyId, setRemedyId] = useState<string>(
    () => sessionStorage.getItem('lyzr_remedy_id') || ''
  );
  const [providerId, setProviderId] = useState<string>('OpenAI');
  const [modelName, setModelName] = useState<string>('gpt-4o-mini');
  const [credId, setCredId] = useState<string>('lyzr_openai');
  const [provisioning, setProvisioning] = useState<boolean>(false);

  // Orchestration query state
  const [persona, setPersona] = useState<'farmer' | 'banker' | 'auditor'>('farmer');
  const [language, setLanguage] = useState<'en' | 'kn' | 'hi'>('en');
  const [queryInput, setQueryInput] = useState<string>(
    'Explain what issues block a bank loan on this land and what I should do next.'
  );
  const [running, setRunning] = useState<boolean>(false);
  const [lastResult, setLastResult] = useState<OrchestrateResult | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const loadStatus = useCallback(async () => {
    try {
      const res = await apiFetch('/lyzr/status');
      if (res.ok) {
        const data = await res.json();
        setServerMode(data.mode === 'lyzr_live' ? 'lyzr_live' : 'local_preview');
        if (Array.isArray(data.agents)) {
          setBlueprints(data.agents);
        }
      }
    } catch {
      // Keep default blueprints cleanly
    }
  }, [apiFetch]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const effectiveLive =
    serverMode === 'lyzr_live' || Boolean(apiKey.trim() && (managerId.trim() || kisanId.trim() || legalId.trim() || remedyId.trim()));

  const saveSessionCredentials = () => {
    sessionStorage.setItem('lyzr_api_key', apiKey.trim());
    sessionStorage.setItem('lyzr_manager_id', managerId.trim());
    sessionStorage.setItem('lyzr_kisan_id', kisanId.trim());
    sessionStorage.setItem('lyzr_legal_id', legalId.trim());
    sessionStorage.setItem('lyzr_remedy_id', remedyId.trim());
    showToast('Lyzr Studio session credentials saved in browser sessionStorage.', 'ok');
    setShowConfig(false);
  };

  const clearSessionCredentials = () => {
    sessionStorage.removeItem('lyzr_api_key');
    sessionStorage.removeItem('lyzr_manager_id');
    sessionStorage.removeItem('lyzr_kisan_id');
    sessionStorage.removeItem('lyzr_legal_id');
    sessionStorage.removeItem('lyzr_remedy_id');
    setApiKey('');
    setManagerId('');
    setKisanId('');
    setLegalId('');
    setRemedyId('');
    showToast('Cleared browser Lyzr session credentials.', 'ok');
  };

  const handleProvisionAgents = async () => {
    if (!apiKey.trim()) {
      showToast('Paste your LYZR_API_KEY first to auto-provision the 4 agents.', 'warn');
      return;
    }
    setProvisioning(true);
    try {
      const res = await apiFetch('/lyzr/provision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: apiKey.trim(),
          provider_id: providerId,
          model: modelName,
          llm_credential_id: credId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.detail || 'Lyzr provisioning failed.', 'err');
        return;
      }
      const mgr = data.manager_agent_id || '';
      const w = data.worker_agent_ids || {};
      setManagerId(mgr);
      setKisanId(w.kisan || '');
      setLegalId(w.legal || '');
      setRemedyId(w.remedy || '');
      sessionStorage.setItem('lyzr_api_key', apiKey.trim());
      sessionStorage.setItem('lyzr_manager_id', mgr);
      sessionStorage.setItem('lyzr_kisan_id', w.kisan || '');
      sessionStorage.setItem('lyzr_legal_id', w.legal || '');
      sessionStorage.setItem('lyzr_remedy_id', w.remedy || '');
      showToast('Provisioned all 4 BhoomiAI agents inside Lyzr Agent Studio!', 'ok');
    } catch {
      showToast('Failed to contact Lyzr provisioning endpoint.', 'err');
    } finally {
      setProvisioning(false);
    }
  };

  const runOrchestration = async (
    qText?: string,
    overridePersona?: 'farmer' | 'banker' | 'auditor',
    overrideLang?: 'en' | 'kn' | 'hi'
  ) => {
    const finalQuery = (qText ?? queryInput).trim();
    if (!finalQuery) return;
    const p = overridePersona ?? persona;
    const l = overrideLang ?? language;
    if (qText) setQueryInput(qText);
    if (overridePersona) setPersona(overridePersona);
    if (overrideLang) setLanguage(overrideLang);

    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, sender: 'user', text: finalQuery },
    ]);
    setRunning(true);

    try {
      const workerOverrides: Record<string, string> = {};
      if (kisanId.trim()) workerOverrides.kisan = kisanId.trim();
      if (legalId.trim()) workerOverrides.legal = legalId.trim();
      if (remedyId.trim()) workerOverrides.remedy = remedyId.trim();

      const res = await apiFetch('/lyzr/orchestrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          case_id: activeCase?.case_id || 'BHOOMI-DEMO-001',
          query: finalQuery,
          persona: p,
          language: l,
          api_key_override: apiKey.trim() || undefined,
          manager_agent_id_override: managerId.trim() || undefined,
          worker_agent_ids_override: Object.keys(workerOverrides).length ? workerOverrides : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.detail || 'Lyzr orchestration failed.', 'err');
        return;
      }
      setLastResult(data as OrchestrateResult);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'lyzr',
          text: data.reply,
          result: data as OrchestrateResult,
        },
      ]);
    } catch {
      showToast('Failed to execute Lyzr multi-agent orchestration.', 'err');
    } finally {
      setRunning(false);
    }
  };

  const speakReply = (text: string, langCode: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      showToast('Browser speech synthesis unavailable.', 'warn');
      return;
    }
    window.speechSynthesis.cancel();
    const cleaned = text.replace(/[#*`>-]/g, ' ').slice(0, 750);
    const utt = new SpeechSynthesisUtterance(cleaned);
    utt.lang = langCode === 'kn' ? 'kn-IN' : langCode === 'hi' ? 'hi-IN' : 'en-IN';
    utt.rate = 1.02;
    window.speechSynthesis.speak(utt);
  };

  const iconForAgent = (key: string) => {
    if (key === 'manager') return <Cpu className="h-4 w-4" />;
    if (key === 'kisan') return <Users className="h-4 w-4" />;
    if (key === 'legal') return <Scale className="h-4 w-4" />;
    return <Landmark className="h-4 w-4" />;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* 1. HERO HEADER & CONNECTION STATUS */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-950 px-3 py-1 text-[11px] font-bold text-emerald-200">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                LYZR AGENT STUDIO ORCHESTRATION
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold border ${
                  effectiveLive
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    effectiveLive ? 'bg-emerald-600 animate-pulse' : 'bg-amber-500'
                  }`}
                />
                {effectiveLive
                  ? 'Connected: Lyzr Live Multi-Agent Inference'
                  : 'Case-Grounded Preview (Connect $100 Lyzr Credits for Live LLM)'}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                Case: {activeCase?.case_id || 'BHOOMI-DEMO-001'} • Sy {activeCase?.survey_number || '84/1'}
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              BhoomiAI Multi-Agent Hub — Rules Decide, Lyzr Explains
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 max-w-3xl">
              Orchestrates a Manager Supervisor across 3 domain workers (<strong>Kisan Sahayaka</strong>,{' '}
              <strong>Karnataka Law &amp; R1–R16 Auditor</strong>, and <strong>Banker LSR &amp; Form 21 Drafter</strong>), grounded strictly on deterministic findings.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {casesList.length > 1 && (
              <select
                value={activeCase?.case_id || 'BHOOMI-DEMO-001'}
                onChange={(e) => selectCase(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
              >
                {casesList.map((c) => (
                  <option key={c.case_id} value={c.case_id}>
                    {c.case_id} · Sy {c.survey_number || 'N/A'} ({c.discrepancies_count} issues)
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setShowConfig((s) => !s)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-4 py-2 text-xs font-bold text-white cursor-pointer transition shadow-xs"
            >
              <Settings2 className="h-3.5 w-3.5 text-amber-400" />
              <span>{showConfig ? 'Hide Lyzr Setup' : 'Connect $100 Lyzr Credits'}</span>
            </button>
          </div>
        </div>

        {/* Collapsible Lyzr Studio API Key + Auto-Provision Panel */}
        {showConfig && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-emerald-700" />
                <h2 className="text-sm font-extrabold text-slate-900">
                  Lyzr Agent Studio Credentials &amp; 1-Click Agent Provisioner
                </h2>
              </div>
              <span className="text-[11px] font-medium text-slate-600">
                Browser keys stay strictly in <code className="bg-white px-1.5 py-0.5 rounded">sessionStorage</code> (wiped when tab closes).
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div className="md:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">LYZR_API_KEY</label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="sk-default-... (from studio.lyzr.ai)"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Provider / Model</label>
                <div className="flex gap-1.5">
                  <input
                    value={providerId}
                    onChange={(e) => setProviderId(e.target.value)}
                    className="w-24 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  />
                  <input
                    value={modelName}
                    onChange={(e) => setModelName(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Credential ID</label>
                <input
                  value={credId}
                  onChange={(e) => setCredId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Manager Agent ID</label>
                <input
                  value={managerId}
                  onChange={(e) => setManagerId(e.target.value)}
                  placeholder="Auto-filled on provision"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-mono text-[11px]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Kisan Worker ID</label>
                <input
                  value={kisanId}
                  onChange={(e) => setKisanId(e.target.value)}
                  placeholder="Optional specialist ID"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-mono text-[11px]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Legal Worker ID</label>
                <input
                  value={legalId}
                  onChange={(e) => setLegalId(e.target.value)}
                  placeholder="Optional specialist ID"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-mono text-[11px]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Banker/Remedy Worker ID</label>
                <input
                  value={remedyId}
                  onChange={(e) => setRemedyId(e.target.value)}
                  placeholder="Optional specialist ID"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-mono text-[11px]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-[11px] text-slate-600">
                Or run offline CLI setup:{' '}
                <code className="rounded bg-white px-2 py-0.5 border border-slate-200 font-mono">
                  LYZR_API_KEY=... PYTHONPATH=backend python3 backend/scripts/setup_lyzr_agents.py
                </code>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={clearSessionCredentials}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={handleProvisionAgents}
                  disabled={provisioning}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{provisioning ? 'Creating in Lyzr...' : 'Auto-Provision 4 Agents in Lyzr'}</span>
                </button>
                <button
                  type="button"
                  onClick={saveSessionCredentials}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Save Session Keys</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. LIVE 4-AGENT TOPOLOGY GRID */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {blueprints.map((ag) => {
          const isManager = ag.key === 'manager';
          const isRouted =
            lastResult?.routed_workers.includes(ag.key) || (isManager && Boolean(lastResult));
          const stepTrace = lastResult?.trace.find((tr) => tr.agent === ag.key);
          const effectiveId =
            ag.key === 'manager'
              ? managerId || ag.configured_agent_id
              : ag.key === 'kisan'
              ? kisanId || ag.configured_agent_id
              : ag.key === 'legal'
              ? legalId || ag.configured_agent_id
              : remedyId || ag.configured_agent_id;

          return (
            <div
              key={ag.key}
              className={`rounded-2xl border p-4 transition shadow-2xs space-y-2 ${
                isRouted
                  ? 'border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider ${
                    isManager
                      ? 'bg-emerald-900 text-white'
                      : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  {iconForAgent(ag.key)}
                  <span>{isManager ? 'Manager' : 'Worker'}</span>
                </span>
                {stepTrace ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    <Clock className="h-2.5 w-2.5" /> {stepTrace.duration_ms}ms
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold text-slate-400">
                    {effectiveId ? 'Live ID Linked' : 'Standby'}
                  </span>
                )}
              </div>
              <h3 className="text-sm font-extrabold text-slate-900 leading-snug">{ag.name}</h3>
              <p className="text-[11px] text-slate-600 leading-relaxed">{ag.goal}</p>
              <p className="text-[10px] font-bold text-emerald-800">{ag.specialty}</p>
            </div>
          );
        })}
      </section>

      {/* 3. WORKBENCH: CONTROLS + CHAT + EXECUTION TRACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Chat & Playbooks */}
        <section className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          {/* Controls bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-bold text-slate-500 mr-1">Persona:</span>
              {(['farmer', 'banker', 'auditor'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPersona(p)}
                  className={`rounded-lg px-2.5 py-1 font-bold capitalize cursor-pointer ${
                    persona === p
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-bold text-slate-500 mr-1">Language:</span>
              {[
                { id: 'en', label: 'English' },
                { id: 'kn', label: 'ಕನ್ನಡ (Kannada)' },
                { id: 'hi', label: 'हिन्दी (Hindi)' },
              ].map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setLanguage(l.id as 'en' | 'kn' | 'hi')}
                  className={`rounded-lg px-2.5 py-1 font-bold cursor-pointer ${
                    language === l.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>

          {/* 6 One-Click Playbooks */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              One-Click Orchestration Playbooks
            </p>
            <div className="flex flex-wrap gap-2">
              {PLAYBOOKS.map((pb) => (
                <button
                  key={pb.label}
                  type="button"
                  disabled={running}
                  onClick={() => runOrchestration(pb.query, pb.persona, pb.language)}
                  className="rounded-xl border border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-950 transition cursor-pointer disabled:opacity-50"
                >
                  {pb.label}
                </button>
              ))}
            </div>
          </div>

          {/* Conversation Output */}
          <div className="space-y-3 min-h-[260px] max-h-[520px] overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            {messages.length === 0 && (
              <div className="py-10 text-center space-y-2">
                <Bot className="h-9 w-9 text-emerald-700 mx-auto" />
                <p className="text-sm font-bold text-slate-800">
                  Run a Playbook or Ask Any Question About Case {activeCase?.case_id || 'BHOOMI-DEMO-001'}
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  The Lyzr Manager Agent inspects your uploaded documents, deterministic R1–R16 findings, and routes to the right specialist workers.
                </p>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl p-4 text-xs leading-relaxed ${
                  m.sender === 'user'
                    ? 'ml-auto max-w-[82%] bg-slate-900 text-white font-semibold'
                    : 'bg-white border border-slate-200 text-slate-800 space-y-3 shadow-2xs'
                }`}
              >
                {m.sender === 'user' ? (
                  <p>{m.text}</p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900 uppercase">
                          {m.result?.mode === 'lyzr_live' ? 'Lyzr Live' : 'Grounded Preview'}
                        </span>
                        <span className="text-[11px] font-bold text-slate-600">
                          Workers: {m.result?.routed_workers.join(' + ')}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => speakReply(m.text, m.result?.language || language)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 cursor-pointer"
                      >
                        <Volume2 className="h-3.5 w-3.5 text-emerald-700" />
                        <span>Speak</span>
                      </button>
                    </div>

                    <div className="whitespace-pre-wrap font-sans text-xs sm:text-[13px] text-slate-800">
                      {m.text}
                    </div>

                    {m.result && m.result.grounded_citations.length > 0 && (
                      <div className="border-t border-slate-100 pt-2.5 space-y-1.5">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                          Grounded Documentary Evidence ({m.result.grounded_citations.length})
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {m.result.grounded_citations.slice(0, 4).map((cit, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                if (cit.document_id) {
                                  openEvidence({
                                    documentId: cit.document_id,
                                    documentName: cit.document_name || 'Document',
                                    page: cit.page || 1,
                                    highlightText: cit.excerpt,
                                  });
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-700 hover:text-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition cursor-pointer"
                            >
                              <FileText className="h-3 w-3" />
                              <span>
                                {cit.rule_id}: {cit.document_name} (p.{cit.page || 1})
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>

          {/* Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runOrchestration();
            }}
            className="flex gap-2"
          >
            <input
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Ask Lyzr Orchestrator about this parcel, Kannada summary, Form 21, or Banker LSR..."
              className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={running || !queryInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-5 py-2.5 text-xs sm:text-sm font-bold text-white disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-4 w-4" />
              <span>{running ? 'Running...' : 'Run Agents'}</span>
            </button>
          </form>
        </section>

        {/* Right: Orchestration Trace & Guardrail Disclosure */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <ArrowRight className="h-4 w-4 text-emerald-700" />
              <span>Agent Execution Trace</span>
            </h2>
            {lastResult ? (
              <div className="space-y-2.5">
                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600">
                  <div>
                    <strong>Session:</strong>{' '}
                    <span className="font-mono">{lastResult.session_id}</span>
                  </div>
                  <div>
                    <strong>Model:</strong>{' '}
                    <span className="font-mono">{lastResult.model}</span>
                  </div>
                </div>

                {lastResult.trace.map((tr, i) => (
                  <div
                    key={`${tr.agent}-${i}`}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-slate-900 capitalize">{tr.agent}</span>
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        {tr.duration_ms}ms · {tr.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-snug">{tr.output_summary}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Execute a playbook on the left to inspect Manager → Worker routing telemetry and latencies.
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 space-y-2 text-xs text-amber-950">
            <p className="font-extrabold flex items-center gap-1.5 text-sm">
              <ShieldCheck className="h-4 w-4 text-amber-700" />
              <span>Rules Decide, Lyzr Explains</span>
            </p>
            <p className="text-[11px] leading-relaxed">
              Python rules (<strong>R1–R15</strong> + geometric <strong>R12G</strong>), mortgage-release matching, and valuation abstention (&lt;3 verified comps) remain 100% deterministic. Lyzr orchestrates natural explanations, translations, and remediation drafts strictly from verified evidence.
            </p>
            <p className="text-[10px] text-amber-900 flex items-center gap-1 font-semibold">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              <span>Decision support only — NOT legal title certification.</span>
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
};
