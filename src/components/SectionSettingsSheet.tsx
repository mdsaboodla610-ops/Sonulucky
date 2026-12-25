import React from 'react';
import {
  CircleDot,
  Film,
  MessageSquare,
  Music,
  Share2,
  Tv,
  X,
} from 'lucide-react';
import type { AppLanguage, MatchCategory, UserSettings } from '../types.ts';

export type SectionSettingsTarget = 'music' | 'live' | 'movies' | 'creators' | 'chats' | 'status';

interface SectionSettingsSheetProps {
  section: SectionSettingsTarget;
  settings: UserSettings;
  lang: AppLanguage;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onClose: () => void;
}

const DEFAULT_MUSIC_PREFS: NonNullable<UserSettings['musicPrefs']> = {
  defaultAudioQuality: 'high',
  autoPlayNext: true,
  showLockGuard: true,
};

const DEFAULT_LIVE_PREFS: NonNullable<UserSettings['livePrefs']> = {
  hindiVoiceDefault: true,
  lowDataDefault: false,
  keepScreenAwake: true,
  defaultSport: 'All',
};

const DEFAULT_MOVIE_PREFS: NonNullable<UserSettings['moviePrefs']> = {
  defaultQuality: '1080p',
  autoPlayNext: true,
  autoRotateLandscape: true,
  loopPlayback: false,
};

const DEFAULT_CREATORS_PREFS: NonNullable<UserSettings['creatorsPrefs']> = {
  autoPlayReels: true,
  viralFeedFirst: true,
  storyPrivacy24h: 'everyone',
  monetizationEnabled: true,
};

const DEFAULT_CHAT_PREFS: NonNullable<UserSettings['chatPrefs']> = {
  readReceipts: true,
  enterToSend: true,
  fontSize: 'medium',
  chatWallpaper: 'midnight',
  messageSound: true,
  callRingtone: true,
  highQualityCalls: true,
};

const DEFAULT_STATUS_PREFS: NonNullable<UserSettings['statusPrefs']> = {
  statusPrivacy: 'contacts',
  statusAlerts: true,
  autoPlayAudioClip: true,
};

function ToggleRow({
  label,
  desc,
  checked,
  onChange,
}: {
  label: string;
  desc: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-2xl bg-[#131C2E] border border-slate-800 px-3.5 py-3 cursor-pointer">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-white">{label}</p>
        <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{desc}</p>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-5 h-5 accent-emerald-500 shrink-0 cursor-pointer"
      />
    </label>
  );
}

export default function SectionSettingsSheet({
  section,
  settings,
  lang,
  onUpdateSettings,
  onClose,
}: SectionSettingsSheetProps) {
  const isHi = lang === 'hi';

  const musicPrefs = { ...DEFAULT_MUSIC_PREFS, ...settings.musicPrefs };
  const livePrefs = { ...DEFAULT_LIVE_PREFS, ...settings.livePrefs };
  const moviePrefs = { ...DEFAULT_MOVIE_PREFS, ...settings.moviePrefs };
  const creatorsPrefs = { ...DEFAULT_CREATORS_PREFS, ...settings.creatorsPrefs };
  const chatPrefs = { ...DEFAULT_CHAT_PREFS, ...settings.chatPrefs };
  const statusPrefs = { ...DEFAULT_STATUS_PREFS, ...settings.statusPrefs };

  const headerMeta: Record<
    SectionSettingsTarget,
    { title: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }
  > = {
    music: {
      title: isHi ? 'MP3 संगीत सेटिंग्स' : 'MP3 Music Settings',
      subtitle: isHi ? 'केवल संगीत और MP3 प्लेयर विकल्प' : 'Only music & MP3 audio controls',
      icon: Music,
    },
    live: {
      title: isHi ? 'लाइव मैच सेटिंग्स' : 'Live Match Settings',
      subtitle: isHi ? 'केवल लाइव खेल और रेस स्ट्रीम विकल्प' : 'Only live sports & race controls',
      icon: Tv,
    },
    movies: {
      title: isHi ? 'मूवी और वीडियो सेटिंग्स' : 'Movie & Video Settings',
      subtitle: isHi ? 'केवल मूवी प्लेयर और स्क्रीन रोटेशन विकल्प' : 'Only movie player & rotation options',
      icon: Film,
    },
    creators: {
      title: isHi ? 'सोनूलकी क्रिएटर्स सेटिंग्स' : 'SonuLucky Creators Settings',
      subtitle: isHi ? 'केवल रील्स, पोस्ट, 24h स्टोरी और कमाई विकल्प' : 'Only Reels, Feed, 24h Status & Earnings',
      icon: Share2,
    },
    chats: {
      title: isHi ? 'चैट और कॉल सेटिंग्स' : 'Chats & Call Settings',
      subtitle: isHi ? 'केवल चैट वॉलपेपर, टिक और कॉल विकल्प' : 'Only chat privacy, theme & call options',
      icon: MessageSquare,
    },
    status: {
      title: isHi ? 'स्टेटस सेक्शन सेटिंग्स' : 'Status Section Settings',
      subtitle: isHi ? 'केवल स्टेटस प्राइवेसी और ऑडियो विकल्प' : 'Only status privacy & alert options',
      icon: CircleDot,
    },
  };

  const meta = headerMeta[section];
  const Icon = meta.icon;

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#0D1524] border border-slate-800 shadow-2xl p-5 space-y-4 max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center shrink-0">
              <Icon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">{meta.title}</h3>
              <p className="text-[11px] text-slate-400 truncate">{meta.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {section === 'music' && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-[#131C2E] border border-slate-800 p-3.5 space-y-2">
              <p className="text-xs font-semibold text-white">
                {isHi ? 'ऑडियो क्वालिटी' : 'Audio Streaming Quality'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(['high', 'standard'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ musicPrefs: { ...musicPrefs, defaultAudioQuality: q } })
                    }
                    className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                      musicPrefs.defaultAudioQuality === q
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-[#0C1320] text-slate-300 border-slate-700'
                    }`}
                  >
                    {q === 'high' ? (isHi ? 'हाई क्वालिटी HD' : 'High Quality HD') : isHi ? 'डेटा सेवर' : 'Data Saver'}
                  </button>
                ))}
              </div>
            </div>
            <ToggleRow
              label={isHi ? 'लगातार अगला गाना चलाएँ' : 'Auto-Play Next Song'}
              desc={isHi ? 'एक गाना खत्म होते ही बॉक्स का अगला गाना अपने आप बजे' : 'Automatically play the next track in the active box'}
              checked={musicPrefs.autoPlayNext}
              onChange={(val) =>
                onUpdateSettings({ musicPrefs: { ...musicPrefs, autoPlayNext: val } })
              }
            />
            <ToggleRow
              label={isHi ? 'लॉक-गार्ड और बैकग्राउंड प्ले' : 'Lock Guard & Background Play'}
              desc={isHi ? 'स्क्रीन बंद होने या टैब बदलने पर गाना चलता रहे' : 'Keep MP3 playback active when locked or switching tabs'}
              checked={musicPrefs.showLockGuard}
              onChange={(val) =>
                onUpdateSettings({ musicPrefs: { ...musicPrefs, showLockGuard: val } })
              }
            />
          </div>
        )}

        {section === 'live' && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-[#131C2E] border border-slate-800 p-3.5 space-y-2">
              <p className="text-xs font-semibold text-white">
                {isHi ? 'पसंदीदा मुख्य खेल सेक्शन' : 'Default Live Sport Filter'}
              </p>
              <select
                value={livePrefs.defaultSport}
                onChange={(e) =>
                  onUpdateSettings({
                    livePrefs: { ...livePrefs, defaultSport: e.target.value as MatchCategory },
                  })
                }
                className="w-full rounded-xl bg-[#0C1320] border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="All">{isHi ? 'सभी खेल (All)' : 'All Sports'}</option>
                <option value="Cricket">Cricket / IPL</option>
                <option value="Horse Race">Horse Race</option>
                <option value="Dog Race">Dog Race</option>
                <option value="Car Racing">Car Racing</option>
                <option value="Hockey">Hockey</option>
                <option value="Football">Football</option>
                <option value="Kabaddi">Kabaddi</option>
              </select>
            </div>
            <ToggleRow
              label={isHi ? 'हिंदी कमेंट्री आवाज़ चालू रखें' : 'Hindi Commentary Voice Default'}
              desc={isHi ? 'मैच चालू करने पर ताज़ा हिंदी स्कोर सुनाएँ' : 'Read Hindi live score updates when starting a match'}
              checked={livePrefs.hindiVoiceDefault}
              onChange={(val) =>
                onUpdateSettings({ livePrefs: { ...livePrefs, hindiVoiceDefault: val } })
              }
            />
            <ToggleRow
              label={isHi ? 'लो-डेटा मोड' : 'Low-Data Broadcast Mode'}
              desc={isHi ? 'कम नेटवर्क में बिना रुके लाइव स्ट्रीम चलाएँ' : 'Prefer lighter HLS bandwidth for smooth playback'}
              checked={livePrefs.lowDataDefault}
              onChange={(val) =>
                onUpdateSettings({ livePrefs: { ...livePrefs, lowDataDefault: val } })
              }
            />
            <ToggleRow
              label={isHi ? 'मैच देखते समय स्क्रीन जगाए रखें' : 'Keep Screen Awake While Watching'}
              desc={isHi ? 'लाइव प्रसारण के दौरान स्क्रीन बंद न हो' : 'Prevent screen sleep during active live stream'}
              checked={livePrefs.keepScreenAwake}
              onChange={(val) =>
                onUpdateSettings({ livePrefs: { ...livePrefs, keepScreenAwake: val } })
              }
            />
          </div>
        )}

        {section === 'movies' && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-[#131C2E] border border-slate-800 p-3.5 space-y-2">
              <p className="text-xs font-semibold text-white">
                {isHi ? 'डिफ़ॉल्ट वीडियो क्वालिटी' : 'Default Video Quality'}
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {(['1080p', '720p', '480p', 'auto'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ moviePrefs: { ...moviePrefs, defaultQuality: q } })
                    }
                    className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                      moviePrefs.defaultQuality === q
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-[#0C1320] text-slate-300 border-slate-700'
                    }`}
                  >
                    {q.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
            <ToggleRow
              label={isHi ? 'अगली मूवी अपने आप चलाएँ' : 'Auto-Play Next Movie'}
              desc={isHi ? 'एक मूवी पूरी होने पर अगली मूवी शुरू हो जाए' : 'Continue automatically to Up Next video'}
              checked={moviePrefs.autoPlayNext}
              onChange={(val) =>
                onUpdateSettings({ moviePrefs: { ...moviePrefs, autoPlayNext: val } })
              }
            />
            <ToggleRow
              label={isHi ? 'दोनों तरफ स्क्रीन घुमाने पर बड़ा लैंडस्केप' : 'Auto Fullscreen on Both-Side Tilt'}
              desc={isHi ? 'फ़ोन बाएँ या दाएँ घुमाने पर अपने आप बड़ा लैंडस्केप खुले' : 'Expand cleanly when rotating phone either left or right'}
              checked={moviePrefs.autoRotateLandscape}
              onChange={(val) =>
                onUpdateSettings({ moviePrefs: { ...moviePrefs, autoRotateLandscape: val } })
              }
            />
            <ToggleRow
              label={isHi ? 'लूप मोड' : 'Loop Current Video'}
              desc={isHi ? 'समाप्त होने के बाद यही वीडियो दोहराएँ' : 'Repeat current video when it ends'}
              checked={moviePrefs.loopPlayback}
              onChange={(val) =>
                onUpdateSettings({ moviePrefs: { ...moviePrefs, loopPlayback: val } })
              }
            />
          </div>
        )}

        {section === 'creators' && (
          <div className="space-y-3">
            <ToggleRow
              label={isHi ? 'वायरल पोस्ट और रील्स सबसे ऊपर दिखाएँ' : 'Show Viral Feed First'}
              desc={isHi ? 'सबसे ज़्यादा लाइक, कमेंट और व्यू वाली पोस्ट ऊपर दिखें' : 'Rank high-engagement Reels and Videos at the top'}
              checked={creatorsPrefs.viralFeedFirst}
              onChange={(val) =>
                onUpdateSettings({ creatorsPrefs: { ...creatorsPrefs, viralFeedFirst: val } })
              }
            />
            <ToggleRow
              label={isHi ? 'रील्स ऑटो-प्ले' : 'Auto-Play Reels'}
              desc={isHi ? 'रील्स टैब खोलते ही रील्स वीडियो चलें' : 'Start playing reels immediately when browsing Reels'}
              checked={creatorsPrefs.autoPlayReels}
              onChange={(val) =>
                onUpdateSettings({ creatorsPrefs: { ...creatorsPrefs, autoPlayReels: val } })
              }
            />
            <div className="rounded-2xl bg-[#131C2E] border border-slate-800 p-3.5 space-y-2">
              <p className="text-xs font-semibold text-white">
                {isHi ? '24 घंटे स्टेटस की प्राइवेसी' : '24h Story Visibility'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(['everyone', 'followers'] as const).map((priv) => (
                  <button
                    key={priv}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ creatorsPrefs: { ...creatorsPrefs, storyPrivacy24h: priv } })
                    }
                    className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                      creatorsPrefs.storyPrivacy24h === priv
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-[#0C1320] text-slate-300 border-slate-700'
                    }`}
                  >
                    {priv === 'everyone'
                      ? isHi
                        ? 'सभी यूज़र्स'
                        : 'Public (Everyone)'
                      : isHi
                        ? 'केवल फ़ॉलोअर्स'
                        : 'Followers Only'}
                  </button>
                ))}
              </div>
            </div>
            <ToggleRow
              label={isHi ? 'क्रिएटर कमाई और बैंक खाता सेक्शन' : 'Creator Earnings & Bank Dashboard'}
              desc={isHi ? 'रील्स/वीडियो/ऑडियो/फ़ोटो व्यूज़ से कमाई और बैंक खाता दिखाएँ' : 'Track earnings from views and manage bank payout account'}
              checked={creatorsPrefs.monetizationEnabled}
              onChange={(val) =>
                onUpdateSettings({ creatorsPrefs: { ...creatorsPrefs, monetizationEnabled: val } })
              }
            />
          </div>
        )}

        {section === 'chats' && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-[#131C2E] border border-slate-800 p-3.5 space-y-2">
              <p className="text-xs font-semibold text-white">
                {isHi ? 'चैट वॉलपेपर' : 'Chat Wallpaper'}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(['midnight', 'aurora', 'slate'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        chatWallpaper: w,
                        chatPrefs: { ...chatPrefs, chatWallpaper: w },
                      })
                    }
                    className={`py-2 rounded-xl text-xs font-semibold capitalize border cursor-pointer ${
                      settings.chatWallpaper === w
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-[#0C1320] text-slate-300 border-slate-700'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-2xl bg-[#131C2E] border border-slate-800 p-3.5 space-y-2">
              <p className="text-xs font-semibold text-white">
                {isHi ? 'मैसेज फ़ॉन्ट साइज़' : 'Message Font Size'}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(['small', 'medium', 'large'] as const).map((fs) => (
                  <button
                    key={fs}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        fontSize: fs,
                        chatPrefs: { ...chatPrefs, fontSize: fs },
                      })
                    }
                    className={`py-2 rounded-xl text-xs font-semibold capitalize border cursor-pointer ${
                      settings.fontSize === fs
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-[#0C1320] text-slate-300 border-slate-700'
                    }`}
                  >
                    {fs}
                  </button>
                ))}
              </div>
            </div>
            <ToggleRow
              label={isHi ? 'ब्लू डबल टिक (Read Receipts)' : 'Read Receipts (Blue Ticks)'}
              desc={isHi ? 'मैसेज पढ़ने पर नीला डबल टिक दिखे' : 'Show blue double-tick when chats are read'}
              checked={settings.readReceipts}
              onChange={(val) =>
                onUpdateSettings({
                  readReceipts: val,
                  chatPrefs: { ...chatPrefs, readReceipts: val },
                })
              }
            />
            <ToggleRow
              label={isHi ? 'Enter दबाकर भेजें' : 'Enter Key Sends Message'}
              desc={isHi ? 'कीबोर्ड Enter बटन से तुरंत मैसेज जाए' : 'Press Enter to send chat messages quickly'}
              checked={settings.enterToSend}
              onChange={(val) =>
                onUpdateSettings({
                  enterToSend: val,
                  chatPrefs: { ...chatPrefs, enterToSend: val },
                })
              }
            />
            <ToggleRow
              label={isHi ? 'HD वॉइस और वीडियो कॉल' : 'High Quality Voice & Video Calls'}
              desc={isHi ? 'क्लियर ऑडियो/वीडियो कॉलिंग चालू रखें' : 'Enable higher audio and video bitrate during calls'}
              checked={settings.highQualityCalls}
              onChange={(val) =>
                onUpdateSettings({
                  highQualityCalls: val,
                  chatPrefs: { ...chatPrefs, highQualityCalls: val },
                })
              }
            />
          </div>
        )}

        {section === 'status' && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-[#131C2E] border border-slate-800 p-3.5 space-y-2">
              <p className="text-xs font-semibold text-white">
                {isHi ? 'स्टेटस कौन देख सकता है' : 'Status Visibility'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(['contacts', 'everyone'] as const).map((priv) => (
                  <button
                    key={priv}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        statusPrivacy: priv,
                        statusPrefs: { ...statusPrefs, statusPrivacy: priv },
                      })
                    }
                    className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                      settings.statusPrivacy === priv
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-[#0C1320] text-slate-300 border-slate-700'
                    }`}
                  >
                    {priv === 'contacts' ? (isHi ? 'केवल संपर्क' : 'Contacts Only') : isHi ? 'सभी यूज़र्स' : 'Everyone'}
                  </button>
                ))}
              </div>
            </div>
            <ToggleRow
              label={isHi ? 'नए स्टेटस अलर्ट' : 'New Status Alerts'}
              desc={isHi ? 'नया स्टेटस लगने पर सूचना मिले' : 'Show subtle notification when contacts post new status'}
              checked={settings.statusAlerts}
              onChange={(val) =>
                onUpdateSettings({
                  statusAlerts: val,
                  statusPrefs: { ...statusPrefs, statusAlerts: val },
                })
              }
            />
            <ToggleRow
              label={isHi ? 'स्टेटस का गाना अपने आप बजे' : 'Auto-Play Attached Song Clip'}
              desc={isHi ? 'स्टेटस खोलते ही कटा हुआ गाना साथ में बजे' : 'Start attached MP3 clip automatically on status open'}
              checked={statusPrefs.autoPlayAudioClip}
              onChange={(val) =>
                onUpdateSettings({ statusPrefs: { ...statusPrefs, autoPlayAudioClip: val } })
              }
            />
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
        >
          {isHi ? 'सेव और बंद करें' : 'Done'}
        </button>
      </div>
    </div>
  );
}
