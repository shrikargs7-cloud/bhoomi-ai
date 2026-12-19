import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Upload,
  Camera,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  ArrowRight,
  Download,
  Lock,
  X,
  Mic,
  BookOpen,
  ChevronDown,
  ChevronUp,
  MapPin,
  Maximize2,
} from 'lucide-react';
import { useBhoomi } from '../context/BhoomiContext';
import { GeoJsonResponse, ValuationResponse } from '../types/bhoomi';
import { DocumentScannerModal } from '../components/DocumentScannerModal';
import { ZeroTpaEscrowTerminal } from '../components/ZeroTpaEscrowTerminal';
import { KisanVoiceAssistantModal } from '../components/KisanVoiceAssistantModal';
import { GoogleParcelMap } from '../components/gis/GoogleParcelMap';
import { LeafletParcelMap } from '../components/gis/LeafletParcelMap';
import { LyzrQuickAssistant } from '../components/LyzrQuickAssistant';
import {
  FARMER_TERMS,
  buildManualDatasetPdfFile,
  deriveLiveAnalytics,
} from '../lib/domainAnalytics';

interface VerifiedBuyer {
  id: string;
  name: string;
  type: 'Organic Farm FPO' | 'Agri-Tech Enterprise' | 'Individual Farmer';
  offeredRatePerAcre: number;
  intendedUse: string;
  solvencyStatus: string;
  status: 'active' | 'negotiating';
}

const FALLBACK_PARCEL_GEOJSON = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: {
        survey_number: '64/2',
        label: 'CLEAR · Survey 64/2 (Somanahalli, Maddur, Mandya)',
        owner: 'Smt. Kavitha H. Gowda',
        recorded_extent: '2 Acres 20 Guntas',
        is_subject: true,
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [77.0442, 12.5841],
            [77.0454, 12.5841],
            [77.0454, 12.585],
            [77.0442, 12.585],
            [77.0442, 12.5841],
          ],
        ],
      },
    },
  ],
};

export const KisanFarmerPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    lang,
    activeCase,
    clearAllCases,
    apiFetch,
    showToast,
    downloadReadinessPdf,
    uploadDocumentsBatch,
    uploadProgress,
  } = useBhoomi();

  const [valuation, setValuation] = useState<ValuationResponse | null>(null);
  const [gisData, setGisData] = useState<GeoJsonResponse | null>(null);
  const [googleAuthFailed, setGoogleAuthFailed] = useState(false);

  const [showScanner, setShowScanner] = useState(false);
  const [showEscrowModal, setShowEscrowModal] = useState(false);
  const [showVoiceModal, setShowVoiceModal] = useState(false);
  const [showGlossary, setShowGlossary] = useState(false);

  const [selectedBuyer, setSelectedBuyer] = useState<VerifiedBuyer | null>(null);
  const [escrowBuyer, setEscrowBuyer] = useState<VerifiedBuyer | null>(null);
  const [showCounterModal, setShowCounterModal] = useState(false);
  const [counterPrice, setCounterPrice] = useState('4400000');
  const [isListed, setIsListed] = useState(false);
  const [manualSubmitted, setManualSubmitted] = useState<Record<string, boolean>>({});
  const needsManualVerification = Boolean(activeCase && activeCase.discrepancies.length > 0);

  const activeGmapsKey =
    (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim() ||
    localStorage.getItem('bhoomi_gmaps_key') ||
    '';

  useEffect(() => {
    if (!activeCase?.case_id) return;
    let active = true;
    apiFetch(`/cases/${encodeURIComponent(activeCase.case_id)}/valuation`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setValuation(data);
      })
      .catch(() => {});

    apiFetch(`/cases/${encodeURIComponent(activeCase.case_id)}/gis`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setGisData(data);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [activeCase?.case_id, activeCase?.audit_logs?.length, apiFetch]);

  const analytics = useMemo(() => deriveLiveAnalytics(activeCase, valuation), [activeCase, valuation]);
  const parcelGeojson = gisData?.geojson?.features?.length ? gisData.geojson : FALLBACK_PARCEL_GEOJSON;

  const [buyersList, setBuyersList] = useState<VerifiedBuyer[]>([
    {
      id: 'b1',
      name: 'Mandya Organic Sugarcane & Horticulture FPO',
      type: 'Organic Farm FPO',
      offeredRatePerAcre: 4850000,
      intendedUse: 'Canal-Irrigated Organic Sugarcane & Coconut Farming',
      solvencyStatus: 'Bank Solvency Verified (₹2.5 Cr)',
      status: 'active',
    },
    {
      id: 'b2',
      name: 'Mysuru–Mandya Agro Logistics Ltd.',
      type: 'Agri-Tech Enterprise',
      offeredRatePerAcre: 5100000,
      intendedUse: 'Cold Storage & Farm-Gate Processing Depot',
      solvencyStatus: 'Escrow Funded',
      status: 'active',
    },
    {
      id: 'b3',
      name: 'Sri Puttegowda & Sons (Local Agriculturist)',
      type: 'Individual Farmer',
      offeredRatePerAcre: 4600000,
      intendedUse: 'Consolidated Family Farming Expansion',
      solvencyStatus: 'Direct KYC Verified',
      status: 'active',
    },
  ]);

  const handleFilesUpload = async (files: File[]) => {
    if (!files.length) return;
    const processed: File[] = [];
    for (const file of files) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.json') || lower.endsWith('.csv') || lower.endsWith('.txt')) {
        const text = await file.text();
        processed.push(buildManualDatasetPdfFile(text, file.name));
      } else {
        processed.push(file);
      }
    }
    await uploadDocumentsBatch(processed);
  };

  const handleSendCounter = () => {
    if (!selectedBuyer) return;
    const rate = parseInt(counterPrice, 10) || selectedBuyer.offeredRatePerAcre;
    setBuyersList((prev) =>
      prev.map((b) =>
        b.id === selectedBuyer.id ? { ...b, offeredRatePerAcre: rate, status: 'negotiating' } : b
      )
    );
    showToast(
      `Counter-offer of ₹${rate.toLocaleString('en-IN')}/ac sent directly to ${selectedBuyer.name}.`,
      'ok'
    );
    setShowCounterModal(false);
  };

  const kn = lang === 'kn';

  return (
    <div className="space-y-8 pb-16">
      {/* CALM, HIGH-CLARITY HERO HEADER */}
      <section className="rounded-3xl bg-white border border-slate-200 p-6 md:p-8 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-800">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>{kn ? 'ದಲ್ಲಾಳಿಗಳಿಲ್ಲದ ನೇರ ಭೂಮಿ ಮಾರಾಟ (₹0 ಕಮಿಷನ್)' : 'Direct Land Sale & Verification · ₹0 Broker Fee'}</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">
            {kn ? 'ನಿಮ್ಮ ಜಮೀನನ್ನು ಪರೀಕ್ಷಿಸಿ ಮತ್ತು ನೇರವಾಗಿ ಮಾರಾಟ ಮಾಡಿ' : 'Check Your Land & Sell Directly Without Brokers'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {activeCase
              ? kn
                ? `ಸರ್ವೆ ನಂ. ${analytics.surveyNumber} · ${analytics.village} · ${analytics.extentDisplay}. ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ದಾಖಲೆಗಳ ಆಧಾರದ ಮೇಲೆ ಸಂಪೂರ್ಣ ವರದಿ ಸಿದ್ಧವಾಗಿದೆ.`
                : `Analyzed from your uploaded files: Survey ${analytics.surveyNumber} (${analytics.village}, ${analytics.taluk}, ${analytics.extentDisplay}). Review extracted ownership, blockers, satellite boundary, and direct offers below.`
              : kn
                ? 'ಮೊದಲು ನಿಮ್ಮ ಕರ್ನಾಟಕ ಭೂ ದಾಖಲೆಗಳನ್ನು (ಪಹಣಿ/RTC, ಮ್ಯುಟೇಶನ್ MR, EC) ಅಪ್‌ಲೋಡ್ ಮಾಡಿ. ದಾಖಲೆಗಳ ಆಧಾರದ ಮೇಲೆ ಮಾತ್ರ ವರದಿ ತೋರಿಸಲಾಗುತ್ತದೆ.'
                : 'Start by uploading your Karnataka land documents (Form 16 RTC / Pahani, Form 12 Mutation MR, Kaveri Form 15 EC, Partition / Death Certificate). All audit findings, satellite view, and valuation are generated strictly from your uploaded files.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowVoiceModal(true)}
            className="inline-flex items-center gap-2 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-3 text-sm font-bold shadow-sm transition cursor-pointer"
          >
            <Mic className="w-4 h-4" />
            <span>{kn ? 'ಧ್ವನಿಯಲ್ಲಿ ಕೇಳಿ (Voice)' : 'Ask Voice Assistant'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!activeCase) {
                showToast('Upload your Karnataka land documents in Step 1 first.', 'warn');
                return;
              }
              if (needsManualVerification) {
                showToast(
                  `Escrow locked: ${activeCase.discrepancies.length} unclear finding(s) routed for Manual Advocate Verification.`,
                  'warn'
                );
                return;
              }
              setEscrowBuyer(buyersList[0]);
              setShowEscrowModal(true);
            }}
            className={`inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold shadow-sm transition cursor-pointer ${
              needsManualVerification
                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                : 'bg-slate-900 hover:bg-black text-white'
            }`}
          >
            <Lock className="w-4 h-4 text-emerald-300" />
            <span>
              {needsManualVerification
                ? 'Held: Manual Verification'
                : kn
                  ? 'ಎಸ್ಕ್ರೋ ವಾಲ್ಟ್'
                  : 'Open Safe Escrow'}
            </span>
          </button>
        </div>
      </section>

      {/* LIVE LYZR MULTI-AGENT FARMER GUIDE */}
      <LyzrQuickAssistant
        persona="farmer"
        title={kn ? 'ಲೈಜರ್ AI ರೈತ ಮಾರ್ಗದರ್ಶಿ (Ask Lyzr AI)' : 'Ask Lyzr AI — Plain-Language Kisan Sahayaka'}
        subtitle={
          kn
            ? 'ನಿಮ್ಮ ಜಮೀನಿನ ದಾಖಲೆಗಳು, ಫಾರ್ಮ್ 21 ಅಥವಾ ಬ್ಯಾಂಕ್ ಸಾಲದ ಬಗ್ಗೆ ಕನ್ನಡ ಅಥವಾ ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ತಕ್ಷಣ ಕೇಳಿ.'
            : 'Ask our 4-agent assistant about Form 21 steps, loan blockers, or boundary issues in English or Kannada.'
        }
        defaultLang={kn ? 'kn' : 'en'}
        prompts={[
          {
            label: kn ? 'ಕನ್ನಡದಲ್ಲಿ ವಿವರಿಸಿ' : 'Explain my land issues in Kannada',
            query: 'Explain my land issues and exact steps at Nadakacheri or bank in simple spoken Kannada.',
            lang: 'kn',
          },
          {
            label: 'Form 21 inheritance checklist',
            query: 'Draft a plain step-by-step Form 21 inheritance mutation and Vamsha Vruksha checklist.',
            lang: 'en',
          },
          {
            label: 'Can I get a bank loan safely?',
            query: 'Explain what currently blocks a crop/mortgage loan on my parcel and what is safe to sign.',
            lang: 'en',
          },
        ]}
      />

      {/* STEP 1: UPLOAD YOUR LAND PAPER */}
      <section className="rounded-3xl bg-white border border-slate-200 p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="h-8 w-8 rounded-full bg-emerald-700 text-white font-bold text-sm flex items-center justify-center shrink-0">
              1
            </span>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {kn ? 'ನಿಮ್ಮ ಜಮೀನಿನ ದಾಖಲೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ' : 'Upload Your Land Record (Pahani / RTC / Sale Deed)'}
              </h2>
              <p className="text-xs text-slate-500">
                Select one or multiple Karnataka revenue PDFs/images (Form 16 RTC, Form 12 MR, Kaveri Form 15 EC, Death Cert, Partition Sketch)
              </p>
            </div>
          </div>

          {activeCase && (
            <button
              type="button"
              onClick={() => {
                setValuation(null);
                setGisData(null);
                clearAllCases();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 hover:bg-red-50 border border-slate-200 hover:border-red-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:text-red-700 transition cursor-pointer self-start sm:self-center"
            >
              <X className="w-3.5 h-3.5" />
              <span>Start New Check (Clear Files)</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setShowScanner(true)}
            className="p-6 rounded-2xl border-2 border-dashed border-emerald-400 bg-emerald-50/40 hover:bg-emerald-50 transition flex items-center gap-4 text-left cursor-pointer"
          >
            <div className="h-12 w-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Camera className="w-6 h-6" />
            </div>
            <div>
              <p className="font-bold text-sm text-slate-900">
                {kn ? 'ಕ್ಯಾಮೆರಾ ಮೂಲಕ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ' : 'Scan Document with Camera'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">Auto-crops and checks clarity before OCR</p>
            </div>
          </button>

          <label className="p-6 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/60 hover:bg-slate-50 transition flex items-center gap-4 text-left cursor-pointer">
            <input
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,.webp,.json,.csv,.txt"
              className="hidden"
              onChange={(e) => {
                const list = e.target.files ? Array.from(e.target.files) : [];
                if (list.length) handleFilesUpload(list);
                e.target.value = '';
              }}
            />
            <div className="h-12 w-12 rounded-2xl bg-slate-800 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Upload className="w-6 h-6" />
            </div>
            <div>
              <p className="font-bold text-sm text-slate-900">
                {kn ? 'ಕರ್ನಾಟಕ ದಾಖಲೆಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ (ಬಹು ಫೈಲ್‌ಗಳು)' : 'Upload Karnataka PDFs / Scans (Multiple Allowed)'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">Select all RTC, MR, EC &amp; Partition files together or add one by one</p>
            </div>
          </label>
        </div>

        {/* UPLOADED FILES TRAY */}
        {activeCase && activeCase.documents.length > 0 && (
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Uploaded &amp; Analyzed Documents ({activeCase.documents.length})
              </p>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  activeCase.discrepancies.length === 0
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-red-100 text-red-800'
                }`}
              >
                {activeCase.discrepancies.length === 0 ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" /> CLEAR TITLE (0 BLOCKERS)
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" /> UNCLEAR ({activeCase.discrepancies.length} BLOCKERS)
                  </>
                )}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {activeCase.documents.map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-xl bg-white border border-slate-200 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 truncate">{doc.filename}</p>
                    <p className="text-[11px] text-slate-500">
                      {doc.doc_type} · {doc.file_size_kb} KB · {Math.round(doc.ocr_quality_score * 100)}% conf
                    </p>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                </div>
              ))}
            </div>
          </div>
        )}

        {uploadProgress && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-2 text-xs">
            <div className="flex justify-between font-bold text-emerald-950">
              <span>Processing: {uploadProgress.filename}</span>
              <span>{uploadProgress.progressPct}%</span>
            </div>
            <div className="w-full h-2 bg-emerald-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${uploadProgress.progressPct}%` }}
              />
            </div>
            <p className="text-emerald-800">{uploadProgress.stageLabel}</p>
          </div>
        )}
      </section>

      {/* GATE STEPS 2 & 3 STRICTLY ON UPLOADED FILES (ZERO DEMO DATA BEFORE UPLOAD) */}
      {!activeCase ? (
        <section className="rounded-3xl bg-white border border-slate-200 p-8 shadow-xs space-y-6">
          <div className="max-w-2xl space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Proper Verification Procedure</p>
            <h2 className="text-xl font-extrabold text-slate-900">
              Upload Your Karnataka Land Documents in Step 1 to Generate Your Report
            </h2>
            <p className="text-sm text-slate-600">
              No preloaded demo records are shown. As soon as you upload your Karnataka revenue files above, BhoomiAI automatically runs the full 3-stage verification pipeline on your files:
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
              <p className="text-xs font-bold text-emerald-700">STAGE 1 · DOCUMENT EXTRACTION</p>
              <p className="text-sm font-bold text-slate-900">Reads Karnataka Form 16 RTC, Form 12 MR &amp; Kaveri Form 15 EC</p>
              <p className="text-xs text-slate-600">Extracts Survey No, Khatedar, Extent (Acres–Guntas), Mutation Reference, and Column 11 Liabilities.</p>
            </div>
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
              <p className="text-xs font-bold text-emerald-700">STAGE 2 · DETERMINISTIC LEGAL AUDIT</p>
              <p className="text-sm font-bold text-slate-900">Cross-Checks Deceased Owners, Oral Splits, Extent &amp; Mortgages</p>
              <p className="text-xs text-slate-600">Flags statutory blockers (R1 KLR S.128, R2 Extent, R4 HSA S.6, R8 Col 11 Charge) with exact citations or certifies a Clear Title.</p>
            </div>
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
              <p className="text-xs font-bold text-emerald-700">STAGE 3 · VALUATION, SATELLITE &amp; CREDIT</p>
              <p className="text-sm font-bold text-slate-900">Google Satellite Boundary, Market Worth &amp; Bank Readiness</p>
              <p className="text-xs text-slate-600">Plots the parcel on Google Satellite, computes fair market value vs. guidance floor, and enables direct escrow or banker underwriting.</p>
            </div>
          </div>
        </section>
      ) : (
      <>
      {/* MANUAL VERIFICATION GATE — AUTOMATICALLY TRIGGERED FOR ANY UNCLEAR RECORD */}
      {needsManualVerification && (
        <section className="rounded-3xl bg-red-50/90 border-2 border-red-300 p-6 shadow-xs space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-red-200 pb-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 rounded-full bg-red-600 text-white px-3 py-1 text-xs font-extrabold uppercase tracking-wide">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Routed for Manual Verification · Human Advocate Gate</span>
              </div>
              <h2 className="text-xl font-extrabold text-red-950">
                Unclear Land Record Detected ({activeCase.discrepancies.length} Statutory Blockers) — Automated Approval Blocked
              </h2>
              <p className="text-xs text-red-900 leading-relaxed max-w-3xl">
                Because BhoomiAI detected conflicting or incomplete legal evidence across your uploaded Karnataka documents, this parcel cannot proceed to direct sale or instant bank sanction automatically. It has been queued for <strong>Manual Verification by an Empanelled Karnataka Land Advocate</strong> (Ticket <code className="font-bold">MV-{activeCase.case_id}</code>).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setManualSubmitted((prev) => ({ ...prev, [activeCase.case_id]: true }));
                  showToast(
                    `Case MV-${activeCase.case_id} escalated to Manual Verification Queue (Empanelled Advocate).`,
                    'ok'
                  );
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition cursor-pointer ${
                  manualSubmitted[activeCase.case_id]
                    ? 'bg-emerald-700 text-white'
                    : 'bg-red-700 hover:bg-red-800 text-white'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {manualSubmitted[activeCase.case_id]
                    ? 'Queued for Advocate Review ✓'
                    : 'Confirm Escalation to Manual Review'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/evidence-studio')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-red-100 border border-red-300 px-4 py-2.5 text-xs font-bold text-red-900 transition cursor-pointer"
              >
                <span>Inspect Scans in Evidence Studio</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeCase.discrepancies.map((d) => (
              <div key={d.id} className="rounded-2xl bg-white border border-red-200 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-lg bg-red-100 text-red-800 px-2.5 py-0.5 text-xs font-extrabold">
                    {d.rule_id} · MANUAL REVIEW REQUIRED
                  </span>
                  <span className="text-[11px] font-bold text-amber-800 uppercase">
                    {d.review_status || 'pending'}
                  </span>
                </div>
                <p className="text-sm font-bold text-slate-900">{d.rule_name}</p>
                <p className="text-xs text-slate-600 leading-relaxed">{d.explanation}</p>
                <p className="text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                  <strong>Required Fix:</strong> {d.suggested_next_step}
                </p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-950">
            <span>
              <strong>Policy:</strong> The agent proposes; a licensed human advocate must verify evidence and sign off before any Form 21 filing, loan sanction, or sale escrow.
            </span>
            <button
              type="button"
              onClick={() => navigate('/resolve')}
              className="font-bold text-amber-900 underline hover:text-black cursor-pointer"
            >
              Open Full Resolution &amp; Advocate Checklist →
            </button>
          </div>
        </section>
      )}

      {/* STEP 2: YOUR LAND SUMMARY, REAL MARKET PRICE & REAL GOOGLE SATELLITE MAP */}
      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <span className="h-8 w-8 rounded-full bg-emerald-700 text-white font-bold text-sm flex items-center justify-center shrink-0">
            2
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {kn ? 'ನಿಮ್ಮ ಜಮೀನಿನ ವಿವರ, ನೈಜ ಬೆಲೆ ಮತ್ತು ಸ್ಯಾಟಲೈಟ್ ನಕ್ಷೆ' : 'Your Land Summary, Real Price & Google Satellite View'}
            </h2>
            <p className="text-xs text-slate-500">
              Everything extracted from your documents — clearly showing real market worth vs. government floor rate
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 7 Cols: Plain Summary & Price Comparison */}
          <div className="lg:col-span-7 rounded-3xl bg-white border border-slate-200 p-6 shadow-xs flex flex-col justify-between space-y-6">
            {/* Big Price Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4">
                <p className="text-xs font-semibold text-slate-500">
                  {kn ? 'ಸರ್ಕಾರಿ ಮಾರ್ಗಸೂಚಿ ಬೆಲೆ' : 'Govt Minimum Rate (Guidance)'}
                </p>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">
                  ₹{analytics.guidanceRatePerAcre.toLocaleString('en-IN')}
                  <span className="text-xs font-medium text-slate-500"> / acre</span>
                </p>
                <p className="text-xs text-slate-500 mt-2">
                  Total Floor: <strong>₹{analytics.totalGuidanceValue.toLocaleString('en-IN')}</strong>
                </p>
              </div>

              <div className="rounded-2xl bg-emerald-900 text-white p-4 shadow-sm">
                <p className="text-xs font-semibold text-emerald-200">
                  {kn ? 'ಇವತ್ತಿನ ನೈಜ ಮಾರುಕಟ್ಟೆ ಬೆಲೆ' : 'Real Market Value (Nearby Sales)'}
                </p>
                <p className="text-2xl font-extrabold text-emerald-300 mt-1">
                  ₹{analytics.marketRatePerAcre.toLocaleString('en-IN')}
                  <span className="text-xs font-medium text-emerald-100"> / acre</span>
                </p>
                <p className="text-xs text-emerald-100 mt-2">
                  Total Worth: <strong className="text-white">₹{analytics.totalMarketValue.toLocaleString('en-IN')}</strong>
                </p>
              </div>
            </div>

            {/* Clean Broker Fee Savings Callout */}
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-950">
                Money You Save by Selling Directly (No Middleman / Broker Commission):
              </span>
              <span className="text-base font-extrabold text-emerald-700">
                +₹{analytics.totalTpaSavings.toLocaleString('en-IN')} Saved
              </span>
            </div>

            {/* 4 Key Land Facts */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                <span className="text-xs text-slate-500 block">Owner Name (Khatedar)</span>
                <span className="font-bold text-slate-900 mt-0.5 block">{analytics.ownerName}</span>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                <span className="text-xs text-slate-500 block">Survey &amp; Land Size</span>
                <span className="font-bold text-emerald-800 mt-0.5 block">
                  Sy {analytics.surveyNumber} · {analytics.extentDisplay}
                </span>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                <span className="text-xs text-slate-500 block">Khata &amp; Mutation Record</span>
                <span className="font-semibold text-slate-900 mt-0.5 block">
                  {analytics.khataNumber} · {analytics.mutationOrder}
                </span>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                <span className="text-xs text-slate-500 block">Village &amp; Soil Type</span>
                <span className="font-semibold text-slate-900 mt-0.5 block">
                  {analytics.village} · {analytics.soilAndKharab.split('(')[0]}
                </span>
              </div>
            </div>

            {/* Clear Loan / Encumbrance Banner */}
            <div
              className={`rounded-2xl p-4 border flex items-start gap-3 ${
                analytics.hasActiveMortgage
                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                  : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
              }`}
            >
              {analytics.hasActiveMortgage ? (
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <div className="text-xs space-y-1">
                <p className="font-bold text-sm">
                  {analytics.hasActiveMortgage
                    ? 'Bank Loan Still Showing on Record (Column 11)'
                    : 'Title Clear — No Active Bank Loan Found'}
                </p>
                <p className="leading-relaxed opacity-90">{analytics.mortgageSummary}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={async () => {
                await downloadReadinessPdf();
                showToast('Title Certificate PDF downloaded.', 'ok');
              }}
              className="w-full py-3 rounded-2xl bg-slate-900 hover:bg-black text-white font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>Download Verified Title Certificate (PDF)</span>
            </button>
          </div>

          {/* Right 5 Cols: Real Google Maps Satellite View */}
          <div className="lg:col-span-5 rounded-3xl bg-white border border-slate-200 overflow-hidden shadow-xs flex flex-col">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-700" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Real Satellite Map View</h3>
                  <p className="text-[11px] text-slate-500">
                    {activeGmapsKey && !googleAuthFailed ? 'Powered by Google Maps Satellite' : 'Esri Satellite View'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate('/gis')}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 transition cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Full Map</span>
              </button>
            </div>

            <div className="flex-1 min-h-[340px]">
              {activeGmapsKey && !googleAuthFailed ? (
                <GoogleParcelMap
                  apiKey={activeGmapsKey}
                  geojson={parcelGeojson}
                  synthetic={Boolean(gisData?.synthetic ?? true)}
                  selectedSurvey={analytics.surveyNumber}
                  onSelectSurvey={() => {}}
                  showPolygons
                  showVertices={false}
                  showLabels
                  compact
                  heightClass="h-[360px]"
                  onAuthError={() => setGoogleAuthFailed(true)}
                />
              ) : (
                <LeafletParcelMap
                  geojson={parcelGeojson}
                  synthetic={Boolean(gisData?.synthetic ?? true)}
                  selectedSurvey={analytics.surveyNumber}
                  onSelectSurvey={() => {}}
                  showPolygons
                  showVertices={false}
                  showLabels
                  basemap="satellite"
                  onChangeBasemap={() => {}}
                  heightClass="h-[360px]"
                />
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
              <span>Survey {analytics.surveyNumber} Boundary</span>
              <button
                type="button"
                onClick={() => navigate('/gis')}
                className="font-bold text-emerald-700 hover:underline cursor-pointer"
              >
                Measure &amp; History →
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* STEP 3: DIRECT VERIFIED BUYERS (LOCKED IF ROUTED TO MANUAL VERIFICATION) */}
      {needsManualVerification ? (
        <section className="rounded-3xl bg-slate-900 text-white p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full bg-amber-500/20 border border-amber-400/40 px-3 py-1 text-xs font-bold text-amber-300">
              <Lock className="w-3.5 h-3.5" />
              <span>Step 3 Held · Pending Manual Advocate Verification</span>
            </div>
            <h2 className="text-lg font-bold">
              Direct Sale Marketplace &amp; Safe Escrow Are Locked Until Manual Verification Clears
            </h2>
            <p className="text-xs text-slate-300 max-w-2xl">
              To protect both the farming family and buyers/lenders, unclear records with active statutory blockers ({activeCase.discrepancies.map((d) => d.rule_id).join(', ')}) cannot enter Escrow until an empanelled advocate completes manual verification and remediation.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/resolve')}
            className="shrink-0 inline-flex items-center gap-2 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 px-5 py-3 text-xs font-extrabold transition cursor-pointer"
          >
            <span>Go to Manual Verification Queue</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>
      ) : (
      <section className="rounded-3xl bg-white border border-slate-200 p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <span className="h-8 w-8 rounded-full bg-emerald-700 text-white font-bold text-sm flex items-center justify-center shrink-0">
              3
            </span>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {kn ? 'ನೇರ ಖರೀದಿದಾರರು (ದಲ್ಲಾಳಿಗಳಿಲ್ಲ)' : `Direct Verified Buyers (${buyersList.length} Active Offers)`}
              </h2>
              <p className="text-xs text-slate-500">
                Pre-verified buyers with proven bank funds. Negotiate directly or lock an offer in Safe Escrow.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              const next = !isListed;
              setIsListed(next);
              showToast(
                next
                  ? `Survey ${analytics.surveyNumber} listed on Direct Buyer Network.`
                  : 'Land unlisted from direct buyer network.',
                'ok'
              );
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer self-start sm:self-center ${
              isListed ? 'bg-amber-100 text-amber-900' : 'bg-emerald-700 hover:bg-emerald-800 text-white'
            }`}
          >
            {isListed ? 'Listed on Marketplace ✓' : '+ List My Land for Sale'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {buyersList.map((buyer) => {
            const totalOffer = Math.round(buyer.offeredRatePerAcre * analytics.extentAcres);
            return (
              <div
                key={buyer.id}
                className="rounded-2xl border border-slate-200 hover:border-emerald-500 transition p-5 flex flex-col justify-between space-y-4 bg-white"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-sm text-slate-900 leading-snug">{buyer.name}</h3>
                    {buyer.status === 'negotiating' && (
                      <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        Counter Sent
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">{buyer.intendedUse}</p>
                  <div className="pt-2">
                    <span className="text-xl font-extrabold text-emerald-700 block">
                      ₹{buyer.offeredRatePerAcre.toLocaleString('en-IN')}
                      <span className="text-xs font-normal text-slate-500"> / acre</span>
                    </span>
                    <span className="text-xs font-semibold text-slate-700">
                      Total Offer: ₹{totalOffer.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{buyer.solvencyStatus}</span>
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedBuyer(buyer);
                      setCounterPrice(String(buyer.offeredRatePerAcre + 150000));
                      setShowCounterModal(true);
                    }}
                    className="flex-1 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-800 font-bold text-xs transition cursor-pointer"
                  >
                    Counter-Offer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEscrowBuyer(buyer);
                      setShowEscrowModal(true);
                      showToast(`Opening Safe Escrow for ${buyer.name}.`, 'ok');
                    }}
                    className="flex-1 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1"
                  >
                    <span>Accept</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
      )}

      {/* CLEAN COLLAPSIBLE GUIDE FOR COMPLEX LAND RECORD TERMS */}
      <section className="rounded-3xl bg-white border border-slate-200 shadow-xs overflow-hidden">
        <button
          type="button"
          onClick={() => setShowGlossary((s) => !s)}
          className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50 transition cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <BookOpen className="w-5 h-5 text-emerald-700 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Need help understanding RTC, Khata, Column 11, Phodi, 11E Sketch, or Form 15/16?
              </h3>
              <p className="text-xs text-slate-500">
                Simple English &amp; ಕನ್ನಡ explanations of every government revenue term
              </p>
            </div>
          </div>
          {showGlossary ? <ChevronUp className="w-5 h-5 text-slate-500" /> : <ChevronDown className="w-5 h-5 text-slate-500" />}
        </button>

        {showGlossary && (
          <div className="p-6 pt-2 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
            {Object.values(FARMER_TERMS).map((item) => (
              <div key={item.shortLabel} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <p className="text-sm font-bold text-emerald-950">{item.term}</p>
                {item.kannada && <p className="text-xs font-semibold text-amber-800">{item.kannada}</p>}
                <p className="text-xs text-slate-600 leading-relaxed">{item.summary}</p>
                <p className="text-xs text-emerald-800 font-medium pt-1.5 border-t border-slate-200">{item.impact}</p>
              </div>
            ))}
          </div>
        )}
      </section>
      </>
      )}

      {/* COUNTER-OFFER MODAL */}
      {showCounterModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setShowCounterModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-base text-slate-900">Send Direct Counter-Offer</h3>
                <p className="text-xs text-slate-500">To: {selectedBuyer?.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowCounterModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Your Asking Rate Per Acre (₹)</label>
                <input
                  type="number"
                  value={counterPrice}
                  onChange={(e) => setCounterPrice(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm font-bold text-slate-900 focus:outline-none focus:border-emerald-600"
                />
                <span className="text-[11px] text-slate-400 mt-1 block">
                  Buyer offered: ₹{selectedBuyer?.offeredRatePerAcre.toLocaleString('en-IN')}/acre
                </span>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-slate-600 space-y-1">
                <div className="flex justify-between">
                  <span>Total Amount ({analytics.extentAcres.toFixed(2)} ac):</span>
                  <strong className="text-slate-900">
                    ₹{Math.round((parseInt(counterPrice, 10) || 0) * analytics.extentAcres).toLocaleString('en-IN')}
                  </strong>
                </div>
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Broker / TPA Commission:</span>
                  <span>₹0 (Free)</span>
                </div>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCounterModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSendCounter}
                className="flex-1 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer"
              >
                Send Directly
              </button>
            </div>
          </div>
        </div>
      )}

      <DocumentScannerModal
        isOpen={showScanner}
        onClose={() => setShowScanner(false)}
        onCaptureComplete={(file) => handleFilesUpload([file])}
      />

      <ZeroTpaEscrowTerminal
        isOpen={showEscrowModal}
        onClose={() => setShowEscrowModal(false)}
        sellerName={`${analytics.ownerName} (${analytics.khataNumber})`}
        buyerName={escrowBuyer?.name || buyersList[0].name}
        surveyNo={analytics.surveyNumber}
        extent={analytics.extentDisplay}
        village={`${analytics.village}, ${analytics.district}`}
        agreedPrice={Math.round((escrowBuyer?.offeredRatePerAcre || analytics.marketRatePerAcre) * analytics.extentAcres)}
        guidanceValue={analytics.totalGuidanceValue}
        brokerFeeSaved={analytics.totalTpaSavings}
      />

      <KisanVoiceAssistantModal isOpen={showVoiceModal} onClose={() => setShowVoiceModal(false)} />
    </div>
  );
};
