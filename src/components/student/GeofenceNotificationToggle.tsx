import { browserStorage } from '../../utils/browserCompatibility';
import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Bell,
  BellOff,
  Radio,
  Navigation,
  CheckCircle2,
  AlertTriangle,
  Volume2,
  VolumeX,
  LogOut,
  LogIn,
  MapPin,
  Sparkles,
  Info
} from 'lucide-react';
import { School } from '../../types';

export interface GeofenceNotificationSettings {
  enabled: boolean;
  notifyOnArrival: boolean;
  notifyOnDeparture: boolean;
  soundEnabled: boolean;
}

export interface BoundaryAlertEvent {
  id: string;
  type: 'ARRIVED' | 'DEPARTED';
  schoolName: string;
  timestamp: string;
  distance: number;
  source?: 'geolocation';
}

interface GeofenceNotificationToggleProps {
  assignedSchool: School | null;
  userId?: string;
  onTriggerAlert?: (event: BoundaryAlertEvent) => void;
  className?: string;
}

const DEFAULT_SETTINGS: GeofenceNotificationSettings = {
  enabled: true,
  notifyOnArrival: true,
  notifyOnDeparture: true,
  soundEnabled: true,
};

export const GeofenceNotificationToggle: React.FC<GeofenceNotificationToggleProps> = ({
  assignedSchool,
  userId = 'default',
  onTriggerAlert,
  className = ''
}) => {
  const storageKey = `sts_geofence_notif_config_${userId}`;
  const logStorageKey = `sts_geofence_alert_history_${userId}`;

  const [settings, setSettings] = useState<GeofenceNotificationSettings>(() => {
    try {
      const saved = browserStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [alertHistory, setAlertHistory] = useState<BoundaryAlertEvent[]>(() => {
    try {
      const saved = browserStorage.getItem(logStorageKey);
      const events = saved ? JSON.parse(saved) : [];
      return Array.isArray(events) ? events.filter((event: BoundaryAlertEvent) => event.source === 'geolocation') : [];
    } catch {
      return [];
    }
  });

  const [activeToast, setActiveToast] = useState<BoundaryAlertEvent | null>(null);
  const [isMonitoring, setIsMonitoring] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [lastDistance, setLastDistance] = useState<number | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const wasInsideRef = useRef<boolean | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const schoolLatitude = assignedSchool?.latitude;
  const schoolLongitude = assignedSchool?.longitude;
  const schoolRadius = assignedSchool?.attendanceRadiusMeters;
  const schoolName = assignedSchool?.name;

  // Save settings when modified
  useEffect(() => {
    try {
      browserStorage.setItem(storageKey, JSON.stringify(settings));
    } catch (e) {
      console.error('Failed to persist geofence notification settings:', e);
    }
  }, [settings, storageKey]);

  // Helper function to play audio beep if sound is enabled
  const playAlertTone = (type: 'ARRIVED' | 'DEPARTED') => {
    if (!settings.soundEnabled) return;
    try {
      const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = type === 'ARRIVED' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(type === 'ARRIVED' ? 880 : 440, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(type === 'ARRIVED' ? 1320 : 220, audioCtx.currentTime + 0.3);

      gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.35);
      osc.onended = () => { void audioCtx.close(); };
    } catch {
      // Audio context might be restricted before user gesture
    }
  };

  useEffect(() => {
    if (!isMonitoring || !settings.enabled || schoolLatitude === undefined || schoolLongitude === undefined || schoolRadius === undefined || !schoolName || !navigator.geolocation) return;

    watchIdRef.current = navigator.geolocation.watchPosition(position => {
      const radians = Math.PI / 180;
      const latitudeDelta = (position.coords.latitude - schoolLatitude) * radians;
      const longitudeDelta = (position.coords.longitude - schoolLongitude) * radians;
      const startLatitude = schoolLatitude * radians;
      const endLatitude = position.coords.latitude * radians;
      const haversine = Math.sin(latitudeDelta / 2) ** 2
        + Math.cos(startLatitude) * Math.cos(endLatitude) * Math.sin(longitudeDelta / 2) ** 2;
      const distance = Math.round(6371000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine)));
      const inside = distance <= schoolRadius;
      const previousInside = wasInsideRef.current;
      wasInsideRef.current = inside;
      setLastDistance(distance);
      if (previousInside === null || previousInside === inside) return;

      const type = inside ? 'ARRIVED' : 'DEPARTED';
      if ((inside && !settings.notifyOnArrival) || (!inside && !settings.notifyOnDeparture)) return;
      const event: BoundaryAlertEvent = {
        id: `geofence-${Date.now()}`,
        type,
        schoolName,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        distance,
        source: 'geolocation'
      };
      setActiveToast(event);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setActiveToast(null), 5000);
      if (settings.soundEnabled) playAlertTone(type);
      setAlertHistory(current => {
        const updated = [event, ...current].slice(0, 10);
        try {
          browserStorage.setItem(logStorageKey, JSON.stringify(updated));
        } catch {
          // Keep the event visible for this session when local storage is unavailable.
        }
        return updated;
      });
      onTriggerAlert?.(event);
    }, error => {
      if (error.code === error.PERMISSION_DENIED) {
        setLocationError('Location permission was denied. Allow location access in your browser to receive boundary alerts.');
        setIsMonitoring(false);
      } else {
        setLocationError('Your current location is unavailable. Alerts resume when the browser reports a position.');
      }
    }, { enableHighAccuracy: false, maximumAge: 15000, timeout: 30000 });

    return () => {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
      wasInsideRef.current = null;
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    };
  }, [isMonitoring, settings.enabled, settings.notifyOnArrival, settings.notifyOnDeparture, settings.soundEnabled, schoolLatitude, schoolLongitude, schoolRadius, schoolName, logStorageKey, onTriggerAlert]);

  const updateSetting = (key: keyof GeofenceNotificationSettings, value: boolean) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Active Geofence Alert Toast Floating Banner */}
      <AnimatePresence>
        {activeToast && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className={`p-4 rounded-2xl shadow-2xl border flex items-center justify-between gap-4 z-50 ${
              activeToast.type === 'ARRIVED'
                ? 'bg-gradient-to-r from-emerald-900 to-teal-950 text-white border-emerald-500/50 ring-2 ring-emerald-500/30'
                : 'bg-gradient-to-r from-rose-950 to-slate-900 text-white border-rose-500/50 ring-2 ring-rose-500/30'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold shrink-0 shadow-md ${
                activeToast.type === 'ARRIVED' ? 'bg-emerald-500 text-slate-950' : 'bg-rose-500 text-white'
              }`}>
                {activeToast.type === 'ARRIVED' ? <LogIn className="w-5 h-5" /> : <LogOut className="w-5 h-5" />}
              </div>
              <div>
                <span className={`text-[10px] font-black uppercase tracking-wider block ${
                  activeToast.type === 'ARRIVED' ? 'text-amber-300' : 'text-rose-300'
                }`}>
                  {activeToast.type === 'ARRIVED' ? '🎯 Geofence Arrival Alert' : '⚠️ Geofence Departure Alert'}
                </span>
                <span className="text-sm font-extrabold text-white block">
                  {activeToast.type === 'ARRIVED'
                    ? `Inside ${activeToast.schoolName} Boundary!`
                    : `Exited ${activeToast.schoolName} Perimeter`}
                </span>
                <span className="text-[11px] text-slate-300 font-mono">
                  Distance: {activeToast.distance}m • Time: {activeToast.timestamp}
                </span>
              </div>
            </div>

            <button
              onClick={() => setActiveToast(null)}
              className="text-slate-400 hover:text-white px-2 py-1 text-xs font-bold rounded-lg bg-white/10"
            >
              Dismiss
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Settings Card */}
      <section className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="location-alerts-title">
        {/* Header: title + master switch on one row */}
        <div className="flex items-start gap-3">
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl transition-colors ${
            settings.enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'
          }`}>
            {settings.enabled ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
          </span>
          <div className="min-w-0 flex-1">
            <h4 id="location-alerts-title" className="text-base font-bold leading-tight text-slate-900">Location alerts</h4>
            <p className="mt-0.5 text-sm leading-5 text-slate-500">
              Get notified when you arrive at or leave {assignedSchool?.name || 'your school'}.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.enabled}
            aria-labelledby="location-alerts-title"
            onClick={() => {
              const enabled = !settings.enabled;
              updateSetting('enabled', enabled);
              if (!enabled) setIsMonitoring(false);
            }}
            className={`relative mt-1 inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${
              settings.enabled ? 'bg-emerald-600' : 'bg-slate-300'
            }`}
          >
            <span className="sr-only">{settings.enabled ? 'Turn off location alerts' : 'Turn on location alerts'}</span>
            <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${settings.enabled ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        </div>

        {settings.enabled && (
          <>
            {/* Monitoring status */}
            <div className={`mt-4 flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between ${
              locationError ? 'border-amber-200 bg-amber-50' : isMonitoring ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-slate-50'
            }`}>
              <div className="flex min-w-0 items-start gap-2.5" role="status">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                  locationError ? 'bg-amber-500' : isMonitoring ? 'bg-emerald-500' : 'bg-slate-400'
                }`} />
                <div className="min-w-0">
                  <p className={`text-sm font-semibold ${locationError ? 'text-amber-900' : isMonitoring ? 'text-emerald-900' : 'text-slate-700'}`}>
                    {locationError ? 'Location unavailable' : isMonitoring ? 'Watching your location' : 'Location tracking is off'}
                  </p>
                  <p className={`text-xs leading-5 ${locationError ? 'text-amber-800' : 'text-slate-500'}`}>
                    {locationError || (isMonitoring
                      ? lastDistance !== null ? `You are about ${lastDistance} m from your school.` : 'Waiting for your first location update…'
                      : 'Start tracking to receive alerts on this device.')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={!assignedSchool}
                onClick={() => {
                  setLocationError('');
                  setLastDistance(null);
                  wasInsideRef.current = null;
                  setIsMonitoring(current => !current);
                }}
                className={`h-10 w-full shrink-0 rounded-lg px-4 text-sm font-semibold transition disabled:opacity-50 sm:w-auto ${
                  isMonitoring
                    ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    : 'bg-emerald-700 text-white hover:bg-emerald-800'
                }`}
              >
                {isMonitoring ? 'Stop tracking' : 'Start tracking'}
              </button>
            </div>

            {/* Options */}
            <fieldset className="mt-4">
              <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Notify me when</legend>
              <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
                {([
                  { key: 'notifyOnArrival', icon: <LogIn className="h-4 w-4 text-emerald-600" />, title: 'I arrive', hint: 'Entering the school boundary' },
                  { key: 'notifyOnDeparture', icon: <LogOut className="h-4 w-4 text-rose-600" />, title: 'I leave', hint: 'Exiting the school boundary' },
                  {
                    key: 'soundEnabled',
                    icon: settings.soundEnabled ? <Volume2 className="h-4 w-4 text-amber-600" /> : <VolumeX className="h-4 w-4 text-slate-400" />,
                    title: 'Play a sound',
                    hint: 'Chime with each alert'
                  }
                ] as const).map(option => (
                  <label key={option.key} className="flex cursor-pointer items-center gap-3 bg-white px-3.5 py-3 hover:bg-slate-50">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-50">{option.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-900">{option.title}</span>
                      <span className="block text-xs text-slate-500">{option.hint}</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={settings[option.key]}
                      onChange={e => updateSetting(option.key, e.target.checked)}
                      className="h-5 w-5 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        )}

        {/* Recent alerts */}
        {alertHistory.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Recent alerts</p>
            <ul className="max-h-40 space-y-1.5 overflow-y-auto">
              {alertHistory.map(evt => (
                <li key={evt.id} className="flex items-center gap-2.5 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${evt.type === 'ARRIVED' ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                  <span className="min-w-0 flex-1 truncate font-semibold text-slate-800">
                    {evt.type === 'ARRIVED' ? 'Arrived' : 'Left'} · <span className="font-normal text-slate-500">{evt.schoolName}</span>
                  </span>
                  <span className="shrink-0 text-slate-500">{evt.timestamp}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
};
