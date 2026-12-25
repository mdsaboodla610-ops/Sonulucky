import React, { useEffect, useState } from 'react';
import {
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
  Radio,
  RefreshCw,
  Search,
  Send,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { LocationPayload } from '../types.ts';

interface LocationPickerModalProps {
  onClose: () => void;
  onSendLocation: (location: LocationPayload) => Promise<void> | void;
}

interface SearchLocationResult {
  lat: number;
  lng: number;
  address: string;
  area?: string;
  city?: string;
  state?: string;
  pinCode: string;
  source?: string;
}

export default function LocationPickerModal({ onClose, onSendLocation }: LocationPickerModalProps) {
  const [selected, setSelected] = useState<LocationPayload | null>(null);
  const [detecting, setDetecting] = useState(true);
  const [locationSource, setLocationSource] = useState<'gps' | 'network' | 'search' | null>(null);
  const [gpsStatusNote, setGpsStatusNote] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchLocationResult[]>([]);
  const [shareMode, setShareMode] = useState<'current' | 'live_15' | 'live_60'>('current');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyResolvedCoordinates = async (
    lat: number,
    lng: number,
    src: 'gps' | 'network'
  ) => {
    try {
      const rev = await apiFetch<SearchLocationResult>(
        `/api/location/reverse?lat=${lat}&lng=${lng}`
      );
      setSelected({
        lat: rev.lat,
        lng: rev.lng,
        address: rev.address,
        area: rev.area,
        city: rev.city,
        state: rev.state,
        pinCode: rev.pinCode || '000000',
      });
      setLocationSource(src);
    } catch {
      setSelected({
        lat,
        lng,
        address: `GPS Coordinates (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        pinCode: '000000',
      });
      setLocationSource(src);
    }
  };

  const fallbackToNetworkLocation = async (reasonNote: string) => {
    try {
      const netLoc = await apiFetch<SearchLocationResult>('/api/location/ip');
      setSelected({
        lat: netLoc.lat,
        lng: netLoc.lng,
        address: netLoc.address,
        area: netLoc.area,
        city: netLoc.city,
        state: netLoc.state,
        pinCode: netLoc.pinCode || '000000',
      });
      setLocationSource('network');
      setGpsStatusNote(reasonNote);
      setError(null);
    } catch {
      setError(reasonNote);
    } finally {
      setDetecting(false);
    }
  };

  const detectCurrentLocation = () => {
    setDetecting(true);
    setError(null);
    setGpsStatusNote(null);

    if (!navigator.geolocation) {
      void fallbackToNetworkLocation(
        'Browser GPS unavailable — detected area & PIN automatically via network. You can also search any village/area/PIN below.'
      );
      return;
    }

    const requestLowAccuracyGps = () => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          await applyResolvedCoordinates(pos.coords.latitude, pos.coords.longitude, 'gps');
          setDetecting(false);
        },
        (err) => {
          const note =
            err.code === err.PERMISSION_DENIED
              ? 'Browser GPS permission blocked — auto-detected network area & PIN. Tap "Retry GPS Permission" or allow Location in site settings for exact street GPS.'
              : 'Exact satellite GPS timed out — auto-detected network area & PIN. Search your exact village/area or PIN below to fine-tune.';
          void fallbackToNetworkLocation(note);
        },
        { enableHighAccuracy: false, timeout: 7000, maximumAge: 60000 }
      );
    };

    const runHighAccuracyGps = () => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          await applyResolvedCoordinates(pos.coords.latitude, pos.coords.longitude, 'gps');
          setDetecting(false);
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            void fallbackToNetworkLocation(
              'Location permission denied in browser — auto-detected network area & PIN. Allow Location (Lock icon -> Location -> Allow) and tap "Retry GPS Permission" for pinpoint GPS.'
            );
            return;
          }
          requestLowAccuracyGps();
        },
        { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 }
      );
    };

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((perm) => {
          if (perm.state === 'denied') {
            void fallbackToNetworkLocation(
              'Location permission is blocked in browser settings — auto-detected network area & PIN. Enable Location permission and tap "Retry GPS Permission" for exact GPS.'
            );
          } else {
            runHighAccuracyGps();
          }
        })
        .catch(() => runHighAccuracyGps());
    } else {
      runHighAccuracyGps();
    }
  };

  useEffect(() => {
    detectCurrentLocation();
  }, []);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await apiFetch<{ results: SearchLocationResult[] }>(
          `/api/location/search?q=${encodeURIComponent(q)}`
        );
        setSearchResults(res.results);
      } catch {
        // ignore transient search errors
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleSelectResult = (item: SearchLocationResult) => {
    setSelected({
      lat: item.lat,
      lng: item.lng,
      address: item.address,
      area: item.area,
      city: item.city,
      state: item.state,
      pinCode: item.pinCode || '000000',
    });
    setLocationSource('search');
    setGpsStatusNote(null);
    setError(null);
    setSearchResults([]);
    setSearchQuery('');
  };

  const handleSend = async () => {
    if (!selected || sending) return;
    setSending(true);
    try {
      const isLive = shareMode !== 'current';
      const mins = shareMode === 'live_60' ? 60 : 15;
      await onSendLocation({
        ...selected,
        isLive,
        liveExpiresAt: isLive ? new Date(Date.now() + mins * 60 * 1000).toISOString() : undefined,
        updatedAt: new Date().toISOString(),
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to send location.');
    } finally {
      setSending(false);
    }
  };

  const mapEmbedUrl = selected
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${selected.lng - 0.008}%2C${
        selected.lat - 0.008
      }%2C${selected.lng + 0.008}%2C${selected.lat + 0.008}&layer=mapnik&marker=${selected.lat}%2C${selected.lng}`
    : '';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-lg rounded-3xl bg-[#0F1726] border border-slate-800 p-5 space-y-4 max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <MapPin className="w-5 h-5 text-emerald-400" />
              <span>Share Location &amp; Auto PIN</span>
            </h3>
            <p className="text-xs text-slate-400">
              6-digit PIN code automatically attaches to your live GPS, network area, or search
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-400 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search Area / City / 6-Digit PIN Code */}
        <div className="relative">
          <div className="flex items-center gap-2 rounded-2xl bg-[#162133] border border-slate-700 focus-within:border-emerald-500 px-3.5 py-2.5">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search area, village, city, or 6-digit PIN code..."
              className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
            />
            {searching ? (
              <Loader2 className="w-4 h-4 text-emerald-400 animate-spin shrink-0" />
            ) : (
              <button
                type="button"
                onClick={detectCurrentLocation}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold flex items-center gap-1 hover:bg-emerald-500/25 cursor-pointer shrink-0"
                title="Refresh current GPS"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>My GPS</span>
              </button>
            )}
          </div>

          {searchResults.length > 0 && (
            <div className="mt-2 rounded-2xl bg-[#131C2D] border border-slate-700 divide-y divide-slate-800 max-h-52 overflow-y-auto">
              {searchResults.map((item, i) => (
                <button
                  key={`${item.lat}-${item.lng}-${i}`}
                  type="button"
                  onClick={() => handleSelectResult(item)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-[#1A263D] flex items-start justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">
                      {item.area || item.city || item.address.split(',')[0]}
                    </p>
                    <p className="text-[11px] text-slate-400 line-clamp-1">{item.address}</p>
                  </div>
                  {item.pinCode && (
                    <span className="shrink-0 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-mono text-[11px] font-bold tabular-nums">
                      PIN {item.pinCode}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Map Preview + Auto PIN Card */}
        {detecting ? (
          <div className="h-52 rounded-2xl bg-[#141E30] border border-slate-800 flex flex-col items-center justify-center gap-2 text-xs text-slate-300">
            <Loader2 className="w-6 h-6 text-emerald-400 animate-spin" />
            <span>Detecting GPS, area &amp; 6-digit PIN code...</span>
          </div>
        ) : selected ? (
          <div className="space-y-3">
            <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-[#0A101B] h-48">
              <iframe
                title="Location Pin Map"
                src={mapEmbedUrl}
                className="w-full h-full border-0"
              />
              {selected.pinCode && selected.pinCode !== '000000' && (
                <div className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-[#090F1A]/90 border border-emerald-500/50 text-emerald-300 font-mono text-xs font-bold shadow">
                  PIN: {selected.pinCode}
                </div>
              )}
              {locationSource && (
                <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-[#090F1A]/90 border border-slate-700 text-[10px] font-semibold text-slate-200">
                  {locationSource === 'gps'
                    ? 'Exact GPS'
                    : locationSource === 'network'
                      ? 'Network Location'
                      : 'Searched Pin'}
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-[#141E30] border border-slate-800 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                  <Navigation className="w-3.5 h-3.5" />
                  <span>{selected.area || selected.city || 'Selected Pin'}</span>
                </span>
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 font-mono text-[11px] font-bold">
                  PIN {selected.pinCode || 'Auto'}
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{selected.address}</p>
              <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                {selected.lat.toFixed(5)}, {selected.lng.toFixed(5)}
              </p>
            </div>
          </div>
        ) : null}

        {gpsStatusNote && (
          <div className="rounded-xl bg-cyan-500/10 border border-cyan-500/30 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-[11px] text-cyan-200 leading-relaxed">{gpsStatusNote}</p>
            <button
              type="button"
              onClick={detectCurrentLocation}
              className="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry GPS Permission</span>
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-xs text-amber-300">{error}</p>
            <button
              type="button"
              onClick={detectCurrentLocation}
              className="px-2.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-bold shrink-0 cursor-pointer"
            >
              Retry GPS
            </button>
          </div>
        )}

        {/* Current vs Live Location Selector */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#162133]">
          {(
            [
              { id: 'current', label: 'Current Pin' },
              { id: 'live_15', label: 'Live 15 Min' },
              { id: 'live_60', label: 'Live 1 Hour' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setShareMode(opt.id)}
              className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                shareMode === opt.id ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              {opt.id !== 'current' && <Radio className="w-3 h-3" />}
              <span>{opt.label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={!selected || sending}
          onClick={() => void handleSend()}
          className="w-full min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <Send className="w-4 h-4" />
          <span>
            {sending
              ? 'Sending Location...'
              : shareMode === 'current'
                ? 'Send Current Location + PIN'
                : 'Share Live Location + PIN'}
          </span>
        </button>
      </div>
    </div>
  );
}
