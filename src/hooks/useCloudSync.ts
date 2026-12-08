import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import { subscribeLocalChanges } from '../db/repositories';
import {
  clearManualSupabaseConfig,
  getSupabaseClient,
  getSupabaseConfig,
  saveManualSupabaseConfig,
  type SupabaseConfigSource,
} from '../services/supabase';
import { clearSyncCursor, runCloudSync } from '../services/syncEngine';

export type CloudSyncState =
  | 'unconfigured'
  | 'signed_out'
  | 'offline'
  | 'syncing'
  | 'synced'
  | 'error';

export interface CloudSyncController {
  configured: boolean;
  configSource: SupabaseConfigSource;
  user: User | null;
  authLoading: boolean;
  online: boolean;
  syncState: CloudSyncState;
  lastSyncedAt: number | null;
  lastError: string | null;
  pendingCount: number;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUpWithPassword: (
    email: string,
    password: string
  ) => Promise<{ needsEmailConfirmation: boolean }>;
  sendMagicLink: (email: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  syncNow: (forceFullPull?: boolean) => Promise<boolean>;
  configureSupabase: (url: string, anonKey: string) => void;
  resetManualSupabaseConfig: () => void;
}

const DEBOUNCE_SYNC_MS = 1400;

function getAuthRedirectUrl(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

export function useCloudSync(
  onNotify?: (message: string) => void
): CloudSyncController {
  const [configVersion, setConfigVersion] = useState(0);
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [online, setOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const rerunQueuedRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);
  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;
  const onlineRef = useRef<boolean>(online);
  onlineRef.current = online;
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;

  const config = getSupabaseConfig();
  const configured = config.source !== 'none';
  const user = session?.user ?? null;

  // Conta itens locais ainda pendentes de sincronização
  const pendingCount =
    useLiveQuery(async () => {
      const [lists, tasks] = await Promise.all([
        db.lists.toArray(),
        db.tasks.toArray(),
      ]);
      const pLists = lists.filter((l) => l.syncStatus !== 'synced').length;
      const pTasks = tasks.filter((t) => t.syncStatus !== 'synced').length;
      return pLists + pTasks;
    }, []) ?? 0;

  const performSync = useCallback(
    async (options?: {
      forceFullPull?: boolean;
      silent?: boolean;
      isInitialMigration?: boolean;
    }): Promise<boolean> => {
      const supabase = getSupabaseClient();
      const activeUser = sessionRef.current?.user;
      if (!supabase || !activeUser || !onlineRef.current) {
        return false;
      }

      if (inFlightRef.current) {
        rerunQueuedRef.current = true;
        return false;
      }

      inFlightRef.current = true;
      setSyncing(true);
      setLastError(null);

      try {
        const result = await runCloudSync(supabase, activeUser.id, {
          forceFullPull: options?.forceFullPull,
        });
        setLastSyncedAt(result.syncedAt);

        if (options?.isInitialMigration) {
          const totalMoved =
            result.pushedLists +
            result.pushedTasks +
            result.pulledLists +
            result.pulledTasks;
          if (totalMoved > 0) {
            onNotifyRef.current?.('Dados sincronizados com a sua conta');
          }
        } else if (!options?.silent) {
          onNotifyRef.current?.('Nuvem sincronizada com sucesso');
        }
        return true;
      } catch (err) {
        console.error('[ToDoMind Sync]', err);
        const message =
          err instanceof Error
            ? err.message
            : 'Não foi possível sincronizar agora.';
        setLastError(message);
        if (!options?.silent) {
          onNotifyRef.current?.(
            message.length > 95 ? `${message.slice(0, 92)}...` : message
          );
        }
        return false;
      } finally {
        inFlightRef.current = false;
        setSyncing(false);
        if (rerunQueuedRef.current) {
          rerunQueuedRef.current = false;
          void performSync({ silent: true });
        }
      }
    },
    []
  );

  // Monitora conectividade do dispositivo
  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      onlineRef.current = true;
      void performSync({ silent: true });
    };
    const handleOffline = () => {
      setOnline(false);
      onlineRef.current = false;
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && onlineRef.current) {
        void performSync({ silent: true });
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [performSync]);

  // Inicializa sessão e escuta login/logout no Supabase
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setSession(null);
      setAuthLoading(false);
      return;
    }

    let cancelled = false;
    setAuthLoading(true);

    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (cancelled) return;
        setSession(data.session ?? null);
        sessionRef.current = data.session ?? null;
        setAuthLoading(false);
        if (data.session?.user && onlineRef.current) {
          void performSync({ silent: true });
        }
      })
      .catch(() => {
        if (!cancelled) setAuthLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        if (cancelled) return;
        setSession(nextSession ?? null);
        sessionRef.current = nextSession ?? null;
        setLastError(null);

        if (
          (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') &&
          nextSession?.user &&
          onlineRef.current
        ) {
          void performSync({
            silent: event !== 'SIGNED_IN',
            isInitialMigration: event === 'SIGNED_IN',
          });
        }
      }
    );

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, [configVersion, performSync]);

  // Dispara sync em segundo plano com debounce sempre que houver escrita local
  useEffect(() => {
    const unsubscribe = subscribeLocalChanges(() => {
      if (!sessionRef.current?.user || !onlineRef.current) return;
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        void performSync({ silent: true });
      }, DEBOUNCE_SYNC_MS);
    });

    return () => {
      unsubscribe();
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [performSync]);

  const signInWithPassword = useCallback(
    async (email: string, password: string) => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase não configurado.');
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw new Error(error.message);
    },
    []
  );

  const signUpWithPassword = useCallback(
    async (email: string, password: string) => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase não configurado.');
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: getAuthRedirectUrl(),
        },
      });
      if (error) throw new Error(error.message);
      return { needsEmailConfirmation: !data.session };
    },
    []
  );

  const sendMagicLink = useCallback(async (email: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase não configurado.');
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: getAuthRedirectUrl(),
      },
    });
    if (error) throw new Error(error.message);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase não configurado.');
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: getAuthRedirectUrl(),
      },
    });
    if (error) throw new Error(error.message);
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    const activeUserId = sessionRef.current?.user.id;
    if (supabase) {
      await supabase.auth.signOut();
    }
    if (activeUserId) {
      clearSyncCursor(activeUserId);
    }
    setSession(null);
    setLastSyncedAt(null);
    setLastError(null);
  }, []);

  const syncNow = useCallback(
    async (forceFullPull = false) => {
      return performSync({ forceFullPull, silent: false });
    },
    [performSync]
  );

  const configureSupabase = useCallback((url: string, anonKey: string) => {
    saveManualSupabaseConfig(url, anonKey);
    setConfigVersion((v) => v + 1);
  }, []);

  const resetManualSupabaseConfig = useCallback(() => {
    clearManualSupabaseConfig();
    setSession(null);
    setLastSyncedAt(null);
    setLastError(null);
    setConfigVersion((v) => v + 1);
  }, []);

  let syncState: CloudSyncState;
  if (!configured) {
    syncState = 'unconfigured';
  } else if (!user) {
    syncState = 'signed_out';
  } else if (syncing) {
    syncState = 'syncing';
  } else if (!online) {
    syncState = 'offline';
  } else if (lastError) {
    syncState = 'error';
  } else {
    syncState = 'synced';
  }

  return {
    configured,
    configSource: config.source,
    user,
    authLoading,
    online,
    syncState,
    lastSyncedAt,
    lastError,
    pendingCount,
    signInWithPassword,
    signUpWithPassword,
    sendMagicLink,
    signInWithGoogle,
    signOut,
    syncNow,
    configureSupabase,
    resetManualSupabaseConfig,
  };
}
