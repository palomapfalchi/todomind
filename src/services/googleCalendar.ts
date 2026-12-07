import type { SupabaseClient } from '@supabase/supabase-js';
import type { GoogleCalendarEvent, Task } from '../db/types';

export interface GoogleCalendarStatus {
  configured: boolean;
  connected: boolean;
  googleEmail: string | null;
  calendarId: string;
}

const FUNCTION_NAME = 'google-calendar';

export function getBrowserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
  } catch {
    return 'America/Sao_Paulo';
  }
}

export function getGoogleCalendarRedirectUri(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

async function invokeCalendarFunction<T>(
  supabase: SupabaseClient,
  body: Record<string, unknown>
): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T & { error?: string }>(
    FUNCTION_NAME,
    { body }
  );

  if (error) {
    throw new Error(error.message || 'Edge Function google-calendar indisponível.');
  }
  if (data && typeof data === 'object' && 'error' in data && data.error) {
    throw new Error(String(data.error));
  }
  return data as T;
}

export async function fetchGoogleCalendarStatus(
  supabase: SupabaseClient
): Promise<GoogleCalendarStatus> {
  return invokeCalendarFunction<GoogleCalendarStatus>(supabase, {
    action: 'status',
  });
}

export async function getGoogleCalendarAuthUrl(
  supabase: SupabaseClient
): Promise<string> {
  const res = await invokeCalendarFunction<{ url: string }>(supabase, {
    action: 'auth-url',
    redirectUri: getGoogleCalendarRedirectUri(),
  });
  return res.url;
}

export async function exchangeGoogleCalendarCode(
  supabase: SupabaseClient,
  code: string
): Promise<{ connected: boolean; googleEmail: string | null; calendarId: string }> {
  return invokeCalendarFunction(supabase, {
    action: 'exchange-code',
    code,
    redirectUri: getGoogleCalendarRedirectUri(),
  });
}

export async function disconnectGoogleCalendar(
  supabase: SupabaseClient
): Promise<void> {
  await invokeCalendarFunction(supabase, { action: 'disconnect' });
}

export async function listGoogleCalendarEvents(
  supabase: SupabaseClient,
  daysAhead = 7
): Promise<GoogleCalendarEvent[]> {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const endRange = new Date(startOfToday);
  endRange.setDate(endRange.getDate() + daysAhead);
  endRange.setHours(23, 59, 59, 999);

  const res = await invokeCalendarFunction<{ events: GoogleCalendarEvent[] }>(
    supabase,
    {
      action: 'list-events',
      timeMin: startOfToday.toISOString(),
      timeMax: endRange.toISOString(),
    }
  );
  return Array.isArray(res?.events) ? res.events : [];
}

export async function upsertGoogleCalendarEvent(
  supabase: SupabaseClient,
  task: Task
): Promise<{ googleEventId: string; htmlLink?: string }> {
  return invokeCalendarFunction(supabase, {
    action: 'upsert-event',
    task: {
      uuid: task.uuid,
      title: task.title,
      description: task.description ?? '',
      dueDate: task.dueDate,
      dueTime: task.dueTime ?? null,
      estimatedMinutes: task.estimatedMinutes ?? 30,
      googleEventId: task.googleEventId ?? null,
      timeZone: getBrowserTimeZone(),
    },
  });
}

export async function deleteGoogleCalendarEvent(
  supabase: SupabaseClient,
  googleEventId: string
): Promise<void> {
  await invokeCalendarFunction(supabase, {
    action: 'delete-event',
    googleEventId,
  });
}

/**
 * Fallback instantâneo (1 toque): abre o evento pré-preenchido no Google Agenda
 * mesmo sem a Edge Function OAuth configurada.
 */
export function buildGoogleCalendarTemplateUrl(task: {
  title: string;
  description?: string;
  dueDate: string | null;
  dueTime?: string | null;
  estimatedMinutes?: number | null;
}): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: task.title,
    details: task.description
      ? `${task.description}\n\nCriado pelo ToDoMind`
      : 'Criado pelo ToDoMind',
  });

  if (task.dueDate) {
    const dateCompact = task.dueDate.replace(/-/g, '');
    if (task.dueTime) {
      const [hh, mm] = task.dueTime.split(':').map(Number);
      const [y, m, d] = task.dueDate.split('-').map(Number);
      const start = new Date(y, m - 1, d, hh, mm, 0);
      const duration = task.estimatedMinutes ?? 30;
      const end = new Date(start.getTime() + duration * 60_000);
      const fmtLocal = (dt: Date) =>
        `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(dt.getDate()).padStart(2, '0')}T${String(dt.getHours()).padStart(2, '0')}${String(dt.getMinutes()).padStart(2, '0')}00`;
      params.set('dates', `${fmtLocal(start)}/${fmtLocal(end)}`);
    } else {
      const [y, m, d] = task.dueDate.split('-').map(Number);
      const next = new Date(y, m - 1, d + 1);
      const nextCompact = `${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, '0')}${String(next.getDate()).padStart(2, '0')}`;
      params.set('dates', `${dateCompact}/${nextCompact}`);
    }
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
