import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  Loader2,
  ScrollText,
  Scale,
  Upload,
  Target,
} from 'lucide-react';
import { useBhoomi } from '../context/BhoomiContext';
import type { AssessmentStatus } from '../types/bhoomi';

interface Goal {
  code: string;
  label: string;
  label_kn: string;
  description: string;
  required_documents: string[];
}

interface PlanStep {
  step_id?: string;
  key: string;
  issue_key?: string;
  order: number;
  source: string;
  rule_id: string | null;
  title: string;
  title_kn?: string;
  why: string;
  office: string;
  what_to_do: string;
  documents_to_take: string[];
  what_you_receive: string;
  typical_duration: string;
  fee_note?: string;
  needs_professional: boolean;
  blocks_goal: boolean;
  severity: string;
  confidence: number | null;
  alternative_explanations: string[];
  /** What the farmer has done. Theirs to set; never clears a blocker. */
  application_status: string;
  /** Whether documents supporting the fix are in the case. Derived. */
  evidence_status: string;
  /** Whether a reviewer has confirmed it. Reviewers only. */
  verification_status: string;
  /** Set on steps whose finding has gone, saying why. */
  resolution_state?: string;
  finding_active?: boolean;
  farmer_notes?: string | null;
  reference_number?: string | null;
}

interface Plan {
  case_id: string;
  goal: { code: string; label: string; label_kn: string; description: string };
  steps: PlanStep[];
  resolved_steps: PlanStep[];
  verdict: {
    state: string;
    headline: string;
    analysis_complete: boolean;
    execution?: string;
    coverage?: string;
    coverage_sufficient?: boolean;
    not_assessed_rule_ids?: string[];
    failed_rule_ids: string[];
    blocking_open: number;
    advisory_open: number;
    filed_awaiting_confirmation: number;
    unconfirmed_disappearances: number;
    awaiting_verification: number;
    verified_resolved: number;
  };
  analysis_complete: boolean;
  coverage_sufficient?: boolean;
  assessment?: AssessmentStatus;
  failed_rule_ids: string[];
  next_action: { title: string; office: string; what_to_do: string; documents_to_take: string[] } | null;
  summary: {
    total_steps: number;
    blocking_steps: number;
    advisory_steps: number;
    steps_needing_a_professional: number;
    documents_missing: string[];
  };
  disclaimer: string;
}

/** Application layer: what the farmer has done. Labelled for a farmer. */
const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: 'not_started', label: 'Not started' },
  { value: 'in_progress', label: 'Working on it' },
  { value: 'awaiting_office', label: 'Waiting on the office' },
  { value: 'submitted', label: 'Application submitted' },
  { value: 'completed', label: 'I have done my part' },
  { value: 'blocked', label: 'Stuck' },
  { value: 'not_applicable', label: "Doesn't apply" },
];

const STATUS_STYLES: Record<string, string> = {
  not_started: 'bg-slate-100 text-slate-600',
  in_progress: 'bg-[#D6A84B]/25 text-[#7c5308]',
  awaiting_office: 'bg-sky-100 text-sky-800',
  submitted: 'bg-sky-100 text-sky-800',
  completed: 'bg-[#D6A84B]/25 text-[#7c5308]',
  blocked: 'bg-red-100 text-red-800',
  not_applicable: 'bg-slate-100 text-slate-400',
};

const EVIDENCE_LABELS: Record<string, string> = {
  none: 'No supporting document yet',
  awaiting: 'Filed — no document uploaded yet',
  uploaded: 'Document uploaded, issue still raised',
  supports_resolution: 'Documents show this resolved',
  insufficient: 'Finding gone, nothing explains why',
};

const VERIFICATION_LABELS: Record<string, string> = {
  unverified: 'Not verified',
  verified_resolved: 'Verified resolved',
  verified_unresolved: 'Reviewer says not resolved',
};

export const ResolvePage: React.FC = () => {
  const { activeCaseId, apiFetch, showToast, lang } = useBhoomi();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingStep, setSavingStep] = useState<string | null>(null);
  const [needsGoal, setNeedsGoal] = useState(false);

  const loadPlan = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/cases/${encodeURIComponent(activeCaseId)}/resolution-plan`);
      if (res.status === 409) {
        setNeedsGoal(true);
        setPlan(null);
      } else if (res.ok) {
        setNeedsGoal(false);
        setPlan(await res.json());
      }
    } catch {
      showToast('Could not load the resolution plan.', 'err');
    } finally {
      setLoading(false);
    }
  }, [activeCaseId, apiFetch, showToast]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch('/goals');
        if (res.ok && !cancelled) setGoals(await res.json());
      } catch {
        /* the goal list is not essential to render the page */
      }
    })();
    void loadPlan();
    return () => {
      cancelled = true;
    };
  }, [apiFetch, loadPlan]);

  const chooseGoal = async (code: string) => {
    setLoading(true);
    try {
      const res = await apiFetch(`/cases/${encodeURIComponent(activeCaseId)}/goal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal_code: code }),
      });
      if (!res.ok) {
        const err = await res.json();
        showToast(err.detail || 'Could not set the goal.', 'err');
        return;
      }
      setPlan(await res.json());
      setNeedsGoal(false);
    } finally {
      setLoading(false);
    }
  };

  const uploadEvidence = async (step: PlanStep, file: File) => {
    if (!step.step_id) return;
    setSavingStep(step.step_id);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch(`/resolution-steps/${encodeURIComponent(step.step_id)}/evidence`, {
        method: 'POST',
        body: fd,
      });
      const body = await res.json();
      if (!res.ok) {
        showToast(body.detail || 'Could not upload the evidence.', 'err');
        return;
      }
      if (body.plan) setPlan(body.plan);
      showToast(body.message || 'Evidence uploaded.', 'ok');
    } finally {
      setSavingStep(null);
    }
  };

  const updateStep = async (step: PlanStep, status: string) => {
    if (!step.step_id) return;
    setSavingStep(step.step_id);
    try {
      const res = await apiFetch(`/resolution-steps/${encodeURIComponent(step.step_id)}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ application_status: status }),
      });
      if (!res.ok) {
        const err = await res.json();
        showToast(err.detail || 'Could not save progress.', 'err');
        return;
      }
      setPlan(await res.json());
    } finally {
      setSavingStep(null);
    }
  };

  if (loading && !plan) {
    return (
      <div className="flex min-h-[320px] items-center justify-center gap-2 text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span className="text-sm">Working out what needs doing…</span>
      </div>
    );
  }

  // --- Goal selection ------------------------------------------------------
  if (needsGoal || !plan) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <header className="space-y-1">
          <h1 className="flex items-center gap-2 text-xl font-bold text-[#123D32]">
            <Target className="h-5 w-5 text-[#239B65]" />
            What do you want to do with this land?
          </h1>
          <p className="text-sm text-slate-600">
            The same records matter differently depending on your goal. Pick one and you
            get an ordered plan: which office, which documents, in what order.
          </p>
        </header>

        <div className="grid gap-3 sm:grid-cols-2">
          {goals.map((goal) => (
            <button
              key={goal.code}
              onClick={() => chooseGoal(goal.code)}
              className="rounded-2xl border border-[#164E49]/20 bg-white p-4 text-left transition hover:border-[#239B65] hover:shadow-md"
            >
              <h2 className="text-sm font-bold text-[#123D32]">{goal.label}</h2>
              {lang === 'kn' && goal.label_kn && (
                <p className="mt-0.5 text-xs font-semibold text-[#239B65]">{goal.label_kn}</p>
              )}
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{goal.description}</p>
              <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-bold text-[#239B65]">
                Build my plan <ArrowRight className="h-3 w-3" />
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const verdictStyle =
    plan.verdict.state === 'blocked' || plan.verdict.state === 'analysis_incomplete'
      ? 'border-red-300 bg-red-50 text-red-900'
      : plan.verdict.state === 'proceed_with_caution' ||
          plan.verdict.state === 'partial_coverage' ||
          plan.verdict.state === 'awaiting_verification'
        ? 'border-[#D6A84B]/50 bg-[#D6A84B]/10 text-[#7c5308]'
        : 'border-emerald-300 bg-emerald-50 text-emerald-900';

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#123D32]">{plan.goal.label}</h1>
          <p className="text-xs text-slate-600">{plan.goal.description}</p>
        </div>
        <button
          onClick={() => setNeedsGoal(true)}
          className="rounded-lg border border-[#164E49]/25 px-3 py-1.5 text-[11px] font-semibold text-[#123D32] hover:bg-[#F7F5EB]"
        >
          Change goal
        </button>
      </header>

      {plan.analysis_complete === false && (
        <div className="rounded-2xl border border-red-300 bg-red-50 p-4 text-red-900">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="text-sm font-bold">This analysis did not complete</p>
              <p className="mt-1 text-[11px]">
                {plan.failed_rule_ids.length > 0
                  ? `${plan.failed_rule_ids.length} check(s) failed (${plan.failed_rule_ids.join(', ')}). `
                  : 'A required workflow step did not finish. '}
                Previously known blockers stay in force. The plan below covers only what was assessed, so
                an empty result does not mean there is nothing wrong. Re-run the analysis before relying on it.
              </p>
            </div>
          </div>
        </div>
      )}

      {plan.analysis_complete === true && plan.coverage_sufficient === false && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <p className="text-sm font-bold">Partial evidence coverage</p>
          <p className="mt-1 text-[11px]">
            The workflow ran, but {plan.assessment?.not_assessed_rule_ids.length ?? 0} required check(s) could not be
            assessed ({(plan.assessment?.not_assessed_rule_ids || []).join(', ') || 'none listed'}). A plan with no blockers
            here is not a clean result.
          </p>
        </div>
      )}

      <div className={`rounded-2xl border p-4 ${verdictStyle}`}>
        <div className="flex items-start gap-2">
          {plan.verdict.state === 'blocked' ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <div>
            <p className="text-sm font-bold">{plan.verdict.headline}</p>
            <p className="mt-1 text-[11px] opacity-80">
              {plan.verdict.blocking_open} blocking &middot; {plan.verdict.advisory_open} advisory
              &middot; {plan.verdict.filed_awaiting_confirmation} filed, awaiting confirmation
              &middot; {plan.verdict.verified_resolved} verified resolved
            </p>
            {plan.verdict.unconfirmed_disappearances > 0 && (
              <p className="mt-1 text-[11px] font-semibold">
                {plan.verdict.unconfirmed_disappearances} finding(s) stopped being raised with no
                new document to explain why. They are still counted as open.
              </p>
            )}
          </div>
        </div>
      </div>

      {plan.next_action && (
        <div className="rounded-2xl border border-[#239B65]/40 bg-[#239B65]/5 p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#239B65]">
            Do this next
          </p>
          <h2 className="mt-1 text-sm font-bold text-[#123D32]">{plan.next_action.title}</h2>
          <p className="mt-1 text-xs text-slate-700">{plan.next_action.what_to_do}</p>
          <p className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#123D32]">
            <Building2 className="h-3.5 w-3.5" />
            {plan.next_action.office}
          </p>
        </div>
      )}

      <ol className="space-y-3">
        {plan.steps.map((step) => (
          <li
            key={step.key}
            className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#123D32] text-[11px] font-bold text-white">
                  {step.order}
                </span>
                <div>
                  <h2 className="text-sm font-bold text-[#123D32]">{step.title}</h2>
                  {lang === 'kn' && step.title_kn && (
                    <p className="text-xs font-semibold text-[#239B65]">{step.title_kn}</p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {step.blocks_goal && (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
                    Blocks this goal
                  </span>
                )}
                {step.needs_professional && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                    <Scale className="h-3 w-3" />
                    Needs a professional
                  </span>
                )}
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    STATUS_STYLES[step.application_status] || STATUS_STYLES.not_started
                  }`}
                >
                  {STATUS_OPTIONS.find((o) => o.value === step.application_status)?.label ||
                    step.application_status}
                </span>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-slate-700">{step.what_to_do}</p>

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-lg bg-[#F7F5EB] p-2.5">
                <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <Building2 className="h-3 w-3" /> Where to go
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-[#123D32]">{step.office}</p>
                <p className="mt-1 flex items-center gap-1 text-[10px] text-slate-500">
                  <Clock className="h-3 w-3" /> Usually {step.typical_duration}
                </p>
              </div>
              <div className="rounded-lg bg-[#F7F5EB] p-2.5">
                <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <ScrollText className="h-3 w-3" /> What you get back
                </p>
                <p className="mt-0.5 text-[11px] text-[#123D32]">{step.what_you_receive}</p>
                {step.fee_note && (
                  <p className="mt-1 text-[10px] text-slate-500">{step.fee_note}</p>
                )}
              </div>
            </div>

            {step.documents_to_take.length > 0 && (
              <div className="rounded-lg border border-slate-200 p-2.5">
                <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <ClipboardList className="h-3 w-3" /> Take these with you
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-700">
                  {step.documents_to_take.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
            )}

            {step.why && (
              <details className="rounded-lg bg-slate-50 p-2.5">
                <summary className="cursor-pointer text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Why this step
                  {typeof step.confidence === 'number' && (
                    <span className="ml-1 font-normal normal-case text-slate-400">
                      (confidence {Math.round(step.confidence * 100)}%)
                    </span>
                  )}
                </summary>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">{step.why}</p>
                {step.alternative_explanations.length > 0 && (
                  <>
                    <p className="mt-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Could also be explained by
                    </p>
                    <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[11px] text-slate-600">
                      {step.alternative_explanations.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </>
                )}
              </details>
            )}

            {step.reference_number && (
              <p className="flex items-center gap-1 text-[11px] text-slate-600">
                <FileText className="h-3 w-3" /> Reference: <strong>{step.reference_number}</strong>
              </p>
            )}

            {/* Three independent layers. Filing an application is not the
                same as fixing the problem, and neither is the same as a
                reviewer having checked, so they are never shown as one state. */}
            <div className="grid gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 sm:grid-cols-3">
              <div>
                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                  Your progress
                </p>
                <p className="text-[11px] font-semibold text-[#123D32]">
                  {STATUS_OPTIONS.find((o) => o.value === step.application_status)?.label ||
                    step.application_status}
                </p>
              </div>
              <div>
                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                  Evidence
                </p>
                <p className="text-[11px] text-slate-700">
                  {EVIDENCE_LABELS[step.evidence_status] || step.evidence_status}
                </p>
              </div>
              <div>
                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                  Verification
                </p>
                <p
                  className={
                    step.verification_status === 'verified_resolved'
                      ? 'text-[11px] font-semibold text-emerald-700'
                      : 'text-[11px] text-slate-700'
                  }
                >
                  {VERIFICATION_LABELS[step.verification_status] || step.verification_status}
                </p>
              </div>
              {step.blocks_goal && step.verification_status !== 'verified_resolved' && (
                <p className="text-[10px] text-slate-500 sm:col-span-3">
                  Marking this done records what you have filed. It stays blocking until the records
                  show it resolved or a reviewer confirms it.
                </p>
              )}
            </div>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[#239B65]/50 bg-[#239B65]/5 p-2.5 text-[11px] font-semibold text-[#123D32] hover:bg-[#239B65]/10">
              <Upload className="h-3.5 w-3.5" />
              <span>Upload the document you got back for this step</span>
              <input
                type="file"
                className="hidden"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                disabled={savingStep === step.step_id}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadEvidence(step, file);
                  e.target.value = '';
                }}
              />
            </label>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200 pt-2.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Update your progress
              </span>
              {STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  disabled={savingStep === step.step_id || step.application_status === opt.value}
                  onClick={() => updateStep(step, opt.value)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-40 ${
                    step.application_status === opt.value
                      ? 'bg-[#123D32] text-white'
                      : 'border border-[#164E49]/25 text-[#123D32] hover:bg-[#F7F5EB]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ol>

      {plan.resolved_steps.length > 0 && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-emerald-900">
            <CheckCircle2 className="h-4 w-4" /> Already resolved
          </h2>
          <ul className="mt-1.5 space-y-1 text-[11px] text-emerald-900">
            {plan.resolved_steps.map((s) => (
              <li key={s.key}>
                {s.title || s.key}
                {s.resolution_state === 'verified_resolved'
                  ? ' — verified by a reviewer'
                  : ' — awaiting reviewer confirmation'}
                {s.farmer_notes ? ` (${s.farmer_notes})` : ''}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="rounded-xl bg-slate-100 p-3 text-[10px] leading-relaxed text-slate-500">
        {plan.disclaimer}
      </p>
    </div>
  );
};
