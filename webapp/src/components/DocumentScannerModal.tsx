import React, { useState } from 'react';
import { Camera, RefreshCw, CheckCircle2, AlertTriangle, Eye, Upload, X, ShieldCheck } from 'lucide-react';

interface DocumentScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCaptureComplete?: (file: File) => void;
}

export const DocumentScannerModal: React.FC<DocumentScannerModalProps> = ({
  isOpen,
  onClose,
  onCaptureComplete,
}) => {
  const [step, setStep] = useState<'prompt' | 'scanning' | 'preview'>('prompt');
  const [qualityScore, setQualityScore] = useState({
    blurScore: 94,
    lightingScore: 92,
    angleScore: 98,
    overallUsability: 'High Usability (ML-Q 95%)',
  });
  const [isProcessing, setIsProcessing] = useState(false);

  if (!isOpen) return null;

  const handleStartScanning = () => {
    setStep('scanning');
  };

  const handleCapture = () => {
    setIsProcessing(true);
    setTimeout(() => {
      setIsProcessing(false);
      setStep('preview');
    }, 1200);
  };

  const handleConfirmUpload = () => {
    // Generate dummy file for upload callback
    const dummyBlob = new Blob(['Simulated scanned document content'], { type: 'application/pdf' });
    const dummyFile = new File([dummyBlob], `SCAN_${Date.now()}.pdf`, { type: 'application/pdf' });
    if (onCaptureComplete) onCaptureComplete(dummyFile);
    onClose();
    setStep('prompt');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-md bg-stone-900 border border-emerald-900/50 rounded-3xl overflow-hidden shadow-2xl text-stone-100">
        {/* Mobile Viewport Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-800 bg-stone-950/80">
          <div className="flex items-center space-x-2">
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs font-semibold tracking-wider uppercase text-emerald-400">
              Bhoomi Camera Scanner
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-stone-400 hover:text-white hover:bg-stone-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Dynamic Scanning States */}
        {step === 'prompt' && (
          <div className="p-8 text-center flex flex-col items-center">
            <div className="w-24 h-40 border-2 border-dashed border-emerald-500/40 rounded-2xl flex flex-col items-center justify-center mb-6 bg-emerald-950/20 relative overflow-hidden">
              <Camera className="w-10 h-10 text-emerald-400 animate-bounce" />
              <div className="absolute inset-0 bg-gradient-to-b from-transparent via-emerald-500/10 to-transparent animate-pulse" />
            </div>

            <h3 className="text-xl font-bold text-white mb-2">Use your camera to scan document</h3>
            <p className="text-sm text-stone-400 mb-8 max-w-xs">
              Choose a place with good lighting. Position RTC (Pahani), Sale Deed, or Mutation extract flat on the table.
            </p>

            <button
              onClick={handleStartScanning}
              className="w-full py-3.5 px-6 rounded-xl font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-900/40 transition active:scale-95 flex items-center justify-center space-x-2"
            >
              <Camera className="w-5 h-5" />
              <span>Start scanning</span>
            </button>
          </div>
        )}

        {step === 'scanning' && (
          <div className="relative p-6 flex flex-col items-center bg-black min-h-[480px]">
            {/* Viewfinder simulation */}
            <div className="relative w-full aspect-[3/4] rounded-2xl overflow-hidden border-2 border-stone-700 bg-stone-950 flex items-center justify-center shadow-inner">
              {/* Document Mock in Viewfinder */}
              <div className="w-4/5 h-5/6 bg-stone-100 rounded shadow-md p-4 text-stone-900 text-[8px] flex flex-col justify-between select-none opacity-85 rotate-[-1deg]">
                <div>
                  <div className="font-bold text-center border-b border-stone-400 pb-1 mb-2 text-stone-900">
                    GOVERNMENT OF KARNATAKA - FORM 16 (RTC)
                  </div>
                  <div className="space-y-1 text-stone-700">
                    <p>Taluk: Ramanagara | Hobli: Kasaba | Village: Ramanagara Rural</p>
                    <p>Survey No: 84/1 | Total Extent: 4 Acres 12 Guntas</p>
                    <p>Owner: Basavaraju S/o Late Nanjegowda</p>
                    <p className="text-amber-800 font-semibold">Khata: 142 | Mutation: MR-2018-091</p>
                  </div>
                </div>
                <div className="border-t border-stone-300 pt-1 text-[7px] text-stone-500 flex justify-between">
                  <span>Digitally Signed</span>
                  <span>Screening Copy Only</span>
                </div>
              </div>

              {/* Laser Scanning Line Animation */}
              <div className="absolute inset-x-0 h-0.5 bg-emerald-400 shadow-[0_0_12px_#34d399] animate-pulse top-1/2 -translate-y-1/2" />

              {/* Viewfinder Target Corner Brackets */}
              <div className="absolute top-4 left-4 w-8 h-8 border-t-4 border-l-4 border-emerald-400 rounded-tl" />
              <div className="absolute top-4 right-4 w-8 h-8 border-t-4 border-r-4 border-emerald-400 rounded-tr" />
              <div className="absolute bottom-4 left-4 w-8 h-8 border-b-4 border-l-4 border-emerald-400 rounded-bl" />
              <div className="absolute bottom-4 right-4 w-8 h-8 border-b-4 border-r-4 border-emerald-400 rounded-br" />

              {/* Status overlay */}
              <div className="absolute top-6 left-1/2 -translate-x-1/2 bg-black/70 px-3 py-1 rounded-full text-[11px] text-emerald-300 backdrop-blur-md border border-emerald-500/30">
                Auto-detecting document edges...
              </div>
            </div>

            {/* Camera Controls */}
            <div className="w-full mt-6 flex items-center justify-between px-6">
              <button
                onClick={() => setStep('prompt')}
                className="p-3 rounded-full bg-stone-800 text-stone-300 hover:text-white"
                title="Back"
              >
                <RefreshCw className="w-5 h-5" />
              </button>

              <button
                onClick={handleCapture}
                disabled={isProcessing}
                className="w-16 h-16 rounded-full border-4 border-white flex items-center justify-center p-1 bg-white/20 hover:scale-105 active:scale-95 transition"
              >
                <div className="w-full h-full bg-emerald-500 rounded-full flex items-center justify-center shadow-lg">
                  {isProcessing ? (
                    <RefreshCw className="w-6 h-6 text-white animate-spin" />
                  ) : (
                    <div className="w-4 h-4 rounded-full bg-white" />
                  )}
                </div>
              </button>

              <div className="w-11" />
            </div>
          </div>
        )}

        {step === 'preview' && (
          <div className="p-6">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-semibold uppercase text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Document Captured
              </span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-950 border border-emerald-800 text-emerald-300">
                Page 1 of 1
              </span>
            </div>

            {/* Quality Assessment Breakdown (ML-Q) */}
            <div className="bg-stone-800/80 rounded-2xl p-4 border border-stone-700 mb-6">
              <div className="text-xs font-semibold text-stone-300 mb-2 flex items-center justify-between">
                <span>ML-Q Image Quality Assessment</span>
                <span className="text-emerald-400 font-bold">{qualityScore.overallUsability}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="bg-stone-900/60 p-2 rounded-lg">
                  <span className="text-stone-400 text-[10px] block">Sharpness</span>
                  <span className="text-emerald-400 font-semibold">{qualityScore.blurScore}%</span>
                </div>
                <div className="bg-stone-900/60 p-2 rounded-lg">
                  <span className="text-stone-400 text-[10px] block">Illumination</span>
                  <span className="text-emerald-400 font-semibold">{qualityScore.lightingScore}%</span>
                </div>
                <div className="bg-stone-900/60 p-2 rounded-lg">
                  <span className="text-stone-400 text-[10px] block">Perspective</span>
                  <span className="text-emerald-400 font-semibold">{qualityScore.angleScore}%</span>
                </div>
              </div>
            </div>

            <div className="flex space-x-3">
              <button
                onClick={() => setStep('scanning')}
                className="flex-1 py-3 px-4 rounded-xl border border-stone-700 hover:bg-stone-800 text-stone-300 text-sm font-semibold transition"
              >
                Retake
              </button>
              <button
                onClick={handleConfirmUpload}
                className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-lg shadow-emerald-950 transition flex items-center justify-center space-x-2"
              >
                <Upload className="w-4 h-4" />
                <span>Upload to OCR</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
