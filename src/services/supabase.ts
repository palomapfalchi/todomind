import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const MANUAL_CONFIG_KEY = 'todomind-supabase-config';

export interface SupabaseManualConfig {
  url: string;
  anonKey: string;
}

export type SupabaseConfigSource = 'env' | 'manual' | 'none';

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

function readManualConfig(): SupabaseManualConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(MANUAL_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SupabaseManualConfig>;
    if (
      typeof parsed.url === 'string' &&
      parsed.url.trim().startsWith('http') &&
      typeof parsed.anonKey === 'string' &&
      parsed.anonKey.trim().length > 10
    ) {
      return { url: parsed.url.trim(), anonKey: parsed.anonKey.trim() };
    }
  } catch {
    // ignora JSON corrompido
  }
  return null;
}

export function getSupabaseConfig(): {
  url: string;
  anonKey: string;
  source: SupabaseConfigSource;
} {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

  if (envUrl && envKey) {
    return { url: envUrl, anonKey: envKey, source: 'env' };
  }

  const manual = readManualConfig();
  if (manual) {
    return { url: manual.url, anonKey: manual.anonKey, source: 'manual' };
  }

  return { url: '', anonKey: '', source: 'none' };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig().source !== 'none';
}

export function saveManualSupabaseConfig(url: string, anonKey: string): void {
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const cleanKey = anonKey.trim();
  if (!cleanUrl.startsWith('https://') && !cleanUrl.startsWith('http://')) {
    throw new Error('A URL do projeto Supabase deve começar com https://');
  }
  if (cleanKey.length < 20) {
    throw new Error('A Anon Key informada parece inválida.');
  }
  window.localStorage.setItem(
    MANUAL_CONFIG_KEY,
    JSON.stringify({ url: cleanUrl, anonKey: cleanKey })
  );
  cachedClient = null;
  cachedSignature = '';
}

export function clearManualSupabaseConfig(): void {
  window.localStorage.removeItem(MANUAL_CONFIG_KEY);
  cachedClient = null;
  cachedSignature = '';
}

export function getSupabaseClient(): SupabaseClient | null {
  const { url, anonKey, source } = getSupabaseConfig();
  if (source === 'none') return null;

  const signature = `${url}::${anonKey}`;
  if (cachedClient && cachedSignature === signature) {
    return cachedClient;
  }

  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'todomind-supabase-auth',
    },
  });
  cachedSignature = signature;
  return cachedClient;
}
