import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowUpDown,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  Calendar,
  CalendarClock,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  CornerDownLeft,
  GripVertical,
  Menu,
  Mic,
  MicOff,
  MoreVertical,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { getBoxIcon } from './constants/boxes';
import { db } from './db/database';
import {
  archiveList,
  createList,
  createTask,
  createTasksBatch,
  deleteListCascade,
  deleteTask,
  ensureInboxList,
  getLocalDateString,
  moveTaskToList,
  parseBatchLines,
  reorderList,
  reorderTask,
  reorderTaskToTarget,
  rescheduleOverdueTasks,
  resetListChecklist,
  scheduleTaskTimeBlock,
  setListSortMode,
  sortLists,
  sortTasks,
  toggleListPinned,
  toggleSubtaskCompleted,
  toggleTaskCompleted,
  unarchiveList,
  updateList,
  updateSubtaskTitle,
  updateTask,
} from './db/repositories';
import {
  ENERGY_LABEL,
  PRIORITY_LABEL,
  type BoxColorId,
  type BoxIconId,
  type EnergyLevel,
  type EstimatedMinutes,
  type ListSortMode,
  type Priority,
  type Subtask,
  type Task,
  type TaskList,
} from './db/types';
import { useCloudSync } from './hooks/useCloudSync';
import { useGoogleCalendar } from './hooks/useGoogleCalendar';
import { useLocalReminders } from './hooks/useLocalReminders';
import { useLowStimulus } from './hooks/useLowStimulus';
import { useMobileBackNavigation } from './hooks/useMobileBackNavigation';
import { useTheme } from './hooks/useTheme';
import { useVoiceCapture } from './hooks/useVoiceCapture';
import { triggerHaptic } from './utils/haptics';
import { AccountModal } from './components/AccountModal';
import { AgendaView } from './components/AgendaView';
import { BackupModal } from './components/BackupModal';
import { BoxCard } from './components/BoxCard';
import { BoxFormModal } from './components/BoxFormModal';
import { GoogleCalendarModal } from './components/GoogleCalendarModal';
import { Modal } from './components/Modal';
import { NavigationDrawer } from './components/NavigationDrawer';
import { OverdueBanner } from './components/OverdueBanner';
import { ProgressStatsView } from './components/ProgressStatsView';
import { QuickDumpBar } from './components/QuickDumpBar';
import { SearchOverlay } from './components/SearchOverlay';
import { ShareBoxModal } from './components/ShareBoxModal';
import { TaskFormModal } from './components/TaskFormModal';
import { TimeBlockModal } from './components/TimeBlockModal';
import { Toast } from './components/Toast';

type DragState = {
  kind: 'task';
  taskId: number;
  sourceListId: number;
  label: string;
  x: number;
  y: number;
  hoverListId: number | null;
  hoverTaskId: number | null;
} | null;

const STARTER_BOXES: Array<{
  name: string;
  color: BoxColorId;
  icon: BoxIconId;
  isReusable?: boolean;
  calendarAutoSync?: boolean;
}> = [
  { name: 'Mercado', color: 'emerald', icon: 'shopping-cart', isReusable: true },
  { name: 'Presentes', color: 'rose', icon: 'gift' },
  {
    name: 'Compromissos',
    color: 'amber',
    icon: 'calendar',
    calendarAutoSync: true,
  },
  { name: 'Casa', color: 'cyan', icon: 'home', isReusable: true },
];

function formatDueDate(
  dateStr: string,
  dueTime?: string | null
): { label: string; overdue: boolean } {
  const [year, month, day] = dateStr.split('-').map(Number);
  const target = new Date(year, month - 1, day);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const diffDays = Math.round(
    (target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );

  let base: string;
  if (diffDays === 0) base = 'Hoje';
  else if (diffDays === 1) base = 'Amanhã';
  else if (diffDays === -1) base = 'Ontem';
  else {
    base = target.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: target.getFullYear() !== today.getFullYear() ? 'numeric' : undefined,
    });
  }

  return {
    label: dueTime ? `${base} · ${dueTime}` : base,
    overdue: diffDays < 0,
  };
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const { lowStimulus, toggleLowStimulus } = useLowStimulus();
  const quickDumpInputRef = useRef<HTMLTextAreaElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const popTimerRef = useRef<number | null>(null);

  const [currentView, setCurrentView] = useState<
    'home' | 'agenda' | 'progress' | 'archived'
  >('home');
  const [selectedListId, setSelectedListId] = useState<number | null>(null);
  const [detailQuickInput, setDetailQuickInput] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [justCompletedTaskId, setJustCompletedTaskId] = useState<number | null>(
    null
  );

  // Menu Hambúrguer, Busca e Menu de Opções da Caixa (⋮)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuList, setMenuList] = useState<TaskList | null>(null);

  // Modos de reordenação + Drag-and-drop de ações
  const [reorderBoxesMode, setReorderBoxesMode] = useState(false);
  const [reorderTasksMode, setReorderTasksMode] = useState(false);
  const [dragState, setDragState] = useState<DragState>(null);
  const dragStateRef = useRef<DragState>(null);
  dragStateRef.current = dragState;

  // Modais de Caixa
  const [boxModalOpen, setBoxModalOpen] = useState(false);
  const [editingList, setEditingList] = useState<TaskList | null>(null);
  const [listToDelete, setListToDelete] = useState<TaskList | null>(null);

  // Modais de Ação, Backup, Conta, Google Agenda e Time-blocking
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [taskModalDefaultCalendar, setTaskModalDefaultCalendar] =
    useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [gcalModalOpen, setGcalModalOpen] = useState(false);
  const [timeBlockTask, setTimeBlockTask] = useState<Task | null>(null);
  const [shareBox, setShareBox] = useState<TaskList | null>(null);

  // Edição inline de micropasso no card da ação
  const [editingSubtask, setEditingSubtask] = useState<{
    taskId: number;
    subtaskId: string;
  } | null>(null);
  const [editingSubtaskTitle, setEditingSubtaskTitle] = useState('');

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (popTimerRef.current !== null) {
        window.clearTimeout(popTimerRef.current);
      }
    };
  }, []);

  // Garante a caixa permanente "Despejo" e trata atalhos PWA (?action=...)
  useEffect(() => {
    void ensureInboxList();

    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    if (action) {
      if (action === 'quick-dump') {
        setCurrentView('home');
        setSelectedListId(null);
        window.setTimeout(() => quickDumpInputRef.current?.focus(), 120);
      } else if (action === 'new-box') {
        setCurrentView('home');
        setSelectedListId(null);
        setEditingList(null);
        setBoxModalOpen(true);
      }
      params.delete('action');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  const cloud = useCloudSync(showToast);
  const gcal = useGoogleCalendar(
    cloud.user?.id ?? null,
    cloud.online,
    showToast
  );
  const detailVoice = useVoiceCapture(
    (spoken) => {
      setDetailQuickInput((prev) =>
        prev.trim() ? `${prev.trimEnd()}\n${spoken}` : spoken
      );
    },
    (errMsg) => showToast(errMsg)
  );

  // Queries reativas do IndexedDB (ignora registros com soft-delete)
  const rawLists = useLiveQuery(async () => {
    const all = await db.lists.toArray();
    return all.filter((l) => !l.deletedAt);
  }, []);
  const allTasks = useLiveQuery(async () => {
    const all = await db.tasks.toArray();
    return all.filter((t) => !t.deletedAt);
  }, []);

  const allSortedLists = useMemo(() => sortLists(rawLists ?? []), [rawLists]);

  const activeLists = useMemo(
    () => allSortedLists.filter((l) => !l.archivedAt),
    [allSortedLists]
  );

  const archivedLists = useMemo(
    () => allSortedLists.filter((l) => Boolean(l.archivedAt)),
    [allSortedLists]
  );

  const activeListsRef = useRef<TaskList[]>(activeLists);
  activeListsRef.current = activeLists;

  const listNamesById = useMemo(() => {
    const map = new Map<number, string>();
    for (const l of allSortedLists) {
      if (l.id != null) map.set(l.id, l.name);
    }
    return map;
  }, [allSortedLists]);

  const activeListIdSet = useMemo(() => {
    const set = new Set<number>();
    for (const l of activeLists) {
      if (l.id != null) set.add(l.id);
    }
    return set;
  }, [activeLists]);

  const {
    supported: remindersSupported,
    enabled: remindersEnabled,
    toggleReminders,
  } = useLocalReminders(allTasks, listNamesById, showToast);

  const inboxList = useMemo(
    () => activeLists.find((l) => l.isInbox) ?? null,
    [activeLists]
  );

  const activeList = useMemo(
    () => allSortedLists.find((l) => l.id === selectedListId) ?? null,
    [allSortedLists, selectedListId]
  );

  const listSortModeMap = useMemo(() => {
    const map = new Map<number, ListSortMode>();
    for (const list of allSortedLists) {
      if (list.id != null) {
        map.set(list.id, list.sortMode ?? 'auto');
      }
    }
    return map;
  }, [allSortedLists]);

  const tasksByList = useMemo(() => {
    const map = new Map<number, { pending: Task[]; completed: Task[] }>();
    const grouped = new Map<number, Task[]>();

    for (const task of allTasks ?? []) {
      const bucket = grouped.get(task.listId);
      if (bucket) {
        bucket.push(task);
      } else {
        grouped.set(task.listId, [task]);
      }
    }

    for (const [listId, items] of grouped.entries()) {
      const mode = listSortModeMap.get(listId) ?? 'auto';
      const sorted = sortTasks(items, mode);
      map.set(listId, {
        pending: sorted.filter((t) => !t.completed),
        completed: sorted.filter((t) => t.completed),
      });
    }

    return map;
  }, [allTasks, listSortModeMap]);

  const activeTasksState = useMemo(() => {
    if (selectedListId === null) {
      return { pending: [] as Task[], completed: [] as Task[] };
    }
    return (
      tasksByList.get(selectedListId) ?? {
        pending: [] as Task[],
        completed: [] as Task[],
      }
    );
  }, [tasksByList, selectedListId]);

  const todayStr = getLocalDateString(0);

  const totalOverdueCount = useMemo(
    () =>
      (allTasks ?? []).filter(
        (t) =>
          activeListIdSet.has(t.listId) &&
          !t.completed &&
          Boolean(t.dueDate) &&
          t.dueDate! < todayStr
      ).length,
    [allTasks, activeListIdSet, todayStr]
  );

  const activeOverdueCount = useMemo(
    () =>
      activeTasksState.pending.filter(
        (t) => Boolean(t.dueDate) && t.dueDate! < todayStr
      ).length,
    [activeTasksState.pending, todayStr]
  );

  const activeHasCheckedItems = useMemo(() => {
    if (activeTasksState.completed.length > 0) return true;
    return activeTasksState.pending.some((t) =>
      (t.subtasks ?? []).some((s) => s.completed)
    );
  }, [activeTasksState]);

  const reorderBoundsByListId = useMemo(() => {
    const map = new Map<number, { canPrev: boolean; canNext: boolean }>();
    const pinnedNonInbox = activeLists.filter((l) => !l.isInbox && l.pinned);
    const regularLists = activeLists.filter((l) => !l.isInbox && !l.pinned);

    for (const group of [pinnedNonInbox, regularLists]) {
      group.forEach((item, index) => {
        if (item.id != null) {
          map.set(item.id, {
            canPrev: index > 0,
            canNext: index < group.length - 1,
          });
        }
      });
    }
    return map;
  }, [activeLists]);

  const detailParsedLines = useMemo(
    () => parseBatchLines(detailQuickInput),
    [detailQuickInput]
  );

  const detailTextareaRows = useMemo(() => {
    if (detailQuickInput.length === 0) return 2;
    const rawCount = detailQuickInput.split(/\r?\n/).length;
    return Math.min(Math.max(rawCount, 2), 6);
  }, [detailQuickInput]);

  // Listeners globais para Drag-and-Drop de ações (Mobile Touch + Desktop Mouse)
  const isDragging = dragState !== null;

  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (e: PointerEvent) => {
      e.preventDefault();
      const targetEl = document.elementFromPoint(e.clientX, e.clientY);
      const listDropEl = targetEl?.closest<HTMLElement>('[data-drop-list-id]');
      const taskDropEl = targetEl?.closest<HTMLElement>('[data-drop-task-id]');

      const rawListId = listDropEl?.dataset.dropListId;
      const rawTaskId = taskDropEl?.dataset.dropTaskId;
      const hoverListId = rawListId ? Number(rawListId) : null;
      const hoverTaskId = rawTaskId ? Number(rawTaskId) : null;

      setDragState((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          x: e.clientX,
          y: e.clientY,
          hoverListId: Number.isFinite(hoverListId) ? hoverListId : null,
          hoverTaskId: Number.isFinite(hoverTaskId) ? hoverTaskId : null,
        };
      });
    };

    const finishDrag = async (cancelled: boolean) => {
      const current = dragStateRef.current;
      setDragState(null);
      if (cancelled || !current) return;

      if (
        current.hoverListId != null &&
        current.hoverListId !== current.sourceListId
      ) {
        const moved = await moveTaskToList(current.taskId, current.hoverListId);
        if (moved) {
          triggerHaptic('check');
          const targetName =
            activeListsRef.current.find((l) => l.id === current.hoverListId)
              ?.name ?? 'outra caixa';
          showToast(`Ação movida para ${targetName}`);
        }
        return;
      }

      if (
        current.hoverTaskId != null &&
        current.hoverTaskId !== current.taskId
      ) {
        const reordered = await reorderTaskToTarget(
          current.sourceListId,
          current.taskId,
          current.hoverTaskId
        );
        if (reordered) {
          triggerHaptic('check');
        }
      }
    };

    const onUp = () => void finishDrag(false);
    const onCancel = () => void finishDrag(true);

    window.addEventListener('pointermove', handlePointerMove, {
      passive: false,
    });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [isDragging, showToast]);

  const handleStartTaskDrag = (
    task: Task,
    e: ReactPointerEvent<HTMLButtonElement>
  ) => {
    if (task.id == null) return;
    e.stopPropagation();
    e.preventDefault();
    triggerHaptic('check');
    setDragState({
      kind: 'task',
      taskId: task.id,
      sourceListId: task.listId,
      label: task.title,
      x: e.clientX,
      y: e.clientY,
      hoverListId: null,
      hoverTaskId: null,
    });
  };

  // Handlers de Caixa
  const openCreateBox = () => {
    setEditingList(null);
    setBoxModalOpen(true);
  };

  const openEditBox = (list: TaskList) => {
    setEditingList(list);
    setBoxModalOpen(true);
  };

  const handleSaveBox = async (data: {
    name: string;
    color: BoxColorId;
    icon: BoxIconId;
    pinned: boolean;
    isReusable: boolean;
    calendarAutoSync: boolean;
  }) => {
    if (editingList?.id != null) {
      await updateList(editingList.id, data);
      showToast(`Caixa "${data.name.trim()}" atualizada`);
    } else {
      await createList(data);
      showToast(`Caixa "${data.name.trim()}" criada`);
    }
  };

  const handleTogglePin = async (list: TaskList) => {
    if (list.id == null || list.isInbox) return;
    const nextPinned = !list.pinned;
    await toggleListPinned(list.id, nextPinned);
    showToast(
      nextPinned
        ? `"${list.name}" fixada no topo`
        : `"${list.name}" desafixada`
    );
  };

  const handleArchiveList = async (list: TaskList) => {
    if (list.id == null || list.isInbox) return;
    await archiveList(list.id);
    if (selectedListId === list.id) {
      setSelectedListId(null);
      setReorderTasksMode(false);
    }
    showToast(`Caixa "${list.name}" arquivada`);
  };

  const handleUnarchiveList = async (list: TaskList) => {
    if (list.id == null) return;
    await unarchiveList(list.id);
    showToast(`Caixa "${list.name}" restaurada`);
  };

  const handleResetChecklist = async (list: TaskList) => {
    if (list.id == null) return;
    const count = await resetListChecklist(list.id);
    if (count > 0) {
      triggerHaptic('reset');
      showToast(
        `Checklist resetado — ${count} ${count === 1 ? 'ação pronta' : 'ações prontas'} de novo`
      );
    } else {
      showToast('Todas as ações já estão pendentes');
    }
  };

  const handleConfirmDeleteList = async () => {
    if (listToDelete?.id == null) return;
    const deletedName = listToDelete.name;
    if (selectedListId === listToDelete.id) {
      setSelectedListId(null);
      setReorderTasksMode(false);
    }
    await deleteListCascade(listToDelete.id);
    setListToDelete(null);
    showToast(`Caixa "${deletedName}" excluída`);
  };

  const handleCreateStarterBox = async (starter: {
    name: string;
    color: BoxColorId;
    icon: BoxIconId;
    isReusable?: boolean;
    calendarAutoSync?: boolean;
  }) => {
    await createList({
      name: starter.name,
      color: starter.color,
      icon: starter.icon,
      pinned: false,
      isReusable: starter.isReusable ?? false,
      calendarAutoSync: starter.calendarAutoSync ?? false,
    });
    showToast(`Caixa "${starter.name}" criada`);
  };

  const handleMoveBox = async (listId: number, direction: 'up' | 'down') => {
    await reorderList(listId, direction);
  };

  const handleToggleReminders = async () => {
    const result = await toggleReminders();
    showToast(result.message);
  };

  // Handlers de Ação
  const openCreateTask = (withCalendarSync = false) => {
    setEditingTask(null);
    setTaskModalDefaultCalendar(withCalendarSync);
    setTaskModalOpen(true);
  };

  const openEditTask = (task: Task) => {
    setEditingTask(task);
    setTaskModalDefaultCalendar(false);
    setTaskModalOpen(true);
  };

  const handleToggleTask = async (taskId: number, completed: boolean) => {
    if (completed) {
      triggerHaptic('check');
      setJustCompletedTaskId(taskId);
      if (popTimerRef.current !== null) {
        window.clearTimeout(popTimerRef.current);
      }
      popTimerRef.current = window.setTimeout(() => {
        setJustCompletedTaskId(null);
      }, 360);
    }
    await toggleTaskCompleted(taskId, completed);
  };

  const handleToggleSubtask = async (
    taskId: number,
    subtaskId: string,
    completed: boolean
  ) => {
    if (completed) {
      triggerHaptic('check');
    }
    await toggleSubtaskCompleted(taskId, subtaskId, completed);
  };

  const handleStartEditSubtask = (taskId: number, subtask: Subtask) => {
    setEditingSubtask({ taskId, subtaskId: subtask.id });
    setEditingSubtaskTitle(subtask.title);
  };

  const handleCancelEditSubtask = () => {
    setEditingSubtask(null);
    setEditingSubtaskTitle('');
  };

  const handleSaveEditSubtask = async () => {
    if (!editingSubtask) return;
    const trimmed = editingSubtaskTitle.trim();
    if (!trimmed) {
      handleCancelEditSubtask();
      return;
    }
    const updated = await updateSubtaskTitle(
      editingSubtask.taskId,
      editingSubtask.subtaskId,
      trimmed
    );
    handleCancelEditSubtask();
    if (updated) {
      showToast('Micropasso atualizado');
    }
  };

  const handleSaveTask = async (data: {
    title: string;
    description: string;
    priority: Priority;
    dueDate: string | null;
    dueTime: string | null;
    listId: number;
    subtasks: Subtask[];
    estimatedMinutes: EstimatedMinutes | null;
    energy: EnergyLevel | null;
    calendarSync: boolean;
  }) => {
    const targetName =
      allSortedLists.find((l) => l.id === data.listId)?.name ?? 'sua caixa';

    if (editingTask?.id != null) {
      const moved = editingTask.listId !== data.listId;
      await updateTask(editingTask.id, data);
      showToast(
        moved
          ? `Ação movida para ${targetName}`
          : `Ação atualizada em ${targetName}`
      );
      const updated = await db.tasks.get(editingTask.id);
      if (updated) void gcal.syncSingleTask(updated);
    } else {
      const newId = await createTask(data);
      showToast(`Ação salva em ${targetName}`);
      const created = await db.tasks.get(newId);
      if (created && created.calendarSync) {
        void gcal.syncSingleTask(created);
      }
    }
  };

  const handleConfirmTimeBlock = async (
    task: Task,
    data: {
      dueDate: string;
      dueTime: string | null;
      estimatedMinutes: EstimatedMinutes | null;
      calendarSync: boolean;
    }
  ) => {
    if (task.id == null) return;
    const updated = await scheduleTaskTimeBlock(task.id, data);
    triggerHaptic('check');
    showToast(
      data.dueTime
        ? `Bloco agendado para ${data.dueTime}`
        : 'Data agendada na sua agenda'
    );
    if (updated) {
      void gcal.syncSingleTask(updated);
    }
  };

  const handleDeleteTask = async (task: Task) => {
    if (task.id == null) return;
    await deleteTask(task.id);
    if (task.googleEventId) {
      void gcal.deleteTaskEvent(task.googleEventId);
    }
    showToast('Ação excluída');
  };

  const handleQuickAddInCard = async (listId: number, title: string) => {
    await createTask({ listId, title, priority: 'media', dueDate: null });
    const targetName = activeLists.find((l) => l.id === listId)?.name ?? 'lista';
    showToast(`Ação salva em ${targetName}`);
  };

  const handleDumpTasks = async (listId: number, rawText: string) => {
    const count = await createTasksBatch(listId, rawText, 'media', null);
    const targetName = activeLists.find((l) => l.id === listId)?.name ?? 'Despejo';
    if (count > 0) {
      showToast(
        count === 1
          ? `Ação salva em ${targetName}`
          : `${count} ações salvas em ${targetName}`
      );
    }
    return count;
  };

  const handleDetailQuickSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (activeList?.id == null || detailParsedLines.length === 0) return;
    detailVoice.stop();
    const count = await createTasksBatch(
      activeList.id,
      detailQuickInput,
      'media',
      null
    );
    setDetailQuickInput('');
    if (count > 0) {
      showToast(
        count === 1
          ? `Ação salva em ${activeList.name}`
          : `${count} ações salvas em ${activeList.name}`
      );
    }
  };

  const handleDetailQuickKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void handleDetailQuickSubmit();
    }
  };

  const handleRescheduleOverdue = async (
    target: 'today' | 'tomorrow',
    listId?: number
  ) => {
    const count = await rescheduleOverdueTasks(target, listId);
    if (count > 0) {
      triggerHaptic('check');
      showToast(
        target === 'today'
          ? `${count} ${count === 1 ? 'ação trazida' : 'ações trazidas'} para hoje`
          : `${count} ${count === 1 ? 'ação adiada' : 'ações adiadas'} para amanhã`
      );
    }
  };

  const handleMoveTask = async (taskId: number, direction: 'up' | 'down') => {
    if (activeList?.id == null) return;
    await reorderTask(activeList.id, taskId, direction);
  };

  const handleSwitchToAutoSort = async () => {
    if (activeList?.id == null) return;
    await setListSortMode(activeList.id, 'auto');
    setReorderTasksMode(false);
    showToast('Ordenação automática ativada (data e prioridade)');
  };

  const renderEnergyIcon = (energy: EnergyLevel) => {
    if (energy === 'baixa') return <BatteryLow size={11} />;
    if (energy === 'media') return <BatteryMedium size={11} />;
    return <BatteryFull size={11} />;
  };

  const renderTaskCard = (
    task: Task,
    index: number,
    totalPending: number
  ) => {
    const due = task.dueDate ? formatDueDate(task.dueDate, task.dueTime) : null;
    const isOverdue = Boolean(due?.overdue && !task.completed);
    const hasDescription = Boolean(task.description && task.description.trim());
    const subtasks = task.subtasks ?? [];
    const doneSubtasks = subtasks.filter((s) => s.completed).length;
    const subProgress =
      subtasks.length > 0
        ? Math.round((doneSubtasks / subtasks.length) * 100)
        : 0;
    const showReorderControls = reorderTasksMode && !task.completed;
    const isTaskDragging =
      dragState?.kind === 'task' && dragState.taskId === task.id;
    const isTaskDropTarget =
      dragState?.kind === 'task' &&
      dragState.taskId !== task.id &&
      dragState.hoverTaskId === task.id &&
      !task.completed;

    return (
      <div
        key={task.id}
        data-drop-task-id={!task.completed ? task.id : undefined}
        className={`card task-row ${task.completed ? 'task-completed' : ''} ${justCompletedTaskId === task.id ? 'task-pop' : ''} ${isTaskDragging ? 'is-dragging' : ''} ${isTaskDropTarget ? 'is-task-drop-target' : ''}`}
      >
        {!task.completed && (
          <button
            type="button"
            className="drag-handle-task"
            aria-label={`Arrastar "${task.title}" para reordenar ou mover de caixa`}
            title="Arrastar para reordenar ou mover de caixa"
            onPointerDown={(e) => handleStartTaskDrag(task, e)}
          >
            <GripVertical size={15} />
          </button>
        )}

        <input
          type="checkbox"
          className="task-check"
          checked={task.completed}
          aria-label={`Marcar "${task.title}" como concluída`}
          onChange={(e) =>
            task.id != null && void handleToggleTask(task.id, e.target.checked)
          }
        />

        <div className="card-main">
          <p className="task-title">{task.title}</p>
          {hasDescription && (
            <p className="task-description">{task.description}</p>
          )}

          <div className="badges">
            <span className={`badge badge-${task.priority}`}>
              {PRIORITY_LABEL[task.priority]}
            </span>
            {due && (
              <span
                className={`badge ${isOverdue ? 'badge-overdue-gentle' : 'badge-date'}`}
              >
                <Calendar size={11} />
                {due.label}
              </span>
            )}
            {task.estimatedMinutes && (
              <span className="badge badge-time">
                <Clock size={11} />
                {task.estimatedMinutes === 60
                  ? '1h'
                  : `${task.estimatedMinutes} min`}
              </span>
            )}
            {task.energy && (
              <span className={`badge badge-energy-${task.energy}`}>
                {renderEnergyIcon(task.energy)}
                {ENERGY_LABEL[task.energy]}
              </span>
            )}
            {task.calendarSync && (
              <span className="badge badge-gcal">
                <CalendarPlus size={11} />
                Na agenda
              </span>
            )}
          </div>

          {subtasks.length > 0 && (
            <div className="subtask-card-block">
              <div className="subtask-progress-row">
                <span>
                  Micropassos: {doneSubtasks}/{subtasks.length}
                </span>
                <span>{subProgress}%</span>
              </div>
              <div className="subtask-progress-track">
                <div
                  className="subtask-progress-fill"
                  style={{ width: `${subProgress}%` }}
                />
              </div>
              <ul className="subtask-inline-list">
                {subtasks.map((st) => {
                  const isEditingThis =
                    editingSubtask?.taskId === task.id &&
                    editingSubtask?.subtaskId === st.id;

                  return (
                    <li key={st.id} className="subtask-inline-item">
                      {isEditingThis ? (
                        <div className="subtask-inline-edit-row">
                          <input
                            type="text"
                            className="subtask-inline-edit-input"
                            value={editingSubtaskTitle}
                            aria-label="Editar texto do micropasso"
                            autoFocus
                            onChange={(e) =>
                              setEditingSubtaskTitle(e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSaveEditSubtask();
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                handleCancelEditSubtask();
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="icon-btn-xs subtask-inline-save-btn"
                            aria-label="Salvar micropasso"
                            title="Salvar"
                            disabled={!editingSubtaskTitle.trim()}
                            onClick={() => void handleSaveEditSubtask()}
                          >
                            <Check size={13} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn-xs"
                            aria-label="Cancelar edição"
                            title="Cancelar"
                            onClick={handleCancelEditSubtask}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      ) : (
                        <div className="subtask-inline-row">
                          <label className="subtask-inline-label">
                            <input
                              type="checkbox"
                              checked={st.completed}
                              onChange={(e) =>
                                task.id != null &&
                                void handleToggleSubtask(
                                  task.id,
                                  st.id,
                                  e.target.checked
                                )
                              }
                            />
                            <span className={st.completed ? 'is-done' : ''}>
                              {st.title}
                            </span>
                          </label>
                          <button
                            type="button"
                            className="icon-btn-xs subtask-inline-edit-btn"
                            aria-label={`Editar micropasso "${st.title}"`}
                            title="Editar micropasso"
                            onClick={() =>
                              task.id != null &&
                              handleStartEditSubtask(task.id, st)
                            }
                          >
                            <Pencil size={12} />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        <div className="card-actions">
          {showReorderControls ? (
            <>
              <button
                type="button"
                className="icon-btn-sm reorder-arrow-btn"
                disabled={index === 0}
                aria-label={`Subir "${task.title}"`}
                title="Subir"
                onClick={() => task.id != null && void handleMoveTask(task.id, 'up')}
              >
                <ChevronUp size={17} />
              </button>
              <button
                type="button"
                className="icon-btn-sm reorder-arrow-btn"
                disabled={index >= totalPending - 1}
                aria-label={`Descer "${task.title}"`}
                title="Descer"
                onClick={() =>
                  task.id != null && void handleMoveTask(task.id, 'down')
                }
              >
                <ChevronDown size={17} />
              </button>
            </>
          ) : (
            <>
              {!task.completed && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Agendar bloco na agenda"
                  title="Time-blocking (agendar bloco)"
                  onClick={() => setTimeBlockTask(task)}
                >
                  <CalendarClock size={17} />
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                aria-label="Editar ação"
                onClick={() => openEditTask(task)}
              >
                <Pencil size={17} />
              </button>
              <button
                type="button"
                className="icon-btn danger"
                aria-label="Excluir ação"
                onClick={() => void handleDeleteTask(task)}
              >
                <Trash2 size={17} />
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  const ActiveIcon = activeList ? getBoxIcon(activeList.icon) : null;
  const totalPending = (allTasks ?? []).filter(
    (t) => activeListIdSet.has(t.listId) && !t.completed
  ).length;
  const showStarters = rawLists !== undefined && activeLists.length <= 1;
  const canReorderAnyBox = useMemo(() => {
    const pinnedCount = activeLists.filter((l) => !l.isInbox && l.pinned).length;
    const regularCount = activeLists.filter(
      (l) => !l.isInbox && !l.pinned
    ).length;
    return pinnedCount > 1 || regularCount > 1;
  }, [activeLists]);

  const otherListsForDrop = useMemo(() => {
    if (!activeList?.id) return [];
    return activeLists.filter((l) => l.id !== activeList.id);
  }, [activeLists, activeList]);

  const menuListHasChecked = useMemo(() => {
    if (!menuList?.id) return false;
    const st = tasksByList.get(menuList.id);
    if (!st) return false;
    if (st.completed.length > 0) return true;
    return st.pending.some((t) => (t.subtasks ?? []).some((s) => s.completed));
  }, [menuList, tasksByList]);

  const todayAgendaCount = useMemo(() => {
    const todayStr = getLocalDateString(0);
    const todayTasks = (allTasks ?? []).filter(
      (t) => !t.completed && activeListIdSet.has(t.listId) && t.dueDate === todayStr
    );
    const linkedIds = new Set(
      todayTasks
        .map((t) => t.googleEventId)
        .filter((id): id is string => Boolean(id))
    );
    const extraGcal = gcal.events.filter(
      (ev) => ev.startDate === todayStr && !linkedIds.has(ev.id)
    );
    return todayTasks.length + extraGcal.length;
  }, [allTasks, activeListIdSet, gcal.events]);

  // Navegação de voltar por gesto no celular (gesto voltar Android + deslizar da esquerda)
  const canGoBack = Boolean(
    selectedListId !== null ||
      currentView !== 'home' ||
      drawerOpen ||
      searchOpen ||
      menuList !== null ||
      boxModalOpen ||
      listToDelete !== null ||
      taskModalOpen ||
      backupModalOpen ||
      accountModalOpen ||
      gcalModalOpen ||
      timeBlockTask !== null ||
      shareBox !== null ||
      editingSubtask !== null ||
      reorderBoxesMode ||
      reorderTasksMode
  );

  const handleMobileGoBack = useCallback((): boolean => {
    if (shareBox) {
      setShareBox(null);
      return selectedListId !== null || currentView !== 'home';
    }
    if (timeBlockTask) {
      setTimeBlockTask(null);
      return selectedListId !== null || currentView !== 'home';
    }
    if (gcalModalOpen) {
      setGcalModalOpen(false);
      return selectedListId !== null || currentView !== 'home';
    }
    if (accountModalOpen) {
      setAccountModalOpen(false);
      return selectedListId !== null || currentView !== 'home';
    }
    if (backupModalOpen) {
      setBackupModalOpen(false);
      return selectedListId !== null || currentView !== 'home';
    }
    if (listToDelete) {
      setListToDelete(null);
      return selectedListId !== null || currentView !== 'home';
    }
    if (taskModalOpen) {
      setTaskModalOpen(false);
      return selectedListId !== null || currentView !== 'home';
    }
    if (boxModalOpen) {
      setBoxModalOpen(false);
      return selectedListId !== null || currentView !== 'home';
    }
    if (menuList) {
      setMenuList(null);
      return selectedListId !== null || currentView !== 'home';
    }
    if (searchOpen) {
      setSearchOpen(false);
      return selectedListId !== null || currentView !== 'home';
    }
    if (drawerOpen) {
      setDrawerOpen(false);
      return selectedListId !== null || currentView !== 'home';
    }
    if (editingSubtask) {
      setEditingSubtask(null);
      setEditingSubtaskTitle('');
      return selectedListId !== null || currentView !== 'home';
    }
    if (reorderTasksMode) {
      setReorderTasksMode(false);
      return true;
    }
    if (selectedListId !== null) {
      setSelectedListId(null);
      setDetailQuickInput('');
      setReorderTasksMode(false);
      return currentView !== 'home';
    }
    if (reorderBoxesMode) {
      setReorderBoxesMode(false);
      return false;
    }
    if (currentView !== 'home') {
      setCurrentView('home');
      return false;
    }
    return false;
  }, [
    shareBox,
    timeBlockTask,
    gcalModalOpen,
    accountModalOpen,
    backupModalOpen,
    listToDelete,
    taskModalOpen,
    boxModalOpen,
    menuList,
    searchOpen,
    drawerOpen,
    editingSubtask,
    reorderTasksMode,
    selectedListId,
    reorderBoxesMode,
    currentView,
  ]);

  const { swipeProgress } = useMobileBackNavigation({
    canGoBack,
    swipeDisabled: isDragging,
    onGoBack: handleMobileGoBack,
  });

  return (
    <div className={`app-shell ${isDragging ? 'is-dragging-global' : ''}`}>
      <header className="header">
        <div className="header-left">
          {activeList ? (
            <>
              <button
                type="button"
                className="icon-btn"
                aria-label="Voltar"
                onClick={() => {
                  setSelectedListId(null);
                  setDetailQuickInput('');
                  setReorderTasksMode(false);
                }}
              >
                <ArrowLeft size={20} />
              </button>
              {ActiveIcon && (
                <span
                  className="box-icon-pill header-box-pill"
                  data-color={activeList.color || 'blue'}
                  aria-hidden="true"
                >
                  <ActiveIcon size={15} />
                </span>
              )}
              <div className="header-title-wrap">
                <h1 className="header-title">{activeList.name}</h1>
                <span className="header-subtitle">
                  {activeTasksState.pending.length} pendente
                  {activeTasksState.pending.length === 1 ? '' : 's'}
                </span>
              </div>
            </>
          ) : (
            <>
              {currentView !== 'home' ? (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Voltar para caixas"
                  title="Voltar"
                  onClick={() => setCurrentView('home')}
                >
                  <ArrowLeft size={20} />
                </button>
              ) : (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Abrir menu"
                  title="Menu"
                  onClick={() => setDrawerOpen(true)}
                >
                  <Menu size={20} />
                </button>
              )}
              <div className="header-title-wrap">
                <h1 className="header-title">
                  {currentView === 'archived'
                    ? 'Arquivadas'
                    : currentView === 'agenda'
                      ? 'Agenda de Hoje'
                      : currentView === 'progress'
                        ? 'Meu progresso'
                        : 'ToDoMind'}
                </h1>
                <span className="header-subtitle">
                  {currentView === 'archived'
                    ? `${archivedLists.length} caixa${archivedLists.length === 1 ? '' : 's'} pausada${archivedLists.length === 1 ? '' : 's'}`
                    : currentView === 'agenda'
                      ? `${todayAgendaCount} ${todayAgendaCount === 1 ? 'item hoje' : 'itens hoje'}`
                      : currentView === 'progress'
                        ? 'Foco nas suas conquistas'
                        : `${activeLists.length} caixa${activeLists.length === 1 ? '' : 's'} · ${totalPending} ${totalPending === 1 ? 'ação pendente' : 'ações pendentes'}`}
                </span>
              </div>
            </>
          )}
        </div>

        <div className="header-right">
          {activeList ? (
            <>
              {activeTasksState.pending.length > 1 && (
                <button
                  type="button"
                  className={`icon-btn ${reorderTasksMode ? 'is-active' : ''}`}
                  aria-label={
                    reorderTasksMode ? 'Concluir reordenação' : 'Reordenar ações'
                  }
                  title={
                    reorderTasksMode ? 'Concluir reordenação' : 'Reordenar ações'
                  }
                  onClick={() => setReorderTasksMode((prev) => !prev)}
                >
                  {reorderTasksMode ? <Check size={19} /> : <ArrowUpDown size={18} />}
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                aria-label="Opções da caixa"
                title="Opções da caixa"
                onClick={() => setMenuList(activeList)}
              >
                <MoreVertical size={19} />
              </button>
            </>
          ) : (
            <button
              type="button"
              className="icon-btn"
              aria-label="Buscar e filtrar"
              title="Buscar e filtrar"
              onClick={() => setSearchOpen(true)}
            >
              <Search size={19} />
            </button>
          )}
        </div>
      </header>

      <main className="content">
        {!activeList ? (
          currentView === 'agenda' ? (
            <AgendaView
              lists={allSortedLists}
              tasks={allTasks ?? []}
              gcal={gcal}
              online={cloud.online}
              onToggleTask={(taskId, completed) =>
                void handleToggleTask(taskId, completed)
              }
              onEditTask={(task) => openEditTask(task)}
              onCreateCalendarEvent={() => openCreateTask(true)}
              onOpenTimeBlock={(task) => setTimeBlockTask(task)}
              onOpenCalendarSettings={() => setGcalModalOpen(true)}
            />
          ) : currentView === 'progress' ? (
            <ProgressStatsView
              lists={allSortedLists}
              tasks={allTasks ?? []}
              onOpenBox={(listId) => {
                setCurrentView('home');
                setSelectedListId(listId);
              }}
            />
          ) : currentView === 'archived' ? (
            <section className="archived-stack" aria-label="Caixas arquivadas">
              {archivedLists.length > 0 ? (
                archivedLists.map((list) => {
                  const Icon = getBoxIcon(list.icon);
                  const state =
                    list.id != null
                      ? tasksByList.get(list.id) ?? { pending: [], completed: [] }
                      : { pending: [], completed: [] };
                  const totalItems = state.pending.length + state.completed.length;

                  return (
                    <div
                      key={list.id}
                      className="card archived-card"
                      data-color={list.color || 'blue'}
                    >
                      <div
                        className="archived-card-main"
                        onClick={() => list.id != null && setSelectedListId(list.id)}
                      >
                        <span className="box-icon-pill" aria-hidden="true">
                          <Icon size={14} />
                        </span>
                        <div className="card-main">
                          <p className="task-title" style={{ marginBottom: 2 }}>
                            {list.name}
                          </p>
                          <span className="box-card-meta">
                            {state.pending.length} pendente
                            {state.pending.length === 1 ? '' : 's'} · {totalItems}{' '}
                            no total
                          </span>
                        </div>
                      </div>

                      <div className="card-actions">
                        <button
                          type="button"
                          className="btn-sort-pill"
                          onClick={() => void handleUnarchiveList(list)}
                        >
                          <ArchiveRestore size={13} />
                          <span>Restaurar</span>
                        </button>
                        <button
                          type="button"
                          className="icon-btn danger"
                          aria-label={`Excluir caixa ${list.name}`}
                          onClick={() => setListToDelete(list)}
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="empty-state">
                  <p>Nenhuma caixa arquivada.</p>
                  <p>
                    Você pode arquivar caixas pausadas pelo menu <strong>⋮</strong>{' '}
                    para limpar a tela inicial sem perder o histórico.
                  </p>
                </div>
              )}
            </section>
          ) : (
            <>
              <QuickDumpBar
                lists={activeLists}
                inboxId={inboxList?.id ?? null}
                inputRef={quickDumpInputRef}
                onDump={handleDumpTasks}
                onVoiceMessage={showToast}
              />

              <OverdueBanner
                count={totalOverdueCount}
                onBringToToday={() => void handleRescheduleOverdue('today')}
                onMoveToTomorrow={() => void handleRescheduleOverdue('tomorrow')}
              />

              {reorderBoxesMode && (
                <div className="reorder-banner">
                  <span>
                    Use as setas <strong>‹ ›</strong> nas caixas para reorganizar
                    a ordem.
                  </span>
                  <button
                    type="button"
                    className="btn-inline-done"
                    onClick={() => setReorderBoxesMode(false)}
                  >
                    Concluir
                  </button>
                </div>
              )}

              {showStarters && (
                <section className="starter-strip" aria-label="Sugestões de caixas">
                  <span className="starter-label">
                    Criar caixas rápidas para organizar sua rotina:
                  </span>
                  <div className="starter-chips">
                    {STARTER_BOXES.map((starter) => {
                      const StarterIcon = getBoxIcon(starter.icon);
                      return (
                        <button
                          key={starter.name}
                          type="button"
                          className="starter-chip"
                          data-color={starter.color}
                          onClick={() => void handleCreateStarterBox(starter)}
                        >
                          <StarterIcon size={13} />
                          <span>+ {starter.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className="boxes-grid" aria-label="Suas caixas">
                {activeLists.map((list) => {
                  const state =
                    list.id != null
                      ? tasksByList.get(list.id) ?? { pending: [], completed: [] }
                      : { pending: [], completed: [] };
                  const bounds =
                    list.id != null
                      ? reorderBoundsByListId.get(list.id) ?? {
                          canPrev: false,
                          canNext: false,
                        }
                      : { canPrev: false, canNext: false };

                  const isTaskDropTarget =
                    dragState?.kind === 'task' &&
                    dragState.hoverListId === list.id &&
                    dragState.sourceListId !== list.id;

                  const dropLabel = isTaskDropTarget
                    ? `Mover para ${list.name}`
                    : null;

                  return (
                    <BoxCard
                      key={list.id}
                      list={list}
                      pendingTasks={state.pending}
                      completedCount={state.completed.length}
                      reorderMode={reorderBoxesMode}
                      canMovePrev={bounds.canPrev}
                      canMoveNext={bounds.canNext}
                      isDropTarget={isTaskDropTarget}
                      dropLabel={dropLabel}
                      draggingTaskId={
                        dragState?.kind === 'task' ? dragState.taskId : null
                      }
                      justCompletedTaskId={justCompletedTaskId}
                      onOpen={(id) => {
                        setReorderBoxesMode(false);
                        setSelectedListId(id);
                      }}
                      onOpenMenu={(l) => setMenuList(l)}
                      onMovePrev={(id) => void handleMoveBox(id, 'up')}
                      onMoveNext={(id) => void handleMoveBox(id, 'down')}
                      onStartTaskDrag={handleStartTaskDrag}
                      onToggleTask={(taskId, completed) =>
                        void handleToggleTask(taskId, completed)
                      }
                      onQuickAdd={handleQuickAddInCard}
                    />
                  );
                })}
              </section>
            </>
          )
        ) : (
          <div className="detail-stack">
            {activeList.sharedByEmail && (
              <div className="reusable-bar">
                <span>
                  Caixa compartilhada por <strong>{activeList.sharedByEmail}</strong>
                </span>
                <button
                  type="button"
                  className="btn-reset-checklist"
                  onClick={() => setShareBox(activeList)}
                >
                  <Users size={13} />
                  <span>Detalhes</span>
                </button>
              </div>
            )}

            {activeList.archivedAt && (
              <div className="reusable-bar">
                <span>Esta caixa está arquivada</span>
                <button
                  type="button"
                  className="btn-reset-checklist"
                  onClick={() => void handleUnarchiveList(activeList)}
                >
                  <ArchiveRestore size={13} />
                  <span>Restaurar</span>
                </button>
              </div>
            )}

            {/* Faixa de destino ao arrastar uma ação dentro da caixa */}
            {dragState?.kind === 'task' && otherListsForDrop.length > 0 && (
              <section
                className="detail-drop-dock"
                aria-label="Soltar em outra caixa para mover"
              >
                <span className="detail-drop-dock-label">
                  Solte em uma caixa para mover:
                </span>
                <div className="detail-drop-dock-chips">
                  {otherListsForDrop.map((other) => {
                    const OtherIcon = getBoxIcon(other.icon);
                    const isHovered = dragState.hoverListId === other.id;
                    return (
                      <div
                        key={other.id}
                        data-drop-list-id={other.id}
                        data-color={other.color || 'blue'}
                        className={`drop-dock-chip ${isHovered ? 'is-hovered' : ''}`}
                      >
                        <OtherIcon size={13} />
                        <span>{other.name}</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <OverdueBanner
              count={activeOverdueCount}
              onBringToToday={() =>
                void handleRescheduleOverdue('today', activeList.id)
              }
              onMoveToTomorrow={() =>
                void handleRescheduleOverdue('tomorrow', activeList.id)
              }
            />

            <form
              className="detail-quick-add"
              data-color={activeList.color || 'blue'}
              onSubmit={handleDetailQuickSubmit}
            >
              <textarea
                className="detail-quick-textarea"
                rows={detailTextareaRows}
                placeholder={
                  detailVoice.listening
                    ? 'Ouvindo... fale sua ação (diga "nova linha" para separar itens)'
                    : 'Adicionar rápido...\nPule linha (Enter) para criar várias ações de uma vez'
                }
                value={detailQuickInput}
                onChange={(e) => setDetailQuickInput(e.target.value)}
                onKeyDown={handleDetailQuickKeyDown}
              />
              <div className="quick-dump-btn-col">
                <button
                  type="submit"
                  className="btn-dump-submit"
                  disabled={detailParsedLines.length === 0}
                >
                  <CornerDownLeft size={15} />
                  <span>
                    {detailParsedLines.length > 1
                      ? `Adicionar (${detailParsedLines.length})`
                      : 'Adicionar'}
                  </span>
                </button>
                {detailVoice.supported && (
                  <button
                    type="button"
                    className={`btn-voice-capture ${detailVoice.listening ? 'is-listening' : ''}`}
                    aria-label={
                      detailVoice.listening
                        ? 'Parar ditado por voz'
                        : 'Ditar ação por voz'
                    }
                    title={
                      detailVoice.listening
                        ? 'Parar captura por voz'
                        : 'Ditar ação por voz'
                    }
                    onClick={detailVoice.toggle}
                  >
                    {detailVoice.listening ? (
                      <MicOff size={15} />
                    ) : (
                      <Mic size={15} />
                    )}
                    <span>{detailVoice.listening ? 'Ouvindo' : 'Voz'}</span>
                  </button>
                )}
              </div>
            </form>
            {detailVoice.interimText && (
              <p className="voice-interim-preview">
                🎙️ {detailVoice.interimText}...
              </p>
            )}

            {activeList.isReusable && activeHasCheckedItems && (
              <div className="reusable-bar">
                <span>Rotina reutilizável</span>
                <button
                  type="button"
                  className="btn-reset-checklist"
                  onClick={() => void handleResetChecklist(activeList)}
                >
                  <RotateCcw size={13} />
                  <span>Resetar checklist</span>
                </button>
              </div>
            )}

            {(reorderTasksMode || activeList.sortMode === 'manual') &&
              activeTasksState.pending.length > 0 && (
                <div className="detail-sort-bar">
                  <span className="detail-sort-status">
                    {reorderTasksMode
                      ? 'Arraste ⋮⋮ ou use ↑ ↓ para reordenar'
                      : 'Ordem manual ativa'}
                  </span>
                  <div className="detail-sort-actions">
                    {activeList.sortMode === 'manual' && (
                      <button
                        type="button"
                        className="btn-sort-pill"
                        onClick={() => void handleSwitchToAutoSort()}
                      >
                        <Sparkles size={13} />
                        <span>Auto (data/prior.)</span>
                      </button>
                    )}
                    {reorderTasksMode && (
                      <button
                        type="button"
                        className="btn-inline-done"
                        onClick={() => setReorderTasksMode(false)}
                      >
                        Concluir
                      </button>
                    )}
                  </div>
                </div>
              )}

            {activeTasksState.pending.length > 0 ||
            activeTasksState.completed.length > 0 ? (
              <>
                {activeTasksState.pending.map((task, index) =>
                  renderTaskCard(task, index, activeTasksState.pending.length)
                )}
                {activeTasksState.completed.length > 0 && (
                  <>
                    <div className="section-divider">
                      Concluídas ({activeTasksState.completed.length})
                    </div>
                    {activeTasksState.completed.map((task, index) =>
                      renderTaskCard(task, index, activeTasksState.pending.length)
                    )}
                  </>
                )}
              </>
            ) : (
              <div className="empty-state">
                <p>Esta caixa está vazia.</p>
                <p>
                  Digite na barra acima (uma ou várias linhas) ou toque no botão
                  + para criar uma ação com micropassos, tempo, energia e data.
                </p>
              </div>
            )}
          </div>
        )}
      </main>

      {dragState && (
        <div
          className="drag-ghost"
          style={{ left: dragState.x, top: dragState.y }}
          aria-hidden="true"
        >
          <GripVertical size={13} />
          <span>{dragState.label}</span>
        </div>
      )}

      {swipeProgress > 0.08 && (
        <div
          className={`swipe-back-indicator ${swipeProgress >= 1 ? 'is-ready' : ''}`}
          style={{
            transform: `translate3d(${Math.round(swipeProgress * 36 - 24)}px, -50%, 0) scale(${0.85 + swipeProgress * 0.2})`,
            opacity: Math.min(1, swipeProgress * 1.4),
          }}
          aria-hidden="true"
        >
          <ArrowLeft size={18} />
        </div>
      )}

      <Toast message={toastMessage} />

      {(activeList || currentView === 'home' || currentView === 'agenda') && (
        <button
          type="button"
          className="fab"
          aria-label={
            activeList
              ? 'Nova ação detalhada'
              : currentView === 'agenda'
                ? 'Novo evento na agenda'
                : 'Nova caixa'
          }
          title={
            activeList
              ? 'Nova ação detalhada'
              : currentView === 'agenda'
                ? 'Novo evento na agenda'
                : 'Nova caixa'
          }
          onClick={() => {
            if (activeList) openCreateTask(false);
            else if (currentView === 'agenda') openCreateTask(true);
            else openCreateBox();
          }}
        >
          <Plus size={24} />
        </button>
      )}

      {/* Menu Hambúrguer (Drawer Lateral) */}
      <NavigationDrawer
        open={drawerOpen}
        currentView={currentView}
        todayAgendaCount={todayAgendaCount}
        archivedCount={archivedLists.length}
        canReorderBoxes={canReorderAnyBox}
        reorderBoxesMode={reorderBoxesMode}
        remindersEnabled={remindersEnabled}
        remindersSupported={remindersSupported}
        theme={theme}
        lowStimulus={lowStimulus}
        cloudConfigured={cloud.configured}
        cloudUserEmail={cloud.user?.email ?? null}
        cloudSyncState={cloud.syncState}
        cloudPendingCount={cloud.pendingCount}
        googleCalendarConnected={gcal.connected}
        onClose={() => setDrawerOpen(false)}
        onOpenAccount={() => setAccountModalOpen(true)}
        onOpenGoogleCalendar={() => setGcalModalOpen(true)}
        onSyncNow={() => void cloud.syncNow(false)}
        onSelectHome={() => {
          setCurrentView('home');
          setSelectedListId(null);
        }}
        onSelectAgenda={() => {
          setCurrentView('agenda');
          setSelectedListId(null);
          setReorderBoxesMode(false);
        }}
        onSelectProgress={() => {
          setCurrentView('progress');
          setSelectedListId(null);
          setReorderBoxesMode(false);
        }}
        onSelectArchived={() => {
          setCurrentView('archived');
          setSelectedListId(null);
          setReorderBoxesMode(false);
        }}
        onToggleReorderBoxes={() => {
          setCurrentView('home');
          setSelectedListId(null);
          setReorderBoxesMode((prev) => !prev);
        }}
        onToggleReminders={() => void handleToggleReminders()}
        onToggleTheme={toggleTheme}
        onToggleLowStimulus={() => {
          toggleLowStimulus();
          showToast(
            lowStimulus
              ? 'Modo baixo estímulo desativado'
              : 'Modo baixo estímulo ativado'
          );
        }}
        onOpenBackup={() => setBackupModalOpen(true)}
      />

      {/* Busca Global & Filtros Rápidos */}
      <SearchOverlay
        open={searchOpen}
        lists={allSortedLists}
        tasks={allTasks ?? []}
        onClose={() => setSearchOpen(false)}
        onToggleTask={(taskId, completed) =>
          void handleToggleTask(taskId, completed)
        }
        onEditTask={(task) => openEditTask(task)}
        onOpenBox={(listId) => {
          setCurrentView('home');
          setSelectedListId(listId);
        }}
      />

      {/* Menu de Opções da Caixa (⋮) */}
      <Modal
        open={Boolean(menuList)}
        title={menuList?.name ?? 'Opções da caixa'}
        onClose={() => setMenuList(null)}
      >
        {menuList && (
          <div className="action-sheet-list">
            {!menuList.isInbox && !menuList.archivedAt && (
              <button
                type="button"
                className="action-sheet-item"
                onClick={() => {
                  const target = menuList;
                  setMenuList(null);
                  void handleTogglePin(target);
                }}
              >
                {menuList.pinned ? <PinOff size={17} /> : <Pin size={17} />}
                <span>
                  {menuList.pinned ? 'Desafixar do topo' : 'Fixar no topo'}
                </span>
              </button>
            )}

            <button
              type="button"
              className="action-sheet-item"
              onClick={() => {
                const target = menuList;
                setMenuList(null);
                openEditBox(target);
              }}
            >
              <Pencil size={17} />
              <span>Editar caixa (nome, cor, ícone)</span>
            </button>

            {!menuList.isInbox && (
              <button
                type="button"
                className="action-sheet-item"
                onClick={() => {
                  const target = menuList;
                  setMenuList(null);
                  setShareBox(target);
                }}
              >
                <Users size={17} />
                <span>
                  {menuList.sharedByEmail
                    ? 'Ver compartilhamento'
                    : 'Compartilhar caixa'}
                </span>
              </button>
            )}

            {menuList.isReusable && (
              <button
                type="button"
                className="action-sheet-item"
                disabled={!menuListHasChecked}
                onClick={() => {
                  const target = menuList;
                  setMenuList(null);
                  void handleResetChecklist(target);
                }}
              >
                <RotateCcw size={17} />
                <span>Resetar checklist</span>
              </button>
            )}

            {!menuList.isInbox &&
              (menuList.archivedAt ? (
                <button
                  type="button"
                  className="action-sheet-item"
                  onClick={() => {
                    const target = menuList;
                    setMenuList(null);
                    void handleUnarchiveList(target);
                  }}
                >
                  <ArchiveRestore size={17} />
                  <span>Restaurar caixa</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="action-sheet-item"
                  onClick={() => {
                    const target = menuList;
                    setMenuList(null);
                    void handleArchiveList(target);
                  }}
                >
                  <Archive size={17} />
                  <span>Arquivar caixa</span>
                </button>
              ))}

            {!menuList.isInbox && (
              <button
                type="button"
                className="action-sheet-item is-danger"
                onClick={() => {
                  const target = menuList;
                  setMenuList(null);
                  setListToDelete(target);
                }}
              >
                <Trash2 size={17} />
                <span>Excluir caixa</span>
              </button>
            )}
          </div>
        )}
      </Modal>

      {/* Modal Criar / Editar Caixa */}
      <BoxFormModal
        open={boxModalOpen}
        initialList={editingList}
        onClose={() => setBoxModalOpen(false)}
        onSubmit={handleSaveBox}
        onRequestDelete={(list) => setListToDelete(list)}
      />

      {/* Modal Confirmar Exclusão em Cascata */}
      <Modal
        open={Boolean(listToDelete)}
        title="Excluir caixa?"
        onClose={() => setListToDelete(null)}
      >
        <p style={{ margin: '0 0 8px', fontSize: '0.9rem' }}>
          A caixa <strong>{listToDelete?.name}</strong> e todas as ações dentro
          dela serão removidas permanentemente deste dispositivo.
        </p>
        <div className="modal-actions">
          <button
            type="button"
            className="btn"
            onClick={() => setListToDelete(null)}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleConfirmDeleteList}
          >
            Excluir tudo
          </button>
        </div>
      </Modal>

      {/* Modal Criar / Editar Ação */}
      <TaskFormModal
        open={taskModalOpen}
        initialTask={editingTask}
        lists={activeLists}
        defaultListId={
          activeList?.id ??
          (taskModalDefaultCalendar
            ? activeLists.find((l) => l.calendarAutoSync)?.id ??
              inboxList?.id ??
              null
            : inboxList?.id ?? null)
        }
        defaultCalendarSync={taskModalDefaultCalendar}
        googleCalendarConnected={gcal.connected}
        onClose={() => {
          setTaskModalOpen(false);
          setTaskModalDefaultCalendar(false);
        }}
        onSubmit={handleSaveTask}
      />

      {/* Modal Time-blocking em 1 toque */}
      <TimeBlockModal
        open={Boolean(timeBlockTask)}
        task={timeBlockTask}
        googleCalendarConnected={gcal.connected}
        onClose={() => setTimeBlockTask(null)}
        onConfirm={handleConfirmTimeBlock}
      />

      {/* Modal Backup Local JSON */}
      <BackupModal
        open={backupModalOpen}
        listsCount={allSortedLists.length}
        tasksCount={(allTasks ?? []).length}
        onClose={() => setBackupModalOpen(false)}
      />

      {/* Modal Conta & Sincronização em Nuvem (Supabase) */}
      <AccountModal
        open={accountModalOpen}
        cloud={cloud}
        onClose={() => setAccountModalOpen(false)}
        onToast={showToast}
      />

      {/* Modal Integração Google Agenda */}
      <GoogleCalendarModal
        open={gcalModalOpen}
        isSignedIn={Boolean(cloud.user)}
        online={cloud.online}
        gcal={gcal}
        onClose={() => setGcalModalOpen(false)}
        onOpenAccount={() => setAccountModalOpen(true)}
        onOpenAgenda={() => {
          setCurrentView('agenda');
          setSelectedListId(null);
        }}
      />

      {/* Modal Compartilhar Caixa */}
      <ShareBoxModal
        open={Boolean(shareBox)}
        list={shareBox}
        cloud={cloud}
        onClose={() => setShareBox(null)}
        onOpenAccount={() => setAccountModalOpen(true)}
        onToast={showToast}
        onLeftSharedBox={(leftId) => {
          if (selectedListId === leftId) {
            setSelectedListId(null);
            setReorderTasksMode(false);
          }
        }}
      />
    </div>
  );
}
