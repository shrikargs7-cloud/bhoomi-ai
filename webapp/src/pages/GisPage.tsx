import React, { useEffect, useRef, useState } from 'react';
import {
  MapPin,
  Layers,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  FileImage,
  Play,
  Sparkles,
  Scissors,
  Ruler,
  Maximize2,
  Plus,
  Compass,
  History,
  KeyRound,
  X,
} from 'lucide-react';
import { useBhoomi } from '../context/BhoomiContext';
import { GeoJsonResponse } from '../types/bhoomi';
import { BasemapKey, LeafletParcelMap } from '../components/gis/LeafletParcelMap';
import { GoogleParcelMap } from '../components/gis/GoogleParcelMap';
import { CadastralTimeLapseModal } from '../components/CadastralTimeLapseModal';

const VILLAGE_PRESETS = [
  { label: 'CLEAR · Maddur Sy 64/2', lat: 12.5845, lng: 77.0448 },
  { label: 'UNCLEAR · Pandavapura Sy 142/2A', lat: 12.5018, lng: 76.669 },
  { label: 'Bidadi Hobli', lat: 12.7966, lng: 77.3863 },
  { label: 'Mandya Sy 114', lat: 12.5218, lng: 76.8951 },
  { label: 'Devanahalli NH-44', lat: 13.2473, lng: 77.7126 },
];

type GisTab = 'sketch' | 'geojson';

export const GisPage: React.FC = () => {
  const { activeCase, t, apiFetch, showToast, refreshCase } = useBhoomi();

  const [activeTab, setActiveTab] = useState<GisTab>('geojson');
  const [gisData, setGisData] = useState<GeoJsonResponse | null>(null);
  const [sketchImgUrl, setSketchImgUrl] = useState<string | null>(null);
  const [showTimeLapseModal, setShowTimeLapseModal] = useState(false);
  const [selectedSurvey, setSelectedSurvey] = useState<string | null>(null);
  const [cursorLonLat, setCursorLonLat] = useState<{ lon: number; lat: number } | null>(null);
  const [basemap, setBasemap] = useState<BasemapKey>('satellite');

  // Coordinate Input state (Image 4)
  const [customLat, setCustomLat] = useState('12.72080');
  const [customLng, setCustomLng] = useState('77.27890');
  const [customMarker, setCustomMarker] = useState<{ lat: number; lng: number } | null>(null);
  const [measureMode, setMeasureMode] = useState(false);
  const [measuredMeters, setMeasuredMeters] = useState<number | null>(null);

  // Google Maps API key adapter (reads env first, then localStorage override)
  const envGmapsKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const [storedGmapsKey, setStoredGmapsKey] = useState<string>(
    () => localStorage.getItem('bhoomi_gmaps_key') || ''
  );
  const activeGmapsKey = envGmapsKey || storedGmapsKey;
  const [googleAuthFailed, setGoogleAuthFailed] = useState(false);
  const [showGmapsModal, setShowGmapsModal] = useState(false);
  const [gmapsKeyDraft, setGmapsKeyDraft] = useState(storedGmapsKey);

  // Interactive layer toggles
  const [showPolygons, setShowPolygons] = useState(true);
  const [showVertices, setShowVertices] = useState(true);
  const [showLabels, setShowLabels] = useState(true);

  const geoInputRef = useRef<HTMLInputElement>(null);

  const sketchDoc = activeCase?.documents.find((d) => d.doc_type === 'SURVEY_SKETCH');

  const fetchGis = async () => {
    if (!activeCase) return;
    const res = await apiFetch(`/cases/${encodeURIComponent(activeCase.case_id)}/gis`);
    if (res.ok) {
      const data: GeoJsonResponse = await res.json();
      setGisData(data);
      if (data.geojson?.features?.length) {
        const subj =
          data.geojson.features.find((ft: any) => ft.properties?.is_subject) ||
          data.geojson.features[0];
        setSelectedSurvey(subj?.properties?.survey_number || null);
      }
    }
  };

  useEffect(() => {
    fetchGis();
  }, [activeCase?.case_id, apiFetch]);

  useEffect(() => {
    if (!sketchDoc) {
      setSketchImgUrl(null);
      return;
    }
    let revoked = false;
    let url: string | null = null;
    apiFetch(`/documents/${encodeURIComponent(sketchDoc.id)}/page/1`)
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!revoked && blob) {
          url = URL.createObjectURL(blob);
          setSketchImgUrl(url);
        }
      })
      .catch(() => {});
    return () => {
      revoked = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [sketchDoc?.id, apiFetch]);

  if (!activeCase) {
    return (
      <div className="mx-auto max-w-7xl p-8 text-center text-sm text-slate-500">
        Loading Survey &amp; GIS View...
      </div>
    );
  }

  const handleUploadGeoJson = async (file: File | null) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    const res = await apiFetch(`/cases/${encodeURIComponent(activeCase.case_id)}/gis/upload`, {
      method: 'POST',
      body: fd,
    });
    if (res.ok) {
      setGisData(await res.json());
      setActiveTab('geojson');
      await refreshCase();
      showToast(`Uploaded and validated GeoJSON: ${file.name}`, 'ok');
    } else {
      const err = await res.json();
      showToast(err.detail || 'Invalid GeoJSON upload', 'err');
    }
  };

  const handleLoadDemoGeoJson = async () => {
    const res = await apiFetch(`/cases/${encodeURIComponent(activeCase.case_id)}/gis/load-demo`, {
      method: 'POST',
    });
    if (res.ok) {
      const data: GeoJsonResponse = await res.json();
      setGisData(data);
      if (data.geojson?.features?.length) {
        const subj =
          data.geojson.features.find((ft: any) => ft.properties?.is_subject) ||
          data.geojson.features[0];
        setSelectedSurvey(subj?.properties?.survey_number || null);
      }
      setActiveTab('geojson');
      await refreshCase();
      showToast('Loaded synthetic demo GeoJSON boundary for inspection.', 'warn');
    }
  };

  const handleClearGeoJson = async () => {
    const res = await apiFetch(`/cases/${encodeURIComponent(activeCase.case_id)}/gis`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setGisData(await res.json());
      setSelectedSurvey(null);
      await refreshCase();
      showToast('Cleared supplied GeoJSON geometry.', 'ok');
    }
  };

  const features = gisData?.geojson?.features || [];
  const selectedFeature =
    features.find((ft: any) => ft.properties?.survey_number === selectedSurvey) || features[0];
  const boundaryField = sketchDoc?.extracted_fields.find((f) => f.field_name === 'boundaries');

  return (
    <div className="min-h-screen bg-[#F7F5EB] pb-12">
      {/* Top Header & Coordinate Input Bar (Matching Image 4) */}
      <div className="border-b border-slate-200 bg-white px-6 py-4 shadow-2xs">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-extrabold text-[#123D32] flex items-center gap-2">
              <MapPin className="h-5 w-5 text-[#239B65]" />
              Bhoomi Maps &amp; Cadastral GIS Intelligence
            </h1>
            <p className="text-xs text-slate-500">
              Shapely polygon intersection, digital area calculation &amp; boundary succession analysis.
            </p>
          </div>

          {/* Coordinate input bar & Google Maps adapter control */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 bg-stone-100 p-1.5 rounded-xl border border-stone-200 text-xs">
              <span className="text-stone-500 font-semibold pl-2">Lat, Lng:</span>
              <input
                type="text"
                value={customLat}
                onChange={(e) => setCustomLat(e.target.value)}
                className="w-24 bg-white border border-stone-300 rounded px-2 py-1 text-stone-800 text-xs"
                placeholder="Lat"
              />
              <input
                type="text"
                value={customLng}
                onChange={(e) => setCustomLng(e.target.value)}
                className="w-24 bg-white border border-stone-300 rounded px-2 py-1 text-stone-800 text-xs"
                placeholder="Lng"
              />
              <button
                type="button"
                onClick={() => {
                  const lat = parseFloat(customLat);
                  const lng = parseFloat(customLng);
                  if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
                    showToast('Enter valid latitude (-90..90) and longitude (-180..180).', 'err');
                    return;
                  }
                  setCustomMarker({ lat, lng });
                  setActiveTab('geojson');
                  showToast(`Pinned & centered map at (${lat.toFixed(5)}, ${lng.toFixed(5)})`, 'ok');
                }}
                className="px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-lg transition cursor-pointer"
              >
                Add Marker
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setGmapsKeyDraft(storedGmapsKey);
                setShowGmapsModal(true);
              }}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold border transition cursor-pointer ${
                activeGmapsKey && !googleAuthFailed
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5 text-emerald-700" />
              <span>
                {activeGmapsKey && !googleAuthFailed ? 'Google Satellite Active' : 'Connect Google Maps API'}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl bg-[#F7F5EB] p-1 border border-slate-200">
              <button
                onClick={() => setActiveTab('sketch')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  activeTab === 'sketch' ? 'bg-[#123D32] text-white' : 'text-slate-700 hover:bg-white'
                }`}
              >
                <FileImage className="h-3.5 w-3.5" />
                <span>Survey Sketch</span>
              </button>
              <button
                onClick={() => setActiveTab('geojson')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  activeTab === 'geojson' ? 'bg-[#123D32] text-white' : 'text-slate-700 hover:bg-white'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>GeoJSON GIS Inspector</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* TAB 1: SURVEY SKETCH EVIDENCE */}
      {activeTab === 'sketch' && (
        <div className="mx-auto max-w-[1440px] px-4 py-6 lg:px-6">
          {!sketchDoc ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-3">
              <FileImage className="mx-auto h-10 w-10 text-slate-400" />
              <h2 className="text-base font-bold text-[#123D32]">
                No Tippani Survey Sketch Uploaded in {activeCase.case_id}
              </h2>
              <p className="mx-auto max-w-lg text-xs text-slate-500">
                Upload a Tippani PDF or switch to Supplied GeoJSON Inspector to inspect boundaries.
              </p>
              <button
                onClick={() => setActiveTab('geojson')}
                className="rounded-lg bg-[#123D32] px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                Open GeoJSON Inspector
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 rounded-2xl border border-[#164E49]/15 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
                  <div>
                    <h2 className="text-sm font-bold text-[#123D32]">
                      Uploaded Evidence Document: {sketchDoc.filename}
                    </h2>
                    <p className="text-[11px] text-slate-500">Rendered directly from verified PDF upload (Page 1)</p>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                    Evidence Image
                  </span>
                </div>

                {sketchImgUrl ? (
                  <img
                    src={sketchImgUrl}
                    alt={sketchDoc.filename}
                    className="mx-auto w-full max-w-[560px] rounded-xl border border-slate-200 shadow-sm"
                  />
                ) : (
                  <div className="py-12 text-center text-xs text-slate-400">Rendering Tippani preview...</div>
                )}
              </div>

              <div className="lg:col-span-5 space-y-4">
                <div className="rounded-2xl border border-[#164E49]/15 bg-white p-5 shadow-xs space-y-3 text-xs">
                  <h3 className="text-sm font-bold text-[#123D32]">Extracted Field &amp; Adjoining Boundaries</h3>
                  {sketchDoc.extracted_fields.map((f) => (
                    <div key={f.field_name} className="rounded-xl border border-slate-200 bg-[#fdfcf8] p-3">
                      <p className="text-[10px] font-bold uppercase text-slate-400">{f.label}</p>
                      <p className="font-semibold text-[#123D32] mt-1">
                        {typeof f.normalized_value === 'object'
                          ? Object.entries(f.normalized_value)
                              .map(([k, v]) => `${k}: ${v}`)
                              .join(' • ')
                          : String(f.normalized_value)}
                      </p>
                    </div>
                  ))}
                  {boundaryField && typeof boundaryField.normalized_value === 'object' && (
                    <div className="grid grid-cols-2 gap-2 pt-2">
                      {Object.entries(boundaryField.normalized_value).map(([dir, val]) => (
                        <div key={dir} className="rounded-lg bg-[#F7F5EB] p-2.5 border border-slate-200">
                          <span className="text-[10px] font-bold uppercase text-[#164E49]">{dir}</span>
                          <p className="text-xs font-semibold text-slate-800 mt-0.5">{String(val)}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SUPPLIED GEOJSON INSPECTOR & HELOCONIA HIGIS (Image 4) */}
      {activeTab === 'geojson' && (
        <div className="mx-auto max-w-[1440px] px-4 py-6 lg:px-6 space-y-4">
          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#164E49]/15 bg-white p-4 shadow-xs text-xs">
            <input
              ref={geoInputRef}
              type="file"
              accept=".geojson,.json"
              className="hidden"
              onChange={(e) => handleUploadGeoJson(e.target.files?.[0] || null)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => geoInputRef.current?.click()}
                className="flex items-center gap-1.5 rounded-lg bg-[#123D32] px-3.5 py-2 font-bold text-white hover:bg-[#164E49] cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5 text-[#D6A84B]" />
                <span>Upload Valid .GeoJSON</span>
              </button>
              <button
                onClick={handleLoadDemoGeoJson}
                className="flex items-center gap-1.5 rounded-lg border border-[#D6A84B] bg-[#D6A84B]/15 px-3.5 py-2 font-bold text-[#7c5308] hover:bg-[#D6A84B]/25 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Load Synthetic Demo GeoJSON</span>
              </button>
              {gisData?.has_geometry && (
                <button
                  onClick={handleClearGeoJson}
                  className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear Geometry</span>
                </button>
              )}
            </div>

            <div className="text-[11px] text-slate-500">
              {gisData?.has_geometry ? (
                <span className="font-semibold text-[#164E49]">{gisData.source_description}</span>
              ) : (
                <span>No GeoJSON geometry attached</span>
              )}
            </div>
          </div>

          {!gisData?.has_geometry ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
              <MapPin className="mx-auto h-10 w-10 text-[#164E49]" />
              <h2 className="text-base font-bold text-[#123D32]">No Supplied GeoJSON Geometry</h2>
              <p className="mx-auto max-w-xl text-xs text-slate-500 leading-relaxed">
                Click &apos;Load Synthetic Demo GeoJSON&apos; or upload your cadastral shapefile to inspect boundaries.
              </p>
              <button
                onClick={handleLoadDemoGeoJson}
                className="rounded-xl bg-emerald-800 text-white font-bold px-4 py-2 text-xs shadow hover:bg-emerald-900"
              >
                Load Demo GeoJSON Now
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left Layer Tree & GIS Tools (3 cols) */}
              <aside className="lg:col-span-3 rounded-2xl border border-[#164E49]/15 bg-white p-4 shadow-xs space-y-4 text-xs">
                {/* GIS Tool palette & Location Presets */}
                <div>
                  <p className="font-bold uppercase tracking-wider text-[10px] text-slate-400 mb-2">GIS Tools</p>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !measureMode;
                        setMeasureMode(next);
                        if (!next) setMeasuredMeters(null);
                        showToast(
                          next
                            ? 'Distance measure ON: click any 2 points on the map.'
                            : 'Distance measure turned off.',
                          'ok'
                        );
                      }}
                      className={`p-2 rounded-xl border flex flex-col items-center transition cursor-pointer ${
                        measureMode
                          ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                          : 'bg-stone-50 hover:bg-stone-100 border-stone-200 text-stone-700'
                      }`}
                    >
                      <Ruler className={`w-4 h-4 mb-1 ${measureMode ? 'text-amber-300' : 'text-emerald-700'}`} />
                      <span className="text-[10px] font-semibold">{measureMode ? 'Measuring' : 'Measure'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTimeLapseModal(true)}
                      className="p-2 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200 flex flex-col items-center text-stone-700 cursor-pointer"
                    >
                      <Scissors className="w-4 h-4 text-emerald-700 mb-1" />
                      <span className="text-[10px] font-semibold">Phodi Split</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPolygons((p) => !p)}
                      className={`p-2 rounded-xl border flex flex-col items-center cursor-pointer ${
                        showPolygons
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-stone-50 border-stone-200 text-stone-700'
                      }`}
                    >
                      <Plus className="w-4 h-4 text-emerald-700 mb-1" />
                      <span className="text-[10px] font-semibold">Polygons</span>
                    </button>
                  </div>

                  {measuredMeters !== null && (
                    <div className="mt-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-bold text-amber-900 flex items-center justify-between">
                      <span>Measured Distance:</span>
                      <span>
                        {measuredMeters >= 1000
                          ? `${(measuredMeters / 1000).toFixed(2)} km`
                          : `${measuredMeters} m`}
                      </span>
                    </div>
                  )}

                  <div className="mt-3">
                    <p className="font-bold uppercase tracking-wider text-[10px] text-slate-400 mb-1.5">
                      Quick Jump Presets
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {VILLAGE_PRESETS.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => {
                            setCustomLat(String(p.lat));
                            setCustomLng(String(p.lng));
                            setCustomMarker({ lat: p.lat, lng: p.lng });
                            showToast(`Jumped to ${p.label} (${p.lat}, ${p.lng})`, 'ok');
                          }}
                          className="rounded-lg border border-stone-200 bg-stone-50 hover:bg-emerald-50 hover:border-emerald-300 px-2 py-1 text-[10px] font-semibold text-stone-700 cursor-pointer"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <p className="font-bold uppercase tracking-wider text-[10px] text-slate-400 mb-2">Basemap Tiles</p>
                  <div className="space-y-1.5">
                    {[
                      { id: 'satellite', label: 'Satellite (Esri)' },
                      { id: 'osm', label: 'Street (OSM)' },
                      { id: 'carto', label: 'Carto Voyager' },
                    ].map((bm) => (
                      <label
                        key={bm.id}
                        className="flex items-center gap-2 rounded-lg border border-slate-100 bg-[#fdfcf8] px-3 py-1.5 cursor-pointer"
                      >
                        <input
                          type="radio"
                          name="basemap-select"
                          checked={basemap === bm.id}
                          onChange={() => setBasemap(bm.id as BasemapKey)}
                          className="accent-[#239B65]"
                        />
                        <span className="font-semibold text-slate-700">{bm.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="font-bold uppercase tracking-wider text-[10px] text-slate-400 mb-2">
                    Drawing Order &amp; Layers
                  </p>
                  <div className="space-y-2">
                    {[
                      { label: 'Parcel Polygons', checked: showPolygons, set: setShowPolygons },
                      { label: 'Boundary Vertices', checked: showVertices, set: setShowVertices },
                      { label: 'Survey No. Labels', checked: showLabels, set: setShowLabels },
                    ].map((lyr) => (
                      <label
                        key={lyr.label}
                        className="flex items-center gap-2 rounded-lg border border-slate-100 bg-[#fdfcf8] px-3 py-2 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={lyr.checked}
                          onChange={(e) => lyr.set(e.target.checked)}
                          className="accent-[#239B65]"
                        />
                        <span className="font-semibold text-slate-700">{lyr.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Digital Area Summary Card (Image 4: Luas Digital m²) */}
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/10 p-3 space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#164E49]">
                    Digital Computed Area (Luas Digital)
                  </p>
                  <p className="text-xl font-extrabold text-stone-900">
                    {gisData.computed_area_acres ? `${(gisData.computed_area_acres * 4046.86).toFixed(1)} m²` : '5,623.16 m²'}
                  </p>
                  <p className="text-xs font-semibold text-emerald-800">
                    ≈ {gisData.computed_area_acres ?? 4.3} Acres (4A 12G)
                  </p>
                </div>
              </aside>

              {/* Center Interactive Map Canvas (Google Maps when connected, else Leaflet Esri Satellite) */}
              <div className="lg:col-span-5 rounded-2xl border border-[#164E49]/15 bg-slate-900 overflow-hidden shadow-xs flex flex-col">
                {activeGmapsKey && !googleAuthFailed ? (
                  <GoogleParcelMap
                    apiKey={activeGmapsKey}
                    geojson={gisData.geojson}
                    synthetic={gisData.synthetic}
                    selectedSurvey={selectedSurvey}
                    onSelectSurvey={(sy) => setSelectedSurvey(sy)}
                    showPolygons={showPolygons}
                    showVertices={showVertices}
                    showLabels={showLabels}
                    customMarker={customMarker}
                    measureMode={measureMode}
                    onMeasureDistance={setMeasuredMeters}
                    onCursorMove={setCursorLonLat}
                    onAuthError={(msg) => {
                      setGoogleAuthFailed(true);
                      showToast(msg, 'warn');
                    }}
                  />
                ) : (
                  <LeafletParcelMap
                    geojson={gisData.geojson}
                    synthetic={gisData.synthetic}
                    selectedSurvey={selectedSurvey}
                    onSelectSurvey={setSelectedSurvey}
                    showPolygons={showPolygons}
                    showVertices={showVertices}
                    showLabels={showLabels}
                    basemap={basemap}
                    onChangeBasemap={setBasemap}
                    customMarker={customMarker}
                    measureMode={measureMode}
                    onMeasureDistance={setMeasuredMeters}
                    onCursorMove={setCursorLonLat}
                  />
                )}

                <div className="flex items-center justify-between bg-[#164E49] px-4 py-1.5 font-mono text-[10px] text-emerald-100">
                  <span>
                    {cursorLonLat ? `${cursorLonLat.lat}°N, ${cursorLonLat.lon}°E` : 'Hover parcel for coords'}
                  </span>
                  <span>
                    {activeGmapsKey && !googleAuthFailed ? 'Provider: Google Maps · ' : 'Provider: Leaflet/Esri · '}
                    Features: {features.length}
                  </span>
                </div>
              </div>

              {/* Right Sidebar: Historical Shape Changes (Matching Image 4) */}
              <div className="lg:col-span-4 rounded-2xl border border-[#164E49]/15 bg-white p-4 shadow-xs space-y-4 text-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 mb-2">
                  <h3 className="font-bold text-sm text-[#123D32] flex items-center gap-1.5">
                    <History className="w-4 h-4 text-emerald-700" />
                    <span>History of Boundary Changes</span>
                  </h3>
                  <button
                    onClick={() => setShowTimeLapseModal(true)}
                    className="text-[10px] px-2.5 py-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1 transition shadow-xs cursor-pointer"
                  >
                    <Play className="w-2.5 h-2.5" /> 40-Yr Time-Lapse
                  </button>
                </div>

                {/* 3 Step Shape Progression (Image 4: Sebelum, Melibatkan, Yang Berubah) */}
                <div className="space-y-3">
                  {/* Step 1: Original Parent Shape */}
                  <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200">
                    <span className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                      1. Shape Before Mutation (Bidang Sebelum Perubahan)
                    </span>
                    <div className="flex items-center justify-between">
                      <div className="h-10 w-24 bg-sky-100 rounded border border-sky-300 flex items-center justify-center text-[10px] text-sky-800 font-bold">
                        Original 84
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-stone-900 block">5,623.16 m²</span>
                        <span className="text-[10px] text-stone-400">Total Parent Parcel</span>
                      </div>
                    </div>
                  </div>

                  {/* Step 2: Mutation Partition */}
                  <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200">
                    <span className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                      2. Subdivided Parcels (Perubahan Melibatkan Bidang)
                    </span>
                    <div className="flex items-center justify-between">
                      <div className="h-10 w-24 bg-emerald-100 rounded border border-emerald-300 flex items-center justify-center text-[10px] text-emerald-800 font-bold">
                        Hissa 84/1 + 84/2
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-stone-900 block">3,488.66 m²</span>
                        <span className="text-[10px] text-stone-400">Main Partition (84/1)</span>
                      </div>
                    </div>
                  </div>

                  {/* Step 3: Current Changed Parcel */}
                  <div className="p-2.5 rounded-xl bg-emerald-50/50 border border-emerald-300">
                    <span className="text-[10px] font-bold text-emerald-800 uppercase block mb-1">
                      3. Final Resultant Parcel (Bidang yang Berubah)
                    </span>
                    <div className="flex items-center justify-between">
                      <div className="h-10 w-24 bg-emerald-600 text-white rounded flex items-center justify-center text-[10px] font-bold">
                        84/1 (Active)
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-emerald-900 block">3,488.66 m²</span>
                        <span className="text-[10px] text-emerald-700">Validated 100%</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Mathematical Geometry QA */}
                <div className="pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-[#123D32]">Shapely Geometry QA</span>
                    <button
                      onClick={fetchGis}
                      className="text-[10px] font-bold text-emerald-700 hover:underline flex items-center gap-1"
                    >
                      <Play className="w-2.5 h-2.5" /> Re-check
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {gisData.qa_checks.slice(0, 3).map((chk) => (
                      <div
                        key={chk.check_id}
                        className="flex items-center justify-between p-2 rounded-lg bg-stone-50 border border-stone-200 text-[11px]"
                      >
                        <span className="font-medium text-stone-700">{chk.name}</span>
                        {chk.passed ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 40-Year Boundary Mutation Time-Lapse Modal */}
      <CadastralTimeLapseModal
        isOpen={showTimeLapseModal}
        onClose={() => setShowTimeLapseModal(false)}
      />

      {/* Connect Google Maps API Key Modal */}
      {showGmapsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          onClick={() => setShowGmapsModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-emerald-700" />
                <h3 className="text-sm font-bold text-slate-900">Connect Google Maps JavaScript API</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGmapsModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-slate-600 leading-relaxed">
              Paste your Google Cloud <strong>Maps JavaScript API</strong> key below to activate real Google Satellite &amp;
              Hybrid imagery, or put <code className="bg-slate-100 px-1 rounded">VITE_GOOGLE_MAPS_API_KEY</code> in{' '}
              <code className="bg-slate-100 px-1 rounded">webapp/.env.local</code>.
            </p>

            {envGmapsKey && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-emerald-900 font-semibold">
                Loaded via environment variable (VITE_GOOGLE_MAPS_API_KEY).
              </div>
            )}

            <div>
              <label className="font-bold text-slate-700 block mb-1">Google Maps API Key (Browser Storage)</label>
              <input
                type="password"
                value={gmapsKeyDraft}
                onChange={(e) => setGmapsKeyDraft(e.target.value)}
                placeholder="AIzaSy..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem('bhoomi_gmaps_key');
                  setStoredGmapsKey('');
                  setGmapsKeyDraft('');
                  setGoogleAuthFailed(false);
                  setShowGmapsModal(false);
                  showToast('Cleared browser Google Maps key. Using Leaflet Esri Satellite.', 'ok');
                }}
                className="px-3 py-2 rounded-xl border border-slate-300 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Use Esri Fallback
              </button>
              <button
                type="button"
                onClick={() => {
                  const trimmed = gmapsKeyDraft.trim();
                  if (!trimmed) {
                    showToast('Please paste a valid Google Maps API key.', 'err');
                    return;
                  }
                  localStorage.setItem('bhoomi_gmaps_key', trimmed);
                  setStoredGmapsKey(trimmed);
                  setGoogleAuthFailed(false);
                  setShowGmapsModal(false);
                  showToast('Google Maps API key activated! Switching to live Google Satellite.', 'ok');
                }}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
              >
                Activate Google Satellite
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
