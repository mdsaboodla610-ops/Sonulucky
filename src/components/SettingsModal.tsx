import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Languages,
  Loader2,
  Lock,
  LogOut,
  Package,
  Phone,
  QrCode,
  Shield,
  ShieldCheck,
  Store,
  Unlock,
  User as UserIcon,
  X,
} from 'lucide-react';
import { getStrings } from '../lib/i18n.ts';
import { apiFetch, getAuthToken } from '../lib/api.ts';
import { SupportQrCard } from './SupportQrCard.tsx';
import type { AppLanguage, User, UserSettings } from '../types.ts';

const CONNECT_APP_LOGO = '/src/assets/images/connect_logo_full_1795642422501.jpg';

export type GlobalSettingsSectionId = 'account' | 'support_qr' | 'language' | 'security' | 'owner_release';

interface OwnerReleaseInfo {
  appName: string;
  packageId: string;
  versionName: string;
  versionCode: number;
  displayMode: string;
  shortDescription: string;
  fullDescription: string;
  publicBaseUrl: string;
  privacyUrl: string;
  termsUrl: string;
  privacyText?: string;
  termsText?: string;
  privacyHtml?: string;
  termsHtml?: string;
  icon512Url: string;
  sections: Array<{ id: string; name: string; status: string }>;
  permissions: Array<{ name: string; reason: string }>;
  freeStores: Array<{ name: string; url: string; note: string }>;
  screenshots?: Array<{ label: string; url: string; file: string }>;
}

interface SettingsModalProps {
  user: User;
  settings: UserSettings;
  lang: AppLanguage;
  activeSection?: GlobalSettingsSectionId;
  onSectionChange?: (next: GlobalSettingsSectionId) => void;
  onChangeLanguage: (next: AppLanguage) => void;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  onOpenProfileModal: () => void;
  onLogout: () => void;
}

function ToggleRow({
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#131C2D] border border-slate-800/80 p-3.5">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-white">{label}</p>
        <p className="text-xs text-slate-400 mt-0.5">{description}</p>
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(!checked)}
        aria-pressed={checked}
        className={`w-12 h-6.5 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer disabled:opacity-50 ${
          checked ? 'bg-emerald-500' : 'bg-slate-700'
        }`}
      >
        <span
          className={`block w-5.5 h-5.5 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-5.5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

export default function SettingsModal({
  user,
  settings,
  lang,
  activeSection,
  onSectionChange,
  onChangeLanguage,
  onClose,
  onUpdateSettings,
  onOpenProfileModal,
  onLogout,
}: SettingsModalProps) {
  const isHi = lang === 'hi';
  const t = getStrings(lang);
  const isOwner = Boolean(user.isOwner);
  const [internalSection, setInternalSection] = useState<GlobalSettingsSectionId>('account');
  const section = activeSection ?? internalSection;
  const setSection = (next: GlobalSettingsSectionId) => {
    setInternalSection(next);
    onSectionChange?.(next);
  };
  const [copiedId, setCopiedId] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [releaseInfo, setReleaseInfo] = useState<OwnerReleaseInfo | null>(null);
  const [loadingRelease, setLoadingRelease] = useState(false);
  const [downloadingZipMode, setDownloadingZipMode] = useState<'full' | 'lite' | null>(null);
  const [exportSuccessMsg, setExportSuccessMsg] = useState<string | null>(null);
  const [releaseError, setReleaseError] = useState<string | null>(null);
  const [viewingPolicy, setViewingPolicy] = useState<'privacy' | 'terms' | null>(null);

  const uniqueAccountId =
    user.accountId || `SL-${user.id.replace(/[^a-zA-Z0-9]/g, '').slice(-8).toUpperCase()}`;

  useEffect(() => {
    if (!isOwner && section === 'owner_release') {
      setSection('account');
    }
  }, [isOwner, section]);

  useEffect(() => {
    if (!isOwner || section !== 'owner_release' || releaseInfo) return;
    let active = true;
    setLoadingRelease(true);
    setReleaseError(null);
    apiFetch<OwnerReleaseInfo>('/api/owner/release-info')
      .then((info) => {
        if (active) setReleaseInfo(info);
      })
      .catch((err: any) => {
        if (active) setReleaseError(err?.message || 'Could not load private release info.');
      })
      .finally(() => {
        if (active) setLoadingRelease(false);
      });
    return () => {
      active = false;
    };
  }, [isOwner, section, releaseInfo]);

  const handleCopyText = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const downloadTextFile = (filename: string, content: string, mime = 'text/html;charset=utf-8') => {
    const blob = new Blob([content], { type: mime });
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  };

  const handleDownloadExportZip = async (mode: 'full' | 'lite' = 'full') => {
    if (!isOwner || downloadingZipMode) return;
    setDownloadingZipMode(mode);
    setReleaseError(null);
    setExportSuccessMsg(null);
    try {
      const token = getAuthToken();
      const headers = new Headers();
      if (token) headers.set('Authorization', `Bearer ${token}`);
      headers.set('X-Requested-With', 'XMLHttpRequest');
      const res = await fetch(`/api/owner/export-package?mode=${mode}`, {
        method: 'GET',
        headers,
        credentials: 'include',
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || `Export failed (${res.status})`);
      }
      const actualMode = res.headers.get('X-Export-Mode') || mode;
      const blob = await res.blob();
      const sizeMb = (blob.size / (1024 * 1024)).toFixed(1);
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      const suffix = actualMode === 'lite' ? 'lite-apk-source' : 'apk-ready-source';
      a.download = `${releaseInfo?.appName || 'SonuLucky'}-v${releaseInfo?.versionName || '2.1.0'}-${suffix}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      setExportSuccessMsg(
        isHi
          ? `ZIP डाउनलोड शुरू हो गया (${sizeMb} MB · ${actualMode === 'lite' ? 'Fast Lite' : 'Full Source'})`
          : `ZIP downloaded (${sizeMb} MB · ${actualMode === 'lite' ? 'Fast Lite' : 'Full Source'})`
      );
    } catch (err: any) {
      setReleaseError(err?.message || 'Could not download export ZIP.');
    } finally {
      setDownloadingZipMode(null);
    }
  };

  const navItems: Array<{
    id: GlobalSettingsSectionId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'account', label: isHi ? 'प्रोफ़ाइल और अकाउंट' : 'Account & Profile', icon: UserIcon },
    { id: 'support_qr', label: isHi ? 'Support / QR स्कैनर' : 'Support / QR Scanner', icon: QrCode },
    { id: 'language', label: isHi ? 'भाषा और ऐप लॉक' : 'Language & App Lock', icon: Languages },
    { id: 'security', label: isHi ? 'सुरक्षा और लॉगआउट' : 'Security & Session', icon: Shield },
    // Strictly visible ONLY to verified owner Gmail / mobile account
    ...(isOwner
      ? [
          {
            id: 'owner_release' as const,
            label: isHi ? 'APK और रिलीज़' : 'APK & Release',
            icon: Package,
          },
        ]
      : []),
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-3xl max-h-[86vh] rounded-3xl bg-[#0B1220] border border-slate-800 flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3 bg-[#0E1626]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
              {settings.featureLockProtected ? (
                <Lock className="w-4 h-4" />
              ) : (
                <Unlock className="w-4 h-4" />
              )}
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                <span>{t.settingsTitle}</span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                    settings.featureLockProtected
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                      : 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                  }`}
                >
                  {settings.featureLockProtected ? t.settingsLocked : t.settingsUnlocked}
                </span>
              </h2>
              <p className="text-[11px] text-slate-400">
                {isHi
                  ? 'ग्लोबल अकाउंट और भाषा सेटिंग्स · हर सेक्शन की सेटिंग उसके अंदर ⚙️ पर है'
                  : 'Global Account & Language · Section-specific settings live inside each tab ⚙️'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-400 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
          {/* Sidebar */}
          <nav className="md:w-60 shrink-0 border-b md:border-b-0 md:border-r border-slate-800 p-2.5 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto bg-[#0D1524]">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-emerald-500 text-slate-950'
                      : item.id === 'owner_release'
                        ? 'text-amber-300 hover:bg-amber-500/15 border border-amber-500/30'
                        : 'text-slate-300 hover:bg-[#152036] hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Content Panel */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {section === 'account' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-[#131C2D] border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <img
                      src={user.avatarUrl || CONNECT_APP_LOGO}
                      alt={user.displayName}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-2xl object-cover border border-emerald-500/40 bg-[#09111E] shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-base font-bold text-white truncate">{user.displayName}</p>
                      <p className="text-xs text-emerald-400 font-mono truncate flex items-center gap-1.5 mt-0.5">
                        <Phone className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{user.phone || user.email}</span>
                      </p>
                      <div className="flex items-center gap-2 mt-1.5">
                        <span className="text-[11px] font-mono font-bold text-sky-300 bg-sky-500/10 border border-sky-500/30 px-2 py-0.5 rounded-md">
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
                        >
                          {copiedId ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedId ? (isHi ? 'कॉपी हुआ' : 'Copied') : isHi ? 'कॉपी' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenProfileModal();
                    }}
                    className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer shrink-0"
                  >
                    {isHi ? 'नाम और DP बदलें' : 'Edit Name & DP'}
                  </button>
                </div>

                <div className="rounded-2xl bg-[#131C2D] border border-slate-800 p-4 space-y-2">
                  <p className="text-xs font-bold text-white">
                    {isHi
                      ? 'Movies, MP3 Music और Saved History — एक ही ऐप में'
                      : 'Movies, MP3 Music & Saved History — Together in One App'}
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {isHi
                      ? 'आपका सारा डेटा और वॉच हिस्ट्री आपके निजी लॉगिन अकाउंट में सुरक्षित रहती है।'
                      : 'Your activity, watchlist, and playback resume history remain private to your signed-in account.'}
                  </p>
                </div>
              </div>
            )}

            {section === 'support_qr' && (
              <SupportQrCard lang={lang} />
            )}

            {section === 'owner_release' && isOwner && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-gradient-to-br from-emerald-500/15 via-[#131C2D] to-amber-500/10 border border-emerald-500/35 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <img
                        src="/pwa-512x512.png"
                        alt="SonuLucky"
                        className="w-12 h-12 rounded-2xl border border-emerald-500/40 object-cover shrink-0 bg-[#090F1A]"
                      />
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-white flex items-center gap-2 flex-wrap">
                          <span>{releaseInfo?.appName || 'SonuLucky'}</span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/40">
                            {isHi ? 'ओनर प्राइवेट' : 'Owner Only'}
                          </span>
                        </h3>
                        <p className="text-[11px] font-mono text-emerald-300 mt-0.5 truncate">
                          {releaseInfo?.packageId || 'com.sonulucky.app'} · v{releaseInfo?.versionName || '2.1.0'} (build {releaseInfo?.versionCode || 4})
                        </p>
                        <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                          {isHi
                            ? 'यह प्राइवेट सेक्शन केवल आपके वेरिफ़ाइड अकाउंट पर दिखता है। क्लीन ZIP में कोई पासवर्ड, .env, या निजी डेटा शामिल नहीं होता।'
                            : 'This private panel is visible strictly to your verified owner account. The exported ZIP excludes secrets, .env files, and private user data.'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {releaseError && (
                    <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                      {releaseError}
                    </p>
                  )}

                  {exportSuccessMsg && (
                    <p className="text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-500/35 rounded-xl px-3 py-2 flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{exportSuccessMsg}</span>
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={Boolean(downloadingZipMode)}
                      onClick={() => void handleDownloadExportZip('lite')}
                      className="min-h-[42px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      {downloadingZipMode === 'lite' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      <span>
                        {downloadingZipMode === 'lite'
                          ? isHi
                            ? 'ZIP तैयार हो रही है...'
                            : 'Preparing ZIP...'
                          : isHi
                            ? 'Fast APK-Ready ZIP (Code + Kit)'
                            : 'Fast APK-Ready ZIP (Code + Kit)'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(downloadingZipMode)}
                      onClick={() => void handleDownloadExportZip('full')}
                      className="min-h-[42px] px-3.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 disabled:opacity-60 border border-sky-500/40 text-sky-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      {downloadingZipMode === 'full' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>{isHi ? 'Full Source + Media ZIP' : 'Full Source + Media ZIP'}</span>
                    </button>

                    <a
                      href="/pwa-512x512.png"
                      download="SonuLucky-icon-512x512.png"
                      className="min-h-[42px] px-3.5 rounded-xl bg-[#1A253A] hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>512×512 Icon</span>
                    </a>

                    <a
                      href="/pwa-maskable-512x512.png"
                      download="SonuLucky-icon-maskable-512x512.png"
                      className="min-h-[42px] px-3.5 rounded-xl bg-[#1A253A] hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Maskable Icon</span>
                    </a>
                  </div>

                  <p className="text-[11px] text-emerald-200/90 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3 py-2 leading-relaxed">
                    {isHi
                      ? 'Fresh v2.1.0 (build 4) ZIP में clean source, Capacitor config, Android hardware Back + immersive MainActivity, Privacy/Terms HTML, icons, screenshots और auto-signed APK + AAB GitHub Actions workflow शामिल है।'
                      : 'Fresh v2.1.0 (build 4) ZIP includes clean source, Capacitor config, hardware Back + immersive MainActivity, Privacy/Terms HTML, icons, screenshots, and a GitHub Actions workflow to compile fresh signed .apk & .aab builds.'}
                  </p>
                </div>

                {loadingRelease ? (
                  <div className="rounded-2xl bg-[#131C2D] border border-slate-800 p-6 flex items-center justify-center gap-2 text-xs text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                    <span>{isHi ? 'रिलीज़ पैकेज लोड हो रहा है...' : 'Loading release kit...'}</span>
                  </div>
                ) : (
                  <>
                    {/* Standalone Privacy Policy & Terms (No 403 ais-dev links) */}
                    {releaseInfo && (
                      <div className="rounded-2xl bg-[#131C2D] border border-slate-800 p-4 space-y-2.5">
                        <div>
                          <p className="text-xs font-bold text-white">
                            {isHi ? 'Privacy Policy, Terms और Store विवरण (403-फ्री)' : 'Privacy Policy, Terms & Store Listing (No 403)'}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {isHi
                              ? 'सीधे ऐप में पढ़ें, HTML डाउनलोड करें, या पूरा टेक्स्ट कॉपी करें — कोई प्राइवेट preview URL नहीं।'
                              : 'Read in-app, download standalone HTML files for free hosting, or copy plain text directly.'}
                          </p>
                        </div>

                        {[
                          {
                            key: 'privacy' as const,
                            label: 'Privacy Policy (privacy.html)',
                            path: releaseInfo.privacyUrl || '/privacy.html',
                            text: releaseInfo.privacyText || '',
                            html: releaseInfo.privacyHtml || '',
                            fileName: 'SonuLucky-privacy-policy.html',
                          },
                          {
                            key: 'terms' as const,
                            label: 'Terms of Service (terms.html)',
                            path: releaseInfo.termsUrl || '/terms.html',
                            text: releaseInfo.termsText || '',
                            html: releaseInfo.termsHtml || '',
                            fileName: 'SonuLucky-terms-of-service.html',
                          },
                        ].map((doc) => (
                          <div
                            key={doc.key}
                            className="rounded-xl bg-[#0D1524] border border-slate-800/80 p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-white truncate">{doc.label}</p>
                                <p className="text-[11px] font-mono text-emerald-400 truncate">{doc.path}</p>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => setViewingPolicy(viewingPolicy === doc.key ? null : doc.key)}
                                className="h-8 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-[11px] font-semibold text-emerald-300 cursor-pointer"
                              >
                                {viewingPolicy === doc.key
                                  ? isHi ? 'छुपाएँ' : 'Hide'
                                  : isHi ? 'यहीं पढ़ें' : 'Read In-App'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (doc.html) {
                                    downloadTextFile(doc.fileName, doc.html);
                                  } else {
                                    window.location.href = doc.path;
                                  }
                                }}
                                className="h-8 px-2.5 rounded-lg bg-[#1A253A] hover:bg-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                <span>{isHi ? 'HTML सेव करें' : 'Download HTML'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyText(`${doc.key}-text`, doc.text || doc.path)}
                                className="h-8 px-2.5 rounded-lg bg-[#1A253A] hover:bg-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
                              >
                                {copiedKey === `${doc.key}-text` ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>
                                  {copiedKey === `${doc.key}-text`
                                    ? isHi ? 'कॉपी हुआ' : 'Copied'
                                    : isHi ? 'टेक्स्ट कॉपी' : 'Copy Text'}
                                </span>
                              </button>
                            </div>
                            {viewingPolicy === doc.key && (
                              <pre className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap text-[11px] leading-relaxed text-slate-200 bg-[#080E18] border border-slate-800 rounded-xl p-3 font-sans">
                                {doc.text || 'Open privacy.html / terms.html inside the downloaded ZIP.'}
                              </pre>
                            )}
                          </div>
                        ))}

                        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0D1524] border border-slate-800/80 px-3 py-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] font-semibold text-slate-400 uppercase">Short Description</p>
                            <p className="text-xs text-sky-300 truncate">{releaseInfo.shortDescription}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyText('short', releaseInfo.shortDescription)}
                            className="h-8 px-2.5 rounded-lg bg-[#1A253A] hover:bg-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            {copiedKey === 'short' ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedKey === 'short' ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCopyText('full', releaseInfo.fullDescription)}
                          className="w-full py-2 rounded-xl bg-[#1A253A] hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {copiedKey === 'full' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {copiedKey === 'full'
                              ? 'Full Description Copied'
                              : isHi
                                ? 'पूरा स्टोर विवरण कॉपी करें'
                                : 'Copy Full Store Description'}
                          </span>
                        </button>
                      </div>
                    )}

                    {/* Store Screenshots Download Strip */}
                    {releaseInfo?.screenshots && releaseInfo.screenshots.length > 0 && (
                      <div className="rounded-2xl bg-[#131C2D] border border-slate-800 p-4 space-y-2.5">
                        <p className="text-xs font-bold text-white">
                          {isHi ? 'फ्री स्टोर स्क्रीनशॉट्स (डाउनलोड के लिए तैयार):' : 'Clean Store Screenshots (Ready to Upload):'}
                        </p>
                        <div className="grid grid-cols-3 gap-2.5">
                          {releaseInfo.screenshots.map((shot) => (
                            <a
                              key={shot.file}
                              href={shot.url}
                              download={`SonuLucky-${shot.file}`}
                              className="group rounded-xl overflow-hidden bg-[#0D1524] border border-slate-800 hover:border-emerald-500/60 transition-colors flex flex-col"
                            >
                              <div className="aspect-[9/16] overflow-hidden bg-black">
                                <img
                                  src={shot.url}
                                  alt={shot.label}
                                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                                />
                              </div>
                              <div className="px-2 py-1.5 flex items-center justify-between gap-1">
                                <span className="text-[10px] font-medium text-slate-200 truncate">{shot.label}</span>
                                <Download className="w-3 h-3 text-emerald-400 shrink-0" />
                              </div>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Included Sections Checklist */}
                    {releaseInfo && (
                      <div className="rounded-2xl bg-[#131C2D] border border-slate-800 p-4 space-y-2.5">
                        <p className="text-xs font-bold text-white">
                          {isHi ? 'ZIP में शामिल सभी क्लीन सेक्शन:' : 'Clean Sections Included in Export:'}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {releaseInfo.sections.map((s) => (
                            <div
                              key={s.id}
                              className="flex items-start gap-2 rounded-xl bg-[#0D1524] border border-slate-800/80 px-3 py-2"
                            >
                              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-white truncate">{s.name}</p>
                                <p className="text-[10px] text-slate-400 truncate">{s.status}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Free Android Stores (No Play Store Fee) */}
                    {releaseInfo && (
                      <div className="rounded-2xl bg-[#131C2D] border border-slate-800 p-4 space-y-2.5">
                        <p className="text-xs font-bold text-white flex items-center gap-1.5">
                          <Store className="w-4 h-4 text-emerald-400" />
                          <span>
                            {isHi ? 'फ्री APK स्टोर्स (बिना Play Store फ़ीस):' : 'Free Android APK Stores (₹0 Fee):'}
                          </span>
                        </p>
                        <div className="space-y-2">
                          {releaseInfo.freeStores.map((st) => (
                            <a
                              key={st.name}
                              href={st.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between gap-3 rounded-xl bg-[#0D1524] hover:bg-[#17233B] border border-slate-800 px-3 py-2.5 transition-colors"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-emerald-300 truncate">{st.name}</p>
                                <p className="text-[11px] text-slate-400 truncate">{st.note}</p>
                              </div>
                              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Permissions & Safety Summary */}
                    {releaseInfo && (
                      <div className="rounded-2xl bg-[#131C2D] border border-slate-800 p-4 space-y-2">
                        <p className="text-xs font-bold text-white flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-emerald-400" />
                          <span>
                            {isHi ? 'ज़रूरी Android परमिशन व सुरक्षा' : 'Minimal Android Permissions & Safety'}
                          </span>
                        </p>
                        <ul className="space-y-1 text-[11px] text-slate-300">
                          {releaseInfo.permissions.map((p) => (
                            <li key={p.name} className="truncate">
                              <span className="font-mono text-sky-300">{p.name.replace('android.permission.', '')}</span>
                              <span className="text-slate-500"> — </span>
                              <span>{p.reason}</span>
                            </li>
                          ))}
                        </ul>
                        <p className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2 mt-2">
                          {isHi
                            ? 'ZIP के अंदर Capacitor, TWA manifest, Store Listing, Privacy/Terms HTML, 512×512 आइकन, और GitHub Actions APK बिल्ड वर्कफ़्लो तैयार हैं — अपनी निजी keystore से signed .apk / .aab बनाएँ।'
                            : 'The ZIP includes Capacitor config, TWA manifest, Store Listing, Privacy/Terms HTML, 512×512 icons, and a free GitHub Actions workflow to compile and sign your .apk / .aab using your private keystore.'}
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {section === 'language' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-[#131C2D] border border-slate-800 p-4 space-y-3">
                  <div>
                    <p className="text-sm font-semibold text-white">{t.languageLabel}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{t.languageDesc}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => onChangeLanguage('en')}
                      className={`min-h-[44px] py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        lang === 'en'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-[#1A253A] text-slate-300 hover:text-white'
                      }`}
                    >
                      {t.englishName}
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeLanguage('hi')}
                      className={`min-h-[44px] py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        lang === 'hi'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-[#1A253A] text-slate-300 hover:text-white'
                      }`}
                    >
                      {t.hindiName}
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/35 p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-white flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-emerald-400" />
                      <span>
                        {isHi ? 'मास्टर ऐप और फ़ीचर लॉक' : 'Master App & Feature Lock'}
                      </span>
                    </p>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {isHi
                        ? 'बिना आपकी अनुमति के सेटिंग्स में बदलाव से सुरक्षा'
                        : 'Protects sonuluckyapp settings against accidental edits'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void onUpdateSettings({
                        featureLockProtected: !settings.featureLockProtected,
                      })
                    }
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 ${
                      settings.featureLockProtected
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>
                      {settings.featureLockProtected
                        ? isHi
                          ? 'लॉक है'
                          : 'Locked'
                        : isHi
                          ? 'लॉक करें'
                          : 'Lock Now'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {section === 'security' && (
              <div className="space-y-3">
                <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 text-xs text-emerald-200 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    {isHi
                      ? 'मोबाइल नंबर से एक बार लॉगिन — स्थायी 1-साल सेशन (सिर्फ Sign Out या अनइंस्टॉल पर दोबारा लॉगिन माँगेगा)।'
                      : 'One-time mobile login — persistent 1-year session (only asks again on Sign Out or reinstall).'}
                  </span>
                </div>

                <ToggleRow
                  label={isHi ? 'एंटी-हैकिंग शील्ड' : 'Anti-Hacking Shield'}
                  description={
                    isHi
                      ? 'संदिग्ध अनधिकृत अनुरोधों को तुरंत ब्लॉक रखें'
                      : 'Block suspicious cross-origin actions and enforce strict session tokens'
                  }
                  checked={settings.antiHackingShield}
                  onChange={(v) => void onUpdateSettings({ antiHackingShield: v })}
                />
                <ToggleRow
                  label={isHi ? 'लॉगिन सुरक्षा अलर्ट' : 'Mobile Sign-In Alerts'}
                  description={
                    isHi
                      ? 'नए सेशन की शुरुआत पर सुरक्षा सूचना दिखाएँ'
                      : 'Show security alerts when a new mobile session begins'
                  }
                  checked={settings.loginAlerts}
                  onChange={(v) => void onUpdateSettings({ loginAlerts: v })}
                />
                <ToggleRow
                  label={isHi ? 'ऐप सेशन लॉक' : 'App Session Lock'}
                  description={
                    isHi
                      ? 'संवेदनशील अकाउंट बदलावों के लिए सेशन सत्यापन अनिवार्य करें'
                      : 'Require active session verification for sensitive account actions'
                  }
                  checked={settings.appLockEnabled}
                  onChange={(v) => void onUpdateSettings({ appLockEnabled: v })}
                />

                <div className="rounded-2xl bg-[#131C2D] border border-slate-800 p-4 space-y-3">
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={onLogout}
                      className="px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>{t.logout}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
