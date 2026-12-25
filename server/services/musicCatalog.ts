import CryptoJS from 'crypto-js';
import Fuse from 'fuse.js';
import MiniSearch from 'minisearch';
import type { MusicBoxSummary, MusicLanguage, MusicTrack } from '../../src/types.ts';

export const MUSIC_CATEGORY_BOXES: MusicBoxSummary[] = [
  {
    id: 'Heart',
    title: 'Heart Category',
    subtitle: 'Romantic, Love & Sad Full Songs',
    accent: 'rose',
  },
  {
    id: 'Hindi',
    title: 'Hindi Bollywood',
    subtitle: 'Latest & Evergreen Bollywood',
    accent: 'emerald',
  },
  {
    id: 'Bhojpuri',
    title: 'Bhojpuri Hits',
    subtitle: 'Pawan Singh, Khesari & Folk',
    accent: 'amber',
  },
  {
    id: 'Punjabi',
    title: 'Punjabi Beats',
    subtitle: 'Punjabi Pop, Bhangra & Love',
    accent: 'cyan',
  },
  {
    id: 'Tamil',
    title: 'Tamil Hits',
    subtitle: 'Anirudh, AR Rahman & Kollywood',
    accent: 'rose',
  },
  {
    id: 'Telugu',
    title: 'Telugu Beats',
    subtitle: 'Tollywood, DSP & Thaman Hits',
    accent: 'amber',
  },
  {
    id: 'Qawwali',
    title: 'Qawwali & Sufi',
    subtitle: 'Full 10–45+ min Qawwali & Sufi',
    accent: 'violet',
  },
  {
    id: 'Naat Sharif',
    title: 'Naat Sharif',
    subtitle: 'Full-Length Naat & Hamd Collection',
    accent: 'emerald',
  },
  {
    id: 'Bhajan',
    title: 'Bhajan & Aarti',
    subtitle: 'Full Bhajan, Chalisa & Sundarkand',
    accent: 'orange',
  },
  {
    id: 'Sufi',
    title: 'Sufi & Gazal',
    subtitle: 'Soulful Sufi Kalam & Ghazals',
    accent: 'pink',
  },
  {
    id: 'Haryanvi',
    title: 'Haryanvi Hits',
    subtitle: 'Desi Haryanvi, Ragni & DJ',
    accent: 'teal',
  },
  {
    id: 'Bengali',
    title: 'Bengali Hits',
    subtitle: 'Bangla Movie & Adhunik Hits',
    accent: 'sky',
  },
  {
    id: 'English',
    title: 'English Pop',
    subtitle: 'Global Full-Length Hits',
    accent: 'indigo',
  },
];

// Deep multi-page rotating query pools so every language box serves massive song libraries
const CATEGORY_QUERIES: Record<string, string[]> = {
  Heart: [
    'arijit singh love',
    'romantic bollywood',
    'sad hindi songs',
    'jubin nautiyal',
    'kumar sanu romantic',
    'udit narayan love',
    'atif aslam romantic',
    'darshan raval sad',
    'b praak hindi sad',
    'kk romantic hindi',
    'vishal mishra love',
    'arman malik hindi',
  ],
  Hindi: [
    'bollywood hits',
    'hindi songs',
    'shreya ghoshal hindi',
    'kishore kumar hits',
    'lata mangeshkar hindi',
    'sonu nigam hindi',
    'mohammed rafi hits',
    'alka yagnik bollywood',
    'pritam bollywood',
    'neha kakkar hindi',
    'new hindi song 2025',
    '90s bollywood hits',
  ],
  Bhojpuri: [
    'bhojpuri hits',
    'pawan singh bhojpuri',
    'khesari lal yadav',
    'shilpi raj bhojpuri',
    'neelkamal singh bhojpuri',
    'ritesh pandey bhojpuri',
    'dinesh lal nirahua',
    'pramod premi bhojpuri',
    'arvind akela kallu',
    'manoj tiwari bhojpuri',
    'bhojpuri sad song',
    'bhojpuri dj hits',
  ],
  Punjabi: [
    'punjabi hits',
    'diljit dosanjh',
    'karan aujla',
    'sidhu moose wala',
    'ap dhillon punjabi',
    'shubh punjabi',
    'ammy virk punjabi',
    'guru randhawa punjabi',
    'gippy grewal punjabi',
    'babbu maan punjabi',
    'jass manak punjabi',
    'harrdy sandhu punjabi',
  ],
  Tamil: [
    'tamil hits',
    'anirudh ravichander tamil',
    'ar rahman tamil',
    'ilayaraja tamil hits',
    'sid sriram tamil',
    'yuvan shankar raja tamil',
    'sp balasubrahmanyam tamil',
    'vijay tamil songs',
    'dhanush tamil songs',
    'gv prakash tamil',
    'harris jayaraj tamil',
    'new tamil melody songs',
  ],
  Telugu: [
    'telugu hits',
    'devi sri prasad telugu',
    'thaman s telugu',
    'sid sriram telugu',
    'ar rahman telugu',
    'spb telugu hits',
    'allu arjun telugu songs',
    'mahesh babu telugu songs',
    'prabhas telugu songs',
    'anirudh telugu songs',
    'chitra telugu melody',
    'new telugu songs 2025',
  ],
  Qawwali: [
    'qawwali',
    'nusrat fateh ali khan',
    'rahat fateh ali khan qawwali',
    'sabri brothers qawwali',
    'aziz nazan qawwali',
    'chandan dass qawwali',
    'wadali brothers qawwali',
    'altaf raja qawwali',
    'ajmer sharif qawwali',
    'niazi brothers qawwali',
  ],
  'Naat Sharif': [
    'naat sharif',
    'owais raza qadri',
    'hafiz tahir qadri naat',
    'junaid jamshed naat',
    'ramzan naat sharif',
    'farhan ali qadri naat',
    'hamd o naat',
    'sami yusuf nasheed',
    'maher zain naat',
    'syed fasihuddin soharwardi',
  ],
  Bhajan: [
    'hindi bhajan',
    'hanuman chalisa',
    'krishna bhajan',
    'shiv bhajan',
    'anup jalota bhajan',
    'anuradha paudwal bhajan',
    'lakhbir singh lakkha',
    'jaya kishori bhajan',
    'mata rani bhajan',
    'ram bhajan hindi',
    'hariharan bhajan',
    'gulshan kumar aarti',
  ],
  Sufi: [
    'sufi songs hindi',
    'abida parveen sufi',
    'jagjit singh ghazal',
    'kailash kher sufi',
    'pankaj udhas ghazal',
    'ghulam ali ghazal',
    'mehdi hassan ghazal',
    'kavita seth sufi',
    'harshdeep kaur sufi',
    'nooran sisters sufi',
  ],
  Haryanvi: [
    'haryanvi hits',
    'raju punjabi haryanvi',
    'masoom sharma haryanvi',
    'sapna choudhary haryanvi',
    'khasa aala chahar',
    'renuka panwar haryanvi',
    'gulzaar chhaniwala',
    'sumit goswami haryanvi',
    'ajay hooda haryanvi',
    'md kd haryanvi',
    'dhanda nyoliwala haryanvi',
    'haryanvi dj songs',
  ],
  Bengali: [
    'bengali hits',
    'anupam roy bengali',
    'arijit singh bengali',
    'rabindra sangeet',
    'kishore kumar bengali',
    'shreya ghoshal bengali',
    'manna dey bengali',
    'hemanta mukherjee bengali',
    'nachiketa bengali',
    'fossils bengali band',
    'jeetz gannguli bengali',
    'bengali romantic songs',
  ],
  English: [
    'ed sheeran',
    'the weeknd',
    'dua lipa',
    'justin bieber',
    'taylor swift',
    'coldplay hits',
    'bruno mars',
    'alan walker',
    'imagine dragons',
    'billie eilish',
    'shawn mendes',
    'marshmello',
  ],
};

// Strict JioSaavn metadata language allowlist per box (prevents cross-language mixing!)
const STRICT_BOX_LANGUAGES: Record<string, Set<string>> = {
  Heart: new Set(['hindi', 'urdu']),
  Hindi: new Set(['hindi']),
  Bhojpuri: new Set(['bhojpuri']),
  Punjabi: new Set(['punjabi']),
  Tamil: new Set(['tamil']),
  Telugu: new Set(['telugu']),
  Haryanvi: new Set(['haryanvi']),
  Bengali: new Set(['bengali']),
  English: new Set(['english']),
  Qawwali: new Set(['hindi', 'urdu', 'punjabi']),
  'Naat Sharif': new Set(['urdu', 'hindi', 'arabic', 'punjabi']),
  Bhajan: new Set(['hindi', 'sanskrit']),
  Sufi: new Set(['hindi', 'urdu', 'punjabi']),
};

// Explicit language keyword detector for search bar queries
const QUERY_LANGUAGE_PATTERNS: Array<{ re: RegExp; allowed: Set<string>; label: MusicLanguage }> = [
  { re: /\b(bhojpuri|khesari|pawan singh|nirahua|shilpi raj|neelkamal)\b/i, allowed: new Set(['bhojpuri']), label: 'Bhojpuri' },
  { re: /\b(tamil|kollywood|anirudh tamil|ilayaraja tamil)\b/i, allowed: new Set(['tamil']), label: 'Tamil' },
  { re: /\b(telugu|tollywood)\b/i, allowed: new Set(['telugu']), label: 'Telugu' },
  { re: /\b(punjabi|bhangra|diljit|karan aujla|sidhu moose|babbu maan)\b/i, allowed: new Set(['punjabi']), label: 'Punjabi' },
  { re: /\b(haryanvi|ragni|masoom sharma|raju punjabi|sapna choudhary)\b/i, allowed: new Set(['haryanvi']), label: 'Haryanvi' },
  { re: /\b(bengali|bangla|rabindra sangeet|anupam roy)\b/i, allowed: new Set(['bengali']), label: 'Bengali' },
  { re: /\b(english|hollywood song|english pop)\b/i, allowed: new Set(['english']), label: 'English' },
  { re: /\b(hindi|bollywood)\b/i, allowed: new Set(['hindi']), label: 'Hindi' },
  { re: /\b(marathi)\b/i, allowed: new Set(['marathi']), label: 'Hindi' },
  { re: /\b(gujarati|garba)\b/i, allowed: new Set(['gujarati']), label: 'Hindi' },
  { re: /\b(malayalam)\b/i, allowed: new Set(['malayalam']), label: 'Tamil' },
  { re: /\b(kannada)\b/i, allowed: new Set(['kannada']), label: 'Telugu' },
  { re: /\b(rajasthani|marwari)\b/i, allowed: new Set(['rajasthani']), label: 'Hindi' },
  { re: /\b(odia|oriya)\b/i, allowed: new Set(['odia']), label: 'Bengali' },
  { re: /\b(assamese)\b/i, allowed: new Set(['assamese']), label: 'Bengali' },
  { re: /\b(urdu)\b/i, allowed: new Set(['urdu', 'hindi']), label: 'Sufi' },
];

function detectQueryLanguage(query: string): { allowed: Set<string>; label: MusicLanguage } | null {
  for (const p of QUERY_LANGUAGE_PATTERNS) {
    if (p.re.test(query)) return { allowed: p.allowed, label: p.label };
  }
  return null;
}

function detectQueryEra(query: string): { minYear?: number; maxYear?: number } | null {
  const q = query.toLowerCase();
  if (/\b(70s|1970s|sattar)\b/.test(q)) return { minYear: 1965, maxYear: 1981 };
  if (/\b(80s|1980s|assi)\b/.test(q)) return { minYear: 1978, maxYear: 1991 };
  if (/\b(90s|1990s|nabbe)\b/.test(q)) return { minYear: 1988, maxYear: 2001 };
  if (/\b(60s|1960s|50s|1950s)\b/.test(q)) return { minYear: 1945, maxYear: 1972 };
  if (/\b(purane|purana|old hindi|old bollywood|old songs?|evergreen|retro|golden era|classic hindi)\b/.test(q)) {
    return { minYear: 1945, maxYear: 2005 };
  }
  return null;
}

function mapRawSaavnLangToMusicLang(raw: string, fallback: MusicLanguage): MusicLanguage {
  switch (raw) {
    case 'hindi':
      return fallback === 'Heart' || fallback === 'Bhajan' || fallback === 'Qawwali' || fallback === 'Sufi' || fallback === 'Naat Sharif'
        ? fallback
        : 'Hindi';
    case 'bhojpuri':
      return 'Bhojpuri';
    case 'punjabi':
      return fallback === 'Qawwali' || fallback === 'Sufi' ? fallback : 'Punjabi';
    case 'tamil':
      return 'Tamil';
    case 'telugu':
      return 'Telugu';
    case 'haryanvi':
      return 'Haryanvi';
    case 'bengali':
      return 'Bengali';
    case 'english':
      return 'English';
    case 'urdu':
      return fallback === 'Naat Sharif' || fallback === 'Qawwali' || fallback === 'Heart' ? fallback : 'Sufi';
    default:
      return fallback;
  }
}

const MAX_MASTER_INDEX_SIZE = 120_000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const catalogCache = new Map<string, CacheEntry<any>>();
const MAX_CACHE_KEYS = 400;

// Global High-Capacity Master Registry + Dual MiniSearch & Fuse.js Engine (1,00,000+ Scale)
const masterTracksById = new Map<string, MusicTrack>();
const masterKeyToId = new Map<string, string>();
const categoryTotalEstimate = new Map<string, number>();

interface IndexedDoc {
  id: string;
  title: string;
  artist: string;
  album: string;
  language: string;
}

const miniSearch = new MiniSearch<IndexedDoc>({
  fields: ['title', 'artist', 'album', 'language'],
  storeFields: ['id'],
  searchOptions: {
    boost: { title: 3, artist: 2.5, album: 1.4, language: 1.1 },
    fuzzy: 0.25,
    prefix: true,
  },
});

function getCached<T>(key: string): T | null {
  const entry = catalogCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    catalogCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): void {
  if (catalogCache.size >= MAX_CACHE_KEYS) {
    const firstKey = catalogCache.keys().next().value;
    if (firstKey) catalogCache.delete(firstKey);
  }
  catalogCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function normalizedTrackKey(title: string, artist: string): string {
  return `${title.toLowerCase().replace(/[^a-z0-9]/g, '')}|${artist
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')}`;
}

function indexTracksIntoMaster(tracks: MusicTrack[]): void {
  for (const t of tracks) {
    if (!t.id || !t.title || !t.mediaUrl) continue;
    const key = normalizedTrackKey(t.title, t.artist || '');
    if (masterTracksById.has(t.id) || (key && masterKeyToId.has(key))) continue;
    if (masterTracksById.size >= MAX_MASTER_INDEX_SIZE) break;

    masterTracksById.set(t.id, t);
    if (key) masterKeyToId.set(key, t.id);

    try {
      miniSearch.add({
        id: t.id,
        title: t.title,
        artist: t.artist || '',
        album: t.album || '',
        language: t.language || 'Hindi',
      });
    } catch {
      // ignore duplicate id in miniSearch
    }
  }
}

function searchMasterWithMiniAndFuse(query: string, limit = 150): MusicTrack[] {
  const q = query.trim();
  if (!q || masterTracksById.size === 0) return [];

  // 1. MiniSearch fast inverted-index pass (supports 1,00,000+ tracks in <5ms)
  const miniHits = miniSearch.search(q, {
    prefix: true,
    fuzzy: 0.25,
    combineWith: 'OR',
  });

  const candidateTracks: MusicTrack[] = [];
  const seenIds = new Set<string>();

  for (const hit of miniHits.slice(0, Math.max(limit * 2, 300))) {
    const t = masterTracksById.get(String(hit.id));
    if (t && !seenIds.has(t.id)) {
      seenIds.add(t.id);
      candidateTracks.push(t);
    }
  }

  // Fallback scan if MiniSearch found few candidates (partial substring)
  if (candidateTracks.length < 25) {
    const lowQ = q.toLowerCase();
    for (const t of masterTracksById.values()) {
      if (seenIds.has(t.id)) continue;
      if (
        t.title.toLowerCase().includes(lowQ) ||
        t.artist.toLowerCase().includes(lowQ) ||
        (t.album && t.album.toLowerCase().includes(lowQ))
      ) {
        seenIds.add(t.id);
        candidateTracks.push(t);
        if (candidateTracks.length >= 250) break;
      }
    }
  }

  if (candidateTracks.length === 0) return [];

  // 2. Fuse.js typo-tolerant fuzzy re-ranking
  const fuse = new Fuse(candidateTracks, {
    keys: [
      { name: 'title', weight: 0.5 },
      { name: 'artist', weight: 0.35 },
      { name: 'album', weight: 0.1 },
      { name: 'language', weight: 0.05 },
    ],
    threshold: 0.42,
    ignoreLocation: true,
  });

  const fuseRanked = fuse.search(q).map((r) => r.item);
  const rankedSet = new Set(fuseRanked.map((t) => t.id));
  const combined = [...fuseRanked, ...candidateTracks.filter((t) => !rankedSet.has(t.id))];
  return combined.slice(0, limit);
}

function safeHttpsUrl(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('http://')) return `https://${trimmed.slice(7)}`;
  return undefined;
}

function decodeHtmlEntities(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function decryptSaavnMediaUrl(encryptedMediaUrl: string, has320kbps: boolean): string | undefined {
  try {
    const key = CryptoJS.enc.Utf8.parse('38346591');
    const decrypted = CryptoJS.DES.decrypt(
      { ciphertext: CryptoJS.enc.Base64.parse(encryptedMediaUrl) } as any,
      key,
      {
        mode: CryptoJS.mode.ECB,
        padding: CryptoJS.pad.Pkcs7,
      }
    );
    const plain = decrypted.toString(CryptoJS.enc.Utf8).trim();
    if (!plain || !plain.startsWith('http')) return undefined;
    const target = has320kbps
      ? plain.replace(/_96\.mp4$/i, '_320.mp4')
      : plain.replace(/_96\.mp4$/i, '_160.mp4');
    return safeHttpsUrl(target);
  } catch {
    return undefined;
  }
}

function upgradeSaavnArtwork(url: unknown): string | undefined {
  const safe = safeHttpsUrl(url);
  if (!safe) return undefined;
  return safe
    .replace(/-150x150\.(jpg|jpeg|png|webp)$/i, '-500x500.$1')
    .replace(/-50x50\.(jpg|jpeg|png|webp)$/i, '-500x500.$1');
}

function computeReleaseTimestamp(releaseDate?: string, year?: string): number {
  if (releaseDate) {
    const parsed = Date.parse(releaseDate);
    if (!Number.isNaN(parsed)) return parsed;
  }
  const yr = Number(year);
  if (Number.isFinite(yr) && yr >= 1940 && yr <= 2100) {
    return Date.UTC(yr, 0, 1);
  }
  return 0;
}

function parseSaavnSongItem(
  item: Record<string, any>,
  language: MusicLanguage,
  allowedLanguages?: Set<string> | null
): MusicTrack | null {
  const enc = typeof item.encrypted_media_url === 'string' ? item.encrypted_media_url : '';
  if (!enc) return null;
  const mediaUrl = decryptSaavnMediaUrl(enc, item['320kbps'] === 'true');
  if (!mediaUrl) return null;

  // Strict language isolation check using JioSaavn's authoritative language tag
  const rawLang = typeof item.language === 'string' ? item.language.trim().toLowerCase() : '';
  if (allowedLanguages && allowedLanguages.size > 0 && rawLang && !allowedLanguages.has(rawLang)) {
    return null;
  }

  const title = decodeHtmlEntities(item.song || item.title);
  const artist =
    decodeHtmlEntities(item.primary_artists || item.singers || item.music) || 'Various Artists';
  if (!title) return null;
  if (/\b(biography|audiobook|podcast|summary in hindi)\b/i.test(title)) return null;
  if (language === 'Heart' && /\b(bhawani|aarti|chalisa|mantra)\b/i.test(title)) return null;

  const durationSec = Number(item.duration || 0);
  if (!Number.isFinite(durationSec) || durationSec < 45) return null;

  const yearStr = item.year ? String(item.year).trim() : undefined;
  const releaseDateStr =
    typeof item.release_date === 'string' && item.release_date.trim()
      ? item.release_date.trim()
      : yearStr
        ? `${yearStr}-01-01`
        : undefined;

  const resolvedLanguage = rawLang ? mapRawSaavnLangToMusicLang(rawLang, language) : language;

  return {
    id: `svn_${String(item.id || Math.random().toString(36).slice(2, 10))}`,
    ownerUserId: 'catalog',
    title,
    artist,
    album: decodeHtmlEntities(item.album) || undefined,
    language: resolvedLanguage,
    durationSec: Math.round(durationSec),
    sourceType: 'catalog',
    sourceProvider: 'jiosaavn',
    mediaUrl,
    artworkUrl: upgradeSaavnArtwork(item.image),
    externalUrl: safeHttpsUrl(item.perma_url),
    year: yearStr,
    releaseDate: releaseDateStr,
    createdAt: releaseDateStr || new Date().toISOString(),
  };
}

async function fetchJioSaavnFullTracks(
  query: string,
  language: MusicLanguage,
  pages = [1, 2],
  perPage = 50,
  allowedLanguages?: Set<string> | null
): Promise<{ tracks: MusicTrack[]; total: number }> {
  try {
    let maxTotal = 0;
    const responses = await Promise.allSettled(
      pages.map(async (page) => {
        const url = `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&cc=in&includeMetaTags=1&q=${encodeURIComponent(
          query
        )}&p=${page}&n=${perPage}`;
        const res = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SonuLuckyApp/1.0)' },
          signal: AbortSignal.timeout(5500),
        });
        if (!res.ok) return [];
        const data = (await res.json()) as {
          total?: number;
          results?: Array<Record<string, any>>;
        };
        if (typeof data.total === 'number' && data.total > maxTotal) {
          maxTotal = data.total;
        }
        return Array.isArray(data.results) ? data.results : [];
      })
    );

    const out: MusicTrack[] = [];
    for (const r of responses) {
      if (r.status !== 'fulfilled') continue;
      for (const item of r.value) {
        const parsed = parseSaavnSongItem(item, language, allowedLanguages);
        if (parsed) out.push(parsed);
      }
    }

    return { tracks: out, total: Math.max(maxTotal, out.length) };
  } catch {
    return { tracks: [], total: 0 };
  }
}

// Fetch deep Artist & Album discographies for complete singer/actor/album coverage
async function fetchJioSaavnDiscography(
  query: string,
  language: MusicLanguage
): Promise<MusicTrack[]> {
  try {
    const [artistRes, albumRes] = await Promise.allSettled([
      fetch(
        `https://www.jiosaavn.com/api.php?__call=search.getArtistResults&_format=json&_marker=0&q=${encodeURIComponent(
          query
        )}&n=3`,
        { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(4500) }
      ),
      fetch(
        `https://www.jiosaavn.com/api.php?__call=search.getAlbumResults&_format=json&_marker=0&q=${encodeURIComponent(
          query
        )}&n=4`,
        { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(4500) }
      ),
    ]);

    const discogRequests: Array<Promise<MusicTrack[]>> = [];

    if (artistRes.status === 'fulfilled' && artistRes.value.ok) {
      const aJson = (await artistRes.value.json()) as { results?: Array<{ id?: string }> };
      const artistId = aJson?.results?.[0]?.id;
      if (artistId) {
        for (const artistPage of [0, 1]) {
          discogRequests.push(
            fetch(
              `https://www.jiosaavn.com/api.php?__call=artist.getArtistPageDetails&_format=json&_marker=0&artistId=${encodeURIComponent(
                artistId
              )}&n_song=100&page=${artistPage}`,
              { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) }
            )
              .then((r) => (r.ok ? r.json() : null))
              .then((d: any) => {
                const songs = d?.topSongs?.songs || d?.topSongs || [];
                if (!Array.isArray(songs)) return [];
                return songs
                  .map((item: any) => parseSaavnSongItem(item, language))
                  .filter((t: MusicTrack | null): t is MusicTrack => Boolean(t));
              })
              .catch(() => [])
          );
        }
      }
    }

    if (albumRes.status === 'fulfilled' && albumRes.value.ok) {
      const alJson = (await albumRes.value.json()) as { results?: Array<{ id?: string }> };
      const albumIds = (alJson?.results || [])
        .map((a) => a.id)
        .filter((id): id is string => Boolean(id))
        .slice(0, 3);
      for (const albumId of albumIds) {
        discogRequests.push(
          fetch(
            `https://www.jiosaavn.com/api.php?__call=album.getAlbumDetails&_format=json&_marker=0&albumid=${encodeURIComponent(
              albumId
            )}`,
            { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(4500) }
          )
            .then((r) => (r.ok ? r.json() : null))
            .then((d: any) => {
              const songs = d?.songs || [];
              if (!Array.isArray(songs)) return [];
              return songs
                .map((item: any) => parseSaavnSongItem(item, language))
                .filter((t: MusicTrack | null): t is MusicTrack => Boolean(t));
            })
            .catch(() => [])
        );
      }
    }

    const settled = await Promise.allSettled(discogRequests);
    const out: MusicTrack[] = [];
    for (const s of settled) {
      if (s.status === 'fulfilled') out.push(...s.value);
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchAudiusFullTracks(
  query: string,
  language: MusicLanguage,
  limit = 100
): Promise<MusicTrack[]> {
  try {
    const url = `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(
      query
    )}&limit=${limit}&app_name=SonuLuckyApp`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'SonuLuckyApp/1.0' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { data?: Array<Record<string, any>> };
    const items = Array.isArray(data.data) ? data.data : [];
    const nowIso = new Date().toISOString();
    const out: MusicTrack[] = [];

    for (const item of items) {
      const id = typeof item.id === 'string' ? item.id.trim() : '';
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      const artist = typeof item.user?.name === 'string' ? item.user.name.trim() : 'Independent Artist';
      const durationSec = typeof item.duration === 'number' ? Math.round(item.duration) : 0;
      if (!id || !title || item.is_streamable === false || durationSec < 45) continue;

      const artworkUrl =
        safeHttpsUrl(item.artwork?.['480x480']) ||
        safeHttpsUrl(item.artwork?.['1000x1000']) ||
        safeHttpsUrl(item.artwork?.['150x150']);

      const releaseStr = typeof item.release_date === 'string' ? item.release_date : undefined;

      out.push({
        id: `aud_${id}`,
        ownerUserId: 'catalog',
        title,
        artist,
        album: 'Full MP3 Stream',
        language,
        durationSec,
        sourceType: 'catalog',
        sourceProvider: 'audius',
        mediaUrl: `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(
          id
        )}/stream?app_name=SonuLuckyApp`,
        artworkUrl,
        releaseDate: releaseStr,
        year: releaseStr ? releaseStr.slice(0, 4) : undefined,
        createdAt: releaseStr || nowIso,
      });
    }
    return out;
  } catch {
    return [];
  }
}

// Archive.org full-length MP3 catalog (especially strong for Qawwali, Naat Sharif, Bhajan, Sufi)
async function fetchArchiveOrgAudio(
  query: string,
  language: MusicLanguage,
  page = 1
): Promise<{ tracks: MusicTrack[]; total: number }> {
  try {
    const cleanQ = query.replace(/[()":]/g, ' ').trim();
    if (!cleanQ) return { tracks: [], total: 0 };

    const searchUrl = `https://archive.org/advancedsearch.php?q=mediatype%3Aaudio+AND+(${encodeURIComponent(
      cleanQ
    )})&fl[]=identifier,title,creator,date&rows=25&page=${page}&output=json`;

    const res = await fetch(searchUrl, {
      headers: { 'User-Agent': 'SonuLuckyApp/1.0' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return { tracks: [], total: 0 };

    const json = (await res.json()) as {
      response?: {
        numFound?: number;
        docs?: Array<{
          identifier?: string;
          title?: string;
          creator?: string | string[];
          date?: string;
        }>;
      };
    };

    const numFound = Number(json?.response?.numFound || 0);
    const docs = (json?.response?.docs || []).slice(0, 12);

    const resolved = await Promise.allSettled(
      docs.map(async (doc): Promise<MusicTrack | null> => {
        const identifier = doc.identifier?.trim();
        if (!identifier) return null;
        const metaRes = await fetch(
          `https://archive.org/metadata/${encodeURIComponent(identifier)}/files`,
          { signal: AbortSignal.timeout(2500) }
        );
        if (!metaRes.ok) return null;
        const metaJson = (await metaRes.json()) as {
          result?: Array<{ name?: string; length?: string; title?: string }>;
        };
        const files = metaJson?.result || [];
        const mp3 = files.find((f) => typeof f.name === 'string' && /\.mp3$/i.test(f.name));
        if (!mp3?.name) return null;

        const durationParsed = Number(mp3.length || 0);
        const durationSec =
          Number.isFinite(durationParsed) && durationParsed >= 45 ? Math.round(durationParsed) : 360;
        const rawTitle = decodeHtmlEntities(doc.title || mp3.title || identifier);
        const rawArtist = Array.isArray(doc.creator)
          ? doc.creator[0]
          : typeof doc.creator === 'string'
            ? doc.creator
            : 'Master Audio Archive';
        const yearStr = typeof doc.date === 'string' ? doc.date.slice(0, 4) : undefined;

        return {
          id: `arc_${identifier.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)}`,
          ownerUserId: 'catalog',
          title: rawTitle,
          artist: decodeHtmlEntities(rawArtist) || 'Classic Collection',
          album: language,
          language,
          durationSec,
          sourceType: 'catalog',
          sourceProvider: 'archive',
          mediaUrl: `https://archive.org/download/${encodeURIComponent(
            identifier
          )}/${encodeURIComponent(mp3.name)}`,
          artworkUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
          year: yearStr,
          releaseDate: yearStr ? `${yearStr}-01-01` : undefined,
          createdAt: new Date().toISOString(),
        };
      })
    );

    const tracks: MusicTrack[] = [];
    for (const r of resolved) {
      if (r.status === 'fulfilled' && r.value) tracks.push(r.value);
    }
    return { tracks, total: Math.max(numFound, tracks.length) };
  } catch {
    return { tracks: [], total: 0 };
  }
}

// Discover missing discography titles via YouTube Music + iTunes Search and resolve full-length streams
async function fetchDiscographyGapFillers(
  query: string,
  language: MusicLanguage,
  existingKeys: Set<string>
): Promise<MusicTrack[]> {
  try {
    const [itunesRes, ytRes] = await Promise.allSettled([
      fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(
          query
        )}&media=music&limit=100&country=IN`,
        { signal: AbortSignal.timeout(3500) }
      ),
      fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
        body: JSON.stringify({
          context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20240101.01.00' } },
          query,
          params: 'EgWKAQIIAWoKEAMQBBAJEAoQBQ%3D%3D',
        }),
        signal: AbortSignal.timeout(3500),
      }),
    ]);

    const discoveredQueries: string[] = [];

    if (itunesRes.status === 'fulfilled' && itunesRes.value.ok) {
      const ij = (await itunesRes.value.json()) as {
        results?: Array<{ trackName?: string; artistName?: string }>;
      };
      for (const item of ij?.results || []) {
        const title = item.trackName?.trim() || '';
        const artist = item.artistName?.trim() || '';
        if (!title) continue;
        const k = normalizedTrackKey(title, artist);
        if (!existingKeys.has(k)) {
          discoveredQueries.push(`${title} ${artist}`.trim());
        }
      }
    }

    if (ytRes.status === 'fulfilled' && ytRes.value.ok) {
      const yText = await ytRes.value.text();
      const titleMatches = [...yText.matchAll(/"text":"([^"]{3,60})"\},"navigationEndpoint":\{"clickTrackingParams":"[^"]*","watchEndpoint":\{"videoId":"[a-zA-Z0-9_-]{11}"/g)];
      for (const m of titleMatches) {
        const t = m[1]?.trim();
        if (t && !discoveredQueries.some((dq) => dq.toLowerCase().includes(t.toLowerCase()))) {
          discoveredQueries.push(`${t} ${query}`.trim());
        }
      }
    }

    const targets = discoveredQueries.slice(0, 6);
    if (targets.length === 0) return [];

    const resolved = await Promise.allSettled(
      targets.map((q) => fetchJioSaavnFullTracks(q, language, [1], 5))
    );
    const out: MusicTrack[] = [];
    for (const r of resolved) {
      if (r.status === 'fulfilled' && r.value.tracks.length > 0) {
        out.push(r.value.tracks[0]);
      }
    }
    return out;
  } catch {
    return [];
  }
}

function deduplicateAndSortNewest(lists: MusicTrack[][], limit = 5000): MusicTrack[] {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const merged: MusicTrack[] = [];

  for (const list of lists) {
    for (const track of list) {
      if (seenIds.has(track.id)) continue;
      const key = normalizedTrackKey(track.title, track.artist);
      if (!key || seenKeys.has(key)) continue;
      seenIds.add(track.id);
      seenKeys.add(key);
      merged.push(track);
    }
  }

  merged.sort((a, b) => {
    const ta = computeReleaseTimestamp(a.releaseDate, a.year);
    const tb = computeReleaseTimestamp(b.releaseDate, b.year);
    if (tb !== ta) return tb - ta;
    return b.durationSec - a.durationSec;
  });

  return merged.slice(0, limit);
}

export function isValidCategoryBox(cat: string): cat is MusicLanguage {
  return MUSIC_CATEGORY_BOXES.some((b) => b.id === cat);
}

export async function getCatalogForCategory(
  category: MusicLanguage,
  page = 1
): Promise<{ tracks: MusicTrack[]; totalAvailable: number; hasMore: boolean }> {
  const validCat = isValidCategoryBox(category) ? category : 'Heart';
  const safePage = Math.max(1, page);
  const cacheKey = `cat:${validCat}:p${safePage}`;
  const cached = getCached<{ tracks: MusicTrack[]; totalAvailable: number; hasMore: boolean }>(
    cacheKey
  );
  if (cached) return cached;

  const allTerms = CATEGORY_QUERIES[validCat] || CATEGORY_QUERIES.Heart;
  const strictLangs = STRICT_BOX_LANGUAGES[validCat] || null;

  // Rotate through 4 query terms per page so every scroll page delivers fresh songs across thousands of tracks!
  const batchSize = 4;
  const startIdx = ((safePage - 1) * batchSize) % allTerms.length;
  const activeTerms: string[] = [];
  for (let i = 0; i < Math.min(batchSize, allTerms.length); i++) {
    activeTerms.push(allTerms[(startIdx + i) % allTerms.length]);
  }
  const cycleNum = Math.floor(((safePage - 1) * batchSize) / allTerms.length);
  const saavnStartPage = cycleNum * 2 + 1;
  const pageBatch = [saavnStartPage, saavnStartPage + 1];

  // Only include Archive.org for long-form Qawwali / Naat / Bhajan / Sufi, and Audius ONLY for English (zero cross-language mixing!)
  const allowAudius = validCat === 'English' && safePage === 1;
  const allowArchive =
    validCat === 'Qawwali' ||
    validCat === 'Naat Sharif' ||
    validCat === 'Bhajan' ||
    validCat === 'Sufi';

  const [saavnSettled, audiusSettled, archiveSettled] = await Promise.all([
    Promise.allSettled(
      activeTerms.map((t) => fetchJioSaavnFullTracks(t, validCat, pageBatch, 50, strictLangs))
    ),
    allowAudius ? fetchAudiusFullTracks(activeTerms[0], validCat, 100) : Promise.resolve([]),
    allowArchive
      ? fetchArchiveOrgAudio(activeTerms[0], validCat, safePage)
      : Promise.resolve({ tracks: [], total: 0 }),
  ]);

  const lists: MusicTrack[][] = [];
  let totalProviderCount = archiveSettled.total;

  for (const r of saavnSettled) {
    if (r.status === 'fulfilled') {
      if (r.value.tracks.length > 0) lists.push(r.value.tracks);
      totalProviderCount += r.value.total;
    }
  }
  if (audiusSettled.length > 0) lists.push(audiusSettled);
  if (archiveSettled.tracks.length > 0) lists.push(archiveSettled.tracks);

  const tracks = deduplicateAndSortNewest(lists, 2000);
  indexTracksIntoMaster(tracks);

  const totalAvailable = Math.max(
    tracks.length,
    totalProviderCount
  );
  categoryTotalEstimate.set(validCat, totalAvailable);

  const result = {
    tracks,
    totalAvailable,
    hasMore: tracks.length >= 15 && safePage < 2000,
  };

  if (tracks.length > 0) {
    setCached(cacheKey, result, 45 * 60_000);
  }
  return result;
}

export async function searchCatalogTracks(
  query: string,
  languageHint: MusicLanguage = 'Hindi',
  page = 1
): Promise<{
  tracks: MusicTrack[];
  hasMore: boolean;
  totalAvailable: number;
  indexedTotal: number;
}> {
  const clean = query.trim().slice(0, 120);
  if (!clean) {
    return {
      tracks: [],
      hasMore: false,
      totalAvailable: 0,
      indexedTotal: masterTracksById.size,
    };
  }

  const detectedLang = detectQueryLanguage(clean);
  const detectedEra = detectQueryEra(clean);
  const effectiveLang: MusicLanguage = detectedLang?.label || languageHint;
  const strictSearchLangs = detectedLang?.allowed || (detectedEra ? new Set(['hindi']) : null);

  const safePage = Math.max(1, page);
  const cacheKey = `q:${clean.toLowerCase()}:lang:${strictSearchLangs ? [...strictSearchLangs].join(',') : 'any'}:era:${detectedEra ? `${detectedEra.minYear}-${detectedEra.maxYear}` : 'all'}:p${safePage}`;
  const cached = getCached<{
    tracks: MusicTrack[];
    hasMore: boolean;
    totalAvailable: number;
    indexedTotal: number;
  }>(cacheKey);
  if (cached) return cached;

  // Fetch 5 JioSaavn pages per scroll step (250+ songs per batch, scaling seamlessly to 2,000–50,000+ results!)
  const saavnStartPage = (safePage - 1) * 5 + 1;
  const saavnPages = [
    saavnStartPage,
    saavnStartPage + 1,
    saavnStartPage + 2,
    saavnStartPage + 3,
    saavnStartPage + 4,
  ];

  // Expand query with secondary classic/regional pool when user scrolls deep or asks for purane gaane
  const isPurane = /\b(purane|purana|old|retro|evergreen|classic)\b/i.test(clean);
  const puranePool = [
    'kishore kumar',
    'mohammed rafi',
    'lata mangeshkar',
    'kumar sanu',
    'udit narayan',
    'alka yagnik',
    'mukesh old hindi',
    'asha bhosle hindi',
    'jagjit singh',
    'rd burman',
  ];
  const secondaryQuery = isPurane
    ? puranePool[(safePage - 1) % puranePool.length]
    : safePage >= 2
      ? `${clean} hits`
      : '';

  const isDevotionalOrLong = /\b(qawwali|naat|bhajan|chalisa|aarti|sufi|ghazal|kalam)\b/i.test(clean);
  const allowAudius =
    safePage === 1 && !detectedEra && (!strictSearchLangs || strictSearchLangs.has('english'));

  const [saavnResult, secondarySaavn, archiveResult, audiusTracks, discogTracks] = await Promise.all([
    fetchJioSaavnFullTracks(clean, effectiveLang, saavnPages, 50, strictSearchLangs),
    secondaryQuery
      ? fetchJioSaavnFullTracks(
          secondaryQuery,
          effectiveLang,
          [Math.max(1, Math.ceil(safePage / 2)), Math.max(1, Math.ceil(safePage / 2)) + 1],
          50,
          strictSearchLangs
        )
      : Promise.resolve({ tracks: [], total: 0 }),
    isDevotionalOrLong
      ? fetchArchiveOrgAudio(clean, effectiveLang, safePage)
      : Promise.resolve({ tracks: [], total: 0 }),
    allowAudius ? fetchAudiusFullTracks(clean, effectiveLang, 60) : Promise.resolve([]),
    safePage === 1 ? fetchJioSaavnDiscography(clean, effectiveLang) : Promise.resolve([]),
  ]);

  // First-pass dedup + strict language filter + optional classic/old era filter
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const merged: MusicTrack[] = [];

  const matchesSearchLang = (track: MusicTrack): boolean => {
    if (!strictSearchLangs) return true;
    const tl = String(track.language || '').toLowerCase();
    if (strictSearchLangs.has(tl)) return true;
    if (
      (strictSearchLangs.has('hindi') || strictSearchLangs.has('urdu')) &&
      ['heart', 'hindi', 'sufi', 'qawwali', 'bhajan', 'naat sharif'].includes(tl)
    ) {
      return true;
    }
    return false;
  };

  const pushUnique = (list: MusicTrack[], enforceEra = true) => {
    for (const track of list) {
      if (!matchesSearchLang(track)) continue;
      if (enforceEra && detectedEra && track.year) {
        const yr = Number(track.year);
        if (Number.isFinite(yr) && yr >= 1940) {
          if (detectedEra.maxYear && yr > detectedEra.maxYear) continue;
          if (detectedEra.minYear && yr < detectedEra.minYear) continue;
        }
      }
      if (seenIds.has(track.id)) continue;
      const key = normalizedTrackKey(track.title, track.artist);
      if (!key || seenKeys.has(key)) continue;
      seenIds.add(track.id);
      seenKeys.add(key);
      merged.push(track);
    }
  };

  pushUnique(saavnResult.tracks, true);
  pushUnique(secondarySaavn.tracks, true);
  pushUnique(discogTracks, true);
  pushUnique(archiveResult.tracks, true);
  if (!strictSearchLangs || strictSearchLangs.has('english')) {
    pushUnique(audiusTracks, false);
  }

  // If era filter was very strict on a compilation query and yielded < 25 songs, allow remaining same-language hits
  if (detectedEra && merged.length < 25) {
    pushUnique(saavnResult.tracks, false);
    pushUnique(secondarySaavn.tracks, false);
  }

  // On page 1, expand with gap-fillers + MiniSearch/Fuse index (strictly language-filtered when language specified!)
  if (safePage === 1) {
    const [gapTracks, indexHits] = await Promise.all([
      fetchDiscographyGapFillers(clean, effectiveLang, seenKeys),
      Promise.resolve(searchMasterWithMiniAndFuse(clean, 200)),
    ]);
    pushUnique(gapTracks, Boolean(detectedEra));
    pushUnique(indexHits, Boolean(detectedEra));
  }

  indexTracksIntoMaster(merged);

  const totalAvailable = Math.max(
    merged.length,
    saavnResult.total + secondarySaavn.total + archiveResult.total + (allowAudius ? audiusTracks.length : 0)
  );

  const payload = {
    tracks: merged,
    hasMore:
      safePage < 200 &&
      (saavnResult.tracks.length >= 10 ||
        secondarySaavn.tracks.length >= 10 ||
        archiveResult.tracks.length >= 5 ||
        safePage * 200 < totalAvailable),
    totalAvailable,
    indexedTotal: masterTracksById.size,
  };

  if (merged.length > 0) {
    setCached(cacheKey, payload, 15 * 60_000);
  }
  return payload;
}

export function getBoxesWithCounts(): MusicBoxSummary[] {
  return MUSIC_CATEGORY_BOXES.map((box) => {
    const cached = getCached<{ tracks: MusicTrack[]; totalAvailable: number }>(`cat:${box.id}:p1`);
    const tracks = cached?.tracks || [];
    const artworks = tracks
      .map((t) => t.artworkUrl)
      .filter((u): u is string => Boolean(u))
      .slice(0, 4);
    return {
      ...box,
      trackCount: tracks.length > 0 ? tracks.length : undefined,
      totalAvailable: cached?.totalAvailable ?? categoryTotalEstimate.get(box.id),
      previewArtworks: artworks,
      latestTrackTitle: tracks[0] ? `${tracks[0].title} · ${tracks[0].artist}` : undefined,
    };
  });
}

export async function getBoxesWithCountsAsync(): Promise<MusicBoxSummary[]> {
  const uncached = MUSIC_CATEGORY_BOXES.filter((b) => !getCached(`cat:${b.id}:p1`));
  if (uncached.length > 0) {
    await Promise.race([
      Promise.allSettled(uncached.slice(0, 6).map((b) => getCatalogForCategory(b.id, 1))),
      new Promise((resolve) => setTimeout(resolve, 2200)),
    ]);
  }
  return getBoxesWithCounts();
}

export function warmDefaultMusicBoxes(): void {
  void Promise.allSettled(MUSIC_CATEGORY_BOXES.map((b) => getCatalogForCategory(b.id, 1)));
}
