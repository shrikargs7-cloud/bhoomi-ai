import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  AlertTriangle,
  FileText,
  Download,
  Landmark,
  Users,
  Send,
  ArrowRight,
  FolderOpen,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import { useBhoomi, CaseJourneyState } from '../context/BhoomiContext';
import { farmerRuleActionTitle } from '../i18n/strings';
import { FarmerVoicePlayer } from './FarmerVoicePlayer';
import { Form21RemedyModal } from './Form21RemedyModal';
import { BankNocModal } from './BankNocModal';
import { FarmerQuickAsk } from './FarmerQuickAsk';

function formatInr(n: number): string {
  return `₹${n.toLocaleString('en-IN')}`;
}

export const FarmerDashboardView: React.FC = () => {
  const navigate = useNavigate();
  const {
    activeCase,
    casesList,
    lang,
    selectCase,
    openEvidence,
    downloadReadinessPdf,
    journey,
    submitCaseToBank,
    setRole,
  } = useBhoomi();

  const [showForm21Modal, setShowForm21Modal] = useState(false);
  const [showNocModal, setShowNocModal] = useState(false);
  const [loanPurpose, setLoanPurpose] = useState<CaseJourneyState['loanPurpose']>(
    journey.loanPurpose
  );
  const [requestedAmount, setRequestedAmount] = useState<number>(journey.requestedAmountInr);

  if (!activeCase) return null;

  const discs = activeCase.discrepancies;
  const isClean = discs.length === 0;
  const hasMutationIssue = discs.some((d) => d.rule_id === 'R1' || d.rule_id === 'R3');
  const hasBankLoanIssue = discs.some((d) => d.rule_id === 'R5');

  const steps = [
    {
      num: 1,
      title: lang === 'kn' ? 'ಕಾಗದಪತ್ರಗಳು' : 'Upload Land Papers',
      sub: `${activeCase.documents.length} ${lang === 'kn' ? 'ದಾಖಲೆಗಳು' : 'papers added'}`,
      done: activeCase.documents.length > 0,
      onClick: () => navigate('/documents'),
    },
    {
      num: 2,
      title: lang === 'kn' ? 'ತಪ್ಪುಗಳ ಪರಿಶೀಲನೆ' : 'Check Problems',
      sub: isClean
        ? lang === 'kn'
          ? 'ಯಾವುದೇ ತೊಂದರೆ ಇಲ್ಲ'
          : 'All match cleanly'
        : `${discs.length} ${lang === 'kn' ? 'ಸಮಸ್ಯೆಗಳು' : 'things to fix'}`,
      done: true,
      onClick: () => {},
    },
    {
      num: 3,
      title: lang === 'kn' ? 'ಪರಿಹಾರ ಪತ್ರಗಳು' : 'Prepare Fix Letters',
      sub:
        isClean || journey.form21Prepared
          ? lang === 'kn'
            ? 'ಸಿದ್ಧವಾಗಿದೆ'
            : 'Ready'
          : lang === 'kn'
          ? 'ಫಾರ್ಮ್ ೨೧ ಸಿದ್ಧಪಡಿಸಿ'
          : 'Tap to generate',
      done: isClean || journey.form21Prepared,
      onClick: () => setShowForm21Modal(true),
    },
    {
      num: 4,
      title: lang === 'kn' ? 'ಬ್ಯಾಂಕ್‌ಗೆ ಕಳುಹಿಸಿ' : 'Send to Bank',
      sub: journey.submittedToBank
        ? lang === 'kn'
          ? 'ಬ್ಯಾಂಕ್ ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ'
          : 'Sent to Bank Officer'
        : lang === 'kn'
        ? 'ಸಾಲದ ಅರ್ಜಿಗೆ ಸಿದ್ಧ'
        : 'Final submission',
      done: journey.submittedToBank,
      onClick: () => {
        const el = document.getElementById('farmer-send-to-bank');
        el?.scrollIntoView({ behavior: 'smooth' });
      },
    },
  ];

  const handleOpenBankSection = () => {
    setRole('reviewer');
    navigate('/bank');
  };

  const bankDecisionBanner = () => {
    if (journey.bankDecision === 'approved_for_sanction') {
      return {
        cls: 'border-emerald-300 bg-emerald-50 text-emerald-900',
        title:
          lang === 'kn'
            ? 'ಬ್ಯಾಂಕ್ ಅಧಿಕಾರಿಯಿಂದ ಅನುಮೋದಿತವಾಗಿದೆ'
            : 'Approved by Bank Officer for Loan Sanction',
      };
    }
    if (journey.bankDecision === 'conditional_hold') {
      return {
        cls: 'border-amber-300 bg-amber-50 text-amber-950',
        title:
          lang === 'kn'
            ? 'ಬ್ಯಾಂಕ್ ಷರತ್ತುಬದ್ಧ ತಡೆ — ಕೆಳಗಿನ ಕ್ರಮಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ'
            : 'Bank Officer Put Loan on Conditional Hold (Action Needed)',
      };
    }
    if (journey.bankDecision === 'escalated_panel') {
      return {
        cls: 'border-rose-300 bg-rose-50 text-rose-950',
        title:
          lang === 'kn'
            ? 'ಬ್ಯಾಂಕ್ ವಕೀಲರ ಪರಿಶೀಲನೆಗೆ ಕಳುಹಿಸಲಾಗಿದೆ'
            : 'Sent to Bank Panel Advocate for Title Review',
      };
    }
    if (journey.submittedToBank) {
      return {
        cls: 'border-sky-300 bg-sky-50 text-sky-950',
        title:
          lang === 'kn'
            ? 'ನಿಮ್ಮ ಫೈಲ್ ಬ್ಯಾಂಕ್ ಅಧಿಕಾರಿಗೆ ತಲುಪಿದೆ'
            : `Submitted to Bank (${journey.submittedAt || 'Today'}) — Awaiting Officer Decision`,
      };
    }
    return null;
  };

  const bBanner = bankDecisionBanner();

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-5 lg:px-6 space-y-5">
      <Form21RemedyModal isOpen={showForm21Modal} onClose={() => setShowForm21Modal(false)} />
      <BankNocModal isOpen={showNocModal} onClose={() => setShowNocModal(false)} />

      {/* 1. SIMPLE TRAFFIC-LIGHT LAND STATUS HERO */}
      <section
        className={`rounded-2xl border-2 p-5 sm:p-6 shadow-xs ${
          isClean
            ? 'border-emerald-300 bg-gradient-to-br from-emerald-50/90 via-white to-white'
            : 'border-amber-300 bg-gradient-to-br from-amber-50/90 via-white to-white'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold ${
                  isClean
                    ? 'bg-emerald-600 text-white'
                    : 'bg-amber-500 text-slate-950'
                }`}
              >
                {isClean ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <AlertTriangle className="h-4 w-4" />
                )}
                <span>
                  {isClean
                    ? lang === 'kn'
                      ? 'ಬ್ಯಾಂಕ್ ಸಾಲಕ್ಕೆ ಜಮೀನು ಸಿದ್ಧವಾಗಿದೆ'
                      : 'Ready for Bank Loan & Sale'
                    : lang === 'kn'
                    ? `ಬ್ಯಾಂಕ್ ಸಾಲಕ್ಕೆ ಮುನ್ನ ${discs.length} ಅಂಶಗಳನ್ನು ಸರಿಪಡಿಸಬೇಕು`
                    : `${discs.length} Things to Fix Before Bank Loan`}
                </span>
              </span>
              <span className="rounded-full bg-[#F7F5EB] border border-slate-200 px-3 py-1 text-xs font-bold text-[#123D32]">
                Survey No. {activeCase.survey_number || '84/1'}
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-extrabold text-[#123D32] pt-1">
              {activeCase.case_name}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600">
              {[activeCase.village, activeCase.hobli, activeCase.taluk, activeCase.district]
                .filter(Boolean)
                .join(' • ')}{' '}
              • {activeCase.documents.length}{' '}
              {lang === 'kn' ? 'ದಾಖಲೆಗಳು ಪರಿಶೀಲಿಸಲ್ಪಟ್ಟಿವೆ' : 'documents checked'}
            </p>
          </div>

          {/* Simple Switch Land / Open Bank Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {casesList.length > 1 && (
              <div className="flex items-center rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold">
                {casesList.slice(0, 2).map((c) => (
                  <button
                    key={c.case_id}
                    type="button"
                    onClick={() => selectCase(c.case_id)}
                    className={`rounded-lg px-2.5 py-1.5 cursor-pointer transition ${
                      c.case_id === activeCase.case_id
                        ? 'bg-[#123D32] text-white'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {c.village || c.case_id} ({c.discrepancies_count === 0 ? 'Clean' : `${c.discrepancies_count} fixes`})
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleOpenBankSection}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#123D32] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#164E49] cursor-pointer shadow-xs"
            >
              <Landmark className="h-4 w-4 text-[#D6A84B]" />
              <span>{lang === 'kn' ? 'ಬ್ಯಾಂಕ್ ವಿಭಾಗ ತೆರೆಯಿರಿ' : 'Open Bank Section'}</span>
            </button>
          </div>
        </div>

        {/* Live Bank Status Notification (synced with Bank Portal!) */}
        {bBanner && (
          <div className={`mt-4 rounded-xl border p-3.5 text-xs flex flex-wrap items-center justify-between gap-2 ${bBanner.cls}`}>
            <div className="flex items-start gap-2.5">
              <Landmark className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold">{bBanner.title}</p>
                {journey.bankDecisionNotes && (
                  <p className="mt-0.5 leading-snug">
                    <strong>{journey.bankOfficerName}:</strong> {journey.bankDecisionNotes}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={handleOpenBankSection}
              className="rounded-lg bg-white/80 border border-current/20 px-3 py-1 text-[11px] font-bold hover:bg-white cursor-pointer"
            >
              {lang === 'kn' ? 'ಬ್ಯಾಂಕ್ ವಿವರ ನೋಡಿ' : 'View in Bank Section'} →
            </button>
          </div>
        )}

        {/* 4-Step End-to-End Farmer Journey Strip */}
        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {steps.map((st) => (
            <button
              key={st.num}
              type="button"
              onClick={st.onClick}
              className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                st.done
                  ? 'border-[#239B65]/40 bg-white hover:border-[#239B65]'
                  : 'border-slate-200 bg-white/70 hover:border-amber-400'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold ${
                    st.done ? 'bg-[#239B65] text-white' : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {st.done ? '✓' : st.num}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              </div>
              <p className="mt-2 text-xs font-extrabold text-[#123D32]">{st.title}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">{st.sub}</p>
            </button>
          ))}
        </div>
      </section>

      {/* 2. LIVE INTERACTIVE KANNADA VOICE ASSISTANT */}
      <FarmerVoicePlayer />

      {/* 3. PLAIN-LANGUAGE THINGS TO FIX / STEP-BY-STEP HELP */}
      <section className="rounded-2xl border border-[#164E49]/15 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#123D32]">
              {lang === 'kn'
                ? 'ಸಾಲಕ್ಕೆ ಮುನ್ನ ನೀವು ಮಾಡಬೇಕಾದ ಸರಳ ಹಂತಗಳು'
                : 'Your Simple Action Plan'}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {lang === 'kn'
                ? 'ಯಾವುದೇ ತಾಂತ್ರಿಕ ಪದಗಳಿಲ್ಲದೆ ನಿಮಗೆ ಬೇಕಾದ ಸಹಾಯ ಮತ್ತು ಅರ್ಜಿಗಳು ಇಲ್ಲಿವೆ.'
                : 'Clear next steps in plain words — tap any button to download your ready application letters.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasMutationIssue && (
              <button
                type="button"
                onClick={() => setShowForm21Modal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#239B65] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1b8153] cursor-pointer shadow-xs"
              >
                <FileText className="h-4 w-4" />
                <span>
                  {lang === 'kn' ? 'ಫಾರ್ಮ್ ೨೧ ಅರ್ಜಿ ಪಡೆಯಿರಿ' : 'Download Form 21 Petition'}
                </span>
              </button>
            )}
            {hasBankLoanIssue && (
              <button
                type="button"
                onClick={() => setShowNocModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
              >
                <Landmark className="h-4 w-4 text-amber-700" />
                <span>
                  {lang === 'kn' ? 'ಬ್ಯಾಂಕ್ NOC ಪತ್ರ ಪಡೆಯಿರಿ' : 'Get Bank NOC Letter'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/ownership')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F7F5EB] px-3.5 py-2 text-xs font-bold text-[#123D32] hover:bg-[#ece7d4] cursor-pointer"
            >
              <Users className="h-4 w-4 text-[#239B65]" />
              <span>{lang === 'kn' ? 'ವಂಶವೃಕ್ಷ ನೋಡಿ' : 'See Family Tree'}</span>
            </button>
          </div>
        </div>

        {isClean ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 flex items-start gap-3">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-[#239B65] mt-0.5" />
            <div>
              <p className="text-sm font-extrabold text-[#123D32]">
                {lang === 'kn'
                  ? 'ನಿಮ್ಮ ಎಲ್ಲಾ ದಾಖಲೆಗಳು ಸರಿಯಾಗಿವೆ!'
                  : 'Good News — All Your Land Papers Match!'}
              </p>
              <p className="text-xs text-slate-600 mt-1">
                {lang === 'kn'
                  ? 'ಪಹಣಿ, ಕ್ರಯಪತ್ರ ಮತ್ತು ಮ್ಯುಟೇಷನ್ ದಾಖಲೆಗಳಲ್ಲಿ ಯಾವುದೇ ತೊಂದರೆ ಇಲ್ಲ. ಕೆಳಗಿನ ಬಟನ್ ಒತ್ತಿ ನಿಮ್ಮ ಫೈಲ್ ಅನ್ನು ನೇರವಾಗಿ ಬ್ಯಾಂಕ್‌ಗೆ ಕಳುಹಿಸಿ.'
                  : 'No name, area, or loan blockers found across your RTC, deed, and survey records. You can submit your land file straight to the Bank below.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {discs.map((disc, idx) => {
              const firstEv = disc.evidence_refs[0];
              const isMutation = disc.rule_id === 'R1' || disc.rule_id === 'R3';
              const isLoan = disc.rule_id === 'R5';
              return (
                <div
                  key={disc.id}
                  className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-[#fdfcf8] p-4"
                >
                  <div className="flex items-start gap-3.5 flex-1 min-w-[260px]">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#123D32] text-sm font-extrabold text-[#D6A84B]">
                      {idx + 1}
                    </span>
                    <div className="space-y-1">
                      <p className="text-sm font-extrabold text-[#123D32]">
                        {farmerRuleActionTitle(disc.rule_id, lang, disc.rule_name)}
                      </p>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        <strong>{lang === 'kn' ? 'ಏನು ಮಾಡಬೇಕು:' : 'What to do:'}</strong>{' '}
                        {disc.suggested_next_step}
                      </p>
                      <p className="text-[11px] text-slate-500 leading-snug">
                        {disc.explanation}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isMutation && (
                      <button
                        type="button"
                        onClick={() => setShowForm21Modal(true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#239B65] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1b8153] cursor-pointer"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>{lang === 'kn' ? 'ಫಾರ್ಮ್ ೨೧' : 'Form 21'}</span>
                      </button>
                    )}
                    {isLoan && (
                      <button
                        type="button"
                        onClick={() => setShowNocModal(true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
                      >
                        <Landmark className="h-3.5 w-3.5" />
                        <span>{lang === 'kn' ? 'ಬ್ಯಾಂಕ್ NOC' : 'Bank NOC'}</span>
                      </button>
                    )}
                    {firstEv && (
                      <button
                        type="button"
                        onClick={() =>
                          openEvidence({
                            documentId: firstEv.document_id,
                            documentName: firstEv.document_name,
                            page: firstEv.page,
                            highlightBBox: firstEv.bounding_box,
                            highlightText: firstEv.original_text,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#123D32] hover:bg-slate-50 cursor-pointer"
                      >
                        <FolderOpen className="h-3.5 w-3.5 text-[#239B65]" />
                        <span>{lang === 'kn' ? 'ಕಾಗದ ನೋಡಿ' : 'See Paper'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. SIMPLE ASK HELPER */}
      <FarmerQuickAsk />

      {/* 5. END-TO-END HANDOFF TO BANK SECTION */}
      <section
        id="farmer-send-to-bank"
        className="rounded-2xl border-2 border-[#123D32]/20 bg-white p-5 sm:p-6 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#164E49]">
              Step 4 • Direct Bank Submission
            </span>
            <h2 className="mt-1.5 text-base sm:text-lg font-extrabold text-[#123D32]">
              {lang === 'kn'
                ? 'ಸಿದ್ಧಪಡಿಸಿದ ಜಮೀನು ಫೈಲ್ ಅನ್ನು ಬ್ಯಾಂಕ್ ಅಧಿಕಾರಿಗೆ ಕಳುಹಿಸಿ'
                : 'Send Your Land File to the Bank Officer'}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {lang === 'kn'
                ? 'ನಿಮ್ಮ ದಾಖಲೆಗಳು, ವಂಶವೃಕ್ಷ ಮತ್ತು ಫಾರ್ಮ್ ೨೧ ಸಿದ್ಧತಾ ವಿವರಗಳು ನೇರವಾಗಿ ಬ್ಯಾಂಕ್ ವಿಭಾಗಕ್ಕೆ ತಲುಪುತ್ತವೆ.'
                : 'Shares your verified papers, family tree, and prepared letters directly with the Bank Underwriting section for fast loan processing.'}
            </p>
          </div>

          <button
            type="button"
            onClick={downloadReadinessPdf}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F7F5EB] px-3.5 py-2 text-xs font-bold text-[#123D32] hover:bg-[#ece7d4] cursor-pointer"
          >
            <Download className="h-4 w-4 text-[#239B65]" />
            <span>{lang === 'kn' ? 'ಸಂಪೂರ್ಣ PDF ಡೌನ್‌ಲೋಡ್' : 'Download Full Summary PDF'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 rounded-xl bg-[#fcfbf7] border border-slate-200 p-4 text-xs">
          <div>
            <label className="block font-bold text-[#123D32] mb-1.5">
              {lang === 'kn' ? 'ನಿಮ್ಮ ಉದ್ದೇಶ (Goal)' : '1. What do you need?'}
            </label>
            <select
              value={loanPurpose}
              onChange={(e) => setLoanPurpose(e.target.value as CaseJourneyState['loanPurpose'])}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
            >
              <option value="KCC Crop Loan">KCC Crop Loan (ಕೃಷಿ ಬೆಳೆ ಸಾಲ)</option>
              <option value="Agri Land Mortgage">Agri Land Mortgage Loan</option>
              <option value="Sale / Inheritance Prep">Clear Title to Sell / Inherit</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-[#123D32] mb-1.5">
              {lang === 'kn' ? 'ಬೇಕಾದ ಸಾಲದ ಮೊತ್ತ' : '2. Requested Amount'}
            </label>
            <div className="flex items-center gap-1.5">
              {[200000, 500000, 1000000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setRequestedAmount(amt)}
                  className={`flex-1 rounded-lg border py-2 text-[11px] font-bold cursor-pointer ${
                    requestedAmount === amt
                      ? 'border-[#239B65] bg-[#239B65] text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {formatInr(amt)}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between">
            <span className="font-bold text-[#123D32] mb-1.5">
              {lang === 'kn' ? 'ಸಿದ್ಧತೆ ಸ್ಥಿತಿ' : '3. Checklist Attached'}
            </span>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-1 font-semibold text-emerald-800">
                <CheckCircle2 className="h-3 w-3" /> {activeCase.documents.length} Papers
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold border ${
                  journey.form21Prepared || isClean
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                {journey.form21Prepared || isClean ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                Form 21
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold border ${
                  journey.nocLetterPrepared || !hasBankLoanIssue
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                {journey.nocLetterPrepared || !hasBankLoanIssue ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                Bank NOC
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-[#239B65]" />
            <span>
              {journey.submittedToBank
                ? `Sent on ${journey.submittedAt} for ${journey.loanPurpose} (${formatInr(journey.requestedAmountInr)}).`
                : 'No hidden fees. Your family keeps full ownership of uploaded records.'}
            </span>
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => submitCaseToBank(loanPurpose, requestedAmount)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#239B65] px-5 py-2.5 text-xs sm:text-sm font-extrabold text-white hover:bg-[#1b8153] cursor-pointer shadow-sm"
            >
              <Send className="h-4 w-4" />
              <span>
                {journey.submittedToBank
                  ? lang === 'kn'
                    ? 'ಬ್ಯಾಂಕ್‌ಗೆ ಮರು-ಕಳುಹಿಸಿ'
                    : 'Update & Resend to Bank'
                  : lang === 'kn'
                  ? 'ಬ್ಯಾಂಕ್ ಅಧಿಕಾರಿಗೆ ಕಳುಹಿಸಿ'
                  : 'Send File to Bank Officer'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleOpenBankSection}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#123D32] bg-[#123D32] px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#164E49] cursor-pointer"
            >
              <Landmark className="h-4 w-4 text-[#D6A84B]" />
              <span>
                {lang === 'kn' ? 'ಬ್ಯಾಂಕ್ ವಿಭಾಗದಲ್ಲಿ ಪರಿಶೀಲಿಸಿ →' : 'Review in Bank Section →'}
              </span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
