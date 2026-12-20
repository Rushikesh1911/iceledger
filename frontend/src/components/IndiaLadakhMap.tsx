'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { VillageAllocationResult } from '@/lib/types';
import { formatLitres } from '@/lib/format';

export const RESERVOIR_COORDS: [number, number] = [34.1526, 77.5771];

// Illustrative demo coordinates around Leh valley — NOT real village survey locations
export const DEMO_VILLAGE_COORDS: Record<string, [number, number]> = {
  A: [34.181, 77.525],
  B: [34.188, 77.624],
  C: [34.118, 77.516],
  D: [34.106, 77.603],
  E: [34.149, 77.661],
};

interface IndiaLadakhMapProps {
  results: VillageAllocationResult[];
  viewMode: 'india' | 'ladakh';
  selectedVillageId: string | null;
  onSelectVillage: (id: string) => void;
}

function markerColor(r: VillageAllocationResult): string {
  if (r.allocated === 0) return '#DC2626'; // starved
  if (r.belowMinimum || !r.entitlementMet) return '#D97706'; // violation
  return '#2D9CDB'; // protected
}

export default function IndiaLadakhMap({
  results,
  viewMode,
  selectedVillageId,
  onSelectVillage,
}: IndiaLadakhMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  // Initialize Leaflet map once on client
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: RESERVOIR_COORDS,
      zoom: 11,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri &mdash; Esri, USGS, NOAA',
        maxZoom: 18,
      }
    ).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Animate between India overview and Ladakh Valley view
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (viewMode === 'india') {
      map.flyTo([23.6, 79.0], 5, { duration: 0.7 });
    } else {
      map.flyTo(RESERVOIR_COORDS, 11, { duration: 0.7 });
    }
  }, [viewMode]);

  // Draw demo reservoir, villages, and flow lines
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // Draw reservoir marker (pulsing navy + cyan badge)
    const reservoirIcon = L.divIcon({
      className: 'iceledger-reservoir-pin',
      html: `<div style="
        width:36px;height:36px;border-radius:9999px;
        background:#102A43;border:3px solid #BDEBFA;
        box-shadow:0 4px 14px rgba(16,42,67,0.35);
        display:flex;align-items:center;justify-content:center;
        color:#BDEBFA;font-size:15px;font-weight:700;
      ">❄</div>`,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });

    L.marker(RESERVOIR_COORDS, { icon: reservoirIcon })
      .bindTooltip(
        '<strong>Ladakh Community Ice Reservoir – Demo</strong><br/>100,000 L seasonal budget (simulated)',
        { direction: 'top', offset: [0, -18] }
      )
      .addTo(group);

    if (viewMode === 'india') {
      // Highlight Ladakh region subtly when zoomed out to India
      L.circle(RESERVOIR_COORDS, {
        radius: 140000,
        color: '#2D9CDB',
        weight: 2,
        fillColor: '#BDEBFA',
        fillOpacity: 0.35,
      }).addTo(group);
      return;
    }

    // Draw dashed allocation flow lines + village markers
    for (const r of results) {
      const coords = DEMO_VILLAGE_COORDS[r.villageId];
      if (!coords) continue;
      const color = markerColor(r);
      const isSelected = r.villageId === selectedVillageId;

      L.polyline([RESERVOIR_COORDS, coords], {
        color,
        weight: isSelected ? 4 : 2.5,
        opacity: r.allocated === 0 ? 0.65 : 0.85,
        dashArray: r.allocated === 0 ? '4 6' : '8 6',
      }).addTo(group);

      const badgeText = r.allocated === 0 ? '0 L ✕' : `${Math.round(r.allocated / 1000)}k`;
      const icon = L.divIcon({
        className: 'iceledger-village-pin',
        html: `<div style="
          display:inline-flex;align-items:center;gap:5px;
          padding:4px 9px;border-radius:9999px;
          background:${isSelected ? '#102A43' : '#FFFFFF'};
          color:${isSelected ? '#FFFFFF' : '#102A43'};
          border:2.5px solid ${color};
          box-shadow:0 3px 10px rgba(16,42,67,0.18);
          font-size:11px;font-weight:700;white-space:nowrap;
        ">
          <span style="width:8px;height:8px;border-radius:9999px;background:${color};display:inline-block;"></span>
          ${r.villageId}: ${badgeText}
        </div>`,
        iconSize: [86, 28],
        iconAnchor: [43, 14],
      });

      const marker = L.marker(coords, { icon });
      marker.bindTooltip(
        `<strong>${r.villageName}</strong> (${r.crop}, ${r.urgency})<br/>` +
          `Allocated: <strong>${formatLitres(r.allocated)}</strong> / ${formatLitres(r.requested)}`,
        { direction: 'top', offset: [0, -14] }
      );
      marker.on('click', () => onSelectVillage(r.villageId));
      marker.addTo(group);
    }
  }, [results, viewMode, selectedVillageId, onSelectVillage]);

  return (
    <div
      ref={containerRef}
      className="w-full h-[460px] rounded-xl overflow-hidden border border-slate-200 z-0"
    />
  );
}
