import React from 'react';
import { X, Landmark, CheckCircle, ShieldCheck, Printer, CheckCircle2 } from 'lucide-react';
import { useBhoomi } from '../context/BhoomiContext';

interface BankNocModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BankNocModal: React.FC<BankNocModalProps> = ({ isOpen, onClose }) => {
  const { activeCase, lang, journey, updateJourney, showToast } = useBhoomi();

  if (!isOpen || !activeCase) return null;

  const handleMarkReady = () => {
    updateJourney({ nocLetterPrepared: true });
    showToast(
      lang === 'kn'
        ? 'ಬ್ಯಾಂಕ್ NOC ವಿನಂತಿ ಪತ್ರ ಸಿದ್ಧವಾಗಿದೆ.'
        : 'Bank NOC request letter marked ready for branch visit.',
      'ok'
    );
  };

  const handlePrint = () => {
    updateJourney({ nocLetterPrepared: true });
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl border border-slate-200">
        {/* Top Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-800 border border-amber-200">
              <Landmark className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-[#123D32]">
                  {lang === 'kn'
                    ? 'ಬ್ಯಾಂಕ್ ಸಾಲ ಮುಕ್ತಾಯ / NOC ವಿನಂತಿ ಪತ್ರ'
                    : 'Bank Loan Closure & NOC Request Letter'}
                </h2>
                {journey.nocLetterPrepared && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                    <CheckCircle2 className="h-3 w-3" />
                    Ready for Bank
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                To clear RTC Column 11 crop-loan entry before fresh KCC / Mortgage sanction
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-sm text-slate-800">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900 flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" />
            <div>
              <p className="font-bold text-sm text-[#123D32]">
                {lang === 'kn'
                  ? 'ಹಳೆಯ ಬೆಳೆ ಸಾಲದ ಷರಾ ತೆಗೆಯಲು ಬೇಕಾದ ಪತ್ರ'
                  : 'Why Your New Bank Needs This Letter'}
              </p>
              <p className="mt-1 leading-relaxed">
                {lang === 'kn'
                  ? 'ಪಹಣಿಯ ಕಾಲಂ ೧೧ ರಲ್ಲಿ ೨೦೧೯ ರ ₹೧,೫೦,೦೦೦ ಕೆನರಾ ಬ್ಯಾಂಕ್ ಬೆಳೆ ಸಾಲದ ದಾಖಲೆ ಇದೆ. ಅದನ್ನು ತೀರಿಸಿದ್ದರೆ ಬ್ಯಾಂಕ್‌ನಿಂದ NOC ಪಡೆದು ಹೊಸ ಸಾಲಕ್ಕೆ ಲಗತ್ತಿಸಿ.'
                  : 'Your RTC shows a Rs. 1,50,000 crop loan note from 2019 (Canara Bank, Bidadi Branch). Take this letter to that branch to collect a No-Objection / Loan Closure Certificate.'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border-2 border-dashed border-slate-300 bg-[#fdfcf8] p-5 font-mono text-xs space-y-4">
            <div className="border-b border-slate-200 pb-3">
              <p className="font-bold text-sm text-slate-900">
                REQUEST FOR LOAN CLOSURE / NO-OBJECTION CERTIFICATE (NOC) &amp; MORTGAGE DISCHARGE
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Transfer of Property Act, 1882 — Section 60 (Redemption &amp; Release of Charge)
              </p>
            </div>

            <div className="space-y-1 text-slate-700">
              <p><strong>To:</strong> The Branch Manager, Canara Bank — {activeCase.hobli || 'Bidadi'} Branch</p>
              <p><strong>Taluk / District:</strong> {activeCase.taluk || 'Ramanagara'}, {activeCase.district || 'Ramanagara'}</p>
              <p className="pt-1">
                <strong>Subject:</strong> Issuance of Loan Closure Certificate / NOC &amp; Discharge of Column 11 Charge on Survey No.{' '}
                {activeCase.survey_number || '84/1'}, {activeCase.village || 'Ramanagara Rural'}
              </p>
            </div>

            <div className="rounded-lg bg-white p-3.5 border border-slate-200 space-y-1.5 text-slate-800">
              <p><strong>1. Recorded RTC Entry Reference:</strong> Ref: MR/2019-20/41 (Dated 18/06/2019)</p>
              <p><strong>2. Recorded Crop Loan Amount:</strong> Rs. 1,50,000/-</p>
              <p><strong>3. Property Details:</strong> Survey No. {activeCase.survey_number || '84/1'}, {activeCase.village || 'Ramanagara Rural'}, {activeCase.hobli || 'Bidadi'} Hobli</p>
              <p><strong>4. Request:</strong> Kindly verify account closure status and issue a signed Bank NOC / Form-15 Discharge Receipt so Column 11 charge can be updated on Bhoomi RTC.</p>
            </div>

            <div>
              <p className="font-bold text-slate-900 mb-1.5">DOCUMENTS TO CARRY TO BRANCH:</p>
              <div className="space-y-1 text-slate-700">
                <div className="flex items-center gap-2">
                  <CheckCircle className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Copy of latest RTC Form 16 showing Column 11 entry (MR/2019-20/41)</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Old Crop Loan Passbook / Repayment Receipts (if repaid)</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Applicant ID proof + Father's Death Certificate &amp; Vamsha Vruksha</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Close
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={handleMarkReady}
              className="flex items-center gap-1.5 rounded-xl border border-[#239B65]/40 bg-emerald-50 px-4 py-2 text-xs font-bold text-[#123D32] hover:bg-emerald-100 cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4 text-[#239B65]" />
              <span>Mark Letter Ready</span>
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 rounded-xl bg-[#239B65] px-4 py-2 text-xs font-bold text-white hover:bg-[#1b8153] cursor-pointer shadow-xs"
            >
              <Printer className="h-4 w-4" />
              <span>Print / Download NOC Request</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
