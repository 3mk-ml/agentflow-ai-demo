import { createHmac, timingSafeEqual, scryptSync, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { readConfig } from './config';
import { ApiError } from './http';

const rateBuckets = new Map<string, { count: number; expires: number }>();
function browserRequestOrigin(request: Request) {
  const internal = new URL(request.url);
  // Next can canonicalize the internal URL to localhost. The browser's Host
  // remains the authority used by its Origin header. Never trust forwarded-host.
  const authority = request.headers.get('host') || internal.host;
  if (!['http:', 'https:'].includes(internal.protocol) || !/^(?:[A-Za-z0-9.-]+|\[[0-9A-Fa-f:.]+\])(?::[0-9]{1,5})?$/.test(authority)) {
    throw new ApiError(403, 'The request Host header is invalid.', 'FORBIDDEN');
  }
  try {
    const browserUrl = new URL(`${internal.protocol}//${authority}`);
    if (!browserUrl.hostname) throw new Error('Missing hostname');
    return browserUrl;
  } catch { throw new ApiError(403, 'The request Host header is invalid.', 'FORBIDDEN'); }
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== browserRequestOrigin(request).origin) throw new ApiError(403, 'Cross-origin requests are not allowed.', 'FORBIDDEN');
  if (request.headers.get('sec-fetch-site') === 'cross-site') throw new ApiError(403, 'Cross-site requests are not allowed.', 'FORBIDDEN');
}
export function localBootstrap(request: Request) {
  sameOrigin(request);
  const host = browserRequestOrigin(request).hostname;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) throw new ApiError(403, 'Initial setup is available only on this computer.', 'LOCAL_SETUP_ONLY');
  const origin = request.headers.get('origin');
  if (!origin || new URL(origin).hostname !== host) throw new ApiError(403, 'Open local Settings in your browser to complete setup.', 'LOCAL_SETUP_ONLY');
}
export function rateLimit(request: Request, name: string, maximum = 30) {
  // A single trusted local deployment intentionally does not trust spoofable forwarded IP headers.
  const key = name;
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.expires < now) { rateBuckets.set(key, { count: 1, expires: now + 60000 }); return; }
  if (++bucket.count > maximum) throw new ApiError(429, 'Too many requests. Please wait a minute.', 'RATE_LIMITED');
}
export function hashPassword(password: string) { const salt = randomBytes(16).toString('hex'); return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`; }
export function checkPassword(password: string, hash: string) {
  if (hash.split(':').length !== 2) return false;
  const [salt, digest] = hash.split(':');
  if (!/^[a-f0-9]{32}$/.test(salt || '') || !/^[a-f0-9]{128}$/.test(digest || '')) return false;
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(digest, 'hex'));
}
export function secureEqual(a: string, b: string) { const aa = Buffer.from(a), bb = Buffer.from(b); return aa.length === bb.length && timingSafeEqual(aa, bb); }
export function signToken(payload: object, secret: string) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}
export function verifyToken(token: string | undefined, secret: string | undefined, role: string): { id: string; role: string; exp: number } | null {
  if (!token || !secret) return null;
  const pieces = token.split('.');
  if (pieces.length !== 2) return null;
  const [body, signature] = pieces;
  if (!/^[A-Za-z0-9_-]+$/.test(body) || !/^[A-Za-z0-9_-]{43}$/.test(signature) || !secureEqual(signature, createHmac('sha256', secret).update(body).digest('base64url'))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString());
    return data && typeof data === 'object' && !Array.isArray(data) && data.role === role && typeof data.id === 'string' && data.id.length > 0 && data.id.length <= 100 && typeof data.exp === 'number' && Number.isSafeInteger(data.exp) && data.exp > Date.now() ? { id: data.id, role: data.role, exp: data.exp } : null;
  } catch { return null; }
}
export async function isAdmin() { const config = await readConfig(); return Boolean(verifyToken((await cookies()).get('af_admin')?.value, config.signingSecret, 'admin')); }
export async function requireAdmin(request?: Request) { if (request && request.method !== 'GET') sameOrigin(request); if (!await isAdmin()) throw new ApiError(401, 'Sign in as an operator to access this area.', 'UNAUTHORIZED'); }
export async function requireSession() {
  const config = await readConfig();
  const session = verifyToken((await cookies()).get('af_session')?.value, config.signingSecret, 'customer');
  if (!session) throw new ApiError(401, 'Start a new conversation first.', 'SESSION_REQUIRED');
  return session.id;
}
export async function requireTool(request: Request) {
  const config = await readConfig();
  if (!config.toolSecret || !secureEqual(request.headers.get('x-agentflow-secret') || '', config.toolSecret)) throw new ApiError(401, 'Tool authentication failed.', 'UNAUTHORIZED');
}
