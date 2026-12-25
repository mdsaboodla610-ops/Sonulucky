import type { AppLanguage, MatchCategory, SportType } from '../types.ts';

export const APP_LANGUAGE_STORAGE_KEY = 'sonulucky_app_language';

export function getSavedAppLanguage(): AppLanguage {
  try {
    const raw = localStorage.getItem(APP_LANGUAGE_STORAGE_KEY);
    if (raw === 'hi' || raw === 'en') return raw;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function saveAppLanguage(lang: AppLanguage): void {
  try {
    localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // ignore storage errors
  }
}

export interface AppStrings {
  // Navigation & App Bar
  navMusic: string;
  navLiveMatch: string;
  navMovies: string;
  navHistory: string;
  navSocial: string;
  statusOnline: string;
  statusReady: string;
  profile: string;
  settings: string;
  languageLabel: string;
  languageDesc: string;
  englishName: string;
  hindiName: string;
  // Live Match Header & Filters
  liveHeading: string;
  liveSubheading: string;
  refresh: string;
  searchPlaceholder: string;
  clearSearch: string;
  allSections: string;
  cricket: string;
  horseRace: string;
  dogRace: string;
  carRacing: string;
  hockey: string;
  football: string;
  kabaddi: string;
  // Section Headings
  secCricketTitle: string;
  secCricketSub: string;
  secHorseTitle: string;
  secHorseSub: string;
  secDogTitle: string;
  secDogSub: string;
  secCarTitle: string;
  secCarSub: string;
  secHockeyTitle: string;
  secHockeySub: string;
  secFootballTitle: string;
  secFootballSub: string;
  secKabaddiTitle: string;
  secKabaddiSub: string;
  // Match Status & Card
  badgeLive: string;
  badgeScheduled: string;
  badgeFinished: string;
  badgeStopped: string;
  timeDaily: string;
  timeFinal: string;
  emptySection: string;
  loadError: string;
  showMore: string;
  showLess: string;
  // Player Controls
  liveBroadcast: string;
  recoveringStream: string;
  tvPlayer: string;
  screenAwakeOn: string;
  audioReady: string;
  broadcastStopped: string;
  watchLiveTv: string;
  watchLive: string;
  stop: string;
  audioOn: string;
  muted: string;
  hindiVoiceOn: string;
  hindiVoiceOff: string;
  hindiAudioActive: string;
  speakScoreNow: string;
  lowData: string;
  lowDataOn: string;
  switchFeed: string;
  feedNumber: string;
  small: string;
  large: string;
  returnToMatches: string;
  miniLiveLabel: string;
  // Settings Modal
  settingsTitle: string;
  settingsLocked: string;
  settingsUnlocked: string;
  settingsPersisted: string;
  secProfile: string;
  secSecurity: string;
  secPrivacy: string;
  secAppearance: string;
  secStorage: string;
  secNotifications: string;
  secAccount: string;
  logout: string;
}

const EN: AppStrings = {
  navMusic: 'MP3 Music',
  navLiveMatch: 'Live Match',
  navMovies: 'Movies',
  navHistory: 'History',
  navSocial: 'SonuLucky Creators',
  statusOnline: 'Online',
  statusReady: 'Ready',
  profile: 'Profile',
  settings: 'Settings',
  languageLabel: 'App Language (English / हिंदी)',
  languageDesc: 'Switch all menus, buttons, and match labels between English and Hindi',
  englishName: 'English',
  hindiName: 'हिंदी (Hindi)',
  liveHeading: 'Live Sports & Races',
  liveSubheading: 'Real-time live video gateways for Cricket, IPL, Football, Hockey, Horse, Dog Race & Kabaddi',
  refresh: 'Refresh',
  searchPlaceholder: 'Search live match, team, racecourse, IPL, Women, Dog Race, Kabaddi...',
  clearSearch: 'Clear search',
  allSections: 'All Sections',
  cricket: 'Cricket / IPL',
  horseRace: 'Horse Race',
  dogRace: 'Dog Race',
  carRacing: 'Car Racing',
  hockey: 'Hockey',
  football: 'Football',
  kabaddi: 'Kabaddi',
  secCricketTitle: 'Cricket & IPL Matches',
  secCricketSub: 'Men’s & Women’s live matches on top · Finished at bottom',
  secHorseTitle: 'Horse Race',
  secHorseSub: 'Current live & next-to-jump turf races',
  secDogTitle: 'Dog Race (Greyhound)',
  secDogSub: 'Live & upcoming greyhound track races today',
  secCarTitle: 'Car Racing',
  secCarSub: 'Current Formula, Stock & GT racing',
  secHockeyTitle: 'Hockey',
  secHockeySub: 'Today’s live & scheduled hockey fixtures',
  secFootballTitle: 'Football',
  secFootballSub: 'Live league & club matches today',
  secKabaddiTitle: 'Kabaddi & More Sports',
  secKabaddiSub: 'Live kabaddi, pro-league & arena action',
  badgeLive: 'LIVE',
  badgeScheduled: 'Scheduled',
  badgeFinished: 'Finished',
  badgeStopped: 'Stopped',
  timeDaily: 'Time',
  timeFinal: 'End',
  emptySection: 'No live events matched right now. Tap Refresh to reload active feeds.',
  loadError: 'Unable to load live schedule right now.',
  showMore: 'Show all',
  showLess: 'Show less',
  liveBroadcast: 'Live Broadcast',
  recoveringStream: 'Reconnecting...',
  tvPlayer: 'TV Player',
  screenAwakeOn: 'Screen Awake On',
  audioReady: 'Audio Ready',
  broadcastStopped: 'Broadcast Stopped',
  watchLiveTv: 'Watch Live TV',
  watchLive: 'Watch Live',
  stop: 'Stop',
  audioOn: 'Audio On',
  muted: 'Muted',
  hindiVoiceOn: 'Hindi Voice On',
  hindiVoiceOff: 'Hindi Voice Off',
  hindiAudioActive: 'Hindi Audio Active',
  speakScoreNow: 'Replay Hindi commentary',
  lowData: 'Low Data',
  lowDataOn: 'Low Data On',
  switchFeed: 'Switch Feed',
  feedNumber: 'Feed',
  small: 'Small',
  large: 'Large',
  returnToMatches: 'Open Live Match',
  miniLiveLabel: 'Live Match Mini-Player',
  settingsTitle: 'sonuluckyapp Settings',
  settingsLocked: 'Locked & Protected',
  settingsUnlocked: 'Unlocked for Edits',
  settingsPersisted: 'All sonuluckyapp settings persisted permanently on server',
  secProfile: 'Profile & DP',
  secSecurity: 'Security & Anti-Hacking',
  secPrivacy: 'Privacy',
  secAppearance: 'Language & Appearance',
  secStorage: 'Media & Storage',
  secNotifications: 'Notifications',
  secAccount: 'Account & App Lock',
  logout: 'Sign Out',
};

const HI: AppStrings = {
  navMusic: 'MP3 संगीत',
  navLiveMatch: 'लाइव मैच',
  navMovies: 'मूवीज़',
  navHistory: 'इतिहास',
  navSocial: 'सोनूलकी क्रिएटर्स',
  statusOnline: 'ऑनलाइन',
  statusReady: 'तैयार',
  profile: 'प्रोफ़ाइल',
  settings: 'सेटिंग्स',
  languageLabel: 'ऐप की भाषा (हिंदी / English)',
  languageDesc: 'पूरे ऐप के मेन्यू, बटन और लाइव मैच लेबल हिंदी या अंग्रेज़ी में बदलें',
  englishName: 'English',
  hindiName: 'हिंदी (Hindi)',
  liveHeading: 'लाइव मैच और रेस',
  liveSubheading: 'क्रिकेट, IPL, फ़ुटबॉल, हॉकी, घुड़दौड़, डॉग रेस और कबड्डी के ताज़ा लाइव वीडियो गेटवे',
  refresh: 'रिफ़्रेश',
  searchPlaceholder: 'लाइव मैच, टीम, IPL, महिला मैच, डॉग रेस, कबड्डी खोजें...',
  clearSearch: 'खोज साफ़ करें',
  allSections: 'सभी सेक्शन',
  cricket: 'क्रिकेट / IPL',
  horseRace: 'घुड़दौड़',
  dogRace: 'डॉग रेस',
  carRacing: 'कार रेसिंग',
  hockey: 'हॉकी',
  football: 'फ़ुटबॉल',
  kabaddi: 'कबड्डी',
  secCricketTitle: 'क्रिकेट और IPL मैच',
  secCricketSub: 'पुरुष और महिला लाइव मैच ऊपर · समाप्त मैच नीचे',
  secHorseTitle: 'घुड़दौड़ (Horse Race)',
  secHorseSub: 'आज की ताज़ा लाइव और आगामी रेस',
  secDogTitle: 'डॉग रेस (Greyhound Race)',
  secDogSub: 'आज की ताज़ा लाइव और आगामी डॉग रेस',
  secCarTitle: 'कार रेसिंग',
  secCarSub: 'ताज़ा फ़ॉर्मूला और सर्किट रेस',
  secHockeyTitle: 'हॉकी',
  secHockeySub: 'आज के लाइव और आगामी हॉकी मैच',
  secFootballTitle: 'फ़ुटबॉल',
  secFootballSub: 'आज के लाइव लीग और क्लब मैच',
  secKabaddiTitle: 'कबड्डी और अन्य खेल',
  secKabaddiSub: 'लाइव कबड्डी और प्रो-लीग मैच',
  badgeLive: 'लाइव',
  badgeScheduled: 'आगामी',
  badgeFinished: 'समाप्त',
  badgeStopped: 'बंद',
  timeDaily: 'समय',
  timeFinal: 'अंत',
  emptySection: 'अभी कोई मैच नहीं मिला। नए लाइव फ़ीड लोड करने के लिए रिफ़्रेश दबाएँ।',
  loadError: 'अभी लाइव शेड्यूल लोड नहीं हो सका।',
  showMore: 'सभी देखें',
  showLess: 'कम देखें',
  liveBroadcast: 'लाइव प्रसारण',
  recoveringStream: 'पुनः जुड़ रहा है...',
  tvPlayer: 'टीवी प्लेयर',
  screenAwakeOn: 'स्क्रीन चालू है',
  audioReady: 'ऑडियो तैयार',
  broadcastStopped: 'प्रसारण बंद है',
  watchLiveTv: 'लाइव टीवी देखें',
  watchLive: 'लाइव देखें',
  stop: 'बंद करें',
  audioOn: 'ऑडियो चालू',
  muted: 'म्यूट',
  hindiVoiceOn: 'हिंदी आवाज़ चालू',
  hindiVoiceOff: 'हिंदी आवाज़ बंद',
  hindiAudioActive: 'हिंदी ऑडियो सक्रिय',
  speakScoreNow: 'हिंदी कमेंट्री सुनें',
  lowData: 'कम डेटा',
  lowDataOn: 'कम डेटा चालू',
  switchFeed: 'फ़ीड बदलें',
  feedNumber: 'फ़ीड',
  small: 'छोटा',
  large: 'बड़ा',
  returnToMatches: 'लाइव मैच खोलें',
  miniLiveLabel: 'लाइव मैच मिनी-प्लेयर',
  settingsTitle: 'sonuluckyapp सेटिंग्स',
  settingsLocked: 'लॉक और सुरक्षित',
  settingsUnlocked: 'बदलाव के लिए खुला',
  settingsPersisted: 'सभी sonuluckyapp सेटिंग्स सर्वर पर सुरक्षित रहती हैं',
  secProfile: 'प्रोफ़ाइल और फ़ोटो',
  secSecurity: 'सुरक्षा और एंटी-हैकिंग',
  secPrivacy: 'प्राइवेसी',
  secAppearance: 'भाषा और थीम',
  secStorage: 'मीडिया और स्टोरेज',
  secNotifications: 'नोटिफ़िकेशन',
  secAccount: 'अकाउंट और ऐप लॉक',
  logout: 'लॉग आउट',
};

export function getStrings(lang: AppLanguage): AppStrings {
  return lang === 'hi' ? HI : EN;
}

export function getSportLabel(sport: MatchCategory, lang: AppLanguage): string {
  const s = getStrings(lang);
  switch (sport) {
    case 'All':
      return s.allSections;
    case 'Cricket':
      return s.cricket;
    case 'Horse Race':
      return s.horseRace;
    case 'Dog Race':
      return s.dogRace;
    case 'Car Racing':
      return s.carRacing;
    case 'Hockey':
      return s.hockey;
    case 'Football':
      return s.football;
    case 'Kabaddi':
      return s.kabaddi;
  }
}

export function getSportSectionMeta(
  sport: SportType,
  lang: AppLanguage
): { heading: string; subtitle: string } {
  const s = getStrings(lang);
  switch (sport) {
    case 'Cricket':
      return { heading: s.secCricketTitle, subtitle: s.secCricketSub };
    case 'Horse Race':
      return { heading: s.secHorseTitle, subtitle: s.secHorseSub };
    case 'Dog Race':
      return { heading: s.secDogTitle, subtitle: s.secDogSub };
    case 'Car Racing':
      return { heading: s.secCarTitle, subtitle: s.secCarSub };
    case 'Hockey':
      return { heading: s.secHockeyTitle, subtitle: s.secHockeySub };
    case 'Football':
      return { heading: s.secFootballTitle, subtitle: s.secFootballSub };
    case 'Kabaddi':
      return { heading: s.secKabaddiTitle, subtitle: s.secKabaddiSub };
  }
}
