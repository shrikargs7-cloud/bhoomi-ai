import React, { useEffect, useState } from 'react';
import {
  ShieldCheck, Lock, CheckCircle2,
  Building2, UserCheck, Download, FileText,
  Sparkles, RefreshCw, X
} from 'lucide-react';
import { useBhoomi } from '../context/BhoomiContext';

interface EscrowTransaction {
  id: string;
  parcelId: string;
  surveyNo: string;
  extent: string;
  village: string;
  sellerName: string;
  buyerName: string;
  buyerType: 'FPO' | 'Institutional' | 'Individual';
  agreedPrice: number;
  guidanceValue: number;
  earnestDeposit: number;
  escrowStatus: 'initiated' | 'earnest_locked' | 'legal_cleared' | 'sale_drafted' | 'ready_for_registry' | 'settled';
  timeline: {
    step: string;
    status: 'completed' | 'in_progress' | 'pending';
    time?: string;
  }[];
  brokerFeeSaved: number;
}

export interface ZeroTpaEscrowProps {
  isOpen: boolean;
  onClose: () => void;
  sellerName?: string;
  buyerName?: string;
  surveyNo?: string;
  extent?: string;
  village?: string;
  agreedPrice?: number;
  guidanceValue?: number;
  brokerFeeSaved?: number;
}

export const ZeroTpaEscrowTerminal: React.FC<ZeroTpaEscrowProps> = ({
  isOpen,
  onClose,
  sellerName,
  buyerName,
  surveyNo,
  extent,
  village,
  agreedPrice,
  guidanceValue,
  brokerFeeSaved,
}) => {
  const { showToast, downloadReadinessPdf } = useBhoomi();

  const buildTx = (): EscrowTransaction => {
    const price = agreedPrice || 19500000;
    const earnest = Math.round(price * 0.1);
    const saved = brokerFeeSaved || Math.round(price * 0.03) + 25000;
    return {
      id: 'TXN-2026-BH-9842',
      parcelId: `KA-RM-${(surveyNo || '84/1').replace(/\W+/g, '')}`,
      surveyNo: surveyNo || '84/1B',
      extent: extent || '4 Acres 12 Guntas',
      village: village || 'Ramanagara Rural, Karnataka',
      sellerName: sellerName || 'Basavaraju S/o Late Nanjegowda (Khatedar)',
      buyerName: buyerName || 'Ramanagara Farmers Collective FPO',
      buyerType: 'FPO',
      agreedPrice: price,
      guidanceValue: guidanceValue || Math.round(price * 0.5),
      earnestDeposit: earnest,
      escrowStatus: 'earnest_locked',
      timeline: [
        { step: 'Direct Peer-to-Peer Price Agreement (Zero Broker)', status: 'completed', time: 'Today, 10:15 AM' },
        { step: `10% Earnest Deposit in Bhoomi Vault Escrow (₹${(earnest / 100000).toFixed(1)}L)`, status: 'completed', time: 'Today, 11:30 AM' },
        { step: 'Automated RTC Column 11 & EC Form 15/16 Title Check', status: 'completed', time: 'Today, 11:32 AM' },
        { step: 'Bilingual Smart Agreement to Sell (ಕ್ರಯದ ಕರಾರು ಪತ್ರ)', status: 'in_progress', time: 'Active' },
        { step: 'Kaveri 2.0 Sub-Registrar Slot & Biometric e-Sign', status: 'pending' },
        { step: 'RTGS/NEFT Settlement & Escrow Release', status: 'pending' },
      ],
      brokerFeeSaved: saved,
    };
  };

  const [activeTx, setActiveTx] = useState<EscrowTransaction>(buildTx);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showAgreementModal, setShowAgreementModal] = useState(false);
  const [stepAdvanced, setStepAdvanced] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setActiveTx(buildTx());
      setStepAdvanced(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, sellerName, buyerName, surveyNo, agreedPrice]);

  if (!isOpen) return null;

  const advanceStep = () => {
    setIsProcessing(true);
    setTimeout(() => {
      setIsProcessing(false);
      setStepAdvanced(true);
      setActiveTx((prev) => ({
        ...prev,
        escrowStatus: 'sale_drafted',
        timeline: prev.timeline.map((item, idx) =>
          idx === 3
            ? { ...item, status: 'completed', time: 'Just now' }
            : idx === 4
              ? { ...item, status: 'in_progress', time: 'Scheduled tomorrow 10:00 AM' }
              : item
        ),
      }));
      showToast('Bilingual Smart Agreement locked in Bhoomi Vault Escrow.', 'ok');
    }, 900);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-4xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900 px-6 py-5 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-emerald-500/20 p-2.5 border border-emerald-400/30">
              <ShieldCheck className="h-6 w-6 text-emerald-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold">Zero-TPA Smart Escrow &amp; Direct Settlement</h2>
                <span className="rounded-full bg-emerald-400/20 border border-emerald-400/40 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                  Direct P2P
                </span>
              </div>
              <p className="text-xs text-emerald-200/80">
                Eliminating brokers, unverified middlemen, and legal delays via automated collateral lock
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Top Metric Bar */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">Middleman Fee Saved</span>
              <div className="mt-1 flex items-baseline gap-1 text-2xl font-black text-emerald-700">
                ₹{activeTx.brokerFeeSaved.toLocaleString('en-IN')}
              </div>
              <span className="text-[11px] text-emerald-600 font-medium">100% saved by Farmer &amp; Buyer</span>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Agreed Direct Price</span>
              <div className="mt-1 flex items-baseline gap-1 text-2xl font-black text-slate-900">
                ₹{(activeTx.agreedPrice / 10000000).toFixed(2)} Cr
              </div>
              <span className="text-[11px] text-slate-500">Direct Peer-to-Peer Valuation</span>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Escrow Token (10%)</span>
              <div className="mt-1 flex items-center gap-1.5 text-2xl font-black text-teal-700">
                <Lock className="h-5 w-5 text-teal-600" />
                ₹{(activeTx.earnestDeposit / 100000).toFixed(1)}L
              </div>
              <span className="text-[11px] text-teal-600 font-medium">Locked in Regulated Escrow</span>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Direct Verification</span>
              <div className="mt-1 flex items-center gap-1.5 text-lg font-bold text-emerald-700">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                R1–R16 Audited
              </div>
              <span className="text-[11px] text-slate-500">Kaveri 2.0 &amp; Bhoomi Ready</span>
            </div>
          </div>

          {/* Parties Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 p-4 bg-white shadow-sm">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                <UserCheck className="h-4 w-4 text-emerald-600" /> Seller (Khatedar / Landowner)
              </div>
              <p className="font-bold text-slate-900 text-sm">{activeTx.sellerName}</p>
              <div className="mt-2 text-xs text-slate-600 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Parcel:</span>
                  <span className="font-medium text-slate-700">
                    Sy No. {activeTx.surveyNo} ({activeTx.extent})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Location:</span>
                  <span className="font-medium text-slate-700">{activeTx.village}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Aadhaar e-KYC:</span>
                  <span className="font-semibold text-emerald-600 flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Biometrically Linked
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-4 bg-white shadow-sm">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                <Building2 className="h-4 w-4 text-teal-600" /> Pre-Screened Buyer
              </div>
              <p className="font-bold text-slate-900 text-sm">{activeTx.buyerName}</p>
              <div className="mt-2 text-xs text-slate-600 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Buyer Type:</span>
                  <span className="font-semibold text-teal-700 bg-teal-50 px-2 py-0.5 rounded text-[11px]">
                    {activeTx.buyerType} Entity
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Bank Liquidity:</span>
                  <span className="font-medium text-slate-700">Pre-Funded Escrow Account</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Intermediary Commission:</span>
                  <span className="font-bold text-emerald-600">₹0.00 (Zero TPA)</span>
                </div>
              </div>
            </div>
          </div>

          {/* Escrow Settlement Stepper */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
            <h3 className="text-sm font-bold text-slate-800 mb-4 flex items-center justify-between">
              <span>Automated Settlement Execution Pipeline</span>
              <span className="text-xs font-medium text-slate-500">Tx ID: {activeTx.id}</span>
            </h3>

            <div className="space-y-3">
              {activeTx.timeline.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-3 rounded-lg bg-white border border-slate-200/80 shadow-xs"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`h-7 w-7 rounded-full flex items-center justify-center font-bold text-xs ${
                        item.status === 'completed'
                          ? 'bg-emerald-600 text-white'
                          : item.status === 'in_progress'
                            ? 'bg-amber-500 text-white animate-pulse'
                            : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      {item.status === 'completed' ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                    </div>
                    <div>
                      <p
                        className={`text-sm font-semibold ${
                          item.status === 'completed'
                            ? 'text-slate-900'
                            : item.status === 'in_progress'
                              ? 'text-amber-800'
                              : 'text-slate-400'
                        }`}
                      >
                        {item.step}
                      </p>
                      {item.time && <p className="text-[11px] text-slate-400">{item.time}</p>}
                    </div>
                  </div>

                  <span
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider ${
                      item.status === 'completed'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : item.status === 'in_progress'
                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                          : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    {item.status === 'completed' ? 'Verified' : item.status === 'in_progress' ? 'In Progress' : 'Queued'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Action Footer */}
          <div className="rounded-xl bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-emerald-600 p-2 text-white">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-emerald-950">Automated Smart Agreement to Sell Ready</p>
                <p className="text-xs text-emerald-700">Legally verified against Karnataka Land Reforms Act 1961</p>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                onClick={() => setShowAgreementModal(true)}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-xs font-bold text-slate-700 border border-slate-300 hover:bg-slate-50 transition shadow-xs cursor-pointer"
              >
                <Download className="h-4 w-4 text-slate-500" />
                View Agreement
              </button>

              <button
                onClick={advanceStep}
                disabled={isProcessing || stepAdvanced}
                className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-xs font-bold text-white shadow-md transition cursor-pointer ${
                  stepAdvanced ? 'bg-slate-400 cursor-not-allowed' : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {isProcessing ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    Executing Escrow Step...
                  </>
                ) : stepAdvanced ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Agreement Locked &amp; Ready
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 text-emerald-200" />
                    Execute Automated Draft
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Sale Agreement Viewer Modal */}
      {showAgreementModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-emerald-400" />
                <h3 className="text-sm font-bold">Bilingual Direct Sale Agreement Draft (BhoomiAI Smart Form)</h3>
              </div>
              <button onClick={() => setShowAgreementModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs text-slate-700 font-mono leading-relaxed bg-slate-50/50">
              <div className="text-center font-bold text-slate-900 border-b border-slate-200 pb-3">
                <p className="text-sm">AGREEMENT TO SELL / ಕ್ರಯದ ಕರಾರು ಪತ್ರ</p>
                <p className="text-[10px] text-slate-500 font-normal">
                  Executed directly under BhoomiAI Zero-TPA Framework (No Intermediary)
                </p>
              </div>

              <p>
                <strong>FIRST PARTY (VENDOR):</strong> {activeTx.sellerName}, residing at {activeTx.village}.
              </p>
              <p>
                <strong>SECOND PARTY (PURCHASER):</strong> {activeTx.buyerName}, pre-verified institutional / direct buyer.
              </p>
              <p>
                <strong>PROPERTY SCHEDULE:</strong> Agricultural land situated at Survey No. {activeTx.surveyNo}, measuring{' '}
                {activeTx.extent}, located at {activeTx.village}.
              </p>
              <p>
                <strong>CONSIDERATION:</strong> Mutually agreed direct purchase price of{' '}
                <strong>₹{activeTx.agreedPrice.toLocaleString('en-IN')}</strong>. An earnest advance of 10% (
                <strong>₹{activeTx.earnestDeposit.toLocaleString('en-IN')}</strong>) has been deposited directly into the
                Bhoomi Vault Escrow.
              </p>
              <p>
                <strong>ZERO-COMMISSION CLAUSE:</strong> Both parties attest that no broker, middleman, or third-party agent
                was engaged. Net broker &amp; verification savings:{' '}
                <strong>₹{activeTx.brokerFeeSaved.toLocaleString('en-IN')}</strong>.
              </p>
            </div>

            <div className="p-4 bg-white border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setShowAgreementModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg text-xs cursor-pointer"
              >
                Close
              </button>
              <button
                onClick={async () => {
                  await downloadReadinessPdf();
                  showToast('Title Readiness & Sale Agreement PDF downloaded with cryptographic seal.', 'ok');
                  setShowAgreementModal(false);
                }}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="h-4 w-4" /> Download PDF with Cryptographic Seal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
