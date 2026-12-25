import { signToken } from '../store.ts';
import type { DailyMatchItem, MatchCategory, SportType } from '../../src/types.ts';

export type { DailyMatchItem, MatchCategory, SportType };

interface CacheSlot {
  matches: DailyMatchItem[];
  expiresAt: number;
}

interface DynamicGatewayPool {
  pools: Record<SportType, string[]>;
  expiresAt: number;
}

let cachedDailyMatches: CacheSlot | null = null;
let cachedGatewayPool: DynamicGatewayPool | null = null;

// Strictly unique 16:9 broadcast photos — used at most ONCE across cards, with unique vector match posters for extra fixtures
const CRICKET_THUMBNAILS = [
  '/src/assets/images/cricket_ipl_night_1795721734530.jpg',
  '/src/assets/images/cricket_intl_odi_1795721735592.jpg',
  '/src/assets/images/cricket_t20_super_1795723911818.jpg',
  '/src/assets/images/cricket_womens_t20_1795721735382.jpg',
  '/src/assets/images/cricket_test_classic_1795723893101.jpg',
  '/src/assets/images/cricket_domestic_day_1795721736256.jpg',
];

const HORSE_RACE_THUMBNAILS = [
  '/src/assets/images/horse_race_live_1795722777665.jpg',
  '/src/assets/images/horse_race_finish_1795723926453.jpg',
  '/src/assets/images/horse_race_gate_1797280005433.jpg',
];

const DOG_RACE_THUMBNAILS = [
  '/src/assets/images/dog_race_track_1797280006262.jpg',
  '/src/assets/images/dog_race_start_1797280004986.jpg',
];

const CAR_RACING_THUMBNAILS = [
  '/src/assets/images/motorsport_race_live_1795722779076.jpg',
  '/src/assets/images/car_racing_gt_1795723892603.jpg',
  '/src/assets/images/car_race_f1_night_1797280006479.jpg',
];

const HOCKEY_THUMBNAILS = [
  '/src/assets/images/hockey_men_action_1795723891933.jpg',
  '/src/assets/images/hockey_match_live_1795722792453.jpg',
];

const FOOTBALL_THUMBNAILS = [
  '/src/assets/images/football_match_live_1795722779207.jpg',
  '/src/assets/images/football_striker_action_1795723893380.jpg',
];

const KABADDI_THUMBNAILS = [
  '/src/assets/images/kabaddi_arena_raid_1797280005737.jpg',
  '/src/assets/images/kabaddi_women_match_1797280006966.jpg',
];

const SPORT_THUMBNAIL_POOLS: Record<SportType, string[]> = {
  Cricket: CRICKET_THUMBNAILS,
  'Horse Race': HORSE_RACE_THUMBNAILS,
  'Dog Race': DOG_RACE_THUMBNAILS,
  'Car Racing': CAR_RACING_THUMBNAILS,
  Hockey: HOCKEY_THUMBNAILS,
  Football: FOOTBALL_THUMBNAILS,
  Kabaddi: KABADDI_THUMBNAILS,
};

function escapeSvgText(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .slice(0, 44);
}

const POSTER_PALETTES = [
  { bg1: '#071D2E', bg2: '#0B3B2E', accent: '#10B981', pill: '#064E3B' },
  { bg1: '#1E1138', bg2: '#0F2544', accent: '#38BDF8', pill: '#0C4A6E' },
  { bg1: '#2D1120', bg2: '#141B33', accent: '#FB7185', pill: '#881337' },
  { bg1: '#281B09', bg2: '#112233', accent: '#F59E0B', pill: '#78350F' },
  { bg1: '#0D2622', bg2: '#1B1A3A', accent: '#34D399', pill: '#115E59' },
  { bg1: '#19223B', bg2: '#2B1630', accent: '#A78BFA', pill: '#4C1D95' },
  { bg1: '#102430', bg2: '#2A1D12', accent: '#22D3EE', pill: '#164E63' },
];

function buildUniqueMatchPosterDataUrl(match: RawMatchDraft, saltIndex: number): string {
  const pal = POSTER_PALETTES[(saltIndex + match.id.length) % POSTER_PALETTES.length];
  const sportLabel = escapeSvgText(match.seriesName || match.sportType);
  const teamA = escapeSvgText(match.teamA).slice(0, 20);
  const teamB = escapeSvgText(match.teamB).slice(0, 20);
  const format = escapeSvgText(match.format || match.sportType);
  const venue = escapeSvgText(match.venue || match.scheduledTimeIst).slice(0, 32);
  const initA = escapeSvgText(
    match.teamA
      .split(/\s+/)
      .map((w) => w[0] || '')
      .join('')
      .slice(0, 3)
      .toUpperCase() || 'A'
  );
  const initB = escapeSvgText(
    match.teamB
      .split(/\s+/)
      .map((w) => w[0] || '')
      .join('')
      .slice(0, 3)
      .toUpperCase() || 'B'
  );

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
    <defs>
      <linearGradient id="g${saltIndex}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${pal.bg1}"/>
        <stop offset="100%" stop-color="${pal.bg2}"/>
      </linearGradient>
    </defs>
    <rect width="640" height="360" fill="url(#g${saltIndex})"/>
    <circle cx="${110 + (saltIndex * 37) % 140}" cy="70" r="140" fill="${pal.accent}" fill-opacity="0.12"/>
    <circle cx="${520 - (saltIndex * 29) % 140}" cy="290" r="150" fill="${pal.accent}" fill-opacity="0.10"/>
    <rect x="28" y="24" width="250" height="30" rx="15" fill="${pal.pill}" stroke="${pal.accent}" stroke-opacity="0.5"/>
    <text x="44" y="44" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="14" font-weight="700">${sportLabel}</text>
    <rect x="492" y="24" width="120" height="30" rx="15" fill="#0B1220" stroke="${pal.accent}" stroke-opacity="0.5"/>
    <text x="552" y="44" text-anchor="middle" fill="${pal.accent}" font-family="system-ui,sans-serif" font-size="13" font-weight="700">${format}</text>
    <circle cx="170" cy="164" r="52" fill="#0B1324" stroke="${pal.accent}" stroke-width="3"/>
    <text x="170" y="176" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="28" font-weight="900">${initA}</text>
    <text x="320" y="172" text-anchor="middle" fill="${pal.accent}" font-family="system-ui,sans-serif" font-size="22" font-weight="900">VS</text>
    <circle cx="470" cy="164" r="52" fill="#0B1324" stroke="#E2E8F0" stroke-opacity="0.5" stroke-width="3"/>
    <text x="470" y="176" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="28" font-weight="900">${initB}</text>
    <text x="170" y="244" text-anchor="middle" fill="#F8FAFC" font-family="system-ui,sans-serif" font-size="18" font-weight="700">${teamA}</text>
    <text x="470" y="244" text-anchor="middle" fill="#F8FAFC" font-family="system-ui,sans-serif" font-size="18" font-weight="700">${teamB}</text>
    <text x="320" y="286" text-anchor="middle" fill="#94A3B8" font-family="system-ui,sans-serif" font-size="14" font-weight="600">${venue}</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Blocked stale/promo/frozen-loop patterns that must never be attached to live boxes
const BLOCKED_STREAM_PATTERNS = [
  /r2\.amml\.in/i,
  /\/promo\//i,
  /testpub/i,
  /token=test/i,
  /\.mp4($|\?)/i,
  /plu-681109b688b9d85d0938c6ba/i,
];

// Verified active 24/7 live HLS broadcast origins (continuously advancing segments)
const ACTIVE_BROADCAST_ORIGINS: Record<SportType, Array<{ url: string; directCors: boolean }>> = {
  Cricket: [
    {
      url: 'https://streams2.sofast.tv/ptnr-yupptv/title-cricketgold/v1/master/611d79b11b77e2f571934fd80ca1413453772ac7/b2048bb8-1686-4432-aa50-647245383e0c/manifest.m3u8',
      directCors: true,
    },
    {
      url: 'https://d3qs3d2rkhfqrt.cloudfront.net/out/v1/b17adfe543354fdd8d189b110617cddd/index.m3u8',
      directCors: false,
    },
    { url: 'https://cdn.pishow.tv/ott/live/1161/master.m3u8', directCors: true },
    {
      url: 'https://skynewsau-live-premium.akamaized.net/hls/live/2105307/foxsportsnews/live_1080p.m3u8',
      directCors: true,
    },
    {
      url: 'https://d4whmvwm0rdvi.cloudfront.net/10007/99993008/hls/master.m3u8?ads.xumo_channelId=99993008',
      directCors: false,
    },
    {
      url: 'https://5c7b683162943.streamlock.net/live/ngrp:bahrainsportsone_all/playlist.m3u8',
      directCors: true,
    },
    {
      url: 'https://5c7b683162943.streamlock.net/live/ngrp:sportsone_all/playlist.m3u8',
      directCors: true,
    },
    {
      url: 'https://a-cdn.klowdtv.com/live3/hbcugo_720p/playlist.m3u8',
      directCors: true,
    },
  ],
  'Horse Race': [
    {
      url: 'https://raw.githubusercontent.com/Paradise-91/ParaTV/main/streams/equidia/live2.m3u8',
      directCors: true,
    },
    { url: 'https://tvturf4.janus.cl/playlist/stream.m3u8?d=w&id=', directCors: true },
    { url: 'https://a-cdn.klowdtv.com/live2/horsetv_720p/playlist.m3u8', directCors: true },
    {
      url: 'https://636ffd31f0e12.streamlock.net/RacingStream1/RacingStream1/playlist.m3u8',
      directCors: true,
    },
    {
      url: 'https://stream.livehdtv.com/equidia/playlist.m3u8',
      directCors: false,
    },
  ],
  'Dog Race': [
    {
      url: 'https://636ffd31f0e12.streamlock.net/RacingStream1/RacingStream1/playlist.m3u8',
      directCors: true,
    },
    { url: 'https://a-cdn.klowdtv.com/live2/horsetv_720p/playlist.m3u8', directCors: true },
    { url: 'https://tvturf4.janus.cl/playlist/stream.m3u8?d=w&id=', directCors: true },
    {
      url: 'https://raw.githubusercontent.com/Paradise-91/ParaTV/main/streams/equidia/live2.m3u8',
      directCors: true,
    },
    { url: 'https://s7.iptv-24.net/1439/playlist.m3u8', directCors: true },
  ],
  'Car Racing': [
    {
      url: 'https://amg00378-mavtv-amg00378c2-rakuten-us-1048.playouts.now.amagi.tv/playlist/amg00378-mavtvfast-motorsportsnetwork-rakutenus/playlist.m3u8',
      directCors: false,
    },
    {
      url: 'https://amg02278-amg02278c1-flosports-worldwide-7592.playouts.now.amagi.tv/playlist.m3u8',
      directCors: false,
    },
    {
      url: 'https://rbmn-live.akamaized.net/hls/live/590964/BoRB-AT/master.m3u8',
      directCors: true,
    },
    { url: 'https://s7.iptv-24.net/1439/playlist.m3u8', directCors: true },
    { url: 'https://1593604785.rsc.cdn77.org/FTF/FTF_SCTE.m3u8', directCors: true },
  ],
  Hockey: [
    {
      url: 'https://amg02278-amg02278c2-flosports-worldwide-9916.playouts.now.amagi.tv/playlist.m3u8',
      directCors: false,
    },
    { url: 'https://1593604785.rsc.cdn77.org/FTF/FTF_SCTE.m3u8', directCors: true },
    {
      url: 'https://5c7b683162943.streamlock.net/live/ngrp:sportsone_all/playlist.m3u8',
      directCors: true,
    },
    { url: 'https://a-cdn.klowdtv.com/live3/hbcugo_720p/playlist.m3u8', directCors: true },
    {
      url: 'https://skynewsau-live-premium.akamaized.net/hls/live/2105307/foxsportsnews/live_1080p.m3u8',
      directCors: true,
    },
  ],
  Football: [
    {
      url: 'https://95cedebd.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/Vml6aW9fRklGQVBsdXNFbmdsaXNoX0hMUw/playlist.m3u8',
      directCors: false,
    },
    {
      url: 'https://cffda8ff.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/U2Ftc3VuZy1nYl9GSUZBUGx1c3dvbWVuX0hMUw/playlist.m3u8',
      directCors: false,
    },
    { url: 'https://bein-xtra-bein.amagi.tv/playlist.m3u8', directCors: false },
    { url: 'https://s7.iptv-24.net/1452/playlist.m3u8', directCors: true },
    {
      url: 'https://5c7b683162943.streamlock.net/live/ngrp:bahrainsportstwo_all/playlist.m3u8',
      directCors: true,
    },
    {
      url: 'https://5c7b683162943.streamlock.net/live/ngrp:bahrainsportsone_all/playlist.m3u8',
      directCors: true,
    },
  ],
  Kabaddi: [
    {
      url: 'https://samitaorigin.tangotv.in/KABADDI24X7/SAMITAORIGIN/index.m3u8',
      directCors: true,
    },
    {
      url: 'https://d3qs3d2rkhfqrt.cloudfront.net/out/v1/b17adfe543354fdd8d189b110617cddd/index.m3u8',
      directCors: false,
    },
    { url: 'https://cdn.pishow.tv/ott/live/1161/master.m3u8', directCors: true },
    {
      url: 'https://streams2.sofast.tv/ptnr-yupptv/title-cricketgold/v1/master/611d79b11b77e2f571934fd80ca1413453772ac7/b2048bb8-1686-4432-aa50-647245383e0c/manifest.m3u8',
      directCors: true,
    },
  ],
};

export function createGatewayHlsUrl(upstreamUrl: string): string {
  const token = signToken({ scope: 'hls', url: upstreamUrl }, 6 * 60 * 60);
  return `/api/matches/hls-gateway?t=${encodeURIComponent(token)}`;
}

function isAllowedLiveUrl(url: string): boolean {
  if (!url.startsWith('https://')) return false;
  return !BLOCKED_STREAM_PATTERNS.some((re) => re.test(url));
}

function toPlayableUrl(url: string, directCors: boolean): string {
  return directCors ? url : createGatewayHlsUrl(url);
}

// Dynamically discover fresh live sports HLS streams from the public global directory
async function getLiveGatewayPools(forceRefresh = false): Promise<Record<SportType, string[]>> {
  if (!forceRefresh && cachedGatewayPool && Date.now() < cachedGatewayPool.expiresAt) {
    return cachedGatewayPool.pools;
  }

  const pools: Record<SportType, string[]> = {
    Cricket: [],
    'Horse Race': [],
    'Dog Race': [],
    'Car Racing': [],
    Hockey: [],
    Football: [],
    Kabaddi: [],
  };

  const seenRaw = new Set<string>();
  const addEntry = (sport: SportType, url: string, directCors: boolean) => {
    if (!isAllowedLiveUrl(url) || seenRaw.has(`${sport}|${url}`)) return;
    seenRaw.add(`${sport}|${url}`);
    pools[sport].push(toPlayableUrl(url, directCors));
  };

  // Seed with verified fast-start 24/7 origins first
  (Object.keys(ACTIVE_BROADCAST_ORIGINS) as SportType[]).forEach((sport) => {
    for (const entry of ACTIVE_BROADCAST_ORIGINS[sport]) {
      addEntry(sport, entry.url, entry.directCors);
    }
  });

  // Merge newly listed live HTTPS channels from global live sports M3U directory
  const generalChannels: string[] = [];
  try {
    const resp = await fetch('https://iptv-org.github.io/iptv/categories/sports.m3u', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SonuLuckyAppLive/2.0)' },
      signal: AbortSignal.timeout(4500),
    });
    if (resp.ok) {
      const m3u = await resp.text();
      const lines = m3u.split(/\r?\n/);
      for (let i = 0; i < lines.length - 1; i++) {
        if (!lines[i].startsWith('#EXTINF:')) continue;
        const name = lines[i].split(',').slice(1).join(',').trim();
        const url = lines[i + 1]?.trim() || '';
        if (!isAllowedLiveUrl(url) || !/\.m3u8($|\?)/i.test(url)) continue;
        if (/\[geo-blocked\]/i.test(name)) continue;

        if (/\b(cricket|dd sports|ptv sports|a sports|t sports|willow|star sports|ten sports)\b/i.test(name)) {
          addEntry('Cricket', url, false);
        } else if (/\b(horse|equidia|turf|sky racing|racing\.com|tvg|fanduel)\b/i.test(name)) {
          addEntry('Horse Race', url, false);
        } else if (/\b(greyhound|dog|racing\.com|track)\b/i.test(name)) {
          addEntry('Dog Race', url, false);
        } else if (/\b(racer|floracing|motorsport|red bull|mavtv|speed|f1|rally|nascar|moto)\b/i.test(name)) {
          addEntry('Car Racing', url, false);
        } else if (/\b(hockey|flohockey|nhl|ftf sports|ice)\b/i.test(name)) {
          addEntry('Hockey', url, false);
        } else if (/\b(fifa\+|golazo|bein sports|football|soccer|mutv|real madrid|barca|arena sport)\b/i.test(name)) {
          addEntry('Football', url, false);
        } else if (/\b(kabaddi|dd sports|india|pro sports|asia)\b/i.test(name)) {
          addEntry('Kabaddi', url, false);
        } else {
          generalChannels.push(url);
        }
      }
    }
  } catch {
    // Keep verified active origins if directory is slow
  }

  // Top up any smaller sport pool with unique extra verified directory sports channels so no two boxes clone the same feed
  let genIdx = 0;
  for (const sport of Object.keys(pools) as SportType[]) {
    while (pools[sport].length < 14 && genIdx < generalChannels.length) {
      addEntry(sport, generalChannels[genIdx++], false);
    }
    pools[sport] = pools[sport].slice(0, 24);
  }

  cachedGatewayPool = {
    pools,
    expiresAt: Date.now() + 15 * 60_000,
  };
  return pools;
}

function assignStreamFromPool(
  sportType: SportType,
  sportIdx: number,
  pools: Record<SportType, string[]>,
  usedPrimaryStreams: Set<string>
): {
  streamLabel: string;
  streamUrl: string;
  backupStreamUrls: string[];
} {
  const sportPool = pools[sportType] || [];
  const labelMap: Record<SportType, string> = {
    Cricket: 'Live Cricket Gateway',
    'Horse Race': 'Live Horse Racing Gateway',
    'Dog Race': 'Live Greyhound Racing Gateway',
    'Car Racing': 'Live Motorsport Gateway',
    Hockey: 'Live Hockey Gateway',
    Football: 'Live Football Gateway',
    Kabaddi: 'Live Kabaddi Gateway',
  };

  let primary = '';
  for (let offset = 0; offset < sportPool.length; offset++) {
    const candidate = sportPool[(sportIdx + offset) % sportPool.length];
    if (candidate && !usedPrimaryStreams.has(candidate)) {
      primary = candidate;
      break;
    }
  }
  if (!primary) {
    // Search across all sports pools for any remaining unused stream before reusing
    for (const altSport of Object.keys(pools) as SportType[]) {
      const altCandidate = (pools[altSport] || []).find((u) => !usedPrimaryStreams.has(u));
      if (altCandidate) {
        primary = altCandidate;
        break;
      }
    }
  }
  if (!primary) {
    primary = sportPool[sportIdx % Math.max(1, sportPool.length)] || '';
  }
  if (primary) {
    usedPrimaryStreams.add(primary);
  }

  const backups = sportPool.filter((u) => u !== primary);
  return {
    streamLabel: labelMap[sportType],
    streamUrl: primary,
    backupStreamUrls: backups.slice(0, 5),
  };
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatIstTime(dateInput: Date | string | number): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (!Number.isFinite(d.getTime())) return 'Live Now';
  const ist = new Date(d.getTime() + 330 * 60_000);
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const mm = String(ist.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm} IST`;
}

function addMinutesIst(dateInput: Date | string | number, minutes: number): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (!Number.isFinite(d.getTime())) return 'Live Now';
  return formatIstTime(new Date(d.getTime() + minutes * 60_000));
}

function classifyCricketRss(title: string): {
  gender: 'Men' | 'Women';
  format: string;
  seriesName: string;
  priority: number;
} {
  const low = title.toLowerCase();
  if (
    /\bipl\b|knight riders|super kings|royal challengers|mumbai indians|sunrisers|capitals|royals|titans|super giants|punjab kings/.test(
      low
    )
  ) {
    return { gender: 'Men', format: 'IPL T20', seriesName: 'IPL Season', priority: 0 };
  }
  if (/\bindia\b/.test(low) && /\bwomen\b|\bwomens\b|\bwpl\b/.test(low)) {
    return { gender: 'Women', format: 'T20 / ODI', seriesName: "India Women's Series", priority: 1 };
  }
  if (/\bindia\b/.test(low)) {
    return { gender: 'Men', format: 'International', seriesName: 'India Cricket', priority: 1 };
  }
  if (/\bwomen\b|\bwomens\b|\bwpl\b|\bwbbl\b/.test(low)) {
    return { gender: 'Women', format: 'T20', seriesName: "Women's Cricket", priority: 2 };
  }
  if (
    /\b(australia|england|new zealand|south africa|pakistan|sri lanka|west indies|bangladesh|afghanistan|nepal|namibia|uganda|italy|ireland|zimbabwe|scotland|netherlands)\b/.test(
      low
    ) &&
    !/under-19|u19/.test(low)
  ) {
    return { gender: 'Men', format: 'International', seriesName: 'International Match', priority: 2 };
  }
  if (/under-19|u19/.test(low)) {
    return { gender: 'Men', format: 'U-19', seriesName: 'Under-19 Cricket', priority: 3 };
  }
  return { gender: 'Men', format: 'First-Class / T20', seriesName: 'Domestic Cricket', priority: 4 };
}

function splitCricketTeams(rawTitle: string): { teamA: string; teamB: string } {
  const clean = rawTitle.replace(/\*/g, '').trim();
  const parts = clean.split(/\s+v\s+/i);
  if (parts.length >= 2) {
    const stripScore = (s: string) =>
      s
        .replace(/\d+\/\d+(\s*&\s*\d+\/\d+)?/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    return {
      teamA: stripScore(parts[0]) || 'Team A',
      teamB: stripScore(parts.slice(1).join(' v ')) || 'Team B',
    };
  }
  return { teamA: clean || 'Team A', teamB: 'Opponent' };
}

function normalizedPairKey(sportType: SportType, teamA: string, teamB: string): string {
  const a = teamA.toLowerCase().replace(/[^a-z0-9]/g, '');
  const b = teamB.toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${sportType}|${[a, b].sort().join('|')}`;
}

function buildHindiCommentary(item: {
  sportType: SportType;
  title: string;
  teamA: string;
  teamB: string;
  status: DailyMatchItem['status'];
  scoreSummary: string;
  venue: string;
  scheduledTimeIst: string;
  format: string;
}): { hindiHeadline: string; hindiSummary: string } {
  const cleanScore = item.scoreSummary.replace(/\*/g, '').replace(/\s+/g, ' ').trim();

  if (item.sportType === 'Horse Race') {
    if (item.status === 'LIVE') {
      return {
        hindiHeadline: `लाइव घुड़दौड़ शुरू है: ${item.title}। दूरी ${item.format}, स्थान ${item.venue}। सीधा प्रसारण चल रहा है।`,
        hindiSummary: `लाइव रेस · ${item.format} · ${item.venue}`,
      };
    }
    if (item.status === 'FINISHED') {
      return {
        hindiHeadline: `घुड़दौड़ समाप्त हो चुकी है: ${item.title}, स्थान ${item.venue}। ${cleanScore}।`,
        hindiSummary: `समाप्त · ${item.format} · ${item.venue}`,
      };
    }
    return {
      hindiHeadline: `आगामी घुड़दौड़: ${item.title}। रेस का समय ${item.scheduledTimeIst}, दूरी ${item.format}, स्थान ${item.venue}।`,
      hindiSummary: `समय ${item.scheduledTimeIst} · ${item.format}`,
    };
  }

  if (item.sportType === 'Car Racing') {
    if (item.status === 'LIVE') {
      return {
        hindiHeadline: `लाइव कार रेसिंग जारी है: ${item.title}। ${cleanScore}। स्थान ${item.venue}।`,
        hindiSummary: `लाइव रेस · ${cleanScore}`,
      };
    }
    if (item.status === 'FINISHED') {
      return {
        hindiHeadline: `कार रेसिंग समाप्त: ${item.title}। ${cleanScore}।`,
        hindiSummary: `समाप्त · ${cleanScore}`,
      };
    }
    return {
      hindiHeadline: `आगामी कार रेस: ${item.title}, शुरुआत ${item.scheduledTimeIst}, स्थान ${item.venue}।`,
      hindiSummary: `समय ${item.scheduledTimeIst} · ${item.venue}`,
    };
  }

  const sportHi: Record<Exclude<SportType, 'Horse Race' | 'Car Racing'>, string> = {
    Cricket: 'क्रिकेट मैच',
    Hockey: 'हॉकी मैच',
    Football: 'फ़ुटबॉल मैच',
    'Dog Race': 'डॉग रेस',
    Kabaddi: 'कबड्डी मैच',
  };
  const label = sportHi[item.sportType];

  if (item.status === 'LIVE') {
    return {
      hindiHeadline: `लाइव ${label} चल रहा है: ${item.teamA} बनाम ${item.teamB}। ताज़ा स्कोर: ${cleanScore}। सीधा प्रसारण सोनूलकी ऐप पर जारी है।`,
      hindiSummary: `लाइव स्कोर · ${cleanScore}`,
    };
  }
  if (item.status === 'FINISHED') {
    return {
      hindiHeadline: `${label} समाप्त हुआ: ${item.teamA} बनाम ${item.teamB}। अंतिम स्कोर: ${cleanScore}।`,
      hindiSummary: `समाप्त · ${cleanScore}`,
    };
  }
  return {
    hindiHeadline: `आगामी ${label}: ${item.teamA} बनाम ${item.teamB}। मैच शुरू होने का समय ${item.scheduledTimeIst}, स्थान ${item.venue}।`,
    hindiSummary: `शुरुआत ${item.scheduledTimeIst} · ${item.venue}`,
  };
}

type RawMatchDraft = Omit<DailyMatchItem, 'streamLabel' | 'streamUrl' | 'backupStreamUrls'>;

// 1. REAL LIVE CRICKET (Cricinfo Live Scores RSS)
async function fetchLiveCricketMatches(): Promise<RawMatchDraft[]> {
  const list: Array<RawMatchDraft & { _priority: number }> = [];
  const seen = new Set<string>();

  try {
    const res = await fetch('https://static.cricinfo.com/rss/livescores.xml', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SonuLuckyAppLive/2.0)' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];

    const xml = await res.text();
    const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
    let match: RegExpExecArray | null;
    let idx = 0;

    while ((match = itemRegex.exec(xml)) !== null && list.length < 18) {
      const block = match[1];
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
      const rawTitle = decodeXmlEntities(titleMatch?.[1] || '');
      if (!rawTitle) continue;

      const low = rawTitle.toLowerCase();
      const isFinished =
        /\b(won by|match drawn|tied|no result|abandoned|finished|result)\b/.test(low);
      const isLive = !isFinished && (/\*/.test(rawTitle) || /\d+\/\d+/.test(rawTitle));
      const status: DailyMatchItem['status'] = isFinished
        ? 'FINISHED'
        : isLive
          ? 'LIVE'
          : 'UPCOMING';

      const { teamA, teamB } = splitCricketTeams(rawTitle);
      const key = normalizedPairKey('Cricket', teamA, teamB);
      if (seen.has(key)) continue;
      seen.add(key);

      const meta = classifyCricketRss(rawTitle);
      const rawLink = decodeXmlEntities(linkMatch?.[1] || '');
      const safeLink = rawLink.startsWith('http')
        ? rawLink.replace(/^http:\/\//i, 'https://')
        : undefined;

      const nowIst = formatIstTime(new Date());
      const scoreSummary =
        isLive || isFinished
          ? rawTitle.replace(/\s+/g, ' ').trim()
          : `Today's Match · Live Gateway Ready`;
      const venue = isLive
        ? 'Live Stadium Feed'
        : isFinished
          ? 'Completed Today'
          : 'Scheduled Today';

      const hindi = buildHindiCommentary({
        sportType: 'Cricket',
        title: `${teamA} v ${teamB}`,
        teamA,
        teamB,
        status,
        scoreSummary,
        venue,
        scheduledTimeIst: isLive ? nowIst : 'Today IST',
        format: meta.format,
      });

      list.push({
        id: `live_cricket_${idx}_${teamA.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10)}`,
        title: `${teamA} v ${teamB}`,
        teamA,
        teamB,
        sportType: 'Cricket',
        category: 'Cricket',
        seriesName: meta.seriesName,
        scoreSummary,
        gender: meta.gender,
        format: meta.format,
        status,
        scheduledTimeIst: isLive ? 'Live Now' : nowIst,
        finalStartTimeIst: isFinished ? 'Completed' : addMinutesIst(new Date(), 180),
        eventDateIso: new Date().toISOString(),
        venue,
        hindiHeadline: hindi.hindiHeadline,
        hindiSummary: hindi.hindiSummary,
        thumbnailUrl: CRICKET_THUMBNAILS[idx % CRICKET_THUMBNAILS.length],
        sourceUrl: safeLink,
        _priority: meta.priority,
      });
      idx++;
    }
  } catch {
    return [];
  }

  // Sort LIVE first, then by India/IPL/International priority
  list.sort((a, b) => {
    const rank: Record<DailyMatchItem['status'], number> = { LIVE: 0, UPCOMING: 1, FINISHED: 2 };
    if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
    return a._priority - b._priority;
  });

  // Assign distinct thumbnails in sorted order
  return list.slice(0, 12).map(({ _priority: _, ...item }, i) => ({
    ...item,
    thumbnailUrl: CRICKET_THUMBNAILS[i % CRICKET_THUMBNAILS.length],
  }));
}

// 2. REAL LIVE HORSE RACING (Neds / Ladbrokes Next-To-Go Live Racecards)
interface RacingApiSummary {
  race_id?: string;
  race_name?: string;
  race_number?: number;
  meeting_name?: string;
  category_id?: string;
  advertised_start?: { seconds?: number };
  venue_country?: string;
  venue_state?: string;
  race_form?: { distance?: number; distance_type?: { short_name?: string }; track_condition?: { name?: string } };
}

const HORSE_CATEGORY_ID = '4a2788f8-e825-4d36-9894-efd4baf1cfae';
const HARNESS_CATEGORY_ID = '161d9be2-e909-4326-8c2c-35ed71fb460b';

async function fetchLiveHorseRaces(): Promise<RawMatchDraft[]> {
  const endpoints = [
    'https://api.neds.com.au/rest/v1/racing/?method=nextraces&count=15',
    'https://api.ladbrokes.com.au/rest/v1/racing/?method=nextraces&count=15',
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        data?: { race_summaries?: Record<string, RacingApiSummary> };
      };
      const summaries = Object.values(json?.data?.race_summaries || {});
      const nowSec = Math.floor(Date.now() / 1000);

      const horseRaces = summaries
        .filter(
          (r) =>
            (r.category_id === HORSE_CATEGORY_ID || r.category_id === HARNESS_CATEGORY_ID) &&
            r.meeting_name &&
            r.advertised_start?.seconds
        )
        .sort((a, b) => (a.advertised_start?.seconds || 0) - (b.advertised_start?.seconds || 0));

      if (horseRaces.length === 0) continue;

      const results: RawMatchDraft[] = [];
      const seen = new Set<string>();

      for (const r of horseRaces) {
        if (results.length >= 6) break;
        const startSec = r.advertised_start?.seconds || nowSec;
        const diffMin = Math.round((startSec - nowSec) / 60);
        const status: DailyMatchItem['status'] =
          diffMin < -10 ? 'FINISHED' : diffMin <= 8 ? 'LIVE' : 'UPCOMING';

        const meeting = (r.meeting_name || 'Racecourse').trim();
        const raceNum = r.race_number ? `R${r.race_number}` : 'Race';
        const dedupKey = `${meeting.toLowerCase()}|${raceNum}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        const dist = r.race_form?.distance ? `${r.race_form.distance}m` : 'Turf';
        const raceType = r.category_id === HARNESS_CATEGORY_ID ? 'Harness' : 'Thoroughbred';
        const country = r.venue_country ? `, ${r.venue_country}` : '';
        const venue = `${meeting}${country}`;
        const title = `${meeting} ${raceNum} — ${(r.race_name || `${raceType} Race`).trim()}`;
        const startDate = new Date(startSec * 1000);
        const scheduledTimeIst = formatIstTime(startDate);
        const finalStartTimeIst = addMinutesIst(startDate, 12);

        const cond = r.race_form?.track_condition?.name ? ` · ${r.race_form.track_condition.name}` : '';
        const scoreSummary =
          status === 'LIVE'
            ? diffMin <= 0
              ? `Running Live · ${dist} ${raceType}${cond}`
              : `Starting in ${diffMin}m · ${dist} ${raceType}${cond}`
            : status === 'FINISHED'
              ? `Finished · ${dist} ${raceType}`
              : `Starts in ${diffMin}m · ${dist} ${raceType}${cond}`;

        const hindi = buildHindiCommentary({
          sportType: 'Horse Race',
          title,
          teamA: meeting,
          teamB: raceNum,
          status,
          scoreSummary,
          venue,
          scheduledTimeIst,
          format: `${dist} ${raceType}`,
        });

        results.push({
          id: `live_horse_${r.race_id || results.length}`,
          title,
          teamA: meeting,
          teamB: raceNum,
          sportType: 'Horse Race',
          category: 'Horse Race',
          seriesName: `${raceType} Racing${r.venue_country ? ` (${r.venue_country})` : ''}`,
          scoreSummary,
          gender: 'Open',
          format: `${dist} ${raceType}`,
          status,
          scheduledTimeIst,
          finalStartTimeIst,
          eventDateIso: startDate.toISOString(),
          venue,
          hindiHeadline: hindi.hindiHeadline,
          hindiSummary: hindi.hindiSummary,
          thumbnailUrl: HORSE_RACE_THUMBNAILS[results.length % HORSE_RACE_THUMBNAILS.length],
        });
      }

      if (results.length > 0) return results;
    } catch {
      continue;
    }
  }
  return [];
}

// 2b. REAL LIVE DOG RACE / GREYHOUND RACING (Neds / Ladbrokes Next-To-Go Live Racecards)
const GREYHOUND_CATEGORY_ID = '9daef0d7-bf3c-4f50-921d-8e818c60fe61';

async function fetchLiveDogRaces(): Promise<RawMatchDraft[]> {
  const endpoints = [
    'https://api.neds.com.au/rest/v1/racing/?method=nextraces&count=25',
    'https://api.ladbrokes.com.au/rest/v1/racing/?method=nextraces&count=25',
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        data?: { race_summaries?: Record<string, RacingApiSummary> };
      };
      const summaries = Object.values(json?.data?.race_summaries || {});
      const nowSec = Math.floor(Date.now() / 1000);

      const dogRaces = summaries
        .filter(
          (r) =>
            r.category_id === GREYHOUND_CATEGORY_ID &&
            r.meeting_name &&
            r.advertised_start?.seconds
        )
        .sort((a, b) => (a.advertised_start?.seconds || 0) - (b.advertised_start?.seconds || 0));

      if (dogRaces.length === 0) continue;

      const results: RawMatchDraft[] = [];
      const seen = new Set<string>();

      for (const r of dogRaces) {
        if (results.length >= 6) break;
        const startSec = r.advertised_start?.seconds || nowSec;
        const diffMin = Math.round((startSec - nowSec) / 60);
        const status: DailyMatchItem['status'] =
          diffMin < -8 ? 'FINISHED' : diffMin <= 10 ? 'LIVE' : 'UPCOMING';

        const meeting = (r.meeting_name || 'Track').trim();
        const raceNum = r.race_number ? `R${r.race_number}` : 'Race';
        const dedupKey = `${meeting.toLowerCase()}|${raceNum}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        const dist = r.race_form?.distance ? `${r.race_form.distance}m` : '400m';
        const country = r.venue_country ? `, ${r.venue_country}` : '';
        const venue = `${meeting}${country}`;
        const title = `${meeting} ${raceNum} — ${(r.race_name || 'Greyhound Sprint').trim()}`;
        const startDate = new Date(startSec * 1000);
        const scheduledTimeIst = formatIstTime(startDate);
        const finalStartTimeIst = addMinutesIst(startDate, 8);

        const scoreSummary =
          status === 'LIVE'
            ? diffMin <= 0
              ? `Running Live · ${dist} Greyhound`
              : `Starting in ${diffMin}m · ${dist} Greyhound`
            : status === 'FINISHED'
              ? `Finished · ${dist} Greyhound`
              : `Starts in ${diffMin}m · ${dist} Greyhound`;

        const hindi = buildHindiCommentary({
          sportType: 'Dog Race',
          title,
          teamA: meeting,
          teamB: raceNum,
          status,
          scoreSummary,
          venue,
          scheduledTimeIst,
          format: `${dist} Sprint`,
        });

        results.push({
          id: `live_dog_${r.race_id || results.length}`,
          title,
          teamA: meeting,
          teamB: raceNum,
          sportType: 'Dog Race',
          category: 'Dog Race',
          seriesName: `Greyhound Racing${r.venue_country ? ` (${r.venue_country})` : ''}`,
          scoreSummary,
          gender: 'Open',
          format: `${dist} Sprint`,
          status,
          scheduledTimeIst,
          finalStartTimeIst,
          eventDateIso: startDate.toISOString(),
          venue,
          hindiHeadline: hindi.hindiHeadline,
          hindiSummary: hindi.hindiSummary,
          thumbnailUrl: DOG_RACE_THUMBNAILS[results.length % DOG_RACE_THUMBNAILS.length],
        });
      }

      if (results.length > 0) return results;
    } catch {
      continue;
    }
  }
  return [];
}

// 6. PURE HLS KABADDI 24x7 LIVE SCHEDULE (auto-computed daily IST slots, zero YouTube dependency)
function buildLiveKabaddiMatches(): RawMatchDraft[] {
  const now = new Date();
  const dateSeed = now.toLocaleDateString('en-CA');
  const slots = [
    {
      id: `live_kabaddi_${dateSeed}_1`,
      title: 'Kabaddi 24x7 Live Arena — Pro Raid Session',
      teamA: 'India Raiders',
      teamB: 'Deccan Defenders',
      seriesName: 'Pro Kabaddi 24x7 HLS',
      offsetMin: -20,
      status: 'LIVE' as const,
      gender: 'Men' as const,
      thumb: KABADDI_THUMBNAILS[0],
    },
    {
      id: `live_kabaddi_${dateSeed}_2`,
      title: 'Women’s Kabaddi Challenge — Live Mat 2',
      teamA: 'Northern Tigresses',
      teamB: 'Southern Stars',
      seriesName: 'Women’s Kabaddi League',
      offsetMin: 40,
      status: 'UPCOMING' as const,
      gender: 'Women' as const,
      thumb: KABADDI_THUMBNAILS[1],
    },
  ];

  return slots.map((slot) => {
    const startDt = new Date(now.getTime() + slot.offsetMin * 60 * 1000);
    const scheduledTimeIst = formatIstTime(startDt);
    const finalStartTimeIst = addMinutesIst(startDt, 60);
    const scoreSummary =
      slot.status === 'LIVE'
        ? 'Live 24x7 Broadcast · Full Mat Coverage'
        : `Scheduled Today · ${scheduledTimeIst}`;

    const hindi = buildHindiCommentary({
      sportType: 'Kabaddi',
      title: slot.title,
      teamA: slot.teamA,
      teamB: slot.teamB,
      status: slot.status,
      scoreSummary,
      venue: 'India Kabaddi Arena',
      scheduledTimeIst,
      format: '40 min',
    });

    return {
      id: slot.id,
      title: slot.title,
      teamA: slot.teamA,
      teamB: slot.teamB,
      sportType: 'Kabaddi',
      category: 'Kabaddi',
      seriesName: slot.seriesName,
      scoreSummary,
      gender: slot.gender,
      format: '40 min',
      status: slot.status,
      scheduledTimeIst,
      finalStartTimeIst,
      eventDateIso: startDt.toISOString(),
      venue: 'India Kabaddi Arena',
      hindiHeadline: hindi.hindiHeadline,
      hindiSummary: hindi.hindiSummary,
      thumbnailUrl: slot.thumb,
    };
  });
}

// Helper to parse ESPN scoreboard JSON for Football, Hockey & Car Racing
interface EspnCompetitor {
  homeAway?: string;
  score?: string;
  winner?: boolean;
  team?: { displayName?: string; shortDisplayName?: string; logo?: string };
  athlete?: { displayName?: string; shortName?: string };
}

interface EspnEvent {
  id?: string;
  name?: string;
  shortName?: string;
  date?: string;
  status?: {
    type?: { state?: string; completed?: boolean; shortDetail?: string; description?: string };
    displayClock?: string;
    period?: number;
  };
  competitions?: Array<{
    venue?: { fullName?: string; address?: { city?: string; country?: string } };
    competitors?: EspnCompetitor[];
    notes?: Array<{ headline?: string }>;
  }>;
  circuit?: { fullName?: string };
}

function mapEspnState(state?: string, completed?: boolean): DailyMatchItem['status'] {
  if (completed || state === 'post') return 'FINISHED';
  if (state === 'in') return 'LIVE';
  return 'UPCOMING';
}

// 3. REAL LIVE CAR RACING (ESPN F1, NASCAR & IndyCar)
async function fetchLiveCarRacing(): Promise<RawMatchDraft[]> {
  const feeds = [
    {
      url: 'https://site.api.espn.com/apis/site/v2/sports/racing/f1/scoreboard',
      series: 'Formula 1',
      format: 'Grand Prix',
    },
    {
      url: 'https://site.api.espn.com/apis/site/v2/sports/racing/nascar-premier/scoreboard',
      series: 'NASCAR Cup',
      format: 'Stock Car',
    },
    {
      url: 'https://site.api.espn.com/apis/site/v2/sports/racing/irl/scoreboard',
      series: 'IndyCar Series',
      format: 'Open Wheel',
    },
  ];

  const settled = await Promise.allSettled(
    feeds.map(async (f) => {
      const r = await fetch(f.url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(4000),
      });
      if (!r.ok) return [] as RawMatchDraft[];
      const data = (await r.json()) as { events?: EspnEvent[] };
      const out: RawMatchDraft[] = [];
      for (const ev of (data.events || []).slice(0, 3)) {
        const comp = ev.competitions?.[ev.competitions.length - 1] || ev.competitions?.[0];
        const status = mapEspnState(ev.status?.type?.state, ev.status?.type?.completed);
        const title = (ev.name || ev.shortName || `${f.series} Race`).trim();
        const venue =
          comp?.venue?.fullName ||
          ev.circuit?.fullName ||
          [comp?.venue?.address?.city, comp?.venue?.address?.country].filter(Boolean).join(', ') ||
          `${f.series} Circuit`;
        const leader = comp?.competitors?.[0]?.athlete?.displayName || comp?.competitors?.[0]?.team?.displayName;
        const runnerUp = comp?.competitors?.[1]?.athlete?.displayName || comp?.competitors?.[1]?.team?.displayName;
        const detail = ev.status?.type?.shortDetail || ev.status?.type?.description || '';
        const scoreSummary =
          status === 'LIVE'
            ? leader
              ? `Live · P1 ${leader}${detail ? ` (${detail})` : ''}`
              : `Live Race · ${detail || f.series}`
            : status === 'FINISHED'
              ? leader
                ? `Winner: ${leader}${detail ? ` · ${detail}` : ''}`
                : `Finished · ${detail || f.series}`
              : `Scheduled · ${detail || formatIstTime(ev.date || new Date())}`;

        const dt = ev.date ? new Date(ev.date) : new Date();
        const scheduledTimeIst = formatIstTime(dt);
        const finalStartTimeIst = addMinutesIst(dt, 120);

        const hindi = buildHindiCommentary({
          sportType: 'Car Racing',
          title,
          teamA: leader || f.series,
          teamB: runnerUp || 'Grid',
          status,
          scoreSummary,
          venue,
          scheduledTimeIst,
          format: f.format,
        });

        out.push({
          id: `live_car_${f.series.toLowerCase().replace(/\W+/g, '')}_${ev.id || out.length}`,
          title,
          teamA: leader || f.series,
          teamB: runnerUp || 'Field',
          sportType: 'Car Racing',
          category: 'Car Racing',
          seriesName: f.series,
          scoreSummary,
          gender: 'Open',
          format: f.format,
          status,
          scheduledTimeIst,
          finalStartTimeIst,
          eventDateIso: dt.toISOString(),
          venue,
          hindiHeadline: hindi.hindiHeadline,
          hindiSummary: hindi.hindiSummary,
          thumbnailUrl: CAR_RACING_THUMBNAILS[0],
        });
      }
      return out;
    })
  );

  const merged: RawMatchDraft[] = [];
  for (const s of settled) {
    if (s.status === 'fulfilled') merged.push(...s.value);
  }
  return merged.slice(0, 4).map((item, i) => ({
    ...item,
    thumbnailUrl: CAR_RACING_THUMBNAILS[i % CAR_RACING_THUMBNAILS.length],
  }));
}

// 4. REAL LIVE HOCKEY (ESPN NHL Scoreboard)
async function fetchLiveHockeyMatches(): Promise<RawMatchDraft[]> {
  try {
    const res = await fetch('https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard', {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { events?: EspnEvent[] };
    const out: RawMatchDraft[] = [];

    for (const ev of (data.events || []).slice(0, 6)) {
      const comp = ev.competitions?.[0];
      const home = comp?.competitors?.find((c) => c.homeAway === 'home') || comp?.competitors?.[0];
      const away = comp?.competitors?.find((c) => c.homeAway === 'away') || comp?.competitors?.[1];
      const teamA = home?.team?.shortDisplayName || home?.team?.displayName || 'Home';
      const teamB = away?.team?.shortDisplayName || away?.team?.displayName || 'Away';
      const status = mapEspnState(ev.status?.type?.state, ev.status?.type?.completed);
      const detail = ev.status?.type?.shortDetail || '';
      const dt = ev.date ? new Date(ev.date) : new Date();
      const scheduledTimeIst = formatIstTime(dt);
      const finalStartTimeIst = addMinutesIst(dt, 150);
      const venue = comp?.venue?.fullName || 'Live Hockey Arena';

      const scoreSummary =
        status === 'LIVE'
          ? `${teamA} ${home?.score ?? '0'} - ${away?.score ?? '0'} ${teamB} · ${detail || 'Live'}`
          : status === 'FINISHED'
            ? `${teamA} ${home?.score ?? '0'} - ${away?.score ?? '0'} ${teamB} · ${detail || 'Final'}`
            : `Scheduled Today · ${scheduledTimeIst}`;

      const hindi = buildHindiCommentary({
        sportType: 'Hockey',
        title: `${teamA} v ${teamB}`,
        teamA,
        teamB,
        status,
        scoreSummary,
        venue,
        scheduledTimeIst,
        format: 'NHL Hockey',
      });

      out.push({
        id: `live_hockey_${ev.id || out.length}`,
        title: `${teamA} v ${teamB}`,
        teamA,
        teamB,
        teamALogo: home?.team?.logo,
        teamBLogo: away?.team?.logo,
        sportType: 'Hockey',
        category: 'Hockey',
        seriesName: 'Pro Hockey League',
        scoreSummary,
        gender: 'Men',
        format: 'Hockey',
        status,
        scheduledTimeIst,
        finalStartTimeIst,
        eventDateIso: dt.toISOString(),
        venue,
        hindiHeadline: hindi.hindiHeadline,
        hindiSummary: hindi.hindiSummary,
        thumbnailUrl: HOCKEY_THUMBNAILS[out.length % HOCKEY_THUMBNAILS.length],
      });
    }
    return out;
  } catch {
    return [];
  }
}

// 5. REAL LIVE FOOTBALL (ESPN Premier League, Indian Super League, La Liga, Global)
async function fetchLiveFootballMatches(): Promise<RawMatchDraft[]> {
  const leagues = [
    { url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard', name: 'Premier League' },
    { url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/ind.1/scoreboard', name: 'Indian Super League' },
    { url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard', name: 'La Liga' },
    { url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/ita.1/scoreboard', name: 'Serie A' },
  ];

  const settled = await Promise.allSettled(
    leagues.map(async (lg) => {
      const res = await fetch(lg.url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return [] as RawMatchDraft[];
      const data = (await res.json()) as { events?: EspnEvent[] };
      const items: RawMatchDraft[] = [];

      for (const ev of (data.events || []).slice(0, 4)) {
        const comp = ev.competitions?.[0];
        const home = comp?.competitors?.find((c) => c.homeAway === 'home') || comp?.competitors?.[0];
        const away = comp?.competitors?.find((c) => c.homeAway === 'away') || comp?.competitors?.[1];
        const teamA = home?.team?.shortDisplayName || home?.team?.displayName || 'Home';
        const teamB = away?.team?.shortDisplayName || away?.team?.displayName || 'Away';
        const status = mapEspnState(ev.status?.type?.state, ev.status?.type?.completed);
        const detail = ev.status?.type?.shortDetail || '';
        const dt = ev.date ? new Date(ev.date) : new Date();
        const scheduledTimeIst = formatIstTime(dt);
        const finalStartTimeIst = addMinutesIst(dt, 105);
        const venue = comp?.venue?.fullName || `${lg.name} Stadium`;

        const scoreSummary =
          status === 'LIVE'
            ? `${teamA} ${home?.score ?? '0'} - ${away?.score ?? '0'} ${teamB} · ${detail || 'Live'}`
            : status === 'FINISHED'
              ? `${teamA} ${home?.score ?? '0'} - ${away?.score ?? '0'} ${teamB} · ${detail || 'FT'}`
              : `Scheduled Today · ${scheduledTimeIst}`;

        const hindi = buildHindiCommentary({
          sportType: 'Football',
          title: `${teamA} v ${teamB}`,
          teamA,
          teamB,
          status,
          scoreSummary,
          venue,
          scheduledTimeIst,
          format: '90 min',
        });

        items.push({
          id: `live_football_${ev.id || `${lg.name}_${items.length}`}`,
          title: `${teamA} v ${teamB}`,
          teamA,
          teamB,
          teamALogo: home?.team?.logo,
          teamBLogo: away?.team?.logo,
          sportType: 'Football',
          category: 'Football',
          seriesName: lg.name,
          scoreSummary,
          gender: 'Men',
          format: '90 min',
          status,
          scheduledTimeIst,
          finalStartTimeIst,
          eventDateIso: dt.toISOString(),
          venue,
          hindiHeadline: hindi.hindiHeadline,
          hindiSummary: hindi.hindiSummary,
          thumbnailUrl: FOOTBALL_THUMBNAILS[0],
        });
      }
      return items;
    })
  );

  const seen = new Set<string>();
  const merged: RawMatchDraft[] = [];
  for (const s of settled) {
    if (s.status !== 'fulfilled') continue;
    for (const item of s.value) {
      const k = normalizedPairKey('Football', item.teamA, item.teamB);
      if (seen.has(k)) continue;
      seen.add(k);
      merged.push(item);
    }
  }

  merged.sort((a, b) => {
    const rank: Record<DailyMatchItem['status'], number> = { LIVE: 0, UPCOMING: 1, FINISHED: 2 };
    return rank[a.status] - rank[b.status];
  });

  return merged.slice(0, 6).map((item, i) => ({
    ...item,
    thumbnailUrl: FOOTBALL_THUMBNAILS[i % FOOTBALL_THUMBNAILS.length],
  }));
}

const STATUS_RANK: Record<DailyMatchItem['status'], number> = {
  LIVE: 0,
  UPCOMING: 1,
  FINISHED: 2,
};

export async function getDailyMatches(forceRefresh = false): Promise<DailyMatchItem[]> {
  if (!forceRefresh && cachedDailyMatches && Date.now() < cachedDailyMatches.expiresAt) {
    return cachedDailyMatches.matches;
  }

  const [pools, cricket, horseRaces, dogRaces, carRaces, hockey, football] = await Promise.all([
    getLiveGatewayPools(forceRefresh),
    fetchLiveCricketMatches(),
    fetchLiveHorseRaces(),
    fetchLiveDogRaces(),
    fetchLiveCarRacing(),
    fetchLiveHockeyMatches(),
    fetchLiveFootballMatches(),
  ]);

  const kabaddi = buildLiveKabaddiMatches();

  const rawCombined: RawMatchDraft[] = [
    ...cricket,
    ...horseRaces,
    ...dogRaces,
    ...carRaces,
    ...hockey,
    ...football,
    ...kabaddi,
  ];

  // Assign unique continuous 2026+ live HLS gateway streams AND strictly unique non-repeating thumbnails per match card
  const sportOrdinals: Record<SportType, number> = {
    Cricket: 0,
    'Horse Race': 0,
    'Dog Race': 0,
    'Car Racing': 0,
    Hockey: 0,
    Football: 0,
    Kabaddi: 0,
  };
  const usedThumbnails = new Set<string>();
  const usedPrimaryStreams = new Set<string>();

  const allEvents: DailyMatchItem[] = rawCombined
    .map((ev, globalIdx) => {
      const ordinal = sportOrdinals[ev.sportType]++;
      const streamInfo = assignStreamFromPool(
        ev.sportType,
        ordinal,
        pools,
        usedPrimaryStreams
      );
      const sportThumbs = SPORT_THUMBNAIL_POOLS[ev.sportType] || [];
      let chosenThumb = '';
      // Pick first unused photo from this sport's pool (never repeat the same photo on two cards!)
      for (let tIdx = 0; tIdx < sportThumbs.length; tIdx++) {
        const candidate = sportThumbs[(ordinal + tIdx) % sportThumbs.length];
        if (!usedThumbnails.has(candidate)) {
          chosenThumb = candidate;
          usedThumbnails.add(candidate);
          break;
        }
      }
      if (!chosenThumb) {
        chosenThumb = buildUniqueMatchPosterDataUrl(ev, globalIdx);
      }

      return {
        ...ev,
        ...streamInfo,
        thumbnailUrl: chosenThumb,
      };
    })
    .filter((ev) => Boolean(ev.streamUrl));

  // Sort LIVE at top -> UPCOMING in middle -> FINISHED at bottom
  allEvents.sort((a, b) => {
    const rankDiff = STATUS_RANK[a.status] - STATUS_RANK[b.status];
    if (rankDiff !== 0) return rankDiff;
    return (a.eventDateIso || a.scheduledTimeIst).localeCompare(
      b.eventDateIso || b.scheduledTimeIst
    );
  });

  cachedDailyMatches = {
    matches: allEvents,
    expiresAt: Date.now() + 30_000,
  };
  return allEvents;
}
