import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { ExtractedNumber, GroundingSource } from '../src/types.ts';
import { validateAndNormalizePhone } from './services/phoneValidation.ts';

export class GeminiQuotaError extends Error {
  statusCode: number;
  code: string;
  retryAfterSeconds: number;

  constructor(message: string, statusCode = 429, retryAfterSeconds = 30) {
    super(message);
    this.name = 'GeminiQuotaError';
    this.statusCode = statusCode;
    this.code = 'QUOTA_EXCEEDED';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();
const userThrottleMap = new Map<string, number[]>();

const USER_RATE_WINDOW_MS = 60_000;
const USER_RATE_MAX_CALLS = 12;

export function assertUserAiQuota(userId: string): void {
  const now = Date.now();
  const history = (userThrottleMap.get(userId) ?? []).filter((t) => now - t < USER_RATE_WINDOW_MS);
  if (history.length >= USER_RATE_MAX_CALLS) {
    const oldest = history[0] ?? now;
    const waitSec = Math.max(5, Math.ceil((USER_RATE_WINDOW_MS - (now - oldest)) / 1000));
    throw new GeminiQuotaError(
      `Too many requests right now. Please wait ${waitSec}s before trying again.`,
      429,
      waitSec
    );
  }
  history.push(now);
  userThrottleMap.set(userId, history);
}

function getCached<T>(key: string): T | null {
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return hit.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): void {
  if (responseCache.size > 250) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function runSingleFlight<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const cached = getCached<T>(key);
  if (cached !== null) return cached;

  const existing = inflightRequests.get(key);
  if (existing) return existing as Promise<T>;

  const promise = (async () => {
    try {
      const result = await withRetryAndQuotaGuard(fn);
      if (ttlMs > 0) {
        setCached(key, result, ttlMs);
      }
      return result;
    } finally {
      inflightRequests.delete(key);
    }
  })();

  inflightRequests.set(key, promise);
  return promise;
}

function isQuotaError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  const status = (err as any)?.status || (err as any)?.code;
  return (
    status === 429 ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('exceeded your current quota') ||
    msg.includes('rate limit')
  );
}

function isTransientError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  const status = (err as any)?.status;
  return status === 503 || status === 502 || msg.includes('503') || msg.includes('unavailable');
}

async function withRetryAndQuotaGuard<T>(fn: () => Promise<T>): Promise<T> {
  let attempt = 0;
  while (attempt < 2) {
    try {
      return await fn();
    } catch (err) {
      if (isQuotaError(err)) {
        throw new GeminiQuotaError(
          'Live AI quota limit reached temporarily. Try again in 30 seconds or use fast/offline tools.',
          429,
          30
        );
      }
      if (isTransientError(err) && attempt === 0) {
        attempt += 1;
        await new Promise((r) => setTimeout(r, 750));
        continue;
      }
      throw err;
    }
  }
  throw new GeminiQuotaError('AI service temporarily busy. Please retry shortly.', 429, 20);
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Server AI key is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractGroundingSources(response: any): GroundingSource[] {
  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title || uri;
    if (typeof uri === 'string' && uri.startsWith('http') && !seen.has(uri)) {
      seen.add(uri);
      sources.push({ title: String(title), uri });
    }
  }
  return sources;
}

export async function askConnectAI(
  userId: string,
  history: Array<{ role: 'user' | 'model'; text: string }>,
  mode: 'fast' | 'search' = 'search',
  options?: { assistantName?: string; language?: string }
): Promise<{ text: string; sources: GroundingSource[]; modelUsed: string }> {
  assertUserAiQuota(userId);
  const ai = getClient();
  const model = mode === 'fast' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
  const assistantName = options?.assistantName || 'Connect AI';
  const preferredLang = options?.language || 'Hinglish';

  const contents = history.map((m) => ({
    role: m.role,
    parts: [{ text: m.text }],
  }));

  return withRetryAndQuotaGuard(async () => {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction: `You are ${assistantName}, the smart assistant inside Connect. Reply naturally in ${preferredLang} (or match the user's language: Hindi, Hinglish, or English), keep answers concise, practical, and accurate.`,
        ...(mode === 'search' ? { tools: [{ googleSearch: {} }] } : {}),
      },
    });

    return {
      text: response.text ?? 'No response generated.',
      sources: mode === 'search' ? extractGroundingSources(response) : [],
      modelUsed: model,
    };
  });
}

export async function extractNumbersWithAI(
  userId: string,
  text: string,
  imageBase64?: string,
  mimeType?: string
): Promise<ExtractedNumber[]> {
  // Deterministic real-number regex pass first (zero API quota spent!)
  const regexMatches = new Map<string, ExtractedNumber>();
  const phonePattern = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{5}[\s.-]?\d{5}|\b[6-9]\d{9}\b/g;

  for (const match of text.matchAll(phonePattern)) {
    const raw = match[0];
    const normalized = validateAndNormalizePhone(raw);
    if (normalized) {
      regexMatches.set(normalized.fullPhone, { phone: normalized.fullPhone });
    }
  }

  // Only call Gemini when an image screenshot was provided OR regex didn't find anything in complex text
  if (imageBase64 || (text.trim().length > 15 && regexMatches.size === 0)) {
    try {
      assertUserAiQuota(userId);
      const ai = getClient();
      const parts: any[] = [];
      if (imageBase64 && mimeType) {
        parts.push({
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        });
      }
      parts.push({
        text: `Extract ONLY real, valid mobile phone numbers (ignore fake repeating numbers like 0000000000 or 1234567890) and any associated contact names from this ${
          imageBase64 ? 'image and ' : ''
        }text. Normalize 10-digit Indian mobile numbers to "+91 XXXXXXXXXX". Text:\n${text}`,
      });

      const response = await withRetryAndQuotaGuard(() =>
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: { parts },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  phone: { type: Type.STRING, description: 'Normalized real phone number' },
                  label: { type: Type.STRING, description: 'Optional contact name' },
                },
                required: ['phone'],
              },
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '[]').trim()) as ExtractedNumber[];
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item?.phone) continue;
          const normalized = validateAndNormalizePhone(item.phone);
          if (normalized) {
            regexMatches.set(normalized.fullPhone, {
              phone: normalized.fullPhone,
              label: item.label?.trim() || regexMatches.get(normalized.fullPhone)?.label,
            });
          }
        }
      }
    } catch (err) {
      if (regexMatches.size === 0) {
        throw err;
      }
    }
  }

  return Array.from(regexMatches.values());
}

export async function transcribeAudioBuffer(
  userId: string,
  base64Audio: string,
  mimeType: string
): Promise<string> {
  assertUserAiQuota(userId);
  const ai = getClient();
  return withRetryAndQuotaGuard(async () => {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType.split(';')[0] || 'audio/webm',
              data: base64Audio,
            },
          },
          { text: 'Transcribe this audio accurately. Preserve Hindi, Hinglish, or English words naturally.' },
        ],
      },
    });
    return response.text?.trim() || '';
  });
}

export async function synthesizeSpeech(
  userId: string,
  text: string,
  voiceName = 'Kore'
): Promise<string> {
  const cleanText = text.trim().slice(0, 1200);
  const cacheKey = `tts:${voiceName}:${cleanText}`;
  const hit = getCached<string>(cacheKey);
  if (hit) return hit;

  assertUserAiQuota(userId);
  return runSingleFlight(cacheKey, 10 * 60_000, async () => {
    const ai = getClient();
    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: cleanText,
              speechMetadata: {
                style: 'Warm, clear, natural conversational voice',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new Error('Speech synthesis returned empty audio.');
    }
    return base64Audio;
  });
}

export async function analyzeImageMedia(
  userId: string,
  base64Image: string,
  mimeType: string,
  prompt: string
): Promise<string> {
  assertUserAiQuota(userId);
  const ai = getClient();
  return withRetryAndQuotaGuard(async () => {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Image,
            },
          },
          {
            text: prompt || 'Describe what is visible in this photo clearly and concisely.',
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    return response.text?.trim() || 'Unable to analyze image.';
  });
}

export async function fetchGroundedUpdates(
  userId: string,
  topic: string
): Promise<{
  summary: string;
  items: Array<{ headline: string; detail: string; category: string }>;
  sources: GroundingSource[];
  cached?: boolean;
}> {
  const normalizedTopic = topic.trim().toLowerCase();
  const cacheKey = `updates:${normalizedTopic}`;
  const hit = getCached<{
    summary: string;
    items: Array<{ headline: string; detail: string; category: string }>;
    sources: GroundingSource[];
  }>(cacheKey);
  if (hit) {
    return { ...hit, cached: true };
  }

  assertUserAiQuota(userId);
  return runSingleFlight(cacheKey, 15 * 60_000, async () => {
    const ai = getClient();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Find the latest real updates and headlines today for topic: "${topic}". Provide 4 concise, factual updates formatted cleanly with bullet points.`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const summary = response.text?.trim() || '';
    const sources = extractGroundingSources(response);

    const lines = summary
      .split('\n')
      .map((l) => l.replace(/^[-*•\d.]+\s*/, '').trim())
      .filter((l) => l.length > 20)
      .slice(0, 5);

    const items = lines.map((line) => {
      const colonIdx = line.indexOf(':');
      if (colonIdx > 3 && colonIdx < 80) {
        return {
          headline: line.slice(0, colonIdx).replace(/\*\*/g, '').trim(),
          detail: line.slice(colonIdx + 1).replace(/\*\*/g, '').trim(),
          category: topic,
        };
      }
      return {
        headline: line.slice(0, 72).replace(/\*\*/g, '').trim(),
        detail: line.replace(/\*\*/g, '').trim(),
        category: topic,
      };
    });

    return { summary, items, sources };
  });
}

function extractYouTubeIdFromSources(sources: GroundingSource[]): string | undefined {
  for (const s of sources) {
    try {
      const u = new URL(s.uri);
      if (u.hostname.includes('youtube.com')) {
        const v = u.searchParams.get('v');
        if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      } else if (u.hostname === 'youtu.be') {
        const id = u.pathname.replace(/^\//, '').split('/')[0];
        if (id && /^[a-zA-Z0-9_-]{11}$/.test(id)) return id;
      }
    } catch {
      // ignore invalid URI
    }
  }
  return undefined;
}

export async function searchRealMovieInfo(
  userId: string,
  query: string
): Promise<{
  title: string;
  infoMarkdown: string;
  sources: GroundingSource[];
  trailerVideoId?: string;
}> {
  const cacheKey = `movie:${query.trim().toLowerCase()}`;
  const hit = getCached<{
    title: string;
    infoMarkdown: string;
    sources: GroundingSource[];
    trailerVideoId?: string;
  }>(cacheKey);
  if (hit) return hit;

  assertUserAiQuota(userId);
  return runSingleFlight(cacheKey, 20 * 60_000, async () => {
    const ai = getClient();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Search for real details about the movie or web series "${query}" including its official YouTube trailer if available. Include release year, language, genre, lead cast, ratings, brief plot summary, and official OTT/theater availability in India.`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const sources = extractGroundingSources(response);
    return {
      title: query.trim(),
      infoMarkdown: response.text?.trim() || 'No movie information found.',
      sources,
      trailerVideoId: extractYouTubeIdFromSources(sources),
    };
  });
}
