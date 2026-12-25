import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, Copy, ImagePlus, LogOut, Phone, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { apiFetch, uploadMediaBlob } from '../lib/api.ts';
import DpCropper from './DpCropper.tsx';
import type { User } from '../types.ts';

export const DEFAULT_APP_LOGO_DP = '/src/assets/images/connect_logo_full_1795642422501.jpg';

interface ProfileModalProps {
  user: User;
  isFirstRun?: boolean;
  onClose: () => void;
  onUpdated: (user: User) => void;
  onLogout: () => void;
}

export default function ProfileModal({
  user,
  isFirstRun,
  onClose,
  onUpdated,
  onLogout,
}: ProfileModalProps) {
  const initialName =
    isFirstRun && (user.displayName.startsWith('User ') || user.displayName.startsWith('Connect User '))
      ? ''
      : user.displayName;
  const [displayName, setDisplayName] = useState(initialName);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || DEFAULT_APP_LOGO_DP);
  const [cropSourceUrl, setCropSourceUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uniqueAccountId =
    user.accountId || `SL-${user.id.replace(/[^a-zA-Z0-9]/g, '').slice(-8).toUpperCase()}`;

  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (cropSourceUrl) {
        URL.revokeObjectURL(cropSourceUrl);
      }
    };
  }, [cropSourceUrl]);

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file.');
      return;
    }
    setError(null);
    if (cropSourceUrl) {
      URL.revokeObjectURL(cropSourceUrl);
    }
    setCropSourceUrl(URL.createObjectURL(file));
  };

  const handleCropConfirmed = async (croppedBlob: Blob) => {
    setSaving(true);
    setError(null);
    try {
      const up = await uploadMediaBlob(croppedBlob, 'image/jpeg');
      setAvatarUrl(up.url);
      if (cropSourceUrl) {
        URL.revokeObjectURL(cropSourceUrl);
      }
      setCropSourceUrl(null);
    } catch (err: any) {
      setError(err?.message || 'Photo upload failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleUseAppLogo = () => {
    setAvatarUrl(DEFAULT_APP_LOGO_DP);
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setError('Please enter your name to continue.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const finalAvatar = avatarUrl || DEFAULT_APP_LOGO_DP;
      const res = await apiFetch<{ user: User }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName: trimmedName, avatarUrl: finalAvatar }),
      });
      onUpdated(res.user);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const isUsingCustomDp = Boolean(avatarUrl && avatarUrl !== DEFAULT_APP_LOGO_DP);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-3xl bg-[#0F1726] border border-slate-800 p-6 space-y-5 my-auto shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-white">
              {isFirstRun ? 'Complete Your sonuluckyapp Profile' : 'Profile & DP Settings'}
            </h3>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-[11px] font-mono font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-md">
                ID: {uniqueAccountId}
              </span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(uniqueAccountId).catch(() => {});
                  setCopiedId(true);
                  window.setTimeout(() => setCopiedId(false), 1800);
                }}
                className="text-[11px] text-slate-300 hover:text-emerald-300 flex items-center gap-1 cursor-pointer"
                title="Copy Account ID"
              >
                {copiedId ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedId ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            {isFirstRun && (
              <p className="text-xs text-slate-400 mt-1">
                Confirm your name and adjust a DP photo, or use the sonuluckyapp icon.
              </p>
            )}
          </div>
          {!isFirstRun && !cropSourceUrl && (
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-400 cursor-pointer shrink-0"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {cropSourceUrl ? (
          <DpCropper
            imageSrc={cropSourceUrl}
            saving={saving}
            onCancel={() => {
              URL.revokeObjectURL(cropSourceUrl);
              setCropSourceUrl(null);
            }}
            onConfirm={handleCropConfirmed}
          />
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="flex flex-col items-center gap-3">
              <div className="relative">
                <img
                  src={avatarUrl || DEFAULT_APP_LOGO_DP}
                  alt={displayName || 'Profile DP'}
                  referrerPolicy="no-referrer"
                  className="w-28 h-28 rounded-3xl object-cover border-2 border-emerald-500/50 bg-[#09111E] shadow-lg"
                />
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFilePicked}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="absolute -bottom-2 -right-2 w-10 h-10 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center shadow-lg cursor-pointer"
                  title="Choose & adjust DP photo"
                  aria-label="Choose and adjust DP photo"
                >
                  <Camera className="w-5 h-5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{isUsingCustomDp ? 'Change & Crop DP' : 'Upload & Zoom DP'}</span>
                </button>

                {isUsingCustomDp && (
                  <button
                    type="button"
                    onClick={handleUseAppLogo}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    title="Remove custom DP and show sonuluckyapp logo"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                    <span>Use sonuluckyapp Logo</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="font-mono truncate max-w-[200px]">{user.phone || user.email}</span>
                <span className="text-slate-600">·</span>
                <span className="text-[11px] text-slate-400">
                  {isUsingCustomDp ? 'Custom DP active' : 'sonuluckyapp Logo active'}
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="profile-name-input" className="block text-xs font-medium text-slate-300 mb-1.5">
                Your Name
              </label>
              <input
                id="profile-name-input"
                type="text"
                autoFocus={isFirstRun}
                value={displayName}
                onChange={(e) => {
                  setError(null);
                  setDisplayName(e.target.value);
                }}
                placeholder="Write your full name..."
                maxLength={80}
                required
                className="w-full rounded-xl bg-[#162133] border border-slate-700 px-3.5 py-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            {error && (
              <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl p-2.5">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>
                {saving
                  ? 'Saving...'
                  : isFirstRun
                    ? 'Save & Open sonuluckyapp'
                    : 'Save Profile'}
              </span>
            </button>

            {isFirstRun && (
              <button
                type="button"
                onClick={handleUseAppLogo}
                disabled={!isUsingCustomDp}
                className="w-full py-1.5 text-[11px] text-slate-400 hover:text-slate-200 disabled:opacity-40 flex items-center justify-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset DP to default sonuluckyapp logo</span>
              </button>
            )}
          </form>
        )}

        {!isFirstRun && !cropSourceUrl && (
          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-[42px] rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        )}
      </div>
    </div>
  );
}
