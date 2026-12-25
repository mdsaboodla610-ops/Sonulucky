import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type {
  CallRecord,
  ChatMessage,
  ChatThread,
  ContactCardPayload,
  GroupMemberEntry,
  LocationPayload,
  MovieCategory,
  MovieItem,
  MusicLanguage,
  MusicTrack,
  PollPayload,
  RegisteredContact,
  SocialBankAccountSummary,
  SocialComment,
  SocialMonetizationSummary,
  SocialPayoutRecord,
  SocialPost,
  SocialPostType,
  SocialProfileCheckReport,
  SocialStory24h,
  SocialUserProfile,
  StatusMusicAttachment,
  StatusUpdate,
  User,
  UserSettings,
  VaultItem,
} from '../src/types.ts';
import {
  normalizeCompactPhone,
  validateAndNormalizePhone,
} from './services/phoneValidation.ts';
import {
  buildGatewayPostDefaults,
  getGatewayStories24h,
  searchSocialGatewayMedia,
} from './services/socialGateway.ts';

export { normalizeCompactPhone } from './services/phoneValidation.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const MEDIA_DIR = path.resolve(DATA_DIR, 'media');
const LEGACY_DB_PATH = path.resolve(DATA_DIR, 'sonulucky-db.json');
const DB_PATH = path.resolve(DATA_DIR, 'connect-db.json');
const SECRET_PATH = path.resolve(DATA_DIR, 'session-secret.key');

const STATUS_TTL_MS = 48 * 60 * 60 * 1000; // 2 days (48 hours)
export const MAX_GROUP_MEMBERS = 100_000;
const THREAD_PREVIEW_MEMBERS_LIMIT = 25;

function loadOrCreateSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(SECRET_PATH)) {
      const existing = fs.readFileSync(SECRET_PATH, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_PATH, generated, 'utf8');
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = loadOrCreateSessionSecret();

interface StoredUser extends User {
  vaultPinHash?: string;
  vaultPinSalt?: string;
  settings?: UserSettings;
}

interface MediaRecord {
  id: string;
  ownerUserId: string;
  filename: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

const SOCIAL_STORY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours strictly for SonuLucky Creators Status

interface StoredSocialBankAccount {
  accountHolderName: string;
  bankName: string;
  ifscCode: string;
  maskedAccountNumber: string;
  lastFour: string;
  accountHash: string;
  upiOrBranch?: string;
  linkedAt: string;
  updatedAt: string;
}

interface GatewayEngagementState {
  likes: string[];
  savedBy: string[];
  hiddenBy: string[];
  reportedBy: string[];
  comments: SocialComment[];
  views: number;
  shares: number;
}

interface DatabaseSchema {
  users: Record<string, StoredUser>;
  phoneToUserId: Record<string, string>;
  emailToUserId: Record<string, string>;
  accountIdToUserId: Record<string, string>;
  chats: Record<string, ChatThread>;
  groupMembers: Record<string, string[]>;
  updates: StatusUpdate[];
  music: MusicTrack[];
  vaultItems: VaultItem[];
  movies: MovieItem[];
  calls: CallRecord[];
  media: Record<string, MediaRecord>;
  socialPosts: SocialPost[];
  socialStories24h: SocialStory24h[];
  socialFollows: Record<string, string[]>;
  socialBankAccounts: Record<string, StoredSocialBankAccount>;
  socialPayouts: Record<string, SocialPayoutRecord[]>;
  socialGatewayState: Record<string, GatewayEngagementState>;
  socialGatewayStoryState: Record<string, { views: number; likes: string[] }>;
}

export const DEFAULT_AVATAR = '/src/assets/images/connect_logo_full_1795642422501.jpg';
const LEGACY_AVATARS = new Set([
  '/src/assets/images/sonulucky_avatar_1795638000580.jpg',
  '/assets/aistudio/1788446463786_97fed284.png',
]);

export const DEFAULT_SETTINGS: UserSettings = {
  appLockEnabled: false,
  antiHackingShield: true,
  loginAlerts: true,
  readReceipts: true,
  showOnlineStatus: true,
  statusPrivacy: 'contacts',
  liveLocationGuard: true,
  themeAccent: 'emerald',
  fontSize: 'medium',
  enterToSend: true,
  chatWallpaper: 'midnight',
  autoDownloadPhotos: true,
  autoDownloadVideosOnWifi: true,
  highQualityCalls: true,
  messageSound: true,
  statusAlerts: true,
  callRingtone: true,
  aiAssistantName: 'Connect AI',
  aiVoiceName: 'Kore',
  aiLanguage: 'Hinglish',
  featureLockProtected: true,
  appLanguage: 'en',
  musicPrefs: {
    defaultAudioQuality: 'high',
    autoPlayNext: true,
    showLockGuard: true,
  },
  livePrefs: {
    hindiVoiceDefault: true,
    lowDataDefault: false,
    keepScreenAwake: true,
    defaultSport: 'All',
  },
  moviePrefs: {
    defaultQuality: '1080p',
    autoPlayNext: true,
    autoRotateLandscape: true,
    loopPlayback: false,
  },
  creatorsPrefs: {
    autoPlayReels: true,
    viralFeedFirst: true,
    storyPrivacy24h: 'everyone',
    monetizationEnabled: true,
  },
  chatPrefs: {
    readReceipts: true,
    enterToSend: true,
    fontSize: 'medium',
    chatWallpaper: 'midnight',
    messageSound: true,
    callRingtone: true,
    highQualityCalls: true,
  },
  statusPrefs: {
    statusPrivacy: 'contacts',
    statusAlerts: true,
    autoPlayAudioClip: true,
  },
};

const INITIAL_DB: DatabaseSchema = {
  users: {},
  phoneToUserId: {},
  emailToUserId: {},
  accountIdToUserId: {},
  chats: {},
  groupMembers: {},
  updates: [],
  music: [],
  vaultItems: [],
  movies: [],
  calls: [],
  media: {},
  socialPosts: [],
  socialStories24h: [],
  socialFollows: {},
  socialBankAccounts: {},
  socialPayouts: {},
  socialGatewayState: {},
  socialGatewayStoryState: {},
};

let db: DatabaseSchema = structuredClone(INITIAL_DB);
let writeQueue: Promise<void> = Promise.resolve();

function buildLanguageStarterTracks(ownerUserId: string, now: string): MusicTrack[] {
  const presets: Array<{
    title: string;
    artist: string;
    language: MusicLanguage;
    durationSec: number;
    preset: 'bollywood' | 'lofi' | 'midnight' | 'ambient';
  }> = [
    {
      title: 'Kesariya Raat Groove',
      artist: 'Connect Studio Hindi',
      language: 'Hindi',
      durationSec: 196,
      preset: 'bollywood',
    },
    {
      title: 'Sawan Ki Baarish Lo-Fi',
      artist: 'Arijit Vibe Synth',
      language: 'Hindi',
      durationSec: 212,
      preset: 'lofi',
    },
    {
      title: 'Ganga Kinare Bhojpuri Beat',
      artist: 'Desi Folk Studio',
      language: 'Bhojpuri',
      durationSec: 184,
      preset: 'bollywood',
    },
    {
      title: 'Chhath Ghat Melodies',
      artist: 'Purvanchal Sound',
      language: 'Bhojpuri',
      durationSec: 205,
      preset: 'ambient',
    },
    {
      title: 'Patiala Bassline Midnight',
      artist: 'Punjab Beats Lab',
      language: 'Punjabi',
      durationSec: 178,
      preset: 'midnight',
    },
    {
      title: 'Desi Swag Haryanvi Flow',
      artist: 'Rohtak Rhythm',
      language: 'Haryanvi',
      durationSec: 172,
      preset: 'midnight',
    },
    {
      title: 'Emerald Sky Horizon',
      artist: 'Global Synth Collective',
      language: 'English',
      durationSec: 204,
      preset: 'ambient',
    },
    {
      title: 'Morning Aarti Peace',
      artist: 'Bhakti Acoustic',
      language: 'Devotional',
      durationSec: 240,
      preset: 'ambient',
    },
    {
      title: 'Monsoon Midnight Piano',
      artist: 'Connect Instrumental',
      language: 'Instrumental',
      durationSec: 218,
      preset: 'lofi',
    },
  ];

  return presets.map((track) => ({
    id: `trk_${crypto.randomBytes(6).toString('hex')}`,
    ownerUserId,
    title: track.title,
    artist: track.artist,
    language: track.language,
    durationSec: track.durationSec,
    sourceType: 'synth',
    synthPreset: track.preset,
    createdAt: now,
  }));
}

interface CatalogMovieBlueprint {
  title: string;
  subtitle: string;
  category: Exclude<MovieCategory, 'My Videos'>;
  year: string;
  language: string;
  rating: string;
  cast: string;
  infoMarkdown: string;
}

const CURATED_UNIQUE_MOVIES: CatalogMovieBlueprint[] = [
  {
    title: 'Stree 2: Sarkate Ka Aatank',
    subtitle: 'Horror Comedy · 2h 27m',
    category: 'Bollywood',
    year: '2024',
    language: 'Hindi',
    rating: '7.6/10 IMDb',
    cast: 'Rajkummar Rao, Shraddha Kapoor, Pankaj Tripathi',
    infoMarkdown:
      'Chanderi faces a terrifying headless entity abducting townsfolk. Vicky and his friends unite once more to uncover the truth. Streaming officially on Amazon Prime Video.',
  },
  {
    title: '12th Fail',
    subtitle: 'Biographical Drama · 2h 27m',
    category: 'Bollywood',
    year: '2023',
    language: 'Hindi',
    rating: '8.8/10 IMDb',
    cast: 'Vikrant Massey, Medha Shankr',
    infoMarkdown:
      'Inspired by IPS officer Manoj Kumar Sharma, a gritty journey from a small Chambal town to cracking India’s toughest UPSC exam. Streaming on Disney+ Hotstar.',
  },
  {
    title: 'Pushpa 2: The Rule',
    subtitle: 'Action Drama · 3h 20m',
    category: 'South Cinema',
    year: '2024',
    language: 'Telugu / Hindi',
    rating: '7.4/10 IMDb',
    cast: 'Allu Arjun, Rashmika Mandanna, Fahadh Faasil',
    infoMarkdown:
      'Pushpa Raj expands his red sandalwood empire across borders while clashing head-on with Inspector Bhanwar Singh Shekhawat.',
  },
  {
    title: 'Kalki 2898 AD',
    subtitle: 'Sci-Fi Mythological Epic · 3h 01m',
    category: 'South Cinema',
    year: '2024',
    language: 'Telugu / Hindi',
    rating: '7.2/10 IMDb',
    cast: 'Prabhas, Amitabh Bachchan, Deepika Padukone, Kamal Haasan',
    infoMarkdown:
      'Set in dystopian Kashi of 2898 AD, a bounty hunter crosses paths with Ashwatthama protecting the mother of the prophesied Kalki.',
  },
  {
    title: 'Dune: Part Two',
    subtitle: 'Sci-Fi Adventure · 2h 46m',
    category: 'Hollywood',
    year: '2024',
    language: 'English / Hindi Dub',
    rating: '8.5/10 IMDb',
    cast: 'Timothée Chalamet, Zendaya, Rebecca Ferguson',
    infoMarkdown:
      'Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family.',
  },
  {
    title: 'Deadpool & Wolverine',
    subtitle: 'Action Comedy · 2h 08m',
    category: 'Hollywood',
    year: '2024',
    language: 'English / Hindi Dub',
    rating: '7.7/10 IMDb',
    cast: 'Ryan Reynolds, Hugh Jackman',
    infoMarkdown:
      'Wade Wilson teams up with a reluctant Wolverine across the multiverse to save his home timeline.',
  },
  {
    title: 'Panchayat',
    subtitle: 'Village Comedy Drama · 3 Seasons',
    category: 'Web Series',
    year: '2024',
    language: 'Hindi',
    rating: '9.0/10 IMDb',
    cast: 'Jitendra Kumar, Raghubir Yadav, Neena Gupta',
    infoMarkdown:
      'An engineering graduate takes a low-paying Panchayat secretary job in Phulera, Uttar Pradesh, discovering warmth and village politics.',
  },
  {
    title: 'Mirzapur',
    subtitle: 'Crime Thriller · 3 Seasons',
    category: 'Web Series',
    year: '2024',
    language: 'Hindi',
    rating: '8.5/10 IMDb',
    cast: 'Pankaj Tripathi, Ali Fazal, Shweta Tripathi',
    infoMarkdown:
      'A shocking wedding incident ignites a ruthless power struggle over the throne of Purvanchal.',
  },
  {
    title: 'Laapataa Ladies',
    subtitle: 'Satirical Family Comedy · 2h 04m',
    category: 'Comedy & Family',
    year: '2024',
    language: 'Hindi',
    rating: '8.4/10 IMDb',
    cast: 'Nitanshi Goel, Pratibha Ranta, Sparsh Shrivastava, Ravi Kishan',
    infoMarkdown:
      'Two young brides in rural India get accidentally swapped on a train ride, leading to hilarious and heartwarming self-discovery.',
  },
  {
    title: '3 Idiots',
    subtitle: 'Classic Campus Comedy · 2h 50m',
    category: 'Comedy & Family',
    year: '2009',
    language: 'Hindi',
    rating: '8.4/10 IMDb',
    cast: 'Aamir Khan, R. Madhavan, Sharman Joshi, Kareena Kapoor',
    infoMarkdown:
      'Two friends embark on a road trip searching for their long-lost college buddy Rancho who taught them to chase excellence.',
  },
];

function buildStarterMoviesForUser(ownerUserId: string, now: string): MovieItem[] {
  return CURATED_UNIQUE_MOVIES.map((m) => ({
    id: `mov_${crypto.randomBytes(6).toString('hex')}`,
    ownerUserId,
    title: m.title,
    subtitle: m.subtitle,
    category: m.category,
    year: m.year,
    language: m.language,
    rating: m.rating,
    cast: m.cast,
    sourceType: 'catalog',
    infoMarkdown: m.infoMarkdown,
    createdAt: now,
  }));
}

const DUMMY_BLOCKED_PHONES = new Set([
  '+91 9876543210',
  '+91 9111111111',
  '+91 9222222222',
  '+91 9661003684',
]);

const DUMMY_DISPLAY_NAMES = new Set(['Sonu Test', 'User 1111', 'User 2222', 'Sonu Lucky']);

export function ensureDataDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(MEDIA_DIR, { recursive: true });

  if (fs.existsSync(LEGACY_DB_PATH)) {
    try {
      fs.unlinkSync(LEGACY_DB_PATH);
    } catch {
      // ignore legacy cleanup failure
    }
  }

  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      db = {
        users: parsed.users ?? {},
        phoneToUserId: parsed.phoneToUserId ?? {},
        emailToUserId: parsed.emailToUserId ?? {},
        accountIdToUserId: parsed.accountIdToUserId ?? {},
        chats: parsed.chats ?? {},
        groupMembers: parsed.groupMembers ?? {},
        updates: parsed.updates ?? [],
        music: parsed.music ?? [],
        vaultItems: parsed.vaultItems ?? [],
        movies: parsed.movies ?? [],
        calls: parsed.calls ?? [],
        media: parsed.media ?? {},
        socialPosts: Array.isArray(parsed.socialPosts) ? parsed.socialPosts : [],
        socialStories24h: Array.isArray(parsed.socialStories24h) ? parsed.socialStories24h : [],
        socialFollows: parsed.socialFollows ?? {},
        socialBankAccounts: parsed.socialBankAccounts ?? {},
        socialPayouts: parsed.socialPayouts ?? {},
        socialGatewayState: parsed.socialGatewayState ?? {},
        socialGatewayStoryState: parsed.socialGatewayStoryState ?? {},
      };

      const purgedUserIds = new Set<string>();
      const cleanUsers: Record<string, StoredUser> = {};
      const cleanPhoneToUserId: Record<string, string> = {};
      const cleanEmailToUserId: Record<string, string> = {};
      const cleanAccountIdToUserId: Record<string, string> = {};

      for (const u of Object.values(db.users)) {
        const cleanEmail = typeof u.email === 'string' ? u.email.trim().toLowerCase() : '';
        const hasValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
        const validPhone = u.phone && !u.phone.includes('@') ? validateAndNormalizePhone(u.phone) : null;

        if (
          (!validPhone && !hasValidEmail) ||
          (validPhone && DUMMY_BLOCKED_PHONES.has(validPhone.fullPhone)) ||
          DUMMY_BLOCKED_PHONES.has(u.phone) ||
          DUMMY_DISPLAY_NAMES.has(u.displayName)
        ) {
          purgedUserIds.add(u.id);
          continue;
        }
        if (!u.avatarUrl || LEGACY_AVATARS.has(u.avatarUrl)) {
          u.avatarUrl = DEFAULT_AVATAR;
        }
        if (!u.settings) {
          u.settings = structuredClone(DEFAULT_SETTINGS);
        } else {
          const legacyName = (u.settings as any).aiAssistantName;
          if (legacyName === 'Sonu AI' || legacyName === 'Lucky AI') {
            u.settings.aiAssistantName = 'Connect AI';
          }
        }
        u.accountId =
          u.accountId || `SL-${u.id.replace(/[^a-zA-Z0-9]/g, '').slice(-8).toUpperCase()}`;

        if (validPhone) {
          u.phone = validPhone.fullPhone;
          u.dialCode = validPhone.dial;
          u.localNumber = validPhone.local;
          cleanPhoneToUserId[validPhone.fullPhone] = u.id;
        } else {
          u.phone = cleanEmail;
          u.dialCode = '';
          u.localNumber = '';
        }

        if (hasValidEmail) {
          u.email = cleanEmail;
          cleanEmailToUserId[cleanEmail] = u.id;
          cleanPhoneToUserId[cleanEmail] = u.id;
        }

        cleanAccountIdToUserId[u.accountId.toUpperCase()] = u.id;
        cleanUsers[u.id] = u;
      }

      db.users = cleanUsers;
      db.phoneToUserId = cleanPhoneToUserId;
      db.emailToUserId = cleanEmailToUserId;
      db.accountIdToUserId = cleanAccountIdToUserId;

      for (const [chatId, c] of Object.entries(db.chats)) {
        if (
          purgedUserIds.has(c.ownerUserId) ||
          DUMMY_BLOCKED_PHONES.has(c.peerPhone) ||
          DUMMY_DISPLAY_NAMES.has(c.title)
        ) {
          delete db.chats[chatId];
          delete db.groupMembers[chatId];
          continue;
        }
        if (!c.avatarUrl || LEGACY_AVATARS.has(c.avatarUrl)) {
          c.avatarUrl = DEFAULT_AVATAR;
        }
        if (c.isGroup) {
          const members = (db.groupMembers[chatId] ?? c.memberPhones ?? []).filter(
            (p) =>
              !DUMMY_BLOCKED_PHONES.has(p) &&
              (Boolean(validateAndNormalizePhone(p)) || Boolean(cleanEmailToUserId[p.toLowerCase()]))
          );
          db.groupMembers[chatId] = Array.from(new Set(members));
          c.memberCount = db.groupMembers[chatId].length;
          c.memberPhones = db.groupMembers[chatId].slice(0, THREAD_PREVIEW_MEMBERS_LIMIT);
        }
      }

      const cutoff = Date.now() - STATUS_TTL_MS;
      db.updates = db.updates
        .map((upd) => {
          const createdMs = new Date(upd.createdAt).getTime();
          return {
            ...upd,
            authorAvatar:
              !upd.authorAvatar || LEGACY_AVATARS.has(upd.authorAvatar)
                ? DEFAULT_AVATAR
                : upd.authorAvatar,
            mediaType: upd.mediaType || (upd.mediaUrl ? 'image' : 'text'),
            expiresAt: upd.expiresAt || new Date(createdMs + STATUS_TTL_MS).toISOString(),
          } as StatusUpdate;
        })
        .filter(
          (upd) =>
            new Date(upd.createdAt).getTime() >= cutoff &&
            !purgedUserIds.has(upd.authorUserId) &&
            !DUMMY_BLOCKED_PHONES.has(upd.authorPhone) &&
            !DUMMY_DISPLAY_NAMES.has(upd.authorName)
        );

      const storyCutoff = Date.now() - SOCIAL_STORY_TTL_MS;
      db.socialStories24h = db.socialStories24h.filter(
        (s) =>
          new Date(s.createdAt).getTime() >= storyCutoff && !purgedUserIds.has(s.authorUserId)
      );
      db.socialPosts = db.socialPosts.filter((p) => !purgedUserIds.has(p.authorUserId));

      db.music = db.music.filter((t) => !purgedUserIds.has(t.ownerUserId));
      db.movies = db.movies.filter((m) => !purgedUserIds.has(m.ownerUserId));
      db.vaultItems = db.vaultItems.filter((v) => !purgedUserIds.has(v.ownerUserId));
      db.calls = db.calls.filter(
        (c) => !purgedUserIds.has(c.ownerUserId) && !DUMMY_BLOCKED_PHONES.has(c.peerPhone)
      );

      if (purgedUserIds.size > 0) {
        fs.writeFileSync(DB_PATH, JSON.stringify(db), 'utf8');
      }
    } catch {
      db = structuredClone(INITIAL_DB);
    }
  } else {
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
  }
}

export function persistDb(): Promise<void> {
  const snapshot = JSON.stringify(db);
  writeQueue = writeQueue.then(async () => {
    const tmpPath = `${DB_PATH}.tmp.${crypto.randomBytes(6).toString('hex')}`;
    await fsp.writeFile(tmpPath, snapshot, 'utf8');
    await fsp.rename(tmpPath, DB_PATH);
  });
  return writeQueue;
}

export function normalizePhone(
  dialCode: string,
  localNumber: string
): {
  fullPhone: string;
  dial: string;
  local: string;
} | null {
  return validateAndNormalizePhone(dialCode, localNumber);
}

export function signToken(payload: Record<string, unknown>, ttlSeconds = 60 * 60 * 24 * 365): string {
  const body = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(body)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken<T extends Record<string, unknown>>(token: string): T | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T & { exp?: number };
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function computeAccountId(userId: string): string {
  return `SL-${userId.replace(/[^a-zA-Z0-9]/g, '').slice(-8).toUpperCase()}`;
}

export function sanitizeUser(user: StoredUser): User {
  return {
    id: user.id,
    accountId: user.accountId || computeAccountId(user.id),
    email: user.email,
    authProvider: user.authProvider,
    phone: user.phone,
    dialCode: user.dialCode,
    localNumber: user.localNumber,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt,
    hasVaultPin: Boolean(user.vaultPinHash),
  };
}

export function getUserById(userId: string): User | null {
  const user = db.users[userId];
  return user ? sanitizeUser(user) : null;
}

export function getUserByPhone(fullPhone: string): StoredUser | null {
  const direct = db.phoneToUserId[fullPhone] || db.emailToUserId[fullPhone.trim().toLowerCase()];
  return direct ? db.users[direct] ?? null : null;
}

export function getUserByEmail(email: string): StoredUser | null {
  const clean = email.trim().toLowerCase();
  const uid = db.emailToUserId[clean];
  return uid ? db.users[uid] ?? null : null;
}

export function getUserByHandle(handle: string): StoredUser | null {
  const raw = handle.trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const byEmail = db.emailToUserId[lower];
  if (byEmail && db.users[byEmail]) return db.users[byEmail];
  const byAcc = db.accountIdToUserId[raw.toUpperCase()];
  if (byAcc && db.users[byAcc]) return db.users[byAcc];
  const byPhoneDirect = db.phoneToUserId[raw];
  if (byPhoneDirect && db.users[byPhoneDirect]) return db.users[byPhoneDirect];
  const validPhone = validateAndNormalizePhone(raw);
  if (validPhone) {
    const uid = db.phoneToUserId[validPhone.fullPhone];
    if (uid && db.users[uid]) return db.users[uid];
  }
  return null;
}

export function getOrCreateUserByEmail(params: {
  email: string;
  displayName?: string;
  avatarUrl?: string;
  authProvider?: 'gmail' | 'google';
}): { user: User; isNewUser: boolean } {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = typeof params.displayName === 'string' ? params.displayName.trim().slice(0, 80) : '';
  const cleanAvatar =
    typeof params.avatarUrl === 'string' && params.avatarUrl.trim()
      ? params.avatarUrl.trim().slice(0, 512)
      : '';

  const existingId = db.emailToUserId[cleanEmail] || db.phoneToUserId[cleanEmail];
  if (existingId && db.users[existingId]) {
    const u = db.users[existingId];
    u.email = cleanEmail;
    u.accountId = u.accountId || computeAccountId(u.id);
    if (!u.settings) u.settings = structuredClone(DEFAULT_SETTINGS);
    if (cleanName && (u.displayName.startsWith('User ') || u.displayName.startsWith('Connect User '))) {
      u.displayName = cleanName;
    }
    if (cleanAvatar && (!u.avatarUrl || u.avatarUrl === DEFAULT_AVATAR)) {
      u.avatarUrl = cleanAvatar;
    }
    if (params.authProvider) {
      u.authProvider = params.authProvider;
    }
    db.emailToUserId[cleanEmail] = u.id;
    db.accountIdToUserId[u.accountId.toUpperCase()] = u.id;
    if (db.movies.filter((m) => m.ownerUserId === u.id).length === 0) {
      db.movies.push(...buildStarterMoviesForUser(u.id, new Date().toISOString()));
    }
    if (db.music.filter((m) => m.ownerUserId === u.id).length === 0) {
      db.music.push(...buildLanguageStarterTracks(u.id, new Date().toISOString()));
    }
    void persistDb();
    return { user: sanitizeUser(u), isNewUser: false };
  }

  const now = new Date().toISOString();
  const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
  const accountId = computeAccountId(id);
  const fallbackName = cleanEmail.split('@')[0]?.replace(/[._-]+/g, ' ').trim() || 'Connect User';

  const stored: StoredUser = {
    id,
    accountId,
    email: cleanEmail,
    authProvider: params.authProvider || 'gmail',
    phone: cleanEmail,
    dialCode: '',
    localNumber: '',
    displayName: cleanName || fallbackName.slice(0, 80),
    avatarUrl: cleanAvatar || DEFAULT_AVATAR,
    createdAt: now,
    hasVaultPin: false,
    settings: structuredClone(DEFAULT_SETTINGS),
  };

  db.users[id] = stored;
  db.emailToUserId[cleanEmail] = id;
  db.phoneToUserId[cleanEmail] = id;
  db.accountIdToUserId[accountId.toUpperCase()] = id;

  db.music.push(...buildLanguageStarterTracks(id, now));
  db.movies.push(...buildStarterMoviesForUser(id, now));

  void persistDb();
  return { user: sanitizeUser(stored), isNewUser: true };
}

export function getOrCreateUserByPhone(params: {
  dialCode?: string;
  localNumber: string;
  displayName?: string;
}): { user?: User; isNewUser?: boolean; error?: string } {
  const normalized = validateAndNormalizePhone(params.dialCode || '+91', params.localNumber);
  if (!normalized) {
    return {
      error:
        'Please enter a valid mobile number (10 digits for India starting with 6-9, or valid international number).',
    };
  }

  const cleanName = typeof params.displayName === 'string' ? params.displayName.trim().slice(0, 80) : '';
  const existingId = db.phoneToUserId[normalized.fullPhone];
  if (existingId && db.users[existingId]) {
    const u = db.users[existingId];
    u.phone = normalized.fullPhone;
    u.dialCode = normalized.dial;
    u.localNumber = normalized.local;
    u.accountId = u.accountId || computeAccountId(u.id);
    u.authProvider = 'phone';
    if (!u.settings) u.settings = structuredClone(DEFAULT_SETTINGS);
    if (cleanName && (u.displayName.startsWith('User ') || u.displayName.startsWith('Connect User '))) {
      u.displayName = cleanName;
    }
    db.phoneToUserId[normalized.fullPhone] = u.id;
    db.accountIdToUserId[u.accountId.toUpperCase()] = u.id;
    if (db.movies.filter((m) => m.ownerUserId === u.id).length === 0) {
      db.movies.push(...buildStarterMoviesForUser(u.id, new Date().toISOString()));
    }
    if (db.music.filter((m) => m.ownerUserId === u.id).length === 0) {
      db.music.push(...buildLanguageStarterTracks(u.id, new Date().toISOString()));
    }
    void persistDb();
    return { user: sanitizeUser(u), isNewUser: false };
  }

  const now = new Date().toISOString();
  const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
  const accountId = computeAccountId(id);
  const fallbackName = `User ${normalized.local.slice(-4)}`;

  const stored: StoredUser = {
    id,
    accountId,
    authProvider: 'phone',
    phone: normalized.fullPhone,
    dialCode: normalized.dial,
    localNumber: normalized.local,
    displayName: cleanName || fallbackName,
    avatarUrl: DEFAULT_AVATAR,
    createdAt: now,
    hasVaultPin: false,
    settings: structuredClone(DEFAULT_SETTINGS),
  };

  db.users[id] = stored;
  db.phoneToUserId[normalized.fullPhone] = id;
  db.accountIdToUserId[accountId.toUpperCase()] = id;

  db.music.push(...buildLanguageStarterTracks(id, now));
  db.movies.push(...buildStarterMoviesForUser(id, now));

  void persistDb();
  return { user: sanitizeUser(stored), isNewUser: true };
}

export function updateUserProfile(
  userId: string,
  updates: { displayName?: string; avatarUrl?: string }
): User | null {
  const user = db.users[userId];
  if (!user) return null;
  if (typeof updates.displayName === 'string' && updates.displayName.trim()) {
    user.displayName = updates.displayName.trim().slice(0, 80);
  }
  if (typeof updates.avatarUrl === 'string') {
    const trimmed = updates.avatarUrl.trim();
    user.avatarUrl = trimmed ? trimmed.slice(0, 512) : DEFAULT_AVATAR;
  }

  for (const chat of Object.values(db.chats)) {
    if (!chat.isGroup && chat.peerPhone === user.phone) {
      chat.avatarUrl = user.avatarUrl;
      if (chat.ownerUserId !== user.id) {
        chat.title = user.displayName;
      }
    }
  }
  for (const upd of db.updates) {
    if (upd.authorUserId === user.id) {
      upd.authorAvatar = user.avatarUrl;
      upd.authorName = user.displayName;
    }
  }
  for (const post of db.socialPosts) {
    if (post.authorUserId === user.id) {
      post.authorName = user.displayName;
      post.authorAvatar = user.avatarUrl;
    }
    for (const c of post.comments) {
      if (c.authorUserId === user.id) {
        c.authorName = user.displayName;
        c.authorAvatar = user.avatarUrl;
      }
    }
  }
  for (const story of db.socialStories24h) {
    if (story.authorUserId === user.id) {
      story.authorName = user.displayName;
      story.authorAvatar = user.avatarUrl;
    }
  }

  void persistDb();
  return sanitizeUser(user);
}

// Registered Real Contacts Lookup & Directory
export function lookupRegisteredContacts(
  rawPhones: string[]
): Array<RegisteredContact & { valid: boolean }> {
  const seen = new Set<string>();
  const results: Array<RegisteredContact & { valid: boolean }> = [];
  for (const raw of rawPhones) {
    const byHandle = getUserByHandle(raw);
    if (byHandle && !seen.has(byHandle.phone)) {
      seen.add(byHandle.phone);
      results.push({
        phone: byHandle.phone,
        displayName: byHandle.displayName,
        avatarUrl: byHandle.avatarUrl || DEFAULT_AVATAR,
        isRegistered: true,
        valid: true,
      });
      continue;
    }
    const normalized = validateAndNormalizePhone(raw);
    if (!normalized) continue;
    if (seen.has(normalized.fullPhone)) continue;
    seen.add(normalized.fullPhone);
    const peer = getUserByPhone(normalized.fullPhone);
    results.push({
      phone: normalized.fullPhone,
      displayName: peer?.displayName || normalized.fullPhone,
      avatarUrl: peer?.avatarUrl || DEFAULT_AVATAR,
      isRegistered: Boolean(peer),
      valid: true,
    });
  }
  return results;
}

export function listRegisteredContacts(excludeUserId?: string, query?: string): RegisteredContact[] {
  const q = (query || '').trim().toLowerCase();
  const list: RegisteredContact[] = [];
  for (const u of Object.values(db.users)) {
    if (excludeUserId && u.id === excludeUserId) continue;
    if (DUMMY_BLOCKED_PHONES.has(u.phone)) continue;
    if (
      q &&
      !u.displayName.toLowerCase().includes(q) &&
      !u.phone.toLowerCase().includes(q) &&
      !(u.email || '').toLowerCase().includes(q) &&
      !(u.accountId || '').toLowerCase().includes(q) &&
      !u.localNumber.includes(q)
    ) {
      continue;
    }
    list.push({
      phone: u.phone,
      displayName: u.displayName,
      avatarUrl: u.avatarUrl || DEFAULT_AVATAR,
      isRegistered: true,
    });
  }
  return list.slice(0, 100);
}

// Settings (Deep-merge isolated per-section preferences cleanly)
export function getUserSettings(userId: string): UserSettings {
  const user = db.users[userId];
  if (!user) return structuredClone(DEFAULT_SETTINGS);
  if (!user.settings) {
    user.settings = structuredClone(DEFAULT_SETTINGS);
    void persistDb();
  }
  return {
    ...DEFAULT_SETTINGS,
    ...user.settings,
    musicPrefs: { ...DEFAULT_SETTINGS.musicPrefs!, ...user.settings.musicPrefs },
    livePrefs: { ...DEFAULT_SETTINGS.livePrefs!, ...user.settings.livePrefs },
    moviePrefs: { ...DEFAULT_SETTINGS.moviePrefs!, ...user.settings.moviePrefs },
    creatorsPrefs: {
      ...DEFAULT_SETTINGS.creatorsPrefs!,
      ...((user.settings as any).facebookPrefs || {}),
      ...user.settings.creatorsPrefs,
    },
    chatPrefs: { ...DEFAULT_SETTINGS.chatPrefs!, ...user.settings.chatPrefs },
    statusPrefs: { ...DEFAULT_SETTINGS.statusPrefs!, ...user.settings.statusPrefs },
  };
}

export function updateUserSettings(
  userId: string,
  patch: Partial<UserSettings>
): UserSettings | null {
  const user = db.users[userId];
  if (!user) return null;
  const current = getUserSettings(userId);
  user.settings = {
    ...current,
    ...patch,
    musicPrefs: patch.musicPrefs ? { ...current.musicPrefs!, ...patch.musicPrefs } : current.musicPrefs,
    livePrefs: patch.livePrefs ? { ...current.livePrefs!, ...patch.livePrefs } : current.livePrefs,
    moviePrefs: patch.moviePrefs ? { ...current.moviePrefs!, ...patch.moviePrefs } : current.moviePrefs,
    creatorsPrefs: patch.creatorsPrefs
      ? { ...current.creatorsPrefs!, ...patch.creatorsPrefs }
      : current.creatorsPrefs,
    chatPrefs: patch.chatPrefs ? { ...current.chatPrefs!, ...patch.chatPrefs } : current.chatPrefs,
    statusPrefs: patch.statusPrefs
      ? { ...current.statusPrefs!, ...patch.statusPrefs }
      : current.statusPrefs,
  };
  void persistDb();
  return user.settings;
}

export function listChatsForUser(userId: string): ChatThread[] {
  return Object.values(db.chats)
    .filter((c) => c.ownerUserId === userId)
    .map((c) => {
      if (c.isGroup && db.groupMembers[c.id]) {
        return {
          ...c,
          memberCount: db.groupMembers[c.id].length,
          memberPhones: db.groupMembers[c.id].slice(0, THREAD_PREVIEW_MEMBERS_LIMIT),
        };
      }
      return c;
    })
    .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());
}

export function createChatThread(
  ownerUserId: string,
  params: { title: string; peerPhone: string; isGroup: boolean; memberPhones?: string[] }
): { thread?: ChatThread; error?: string } {
  const owner = db.users[ownerUserId];
  if (!owner) return { error: 'Account not found.' };

  const now = new Date().toISOString();

  if (!params.isGroup) {
    let peerUser = getUserByHandle(params.peerPhone);
    let normalizedPeer = peerUser?.phone || '';
    if (!peerUser) {
      const validPeer = validateAndNormalizePhone(params.peerPhone);
      if (!validPeer) {
        return { error: 'Enter a registered Gmail ID, SL Account ID, or 10-digit mobile number.' };
      }
      normalizedPeer = validPeer.fullPhone;
      peerUser = getUserByPhone(normalizedPeer);
      if (!peerUser) {
        return {
          error: `${normalizedPeer} is not registered on sonuluckyapp yet. Ask them to sign in once first.`,
        };
      }
    }

    const existing = Object.values(db.chats).find(
      (c) => c.ownerUserId === ownerUserId && !c.isGroup && c.peerPhone === normalizedPeer
    );
    if (existing) {
      return { thread: existing };
    }

    const id = `chat_${crypto.randomBytes(8).toString('hex')}`;
    const thread: ChatThread = {
      id,
      ownerUserId,
      title: params.title.trim().slice(0, 100) || peerUser.displayName,
      peerPhone: normalizedPeer,
      memberPhones: Array.from(new Set([owner.phone, normalizedPeer])),
      avatarUrl: peerUser.avatarUrl || DEFAULT_AVATAR,
      isGroup: false,
      isFavourite: false,
      unreadCount: 0,
      lastMessageText: 'Tap to send a message',
      lastMessageAt: now,
      lastMessageStatus: 'sent',
      messages: [],
    };
    db.chats[id] = thread;
    void persistDb();
    return { thread };
  }

  // Group Chat Creation: Always includes the logged-in user's real registered phone + unique verified numbers
  const seen = new Set<string>([owner.phone]);
  const finalMembers: string[] = [owner.phone];
  const unregistered: string[] = [];

  for (const raw of params.memberPhones ?? []) {
    const byHandle = getUserByHandle(raw);
    if (byHandle) {
      if (!seen.has(byHandle.phone)) {
        seen.add(byHandle.phone);
        finalMembers.push(byHandle.phone);
      }
      continue;
    }
    const normalized = validateAndNormalizePhone(raw);
    if (!normalized) {
      return { error: `Invalid or fake handle rejected: ${raw}` };
    }
    if (seen.has(normalized.fullPhone)) continue;
    const registeredPeer = getUserByPhone(normalized.fullPhone);
    if (!registeredPeer) {
      unregistered.push(normalized.fullPhone);
      continue;
    }
    seen.add(normalized.fullPhone);
    finalMembers.push(normalized.fullPhone);
  }

  if (unregistered.length > 0 && finalMembers.length <= 1) {
    return {
      error: `Only registered sonuluckyapp users can be added. Not registered yet: ${unregistered.slice(0, 3).join(', ')}`,
    };
  }

  const id = `chat_${crypto.randomBytes(8).toString('hex')}`;
  db.groupMembers[id] = finalMembers;

  const thread: ChatThread = {
    id,
    ownerUserId,
    title: params.title.trim().slice(0, 100) || 'Connect Group',
    peerPhone: owner.phone,
    memberPhones: finalMembers.slice(0, THREAD_PREVIEW_MEMBERS_LIMIT),
    memberCount: finalMembers.length,
    avatarUrl: DEFAULT_AVATAR,
    isGroup: true,
    isFavourite: false,
    unreadCount: 0,
    lastMessageText: `Group created with ${finalMembers.length} verified member(s)`,
    lastMessageAt: now,
    lastMessageStatus: 'sent',
    messages: [],
  };
  db.chats[id] = thread;
  void persistDb();
  return { thread };
}

// Large-Scale Group Member Management (up to 100,000 members with fast paginated reads)
export function getGroupMembersPaginated(
  ownerUserId: string,
  chatId: string,
  page = 1,
  limit = 50,
  query = ''
): {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  members: GroupMemberEntry[];
} | null {
  const thread = db.chats[chatId];
  const owner = db.users[ownerUserId];
  if (!thread || !owner || thread.ownerUserId !== ownerUserId || !thread.isGroup) return null;

  const allPhones = db.groupMembers[chatId] ?? thread.memberPhones ?? [owner.phone];
  const q = query.trim().toLowerCase();

  let matchedPhones: string[] = allPhones;
  if (q) {
    matchedPhones = [];
    for (let i = 0; i < allPhones.length; i++) {
      const p = allPhones[i];
      if (p.toLowerCase().includes(q)) {
        matchedPhones.push(p);
        continue;
      }
      const user = getUserByPhone(p);
      if (user && user.displayName.toLowerCase().includes(q)) {
        matchedPhones.push(p);
      }
    }
  }

  const safeLimit = Math.min(200, Math.max(10, limit));
  const total = matchedPhones.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const safePage = Math.min(totalPages, Math.max(1, page));
  const offset = (safePage - 1) * safeLimit;
  const slice = matchedPhones.slice(offset, offset + safeLimit);

  const members: GroupMemberEntry[] = slice.map((phone) => {
    const u = getUserByPhone(phone);
    return {
      phone,
      displayName: u?.displayName || phone,
      avatarUrl: u?.avatarUrl || DEFAULT_AVATAR,
      isRegistered: Boolean(u),
      isCreator: phone === owner.phone,
    };
  });

  return { total, page: safePage, limit: safeLimit, totalPages, members };
}

export function bulkAddGroupMembers(
  ownerUserId: string,
  chatId: string,
  rawPhones: string[],
  options: { strictRegistered?: boolean } = {}
): {
  added: number;
  duplicatesSkipped: number;
  invalidSkipped: number;
  unregisteredSkipped: number;
  totalCount: number;
  capacityReached: boolean;
} | null {
  const thread = db.chats[chatId];
  const owner = db.users[ownerUserId];
  if (!thread || !owner || thread.ownerUserId !== ownerUserId || !thread.isGroup) return null;

  const strictRegistered = options.strictRegistered ?? true;
  const currentList = db.groupMembers[chatId] ?? [...thread.memberPhones];
  const memberSet = new Set<string>(currentList);

  if (!memberSet.has(owner.phone)) {
    memberSet.add(owner.phone);
    currentList.unshift(owner.phone);
  }

  let added = 0;
  let duplicatesSkipped = 0;
  let invalidSkipped = 0;
  let unregisteredSkipped = 0;
  let capacityReached = false;

  for (let i = 0; i < rawPhones.length; i++) {
    if (currentList.length >= MAX_GROUP_MEMBERS) {
      capacityReached = true;
      break;
    }
    const byHandle = getUserByHandle(rawPhones[i]);
    if (byHandle) {
      if (memberSet.has(byHandle.phone)) {
        duplicatesSkipped += 1;
        continue;
      }
      memberSet.add(byHandle.phone);
      currentList.push(byHandle.phone);
      added += 1;
      continue;
    }
    const normalized = validateAndNormalizePhone(rawPhones[i]);
    if (!normalized) {
      invalidSkipped += 1;
      continue;
    }
    if (memberSet.has(normalized.fullPhone)) {
      duplicatesSkipped += 1;
      continue;
    }
    if (strictRegistered && !getUserByPhone(normalized.fullPhone)) {
      unregisteredSkipped += 1;
      continue;
    }
    memberSet.add(normalized.fullPhone);
    currentList.push(normalized.fullPhone);
    added += 1;
  }

  db.groupMembers[chatId] = currentList;
  thread.memberPhones = currentList.slice(0, THREAD_PREVIEW_MEMBERS_LIMIT);
  thread.memberCount = currentList.length;
  void persistDb();

  return {
    added,
    duplicatesSkipped,
    invalidSkipped,
    unregisteredSkipped,
    totalCount: currentList.length,
    capacityReached,
  };
}

export function removeGroupMember(
  ownerUserId: string,
  chatId: string,
  phoneInput: string
): { totalCount: number } | null {
  const thread = db.chats[chatId];
  const owner = db.users[ownerUserId];
  if (!thread || !owner || thread.ownerUserId !== ownerUserId || !thread.isGroup) return null;

  const byHandle = getUserByHandle(phoneInput);
  const targetPhone = byHandle?.phone || normalizeCompactPhone(phoneInput);
  if (targetPhone === owner.phone) {
    return { totalCount: (db.groupMembers[chatId] ?? thread.memberPhones).length };
  }

  const currentList = db.groupMembers[chatId] ?? [...thread.memberPhones];
  const filtered = currentList.filter((p) => p !== targetPhone);
  db.groupMembers[chatId] = filtered;
  thread.memberPhones = filtered.slice(0, THREAD_PREVIEW_MEMBERS_LIMIT);
  thread.memberCount = filtered.length;
  void persistDb();
  return { totalCount: filtered.length };
}

export function getAllGroupMemberPhones(chatId: string): string[] {
  const thread = db.chats[chatId];
  if (!thread) return [];
  return db.groupMembers[chatId] ?? thread.memberPhones ?? [];
}

export function updateChatThread(
  ownerUserId: string,
  chatId: string,
  patch: { isFavourite?: boolean; unreadCount?: number; title?: string }
): {
  chat: ChatThread;
  readReceiptUpdate?: { senderUserId: string; senderThread: ChatThread };
} | null {
  const thread = db.chats[chatId];
  const reader = db.users[ownerUserId];
  if (!thread || !reader || thread.ownerUserId !== ownerUserId) return null;

  if (typeof patch.isFavourite === 'boolean') thread.isFavourite = patch.isFavourite;
  if (typeof patch.title === 'string' && patch.title.trim()) thread.title = patch.title.trim().slice(0, 100);

  let readReceiptUpdate: { senderUserId: string; senderThread: ChatThread } | undefined;

  if (typeof patch.unreadCount === 'number') {
    thread.unreadCount = Math.max(0, patch.unreadCount);
    if (patch.unreadCount === 0 && !thread.isGroup) {
      const readerWantsReadReceipts = reader.settings?.readReceipts ?? true;
      for (const m of thread.messages) {
        if (m.senderPhone !== reader.phone && m.status !== 'read') {
          m.status = 'read';
        }
      }

      if (readerWantsReadReceipts && thread.peerPhone !== reader.phone) {
        const peerSender = getUserByPhone(thread.peerPhone);
        if (peerSender) {
          const senderThread = Object.values(db.chats).find(
            (c) => c.ownerUserId === peerSender.id && !c.isGroup && c.peerPhone === reader.phone
          );
          if (senderThread) {
            let changed = false;
            for (const m of senderThread.messages) {
              if (m.senderPhone === peerSender.phone && m.status !== 'read') {
                m.status = 'read';
                changed = true;
              }
            }
            if (senderThread.lastMessageStatus !== 'read') {
              const lastMsg = senderThread.messages[senderThread.messages.length - 1];
              if (lastMsg && lastMsg.senderPhone === peerSender.phone) {
                senderThread.lastMessageStatus = 'read';
                changed = true;
              }
            }
            if (changed) {
              readReceiptUpdate = { senderUserId: peerSender.id, senderThread };
            }
          }
        }
      }
    }
  }

  void persistDb();
  return { chat: thread, readReceiptUpdate };
}

export function deleteChatThread(ownerUserId: string, chatId: string): boolean {
  const thread = db.chats[chatId];
  if (!thread || thread.ownerUserId !== ownerUserId) return false;
  delete db.chats[chatId];
  delete db.groupMembers[chatId];
  void persistDb();
  return true;
}

export function appendMessageToChat(
  ownerUserId: string,
  chatId: string,
  msgInput: {
    text: string;
    mediaType: ChatMessage['mediaType'];
    mediaUrl?: string;
    mediaName?: string;
    location?: LocationPayload;
    contactCard?: ContactCardPayload;
    poll?: PollPayload;
    transcript?: string;
    aiAnalysis?: string;
  },
  isPeerOnlineFn?: (peerUserId: string) => boolean
): { senderThread: ChatThread; newMessage: ChatMessage; deliveredPeerUserId?: string; peerThread?: ChatThread } | null {
  const thread = db.chats[chatId];
  const sender = db.users[ownerUserId];
  if (!thread || !sender || thread.ownerUserId !== ownerUserId) return null;

  const now = new Date().toISOString();
  const msg: ChatMessage = {
    id: `msg_${crypto.randomBytes(8).toString('hex')}`,
    chatId,
    senderPhone: sender.phone,
    senderName: sender.displayName,
    text: msgInput.text.slice(0, 4000),
    mediaType: msgInput.mediaType,
    mediaUrl: msgInput.mediaUrl,
    mediaName: msgInput.mediaName,
    location: msgInput.location,
    contactCard: msgInput.contactCard,
    poll: msgInput.poll,
    transcript: msgInput.transcript,
    aiAnalysis: msgInput.aiAnalysis,
    createdAt: now,
    status: 'sent', // Single White Tick immediately upon send
  };

  thread.messages.push(msg);
  thread.lastMessageText =
    msg.mediaType === 'poll'
      ? `Poll: ${msg.poll?.question || msg.text || 'Vote'}`
      : msg.mediaType === 'location'
        ? `Location (${msg.location?.pinCode || 'PIN'})`
        : msg.mediaType === 'contact'
          ? `Contact: ${msg.contactCard?.name || msg.contactCard?.phone || 'Mobile'}`
          : msg.mediaType === 'call_recording'
            ? 'Call Recording'
            : msg.text || (msg.mediaType === 'audio' ? 'Voice message' : msg.mediaType === 'image' ? 'Photo' : 'Video');
  thread.lastMessageAt = now;
  thread.lastMessageStatus = 'sent';

  let deliveredPeerUserId: string | undefined;
  let peerThread: ChatThread | undefined;

  if (!thread.isGroup && thread.peerPhone !== sender.phone) {
    const peerUser = getUserByPhone(thread.peerPhone);
    if (peerUser) {
      deliveredPeerUserId = peerUser.id;
      const peerOnline = isPeerOnlineFn ? isPeerOnlineFn(peerUser.id) : false;
      const nextStatus: 'sent' | 'delivered' = peerOnline ? 'delivered' : 'sent';
      msg.status = nextStatus;
      thread.lastMessageStatus = nextStatus;

      peerThread = Object.values(db.chats).find(
        (c) => c.ownerUserId === peerUser.id && !c.isGroup && c.peerPhone === sender.phone
      );
      if (!peerThread) {
        const peerChatId = `chat_${crypto.randomBytes(8).toString('hex')}`;
        peerThread = {
          id: peerChatId,
          ownerUserId: peerUser.id,
          title: sender.displayName,
          peerPhone: sender.phone,
          memberPhones: [peerUser.phone, sender.phone],
          avatarUrl: sender.avatarUrl,
          isGroup: false,
          isFavourite: false,
          unreadCount: 0,
          lastMessageText: thread.lastMessageText,
          lastMessageAt: now,
          lastMessageStatus: nextStatus,
          messages: [],
        };
        db.chats[peerChatId] = peerThread;
      }
      const peerCopy: ChatMessage = {
        ...msg,
        id: `msg_${crypto.randomBytes(8).toString('hex')}`,
        chatId: peerThread.id,
      };
      peerThread.messages.push(peerCopy);
      peerThread.unreadCount += 1;
      peerThread.lastMessageText = thread.lastMessageText;
      peerThread.lastMessageAt = now;
      peerThread.lastMessageStatus = nextStatus;
    }
  } else if (thread.peerPhone === sender.phone && !thread.isGroup) {
    msg.status = 'read';
    thread.lastMessageStatus = 'read';
  }

  void persistDb();
  return { senderThread: thread, newMessage: msg, deliveredPeerUserId, peerThread };
}

export function updateChatLocationMessage(
  ownerUserId: string,
  chatId: string,
  messageId: string,
  location: LocationPayload
): { senderThread: ChatThread; deliveredPeerUserId?: string; peerThread?: ChatThread } | null {
  const thread = db.chats[chatId];
  const sender = db.users[ownerUserId];
  if (!thread || !sender || thread.ownerUserId !== ownerUserId) return null;

  const msg = thread.messages.find((m) => m.id === messageId && m.mediaType === 'location');
  if (!msg) return null;

  const updatedLoc: LocationPayload = {
    ...location,
    updatedAt: new Date().toISOString(),
  };
  msg.location = updatedLoc;

  let deliveredPeerUserId: string | undefined;
  let peerThread: ChatThread | undefined;
  if (!thread.isGroup && thread.peerPhone !== sender.phone) {
    const peerUser = getUserByPhone(thread.peerPhone);
    if (peerUser) {
      deliveredPeerUserId = peerUser.id;
      peerThread = Object.values(db.chats).find(
        (c) => c.ownerUserId === peerUser.id && !c.isGroup && c.peerPhone === sender.phone
      );
      if (peerThread) {
        const peerMsg = peerThread.messages.find(
          (m) => m.mediaType === 'location' && m.senderPhone === sender.phone && m.createdAt === msg.createdAt
        );
        if (peerMsg) {
          peerMsg.location = updatedLoc;
        }
      }
    }
  }

  void persistDb();
  return { senderThread: thread, deliveredPeerUserId, peerThread };
}

export function updateMessageTranscript(
  ownerUserId: string,
  chatId: string,
  messageId: string,
  transcript: string
): ChatMessage | null {
  const thread = db.chats[chatId];
  if (!thread || thread.ownerUserId !== ownerUserId) return null;
  const msg = thread.messages.find((m) => m.id === messageId);
  if (!msg) return null;
  msg.transcript = transcript;
  void persistDb();
  return msg;
}

// Updates (2 Din / 48-Hour Rule + Video/Photo/Text)
export function listUpdates(): StatusUpdate[] {
  const cutoff = Date.now() - STATUS_TTL_MS;
  const active = db.updates.filter((u) => new Date(u.createdAt).getTime() >= cutoff);
  if (active.length !== db.updates.length) {
    db.updates = active;
    void persistDb();
  }
  return active.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function createStatusUpdate(
  userId: string,
  payload: {
    caption: string;
    mediaType?: 'text' | 'image' | 'video';
    mediaUrl?: string;
    bgColor?: string;
    music?: StatusMusicAttachment;
  }
): StatusUpdate | null {
  const user = db.users[userId];
  if (!user) return null;
  const nowMs = Date.now();
  const inferredType: 'text' | 'image' | 'video' =
    payload.mediaType || (payload.mediaUrl ? 'image' : 'text');
  const rawAudioUrl = payload.music?.audioUrl ? String(payload.music.audioUrl).trim() : '';
  const validAudioUrl =
    rawAudioUrl.startsWith('https://') || rawAudioUrl.startsWith('/api/media/') ? rawAudioUrl : '';
  const cleanMusic: StatusMusicAttachment | undefined =
    payload.music && payload.music.title && validAudioUrl
      ? {
          id: String(payload.music.id || `trk_${crypto.randomBytes(4).toString('hex')}`).slice(0, 80),
          title: String(payload.music.title).trim().slice(0, 140),
          artist: String(payload.music.artist || 'Unknown Artist').trim().slice(0, 140),
          artworkUrl:
            typeof payload.music.artworkUrl === 'string' &&
            (payload.music.artworkUrl.startsWith('https://') || payload.music.artworkUrl.startsWith('/'))
              ? payload.music.artworkUrl
              : undefined,
          audioUrl: validAudioUrl,
          language: typeof payload.music.language === 'string' ? payload.music.language.slice(0, 40) : undefined,
          durationSec: typeof payload.music.durationSec === 'number' ? payload.music.durationSec : undefined,
          trimStartSec:
            typeof payload.music.trimStartSec === 'number' && Number.isFinite(payload.music.trimStartSec)
              ? Math.max(0, Math.floor(payload.music.trimStartSec))
              : undefined,
          trimEndSec:
            typeof payload.music.trimEndSec === 'number' && Number.isFinite(payload.music.trimEndSec)
              ? Math.max(1, Math.floor(payload.music.trimEndSec))
              : undefined,
          sourceProvider:
            typeof payload.music.sourceProvider === 'string'
              ? payload.music.sourceProvider.slice(0, 32)
              : undefined,
        }
      : undefined;

  const update: StatusUpdate = {
    id: `upd_${crypto.randomBytes(8).toString('hex')}`,
    authorUserId: user.id,
    authorName: user.displayName,
    authorPhone: user.phone,
    authorAvatar: user.avatarUrl,
    mediaType: inferredType,
    caption: payload.caption.trim().slice(0, 500),
    mediaUrl: payload.mediaUrl,
    bgColor: payload.bgColor,
    music: cleanMusic,
    views: 0,
    likes: [],
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + STATUS_TTL_MS).toISOString(),
  };
  db.updates.unshift(update);
  void persistDb();
  return update;
}

export function incrementUpdateView(updateId: string): StatusUpdate | null {
  const upd = db.updates.find((u) => u.id === updateId);
  if (!upd) return null;
  upd.views += 1;
  void persistDb();
  return upd;
}

export function toggleUpdateLike(userId: string, updateId: string): StatusUpdate | null {
  const user = db.users[userId];
  const upd = db.updates.find((u) => u.id === updateId);
  if (!user || !upd) return null;
  if (!Array.isArray(upd.likes)) upd.likes = [];
  const idx = upd.likes.indexOf(user.phone);
  if (idx >= 0) {
    upd.likes.splice(idx, 1);
  } else {
    upd.likes.push(user.phone);
  }
  void persistDb();
  return upd;
}

export function voteOnChatPoll(
  userId: string,
  chatId: string,
  messageId: string,
  optionId: string
): { chat: ChatThread; message: ChatMessage } | null {
  const user = db.users[userId];
  const thread = db.chats[chatId];
  if (!user || !thread || thread.ownerUserId !== userId) return null;
  const msg = thread.messages.find((m) => m.id === messageId && m.mediaType === 'poll' && m.poll);
  if (!msg || !msg.poll) return null;

  const voter = user.phone;
  const target = msg.poll.options.find((o) => o.id === optionId);
  if (!target) return null;

  const alreadyVoted = target.votes.includes(voter);
  if (!msg.poll.allowMultiple) {
    for (const opt of msg.poll.options) {
      opt.votes = opt.votes.filter((p) => p !== voter);
    }
  }
  if (alreadyVoted) {
    target.votes = target.votes.filter((p) => p !== voter);
  } else if (!target.votes.includes(voter)) {
    target.votes.push(voter);
  }

  // Mirror vote to matching peer/group copy by createdAt + senderPhone + question
  for (const other of Object.values(db.chats)) {
    if (other.id === thread.id) continue;
    const mirror = other.messages.find(
      (m) =>
        m.mediaType === 'poll' &&
        m.poll &&
        m.senderPhone === msg.senderPhone &&
        m.createdAt === msg.createdAt &&
        m.poll.question === msg.poll!.question
    );
    if (mirror && mirror.poll) {
      mirror.poll.options = msg.poll.options.map((o) => ({ ...o, votes: [...o.votes] }));
    }
  }

  void persistDb();
  return { chat: thread, message: msg };
}

export function deleteStatusUpdate(userId: string, updateId: string): boolean {
  const idx = db.updates.findIndex((u) => u.id === updateId && u.authorUserId === userId);
  if (idx === -1) return false;
  db.updates.splice(idx, 1);
  void persistDb();
  return true;
}

// Music
export function listMusicForUser(userId: string): MusicTrack[] {
  return db.music
    .filter((t) => t.ownerUserId === userId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function addMusicTrack(
  userId: string,
  track: Omit<MusicTrack, 'id' | 'ownerUserId' | 'createdAt'> & { id?: string }
): MusicTrack {
  const existing = db.music.find(
    (t) =>
      t.ownerUserId === userId &&
      ((track.id && t.id === track.id) ||
        (t.title.toLowerCase() === track.title.toLowerCase() &&
          t.artist.toLowerCase() === track.artist.toLowerCase() &&
          t.sourceType === track.sourceType))
  );
  if (existing) {
    if (typeof track.isFavorite === 'boolean') existing.isFavorite = track.isFavorite;
    if (typeof track.isSavedSearch === 'boolean') existing.isSavedSearch = track.isSavedSearch;
    if (track.artworkUrl) existing.artworkUrl = track.artworkUrl;
    if (track.mediaUrl) existing.mediaUrl = track.mediaUrl;
    if (track.durationSec) existing.durationSec = track.durationSec;
    existing.createdAt = new Date().toISOString();
    void persistDb();
    return existing;
  }

  const item: MusicTrack = {
    ...track,
    id: track.id || `trk_${crypto.randomBytes(6).toString('hex')}`,
    ownerUserId: userId,
    createdAt: new Date().toISOString(),
  };
  db.music.unshift(item);
  void persistDb();
  return item;
}

export function saveSearchedMusicTrack(
  userId: string,
  track: Omit<MusicTrack, 'ownerUserId' | 'createdAt'>
): MusicTrack {
  return addMusicTrack(userId, {
    ...track,
    sourceType: track.sourceType || 'catalog',
    isSavedSearch: true,
  });
}

export function toggleFavoriteMusicTrack(
  userId: string,
  track: Omit<MusicTrack, 'ownerUserId' | 'createdAt'>
): { favorited: boolean; track?: MusicTrack } {
  const idx = db.music.findIndex(
    (t) =>
      t.ownerUserId === userId &&
      (t.id === track.id ||
        (t.title.toLowerCase() === track.title.toLowerCase() &&
          t.artist.toLowerCase() === track.artist.toLowerCase()))
  );
  if (idx !== -1) {
    const existing = db.music[idx];
    const nextFav = !existing.isFavorite;
    if (!nextFav && existing.sourceType === 'catalog' && !existing.isSavedSearch) {
      db.music.splice(idx, 1);
      void persistDb();
      return { favorited: false };
    }
    existing.isFavorite = nextFav;
    void persistDb();
    return { favorited: nextFav, track: existing };
  }

  const saved = addMusicTrack(userId, {
    ...track,
    isFavorite: true,
  });
  return { favorited: true, track: saved };
}

export function deleteMusicTrack(userId: string, trackId: string): boolean {
  const idx = db.music.findIndex((t) => t.id === trackId && t.ownerUserId === userId);
  if (idx === -1) return false;
  db.music.splice(idx, 1);
  void persistDb();
  return true;
}

// Secret Vault
export function setVaultPin(userId: string, pin: string): boolean {
  const user = db.users[userId];
  if (!user || !/^\d{4,6}$/.test(pin)) return false;
  const salt = crypto.randomBytes(16).toString('hex');
  user.vaultPinSalt = salt;
  user.vaultPinHash = crypto.scryptSync(pin, salt, 64).toString('hex');
  user.hasVaultPin = true;
  void persistDb();
  return true;
}

export function verifyVaultPin(userId: string, pin: string): boolean {
  const user = db.users[userId];
  if (!user || !user.vaultPinHash || !user.vaultPinSalt) return false;
  const candidate = crypto.scryptSync(pin, user.vaultPinSalt, 64);
  const expected = Buffer.from(user.vaultPinHash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

export function listVaultItems(userId: string): VaultItem[] {
  return db.vaultItems
    .filter((i) => i.ownerUserId === userId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function addVaultItem(
  userId: string,
  input: { category: 'note' | 'photo' | 'contact'; title: string; content: string; phone?: string; mediaUrl?: string }
): VaultItem {
  const item: VaultItem = {
    id: `vlt_${crypto.randomBytes(8).toString('hex')}`,
    ownerUserId: userId,
    category: input.category,
    title: input.title.trim().slice(0, 120),
    content: input.content.slice(0, 4000),
    phone: input.phone,
    mediaUrl: input.mediaUrl,
    createdAt: new Date().toISOString(),
  };
  db.vaultItems.unshift(item);
  void persistDb();
  return item;
}

export function deleteVaultItem(userId: string, itemId: string): boolean {
  const idx = db.vaultItems.findIndex((i) => i.id === itemId && i.ownerUserId === userId);
  if (idx === -1) return false;
  db.vaultItems.splice(idx, 1);
  void persistDb();
  return true;
}

// Movies
export function listMoviesForUser(userId: string): MovieItem[] {
  const seen = new Set<string>();
  const result: MovieItem[] = [];
  const sorted = db.movies
    .filter((m) => m.ownerUserId === userId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  for (const m of sorted) {
    const key = m.title.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(m);
  }
  return result;
}

export function addMovieItem(
  userId: string,
  input: Omit<MovieItem, 'id' | 'ownerUserId' | 'createdAt'>
): MovieItem {
  const existing = db.movies.find(
    (m) => m.ownerUserId === userId && m.title.trim().toLowerCase() === input.title.trim().toLowerCase()
  );
  if (existing) {
    Object.assign(existing, input);
    void persistDb();
    return existing;
  }
  const item: MovieItem = {
    id: `mov_${crypto.randomBytes(6).toString('hex')}`,
    ownerUserId: userId,
    ...input,
    createdAt: new Date().toISOString(),
  };
  db.movies.unshift(item);
  void persistDb();
  return item;
}

export function deleteMovieItem(userId: string, movieId: string): boolean {
  const idx = db.movies.findIndex((m) => m.id === movieId && m.ownerUserId === userId);
  if (idx === -1) return false;
  db.movies.splice(idx, 1);
  void persistDb();
  return true;
}

// Calls
export function listCallsForUser(userId: string): CallRecord[] {
  return db.calls
    .filter((c) => c.ownerUserId === userId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function addCallRecord(
  userId: string,
  input: Omit<CallRecord, 'id' | 'ownerUserId' | 'createdAt'>
): CallRecord {
  const item: CallRecord = {
    id: `cal_${crypto.randomBytes(6).toString('hex')}`,
    ownerUserId: userId,
    ...input,
    createdAt: new Date().toISOString(),
  };
  db.calls.unshift(item);
  void persistDb();
  return item;
}

// Storage & Account Summary
export function getStorageStats(userId: string): {
  totalBytes: number;
  imageBytes: number;
  videoBytes: number;
  audioBytes: number;
  fileCount: number;
  chatCount: number;
  statusCount: number;
} {
  let totalBytes = 0;
  let imageBytes = 0;
  let videoBytes = 0;
  let audioBytes = 0;
  let fileCount = 0;
  for (const med of Object.values(db.media)) {
    if (med.ownerUserId !== userId) continue;
    fileCount += 1;
    totalBytes += med.size;
    if (med.mimeType.startsWith('image/')) imageBytes += med.size;
    else if (med.mimeType.startsWith('video/')) videoBytes += med.size;
    else if (med.mimeType.startsWith('audio/')) audioBytes += med.size;
  }
  const chatCount = Object.values(db.chats).filter((c) => c.ownerUserId === userId).length;
  const statusCount = listUpdates().filter((u) => u.authorUserId === userId).length;
  return { totalBytes, imageBytes, videoBytes, audioBytes, fileCount, chatCount, statusCount };
}

export function exportAccountData(userId: string) {
  const user = getUserById(userId);
  return {
    exportedAt: new Date().toISOString(),
    user,
    settings: getUserSettings(userId),
    chats: listChatsForUser(userId),
    music: listMusicForUser(userId),
    movies: listMoviesForUser(userId),
    calls: listCallsForUser(userId),
  };
}

// Safe Media Storage with path confinement
const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'audio/webm': 'webm',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

export async function saveMediaBuffer(
  ownerUserId: string,
  mimeType: string,
  buffer: Buffer
): Promise<MediaRecord> {
  const baseMime = mimeType.split(';')[0].trim().toLowerCase();
  const ext = ALLOWED_MIME_EXT[baseMime];
  if (!ext) {
    throw new Error('Unsupported media format.');
  }
  const id = `med_${crypto.randomBytes(10).toString('hex')}`;
  const filename = `${id}.${ext}`;
  const resolvedPath = path.resolve(MEDIA_DIR, filename);
  if (!resolvedPath.startsWith(MEDIA_DIR + path.sep)) {
    throw new Error('Invalid media path.');
  }
  await fsp.writeFile(resolvedPath, buffer);
  const record: MediaRecord = {
    id,
    ownerUserId,
    filename,
    mimeType: baseMime,
    size: buffer.length,
    createdAt: new Date().toISOString(),
  };
  db.media[id] = record;
  await persistDb();
  return record;
}

export function getMediaRecord(mediaId: string): { record: MediaRecord; filePath: string } | null {
  if (!/^[a-zA-Z0-9_]+$/.test(mediaId)) return null;
  const record = db.media[mediaId];
  if (!record) return null;
  const filePath = path.resolve(MEDIA_DIR, record.filename);
  if (!filePath.startsWith(MEDIA_DIR + path.sep) || !fs.existsSync(filePath)) {
    return null;
  }
  return { record, filePath };
}

// ---------------- FACEBOOK / SOCIAL HUB, VIRAL SCORING & BANK PAYOUTS ----------------

function recomputeViralMetrics(post: SocialPost): SocialPost {
  const likesCount = Array.isArray(post.likes) ? post.likes.length : 0;
  const commentsCount = Array.isArray(post.comments) ? post.comments.length : 0;
  const score =
    (post.views || 0) * 1 + likesCount * 4 + commentsCount * 6 + (post.shares || 0) * 8;
  post.viralScore = score;
  post.isViral = score >= 25 || likesCount >= 3 || (post.shares || 0) >= 2;
  return post;
}

function isSafeMediaString(text: string): boolean {
  const lower = text.toLowerCase();
  return !lower.includes('<script') && !lower.includes('javascript:') && !lower.includes('data:text/html');
}

function isAuthenticUserDp(avatarUrl?: string): boolean {
  if (!avatarUrl || LEGACY_AVATARS.has(avatarUrl) || avatarUrl === DEFAULT_AVATAR) return false;
  if (avatarUrl.startsWith('/api/media/')) {
    const id = avatarUrl.replace('/api/media/', '');
    const rec = db.media[id];
    return Boolean(rec && rec.mimeType.startsWith('image/'));
  }
  return avatarUrl.startsWith('https://');
}

function hydrateSocialPostForViewer(post: SocialPost, viewerUserId?: string): SocialPost {
  const author = db.users[post.authorUserId];
  const followers = db.socialFollows[post.authorUserId] ?? [];
  const viewerFollowers = viewerUserId ? db.socialFollows[viewerUserId] ?? [] : [];
  const savedBy = Array.isArray(post.savedBy) ? post.savedBy : [];
  recomputeViralMetrics(post);
  const { hiddenBy: _h, reportedBy: _r, ...cleanPost } = post;
  return {
    ...cleanPost,
    authorName: author?.displayName || post.authorName,
    authorAvatar: author?.avatarUrl || post.authorAvatar || DEFAULT_AVATAR,
    authorAccountId: author?.accountId || post.authorAccountId || computeAccountId(post.authorUserId),
    followerCount: followers.length,
    isFollowingAuthor: viewerUserId ? followers.includes(viewerUserId) : false,
    isFollowedByAuthor: viewerUserId ? viewerFollowers.includes(post.authorUserId) : false,
    isSaved: viewerUserId ? savedBy.includes(viewerUserId) : false,
    savedCount: savedBy.length,
    dpVerified: isAuthenticUserDp(author?.avatarUrl || post.authorAvatar),
    contentChecked: post.contentChecked !== false,
  };
}

export function listSocialPosts(options: {
  postType?: SocialPostType;
  filter?: 'for_you' | 'viral' | 'following' | 'saved';
  viewerUserId?: string;
}): SocialPost[] {
  const seenPostIds = new Set<string>();
  const posts: SocialPost[] = [];
  for (const p of db.socialPosts) {
    if (seenPostIds.has(p.id)) continue;
    // Enforce original registered creator IDs only (no fake/orphan IDs)
    if (!db.users[p.authorUserId]) continue;
    if (options.viewerUserId && Array.isArray(p.hiddenBy) && p.hiddenBy.includes(options.viewerUserId)) {
      continue;
    }
    if (Array.isArray(p.reportedBy) && p.reportedBy.length >= 3) {
      continue;
    }
    seenPostIds.add(p.id);
    posts.push(hydrateSocialPostForViewer(p, options.viewerUserId));
  }

  let filtered = posts;
  if (options.postType) {
    filtered = filtered.filter((p) => p.postType === options.postType);
  }
  if (options.filter === 'saved' && options.viewerUserId) {
    filtered = filtered
      .filter((p) => p.isSaved)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } else if (options.filter === 'viral') {
    filtered = filtered
      .filter((p) => p.isViral || p.viralScore > 0)
      .sort((a, b) => b.viralScore - a.viralScore);
  } else if (options.filter === 'following' && options.viewerUserId) {
    filtered = filtered
      .filter(
        (p) =>
          p.authorUserId === options.viewerUserId ||
          (db.socialFollows[p.authorUserId] ?? []).includes(options.viewerUserId!)
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } else {
    filtered = filtered.sort((a, b) => {
      if (b.isViral !== a.isViral) return b.isViral ? 1 : -1;
      const diffScore = b.viralScore - a.viralScore;
      if (Math.abs(diffScore) >= 8) return diffScore;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }
  return filtered;
}

export function createSocialPost(
  userId: string,
  input: {
    postType: SocialPostType;
    caption: string;
    mediaUrl: string;
    previewUrl?: string;
    durationSec?: number;
  }
): SocialPost | null {
  const user = db.users[userId];
  if (!user) return null;
  const safeMediaUrl = input.mediaUrl.trim().slice(0, 512);
  if (
    (!safeMediaUrl.startsWith('/api/media/') && !safeMediaUrl.startsWith('https://')) ||
    !isSafeMediaString(safeMediaUrl) ||
    !isSafeMediaString(input.caption || '')
  ) {
    return null;
  }

  // Verify uploaded media MIME matches requested postType
  if (safeMediaUrl.startsWith('/api/media/')) {
    const mediaId = safeMediaUrl.replace('/api/media/', '');
    const mediaRec = db.media[mediaId];
    if (!mediaRec) return null;
    if (input.postType === 'photo' && !mediaRec.mimeType.startsWith('image/')) return null;
    if (input.postType === 'audio' && !mediaRec.mimeType.startsWith('audio/')) return null;
    if (
      (input.postType === 'reel' || input.postType === 'video') &&
      !mediaRec.mimeType.startsWith('video/')
    ) {
      return null;
    }
  }

  const safePreview =
    input.previewUrl &&
    (input.previewUrl.startsWith('/api/media/') ||
      input.previewUrl.startsWith('/src/assets/') ||
      input.previewUrl.startsWith('https://')) &&
    isSafeMediaString(input.previewUrl)
      ? input.previewUrl.trim().slice(0, 512)
      : safeMediaUrl;

  const post: SocialPost = {
    id: `soc_${crypto.randomBytes(8).toString('hex')}`,
    authorUserId: user.id,
    authorAccountId: user.accountId || computeAccountId(user.id),
    authorName: user.displayName,
    authorAvatar: user.avatarUrl || DEFAULT_AVATAR,
    postType: input.postType,
    caption: input.caption.trim().slice(0, 1000) || `New ${input.postType}`,
    mediaUrl: safeMediaUrl,
    previewUrl: safePreview,
    durationSec: typeof input.durationSec === 'number' ? Math.max(0, Math.round(input.durationSec)) : undefined,
    likes: [],
    savedBy: [],
    hiddenBy: [],
    reportedBy: [],
    dpVerified: isAuthenticUserDp(user.avatarUrl),
    contentChecked: true,
    comments: [],
    shares: 0,
    views: 1,
    viralScore: 1,
    isViral: false,
    followerCount: (db.socialFollows[user.id] ?? []).length,
    createdAt: new Date().toISOString(),
  };

  db.socialPosts.unshift(post);
  void persistDb();
  return hydrateSocialPostForViewer(post, userId);
}

function getOrCreateGatewayState(postId: string): GatewayEngagementState {
  if (!db.socialGatewayState) db.socialGatewayState = {};
  if (!db.socialGatewayState[postId]) {
    db.socialGatewayState[postId] = {
      likes: [],
      savedBy: [],
      hiddenBy: [],
      reportedBy: [],
      comments: [],
      views: 0,
      shares: 0,
    };
  }
  return db.socialGatewayState[postId];
}

async function hydrateGatewayPostById(postId: string, viewerUserId?: string): Promise<SocialPost | null> {
  const allSeeds = await searchSocialGatewayMedia('');
  const seed = allSeeds.find((s) => s.id === postId);
  if (!seed) return null;
  const st = getOrCreateGatewayState(postId);
  const chFollowers = db.socialFollows[seed.channelId] ?? [];
  return buildGatewayPostDefaults(seed, st, viewerUserId, chFollowers);
}

export async function listSocialPostsWithGateway(options: {
  postType?: SocialPostType;
  filter?: 'for_you' | 'viral' | 'following' | 'saved';
  query?: string;
  viewerUserId?: string;
}): Promise<SocialPost[]> {
  const userPosts = listSocialPosts({
    postType: options.postType,
    filter: options.filter,
    viewerUserId: options.viewerUserId,
  });

  const cleanQ = (options.query || '').trim().toLowerCase();
  const filteredUserPosts = cleanQ
    ? userPosts.filter(
        (p) =>
          p.caption.toLowerCase().includes(cleanQ) ||
          p.authorName.toLowerCase().includes(cleanQ) ||
          p.authorAccountId.toLowerCase().includes(cleanQ) ||
          (p.audioTitle || '').toLowerCase().includes(cleanQ)
      )
    : userPosts;

  const gatewaySeeds = await searchSocialGatewayMedia(options.query || '');
  const gatewayPosts: SocialPost[] = [];

  for (const seed of gatewaySeeds) {
    if (options.postType && seed.postType !== options.postType) continue;
    const st = db.socialGatewayState?.[seed.id];
    const followers = db.socialFollows[seed.channelId] ?? [];
    if (
      options.filter === 'following' &&
      options.viewerUserId &&
      !followers.includes(options.viewerUserId)
    ) {
      continue;
    }
    if (
      options.filter === 'saved' &&
      options.viewerUserId &&
      !(st?.savedBy || []).includes(options.viewerUserId)
    ) {
      continue;
    }
    const built = buildGatewayPostDefaults(seed, st, options.viewerUserId, followers);
    if (!built) continue;
    if (cleanQ) {
      const hay = `${built.caption} ${built.authorName} ${built.authorAccountId} ${built.audioTitle || ''}`.toLowerCase();
      if (!hay.includes(cleanQ)) continue;
    }
    gatewayPosts.push(built);
  }

  // Real user posts appear first (sorted by recency/viral), followed by fresh Media Gateway items
  const combined = [...filteredUserPosts, ...gatewayPosts];
  if (options.filter === 'saved') {
    return combined.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
  return combined;
}

export async function toggleLikeSocialPost(userId: string, postId: string): Promise<SocialPost | null> {
  if (!db.users[userId]) return null;
  const post = db.socialPosts.find((p) => p.id === postId);
  if (post) {
    const idx = post.likes.indexOf(userId);
    if (idx >= 0) post.likes.splice(idx, 1);
    else post.likes.push(userId);
    recomputeViralMetrics(post);
    void persistDb();
    return hydrateSocialPostForViewer(post, userId);
  }
  if (postId.startsWith('gw_')) {
    const st = getOrCreateGatewayState(postId);
    const idx = st.likes.indexOf(userId);
    if (idx >= 0) st.likes.splice(idx, 1);
    else st.likes.push(userId);
    void persistDb();
    return hydrateGatewayPostById(postId, userId);
  }
  return null;
}

export async function toggleSaveSocialPost(userId: string, postId: string): Promise<SocialPost | null> {
  if (!db.users[userId]) return null;
  const post = db.socialPosts.find((p) => p.id === postId);
  if (post) {
    if (!Array.isArray(post.savedBy)) post.savedBy = [];
    const idx = post.savedBy.indexOf(userId);
    if (idx >= 0) post.savedBy.splice(idx, 1);
    else post.savedBy.push(userId);
    void persistDb();
    return hydrateSocialPostForViewer(post, userId);
  }
  if (postId.startsWith('gw_')) {
    const st = getOrCreateGatewayState(postId);
    const idx = st.savedBy.indexOf(userId);
    if (idx >= 0) st.savedBy.splice(idx, 1);
    else st.savedBy.push(userId);
    void persistDb();
    return hydrateGatewayPostById(postId, userId);
  }
  return null;
}

export function hideSocialPostForUser(userId: string, postId: string): boolean {
  if (!db.users[userId]) return false;
  const post = db.socialPosts.find((p) => p.id === postId);
  if (post) {
    if (!Array.isArray(post.hiddenBy)) post.hiddenBy = [];
    if (!post.hiddenBy.includes(userId)) {
      post.hiddenBy.push(userId);
      void persistDb();
    }
    return true;
  }
  if (postId.startsWith('gw_')) {
    const st = getOrCreateGatewayState(postId);
    if (!st.hiddenBy.includes(userId)) {
      st.hiddenBy.push(userId);
      void persistDb();
    }
    return true;
  }
  return false;
}

export function reportSocialPost(userId: string, postId: string): { reported: boolean; hiddenNow: boolean } | null {
  if (!db.users[userId]) return null;
  const post = db.socialPosts.find((p) => p.id === postId);
  if (post) {
    if (!Array.isArray(post.reportedBy)) post.reportedBy = [];
    if (!Array.isArray(post.hiddenBy)) post.hiddenBy = [];
    if (!post.reportedBy.includes(userId)) post.reportedBy.push(userId);
    if (!post.hiddenBy.includes(userId)) post.hiddenBy.push(userId);
    void persistDb();
    return { reported: true, hiddenNow: true };
  }
  if (postId.startsWith('gw_')) {
    const st = getOrCreateGatewayState(postId);
    if (!st.reportedBy.includes(userId)) st.reportedBy.push(userId);
    if (!st.hiddenBy.includes(userId)) st.hiddenBy.push(userId);
    void persistDb();
    return { reported: true, hiddenNow: true };
  }
  return null;
}

export function runSocialProfileCheck(userId: string): SocialProfileCheckReport | null {
  const user = db.users[userId];
  if (!user) return null;
  const accountId = user.accountId || computeAccountId(user.id);
  const allUsers = Object.values(db.users);
  const duplicateIdFound = allUsers.some(
    (other) => other.id !== user.id && (other.accountId || computeAccountId(other.id)) === accountId
  );
  const email = user.email || user.phone || '';
  const originalIdVerified = Boolean(!duplicateIdFound && accountId.startsWith('SL-') && email.includes('@'));
  const dpVerified = isAuthenticUserDp(user.avatarUrl);
  const publishedCount = db.socialPosts.filter((p) => p.authorUserId === user.id).length;

  let dpStatusMessage = 'Upload a clear personal DP photo in Settings to verify your profile look.';
  if (dpVerified) {
    dpStatusMessage = 'Profile DP verified — authentic image checked and active across feed & Reels.';
  } else if (user.avatarUrl && user.avatarUrl !== DEFAULT_AVATAR) {
    dpStatusMessage = 'Google profile avatar active — upload a custom DP anytime to refresh check.';
  }

  return {
    userId: user.id,
    accountId,
    displayName: user.displayName,
    email,
    originalIdVerified,
    duplicateIdFound,
    dpVerified,
    dpStatusMessage,
    avatarUrl: user.avatarUrl || DEFAULT_AVATAR,
    publishedCount,
    checkedAt: new Date().toISOString(),
  };
}

export async function recordSocialPostView(postId: string, viewerUserId?: string): Promise<SocialPost | null> {
  const post = db.socialPosts.find((p) => p.id === postId);
  if (post) {
    post.views = (post.views || 0) + 1;
    recomputeViralMetrics(post);
    void persistDb();
    return hydrateSocialPostForViewer(post, viewerUserId);
  }
  if (postId.startsWith('gw_')) {
    const st = getOrCreateGatewayState(postId);
    st.views += 1;
    void persistDb();
    return hydrateGatewayPostById(postId, viewerUserId);
  }
  return null;
}

export async function recordSocialPostShare(postId: string, viewerUserId?: string): Promise<SocialPost | null> {
  const post = db.socialPosts.find((p) => p.id === postId);
  if (post) {
    post.shares = (post.shares || 0) + 1;
    recomputeViralMetrics(post);
    void persistDb();
    return hydrateSocialPostForViewer(post, viewerUserId);
  }
  if (postId.startsWith('gw_')) {
    const st = getOrCreateGatewayState(postId);
    st.shares += 1;
    void persistDb();
    return hydrateGatewayPostById(postId, viewerUserId);
  }
  return null;
}

export async function addSocialComment(
  userId: string,
  postId: string,
  text: string
): Promise<SocialPost | null> {
  const user = db.users[userId];
  if (!user) return null;
  const clean = text.trim().slice(0, 500);
  if (!clean || !isSafeMediaString(clean)) return null;

  const comment: SocialComment = {
    id: `scmt_${crypto.randomBytes(6).toString('hex')}`,
    postId,
    authorUserId: user.id,
    authorAccountId: user.accountId || computeAccountId(user.id),
    authorName: user.displayName,
    authorAvatar: user.avatarUrl || DEFAULT_AVATAR,
    text: clean,
    createdAt: new Date().toISOString(),
  };

  const post = db.socialPosts.find((p) => p.id === postId);
  if (post) {
    post.comments.push(comment);
    recomputeViralMetrics(post);
    void persistDb();
    return hydrateSocialPostForViewer(post, userId);
  }

  if (postId.startsWith('gw_')) {
    const st = getOrCreateGatewayState(postId);
    st.comments.push(comment);
    void persistDb();
    return hydrateGatewayPostById(postId, userId);
  }

  return null;
}

export function deleteSocialPost(userId: string, postId: string): boolean {
  const idx = db.socialPosts.findIndex((p) => p.id === postId && p.authorUserId === userId);
  if (idx === -1) return false;
  db.socialPosts.splice(idx, 1);
  void persistDb();
  return true;
}

export function toggleFollowSocialAuthor(
  followerUserId: string,
  authorUserId: string
): { following: boolean; followerCount: number } | null {
  const isGatewayChannel = authorUserId.startsWith('gw_ch_');
  if (!db.users[followerUserId] || (!db.users[authorUserId] && !isGatewayChannel) || followerUserId === authorUserId) {
    return null;
  }
  const list = db.socialFollows[authorUserId] ?? [];
  const idx = list.indexOf(followerUserId);
  let following = false;
  if (idx >= 0) {
    list.splice(idx, 1);
    following = false;
  } else {
    list.push(followerUserId);
    following = true;
  }
  db.socialFollows[authorUserId] = list;
  void persistDb();
  return { following, followerCount: list.length };
}

export async function getSocialUserProfile(
  authorId: string,
  viewerUserId: string
): Promise<SocialUserProfile | null> {
  if (!db.users[viewerUserId]) return null;
  const isGatewayChannel = authorId.startsWith('gw_ch_');

  if (isGatewayChannel) {
    const gatewaySeeds = await searchSocialGatewayMedia('');
    const matchingSeeds = gatewaySeeds.filter((s) => s.channelId === authorId);
    if (matchingSeeds.length === 0) return null;
    const chFollowers = db.socialFollows[authorId] ?? [];
    const posts: SocialPost[] = [];
    for (const seed of matchingSeeds) {
      const built = buildGatewayPostDefaults(
        seed,
        db.socialGatewayState?.[seed.id],
        viewerUserId,
        chFollowers
      );
      if (built) posts.push(built);
    }
    posts.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const primary = matchingSeeds[0];
    return {
      userId: primary.channelId,
      accountId: primary.channelAccountId,
      displayName: primary.channelName,
      avatarUrl: primary.channelAvatar || DEFAULT_AVATAR,
      dpVerified: true,
      isOwnProfile: false,
      isGatewayChannel: true,
      postsCount: posts.length,
      followersCount: chFollowers.length,
      followingCount: 0,
      totalLikesReceived: posts.reduce((sum, p) => sum + p.likes.length, 0),
      totalViewsReceived: posts.reduce((sum, p) => sum + (p.views || 0), 0),
      isFollowing: chFollowers.includes(viewerUserId),
      isFollowedBy: false,
      posts,
    };
  }

  const targetUser = db.users[authorId];
  if (!targetUser) return null;

  const followers = db.socialFollows[authorId] ?? [];
  const viewerFollowers = db.socialFollows[viewerUserId] ?? [];
  let followingCount = 0;
  for (const followerIds of Object.values(db.socialFollows)) {
    if (Array.isArray(followerIds) && followerIds.includes(authorId)) {
      followingCount += 1;
    }
  }

  const posts = db.socialPosts
    .filter(
      (p) =>
        p.authorUserId === authorId &&
        !(Array.isArray(p.hiddenBy) && p.hiddenBy.includes(viewerUserId)) &&
        (p.reportedBy?.length ?? 0) < 3
    )
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((p) => hydrateSocialPostForViewer(p, viewerUserId));

  return {
    userId: targetUser.id,
    accountId: targetUser.accountId || computeAccountId(targetUser.id),
    displayName: targetUser.displayName,
    email: authorId === viewerUserId ? targetUser.email : undefined,
    avatarUrl: targetUser.avatarUrl || DEFAULT_AVATAR,
    dpVerified: isAuthenticUserDp(targetUser.avatarUrl),
    isOwnProfile: authorId === viewerUserId,
    isGatewayChannel: false,
    postsCount: posts.length,
    followersCount: followers.length,
    followingCount,
    totalLikesReceived: posts.reduce((sum, p) => sum + p.likes.length, 0),
    totalViewsReceived: posts.reduce((sum, p) => sum + (p.views || 0), 0),
    isFollowing: followers.includes(viewerUserId),
    isFollowedBy: viewerFollowers.includes(authorId),
    posts,
  };
}

export function listSocialStories24h(): SocialStory24h[] {
  const cutoff = Date.now() - SOCIAL_STORY_TTL_MS;
  const active = db.socialStories24h.filter((s) => new Date(s.createdAt).getTime() >= cutoff);
  if (active.length !== db.socialStories24h.length) {
    db.socialStories24h = active;
    void persistDb();
  }
  return active.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function listSocialStoriesWithGateway(): Promise<SocialStory24h[]> {
  const userStories = listSocialStories24h();
  const gatewayStories = await getGatewayStories24h();
  const hydratedGateway = gatewayStories.map((gs) => {
    const st = db.socialGatewayStoryState?.[gs.id];
    if (!st) return gs;
    return {
      ...gs,
      views: gs.views + (st.views || 0),
      likes: st.likes || [],
    };
  });
  return [...userStories, ...hydratedGateway];
}

export function createSocialStory24h(
  userId: string,
  input: {
    mediaType: 'image' | 'video' | 'text';
    caption: string;
    mediaUrl?: string;
    bgColor?: string;
  }
): SocialStory24h | null {
  const user = db.users[userId];
  if (!user) return null;
  const nowMs = Date.now();
  const story: SocialStory24h = {
    id: `st24_${crypto.randomBytes(6).toString('hex')}`,
    authorUserId: user.id,
    authorAccountId: user.accountId || computeAccountId(user.id),
    authorName: user.displayName,
    authorAvatar: user.avatarUrl || DEFAULT_AVATAR,
    mediaType: input.mediaType,
    caption: input.caption.trim().slice(0, 300),
    mediaUrl: input.mediaUrl,
    bgColor: input.bgColor,
    views: 0,
    likes: [],
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + SOCIAL_STORY_TTL_MS).toISOString(),
  };
  db.socialStories24h.unshift(story);
  void persistDb();
  return story;
}

export async function viewSocialStory24h(storyId: string): Promise<SocialStory24h | null> {
  const story = db.socialStories24h.find((s) => s.id === storyId);
  if (story) {
    story.views += 1;
    void persistDb();
    return story;
  }
  if (storyId.startsWith('gw_st_')) {
    if (!db.socialGatewayStoryState) db.socialGatewayStoryState = {};
    if (!db.socialGatewayStoryState[storyId]) {
      db.socialGatewayStoryState[storyId] = { views: 0, likes: [] };
    }
    db.socialGatewayStoryState[storyId].views += 1;
    void persistDb();
    const list = await listSocialStoriesWithGateway();
    return list.find((s) => s.id === storyId) || null;
  }
  return null;
}

export async function toggleLikeSocialStory24h(userId: string, storyId: string): Promise<SocialStory24h | null> {
  if (!db.users[userId]) return null;
  const story = db.socialStories24h.find((s) => s.id === storyId);
  if (story) {
    const idx = story.likes.indexOf(userId);
    if (idx >= 0) story.likes.splice(idx, 1);
    else story.likes.push(userId);
    void persistDb();
    return story;
  }
  if (storyId.startsWith('gw_st_')) {
    if (!db.socialGatewayStoryState) db.socialGatewayStoryState = {};
    if (!db.socialGatewayStoryState[storyId]) {
      db.socialGatewayStoryState[storyId] = { views: 0, likes: [] };
    }
    const likes = db.socialGatewayStoryState[storyId].likes;
    const idx = likes.indexOf(userId);
    if (idx >= 0) likes.splice(idx, 1);
    else likes.push(userId);
    void persistDb();
    const list = await listSocialStoriesWithGateway();
    return list.find((s) => s.id === storyId) || null;
  }
  return null;
}

export function deleteSocialStory24h(userId: string, storyId: string): boolean {
  const idx = db.socialStories24h.findIndex((s) => s.id === storyId && s.authorUserId === userId);
  if (idx === -1) return false;
  db.socialStories24h.splice(idx, 1);
  void persistDb();
  return true;
}

export function linkSocialBankAccount(
  userId: string,
  input: {
    accountHolderName: string;
    bankName: string;
    accountNumber: string;
    ifscCode: string;
    upiOrBranch?: string;
  }
): { summary?: SocialBankAccountSummary; error?: string } {
  if (!db.users[userId]) return { error: 'User not found.' };
  const holder = input.accountHolderName.trim().slice(0, 80);
  const bank = input.bankName.trim().slice(0, 80);
  const cleanDigits = input.accountNumber.replace(/\D/g, '');
  const ifsc = input.ifscCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);

  if (holder.length < 2) return { error: 'Enter full account holder name.' };
  if (bank.length < 2) return { error: 'Enter valid bank name.' };
  if (cleanDigits.length < 9 || cleanDigits.length > 18) {
    return { error: 'Account number must be between 9 and 18 digits.' };
  }
  if (ifsc.length < 6) {
    return { error: 'Enter a valid IFSC / Bank Branch code.' };
  }

  const lastFour = cleanDigits.slice(-4);
  const maskedAccountNumber = `${'*'.repeat(Math.max(4, cleanDigits.length - 4))}${lastFour}`;
  const accountHash = crypto.createHash('sha256').update(`${userId}:${cleanDigits}`).digest('hex');
  const existing = db.socialBankAccounts[userId];
  const now = new Date().toISOString();

  const stored: StoredSocialBankAccount = {
    accountHolderName: holder,
    bankName: bank,
    ifscCode: ifsc,
    maskedAccountNumber,
    lastFour,
    accountHash,
    upiOrBranch: input.upiOrBranch?.trim().slice(0, 80) || undefined,
    linkedAt: existing?.linkedAt || now,
    updatedAt: now,
  };
  db.socialBankAccounts[userId] = stored;
  void persistDb();

  return {
    summary: {
      linked: true,
      accountHolderName: stored.accountHolderName,
      bankName: stored.bankName,
      ifscCode: stored.ifscCode,
      maskedAccountNumber: stored.maskedAccountNumber,
      upiOrBranch: stored.upiOrBranch,
      updatedAt: stored.updatedAt,
    },
  };
}

export function getSocialMonetizationSummary(userId: string): SocialMonetizationSummary {
  const mine = db.socialPosts.filter((p) => p.authorUserId === userId).map(recomputeViralMetrics);
  let totalViews = 0;
  let totalLikes = 0;
  let totalComments = 0;
  let totalShares = 0;
  let viralPostsCount = 0;

  for (const p of mine) {
    totalViews += p.views || 0;
    totalLikes += p.likes.length;
    totalComments += p.comments.length;
    totalShares += p.shares || 0;
    if (p.isViral) viralPostsCount += 1;
  }

  const followerCount = (db.socialFollows[userId] ?? []).length;
  // Transparent monetization formula: views + engagement + shares + viral bonuses
  const grossEarned =
    totalViews * 0.25 +
    totalLikes * 1.5 +
    totalComments * 2.0 +
    totalShares * 3.0 +
    viralPostsCount * 15 +
    followerCount * 5;
  const grossEarnedInr = Math.round(grossEarned * 100) / 100;

  const payouts = db.socialPayouts[userId] ?? [];
  const withdrawnInr = payouts.reduce((acc, p) => acc + p.amountInr, 0);
  const availableBalanceInr = Math.max(0, Math.round((grossEarnedInr - withdrawnInr) * 100) / 100);

  const rawBank = db.socialBankAccounts[userId];
  const account: SocialBankAccountSummary | null = rawBank
    ? {
        linked: true,
        accountHolderName: rawBank.accountHolderName,
        bankName: rawBank.bankName,
        ifscCode: rawBank.ifscCode,
        maskedAccountNumber: rawBank.maskedAccountNumber,
        upiOrBranch: rawBank.upiOrBranch,
        updatedAt: rawBank.updatedAt || rawBank.linkedAt,
      }
    : null;

  return {
    account,
    totalViews,
    totalLikes,
    totalComments,
    totalShares,
    viralPostsCount,
    followerCount,
    grossEarnedInr,
    withdrawnInr: Math.round(withdrawnInr * 100) / 100,
    availableBalanceInr,
    payouts: [...payouts].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    ),
  };
}

export function requestSocialPayout(
  userId: string,
  amountInr: number
): { summary?: SocialMonetizationSummary; payout?: SocialPayoutRecord; error?: string } {
  const bank = db.socialBankAccounts[userId];
  if (!bank) {
    return { error: 'Please link your Bank Account Number before withdrawing earnings.' };
  }
  const summary = getSocialMonetizationSummary(userId);
  const roundedAmount = Math.round(amountInr * 100) / 100;
  if (!Number.isFinite(roundedAmount) || roundedAmount < 10) {
    return { error: 'Minimum payout amount is ₹10.' };
  }
  if (roundedAmount > summary.availableBalanceInr) {
    return { error: `Available balance is ₹${summary.availableBalanceInr.toFixed(2)}.` };
  }

  const payout: SocialPayoutRecord = {
    id: `pay_${crypto.randomBytes(6).toString('hex')}`,
    amountInr: roundedAmount,
    maskedAccountNumber: bank.maskedAccountNumber,
    status: 'requested',
    createdAt: new Date().toISOString(),
  };
  if (!db.socialPayouts[userId]) db.socialPayouts[userId] = [];
  db.socialPayouts[userId].unshift(payout);
  void persistDb();
  return { payout, summary: getSocialMonetizationSummary(userId) };
}

