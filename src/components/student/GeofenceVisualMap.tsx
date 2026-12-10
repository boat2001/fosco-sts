import React, { useState } from 'react';
import { motion } from 'motion/react';
import { MapPin, Navigation, Compass, ShieldCheck, ShieldAlert, Maximize2, Radio } from 'lucide-react';
import { School } from '../../types';
import { getSchoolRadiusMeters } from '../../utils/geofence';

interface GeofenceVisualMapProps {
  school: School;
  userCoords: { lat: number; lng: number } | null;
  calculatedDistance: number | null;
  className?: string;
}

export const GeofenceVisualMap: React.FC<GeofenceVisualMapProps> = ({
  school,
  userCoords,
  calculatedDistance,
  className = ''
}) => {
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [showRadarGrid, setShowRadarGrid] = useState<boolean>(true);

  const schoolLat = school.latitude;
  const schoolLng = school.longitude;
  const hasSchoolLocation = typeof schoolLat === 'number' && typeof schoolLng === 'number';
  const safeSchoolLat = schoolLat ?? 0;
  const safeSchoolLng = schoolLng ?? 0;
  const hasPosition = Boolean(hasSchoolLocation && userCoords && calculatedDistance !== null);
  const userLat = userCoords?.lat;
  const userLng = userCoords?.lng;
  const distance = calculatedDistance;
  const allowedRadiusMeters = getSchoolRadiusMeters(school);
  const isInside = hasPosition && distance !== null && distance <= allowedRadiusMeters;

  // Compute offset relative positioning inside SVG canvas (center is school [170, 150])
  // Scale meters to pixels: 1 meter ~ 0.8px at default zoomLevel
  const scale = 0.8 * zoomLevel;
  const dLat = hasPosition && userLat !== undefined ? (userLat - safeSchoolLat) * 111000 : 0;
  const dLng = hasPosition && userLng !== undefined ? (userLng - safeSchoolLng) * 111000 * Math.cos((safeSchoolLat * Math.PI) / 180) : 0;

  // SVG Center coordinates
  const centerX = 170;
  const centerY = 140;

  // Student position on canvas
  const studentX = Math.max(20, Math.min(320, centerX + dLng * scale));
  const studentY = Math.max(20, Math.min(260, centerY - dLat * scale));

  // Radius circle size in pixels
  const radiusPx = allowedRadiusMeters * scale;

  return (
    <div className={`rounded-3xl border border-slate-200 bg-slate-950 text-white overflow-hidden shadow-2xl relative ${className}`}>
      {/* Top Map Header Bar */}
      <div className="bg-slate-900/90 backdrop-blur-md px-4 py-2.5 border-b border-white/10 flex items-center justify-between text-xs z-20 relative">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-teal-500/20 border border-teal-400/40 text-teal-400 flex items-center justify-center">
            <Navigation className="w-3.5 h-3.5 animate-pulse" />
          </div>
          <div>
            <span className="font-extrabold text-white block text-[11px] leading-none">GPS Geofence Radar</span>
            <span className="text-[9px] text-slate-400 font-mono">Radius: {allowedRadiusMeters}m</span>
          </div>
        </div>

        {/* In-bounds indicator status */}
        <div className="flex items-center gap-2">
          {!hasPosition ? (
            <span className="px-2.5 py-1 rounded-full bg-slate-700/60 text-slate-200 border border-slate-500/40 font-black text-[10px]">WAITING FOR LOCATION</span>
          ) : isInside ? (
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-black text-[10px] flex items-center gap-1 shadow-[0_0_12px_rgba(16,185,129,0.3)]">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>INSIDE GEOFENCE</span>
            </span>
          ) : (
            <span className="px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 font-black text-[10px] flex items-center gap-1 shadow-[0_0_12px_rgba(244,63,94,0.3)]">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
              <span>OUTSIDE BOUNDS</span>
            </span>
          )}

          <button
            onClick={() => setZoomLevel(prev => (prev === 1 ? 1.5 : prev === 1.5 ? 0.7 : 1))}
            className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 transition-all text-[10px] font-bold px-2"
            title="Toggle Zoom"
          >
            {zoomLevel}x Zoom
          </button>
        </div>
      </div>

      {/* Interactive Map Visual Stage */}
      <div className="relative w-full h-64 bg-slate-950 overflow-hidden select-none">
        {/* Tactical Satellite Grid Background */}
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#1e293b15_1px,transparent_1px),linear-gradient(to_bottom,#1e293b15_1px,transparent_1px)] bg-[size:20px_20px]" />

        {/* Radar Sweeping Ring Animation */}
        {showRadarGrid && (
          <motion.div
            className="absolute inset-0 border border-teal-500/10 rounded-full"
            style={{ left: centerX - 120, top: centerY - 120, width: 240, height: 240 }}
            animate={{ scale: [0.8, 1.4, 0.8], opacity: [0.6, 0.1, 0.6] }}
            transition={{ repeat: Infinity, duration: 4, ease: 'easeInOut', type: 'tween' }}
          />
        )}

        {/* SVG Graphic Map Elements */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none z-10" viewBox="0 0 340 280">
          <defs>
            <radialGradient id="geofenceGradient" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.35" />
              <stop offset="70%" stopColor="#059669" stopOpacity="0.15" />
              <stop offset="100%" stopColor="#047857" stopOpacity="0.0" />
            </radialGradient>
            <radialGradient id="outOfBoundsGradient" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#e11d48" stopOpacity="0.0" />
            </radialGradient>
          </defs>

          {/* Concentric distance measurement rings */}
          <circle cx={centerX} cy={centerY} r={radiusPx * 0.5} stroke="#334155" strokeWidth="1" strokeDasharray="3 3" fill="none" />
          <circle cx={centerX} cy={centerY} r={radiusPx * 1.5} stroke="#1e293b" strokeWidth="1" strokeDasharray="4 4" fill="none" />

          {/* School Geofence Perimeter Boundary Circle */}
          <circle
            cx={centerX}
            cy={centerY}
            r={radiusPx}
            fill={isInside ? 'url(#geofenceGradient)' : 'url(#outOfBoundsGradient)'}
            stroke={isInside ? '#10b981' : '#f43f5e'}
            strokeWidth="2.5"
            strokeDasharray={isInside ? '6 3' : '3 3'}
            className="transition-all duration-500"
          />

          {/* Dynamic connecting vector line from student to school */}
          {hasPosition && <line
            x1={centerX}
            y1={centerY}
            x2={studentX}
            y2={studentY}
            stroke={isInside ? '#10b981' : '#f43f5e'}
            strokeWidth="2"
            strokeDasharray="4 4"
          />}

          {/* Midpoint distance label box */}
          {hasPosition && <g transform={`translate(${(centerX + studentX) / 2}, ${(centerY + studentY) / 2})`}>
            <rect
              x="-32"
              y="-12"
              width="64"
              height="20"
              rx="6"
              fill="#0f172a"
              stroke={isInside ? '#10b981' : '#f43f5e'}
              strokeWidth="1.5"
            />
            <text
              x="0"
              y="2"
              textAnchor="middle"
              fill={isInside ? '#34d399' : '#fb7185'}
              fontSize="10"
              fontWeight="bold"
              fontFamily="monospace"
            >
              {distance}m
            </text>
          </g>}

          {/* School Center Location Marker */}
          <g transform={`translate(${centerX}, ${centerY})`}>
            <circle r="14" fill="#047857" fillOpacity="0.8" stroke="#34d399" strokeWidth="2" />
            <circle r="5" fill="#facc15" />
          </g>

          {/* Student Location Marker Pin */}
          {hasPosition && <g transform={`translate(${studentX}, ${studentY})`}>
            <circle r="18" fill={isInside ? '#0284c7' : '#e11d48'} fillOpacity="0.4">
              <animate attributeName="r" values="12;22;12" dur="2s" repeatCount="indefinite" />
              <animate attributeName="opacity" values="0.7;0.2;0.7" dur="2s" repeatCount="indefinite" />
            </circle>
            <circle r="9" fill={isInside ? '#0284c7' : '#e11d48'} stroke="#ffffff" strokeWidth="2" />
            <circle r="3" fill="#ffffff" />
          </g>}
        </svg>

        {/* Overlay Labels & Pins */}
        <div
          className="absolute z-20 pointer-events-none transform -translate-x-1/2 -translate-y-full"
          style={{ left: centerX, top: centerY - 16 }}
        >
          <div className="bg-emerald-950/90 text-white px-2.5 py-1 rounded-lg border border-emerald-400/50 shadow-lg text-[10px] font-black whitespace-nowrap flex items-center gap-1 backdrop-blur-xs">
            <MapPin className="w-3 h-3 text-yellow-400" />
            <span>{school.name}</span>
          </div>
        </div>

        {hasPosition && <div
          className="absolute z-20 pointer-events-none transform -translate-x-1/2 translate-y-2"
          style={{ left: studentX, top: studentY }}
        >
          <div className="bg-slate-900/90 text-white px-2 py-0.5 rounded-md border border-sky-400/50 shadow-md text-[9px] font-bold font-mono whitespace-nowrap flex items-center gap-1 backdrop-blur-xs">
            <Radio className="w-2.5 h-2.5 text-sky-400 animate-ping" />
            <span>You (Student GPS)</span>
          </div>
        </div>}

        {/* Map Compass */}
        <div className="absolute bottom-3 right-3 z-20 bg-slate-900/80 p-1.5 rounded-xl border border-white/10 text-slate-400 text-[10px] font-mono flex flex-col items-center">
          <Compass className="w-4 h-4 text-teal-400 animate-spin-slow" />
          <span className="font-bold text-[8px] text-white">N</span>
        </div>
      </div>

      {/* Map Footer Bar with Location Telemetry */}
      <div className="bg-slate-900 px-4 py-2.5 border-t border-white/10 flex flex-wrap items-center justify-between text-[11px] gap-2">
        <div className="space-y-0.5">
          <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1">
            <span>Coordinates Telemetry</span>
          </div>
          <div className="font-mono text-slate-300 font-semibold text-[10px] flex items-center gap-3">
            <span>School: <strong className="text-white">{hasSchoolLocation ? `${safeSchoolLat.toFixed(4)}, ${safeSchoolLng.toFixed(4)}` : 'Location not configured'}</strong></span>
            {hasPosition && userLat !== undefined && userLng !== undefined
              ? <span>Your Position: <strong className="text-teal-300">{userLat.toFixed(4)}, {userLng.toFixed(4)}</strong></span>
              : <span>Your Position: <strong className="text-slate-400">Awaiting GPS fix</strong></span>}
          </div>
        </div>
      </div>
    </div>
  );
};
