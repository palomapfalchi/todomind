import type { SupabaseClient } from '@supabase/supabase-js';
import { db } from '../db/database';
import {
  createSubtaskId,
  ensureInboxList,
  generateUuid,
  isValidUuid,
} from '../db/repositories';
import type {
  BoxColorId,
  BoxIconId,
  EnergyLevel,
  EstimatedMinutes,
  ListSortMode,
  Priority,
  Subtask,
  Task,
  TaskList,
} from '../db/types';

const SYNC_CURSOR_PREFIX = 'todomind-sync-cursor:';
const CLOCK_SKEW_BUFFER_MS = 5000;

interface RemoteTaskListRow {
  user_id: string;
  uuid: string;
  name: string;
  color: string;
  icon: string;
  pinned: boolean;
  sort_order: number;
  is_inbox: boolean;
  sort_mode: string;
  is_reusable: boolean;
  calendar_auto_sync?: boolean;
  archived_at: number | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

interface RemoteTaskRow {
  user_id: string;
  uuid: string;
  list_uuid: string;
  title: string;
  description: string;
  priority: string;
  due_date: string | null;
  due_time: string | null;
  completed: boolean;
  sort_order: number;
  subtasks: unknown;
  estimated_minutes: number | null;
  energy: string | null;
  calendar_sync?: boolean;
  google_event_id?: string | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

export interface SyncRunResult {
  pulledLists: number;
  pulledTasks: number;
  pushedLists: number;
  pushedTasks: number;
  syncedAt: number;
}

const VALID_COLORS = new Set<BoxColorId>([
  'slate',
  'blue',
  'violet',
  'emerald',
  'amber',
  'rose',
  'cyan',
]);
const VALID_ICONS = new Set<BoxIconId>([
  'inbox',
  'shopping-cart',
  'gift',
  'calendar',
  'home',
  'briefcase',
  'heart',
  'sparkles',
  'book',
  'pill',
  'lightbulb',
  'list',
]);
const VALID_PRIORITIES = new Set<Priority>(['baixa', 'media', 'alta']);
const VALID_ENERGIES = new Set<EnergyLevel>(['baixa', 'media', 'alta']);
const VALID_MINUTES = new Set<EstimatedMinutes>([2, 5, 15, 30, 60]);

export function getSyncCursor(userId: string): number {
  try {
    const raw = window.localStorage.getItem(`${SYNC_CURSOR_PREFIX}${userId}`);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function setSyncCursor(userId: string, timestamp: number): void {
  try {
    window.localStorage.setItem(
      `${SYNC_CURSOR_PREFIX}${userId}`,
      String(timestamp)
    );
  } catch {
    // ignora quota de storage
  }
}

export function clearSyncCursor(userId: string): void {
  try {
    window.localStorage.removeItem(`${SYNC_CURSOR_PREFIX}${userId}`);
  } catch {
    // ignora
  }
}

function normalizeRemoteSubtasks(raw: unknown): Subtask[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is Partial<Subtask> =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as Partial<Subtask>).title === 'string' &&
        (item as Partial<Subtask>).title!.trim().length > 0
    )
    .map((item) => ({
      id: typeof item.id === 'string' && item.id ? item.id : createSubtaskId(),
      title: item.title!.trim(),
      completed: Boolean(item.completed),
    }));
}

function toSafeNumber(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

async function ensureAllLocalUuids(): Promise<void> {
  const [lists, tasks] = await Promise.all([
    db.lists.toArray(),
    db.tasks.toArray(),
  ]);

  await db.transaction('rw', db.lists, db.tasks, async () => {
    for (const list of lists) {
      if (list.id != null && !isValidUuid(list.uuid)) {
        await db.lists.update(list.id, {
          uuid: generateUuid(),
          syncStatus: 'pending',
        });
      }
    }
    for (const task of tasks) {
      if (task.id != null && !isValidUuid(task.uuid)) {
        await db.tasks.update(task.id, {
          uuid: generateUuid(),
          syncStatus: 'pending',
        });
      }
    }
  });
}

function mapRemoteListToLocal(
  row: RemoteTaskListRow,
  syncTime: number,
  currentUserId: string,
  shareInfo?: { ownerEmail: string | null; isShared: boolean }
): Omit<TaskList, 'id'> {
  const color: BoxColorId = VALID_COLORS.has(row.color as BoxColorId)
    ? (row.color as BoxColorId)
    : 'blue';
  const icon: BoxIconId = VALID_ICONS.has(row.icon as BoxIconId)
    ? (row.icon as BoxIconId)
    : row.is_inbox
      ? 'inbox'
      : 'list';
  const sortMode: ListSortMode = row.sort_mode === 'manual' ? 'manual' : 'auto';
  const isForeignOwner = row.user_id !== currentUserId;

  return {
    uuid: row.uuid,
    name: row.name,
    color,
    icon,
    pinned: Boolean(row.pinned),
    order: toSafeNumber(row.sort_order, 0),
    isInbox: isForeignOwner ? false : Boolean(row.is_inbox),
    sortMode,
    isReusable: Boolean(row.is_reusable),
    calendarAutoSync: Boolean(row.calendar_auto_sync),
    ownerId: row.user_id,
    sharedByEmail: isForeignOwner ? shareInfo?.ownerEmail ?? 'Compartilhada' : null,
    isShared: isForeignOwner ? true : Boolean(shareInfo?.isShared),
    archivedAt: toNullableNumber(row.archived_at),
    createdAt: toSafeNumber(row.created_at, syncTime),
    updatedAt: toSafeNumber(row.updated_at, syncTime),
    deletedAt: toNullableNumber(row.deleted_at),
    syncStatus: 'synced',
    lastSyncedAt: syncTime,
  };
}

function mapRemoteTaskToLocal(
  row: RemoteTaskRow,
  localListId: number,
  syncTime: number
): Omit<Task, 'id'> {
  const priority: Priority = VALID_PRIORITIES.has(row.priority as Priority)
    ? (row.priority as Priority)
    : 'media';
  const energy: EnergyLevel | null =
    row.energy && VALID_ENERGIES.has(row.energy as EnergyLevel)
      ? (row.energy as EnergyLevel)
      : null;
  const est =
    row.estimated_minutes != null &&
    VALID_MINUTES.has(Number(row.estimated_minutes) as EstimatedMinutes)
      ? (Number(row.estimated_minutes) as EstimatedMinutes)
      : null;

  return {
    uuid: row.uuid,
    listId: localListId,
    title: row.title,
    description: row.description ?? '',
    priority,
    dueDate: row.due_date ?? null,
    dueTime: row.due_date ? row.due_time ?? null : null,
    completed: Boolean(row.completed),
    order: toSafeNumber(row.sort_order, 0),
    subtasks: normalizeRemoteSubtasks(row.subtasks),
    estimatedMinutes: est,
    energy,
    calendarSync: Boolean(row.calendar_sync),
    googleEventId: row.google_event_id ?? null,
    ownerId: row.user_id,
    createdAt: toSafeNumber(row.created_at, syncTime),
    updatedAt: toSafeNumber(row.updated_at, syncTime),
    deletedAt: toNullableNumber(row.deleted_at),
    syncStatus: 'synced',
    lastSyncedAt: syncTime,
  };
}

function toSafeInt(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function toNullableInt(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function mapLocalListToRemote(
  list: TaskList,
  userId: string
): RemoteTaskListRow {
  const now = Date.now();
  return {
    user_id: userId,
    uuid: list.uuid!,
    name: typeof list.name === 'string' && list.name.trim() ? list.name : 'Sem nome',
    color: list.color ?? 'blue',
    icon: list.icon ?? (list.isInbox ? 'inbox' : 'list'),
    pinned: Boolean(list.pinned),
    sort_order: toSafeInt(list.order, 0),
    is_inbox: Boolean(list.isInbox),
    sort_mode: list.sortMode === 'manual' ? 'manual' : 'auto',
    is_reusable: Boolean(list.isReusable),
    calendar_auto_sync: Boolean(list.calendarAutoSync),
    archived_at: toNullableInt(list.archivedAt),
    created_at: toSafeInt(list.createdAt, now),
    updated_at: toSafeInt(list.updatedAt, now),
    deleted_at: toNullableInt(list.deletedAt),
  };
}

function mapLocalTaskToRemote(
  task: Task,
  listUuid: string,
  userId: string
): RemoteTaskRow {
  const now = Date.now();
  return {
    user_id: userId,
    uuid: task.uuid!,
    list_uuid: listUuid,
    title: typeof task.title === 'string' ? task.title : '',
    description: typeof task.description === 'string' ? task.description : '',
    priority: task.priority ?? 'media',
    due_date: task.dueDate ?? null,
    due_time: task.dueDate ? task.dueTime ?? null : null,
    completed: Boolean(task.completed),
    sort_order: toSafeInt(task.order, 0),
    subtasks: Array.isArray(task.subtasks) ? task.subtasks : [],
    estimated_minutes: toNullableInt(task.estimatedMinutes),
    energy: task.energy ?? null,
    calendar_sync: Boolean(task.calendarSync),
    google_event_id: task.googleEventId ?? null,
    created_at: toSafeInt(task.createdAt, now),
    updated_at: toSafeInt(task.updatedAt, now),
    deleted_at: toNullableInt(task.deletedAt),
  };
}

function dedupeByUuid<T extends { uuid?: string; updatedAt: number }>(
  items: T[]
): T[] {
  const map = new Map<string, T>();
  for (const item of items) {
    if (!item.uuid) continue;
    const prev = map.get(item.uuid);
    if (!prev || item.updatedAt >= prev.updatedAt) {
      map.set(item.uuid, item);
    }
  }
  return Array.from(map.values());
}

export async function runCloudSync(
  supabase: SupabaseClient,
  userId: string,
  options?: { forceFullPull?: boolean }
): Promise<SyncRunResult> {
  await ensureInboxList();
  await ensureAllLocalUuids();

  const syncStart = Date.now();
  const prevCursor = options?.forceFullPull ? 0 : getSyncCursor(userId);
  const querySince =
    prevCursor > 0 ? Math.max(0, prevCursor - CLOCK_SKEW_BUFFER_MS) : 0;

  // 1) PULL — Busca alterações remotas de listas (próprias + compartilhadas via RLS) e tarefas
  let listQuery = supabase
    .from('task_lists')
    .select('*')
    .order('updated_at', { ascending: true });
  if (querySince > 0) {
    listQuery = listQuery.gt('updated_at', querySince);
  }

  let taskQuery = supabase
    .from('tasks')
    .select('*')
    .order('updated_at', { ascending: true });
  if (querySince > 0) {
    taskQuery = taskQuery.gt('updated_at', querySince);
  }

  const sharesPromise = supabase
    .from('list_shares')
    .select('owner_id, list_uuid, owner_email, member_email')
    .then(
      (res) => (res.error ? [] : (res.data ?? [])),
      () => []
    );

  const [listsRes, tasksRes, sharesRows] = await Promise.all([
    listQuery,
    taskQuery,
    sharesPromise,
  ]);
  if (listsRes.error) {
    throw new Error(
      `Erro ao baixar caixas da nuvem: ${listsRes.error.message}`
    );
  }
  if (tasksRes.error) {
    throw new Error(
      `Erro ao baixar ações da nuvem: ${tasksRes.error.message}`
    );
  }

  const shareMetaByListUuid = new Map<
    string,
    { ownerEmail: string | null; isShared: boolean }
  >();
  for (const s of sharesRows as Array<{
    owner_id: string;
    list_uuid: string;
    owner_email: string | null;
    member_email: string;
  }>) {
    shareMetaByListUuid.set(s.list_uuid, {
      ownerEmail: s.owner_email ?? null,
      isShared: true,
    });
  }

  const remoteLists = (listsRes.data ?? []) as RemoteTaskListRow[];
  const remoteTasks = (tasksRes.data ?? []) as RemoteTaskRow[];
  const remoteListUuids = new Set(remoteLists.map((r) => r.uuid));
  const remoteTaskUuids = new Set(remoteTasks.map((r) => r.uuid));

  let pulledLists = 0;
  let pulledTasks = 0;
  let maxObservedRemoteUpdatedAt = prevCursor;

  // 2) MERGE (Last-Write-Wins por updatedAt) + Reconciliação inteligente da caixa Despejo
  await db.transaction('rw', db.lists, db.tasks, async () => {
    const localLists = await db.lists.toArray();
    const localListsByUuid = new Map<string, TaskList>();
    for (const l of localLists) {
      if (l.uuid) localListsByUuid.set(l.uuid, l);
    }

    // Evita duas caixas "Despejo" ao entrar em um novo dispositivo:
    // considera apenas a caixa Despejo do próprio usuário
    const remoteActiveInbox = remoteLists.find(
      (r) => r.user_id === userId && r.is_inbox && r.deleted_at == null
    );
    const localActiveInbox = localLists.find((l) => l.isInbox && !l.deletedAt);

    if (
      remoteActiveInbox &&
      localActiveInbox?.id != null &&
      localActiveInbox.uuid &&
      localActiveInbox.uuid !== remoteActiveInbox.uuid &&
      !localListsByUuid.has(remoteActiveInbox.uuid)
    ) {
      const oldUuid = localActiveInbox.uuid;
      const mergedInbox = mapRemoteListToLocal(
        remoteActiveInbox,
        syncStart,
        userId
      );
      if (localActiveInbox.updatedAt > mergedInbox.updatedAt) {
        await db.lists.update(localActiveInbox.id, {
          uuid: remoteActiveInbox.uuid,
          ownerId: userId,
          syncStatus: 'pending',
        });
      } else {
        await db.lists.update(localActiveInbox.id, mergedInbox);
      }
      localListsByUuid.delete(oldUuid);
      localListsByUuid.set(remoteActiveInbox.uuid, {
        ...localActiveInbox,
        ...mergedInbox,
        id: localActiveInbox.id,
        uuid: remoteActiveInbox.uuid,
      });
      pulledLists += 1;
    }

    for (const row of remoteLists) {
      const rowUpdatedAt = toSafeNumber(row.updated_at, syncStart);
      if (rowUpdatedAt > maxObservedRemoteUpdatedAt) {
        maxObservedRemoteUpdatedAt = rowUpdatedAt;
      }

      const existing = localListsByUuid.get(row.uuid);
      const mapped = mapRemoteListToLocal(
        row,
        syncStart,
        userId,
        shareMetaByListUuid.get(row.uuid)
      );

      if (!existing) {
        if (mapped.deletedAt == null) {
          const newId = await db.lists.add(mapped);
          localListsByUuid.set(row.uuid, { ...mapped, id: newId });
          pulledLists += 1;
        }
        continue;
      }

      if (existing.id == null) continue;

      const localIsUnsyncedAndNewer =
        existing.syncStatus === 'pending' &&
        existing.updatedAt > mapped.updatedAt;

      if (!localIsUnsyncedAndNewer && mapped.updatedAt >= existing.updatedAt) {
        await db.lists.update(existing.id, mapped);
        localListsByUuid.set(row.uuid, { ...mapped, id: existing.id });
        pulledLists += 1;
      }
    }

    // Atualiza flag isShared nas caixas próprias conforme list_shares
    for (const l of localLists) {
      if (l.id != null && l.uuid && (!l.ownerId || l.ownerId === userId)) {
        const nextShared = shareMetaByListUuid.has(l.uuid);
        if (Boolean(l.isShared) !== nextShared) {
          await db.lists.update(l.id, { isShared: nextShared });
        }
      }
    }

    // Mapa atualizado de list_uuid -> local listId
    const refreshedLists = await db.lists.toArray();
    const uuidToListId = new Map<string, number>();
    let fallbackInboxId: number | null = null;
    for (const l of refreshedLists) {
      if (l.uuid && l.id != null) {
        uuidToListId.set(l.uuid, l.id);
      }
      if (l.isInbox && !l.deletedAt && l.id != null) {
        fallbackInboxId = l.id;
      }
    }

    const localTasks = await db.tasks.toArray();
    const localTasksByUuid = new Map<string, Task>();
    for (const t of localTasks) {
      if (t.uuid) localTasksByUuid.set(t.uuid, t);
    }

    for (const row of remoteTasks) {
      const rowUpdatedAt = toSafeNumber(row.updated_at, syncStart);
      if (rowUpdatedAt > maxObservedRemoteUpdatedAt) {
        maxObservedRemoteUpdatedAt = rowUpdatedAt;
      }

      const targetListId = uuidToListId.get(row.list_uuid) ?? fallbackInboxId;
      if (targetListId == null) continue;

      const existing = localTasksByUuid.get(row.uuid);
      const mapped = mapRemoteTaskToLocal(row, targetListId, syncStart);

      if (!existing) {
        if (mapped.deletedAt == null) {
          const newId = await db.tasks.add(mapped);
          localTasksByUuid.set(row.uuid, { ...mapped, id: newId });
          pulledTasks += 1;
        }
        continue;
      }

      if (existing.id == null) continue;

      const localIsUnsyncedAndNewer =
        existing.syncStatus === 'pending' &&
        existing.updatedAt > mapped.updatedAt;

      if (!localIsUnsyncedAndNewer && mapped.updatedAt >= existing.updatedAt) {
        await db.tasks.update(existing.id, mapped);
        localTasksByUuid.set(row.uuid, { ...mapped, id: existing.id });
        pulledTasks += 1;
      }
    }
  });

  // 3) PUSH — Envia alterações locais pendentes (e migra todos os dados locais na 1ª sincronização)
  const isFirstFullSync = prevCursor === 0;
  const [currentLists, currentTasks] = await Promise.all([
    db.lists.toArray(),
    db.tasks.toArray(),
  ]);

  const listIdToUuid = new Map<number, string>();
  const listIdToOwner = new Map<number, string>();
  for (const l of currentLists) {
    if (l.id != null && l.uuid) {
      listIdToUuid.set(l.id, l.uuid);
      listIdToOwner.set(l.id, l.ownerId || userId);
    }
  }

  const tasksToPush = dedupeByUuid(
    currentTasks.filter((t) => {
      if (!t.uuid) return false;
      const parentUuid = listIdToUuid.get(t.listId);
      if (!parentUuid) return false;
      if (t.syncStatus !== 'synced') return true;
      if (isFirstFullSync && !t.deletedAt && !remoteTaskUuids.has(t.uuid)) {
        return true;
      }
      return false;
    })
  );

  // Garante que as listas pai de todas as tarefas a enviar também existam na nuvem (evita erro de FK)
  const requiredParentListIds = new Set<number>(
    tasksToPush.map((t) => t.listId)
  );

  const listsToPush = dedupeByUuid(
    currentLists.filter((l) => {
      if (!l.uuid) return false;
      if (l.syncStatus !== 'synced') return true;
      if (isFirstFullSync && !l.deletedAt && !remoteListUuids.has(l.uuid)) {
        return true;
      }
      if (
        l.id != null &&
        requiredParentListIds.has(l.id) &&
        (!isFirstFullSync || !remoteListUuids.has(l.uuid))
      ) {
        return true;
      }
      return false;
    })
  );

  let pushedLists = 0;
  if (listsToPush.length > 0) {
    const payload = listsToPush.map((l) =>
      mapLocalListToRemote(l, l.ownerId || userId)
    );
    const { error } = await supabase
      .from('task_lists')
      .upsert(payload, { onConflict: 'user_id,uuid' });
    if (error) {
      throw new Error(`Erro ao enviar caixas para a nuvem: ${error.message}`);
    }

    const pushTime = Date.now();
    await db.transaction('rw', db.lists, async () => {
      for (const l of listsToPush) {
        if (l.id == null) continue;
        // Só marca como synced se não foi alterado de novo durante o upload
        const fresh = await db.lists.get(l.id);
        if (fresh && fresh.updatedAt === l.updatedAt) {
          await db.lists.update(l.id, {
            syncStatus: 'synced',
            lastSyncedAt: pushTime,
          });
        }
      }
    });
    pushedLists = listsToPush.length;
  }

  let pushedTasks = 0;
  if (tasksToPush.length > 0) {
    const payload = tasksToPush
      .map((t) => {
        const listUuid = listIdToUuid.get(t.listId);
        const targetOwnerId = listIdToOwner.get(t.listId) || userId;
        return listUuid ? mapLocalTaskToRemote(t, listUuid, targetOwnerId) : null;
      })
      .filter((row): row is RemoteTaskRow => row !== null);

    if (payload.length > 0) {
      const { error } = await supabase
        .from('tasks')
        .upsert(payload, { onConflict: 'user_id,uuid' });
      if (error) {
        throw new Error(`Erro ao enviar ações para a nuvem: ${error.message}`);
      }

      const pushTime = Date.now();
      await db.transaction('rw', db.tasks, async () => {
        for (const t of tasksToPush) {
          if (t.id == null) continue;
          const fresh = await db.tasks.get(t.id);
          if (fresh && fresh.updatedAt === t.updatedAt) {
            await db.tasks.update(t.id, {
              syncStatus: 'synced',
              lastSyncedAt: pushTime,
            });
          }
        }
      });
      pushedTasks = payload.length;
    }
  }

  const syncedAt = Date.now();
  setSyncCursor(userId, Math.max(maxObservedRemoteUpdatedAt, syncStart));

  return {
    pulledLists,
    pulledTasks,
    pushedLists,
    pushedTasks,
    syncedAt,
  };
}
