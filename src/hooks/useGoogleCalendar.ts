import { useCallback, useEffect, useRef, useState } from 'react';
import { db } from '../db/database';
import { setTaskGoogleEventId, updateTask } from '../db/repositories';
import type { GoogleCalendarEvent, Task } from '../db/types';
import { getSupabaseClient } from '../services/supabase';
import {
  deleteGoogleCalendarEvent,
  disconnectGoogleCalendar,
  exchangeGoogleCalendarCode,
  fetchGoogleCalendarStatus,
  getGoogleCalendarAuthUrl,
  listGoogleCalendarEvents,
  upsertGoogleCalendarEvent,
} from '../services/googleCalendar';

const EVENTS_CACHE_KEY = 'todomind-gcal-events-cache';

// Captura o retorno OAuth logo na carga inicial da página (antes de qualquer replaceState)
let pendingOAuthCode: string | null = null;
if (typeof window !== 'undefined') {
  const initialParams = new URLSearchParams(window.location.search);
  const code = initialParams.get('code');
  const state = initialParams.get('state') ?? '';
  if (code && state.startsWith('todomind_gcal:')) {
    pendingOAuthCode = code;
    initialParams.delete('code');
    initialParams.delete('state');
    initialParams.delete('scope');
    initialParams.delete('authuser');
    initialParams.delete('prompt');
    const nextSearch = initialParams.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);
  }
}

export interface GoogleCalendarController {
  connected: boolean;
  backendConfigured: boolean;
  backendAvailable: boolean;
  googleEmail: string | null;
  loading: boolean;
  syncing: boolean;
  events: GoogleCalendarEvent[];
  lastSyncedAt: number | null;
  lastError: string | null;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  refreshAndSync: (silent?: boolean) => Promise<void>;
  syncSingleTask: (task: Task) => Promise<void>;
  deleteTaskEvent: (googleEventId: string) => Promise<void>;
}

function readCachedEvents(): {
  events: GoogleCalendarEvent[];
  lastSyncedAt: number | null;
} {
  try {
    const raw = window.localStorage.getItem(EVENTS_CACHE_KEY);
    if (!raw) return { events: [], lastSyncedAt: null };
    const parsed = JSON.parse(raw) as {
      events?: GoogleCalendarEvent[];
      lastSyncedAt?: number | null;
    };
    return {
      events: Array.isArray(parsed.events) ? parsed.events : [],
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : null,
    };
  } catch {
    return { events: [], lastSyncedAt: null };
  }
}

function saveCachedEvents(
  events: GoogleCalendarEvent[],
  lastSyncedAt: number
): void {
  try {
    window.localStorage.setItem(
      EVENTS_CACHE_KEY,
      JSON.stringify({ events, lastSyncedAt })
    );
  } catch {
    // ignora quota
  }
}

export function useGoogleCalendar(
  userId: string | null,
  online: boolean,
  onNotify?: (message: string) => void
): GoogleCalendarController {
  const initialCache = readCachedEvents();

  const [connected, setConnected] = useState(false);
  const [backendConfigured, setBackendConfigured] = useState(true);
  const [backendAvailable, setBackendAvailable] = useState(true);
  const [googleEmail, setGoogleEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [events, setEvents] = useState<GoogleCalendarEvent[]>(
    initialCache.events
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(
    initialCache.lastSyncedAt
  );
  const [lastError, setLastError] = useState<string | null>(null);

  const connectedRef = useRef(connected);
  connectedRef.current = connected;
  const onlineRef = useRef(online);
  onlineRef.current = online;
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;

  const refreshAndSync = useCallback(
    async (silent = false) => {
      const supabase = getSupabaseClient();
      if (!supabase || !userId || !onlineRef.current || !connectedRef.current) {
        return;
      }

      setSyncing(true);
      setLastError(null);

      try {
        // 1) Busca eventos do Google Agenda (hoje + próximos 7 dias)
        const remoteEvents = await listGoogleCalendarEvents(supabase, 7);
        const now = Date.now();
        setEvents(remoteEvents);
        setLastSyncedAt(now);
        saveCachedEvents(remoteEvents, now);

        // 2) Sincronização bidirecional seletiva:
        //    - Atualiza tarefas locais vinculadas se o evento foi remarcado no Google Agenda
        //    - Envia tarefas locais com calendarSync=true e data definida que ainda não foram enviadas
        const allTasks = (await db.tasks.toArray()).filter((t) => !t.deletedAt);
        const remoteById = new Map(remoteEvents.map((ev) => [ev.id, ev]));

        let pushed = 0;
        let updatedFromCalendar = 0;

        for (const task of allTasks) {
          if (task.id == null) continue;

          if (task.calendarSync && task.dueDate && !task.completed) {
            const linked = task.googleEventId
              ? remoteById.get(task.googleEventId)
              : undefined;

            if (linked && linked.startDate) {
              const dateChanged = linked.startDate !== task.dueDate;
              const timeChanged =
                (linked.startTime ?? null) !== (task.dueTime ?? null);
              const titleChanged =
                linked.summary && linked.summary !== task.title;

              if (dateChanged || timeChanged || titleChanged) {
                await updateTask(task.id, {
                  title: linked.summary || task.title,
                  description: task.description,
                  priority: task.priority,
                  dueDate: linked.startDate,
                  dueTime: linked.startTime ?? null,
                  listId: task.listId,
                  subtasks: task.subtasks,
                  estimatedMinutes: task.estimatedMinutes,
                  energy: task.energy,
                  calendarSync: true,
                });
                updatedFromCalendar += 1;
              }
            } else if (!task.googleEventId) {
              const created = await upsertGoogleCalendarEvent(supabase, task);
              if (created.googleEventId) {
                await setTaskGoogleEventId(task.id, created.googleEventId);
                pushed += 1;
              }
            }
          }
        }

        // Recarrega eventos se criamos novos nesta sincronização
        if (pushed > 0) {
          const updatedEvents = await listGoogleCalendarEvents(supabase, 7);
          const refreshedAt = Date.now();
          setEvents(updatedEvents);
          setLastSyncedAt(refreshedAt);
          saveCachedEvents(updatedEvents, refreshedAt);
        }

        if (!silent) {
          if (pushed > 0 || updatedFromCalendar > 0) {
            onNotifyRef.current?.(
              `Google Agenda sincronizado (${pushed} enviado${pushed === 1 ? '' : 's'}, ${updatedFromCalendar} atualizado${updatedFromCalendar === 1 ? '' : 's'})`
            );
          } else {
            onNotifyRef.current?.('Google Agenda atualizado');
          }
        }
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Erro ao sincronizar com o Google Agenda.';
        setLastError(message);
        if (!silent) {
          onNotifyRef.current?.(message);
        }
      } finally {
        setSyncing(false);
      }
    },
    [userId]
  );

  // Verifica status da conexão e trata retorno OAuth (?code=...&state=todomind_gcal:...)
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || !userId) {
      setConnected(false);
      setGoogleEmail(null);
      return;
    }

    let cancelled = false;

    const init = async () => {
      if (!onlineRef.current) return;
      setLoading(true);
      setLastError(null);

      try {
        const params = new URLSearchParams(window.location.search);
        const urlCode = params.get('code');
        const urlState = params.get('state') ?? '';
        let oauthCode = pendingOAuthCode;
        pendingOAuthCode = null;

        if (!oauthCode && urlCode && urlState.startsWith('todomind_gcal:')) {
          oauthCode = urlCode;
          params.delete('code');
          params.delete('state');
          params.delete('scope');
          params.delete('authuser');
          params.delete('prompt');
          const nextSearch = params.toString();
          const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
          window.history.replaceState({}, '', nextUrl);
        }

        if (oauthCode) {
          const exchanged = await exchangeGoogleCalendarCode(
            supabase,
            oauthCode
          );
          if (cancelled) return;
          setBackendAvailable(true);
          setBackendConfigured(true);
          setConnected(exchanged.connected);
          connectedRef.current = exchanged.connected;
          setGoogleEmail(exchanged.googleEmail);
          onNotifyRef.current?.('Google Agenda conectado com sucesso!');
          void refreshAndSync(true);
          return;
        }

        const status = await fetchGoogleCalendarStatus(supabase);
        if (cancelled) return;
        setBackendAvailable(true);
        setBackendConfigured(status.configured);
        setConnected(status.connected);
        connectedRef.current = status.connected;
        setGoogleEmail(status.googleEmail);

        if (status.connected) {
          void refreshAndSync(true);
        }
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (
          msg.toLowerCase().includes('failed to send a request') ||
          msg.toLowerCase().includes('not found') ||
          msg.toLowerCase().includes('404')
        ) {
          setBackendAvailable(false);
        } else {
          setLastError(msg || 'Não foi possível verificar o Google Agenda.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [userId, online, refreshAndSync]);

  const connect = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase || !userId) {
      throw new Error('Entre na sua conta primeiro para conectar o Google Agenda.');
    }
    setLastError(null);
    const url = await getGoogleCalendarAuthUrl(supabase);
    window.location.href = url;
  }, [userId]);

  const disconnect = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase || !userId) return;
    setLoading(true);
    try {
      await disconnectGoogleCalendar(supabase);
      setConnected(false);
      connectedRef.current = false;
      setGoogleEmail(null);
      setEvents([]);
      window.localStorage.removeItem(EVENTS_CACHE_KEY);
      onNotifyRef.current?.('Google Agenda desconectado');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Erro ao desconectar agenda.';
      setLastError(msg);
      onNotifyRef.current?.(msg);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  const syncSingleTask = useCallback(
    async (task: Task) => {
      const supabase = getSupabaseClient();
      if (
        !supabase ||
        !userId ||
        !onlineRef.current ||
        !connectedRef.current ||
        task.id == null
      ) {
        return;
      }

      try {
        if (task.calendarSync && task.dueDate && !task.deletedAt) {
          const res = await upsertGoogleCalendarEvent(supabase, task);
          if (res.googleEventId && res.googleEventId !== task.googleEventId) {
            await setTaskGoogleEventId(task.id, res.googleEventId);
          }
          onNotifyRef.current?.('Evento atualizado no Google Agenda');
          void refreshAndSync(true);
        } else if (!task.calendarSync && task.googleEventId) {
          await deleteGoogleCalendarEvent(supabase, task.googleEventId);
          await setTaskGoogleEventId(task.id, null);
          onNotifyRef.current?.('Evento removido do Google Agenda');
          void refreshAndSync(true);
        }
      } catch (err) {
        console.error('[ToDoMind GCal syncSingleTask]', err);
        const msg =
          err instanceof Error
            ? err.message
            : 'Não foi possível atualizar no Google Agenda.';
        setLastError(msg);
        onNotifyRef.current?.(`Google Agenda: ${msg}`);
      }
    },
    [userId, refreshAndSync]
  );

  const deleteTaskEvent = useCallback(
    async (googleEventId: string) => {
      const supabase = getSupabaseClient();
      if (
        !supabase ||
        !userId ||
        !onlineRef.current ||
        !connectedRef.current ||
        !googleEventId
      ) {
        return;
      }
      try {
        await deleteGoogleCalendarEvent(supabase, googleEventId);
        void refreshAndSync(true);
      } catch {
        // falha silenciosa na exclusão remota
      }
    },
    [userId, refreshAndSync]
  );

  return {
    connected,
    backendConfigured,
    backendAvailable,
    googleEmail,
    loading,
    syncing,
    events,
    lastSyncedAt,
    lastError,
    connect,
    disconnect,
    refreshAndSync,
    syncSingleTask,
    deleteTaskEvent,
  };
}
