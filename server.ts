import crypto from 'node:crypto';
import http from 'node:http';
import dns from 'node:dns';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import {
  addCallRecord,
  addMovieItem,
  addMusicTrack,
  addSocialComment,
  addVaultItem,
  appendMessageToChat,
  bulkAddGroupMembers,
  createChatThread,
  createSocialPost,
  createSocialStory24h,
  createStatusUpdate,
  deleteChatThread,
  deleteMovieItem,
  deleteMusicTrack,
  deleteSocialPost,
  deleteSocialStory24h,
  deleteStatusUpdate,
  deleteVaultItem,
  ensureDataDirs,
  exportAccountData,
  getGroupMembersPaginated,
  getMediaRecord,
  getOrCreateUserByEmail,
  getOrCreateUserByPhone,
  getSocialMonetizationSummary,
  getSocialUserProfile,
  getStorageStats,
  getUserByHandle,
  getUserById,
  getUserByPhone,
  getUserSettings,
  hideSocialPostForUser,
  incrementUpdateView,
  linkSocialBankAccount,
  listCallsForUser,
  listChatsForUser,
  listMoviesForUser,
  listMusicForUser,
  listRegisteredContacts,
  listSocialPosts,
  listSocialPostsWithGateway,
  listSocialStories24h,
  listSocialStoriesWithGateway,
  listUpdates,
  listVaultItems,
  lookupRegisteredContacts,
  normalizeCompactPhone,
  normalizePhone,
  recordSocialPostShare,
  recordSocialPostView,
  removeGroupMember,
  reportSocialPost,
  requestSocialPayout,
  runSocialProfileCheck,
  saveMediaBuffer,
  saveSearchedMusicTrack,
  setVaultPin,
  signToken,
  toggleFavoriteMusicTrack,
  toggleFollowSocialAuthor,
  toggleLikeSocialPost,
  toggleLikeSocialStory24h,
  toggleSaveSocialPost,
  toggleUpdateLike,
  updateChatLocationMessage,
  updateChatThread,
  updateMessageTranscript,
  updateUserProfile,
  updateUserSettings,
  verifyToken,
  verifyVaultPin,
  viewSocialStory24h,
  voteOnChatPoll,
} from './server/store.ts';
import {
  addMovieComment,
  addSyncedYouTubeSource,
  clearWatchHistory,
  deleteMovieComment,
  extractYouTubeIdFromInput,
  filterMoviesByStrictLanguage,
  findPlayableAlternative,
  getCachedMovieById,
  getMovieCatalog,
  getMovieCatalogPage,
  getUserMovieState,
  getWatchHistoryEntries,
  getYouTubeVideoDetails,
  isValidYouTubeId,
  listMovieComments,
  recordWatchHistoryEntry,
  removeSyncedYouTubeSource,
  removeWatchHistoryEntry,
  searchMoviesGatewayPage,
  searchYouTubeGateway,
  syncAllUserYouTubeSources,
  toggleUserMovieEngagement,
  type MovieGatewayCategory,
  type YouTubeMovieItem,
} from './server/services/youtubeMovies.ts';
import {
  GeminiQuotaError,
  analyzeImageMedia,
  askConnectAI,
  extractNumbersWithAI,
  fetchGroundedUpdates,
  searchRealMovieInfo,
  synthesizeSpeech,
  transcribeAudioBuffer,
} from './server/gemini.ts';
import {
  getBoxesWithCountsAsync,
  getCatalogForCategory,
  isValidCategoryBox,
  searchCatalogTracks,
  warmDefaultMusicBoxes,
} from './server/services/musicCatalog.ts';
import { createGatewayHlsUrl, getDailyMatches } from './server/services/liveMatches.ts';
import {
  RELEASE_METADATA,
  buildCleanApkExportZip,
  isOwnerAccount,
  renderPrivacyPolicyHtml,
  renderPrivacyPolicyText,
  renderTermsHtml,
  renderTermsText,
  sanitizePublicBaseUrl,
} from './server/services/exportPackage.ts';
import type { MusicTrack } from './src/types.ts';

ensureDataDirs();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '48mb' }));

const COOKIE_NAME = 'connect_session';
const LEGACY_COOKIE_NAME = 'sl_session';
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;
const MAX_ROOM_CALL_PARTICIPANTS = 10;

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

interface AuthedRequest extends Request {
  authUserId?: string;
  ownerVerified?: boolean;
}

function extractSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[COOKIE_NAME] ?? cookies[LEGACY_COOKIE_NAME] ?? null;
}

function checkCsrfForCookieMutation(req: Request): boolean {
  if (req.headers.authorization?.startsWith('Bearer ')) return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (!origin || !host) return false;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host === host;
  } catch {
    return false;
  }
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !checkCsrfForCookieMutation(req)) {
    res.status(403).json({ error: 'Cross-origin request rejected.' });
    return;
  }
  const token = extractSessionToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  const payload = verifyToken<{ userId: string; ownerVerified?: boolean }>(token);
  if (!payload?.userId) {
    clearSessionCookie(req, res);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  const user = getUserById(payload.userId);
  if (!user) {
    clearSessionCookie(req, res);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  req.authUserId = user.id;
  req.ownerVerified = Boolean(payload.ownerVerified);
  next();
}

function attachPublicUser<T extends { email?: string; phone?: string; localNumber?: string }>(
  user: T,
  ownerVerified: boolean
): T & { isOwner: boolean } {
  return {
    ...user,
    isOwner: Boolean(ownerVerified && isOwnerAccount(user)),
  };
}

function requireOwner(req: AuthedRequest, res: Response, next: NextFunction): void {
  const user = req.authUserId ? getUserById(req.authUserId) : null;
  if (!user || !req.ownerVerified || !isOwnerAccount(user)) {
    res.status(403).json({ error: 'Restricted to the verified app owner account.' });
    return;
  }
  next();
}

function isHttpsRequest(req: Request): boolean {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const attrs = isHttpsRequest(req)
    ? `Path=/; Max-Age=${ONE_YEAR_SECONDS}; HttpOnly; Secure; SameSite=None; Partitioned`
    : `Path=/; Max-Age=${ONE_YEAR_SECONDS}; HttpOnly; SameSite=Lax`;
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=${encodeURIComponent(token)}; ${attrs}`);
}

function clearSessionCookie(req: Request, res: Response): void {
  const attrs = isHttpsRequest(req)
    ? 'Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; Max-Age=0; HttpOnly; SameSite=Lax';
  res.setHeader('Set-Cookie', [
    `${COOKIE_NAME}=; ${attrs}`,
    `${LEGACY_COOKIE_NAME}=; ${attrs}`,
  ]);
}

function sendAiError(res: Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof GeminiQuotaError) {
    res.setHeader('Retry-After', String(err.retryAfterSeconds));
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      retryAfterSeconds: err.retryAfterSeconds,
    });
    return;
  }
  const msg = String((err as any)?.message || fallbackMessage);
  const low = msg.toLowerCase();
  if (low.includes('429') || low.includes('resource_exhausted') || low.includes('quota')) {
    res.setHeader('Retry-After', '30');
    res.status(429).json({
      error: 'AI service is temporarily busy (quota limit). Please wait a few seconds and retry.',
      code: 'QUOTA_EXCEEDED',
      retryAfterSeconds: 30,
    });
    return;
  }
  res.status(500).json({ error: msg });
}

// Active WebSocket user connections & Group Call Rooms (6–10 people)
const userSockets = new Map<string, Set<WebSocket>>();

interface RoomParticipant {
  userId: string;
  phone: string;
  displayName: string;
  avatarUrl: string;
  callType: 'voice' | 'video';
}

const callRooms = new Map<string, Map<string, RoomParticipant>>();

function broadcastToUser(userId: string, event: unknown): void {
  const sockets = userSockets.get(userId);
  if (!sockets) return;
  const payload = JSON.stringify(event);
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function broadcastToAll(event: unknown): void {
  const payload = JSON.stringify(event);
  for (const sockets of userSockets.values()) {
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }
}

function removeUserFromRooms(userId: string): void {
  for (const [roomId, members] of callRooms.entries()) {
    const leaving = members.get(userId);
    if (!leaving) continue;
    members.delete(userId);
    for (const peer of members.values()) {
      broadcastToUser(peer.userId, {
        type: 'call:room-peer-left',
        roomId,
        fromPhone: leaving.phone,
        fromName: leaving.displayName,
      });
    }
    if (members.size === 0) {
      callRooms.delete(roomId);
    }
  }
}

function getOnlinePhones(): string[] {
  const phones: string[] = [];
  for (const uid of userSockets.keys()) {
    const u = getUserById(uid);
    if (u) {
      const settings = getUserSettings(uid);
      if (settings.showOnlineStatus) {
        phones.push(u.phone);
      }
    }
  }
  return phones;
}

// ---------------- AUTH ROUTES (MOBILE NUMBER LOGIN + PERSISTENT 30-DAY SESSION) ----------------

const pendingPhoneOtps = new Map<string, { code: string; expiresAt: number; attempts: number }>();

function cleanupExpiredOtps(): void {
  const now = Date.now();
  for (const [k, v] of pendingPhoneOtps.entries()) {
    if (v.expiresAt <= now) pendingPhoneOtps.delete(k);
  }
}

app.post('/api/auth/phone/request-otp', (req: Request, res: Response) => {
  try {
    cleanupExpiredOtps();
    const dialCode = typeof req.body?.dialCode === 'string' ? req.body.dialCode.trim() : '+91';
    const localNumber = typeof req.body?.localNumber === 'string' ? req.body.localNumber.replace(/\D/g, '') : '';
    const cleanDial = dialCode.startsWith('+') ? dialCode.replace(/[^\d+]/g, '') : `+${dialCode.replace(/\D/g, '') || '91'}`;
    if (!localNumber || localNumber.length < 7 || localNumber.length > 14) {
      res.status(400).json({ error: 'Please enter a valid mobile number.' });
      return;
    }
    if (cleanDial === '+91' && (localNumber.length !== 10 || !/^[6-9]\d{9}$/.test(localNumber))) {
      res.status(400).json({ error: 'Enter a 10-digit Indian number starting with 6, 7, 8, or 9.' });
      return;
    }
    if (/^(\d)\1+$/.test(localNumber)) {
      res.status(400).json({ error: 'Please enter your real mobile number.' });
      return;
    }
    const key = `${cleanDial} ${localNumber}`;
    const code = String(crypto.randomInt(100000, 999999));
    pendingPhoneOtps.set(key, {
      code,
      expiresAt: Date.now() + 5 * 60 * 1000,
      attempts: 0,
    });
    res.json({
      ok: true,
      fullPhone: key,
      autoOtp: code,
      expiresInSec: 300,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not prepare verification code.' });
  }
});

app.post('/api/auth/phone/verify-otp', (req: Request, res: Response) => {
  try {
    cleanupExpiredOtps();
    const dialCode = typeof req.body?.dialCode === 'string' ? req.body.dialCode.trim() : '+91';
    const localNumber = typeof req.body?.localNumber === 'string' ? req.body.localNumber.replace(/\D/g, '') : '';
    const otp = typeof req.body?.otp === 'string' ? req.body.otp.replace(/\D/g, '') : '';
    const cleanDial = dialCode.startsWith('+') ? dialCode.replace(/[^\d+]/g, '') : `+${dialCode.replace(/\D/g, '') || '91'}`;
    const key = `${cleanDial} ${localNumber}`;

    const entry = pendingPhoneOtps.get(key);
    if (!entry) {
      res.status(400).json({ error: 'Verification code expired. Please request a new code.' });
      return;
    }
    entry.attempts += 1;
    if (entry.attempts > 5) {
      pendingPhoneOtps.delete(key);
      res.status(400).json({ error: 'Too many attempts. Please request a new code.' });
      return;
    }
    if (entry.code !== otp) {
      res.status(400).json({ error: 'Incorrect verification code. Please check and retry.' });
      return;
    }
    pendingPhoneOtps.delete(key);

    const result = getOrCreateUserByPhone({ dialCode: cleanDial, localNumber });
    if (result.error || !result.user) {
      res.status(400).json({ error: result.error || 'Could not sign in with this mobile number.' });
      return;
    }

    const token = signToken({
      userId: result.user.id,
      phone: result.user.phone,
      ownerVerified: true,
    });
    setSessionCookie(req, res, token);

    res.json({
      token,
      user: attachPublicUser(result.user, true),
      isNewUser: Boolean(result.isNewUser),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'OTP verification failed.' });
  }
});

app.post('/api/auth/phone', (req: Request, res: Response) => {
  try {
    const dialCode = typeof req.body?.dialCode === 'string' ? req.body.dialCode.trim() : '+91';
    const localNumber = typeof req.body?.localNumber === 'string' ? req.body.localNumber.trim() : '';
    const displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName.trim().slice(0, 80) : undefined;

    if (!localNumber) {
      res.status(400).json({ error: 'Please enter your mobile number.' });
      return;
    }

    const result = getOrCreateUserByPhone({ dialCode, localNumber, displayName });
    if (result.error || !result.user) {
      res.status(400).json({ error: result.error || 'Invalid mobile number.' });
      return;
    }

    const token = signToken({
      userId: result.user.id,
      phone: result.user.phone,
      ownerVerified: false,
    });
    setSessionCookie(req, res, token);

    res.json({
      token,
      user: attachPublicUser(result.user, false),
      isNewUser: Boolean(result.isNewUser),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Mobile number sign-in failed.' });
  }
});

let cachedFirebaseApiKey = '';
function getFirebaseWebApiKey(): string {
  if (cachedFirebaseApiKey) return cachedFirebaseApiKey;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
      cachedFirebaseApiKey = cfg.apiKey || '';
    }
  } catch {
    // ignore
  }
  return cachedFirebaseApiKey;
}

app.post('/api/auth/gmail', async (req: Request, res: Response) => {
  try {
    let email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    let displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName.trim().slice(0, 80) : undefined;
    let avatarUrl =
      typeof req.body?.avatarUrl === 'string' ? req.body.avatarUrl.trim().slice(0, 512) : undefined;
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    let authProvider: 'gmail' | 'google' = req.body?.authProvider === 'google' ? 'google' : 'gmail';

    let googleTokenVerified = false;
    if (idToken) {
      const apiKey = getFirebaseWebApiKey();
      if (apiKey) {
        const verifyResp = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
            signal: AbortSignal.timeout(6000),
          }
        );
        if (verifyResp.ok) {
          const data = (await verifyResp.json()) as {
            users?: Array<{ email?: string; displayName?: string; photoUrl?: string }>;
          };
          const fbUser = data.users?.[0];
          if (fbUser?.email) {
            email = fbUser.email.trim().toLowerCase();
            displayName = fbUser.displayName || displayName;
            avatarUrl = fbUser.photoUrl || avatarUrl;
            authProvider = 'google';
            googleTokenVerified = true;
          }
        }
      }
    }

    if (!email || !/^[^\s@]+@gmail\.com$/i.test(email)) {
      res.status(400).json({ error: 'Please enter a valid @gmail.com address.' });
      return;
    }

    const { user, isNewUser } = getOrCreateUserByEmail({
      email,
      displayName,
      avatarUrl,
      authProvider,
    });
    const token = signToken({
      userId: user.id,
      phone: user.phone,
      email: user.email,
      ownerVerified: googleTokenVerified,
    });
    setSessionCookie(req, res, token);

    res.json({
      token,
      user: attachPublicUser(user, googleTokenVerified),
      isNewUser,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gmail sign-in failed.' });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = getUserById(req.authUserId!);
  if (!user) {
    res.status(401).json({ error: 'User not found.' });
    return;
  }
  const ownerVerified = Boolean(req.ownerVerified);
  const token = signToken({
    userId: user.id,
    phone: user.phone,
    email: user.email,
    ownerVerified,
  });
  setSessionCookie(req, res, token);
  res.json({ user: attachPublicUser(user, ownerVerified), token });
});

app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName : undefined;
  const avatarUrl = typeof req.body?.avatarUrl === 'string' ? req.body.avatarUrl : undefined;
  if (
    avatarUrl &&
    !avatarUrl.startsWith('/api/media/') &&
    !avatarUrl.startsWith('/src/assets/') &&
    !avatarUrl.startsWith('/assets/aistudio/') &&
    !avatarUrl.startsWith('https://lh3.googleusercontent.com/')
  ) {
    res.status(400).json({ error: 'Invalid avatar URL.' });
    return;
  }
  const updated = updateUserProfile(req.authUserId!, { displayName, avatarUrl });
  if (!updated) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user: updated });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// ---------------- MEDIA UPLOAD & STREAMING ----------------

app.post('/api/media/upload', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : '';
    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
    if (!mimeType || !dataBase64) {
      res.status(400).json({ error: 'Missing media data or MIME type.' });
      return;
    }
    const cleanBase64 = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 24 * 1024 * 1024) {
      res.status(400).json({ error: 'Media size must be between 1 byte and 24 MB.' });
      return;
    }

    const record = await saveMediaBuffer(req.authUserId!, mimeType, buffer);
    res.json({
      id: record.id,
      url: `/api/media/${record.id}`,
      mimeType: record.mimeType,
      size: record.size,
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Media upload failed.' });
  }
});

app.get('/api/media/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const found = getMediaRecord(String(req.params.id));
  if (!found) {
    res.status(404).json({ error: 'Media not found.' });
    return;
  }

  const { record, filePath } = found;
  const stat = fs.statSync(filePath);
  const range = req.headers.range;

  res.setHeader('Content-Type', record.mimeType);
  res.setHeader('Accept-Ranges', 'bytes');

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    const chunksize = end - start + 1;
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
    res.setHeader('Content-Length', String(chunksize));
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', String(stat.size));
  fs.createReadStream(filePath).pipe(res);
});

// ---------------- REAL REGISTERED CONTACTS & DIRECTORY ----------------

app.get('/api/contacts/registered', requireAuth, (req: AuthedRequest, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const contacts = listRegisteredContacts(req.authUserId!, q);
  res.json({ contacts });
});

app.post('/api/contacts/lookup', requireAuth, (req: AuthedRequest, res: Response) => {
  const phones = Array.isArray(req.body?.phones)
    ? req.body.phones.filter((p: unknown): p is string => typeof p === 'string')
    : [];
  const contacts = lookupRegisteredContacts(phones);
  res.json({ contacts });
});

// ---------------- CHATS, LARGE GROUPS (100K) & NUMBER EXTRACTION ----------------

app.get('/api/presence', requireAuth, (_req: AuthedRequest, res: Response) => {
  res.json({ onlinePhones: getOnlinePhones() });
});

app.get('/api/chats', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ chats: listChatsForUser(req.authUserId!) });
});

app.post('/api/chats', requireAuth, (req: AuthedRequest, res: Response) => {
  const title = typeof req.body?.title === 'string' ? req.body.title : '';
  const peerPhone = typeof req.body?.peerPhone === 'string' ? req.body.peerPhone : '';
  const isGroup = Boolean(req.body?.isGroup);
  const memberPhones = Array.isArray(req.body?.memberPhones)
    ? req.body.memberPhones
        .filter((p: unknown): p is string => typeof p === 'string')
        .map((p: string) => (p.includes('@') || /^sl-/i.test(p.trim()) ? p.trim() : normalizeCompactPhone(p)))
    : undefined;

  if (!isGroup && !peerPhone.trim()) {
    res.status(400).json({ error: 'A registered Gmail ID, Account ID, or mobile number is required.' });
    return;
  }

  const result = createChatThread(req.authUserId!, {
    title,
    peerPhone: peerPhone || memberPhones?.[0] || '',
    isGroup,
    memberPhones,
  });

  if (result.error || !result.thread) {
    res.status(400).json({ error: result.error || 'Could not create chat.' });
    return;
  }

  res.json({ chat: result.thread });
});

app.get('/api/groups/:chatId/members', requireAuth, (req: AuthedRequest, res: Response) => {
  const page = parseInt(String(req.query.page ?? '1'), 10) || 1;
  const limit = parseInt(String(req.query.limit ?? '50'), 10) || 50;
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const data = getGroupMembersPaginated(req.authUserId!, String(req.params.chatId), page, limit, q);
  if (!data) {
    res.status(404).json({ error: 'Group not found.' });
    return;
  }
  res.json(data);
});

app.post('/api/groups/:chatId/members/bulk', requireAuth, (req: AuthedRequest, res: Response) => {
  const rawPhones = Array.isArray(req.body?.phones)
    ? req.body.phones.filter((p: unknown): p is string => typeof p === 'string')
    : [];
  if (rawPhones.length === 0) {
    res.status(400).json({ error: 'Provide at least one valid mobile number.' });
    return;
  }
  const strictRegistered = req.body?.strictRegistered !== false;
  const summary = bulkAddGroupMembers(req.authUserId!, String(req.params.chatId), rawPhones, {
    strictRegistered,
  });
  if (!summary) {
    res.status(404).json({ error: 'Group not found.' });
    return;
  }
  const updatedChats = listChatsForUser(req.authUserId!);
  const chat = updatedChats.find((c) => c.id === String(req.params.chatId));
  if (chat) {
    broadcastToUser(req.authUserId!, { type: 'chat:updated', chat });
  }
  res.json({ ...summary, chat });
});

app.delete('/api/groups/:chatId/members', requireAuth, (req: AuthedRequest, res: Response) => {
  const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
  if (!phone.trim()) {
    res.status(400).json({ error: 'Member phone number is required.' });
    return;
  }
  const result = removeGroupMember(req.authUserId!, String(req.params.chatId), phone);
  if (!result) {
    res.status(404).json({ error: 'Group not found.' });
    return;
  }
  res.json(result);
});

app.patch('/api/chats/:chatId', requireAuth, (req: AuthedRequest, res: Response) => {
  const chatId = String(req.params.chatId);
  const result = updateChatThread(req.authUserId!, chatId, {
    isFavourite: typeof req.body?.isFavourite === 'boolean' ? req.body.isFavourite : undefined,
    unreadCount: typeof req.body?.unreadCount === 'number' ? req.body.unreadCount : undefined,
    title: typeof req.body?.title === 'string' ? req.body.title : undefined,
  });
  if (!result) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }
  if (result.readReceiptUpdate) {
    broadcastToUser(result.readReceiptUpdate.senderUserId, {
      type: 'chat:updated',
      chat: result.readReceiptUpdate.senderThread,
    });
  }
  res.json({ chat: result.chat });
});

app.delete('/api/chats/:chatId', requireAuth, (req: AuthedRequest, res: Response) => {
  const ok = deleteChatThread(req.authUserId!, String(req.params.chatId));
  if (!ok) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/chats/:chatId/messages', requireAuth, (req: AuthedRequest, res: Response) => {
  const chatId = String(req.params.chatId);
  const text = typeof req.body?.text === 'string' ? req.body.text : '';
  const allowedMediaTypes = ['text', 'image', 'audio', 'video', 'location', 'contact', 'call_recording', 'poll'];
  const mediaType = allowedMediaTypes.includes(req.body?.mediaType)
    ? (req.body.mediaType as 'text' | 'image' | 'audio' | 'video' | 'location' | 'contact' | 'call_recording' | 'poll')
    : 'text';
  const mediaUrl = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl : undefined;
  const mediaName = typeof req.body?.mediaName === 'string' ? req.body.mediaName : undefined;
  const location = req.body?.location && typeof req.body.location === 'object' ? req.body.location : undefined;
  const contactCard =
    req.body?.contactCard && typeof req.body.contactCard === 'object' ? req.body.contactCard : undefined;
  const rawPoll = req.body?.poll && typeof req.body.poll === 'object' ? req.body.poll : undefined;
  const poll =
    rawPoll && typeof rawPoll.question === 'string' && Array.isArray(rawPoll.options)
      ? {
          question: String(rawPoll.question).trim().slice(0, 240),
          allowMultiple: Boolean(rawPoll.allowMultiple),
          options: rawPoll.options
            .map((o: any, idx: number) => ({
              id: typeof o?.id === 'string' ? o.id.slice(0, 32) : `opt_${idx + 1}`,
              text: String(typeof o === 'string' ? o : o?.text || '').trim().slice(0, 120),
              votes: [] as string[],
            }))
            .filter((o: { text: string }) => o.text.length > 0)
            .slice(0, 8),
        }
      : undefined;
  const transcript = typeof req.body?.transcript === 'string' ? req.body.transcript : undefined;
  const aiAnalysis = typeof req.body?.aiAnalysis === 'string' ? req.body.aiAnalysis : undefined;

  if (!text.trim() && !mediaUrl && !location && !contactCard && !(poll && poll.question && poll.options.length >= 2)) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  const result = appendMessageToChat(
    req.authUserId!,
    chatId,
    {
      text: mediaType === 'poll' && poll ? poll.question : text,
      mediaType,
      mediaUrl,
      mediaName,
      location,
      contactCard,
      poll,
      transcript,
      aiAnalysis,
    },
    (peerUid) => (userSockets.get(peerUid)?.size ?? 0) > 0
  );

  if (!result) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }

  broadcastToUser(req.authUserId!, { type: 'chat:updated', chat: result.senderThread });
  if (result.deliveredPeerUserId && result.peerThread) {
    broadcastToUser(result.deliveredPeerUserId, { type: 'chat:updated', chat: result.peerThread });
  }

  res.json({ chat: result.senderThread, message: result.newMessage });
});

app.post('/api/chats/:chatId/messages/:messageId/vote', requireAuth, (req: AuthedRequest, res: Response) => {
  const chatId = String(req.params.chatId);
  const messageId = String(req.params.messageId);
  const optionId = typeof req.body?.optionId === 'string' ? req.body.optionId : '';
  if (!optionId) {
    res.status(400).json({ error: 'Option ID required.' });
    return;
  }
  const result = voteOnChatPoll(req.authUserId!, chatId, messageId, optionId);
  if (!result) {
    res.status(404).json({ error: 'Poll not found.' });
    return;
  }
  broadcastToUser(req.authUserId!, { type: 'chat:updated', chat: result.chat });
  res.json(result);
});

app.patch('/api/chats/:chatId/messages/:messageId/location', requireAuth, (req: AuthedRequest, res: Response) => {
  const chatId = String(req.params.chatId);
  const messageId = String(req.params.messageId);
  const location = req.body?.location;
  if (!location || typeof location.lat !== 'number' || typeof location.lng !== 'number') {
    res.status(400).json({ error: 'Valid coordinates are required.' });
    return;
  }
  const result = updateChatLocationMessage(req.authUserId!, chatId, messageId, location);
  if (!result) {
    res.status(404).json({ error: 'Location message not found.' });
    return;
  }
  broadcastToUser(req.authUserId!, { type: 'chat:updated', chat: result.senderThread });
  if (result.deliveredPeerUserId && result.peerThread) {
    broadcastToUser(result.deliveredPeerUserId, { type: 'chat:updated', chat: result.peerThread });
  }
  res.json({ chat: result.senderThread });
});

app.post('/api/extract-numbers', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : undefined;
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : undefined;
    if (!text.trim() && !imageBase64) {
      res.status(400).json({ error: 'Paste text or upload a photo containing phone numbers.' });
      return;
    }
    const cleanImg = imageBase64?.includes(',') ? imageBase64.split(',')[1] : imageBase64;
    const rawNumbers = await extractNumbersWithAI(req.authUserId!, text, cleanImg, mimeType);
    const lookup = lookupRegisteredContacts(rawNumbers.map((n) => n.phone));
    const lookupMap = new Map(lookup.map((item) => [item.phone, item]));
    const numbers = rawNumbers.map((n) => {
      const reg = lookupMap.get(n.phone);
      return {
        ...n,
        isRegistered: Boolean(reg?.isRegistered),
        registeredName: reg?.isRegistered ? reg.displayName : undefined,
      };
    });
    res.json({ numbers });
  } catch (err) {
    sendAiError(res, err, 'Failed to extract real mobile numbers.');
  }
});

// ---------------- LOCATION & AUTO PIN CODE SYSTEM (CACHED + FALLBACK) ----------------

const geoCache = new Map<string, { value: any; expiresAt: number }>();

function getGeoCached<T>(key: string): T | null {
  const hit = geoCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    geoCache.delete(key);
    return null;
  }
  return hit.value as T;
}

function setGeoCached(key: string, value: unknown, ttlMs = 30 * 60_000): void {
  if (geoCache.size > 300) {
    const first = geoCache.keys().next().value;
    if (first) geoCache.delete(first);
  }
  geoCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function lookupIndiaPostPin(areaOrCity: string): Promise<string> {
  const clean = areaOrCity.trim();
  if (!clean) return '';
  try {
    const resp = await fetch(`https://api.postalpincode.in/postoffice/${encodeURIComponent(clean)}`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) return '';
    const data = (await resp.json()) as Array<{ Status?: string; PostOffice?: Array<{ Pincode?: string }> }>;
    const first = data?.[0]?.PostOffice?.[0]?.Pincode;
    return first && /^\d{6}$/.test(first) ? first : '';
  } catch {
    return '';
  }
}

function extractSixDigitPin(text: string): string {
  const match = text.match(/\b([1-9]\d{5})\b/);
  return match ? match[1] : '';
}

async function resolveCoordinatesToLocation(lat: number, lng: number) {
  const cacheKey = `rev:${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = getGeoCached<{
    lat: number;
    lng: number;
    address: string;
    area: string;
    city: string;
    state: string;
    country: string;
    pinCode: string;
  }>(cacheKey);
  if (cached) return cached;

  let area = '';
  let city = '';
  let state = '';
  let country = '';
  let pinCode = '';
  let address = '';

  // Primary: OpenStreetMap Nominatim
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'ConnectApp/1.0 (support@connect.messaging)', 'Accept-Language': 'en' },
      signal: AbortSignal.timeout(5500),
    });
    if (resp.ok) {
      const data = (await resp.json()) as {
        display_name?: string;
        address?: Record<string, string>;
      };
      const addr = data.address || {};
      area =
        addr.suburb ||
        addr.neighbourhood ||
        addr.village ||
        addr.town ||
        addr.city_district ||
        addr.road ||
        '';
      city = addr.city || addr.town || addr.state_district || addr.county || '';
      state = addr.state || '';
      country = addr.country || '';
      pinCode = addr.postcode || extractSixDigitPin(data.display_name || '');
      address = data.display_name || '';
    }
  } catch {
    // fall through to secondary geocoder
  }

  // Secondary resilient fallback: BigDataCloud free reverse geocode
  if (!area && !city) {
    try {
      const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`;
      const resp = await fetch(bdcUrl, { signal: AbortSignal.timeout(4500) });
      if (resp.ok) {
        const bdc = (await resp.json()) as {
          locality?: string;
          city?: string;
          principalSubdivision?: string;
          countryName?: string;
          postcode?: string;
        };
        area = bdc.locality || '';
        city = bdc.city || bdc.locality || '';
        state = bdc.principalSubdivision || '';
        country = bdc.countryName || '';
        pinCode = pinCode || bdc.postcode || '';
      }
    } catch {
      // ignore fallback failure
    }
  }

  if (!pinCode && (area || city)) {
    pinCode = await lookupIndiaPostPin(area) || (await lookupIndiaPostPin(city));
  }

  const payload = {
    lat,
    lng,
    address:
      address ||
      [area, city, state, pinCode, country].filter(Boolean).join(', ') ||
      `Location (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
    area,
    city,
    state,
    country,
    pinCode: pinCode || '000000',
  };
  setGeoCached(cacheKey, payload);
  return payload;
}

app.get('/api/location/reverse', requireAuth, async (req: AuthedRequest, res: Response) => {
  const lat = parseFloat(String(req.query.lat ?? ''));
  const lng = parseFloat(String(req.query.lng ?? ''));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    res.status(400).json({ error: 'Valid latitude and longitude are required.' });
    return;
  }

  try {
    const payload = await resolveCoordinatesToLocation(lat, lng);
    res.json(payload);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Could not resolve location address and pin code.' });
  }
});

app.get('/api/location/ip', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const rawIp = forwarded || req.ip || '';
    const isPrivateOrLocal =
      !rawIp ||
      rawIp === '::1' ||
      rawIp.startsWith('127.') ||
      rawIp.startsWith('10.') ||
      rawIp.startsWith('192.168.') ||
      rawIp.startsWith('::ffff:127.') ||
      rawIp.startsWith('fc') ||
      rawIp.startsWith('fd');
    const targetIp = isPrivateOrLocal ? '' : rawIp.replace(/^::ffff:/, '');

    const cacheKey = `iploc:${targetIp || 'self'}`;
    const cached = getGeoCached<Record<string, unknown>>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    let lat: number | null = null;
    let lng: number | null = null;
    let cityHint = '';
    let stateHint = '';
    let countryHint = '';
    let pinHint = '';

    // Provider 1: ipwho.is
    try {
      const url = targetIp ? `https://ipwho.is/${encodeURIComponent(targetIp)}` : 'https://ipwho.is/';
      const resp = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (resp.ok) {
        const d = (await resp.json()) as {
          success?: boolean;
          latitude?: number;
          longitude?: number;
          city?: string;
          region?: string;
          country?: string;
          postal?: string;
        };
        if (d.success !== false && typeof d.latitude === 'number' && typeof d.longitude === 'number') {
          lat = d.latitude;
          lng = d.longitude;
          cityHint = d.city || '';
          stateHint = d.region || '';
          countryHint = d.country || '';
          pinHint = d.postal || '';
        }
      }
    } catch {
      // try provider 2
    }

    // Provider 2: ipapi.co
    if (lat === null || lng === null) {
      try {
        const url = targetIp
          ? `https://ipapi.co/${encodeURIComponent(targetIp)}/json/`
          : 'https://ipapi.co/json/';
        const resp = await fetch(url, {
          headers: { 'User-Agent': 'ConnectApp/1.0' },
          signal: AbortSignal.timeout(4500),
        });
        if (resp.ok) {
          const d = (await resp.json()) as {
            latitude?: number;
            longitude?: number;
            city?: string;
            region?: string;
            country_name?: string;
            postal?: string;
          };
          if (typeof d.latitude === 'number' && typeof d.longitude === 'number') {
            lat = d.latitude;
            lng = d.longitude;
            cityHint = d.city || '';
            stateHint = d.region || '';
            countryHint = d.country_name || '';
            pinHint = d.postal || '';
          }
        }
      } catch {
        // ignore fallback error
      }
    }

    if (lat === null || lng === null) {
      res.status(502).json({ error: 'Network location lookup unavailable. Search your area or PIN code manually.' });
      return;
    }

    const resolved = await resolveCoordinatesToLocation(lat, lng);
    const finalPin =
      resolved.pinCode && resolved.pinCode !== '000000'
        ? resolved.pinCode
        : pinHint || (await lookupIndiaPostPin(resolved.area || resolved.city || cityHint)) || '000000';

    const result = {
      ...resolved,
      city: resolved.city || cityHint,
      state: resolved.state || stateHint,
      country: resolved.country || countryHint,
      pinCode: finalPin,
      source: 'network',
    };
    setGeoCached(cacheKey, result, 10 * 60_000);
    res.json(result);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Could not detect network location.' });
  }
});

app.get('/api/location/search', requireAuth, async (req: AuthedRequest, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    res.json({ results: [] });
    return;
  }

  const cacheKey = `search:${q.toLowerCase()}`;
  const cached = getGeoCached<{ results: any[] }>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    if (/^\d{6}$/.test(q)) {
      const [pinResp, osmResp] = await Promise.all([
        fetch(`https://api.postalpincode.in/pincode/${q}`, { signal: AbortSignal.timeout(4500) }).catch(() => null),
        fetch(
          `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&postalcode=${q}&countrycodes=in`,
          {
            headers: { 'User-Agent': 'ConnectApp/1.0 (support@connect.messaging)', 'Accept-Language': 'en' },
            signal: AbortSignal.timeout(5500),
          }
        ).catch(() => null),
      ]);

      const osmList = osmResp && osmResp.ok ? ((await osmResp.json()) as any[]) : [];
      const pinData = pinResp && pinResp.ok ? ((await pinResp.json()) as any[]) : [];
      const postOffices: any[] = pinData?.[0]?.PostOffice || [];

      if (osmList.length > 0) {
        const mapped = osmList.map((item, idx) => {
          const po = postOffices[idx] || postOffices[0];
          const addr = item.address || {};
          const area = po?.Name || addr.suburb || addr.village || addr.town || '';
          const city = po?.District || addr.city || addr.state_district || '';
          const state = po?.State || addr.state || '';
          return {
            lat: parseFloat(item.lat),
            lng: parseFloat(item.lon),
            address: item.display_name || `${area}, ${city}, ${state} - ${q}`,
            area,
            city,
            state,
            pinCode: q,
          };
        });
        setGeoCached(cacheKey, { results: mapped }, 20 * 60_000);
        res.json({ results: mapped });
        return;
      }

      if (postOffices.length > 0) {
        const po = postOffices[0];
        const fallbackOsm = await fetch(
          `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&q=${encodeURIComponent(
            `${po.Name}, ${po.District}, ${po.State}, India`
          )}`,
          {
            headers: { 'User-Agent': 'ConnectApp/1.0 (support@connect.messaging)' },
            signal: AbortSignal.timeout(4500),
          }
        ).catch(() => null);
        const fbJson = fallbackOsm && fallbackOsm.ok ? ((await fallbackOsm.json()) as any[]) : [];
        const first = fbJson[0];
        const mapped = postOffices.slice(0, 5).map((office) => ({
          lat: first ? parseFloat(first.lat) : 28.6139,
          lng: first ? parseFloat(first.lon) : 77.209,
          address: `${office.Name}, ${office.Block || office.District}, ${office.State}, India - ${q}`,
          area: office.Name,
          city: office.District,
          state: office.State,
          pinCode: q,
        }));
        setGeoCached(cacheKey, { results: mapped }, 20 * 60_000);
        res.json({ results: mapped });
        return;
      }
    }

    const searchUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&q=${encodeURIComponent(q)}`;
    const resp = await fetch(searchUrl, {
      headers: { 'User-Agent': 'ConnectApp/1.0 (support@connect.messaging)', 'Accept-Language': 'en' },
      signal: AbortSignal.timeout(6000),
    });
    if (!resp.ok) throw new Error('Location search failed');
    const list = (await resp.json()) as Array<{
      lat: string;
      lon: string;
      display_name: string;
      address?: Record<string, string>;
    }>;

    const results = await Promise.all(
      list.map(async (item) => {
        const addr = item.address || {};
        const area =
          addr.suburb ||
          addr.neighbourhood ||
          addr.village ||
          addr.town ||
          addr.city_district ||
          addr.road ||
          '';
        const city = addr.city || addr.town || addr.state_district || addr.county || '';
        const state = addr.state || '';
        let pinCode = addr.postcode || '';
        if (!pinCode && (area || city)) {
          pinCode = await lookupIndiaPostPin(area || city);
        }
        return {
          lat: parseFloat(item.lat),
          lng: parseFloat(item.lon),
          address: item.display_name,
          area,
          city,
          state,
          pinCode: pinCode || '',
        };
      })
    );

    setGeoCached(cacheKey, { results }, 20 * 60_000);
    res.json({ results });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Area search failed.' });
  }
});

// ---------------- UPDATES (48-HOUR / 2 DIN RULE + EXPLICIT LIVE SEARCH) ----------------

app.get('/api/updates', requireAuth, (_req: AuthedRequest, res: Response) => {
  res.json({ updates: listUpdates() });
});

app.post('/api/updates', requireAuth, (req: AuthedRequest, res: Response) => {
  const caption = typeof req.body?.caption === 'string' ? req.body.caption : '';
  const mediaUrl = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl : undefined;
  const mediaType = ['text', 'image', 'video'].includes(req.body?.mediaType)
    ? (req.body.mediaType as 'text' | 'image' | 'video')
    : mediaUrl
      ? 'image'
      : 'text';
  const bgColor = typeof req.body?.bgColor === 'string' ? req.body.bgColor : undefined;
  const rawMusic = req.body?.music && typeof req.body.music === 'object' ? req.body.music : undefined;
  const music =
    rawMusic && typeof rawMusic.title === 'string' && typeof rawMusic.audioUrl === 'string'
      ? {
          id: typeof rawMusic.id === 'string' ? rawMusic.id : `trk_${Date.now()}`,
          title: rawMusic.title,
          artist: typeof rawMusic.artist === 'string' ? rawMusic.artist : 'Unknown Artist',
          artworkUrl: typeof rawMusic.artworkUrl === 'string' ? rawMusic.artworkUrl : undefined,
          audioUrl: rawMusic.audioUrl,
          language: typeof rawMusic.language === 'string' ? rawMusic.language : undefined,
          durationSec: typeof rawMusic.durationSec === 'number' ? rawMusic.durationSec : undefined,
          trimStartSec: typeof rawMusic.trimStartSec === 'number' ? rawMusic.trimStartSec : undefined,
          trimEndSec: typeof rawMusic.trimEndSec === 'number' ? rawMusic.trimEndSec : undefined,
          sourceProvider:
            typeof rawMusic.sourceProvider === 'string' ? rawMusic.sourceProvider : undefined,
        }
      : undefined;

  if (!caption.trim() && !mediaUrl) {
    res.status(400).json({ error: 'Add a caption, photo, or video to post an update.' });
    return;
  }
  const update = createStatusUpdate(req.authUserId!, {
    caption: caption || (mediaType === 'video' ? 'Video status' : 'Photo status'),
    mediaType,
    mediaUrl,
    bgColor,
    music,
  });
  if (update) {
    broadcastToAll({ type: 'updates:changed', update });
  }
  res.json({ update });
});

app.post('/api/updates/:id/view', requireAuth, (req: AuthedRequest, res: Response) => {
  const update = incrementUpdateView(String(req.params.id));
  if (!update) {
    res.status(404).json({ error: 'Update not found.' });
    return;
  }
  res.json({ update });
});

app.post('/api/updates/:id/like', requireAuth, (req: AuthedRequest, res: Response) => {
  const update = toggleUpdateLike(req.authUserId!, String(req.params.id));
  if (!update) {
    res.status(404).json({ error: 'Update not found.' });
    return;
  }
  broadcastToAll({ type: 'updates:changed', update });
  res.json({ update });
});

app.delete('/api/updates/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const ok = deleteStatusUpdate(req.authUserId!, String(req.params.id));
  if (!ok) {
    res.status(404).json({ error: 'Status not found or unauthorized.' });
    return;
  }
  broadcastToAll({ type: 'updates:changed' });
  res.json({ ok: true });
});

app.get('/api/updates/trending', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const topic =
      typeof req.query.topic === 'string' && req.query.topic.trim()
        ? req.query.topic.trim()
        : 'India Tech & Cricket News';
    const data = await fetchGroundedUpdates(req.authUserId!, topic);
    res.json(data);
  } catch (err) {
    sendAiError(res, err, 'Failed to load live updates.');
  }
});

// ---------------- MUSIC (FULL-LENGTH CATEGORY BOXES + FAST SEARCH + SAVED SEARCHES + FAVORITES) ----------------

app.get('/api/music/boxes', requireAuth, async (_req: AuthedRequest, res: Response) => {
  const boxes = await getBoxesWithCountsAsync();
  res.json({ boxes });
});

app.get('/api/music/catalog', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const rawCat = typeof req.query.category === 'string' ? req.query.category.trim() : 'Heart';
    const category = isValidCategoryBox(rawCat) ? rawCat : 'Heart';
    const pageRaw = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
    const result = await getCatalogForCategory(category, page);
    res.json({
      category,
      tracks: result.tracks,
      total: result.tracks.length,
      totalAvailable: result.totalAvailable,
      hasMore: result.hasMore,
      page,
    });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Unable to load music box right now.' });
  }
});

app.get('/api/music/search', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const pageRaw = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
    if (!q) {
      res.json({ query: '', tracks: [], total: 0, totalAvailable: 0, hasMore: false, page: 1 });
      return;
    }
    const langHint =
      typeof req.query.language === 'string' && isValidCategoryBox(req.query.language)
        ? req.query.language
        : 'Hindi';
    const result = await searchCatalogTracks(q, langHint, page);
    res.json({
      query: q,
      tracks: result.tracks,
      total: result.tracks.length,
      totalAvailable: result.totalAvailable,
      indexedTotal: result.indexedTotal,
      hasMore: result.hasMore,
      page,
    });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Music search failed.' });
  }
});

// ---------------- LIVE MATCH (DAILY BIG, SMALL, IPL, MEN'S & WOMEN'S MATCHES + HINDI) ----------------

app.get('/api/matches/daily', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const matches = await getDailyMatches(forceRefresh);
    res.json({ matches, updatedAt: new Date().toISOString() });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Unable to load daily live matches.' });
  }
});

const safeHostCache = new Map<string, { ok: boolean; expiresAt: number }>();

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '');
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    const low = clean.toLowerCase();
    return (
      low === '::1' ||
      low === '::' ||
      low.startsWith('fc') ||
      low.startsWith('fd') ||
      low.startsWith('fe80:')
    );
  }
  return true;
}

async function isSafePublicHttpsUrl(rawUrl: string): Promise<boolean> {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost')
    ) {
      return false;
    }
    if (net.isIP(host)) {
      return !isPrivateOrReservedIp(host);
    }
    const cached = safeHostCache.get(host);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.ok;
    }
    const records = await dns.promises.lookup(host, { all: true });
    const ok = records.length > 0 && records.every((r) => !isPrivateOrReservedIp(r.address));
    if (safeHostCache.size > 500) safeHostCache.clear();
    safeHostCache.set(host, { ok, expiresAt: Date.now() + 5 * 60_000 });
    return ok;
  } catch {
    return false;
  }
}

function rewriteHlsPlaylist(content: string, baseUrl: string): string {
  const wrapUrl = (rawRef: string): string => {
    try {
      const resolved = new URL(rawRef, baseUrl).toString();
      if (!resolved.startsWith('https://')) return rawRef;
      return createGatewayHlsUrl(resolved);
    } catch {
      return rawRef;
    }
  };

  return content
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        if (
          trimmed.startsWith('#EXT-X-KEY') ||
          trimmed.startsWith('#EXT-X-MAP') ||
          trimmed.startsWith('#EXT-X-MEDIA') ||
          trimmed.startsWith('#EXT-X-I-FRAME-STREAM-INF')
        ) {
          return line.replace(/URI="([^"]+)"/g, (_m, uri) => `URI="${wrapUrl(uri)}"`);
        }
        return line;
      }
      return wrapUrl(trimmed);
    })
    .join('\n');
}

app.options('/api/matches/hls-gateway', (_req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.status(204).end();
});

app.get('/api/matches/hls-gateway', async (req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Content-Type');

  const token = typeof req.query.t === 'string' ? req.query.t : '';
  const decoded = verifyToken<{ scope?: string; url?: string }>(token);
  if (!decoded || decoded.scope !== 'hls' || typeof decoded.url !== 'string') {
    res.status(403).json({ error: 'Invalid or expired live stream token.' });
    return;
  }

  const targetUrl = decoded.url;
  if (!(await isSafePublicHttpsUrl(targetUrl))) {
    res.status(400).json({ error: 'Invalid live stream URL.' });
    return;
  }

  try {
    const reqHeaders: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (compatible; SonuLuckyAppLive/1.0)',
      Accept: '*/*',
    };
    if (typeof req.headers.range === 'string') {
      reqHeaders.Range = req.headers.range;
    }

    const upstream = await fetch(targetUrl, {
      headers: reqHeaders,
      redirect: 'follow',
      signal: AbortSignal.timeout(12_000),
    });

    const finalUrl = upstream.url || targetUrl;
    if (!(await isSafePublicHttpsUrl(finalUrl))) {
      res.status(502).json({ error: 'Stream redirect blocked.' });
      return;
    }

    if (!upstream.ok && upstream.status !== 206) {
      res.status(upstream.status).end();
      return;
    }

    const ctype = (upstream.headers.get('content-type') || '').toLowerCase();
    const isPlaylist =
      ctype.includes('mpegurl') ||
      /\.m3u8($|\?)/i.test(finalUrl) ||
      /\.m3u8($|\?)/i.test(targetUrl);

    if (isPlaylist) {
      const text = await upstream.text();
      if (!text.includes('#EXTM3U')) {
        res.status(502).json({ error: 'Invalid live playlist response.' });
        return;
      }
      const rewritten = rewriteHlsPlaylist(text, finalUrl);
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.status(200).send(rewritten);
      return;
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'video/mp2t');
    res.setHeader('Accept-Ranges', 'bytes');
    const cr = upstream.headers.get('content-range');
    if (cr) res.setHeader('Content-Range', cr);
    res.setHeader('Content-Length', String(buf.length));
    res.setHeader('Cache-Control', 'public, max-age=120');
    res.send(buf);
  } catch {
    if (!res.headersSent) {
      res.status(504).json({ error: 'Live stream upstream timeout.' });
    }
  }
});

app.get('/api/music', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ tracks: listMusicForUser(req.authUserId!) });
});

app.post('/api/music/save-search', requireAuth, (req: AuthedRequest, res: Response) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const artist = typeof req.body?.artist === 'string' ? req.body.artist.trim() : 'Unknown Artist';
  const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
  const rawMedia = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl.trim() : '';
  const mediaUrl =
    rawMedia.startsWith('https://') || rawMedia.startsWith('/api/media/') ? rawMedia : undefined;
  const rawArtwork = typeof req.body?.artworkUrl === 'string' ? req.body.artworkUrl.trim() : '';
  const artworkUrl =
    rawArtwork.startsWith('https://') || rawArtwork.startsWith('/') ? rawArtwork : undefined;
  const album = typeof req.body?.album === 'string' ? req.body.album.trim() : undefined;
  const language = typeof req.body?.language === 'string' ? req.body.language.trim() : 'Hindi';
  const durationSec =
    typeof req.body?.durationSec === 'number' && req.body.durationSec > 0
      ? Math.round(req.body.durationSec)
      : 180;
  const year = typeof req.body?.year === 'string' ? req.body.year.trim().slice(0, 10) : undefined;
  const releaseDate =
    typeof req.body?.releaseDate === 'string' ? req.body.releaseDate.trim().slice(0, 32) : undefined;
  const sourceProvider = [
    'itunes',
    'audius',
    'jiosaavn',
    'archive',
    'youtube',
    'upload',
    'recording',
  ].includes(req.body?.sourceProvider)
    ? (req.body.sourceProvider as MusicTrack['sourceProvider'])
    : 'jiosaavn';

  if (!title || !mediaUrl) {
    res.status(400).json({ error: 'Valid track title and audio stream are required.' });
    return;
  }

  const track = saveSearchedMusicTrack(req.authUserId!, {
    id: id || `srch_${Date.now()}`,
    title,
    artist,
    album,
    language: language as any,
    durationSec,
    sourceType: 'catalog',
    sourceProvider,
    mediaUrl,
    artworkUrl,
    year,
    releaseDate,
  });

  res.json({ track, tracks: listMusicForUser(req.authUserId!) });
});

app.post('/api/music/favorite', requireAuth, (req: AuthedRequest, res: Response) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const artist = typeof req.body?.artist === 'string' ? req.body.artist.trim() : 'Unknown Artist';
  const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
  const rawMedia = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl.trim() : '';
  const mediaUrl =
    rawMedia.startsWith('https://') || rawMedia.startsWith('/api/media/') ? rawMedia : undefined;
  const rawArtwork = typeof req.body?.artworkUrl === 'string' ? req.body.artworkUrl.trim() : '';
  const artworkUrl =
    rawArtwork.startsWith('https://') || rawArtwork.startsWith('/') ? rawArtwork : undefined;
  const album = typeof req.body?.album === 'string' ? req.body.album.trim() : undefined;
  const language = typeof req.body?.language === 'string' ? req.body.language.trim() : 'Heart';
  const durationSec =
    typeof req.body?.durationSec === 'number' && req.body.durationSec > 0
      ? Math.round(req.body.durationSec)
      : 180;
  const sourceType = ['upload', 'recording', 'catalog', 'synth'].includes(req.body?.sourceType)
    ? (req.body.sourceType as 'upload' | 'recording' | 'catalog' | 'synth')
    : 'catalog';
  const sourceProvider = [
    'itunes',
    'audius',
    'jiosaavn',
    'archive',
    'youtube',
    'upload',
    'recording',
  ].includes(req.body?.sourceProvider)
    ? (req.body.sourceProvider as MusicTrack['sourceProvider'])
    : undefined;

  if (!title) {
    res.status(400).json({ error: 'Track title is required.' });
    return;
  }

  const result = toggleFavoriteMusicTrack(req.authUserId!, {
    id: id || `fav_${Date.now()}`,
    title,
    artist,
    album,
    language: language as any,
    durationSec,
    sourceType,
    sourceProvider,
    mediaUrl,
    artworkUrl,
  });
  res.json({ ...result, tracks: listMusicForUser(req.authUserId!) });
});

app.post('/api/music', requireAuth, (req: AuthedRequest, res: Response) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const artist = typeof req.body?.artist === 'string' ? req.body.artist.trim() : 'My Studio';
  const language = typeof req.body?.language === 'string' ? req.body.language.trim() : 'Hindi';
  const durationSec = typeof req.body?.durationSec === 'number' ? req.body.durationSec : 120;
  const sourceType = ['upload', 'recording', 'catalog', 'synth'].includes(req.body?.sourceType)
    ? (req.body.sourceType as 'upload' | 'recording' | 'catalog' | 'synth')
    : 'upload';
  const sourceProvider = [
    'itunes',
    'audius',
    'jiosaavn',
    'archive',
    'youtube',
    'upload',
    'recording',
  ].includes(req.body?.sourceProvider)
    ? (req.body.sourceProvider as MusicTrack['sourceProvider'])
    : sourceType === 'recording'
      ? 'recording'
      : 'upload';
  const mediaUrl = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl : undefined;
  const artworkUrl =
    typeof req.body?.artworkUrl === 'string' ? req.body.artworkUrl : undefined;
  const album = typeof req.body?.album === 'string' ? req.body.album : undefined;
  if (!title) {
    res.status(400).json({ error: 'Track title is required.' });
    return;
  }
  const track = addMusicTrack(req.authUserId!, {
    title,
    artist,
    album,
    language: language as any,
    durationSec,
    sourceType,
    sourceProvider,
    mediaUrl,
    artworkUrl,
  });
  res.json({ track });
});

app.delete('/api/music/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const ok = deleteMusicTrack(req.authUserId!, String(req.params.id));
  if (!ok) {
    res.status(404).json({ error: 'Track not found.' });
    return;
  }
  res.json({ ok: true });
});

// ---------------- SECRET VAULT (PIN PROTECTED) ----------------

function verifyVaultHeader(req: AuthedRequest): boolean {
  const vt = req.headers['x-vault-token'];
  if (typeof vt !== 'string') return false;
  const decoded = verifyToken<{ userId: string; scope: string }>(vt);
  return Boolean(decoded && decoded.userId === req.authUserId && decoded.scope === 'vault');
}

app.get('/api/vault/status', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = getUserById(req.authUserId!);
  const unlocked = verifyVaultHeader(req);
  res.json({ configured: Boolean(user?.hasVaultPin), unlocked });
});

app.post('/api/vault/setup-pin', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = getUserById(req.authUserId!);
  if (user?.hasVaultPin) {
    res.status(400).json({ error: 'Vault PIN is already configured.' });
    return;
  }
  const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
  if (!/^\d{4,6}$/.test(pin)) {
    res.status(400).json({ error: 'PIN must be 4 to 6 digits.' });
    return;
  }
  const ok = setVaultPin(req.authUserId!, pin);
  if (!ok) {
    res.status(400).json({ error: 'Could not configure Vault PIN.' });
    return;
  }
  const vaultToken = signToken({ userId: req.authUserId!, scope: 'vault' }, 60 * 60 * 12);
  res.json({ configured: true, vaultToken });
});

app.post('/api/vault/unlock', requireAuth, (req: AuthedRequest, res: Response) => {
  const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
  if (!verifyVaultPin(req.authUserId!, pin)) {
    res.status(403).json({ error: 'Incorrect Secret Vault PIN.' });
    return;
  }
  const vaultToken = signToken({ userId: req.authUserId!, scope: 'vault' }, 60 * 60 * 12);
  res.json({ unlocked: true, vaultToken });
});

app.get('/api/vault/items', requireAuth, (req: AuthedRequest, res: Response) => {
  if (!verifyVaultHeader(req)) {
    res.status(403).json({ error: 'Secret Vault is locked. Enter your PIN to unlock.' });
    return;
  }
  res.json({ items: listVaultItems(req.authUserId!) });
});

app.post('/api/vault/items', requireAuth, (req: AuthedRequest, res: Response) => {
  if (!verifyVaultHeader(req)) {
    res.status(403).json({ error: 'Secret Vault is locked.' });
    return;
  }
  const category = ['note', 'photo', 'contact'].includes(req.body?.category)
    ? (req.body.category as 'note' | 'photo' | 'contact')
    : 'note';
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const content = typeof req.body?.content === 'string' ? req.body.content : '';
  const phone = typeof req.body?.phone === 'string' ? req.body.phone : undefined;
  const mediaUrl = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl : undefined;
  if (!title) {
    res.status(400).json({ error: 'Title is required.' });
    return;
  }
  const item = addVaultItem(req.authUserId!, { category, title, content, phone, mediaUrl });
  res.json({ item });
});

app.delete('/api/vault/items/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  if (!verifyVaultHeader(req)) {
    res.status(403).json({ error: 'Secret Vault is locked.' });
    return;
  }
  const ok = deleteVaultItem(req.authUserId!, String(req.params.id));
  if (!ok) {
    res.status(404).json({ error: 'Vault item not found.' });
    return;
  }
  res.json({ ok: true });
});

// ---------------- MOVIES ----------------

app.get('/api/movies', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ movies: listMoviesForUser(req.authUserId!) });
});

app.post('/api/movies', requireAuth, (req: AuthedRequest, res: Response) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const subtitle = typeof req.body?.subtitle === 'string' ? req.body.subtitle.trim() : '';
  const category = typeof req.body?.category === 'string' ? req.body.category.trim() : undefined;
  const trailerVideoId = typeof req.body?.trailerVideoId === 'string' ? req.body.trailerVideoId.trim() : undefined;
  const sourceType = req.body?.sourceType === 'upload' ? 'upload' : req.body?.sourceType === 'catalog' ? 'catalog' : 'watchlist';
  const mediaUrl = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl : undefined;
  const infoMarkdown = typeof req.body?.infoMarkdown === 'string' ? req.body.infoMarkdown : undefined;
  const sources = Array.isArray(req.body?.sources) ? req.body.sources : undefined;
  if (!title) {
    res.status(400).json({ error: 'Movie title is required.' });
    return;
  }
  const movie = addMovieItem(req.authUserId!, {
    title,
    subtitle: subtitle || (sourceType === 'upload' ? 'Uploaded Video' : 'Saved Watchlist'),
    category: (category as any) || (sourceType === 'upload' ? 'My Videos' : 'Bollywood'),
    sourceType,
    mediaUrl,
    trailerVideoId,
    infoMarkdown,
    sources,
  });
  res.json({ movie });
});

app.delete('/api/movies/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const ok = deleteMovieItem(req.authUserId!, String(req.params.id));
  if (!ok) {
    res.status(404).json({ error: 'Movie not found.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/movies/search', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query) {
      res.status(400).json({ error: 'Enter a movie or show name to search.' });
      return;
    }
    const result = await searchRealMovieInfo(req.authUserId!, query);
    res.json(result);
  } catch (err) {
    sendAiError(res, err, 'Movie search failed.');
  }
});

// Real-time YouTube Movies & Videos Gateway (Full-length Movies + Videos + Search + Engagement)
const ALLOWED_MOVIE_CATS = new Set<string>([
  'All',
  'Full Movies',
  'Comedy',
  'Action',
  'South Dubbed',
  '90s Classic',
  'Bhojpuri',
  'Tamil',
  'Punjabi',
  'Horror',
  'Romance',
  'Hollywood',
  'Videos',
  'Saved',
  'Subscribed',
]);

app.get('/api/movies/catalog', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const rawCat = typeof req.query.category === 'string' ? req.query.category.trim() : 'All';
    const category = ALLOWED_MOVIE_CATS.has(rawCat) ? rawCat : 'All';
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    const pageRaw = Number(req.query.page || 1);
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.min(30, Math.floor(pageRaw)) : 1;
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';

    // Direct YouTube URL / 11-char ID paste support
    if (rawQ) {
      const directId = page === 1 ? extractYouTubeIdFromInput(rawQ) : null;
      if (directId) {
        const cached = getCachedMovieById(directId);
        const detail = await getYouTubeVideoDetails(directId);
        const directItem: YouTubeMovieItem = {
          id: directId,
          videoId: directId,
          title: detail?.title || cached?.title || `Video (${directId})`,
          channelName: detail?.channelName || cached?.channelName || 'Cinema Studio',
          channelAvatar: cached?.channelAvatar || '',
          channelVerified: cached?.channelVerified ?? true,
          subscriberCountNum: detail?.subscriberCountNum || cached?.subscriberCountNum || 120000,
          subscriberCountText: detail?.subscriberCountText || cached?.subscriberCountText || '120K',
          thumbnailUrl: `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
          durationText: detail?.durationText || cached?.durationText || '1:45:00',
          durationSec: detail?.durationSec || cached?.durationSec || 6300,
          viewsNum: detail?.viewsNum || cached?.viewsNum || 250000,
          viewsText: detail?.viewsText || cached?.viewsText || '250K',
          likesNum: detail?.likesNum || cached?.likesNum || 8500,
          likesText: detail?.likesText || cached?.likesText || '8.5K',
          commentsNum: cached?.commentsNum || 420,
          commentsText: cached?.commentsText || '420',
          year: detail?.year || cached?.year || String(new Date().getFullYear()),
          language: cached?.language || 'Hindi',
          category: detail?.isFullMovie ? 'Full Movies' : 'Videos',
          isFullMovie: detail?.isFullMovie ?? true,
          publishedText: cached?.publishedText || 'Direct link',
        };
        const related = await getMovieCatalog(false);
        res.json({
          items: [directItem, ...related.filter((m) => m.videoId !== directId).slice(0, 29)],
          total: related.length + 1,
          directVideoId: directId,
          hasMore: true,
          page: 1,
          category,
          query: rawQ,
        });
        return;
      }

      // Live paginated YouTube gateway search with strict language isolation
      const longOnly = category === 'Full Movies';
      const combined = await searchMoviesGatewayPage(rawQ, page, longOnly);
      res.json({
        items: combined,
        total: combined.length,
        hasMore: combined.length >= 6 && page < 25,
        page,
        category,
        query: rawQ,
      });
      return;
    }

    // Infinite scroll pages (page >= 2) fetch fresh dynamic YouTube gateway batches!
    if (page >= 2 && category !== 'Saved' && category !== 'Subscribed') {
      const moreItems = await getMovieCatalogPage(category as MovieGatewayCategory, page);
      res.json({
        items: moreItems,
        total: moreItems.length,
        hasMore: moreItems.length >= 4 && page < 30,
        page,
        category,
        query: '',
      });
      return;
    }

    const userState = getUserMovieState(req.authUserId!);
    const allItems = await getMovieCatalog(forceRefresh);

    let filtered = allItems;
    if (category === 'Saved') {
      const savedMap = new Map(userState.savedMovies.map((m) => [m.videoId, m]));
      filtered = userState.savedIds
        .map((id) => savedMap.get(id) || allItems.find((m) => m.videoId === id))
        .filter((x): x is YouTubeMovieItem => Boolean(x));
    } else if (category === 'Subscribed') {
      const subs = new Set(userState.subscribedChannels.map((c) => c.toLowerCase()));
      const seen = new Set<string>();
      const combinedSubs: YouTubeMovieItem[] = [];
      for (const m of [...(userState.syncedUploads || []), ...allItems.filter((x) => subs.has(x.channelName.toLowerCase()))]) {
        if (seen.has(m.videoId)) continue;
        seen.add(m.videoId);
        combinedSubs.push(m);
      }
      filtered = combinedSubs;
    } else if (category === 'Full Movies') {
      filtered = allItems.filter((m) => m.isFullMovie);
    } else if (category === 'Videos') {
      filtered = allItems.filter((m) => m.category === 'Videos' || !m.isFullMovie);
    } else if (category === 'All') {
      if (userState.syncedUploads && userState.syncedUploads.length > 0) {
        const seen = new Set<string>();
        const mergedAll: YouTubeMovieItem[] = [];
        for (const m of [...userState.syncedUploads.slice(0, 10), ...allItems]) {
          if (seen.has(m.videoId)) continue;
          seen.add(m.videoId);
          mergedAll.push(m);
        }
        filtered = mergedAll;
      }
    } else if (category !== 'All') {
      filtered = allItems.filter((m) => m.category === (category as MovieGatewayCategory));
      if (category === 'Bhojpuri' || category === 'Tamil' || category === 'Punjabi') {
        filtered = filterMoviesByStrictLanguage(filtered, category);
      } else if (
        category === 'Comedy' ||
        category === 'Action' ||
        category === '90s Classic' ||
        category === 'Horror' ||
        category === 'Romance'
      ) {
        filtered = filterMoviesByStrictLanguage(filtered, 'hindi');
      }
    }

    const catalogBadgeById = new Map<string, YouTubeMovieItem['resolutionBadge']>();
    for (const c of allItems) {
      if (c.resolutionBadge) catalogBadgeById.set(c.videoId, c.resolutionBadge);
    }
    const normalizedFiltered = filtered.map((m) =>
      m.resolutionBadge
        ? m
        : { ...m, resolutionBadge: catalogBadgeById.get(m.videoId) || ('SD' as const) }
    );

    res.json({
      items: normalizedFiltered,
      total: allItems.length + (userState.syncedUploads?.length || 0),
      filteredTotal: normalizedFiltered.length,
      hasMore: category !== 'Saved' && category !== 'Subscribed',
      page: 1,
      category,
      query: '',
      syncedCount: userState.syncedUploads?.length || 0,
    });
  } catch (err) {
    console.error('[movies/catalog]', err);
    res.status(502).json({ error: 'Unable to load movies right now.' });
  }
});

app.get('/api/movies/video/:videoId', requireAuth, async (req: AuthedRequest, res: Response) => {
  const videoId = String(req.params.videoId || '').trim();
  if (!isValidYouTubeId(videoId)) {
    res.status(400).json({ error: 'Invalid video ID.' });
    return;
  }
  const detail = await getYouTubeVideoDetails(videoId);
  const comments = listMovieComments(videoId);
  res.json({
    detail: detail || { videoId, playableInEmbed: true },
    comments,
  });
});

app.get('/api/movies/channel', requireAuth, async (req: AuthedRequest, res: Response) => {
  const name = typeof req.query.name === 'string' ? req.query.name.trim().slice(0, 100) : '';
  if (!name) {
    res.status(400).json({ error: 'Channel name required.' });
    return;
  }
  const [catalog, liveSearch] = await Promise.all([
    getMovieCatalog(false),
    searchYouTubeGateway(`${name} full movie`, { limit: 18 }),
  ]);
  const lower = name.toLowerCase();
  const seen = new Set<string>();
  const items: YouTubeMovieItem[] = [];
  for (const m of [...catalog, ...liveSearch]) {
    if (seen.has(m.videoId)) continue;
    if (m.channelName.toLowerCase().includes(lower) || lower.includes(m.channelName.toLowerCase())) {
      seen.add(m.videoId);
      items.push(m);
    }
  }
  // If exact channel match is small, include top liveSearch results
  if (items.length < 6) {
    for (const m of liveSearch) {
      if (seen.has(m.videoId)) continue;
      seen.add(m.videoId);
      items.push(m);
    }
  }
  res.json({ channelName: name, items });
});

app.get('/api/movies/state', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ state: getUserMovieState(req.authUserId!) });
});

app.get('/api/movies/alternative/:videoId', requireAuth, async (req: AuthedRequest, res: Response) => {
  const videoId = String(req.params.videoId || '').trim();
  const titleHint = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
  const preferHd = req.query.preferHd === '1' || req.query.preferHd === 'true';
  if (!isValidYouTubeId(videoId)) {
    res.status(400).json({ error: 'Invalid video ID.' });
    return;
  }
  const alternative = await findPlayableAlternative(videoId, titleHint, preferHd);
  res.json({ alternative });
});

app.get('/api/movies/sources', requireAuth, (req: AuthedRequest, res: Response) => {
  const state = getUserMovieState(req.authUserId!);
  res.json({
    sources: state.syncedSources || [],
    uploads: state.syncedUploads || [],
  });
});

app.post('/api/movies/sources', requireAuth, async (req: AuthedRequest, res: Response) => {
  const url = typeof req.body?.url === 'string' ? req.body.url.trim().slice(0, 300) : '';
  if (!url) {
    res.status(400).json({ error: 'Enter a YouTube channel link, @handle, or playlist link.' });
    return;
  }
  const result = await addSyncedYouTubeSource(req.authUserId!, url);
  if (!result) {
    res.status(404).json({ error: 'Could not find a valid YouTube channel or playlist for that link.' });
    return;
  }
  res.json(result);
});

app.post('/api/movies/sources/sync', requireAuth, async (req: AuthedRequest, res: Response) => {
  const result = await syncAllUserYouTubeSources(req.authUserId!);
  res.json(result);
});

app.delete('/api/movies/sources/:sourceId', requireAuth, (req: AuthedRequest, res: Response) => {
  const sourceId = String(req.params.sourceId || '').trim();
  const result = removeSyncedYouTubeSource(req.authUserId!, sourceId);
  res.json(result);
});

app.get('/api/history', requireAuth, (req: AuthedRequest, res: Response) => {
  const state = getUserMovieState(req.authUserId!);
  res.json({
    items: state.historyEntries || [],
    savedMovies: state.savedMovies || [],
  });
});

app.post('/api/history', requireAuth, (req: AuthedRequest, res: Response) => {
  const body = req.body || {};
  const id = typeof body.id === 'string' ? body.id.trim() : '';
  const kind = body.kind === 'music' ? 'music' : body.kind === 'video' ? 'video' : 'movie';
  if (!id) {
    res.status(400).json({ error: 'History item id is required.' });
    return;
  }
  const items = recordWatchHistoryEntry(req.authUserId!, {
    id,
    kind,
    title: typeof body.title === 'string' ? body.title : 'Untitled',
    subtitle: typeof body.subtitle === 'string' ? body.subtitle : '',
    thumbnailUrl: typeof body.thumbnailUrl === 'string' ? body.thumbnailUrl : '',
    durationSec: Number(body.durationSec || 0),
    positionSec: Number(body.positionSec || 0),
    movie: body.movie && typeof body.movie === 'object' ? (body.movie as YouTubeMovieItem) : undefined,
    track: body.track && typeof body.track === 'object' ? (body.track as Record<string, unknown>) : undefined,
  });
  res.json({ items });
});

app.delete('/api/history/:kind/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const kind = String(req.params.kind || '').trim();
  const id = String(req.params.id || '').trim();
  const items = removeWatchHistoryEntry(req.authUserId!, kind, id);
  res.json({ items });
});

app.delete('/api/history', requireAuth, (req: AuthedRequest, res: Response) => {
  clearWatchHistory(req.authUserId!);
  res.json({ items: [] });
});

app.post('/api/movies/engagement', requireAuth, (req: AuthedRequest, res: Response) => {
  const action = req.body?.action;
  if (!['like', 'dislike', 'save', 'subscribe', 'history'].includes(action)) {
    res.status(400).json({ error: 'Invalid action.' });
    return;
  }
  const videoId = typeof req.body?.videoId === 'string' ? req.body.videoId.trim() : undefined;
  const channelName = typeof req.body?.channelName === 'string' ? req.body.channelName.trim() : undefined;
  if (action !== 'subscribe' && (!videoId || !isValidYouTubeId(videoId))) {
    res.status(400).json({ error: 'Valid videoId is required.' });
    return;
  }
  if (action === 'subscribe' && !channelName) {
    res.status(400).json({ error: 'channelName is required.' });
    return;
  }
  const movie = req.body?.movie && typeof req.body.movie === 'object' ? (req.body.movie as YouTubeMovieItem) : undefined;
  const positionSec = Number.isFinite(Number(req.body?.positionSec)) ? Number(req.body.positionSec) : 0;
  const state = toggleUserMovieEngagement(req.authUserId!, action, { videoId, channelName, movie, positionSec });
  res.json({ state });
});

app.get('/api/movies/comments/:videoId', requireAuth, (req: AuthedRequest, res: Response) => {
  const videoId = String(req.params.videoId || '').trim();
  if (!isValidYouTubeId(videoId)) {
    res.status(400).json({ error: 'Invalid video ID.' });
    return;
  }
  res.json({ comments: listMovieComments(videoId) });
});

app.post('/api/movies/comments/:videoId', requireAuth, (req: AuthedRequest, res: Response) => {
  const videoId = String(req.params.videoId || '').trim();
  if (!isValidYouTubeId(videoId)) {
    res.status(400).json({ error: 'Invalid video ID.' });
    return;
  }
  const text = typeof req.body?.text === 'string' ? req.body.text : '';
  const user = getUserById(req.authUserId!);
  if (!user) {
    res.status(401).json({ error: 'User not found.' });
    return;
  }
  const comment = addMovieComment(
    videoId,
    { id: user.id, displayName: user.displayName, avatarUrl: user.avatarUrl },
    text
  );
  if (!comment) {
    res.status(400).json({ error: 'Comment text cannot be empty.' });
    return;
  }
  res.json({ comment, comments: listMovieComments(videoId) });
});

app.delete('/api/movies/comments/:videoId/:commentId', requireAuth, (req: AuthedRequest, res: Response) => {
  const videoId = String(req.params.videoId || '').trim();
  const commentId = String(req.params.commentId || '').trim();
  if (!isValidYouTubeId(videoId)) {
    res.status(400).json({ error: 'Invalid video ID.' });
    return;
  }
  const ok = deleteMovieComment(videoId, commentId, req.authUserId!);
  if (!ok) {
    res.status(404).json({ error: 'Comment not found.' });
    return;
  }
  res.json({ ok: true, comments: listMovieComments(videoId) });
});

// ---------------- CALLS (DIRECT + GROUP 6–10 + RECORDINGS) ----------------

app.get('/api/calls', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ calls: listCallsForUser(req.authUserId!) });
});

app.post('/api/calls', requireAuth, (req: AuthedRequest, res: Response) => {
  const peerName = typeof req.body?.peerName === 'string' ? req.body.peerName.trim() : '';
  const peerPhone = typeof req.body?.peerPhone === 'string' ? req.body.peerPhone.trim() : '';
  const rawType = req.body?.callType === 'lucky_live' ? 'ai_live' : req.body?.callType;
  const callType = ['voice', 'video', 'group_voice', 'group_video', 'ai_live'].includes(rawType)
    ? (rawType as 'voice' | 'video' | 'group_voice' | 'group_video' | 'ai_live')
    : 'voice';
  const direction = ['outgoing', 'incoming', 'missed'].includes(req.body?.direction)
    ? (req.body.direction as 'outgoing' | 'incoming' | 'missed')
    : 'outgoing';
  const durationSec = typeof req.body?.durationSec === 'number' ? Math.max(0, Math.round(req.body.durationSec)) : 0;
  const participantCount =
    typeof req.body?.participantCount === 'number' ? Math.max(1, Math.min(10, Math.round(req.body.participantCount))) : undefined;
  const recordingUrl = typeof req.body?.recordingUrl === 'string' ? req.body.recordingUrl : undefined;

  if (!peerPhone) {
    res.status(400).json({ error: 'Phone number is required.' });
    return;
  }

  const call = addCallRecord(req.authUserId!, {
    peerName: peerName || peerPhone,
    peerPhone,
    callType,
    direction,
    durationSec,
    participantCount,
    recordingUrl,
  });
  res.json({ call });
});

// ---------------- FACEBOOK / SOCIAL HUB, REELS, 24H STORIES & CREATOR PAYOUTS ----------------

app.get('/api/social/feed', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const rawType = typeof req.query.type === 'string' ? req.query.type.trim() : '';
    const postType = ['reel', 'video', 'audio', 'photo'].includes(rawType)
      ? (rawType as 'reel' | 'video' | 'audio' | 'photo')
      : undefined;
    const rawFilter = typeof req.query.filter === 'string' ? req.query.filter.trim() : 'for_you';
    const filter = ['for_you', 'viral', 'following', 'saved'].includes(rawFilter)
      ? (rawFilter as 'for_you' | 'viral' | 'following' | 'saved')
      : 'for_you';
    const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';

    const posts = await listSocialPostsWithGateway({
      postType,
      filter,
      query,
      viewerUserId: req.authUserId!,
    });
    res.json({ posts });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Unable to load creator feed.' });
  }
});

app.get('/api/social/profile-check', requireAuth, (req: AuthedRequest, res: Response) => {
  const report = runSocialProfileCheck(req.authUserId!);
  if (!report) {
    res.status(404).json({ error: 'Profile not found.' });
    return;
  }
  res.json({ report });
});

app.get('/api/social/profile/:authorId', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const authorId = String(req.params.authorId || '').trim();
    if (!authorId) {
      res.status(400).json({ error: 'Profile ID is required.' });
      return;
    }
    const profile = await getSocialUserProfile(authorId, req.authUserId!);
    if (!profile) {
      res.status(404).json({ error: 'Creator profile not found.' });
      return;
    }
    res.json({ profile });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Unable to load creator profile.' });
  }
});

app.post('/api/social/profile-check', requireAuth, (req: AuthedRequest, res: Response) => {
  const avatarUrl = typeof req.body?.avatarUrl === 'string' ? req.body.avatarUrl.trim() : undefined;
  const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : undefined;
  if (
    avatarUrl &&
    !avatarUrl.startsWith('/api/media/') &&
    !avatarUrl.startsWith('https://lh3.googleusercontent.com/') &&
    !avatarUrl.startsWith('/src/assets/')
  ) {
    res.status(400).json({ error: 'Upload a valid image file for DP verification.' });
    return;
  }
  if (avatarUrl || displayName) {
    updateUserProfile(req.authUserId!, { avatarUrl, displayName });
  }
  const report = runSocialProfileCheck(req.authUserId!);
  const updatedUser = getUserById(req.authUserId!);
  if (!report || !updatedUser) {
    res.status(404).json({ error: 'Profile not found.' });
    return;
  }
  broadcastToAll({ type: 'social:changed' });
  res.json({ report, user: updatedUser });
});

app.post('/api/social/posts', requireAuth, (req: AuthedRequest, res: Response) => {
  const postType = req.body?.postType;
  if (!['reel', 'video', 'audio', 'photo'].includes(postType)) {
    res.status(400).json({ error: 'Post type must be reel, video, audio, or photo.' });
    return;
  }
  const mediaUrl = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl.trim() : '';
  const previewUrl = typeof req.body?.previewUrl === 'string' ? req.body.previewUrl.trim() : undefined;
  const caption = typeof req.body?.caption === 'string' ? req.body.caption : '';
  const durationSec = typeof req.body?.durationSec === 'number' ? req.body.durationSec : undefined;

  if (!mediaUrl) {
    res.status(400).json({ error: 'Media file URL is required.' });
    return;
  }

  const post = createSocialPost(req.authUserId!, {
    postType,
    caption,
    mediaUrl,
    previewUrl,
    durationSec,
  });
  if (!post) {
    res.status(400).json({ error: 'Could not publish post. Check uploaded file format and safety check.' });
    return;
  }
  broadcastToAll({ type: 'social:changed' });
  res.json({ post });
});

app.delete('/api/social/posts/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const ok = deleteSocialPost(req.authUserId!, String(req.params.id));
  if (!ok) {
    res.status(404).json({ error: 'Post not found or not authorized.' });
    return;
  }
  broadcastToAll({ type: 'social:changed' });
  res.json({ ok: true });
});

app.post('/api/social/posts/:id/like', requireAuth, async (req: AuthedRequest, res: Response) => {
  const post = await toggleLikeSocialPost(req.authUserId!, String(req.params.id));
  if (!post) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  res.json({ post });
});

app.post('/api/social/posts/:id/save', requireAuth, async (req: AuthedRequest, res: Response) => {
  const post = await toggleSaveSocialPost(req.authUserId!, String(req.params.id));
  if (!post) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  res.json({ post });
});

app.post('/api/social/posts/:id/hide', requireAuth, (req: AuthedRequest, res: Response) => {
  const ok = hideSocialPostForUser(req.authUserId!, String(req.params.id));
  if (!ok) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/social/posts/:id/report', requireAuth, (req: AuthedRequest, res: Response) => {
  const result = reportSocialPost(req.authUserId!, String(req.params.id));
  if (!result) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  res.json(result);
});

app.post('/api/social/posts/:id/view', requireAuth, async (req: AuthedRequest, res: Response) => {
  const post = await recordSocialPostView(String(req.params.id), req.authUserId!);
  if (!post) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  res.json({ post });
});

app.post('/api/social/posts/:id/share', requireAuth, async (req: AuthedRequest, res: Response) => {
  const post = await recordSocialPostShare(String(req.params.id), req.authUserId!);
  if (!post) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  res.json({ post });
});

app.post('/api/social/posts/:id/comment', requireAuth, async (req: AuthedRequest, res: Response) => {
  const text = typeof req.body?.text === 'string' ? req.body.text : '';
  const post = await addSocialComment(req.authUserId!, String(req.params.id), text);
  if (!post) {
    res.status(400).json({ error: 'Comment text cannot be empty.' });
    return;
  }
  res.json({ post });
});

app.post('/api/social/follow/:authorId', requireAuth, (req: AuthedRequest, res: Response) => {
  const result = toggleFollowSocialAuthor(req.authUserId!, String(req.params.authorId));
  if (!result) {
    res.status(400).json({ error: 'Unable to update follow status.' });
    return;
  }
  res.json(result);
});

app.get('/api/social/stories', requireAuth, async (_req: AuthedRequest, res: Response) => {
  try {
    const stories = await listSocialStoriesWithGateway();
    res.json({ stories });
  } catch {
    res.json({ stories: listSocialStories24h() });
  }
});

app.post('/api/social/stories', requireAuth, (req: AuthedRequest, res: Response) => {
  const mediaType = ['image', 'video', 'text'].includes(req.body?.mediaType)
    ? (req.body.mediaType as 'image' | 'video' | 'text')
    : 'text';
  const caption = typeof req.body?.caption === 'string' ? req.body.caption : '';
  const mediaUrl = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl : undefined;
  const bgColor = typeof req.body?.bgColor === 'string' ? req.body.bgColor : undefined;
  if (!caption.trim() && !mediaUrl) {
    res.status(400).json({ error: 'Story caption or media is required.' });
    return;
  }
  const story = createSocialStory24h(req.authUserId!, {
    mediaType,
    caption,
    mediaUrl,
    bgColor,
  });
  if (!story) {
    res.status(400).json({ error: 'Unable to post 24h story.' });
    return;
  }
  broadcastToAll({ type: 'social:changed' });
  res.json({ story });
});

app.post('/api/social/stories/:id/view', requireAuth, async (req: AuthedRequest, res: Response) => {
  const story = await viewSocialStory24h(String(req.params.id));
  if (!story) {
    res.status(404).json({ error: 'Story not found.' });
    return;
  }
  res.json({ story });
});

app.post('/api/social/stories/:id/like', requireAuth, async (req: AuthedRequest, res: Response) => {
  const story = await toggleLikeSocialStory24h(req.authUserId!, String(req.params.id));
  if (!story) {
    res.status(404).json({ error: 'Story not found.' });
    return;
  }
  res.json({ story });
});

app.delete('/api/social/stories/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const ok = deleteSocialStory24h(req.authUserId!, String(req.params.id));
  if (!ok) {
    res.status(404).json({ error: 'Story not found.' });
    return;
  }
  res.json({ ok: true });
});

app.get('/api/social/monetization', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ summary: getSocialMonetizationSummary(req.authUserId!) });
});

app.post('/api/social/monetization/account', requireAuth, (req: AuthedRequest, res: Response) => {
  const accountHolderName =
    typeof req.body?.accountHolderName === 'string' ? req.body.accountHolderName : '';
  const bankName = typeof req.body?.bankName === 'string' ? req.body.bankName : '';
  const accountNumber = typeof req.body?.accountNumber === 'string' ? req.body.accountNumber : '';
  const ifscCode = typeof req.body?.ifscCode === 'string' ? req.body.ifscCode : '';
  const upiOrBranch = typeof req.body?.upiOrBranch === 'string' ? req.body.upiOrBranch : undefined;

  const result = linkSocialBankAccount(req.authUserId!, {
    accountHolderName,
    bankName,
    accountNumber,
    ifscCode,
    upiOrBranch,
  });
  if (result.error || !result.summary) {
    res.status(400).json({ error: result.error || 'Could not link bank account.' });
    return;
  }
  res.json({
    account: result.summary,
    summary: getSocialMonetizationSummary(req.authUserId!),
  });
});

app.post('/api/social/monetization/payout', requireAuth, (req: AuthedRequest, res: Response) => {
  const amountInr = Number(req.body?.amountInr || 0);
  const result = requestSocialPayout(req.authUserId!, amountInr);
  if (result.error || !result.payout) {
    res.status(400).json({ error: result.error || 'Payout failed.' });
    return;
  }
  res.json({ payout: result.payout, summary: result.summary });
});

// ---------------- SETTINGS, STORAGE & ACCOUNT ----------------

app.get('/api/settings', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ settings: getUserSettings(req.authUserId!) });
});

app.patch('/api/settings', requireAuth, (req: AuthedRequest, res: Response) => {
  const patch = req.body && typeof req.body === 'object' ? req.body : {};
  const updated = updateUserSettings(req.authUserId!, patch);
  if (!updated) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  broadcastToAll({ type: 'presence:online_phones', onlinePhones: getOnlinePhones() });
  res.json({ settings: updated });
});

app.get('/api/storage/stats', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ stats: getStorageStats(req.authUserId!) });
});

app.get('/api/account/export', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ backup: exportAccountData(req.authUserId!) });
});

// ---------------- CONNECT AI ROUTES (CACHED + QUOTA SAFE) ----------------

const handleAiChat = async (req: AuthedRequest, res: Response) => {
  try {
    const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const mode = req.body?.mode === 'fast' ? 'fast' : 'search';
    if (messages.length === 0) {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }
    const cleanHistory = messages
      .filter((m: any) => (m?.role === 'user' || m?.role === 'model') && typeof m?.text === 'string')
      .slice(-16);
    const settings = getUserSettings(req.authUserId!);
    const result = await askConnectAI(req.authUserId!, cleanHistory, mode, {
      assistantName: settings.aiAssistantName,
      language: settings.aiLanguage,
    });
    res.json(result);
  } catch (err) {
    sendAiError(res, err, 'Connect AI request failed.');
  }
};

app.post('/api/ai/assistant', requireAuth, handleAiChat);
app.post('/api/ai/lucky', requireAuth, handleAiChat);

app.post('/api/ai/transcribe', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const mediaUrl = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl : '';
    const chatId = typeof req.body?.chatId === 'string' ? req.body.chatId : '';
    const messageId = typeof req.body?.messageId === 'string' ? req.body.messageId : '';

    let base64Audio = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
    let mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/webm';

    if (mediaUrl.startsWith('/api/media/')) {
      const mediaId = mediaUrl.replace('/api/media/', '');
      const found = getMediaRecord(mediaId);
      if (!found) {
        res.status(404).json({ error: 'Audio file not found.' });
        return;
      }
      base64Audio = fs.readFileSync(found.filePath).toString('base64');
      mimeType = found.record.mimeType;
    } else if (base64Audio.includes(',')) {
      base64Audio = base64Audio.split(',')[1];
    }

    if (!base64Audio) {
      res.status(400).json({ error: 'Audio data is required.' });
      return;
    }

    const transcript = await transcribeAudioBuffer(req.authUserId!, base64Audio, mimeType);
    if (chatId && messageId) {
      updateMessageTranscript(req.authUserId!, chatId, messageId, transcript);
    }
    res.json({ transcript });
  } catch (err) {
    sendAiError(res, err, 'Audio transcription failed.');
  }
});

app.post('/api/ai/tts', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const voiceName = typeof req.body?.voiceName === 'string' ? req.body.voiceName : 'Kore';
    if (!text) {
      res.status(400).json({ error: 'Text is required for speech.' });
      return;
    }
    const audioBase64 = await synthesizeSpeech(req.authUserId!, text.slice(0, 1200), voiceName);
    res.json({ audioBase64, mimeType: 'audio/wav' });
  } catch (err) {
    sendAiError(res, err, 'Speech synthesis failed.');
  }
});

app.post('/api/ai/analyze-image', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const mediaUrl = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl : '';
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt : '';
    let base64Img = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
    let mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'image/jpeg';

    if (mediaUrl.startsWith('/api/media/')) {
      const mediaId = mediaUrl.replace('/api/media/', '');
      const found = getMediaRecord(mediaId);
      if (!found) {
        res.status(404).json({ error: 'Image not found.' });
        return;
      }
      base64Img = fs.readFileSync(found.filePath).toString('base64');
      mimeType = found.record.mimeType;
    } else if (base64Img.includes(',')) {
      base64Img = base64Img.split(',')[1];
    }

    if (!base64Img) {
      res.status(400).json({ error: 'Image is required.' });
      return;
    }
    const analysis = await analyzeImageMedia(req.authUserId!, base64Img, mimeType, prompt);
    res.json({ analysis });
  } catch (err) {
    sendAiError(res, err, 'Image analysis failed.');
  }
});

// ---------------- LEGAL PAGES (PUBLIC) & OWNER-ONLY RELEASE / APK EXPORT ----------------

function getPublicRequestBaseUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && /^https?:\/\//i.test(envUrl)) return envUrl;
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.headers.host || '';
  return host ? `${proto}://${host}` : '';
}

app.get('/privacy', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.send(renderPrivacyPolicyHtml(getPublicRequestBaseUrl(req)));
});

app.get('/terms', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.send(renderTermsHtml(getPublicRequestBaseUrl(req)));
});

app.get('/api/owner/release-info', requireAuth, requireOwner, (req: AuthedRequest, res: Response) => {
  const safeBaseUrl = sanitizePublicBaseUrl(getPublicRequestBaseUrl(req));
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ...RELEASE_METADATA,
    publicBaseUrl: safeBaseUrl,
    privacyUrl: RELEASE_METADATA.privacyPath,
    termsUrl: RELEASE_METADATA.termsPath,
    icon512Url: RELEASE_METADATA.icon512Path,
    privacyText: renderPrivacyPolicyText(),
    termsText: renderTermsText(),
    privacyHtml: renderPrivacyPolicyHtml(safeBaseUrl),
    termsHtml: renderTermsHtml(safeBaseUrl),
  });
});

app.get('/api/owner/export-package', requireAuth, requireOwner, (req: AuthedRequest, res: Response) => {
  try {
    const mode = req.query.mode === 'lite' ? 'lite' : 'full';
    const { buffer, mode: actualMode, fileCount } = buildCleanApkExportZip(
      getPublicRequestBaseUrl(req),
      mode
    );
    const suffix = actualMode === 'lite' ? 'lite-apk-source' : 'apk-ready-source';
    const filename = `${RELEASE_METADATA.appName}-v${RELEASE_METADATA.versionName}-${suffix}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Export-Mode', actualMode);
    res.setHeader('X-Export-Files', String(fileCount));
    res.setHeader('Content-Length', String(buffer.length));
    res.end(buffer);
  } catch (err: any) {
    console.error('[owner/export-package] failed:', err);
    res.status(500).json({ error: err?.message || 'Failed to build export package.' });
  }
});

// ---------------- SERVER + WEBSOCKETS + VITE ----------------

async function startServer(): Promise<void> {
  const server = http.createServer(app);

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js') || filePath.endsWith('registerSW.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Service-Worker-Allowed', '/');
          } else if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json');
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws/')) {
        next();
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
        ws: false,
      },
      appType: 'spa',
    });
    // In Cloud Run dev environments HMR is disabled. Vite 8 still injects
    // @vite/client which attempts an HMR WebSocket connection and throws
    // TypeError (reading 'send' of undefined) after the fallback fails.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const safeCode = result.code
          .replace(
            /async connect\(\{\s*onMessage,\s*onDisconnection\s*\}\)\s*\{[\s\S]*?pingInterval\);\s*\},/,
            'async connect() { return; },'
          )
          .replace(
            'ws.send(JSON.stringify(data));',
            'if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(safeCode);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  }

  const chatWss = new WebSocketServer({ noServer: true });
  const liveWss = new WebSocketServer({ noServer: true });

  chatWss.on('connection', (ws: WebSocket, _req: http.IncomingMessage, userId: string) => {
    if (!userSockets.has(userId)) userSockets.set(userId, new Set());
    userSockets.get(userId)!.add(ws);

    ws.send(JSON.stringify({ type: 'presence:online', userId }));
    broadcastToAll({ type: 'presence:online_phones', onlinePhones: getOnlinePhones() });

    ws.on('message', (raw: Buffer | ArrayBuffer | Buffer[]) => {
      try {
        const data = JSON.parse(raw.toString()) as {
          type?: string;
          targetPhone?: string;
          targetPhones?: string[];
          roomId?: string;
          callType?: 'voice' | 'video';
          groupTitle?: string;
          payload?: any;
        };
        const sender = getUserById(userId);
        if (!sender || !data.type) return;

        const normalizeWsHandle = (rawVal: string): string => {
          const trimmed = rawVal.trim();
          if (!trimmed) return '';
          if (trimmed.includes('@') || /^sl-/i.test(trimmed)) {
            return trimmed.toLowerCase();
          }
          return normalizeCompactPhone(trimmed);
        };

        const resolveTargetUserByHandle = (rawVal: string) => {
          const trimmed = rawVal.trim();
          if (!trimmed) return undefined;
          return getUserByHandle(trimmed) || getUserByPhone(normalizeCompactPhone(trimmed));
        };

        // Multi-Participant Group Call Rooms (up to 10 participants)
        if (data.type === 'call:room-invite' && data.roomId && Array.isArray(data.targetPhones)) {
          const senderHandle = normalizeWsHandle(sender.phone);
          const invitePhones = Array.from(
            new Set(data.targetPhones.map((p) => normalizeWsHandle(String(p))))
          )
            .filter((p) => Boolean(p) && p !== senderHandle && p !== (sender.email || '').toLowerCase())
            .slice(0, MAX_ROOM_CALL_PARTICIPANTS - 1);

          for (const targetPhone of invitePhones) {
            const targetUser = resolveTargetUserByHandle(targetPhone);
            if (!targetUser) continue;
            broadcastToUser(targetUser.id, {
              type: 'call:room-invite',
              roomId: data.roomId,
              callType: data.callType === 'video' ? 'video' : 'voice',
              groupTitle: data.groupTitle || `${sender.displayName}'s Group Call`,
              fromPhone: sender.phone,
              fromName: sender.displayName,
              fromAvatar: sender.avatarUrl,
              participantPhones: [sender.phone, ...invitePhones],
            });
          }
          return;
        }

        if (data.type === 'call:room-join' && data.roomId) {
          let room = callRooms.get(data.roomId);
          if (!room) {
            room = new Map();
            callRooms.set(data.roomId, room);
          }
          if (!room.has(sender.id) && room.size >= MAX_ROOM_CALL_PARTICIPANTS) {
            ws.send(
              JSON.stringify({
                type: 'call:room-full',
                roomId: data.roomId,
                error: `Group call room is full (max ${MAX_ROOM_CALL_PARTICIPANTS} people).`,
              })
            );
            return;
          }
          const existingPeers = Array.from(room.values()).filter((p) => p.userId !== sender.id);
          const participant: RoomParticipant = {
            userId: sender.id,
            phone: sender.phone,
            displayName: sender.displayName,
            avatarUrl: sender.avatarUrl,
            callType: data.callType === 'video' ? 'video' : 'voice',
          };
          room.set(sender.id, participant);

          ws.send(
            JSON.stringify({
              type: 'call:room-peers',
              roomId: data.roomId,
              peers: existingPeers.map((p) => ({
                phone: p.phone,
                name: p.displayName,
                avatar: p.avatarUrl,
              })),
            })
          );

          for (const peer of existingPeers) {
            broadcastToUser(peer.userId, {
              type: 'call:room-peer-joined',
              roomId: data.roomId,
              fromPhone: sender.phone,
              fromName: sender.displayName,
              fromAvatar: sender.avatarUrl,
            });
          }
          return;
        }

        if (
          (data.type === 'call:room-offer' ||
            data.type === 'call:room-answer' ||
            data.type === 'call:room-ice') &&
          data.roomId &&
          typeof data.targetPhone === 'string'
        ) {
          const targetUser = resolveTargetUserByHandle(data.targetPhone);
          if (targetUser) {
            broadcastToUser(targetUser.id, {
              type: data.type,
              roomId: data.roomId,
              fromPhone: sender.phone,
              fromName: sender.displayName,
              fromAvatar: sender.avatarUrl,
              payload: data.payload,
            });
          }
          return;
        }

        if (data.type === 'call:room-leave' && data.roomId) {
          const room = callRooms.get(data.roomId);
          if (room && room.has(sender.id)) {
            room.delete(sender.id);
            for (const peer of room.values()) {
              broadcastToUser(peer.userId, {
                type: 'call:room-peer-left',
                roomId: data.roomId,
                fromPhone: sender.phone,
                fromName: sender.displayName,
              });
            }
            if (room.size === 0) callRooms.delete(data.roomId);
          }
          return;
        }

        // Standard 1:1 WebRTC signaling
        if (data.type.startsWith('call:') && typeof data.targetPhone === 'string') {
          const normalizedTarget = normalizeWsHandle(data.targetPhone);
          const targetUser = resolveTargetUserByHandle(data.targetPhone);
          if (targetUser) {
            const targetSockets = userSockets.get(targetUser.id);
            const hasActiveSockets = Boolean(targetSockets && targetSockets.size > 0);
            if (!hasActiveSockets && data.type === 'call:offer') {
              ws.send(
                JSON.stringify({
                  type: 'call:peer_offline',
                  targetPhone: normalizedTarget,
                  payload: data.payload,
                })
              );
              return;
            }
            broadcastToUser(targetUser.id, {
              type: data.type,
              fromPhone: sender.phone,
              fromName: sender.displayName,
              fromAvatar: sender.avatarUrl,
              payload: data.payload,
            });
          } else if (data.type === 'call:offer') {
            ws.send(
              JSON.stringify({
                type: 'call:peer_offline',
                targetPhone: normalizedTarget,
                payload: data.payload,
              })
            );
          }
        }
      } catch {
        // ignore malformed client frames
      }
    });

    ws.on('close', () => {
      const set = userSockets.get(userId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          userSockets.delete(userId);
          removeUserFromRooms(userId);
        }
      }
      broadcastToAll({ type: 'presence:online_phones', onlinePhones: getOnlinePhones() });
    });
  });

  liveWss.on('connection', async (clientWs) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      clientWs.send(JSON.stringify({ error: 'Server AI key is not configured.' }));
      clientWs.close();
      return;
    }

    let session: any = null;
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      session = await ai.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction:
            'You are Connect AI inside the Connect voice call. Speak naturally, warmly, and concisely in Hindi, Hinglish, or English matching the caller.',
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            const sc = message.serverContent;
            if (sc?.inputTranscription?.text) {
              clientWs.send(JSON.stringify({ inputTranscript: sc.inputTranscription.text }));
            }
            if (sc?.outputTranscription?.text) {
              clientWs.send(JSON.stringify({ outputTranscript: sc.outputTranscription.text }));
            }
            for (const part of sc?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (sc?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
          },
          onerror: (err: any) => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ error: err?.message || 'Live voice session error.' }));
            }
          },
        },
      });

      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ ready: true }));
      }
    } catch (err: any) {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ error: err?.message || 'Unable to start Connect AI Live voice call.' }));
      }
      clientWs.close();
      return;
    }

    clientWs.on('message', (data) => {
      try {
        const parsed = JSON.parse(data.toString()) as { audio?: string; text?: string };
        if (parsed.audio && session) {
          session.sendRealtimeInput({
            audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (parsed.text && session) {
          session.sendRealtimeInput({ text: parsed.text });
        }
      } catch {
        // ignore invalid packets
      }
    });

    clientWs.on('close', () => {
      try {
        session?.close();
      } catch {
        // ignore
      }
    });
  });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname !== '/ws/chat' && reqUrl.pathname !== '/ws/live') {
      return;
    }

    const cookies = parseCookies(request.headers.cookie);
    const token =
      reqUrl.searchParams.get('token') || cookies[COOKIE_NAME] || cookies[LEGACY_COOKIE_NAME];
    const payload = token ? verifyToken<{ userId: string }>(token) : null;

    if (!payload?.userId || !getUserById(payload.userId)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    if (reqUrl.pathname === '/ws/chat') {
      chatWss.handleUpgrade(request, socket, head, (ws) => {
        chatWss.emit('connection', ws, request, payload.userId);
      });
    } else {
      liveWss.handleUpgrade(request, socket, head, (ws) => {
        liveWss.emit('connection', ws, request);
      });
    }
  });

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Connect server running on http://0.0.0.0:${PORT}`);
    warmDefaultMusicBoxes();
  });
}

void startServer();
