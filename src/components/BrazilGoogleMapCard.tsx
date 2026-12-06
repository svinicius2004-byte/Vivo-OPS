/// <reference types="google.maps" />
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { LocateFixed, MapPin, Navigation } from 'lucide-react';
import {
  BRAZIL_CITY_COORDS,
  BRAZIL_STATES,
  BRAZIL_UF_CENTROIDS,
  normalizeGeoName,
} from '../data/brazilGeo';
import type { GeoBubbleItem } from './VolumetriaCharts';

interface MappedGeoCity extends GeoBubbleItem {
  x: number;
  y: number;
  lat: number;
  lng: number;
}

const BRAZIL_CENTER = { lat: -14.235, lng: -51.9253 };
const BRAZIL_DEFAULT_ZOOM = 4;
const MAX_VISIBLE_MARKERS = 350;
const Z_INDEX_SELECTED = 1000;
const Z_INDEX_HOVER = 999;

function svgCoordToLatLng(x: number, y: number): { lat: number; lng: number } {
  return {
    lat: Number((-0.087528 * y + 6.80157).toFixed(5)),
    lng: Number((0.087493 * x - 76.121319).toFixed(5)),
  };
}

function interpolateHeatColor(ratio: number): string {
  const rClamped = Math.max(0, Math.min(1, ratio));
  if (rClamped <= 0.5) {
    const t = rClamped * 2;
    const r = Math.round(20 + (234 - 20) * t);
    const g = Math.round(184 + (179 - 184) * t);
    const b = Math.round(166 + (8 - 166) * t);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const t = (rClamped - 0.5) * 2;
  const r = Math.round(234 + (224 - 234) * t);
  const g = Math.round(179 + (82 - 179) * t);
  const b = Math.round(8 + (82 - 8) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

function AdvancedBubbleMarker({
  city,
  diameter,
  color,
  isSelected,
  isHovered,
  dimmed,
  zIndex,
  onHover,
  onSelect,
}: {
  city: MappedGeoCity;
  diameter: number;
  color: string;
  isSelected: boolean;
  isHovered: boolean;
  dimmed: boolean;
  zIndex: number;
  onHover: (key: string | null) => void;
  onSelect: (city: MappedGeoCity, marker: google.maps.marker.AdvancedMarkerElement) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <AdvancedMarker
      ref={markerRef}
      position={{ lat: city.lat, lng: city.lng }}
      zIndex={zIndex}
      title={`${city.localidade} (${city.uf}): ${city.count.toLocaleString('pt-BR')} falhas`}
      onClick={() => {
        if (marker) {
          onSelect(city, marker);
        }
      }}
      onMouseEnter={() => onHover(city.key)}
      onMouseLeave={() => onHover(null)}
    >
      <div
        className="flex cursor-pointer items-center justify-center rounded-full transition-transform duration-150"
        style={{
          width: `${diameter}px`,
          height: `${diameter}px`,
          backgroundColor: color,
          opacity: dimmed ? 0.42 : 0.9,
          border: isSelected ? '2.5px solid #0f172a' : '1.5px solid rgba(255,255,255,0.95)',
          boxShadow: isSelected
            ? '0 0 0 3px rgba(20, 184, 166, 0.55), 0 4px 10px rgba(15, 23, 42, 0.35)'
            : isHovered
              ? '0 4px 10px rgba(15, 23, 42, 0.35)'
              : '0 1px 4px rgba(15, 23, 42, 0.25)',
          transform: `translate(-50%, -50%) scale(${isHovered || isSelected ? 1.18 : 1})`,
        }}
      >
        {(diameter >= 22 || isSelected) && (
          <span className="pointer-events-none select-none font-mono text-[9px] font-bold leading-none text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]">
            {city.count >= 1000 ? `${(city.count / 1000).toFixed(1)}k` : city.count}
          </span>
        )}
      </div>
    </AdvancedMarker>
  );
}

function MapViewportController({
  focusMode,
  matched,
  onBoundsChange,
}: {
  focusMode: 'br' | 'active';
  matched: MappedGeoCity[];
  onBoundsChange: (bounds: { north: number; south: number; east: number; west: number } | null) => void;
}) {
  const map = useMap();
  const coreLib = useMapsLibrary('core');
  const prevFocusRef = useRef<'br' | 'active' | null>(null);

  useEffect(() => {
    if (!map) return;

    const handleIdle = () => {
      const b = map.getBounds();
      if (!b) return;
      const ne = b.getNorthEast();
      const sw = b.getSouthWest();
      onBoundsChange({
        north: ne.lat(),
        south: sw.lat(),
        east: ne.lng(),
        west: sw.lng(),
      });
    };

    const listener = map.addListener('idle', handleIdle);
    handleIdle();
    return () => listener.remove();
  }, [map, onBoundsChange]);

  useEffect(() => {
    if (!map) return;
    if (prevFocusRef.current === focusMode && focusMode === 'br') return;
    prevFocusRef.current = focusMode;

    if (focusMode === 'br' || matched.length === 0) {
      map.setCenter(BRAZIL_CENTER);
      map.setZoom(BRAZIL_DEFAULT_ZOOM);
      return;
    }

    if (matched.length === 1) {
      map.setCenter({ lat: matched[0].lat, lng: matched[0].lng });
      map.setZoom(8);
      return;
    }

    if (coreLib?.LatLngBounds) {
      const bounds = new coreLib.LatLngBounds();
      for (const c of matched) {
        bounds.extend({ lat: c.lat, lng: c.lng });
      }
      map.fitBounds(bounds, 40);
    }
  }, [map, coreLib, focusMode, matched]);

  return null;
}

function InteractiveGoogleMapInner({
  matched,
  maxBubble,
  focusMode,
  selectedUfSet,
  selectedLocNormSet,
  onSelectUf,
  onSelectLocalidade,
  fallbackNode,
}: {
  matched: MappedGeoCity[];
  maxBubble: number;
  focusMode: 'br' | 'active';
  selectedUfSet: Set<string>;
  selectedLocNormSet: Set<string>;
  onSelectUf: (uf: string) => void;
  onSelectLocalidade: (localidade: string) => void;
  fallbackNode: React.ReactNode;
}) {
  const status = useApiLoadingStatus();
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [viewportBounds, setViewportBounds] = useState<{
    north: number;
    south: number;
    east: number;
    west: number;
  } | null>(null);
  const [activeInfo, setActiveInfo] = useState<{
    city: MappedGeoCity;
    marker: google.maps.marker.AdvancedMarkerElement;
  } | null>(null);

  const visibleCities = useMemo(() => {
    const inBounds = viewportBounds
      ? matched.filter((c) => {
          if (selectedLocNormSet.has(normalizeGeoName(c.localidade))) return true;
          const latPad = Math.max(0.5, (viewportBounds.north - viewportBounds.south) * 0.12);
          const lngPad = Math.max(0.5, (viewportBounds.east - viewportBounds.west) * 0.12);
          return (
            c.lat <= viewportBounds.north + latPad &&
            c.lat >= viewportBounds.south - latPad &&
            c.lng <= viewportBounds.east + lngPad &&
            c.lng >= viewportBounds.west - lngPad
          );
        })
      : matched;

    if (inBounds.length <= MAX_VISIBLE_MARKERS) {
      return [...inBounds].sort((a, b) => a.count - b.count);
    }

    const selectedOnes: MappedGeoCity[] = [];
    const others: MappedGeoCity[] = [];
    for (const c of inBounds) {
      if (selectedLocNormSet.has(normalizeGeoName(c.localidade))) {
        selectedOnes.push(c);
      } else {
        others.push(c);
      }
    }
    others.sort((a, b) => b.count - a.count);
    const sliced = others.slice(0, Math.max(0, MAX_VISIBLE_MARKERS - selectedOnes.length));
    return [...sliced, ...selectedOnes].sort((a, b) => a.count - b.count);
  }, [matched, viewportBounds, selectedLocNormSet]);

  const handleMarkerSelect = useCallback(
    (city: MappedGeoCity, marker: google.maps.marker.AdvancedMarkerElement) => {
      setActiveInfo({ city, marker });
      onSelectLocalidade(city.localidade);
    },
    [onSelectLocalidade]
  );

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return <>{fallbackNode}</>;
  }

  const hasLocSelection = selectedLocNormSet.size > 0;

  return (
    <div className="relative h-[360px] w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
      <GoogleMap
        defaultCenter={BRAZIL_CENTER}
        defaultZoom={BRAZIL_DEFAULT_ZOOM}
        mapId="DEMO_MAP_ID"
        gestureHandling="greedy"
        mapTypeControl={true}
        zoomControl={true}
        fullscreenControl={true}
        scaleControl={true}
        streetViewControl={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '360px' }}
      >
        <MapViewportController
          focusMode={focusMode}
          matched={matched}
          onBoundsChange={setViewportBounds}
        />

        {visibleCities.map((city, idx) => {
          const ratio = maxBubble > 1 ? city.count / maxBubble : 0.6;
          const diameter = Math.round(12 + Math.sqrt(ratio) * 22);
          const color = interpolateHeatColor(ratio);
          const isSelected = selectedLocNormSet.has(normalizeGeoName(city.localidade));
          const isHovered = hoveredKey === city.key;
          const zIndex = isSelected
            ? Z_INDEX_SELECTED + idx
            : isHovered
              ? Z_INDEX_HOVER
              : idx + 1;

          return (
            <AdvancedBubbleMarker
              key={city.key}
              city={city}
              diameter={isSelected ? diameter + 4 : diameter}
              color={color}
              isSelected={isSelected}
              isHovered={isHovered}
              dimmed={hasLocSelection && !isSelected}
              zIndex={zIndex}
              onHover={setHoveredKey}
              onSelect={handleMarkerSelect}
            />
          );
        })}

        {activeInfo && (
          <InfoWindow
            anchor={activeInfo.marker}
            maxWidth={260}
            onCloseClick={() => setActiveInfo(null)}
          >
            <div className="p-1 text-slate-900">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <MapPin className="h-3.5 w-3.5 text-teal-600" />
                <span>
                  {activeInfo.city.localidade} ({activeInfo.city.uf})
                </span>
              </div>
              <p className="mt-1 font-mono text-xs font-bold text-slate-800">
                {activeInfo.city.count.toLocaleString('pt-BR')}{' '}
                {activeInfo.city.count === 1 ? 'falha registrada' : 'falhas registradas'}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onSelectLocalidade(activeInfo.city.localidade)}
                  className="rounded bg-teal-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-teal-700"
                >
                  {selectedLocNormSet.has(normalizeGeoName(activeInfo.city.localidade))
                    ? 'Remover município'
                    : 'Filtrar município'}
                </button>
                {activeInfo.city.uf && (
                  <button
                    type="button"
                    onClick={() => onSelectUf(activeInfo.city.uf)}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {selectedUfSet.has(activeInfo.city.uf)
                      ? `Remover UF ${activeInfo.city.uf}`
                      : `Filtrar UF ${activeInfo.city.uf}`}
                  </button>
                )}
              </div>
            </div>
          </InfoWindow>
        )}
      </GoogleMap>

      {matched.length > MAX_VISIBLE_MARKERS && (
        <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-white/90 px-2 py-1 text-[10px] font-medium text-slate-600 shadow-sm backdrop-blur dark:bg-slate-900/90 dark:text-slate-300">
          Exibindo top {visibleCities.length} municípios na tela · aproxime o zoom para ver todos
        </div>
      )}
    </div>
  );
}

function SvgFallbackMap({
  matched,
  activeUfs,
  maxBubble,
  focusMode,
  selectedUfSet,
  selectedLocNormSet,
  onSelectUf,
  onSelectLocalidade,
}: {
  matched: MappedGeoCity[];
  activeUfs: Set<string>;
  maxBubble: number;
  focusMode: 'br' | 'active';
  selectedUfSet: Set<string>;
  selectedLocNormSet: Set<string>;
  onSelectUf: (uf: string) => void;
  onSelectLocalidade: (localidade: string) => void;
}) {
  const [hoveredBubble, setHoveredBubble] = useState<{
    uf: string;
    localidade: string;
    count: number;
  } | null>(null);

  const viewBox = useMemo(() => {
    if (focusMode === 'br' || matched.length === 0) return '0 0 500 480';
    let minX = 500;
    let maxX = 0;
    let minY = 480;
    let maxY = 0;
    for (const m of matched) {
      if (m.x < minX) minX = m.x;
      if (m.x > maxX) maxX = m.x;
      if (m.y < minY) minY = m.y;
      if (m.y > maxY) maxY = m.y;
    }
    const pad = 42;
    const vx = Math.max(0, minX - pad);
    const vy = Math.max(0, minY - pad);
    const vw = Math.min(500 - vx, Math.max(140, maxX - minX + pad * 2));
    const vh = Math.min(480 - vy, Math.max(140, maxY - minY + pad * 2));
    return `${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`;
  }, [focusMode, matched]);

  return (
    <div className="relative flex h-[360px] w-full items-center justify-center rounded-lg border border-slate-200 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-950/50">
      <svg
        viewBox={viewBox}
        className="max-h-[340px] w-full select-none"
        onMouseLeave={() => setHoveredBubble(null)}
      >
        {BRAZIL_STATES.map((st) => {
          const hasActivity = activeUfs.has(st.uf);
          const isUfSelected = selectedUfSet.has(st.uf);
          return (
            <path
              key={st.uf}
              d={st.d}
              onClick={() => hasActivity && onSelectUf(st.uf)}
              className={`transition-colors ${
                isUfSelected
                  ? 'cursor-pointer fill-teal-100/90 stroke-teal-500 dark:fill-teal-950/60 dark:stroke-teal-400'
                  : hasActivity
                    ? 'cursor-pointer fill-slate-100 stroke-slate-300 hover:fill-teal-50/70 dark:fill-slate-800/90 dark:stroke-slate-600 dark:hover:fill-slate-700'
                    : 'fill-slate-50 stroke-slate-200/80 dark:fill-slate-900 dark:stroke-slate-800'
              }`}
              strokeWidth={focusMode === 'active' ? 0.6 : 0.9}
            >
              <title>{`${st.name} (${st.uf})`}</title>
            </path>
          );
        })}

        {Array.from(activeUfs).map((uf) => {
          const c = BRAZIL_UF_CENTROIDS[uf];
          if (!c) return null;
          return (
            <text
              key={`lbl_${uf}`}
              x={c[0]}
              y={c[1]}
              textAnchor="middle"
              className="pointer-events-none fill-slate-400/70 text-[9px] font-semibold dark:fill-slate-500/70"
            >
              {uf}
            </text>
          );
        })}

        {matched.map((item) => {
          const ratio = maxBubble > 1 ? item.count / maxBubble : 0.6;
          const baseR = focusMode === 'active' ? 2.2 : 2.6;
          const maxExtra = focusMode === 'active' ? 6.5 : 8.5;
          const radius = baseR + Math.sqrt(ratio) * maxExtra;
          const color = interpolateHeatColor(ratio);
          const isSelected = selectedLocNormSet.has(normalizeGeoName(item.localidade));

          return (
            <circle
              key={item.key}
              cx={item.x}
              cy={item.y}
              r={isSelected ? radius + 2 : radius}
              fill={color}
              fillOpacity={0.84}
              stroke={isSelected ? '#0f172a' : '#ffffff'}
              strokeWidth={isSelected ? 1.8 : 0.7}
              className="cursor-pointer transition-transform hover:scale-125"
              onMouseEnter={() =>
                setHoveredBubble({
                  uf: item.uf,
                  localidade: item.localidade,
                  count: item.count,
                })
              }
              onClick={() => onSelectLocalidade(item.localidade)}
            />
          );
        })}
      </svg>

      {hoveredBubble && (
        <div className="pointer-events-none absolute top-2 right-2 z-10 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs shadow-md dark:border-slate-700 dark:bg-slate-950">
          <div className="font-semibold text-slate-900 dark:text-slate-100">
            {hoveredBubble.localidade} ({hoveredBubble.uf})
          </div>
          <div className="tabular-nums text-slate-600 dark:text-slate-300">
            {hoveredBubble.count.toLocaleString('pt-BR')} falhas
          </div>
        </div>
      )}
    </div>
  );
}

export function BrazilGoogleMapCard({
  localities,
  selectedUfs,
  selectedLocalidades,
  onSelectUf,
  onSelectLocalidade,
  onClearLocation,
}: {
  localities: GeoBubbleItem[];
  selectedUfs: string[];
  selectedLocalidades: string[];
  onSelectUf: (uf: string) => void;
  onSelectLocalidade: (localidade: string) => void;
  onClearLocation: () => void;
}) {
  const envApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
  const [apiKey, setApiKey] = useState(envApiKey);
  const [keyChecked, setKeyChecked] = useState(Boolean(envApiKey));
  const [focusMode, setFocusMode] = useState<'br' | 'active'>('br');

  useEffect(() => {
    if (envApiKey) {
      setApiKey(envApiKey);
      setKeyChecked(true);
      return;
    }
    let active = true;
    fetch('/api/maps-config')
      .then((r) => (r.ok ? r.json() : { apiKey: '' }))
      .then((data: { apiKey?: string }) => {
        if (!active) return;
        setApiKey((data.apiKey || '').trim());
        setKeyChecked(true);
      })
      .catch(() => {
        if (active) setKeyChecked(true);
      });
    return () => {
      active = false;
    };
  }, [envApiKey]);

  const selectedUfSet = useMemo(() => new Set(selectedUfs), [selectedUfs]);
  const selectedLocNormSet = useMemo(
    () => new Set(selectedLocalidades.map((l) => normalizeGeoName(l))),
    [selectedLocalidades]
  );

  const { matched, unmatchedCount, unmatchedCities, activeUfs, maxBubble } = useMemo(() => {
    const mapped: MappedGeoCity[] = [];
    let unCount = 0;
    let unCities = 0;
    const ufSet = new Set<string>();
    let maxVal = 1;

    for (const loc of localities) {
      const lookupKey = `${loc.uf.toUpperCase()}|${normalizeGeoName(loc.localidade)}`;
      const pt = BRAZIL_CITY_COORDS[lookupKey];
      if (loc.uf) ufSet.add(loc.uf.toUpperCase());

      if (pt) {
        const { lat, lng } = svgCoordToLatLng(pt[0], pt[1]);
        mapped.push({ ...loc, x: pt[0], y: pt[1], lat, lng });
        if (loc.count > maxVal) maxVal = loc.count;
      } else {
        unCount += loc.count;
        unCities += 1;
      }
    }

    mapped.sort((a, b) => a.count - b.count);
    return {
      matched: mapped,
      unmatchedCount: unCount,
      unmatchedCities: unCities,
      activeUfs: ufSet,
      maxBubble: maxVal,
    };
  }, [localities]);

  const totalMatchedFailures = matched.reduce((acc, m) => acc + m.count, 0);

  const fallbackNode = (
    <SvgFallbackMap
      matched={matched}
      activeUfs={activeUfs}
      maxBubble={maxBubble}
      focusMode={focusMode}
      selectedUfSet={selectedUfSet}
      selectedLocNormSet={selectedLocNormSet}
      onSelectUf={onSelectUf}
      onSelectLocalidade={onSelectLocalidade}
    />
  );

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
            Concentração geográfica
          </p>
          <h3 className="mt-0.5 flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            <span>Mapa de calor por localização</span>
            <span className="inline-flex items-center gap-1 rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
              <Navigation className="h-3 w-3" />
              Google Maps
            </span>
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {(selectedUfs.length > 0 || selectedLocalidades.length > 0) && (
            <button
              type="button"
              onClick={onClearLocation}
              className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700 hover:bg-teal-100 dark:bg-teal-950/60 dark:text-teal-300"
            >
              Limpar local
            </button>
          )}
          <div className="inline-flex rounded-md border border-slate-200 p-0.5 text-[11px] dark:border-slate-700">
            <button
              type="button"
              onClick={() => setFocusMode('br')}
              className={`rounded px-2 py-0.5 font-medium transition-colors ${
                focusMode === 'br'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Brasil
            </button>
            <button
              type="button"
              onClick={() => setFocusMode('active')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors ${
                focusMode === 'active'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <LocateFixed className="h-3 w-3" />
              Foco recorte
            </button>
          </div>
          <span className="hidden text-[11px] text-slate-400 sm:inline dark:text-slate-500">
            Arraste e aproxime no mapa
          </span>
        </div>
      </div>

      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-200">
          {totalMatchedFailures.toLocaleString('pt-BR')} falhas localizadas
        </span>
        <span className="tabular-nums text-slate-400 dark:text-slate-500">
          {matched.length.toLocaleString('pt-BR')} municípios
        </span>
      </div>

      <div className="relative flex-1">
        {!keyChecked ? (
          <div className="flex h-[360px] w-full items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400">
            Carregando mapa interativo...
          </div>
        ) : apiKey ? (
          <APIProvider apiKey={apiKey} language="pt-BR" region="BR" libraries={['marker']}>
            <InteractiveGoogleMapInner
              matched={matched}
              maxBubble={maxBubble}
              focusMode={focusMode}
              selectedUfSet={selectedUfSet}
              selectedLocNormSet={selectedLocNormSet}
              onSelectUf={onSelectUf}
              onSelectLocalidade={onSelectLocalidade}
              fallbackNode={fallbackNode}
            />
          </APIProvider>
        ) : (
          fallbackNode
        )}
      </div>

      <div className="mt-2.5 flex items-center justify-center gap-2 text-[11px] text-slate-400 dark:text-slate-500">
        <span>Menor volume</span>
        <div
          className="h-2 w-28 rounded-full"
          style={{
            background: 'linear-gradient(90deg, #14b8a6 0%, #eab308 50%, #e05252 100%)',
          }}
        />
        <span>Maior volume</span>
      </div>

      {unmatchedCities > 0 && (
        <div className="mt-3 rounded-md border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
          {unmatchedCount.toLocaleString('pt-BR')} {unmatchedCount === 1 ? 'falha' : 'falhas'} em{' '}
          {unmatchedCities} {unmatchedCities === 1 ? 'localidade' : 'localidades'} sem
          correspondência exata de UF e município.
        </div>
      )}

      <div className="mt-2.5 space-y-0.5 text-[11px] text-slate-400 dark:text-slate-500">
        <p>
          Clique em um marcador para filtrar o município ou a UF diretamente no painel; navegue,
          arraste e use zoom livremente dentro do mapa.
        </p>
        <p>Referência municipal: IBGE (UF + LOCALIDADE_NOME) · Google Maps Platform</p>
      </div>
    </div>
  );
}
