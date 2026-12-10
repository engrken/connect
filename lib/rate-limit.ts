import { createHash } from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export type RateLimitBucket = 'host-pin' | 'room-create';

/**
 * Vercel supplies x-real-ip at the edge. Do not trust an arbitrary
 * x-forwarded-for value as the primary identity because clients can spoof it.
 * A missing IP shares a conservative fallback bucket rather than bypassing limits.
 */
export function getRateLimitClientKey(request: Request): string {
  const ip = request.headers.get('x-real-ip')?.trim() || 'unknown-client';
  return createHash('sha256').update(ip).digest('hex');
}

export async function consumeRateLimit(
  request: Request,
  bucket: RateLimitBucket,
  limit: number,
  windowSeconds: number
): Promise<boolean> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc('consume_api_rate_limit', {
    p_bucket: bucket,
    p_key_hash: getRateLimitClientKey(request),
    p_limit: limit,
    p_window_seconds: windowSeconds
  });
  if (error) {
    console.error('[GatherPlay rate limit]', error);
    throw new Error('RATE_LIMIT_UNAVAILABLE');
  }
  return data === true;
}
