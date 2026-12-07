import React, { useState } from 'react';
import { HelpCircle, Send, Sparkles, BookOpen, ShieldCheck } from 'lucide-react';
import { useBhoomi } from '../context/BhoomiContext';
import { LegalQueryResponse } from '../types/bhoomi';

export const FarmerQuickAsk: React.FC = () => {
  const { activeCase, lang, apiFetch } = useBhoomi();
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState<LegalQueryResponse | null>(null);
  const [plainNote, setPlainNote] = useState<string | null>(null);

  const quickQuestions = [
    {
      label:
        lang === 'kn'
          ? 'ಬ್ಯಾಂಕ್ ಸಾಲ ಏಕೆ ನಿಂತಿದೆ?'
          : 'Why is my bank loan stopped?',
      query: 'How to handle deceased owner Pauti Khata mutation in RTC for bank loan?',
      friendly:
        lang === 'kn'
          ? 'ಪಹಣಿಯಲ್ಲಿ ಇನ್ನೂ ನಿಮ್ಮ ತಂದೆಯ ಹೆಸರು ಇರುವುದರಿಂದ ಮತ್ತು ೨೦೧೯ರ ಸಾಲದ ಷರಾ ಇರುವುದರಿಂದ ಬ್ಯಾಂಕ್ ಸಾಲ ಮಂಜೂರು ಮಾಡಲು ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ. ಫಾರ್ಮ್ ೨೧ ಅರ್ಜಿ ಮತ್ತು ಬ್ಯಾಂಕ್ NOC ಸಲ್ಲಿಸಿದರೆ ಸಾಲ ಸಿಗುತ್ತದೆ.'
          : 'The bank cannot sanction a loan while your deceased father’s name is still on the RTC and an older 2019 crop loan note has no closure letter. Preparing Form 21 and the Canara Bank NOC letter clears both blockers.',
    },
    {
      label:
        lang === 'kn'
          ? 'ಸಹೋದರಿಯರ ಸಹಿ ಏಕೆ ಬೇಕು?'
          : 'Why do I need my sisters’ signatures?',
      query: 'Hindu Succession Act daughter coparcener rights partition heirshare',
      friendly:
        lang === 'kn'
          ? '೨೦೦೫ರ ಕಾನೂನು ತಿದ್ದುಪಡಿಯ ಪ್ರಕಾರ ಹೆಣ್ಣುಮಕ್ಕಳಿಗೂ ಪಿತ್ರಾರ್ಜಿತ ಆಸ್ತಿಯಲ್ಲಿ ಸಮಾನ ಹಕ್ಕಿದೆ. ಭವಿಷ್ಯದ ತಕರಾರು ತಪ್ಪಿಸಲು ಬ್ಯಾಂಕ್ ಮತ್ತು ನಾಡಕಚೇರಿ ಸಹೋದರಿಯರ ಸಮ್ಮತಿ ಪತ್ರ ಕೇಳುತ್ತದೆ.'
          : 'Under Indian inheritance law (2005 amendment), daughters hold equal birthright in family land. Both bank officers and revenue inspectors require their No-Objection Affidavit before updating the Khata or approving a loan.',
    },
    {
      label:
        lang === 'kn'
          ? 'ನಾಡಕಚೇರಿಗೆ ಏನು ತೆಗೆದುಕೊಂಡು ಹೋಗಬೇಕು?'
          : 'What papers do I take to Nadakacheri?',
      query: 'Karnataka Land Revenue Act Section 128 mutation documents tahsildar',
      friendly:
        lang === 'kn'
          ? '೧) ಮರಣ ಪ್ರಮಾಣಪತ್ರ, ೨) ವಂಶವೃಕ್ಷ ಪತ್ರ, ೩) ಇತ್ತೀಚಿನ ಪಹಣಿ, ೪) ಭರ್ತಿ ಮಾಡಿದ ಫಾರ್ಮ್ ೨೧, ಮತ್ತು ೫) ಸಹೋದರಿಯರ ₹೨೦ ಇ-ಸ್ಟಾಂಪ್ ಸಮ್ಮತಿ ಪತ್ರ ತೆಗೆದುಕೊಂಡು ಹೋಗಿ.'
          : 'Carry 5 papers: (1) Father’s Death Certificate, (2) Family Tree (Vamsha Vruksha), (3) Latest RTC Pahani, (4) Filled Form 21 Petition from above, and (5) Rs. 20 e-stamp Consent Affidavit from co-heirs.',
    },
    {
      label:
        lang === 'kn'
          ? 'ಹಳೆಯ ಬ್ಯಾಂಕ್ ಸಾಲ ತೆಗೆಯುವುದು ಹೇಗೆ?'
          : 'How to clear the old Canara Bank loan note?',
      query: 'mortgage encumbrance charge bank loan noc discharge redemption',
      friendly:
        lang === 'kn'
          ? 'ಬಿಡದಿ ಕೆನರಾ ಬ್ಯಾಂಕ್ ಶಾಖೆಗೆ ನಮ್ಮ NOC ವಿನಂತಿ ಪತ್ರವನ್ನು ನೀಡಿ "Loan Closure / Discharge Certificate" ಪಡೆಯಿರಿ. ಅದನ್ನು ಗ್ರಾಮ ಆಡಳಿತಾಧಿಕಾರಿಗೆ ನೀಡಿದರೆ ಕಾಲಂ ೧೧ ರ ಷರಾ ತೆಗೆಯಲಾಗುತ್ತದೆ.'
          : 'Submit our pre-filled Bank NOC Letter to Canara Bank (Bidadi Branch) to get a signed Loan Closure Certificate. Hand that receipt to the Village Accountant to remove the old loan note from RTC Column 11.',
    },
  ];

  const runQuestion = async (q: string, friendlySummary?: string) => {
    setQuestion(q);
    setLoading(true);
    setPlainNote(friendlySummary || null);
    try {
      const res = await apiFetch('/legal/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, case_id: activeCase?.case_id }),
      });
      if (res.ok) {
        setAnswer(await res.json());
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#164E49]/15 bg-white p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-[#123D32] flex items-center gap-2">
            <HelpCircle className="h-5 w-5 text-[#239B65]" />
            <span>
              {lang === 'kn'
                ? 'ನಿಮ್ಮ ಜಮೀನಿನ ಬಗ್ಗೆ ಸರಳ ಪ್ರಶ್ನೆ ಕೇಳಿ'
                : 'Ask a Simple Question About Your Land & Loan'}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'kn'
              ? 'ಕೆಳಗಿನ ಪ್ರಶ್ನೆಗಳ ಮೇಲೆ ಒತ್ತಿ ಅಥವಾ ನಿಮ್ಮ ಪ್ರಶ್ನೆ ಬರೆಯಿರಿ'
              : 'Tap any common question below or type your own in plain words.'}
          </p>
        </div>
      </div>

      {/* Quick One-Tap Chips */}
      <div className="flex flex-wrap gap-2">
        {quickQuestions.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => runQuestion(item.query, item.friendly)}
            className="rounded-full border border-[#239B65]/30 bg-[#F7F5EB] px-3.5 py-1.5 text-xs font-semibold text-[#123D32] hover:bg-[#239B65] hover:text-white transition cursor-pointer"
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Search Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (question.trim()) runQuestion(question);
        }}
        className="flex gap-2"
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            lang === 'kn'
              ? 'ಉದಾ: ಪೌತಿ ಖಾತೆ ಮಾಡಿಸಲು ಎಷ್ಟು ದಿನ ಬೇಕು?'
              : 'Ask anything about Pahani, Form 21, sister consent, or bank loan...'
          }
          className="flex-1 rounded-xl border border-slate-200 bg-[#fcfbf7] px-3.5 py-2.5 text-xs text-slate-800 placeholder-slate-400 focus:border-[#239B65] focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#123D32] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#164E49] disabled:opacity-50 cursor-pointer"
        >
          <Send className="h-3.5 w-3.5 text-[#D6A84B]" />
          <span>{loading ? '...' : lang === 'kn' ? 'ಕೇಳಿ' : 'Ask'}</span>
        </button>
      </form>

      {/* Answer Display */}
      {(plainNote || answer) && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2.5 text-xs">
          {plainNote && (
            <div className="flex items-start gap-2">
              <Sparkles className="h-4 w-4 text-[#239B65] shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold text-[#123D32] text-sm">
                  {lang === 'kn' ? 'ಸರಳ ಉತ್ತರ' : 'Plain Answer for You'}
                </p>
                <p className="mt-1 text-slate-800 leading-relaxed text-xs sm:text-sm font-medium">
                  {plainNote}
                </p>
              </div>
            </div>
          )}

          {answer && (
            <div className="rounded-lg bg-white/90 border border-emerald-200/80 p-3 space-y-1">
              <p className="font-bold text-[#164E49] flex items-center gap-1.5 text-[11px]">
                <BookOpen className="h-3.5 w-3.5 text-[#239B65]" />
                <span>
                  Verified Rule Reference: {answer.source || 'Karnataka Land Guidance'}
                  {answer.section_or_page ? ` (${answer.section_or_page})` : ''}
                </span>
              </p>
              <p className="text-[11px] text-slate-600 leading-relaxed">{answer.explanation}</p>
              <p className="text-[10px] text-slate-400 flex items-center gap-1 pt-0.5">
                <ShieldCheck className="h-3 w-3 text-[#239B65]" />
                <span>{answer.referral}</span>
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
