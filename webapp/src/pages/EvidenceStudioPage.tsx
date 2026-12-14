import React, { useState } from 'react';
import {
  FileText,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ShieldAlert,
  Search,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Download,
  Share2,
  Check,
  Send,
  Eye,
  FileCheck,
  Cpu,
  Layers,
  ArrowRight,
} from 'lucide-react';
import { useBhoomi } from '../context/BhoomiContext';

interface ExtractedField {
  id: string;
  field_name: string;
  label: string;
  value: string;
  confidence: number;
  bbox: { x: number; y: number; w: number; h: number };
  category: 'Header' | 'Text' | 'Table' | 'Extent' | 'Mortgage';
}

export const EvidenceStudioPage: React.FC = () => {
  const { activeCase, downloadReadinessPdf, showToast } = useBhoomi();
  const [selectedFieldId, setSelectedFieldId] = useState<string>('f1');
  const [zoom, setZoom] = useState(100);
  const [reviewNote, setReviewNote] = useState('');
  const [isApproved, setIsApproved] = useState(false);

  const extractedFields: ExtractedField[] = [
    {
      id: 'f1',
      field_name: 'survey_number',
      label: 'Survey Number',
      value: '84/1',
      confidence: 99,
      bbox: { x: 45, y: 110, w: 120, h: 24 },
      category: 'Header',
    },
    {
      id: 'f2',
      field_name: 'total_extent',
      label: 'Total Extent',
      value: '4 Acres 12 Guntas',
      confidence: 98,
      bbox: { x: 45, y: 145, w: 210, h: 24 },
      category: 'Extent',
    },
    {
      id: 'f3',
      field_name: 'owner_name',
      label: 'Recorded Khatedar',
      value: 'Basavaraju S/o Late Nanjegowda',
      confidence: 97,
      bbox: { x: 45, y: 180, w: 320, h: 24 },
      category: 'Text',
    },
    {
      id: 'f4',
      field_name: 'mutation_number',
      label: 'Mutation Register',
      value: 'MR-2018-091',
      confidence: 96,
      bbox: { x: 45, y: 215, w: 180, h: 24 },
      category: 'Header',
    },
    {
      id: 'f5',
      field_name: 'charge_status',
      label: 'Encumbrance / Mortgage',
      value: 'MRT-2020-002 Canara Bank (Active)',
      confidence: 95,
      bbox: { x: 45, y: 250, w: 300, h: 28 },
      category: 'Mortgage',
    },
    {
      id: 'f6',
      field_name: 'soil_classification',
      label: 'Soil Classification',
      value: 'Dry Agricultural (Kharab B: 0-02)',
      confidence: 94,
      bbox: { x: 45, y: 290, w: 260, h: 24 },
      category: 'Table',
    },
    {
      id: 'f7',
      field_name: 'jurisdiction',
      label: 'Revenue Taluk & Hobli',
      value: 'Ramanagara, Kasaba Hobli',
      confidence: 99,
      bbox: { x: 45, y: 75, w: 250, h: 22 },
      category: 'Header',
    },
  ];

  const handleApprove = () => {
    setIsApproved(true);
    showToast('Document verification and reviewer attestation recorded with cryptographic hash.', 'ok');
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Bar with Document and Model Status */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 bg-stone-900 text-stone-100 rounded-2xl border border-stone-800 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-950 border border-emerald-800 text-emerald-400">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-white">BHOOMI-DOC-001_RTC_Form16.pdf</span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-900/60 border border-emerald-700 text-emerald-300">
                Processed
              </span>
            </div>
            <p className="text-[11px] text-stone-400 mt-0.5">
              Case: {activeCase?.case_name || 'Ramanagara 84/1'} · Uploaded May 14, 2026 · SHA-256: e8b9...f21a
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-stone-800 rounded-xl text-xs text-stone-300 border border-stone-700">
            <Cpu className="w-3.5 h-3.5 text-emerald-400" />
            <span>AI Model: </span>
            <span className="font-semibold text-white">BhoomiPercept v3.0</span>
          </div>

          <button
            onClick={() => downloadReadinessPdf()}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-stone-800 hover:bg-stone-700 rounded-xl text-xs text-stone-200 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* Main Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Pane: Original Document View with Bounding Boxes (Image 3 & Image 5) */}
        <div className="lg:col-span-6 bg-stone-900 rounded-2xl border border-stone-800 p-4 shadow-sm flex flex-col">
          {/* Document Controls */}
          <div className="flex items-center justify-between pb-3 border-b border-stone-800 text-xs text-stone-400 mb-3">
            <div className="flex items-center gap-2">
              <span>Page 1 of 1</span>
              <span className="text-stone-600">|</span>
              <span>{zoom}%</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setZoom((z) => Math.min(z + 15, 160))}
                className="p-1.5 hover:bg-stone-800 rounded text-stone-300"
                title="Zoom In"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                onClick={() => setZoom((z) => Math.max(z - 15, 75))}
                className="p-1.5 hover:bg-stone-800 rounded text-stone-300"
                title="Zoom Out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Interactive Document Sheet Canvas */}
          <div className="relative w-full aspect-[3/4] bg-stone-950 rounded-xl border border-stone-800 overflow-hidden flex items-center justify-center p-4">
            <div
              className="relative w-full h-full bg-[#fdfdfc] text-stone-900 rounded shadow-2xl p-6 text-[10px] select-none transition-transform duration-200"
              style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'top center' }}
            >
              {/* Document Header */}
              <div className="text-center font-bold border-b border-stone-300 pb-2 mb-3">
                <p className="text-xs uppercase tracking-wider text-emerald-950">ಕರ್ನಾಟಕ ಸರ್ಕಾರ - ಕಂದಾಯ ಇಲಾಖೆ</p>
                <p className="text-[11px] font-semibold text-stone-700">
                  RECORD OF RIGHTS, TENANCY AND CROPS (RTC) - FORM NO. 16
                </p>
              </div>

              {/* Bounding Box Highlights rendered over document */}
              {extractedFields.map((field) => {
                const isSelected = selectedFieldId === field.id;
                return (
                  <div
                    key={field.id}
                    onClick={() => setSelectedFieldId(field.id)}
                    className={`absolute cursor-pointer rounded transition-all duration-150 ${
                      isSelected
                        ? 'border-2 border-emerald-500 bg-emerald-500/25 ring-2 ring-emerald-400/50'
                        : 'border border-sky-500/60 bg-sky-500/10 hover:bg-sky-500/20'
                    }`}
                    style={{
                      left: `${field.bbox.x}px`,
                      top: `${field.bbox.y}px`,
                      width: `${field.bbox.w}px`,
                      height: `${field.bbox.h}px`,
                    }}
                  >
                    <span
                      className={`absolute -top-3.5 left-0 px-1 py-0.2 rounded text-[7px] font-bold text-white uppercase ${
                        isSelected ? 'bg-emerald-600' : 'bg-sky-700'
                      }`}
                    >
                      {field.label} ({field.confidence}%)
                    </span>
                  </div>
                );
              })}

              {/* Underlying Sample Record text */}
              <div className="space-y-4 text-stone-800 mt-2">
                <div className="flex justify-between border-b border-stone-200 pb-1">
                  <span>Village: Ramanagara Rural</span>
                  <span>Hobli: Kasaba</span>
                  <span>Taluk: Ramanagara</span>
                </div>
                <div className="space-y-2">
                  <p>
                    <strong className="text-stone-900">Survey No:</strong> 84 / Hissa: 1
                  </p>
                  <p>
                    <strong className="text-stone-900">Total Extent:</strong> 4 Acres 12 Guntas
                  </p>
                  <p>
                    <strong className="text-stone-900">Recorded Khatedar:</strong> Basavaraju S/o Late Nanjegowda
                  </p>
                  <p>
                    <strong className="text-stone-900">Mutation Order:</strong> MR-2018-091 dated 14/06/2018
                  </p>
                  <p className="text-amber-800 font-medium">
                    <strong className="text-stone-900">Column 11 (Liabilities):</strong> Mortgage MRT-2020-002 Canara
                    Bank (Active Charge)
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Color Bounding Box Legend (Image 3) */}
          <div className="flex items-center gap-2 mt-3 pt-3 border-t border-stone-800 text-[10px] text-stone-400">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded bg-red-500" /> Header
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded bg-sky-400" /> Extent
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded bg-lime-400" /> Owner Text
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded bg-amber-400" /> Mortgage Charge
            </span>
          </div>
        </div>

        {/* Right Pane: Extracted Data, Anomaly Detection & Timeline (Image 5) */}
        <div className="lg:col-span-6 space-y-5">
          {/* Extracted Fields Table with Confidence Pills */}
          <div className="bg-stone-900 rounded-2xl border border-stone-800 p-5 shadow-sm text-stone-100">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm text-white">Extracted Data</h3>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950 border border-emerald-800 text-emerald-400 font-semibold">
                  7 fields
                </span>
              </div>
              <span className="text-xs text-stone-400">Confidence Sort</span>
            </div>

            <div className="space-y-2">
              {extractedFields.map((field) => {
                const isSelected = selectedFieldId === field.id;
                return (
                  <div
                    key={field.id}
                    onClick={() => setSelectedFieldId(field.id)}
                    className={`flex items-center justify-between p-3 rounded-xl cursor-pointer transition border ${
                      isSelected
                        ? 'bg-emerald-950/40 border-emerald-600/60'
                        : 'bg-stone-800/60 border-stone-800 hover:bg-stone-800'
                    }`}
                  >
                    <div>
                      <span className="text-xs text-stone-400 block">{field.label}</span>
                      <span className="text-xs font-semibold text-stone-100">{field.value}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-stone-900 text-emerald-400 border border-emerald-900/60">
                        {field.confidence}%
                      </span>
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Anomaly Detection Card (Image 5) */}
          <div className="bg-stone-900 rounded-2xl border border-amber-900/40 p-5 shadow-sm bg-gradient-to-r from-amber-950/20 to-transparent">
            <div className="flex items-start justify-between">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-amber-950/80 border border-amber-800 text-amber-400 mt-0.5">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                      Anomaly Detection
                    </span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-950 border border-amber-800 text-amber-300 font-bold">
                      1 Flag
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-stone-200 mt-1">
                    Charge MRT-2020-002: Outstanding encumbrance of ₹4,50,000 recorded in Column 11 without valid discharge deed.
                  </p>
                  <p className="text-[11px] text-stone-400 mt-1">
                    Rule R8: Mortgage Charge Cleared check raised an unresolved blocking issue for institutional lending.
                  </p>
                </div>
              </div>
              <button className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-stone-950 font-bold text-xs transition">
                Review Issue
              </button>
            </div>
          </div>

          {/* Validation Checks Donut & Timeline Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Validation Checks Donut */}
            <div className="bg-stone-900 rounded-2xl border border-stone-800 p-4 text-stone-100 flex flex-col justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-2">Validation Checks</h4>
              <div className="flex items-center justify-center py-2">
                <div className="relative w-24 h-24 flex items-center justify-center">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                    <circle cx="50" cy="50" r="38" stroke="#292524" strokeWidth="10" fill="transparent" />
                    <circle
                      cx="50"
                      cy="50"
                      r="38"
                      stroke="#10b981"
                      strokeWidth="10"
                      strokeDasharray="238.7"
                      strokeDashoffset="26.5"
                      strokeLinecap="round"
                      fill="transparent"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-base font-bold text-white">8/9</span>
                    <span className="text-[8px] text-emerald-400 uppercase font-semibold">Passed</span>
                  </div>
                </div>
              </div>
              <div className="flex justify-between text-[11px] pt-2 border-t border-stone-800">
                <span className="text-emerald-400 font-semibold">8 Passed</span>
                <span className="text-amber-400 font-semibold">1 Warning</span>
              </div>
            </div>

            {/* Activity Timeline */}
            <div className="bg-stone-900 rounded-2xl border border-stone-800 p-4 text-stone-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-3">Activity Timeline</h4>
              <div className="space-y-2 text-[11px]">
                <div className="flex items-center gap-2 text-stone-300">
                  <div className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>Document Uploaded</span>
                  <span className="text-stone-500 ml-auto">09:14 AM</span>
                </div>
                <div className="flex items-center gap-2 text-stone-300">
                  <div className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>Data Extracted (BhoomiPercept)</span>
                  <span className="text-stone-500 ml-auto">09:14 AM</span>
                </div>
                <div className="flex items-center gap-2 text-stone-300">
                  <div className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>Validation Checks (16 Rules)</span>
                  <span className="text-stone-500 ml-auto">09:15 AM</span>
                </div>
                <div className="flex items-center gap-2 text-stone-300">
                  <div className="w-2 h-2 rounded-full bg-amber-400" />
                  <span>Anomaly Detected (R8 Mortgage)</span>
                  <span className="text-stone-500 ml-auto">09:15 AM</span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Reviewer Action Bar */}
          <div className="bg-stone-900 rounded-2xl border border-stone-800 p-4 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full border-2 border-emerald-500 flex items-center justify-center font-extrabold text-xs text-emerald-400">
                98%
              </div>
              <div>
                <span className="text-xs font-bold text-white block">AI Confidence Score</span>
                <span className="text-[10px] text-emerald-400">High Confidence Extraction</span>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto">
              <input
                type="text"
                placeholder="Add reviewer notes..."
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                className="bg-stone-800 border border-stone-700 rounded-xl px-3 py-2 text-xs text-stone-200 placeholder-stone-500 focus:outline-none focus:border-emerald-500 w-full md:w-48"
              />
              <button
                onClick={handleApprove}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs shadow-md transition whitespace-nowrap"
              >
                {isApproved ? 'Approved & Locked' : 'Approve & Export'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
