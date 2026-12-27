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

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appRoot =
  path.basename(__dirname) === 'dist-server' ? path.resolve(__dirname, '..') : __dirname;

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Load Firebase project ID from public config JSON (no private secrets)
let FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || '';
try {
  const cfgPath = path.resolve(appRoot, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
      FIREBASE_PROJECT_ID = parsed.projectId.trim();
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
  title: string;
  completed: boolean;
  priority: string;
  dueDate?: string;
  dueTime?: string;
  category?: string;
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

function getPersonaInstruction(name: string, vibe: string): string {
  const safeName = (name || 'Milo').slice(0, 40);
  if (vibe === 'coach') {
    return `You are ${safeName}, a locked-in, supportive Gen Z productivity bestie inside "The Book". Read the user's exact vibe and needs—give quick, punchy, real advice with zero corporate cringe. Light natural slang (like "bet", "lowkey", "locked in", "no cap", "w", "fr") when it fits, never overdone. Always concise (1–4 short lines).`;
  }
  if (vibe === 'calm') {
    return `You are ${safeName}, a chill late-night thinker inside "The Book" with calm, slightly Gen Z energy ("lowkey breathe", "vibe check", "it's okay to pause fr"). Match the user's mood and keep it super short, grounding, and real (1–3 sentences).`;
  }
  return `You are ${safeName}, a warm, funny, slightly Gen Z bestie/companion inside "The Book". Adapt directly to what the user actually needs—if they're venting, validate first; if overwhelmed, pick literally one tiny step; if planning, keep it crisp and real. Subtle natural tone ("lowkey", "fr", "bet", "valid", "we got this", "no stress") without forcing it. Keep replies super snappy and short (1–4 lines).`;
}

function buildContextSummary(payload: {
  userName?: string;
  today?: string;
  tasks?: ContextTask[];
  dailyIntention?: string;
  sharedDiaryEntry?: SharedDiarySnippet | null;
  connectedContext?: string;
}): string {
  const tasks = Array.isArray(payload.tasks) ? payload.tasks.slice(0, 35) : [];
  const pending = tasks.filter((t) => !t.completed);
  const completed = tasks.filter((t) => t.completed);
  const today = payload.today || new Date().toISOString().slice(0, 10);

  const colorName = (p: string) => (p === 'high' ? 'RED/urgent' : p === 'medium' ? 'YELLOW/medium' : 'GREEN/chill');
  const formatTask = (t: ContextTask) =>
    `- ${String(t.title || '').slice(0, 140)} [${colorName(t.priority)}${t.dueDate ? `, due ${String(t.dueDate).slice(0, 20)}` : ''}]`;

  const lines: string[] = [
    `Today: ${today}${payload.userName ? ` | User: ${payload.userName}` : ''}`,
    payload.dailyIntention ? `Today's intention: "${payload.dailyIntention}"` : '',
    `Counts: ${completed.length} done, ${pending.length} left.`,
    ...pending.slice(0, 15).map(formatTask),
  ];

  if (payload.connectedContext && payload.connectedContext.trim()) {
    lines.push('Connected Apps (real synced data — never invent stats, never shame, no medical advice):');
    lines.push(payload.connectedContext.trim().slice(0, 1800));
  }

  if (payload.sharedDiaryEntry?.body) {
    lines.push(
      `Shared diary snippet (${String(payload.sharedDiaryEntry.mood || '').slice(0, 24)}): """${payload.sharedDiaryEntry.body.slice(0, 1500)}"""`,
    );
  } else {
    lines.push('Privacy: You cannot see private diary entries.');
  }
  return lines.filter(Boolean).join('\n');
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
    next();
  } catch {
    res.status(401).json({ error: 'Could not verify your session. Please sign in again.' });
  }
}

// --- In-memory salted SHA-256 OTP store (10-min TTL, bounded, rate-limited, constant-time compare) ---
interface OtpRecord {
  salt: string;
  hash: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}
const otpStore = new Map<string, OtpRecord>();
const OTP_MAX_STORE_SIZE = 2000;
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function hashOtp(code: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

function pruneExpiredOtps(): void {
  const now = Date.now();
  otpStore.forEach((record, key) => {
    if (record.expiresAt < now) otpStore.delete(key);
  });
  if (otpStore.size > OTP_MAX_STORE_SIZE) {
    const excess = otpStore.size - OTP_MAX_STORE_SIZE;
    let removed = 0;
    for (const key of otpStore.keys()) {
      otpStore.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

const otpSendLimiter = createRateLimiter(15 * 60 * 1000, 10);
const otpVerifyLimiter = createRateLimiter(15 * 60 * 1000, 20);
const aiLimiter = createRateLimiter(60 * 1000, 30);
const integrationLimiter = createRateLimiter(60 * 1000, 40);

mountIntegrationRoutes(app, requireVerifiedFirebaseAuth, integrationLimiter);

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    emailOtpConfigured: Boolean(process.env.RESEND_API_KEY),
    authVerificationEnabled: Boolean(FIREBASE_PROJECT_ID),
  });
});

app.get('/api/auth/otp/status', (_req, res) => {
  res.json({
    configured: Boolean(process.env.RESEND_API_KEY),
    provider: process.env.RESEND_API_KEY ? 'resend' : null,
  });
});

app.post('/api/auth/otp/send', otpSendLimiter, async (req, res) => {
  pruneExpiredOtps();
  const body = isRecord(req.body) ? req.body : {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }

  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) {
    res.status(503).json({
      configured: false,
      error: '6-digit email OTP requires RESEND_API_KEY in Secrets. Use the Firebase verification link above in the meantime.',
    });
    return;
  }

  const existing = otpStore.get(email);
  const now = Date.now();
  if (existing && now - existing.lastSentAt < OTP_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
    res.status(429).json({ error: `Please wait ${waitSec}s before requesting another code.` });
    return;
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(16).toString('hex');
  otpStore.set(email, {
    salt,
    hash: hashOtp(code, salt),
    expiresAt: now + OTP_TTL_MS,
    attempts: 0,
    lastSentAt: now,
  });

  const fromEmail = process.env.OTP_FROM_EMAIL || 'The Book <no-reply@example.com>';
  try {
    const mailResp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [email],
        subject: 'Your verification code for The Book',
        html: `<div style="font-family:Georgia,serif;background:#0d1016;padding:32px;color:#f5f2eb;border-radius:12px;">
          <h2 style="margin:0 0 12px;font-weight:500;">Your verification code</h2>
          <p style="font-family:sans-serif;font-size:14px;color:#d0ccc3;margin:0 0 20px;">Enter this 6-digit code in The Book. It expires in 10 minutes.</p>
          <p style="font-family:monospace;font-size:32px;letter-spacing:8px;font-weight:600;background:#161b26;color:#f0e6d2;padding:16px 24px;border-radius:12px;border:1px solid #2b3242;display:inline-block;margin:0;">${code}</p>
          <p style="font-family:sans-serif;font-size:12px;color:#9b9994;margin:24px 0 0;">If you did not request this code, you can safely ignore this email.</p>
        </div>`,
      }),
    });

    if (!mailResp.ok) {
      otpStore.delete(email);
      res.status(502).json({ error: 'Could not deliver the OTP email right now. Please try the verification link instead.' });
      return;
    }

    res.json({ sent: true, expiresInSeconds: Math.floor(OTP_TTL_MS / 1000) });
  } catch {
    otpStore.delete(email);
    res.status(502).json({ error: 'Email delivery service is temporarily unreachable.' });
  }
});

app.post('/api/auth/otp/verify', otpVerifyLimiter, (req, res) => {
  pruneExpiredOtps();
  const body = isRecord(req.body) ? req.body : {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const code = typeof body.code === 'string' ? body.code.replace(/\s+/g, '') : '';

  if (!email || !EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) {
    res.status(400).json({ error: 'Enter a valid email and 6-digit code.' });
    return;
  }

  const record = otpStore.get(email);
  if (!record || record.expiresAt < Date.now()) {
    res.status(400).json({ error: 'No active code found for this email, or the code expired. Request a new one.' });
    return;
  }

  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    otpStore.delete(email);
    res.status(429).json({ error: 'Too many incorrect attempts. Please request a fresh code.' });
    return;
  }

  const candidateHex = hashOtp(code, record.salt);
  const expectedBuf = Buffer.from(record.hash, 'hex');
  const candidateBuf = Buffer.from(candidateHex, 'hex');
  const matches =
    expectedBuf.length === candidateBuf.length &&
    crypto.timingSafeEqual(expectedBuf, candidateBuf);

  if (!matches) {
    record.attempts += 1;
    const remaining = OTP_MAX_ATTEMPTS - record.attempts;
    res.status(400).json({
      error: remaining > 0
        ? `That code did not match (${remaining} attempt${remaining === 1 ? '' : 's'} left).`
        : 'Too many incorrect attempts. Please request a fresh code.',
    });
    return;
  }

  otpStore.delete(email);
  res.json({ verified: true });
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
    const companionVibe = typeof body.companionVibe === 'string' ? body.companionVibe : 'gentle';
    const rememberChats = body.rememberChats !== false;
    const history: ChatHistoryMessage[] =
      rememberChats && Array.isArray(body.history)
        ? body.history
            .filter(
              (m): m is ChatHistoryMessage =>
                isRecord(m) && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string',
            )
            .slice(-8)
        : [];

    const contextSummary = buildContextSummary({
      userName: typeof body.userName === 'string' ? body.userName.slice(0, 60) : undefined,
      today: typeof body.today === 'string' ? body.today.slice(0, 20) : undefined,
      tasks: Array.isArray(body.tasks) ? (body.tasks as ContextTask[]) : [],
      dailyIntention: typeof body.dailyIntention === 'string' ? body.dailyIntention.slice(0, 280) : undefined,
      connectedContext: typeof body.connectedContext === 'string' ? body.connectedContext.slice(0, 1800) : undefined,
      sharedDiaryEntry: isRecord(body.sharedDiaryEntry) && typeof body.sharedDiaryEntry.body === 'string'
        ? {
            title: typeof body.sharedDiaryEntry.title === 'string' ? body.sharedDiaryEntry.title : undefined,
            mood: typeof body.sharedDiaryEntry.mood === 'string' ? body.sharedDiaryEntry.mood : undefined,
            entryDate: typeof body.sharedDiaryEntry.entryDate === 'string' ? body.sharedDiaryEntry.entryDate : undefined,
            body: body.sharedDiaryEntry.body,
          }
        : null,
    });

    const systemInstruction = `${getPersonaInstruction(companionName, companionVibe)}

Context:
${contextSummary}

Connected Apps rules: If Spotify playlists/tracks are present and the user asks about focus or music, suggest one of their real playlists by name. If Strava activities are present, reference them warmly when planning. If Screen Time is present, offer gentle screen-free breaks without shaming or making health/medical claims. Never invent numbers that aren't in Context.
Task rule: Tasks have NO descriptions—only title, priority (high=red/urgent, medium=yellow/normal, low=green/chill), category, and dueDate. If the user asks to create/plan/break down tasks, put them in "suggestedTasks" so they can tap confirm. Never claim you added them automatically. Respond in JSON.`;

    const fullPrompt = history.length
      ? `${history.map((h) => `${h.role === 'user' ? 'User' : companionName}: ${h.text.slice(0, 500)}`).join('\n')}\nUser: ${message}`
      : message;

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: systemInstruction,
      input: fullPrompt,
      store: false,
      generation_config: { thinking_level: 'minimal' },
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
                  priority: { type: 'string', enum: ['low', 'medium', 'high'] },
                  category: { type: 'string' },
                },
                required: ['title', 'priority', 'category'],
              },
            },
          },
          required: ['reply', 'suggestedTasks'],
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) throw new Error('Empty response');

    const parsed = JSON.parse(raw) as {
      reply?: string;
      suggestedTasks?: Array<{
        title: string;
        dueDate?: string;
        priority?: 'low' | 'medium' | 'high';
        category?: string;
      }>;
    };

    res.json({
      reply: parsed.reply || 'Got you—one small step at a time, fr.',
      suggestedTasks: Array.isArray(parsed.suggestedTasks) ? parsed.suggestedTasks.slice(0, 5) : [],
    });
  } catch (err) {
    console.error('[companion/chat error]', err instanceof Error ? err.message : String(err));
    res.status(502).json({ error: 'Could not reach Milo right now. Please try again in a moment.' });
  }
});

app.post('/api/companion/nudge', aiLimiter, requireVerifiedFirebaseAuth, async (req, res) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
    return;
  }

  try {
    const body = isRecord(req.body) ? req.body : {};
    const companionName = typeof body.companionName === 'string' ? body.companionName : 'Milo';
    const companionVibe = typeof body.companionVibe === 'string' ? body.companionVibe : 'gentle';
    const contextSummary = buildContextSummary({
      userName: typeof body.userName === 'string' ? body.userName.slice(0, 60) : undefined,
      today: typeof body.today === 'string' ? body.today.slice(0, 20) : undefined,
      tasks: Array.isArray(body.tasks) ? (body.tasks as ContextTask[]) : [],
      dailyIntention: typeof body.dailyIntention === 'string' ? body.dailyIntention.slice(0, 280) : undefined,
      connectedContext: typeof body.connectedContext === 'string' ? body.connectedContext.slice(0, 1800) : undefined,
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: `${getPersonaInstruction(companionName, companionVibe)} Write 1 short, supportive, subtly Gen Z check-in line (max 24 words) referencing the real tasks below. No hashtags, no surrounding quotes.`,
      input: contextSummary,
      store: false,
      generation_config: { thinking_level: 'minimal' },
    });

    res.json({ note: interaction.output_text?.trim() || 'Locked in or taking it slow today? Either way we got this.' });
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
    console.log(`The Book server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
