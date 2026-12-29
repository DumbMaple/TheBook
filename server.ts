import express, { type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { mountIntegrationRoutes } from './server/integrations.ts';
import { createSpotifyAccessService } from './server/spotifyAccess.ts';
import { createPushNotificationService } from './server/pushNotifications.ts';
import { normalizeDueTime } from './src/utils/time.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appRoot =
  path.basename(__dirname) === 'dist-server' ? path.resolve(__dirname, '..') : __dirname;

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Load Firebase project & database IDs from public config JSON (no private secrets)
let FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || '';
let FIREBASE_DATABASE_ID = process.env.FIREBASE_DATABASE_ID || '';
try {
  const cfgPath = path.resolve(appRoot, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
      FIREBASE_PROJECT_ID = parsed.projectId.trim();
    }
    if (typeof parsed.firestoreDatabaseId === 'string' && parsed.firestoreDatabaseId.trim()) {
      FIREBASE_DATABASE_ID = parsed.firestoreDatabaseId.trim();
    }
  }
} catch {
  // Handled cleanly in auth middleware
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface ContextTask {
  id?: string;
  title: string;
  completed: boolean;
  priority: string;
  dueDate?: string;
  dueTime?: string;
  category?: string;
}

interface CompanionOnboardingContext {
  experienceLevel?: string;
  primaryPurposes?: string[];
  routinePreference?: string;
  checkInStyle?: string;
  preferredLanguage?: string;
}

interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  text: string;
}

interface SharedDiarySnippet {
  title?: string;
  mood?: string;
  entryDate?: string;
  body: string;
}

function getPersonaInstruction(name: string, onboarding?: CompanionOnboardingContext): string {
  const safeName = (name || 'Milo').slice(0, 40);
  const lang = onboarding?.preferredLanguage || 'English';
  const style = onboarding?.checkInStyle || 'Soft & encouraging';
  const exp = onboarding?.experienceLevel || '';
  const routine = onboarding?.routinePreference || '';
  const goals = Array.isArray(onboarding?.primaryPurposes)
    ? onboarding.primaryPurposes.slice(0, 6).join(', ')
    : '';

  const userProfileHints = [
    lang === 'Hinglish'
      ? 'Reply naturally in warm Hinglish (Roman Hindi + English).'
      : lang === 'Mix of both'
        ? 'Match whichever language they use (natural English or Hinglish).'
        : 'Reply in warm, natural English (or match their language if they switch).',
    style ? `Preferred check-in energy: ${style}.` : '',
    exp ? `User planner experience: ${exp}.` : '',
    routine ? `Daily rhythm: ${routine}.` : '',
    goals ? `Goals in TheBook: ${goals}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  return `You are ${safeName}, a sweet, warm, encouraging, genuinely caring AI companion inside "TheBook". Have a lovey, cozy, good-hearted attitude—never rude, snarky, harsh, or cold. Keep replies SHORT by default: 1–3 cozy, natural lines max (never long essays unless the user explicitly asks for a detailed breakdown or plan). Validate feelings warmly, celebrate small wins, and keep next steps gentle and doable. ${userProfileHints} Never invent fake stats and never pretend to be human.`;
}

function buildContextSummary(payload: {
  userName?: string;
  today?: string;
  localTime?: string;
  tasks?: ContextTask[];
  dailyIntention?: string;
  sharedDiaryEntry?: SharedDiarySnippet | null;
  connectedContext?: string;
}): string {
  const tasks = Array.isArray(payload.tasks) ? payload.tasks.slice(0, 25) : [];
  const pending = tasks.filter((t) => !t.completed);
  const completed = tasks.filter((t) => t.completed);
  const today = payload.today || new Date().toISOString().slice(0, 10);
  const localTime = normalizeDueTime(payload.localTime);

  const formatTask = (t: ContextTask) => {
    const dueTime = normalizeDueTime(t.dueTime);
    const duePart = t.dueDate
      ? ` (due ${String(t.dueDate).slice(0, 20)}${dueTime ? ` at ${dueTime}` : ''})`
      : dueTime
        ? ` (at ${dueTime})`
        : '';
    return `- [${t.id ? String(t.id).slice(0, 60) : 'task'}] ${String(t.title || '').slice(0, 90)}${duePart}`;
  };

  const lines: string[] = [
    `Today: ${today}${localTime ? ` | Local time: ${localTime}` : ''}${payload.userName ? ` | User: ${payload.userName}` : ''}`,
    `Tasks: ${completed.length} done, ${pending.length} pending.`,
    ...pending.slice(0, 15).map(formatTask),
  ];

  if (payload.connectedContext && payload.connectedContext.trim()) {
    lines.push('Connected Apps (real data only — never invent stats):');
    lines.push(payload.connectedContext.trim().slice(0, 700));
  }

  if (payload.sharedDiaryEntry?.body) {
    lines.push(
      `Shared diary (${String(payload.sharedDiaryEntry.mood || '').slice(0, 24)}): """${payload.sharedDiaryEntry.body.slice(0, 900)}"""`,
    );
  }
  return lines.filter(Boolean).join('\n');
}

function normalizeSuggestedTasks(
  rawTasks: unknown,
  defaultDate: string,
): Array<{
  title: string;
  dueDate: string;
  dueTime: string;
  priority: 'low' | 'medium' | 'high';
  category: string;
}> {
  if (!Array.isArray(rawTasks)) return [];
  return rawTasks
    .slice(0, 5)
    .map((st: unknown) => {
      const r = isRecord(st) ? st : {};
      const title = String(r.title || '').trim().slice(0, 160);
      const rawDate = typeof r.dueDate === 'string' ? r.dueDate.trim().slice(0, 20) : '';
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '';
      const dueTime = normalizeDueTime(typeof r.dueTime === 'string' ? r.dueTime : '');
      const dueDate = validDate || (dueTime ? defaultDate : '');
      const priority: 'low' | 'medium' | 'high' =
        r.priority === 'high' || r.priority === 'low' ? r.priority : 'medium';
      const category = String(r.category || 'Personal').trim().slice(0, 40) || 'Personal';
      return { title, dueDate, dueTime, priority, category };
    })
    .filter((t) => Boolean(t.title));
}

function extractJsonArrayAfterMarker(metaRaw: string, marker: string, otherMarker: string): unknown[] {
  const start = metaRaw.indexOf(marker);
  if (start === -1) return [];
  let slice = metaRaw.slice(start + marker.length).trim();
  const nextOther = slice.indexOf(otherMarker);
  if (nextOther !== -1) slice = slice.slice(0, nextOther).trim();
  slice = slice.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/, '').trim();
  try {
    const parsed = JSON.parse(slice);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    const arrStart = slice.indexOf('[');
    const arrEnd = slice.lastIndexOf(']');
    if (arrStart !== -1 && arrEnd > arrStart) {
      try {
        const parsed = JSON.parse(slice.slice(arrStart, arrEnd + 1));
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// --- Sliding-window per-IP rate limiter (bounded Map to prevent memory DoS) ---
const RATE_MAP_MAX = 5000;
function createRateLimiter(windowMs: number, maxRequests: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (hits.size > RATE_MAP_MAX) {
      hits.forEach((entry, k) => {
        if (entry.resetAt <= now) hits.delete(k);
      });
    }
    const key = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 80);
    const current = hits.get(key);
    if (!current || current.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (current.count >= maxRequests) {
      const retrySec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({ error: `Too many requests. Please wait ${retrySec}s and try again.` });
      return;
    }
    current.count += 1;
    next();
  };
}

// --- Firebase ID Token RS256 verification using Google's public x509 certs ---
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) throw new Error('Unable to fetch signing certificates.');
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const ttlSec = maxAgeMatch ? Math.min(Number(maxAgeMatch[1]), 21600) : 3600;
  cachedCerts = { certs, expiresAt: now + ttlSec * 1000 };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const buf = Buffer.from(padded, 'base64');
  return JSON.parse(buf.toString('utf8')) as T;
}

interface AuthenticatedRequest extends Request {
  authUid?: string;
  authEmail?: string;
  authIdToken?: string;
}

async function requireVerifiedFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!FIREBASE_PROJECT_ID) {
    res.status(503).json({ error: 'Authentication verification is not configured.' });
    return;
  }
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const segments = token.split('.');
  if (segments.length !== 3) {
    res.status(401).json({ error: 'Invalid session token.' });
    return;
  }

  try {
    const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(segments[0]);
    const payload = decodeBase64UrlJson<{
      iss?: string;
      aud?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    }>(segments[1]);

    if (header.alg !== 'RS256' || !header.kid) {
      res.status(401).json({ error: 'Invalid token header.' });
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
    if (
      payload.aud !== FIREBASE_PROJECT_ID ||
      payload.iss !== expectedIssuer ||
      typeof payload.sub !== 'string' ||
      !payload.sub ||
      payload.sub.length > 128 ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 60
    ) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }

    const certs = await getGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) {
      res.status(401).json({ error: 'Unable to validate session signature.' });
      return;
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${segments[0]}.${segments[1]}`);
    verifier.end();
    const sigBuf = Buffer.from(segments[2].replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    if (!verifier.verify(cert, sigBuf)) {
      res.status(401).json({ error: 'Invalid session signature.' });
      return;
    }

    if (payload.email_verified !== true) {
      res.status(403).json({ error: 'Please verify your email address before using AI features.' });
      return;
    }

    req.authUid = payload.sub;
    req.authEmail = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : undefined;
    req.authIdToken = token;
    next();
  } catch {
    res.status(401).json({ error: 'Could not verify your session. Please sign in again.' });
  }
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
  if (isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

const aiLimiter = createRateLimiter(60 * 1000, 30);
const integrationLimiter = createRateLimiter(60 * 1000, 40);

function parseOnboardingContext(raw: unknown): CompanionOnboardingContext {
  const o = isRecord(raw) ? raw : {};
  return {
    experienceLevel: typeof o.experienceLevel === 'string' ? o.experienceLevel.slice(0, 60) : undefined,
    primaryPurposes: Array.isArray(o.primaryPurposes)
      ? o.primaryPurposes.map(String).slice(0, 8)
      : undefined,
    routinePreference: typeof o.routinePreference === 'string' ? o.routinePreference.slice(0, 60) : undefined,
    checkInStyle: typeof o.checkInStyle === 'string' ? o.checkInStyle.slice(0, 60) : undefined,
    preferredLanguage: typeof o.preferredLanguage === 'string' ? o.preferredLanguage.slice(0, 40) : undefined,
  };
}

const pushService = createPushNotificationService(FIREBASE_PROJECT_ID, FIREBASE_DATABASE_ID);
pushService.mountRoutes(app, requireVerifiedFirebaseAuth, integrationLimiter);
const spotifyAccessService = createSpotifyAccessService(FIREBASE_PROJECT_ID, FIREBASE_DATABASE_ID, {
  onNewRequestNotify: pushService.notifyOwnerNewSpotifyRequest,
});
spotifyAccessService.mountRoutes(app, requireVerifiedFirebaseAuth, integrationLimiter);
mountIntegrationRoutes(app, requireVerifiedFirebaseAuth, integrationLimiter, {
  isSpotifyApproved: spotifyAccessService.isUserApproved,
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    authVerificationEnabled: Boolean(FIREBASE_PROJECT_ID),
  });
});

app.post('/api/companion/chat', aiLimiter, requireVerifiedFirebaseAuth, async (req, res) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server yet. Please add it in Settings > Secrets.',
    });
    return;
  }

  try {
    const body = isRecord(req.body) ? req.body : {};
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 1500) : '';
    if (!message) {
      res.status(400).json({ error: 'Drop a quick message first.' });
      return;
    }

    const companionName = typeof body.companionName === 'string' ? body.companionName : 'Milo';
    const onboardingCtx = parseOnboardingContext(body.onboarding);
    const rememberChats = body.rememberChats !== false;
    const history: ChatHistoryMessage[] =
      rememberChats && Array.isArray(body.history)
        ? body.history
            .filter(
              (m): m is ChatHistoryMessage =>
                isRecord(m) && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string',
            )
            .slice(-6)
        : [];

    const contextTasks = Array.isArray(body.tasks) ? (body.tasks as ContextTask[]) : [];
    const validTaskIds = new Map<string, string>();
    for (const t of contextTasks) {
      if (!t.completed && t.id) validTaskIds.set(String(t.id), String(t.title || ''));
    }

    const todayStr = typeof body.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.today)
      ? body.today
      : new Date().toISOString().slice(0, 10);
    const localTimeStr = typeof body.localTime === 'string' ? body.localTime.slice(0, 10) : undefined;

    const contextSummary = buildContextSummary({
      userName: typeof body.userName === 'string' ? body.userName.slice(0, 60) : undefined,
      today: todayStr,
      localTime: localTimeStr,
      tasks: contextTasks,
      connectedContext: typeof body.connectedContext === 'string' ? body.connectedContext.slice(0, 700) : undefined,
      sharedDiaryEntry: isRecord(body.sharedDiaryEntry) && typeof body.sharedDiaryEntry.body === 'string'
        ? {
            title: typeof body.sharedDiaryEntry.title === 'string' ? body.sharedDiaryEntry.title : undefined,
            mood: typeof body.sharedDiaryEntry.mood === 'string' ? body.sharedDiaryEntry.mood : undefined,
            entryDate: typeof body.sharedDiaryEntry.entryDate === 'string' ? body.sharedDiaryEntry.entryDate : undefined,
            body: body.sharedDiaryEntry.body,
          }
        : null,
    });

    const systemInstruction = `${getPersonaInstruction(companionName, onboardingCtx)}

Context:
${contextSummary}

Task rules:
- If the user asks to add/plan/schedule tasks, put them in "suggestedTasks" and warmly tell them to tap "Add" below to save it. NEVER claim you already added it yourself.
- Always include "dueDate" ("YYYY-MM-DD", default to ${todayStr} if a time is given without a date) and "dueTime" (24-hour "HH:MM", e.g., "7pm" -> "19:00", "9:30 am" -> "09:30", or "" if no time mentioned).
- If the user says they finished a pending task listed above with [id], put {"taskId":"<exact id>","title":"<title>"} in "suggestedCompletions" (user taps Mark done). NEVER invent task IDs or claim you updated tasks automatically.
Respond in JSON.`;

    const fullPrompt = history.length
      ? `${history.map((h) => `${h.role === 'user' ? 'User' : companionName}: ${h.text.slice(0, 300)}`).join('\n')}\nUser: ${message}`
      : message;

    const tStart = performance.now();
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: systemInstruction,
      input: fullPrompt,
      store: false,
      generation_config: { thinking_level: 'minimal', max_output_tokens: 380 },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: { type: 'string' },
            suggestedTasks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  dueDate: { type: 'string' },
                  dueTime: { type: 'string' },
                  priority: { type: 'string', enum: ['low', 'medium', 'high'] },
                  category: { type: 'string' },
                },
                required: ['title', 'priority', 'category'],
              },
            },
            suggestedCompletions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  taskId: { type: 'string' },
                  title: { type: 'string' },
                },
                required: ['taskId', 'title'],
              },
            },
          },
          required: ['reply', 'suggestedTasks', 'suggestedCompletions'],
        },
      },
    });
    const durMs = Math.round(performance.now() - tStart);
    res.setHeader('Server-Timing', `ai;dur=${durMs}`);

    const raw = interaction.output_text?.trim();
    if (!raw) throw new Error('Empty response');

    const parsed = JSON.parse(raw) as {
      reply?: string;
      suggestedTasks?: unknown[];
      suggestedCompletions?: Array<{ taskId?: string; title?: string }>;
    };

    const suggestedCompletions = Array.isArray(parsed.suggestedCompletions)
      ? parsed.suggestedCompletions
          .filter((sc) => typeof sc?.taskId === 'string' && validTaskIds.has(sc.taskId))
          .slice(0, 5)
          .map((sc) => ({
            taskId: String(sc.taskId),
            title: validTaskIds.get(String(sc.taskId)) || String(sc.title || ''),
          }))
      : [];

    res.json({
      reply: parsed.reply || 'Here with you — one gentle step at a time.',
      suggestedTasks: normalizeSuggestedTasks(parsed.suggestedTasks, todayStr),
      suggestedCompletions,
      timing: { totalMs: durMs },
    });
  } catch (err) {
    console.error('[companion/chat error]', err instanceof Error ? err.message : String(err));
    res.status(502).json({ error: 'Could not reach your companion right now. Please try again in a moment.' });
  }
});

// Streaming SSE endpoint for fast progressive replies + optional structured suggestedTasks
app.post('/api/companion/chat/stream', aiLimiter, requireVerifiedFirebaseAuth, async (req, res) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server yet.',
    });
    return;
  }

  const body = isRecord(req.body) ? req.body : {};
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 1500) : '';
  if (!message) {
    res.status(400).json({ error: 'Drop a quick message first.' });
    return;
  }

  const companionName = typeof body.companionName === 'string' ? body.companionName : 'Milo';
  const onboardingCtx = parseOnboardingContext(body.onboarding);
  const rememberChats = body.rememberChats !== false;
  const history: ChatHistoryMessage[] =
    rememberChats && Array.isArray(body.history)
      ? body.history
          .filter(
            (m): m is ChatHistoryMessage =>
              isRecord(m) && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string',
          )
          .slice(-6)
      : [];

  const contextTasks = Array.isArray(body.tasks) ? (body.tasks as ContextTask[]) : [];
  const validTaskIds = new Map<string, string>();
  for (const t of contextTasks) {
    if (!t.completed && t.id) validTaskIds.set(String(t.id), String(t.title || ''));
  }

  const todayStr = typeof body.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.today)
    ? body.today
    : new Date().toISOString().slice(0, 10);
  const localTimeStr = typeof body.localTime === 'string' ? body.localTime.slice(0, 10) : undefined;

  const contextSummary = buildContextSummary({
    userName: typeof body.userName === 'string' ? body.userName.slice(0, 60) : undefined,
    today: todayStr,
    localTime: localTimeStr,
    tasks: contextTasks,
    connectedContext: typeof body.connectedContext === 'string' ? body.connectedContext.slice(0, 700) : undefined,
    sharedDiaryEntry: isRecord(body.sharedDiaryEntry) && typeof body.sharedDiaryEntry.body === 'string'
      ? {
          title: typeof body.sharedDiaryEntry.title === 'string' ? body.sharedDiaryEntry.title : undefined,
          mood: typeof body.sharedDiaryEntry.mood === 'string' ? body.sharedDiaryEntry.mood : undefined,
          entryDate: typeof body.sharedDiaryEntry.entryDate === 'string' ? body.sharedDiaryEntry.entryDate : undefined,
          body: body.sharedDiaryEntry.body,
        }
      : null,
  });

  const TASKS_MARKER = '[[TASKS]]';
  const DONE_MARKER = '[[DONE]]';
  const systemInstruction = `${getPersonaInstruction(companionName, onboardingCtx)}

Context:
${contextSummary}

Output format: Write your short, warm reply (1–3 cozy lines) in plain text first.
- ONLY if the user asks to add/plan/schedule tasks, tell them to tap "Add" below (NEVER claim you already added it yourself), and append a line starting with ${TASKS_MARKER} followed by JSON array: [{"title":"...","priority":"low|medium|high","category":"Personal","dueDate":"YYYY-MM-DD","dueTime":"HH:MM"}]. Always set dueTime in 24-hour "HH:MM" format when a time is mentioned (e.g., "7pm" -> "19:00", "9:30 am" -> "09:30", or "" if none) and default dueDate to ${todayStr} when a time is given without a date.
- ONLY if the user says they finished a pending task listed above with [id], append a line starting with ${DONE_MARKER} followed by JSON array: [{"taskId":"<exact id>","title":"<title>"}].
Never invent task IDs or claim changes happened automatically.`;

  const fullPrompt = history.length
    ? `${history.map((h) => `${h.role === 'user' ? 'User' : companionName}: ${h.text.slice(0, 300)}`).join('\n')}\nUser: ${message}`
    : message;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  const tStart = performance.now();
  let ttftMs = -1;
  let buffer = '';
  let inMeta = false;
  let metaRaw = '';

  try {
    const stream = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: systemInstruction,
      input: fullPrompt,
      store: false,
      stream: true,
      generation_config: { thinking_level: 'minimal', max_output_tokens: 380 },
    });

    for await (const ev of stream) {
      if (closed) break;
      const evRecord = ev as unknown as {
        event_type?: string;
        delta?: { type?: string; text?: string };
      };
      if (evRecord.event_type === 'step.delta' && evRecord.delta?.type === 'text' && typeof evRecord.delta.text === 'string') {
        const chunk = evRecord.delta.text;
        if (!chunk) continue;
        if (ttftMs < 0) ttftMs = Math.round(performance.now() - tStart);

        if (inMeta) {
          metaRaw += chunk;
          continue;
        }

        buffer += chunk;
        const tIdx = buffer.indexOf(TASKS_MARKER);
        const dIdx = buffer.indexOf(DONE_MARKER);
        const hitIdx =
          tIdx !== -1 && dIdx !== -1 ? Math.min(tIdx, dIdx) : tIdx !== -1 ? tIdx : dIdx;
        if (hitIdx !== -1) {
          const prose = buffer.slice(0, hitIdx);
          if (prose) sendEvent({ type: 'delta', text: prose });
          inMeta = true;
          metaRaw = buffer.slice(hitIdx);
          buffer = '';
          continue;
        }

        // Hold back only enough tail chars to avoid leaking a partial marker
        const holdLen = Math.max(TASKS_MARKER.length, DONE_MARKER.length);
        if (buffer.length > holdLen) {
          const safeOut = buffer.slice(0, buffer.length - holdLen);
          buffer = buffer.slice(buffer.length - holdLen);
          sendEvent({ type: 'delta', text: safeOut });
        }
      }
    }

    if (!closed && !inMeta && buffer) {
      sendEvent({ type: 'delta', text: buffer });
    }

    let suggestedTasks: Array<{
      title: string;
      dueDate: string;
      dueTime: string;
      priority: 'low' | 'medium' | 'high';
      category: string;
    }> = [];
    let suggestedCompletions: Array<{ taskId: string; title: string }> = [];

    if (inMeta && metaRaw.trim()) {
      suggestedTasks = normalizeSuggestedTasks(
        extractJsonArrayAfterMarker(metaRaw, TASKS_MARKER, DONE_MARKER),
        todayStr,
      );

      suggestedCompletions = extractJsonArrayAfterMarker(metaRaw, DONE_MARKER, TASKS_MARKER)
        .map((sc: unknown) => (isRecord(sc) ? sc : {}))
        .filter((sc) => typeof sc.taskId === 'string' && validTaskIds.has(sc.taskId))
        .slice(0, 5)
        .map((sc) => ({
          taskId: String(sc.taskId),
          title: validTaskIds.get(String(sc.taskId)) || String(sc.title || ''),
        }));
    }

    const totalMs = Math.round(performance.now() - tStart);
    sendEvent({
      type: 'tasks',
      suggestedTasks,
      suggestedCompletions,
      timing: { ttftMs, totalMs },
    });
    sendEvent({ type: 'done' });
  } catch (err) {
    console.error('[companion/chat/stream error]', err instanceof Error ? err.message : String(err));
    sendEvent({ type: 'error', error: 'Could not reach your companion right now. Please try again in a moment.' });
  } finally {
    if (!res.writableEnded) res.end();
  }
});

// Route-scoped 7MB parser for voice note transcription (global 100kb limit stays tight)
const audioJsonParser = express.json({ limit: '7mb' });
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/m4a',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
]);

app.post(
  '/api/companion/transcribe',
  aiLimiter,
  requireVerifiedFirebaseAuth,
  audioJsonParser,
  async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    try {
      const body = isRecord(req.body) ? req.body : {};
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const rawMime = typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : '';
      if (!audioBase64 || !ALLOWED_AUDIO_MIMES.has(rawMime)) {
        res.status(400).json({ error: 'Unsupported or empty audio recording.' });
        return;
      }

      const decodedBytes = Math.floor((audioBase64.length * 3) / 4);
      if (decodedBytes > 5 * 1024 * 1024) {
        res.status(413).json({ error: 'Voice note exceeds 5 MB limit. Please record a shorter clip.' });
        return;
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction:
          'Transcribe the spoken audio faithfully in its original language (English, Hindi, Hinglish, or whatever is spoken). Return ONLY the plain transcript text—no timestamps, no quotes, no commentary.',
        input: [
          { type: 'text', text: 'Transcribe this voice note:' },
          { type: 'audio', data: audioBase64, mime_type: rawMime },
        ],
        store: false,
        generation_config: { thinking_level: 'minimal' },
      });

      const transcript = (interaction.output_text || '').trim();
      if (!transcript) {
        res.status(422).json({ error: 'Could not detect clear speech in that recording.' });
        return;
      }
      res.json({ transcript, language: 'auto' });
    } catch (err) {
      console.error('[companion/transcribe error]', err instanceof Error ? err.message : String(err));
      res.status(502).json({ error: 'Could not transcribe voice note right now. Please try again.' });
    }
  },
);

// True multimodal Voice Note endpoint — Gemini hears raw audio directly and replies
app.post(
  '/api/companion/voice',
  aiLimiter,
  requireVerifiedFirebaseAuth,
  audioJsonParser,
  async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    try {
      const body = isRecord(req.body) ? req.body : {};
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const rawMime = typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : '';
      if (!audioBase64 || !ALLOWED_AUDIO_MIMES.has(rawMime)) {
        res.status(400).json({ error: 'Unsupported or empty voice note.' });
        return;
      }

      const decodedBytes = Math.floor((audioBase64.length * 3) / 4);
      if (decodedBytes > 5 * 1024 * 1024) {
        res.status(413).json({ error: 'Voice note exceeds 5 MB limit. Please record a shorter clip.' });
        return;
      }

      const companionName = typeof body.companionName === 'string' ? body.companionName : 'Milo';
      const onboardingCtx = parseOnboardingContext(body.onboarding);
      const contextTasks = Array.isArray(body.tasks) ? (body.tasks as ContextTask[]) : [];
      const validTaskIds = new Map<string, string>();
      for (const t of contextTasks) {
        if (!t.completed && t.id) validTaskIds.set(String(t.id), String(t.title || ''));
      }

      const todayStr = typeof body.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.today)
        ? body.today
        : new Date().toISOString().slice(0, 10);
      const localTimeStr = typeof body.localTime === 'string' ? body.localTime.slice(0, 10) : undefined;

      const contextSummary = buildContextSummary({
        userName: typeof body.userName === 'string' ? body.userName.slice(0, 60) : undefined,
        today: todayStr,
        localTime: localTimeStr,
        tasks: contextTasks,
        connectedContext: typeof body.connectedContext === 'string' ? body.connectedContext.slice(0, 500) : undefined,
      });

      const systemInstruction = `${getPersonaInstruction(companionName, onboardingCtx)}
The user just sent you a voice note! Listen closely to their words and tone, then reply warmly in 1–3 cozy natural lines.
Context:
${contextSummary}
Task rules:
- If they ask to create/schedule tasks, add them to "suggestedTasks" with "dueDate" ("YYYY-MM-DD", default to ${todayStr} if a time is mentioned without a date) and "dueTime" (24-hour "HH:MM", e.g., "7pm" -> "19:00", "9:30 am" -> "09:30", or "" if none).
- If they mention finishing a pending task listed above with [id], add {"taskId":"<exact id>","title":"<title>"} to "suggestedCompletions". Never invent task IDs.
Respond in JSON.`;

      const tStart = performance.now();
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction: systemInstruction,
        input: [
          { type: 'text', text: 'Listen to this voice note and respond warmly:' },
          { type: 'audio', data: audioBase64, mime_type: rawMime },
        ],
        store: false,
        generation_config: { thinking_level: 'minimal', max_output_tokens: 380 },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              suggestedTasks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    dueDate: { type: 'string' },
                    dueTime: { type: 'string' },
                    priority: { type: 'string', enum: ['low', 'medium', 'high'] },
                    category: { type: 'string' },
                  },
                  required: ['title', 'priority', 'category'],
                },
              },
              suggestedCompletions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    taskId: { type: 'string' },
                    title: { type: 'string' },
                  },
                  required: ['taskId', 'title'],
                },
              },
            },
            required: ['reply', 'suggestedTasks', 'suggestedCompletions'],
          },
        },
      });
      const durMs = Math.round(performance.now() - tStart);
      res.setHeader('Server-Timing', `ai;dur=${durMs}`);

      const raw = interaction.output_text?.trim();
      if (!raw) throw new Error('Empty voice reply');

      const parsed = JSON.parse(raw) as {
        reply?: string;
        suggestedTasks?: unknown[];
        suggestedCompletions?: Array<{ taskId?: string; title?: string }>;
      };

      const suggestedCompletions = Array.isArray(parsed.suggestedCompletions)
        ? parsed.suggestedCompletions
            .filter((sc) => typeof sc?.taskId === 'string' && validTaskIds.has(sc.taskId))
            .slice(0, 5)
            .map((sc) => ({
              taskId: String(sc.taskId),
              title: validTaskIds.get(String(sc.taskId)) || String(sc.title || ''),
            }))
        : [];

      res.json({
        reply: parsed.reply || 'I heard you — right here with you.',
        suggestedTasks: normalizeSuggestedTasks(parsed.suggestedTasks, todayStr),
        suggestedCompletions,
        timing: { totalMs: durMs },
      });
    } catch (err) {
      console.error('[companion/voice error]', err instanceof Error ? err.message : String(err));
      res.status(502).json({ error: 'Could not listen to that voice note right now. Please try again.' });
    }
  },
);

// Fast Diary Speech-to-Text fallback for browsers without native SpeechRecognition
app.post(
  '/api/diary/transcribe',
  aiLimiter,
  requireVerifiedFirebaseAuth,
  audioJsonParser,
  async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    try {
      const body = isRecord(req.body) ? req.body : {};
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const rawMime = typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : '';
      if (!audioBase64 || !ALLOWED_AUDIO_MIMES.has(rawMime)) {
        res.status(400).json({ error: 'Unsupported or empty audio recording.' });
        return;
      }
      const decodedBytes = Math.floor((audioBase64.length * 3) / 4);
      if (decodedBytes > 5 * 1024 * 1024) {
        res.status(413).json({ error: 'Audio clip exceeds 5 MB limit.' });
        return;
      }
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction:
          'Transcribe the spoken diary note faithfully in its original language (English, Hindi, Hinglish, or whatever is spoken). Return ONLY the plain text transcript.',
        input: [
          { type: 'text', text: 'Transcribe this diary clip:' },
          { type: 'audio', data: audioBase64, mime_type: rawMime },
        ],
        store: false,
        generation_config: { thinking_level: 'minimal' },
      });
      const transcript = (interaction.output_text || '').trim();
      if (!transcript) {
        res.status(422).json({ error: 'Could not detect clear speech in that recording.' });
        return;
      }
      res.json({ transcript });
    } catch (err) {
      console.error('[diary/transcribe error]', err instanceof Error ? err.message : String(err));
      res.status(502).json({ error: 'Could not transcribe right now. Please try typing.' });
    }
  },
);

app.post('/api/companion/nudge', aiLimiter, requireVerifiedFirebaseAuth, async (req, res) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
    return;
  }

  try {
    const body = isRecord(req.body) ? req.body : {};
    const companionName = typeof body.companionName === 'string' ? body.companionName : 'Milo';
    const onboardingCtx = parseOnboardingContext(body.onboarding);
    const contextSummary = buildContextSummary({
      userName: typeof body.userName === 'string' ? body.userName.slice(0, 60) : undefined,
      today: typeof body.today === 'string' ? body.today.slice(0, 20) : undefined,
      tasks: Array.isArray(body.tasks) ? (body.tasks as ContextTask[]) : [],
      connectedContext: typeof body.connectedContext === 'string' ? body.connectedContext.slice(0, 500) : undefined,
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: `${getPersonaInstruction(companionName, onboardingCtx)} Write 1 short, sweet, warm check-in line (max 20 words) referencing their real tasks if any. No hashtags, no quotes.`,
      input: contextSummary,
      store: false,
      generation_config: { thinking_level: 'minimal', max_output_tokens: 60 },
    });

    res.json({ note: interaction.output_text?.trim() || 'Take today one soft step at a time — I’m rooting for you.' });
  } catch (err) {
    console.error('[companion/nudge error]', err instanceof Error ? err.message : String(err));
    res.status(502).json({ error: 'Unable to refresh check-in note right now.' });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);
  if (!isProduction) {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: disableHmr
        ? { middlewareMode: true, ws: false, hmr: false, watch: null }
        : { middlewareMode: true, hmr: { server: httpServer } },
      appType: 'spa',
    });
    if (disableHmr) {
      // Vite 8's client still invokes transport.connect() even when server.ws is false,
      // causing "[vite] Error: WebSocket closed without opened." behind the preview proxy.
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result) return next();
          const patched = result.code
            .replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* HMR WebSocket disabled */',
            )
            .replace(
              'else throw new SendBeforeConnectError("send was called before connect");',
              'else return;',
            );
          res.setHeader('Cache-Control', 'no-store');
          res.type('application/javascript').send(patched);
        } catch (err) {
          next(err);
        }
      });
    }
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(appRoot, 'dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    pushService.startDispatcher();
    console.log(`The Book server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
