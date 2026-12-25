import React, { useState } from 'react';
import { Check, Download, Heart, ShieldCheck, X } from 'lucide-react';
import type { AppLanguage } from '../types.ts';

export const SUPPORT_QR_IMAGE_URL =
  '/assets/aistudio/Screenshot_2026-12-25-21-52-24-150_com.miui.gallery-edit_5d539911.jpg';

const SUPPORT_QR_FILENAME = 'sonulucky-phonepe-qr.jpg';

const SUPPORT_MESSAGE_HINGLISH =
  'Agar aapko sonulucky app chalane mein achha laga, toh aap apni khushi se jitna chahein support/payment kar sakte hain. Kisi par koi zabardasti nahi hai — agar payment nahi karna chahte toh koi dikkat nahi, poora app bilkul FREE mein chalaiye!';

interface SupportQrCardProps {
  lang?: AppLanguage;
  compact?: boolean;
}

export function SupportQrCard({ lang = 'hi', compact = false }: SupportQrCardProps) {
  const isHi = lang === 'hi';
  const [downloaded, setDownloaded] = useState(false);

  const handleDownloadClick = () => {
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 3000);
  };

  return (
    <div
      className={`rounded-3xl bg-[#0D1624] border border-emerald-500/30 shadow-2xl shadow-emerald-950/30 ${
        compact ? 'p-4 space-y-3.5' : 'p-5 sm:p-6 space-y-4'
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
            <Heart className="w-5 h-5 text-emerald-400 fill-emerald-400/30" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-white leading-tight">
              {isHi ? 'Support / खुशी से पेमेंट' : 'Support / Voluntary Tip'}
            </h3>
            <p className="text-[11px] font-semibold text-emerald-400 mt-0.5 truncate">
              PhonePe / UPI Scanner
            </p>
          </div>
        </div>
        <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-bold uppercase tracking-wide text-emerald-300">
          <ShieldCheck className="w-3 h-3" />
          <span>{isHi ? '100% फ्री' : '100% FREE'}</span>
        </span>
      </div>

      {/* Voluntary Message */}
      <p className="text-xs sm:text-[13px] leading-relaxed text-slate-200 bg-[#08101C] border border-slate-800/90 rounded-2xl p-3.5">
        {SUPPORT_MESSAGE_HINGLISH}
      </p>

      {/* Crisp High-Contrast PhonePe QR Scanner */}
      <div className="rounded-2xl bg-black border border-emerald-500/40 p-1.5 sm:p-2 shadow-inner flex flex-col items-center justify-center">
        <img
          src={SUPPORT_QR_IMAGE_URL}
          alt="PhonePe QR Code Scanner"
          className={`w-full ${
            compact ? 'max-w-[300px]' : 'max-w-[340px] sm:max-w-[380px]'
          } h-auto rounded-xl object-contain bg-black block`}
          loading="eager"
          decoding="sync"
        />
      </div>

      {/* Download QR / Save Scanner Button */}
      <div className="space-y-2">
        <a
          href={SUPPORT_QR_IMAGE_URL}
          download={SUPPORT_QR_FILENAME}
          onClick={handleDownloadClick}
          className="w-full min-h-[46px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-slate-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/60 transition-all cursor-pointer"
        >
          {downloaded ? (
            <>
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>{isHi ? 'QR सेव हो गया!' : 'QR Saved!'}</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4 stroke-[2.3]" />
              <span>
                {isHi
                  ? 'Download QR / Save Scanner'
                  : 'Download QR / Save Scanner'}
              </span>
            </>
          )}
        </a>
        <p className="text-center text-[11px] text-slate-400">
          {isHi
            ? 'मोबाइल में सेव करके किसी भी PhonePe / Google Pay / Paytm / UPI ऐप से स्कैन करें।'
            : 'Save to gallery & scan from PhonePe, Google Pay, Paytm, or any UPI app.'}
        </p>
      </div>
    </div>
  );
}

interface SupportQrModalProps {
  lang?: AppLanguage;
  onClose: () => void;
}

export function SupportQrModal({ lang = 'hi', onClose }: SupportQrModalProps) {
  const isHi = lang === 'hi';

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md my-auto relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close support dialog"
          className="absolute -top-3 -right-3 z-10 w-9 h-9 rounded-full bg-[#131F33] hover:bg-slate-700 border border-slate-600/80 text-slate-200 flex items-center justify-center shadow-lg cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <SupportQrCard lang={lang} />

        <button
          type="button"
          onClick={onClose}
          className="mt-3 w-full h-11 rounded-xl bg-[#11192A] hover:bg-[#19253C] border border-slate-700/80 text-slate-200 text-xs font-semibold cursor-pointer transition-colors"
        >
          {isHi
            ? 'अभी नहीं — Free में app चलाएँ'
            : 'Maybe Later — Continue Using Free'}
        </button>
      </div>
    </div>
  );
}
