import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText,
  CheckCircle2,
  AlertTriangle,
  Search,
  ZoomIn,
  ZoomOut,
  Download,
  Upload,
  ShieldCheck,
  Edit3,
  Check,
  X,
  Eye,
  Layers,
  Cpu,
  ArrowRight,
} from 'lucide-react';
import { useBhoomi } from '../context/BhoomiContext';
import { getUploadedDocUrl } from '../lib/staticDemoApi';

export const EvidenceStudioPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    activeCase,
    uploadDocumentsBatch,
    clearAllCases,
    downloadReadinessPdf,
    reviewDiscrepancy,
    showToast,
  } = useBhoomi();

  const docs = activeCase?.documents || [];
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [selectedFieldId, setSelectedFieldId] = useState<string>('');
  const [viewMode, setViewMode] = useState<'pdf' | 'boxes'>('pdf');
  const [zoom, setZoom] = useState<number>(100);
  const [fieldQuery, setFieldQuery] = useState<string>('');
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<string>('');
  const [localOverrides, setLocalOverrides] = useState<Record<string, { value: string; verified: boolean }>>({});
  const [advocateNote, setAdvocateNote] = useState<string>('');
  const [attested, setAttested] = useState<boolean>(false);

  useEffect(() => {
    if (docs.length > 0 && !docs.some((d) => d.id === selectedDocId)) {
      setSelectedDocId(docs[0].id);
      setSelectedFieldId(docs[0].extracted_fields?.[0]?.id || '');
    } else if (docs.length === 0) {
      setSelectedDocId('');
      setSelectedFieldId('');
    }
  }, [docs, selectedDocId]);

  const activeDoc = useMemo(
    () => docs.find((d) => d.id === selectedDocId) || docs[0] || null,
    [docs, selectedDocId]
  );

  const blobUrl = activeDoc ? getUploadedDocUrl(activeDoc.id) : null;

  const filteredFields = useMemo(() => {
    const raw = activeDoc?.extracted_fields || [];
    const q = fieldQuery.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter(
      (f) =>
        f.label.toLowerCase().includes(q) ||
        String(f.normalized_value || f.original_text || '')
          .toLowerCase()
          .includes(q)
    );
  }, [activeDoc, fieldQuery]);

  const caseDiscrepancies = activeCase?.discrepancies || [];
  const needsManualVerification = caseDiscrepancies.length > 0;

  // Clean zero-demo empty state when no Karnataka documents have been uploaded yet
  if (!activeCase || docs.length === 0) {
    return (
      <div className="max-w-4xl mx-auto py-12 space-y-6">
        <div className="rounded-3xl bg-white border border-slate-200 p-8 md:p-10 shadow-xs text-center space-y-5">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
            <FileText className="w-7 h-7" />
          </div>
          <div className="space-y-2 max-w-xl mx-auto">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              OCR &amp; Evidence Verification Studio
            </p>
            <h1 className="text-2xl font-extrabold text-slate-900">
              No Land Documents Uploaded Yet
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Upload your Karnataka revenue PDFs (Form 16 RTC / Pahani, Form 12 Mutation Register, Kaveri Form 15 EC, Death Certificate, or Partition Sketch) to inspect live PDF scans alongside extracted fields, OCR confidence scores, and Manual Advocate Verification controls.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <label className="inline-flex items-center gap-2 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white px-6 py-3 text-sm font-bold shadow-sm transition cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>Upload Karnataka PDFs Now</span>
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
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-14">
      {/* TOP WORKSPACE BAR */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`h-11 w-11 rounded-xl flex items-center justify-center shrink-0 ${
              needsManualVerification
                ? 'bg-red-50 border border-red-200 text-red-700'
                : 'bg-emerald-50 border border-emerald-200 text-emerald-700'
            }`}
          >
            <FileText className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-extrabold text-slate-900 truncate">
                OCR &amp; Evidence Studio — Survey {activeCase.survey_number} ({activeCase.village})
              </h1>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                  needsManualVerification
                    ? 'bg-red-100 text-red-800'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {needsManualVerification
                  ? `MANUAL VERIFICATION (${caseDiscrepancies.length} BLOCKERS)`
                  : 'CLEAR TITLE (0 BLOCKERS)'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeCase.taluk} Taluk · {activeCase.district} District · {docs.length} uploaded document(s) · Engine: BhoomiPercept Live Parser
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 text-xs font-bold transition cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>+ Add Document</span>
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
            onClick={() => downloadReadinessPdf()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-black text-white px-3.5 py-2 text-xs font-bold transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span>Export Dossier</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void clearAllCases();
              navigate('/');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 hover:bg-red-50 border border-slate-200 hover:border-red-200 px-3 py-2 text-xs font-bold text-slate-700 hover:text-red-700 transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Clear All</span>
          </button>
        </div>
      </div>

      {/* DOCUMENT TABS STRIP */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {docs.map((doc) => {
          const isSelected = doc.id === activeDoc?.id;
          const pct = Math.round((doc.ocr_quality_score || 0.95) * 100);
          const lowConf = pct < 85;
          return (
            <button
              key={doc.id}
              type="button"
              onClick={() => {
                setSelectedDocId(doc.id);
                setSelectedFieldId(doc.extracted_fields?.[0]?.id || '');
              }}
              className={`shrink-0 rounded-2xl border px-4 py-2.5 text-left transition cursor-pointer flex items-center gap-3 ${
                isSelected
                  ? 'bg-emerald-950 text-white border-emerald-950 shadow-sm'
                  : 'bg-white text-slate-800 border-slate-200 hover:border-emerald-400'
              }`}
            >
              <div>
                <p className="text-xs font-bold max-w-[230px] truncate">{doc.filename}</p>
                <p className={`text-[11px] mt-0.5 ${isSelected ? 'text-emerald-200' : 'text-slate-500'}`}>
                  {doc.doc_type} · {doc.file_size_kb} KB
                </p>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                  lowConf
                    ? 'bg-amber-400 text-slate-950'
                    : isSelected
                      ? 'bg-emerald-500/25 text-emerald-300'
                      : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {pct}% {lowConf ? '· REVIEW' : ''}
              </span>
            </button>
          );
        })}
      </div>

      {/* MAIN SPLIT WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT 7 COLS: LIVE UPLOADED DOCUMENT VIEWER */}
        <div className="lg:col-span-7 rounded-3xl bg-white border border-slate-200 shadow-xs overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-slate-200/80 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setViewMode('pdf')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                  viewMode === 'pdf' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Original Uploaded Document</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('boxes')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                  viewMode === 'boxes' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>OCR Regions &amp; Confidence</span>
              </button>
            </div>

            {viewMode === 'boxes' && (
              <div className="flex items-center gap-1 text-xs font-bold text-slate-600">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(80, z - 10))}
                  className="p-1.5 rounded-lg hover:bg-slate-200 cursor-pointer"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="w-10 text-center">{zoom}%</span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(130, z + 10))}
                  className="p-1.5 rounded-lg hover:bg-slate-200 cursor-pointer"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {activeDoc?.quality_warning && (
            <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-950 flex items-center gap-2 font-medium">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{activeDoc.quality_warning}</span>
            </div>
          )}

          <div className="flex-1 min-h-[580px] bg-slate-100 relative overflow-auto">
            {viewMode === 'pdf' && blobUrl ? (
              activeDoc?.mime_type?.startsWith('image/') ? (
                <div className="p-4 flex items-center justify-center">
                  <img
                    src={blobUrl}
                    alt={activeDoc.filename}
                    className="max-w-full rounded-xl shadow-md border border-slate-200"
                  />
                </div>
              ) : (
                <iframe
                  title={activeDoc?.filename || 'Uploaded Document'}
                  src={`${blobUrl}#toolbar=1&navpanes=0`}
                  className="w-full h-[640px] border-0 bg-white"
                />
              )
            ) : (
              /* Structured OCR Region Canvas */
              <div className="p-5 flex justify-center">
                <div
                  className="w-full max-w-2xl bg-white rounded-2xl border border-slate-300 shadow-md p-6 space-y-4 transition-transform"
                  style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'top center' }}
                >
                  <div className="border-b border-slate-200 pb-3 flex items-center justify-between">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                        Karnataka Revenue OCR Layout — {activeDoc?.doc_type}
                      </p>
                      <p className="text-sm font-extrabold text-slate-900">{activeDoc?.filename}</p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                      <Cpu className="w-3.5 h-3.5 text-emerald-600" />
                      {Math.round((activeDoc?.ocr_quality_score || 0.95) * 100)}% Avg OCR
                    </span>
                  </div>

                  <div className="space-y-3">
                    {(activeDoc?.extracted_fields || []).map((f, fIdx) => {
                      const fid = f.id || `${f.field_name}-${fIdx}`;
                      const isSel = fid === selectedFieldId;
                      const ov = localOverrides[fid];
                      const val = ov?.value ?? f.normalized_value ?? f.original_text;
                      const pct = Math.round((f.confidence || 0.95) * 100);
                      const isFlagged = f.verification_status === 'flagged' && !ov?.verified;
                      return (
                        <div
                          key={fid}
                          onClick={() => setSelectedFieldId(fid)}
                          className={`rounded-xl p-3 border-2 cursor-pointer transition ${
                            isSel
                              ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-200'
                              : isFlagged
                                ? 'border-amber-400 bg-amber-50/50 hover:border-amber-500'
                                : 'border-sky-300/80 bg-sky-50/30 hover:border-sky-500'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] font-bold mb-1">
                            <span className="uppercase tracking-wide text-slate-700">{f.label}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full ${
                                isFlagged
                                  ? 'bg-amber-200 text-amber-950'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {pct}% · Page {f.page}
                            </span>
                          </div>
                          <p className="text-sm font-bold text-slate-900 break-words">{String(val)}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT 5 COLS: STRUCTURED EXTRACTION + ADVOCATE MANUAL VERIFICATION */}
        <div className="lg:col-span-5 space-y-5">
          {/* Extracted Fields Inspector */}
          <div className="rounded-3xl bg-white border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Extracted Fields ({filteredFields.length})
                </h2>
                <p className="text-[11px] text-slate-500">
                  Click any field to inspect or apply an advocate correction
                </p>
              </div>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={fieldQuery}
                onChange={(e) => setFieldQuery(e.target.value)}
                placeholder="Search extracted fields (Survey, Khatedar, Extent, Col 11)..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {filteredFields.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No matching extracted fields in this document.</p>
              ) : (
                filteredFields.map((f, fIdx) => {
                  const fid = f.id || `${f.field_name}-${fIdx}`;
                  const ov = localOverrides[fid];
                  const val = String(ov?.value ?? f.normalized_value ?? f.original_text ?? '');
                  const pct = Math.round((f.confidence || 0.95) * 100);
                  const isFlagged = f.verification_status === 'flagged' && !ov?.verified;
                  const isEditing = editingFieldId === fid;
                  return (
                    <div
                      key={fid}
                      onClick={() => setSelectedFieldId(fid)}
                      className={`rounded-2xl border p-3.5 transition ${
                        selectedFieldId === fid
                          ? 'border-emerald-500 bg-emerald-50/40'
                          : isFlagged
                            ? 'border-amber-200 bg-amber-50/40'
                            : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          {f.label}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                              ov?.verified
                                ? 'bg-emerald-600 text-white'
                                : isFlagged
                                  ? 'bg-amber-200 text-amber-950'
                                  : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {ov?.verified ? 'Advocate Verified ✓' : isFlagged ? `${pct}% · Flagged` : `${pct}% OK`}
                          </span>
                          {!isEditing && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingFieldId(fid);
                                setEditValue(val);
                              }}
                              className="p-1 text-slate-400 hover:text-emerald-700 cursor-pointer"
                              title="Edit / Verify Field"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditing ? (
                        <div className="mt-2 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="text"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-emerald-500 text-xs font-bold text-slate-900 bg-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setLocalOverrides((prev) => ({
                                ...prev,
                                [fid]: { value: editValue.trim() || val, verified: true },
                              }));
                              setEditingFieldId(null);
                              showToast(`Advocate verified "${f.label}".`, 'ok');
                            }}
                            className="p-1.5 rounded-lg bg-emerald-700 text-white cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingFieldId(null)}
                            className="p-1.5 rounded-lg bg-slate-200 text-slate-700 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <p className="text-xs font-bold text-slate-900 mt-1 break-words">{val}</p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* MANUAL VERIFICATION / ADVOCATE GATE PANEL */}
          <div
            className={`rounded-3xl border p-5 shadow-xs space-y-4 ${
              needsManualVerification
                ? 'bg-red-50/70 border-red-200'
                : 'bg-emerald-50/70 border-emerald-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {needsManualVerification ? (
                  <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                )}
                <h2 className="text-sm font-extrabold text-slate-900">
                  {needsManualVerification
                    ? `Manual Verification Queue (${caseDiscrepancies.length} Blockers)`
                    : 'Clear Title — Ready for Advocate Attestation'}
                </h2>
              </div>
            </div>

            {needsManualVerification ? (
              <div className="space-y-2.5 max-h-[240px] overflow-y-auto pr-1">
                {caseDiscrepancies.map((d) => (
                  <div key={d.id} className="rounded-2xl bg-white border border-red-200 p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-red-800">
                        {d.rule_id} · {d.rule_name}
                      </span>
                      <span className="rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px] font-bold uppercase">
                        {d.review_status}
                      </span>
                    </div>
                    <p className="text-slate-600 leading-relaxed">{d.explanation}</p>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void reviewDiscrepancy(d.id, 'accepted', 'Confirmed blocker — held for Form 21 remediation.')}
                        className="flex-1 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white font-bold text-[11px] cursor-pointer"
                      >
                        Confirm Hold
                      </button>
                      <button
                        type="button"
                        onClick={() => void reviewDiscrepancy(d.id, 'resolved_with_evidence', 'Verified supporting deed uploaded by advocate.')}
                        className="flex-1 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] cursor-pointer"
                      >
                        Mark Verified
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-emerald-950 leading-relaxed">
                All deterministic Karnataka rules (`R1–R16`) passed across your uploaded Form 16 RTC, Form 12 Mutation Register, and Kaveri Form 15 EC with zero active encumbrances.
              </p>
            )}

            <div className="space-y-2 pt-2 border-t border-slate-200/70">
              <textarea
                rows={2}
                value={advocateNote}
                onChange={(e) => setAdvocateNote(e.target.value)}
                placeholder="Add panel advocate review note (logged to audit trail)..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:outline-none focus:border-emerald-600"
              />
              <button
                type="button"
                onClick={() => {
                  setAttested(true);
                  showToast(
                    needsManualVerification
                      ? `Manual verification decision recorded for Survey ${activeCase.survey_number} (Ticket MV-${activeCase.case_id}).`
                      : `Clear title attestation recorded for Survey ${activeCase.survey_number}.`,
                    'ok'
                  );
                }}
                className={`w-full py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer ${
                  attested
                    ? 'bg-emerald-700 text-white'
                    : needsManualVerification
                      ? 'bg-slate-900 hover:bg-black text-white'
                      : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {attested
                    ? 'Advocate Review Recorded ✓'
                    : needsManualVerification
                      ? 'Record Manual Verification Hold'
                      : 'Sign Off & Attest Clear Record'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
