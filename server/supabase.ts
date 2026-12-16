import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export class SupabaseConfigError extends Error {
  status = 503;
  constructor(message: string) {
    super(message);
  }
}

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

export function getMissingSupabaseVars(): string[] {
  const url =
    process.env.SUPABASE_URL?.trim() ||
    process.env.VITE_SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    '';
  const anonKey =
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';

  const missing: string[] = [];
  if (!url) missing.push('SUPABASE_URL');
  if (!anonKey) missing.push('SUPABASE_ANON_KEY');
  if (!serviceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  return missing;
}

export function getSupabaseConfig(): SupabaseConfig {
  const url =
    process.env.SUPABASE_URL?.trim() ||
    process.env.VITE_SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    '';
  const anonKey =
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';

  const missing = getMissingSupabaseVars();
  if (missing.length > 0) {
    throw new SupabaseConfigError(
      `Supabase database is not configured. Missing environment variables: ${missing.join(', ')}. Add them in Vercel Project Settings (or .env) and run supabase/schema.sql in your Supabase SQL Editor.`
    );
  }

  return { url, anonKey, serviceRoleKey };
}

export function createSupabaseAdmin(): SupabaseClient {
  const { url, serviceRoleKey } = getSupabaseConfig();
  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function createSupabaseAnon(): SupabaseClient {
  const { url, anonKey } = getSupabaseConfig();
  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function createSupabaseRlsClient(accessToken: string): SupabaseClient {
  const { url, anonKey } = getSupabaseConfig();
  return createClient(url, anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function mapSupabaseError(err: { code?: string; message?: string; details?: string } | null, fallback: string): { status: number; message: string } {
  if (!err) return { status: 500, message: fallback };
  const msg = err.message || fallback;
  if (err.code === '23505') {
    if (msg.includes('roll_number')) {
      return { status: 400, message: 'A student with that USN / Roll Number already exists.' };
    }
    if (msg.includes('username')) {
      return { status: 400, message: 'That username is already in use.' };
    }
    if (msg.includes('subjects_teacher_user_id_code_key')) {
      return { status: 400, message: 'That subject code already exists in your curriculum.' };
    }
    return { status: 400, message: 'Duplicate record detected. Please check your entries.' };
  }
  if (err.code === '42501') {
    return { status: 403, message: 'Access Denied by database security policy.' };
  }
  if (err.code === '42P01') {
    return {
      status: 503,
      message: 'Database tables are not initialized yet. Run supabase/schema.sql in your Supabase SQL Editor.',
    };
  }
  return { status: 500, message: msg };
}
