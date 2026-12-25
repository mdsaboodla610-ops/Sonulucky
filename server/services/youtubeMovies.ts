import fs from 'node:fs';
import path from 'node:path';

export type MovieGatewayCategory =
  | 'All'
  | 'Full Movies'
  | 'Comedy'
  | 'Action'
  | 'South Dubbed'
  | '90s Classic'
  | 'Bhojpuri'
  | 'Tamil'
  | 'Punjabi'
  | 'Horror'
  | 'Romance'
  | 'Hollywood'
  | 'Videos';

export interface YouTubeMovieItem {
  id: string; // YouTube 11-char videoId
  videoId: string;
  title: string;
  channelName: string;
  channelId?: string;
  channelAvatar: string;
  channelVerified: boolean;
  subscriberCountText: string;
  subscriberCountNum: number;
  thumbnailUrl: string;
  durationText: string;
  durationSec: number;
  viewsText: string;
  viewsNum: number;
  likesNum: number;
  likesText: string;
  commentsNum: number;
  commentsText: string;
  year: string;
  language: string;
  category: Exclude<MovieGatewayCategory, 'All'>;
  isFullMovie: boolean;
  publishedText: string;
  description?: string;
  resolutionBadge?: '4K' | '1080p' | '720p' | 'SD';
  availableQualities?: string[];
}

export interface MovieCommentItem {
  id: string;
  videoId: string;
  userId: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  likes: number;
  createdAt: string;
}

export interface WatchHistoryEntry {
  id: string;
  kind: 'movie' | 'video' | 'music';
  title: string;
  subtitle: string;
  thumbnailUrl: string;
  durationSec: number;
  positionSec: number;
  watchedAt: string;
  movie?: YouTubeMovieItem;
  track?: Record<string, unknown>;
}

export interface SyncedYouTubeSource {
  id: string;
  sourceType: 'channel' | 'playlist';
  feedId: string; // UC... or PL...
  title: string;
  url: string;
  lastSyncedAt: string;
  uploadCount: number;
}

export interface UserMovieState {
  likedIds: string[];
  dislikedIds: string[];
  savedIds: string[];
  savedMovies: YouTubeMovieItem[];
  subscribedChannels: string[];
  historyIds: string[];
  historyEntries: WatchHistoryEntry[];
  syncedSources: SyncedYouTubeSource[];
  syncedUploads: YouTubeMovieItem[];
}

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YT_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9,hi;q=0.8',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
};

const CATEGORY_QUERIES: Array<{
  category: Exclude<MovieGatewayCategory, 'All'>;
  language: string;
  longOnly: boolean;
  queries: string[];
}> = [
  {
    category: 'Comedy',
    language: 'Hindi',
    longOnly: true,
    queries: [
      'Bollywood full comedy movie 4K Akshay Kumar',
      'Hindi superhit comedy full movie Shemaroo Goldmines',
    ],
  },
  {
    category: 'Action',
    language: 'Hindi',
    longOnly: true,
    queries: [
      'Bollywood full action movie Hindi 4K HD',
      'New Hindi action full movie 2025 2026 HD',
    ],
  },
  {
    category: 'South Dubbed',
    language: 'Hindi Dubbed',
    longOnly: true,
    queries: [
      'South Indian Hindi dubbed full movie 4K Goldmines',
      'New South action blockbuster Hindi dubbed full movie',
    ],
  },
  {
    category: '90s Classic',
    language: 'Hindi',
    longOnly: true,
    queries: [
      '90s Bollywood superhit full movie Akshay Kumar Govinda',
      'Classic Hindi full movie 1990s Shah Rukh Salman',
    ],
  },
  {
    category: 'Bhojpuri',
    language: 'Bhojpuri',
    longOnly: true,
    queries: ['New Bhojpuri full movie HD Khesari Pawan Nirahua'],
  },
  {
    category: 'Tamil',
    language: 'Tamil',
    longOnly: true,
    queries: ['Tamil full movie HD Kollywood Vijay Dhanush Suriya'],
  },
  {
    category: 'Punjabi',
    language: 'Punjabi',
    longOnly: true,
    queries: ['Punjabi full comedy movie HD Diljit Gippy Ammy Virk'],
  },
  {
    category: 'Horror',
    language: 'Hindi',
    longOnly: true,
    queries: ['Hindi horror full movie HD Bollywood scary'],
  },
  {
    category: 'Romance',
    language: 'Hindi',
    longOnly: true,
    queries: ['Hindi romantic full movie Bollywood love story HD'],
  },
  {
    category: 'Hollywood',
    language: 'Hindi Dubbed',
    longOnly: true,
    queries: ['Hollywood action full movie in Hindi dubbed HD'],
  },
  {
    category: 'Videos',
    language: 'Hindi',
    longOnly: false,
    queries: [
      'Trending Hindi comedy video Kapil Sharma standup',
      'Viral travel tech vlog India Hindi HD',
      'Bollywood best comedy scenes Akshay Kumar Rajpal Yadav HD',
      'Superhit Hindi action scenes entertainment video HD',
    ],
  },
];

// Deep rotating pagination queries for infinite scroll (page 2, 3, 4, 5...)
const DEEP_CATEGORY_QUERIES: Record<string, { language: string; longOnly: boolean; queries: string[] }> = {
  All: {
    language: 'Hindi',
    longOnly: false,
    queries: [
      'Bollywood blockbuster full movie 4K Govinda Salman',
      'Trending Hindi comedy video viral India HD',
      'South Indian blockbuster Hindi dubbed full movie 2025',
      'Bollywood best comedy scenes Paresh Rawal HD',
      'Superhit Hindi family drama full movie HD Shemaroo',
      'Kapil Sharma show best funny video clips HD',
      'Ajay Devgn Sanjay Dutt Hindi full movie HD',
      'New viral vlog entertainment video Hindi HD',
    ],
  },
  'Full Movies': {
    language: 'Hindi',
    longOnly: true,
    queries: [
      'Bollywood full movie 4K HD Shemaroo Pen Movies',
      'Hindi superhit full movie 2024 2025 2026 HD',
      'Ultra Bollywood full length Hindi movie HD',
      'Goldmines superhit full movie in Hindi HD',
      'Rajshri Bollywood family full movie HD',
      'Classic Bollywood thriller full movie HD',
    ],
  },
  Comedy: {
    language: 'Hindi',
    longOnly: true,
    queries: [
      'Govinda Kader Khan full comedy movie Hindi HD',
      'Rajpal Yadav Johnny Lever full comedy movie HD',
      'Priyadarshan Bollywood comedy full movie Hindi',
      'Ajay Devgn Rohit Shetty style Hindi comedy full movie',
      'Family comedy Hindi full movie 2024 2025 HD',
    ],
  },
  Action: {
    language: 'Hindi',
    longOnly: true,
    queries: [
      'Sunny Deol full action movie Hindi HD',
      'Akshay Kumar Khiladi action full movie Hindi HD',
      'Ajay Devgn superhit action movie Hindi full HD',
      'Vidyut Jammwal John Abraham action Hindi full movie',
      'Police gangster Bollywood action full movie HD',
    ],
  },
  'South Dubbed': {
    language: 'Hindi Dubbed',
    longOnly: true,
    queries: [
      'Allu Arjun Hindi dubbed full movie 4K Goldmines',
      'Prabhas Ravi Teja Hindi dubbed full movie HD',
      'Mahesh Babu Vijay Hindi dubbed full movie HD',
      'Ram Charan Jr NTR Hindi dubbed full movie HD',
      'Suriya Dhanush Hindi dubbed full movie 4K',
    ],
  },
  '90s Classic': {
    language: 'Hindi',
    longOnly: true,
    queries: [
      '1990s Govinda Karisma Kapoor full movie HD',
      '1990s Sunny Deol Suniel Shetty Hindi full movie',
      '1990s Anil Kapoor Madhuri Dixit full movie HD',
      '1990s Ajay Devgn Raveena Tandon full movie HD',
      '80s 90s Amitabh Bachchan superhit full movie HD',
    ],
  },
  Bhojpuri: {
    language: 'Bhojpuri',
    longOnly: true,
    queries: [
      'Pawan Singh Bhojpuri full movie HD',
      'Khesari Lal Yadav Bhojpuri full movie HD',
      'Dinesh Lal Yadav Nirahua Amrapali Bhojpuri full movie',
      'Pradeep Pandey Chintu Bhojpuri full movie HD',
      'Ritesh Pandey Arvind Akela Kallu Bhojpuri full movie',
    ],
  },
  Tamil: {
    language: 'Tamil',
    longOnly: true,
    queries: [
      'Tamil comedy full movie HD Vadivelu Santhanam',
      'Tamil action blockbuster full movie HD Ajith Rajini',
      'Tamil romantic full movie HD Kollywood',
      'New Tamil full movie 2024 2025 HD',
      'Karthi Vikram Sivakarthikeyan Tamil full movie HD',
    ],
  },
  Punjabi: {
    language: 'Punjabi',
    longOnly: true,
    queries: [
      'Gippy Grewal Binnu Dhillon Punjabi full movie HD',
      'Ammy Virk Sonam Bajwa Punjabi full movie HD',
      'Diljit Dosanjh Neeru Bajwa Punjabi full movie HD',
      'Karamjit Anmol Jaswinder Bhalla Punjabi comedy movie',
      'New Punjabi full movie 2024 2025 HD',
    ],
  },
  Horror: {
    language: 'Hindi',
    longOnly: true,
    queries: [
      'Ramsay brothers Bollywood horror full movie Hindi',
      'New Hindi scary ghost horror full movie HD',
      'South horror movie Hindi dubbed full HD',
      'Vikram Bhatt style Hindi horror full movie',
    ],
  },
  Romance: {
    language: 'Hindi',
    longOnly: true,
    queries: [
      '90s Bollywood love story romantic full movie HD',
      'New Hindi romantic love story full movie 2025 HD',
      'Musical romantic Bollywood full movie HD Shemaroo',
      'Emotional family romance Hindi full movie HD',
    ],
  },
  Hollywood: {
    language: 'Hindi Dubbed',
    longOnly: true,
    queries: [
      'Hollywood sci-fi full movie in Hindi dubbed HD',
      'Hollywood adventure thriller full movie Hindi dubbed',
      'Jackie Chan Jason Statham Hollywood movie Hindi dubbed',
      'Hollywood horror survival full movie Hindi dubbed',
    ],
  },
  Videos: {
    language: 'Hindi',
    longOnly: false,
    queries: [
      'Hindi standup comedy Zakir Khan Bassi full video',
      'Indian street food travel vlog Hindi HD',
      'BB Ki Vines Round2hell Harsh Beniwal comedy video',
      'Hindi motivational podcast documentary video HD',
      'Cricket highlights funny moments video Hindi',
    ],
  },
};

// Strict language isolation rules so searching or browsing a language never mixes other languages
const MOVIE_LANG_SIGNATURES: Array<{
  key: string;
  queryRe: RegExp;
  positiveRe: RegExp;
  excludeRe: RegExp;
}> = [
  {
    key: 'Bhojpuri',
    queryRe: /\b(bhojpuri|khesari|pawan singh|nirahua|amrapali|chintu pandey)\b/i,
    positiveRe: /\b(bhojpuri|khesari|pawan singh|nirahua|amrapali|kajal raghwani|akshara|ritesh pandey|kallu|chintu|bhojpuria)\b|भोजपुरी/i,
    excludeRe: /\b(tamil full|telugu full|malayalam full|kannada full|punjabi full|bengali full|bangla full|hollywood|english full)\b/i,
  },
  {
    key: 'Tamil',
    queryRe: /\b(tamil|kollywood)\b/i,
    positiveRe: /\b(tamil|kollywood|vadivelu|santhanam|sivakarthikeyan|thalapathy|rajinikanth|dhanush|suriya|karthi|ajith)\b|[\u0B80-\u0BFF]/i,
    excludeRe: /\b(hindi dubbed|in hindi|bhojpuri|punjabi|bengali|bangla|telugu full|malayalam full)\b/i,
  },
  {
    key: 'Telugu',
    queryRe: /\b(telugu|tollywood)\b/i,
    positiveRe: /\b(telugu|tollywood|brahmanandam|chiranjeevi|balakrishna|pawan kalyan|mahesh babu|allu arjun)\b|[\u0C00-\u0C7F]/i,
    excludeRe: /\b(hindi dubbed|in hindi|bhojpuri|punjabi|tamil full|bengali|bangla)\b/i,
  },
  {
    key: 'Punjabi',
    queryRe: /\b(punjabi|pollywood)\b/i,
    positiveRe: /\b(punjabi|pollywood|gippy grewal|binnu dhillon|ammy virk|diljit|neeru bajwa|sonam bajwa|karamjit|jaswinder bhalla|sargun|tarsem jassar|gurnam bhullar)\b|[\u0A00-\u0A7F]/i,
    excludeRe: /\b(bhojpuri|tamil full|telugu full|malayalam|kannada|bengali|bangla|hindi dubbed)\b/i,
  },
  {
    key: 'Bengali',
    queryRe: /\b(bengali|bangla|tolly)\b/i,
    positiveRe: /\b(bengali|bangla|prosenjit|dev|jeet|shakib khan|kolkata|dhallywood)\b|[\u0980-\u09FF]/i,
    excludeRe: /\b(bhojpuri|punjabi|tamil full|telugu full|hindi dubbed)\b/i,
  },
  {
    key: 'Marathi',
    queryRe: /\b(marathi)\b/i,
    positiveRe: /\b(marathi|laxmikant berde|ashok saraf|makarand|swapnil joshi|ankush chaudhari)\b|मराठी/i,
    excludeRe: /\b(bhojpuri|punjabi|tamil full|telugu full|bengali)\b/i,
  },
  {
    key: 'Malayalam',
    queryRe: /\b(malayalam|mollywood)\b/i,
    positiveRe: /\b(malayalam|mollywood|mohanlal|mammootty|fahadh|dulquer|nivin|tovino)\b|[\u0D00-\u0D7F]/i,
    excludeRe: /\b(hindi dubbed|in hindi|bhojpuri|punjabi|tamil full|telugu full)\b/i,
  },
  {
    key: 'Kannada',
    queryRe: /\b(kannada|sandalwood)\b/i,
    positiveRe: /\b(kannada|sandalwood|sudeep|darshan|puneeth|upendra|shivarajkumar)\b|[\u0C80-\u0CFF]/i,
    excludeRe: /\b(hindi dubbed|in hindi|bhojpuri|punjabi|tamil full|telugu full)\b/i,
  },
  {
    key: 'Gujarati',
    queryRe: /\b(gujarati)\b/i,
    positiveRe: /\b(gujarati|malhar thakar|naresh kanodia|vikram thakor|dhollywood)\b|[\u0A80-\u0AFF]/i,
    excludeRe: /\b(bhojpuri|punjabi|tamil full|telugu full|bengali)\b/i,
  },
  {
    key: 'English',
    queryRe: /\b(english movie|english full|english video)\b/i,
    positiveRe: /\b(english|hollywood|full movie|hd|4k)\b/i,
    excludeRe: /\b(hindi dubbed|in hindi|bhojpuri|punjabi|tamil|telugu|bengali|bangla|marathi|malayalam|kannada)\b|[\u0900-\u097F]/i,
  },
  {
    key: 'Hindi',
    queryRe: /\b(hindi|bollywood)\b/i,
    positiveRe: /.*/,
    excludeRe: /\b(bhojpuri|punjabi full movie|bengali full movie|bangla natok|bangla full movie|tamil full movie|telugu full movie|malayalam full movie|kannada full movie|marathi full movie|gujarati full movie)\b|[\u0980-\u0D7F]/i,
  },
];

export function filterMoviesByStrictLanguage(
  items: YouTubeMovieItem[],
  queryOrCategory: string
): YouTubeMovieItem[] {
  const sig = MOVIE_LANG_SIGNATURES.find((s) => s.queryRe.test(queryOrCategory));
  if (!sig) return items;

  const strict = items.filter((m) => {
    const hay = `${m.title} ${m.channelName} ${m.language}`;
    if (sig.excludeRe.test(hay)) return false;
    return sig.positiveRe.test(hay);
  });

  // Fallback to exclusion-only if positive match was too narrow (e.g. regional movie with short title)
  if (strict.length >= 4) return strict;
  const nonConflicting = items.filter((m) => {
    const hay = `${m.title} ${m.channelName} ${m.language}`;
    return !sig.excludeRe.test(hay);
  });
  return nonConflicting.length > 0 ? nonConflicting : items;
}

export async function getMovieCatalogPage(
  category: MovieGatewayCategory,
  page: number
): Promise<YouTubeMovieItem[]> {
  const safePage = Math.max(2, Math.min(30, page));
  const cfg = DEEP_CATEGORY_QUERIES[category] || DEEP_CATEGORY_QUERIES.All;
  const q1 = cfg.queries[(safePage - 2) % cfg.queries.length];
  const q2 = cfg.queries[(safePage - 1) % cfg.queries.length];
  const yearBump = safePage > cfg.queries.length + 1 ? ` ${2026 - ((safePage - 2) % 18)}` : '';

  const [r1, r2] = await Promise.all([
    searchYouTubeGateway(`${q1}${yearBump}`, {
      category: category === 'All' ? 'Full Movies' : category,
      language: cfg.language,
      longOnly: cfg.longOnly,
      limit: 18,
    }),
    q2 !== q1
      ? searchYouTubeGateway(`${q2}${yearBump}`, {
          category: category === 'All' ? 'Full Movies' : category,
          language: cfg.language,
          longOnly: cfg.longOnly,
          limit: 14,
        })
      : Promise.resolve([]),
  ]);

  const seen = new Set<string>();
  const combined: YouTubeMovieItem[] = [];
  for (const m of [...r1, ...r2]) {
    if (seen.has(m.videoId)) continue;
    seen.add(m.videoId);
    combined.push(m);
  }

  // Apply strict language isolation for regional / Hindi categories
  if (category === 'Bhojpuri' || category === 'Tamil' || category === 'Punjabi') {
    return filterMoviesByStrictLanguage(combined, category);
  }
  if (
    category === 'Comedy' ||
    category === 'Action' ||
    category === '90s Classic' ||
    category === 'Horror' ||
    category === 'Romance'
  ) {
    return filterMoviesByStrictLanguage(combined, 'hindi');
  }
  return combined;
}

export async function searchMoviesGatewayPage(
  rawQuery: string,
  page: number,
  longOnly: boolean
): Promise<YouTubeMovieItem[]> {
  const q = rawQuery.trim().slice(0, 120);
  if (!q) return [];
  const safePage = Math.max(1, Math.min(25, page));

  const modifiers = [
    '',
    'full movie HD',
    'superhit 4K',
    'best scenes collection',
    'new 2025 2026',
    'blockbuster HD',
    'classic hit',
    'official full',
    'latest video HD',
    'superhit part',
  ];

  let tasks: Array<Promise<YouTubeMovieItem[]>>;
  if (safePage === 1) {
    const page1Queries: Array<{ text: string; long: boolean }> = [
      { text: q, long: longOnly },
      { text: `${q} full movie HD`, long: true },
      { text: `${q} latest 2025 2026`, long: longOnly },
      { text: `${q} superhit full movie`, long: true },
      { text: `${q} classic old hit`, long: longOnly },
      { text: `${q} blockbuster HD`, long: true },
      { text: `${q} official full video`, long: false },
      { text: `${q} action comedy movie`, long: true },
      { text: `${q} best scenes`, long: false },
      { text: `${q} new release`, long: longOnly },
      { text: `${q} 4K full movie`, long: true },
      { text: `${q} superhit collection`, long: false },
    ];
    tasks = page1Queries.map((entry) =>
      searchYouTubeGateway(entry.text, { longOnly: entry.long, limit: 40 })
    );
  } else {
    const mod1 = modifiers[(safePage - 1) % modifiers.length];
    const mod2 = modifiers[safePage % modifiers.length];
    const mod3 = modifiers[(safePage + 3) % modifiers.length];
    const yearMod = ` ${2026 - ((safePage * 2) % 28)}`;
    tasks = [
      searchYouTubeGateway(`${q} ${mod1}${yearMod}`.trim(), { longOnly, limit: 35 }),
      searchYouTubeGateway(`${q} ${mod2}${yearMod}`.trim(), { longOnly: false, limit: 30 }),
      searchYouTubeGateway(`${q} ${mod3}`.trim(), { longOnly: true, limit: 30 }),
    ];
  }

  const settled = await Promise.allSettled(tasks);
  const seen = new Set<string>();
  const combined: YouTubeMovieItem[] = [];
  for (const r of settled) {
    if (r.status !== 'fulfilled') continue;
    for (const item of r.value) {
      if (seen.has(item.videoId)) continue;
      seen.add(item.videoId);
      combined.push(item);
    }
  }

  return filterMoviesByStrictLanguage(combined, q);
}

// Compact formatters matching YouTube style (10.3K, 2.3M, 72.2K)
export function formatCompactCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(n));
}

export function parseDurationToSec(text?: string): number {
  if (!text) return 0;
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number(p.replace(/[^\d]/g, '')));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

export function formatSecToDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function parseCompactNumber(text?: string): number {
  if (!text) return 0;
  const cleaned = text.replace(/,/g, '').trim();
  const match = cleaned.match(/([\d.]+)\s*([KMB])?/i);
  if (!match) return 0;
  const num = parseFloat(match[1]);
  if (!Number.isFinite(num)) return 0;
  const unit = (match[2] || '').toUpperCase();
  if (unit === 'B') return Math.round(num * 1_000_000_000);
  if (unit === 'M') return Math.round(num * 1_000_000);
  if (unit === 'K') return Math.round(num * 1_000);
  return Math.round(num);
}

function extractYear(title: string, publishedText: string): string {
  const titleYear = title.match(/\b(19[7-9]\d|20[0-2]\d)\b/);
  if (titleYear) return titleYear[1];
  const nowYear = new Date().getFullYear();
  const yearsAgo = publishedText.match(/(\d+)\s+year/i);
  if (yearsAgo) {
    return String(Math.max(1980, nowYear - Number(yearsAgo[1])));
  }
  return String(nowYear);
}

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function isValidYouTubeId(id: string): boolean {
  return YT_ID_RE.test(id);
}

export function extractYouTubeIdFromInput(input: string): string | null {
  const trimmed = input.trim();
  if (YT_ID_RE.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const seg = u.pathname.split('/').filter(Boolean)[0];
      if (seg && YT_ID_RE.test(seg)) return seg;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const v = u.searchParams.get('v');
      if (v && YT_ID_RE.test(v)) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && parts[1] && YT_ID_RE.test(parts[1])) {
        return parts[1];
      }
    }
  } catch {
    // not a URL
  }
  return null;
}

function estimateEngagement(videoId: string, viewsNum: number, channelName: string) {
  const h = deterministicHash(videoId);
  const ch = deterministicHash(channelName.toLowerCase());
  const baseViews = viewsNum > 0 ? viewsNum : 45_000 + (h % 450_000);
  const likeRatio = 0.012 + ((h % 28) / 1000); // ~1.2% - 4%
  const likesNum = Math.max(120, Math.round(baseViews * likeRatio));
  const commentsNum = Math.max(24, Math.round(likesNum * (0.04 + ((h % 7) / 100))));
  const subBase =
    /shemaroo|goldmines|t-series|sony|zee|ultra|pen|eros|yrf|dharma/i.test(channelName)
      ? 4_200_000 + (ch % 42_000_000)
      : 65_000 + (ch % 1_800_000);
  return {
    viewsNum: baseViews,
    likesNum,
    commentsNum,
    subscriberCountNum: subBase,
  };
}

export async function searchYouTubeGateway(
  rawQuery: string,
  options?: {
    category?: Exclude<MovieGatewayCategory, 'All'>;
    language?: string;
    longOnly?: boolean;
    limit?: number;
  }
): Promise<YouTubeMovieItem[]> {
  const query = rawQuery.trim().slice(0, 120);
  if (!query) return [];

  const sp = options?.longOnly ? '&sp=EgIYAg%253D%253D' : '';
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}${sp}`;

  try {
    const res = await fetch(url, {
      headers: YT_HEADERS,
      signal: AbortSignal.timeout(7500),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!match) return [];
    const data = JSON.parse(match[1]);
    const sections =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
        ?.contents || [];

    const results: YouTubeMovieItem[] = [];
    const seen = new Set<string>();
    const maxItems = options?.limit ?? 24;

    for (const sec of sections) {
      const items = sec?.itemSectionRenderer?.contents || [];
      for (const it of items) {
        const vr = it?.videoRenderer;
        const videoId = vr?.videoId;
        if (!videoId || !YT_ID_RE.test(videoId) || seen.has(videoId)) continue;

        const durationText = vr?.lengthText?.simpleText || '';
        // Skip live streams & tiny shorts when searching movies
        if (!durationText) continue;
        const durationSec = parseDurationToSec(durationText);
        if (options?.longOnly && durationSec < 25 * 60) continue;
        if (!options?.longOnly && durationSec < 60) continue;

        const rawTitle =
          vr?.title?.runs?.map((r: any) => r?.text || '').join('').trim() || '';
        const title = rawTitle.replace(/\byoutube\b/gi, 'sonuluckyapp');
        if (!title) continue;

        const rawChannelName =
          vr?.ownerText?.runs?.[0]?.text ||
          vr?.longBylineText?.runs?.[0]?.text ||
          'Cinema Studio';
        const channelName = rawChannelName.replace(/\byoutube\b/gi, 'Studio');
        const channelId =
          vr?.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || undefined;
        const verified = Boolean(
          vr?.ownerBadges?.some((b: any) =>
            /VERIFIED/i.test(b?.metadataBadgeRenderer?.style || '')
          )
        );
        const channelAvatar =
          vr?.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.thumbnail
            ?.thumbnails?.[0]?.url || '';

        const rawViews =
          vr?.viewCountText?.simpleText ||
          vr?.shortViewCountText?.simpleText ||
          '';
        const parsedViews = parseCompactNumber(rawViews);
        const publishedText = vr?.publishedTimeText?.simpleText || '';
        const year = extractYear(title, publishedText);
        const est = estimateEngagement(videoId, parsedViews, channelName);
        const isFullMovie = durationSec >= 40 * 60;

        const inferredCategory: Exclude<MovieGatewayCategory, 'All'> =
          options?.category ||
          (isFullMovie
            ? /comedy|hera pheri|khiladi|dhamaal|golmaal|funny|hasya/i.test(title)
              ? 'Comedy'
              : /south|telugu|tamil|goldmines|kgf|pushpa|hindi dubbed/i.test(title)
              ? 'South Dubbed'
              : /bhojpuri|khesari|pawan|nirahua/i.test(title)
              ? 'Bhojpuri'
              : /horror|bhoot|scary|chudail/i.test(title)
              ? 'Horror'
              : /hollywood|english/i.test(title)
              ? 'Hollywood'
              : /199\d|90s|classic/i.test(title)
              ? '90s Classic'
              : /love|romantic|ishq|pyaar|dil/i.test(title)
              ? 'Romance'
              : 'Full Movies'
            : 'Videos');

        const inferredLang =
          options?.language ||
          (/bhojpuri/i.test(title)
            ? 'Bhojpuri'
            : /dubbed/i.test(title)
            ? 'Hindi Dubbed'
            : /punjabi/i.test(title)
            ? 'Punjabi'
            : 'Hindi');

        const rawThumbs: Array<{ url?: string; width?: number; height?: number }> = Array.isArray(
          vr?.thumbnail?.thumbnails
        )
          ? vr.thumbnail.thumbnails
          : [];
        const sortedThumbs = [...rawThumbs]
          .filter((t) => typeof t?.url === 'string' && t.url.startsWith('http') && (t.width || 0) >= 240)
          .sort((a, b) => (b.width || 0) - (a.width || 0));
        const realThumb = sortedThumbs[0]?.url || '';
        // Prefer YouTube's actual returned thumbnail URL (ignoring synthetic maxres/sd guesses that return grey 120x90 boxes)
        const thumbnailUrl = realThumb && !/\/maxresdefault\.jpg|\/sddefault\.jpg/i.test(realThumb)
          ? realThumb
          : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

        // Extract honest resolution badge from YouTube's real videoRenderer.badges (never guess Full HD without a real badge)
        const badgeLabels: string[] = Array.isArray(vr?.badges)
          ? vr.badges
              .map((b: any) => String(b?.metadataBadgeRenderer?.label || '').trim().toUpperCase())
              .filter(Boolean)
          : [];
        const has4kBadge = badgeLabels.some((lbl) => lbl === '4K' || lbl === '8K' || lbl === '2160P');
        const hasHdBadge = badgeLabels.some((lbl) => lbl === 'HD' || lbl === '1080P' || lbl === '720P');
        const resolutionBadge: YouTubeMovieItem['resolutionBadge'] = has4kBadge
          ? '4K'
          : hasHdBadge
          ? /\b1080p\b|\bfull hd\b/i.test(title)
            ? '1080p'
            : '720p'
          : 'SD';

        seen.add(videoId);
        results.push({
          id: videoId,
          videoId,
          title,
          channelName,
          channelId,
          channelAvatar,
          channelVerified: verified,
          subscriberCountNum: est.subscriberCountNum,
          subscriberCountText: formatCompactCount(est.subscriberCountNum),
          thumbnailUrl,
          durationText,
          durationSec,
          viewsNum: est.viewsNum,
          viewsText: formatCompactCount(est.viewsNum),
          likesNum: est.likesNum,
          likesText: formatCompactCount(est.likesNum),
          commentsNum: est.commentsNum,
          commentsText: formatCompactCount(est.commentsNum),
          year,
          language: inferredLang,
          category: inferredCategory,
          isFullMovie,
          publishedText,
          resolutionBadge,
        });

        if (results.length >= maxItems) break;
      }
      if (results.length >= maxItems) break;
    }

    return results;
  } catch {
    return [];
  }
}

// In-memory catalog cache (30 minutes TTL)
interface CatalogCache {
  updatedAt: number;
  items: YouTubeMovieItem[];
  byId: Map<string, YouTubeMovieItem>;
}

let catalogCache: CatalogCache | null = null;
let catalogInflight: Promise<CatalogCache> | null = null;
const CATALOG_TTL_MS = 30 * 60 * 1000;

export async function getMovieCatalog(forceRefresh = false): Promise<YouTubeMovieItem[]> {
  const now = Date.now();
  if (!forceRefresh && catalogCache && now - catalogCache.updatedAt < CATALOG_TTL_MS && catalogCache.items.length > 0) {
    return catalogCache.items;
  }
  if (catalogInflight && !forceRefresh) {
    const c = await catalogInflight;
    return c.items;
  }

  catalogInflight = (async () => {
    const tasks: Array<Promise<YouTubeMovieItem[]>> = [];
    for (const group of CATEGORY_QUERIES) {
      for (const q of group.queries) {
        tasks.push(
          searchYouTubeGateway(q, {
            category: group.category,
            language: group.language,
            longOnly: group.longOnly,
            limit: 18,
          })
        );
      }
    }

    const settled = await Promise.allSettled(tasks);
    const byId = new Map<string, YouTubeMovieItem>();
    const buckets: YouTubeMovieItem[][] = [];

    for (const r of settled) {
      if (r.status === 'fulfilled' && r.value.length > 0) {
        buckets.push(r.value);
      }
    }

    // Interleave across categories first, then strictly alternate Movies & Videos so "All" mixes both from card #1
    const maxLen = buckets.reduce((m, b) => Math.max(m, b.length), 0);
    const moviesPool: YouTubeMovieItem[] = [];
    const videosPool: YouTubeMovieItem[] = [];
    for (let i = 0; i < maxLen; i++) {
      for (const b of buckets) {
        const item = b[i];
        if (!item || byId.has(item.videoId)) continue;
        byId.set(item.videoId, item);
        if (item.category === 'Videos' || !item.isFullMovie) {
          videosPool.push(item);
        } else {
          moviesPool.push(item);
        }
      }
    }

    const merged: YouTubeMovieItem[] = [];
    let mi = 0;
    let vi = 0;
    while (mi < moviesPool.length || vi < videosPool.length) {
      if (mi < moviesPool.length) merged.push(moviesPool[mi++]);
      if (mi < moviesPool.length) merged.push(moviesPool[mi++]);
      if (vi < videosPool.length) merged.push(videosPool[vi++]);
    }

    // Keep previous cache if network transiently failed
    if (merged.length === 0 && catalogCache && catalogCache.items.length > 0) {
      return catalogCache;
    }

    catalogCache = {
      updatedAt: Date.now(),
      items: merged,
      byId,
    };
    return catalogCache;
  })();

  try {
    const built = await catalogInflight;
    return built.items;
  } finally {
    catalogInflight = null;
  }
}

// Fetch live watch details (likes, subscribers, embeddability, description) for a single videoId
const detailCache = new Map<string, { at: number; data: Partial<YouTubeMovieItem> & { playableInEmbed: boolean } }>();

export async function getYouTubeVideoDetails(
  videoId: string
): Promise<(Partial<YouTubeMovieItem> & { playableInEmbed: boolean }) | null> {
  if (!YT_ID_RE.test(videoId)) return null;
  const cached = detailCache.get(videoId);
  if (cached && Date.now() - cached.at < 20 * 60 * 1000) {
    return cached.data;
  }

  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
      headers: YT_HEADERS,
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) return null;
    const html = await res.text();

    const likeFactoid = html.match(
      /"factoidRenderer":\{"value":\{"simpleText":"([^"]+)"\},"label":\{"simpleText":"Likes"\}/
    );
    const subMatch = html.match(
      /"subscriberCountText":\{[^}]*"simpleText":"([^"]+)"/
    );
    const titleMatch = html.match(/<meta name="title" content="([^"]+)"/);
    const authorMatch = html.match(/"author":"([^"]+)"/);
    const viewsMatch = html.match(/"viewCount":"(\d+)"/);
    const lengthMatch = html.match(/"lengthSeconds":"(\d+)"/);
    const embMatch = html.match(/"playableInEmbed":(true|false)/);
    const yearMatch = html.match(/"publishDate":"(\d{4})-/);

    const likesTextRaw = likeFactoid?.[1];
    const likesNum = likesTextRaw ? parseCompactNumber(likesTextRaw) : undefined;
    const subRaw = subMatch?.[1]?.replace(/\s*subscribers?/i, '').trim();
    const subNum = subRaw ? parseCompactNumber(subRaw) : undefined;
    const viewsNum = viewsMatch ? Number(viewsMatch[1]) : undefined;
    const durationSec = lengthMatch ? Number(lengthMatch[1]) : undefined;

    const patch: Partial<YouTubeMovieItem> & { playableInEmbed: boolean } = {
      videoId,
      id: videoId,
      playableInEmbed: embMatch ? embMatch[1] === 'true' : true,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    };
    if (titleMatch?.[1]) {
      patch.title = titleMatch[1]
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");
    }
    if (authorMatch?.[1]) patch.channelName = authorMatch[1];
    if (likesNum && likesNum > 0) {
      patch.likesNum = likesNum;
      patch.likesText = formatCompactCount(likesNum);
    }
    if (subNum && subNum > 0) {
      patch.subscriberCountNum = subNum;
      patch.subscriberCountText = formatCompactCount(subNum);
    }
    if (viewsNum && viewsNum > 0) {
      patch.viewsNum = viewsNum;
      patch.viewsText = formatCompactCount(viewsNum);
    }
    if (durationSec && durationSec > 0) {
      patch.durationSec = durationSec;
      patch.durationText = formatSecToDuration(durationSec);
      patch.isFullMovie = durationSec >= 40 * 60;
    }
    if (yearMatch?.[1]) patch.year = yearMatch[1];

    detailCache.set(videoId, { at: Date.now(), data: patch });
    return patch;
  } catch {
    return { videoId, id: videoId, playableInEmbed: true };
  }
}

export function getCachedMovieById(videoId: string): YouTubeMovieItem | undefined {
  return catalogCache?.byId.get(videoId);
}

// Find a verified embed-playable copy of the same movie/video (preferring real 4K/1080p/720p HD badges when requested)
export async function findPlayableAlternative(
  blockedVideoId: string,
  titleHint: string,
  preferHd = false
): Promise<YouTubeMovieItem | null> {
  const cleaned = titleHint
    .replace(/\b(4k|hd|full movie|official|hindi dubbed|sonuluckyapp|youtube|latest|new|202\d)\b/gi, ' ')
    .replace(/[|•()[\]{}:,!?]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 72);

  if (!cleaned) return null;

  const searchQuery = preferHd ? `${cleaned} 4K 1080p full movie` : `${cleaned} full movie`;
  const candidates = await searchYouTubeGateway(searchQuery, {
    longOnly: false,
    limit: 16,
  });

  const badgeRank = (b?: YouTubeMovieItem['resolutionBadge']) =>
    b === '4K' ? 4 : b === '1080p' ? 3 : b === '720p' ? 2 : 1;

  const filtered = candidates
    .filter((c) => c.videoId !== blockedVideoId)
    .sort((a, b) => (preferHd ? badgeRank(b.resolutionBadge) - badgeRank(a.resolutionBadge) : 0))
    .slice(0, 8);

  for (const item of filtered) {
    if (preferHd && item.resolutionBadge === 'SD') continue;
    try {
      const detail = await getYouTubeVideoDetails(item.videoId);
      if (detail?.playableInEmbed !== false) {
        return {
          ...item,
          thumbnailUrl: item.thumbnailUrl || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`,
        };
      }
    } catch {
      // continue checking next candidate
    }
  }
  return null;
}

// ---------------- YOUTUBE CHANNEL & PLAYLIST RSS SYNC GATEWAY ----------------

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
}

function formatPublishedAgo(iso: string): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return 'New upload';
  const diffMin = Math.max(1, Math.floor((Date.now() - t) / 60000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(iso).toLocaleDateString();
}

export async function resolveYouTubeSourceInput(rawInput: string): Promise<{
  sourceType: 'channel' | 'playlist';
  feedId: string;
  title: string;
  url: string;
} | null> {
  const input = rawInput.trim();
  if (!input) return null;

  // Direct UC... channel ID
  if (/^UC[A-Za-z0-9_-]{20,26}$/.test(input)) {
    return {
      sourceType: 'channel',
      feedId: input,
      title: `Channel (${input.slice(-6)})`,
      url: `https://www.youtube.com/channel/${input}`,
    };
  }

  // Direct PL... / UU... playlist ID
  if (/^(PL|UU|OLAK5uy_)[A-Za-z0-9_-]{10,48}$/.test(input)) {
    return {
      sourceType: 'playlist',
      feedId: input,
      title: `Playlist (${input.slice(-6)})`,
      url: `https://www.youtube.com/playlist?list=${input}`,
    };
  }

  // Build URL from @handle or full URL
  let targetUrl = input;
  if (input.startsWith('@')) {
    targetUrl = `https://www.youtube.com/${input}`;
  } else if (!/^https?:\/\//i.test(input)) {
    targetUrl = `https://www.youtube.com/@${input.replace(/^@+/, '')}`;
  }

  try {
    const parsed = new URL(targetUrl);
    const listParam = parsed.searchParams.get('list');
    if (listParam && /^[A-Za-z0-9_-]{10,60}$/.test(listParam)) {
      return {
        sourceType: 'playlist',
        feedId: listParam,
        title: `Synced Playlist`,
        url: `https://www.youtube.com/playlist?list=${encodeURIComponent(listParam)}`,
      };
    }

    const chPath = parsed.pathname.match(/\/channel\/(UC[A-Za-z0-9_-]{20,26})/);
    if (chPath) {
      return {
        sourceType: 'channel',
        feedId: chPath[1],
        title: `Synced Channel`,
        url: `https://www.youtube.com/channel/${chPath[1]}`,
      };
    }

    // Resolve @handle / custom URL via channel HTML
    const res = await fetch(parsed.toString(), {
      headers: YT_HEADERS,
      signal: AbortSignal.timeout(7500),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const extId =
      html.match(/"externalId":"(UC[A-Za-z0-9_-]{20,26})"/)?.[1] ||
      html.match(/<meta itemprop="identifier" content="(UC[A-Za-z0-9_-]{20,26})"/)?.[1] ||
      html.match(/channel_id=(UC[A-Za-z0-9_-]{20,26})/)?.[1];
    if (!extId) return null;

    const ogTitle =
      html.match(/<meta property="og:title" content="([^"]+)"/)?.[1] ||
      html.match(/<title>([^<]+)<\/title>/)?.[1] ||
      input;
    const cleanTitle = decodeXmlEntities(ogTitle).replace(/\s*-\s*YouTube\s*$/i, '').trim().slice(0, 80);

    return {
      sourceType: 'channel',
      feedId: extId,
      title: cleanTitle || `Channel (${extId.slice(-6)})`,
      url: `https://www.youtube.com/channel/${extId}`,
    };
  } catch {
    return null;
  }
}

function extractRealThumbnailFromRenderer(
  videoId: string,
  renderer: any
): string {
  const rawThumbs: Array<{ url?: string; width?: number }> = Array.isArray(
    renderer?.thumbnail?.thumbnails
  )
    ? renderer.thumbnail.thumbnails
    : Array.isArray(renderer?.contentImage?.thumbnailViewModel?.image?.sources)
    ? renderer.contentImage.thumbnailViewModel.image.sources
    : [];
  const sorted = [...rawThumbs]
    .filter(
      (t) =>
        typeof t?.url === 'string' &&
        t.url.startsWith('http') &&
        (t.width || 0) >= 240
    )
    .sort((a, b) => (b.width || 0) - (a.width || 0));
  const best = sorted[0]?.url || '';
  if (best && !/\/maxresdefault\.jpg|\/sddefault\.jpg/i.test(best)) {
    return best;
  }
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

function collectRendererItems(
  node: any,
  out: any[],
  depth = 0
): void {
  if (!node || typeof node !== 'object' || depth > 16 || out.length >= 40) return;
  if (Array.isArray(node)) {
    for (const child of node) {
      collectRendererItems(child, out, depth + 1);
      if (out.length >= 40) return;
    }
    return;
  }
  if (node.videoRenderer?.videoId) {
    out.push(node.videoRenderer);
    return;
  }
  if (node.gridVideoRenderer?.videoId) {
    out.push(node.gridVideoRenderer);
    return;
  }
  if (node.playlistVideoRenderer?.videoId) {
    out.push(node.playlistVideoRenderer);
    return;
  }
  if (node.lockupViewModel?.contentId && YT_ID_RE.test(node.lockupViewModel.contentId)) {
    out.push(node.lockupViewModel);
    return;
  }
  for (const key of Object.keys(node)) {
    if (key === 'thumbnail' || key === 'navigationEndpoint' || key === 'trackingParams' || key === 'image') continue;
    collectRendererItems(node[key], out, depth + 1);
    if (out.length >= 40) return;
  }
}

async function fetchHtmlUploadsForSource(
  source: Pick<SyncedYouTubeSource, 'sourceType' | 'feedId' | 'title'>
): Promise<{ title: string; items: YouTubeMovieItem[] }> {
  const pageUrl =
    source.sourceType === 'playlist'
      ? `https://www.youtube.com/playlist?list=${encodeURIComponent(source.feedId)}`
      : `https://www.youtube.com/channel/${encodeURIComponent(source.feedId)}/videos`;

  try {
    const res = await fetch(pageUrl, {
      headers: YT_HEADERS,
      signal: AbortSignal.timeout(9500),
    });
    if (!res.ok) return { title: source.title, items: [] };
    const html = await res.text();
    const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!match) return { title: source.title, items: [] };

    const data = JSON.parse(match[1]);
    const rawPageTitle =
      data?.metadata?.channelMetadataRenderer?.title ||
      data?.metadata?.playlistMetadataRenderer?.title ||
      html.match(/<meta property="og:title" content="([^"]+)"/)?.[1] ||
      source.title;
    const resolvedTitle = decodeXmlEntities(String(rawPageTitle))
      .replace(/\s*-\s*YouTube\s*$/i, '')
      .trim()
      .slice(0, 80) || source.title;

    const renderers: any[] = [];
    collectRendererItems(data?.contents || data, renderers);

    const items: YouTubeMovieItem[] = [];
    const seen = new Set<string>();

    for (const r of renderers) {
      const videoId = r?.videoId || r?.contentId;
      if (!videoId || !YT_ID_RE.test(videoId) || seen.has(videoId)) continue;
      seen.add(videoId);

      const metaRows =
        r?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];

      const rawTitle =
        r?.title?.runs?.map((x: any) => x?.text || '').join('') ||
        r?.title?.simpleText ||
        r?.metadata?.lockupMetadataViewModel?.title?.content ||
        '';
      const title = decodeXmlEntities(String(rawTitle))
        .replace(/\byoutube\b/gi, 'sonuluckyapp')
        .trim();
      if (!title) continue;

      const authorRaw =
        r?.shortBylineText?.runs?.[0]?.text ||
        r?.longBylineText?.runs?.[0]?.text ||
        r?.ownerText?.runs?.[0]?.text ||
        metaRows?.[0]?.metadataParts?.[0]?.text?.content ||
        resolvedTitle;
      const channelName = decodeXmlEntities(String(authorRaw))
        .replace(/\byoutube\b/gi, 'Studio')
        .trim();

      const durationText =
        r?.lengthText?.simpleText ||
        r?.thumbnailOverlays?.find((o: any) => o?.thumbnailOverlayTimeStatusRenderer)
          ?.thumbnailOverlayTimeStatusRenderer?.text?.simpleText ||
        r?.contentImage?.thumbnailViewModel?.overlays?.[0]?.thumbnailBottomOverlayViewModel?.badges?.[0]
          ?.thumbnailBadgeViewModel?.text ||
        '';
      const durationSec = parseDurationToSec(durationText);
      const isFullMovie =
        durationSec >= 40 * 60 ||
        /full movie|complete film|movie hd|4k movie|episode/i.test(title);

      const secondRowParts = Array.isArray(metaRows?.[1]?.metadataParts)
        ? metaRows[1].metadataParts.map((p: any) => String(p?.text?.content || '')).filter(Boolean)
        : [];
      const rawViews =
        r?.viewCountText?.simpleText ||
        r?.shortViewCountText?.simpleText ||
        r?.videoInfo?.runs?.map((x: any) => x?.text || '').join('') ||
        secondRowParts.find((t: string) => /view/i.test(t)) ||
        '';
      const parsedViews = parseCompactNumber(rawViews);
      const publishedText =
        r?.publishedTimeText?.simpleText ||
        r?.videoInfo?.runs?.find((x: any) => /ago|year|month|day|hour/i.test(x?.text || ''))?.text ||
        secondRowParts.find((t: string) => /ago|year|month|day|hour/i.test(t)) ||
        'New upload';
      const year = extractYear(title, publishedText);
      const est = estimateEngagement(videoId, parsedViews, channelName);

      const badgeLabels: string[] = Array.isArray(r?.badges)
        ? r.badges
            .map((b: any) => String(b?.metadataBadgeRenderer?.label || '').trim().toUpperCase())
            .filter(Boolean)
        : [];
      const has4kBadge = badgeLabels.some((lbl) => lbl === '4K' || lbl === '8K' || lbl === '2160P');
      const hasHdBadge = badgeLabels.some((lbl) => lbl === 'HD' || lbl === '1080P' || lbl === '720P');
      const resolutionBadge: YouTubeMovieItem['resolutionBadge'] = has4kBadge
        ? '4K'
        : hasHdBadge
        ? /\b1080p\b|\bfull hd\b/i.test(title)
          ? '1080p'
          : '720p'
        : 'SD';

      items.push({
        id: videoId,
        videoId,
        title,
        channelName,
        channelId: source.sourceType === 'channel' ? source.feedId : undefined,
        channelAvatar: '',
        channelVerified: true,
        subscriberCountNum: est.subscriberCountNum,
        subscriberCountText: formatCompactCount(est.subscriberCountNum),
        thumbnailUrl: extractRealThumbnailFromRenderer(videoId, r),
        durationText: durationText || (isFullMovie ? 'Full' : 'New'),
        durationSec: durationSec || (isFullMovie ? 5400 : 600),
        viewsNum: est.viewsNum,
        viewsText: formatCompactCount(est.viewsNum),
        likesNum: est.likesNum,
        likesText: formatCompactCount(est.likesNum),
        commentsNum: est.commentsNum,
        commentsText: formatCompactCount(est.commentsNum),
        year,
        language: /bhojpuri/i.test(title) ? 'Bhojpuri' : /tamil/i.test(title) ? 'Tamil' : 'Hindi',
        category: isFullMovie ? 'Full Movies' : 'Videos',
        isFullMovie,
        publishedText,
        resolutionBadge,
      });

      if (items.length >= 25) break;
    }

    return { title: resolvedTitle, items };
  } catch {
    return { title: source.title, items: [] };
  }
}

export async function fetchRssUploadsForSource(
  source: Pick<SyncedYouTubeSource, 'sourceType' | 'feedId' | 'title'>
): Promise<{ title: string; items: YouTubeMovieItem[] }> {
  const feedUrl =
    source.sourceType === 'playlist'
      ? `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(source.feedId)}`
      : `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(source.feedId)}`;

  try {
    const res = await fetch(feedUrl, {
      headers: YT_HEADERS,
      signal: AbortSignal.timeout(5500),
    });
    if (res.ok) {
      const xml = await res.text();
      const feedTitleRaw = xml.match(/<feed[^>]*>[\s\S]*?<title>([^<]+)<\/title>/)?.[1];
      const resolvedTitle = feedTitleRaw ? decodeXmlEntities(feedTitleRaw).trim().slice(0, 80) : source.title;

      const entryMatches = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
      const items: YouTubeMovieItem[] = [];
      const seen = new Set<string>();

      for (const entry of entryMatches.slice(0, 25)) {
        const videoId = entry.match(/<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>/)?.[1];
        if (!videoId || seen.has(videoId)) continue;
        seen.add(videoId);

        const rawTitle = entry.match(/<title>([^<]+)<\/title>/)?.[1] || 'New Upload';
        const title = decodeXmlEntities(rawTitle).replace(/\byoutube\b/gi, 'sonuluckyapp').trim();
        const authorRaw = entry.match(/<author>\s*<name>([^<]+)<\/name>/)?.[1] || resolvedTitle;
        const channelName = decodeXmlEntities(authorRaw).replace(/\byoutube\b/gi, 'Studio').trim();
        const published = entry.match(/<published>([^<]+)<\/published>/)?.[1] || new Date().toISOString();
        const viewsRaw = entry.match(/<media:statistics views="(\d+)"/)?.[1];
        const viewsNum = viewsRaw ? Number(viewsRaw) : 1200;
        const est = estimateEngagement(videoId, viewsNum, channelName);
        const isFullMovie = /full movie|complete film|movie hd|4k movie|episode/i.test(title);
        const year = String(new Date(published).getFullYear() || new Date().getFullYear());

        items.push({
          id: videoId,
          videoId,
          title,
          channelName,
          channelId: source.sourceType === 'channel' ? source.feedId : undefined,
          channelAvatar: '',
          channelVerified: true,
          subscriberCountNum: est.subscriberCountNum,
          subscriberCountText: formatCompactCount(est.subscriberCountNum),
          thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          durationText: isFullMovie ? 'Full' : 'New',
          durationSec: isFullMovie ? 5400 : 600,
          viewsNum: est.viewsNum,
          viewsText: formatCompactCount(est.viewsNum),
          likesNum: est.likesNum,
          likesText: formatCompactCount(est.likesNum),
          commentsNum: est.commentsNum,
          commentsText: formatCompactCount(est.commentsNum),
          year,
          language: /bhojpuri/i.test(title) ? 'Bhojpuri' : /tamil/i.test(title) ? 'Tamil' : 'Hindi',
          category: isFullMovie ? 'Full Movies' : 'Videos',
          isFullMovie,
          publishedText: formatPublishedAgo(published),
          resolutionBadge: 'SD',
        });
      }

      if (items.length > 0) {
        return { title: resolvedTitle, items };
      }
    }
  } catch {
    // Fall back to HTML page ytInitialData parser below
  }

  return fetchHtmlUploadsForSource(source);
}

// ---------------- PERSISTENT ENGAGEMENT & COMMENTS STORE ----------------

interface MovieStoreFile {
  users: Record<string, UserMovieState>;
  comments: Record<string, MovieCommentItem[]>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'movie_engagement.json');

function ensureStore(): MovieStoreFile {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
          comments: parsed.comments && typeof parsed.comments === 'object' ? parsed.comments : {},
        };
      }
    }
  } catch {
    // recreate clean store on parse error
  }
  return { users: {}, comments: {} };
}

let memoryStore: MovieStoreFile | null = null;

function readStore(): MovieStoreFile {
  if (!memoryStore) {
    memoryStore = ensureStore();
  }
  return memoryStore;
}

function writeStore(): void {
  if (!memoryStore) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(memoryStore, null, 2), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
  } catch {
    // ignore transient write errors
  }
}

function defaultUserState(): UserMovieState {
  return {
    likedIds: [],
    dislikedIds: [],
    savedIds: [],
    savedMovies: [],
    subscribedChannels: [],
    historyIds: [],
    historyEntries: [],
    syncedSources: [],
    syncedUploads: [],
  };
}

function hydrateUserState(raw?: Partial<UserMovieState>): UserMovieState {
  return {
    likedIds: Array.isArray(raw?.likedIds) ? raw!.likedIds : [],
    dislikedIds: Array.isArray(raw?.dislikedIds) ? raw!.dislikedIds : [],
    savedIds: Array.isArray(raw?.savedIds) ? raw!.savedIds : [],
    savedMovies: Array.isArray(raw?.savedMovies) ? raw!.savedMovies : [],
    subscribedChannels: Array.isArray(raw?.subscribedChannels) ? raw!.subscribedChannels : [],
    historyIds: Array.isArray(raw?.historyIds) ? raw!.historyIds : [],
    historyEntries: Array.isArray(raw?.historyEntries) ? raw!.historyEntries : [],
    syncedSources: Array.isArray(raw?.syncedSources) ? raw!.syncedSources : [],
    syncedUploads: Array.isArray(raw?.syncedUploads) ? raw!.syncedUploads : [],
  };
}

export function getUserMovieState(userId: string): UserMovieState {
  const store = readStore();
  store.users[userId] = hydrateUserState(store.users[userId]);
  return store.users[userId];
}

export function recordWatchHistoryEntry(
  userId: string,
  entry: Omit<WatchHistoryEntry, 'watchedAt'>
): WatchHistoryEntry[] {
  const store = readStore();
  const state = hydrateUserState(store.users[userId]);
  store.users[userId] = state;

  const id = String(entry.id || '').trim().slice(0, 128);
  const kind: WatchHistoryEntry['kind'] =
    entry.kind === 'music' ? 'music' : entry.kind === 'video' ? 'video' : 'movie';
  if (!id) return state.historyEntries;

  const existing = state.historyEntries.find((h) => h.kind === kind && h.id === id);
  const safeDuration = Number.isFinite(entry.durationSec) && entry.durationSec > 0 ? Math.round(entry.durationSec) : existing?.durationSec || 0;
  const rawPos = Number.isFinite(entry.positionSec) && entry.positionSec >= 0 ? Math.round(entry.positionSec) : existing?.positionSec || 0;
  const safePos = safeDuration > 0 ? Math.min(rawPos, safeDuration) : rawPos;

  const nextEntry: WatchHistoryEntry = {
    id,
    kind,
    title: String(entry.title || existing?.title || 'Untitled').slice(0, 200),
    subtitle: String(entry.subtitle || existing?.subtitle || '').slice(0, 120),
    thumbnailUrl: String(entry.thumbnailUrl || existing?.thumbnailUrl || '').slice(0, 512),
    durationSec: safeDuration,
    positionSec: safePos,
    watchedAt: new Date().toISOString(),
    movie: entry.movie || existing?.movie,
    track: entry.track || existing?.track,
  };

  state.historyEntries = [
    nextEntry,
    ...state.historyEntries.filter((h) => !(h.kind === kind && h.id === id)),
  ].slice(0, 150);

  if (kind !== 'music' && YT_ID_RE.test(id)) {
    state.historyIds = [id, ...state.historyIds.filter((x) => x !== id)].slice(0, 100);
  }

  writeStore();
  return state.historyEntries;
}

export function getWatchHistoryEntries(userId: string): WatchHistoryEntry[] {
  return getUserMovieState(userId).historyEntries;
}

export function removeWatchHistoryEntry(
  userId: string,
  kind: string,
  id: string
): WatchHistoryEntry[] {
  const store = readStore();
  const state = hydrateUserState(store.users[userId]);
  store.users[userId] = state;
  state.historyEntries = state.historyEntries.filter((h) => !(h.kind === kind && h.id === id));
  if (kind !== 'music') {
    state.historyIds = state.historyIds.filter((x) => x !== id);
  }
  writeStore();
  return state.historyEntries;
}

export function clearWatchHistory(userId: string): void {
  const store = readStore();
  const state = hydrateUserState(store.users[userId]);
  store.users[userId] = state;
  state.historyEntries = [];
  state.historyIds = [];
  writeStore();
}

export async function addSyncedYouTubeSource(
  userId: string,
  rawUrlOrHandle: string
): Promise<{ source: SyncedYouTubeSource; sources: SyncedYouTubeSource[]; uploads: YouTubeMovieItem[] } | null> {
  const resolved = await resolveYouTubeSourceInput(rawUrlOrHandle);
  if (!resolved) return null;

  const fetched = await fetchRssUploadsForSource(resolved);
  const store = readStore();
  const state = hydrateUserState(store.users[userId]);
  store.users[userId] = state;

  const sourceId = `${resolved.sourceType}_${resolved.feedId}`;
  const source: SyncedYouTubeSource = {
    id: sourceId,
    sourceType: resolved.sourceType,
    feedId: resolved.feedId,
    title: fetched.title || resolved.title,
    url: resolved.url,
    lastSyncedAt: new Date().toISOString(),
    uploadCount: fetched.items.length,
  };

  state.syncedSources = [source, ...state.syncedSources.filter((s) => s.id !== sourceId)].slice(0, 30);

  // Merge newest uploads first, strictly deduplicated by videoId
  const seen = new Set<string>();
  const mergedUploads: YouTubeMovieItem[] = [];
  for (const item of [...fetched.items, ...state.syncedUploads]) {
    if (seen.has(item.videoId)) continue;
    seen.add(item.videoId);
    mergedUploads.push(item);
  }
  state.syncedUploads = mergedUploads.slice(0, 150);

  if (resolved.sourceType === 'channel' && source.title && !state.subscribedChannels.includes(source.title)) {
    state.subscribedChannels = [source.title, ...state.subscribedChannels].slice(0, 200);
  }

  writeStore();
  return { source, sources: state.syncedSources, uploads: state.syncedUploads };
}

export async function syncAllUserYouTubeSources(userId: string): Promise<{
  sources: SyncedYouTubeSource[];
  uploads: YouTubeMovieItem[];
}> {
  const state = getUserMovieState(userId);
  if (!state.syncedSources.length) {
    return { sources: [], uploads: state.syncedUploads };
  }

  const fetchedResults = await Promise.all(
    state.syncedSources.map(async (src) => {
      const res = await fetchRssUploadsForSource(src);
      return { src, res };
    })
  );

  const seen = new Set<string>();
  const allUploads: YouTubeMovieItem[] = [];
  const nextSources: SyncedYouTubeSource[] = [];
  for (const { src, res } of fetchedResults) {
    nextSources.push({
      ...src,
      title: res.title || src.title,
      lastSyncedAt: new Date().toISOString(),
      uploadCount: res.items.length,
    });
    for (const item of res.items) {
      if (seen.has(item.videoId)) continue;
      seen.add(item.videoId);
      allUploads.push(item);
    }
  }

  // Keep any previous synced items not in the newest RSS window up to 150
  for (const prev of state.syncedUploads) {
    if (seen.has(prev.videoId)) continue;
    seen.add(prev.videoId);
    allUploads.push(prev);
  }

  const store = readStore();
  const mutable = hydrateUserState(store.users[userId]);
  mutable.syncedSources = nextSources;
  mutable.syncedUploads = allUploads.slice(0, 150);
  store.users[userId] = mutable;
  writeStore();

  return { sources: mutable.syncedSources, uploads: mutable.syncedUploads };
}

export function removeSyncedYouTubeSource(
  userId: string,
  sourceId: string
): { sources: SyncedYouTubeSource[]; uploads: YouTubeMovieItem[] } {
  const store = readStore();
  const state = hydrateUserState(store.users[userId]);
  const target = state.syncedSources.find((s) => s.id === sourceId);
  state.syncedSources = state.syncedSources.filter((s) => s.id !== sourceId);
  if (target?.sourceType === 'channel') {
    state.syncedUploads = state.syncedUploads.filter((u) => u.channelId !== target.feedId);
  }
  store.users[userId] = state;
  writeStore();
  return { sources: state.syncedSources, uploads: state.syncedUploads };
}

export function toggleUserMovieEngagement(
  userId: string,
  action: 'like' | 'dislike' | 'save' | 'subscribe' | 'history',
  payload: { videoId?: string; channelName?: string; movie?: YouTubeMovieItem; positionSec?: number }
): UserMovieState {
  const store = readStore();
  const state = hydrateUserState(store.users[userId]);
  store.users[userId] = state;

  if (action === 'like' && payload.videoId && YT_ID_RE.test(payload.videoId)) {
    const id = payload.videoId;
    if (state.likedIds.includes(id)) {
      state.likedIds = state.likedIds.filter((x) => x !== id);
    } else {
      state.likedIds = [id, ...state.likedIds.filter((x) => x !== id)].slice(0, 500);
      state.dislikedIds = state.dislikedIds.filter((x) => x !== id);
    }
  } else if (action === 'dislike' && payload.videoId && YT_ID_RE.test(payload.videoId)) {
    const id = payload.videoId;
    if (state.dislikedIds.includes(id)) {
      state.dislikedIds = state.dislikedIds.filter((x) => x !== id);
    } else {
      state.dislikedIds = [id, ...state.dislikedIds.filter((x) => x !== id)].slice(0, 500);
      state.likedIds = state.likedIds.filter((x) => x !== id);
    }
  } else if (action === 'save' && payload.videoId && YT_ID_RE.test(payload.videoId)) {
    const id = payload.videoId;
    if (state.savedIds.includes(id)) {
      state.savedIds = state.savedIds.filter((x) => x !== id);
      state.savedMovies = state.savedMovies.filter((m) => m.videoId !== id);
    } else {
      state.savedIds = [id, ...state.savedIds.filter((x) => x !== id)].slice(0, 200);
      const item = payload.movie || getCachedMovieById(id);
      if (item && YT_ID_RE.test(item.videoId)) {
        state.savedMovies = [
          {
            ...item,
            title: String(item.title || '').slice(0, 200),
            channelName: String(item.channelName || 'Studio').slice(0, 100),
            thumbnailUrl: `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`,
          },
          ...state.savedMovies.filter((m) => m.videoId !== id),
        ].slice(0, 200);
      }
    }
  } else if (action === 'subscribe' && payload.channelName) {
    const ch = payload.channelName.trim().slice(0, 100);
    if (ch) {
      if (state.subscribedChannels.includes(ch)) {
        state.subscribedChannels = state.subscribedChannels.filter((x) => x !== ch);
      } else {
        state.subscribedChannels = [ch, ...state.subscribedChannels].slice(0, 200);
      }
    }
  } else if (action === 'history' && payload.videoId && YT_ID_RE.test(payload.videoId)) {
    const id = payload.videoId;
    state.historyIds = [id, ...state.historyIds.filter((x) => x !== id)].slice(0, 100);
    const item = payload.movie || getCachedMovieById(id);
    if (item) {
      recordWatchHistoryEntry(userId, {
        id,
        kind: item.isFullMovie ? 'movie' : 'video',
        title: item.title,
        subtitle: item.channelName,
        thumbnailUrl: item.thumbnailUrl || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        durationSec: item.durationSec || 0,
        positionSec: payload.positionSec || 0,
        movie: item,
      });
    }
  }

  writeStore();
  return hydrateUserState(store.users[userId]);
}

export function listMovieComments(videoId: string): MovieCommentItem[] {
  if (!YT_ID_RE.test(videoId)) return [];
  const store = readStore();
  return store.comments[videoId] || [];
}

export function addMovieComment(
  videoId: string,
  user: { id: string; displayName: string; avatarUrl?: string },
  rawText: string
): MovieCommentItem | null {
  if (!YT_ID_RE.test(videoId)) return null;
  const text = rawText.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, 500);
  if (!text) return null;

  const store = readStore();
  const comment: MovieCommentItem = {
    id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    videoId,
    userId: user.id,
    authorName: String(user.displayName || 'Viewer').slice(0, 60),
    authorAvatar: user.avatarUrl || '',
    text,
    likes: 1,
    createdAt: new Date().toISOString(),
  };

  const existing = store.comments[videoId] || [];
  store.comments[videoId] = [comment, ...existing].slice(0, 250);
  writeStore();
  return comment;
}

export function deleteMovieComment(videoId: string, commentId: string, userId: string): boolean {
  if (!YT_ID_RE.test(videoId)) return false;
  const store = readStore();
  const existing = store.comments[videoId] || [];
  const target = existing.find((c) => c.id === commentId);
  if (!target || target.userId !== userId) return false;
  store.comments[videoId] = existing.filter((c) => c.id !== commentId);
  writeStore();
  return true;
}
