import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Landmark,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Download,
  Calculator,
  GitBranch,
  MapPin,
  FileSearch,
  Scale,
  Clock,
  Sparkles,
  UserCheck,
  ShieldAlert,
  Play,
  ArrowRight,
  Lock,
} from 'lucide-react';
import { useBhoomi } from '../context/BhoomiContext';
import { ValuationResponse } from '../types/bhoomi';

function formatInr(val?: number | null): string {
  if (val === undefined || val === null) return '—';
  if (val >= 100000) return `₹${(val / 100000).toFixed(2)} Lakh (₹${val.toLocaleString('en-IN')})`;
  return `₹${val.toLocaleString('en-IN')}`;
}

export const BankPortalPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    activeCase,
    casesList,
    loading,
    selectCase,
    openEvidence,
    reviewDiscrepancy,
    downloadReadinessPdf,
    rerunPipeline,
    apiFetch,
    showToast,
    journey,
    recordBankDecision,
    setRole,
  } = useBhoomi();

  const [valData, setValData] = useState<ValuationResponse | null>(null);
  const [ltvPct, setLtvPct] = useState<number>(65);
  const [loadingComps, setLoadingComps] = useState(false);
  const [discNotes, setDiscNotes] = useState<Record<string, string>>({});
  const [officerRemarks, setOfficerRemarks] = useState<string>(
    journey.bankDecisionNotes ||
      'KLR Act S.128 Form 21 Pauti Khata, HSA S.6 surviving daughter affidavits, and Canara Bank NOC required prior to final disbursement.'
  );

  const loadValuation = useCallback(async () => {
    if (!activeCase) return;
    try {
      const res = await apiFetch(`/cases/${encodeURIComponent(activeCase.case_id)}/valuation`);
      if (res.ok) setValData(await res.json());
    } catch {
      // fallback gracefully
    }
  }, [activeCase, apiFetch]);

  useEffect(() => {
    setRole('reviewer');
  }, [setRole]);

  useEffect(() => {
    loadValuation();
  }, [loadValuation]);

  useEffect(() => {
    if (journey.bankDecisionNotes) {
      setOfficerRemarks(journey.bankDecisionNotes);
    }
  }, [journey.bankDecisionNotes, activeCase?.case_id]);

  if (loading && !activeCase) {
    return (
      <div className="mx-auto max-w-7xl p-8 text-center text-sm text-slate-500">
        Loading Bank Credit &amp; Underwriting Section...
      </div>
    );
  }

  if (!activeCase) return null;

  const discs = activeCase.discrepancies;
  const pendingDiscs = discs.filter((d) => d.review_status === 'pending').length;
  const encumbranceFields = activeCase.documents.flatMap((d) =>
    d.extracted_fields
      .filter((f) => f.field_name === 'column_11_encumbrance')
      .map((f) => ({ doc: d, field: f }))
  );

  const extentFields = activeCase.documents.flatMap((d) =>
    d.extracted_fields
      .filter((f) => f.field_name.toLowerCase().includes('extent'))
      .map((f) => ({ doc: d, field: f }))
  );

  const primaryApplicant =
    activeCase.persons.find((p) => !p.is_deceased)?.canonical_name || 'Applicant on Record';
  const deceasedOwners = activeCase.persons.filter((p) => p.is_deceased);

  const handleLoadDemoComps = async () => {
    setLoadingComps(true);
    try {
      const res = await apiFetch(
        `/cases/${encodeURIComponent(activeCase.case_id)}/comparables/load-demo`,
        { method: 'POST' }
      );
      if (res.ok) {
        setValData(await res.json());
        showToast('Loaded 3 verified Sub-Registrar comparable sales.', 'ok');
      }
    } finally {
      setLoadingComps(false);
    }
  };

  const lowEstimateInr = valData?.estimated_range_inr?.[0] ?? null;
  const highEstimateInr = valData?.estimated_range_inr?.[1] ?? null;
  const maxEligibleLoanInr =
    lowEstimateInr !== null ? Math.round((lowEstimateInr * ltvPct) / 100) : null;
  const coverageRatio =
    maxEligibleLoanInr !== null && journey.requestedAmountInr > 0
      ? (lowEstimateInr! / journey.requestedAmountInr).toFixed(2)
      : null;

  const verdictBadge = () => {
    if (journey.bankDecision === 'approved_for_sanction') {
      return {
        cls: 'bg-emerald-500 text-white',
        text: 'APPROVED FOR LOAN SANCTION',
      };
    }
    if (journey.bankDecision === 'escalated_panel') {
      return {
        cls: 'bg-rose-600 text-white',
        text: 'ESCALATED TO PANEL ADVOCATE',
      };
    }
    if (journey.bankDecision === 'conditional_hold' || discs.length > 0) {
      return {
        cls: 'bg-[#D6A84B] text-[#123D32]',
        text:
          discs.length > 0
            ? `CONDITIONAL HOLD — ${discs.length} LEGAL ITEMS TO CLEAR`
            : 'CONDITIONAL HOLD ISSUED',
      };
    }
    return {
      cls: 'bg-emerald-500 text-white',
      text: 'CLEARED FOR CREDIT SANCTION',
    };
  };

  const verdict = verdictBadge();

  const complianceItems = [
    {
      act: 'Karnataka Land Revenue Act, 1964 (Sec. 128)',
      req: 'Pauti Khata / Form 21 Inheritance Mutation',
      ok: !discs.some((d) => d.rule_id === 'R1' || d.rule_id === 'R3'),
      note: discs.some((d) => d.rule_id === 'R1' || d.rule_id === 'R3')
        ? journey.form21Prepared
          ? 'Form 21 Petition Draft Prepared by Farmer — Awaiting Nadakacheri Order'
          : 'Blocked: Deceased Khatedar on 2023 RTC; Form 21 required'
        : 'Current owner recorded cleanly on RTC',
    },
    {
      act: 'Hindu Succession (Amendment) Act, 2005 (Sec. 6)',
      req: 'Coparcenary Heirs & No-Objection Affidavits',
      ok: discs.length === 0,
      note:
        discs.length > 0
          ? 'Verify Vamsha Vruksha & collect ₹20 e-stamp NOC from surviving daughters (Radhamma, Manjula)'
          : 'No unverified succession claims on file',
    },
    {
      act: 'Transfer of Property Act, 1882 (Sec. 58 & 60)',
      req: 'Existing Crop Loan / Charge Closure (Column 11)',
      ok: !discs.some((d) => d.rule_id === 'R5'),
      note: discs.some((d) => d.rule_id === 'R5')
        ? journey.nocLetterPrepared
          ? 'Bank NOC Letter Prepared — Collect Canara Bank Bidadi Closure Certificate'
          : 'RTC Col 11 shows Rs. 1,50,000 Canara Bank charge (MR/2019-20/41); NOC missing'
        : 'Zero unresolved prior charges reported',
    },
    {
      act: 'Karnataka Survey Settlement / 11E Sketch',
      req: 'Extent Reconciliation (RTC vs Registered Deed)',
      ok: !discs.some((d) => d.rule_id === 'R2'),
      note: discs.some((d) => d.rule_id === 'R2')
        ? '0.50 Acre variance (RTC 1-35 vs Partition Deed 2-15); lend conservatively on 1.875 ac pending Phodi'
        : 'Extent matches cleanly across deed & RTC',
    },
  ];

  return (
    <div className="min-h-screen bg-[#F7F5EB] pb-12">
      {/* 1. TOP BANK CREDIT & SCRUTINY HEADER */}
      <div className="bg-[#123D32] text-white border-b border-[#164E49] px-6 py-5 shadow-md">
        <div className="mx-auto max-w-[1400px] space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-0.5 text-[11px] font-bold text-[#D6A84B]">
                  <Landmark className="h-3.5 w-3.5" />
                  BANK UNDERWRITING &amp; CREDIT SCRUTINY PORTAL
                </span>
                <span className={`rounded-full px-3 py-0.5 text-[11px] font-extrabold ${verdict.cls}`}>
                  {verdict.text}
                </span>
                {journey.submittedToBank && (
                  <span className="rounded-full bg-sky-500/25 border border-sky-300/40 px-2.5 py-0.5 text-[11px] font-bold text-sky-100">
                    Submitted by Farmer ({journey.submittedAt})
                  </span>
                )}
              </div>

              <h1 className="mt-2 text-xl sm:text-2xl font-extrabold tracking-tight">
                {activeCase.case_name} — Bank Loan Due Diligence
              </h1>
              <p className="text-xs text-emerald-100/85 mt-0.5">
                Case ID: <span className="font-mono font-bold text-white">{activeCase.case_id}</span> •{' '}
                Survey No. {activeCase.survey_number || '84/1'} •{' '}
                {[activeCase.village, activeCase.hobli, activeCase.taluk, activeCase.district]
                  .filter(Boolean)
                  .join(', ')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {casesList.length > 1 && (
                <div className="flex items-center rounded-xl bg-[#0d2c24] p-1 border border-white/15 text-xs font-semibold">
                  {casesList.slice(0, 2).map((c) => (
                    <button
                      key={c.case_id}
                      type="button"
                      onClick={() => selectCase(c.case_id)}
                      className={`rounded-lg px-2.5 py-1.5 cursor-pointer transition ${
                        c.case_id === activeCase.case_id
                          ? 'bg-[#239B65] text-white'
                          : 'text-emerald-100/75 hover:text-white'
                      }`}
                    >
                      {c.case_id}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setRole('farmer');
                  navigate('/');
                }}
                className="rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
              >
                ← Back to Farmer View
              </button>

              <button
                type="button"
                onClick={downloadReadinessPdf}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#239B65] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1e8758] cursor-pointer shadow-xs"
              >
                <Download className="h-4 w-4" />
                <span>Export Bank Scrutiny PDF</span>
              </button>
            </div>
          </div>

          {/* 5-Column Bank Deal Summary Strip */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 pt-1">
            <div className="rounded-xl bg-[#0d2c24] border border-white/10 p-3">
              <p className="text-[10px] font-bold uppercase text-emerald-200/70">Loan Purpose &amp; Ask</p>
              <p className="text-sm font-extrabold text-white mt-0.5 truncate">{journey.loanPurpose}</p>
              <p className="text-xs font-bold text-[#D6A84B]">{formatInr(journey.requestedAmountInr)}</p>
            </div>

            <div className="rounded-xl bg-[#0d2c24] border border-white/10 p-3">
              <p className="text-[10px] font-bold uppercase text-emerald-200/70">Applicant / Deceased Risk</p>
              <p className="text-sm font-extrabold text-white mt-0.5 truncate">{primaryApplicant}</p>
              <p className="text-[11px] text-rose-300 font-semibold">
                {deceasedOwners.length > 0
                  ? `${deceasedOwners.length} deceased owner on RTC`
                  : 'Living title holder confirmed'}
              </p>
            </div>

            <div className="rounded-xl bg-[#0d2c24] border border-white/10 p-3">
              <p className="text-[10px] font-bold uppercase text-emerald-200/70">Conservative Extent</p>
              <p className="text-sm font-extrabold text-white mt-0.5">
                {valData?.subject_extent_acres ? `${valData.subject_extent_acres} Acres` : '1.875 Acres'}
              </p>
              <p className="text-[11px] text-emerald-200/80">
                {extentFields.length > 0 ? extentFields[0].field.original_text : 'Verified RTC extent'}
              </p>
            </div>

            <div className="rounded-xl bg-[#0d2c24] border border-white/10 p-3">
              <p className="text-[10px] font-bold uppercase text-emerald-200/70">Existing Encumbrances</p>
              <p className="text-sm font-extrabold text-white mt-0.5">
                {encumbranceFields.length > 0 ? '1 Active Note (₹1.5L)' : 'None Flagged'}
              </p>
              <p className="text-[11px] text-amber-200 truncate">
                {encumbranceFields.length > 0
                  ? 'Canara Bank Bidadi (NOC pending)'
                  : 'No prior bank lien'}
              </p>
            </div>

            <div className="rounded-xl bg-[#0d2c24] border border-white/10 p-3">
              <p className="text-[10px] font-bold uppercase text-emerald-200/70">Farmer Prep Status</p>
              <p className="text-sm font-extrabold text-white mt-0.5">
                {activeCase.documents.length} Docs Verified
              </p>
              <p className="text-[11px] text-emerald-200">
                Form 21: {journey.form21Prepared ? 'Ready' : 'Pending'} • NOC:{' '}
                {journey.nocLetterPrepared ? 'Ready' : 'Pending'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* MAIN BODY CONTAINER */}
      <div className="mx-auto max-w-[1400px] px-4 py-6 lg:px-6 space-y-6">
        {/* 2. COLLATERAL VALUATION, LTV ELIGIBILITY & COMP BENCHMARKS */}
        <section className="rounded-2xl border border-[#164E49]/15 bg-white p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-[#123D32] flex items-center gap-2">
                <Calculator className="h-5 w-5 text-[#239B65]" />
                <span>Collateral Valuation, LTV &amp; Sanction Eligibility (SPEC §10 Abstention Guard)</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Underwriting uses strictly conservative verified extent and verified Sub-Registrar comparable sales (minimum 3 required).
              </p>
            </div>

            <div className="flex items-center gap-2">
              {valData?.abstained && (
                <button
                  type="button"
                  onClick={handleLoadDemoComps}
                  disabled={loadingComps}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#D6A84B] px-3.5 py-2 text-xs font-extrabold text-[#123D32] hover:bg-[#e5b75a] cursor-pointer shadow-xs"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{loadingComps ? 'Loading...' : 'Load 3 Verified Sub-Registrar Comps'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('/valuation')}
                className="rounded-xl border border-slate-200 bg-[#F7F5EB] px-3 py-2 text-xs font-bold text-[#123D32] hover:bg-[#eae5d2] cursor-pointer"
              >
                Full Valuation &amp; Comps →
              </button>
            </div>
          </div>

          {valData?.abstained || !valData ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3 max-w-3xl">
                <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-950 space-y-1">
                  <p className="font-extrabold text-sm">
                    Valuation Abstained — {valData?.verified_count ?? 0} / 3 Verified Comparables Supplied
                  </p>
                  <p className="leading-relaxed">
                    {valData?.message ||
                      'BhoomiAI refuses to fabricate property values without at least 3 verified SRO comparable deeds. Click "Load 3 Verified Sub-Registrar Comps" to compute conservative LTV & max loan eligibility.'}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-200 bg-[#fdfcf8] p-4">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Conservative Market Value</p>
                  <p className="mt-1 text-lg font-extrabold text-[#123D32]">
                    {formatInr(lowEstimateInr)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    High: {formatInr(highEstimateInr)}
                  </p>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                  <p className="text-[10px] font-bold uppercase text-emerald-800">
                    Max Loan @ {ltvPct}% LTV
                  </p>
                  <p className="mt-1 text-lg font-extrabold text-emerald-900">
                    {formatInr(maxEligibleLoanInr)}
                  </p>
                  <p className="text-[11px] text-emerald-800 mt-0.5">
                    vs Ask {formatInr(journey.requestedAmountInr)}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-[#fdfcf8] p-4">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Collateral Coverage</p>
                  <p className="mt-1 text-lg font-extrabold text-[#123D32]">
                    {coverageRatio ? `${coverageRatio}x` : '—'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {valData.verified_count} verified SRO comps
                  </p>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-[#F7F5EB]/70 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#123D32]">Bank LTV Ratio Adjustment</span>
                  <span className="font-mono font-extrabold text-[#239B65]">{ltvPct}% LTV</span>
                </div>
                <input
                  type="range"
                  min={45}
                  max={75}
                  step={5}
                  value={ltvPct}
                  onChange={(e) => setLtvPct(Number(e.target.value))}
                  className="w-full accent-[#239B65]"
                />
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>45% (Conservative)</span>
                  <span>65% (Agri Norm)</span>
                  <span>75% (Ceiling)</span>
                </div>
              </div>
            </div>
          )}

          {/* Recorded Land Extent & Prior Charges Table */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1 text-xs">
            <div className="rounded-xl border border-slate-200 bg-[#fdfcf8] p-4">
              <p className="font-extrabold text-[#123D32] mb-2">Extent Cross-Check Across Documents</p>
              <div className="space-y-1.5">
                {extentFields.map(({ doc, field }, i) => (
                  <div key={i} className="flex items-center justify-between border-b border-slate-100 pb-1 last:border-0">
                    <span className="text-slate-600 truncate pr-2">{doc.filename}</span>
                    <button
                      type="button"
                      onClick={() =>
                        openEvidence({
                          documentId: doc.id,
                          documentName: doc.filename,
                          page: field.page,
                          highlightBBox: field.bounding_box,
                          highlightText: field.original_text,
                        })
                      }
                      className="font-mono font-bold text-[#164E49] hover:underline cursor-pointer shrink-0"
                    >
                      {field.original_text}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-[#fdfcf8] p-4">
              <p className="font-extrabold text-[#123D32] mb-2">RTC Column 11 Charges / Mortgages</p>
              {encumbranceFields.length === 0 ? (
                <p className="text-slate-500">No Column 11 liabilities extracted from uploaded documents.</p>
              ) : (
                <div className="space-y-2">
                  {encumbranceFields.map(({ doc, field }, i) => (
                    <div key={i} className="text-slate-700 space-y-1">
                      <p className="font-semibold text-amber-900">{field.original_text}</p>
                      <button
                        type="button"
                        onClick={() =>
                          openEvidence({
                            documentId: doc.id,
                            documentName: doc.filename,
                            page: field.page,
                            highlightBBox: field.bounding_box,
                            highlightText: field.original_text,
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#239B65] hover:underline cursor-pointer"
                      >
                        <FileText className="h-3 w-3" /> Inspect {doc.filename} p.{field.page}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 3. 6-DIMENSION SCRUTINY & STATUTORY CHECKLIST */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Statutory Compliance Checklist */}
          <section className="lg:col-span-6 rounded-2xl border border-[#164E49]/15 bg-white p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#123D32] flex items-center gap-2">
                <Scale className="h-4 w-4 text-[#239B65]" />
                <span>Statutory Pre-Sanction Checklist (Karnataka Norms)</span>
              </h2>
              <button
                type="button"
                onClick={() => navigate('/title-report')}
                className="text-xs font-bold text-[#239B65] hover:underline cursor-pointer"
              >
                8-Section Report →
              </button>
            </div>

            <div className="space-y-2.5">
              {complianceItems.map((c) => (
                <div
                  key={c.act}
                  className={`rounded-xl border p-3 text-xs ${
                    c.ok
                      ? 'border-emerald-200 bg-emerald-50/40'
                      : 'border-amber-200 bg-amber-50/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-[#123D32]">{c.req}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        c.ok ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-200 text-amber-950'
                      }`}
                    >
                      {c.ok ? 'CLEARED' : 'CONDITION PENDING'}
                    </span>
                  </div>
                  <p className="text-[10px] font-mono text-slate-500 mt-0.5">{c.act}</p>
                  <p className="text-slate-700 mt-1 leading-snug">{c.note}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 6 Independent Readiness Dimensions */}
          <section className="lg:col-span-6 rounded-2xl border border-[#164E49]/15 bg-white p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#123D32] flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#239B65]" />
                <span>6 Independent Legal &amp; Field Dimensions (No Averaged Score)</span>
              </h2>
              <span className="text-[10px] font-bold text-slate-500">SPEC §9</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {activeCase.readiness_dimensions.map((dim) => (
                <div
                  key={dim.dimension_name}
                  className="rounded-xl border border-slate-200 bg-[#fdfcf8] p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-[#123D32] truncate">{dim.dimension_name}</span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.2 text-[9px] font-bold ${
                        dim.status === 'Pass'
                          ? 'bg-emerald-100 text-emerald-800'
                          : dim.status.includes('Review')
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {dim.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 line-clamp-2">{dim.summary}</p>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* 4. DETERMINISTIC DISCREPANCY REGISTER & BBOX CITATIONS */}
        <section className="rounded-2xl border border-[#164E49]/15 bg-white p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-[#123D32] flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-rose-700" />
                <span>Legal Discrepancy Register (R1–R5) — Pending Officer Sign-off: {pendingDiscs}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Every finding links straight to bounding-box evidence in uploaded documents. Approve, escalate, or dismiss each item.
              </p>
            </div>
          </div>

          {discs.length === 0 ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs font-bold text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-[#239B65]" />
              <span>Zero deterministic rule discrepancies detected across submitted documents.</span>
            </div>
          ) : (
            <div className="space-y-3">
              {discs.map((d) => (
                <div
                  key={d.id}
                  className="rounded-xl border border-slate-200 bg-[#fdfcf8] p-4 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#123D32] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        {d.rule_id}
                      </span>
                      <span className="font-extrabold text-sm text-[#123D32]">{d.rule_name}</span>
                      <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-bold text-rose-800">
                        {d.severity}
                      </span>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                        d.review_status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : d.review_status === 'escalated'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {d.review_status}
                    </span>
                  </div>

                  <p className="text-slate-700 leading-relaxed">{d.explanation}</p>
                  <p className="text-[#164E49] font-semibold">Remedy: {d.suggested_next_step}</p>

                  {/* BBox Evidence Chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {d.evidence_refs.map((ev, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          openEvidence({
                            documentId: ev.document_id,
                            documentName: ev.document_name,
                            page: ev.page,
                            highlightBBox: ev.bounding_box,
                            highlightText: ev.original_text,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#123D32] hover:bg-[#239B65] hover:text-white transition cursor-pointer"
                      >
                        <FileText className="h-3 w-3" />
                        <span>
                          {ev.document_name} (p.{ev.page}): &ldquo;{ev.original_text}&rdquo;
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Officer Sign-off Row */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      value={discNotes[d.id] ?? d.reviewer_notes ?? ''}
                      onChange={(e) => setDiscNotes((prev) => ({ ...prev, [d.id]: e.target.value }))}
                      placeholder="Credit officer / advocate remark..."
                      className="flex-1 min-w-[220px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-[#239B65] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => reviewDiscrepancy(d.id, 'approved', discNotes[d.id] || 'Verified by Bank Officer')}
                      className="rounded-lg bg-[#239B65] px-3 py-1.5 font-bold text-white hover:bg-[#1b8153] cursor-pointer"
                    >
                      Approve Finding
                    </button>
                    <button
                      type="button"
                      onClick={() => reviewDiscrepancy(d.id, 'escalated', discNotes[d.id] || 'Escalated for legal cure')}
                      className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                    >
                      Escalate
                    </button>
                    <button
                      type="button"
                      onClick={() => reviewDiscrepancy(d.id, 'dismissed', discNotes[d.id] || 'Dismissed with evidence')}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 5. HUMAN-IN-THE-LOOP BANK OFFICER FINAL SANCTION GATE */}
        <section className="rounded-2xl border-2 border-[#123D32] bg-white p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#123D32] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#D6A84B]">
                <Lock className="h-3 w-3" /> Mandatory Human Credit Gate
              </span>
              <h2 className="mt-1.5 text-base sm:text-lg font-extrabold text-[#123D32]">
                Bank Credit Manager Final Underwriting Decision
              </h2>
              <p className="text-xs text-slate-600">
                Decisions sync straight back to the Farmer’s screen so the family knows immediately whether to visit Nadakacheri or proceed to branch disbursement.
              </p>
            </div>
            {journey.bankDecisionAt && (
              <span className="text-xs font-semibold text-slate-500">
                Last recorded: {journey.bankDecisionAt} by {journey.bankOfficerName}
              </span>
            )}
          </div>

          <textarea
            rows={2}
            value={officerRemarks}
            onChange={(e) => setOfficerRemarks(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-[#fcfbf7] p-3 text-xs text-slate-800 focus:border-[#239B65] focus:outline-none"
            placeholder="Enter official sanction conditions, collateral notes, or panel advocate instructions..."
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => recordBankDecision('approved_for_sanction', officerRemarks)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#239B65] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#1b8153] cursor-pointer shadow-xs"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Approve for Loan Sanction</span>
            </button>

            <button
              type="button"
              onClick={() => recordBankDecision('conditional_hold', officerRemarks)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#D6A84B] px-4 py-2.5 text-xs font-extrabold text-[#123D32] hover:bg-[#e5b75a] cursor-pointer shadow-xs"
            >
              <AlertTriangle className="h-4 w-4" />
              <span>Issue Conditional Hold (Send Checklist to Farmer)</span>
            </button>

            <button
              type="button"
              onClick={() => recordBankDecision('escalated_panel', officerRemarks)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-extrabold text-rose-900 hover:bg-rose-100 cursor-pointer"
            >
              <UserCheck className="h-4 w-4" />
              <span>Escalate to Panel Advocate</span>
            </button>
          </div>
        </section>

        {/* 6. DEEP-DIVE MODULE SHORTCUTS + LANGGRAPH EXECUTION TRACE & GOVERNANCE */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: '8-Section Audit & Law', route: '/title-report', icon: FileSearch },
            { label: 'OCR Queue & Evals', route: '/documents', icon: FileText },
            { label: 'Family Tree & DAG', route: '/ownership', icon: GitBranch },
            { label: 'Survey Sketch & GIS', route: '/gis', icon: MapPin },
            { label: 'Comps & Gunta Tool', route: '/valuation', icon: Calculator },
          ].map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.route}
                type="button"
                onClick={() => navigate(m.route)}
                className="rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-[#239B65] transition cursor-pointer flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Icon className="h-4 w-4 text-[#239B65] shrink-0" />
                  <span className="text-xs font-bold text-[#123D32] truncate">{m.label}</span>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* LangGraph Workflow Execution Trace */}
          <section className="lg:col-span-7 rounded-2xl border border-[#164E49]/15 bg-white p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-[#123D32]">
                  Compiled LangGraph StateGraph Trace &amp; Prototype Scope
                </h3>
                <p className="text-[11px] text-slate-500">
                  Run ID: {activeCase.latest_workflow_run?.id || 'N/A'} • DPDP Act 2023 Local-First Default
                </p>
              </div>
              <button
                type="button"
                onClick={rerunPipeline}
                className="inline-flex items-center gap-1 rounded-lg bg-[#F7F5EB] border border-slate-200 px-3 py-1.5 text-xs font-bold text-[#123D32] hover:bg-[#ece7d4] cursor-pointer"
              >
                <Play className="h-3 w-3 text-[#239B65]" />
                <span>Re-run Checks</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[260px] overflow-y-auto pr-1">
              {(activeCase.latest_workflow_run?.trace || []).map((step) => (
                <div key={step.node} className="rounded-lg border border-slate-200 bg-[#fdfcf8] p-2.5 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#123D32]">{step.node}</span>
                    <span className="text-[10px] text-slate-400">{step.duration_ms}ms</span>
                  </div>
                  <p className="mt-1 text-slate-600 leading-snug">{step.summary}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Audit Log */}
          <section className="lg:col-span-5 rounded-2xl border border-[#164E49]/15 bg-white p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-extrabold text-[#123D32]">Immutable Case Audit Log</h3>
            <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
              {activeCase.audit_logs.map((log) => (
                <div key={log.id} className="border-l-2 border-[#239B65] pl-2.5 py-0.5 text-[11px]">
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span className="font-bold text-[#164E49]">{log.action}</span>
                    <span className="flex items-center gap-0.5">
                      <Clock className="h-2.5 w-2.5" />
                      {log.created_at.split(' ')[1] || log.created_at}
                    </span>
                  </div>
                  <p className="text-slate-700 mt-0.5 leading-snug">{log.details}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
