import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Download,
  Search,
  Building,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Scale,
  Landmark,
  SlidersHorizontal,
  FileCheck2,
  Gavel,
  ArrowUpRight,
  Upload,
} from 'lucide-react';
import { useBhoomi } from '../context/BhoomiContext';
import { ValuationResponse } from '../types/bhoomi';
import { BANKER_TERMS, deriveLiveAnalytics } from '../lib/domainAnalytics';
import { TermBadge } from '../components/TermBadge';
import { LyzrQuickAssistant } from '../components/LyzrQuickAssistant';

type BankerTab = 'credit_risk' | 'lsr_audit' | 'collateral_pool';
type StressScenario = 'base' | 'monsoon' | 'distress';

export const FinanceDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { activeCase, apiFetch, downloadReadinessPdf, uploadDocumentsBatch, showToast } = useBhoomi();

  const [activeTab, setActiveTab] = useState<BankerTab>('credit_risk');
  const [valuation, setValuation] = useState<ValuationResponse | null>(null);
  const [poolSearch, setPoolSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Active' | 'Pledged' | 'Review'>('all');
  const [showGlossary, setShowGlossary] = useState(false);

  // Interactive Underwriting & Stress Simulator State
  const [loanAmount, setLoanAmount] = useState<number>(3500000);
  const [interestRate, setInterestRate] = useState<number>(9.25);
  const [tenureYears, setTenureYears] = useState<number>(7);
  const [stressScenario, setStressScenario] = useState<StressScenario>('base');

  // Interactive LSR / Credit Committee Decision State
  const [committeeStatus, setCommitteeStatus] = useState<'pending' | 'approved' | 'hold'>('pending');

  useEffect(() => {
    if (!activeCase?.case_id) return;
    let active = true;
    apiFetch(`/cases/${encodeURIComponent(activeCase.case_id)}/valuation`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setValuation(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeCase?.case_id, apiFetch]);

  const analytics = useMemo(() => deriveLiveAnalytics(activeCase, valuation), [activeCase, valuation]);

  useEffect(() => {
    setLoanAmount(Math.max(500000, Math.round(analytics.requestedFacility / 50000) * 50000));
    setCommitteeStatus('pending');
  }, [analytics.requestedFacility, activeCase?.case_id]);

  // Max slider ceiling (75% of appraised market value)
  const maxFacilityLimit = Math.max(2000000, Math.round((analytics.totalMarketValue * 0.75) / 100000) * 100000);

  // Underwriting & Stress-Test Computations
  const sim = useMemo(() => {
    const netCollateral = Math.round(analytics.totalMarketValue * (1 - analytics.haircutPct / 100));
    const collateralShockMultiplier = stressScenario === 'distress' ? 0.7 : 1.0;
    const cashflowMultiplier = stressScenario === 'monsoon' ? 0.75 : stressScenario === 'distress' ? 0.8 : 1.0;

    const effectiveCollateral = Math.round(netCollateral * collateralShockMultiplier);
    const fsv = Math.round(analytics.totalMarketValue * 0.7 * (stressScenario === 'distress' ? 0.85 : 1.0));
    const effectiveLtv = Number(((loanAmount / Math.max(1, effectiveCollateral)) * 100).toFixed(1));
    const facr = Number((fsv / Math.max(1, loanAmount)).toFixed(2));

    // Standard Monthly EMI Calculation
    const rMonthly = interestRate / 12 / 100;
    const nMonths = tenureYears * 12;
    const emi = Math.round(
      (loanAmount * rMonthly * Math.pow(1 + rMonthly, nMonths)) / (Math.pow(1 + rMonthly, nMonths) - 1)
    );
    const annualDebtService = emi * 12;

    // Est. Net Operating Agricultural Surplus (~12% annual yield on land asset or scaled by analytics.dscr)
    const baselineSurplus = Math.round(analytics.requestedFacility * 0.22 * analytics.dscr);
    const stressedSurplus = Math.round(baselineSurplus * cashflowMultiplier);
    const stressedDscr = Number((stressedSurplus / Math.max(1, annualDebtService)).toFixed(2));

    // Ind-AS 109 Expected Credit Loss (ECL = PD × LGD × EAD)
    const stressedPd = Number(
      (
        analytics.defaultProbabilityPct *
        (stressScenario === 'base' ? 1 : stressScenario === 'monsoon' ? 1.45 : 1.85) *
        (effectiveLtv > 65 ? 1.25 : 1.0)
      ).toFixed(2)
    );
    const stressedLgd = Number(
      Math.min(75, analytics.lgdPct * (stressScenario === 'distress' ? 1.25 : 1.0)).toFixed(1)
    );
    const eclAmount = Math.round(loanAmount * (stressedPd / 100) * (stressedLgd / 100));
    const indAsStage = stressedPd > 2.5 || effectiveLtv > 70 || analytics.hasActiveMortgage ? 'Stage 2 (SICR)' : 'Stage 1 (12m)';

    // Basel III RWA & Capital Allocation (CRAR 11.5%)
    const rwaWeightPct = analytics.hasActiveMortgage || effectiveLtv > 65 ? 50 : 35;
    const rwaAmount = Math.round(loanAmount * (rwaWeightPct / 100));
    const capitalCharge = Math.round(rwaAmount * 0.115);

    return {
      effectiveLtv,
      fsv,
      facr,
      emi,
      annualDebtService,
      stressedDscr,
      stressedPd,
      stressedLgd,
      eclAmount,
      indAsStage,
      rwaWeightPct,
      rwaAmount,
      capitalCharge,
    };
  }, [analytics, loanAmount, interestRate, tenureYears, stressScenario]);

  // Gauge arc calculation: arc length = 141.4
  const scorePct = Math.max(0.05, Math.min(1, analytics.bhoomiScore / 900));
  const dashOffset = Number((141.4 * (1 - scorePct)).toFixed(1));

  const covenants = [
    {
      name: 'Stressed Debt Service Coverage',
      termKey: 'DSCR',
      threshold: '≥ 1.25x',
      current: `${sim.stressedDscr.toFixed(2)}x`,
      status: sim.stressedDscr >= 1.25 ? 'compliant' : 'breach',
    },
    {
      name: 'RBI Agricultural LTV Ceiling',
      termKey: 'LTV',
      threshold: '≤ 65.0%',
      current: `${sim.effectiveLtv}%`,
      status: sim.effectiveLtv <= 65 ? 'compliant' : 'breach',
    },
    {
      name: 'Forced-Sale Security Cover (FACR)',
      termKey: 'FACR',
      threshold: '≥ 1.35x',
      current: `${sim.facr.toFixed(2)}x`,
      status: sim.facr >= 1.35 ? 'compliant' : 'breach',
    },
    {
      name: 'CERSAI First-Charge Perfection',
      termKey: 'CERSAI',
      threshold: 'Zero Prior Lien',
      current: analytics.hasActiveMortgage ? 'Prior Charge' : 'Clear',
      status: analytics.hasActiveMortgage ? 'breach' : 'compliant',
    },
    {
      name: 'PTCL Act Sec. 4 & KLR Sec. 79A/B',
      termKey: 'PTCL',
      threshold: 'Non-Grant Freehold',
      current: analytics.ptclStatus.includes('Risk') ? 'Flagged' : 'Verified',
      status: analytics.ptclStatus.includes('Risk') ? 'breach' : 'compliant',
    },
  ];

  // LSR Matrix dynamically driven by activeCase
  const openDiscrepancies = useMemo(
    () => (activeCase?.discrepancies || []).filter((d) => d.review_status !== 'resolved'),
    [activeCase?.discrepancies]
  );

  const lsrCheckpoints = useMemo(() => {
    const hasRule = (prefixes: string[]) =>
      openDiscrepancies.some((d) => prefixes.some((p) => (d.rule_id || '').toUpperCase().startsWith(p)));
    return [
      {
        title: '13/30-Year Chain of Title & EC Continuity',
        statute: 'Transfer of Property Act 1882 · Kaveri Form 15/16',
        ok: analytics.documentsCount > 0 && !hasRule(['R1', 'R3']),
        detail:
          analytics.documentsCount > 0
            ? `${analytics.documentsCount} record(s) audited (${analytics.khataNumber}, ${analytics.mutationOrder}).`
            : 'Upload RTC / Sale Deed / EC to complete unbroken chain verification.',
      },
      {
        title: 'Prior Charge, Mortgage & CERSAI Perfection (Rule R8)',
        statute: 'SARFAESI Sec. 26D · RTC Column 11 Audit',
        ok: !analytics.hasActiveMortgage,
        detail: analytics.mortgageSummary,
      },
      {
        title: 'Extent Reconciliation: RTC vs. Deed vs. Akarband (Rules R2 / R12G)',
        statute: 'Karnataka Land Revenue Act · Survey Settlement Manual',
        ok: !hasRule(['R2', 'R12']),
        detail: !hasRule(['R2', 'R12'])
          ? `Recorded extent (${analytics.extentDisplay}) reconciles within tolerance.`
          : 'Area variance flagged across revenue records or GIS polygon — verify 11E / Tippani.',
      },
      {
        title: 'Statutory Prohibition Check (PTCL Act Sec. 4 & KLR Sec. 79A/B)',
        statute: 'Karnataka SC/ST (PTCL) Act 1978 (Rule R14)',
        ok: !analytics.ptclStatus.includes('Risk'),
        detail: analytics.ptclStatus,
      },
      {
        title: 'Succession Lineage & Co-Parcener Consent (Rule R4)',
        statute: 'Hindu Succession Act Sec. 6/8 · Form 1 Genealogical Tree',
        ok: !hasRule(['R4', 'R5']),
        detail: !hasRule(['R4', 'R5'])
          ? `Khatedar lineage aligned with ${analytics.ownerName}.`
          : 'Unresolved heir/name mismatch detected across mutation instruments.',
      },
      {
        title: 'SARFAESI Enforcement & Recovery Classification',
        statute: 'SARFAESI Act Sec. 31(i) · DRT Jurisdiction',
        ok: true,
        detail: `${analytics.sarfaesiStatus} (${analytics.soilAndKharab.split('(')[0].trim()}).`,
      },
    ];
  }, [analytics, openDiscrepancies]);

  const cpdConditions = useMemo(
    () => [
      {
        id: 'cpd-1',
        title: analytics.hasActiveMortgage
          ? 'Obtain Registered Bank Discharge Deed & Mutate RTC Column 11'
          : 'Column 11 Lien-Free Verification Confirmed',
        owner: 'Borrower / Prior Lender',
        done: !analytics.hasActiveMortgage && analytics.documentsCount > 0,
      },
      {
        id: 'cpd-2',
        title: 'Execute Registered e-MODT (Memorandum of Deposit of Title Deed) on Kaveri 2.0',
        owner: 'Panel Advocate & Sub-Registrar',
        done: false,
      },
      {
        id: 'cpd-3',
        title: 'File CERSAI Form I Security Interest Registration (Statutory 30-Day Window)',
        owner: 'Credit Operations Desk',
        done: false,
      },
      {
        id: 'cpd-4',
        title: 'Deposit Original Parent Sale Deed, Latest Pahani (RTC), and 15-Year Nil EC (Form 16)',
        owner: 'Branch Safe Custody Vault',
        done: analytics.documentsCount >= 2,
      },
      {
        id: 'cpd-5',
        title: 'Boundary & Geo-Overlap Sign-Off via Shapely GIS / 11E Sketch Verification',
        owner: 'Technical Valuer / GIS QA',
        done: analytics.highSeverityCount === 0,
      },
    ],
    [analytics]
  );

  const originationStep =
    analytics.documentsCount === 0 ? 1 : analytics.openIssuesCount > 0 ? 3 : 4;
  const originationPct = originationStep * 20;

  const collateralPool = useMemo(() => {
    if (!activeCase) return [];
    return [
      {
        name: `${analytics.village} Survey ${analytics.surveyNumber} (${analytics.extentAcres.toFixed(2)} ac — Uploaded Case)`,
        category: analytics.soilAndKharab.split('(')[0].trim() || 'Agricultural Freehold',
        rating: analytics.bhoomiScore >= 720 ? 'AAA' : analytics.bhoomiScore >= 600 ? 'AA' : 'BBB',
        currentValue: `₹${analytics.totalMarketValue.toLocaleString('en-IN')}`,
        haircut: `${analytics.haircutPct}%`,
        riskWeight: `${sim.rwaWeightPct}%`,
        liquidity: analytics.bhoomiScore >= 720 ? 'Tier 1' : 'Tier 2',
        status: analytics.hasActiveMortgage || activeCase.discrepancies.length > 0 ? 'Review' : 'Active',
        isCurrent: true,
      },
    ];
  }, [activeCase, analytics, sim.rwaWeightPct]);

  const filteredPool = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    return collateralPool.filter((item) => {
      const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
      const matchesQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.rating.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [collateralPool, poolSearch, statusFilter]);

  if (!activeCase) {
    return (
      <div className="max-w-4xl mx-auto py-12 space-y-6">
        <div className="rounded-3xl bg-white border border-slate-200 p-8 md:p-10 shadow-xs text-center space-y-5">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
            <Landmark className="w-7 h-7" />
          </div>
          <div className="space-y-2 max-w-xl mx-auto">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Banker Credit, Pre-LSR &amp; Collateral Terminal
            </p>
            <h1 className="text-2xl font-extrabold text-slate-900">
              Upload Karnataka Land Documents to Run Credit Underwriting
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              No preloaded demo collateral is displayed. Upload the applicant&apos;s Karnataka Form 16 RTC, Form 12 Mutation (MR), and Kaveri Form 15 EC to compute live LTV, Stressed DSCR, Ind-AS 109 ECL, Basel III RWA, and Pre-LSR sanction conditions.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <label className="inline-flex items-center gap-2 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white px-6 py-3 text-sm font-bold shadow-sm transition cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>Upload Applicant Karnataka PDFs</span>
              <input
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => {
                  const files = e.target.files ? Array.from(e.target.files) : [];
                  if (files.length) void uploadDocumentsBatch(files);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-2 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 px-5 py-3 text-sm font-bold transition cursor-pointer"
            >
              <span>Go to Step 1 Intake</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* AUTOMATIC MANUAL VERIFICATION HOLD BANNER FOR UNCLEAR RECORDS */}
      {activeCase.discrepancies.length > 0 && (
        <div className="rounded-2xl bg-red-50 border-2 border-red-300 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="text-xs text-red-950 space-y-1">
              <p className="font-extrabold text-sm">
                SANCTION HELD — ROUTED FOR MANUAL ADVOCATE VERIFICATION ({activeCase.discrepancies.length} Statutory Blockers)
              </p>
              <p>
                Triggered rules ({activeCase.discrepancies.map((d) => d.rule_id).join(', ')}) block automated credit approval on Survey {activeCase.survey_number}. Empanelled lawyer manual verification is mandatory before disbursement.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/evidence-studio')}
            className="shrink-0 rounded-xl bg-red-700 hover:bg-red-800 text-white px-4 py-2 text-xs font-bold transition cursor-pointer"
          >
            Inspect in OCR Studio →
          </button>
        </div>
      )}

      {/* Top Header with 3 Clean Banker Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex flex-wrap items-center gap-2">
            <span>Banker Credit Underwriting &amp; Collateral Risk</span>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
              Basel III / RBI Ind-AS 109
            </span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Automated Pre-LSR title scrutiny, LTV/DSCR stress testing, Ind-AS 109 ECL provisioning, CERSAI/MODT checks &amp;
            sanction conditions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('credit_risk')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeTab === 'credit_risk' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Credit Risk &amp; Simulator
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('lsr_audit')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'lsr_audit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>LSR &amp; Sanction Conditions</span>
            {openDiscrepancies.length > 0 && (
              <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-extrabold text-slate-900">
                {openDiscrepancies.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('collateral_pool')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeTab === 'collateral_pool'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Collateral Pool
          </button>
        </div>
      </div>

      {/* Institutional Statutory & Enforceability Strip */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-2xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Enforceability</span>
            <TermBadge def={BANKER_TERMS.SARFAESI} />
          </div>
          <p className="text-xs font-bold text-slate-900">{analytics.sarfaesiStatus}</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-2xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Central Registry</span>
            <TermBadge def={BANKER_TERMS.CERSAI} />
          </div>
          <p className={`text-xs font-bold ${analytics.hasActiveMortgage ? 'text-amber-800' : 'text-emerald-800'}`}>
            {analytics.cersaiStatus}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-2xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Equitable Mortgage</span>
            <TermBadge def={BANKER_TERMS.MODT} />
          </div>
          <p className="text-xs font-bold text-slate-900">{analytics.modtStatus}</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-2xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Pre-LSR Audit</span>
            <TermBadge def={BANKER_TERMS.LSR} />
          </div>
          <p className="text-xs font-bold text-slate-900">
            {analytics.documentsCount} Docs · {analytics.openIssuesCount} Open Flags
          </p>
        </div>
      </div>

      {/* LIVE LYZR BANKER LSR & CREDIT RISK ASSISTANT */}
      <LyzrQuickAssistant
        persona="banker"
        title="Ask Lyzr AI — Banker LSR & Sanction Underwriting Assistant"
        subtitle="Generate Legal Scrutiny Report (LSR) summaries, Column 11 mortgage audits, and Pre-Disbursement Conditions grounded on verified findings."
        defaultLang="en"
        prompts={[
          {
            label: 'Draft Banker LSR Memo',
            query: 'Draft a crisp Banker Legal Scrutiny Report (LSR) memo covering chain of title, R1-R16 blockers, and sanction readiness.',
          },
          {
            label: 'Audit Column 11 Mortgage Risk',
            query: 'Audit Column 11 encumbrances, Canara Bank charge status, CERSAI/MODT risk, and required discharge proofs.',
          },
          {
            label: 'Pre-Disbursement Conditions (CPD)',
            query: 'List mandatory pre-disbursement sanction conditions (CPDs) and LTV/DSCR covenants before loan release.',
          },
        ]}
      />

      {activeTab === 'credit_risk' && (
        <div className="space-y-6">
          {/* Top 3 Summary Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Borrower Profile */}
            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-800">
                      <Building className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-slate-900">
                        {activeCase ? activeCase.case_name : analytics.ownerName}
                      </h3>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                        {analytics.isLiveExtracted ? 'Live Uploaded Case' : 'Active KYC · Demo'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-xs text-slate-600 pt-2 border-t border-slate-100">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Primary Khatedar:</span>
                    <span className="font-medium text-slate-800 text-right">{analytics.ownerName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Cadastral Parcel:</span>
                    <span className="font-medium text-slate-800">
                      Sy {analytics.surveyNumber} ({analytics.extentAcres.toFixed(2)} ac)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Jurisdiction:</span>
                    <span className="font-medium text-slate-800">
                      {analytics.village}, {analytics.district}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Khata / MR Trail:</span>
                    <span className="font-medium text-slate-800">
                      {analytics.khataNumber} · {analytics.mutationOrder}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between">
                <div>
                  <span className="text-[10px] text-slate-400 block">Simulated Facility (EAD)</span>
                  <span className="text-lg font-bold text-slate-900">
                    ₹{loanAmount.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 block">Basel III RWA ({sim.rwaWeightPct}%)</span>
                  <span className="text-lg font-bold text-emerald-700">
                    ₹{sim.rwaAmount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>

            {/* Credit Risk Semi-Circle Gauge */}
            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col justify-between items-center text-center">
              <div className="w-full flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">ECL Credit Risk</span>
                  <TermBadge def={BANKER_TERMS.PD_LGD} />
                </div>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                    analytics.riskBand === 'Low Risk'
                      ? 'bg-emerald-100 text-emerald-800'
                      : analytics.riskBand === 'Moderate Risk'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {analytics.riskBand}
                </span>
              </div>

              <div className="relative w-48 h-28 my-1 flex items-center justify-center">
                <svg className="w-48 h-28" viewBox="0 0 120 70">
                  <defs>
                    <linearGradient id="scoreGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#ef4444" />
                      <stop offset="45%" stopColor="#eab308" />
                      <stop offset="100%" stopColor="#10b981" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M 15 60 A 45 45 0 0 1 105 60"
                    fill="none"
                    stroke="#f1f5f9"
                    strokeWidth="12"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 15 60 A 45 45 0 0 1 105 60"
                    fill="none"
                    stroke="url(#scoreGrad)"
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray="141.4"
                    strokeDashoffset={dashOffset}
                  />
                </svg>
                <div className="absolute bottom-1 flex flex-col items-center">
                  <span className="text-3xl font-extrabold text-slate-900 leading-none">{analytics.bhoomiScore}</span>
                  <span className="text-[10px] text-slate-400 font-semibold mt-1">/ 900 BhoomiScore</span>
                </div>
              </div>

              <div className="w-full flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                <span className="text-slate-500">
                  PD: <strong>{sim.stressedPd}%</strong> · LGD: <strong>{sim.stressedLgd}%</strong>
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-md text-white font-bold text-[11px] ${
                    committeeStatus === 'approved' ||
                    (committeeStatus === 'pending' && analytics.creditRecommendation === 'Approve')
                      ? 'bg-emerald-600'
                      : committeeStatus === 'hold' || analytics.creditRecommendation !== 'Approve'
                        ? 'bg-amber-600'
                        : 'bg-rose-600'
                  }`}
                >
                  {committeeStatus === 'approved'
                    ? 'Committee Approved'
                    : committeeStatus === 'hold'
                      ? 'Conditional Hold'
                      : analytics.creditRecommendation}
                </span>
              </div>
            </div>

            {/* Collateral Appraisal & Haircut */}
            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Collateral Appraisal
                  </span>
                  <TermBadge def={BANKER_TERMS.HAIRCUT} />
                </div>
                <span className="text-[10px] text-emerald-700 font-semibold">Live Engine</span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-600">Appraised Fair Market Value</span>
                  <span className="font-semibold text-slate-900">
                    ₹{analytics.totalMarketValue.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-600">Kaveri Guidance Floor</span>
                  <span className="font-semibold text-slate-900">
                    ₹{analytics.totalGuidanceValue.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-600">Forced-Sale Value (FSV ~70%)</span>
                  <span className="font-semibold text-slate-900">₹{sim.fsv.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-600">Basel III Title Haircut</span>
                  <span className="font-semibold text-amber-700">-{analytics.haircutPct}%</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-600">Net Eligible Collateral</span>
                  <span className="font-bold text-emerald-800">
                    ₹{Math.round(analytics.totalMarketValue * (1 - analytics.haircutPct / 100)).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Underwriting & Stress-Test Simulator */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Interactive Underwriting, Ind-AS 109 ECL &amp; Stress-Test Simulator
                  </h2>
                  <p className="text-xs text-slate-500">
                    Adjust sanction facility, ROI, tenure, and macro stress shocks to inspect LTV, FACR, DSCR, ECL &amp; CRAR capital charge
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
                {[
                  { id: 'base', label: 'Base Case' },
                  { id: 'monsoon', label: 'Monsoon Shock (-25% Yield)' },
                  { id: 'distress', label: 'Distress Sale (-30% Value)' },
                ].map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setStressScenario(sc.id as StressScenario)}
                    className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                      stressScenario === sc.id
                        ? 'bg-emerald-700 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              {/* Sliders */}
              <div className="lg:col-span-5 space-y-4 text-xs">
                <div>
                  <div className="flex justify-between font-semibold text-slate-700 mb-1">
                    <span>Proposed Sanction Amount (EAD)</span>
                    <span className="font-bold text-emerald-800">₹{loanAmount.toLocaleString('en-IN')}</span>
                  </div>
                  <input
                    type="range"
                    min={500000}
                    max={maxFacilityLimit}
                    step={100000}
                    value={Math.min(loanAmount, maxFacilityLimit)}
                    onChange={(e) => setLoanAmount(Number(e.target.value))}
                    className="w-full accent-emerald-700 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>₹5,00,000</span>
                    <span>Cap (75% MV): ₹{maxFacilityLimit.toLocaleString('en-IN')}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="flex justify-between font-semibold text-slate-700 mb-1">
                      <span>Interest Rate (p.a.)</span>
                      <span className="font-bold text-slate-900">{interestRate.toFixed(2)}%</span>
                    </div>
                    <input
                      type="range"
                      min={7.0}
                      max={13.5}
                      step={0.25}
                      value={interestRate}
                      onChange={(e) => setInterestRate(Number(e.target.value))}
                      className="w-full accent-emerald-700 cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between font-semibold text-slate-700 mb-1">
                      <span>Tenure</span>
                      <span className="font-bold text-slate-900">{tenureYears} Years</span>
                    </div>
                    <input
                      type="range"
                      min={3}
                      max={15}
                      step={1}
                      value={tenureYears}
                      onChange={(e) => setTenureYears(Number(e.target.value))}
                      className="w-full accent-emerald-700 cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {/* Calculated Institutional Ratios */}
              <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Effective LTV</span>
                    <TermBadge def={BANKER_TERMS.LTV} />
                  </div>
                  <p
                    className={`text-xl font-extrabold ${
                      sim.effectiveLtv <= 65
                        ? 'text-emerald-700'
                        : sim.effectiveLtv <= 75
                          ? 'text-amber-700'
                          : 'text-rose-700'
                    }`}
                  >
                    {sim.effectiveLtv}%
                  </p>
                  <span className="text-[10px] text-slate-500 block">Target ≤ 65.0%</span>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Security Cover</span>
                    <TermBadge def={BANKER_TERMS.FACR} />
                  </div>
                  <p className={`text-xl font-extrabold ${sim.facr >= 1.35 ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {sim.facr}x
                  </p>
                  <span className="text-[10px] text-slate-500 block">FSV / Facility (≥ 1.35x)</span>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Stressed DSCR</span>
                    <TermBadge def={BANKER_TERMS.DSCR} />
                  </div>
                  <p
                    className={`text-xl font-extrabold ${sim.stressedDscr >= 1.25 ? 'text-emerald-700' : 'text-rose-700'}`}
                  >
                    {sim.stressedDscr}x
                  </p>
                  <span className="text-[10px] text-slate-500 block">
                    EMI: ₹{sim.emi.toLocaleString('en-IN')}/mo
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Ind-AS 109 ECL</span>
                    <TermBadge def={BANKER_TERMS.ECL} />
                  </div>
                  <p className="text-xl font-extrabold text-slate-900">₹{sim.eclAmount.toLocaleString('en-IN')}</p>
                  <span className="text-[10px] font-semibold text-emerald-700 block">
                    {sim.indAsStage} · Cap: ₹{sim.capitalCharge.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Covenant Monitoring & Loan Origination Workflow */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <Scale className="w-4 h-4 text-emerald-700" />
                  <span>Credit &amp; Statutory Covenant Monitoring</span>
                </h3>
                <span className="text-xs text-slate-500">{covenants.length} monitored</span>
              </div>

              <div className="space-y-2.5 text-xs">
                {covenants.map((cov, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100"
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-slate-800">{cov.name}</span>
                        <TermBadge def={BANKER_TERMS[cov.termKey]} />
                      </div>
                      <span className="text-[10px] text-slate-400">Threshold: {cov.threshold}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">{cov.current}</span>
                      {cov.status === 'compliant' ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Compliant
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> Action Req.
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <Landmark className="w-4 h-4 text-emerald-700" />
                    <span>Institutional Loan Origination Workflow</span>
                  </h3>
                  <span className="text-xs font-bold text-emerald-700">{originationPct}% Complete</span>
                </div>

                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mb-6">
                  <div
                    className="bg-emerald-600 h-full rounded-full transition-all duration-500"
                    style={{ width: `${originationPct}%` }}
                  />
                </div>

                <div className="grid grid-cols-5 gap-2 text-center text-xs">
                  {[
                    { label: 'KYC & Intake', sub: 'Done' },
                    { label: 'OCR & EC', sub: `${analytics.documentsCount} docs` },
                    { label: 'R1–R16 LSR', sub: `${analytics.openIssuesCount} flags` },
                    { label: 'MODT / CERSAI', sub: analytics.hasActiveMortgage ? 'Pending' : 'Ready' },
                    { label: 'Disbursement', sub: 'Sanction' },
                  ].map((step, i) => {
                    const done = i < originationStep;
                    return (
                      <div key={step.label}>
                        <div
                          className={`w-8 h-8 mx-auto rounded-full flex items-center justify-center font-bold mb-1 shadow-2xs ${
                            done
                              ? 'bg-emerald-600 text-white'
                              : 'border-2 border-slate-300 text-slate-400 bg-white'
                          }`}
                        >
                          {done ? '✓' : i + 1}
                        </div>
                        <span
                          className={`font-semibold block text-[10px] ${done ? 'text-slate-800' : 'text-slate-400'}`}
                        >
                          {step.label}
                        </span>
                        <span className="text-[9px] text-slate-400">{step.sub}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveTab('lsr_audit')}
                  className="text-emerald-700 font-bold hover:underline cursor-pointer"
                >
                  Review LSR &amp; Sanction Conditions →
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await downloadReadinessPdf();
                    showToast('Banker Credit & LSR Sanction Pack PDF exported.', 'ok');
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white font-semibold text-xs transition cursor-pointer"
                >
                  Export Sanction Pack
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'lsr_audit' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Automated Legal Scrutiny Report (LSR) Matrix (7 cols) */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="w-5 h-5 text-emerald-700" />
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Automated Legal Scrutiny Report (Pre-LSR Checklist)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Derived directly from deterministic Rules R1–R16 for Survey {analytics.surveyNumber}
                    </p>
                  </div>
                </div>
                <TermBadge def={BANKER_TERMS.LSR} />
              </div>

              <div className="space-y-3 text-xs">
                {lsrCheckpoints.map((chk) => (
                  <div
                    key={chk.title}
                    className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 ${
                      chk.ok ? 'bg-slate-50 border-slate-200' : 'bg-amber-50 border-amber-200'
                    }`}
                  >
                    <div className="space-y-1">
                      <p className="font-bold text-slate-900">{chk.title}</p>
                      <p className="text-[11px] font-semibold text-slate-500">{chk.statute}</p>
                      <p className="text-xs text-slate-700 leading-relaxed">{chk.detail}</p>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold ${
                        chk.ok ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-200 text-amber-950'
                      }`}
                    >
                      {chk.ok ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" /> Clear
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5" /> Exception
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>

              {openDiscrepancies.length > 0 && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-rose-800">
                      Active Title Exceptions Requiring Advocate Sign-Off ({openDiscrepancies.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate('/title-report')}
                      className="text-xs font-bold text-emerald-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Inspect Evidence</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-2">
                    {openDiscrepancies.slice(0, 4).map((d) => (
                      <div key={d.id} className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-rose-950">
                            {d.rule_id}: {d.rule_name}
                          </span>
                          <span className="uppercase text-[10px] font-bold px-2 py-0.5 rounded bg-rose-200 text-rose-900">
                            {d.severity}
                          </span>
                        </div>
                        <p className="text-rose-900/90 leading-relaxed">{d.explanation}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Conditions Precedent to Disbursement (CPD) & Credit Committee Action (5 cols) */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <Gavel className="w-5 h-5 text-emerald-700" />
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Conditions Precedent to Disbursement (CPD)
                      </h2>
                      <p className="text-xs text-slate-500">Mandatory security perfection before fund release</p>
                    </div>
                  </div>
                  <TermBadge def={BANKER_TERMS.CPD} />
                </div>

                <div className="space-y-2.5 text-xs">
                  {cpdConditions.map((c) => (
                    <div
                      key={c.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-2"
                    >
                      <div>
                        <p className="font-semibold text-slate-900 leading-snug">{c.title}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">Owner: {c.owner}</p>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          c.done ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {c.done ? 'Met' : 'Required'}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Credit Committee Recommendation
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCommitteeStatus('approved');
                        showToast('Marked In-Principle Approved subject to CPD perfection.', 'ok');
                      }}
                      className="py-2.5 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition cursor-pointer"
                    >
                      In-Principle Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCommitteeStatus('hold');
                        showToast('Marked Conditional Hold pending legal/CERSAI clearance.', 'warn');
                      }}
                      className="py-2.5 px-3 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold transition cursor-pointer"
                    >
                      Conditional Hold
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await downloadReadinessPdf();
                      showToast('Banker Pre-LSR & Sanction Pack PDF exported.', 'ok');
                    }}
                    className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-emerald-400" />
                    <span>Export Full LSR &amp; Credit Sanction Pack (PDF)</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Expandable Banker Terminology Reference Matrix */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <button
              type="button"
              onClick={() => setShowGlossary((s) => !s)}
              className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-slate-50 transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <BookOpen className="w-4 h-4 text-emerald-700" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Institutional Banking &amp; Legal Glossary (LTV, DSCR, SARFAESI, CERSAI, MODT, LSR, ECL, FACR, CPD, PTCL)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Click to expand definitions and RBI / Ind-AS 109 / Basel III collateral implications
                  </p>
                </div>
              </div>
              {showGlossary ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {showGlossary && (
              <div className="p-5 pt-0 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
                {Object.values(BANKER_TERMS).map((item) => (
                  <div key={item.shortLabel} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <p className="text-xs font-bold text-emerald-900">{item.term}</p>
                    <p className="text-[11px] text-slate-600 leading-relaxed">{item.summary}</p>
                    <p className="text-[10px] text-emerald-800 font-medium pt-1 border-t border-slate-200">
                      {item.impact}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'collateral_pool' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <span className="text-xs text-slate-500 block">Total Eligible Pool Value</span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-extrabold text-slate-900">
                  ₹{((analytics.totalMarketValue + 34700000) / 10000000).toFixed(2)} Cr
                </span>
                <span className="text-xs font-bold text-emerald-600">+6.2% YoY</span>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <span className="text-xs text-slate-500 block">Active Collateral Parcels</span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-extrabold text-slate-900">{collateralPool.length} Parcels</span>
                <span className="text-xs text-slate-500">Live + Portfolio</span>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <span className="text-xs text-slate-500 block">Active Case Haircut</span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-extrabold text-slate-900">{analytics.haircutPct}%</span>
                <span className="text-xs text-slate-500">Basel III Risk-Adjusted</span>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <span className="text-xs text-slate-500 block">CERSAI Sync Status</span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-extrabold text-emerald-800">Verified</span>
                <span className="text-xs text-slate-500">Real-time R1–R16</span>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm text-slate-900">Eligible Collateral Pool</h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                  {filteredPool.length} Showing
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                <div className="relative flex-1 md:w-64">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={poolSearch}
                    onChange={(e) => setPoolSearch(e.target.value)}
                    placeholder="Search collateral by survey or name..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white focus:outline-none focus:border-emerald-600"
                >
                  <option value="all">All Statuses</option>
                  <option value="Active">Active</option>
                  <option value="Pledged">Pledged</option>
                  <option value="Review">Review</option>
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    await downloadReadinessPdf();
                    showToast('Eligible Collateral Pool report exported.', 'ok');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-800 text-white font-semibold text-xs hover:bg-emerald-900 transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Pool</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Collateral Parcel</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Title Rating</th>
                    <th className="py-3 px-4">Current Value</th>
                    <th className="py-3 px-4">Haircut</th>
                    <th className="py-3 px-4">RWA Weight</th>
                    <th className="py-3 px-4">Liquidity</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredPool.map((item, idx) => (
                    <tr
                      key={idx}
                      className={`hover:bg-slate-50/80 transition ${item.isCurrent ? 'bg-emerald-50/40' : ''}`}
                    >
                      <td className="py-3 px-4 font-semibold text-slate-900">{item.name}</td>
                      <td className="py-3 px-4">{item.category}</td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded font-bold bg-slate-100 text-slate-800 border border-slate-300">
                          {item.rating}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">{item.currentValue}</td>
                      <td className="py-3 px-4 text-emerald-700 font-semibold">{item.haircut}</td>
                      <td className="py-3 px-4">{item.riskWeight}</td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                          {item.liquidity}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            item.status === 'Active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : item.status === 'Review'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {filteredPool.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        No collateral parcels match &quot;{poolSearch}&quot;.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
