import Dexie, { type Table } from 'dexie';
import type { Task, TaskList } from './types';

function generateLocalUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const tpl = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx';
  return tpl.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export class ToDoMindDatabase extends Dexie {
  lists!: Table<TaskList, number>;
  tasks!: Table<Task, number>;

  constructor() {
    super('todomind_db');

    // Migration v1: Estrutura inicial do ToDoMind
    this.version(1).stores({
      lists: '++id, name, createdAt, updatedAt',
      tasks: '++id, listId, completed, priority, dueDate, createdAt',
    });

    // Migration v2 (v1.5): Visual em caixas (cor, ícone, fixar, ordem, caixa Despejo)
    this.version(2)
      .stores({
        lists: '++id, name, pinned, order, isInbox, createdAt, updatedAt',
        tasks: '++id, listId, completed, priority, dueDate, order, createdAt',
      })
      .upgrade(async (tx) => {
        let listIndex = 1;
        await tx
          .table('lists')
          .toCollection()
          .modify((list: Partial<TaskList>) => {
            list.color = list.color ?? 'blue';
            list.icon = list.icon ?? 'list';
            list.pinned = list.pinned ?? false;
            list.isInbox = list.isInbox ?? false;
            list.order = list.order ?? listIndex++;
          });

        let taskIndex = 1;
        await tx
          .table('tasks')
          .toCollection()
          .modify((task: Partial<Task>) => {
            task.order = task.order ?? taskIndex++;
          });
      });

    // Migration v3 (v1.6): Descrição da nota nas ações e modo de ordenação manual/automático
    this.version(3)
      .stores({
        lists: '++id, name, pinned, order, isInbox, createdAt, updatedAt',
        tasks: '++id, listId, completed, priority, dueDate, order, createdAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('lists')
          .toCollection()
          .modify((list: Partial<TaskList>) => {
            list.sortMode = list.sortMode ?? 'auto';
          });

        await tx
          .table('tasks')
          .toCollection()
          .modify((task: Partial<Task>) => {
            task.description = task.description ?? '';
          });
      });

    // Migration v4 (v2.0): Recursos TDAH (subtarefas, tempo, energia, rotinas reutilizáveis e horário)
    this.version(4)
      .stores({
        lists:
          '++id, name, pinned, order, isInbox, isReusable, archivedAt, createdAt, updatedAt',
        tasks:
          '++id, listId, completed, priority, dueDate, dueTime, energy, estimatedMinutes, order, createdAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('lists')
          .toCollection()
          .modify((list: Partial<TaskList>) => {
            list.isReusable = list.isReusable ?? false;
            list.archivedAt = list.archivedAt ?? null;
          });

        await tx
          .table('tasks')
          .toCollection()
          .modify((task: Partial<Task>) => {
            task.subtasks = task.subtasks ?? [];
            task.dueTime = task.dueTime ?? null;
            task.estimatedMinutes = task.estimatedMinutes ?? null;
            task.energy = task.energy ?? null;
          });
      });

    // Migration v5 (v3.0): Metadados de sincronização em nuvem (uuid, syncStatus, deletedAt, lastSyncedAt)
    this.version(5)
      .stores({
        lists:
          '++id, uuid, name, pinned, order, isInbox, isReusable, archivedAt, syncStatus, deletedAt, createdAt, updatedAt',
        tasks:
          '++id, uuid, listId, completed, priority, dueDate, dueTime, energy, estimatedMinutes, order, syncStatus, deletedAt, createdAt, updatedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('lists')
          .toCollection()
          .modify((list: Partial<TaskList>) => {
            list.uuid = list.uuid || generateLocalUuid();
            list.syncStatus = list.syncStatus ?? 'pending';
            list.deletedAt = list.deletedAt ?? null;
            list.lastSyncedAt = list.lastSyncedAt ?? null;
          });

        await tx
          .table('tasks')
          .toCollection()
          .modify((task: Partial<Task>) => {
            task.uuid = task.uuid || generateLocalUuid();
            task.syncStatus = task.syncStatus ?? 'pending';
            task.deletedAt = task.deletedAt ?? null;
            task.lastSyncedAt = task.lastSyncedAt ?? null;
          });
      });

    // Migration v6 (v4.0): Integração seletiva com Google Agenda (calendarSync, googleEventId, calendarAutoSync)
    this.version(6)
      .stores({
        lists:
          '++id, uuid, name, pinned, order, isInbox, isReusable, calendarAutoSync, archivedAt, syncStatus, deletedAt, createdAt, updatedAt',
        tasks:
          '++id, uuid, listId, completed, priority, dueDate, dueTime, energy, estimatedMinutes, calendarSync, googleEventId, order, syncStatus, deletedAt, createdAt, updatedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('lists')
          .toCollection()
          .modify((list: Partial<TaskList>) => {
            list.calendarAutoSync = list.calendarAutoSync ?? false;
          });

        await tx
          .table('tasks')
          .toCollection()
          .modify((task: Partial<Task>) => {
            task.calendarSync = task.calendarSync ?? false;
            task.googleEventId = task.googleEventId ?? null;
          });
      });

    // Migration v7 (v4.5): Compartilhamento de caixas específicas (ownerId, sharedByEmail, isShared)
    this.version(7)
      .stores({
        lists:
          '++id, uuid, name, pinned, order, isInbox, isReusable, calendarAutoSync, ownerId, isShared, archivedAt, syncStatus, deletedAt, createdAt, updatedAt',
        tasks:
          '++id, uuid, listId, completed, priority, dueDate, dueTime, energy, estimatedMinutes, calendarSync, googleEventId, ownerId, order, syncStatus, deletedAt, createdAt, updatedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('lists')
          .toCollection()
          .modify((list: Partial<TaskList>) => {
            list.ownerId = list.ownerId ?? null;
            list.sharedByEmail = list.sharedByEmail ?? null;
            list.isShared = list.isShared ?? false;
          });

        await tx
          .table('tasks')
          .toCollection()
          .modify((task: Partial<Task>) => {
            task.ownerId = task.ownerId ?? null;
          });
      });
  }
}

export const db = new ToDoMindDatabase();
