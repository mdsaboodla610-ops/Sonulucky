import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Globe,
  Languages,
  Lock,
  Phone,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import { ALL_COUNTRIES, type CountryCodeItem } from '../lib/countries.ts';
import { getSavedAppLanguage, saveAppLanguage } from '../lib/i18n.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import type { AppLanguage, User } from '../types.ts';

const CONNECT_APP_LOGO = '/src/assets/images/connect_logo_full_1795642422501.jpg';

interface MobileLoginScreenProps {
  onSuccess: (user: User, isNewUser: boolean) => void;
}

export default function MobileLoginScreen({ onSuccess }: MobileLoginScreenProps) {
  const [lang, setLang] = useState<AppLanguage>(() => getSavedAppLanguage());
  const isHi = lang === 'hi';

  const [selectedCountry, setSelectedCountry] = useState<CountryCodeItem>(ALL_COUNTRIES[0]);
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');

  const [localNumber, setLocalNumber] = useState('');
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [autoOtpCode, setAutoOtpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const timersRef = useRef<number[]>([]);
  const lastAutoRequestedRef = useRef<string>('');

  const clearTimers = () => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return ALL_COUNTRIES;
    return ALL_COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.dial.includes(q) ||
        c.iso.toLowerCase().includes(q)
    );
  }, [countrySearch]);

  const toggleLang = (next: AppLanguage) => {
    setLang(next);
    saveAppLanguage(next);
  };

  const verifyOtpNow = async (dial: string, digits: string, code: string) => {
    setLoading(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ token: string; user: User; isNewUser: boolean }>(
        '/api/auth/phone/verify-otp',
        {
          method: 'POST',
          body: JSON.stringify({
            dialCode: dial,
            localNumber: digits,
            otp: code,
          }),
        }
      );
      setAuthToken(res.token);
      onSuccess(res.user, res.isNewUser);
    } catch (err: any) {
      setNotice(
        err?.message ||
          (isHi
            ? 'कृपया सही 6 अंकों का कोड जांचें और दोबारा प्रयास करें।'
            : 'Please check the 6-digit code and try again.')
      );
    } finally {
      setLoading(false);
    }
  };

  const startAutoOtpFlow = async (dial: string, rawDigits: string) => {
    const digits = rawDigits.replace(/\D/g, '');
    if (dial === '+91') {
      if (digits.length !== 10 || !/^[6-9]\d{9}$/.test(digits)) {
        setNotice(
          isHi
            ? 'कृपया 10 अंकों का सही मोबाइल नंबर डालें (6, 7, 8, या 9 से शुरू)।'
            : 'Please enter a valid 10-digit mobile number starting with 6-9.'
        );
        return;
      }
    } else if (digits.length < 7 || digits.length > 14) {
      setNotice(
        isHi ? 'कृपया सही मोबाइल नंबर डालें।' : 'Please enter a valid mobile number.'
      );
      return;
    }

    clearTimers();
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; fullPhone: string; autoOtp: string }>(
        '/api/auth/phone/request-otp',
        {
          method: 'POST',
          body: JSON.stringify({
            dialCode: dial,
            localNumber: digits,
          }),
        }
      );
      const code = String(res.autoOtp || '').slice(0, 6);
      setAutoOtpCode(code);
      setOtpDigits(['', '', '', '', '', '']);
      setStep('otp');
      setLoading(false);

      // Smoothly auto-fill all 6 OTP digits and sign in automatically
      for (let i = 0; i < 6; i++) {
        const t = window.setTimeout(() => {
          setOtpDigits((prev) => {
            const next = [...prev];
            next[i] = code[i] || '';
            return next;
          });
        }, 140 * (i + 1));
        timersRef.current.push(t);
      }

      const verifyTimer = window.setTimeout(() => {
        void verifyOtpNow(dial, digits, code);
      }, 140 * 6 + 300);
      timersRef.current.push(verifyTimer);
    } catch (err: any) {
      setLoading(false);
      setNotice(
        err?.message ||
          (isHi
            ? 'कृपया अपना सही मोबाइल नंबर जांचें।'
            : 'Please check your mobile number and try again.')
      );
    }
  };

  const handleNumberChange = (val: string) => {
    const onlyDigits = val.replace(/\D/g, '');
    setLocalNumber(onlyDigits);
    if (notice) setNotice(null);

    // Automatically request & fill OTP once a complete valid Indian 10-digit number is entered
    if (
      selectedCountry.dial === '+91' &&
      onlyDigits.length === 10 &&
      /^[6-9]\d{9}$/.test(onlyDigits) &&
      !/^(\d)\1+$/.test(onlyDigits)
    ) {
      const key = `${selectedCountry.dial}:${onlyDigits}`;
      if (lastAutoRequestedRef.current !== key) {
        lastAutoRequestedRef.current = key;
        const t = window.setTimeout(() => {
          void startAutoOtpFlow(selectedCountry.dial, onlyDigits);
        }, 350);
        timersRef.current.push(t);
      }
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 'phone') {
      void startAutoOtpFlow(selectedCountry.dial, localNumber);
    } else {
      const joined = otpDigits.join('');
      if (joined.length === 6) {
        void verifyOtpNow(selectedCountry.dial, localNumber, joined);
      } else {
        setNotice(
          isHi ? 'कृपया 6 अंकों का OTP पूरा करें।' : 'Please complete the 6-digit OTP.'
        );
      }
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#090F1A] text-slate-100 flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-md space-y-6">
        {/* Language Toggle */}
        <div className="flex justify-end">
          <div className="flex items-center rounded-xl bg-[#11192A] border border-slate-700/80 p-0.5">
            <button
              type="button"
              onClick={() => toggleLang('en')}
              className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                lang === 'en' ? 'bg-[#FF6B00] text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => toggleLang('hi')}
              className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                lang === 'hi' ? 'bg-[#FF6B00] text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Languages className="w-3 h-3" />
              <span>हिंदी</span>
            </button>
          </div>
        </div>

        {/* Brand Card */}
        <div className="text-center space-y-3">
          <div className="mx-auto w-20 h-20 rounded-3xl overflow-hidden border border-[#FF6B00]/40 shadow-xl shadow-[#FF6B00]/20 bg-[#0D1627]">
            <img
              src={CONNECT_APP_LOGO}
              alt="sonuluckyapp"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">sonuluckyapp</h1>
            <p className="text-xs text-emerald-400 font-semibold mt-1">
              {isHi
                ? 'मोबाइल नंबर डालें — OTP अपने आप भरकर लॉगिन हो जाएगा'
                : 'Enter mobile number — Auto-OTP verifies & signs you in'}
            </p>
          </div>
        </div>

        {/* Auth Card */}
        <div className="rounded-3xl bg-[#11192A] border border-slate-800/90 shadow-2xl p-6 space-y-5">
          <form onSubmit={handleFormSubmit} className="space-y-4">
            {step === 'phone' ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="mobile-number-input"
                  className="block text-xs font-semibold text-slate-300"
                >
                  {isHi ? 'देश और मोबाइल नंबर चुनें' : 'Country & Mobile Number'}
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCountrySearch('');
                      setShowCountryPicker(true);
                    }}
                    className="min-h-[50px] rounded-xl bg-[#0B1220] hover:bg-slate-800 border border-slate-700/90 px-2.5 text-sm font-semibold text-white flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                    aria-label="Select country code"
                  >
                    <span className="text-base leading-none">{selectedCountry.flag}</span>
                    <span className="font-mono text-xs">{selectedCountry.dial}</span>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  </button>

                  <div className="relative flex-1 min-w-0">
                    <Phone className="w-4 h-4 text-emerald-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="mobile-number-input"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      maxLength={selectedCountry.dial === '+91' ? 10 : 14}
                      placeholder={
                        selectedCountry.dial === '+91'
                          ? isHi
                            ? '10 अंकों का नंबर डालें'
                            : '10-digit mobile number'
                          : isHi
                            ? 'मोबाइल नंबर डालें'
                            : 'Enter mobile number'
                      }
                      value={localNumber}
                      onChange={(e) => handleNumberChange(e.target.value)}
                      className="w-full min-h-[50px] rounded-xl bg-[#0B1220] border border-slate-700/90 pl-10 pr-4 text-base font-mono font-semibold text-white placeholder:text-slate-500 placeholder:font-sans placeholder:font-normal placeholder:text-sm focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 pt-0.5">
                  {selectedCountry.flag} {selectedCountry.name} ({selectedCountry.dial}) ·{' '}
                  {isHi
                    ? `${ALL_COUNTRIES.length} देश उपलब्ध हैं`
                    : `${ALL_COUNTRIES.length} countries available`}
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isHi ? 'ऑटो-OTP सत्यापन चालू है' : 'Auto-OTP Verification Active'}
                      </span>
                    </p>
                    <p className="text-xs font-mono text-slate-300 mt-0.5 truncate">
                      {selectedCountry.flag} {selectedCountry.dial} {localNumber}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      clearTimers();
                      lastAutoRequestedRef.current = '';
                      setStep('phone');
                      setNotice(null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer shrink-0"
                  >
                    {isHi ? 'नंबर बदलें' : 'Change'}
                  </button>
                </div>

                {/* 6-Digit Auto-Filling OTP Boxes */}
                <div className="grid grid-cols-6 gap-2">
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      value={digit}
                      onChange={(e) => {
                        const d = e.target.value.replace(/\D/g, '').slice(-1);
                        setOtpDigits((prev) => {
                          const next = [...prev];
                          next[idx] = d;
                          return next;
                        });
                      }}
                      className="h-12 w-full rounded-xl bg-[#0B1220] border border-emerald-500/50 text-center text-lg font-mono font-bold text-emerald-300 focus:outline-none focus:border-emerald-400"
                    />
                  ))}
                </div>

                {autoOtpCode && (
                  <p className="text-center text-[11px] text-slate-400">
                    {isHi ? 'ऑटो-फ़िल सत्यापन कोड:' : 'Auto-filled verification code:'}{' '}
                    <span className="font-mono font-bold text-emerald-400">{autoOtpCode}</span>
                  </p>
                )}
              </div>
            )}

            {/* Calm Non-Red Guidance Banner */}
            {notice && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-3 text-xs text-amber-200 text-center">
                {notice}
              </div>
            )}

            <button
              type="submit"
              disabled={
                loading ||
                (step === 'phone' &&
                  localNumber.replace(/\D/g, '').length < (selectedCountry.dial === '+91' ? 10 : 7))
              }
              className="w-full min-h-[52px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2.5 shadow-lg shadow-emerald-500/20 transition-colors cursor-pointer"
            >
              <span>
                {loading
                  ? isHi
                    ? step === 'otp'
                      ? 'ऑटो-OTP से लॉगिन हो रहा है...'
                      : 'OTP तैयार हो रहा है...'
                    : step === 'otp'
                      ? 'Verifying & Signing in...'
                      : 'Preparing Auto-OTP...'
                  : step === 'otp'
                    ? isHi
                      ? 'OTP वेरिफ़ाई करके लॉगिन करें'
                      : 'Verify OTP & Login'
                    : isHi
                      ? 'Auto-OTP भेजें और लॉगिन करें'
                      : 'Send Auto-OTP & Login'}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </form>

          <div className="pt-2 border-t border-slate-800/80">
            <PWAInstallButton lang={lang} variant="full" />
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/80 text-[11px] text-slate-400">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#FF6B00] shrink-0" />
              <span className="truncate">{isHi ? 'ऑटो OTP' : 'Auto OTP'}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="truncate">{isHi ? 'सभी देश' : 'All Countries'}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate">{isHi ? 'Movies + MP3' : 'Movies + MP3'}</span>
            </div>
          </div>
        </div>

        <p className="text-center text-[11px] text-slate-500 flex items-center justify-center gap-1.5">
          <Lock className="w-3 h-3 text-emerald-400/80" />
          <span>
            {isHi
              ? 'आपका मोबाइल नंबर और प्रोफ़ाइल सुरक्षित रूप से जुड़े रहते हैं।'
              : 'Your mobile number and profile stay securely connected.'}
          </span>
        </p>
      </div>

      {/* Searchable Worldwide Country Code Picker Modal */}
      {showCountryPicker && (
        <div
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowCountryPicker(false)}
        >
          <div
            className="w-full max-w-sm max-h-[80vh] rounded-2xl bg-[#11192A] border border-slate-700 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-800 space-y-3 shrink-0">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">
                  {isHi ? 'अपना देश चुनें' : 'Select Country Code'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowCountryPicker(false)}
                  className="w-8 h-8 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  placeholder={isHi ? 'देश का नाम या कोड खोजें (+91, Nepal...)' : 'Search country or code (+91, UK...)'}
                  value={countrySearch}
                  onChange={(e) => setCountrySearch(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl bg-[#0B1220] border border-slate-700 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60 p-1.5">
              {filteredCountries.length === 0 ? (
                <p className="text-center text-xs text-slate-400 py-8">
                  {isHi ? 'कोई देश नहीं मिला।' : 'No matching country found.'}
                </p>
              ) : (
                filteredCountries.map((country) => {
                  const active =
                    country.iso === selectedCountry.iso && country.dial === selectedCountry.dial;
                  return (
                    <button
                      key={`${country.iso}-${country.dial}`}
                      type="button"
                      onClick={() => {
                        clearTimers();
                        lastAutoRequestedRef.current = '';
                        setSelectedCountry(country);
                        setLocalNumber('');
                        setNotice(null);
                        setShowCountryPicker(false);
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'hover:bg-slate-800/80 text-slate-200'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="text-lg leading-none shrink-0">{country.flag}</span>
                        <span className="text-xs font-medium truncate">{country.name}</span>
                      </span>
                      <span className="text-xs font-mono font-bold text-slate-400 shrink-0">
                        {country.dial}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
