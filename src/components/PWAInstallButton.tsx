import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, MoreVertical, Package, Share2, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../lib/usePWAInstall.ts';
import type { AppLanguage } from '../types.ts';

interface PWAInstallButtonProps {
  lang?: AppLanguage;
  variant?: 'compact' | 'full' | 'sidebar';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang = 'hi',
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);
  const isHi = lang === 'hi';

  if (isInstalled) {
    return null;
  }

  const rawOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const isPrivatePreviewHost =
    typeof window !== 'undefined' && /^ais-dev-/i.test(window.location.hostname);
  const shareUrl = isPrivatePreviewHost ? '' : rawOrigin;

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // fallback copy for restricted iframes/browsers
      try {
        const input = document.createElement('input');
        input.value = shareUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2200);
      } catch {
        // ignore
      }
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'sonuluckyapp',
          text: isHi
            ? 'sonuluckyapp को अपने मोबाइल में इंस्टॉल करें:'
            : 'Install sonuluckyapp on your mobile:',
          url: shareUrl,
        });
        return;
      } catch {
        // fall back to copy
      }
    }
    await handleCopyLink();
  };

  return (
    <>
      {variant === 'full' ? (
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => void handleInstallClick()}
            className="w-full min-h-[48px] rounded-xl bg-[#FF6B00] hover:bg-[#ff8533] text-white font-bold text-sm flex items-center justify-center gap-2.5 shadow-lg shadow-[#FF6B00]/20 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>
              {isHi ? 'मोबाइल में ऐप इंस्टॉल करें' : 'Install App on Mobile'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="w-full min-h-[40px] rounded-xl bg-[#182338] hover:bg-slate-700 border border-slate-700/80 text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400">
                  {isHi ? 'इंस्टॉल लिंक कॉपी हो गया!' : 'Install link copied!'}
                </span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  {isHi ? 'दूसरों के साथ इंस्टॉल लिंक शेयर करें' : 'Share Install Link'}
                </span>
              </>
            )}
          </button>
        </div>
      ) : variant === 'sidebar' ? (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          className="w-full py-2 rounded-lg bg-[#FF6B00] hover:bg-[#ff8533] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{isHi ? 'ऐप इंस्टॉल करें' : 'Install App'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          title={isHi ? 'मोबाइल में ऐप इंस्टॉल करें' : 'Install App on Mobile'}
          aria-label={isHi ? 'मोबाइल में ऐप इंस्टॉल करें' : 'Install App on Mobile'}
          className="min-h-[36px] px-2.5 sm:px-3 rounded-xl bg-[#FF6B00] hover:bg-[#ff8533] text-white text-[11px] font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{isHi ? 'इंस्टॉल' : 'Install'}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-2xl bg-[#11192A] border border-slate-700 p-5 shadow-2xl space-y-4 text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="sonuluckyapp"
                  className="w-11 h-11 rounded-xl border border-slate-700 shrink-0"
                />
                <div>
                  <h3 className="text-base font-bold text-white">
                    {isHi ? 'मोबाइल में इंस्टॉल करें' : 'Install sonuluckyapp'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {isIOS
                      ? isHi
                        ? 'iPhone / iPad (Safari)'
                        : 'iPhone / iPad (Safari)'
                      : isHi
                        ? 'Android मोबाइल (Chrome)'
                        : 'Android Mobile (Chrome)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-slate-200 bg-[#0B1220] border border-slate-800 rounded-xl p-3.5">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#FF6B00]/20 text-[#FF6B00] font-bold flex items-center justify-center shrink-0 text-[11px]">
                    1
                  </span>
                  <span>
                    {isHi
                      ? 'Safari में नीचे दिए गए Share बटन पर टैप करें।'
                      : 'Tap the Share button in the Safari toolbar.'}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#FF6B00]/20 text-[#FF6B00] font-bold flex items-center justify-center shrink-0 text-[11px]">
                    2
                  </span>
                  <span>
                    {isHi
                      ? 'नीचे स्क्रॉल करके "Add to Home Screen" चुनें।'
                      : 'Scroll down and tap "Add to Home Screen".'}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#FF6B00]/20 text-[#FF6B00] font-bold flex items-center justify-center shrink-0 text-[11px]">
                    3
                  </span>
                  <span>
                    {isHi
                      ? 'ऊपर "Add" दबाएँ — ऐप होम स्क्रीन पर आ जाएगा!'
                      : 'Tap "Add" — the app icon will appear on your home screen.'}
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-slate-200 bg-[#0B1220] border border-slate-800 rounded-xl p-3.5">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#FF6B00]/20 text-[#FF6B00] font-bold flex items-center justify-center shrink-0 text-[11px]">
                    1
                  </span>
                  <span className="flex items-center gap-1 flex-wrap">
                    {isHi ? 'इस लिंक को Chrome में खोलें और ऊपर दाईं ओर' : 'Open this link in Chrome and tap the'}
                    <MoreVertical className="w-3.5 h-3.5 inline text-[#FF6B00]" />
                    {isHi ? 'तीन डॉट पर टैप करें।' : 'menu icon.'}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#FF6B00]/20 text-[#FF6B00] font-bold flex items-center justify-center shrink-0 text-[11px]">
                    2
                  </span>
                  <span>
                    {isHi
                      ? '"Install app" या "Add to Home screen" चुनें।'
                      : 'Tap "Install app" or "Add to Home screen".'}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#FF6B00]/20 text-[#FF6B00] font-bold flex items-center justify-center shrink-0 text-[11px]">
                    3
                  </span>
                  <span className="flex items-center gap-1 flex-wrap">
                    <Smartphone className="w-3.5 h-3.5 inline text-emerald-400" />
                    {isHi
                      ? '"Install" दबाएँ — असली ऐप की तरह मोबाइल में खुल जाएगा।'
                      : 'Confirm "Install" — it launches full screen like a native app.'}
                  </span>
                </li>
              </ol>
            )}

            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-slate-400">
                {isHi ? 'सभी के लिए इंस्टॉल लिंक:' : 'Install link for everyone:'}
              </p>
              {isPrivatePreviewHost ? (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-3 text-[11px] leading-relaxed text-amber-200">
                  {isHi
                    ? 'यह अभी private preview स्क्रीन (ais-dev) है — मोबाइल Chrome में सीधा इंस्टॉल करने या APK बनाने के लिए पहले ऐप को Publish करके पब्लिक लिंक खोलें।'
                    : 'You are viewing a private preview (ais-dev). Publish the app first and open its public URL in Chrome to install directly or generate an APK.'}
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl bg-[#0B1220] border border-slate-700/80 p-2">
                  <span className="flex-1 text-[11px] font-mono text-emerald-300 truncate px-1">
                    {shareUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyLink()}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? (isHi ? 'कॉपी!' : 'Copied!') : (isHi ? 'कॉपी' : 'Copy')}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-xl bg-[#0B1220] border border-sky-500/30 p-3 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-300">
                <Package className="w-4 h-4 shrink-0" />
                <span>
                  {isHi ? 'Android APK फाइल बनाएँ (PWABuilder)' : 'Build Android APK (PWABuilder)'}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-300">
                {isHi
                  ? '1) Publish किया हुआ पब्लिक लिंक कॉपी करें → 2) PWABuilder में पेस्ट करें → 3) Package for Stores → Android से installable APK डाउनलोड करें।'
                  : '1) Copy your published public URL → 2) Paste it in PWABuilder → 3) Click Package for Stores → Android to download an installable APK.'}
              </p>
              <a
                href="https://www.pwabuilder.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[38px] rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>{isHi ? 'PWABuilder APK टूल खोलें' : 'Open PWABuilder APK Maker'}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="min-h-[40px] rounded-xl bg-[#FF6B00] hover:bg-[#ff8533] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{isHi ? 'शेयर करें' : 'Share Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                {isHi ? 'बंद करें' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
