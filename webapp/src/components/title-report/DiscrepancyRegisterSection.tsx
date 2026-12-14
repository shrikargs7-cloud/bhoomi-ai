import React from 'react';
import { AlertTriangle, CheckCircle2, FileText } from 'lucide-react';
import { EvidenceModalTarget } from '../../context/BhoomiContext';
import { DiscrepancyFinding } from '../../types/bhoomi';

interface DiscrepancyRegisterSectionProps {
  totalDiscrepanciesCount: number;
  filteredDiscrepancies: DiscrepancyFinding[];
  filterMode: string;
  role: 'farmer' | 'reviewer';
  reviewNotesMap: Record<string, string>;
  onChangeReviewNote: (discId: string, value: string) => void;
  onOpenEvidence: (target: EvidenceModalTarget) => void;
  onReviewDiscrepancy: (discId: string, decision: string, notes: string) => Promise<boolean>;
  /** False when a rule failed to run, so an empty register is not a clean one. */
  analysisComplete?: boolean;
  /** False when some required checks could not be assessed (execution may still have succeeded). */
  coverageSufficient?: boolean;
  notAssessedRuleIds?: string[];
  failedRuleIds?: string[];
}

const INCOMPLETE_NOTICE_CLASS =
  'mb-3 rounded-xl border border-red-300 bg-red-50 p-3 text-[11px] text-red-900';

/** Section 02: Evidence-linked discrepancy register with reviewer triage bar. */
export const DiscrepancyRegisterSection: React.FC<DiscrepancyRegisterSectionProps> = ({
  totalDiscrepanciesCount,
  filteredDiscrepancies,
  filterMode,
  role,
  reviewNotesMap,
  onChangeReviewNote,
  onOpenEvidence,
  onReviewDiscrepancy,
  analysisComplete = false,
  coverageSufficient = false,
  notAssessedRuleIds = [],
  failedRuleIds = [],
}) => {
  const incompleteNotice = !analysisComplete ? (
    <div className={INCOMPLETE_NOTICE_CLASS}>
      <strong>This analysis did not complete.</strong>
      {failedRuleIds.length > 0 && ` ${failedRuleIds.length} check(s) failed (${failedRuleIds.join(', ')}).`}
      {' '}Known issues stay open, and the absence of a finding is not evidence that nothing is wrong.
      Re-run the analysis before relying on this report.
    </div>
  ) : !coverageSufficient ? (
    <div className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-900">
      <strong>Partial coverage.</strong> The workflow ran, but {notAssessedRuleIds.length} required check(s)
      could not be assessed from the documents provided{notAssessedRuleIds.length > 0 && ` (${notAssessedRuleIds.join(', ')})`}.
      Findings below come only from the checks that could be assessed.
    </div>
  ) : null;

  if (filteredDiscrepancies.length === 0) {
    // An empty register from an incomplete analysis must never be presented as
    // a clean result: that is the single most misleading thing this page can say.
    const clean = totalDiscrepanciesCount === 0 && analysisComplete && coverageSufficient;
    return (
      <div className="mt-4 space-y-4">
        {incompleteNotice}
        <div
          className={
            clean
              ? 'rounded-xl border border-emerald-200 bg-emerald-50/70 p-6 text-center'
              : 'rounded-xl border border-slate-200 bg-slate-50 p-6 text-center'
          }
        >
          {clean ? (
            <CheckCircle2 className="mx-auto h-8 w-8 text-[#239B65]" />
          ) : (
            <AlertTriangle className="mx-auto h-8 w-8 text-[#D6A84B]" />
          )}
          <p className="mt-2 text-sm font-bold text-[#123D32]">
            {totalDiscrepanciesCount !== 0
              ? `No discrepancies match filter "${filterMode}"`
              : clean
                ? 'No Cross-Document Discrepancies Detected'
                : analysisComplete
                  ? 'No findings in the checks that could be assessed'
                  : 'No findings — but the analysis did not complete'}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {totalDiscrepanciesCount !== 0
              ? 'Switch filter back to "All" to view all detected findings.'
              : clean
                ? 'Every required check was assessed and raised nothing. This is not a certification of title and not a professional verification: it means the checks found nothing outstanding in what was provided.'
                : analysisComplete
                  ? 'Some required checks had no evidence to assess, so this result does not cover them. Supply the missing documents.'
                  : 'The analysis did not complete, so this result does not cover every check. Re-run the analysis.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-4">
      {incompleteNotice}
      {filteredDiscrepancies.map((disc) => (
        <div
          key={disc.id}
          className="rounded-xl border border-slate-200 bg-[#fdfcf8] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <span className="font-mono text-[11px] font-bold text-[#164E49]">
                Rule {disc.rule_id} • {disc.id}
              </span>
              <h3 className="text-sm font-extrabold text-[#123D32]">{disc.rule_name}</h3>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  disc.severity.toLowerCase().includes('review') || disc.severity === 'High'
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {disc.severity}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                  disc.review_status === 'approved'
                    ? 'bg-emerald-100 text-emerald-800'
                    : disc.review_status === 'rejected'
                    ? 'bg-slate-200 text-slate-700'
                    : disc.review_status === 'escalated'
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-[#D6A84B]/25 text-[#7c5308]'
                }`}
              >
                {disc.review_status}
              </span>
            </div>
          </div>

          <p className="text-xs text-slate-700 leading-relaxed">{disc.explanation}</p>

          <p className="text-[11px] text-slate-500 italic">
            Severity Rule: {disc.severity_rationale}
          </p>

          {typeof disc.confidence === 'number' && (
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Rule confidence
              </span>
              <div
                className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-200"
                role="meter"
                aria-valuenow={Math.round(disc.confidence * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Rule confidence"
              >
                <div
                  className={`h-full rounded-full ${
                    disc.confidence >= 0.85
                      ? 'bg-[#239B65]'
                      : disc.confidence >= 0.65
                        ? 'bg-[#D6A84B]'
                        : 'bg-slate-400'
                  }`}
                  style={{ width: `${Math.max(disc.confidence * 100, 4)}%` }}
                />
              </div>
              <span className="text-[11px] font-semibold text-slate-600">
                {Math.round(disc.confidence * 100)}%
              </span>
              <span className="text-[10px] text-slate-400">
                limited by the lowest-confidence field read
              </span>
            </div>
          )}

          {disc.alternative_explanations && disc.alternative_explanations.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Rule out first &mdash; legitimate causes
              </p>
              <ul className="list-disc space-y-1 pl-4 text-[11px] text-slate-600">
                {disc.alternative_explanations.map((alt, idx) => (
                  <li key={idx}>{alt}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Clickable Evidence Citation Pills */}
          <div className="rounded-lg bg-white p-3 border border-slate-200">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
              Evidence Citations (Click to inspect PDF source &amp; bounding box)
            </p>
            <div className="flex flex-wrap gap-2">
              {disc.evidence_refs.map((ev, idx) => (
                <button
                  key={idx}
                  onClick={() =>
                    onOpenEvidence({
                      documentId: ev.document_id,
                      documentName: ev.document_name,
                      page: ev.page,
                      highlightBBox: ev.bounding_box,
                      highlightText: ev.original_text,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#164E49]/25 bg-[#F7F5EB] px-2.5 py-1.5 text-[11px] font-semibold text-[#123D32] hover:bg-[#239B65] hover:text-white transition cursor-pointer text-left"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {ev.document_name} (p.{ev.page}): &ldquo;{ev.original_text.slice(0, 52)}
                    {ev.original_text.length > 52 ? '…' : ''}&rdquo;
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-lg bg-emerald-50/70 p-2.5 text-xs text-[#123D32] border border-emerald-200/70">
            <strong>Recommended Next Step:</strong> {disc.suggested_next_step}
          </div>

          {/* Reviewer Decision Bar */}
          {role === 'reviewer' && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
              <input
                type="text"
                value={reviewNotesMap[disc.id] ?? (disc.reviewer_notes || '')}
                onChange={(e) => onChangeReviewNote(disc.id, e.target.value)}
                placeholder="Reviewer notes / verification memo..."
                className="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-[#239B65] focus:outline-none"
              />
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() =>
                    onReviewDiscrepancy(
                      disc.id,
                      'approved',
                      reviewNotesMap[disc.id] || 'Verified against record evidence'
                    )
                  }
                  className="rounded-lg bg-[#239B65] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1b8153] cursor-pointer"
                >
                  Approve Finding
                </button>
                <button
                  onClick={() =>
                    onReviewDiscrepancy(
                      disc.id,
                      'escalated',
                      reviewNotesMap[disc.id] || 'Escalated for licensed advocate/surveyor verification'
                    )
                  }
                  className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                >
                  Escalate
                </button>
                <button
                  onClick={() =>
                    onReviewDiscrepancy(
                      disc.id,
                      'rejected',
                      reviewNotesMap[disc.id] || 'Dismissed after reviewer verification'
                    )
                  }
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
