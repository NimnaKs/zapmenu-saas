/**
 * Server-only Supabase admin client and JWT session verification helpers.
 * NEVER import this file from any 'use client' module.
 */

import { createClient } from '@supabase/supabase-js';

function getSupabaseUrl() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  if (!url) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) must be configured.');
  }
  return url.replace(/\/$/, '');
}

export function getSupabaseAdminClient() {
  const url = getSupabaseUrl();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceRoleKey) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY is not set. Add your Supabase service-role key to .env.local (server-only, never NEXT_PUBLIC_).'
    );
  }
  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Verifies the caller's Supabase access token from the Authorization header.
 * Returns the authenticated Supabase User object, or null if unauthenticated/invalid.
 */
export async function verifySupabaseUserFromRequest(request) {
  const authHeader = request.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const accessToken = match?.[1]?.trim();
  if (!accessToken) return null;

  const url = getSupabaseUrl();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  if (!key) return null;

  const client = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const { data, error } = await client.auth.getUser(accessToken);
  if (error || !data?.user) return null;
  return data.user;
}
