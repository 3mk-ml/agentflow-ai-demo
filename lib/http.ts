import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code = 'REQUEST_FAILED') { super(message); }
}
export function ok(data: unknown, status = 200) { return NextResponse.json({ data }, { status }); }
export function endpoint(fn: (request: Request, context?: any) => Promise<Response>) {
  return async (request: Request, context?: any) => {
    try { return await fn(request, context); }
    catch (error) {
      if (error instanceof ApiError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
      if (error instanceof ZodError) return NextResponse.json({ error: error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; '), code: 'VALIDATION_ERROR' }, { status: 400 });
      const code = (error as { code?: string }).code;
      if (code === '23P01' || code === '23505') return NextResponse.json({ error: 'This record conflicts with an existing record. Please refresh and choose another slot.', code: 'CONFLICT' }, { status: 409 });
      if (code === '23503') return NextResponse.json({ error: 'The related record was not found.', code: 'INVALID_REFERENCE' }, { status: 400 });
      if (code === '42501') return NextResponse.json({ error: 'The database role lacks required privileges. Use the Supabase PostgreSQL owner connection for migration and a privileged server-only connection for application access.', code: 'DATABASE_PERMISSION_DENIED' }, { status: 503 });
      if (code === '42P01' || code === '3F000') return NextResponse.json({ error: 'Database schema is not installed. Run npm run db:migrate after configuring Supabase.', code: 'MIGRATION_REQUIRED' }, { status: 503 });
      return NextResponse.json({ error: 'The operation could not be completed. Check integration diagnostics and server configuration.', code: 'INTEGRATION_ERROR' }, { status: 503 });
    }
  };
}
export async function json(request: Request) {
  if (Number(request.headers.get('content-length') || 0) > 400000) throw new ApiError(413, 'Request exceeds the 400 KB limit.');
  const raw = await request.text();
  if (raw.length > 400000) throw new ApiError(413, 'Request exceeds the 400 KB limit.');
  try { return JSON.parse(raw); } catch { throw new ApiError(400, 'Expected valid JSON.', 'INVALID_JSON'); }
}
export async function fetchWithRetry(url: string, init: RequestInit = {}, attempts = 2, timeout = 15000) {
  for (let i = 0; i < attempts; i++) {
    let response: Response;
    try { response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout), cache: 'no-store' }); }
    catch { if (i + 1 === attempts) throw new ApiError(503, 'The external service is unreachable or timed out.', 'UPSTREAM_UNAVAILABLE'); continue; }
    if ((response.status === 429 || response.status >= 500) && i + 1 < attempts) {
      const delay = Math.min(Number(response.headers.get('retry-after') || 1) * 1000, 3000);
      await new Promise(resolve => setTimeout(resolve, delay)); continue;
    }
    return response;
  }
  throw new ApiError(503, 'The external service is unavailable.');
}
