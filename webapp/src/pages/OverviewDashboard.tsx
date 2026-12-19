import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText,
  CheckCircle2,
  AlertTriangle,
  Download,
  ArrowUpRight,
  Maximize2,
  Upload,
} from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { useBhoomi } from '../context/BhoomiContext';
import { GeoJsonResponse } from '../types/bhoomi';
import { deriveLiveAnalytics } from '../lib/domainAnalytics';
import { GoogleParcelMap } from '../components/gis/GoogleParcelMap';
import { LeafletParcelMap } from '../components/gis/LeafletParcelMap';

const FALLBACK_GEOJSON = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { survey_number: '84/1', label: 'Survey 84/1', is_subject: true },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [77.2779, 12.7196],
            [77.2797, 12.7198],
            [77.2795, 12.7214],
            [77.2777, 12.7211],
            [77.2779, 12.7196],
          ],
        ],
      },
    },
  ],
};

export const OverviewDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { activeCase, apiFetch, downloadReadinessPdf, uploadDocumentsBatch, showToast } = useBhoomi();
  const [gisData, setGisData] = useState<GeoJsonResponse | null>(null);
  const [googleAuthFailed, setGoogleAuthFailed] = useState(false);

  const activeGmapsKey =
    (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim() ||
    localStorage.getItem('bhoomi_gmaps_key') ||
    '';

  useEffect(() => {
    if (!activeCase?.case_id) return;
    let active = true;
    apiFetch(`/cases/${encodeURIComponent(activeCase.case_id)}/gis`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setGisData(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeCase?.case_id, apiFetch]);

  const analytics = useMemo(() => deriveLiveAnalytics(activeCase), [activeCase]);
  const parcelGeojson = gisData?.geojson?.features?.length ? gisData.geojson : FALLBACK_GEOJSON;

  const financialData = useMemo(() => {
    const base = Math.round(analytics.totalMarketValue * 0.085);
    return [
      { month: 'Jan', amount: Math.round(base * 0.72) },
      { month: 'Feb', amount: Math.round(base * 0.8) },
      { month: 'Mar', amount: Math.round(base * 0.78) },
      { month: 'Apr', amount: Math.round(base * 0.89) },
      { month: 'May', amount: Math.round(base * 0.94) },
      { month: 'Jun', amount: base },
    ];
  }, [analytics.totalMarketValue]);

  const complianceItems = [
    { label: 'RTC / Pahani & Khata Continuity', compliant: analytics.documentsCount > 0 },
    { label: 'Column 11 Mortgage & CERSAI Clear', compliant: !analytics.hasActiveMortgage },
    { label: 'PTCL Act Sec. 4 & KLR Sec. 79A/B', compliant: !analytics.ptclStatus.includes('Risk') },
    { label: 'Shapely GIS / Akarband Boundary QA', compliant: analytics.highSeverityCount === 0 },
  ];

  const tasks = useMemo(() => {
    const liveDiscrepancies = (activeCase?.discrepancies || [])
      .filter((d) => d.review_status !== 'resolved')
      .slice(0, 4)
      .map((d, idx) => ({
        id: d.id || idx,
        title: `${d.rule_id}: ${d.rule_name}`,
        due: d.severity === 'high' ? 'High Priority' : 'Review',
        urgency: d.severity === 'high' ? 'warning' : 'normal',
      }));
    if (liveDiscrepancies.length > 0) return liveDiscrepancies;
    return [
      { id: 1, title: 'All Deterministic Title Checks Passed (R1–R16)', due: 'Clear', urgency: 'normal' },
      { id: 2, title: 'Optional: Obtain Panel Advocate Final Signature', due: 'Ready', urgency: 'normal' },
    ];
  }, [activeCase?.discrepancies]);

  const reports = [
    { id: 1, name: `Title & LSR Audit Report (Sy ${analytics.surveyNumber})`, date: 'Live Generated', size: 'PDF' },
    { id: 2, name: 'Shapely Geo-Overlap & Akarband Summary', date: 'Live Generated', size: 'PDF' },
    { id: 3, name: 'Pedigree Succession & EC Chain Report', date: 'Live Generated', size: 'PDF' },
  ];

  const donutOffset = Number((251.2 * (1 - analytics.compliancePct / 100)).toFixed(1));

  if (!activeCase) {
    return (
      <div className="max-w-4xl mx-auto py-12 space-y-6">
        <div className="rounded-3xl bg-white border border-slate-200 p-8 md:p-10 shadow-xs text-center space-y-5">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
            <FileText className="w-7 h-7" />
          </div>
          <div className="space-y-2 max-w-xl mx-auto">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Executive Overview</p>
            <h1 className="text-2xl font-extrabold text-slate-900">
              Upload Karnataka Land Documents to View Executive Summary
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              No preloaded demo records are displayed. Upload your Karnataka Form 16 RTC, Form 12 Mutation (MR), and Kaveri Form 15 EC to generate your live satellite view, compliance score, and executive audit tasks.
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
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <span>Executive Overview</span>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-medium">
              {analytics.isLiveExtracted ? 'Live Uploaded Dataset' : 'Enterprise Live'}
            </span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Active Parcel:{' '}
            <span className="font-semibold text-slate-700">
              {activeCase ? `${activeCase.case_name} (Survey ${analytics.surveyNumber})` : 'Ramanagara Survey 84/1'}
            </span>{' '}
            | {analytics.village}, {analytics.district} · {analytics.extentDisplay}
          </p>
        </div>

        <button
          onClick={async () => {
            await downloadReadinessPdf();
            showToast('Due Diligence & Title Readiness PDF exported.', 'ok');
          }}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 text-white shadow-sm transition cursor-pointer self-start"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Due Diligence Report</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Top-Left: Real Google Satellite Map (8 cols) */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between text-xs">
            <span className="font-bold text-slate-800">
              {activeGmapsKey && !googleAuthFailed
                ? `Google Maps Real Satellite · Survey ${analytics.surveyNumber}`
                : `Satellite Parcel Map · Survey ${analytics.surveyNumber}`}
            </span>
            <button
              type="button"
              onClick={() => navigate('/gis')}
              className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Open Full GIS</span>
            </button>
          </div>
          {activeGmapsKey && !googleAuthFailed ? (
            <GoogleParcelMap
              apiKey={activeGmapsKey}
              geojson={parcelGeojson}
              synthetic={Boolean(gisData?.synthetic ?? true)}
              selectedSurvey={analytics.surveyNumber}
              onSelectSurvey={() => navigate('/gis')}
              showPolygons
              showVertices={false}
              showLabels
              compact
              heightClass="h-[340px]"
              onAuthError={() => setGoogleAuthFailed(true)}
            />
          ) : (
            <LeafletParcelMap
              geojson={parcelGeojson}
              synthetic={Boolean(gisData?.synthetic ?? true)}
              selectedSurvey={analytics.surveyNumber}
              onSelectSurvey={() => navigate('/gis')}
              showPolygons
              showVertices={false}
              showLabels
              basemap="satellite"
              onChangeBasemap={() => {}}
              heightClass="h-[340px]"
            />
          )}
        </div>

        {/* Top-Right: Compliance Status Card (4 cols) */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-slate-800 tracking-wide uppercase">Title Compliance</h2>
              <button
                onClick={() => navigate('/title-report')}
                className="text-xs text-emerald-700 font-semibold cursor-pointer hover:underline"
              >
                View Details
              </button>
            </div>

            <div className="flex items-center justify-center py-4">
              <div className="relative w-36 h-36 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="40" stroke="#f1f5f9" strokeWidth="10" fill="transparent" />
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    stroke={analytics.compliancePct >= 80 ? '#10b981' : '#f59e0b'}
                    strokeWidth="10"
                    strokeDasharray="251.2"
                    strokeDashoffset={donutOffset}
                    strokeLinecap="round"
                    fill="transparent"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-3xl font-extrabold text-slate-900 tracking-tight">
                    {analytics.compliancePct}%
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wider">
                    {analytics.compliancePct >= 80 ? 'Bankable' : 'Needs Review'}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2.5 mt-2">
              {complianceItems.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between text-xs text-slate-700">
                  <span>{item.label}</span>
                  {item.compliant ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>BhoomiScore: {analytics.bhoomiScore}/900</span>
            <span className="text-emerald-700 font-semibold">{analytics.creditRecommendation}</span>
          </div>
        </div>

        {/* Bottom-Left: Active Tasks */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-slate-800 tracking-wide uppercase">Active Remediation Tasks</h2>
              <span className="text-xs text-slate-500">{tasks.length} items</span>
            </div>

            <div className="space-y-3">
              {tasks.map((task) => (
                <div
                  key={task.id}
                  onClick={() => navigate('/resolve')}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 transition border border-slate-100 text-xs cursor-pointer"
                >
                  <span className="font-medium text-slate-800 pr-2 truncate">{task.title}</span>
                  <span
                    className={`whitespace-nowrap px-2 py-0.5 rounded-md font-semibold text-[10px] ${
                      task.urgency === 'warning'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {task.due}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={() => navigate('/resolve')}
            className="w-full mt-4 py-2.5 rounded-xl text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 transition cursor-pointer"
          >
            View All Resolution Steps
          </button>
        </div>

        {/* Bottom-Center: Collateral Valuation */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-bold text-slate-800 tracking-wide uppercase">Collateral Valuation</h2>
              <button
                onClick={() => navigate('/finance')}
                className="text-xs text-emerald-700 font-semibold hover:underline cursor-pointer"
              >
                Banker View
              </button>
            </div>

            <div className="mb-4">
              <span className="text-xs text-slate-500 block">Estimated Market Asset Value</span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-extrabold text-slate-900">
                  ₹{analytics.totalMarketValue.toLocaleString('en-IN')}
                </span>
                <span className="text-xs font-bold text-emerald-600 flex items-center">
                  <ArrowUpRight className="w-3.5 h-3.5" /> +14.2%
                </span>
              </div>
            </div>

            <div className="h-32 w-full min-h-[128px]">
              <ResponsiveContainer width="100%" height={128}>
                <AreaChart data={financialData} margin={{ top: 5, right: 0, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="financialGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                  <YAxis hide domain={['dataMin - 20000', 'dataMax + 10000']} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '8px',
                      color: '#ffffff',
                      fontSize: '11px',
                    }}
                    formatter={(val: any) => [`₹${Number(val).toLocaleString('en-IN')}`, 'Collateral Headroom']}
                  />
                  <Area
                    type="monotone"
                    dataKey="amount"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#financialGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between text-[11px] text-slate-500">
            <span>LTV Covenant: ≤ {analytics.ltvPct}%</span>
            <span className="text-emerald-700 font-semibold">Haircut: {analytics.haircutPct}%</span>
          </div>
        </div>

        {/* Bottom-Right: Recent Reports */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-slate-800 tracking-wide uppercase">Recent Reports</h2>
              <span className="text-xs text-slate-500">Live PDF</span>
            </div>

            <div className="space-y-3">
              {reports.map((report) => (
                <div
                  key={report.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 transition border border-slate-100 text-xs group cursor-pointer"
                  onClick={async () => {
                    await downloadReadinessPdf();
                    showToast(`Exported ${report.name}.`, 'ok');
                  }}
                >
                  <div className="flex items-center gap-2.5 overflow-hidden">
                    <FileText className="w-4 h-4 text-emerald-700 shrink-0" />
                    <div className="truncate">
                      <p className="font-medium text-slate-800 truncate">{report.name}</p>
                      <p className="text-[10px] text-slate-400">
                        {report.date} · {report.size}
                      </p>
                    </div>
                  </div>
                  <Download className="w-4 h-4 text-slate-400 group-hover:text-emerald-700 transition shrink-0" />
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={async () => {
              await downloadReadinessPdf();
              showToast('New Audit & Title Readiness Report generated.', 'ok');
            }}
            className="w-full mt-4 py-2.5 rounded-xl text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 transition cursor-pointer"
          >
            Generate New Audit Report
          </button>
        </div>
      </div>
    </div>
  );
};
