/**
 * Sum & Substance — Cloudflare Worker
 *
 * - Serves the static Astro build (./dist) through the ASSETS binding.
 * - POST /api/questionnaire receives "Tell me about your business" (replaces the Netlify form).
 *     • Every valid submission is saved to the SUBMISSIONS KV namespace.
 *     • If a SEND_EMAIL binding + FORM_TO/FORM_FROM vars are configured, it is also emailed to Byron.
 *     • If TURNSTILE_SECRET is set, a Cloudflare Turnstile token is required.
 * - GET /api/submissions?token=ADMIN_TOKEN returns every submission as CSV (or JSON with &format=json).
 */

interface Env {
  ASSETS: Fetcher;
  SUBMISSIONS?: KVNamespace;
  SEND_EMAIL?: SendEmail;
  FORM_TO?: string;
  FORM_FROM?: string;
  TURNSTILE_SECRET?: string;
  ADMIN_TOKEN?: string;
}

// Field name → [label, max length]. Same names as the original Netlify form.
const FIELDS = {
  name: ['Name', 120],
  email: ['Email', 200],
  business: ['Business name', 200],
  what_it_does: ['What the business does', 4000],
  time_in_business: ['Time in business', 60],
  headcount: ['Headcount (including owner)', 60],
  why: ['Why they started it', 4000],
  pain_points: ['Where it hurts', 1000],
  worst_and_cost: ['Worst one, and what it costs', 4000],
  tools_today: ['Tools used today', 2000],
  ai_comfort: ['Feeling about AI', 40],
} as const;
type Field = keyof typeof FIELDS;
const REQUIRED: Field[] = ['name', 'email', 'business', 'what_it_does', 'time_in_business', 'headcount', 'ai_comfort'];

type Submission = Record<Field, string> & { id: string; submittedAt: string; ip: string; userAgent: string };

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/questionnaire') return handleQuestionnaire(request, env, ctx);
    if (url.pathname === '/api/submissions') return listSubmissions(request, env);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

async function handleQuestionnaire(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (request.method !== 'POST') return json({ ok: false, message: 'Method not allowed' }, 405, { Allow: 'POST' });

  const wantsJson = (request.headers.get('accept') || '').includes('application/json');
  let fd: FormData;
  try {
    fd = await request.formData();
  } catch {
    return reply(wantsJson, 400, 'Could not read the form.', request);
  }

  // Honeypot: people never fill this hidden field. Pretend success for bots.
  if (String(fd.get('bot-field') ?? '').trim() !== '') return reply(wantsJson, 200, 'Thanks!', request);

  const sub = {
    id: crypto.randomUUID(),
    submittedAt: new Date().toISOString(),
    ip: request.headers.get('cf-connecting-ip') || '',
    userAgent: (request.headers.get('user-agent') || '').slice(0, 300),
  } as Submission;
  for (const [key, [, max]] of Object.entries(FIELDS) as [Field, readonly [string, number]][]) {
    const values = fd.getAll(key).map((v) => String(v).trim()).filter(Boolean);
    sub[key] = values.join('; ').slice(0, max);
  }

  const missing = REQUIRED.filter((k) => !sub[k]);
  if (missing.length) return reply(wantsJson, 422, `Please answer: ${missing.map((k) => FIELDS[k][0]).join(', ')}.`, request);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sub.email)) return reply(wantsJson, 422, 'Please enter a valid email address.', request);

  if (env.TURNSTILE_SECRET) {
    const ok = await verifyTurnstile(String(fd.get('cf-turnstile-response') ?? ''), env.TURNSTILE_SECRET, sub.ip);
    if (!ok) return reply(wantsJson, 403, 'Spam check failed. Please try again.', request);
  }

  if (env.SUBMISSIONS) {
    await env.SUBMISSIONS.put(`sub:${sub.submittedAt}:${sub.id}`, JSON.stringify(sub));
  } else {
    console.warn('SUBMISSIONS KV binding missing; submission only logged', JSON.stringify(sub));
  }
  if (env.SEND_EMAIL && env.FORM_TO && env.FORM_FROM) {
    ctx.waitUntil(sendNotification(env, sub).catch((e) => console.error('Email failed', e)));
  }
  return reply(wantsJson, 200, 'Got it. Thank you.', request);
}

async function verifyTurnstile(token: string, secret: string, ip: string): Promise<boolean> {
  if (!token) return false;
  const body = new FormData();
  body.append('secret', secret);
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  const out = (await r.json()) as { success?: boolean };
  return !!out.success;
}

async function sendNotification(env: Env, sub: Submission) {
  const subject = `New questionnaire: ${sub.business || sub.name}`.replace(/[\r\n]/g, ' ');
  const text = (Object.keys(FIELDS) as Field[]).map((k) => `${FIELDS[k][0]}:\n${sub[k] || '—'}\n`).join('\n') + `\nSubmitted: ${sub.submittedAt}`;
  const raw = [
    `From: Sum & Substance Website <${env.FORM_FROM}>`,
    `To: <${env.FORM_TO}>`,
    `Reply-To: <${sub.email}>`,
    `Subject: ${subject}`,
    `Message-ID: <${sub.id}@${env.FORM_FROM!.split('@')[1]}>`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    '',
    text,
  ].join('\r\n');
  // @ts-ignore EmailMessage is provided by the Workers runtime
  const { EmailMessage } = await import('cloudflare:email');
  await env.SEND_EMAIL!.send(new EmailMessage(env.FORM_FROM!, env.FORM_TO!, raw));
}

async function listSubmissions(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const token = url.searchParams.get('token') || request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) return json({ ok: false, message: 'Unauthorized' }, 401);
  if (!env.SUBMISSIONS) return json({ ok: false, message: 'No SUBMISSIONS KV binding' }, 500);

  const rows: Submission[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.SUBMISSIONS.list({ prefix: 'sub:', cursor });
    for (const k of page.keys) {
      const v = await env.SUBMISSIONS.get(k.name);
      if (v) rows.push(JSON.parse(v));
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  rows.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

  if (url.searchParams.get('format') === 'json') return json({ ok: true, count: rows.length, rows });
  const cols = ['submittedAt', ...Object.keys(FIELDS)] as (keyof Submission)[];
  const esc = (s: string) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  return new Response(csv, {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="questionnaire-answers.csv"' },
  });
}

function reply(wantsJson: boolean, status: number, message: string, request: Request): Response {
  if (wantsJson) return json({ ok: status < 300, message }, status);
  // No-JS fallback: go to the thank-you page, or back to the form with the error.
  const dest = new URL(status < 300 ? '/thanks' : request.headers.get('referer') || '/questionnaire', request.url);
  if (status >= 300) dest.searchParams.set('form_error', message);
  return Response.redirect(dest.toString(), 303);
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}
