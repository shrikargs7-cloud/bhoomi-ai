import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut, AlertCircle } from 'lucide-react';

declare global {
  interface Window {
    google?: any;
    gm_authFailure?: () => void;
  }
}

export type GoogleMapTypeKey = 'hybrid' | 'satellite' | 'roadmap' | 'terrain';

interface GoogleParcelMapProps {
  apiKey: string;
  geojson: any;
  synthetic: boolean;
  selectedSurvey: string | null;
  onSelectSurvey: (survey: string) => void;
  showPolygons: boolean;
  showVertices: boolean;
  showLabels: boolean;
  customMarker?: { lat: number; lng: number } | null;
  measureMode?: boolean;
  onMeasureDistance?: (meters: number | null) => void;
  onCursorMove?: (coords: { lat: number; lon: number }) => void;
  onAuthError?: (reason: string) => void;
  heightClass?: string;
  compact?: boolean;
}

function haversineMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLon / 2);
  const c = s1 * s1 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2;
  return 2 * R * Math.atan2(Math.sqrt(c), Math.sqrt(1 - c));
}

function extractOuterRingsLatLng(feature: any): Array<Array<{ lat: number; lng: number }>> {
  const geom = feature?.geometry;
  if (!geom || !geom.coordinates) return [];
  if (geom.type === 'Polygon') {
    const outer = geom.coordinates[0] || [];
    return [outer.map(([lon, lat]: [number, number]) => ({ lat, lng: lon }))];
  }
  if (geom.type === 'MultiPolygon') {
    return geom.coordinates.map((poly: any) =>
      (poly?.[0] || []).map(([lon, lat]: [number, number]) => ({ lat, lng: lon }))
    );
  }
  return [];
}

let loadedKeyPromise: { key: string; promise: Promise<void> } | null = null;

function loadGoogleMapsScript(apiKey: string): Promise<void> {
  if (window.google?.maps) return Promise.resolve();
  if (loadedKeyPromise && loadedKeyPromise.key === apiKey) return loadedKeyPromise.promise;

  const promise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector('script[data-bhoomi-gmaps="true"]');
    if (existing) existing.remove();
    const script = document.createElement('script');
    script.dataset.bhoomiGmaps = 'true';
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=geometry`;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Maps JavaScript API script.'));
    document.head.appendChild(script);
  });

  loadedKeyPromise = { key: apiKey, promise };
  return promise;
}

export const GoogleParcelMap: React.FC<GoogleParcelMapProps> = ({
  apiKey,
  geojson,
  synthetic,
  selectedSurvey,
  onSelectSurvey,
  showPolygons,
  showVertices,
  showLabels,
  customMarker,
  measureMode = false,
  onMeasureDistance,
  onCursorMove,
  onAuthError,
  heightClass = 'h-[460px]',
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const overlaysRef = useRef<any[]>([]);
  const customPinRef = useRef<any>(null);
  const measureLineRef = useRef<any>(null);
  const measurePinsRef = useRef<any[]>([]);
  const measurePtsRef = useRef<Array<{ lat: number; lng: number }>>([]);
  const latestBoundsRef = useRef<any>(null);

  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mapType, setMapType] = useState<GoogleMapTypeKey>('hybrid');

  const onSelectRef = useRef(onSelectSurvey);
  onSelectRef.current = onSelectSurvey;
  const onCursorRef = useRef(onCursorMove);
  onCursorRef.current = onCursorMove;
  const measureModeRef = useRef(measureMode);
  measureModeRef.current = measureMode;
  const onMeasureRef = useRef(onMeasureDistance);
  onMeasureRef.current = onMeasureDistance;
  const onAuthErrorRef = useRef(onAuthError);
  onAuthErrorRef.current = onAuthError;

  useEffect(() => {
    let cancelled = false;
    window.gm_authFailure = () => {
      if (!cancelled) {
        const msg = 'Google Maps rejected the API key or domain restriction. Falling back to Esri Satellite.';
        setLoadError(msg);
        onAuthErrorRef.current?.(msg);
      }
    };

    loadGoogleMapsScript(apiKey)
      .then(() => {
        if (cancelled || !containerRef.current || !window.google?.maps) return;
        const gmaps = window.google.maps;
        const map = new gmaps.Map(containerRef.current, {
          center: { lat: 12.7193, lng: 77.2818 },
          zoom: 17,
          mapTypeId: mapType,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });

        map.addListener('mousemove', (ev: any) => {
          if (ev?.latLng) {
            onCursorRef.current?.({
              lat: +ev.latLng.lat().toFixed(6),
              lon: +ev.latLng.lng().toFixed(6),
            });
          }
        });

        map.addListener('click', (ev: any) => {
          if (!measureModeRef.current || !ev?.latLng) return;
          const pt = { lat: ev.latLng.lat(), lng: ev.latLng.lng() };
          const pts = measurePtsRef.current;
          if (pts.length >= 2) {
            measurePtsRef.current = [pt];
            measurePinsRef.current.forEach((m) => m.setMap(null));
            measurePinsRef.current = [];
            if (measureLineRef.current) {
              measureLineRef.current.setMap(null);
              measureLineRef.current = null;
            }
            onMeasureRef.current?.(null);
          } else {
            measurePtsRef.current = [...pts, pt];
          }

          const pin = new gmaps.Marker({
            position: pt,
            map,
            icon: {
              path: gmaps.SymbolPath.CIRCLE,
              scale: 6,
              fillColor: '#facc15',
              fillOpacity: 1,
              strokeColor: '#123D32',
              strokeWeight: 2,
            },
          });
          measurePinsRef.current.push(pin);

          if (measurePtsRef.current.length === 2) {
            const [p1, p2] = measurePtsRef.current;
            const line = new gmaps.Polyline({
              path: [p1, p2],
              geodesic: true,
              strokeColor: '#facc15',
              strokeOpacity: 1.0,
              strokeWeight: 3,
              map,
            });
            measureLineRef.current = line;
            const dist = gmaps.geometry?.spherical?.computeDistanceBetween
              ? gmaps.geometry.spherical.computeDistanceBetween(
                  new gmaps.LatLng(p1.lat, p1.lng),
                  new gmaps.LatLng(p2.lat, p2.lng)
                )
              : haversineMeters(p1, p2);
            onMeasureRef.current?.(Math.round(dist));
          }
        });

        mapRef.current = map;
        setReady(true);
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err?.message || 'Unable to load Google Maps.';
          setLoadError(msg);
          onAuthErrorRef.current?.(msg);
        }
      });

    return () => {
      cancelled = true;
      overlaysRef.current.forEach((o) => o.setMap?.(null));
      overlaysRef.current = [];
      if (customPinRef.current) customPinRef.current.setMap(null);
      measurePinsRef.current.forEach((m) => m.setMap(null));
      if (measureLineRef.current) measureLineRef.current.setMap(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey]);

  useEffect(() => {
    if (mapRef.current && ready) {
      mapRef.current.setMapTypeId(mapType);
    }
  }, [mapType, ready]);

  useEffect(() => {
    if (!measureMode) {
      measurePtsRef.current = [];
      measurePinsRef.current.forEach((m) => m.setMap(null));
      measurePinsRef.current = [];
      if (measureLineRef.current) {
        measureLineRef.current.setMap(null);
        measureLineRef.current = null;
      }
    }
  }, [measureMode]);

  useEffect(() => {
    const map = mapRef.current;
    const gmaps = window.google?.maps;
    if (!map || !ready || !gmaps) return;

    overlaysRef.current.forEach((o) => o.setMap?.(null));
    overlaysRef.current = [];

    const features = geojson?.features || [];
    if (!features.length) return;

    const bounds = new gmaps.LatLngBounds();

    features.forEach((ft: any, idx: number) => {
      const rings = extractOuterRingsLatLng(ft);
      if (!rings.length || !rings[0].length) return;
      const props = ft.properties || {};
      const sy = String(props.survey_number || `P-${idx + 1}`);
      const isSubj = Boolean(props.is_subject);
      const isSel = selectedSurvey === sy;

      rings.forEach((ring) => ring.forEach((pt) => bounds.extend(pt)));

      if (showPolygons) {
        const poly = new gmaps.Polygon({
          paths: rings,
          strokeColor: isSel ? '#facc15' : isSubj ? '#d6a84b' : '#34d399',
          strokeOpacity: 0.95,
          strokeWeight: isSel ? 3 : 2,
          fillColor: isSubj ? '#d6a84b' : '#239B65',
          fillOpacity: isSel ? 0.38 : isSubj ? 0.24 : 0.16,
          map,
        });
        poly.addListener('click', () => onSelectRef.current(sy));
        overlaysRef.current.push(poly);
      }

      if (showVertices) {
        rings[0].forEach((pt) => {
          const marker = new gmaps.Marker({
            position: pt,
            map,
            icon: {
              path: gmaps.SymbolPath.CIRCLE,
              scale: 4,
              fillColor: '#ffffff',
              fillOpacity: 1,
              strokeColor: '#123D32',
              strokeWeight: 1.5,
            },
          });
          overlaysRef.current.push(marker);
        });
      }

      if (showLabels) {
        const pts = rings[0];
        const cLat = pts.reduce((s, p) => s + p.lat, 0) / pts.length;
        const cLng = pts.reduce((s, p) => s + p.lng, 0) / pts.length;
        const label = new gmaps.Marker({
          position: { lat: cLat, lng: cLng },
          map,
          label: {
            text: `Sy ${sy}`,
            color: '#ffffff',
            fontSize: '11px',
            fontWeight: '700',
          },
          icon: {
            path: gmaps.SymbolPath.CIRCLE,
            scale: 12,
            fillColor: '#123D32',
            fillOpacity: 0.92,
            strokeColor: '#4ade80',
            strokeWeight: 1.5,
          },
        });
        label.addListener('click', () => onSelectRef.current(sy));
        overlaysRef.current.push(label);
      }
    });

    if (!bounds.isEmpty()) {
      latestBoundsRef.current = bounds;
      map.fitBounds(bounds, 40);
    }
  }, [ready, geojson, selectedSurvey, showPolygons, showVertices, showLabels]);

  useEffect(() => {
    const map = mapRef.current;
    const gmaps = window.google?.maps;
    if (!map || !ready || !gmaps) return;
    if (customPinRef.current) {
      customPinRef.current.setMap(null);
      customPinRef.current = null;
    }
    if (customMarker) {
      customPinRef.current = new gmaps.Marker({
        position: customMarker,
        map,
        title: `Marker (${customMarker.lat.toFixed(5)}, ${customMarker.lng.toFixed(5)})`,
      });
      map.panTo(customMarker);
      map.setZoom(17);
    }
  }, [customMarker, ready]);

  if (loadError) {
    return (
      <div className={`${heightClass} flex flex-col items-center justify-center bg-slate-900 text-white p-6 text-center space-y-2`}>
        <AlertCircle className="h-7 w-7 text-amber-400" />
        <p className="text-xs font-bold">{loadError}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 relative">
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#123D32] px-3.5 py-2 text-xs text-white">
          <span className="font-semibold flex items-center gap-2">
            <span>Google Maps Real Satellite {synthetic ? '(Demo Parcel Overlay)' : '(User GeoJSON)'}</span>
            {measureMode && (
              <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-900">
                Click 2 points to measure
              </span>
            )}
          </span>

          <div className="flex items-center gap-2">
            <div className="flex rounded-lg bg-[#0f241e]/80 p-0.5 border border-white/15">
              {(['hybrid', 'satellite', 'terrain', 'roadmap'] as GoogleMapTypeKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMapType(key)}
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold capitalize transition cursor-pointer ${
                    mapType === key ? 'bg-[#239B65] text-white' : 'text-emerald-100/80 hover:text-white'
                  }`}
                >
                  {key}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-0.5 border-l border-white/15 pl-2">
              <button
                type="button"
                onClick={() => mapRef.current?.setZoom((mapRef.current?.getZoom() || 17) + 1)}
                className="p-1 hover:bg-white/10 rounded cursor-pointer"
                title="Zoom in"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => mapRef.current?.setZoom((mapRef.current?.getZoom() || 17) - 1)}
                className="p-1 hover:bg-white/10 rounded cursor-pointer"
                title="Zoom out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (mapRef.current && latestBoundsRef.current) {
                    mapRef.current.fitBounds(latestBoundsRef.current, 40);
                  }
                }}
                className="p-1 hover:bg-white/10 rounded cursor-pointer"
                title="Fit parcel bounds"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      <div ref={containerRef} className={`${heightClass} w-full bg-[#0f241e]`} />
    </div>
  );
};
