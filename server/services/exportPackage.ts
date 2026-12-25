import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Server-only SHA-256 digests so personal owner identifiers never appear in plain text in source or client bundles.
// Can be overridden anytime via server-side OWNER_EMAIL / OWNER_PHONE environment secrets.
const DEFAULT_OWNER_EMAIL_SHA256 =
  'e757f33af04e473e876ad784abe1ba41deaaa32f7c8e55c96242d4c8260cfac7';
const DEFAULT_OWNER_PHONE_SHA256 =
  'c732e6329268f1ee40f098f78fd86c674f3d30e603fcff9db50459fb01c5ee0a';

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function normalizePhoneDigits(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(-10);
  }
  return digits.slice(-10);
}

export function isOwnerAccount(user: {
  email?: string;
  phone?: string;
  localNumber?: string;
}): boolean {
  const envEmail = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  const envPhone = normalizePhoneDigits(process.env.OWNER_PHONE);

  const userEmail = (user.email || '').trim().toLowerCase();
  if (userEmail) {
    if (envEmail && userEmail === envEmail) return true;
    if (!envEmail && sha256(userEmail) === DEFAULT_OWNER_EMAIL_SHA256) return true;
  }

  const userPhoneDigits = normalizePhoneDigits(user.localNumber || user.phone);
  if (userPhoneDigits.length >= 10) {
    if (envPhone && userPhoneDigits === envPhone) return true;
    if (!envPhone && sha256(userPhoneDigits) === DEFAULT_OWNER_PHONE_SHA256) return true;
  }

  return false;
}

export const RELEASE_METADATA = {
  appName: 'SonuLucky',
  shortName: 'SonuLucky',
  packageId: 'com.sonulucky.app',
  versionName: '2.1.0',
  versionCode: 4,
  minSdkVersion: 24,
  targetSdkVersion: 35,
  displayMode: 'fullscreen',
  orientation: 'any',
  shortDescription:
    'Full-HD Movies, Background MP3 Music, Watch History, Live Match TV, Social & Private Vault in one fast app.',
  fullDescription: [
    'SonuLucky combines entertainment, background audio, and personal privacy in a lightweight, installable mobile experience designed for full-screen immersion.',
    '',
    'Key Sections Included:',
    '• Movies & Videos: Fast 1-second playback, adaptive Full HD / highest available quality fallback, clean HD posters, dual Left/Right rotate controls, pinch-to-zoom edge-to-edge full-screen with auto-hidden bars, auto-switch OFF, smart search, and YouTube channel/playlist sync.',
    '• MP3 Music Player: Continuous auto-next playback supporting 10,000+ virtualized tracks, offline cache + next-3 preload, and lock-screen background playback.',
    '• Saved & Watch History: Automatically records watched movies, videos, and songs with exact resume timestamps and instant cached loading.',
    '• Social & Chats: Private messaging, status updates, and calling controls.',
    '• Match TV: Live cricket match updates and streaming gateway.',
    '• Private Vault & Downloads: Protected personal notes/media vault and offline-ready PWA caching.',
    '• Persistent Mobile Login & Hardware Back: One-time mobile login (1-year persistent session), Hindi/English switching, optional voluntary PhonePe QR support inside Settings, and full Android hardware Back button navigation.',
    '',
    'Privacy & Safe Streaming:',
    '• Minimal permissions only (Internet, Network State, Media Playback, Wake Lock, and optional Media Read for user-selected files).',
    '• External media streams are played through standard embeddable gateways with clean fallback handling when a source restricts embedding.',
    '• Personal data stays private to your authenticated session and is never bundled into public release builds.',
  ].join('\n'),
  sections: [
    { id: 'movies', name: 'Movies & Videos', status: 'Locked (Full HD Adaptive + Rotate + Zoom + Auto-Switch OFF)' },
    { id: 'music', name: 'MP3 Music Player', status: 'Locked (Auto-Next + 10k+ Queue + Offline Cache)' },
    { id: 'history', name: 'Saved & Watch History', status: 'Locked (Auto-Save + 0ms Cached Resume)' },
    { id: 'social', name: 'Social, Chats & Calls', status: 'Ready (Private Messaging + Media)' },
    { id: 'matchtv', name: 'Match TV', status: 'Ready (Live Match Gateway)' },
    { id: 'vault', name: 'Private Vault', status: 'Ready (PIN-Protected Storage)' },
    { id: 'downloads', name: 'Downloads & Offline Cache', status: 'Ready (PWA Service Worker)' },
    { id: 'auth', name: 'Login, Back Button & Support QR', status: 'Locked (Persistent 1-Yr Session + Hardware Back)' },
  ],
  permissions: [
    { name: 'android.permission.INTERNET', reason: 'Stream movies, MP3 audio, match updates, and sync account data' },
    { name: 'android.permission.ACCESS_NETWORK_STATE', reason: 'Detect offline/online state and switch cleanly' },
    { name: 'android.permission.WAKE_LOCK', reason: 'Keep screen awake while watching movies in full-screen' },
    { name: 'android.permission.FOREGROUND_SERVICE', reason: 'Continue background MP3 playback when screen is off' },
    { name: 'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK', reason: 'Android 14+ media playback notification compliance' },
    { name: 'android.permission.READ_MEDIA_AUDIO', reason: 'Optional access only when picking local MP3 files' },
    { name: 'android.permission.READ_MEDIA_VIDEO', reason: 'Optional access only when sharing local videos' },
    { name: 'android.permission.READ_MEDIA_IMAGES', reason: 'Optional access only when picking profile DP or chat images' },
  ],
  freeStores: [
    {
      name: 'GitHub Releases (₹0 Free)',
      url: 'https://github.com/',
      note: 'Direct APK download link + automatic free APK build via included workflow',
    },
    {
      name: 'APKPure Developer Console (₹0 Free)',
      url: 'https://developer.apkpure.com/',
      note: 'Free APK submission with huge global Android audience',
    },
    {
      name: 'Uptodown Developers (₹0 Free)',
      url: 'https://www.uptodown.com/developers',
      note: 'Free store listing supporting direct signed APK uploads',
    },
    {
      name: 'Amazon Appstore (₹0 Free)',
      url: 'https://developer.amazon.com/apps-and-games',
      note: 'Free developer account for signed APK/AAB distribution',
    },
    {
      name: 'Samsung Galaxy Store (₹0 Free)',
      url: 'https://seller.samsungapps.com/',
      note: 'Free registration supporting signed Android APK packages',
    },
  ],
  icon512Path: '/pwa-512x512.png',
  iconMaskablePath: '/pwa-maskable-512x512.png',
  screenshots: [
    { label: 'Movies & Full-Screen Player', url: '/store-screenshots/01-movies.jpg', file: '01-movies.jpg' },
    { label: 'MP3 Music Background Player', url: '/store-screenshots/02-music.jpg', file: '02-music.jpg' },
    { label: 'Saved History, Vault & Match TV', url: '/store-screenshots/03-history-vault.jpg', file: '03-history-vault.jpg' },
  ],
  privacyPath: '/privacy.html',
  termsPath: '/terms.html',
};

export function sanitizePublicBaseUrl(raw?: string): string {
  const candidate = String(raw || '').trim().replace(/\/+$/, '');
  if (!candidate || !/^https?:\/\//i.test(candidate)) return '';
  // Never bake private auth-gated AI Studio preview URLs (ais-dev-*) into public store links or exports
  if (/\/\/ais-dev-/i.test(candidate)) return '';
  return candidate;
}

export function renderPrivacyPolicyText(): string {
  const updated = new Date().toISOString().slice(0, 10);
  return [
    `Privacy Policy — ${RELEASE_METADATA.appName}`,
    `Package ID: ${RELEASE_METADATA.packageId} | Version ${RELEASE_METADATA.versionName} (build ${RELEASE_METADATA.versionCode}) | Last updated: ${updated}`,
    '',
    `${RELEASE_METADATA.appName} respects your privacy. We collect only the minimum information required to sign you in, save your personal watch history and playlists, and provide messaging, vault, and playback features.`,
    '',
    '1. Information We Collect',
    '- Account Login: Mobile number (verified via OTP) or optional verified Google sign-in email, display name, and optional profile avatar.',
    '- User Activity: Watch history, playback resume timestamps, saved watchlist items, liked tracks, and synced channel/playlist links tied strictly to your authenticated session.',
    '- Private Vault & Messages: Stored securely per account and never exposed to other users or public release packages.',
    '',
    '2. How We Use Information',
    '- To authenticate your account and protect private settings and vault data.',
    '- To resume movies, videos, and MP3 tracks where you left off.',
    '- To deliver offline caching and installable app performance.',
    '- We do NOT sell your personal data to third-party advertisers.',
    '',
    '3. Android App Permissions',
    ...RELEASE_METADATA.permissions.map((p) => `- ${p.name}: ${p.reason}.`),
    '',
    '4. Third-Party Media & External Streams',
    `${RELEASE_METADATA.appName} plays publicly accessible, embeddable video and audio streams through standard gateway players. We do not re-host copyrighted third-party films on our servers. If an external video restricts embedded playback, the app provides clean fallback handling instead of bypassing provider restrictions.`,
    '',
    '5. Security & Data Deletion',
    'Sessions use signed HTTP-only tokens and encrypted HTTPS transport. Private API keys and owner release tools remain strictly server-side and are never included in client builds. You may clear your watch history directly inside the History tab or delete local data by logging out and uninstalling the app.',
  ].join('\n');
}

export function renderTermsText(): string {
  const updated = new Date().toISOString().slice(0, 10);
  return [
    `Terms of Service — ${RELEASE_METADATA.appName}`,
    `Package ID: ${RELEASE_METADATA.packageId} | Version ${RELEASE_METADATA.versionName} (build ${RELEASE_METADATA.versionCode}) | Last updated: ${updated}`,
    '',
    `By installing or using ${RELEASE_METADATA.appName}, you agree to these terms governing fair use, privacy, and external media playback.`,
    '',
    '1. Permitted Use',
    `You may use ${RELEASE_METADATA.appName} for personal entertainment, background MP3 listening, watch history tracking, messaging, and private vault storage in accordance with applicable laws.`,
    '',
    '2. External Media & Copyright Policy',
    '- Third-party videos, songs, and channels belong solely to their respective creators and platforms.',
    `- ${RELEASE_METADATA.appName} accesses content via standard embedded playback and never attempts to strip DRM or bypass copyright controls.`,
    '- Restricted or non-embeddable videos are skipped cleanly or shown with safe fallback options.',
    '',
    '3. Account Responsibility',
    'You are responsible for keeping your OTP verification codes, vault PIN, and account sessions confidential. Owner-only release and export controls are strictly restricted to the verified app owner.',
    '',
    '4. Updates & Availability',
    `Features, external streams, and catalog entries may change over time based on third-party availability. We may update these terms as new versions of ${RELEASE_METADATA.appName} are released.`,
  ].join('\n');
}

export function renderPrivacyPolicyHtml(baseUrl?: string): string {
  const updated = new Date().toISOString().slice(0, 10);
  const safeBase = baseUrl && /^https?:\/\//i.test(baseUrl) ? baseUrl.replace(/\/+$/, '') : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Privacy Policy — ${RELEASE_METADATA.appName}</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #090F1A; color: #E2E8F0; line-height: 1.65; }
    main { max-width: 780px; margin: 0 auto; padding: 32px 20px 64px; }
    h1 { font-size: 28px; color: #FFFFFF; margin-bottom: 6px; }
    h2 { font-size: 18px; color: #34D399; margin-top: 28px; margin-bottom: 8px; }
    .meta { color: #94A3B8; font-size: 13px; margin-bottom: 24px; }
    .card { background: #101829; border: 1px solid #1E293B; border-radius: 16px; padding: 18px 20px; margin: 16px 0; }
    ul { padding-left: 20px; }
    li { margin: 6px 0; }
    a { color: #38BDF8; text-decoration: none; }
    a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <main>
    <h1>Privacy Policy — ${RELEASE_METADATA.appName}</h1>
    <p class="meta">Package ID: <code>${RELEASE_METADATA.packageId}</code> · Version ${RELEASE_METADATA.versionName} · Last updated: ${updated}</p>

    <div class="card">
      <p>${RELEASE_METADATA.appName} respects your privacy. We collect only the minimum information required to sign you in, save your personal watch history and playlists, and provide messaging, vault, and playback features.</p>
    </div>

    <h2>1. Information We Collect</h2>
    <ul>
      <li><strong>Account Login:</strong> Mobile number (verified via OTP) or optional verified Google sign-in email, display name, and optional profile avatar.</li>
      <li><strong>User Activity:</strong> Watch history, playback resume timestamps, saved watchlist items, liked tracks, and synced channel/playlist links tied strictly to your authenticated session.</li>
      <li><strong>Private Vault &amp; Messages:</strong> Stored securely per account and never exposed to other users or public release packages.</li>
    </ul>

    <h2>2. How We Use Information</h2>
    <ul>
      <li>To authenticate your account and protect private settings and vault data.</li>
      <li>To resume movies, videos, and MP3 tracks where you left off.</li>
      <li>To deliver offline caching and installable app performance.</li>
      <li>We do <strong>not</strong> sell your personal data to third-party advertisers.</li>
    </ul>

    <h2>3. Android App Permissions</h2>
    <ul>
      ${RELEASE_METADATA.permissions
        .map((p) => `<li><code>${p.name}</code> — ${p.reason}.</li>`)
        .join('\n      ')}
    </ul>

    <h2>4. Third-Party Media &amp; External Streams</h2>
    <p>${RELEASE_METADATA.appName} plays publicly accessible, embeddable video and audio streams through standard gateway players. We do not re-host copyrighted third-party films on our servers. If an external video restricts embedded playback, the app provides clean fallback handling instead of bypassing provider restrictions.</p>

    <h2>5. Security &amp; Data Deletion</h2>
    <p>Sessions use signed HTTP-only tokens and encrypted HTTPS transport. Private API keys and owner release tools remain strictly server-side and are never included in client builds. You may clear your watch history directly inside the History tab or delete local data by logging out and uninstalling the app.</p>

    <p style="margin-top:32px;font-size:13px;color:#94A3B8;">
      See also: <a href="${safeBase}/terms">Terms of Service</a>${safeBase ? ` · <a href="${safeBase}/">Open ${RELEASE_METADATA.appName}</a>` : ''}
    </p>
  </main>
</body>
</html>`;
}

export function renderTermsHtml(baseUrl?: string): string {
  const updated = new Date().toISOString().slice(0, 10);
  const safeBase = baseUrl && /^https?:\/\//i.test(baseUrl) ? baseUrl.replace(/\/+$/, '') : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Terms of Service — ${RELEASE_METADATA.appName}</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #090F1A; color: #E2E8F0; line-height: 1.65; }
    main { max-width: 780px; margin: 0 auto; padding: 32px 20px 64px; }
    h1 { font-size: 28px; color: #FFFFFF; margin-bottom: 6px; }
    h2 { font-size: 18px; color: #34D399; margin-top: 28px; margin-bottom: 8px; }
    .meta { color: #94A3B8; font-size: 13px; margin-bottom: 24px; }
    .card { background: #101829; border: 1px solid #1E293B; border-radius: 16px; padding: 18px 20px; margin: 16px 0; }
    ul { padding-left: 20px; }
    li { margin: 6px 0; }
    a { color: #38BDF8; text-decoration: none; }
    a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <main>
    <h1>Terms of Service — ${RELEASE_METADATA.appName}</h1>
    <p class="meta">Package ID: <code>${RELEASE_METADATA.packageId}</code> · Version ${RELEASE_METADATA.versionName} · Last updated: ${updated}</p>

    <div class="card">
      <p>By installing or using ${RELEASE_METADATA.appName}, you agree to these terms governing fair use, privacy, and external media playback.</p>
    </div>

    <h2>1. Permitted Use</h2>
    <p>You may use ${RELEASE_METADATA.appName} for personal entertainment, background MP3 listening, watch history tracking, messaging, and private vault storage in accordance with applicable laws.</p>

    <h2>2. External Media &amp; Copyright Policy</h2>
    <ul>
      <li>Third-party videos, songs, and channels belong solely to their respective creators and platforms.</li>
      <li>${RELEASE_METADATA.appName} accesses content via standard embedded playback and never attempts to strip DRM or bypass copyright controls.</li>
      <li>Restricted or non-embeddable videos are skipped cleanly or shown with safe fallback options.</li>
    </ul>

    <h2>3. Account Responsibility</h2>
    <p>You are responsible for keeping your OTP verification codes, vault PIN, and account sessions confidential. Owner-only release and export controls are strictly restricted to the verified app owner.</p>

    <h2>4. Updates &amp; Availability</h2>
    <p>Features, external streams, and catalog entries may change over time based on third-party availability. We may update these terms as new versions of ${RELEASE_METADATA.appName} are released.</p>

    <p style="margin-top:32px;font-size:13px;color:#94A3B8;">
      See also: <a href="${safeBase ? `${safeBase}/privacy.html` : './privacy.html'}">Privacy Policy</a> · <a href="${safeBase ? `${safeBase}/` : './'}">Open ${RELEASE_METADATA.appName}</a>
    </p>
  </main>
</body>
</html>`;
}

// ---------------- PURE NODE.JS ZIP ARCHIVE BUILDER (no shell calls, no extra deps) ----------------

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  name: string;
  data: Buffer;
}

function createZipBuffer(entries: ZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const safeName = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    const nameBuf = Buffer.from(safeName, 'utf8');
    const uncompressed = entry.data;
    const compressed = zlib.deflateRawSync(uncompressed, { level: 6 });
    const checksum = crc32(uncompressed);

    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0); // local file signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    nameBuf.copy(localHeader, 30);

    localParts.push(localHeader, compressed);

    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0); // central dir signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + compressed.length;
  }

  const centralSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

const EXCLUDED_DIRS = new Set([
  'node_modules',
  'dist',
  'dev-dist',
  'data',
  '.git',
  '.aistudio',
  '.cache',
  'android',
  'ios',
]);

// Strict allowlist for uploaded attachments so old chat screenshots & old QR codes never bloat or leak into APK exports
const ALLOWED_AISTUDIO_ASSETS = new Set([
  'Screenshot_2026-12-25-21-52-24-150_com.miui.gallery-edit_5d539911.jpg',
  '1788446463786_97fed284.png',
]);

// Unused legacy design assets excluded from export ZIP to keep download crisp & safely under Cloud Run's 32 MB proxy limit
const EXCLUDED_UNUSED_SRC_IMAGES = new Set([
  'connect_app_icon_1795642401061.jpg',
  'movies_hero_banner_1795638000536.jpg',
  'sonulucky_app_icon_1795637999421.jpg',
  'sonulucky_store_hub_1798009076183.jpg',
  'sonulucky_store_movies_1798009058520.jpg',
  'sonulucky_store_music_1798009057930.jpg',
]);

function isSafeExportFile(relPath: string, mode: 'full' | 'lite' = 'full'): boolean {
  const norm = relPath.replace(/\\/g, '/');
  const base = path.posix.basename(norm);
  if (base === '.env' || (base.startsWith('.env.') && base !== '.env.example')) return false;
  if (/\.(key|pem|jks|keystore|p12|apk|aab|log)$/i.test(base)) return false;
  if (base === 'firebase-applet-config.json' || base === 'connect-db.json' || base === 'movie_engagement.json') {
    return false;
  }
  if (norm.startsWith('public/assets/aistudio/') && !ALLOWED_AISTUDIO_ASSETS.has(base)) {
    return false;
  }
  if (norm.startsWith('src/assets/images/') && EXCLUDED_UNUSED_SRC_IMAGES.has(base)) {
    return false;
  }
  // Avoid duplicating store-screenshots inside both public/ and android-release/
  if (norm.startsWith('public/store-screenshots/')) {
    return false;
  }
  // In lite mode, keep only the core app logo & clean QR image (skip ~20MB stadium backdrops)
  if (mode === 'lite') {
    if (norm.startsWith('src/assets/images/') && base !== 'connect_logo_full_1795642422501.jpg') {
      return false;
    }
    if (norm === 'public/assets/aistudio/1788446463786_97fed284.png') {
      return false;
    }
  }
  return true;
}

function collectDirectoryFiles(
  rootDir: string,
  relDir: string,
  entries: ZipEntry[],
  mode: 'full' | 'lite'
): void {
  const absDir = path.resolve(rootDir, relDir);
  if (!absDir.startsWith(rootDir + path.sep) && absDir !== rootDir) return;
  if (!fs.existsSync(absDir)) return;

  const list = fs.readdirSync(absDir, { withFileTypes: true });
  for (const item of list) {
    if (item.name.startsWith('.') && item.name !== '.env.example') continue;
    const itemRel = path.posix.join(relDir.replace(/\\/g, '/'), item.name);
    if (item.isDirectory()) {
      if (EXCLUDED_DIRS.has(item.name)) continue;
      collectDirectoryFiles(rootDir, itemRel, entries, mode);
    } else if (item.isFile() && isSafeExportFile(itemRel, mode)) {
      const absFile = path.resolve(rootDir, itemRel);
      if (!absFile.startsWith(rootDir + path.sep)) continue;
      const stat = fs.statSync(absFile);
      if (stat.size > 4 * 1024 * 1024) continue; // skip accidental huge binaries
      entries.push({
        name: `SonuLucky/${itemRel}`,
        data: fs.readFileSync(absFile),
      });
    }
  }
}

const MAX_CLOUD_RUN_ZIP_BYTES = 25 * 1024 * 1024;

export function buildCleanApkExportZip(
  publicBaseUrl?: string,
  requestedMode: 'full' | 'lite' = 'full'
): { buffer: Buffer; mode: 'full' | 'lite'; fileCount: number } {
  const rootDir = path.resolve(process.cwd());
  const safeHostUrl =
    sanitizePublicBaseUrl(publicBaseUrl) || 'https://your-public-domain.example';
  let parsedHost = 'your-public-domain.example';
  try {
    parsedHost = new URL(safeHostUrl).host;
  } catch {
    // keep fallback
  }

  const assemble = (mode: 'full' | 'lite'): { buffer: Buffer; fileCount: number } => {
    const entries: ZipEntry[] = [];

    // 1. Clean application source files (strictly excluding data/, secrets, .env, node_modules/, unused uploads)
    for (const folder of ['src', 'server', 'public']) {
      collectDirectoryFiles(rootDir, folder, entries, mode);
    }
    const rootFiles = [
      'index.html',
      'package.json',
      'tsconfig.json',
      'vite.config.ts',
      'server.ts',
    'metadata.json',
    'eslint.config.js',
    '.env.example',
  ];
  for (const fileName of rootFiles) {
    const abs = path.resolve(rootDir, fileName);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile() && isSafeExportFile(fileName)) {
      entries.push({
        name: `SonuLucky/${fileName}`,
        data: fs.readFileSync(abs),
      });
    }
  }

  // 2. Android / Capacitor / TWA APK-ready release kit
  const capacitorConfig = {
    appId: RELEASE_METADATA.packageId,
    appName: RELEASE_METADATA.appName,
    webDir: 'dist',
    bundledWebRuntime: false,
    server: {
      androidScheme: 'https',
    },
    android: {
      allowMixedContent: false,
      captureInput: true,
      webContentsDebuggingEnabled: false,
      backgroundColor: '#090F1A',
    },
    plugins: {
      StatusBar: {
        overlaysWebView: true,
        style: 'DARK',
        backgroundColor: '#000000',
      },
      SplashScreen: {
        launchAutoHide: true,
        backgroundColor: '#090F1A',
      },
    },
  };
  entries.push({
    name: 'SonuLucky/android-release/capacitor.config.json',
    data: Buffer.from(JSON.stringify(capacitorConfig, null, 2), 'utf8'),
  });

  const twaManifest = {
    packageId: RELEASE_METADATA.packageId,
    host: parsedHost,
    name: RELEASE_METADATA.appName,
    launcherName: RELEASE_METADATA.shortName,
    display: 'fullscreen',
    themeColor: '#090F1A',
    navigationColor: '#000000',
    navigationColorDark: '#000000',
    navigationDividerColor: '#000000',
    backgroundColor: '#090F1A',
    enableNotifications: false,
    startUrl: '/',
    iconUrl: `${safeHostUrl}/pwa-512x512.png`,
    maskableIconUrl: `${safeHostUrl}/pwa-maskable-512x512.png`,
    splashScreenFadeOutDuration: 250,
    signingKey: {
      path: './sonulucky-release.keystore',
      alias: 'sonulucky',
    },
    appVersionName: RELEASE_METADATA.versionName,
    appVersionCode: RELEASE_METADATA.versionCode,
    orientation: 'any',
    webManifestUrl: `${safeHostUrl}/manifest.webmanifest`,
    fullScopeUrl: `${safeHostUrl}/`,
    minSdkVersion: RELEASE_METADATA.minSdkVersion,
  };
  entries.push({
    name: 'SonuLucky/android-release/twa-manifest.json',
    data: Buffer.from(JSON.stringify(twaManifest, null, 2), 'utf8'),
  });

  const manifestPermissions = `<!-- Add inside <manifest> in android/app/src/main/AndroidManifest.xml -->
${RELEASE_METADATA.permissions.map((p) => `<uses-permission android:name="${p.name}" /> <!-- ${p.reason} -->`).join('\n')}

<!-- Inside <activity android:name=".MainActivity"> enable immersive sticky full-screen on rotation/zoom: -->
<!-- android:screenOrientation="fullSensor" -->
<!-- android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode" -->
<!-- WindowInsetsControllerCompat: hide(statusBars() | navigationBars()) with BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE -->
`;
  entries.push({
    name: 'SonuLucky/android-release/AndroidManifest.permissions.xml',
    data: Buffer.from(manifestPermissions, 'utf8'),
  });

  const storeListingMd = `# ${RELEASE_METADATA.appName} — Free APK Store Listing Kit

- **App Name:** ${RELEASE_METADATA.appName}
- **Package ID:** \`${RELEASE_METADATA.packageId}\`
- **Version Name:** ${RELEASE_METADATA.versionName}
- **Version Code:** ${RELEASE_METADATA.versionCode}
- **Display Mode:** Full-Screen Immersive Sticky (auto-hides clock, battery & bars)
- **Privacy Policy URL:** ${safeHostUrl}/privacy
- **Terms of Service URL:** ${safeHostUrl}/terms

## Store Assets Included
- Icon: \`android-release/icons/icon-512x512.png\` & \`icon-maskable-512x512.png\`
- Screenshots: \`android-release/screenshots/01-movies.jpg\`, \`02-music.jpg\`, \`03-history-vault.jpg\`

## Short Description
${RELEASE_METADATA.shortDescription}

## Full Description
${RELEASE_METADATA.fullDescription}

## Free Android APK Stores (Zero Play Store Fee)
${RELEASE_METADATA.freeStores.map((s) => `- **${s.name}**: ${s.url} — ${s.note}`).join('\n')}
`;
  entries.push({
    name: 'SonuLucky/android-release/STORE_LISTING.md',
    data: Buffer.from(storeListingMd, 'utf8'),
  });

  const buildGuideMd = `# Build Signed APK / AAB for ${RELEASE_METADATA.appName}

## Option 1 — Free GitHub Actions Build (No Android Studio Needed)
1. Upload this extracted \`SonuLucky\` folder to a private GitHub repository.
2. Open the **Actions** tab → run **Build SonuLucky Android APK**.
3. Download the generated **SonuLucky-debug.apk** directly from Artifacts to install and test on mobile.
4. For store uploads, add these repository Secrets (keep private!):
   - \`ANDROID_KEYSTORE_BASE64\` (base64 of your private \`.keystore\`)
   - \`ANDROID_KEYSTORE_PASSWORD\`
   - \`ANDROID_KEY_ALIAS\`
   - \`ANDROID_KEY_PASSWORD\`

## Option 2 — Create Your Private Release Keystore
\`\`\`bash
keytool -genkey -v -keystore sonulucky-release.keystore -alias sonulucky -keyalg RSA -keysize 2048 -validity 10000
\`\`\`
Keep \`sonulucky-release.keystore\` safe and NEVER commit it to a public repository.

## Option 3 — Local Capacitor Signed APK / AAB
\`\`\`bash
npm install
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "SonuLucky" "${RELEASE_METADATA.packageId}" --web-dir dist
npx cap add android
npx cap sync android
cd android && ./gradlew assembleRelease   # Signed .apk
# or ./gradlew bundleRelease               # Signed .aab
\`\`\`

## Option 4 — Bubblewrap TWA (Full-Screen Chrome Engine)
\`\`\`bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest=${safeHostUrl}/manifest.webmanifest
bubblewrap build
\`\`\`

## Server Environment Variables (.env — Never Share)
Copy \`.env.example\` to \`.env\` and configure:
- \`OWNER_EMAIL\` — your Gmail ID (unlocks private Release/Export settings)
- \`OWNER_PHONE\` — your mobile number (unlocks private Release/Export settings)
- \`GEMINI_API_KEY\` — optional server-side key (never prefixed with VITE_)
`;
  entries.push({
    name: 'SonuLucky/android-release/BUILD_SIGNED_APK.md',
    data: Buffer.from(buildGuideMd, 'utf8'),
  });

  entries.push({
    name: 'SonuLucky/android-release/privacy-policy.html',
    data: Buffer.from(renderPrivacyPolicyHtml(safeHostUrl), 'utf8'),
  });
  entries.push({
    name: 'SonuLucky/android-release/terms.html',
    data: Buffer.from(renderTermsHtml(safeHostUrl), 'utf8'),
  });

  // Copy 512x512 icons into android-release/icons/
  for (const icon of [
    { src: 'public/pwa-512x512.png', dest: 'SonuLucky/android-release/icons/icon-512x512.png' },
    {
      src: 'public/pwa-maskable-512x512.png',
      dest: 'SonuLucky/android-release/icons/icon-maskable-512x512.png',
    },
  ]) {
    const abs = path.resolve(rootDir, icon.src);
    if (fs.existsSync(abs)) {
      entries.push({ name: icon.dest, data: fs.readFileSync(abs) });
    }
  }

  // Copy clean store screenshots into android-release/screenshots/
  for (const shot of RELEASE_METADATA.screenshots) {
    const abs = path.resolve(rootDir, 'public/store-screenshots', shot.file);
    if (fs.existsSync(abs)) {
      entries.push({
        name: `SonuLucky/android-release/screenshots/${shot.file}`,
        data: fs.readFileSync(abs),
      });
    }
  }

  // 2b. Native Android MainActivity helper (hardware Back stack + immersive sticky full-screen)
  const mainActivitySnippet = `package ${RELEASE_METADATA.packageId};

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        enableImmersiveSticky();

        // Route Android hardware/gesture Back through SonuLucky's nested screen stack first
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    finish();
                    return;
                }
                webView.evaluateJavascript(
                    "(function(){ return window.__sonuluckyHandleBack ? !!window.__sonuluckyHandleBack() : false; })()",
                    result -> {
                        if (!"true".equals(result)) {
                            moveTaskToBack(true);
                        }
                    }
                );
            }
        });
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) enableImmersiveSticky();
    }

    private void enableImmersiveSticky() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }
}
`;
  entries.push({
    name: 'SonuLucky/android-release/MainActivity.snippet.java',
    data: Buffer.from(mainActivitySnippet, 'utf8'),
  });

  // 3. Free GitHub Actions workflow to build clean fresh signed APK & AAB (replaces old outputs every run)
  const ghWorkflow = `name: Build SonuLucky Signed APK & AAB

on:
  workflow_dispatch:
  push:
    branches: [ main ]

jobs:
  build-android:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Setup Java 17
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17

      - name: Clean old outputs & Build fresh Web App
        run: |
          rm -rf dist android/app/build/outputs
          npm install
          npm run build

      - name: Setup Fresh Capacitor Android Project
        run: |
          rm -rf android
          npm install --no-save @capacitor/core @capacitor/cli @capacitor/android
          cp android-release/capacitor.config.json capacitor.config.json
          npx cap add android
          mkdir -p android/app/src/main/java/com/sonulucky/app
          cp android-release/MainActivity.snippet.java android/app/src/main/java/com/sonulucky/app/MainActivity.java
          npx cap sync android

      - name: Set App Version (${RELEASE_METADATA.versionName} / build ${RELEASE_METADATA.versionCode})
        run: |
          sed -i 's/versionCode [0-9]\\+/versionCode ${RELEASE_METADATA.versionCode}/' android/app/build.gradle
          sed -i 's/versionName "[^"]*"/versionName "${RELEASE_METADATA.versionName}"/' android/app/build.gradle

      - name: Check Signing Keystore Secret
        id: keystore
        env:
          KEYSTORE_B64: \${{ secrets.ANDROID_KEYSTORE_BASE64 }}
        run: |
          if [ -n "$KEYSTORE_B64" ]; then
            echo "$KEYSTORE_B64" | base64 --decode > android/app/sonulucky-release.keystore
            echo "signed=true" >> "$GITHUB_OUTPUT"
          else
            echo "signed=false" >> "$GITHUB_OUTPUT"
          fi

      - name: Build Signed Release APK & AAB (when keystore secret is set)
        if: steps.keystore.outputs.signed == 'true'
        working-directory: android
        env:
          ANDROID_KEYSTORE_PASSWORD: \${{ secrets.ANDROID_KEYSTORE_PASSWORD }}
          ANDROID_KEY_ALIAS: \${{ secrets.ANDROID_KEY_ALIAS }}
          ANDROID_KEY_PASSWORD: \${{ secrets.ANDROID_KEY_PASSWORD }}
        run: |
          ./gradlew clean assembleRelease bundleRelease \\
            -Pandroid.injected.signing.store.file="$(pwd)/app/sonulucky-release.keystore" \\
            -Pandroid.injected.signing.store.password="$ANDROID_KEYSTORE_PASSWORD" \\
            -Pandroid.injected.signing.key.alias="$ANDROID_KEY_ALIAS" \\
            -Pandroid.injected.signing.key.password="$ANDROID_KEY_PASSWORD"

      - name: Upload Signed Release APK
        if: steps.keystore.outputs.signed == 'true'
        uses: actions/upload-artifact@v4
        with:
          name: SonuLucky-v${RELEASE_METADATA.versionName}-signed-release-apk
          path: android/app/build/outputs/apk/release/*.apk

      - name: Upload Signed Release AAB
        if: steps.keystore.outputs.signed == 'true'
        uses: actions/upload-artifact@v4
        with:
          name: SonuLucky-v${RELEASE_METADATA.versionName}-signed-release-aab
          path: android/app/build/outputs/bundle/release/*.aab

      - name: Build Fresh Installable Debug APK (when keystore secret is not yet set)
        if: steps.keystore.outputs.signed != 'true'
        working-directory: android
        run: ./gradlew clean assembleDebug

      - name: Upload Fresh Debug APK
        if: steps.keystore.outputs.signed != 'true'
        uses: actions/upload-artifact@v4
        with:
          name: SonuLucky-v${RELEASE_METADATA.versionName}-debug-apk
          path: android/app/build/outputs/apk/debug/app-debug.apk
`;
  entries.push({
    name: 'SonuLucky/.github/workflows/build-android-apk.yml',
    data: Buffer.from(ghWorkflow, 'utf8'),
  });

  // 4. Clean Root README
  const readme = `# ${RELEASE_METADATA.appName} (v${RELEASE_METADATA.versionName})

Clean, secret-free source export prepared for Android APK/AAB packaging and free app store release.

- **Package ID:** \`${RELEASE_METADATA.packageId}\`
- **Included Sections:** Movies, MP3 Music, Saved/History, Social & Chats, Match TV, Private Vault, Downloads/Offline, Login/Auth.
- **Store Assets:** \`android-release/icons/\` (512x512 PNG) & \`android-release/screenshots/\` (3 portrait screenshots).
- **Security:** No \`.env\`, private API keys, \`data/\`, user records, or signing keys are included in this archive.
- **Next Steps:** Open \`android-release/BUILD_SIGNED_APK.md\` and \`android-release/STORE_LISTING.md\`.
`;
  entries.push({
    name: 'SonuLucky/README_RELEASE.md',
    data: Buffer.from(readme, 'utf8'),
  });

    return { buffer: createZipBuffer(entries), fileCount: entries.length };
  };

  let result = assemble(requestedMode);
  let finalMode: 'full' | 'lite' = requestedMode;
  if (result.buffer.length > MAX_CLOUD_RUN_ZIP_BYTES && requestedMode === 'full') {
    result = assemble('lite');
    finalMode = 'lite';
  }
  return { buffer: result.buffer, mode: finalMode, fileCount: result.fileCount };
}
