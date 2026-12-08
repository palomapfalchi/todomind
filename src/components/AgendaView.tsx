import { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  CalendarPlus,
  Clock,
  ExternalLink,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { getLocalDateString } from '../db/repositories';
import type { GoogleCalendarEvent, Task, TaskList } from '../db/types';
import type { GoogleCalendarController } from '../hooks/useGoogleCalendar';
import { buildGoogleCalendarTemplateUrl } from '../services/googleCalendar';

interface AgendaViewProps {
  lists: TaskList[];
  tasks: Task[];
  gcal: GoogleCalendarController;
  online: boolean;
  onToggleTask: (taskId: number, completed: boolean) => void;
  onEditTask: (task: Task) => void;
  onCreateCalendarEvent: () => void;
  onOpenTimeBlock: (task: Task) => void;
  onOpenCalendarSettings: () => void;
}

type AgendaItem =
  | {
      kind: 'gcal';
      sortKey: string;
      date: string;
      time: string | null;
      event: GoogleCalendarEvent;
    }
  | {
      kind: 'task';
      sortKey: string;
      date: string;
      time: string | null;
      task: Task;
      listName: string;
      listColor: string;
    };

function formatDayHeading(dateStr: string): string {
  const today = getLocalDateString(0);
  const tomorrow = getLocalDateString(1);
  if (dateStr === today) return 'Hoje';
  if (dateStr === tomorrow) return 'Amanhã';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  });
}

export function AgendaView({
  lists,
  tasks,
  gcal,
  online,
  onToggleTask,
  onEditTask,
  onCreateCalendarEvent,
  onOpenTimeBlock,
  onOpenCalendarSettings,
}: AgendaViewProps) {
  const [scope, setScope] = useState<'today' | 'week'>('today');

  const todayStr = getLocalDateString(0);
  const weekEndStr = getLocalDateString(7);

  const listMap = useMemo(() => {
    const map = new Map<number, TaskList>();
    for (const l of lists) {
      if (l.id != null) map.set(l.id, l);
    }
    return map;
  }, [lists]);

  const activeListIds = useMemo(() => {
    const set = new Set<number>();
    for (const l of lists) {
      if (l.id != null && !l.archivedAt) set.add(l.id);
    }
    return set;
  }, [lists]);

  const { groupedDays, unscheduledCandidates } = useMemo(() => {
    const inRange = (dateStr: string | null | undefined): boolean => {
      if (!dateStr) return false;
      if (scope === 'today') return dateStr === todayStr;
      return dateStr >= todayStr && dateStr <= weekEndStr;
    };

    const items: AgendaItem[] = [];
    const linkedEventIds = new Set<string>();
    const linkedTaskUuids = new Set<string>();

    for (const task of tasks) {
      if (!activeListIds.has(task.listId)) continue;
      if (inRange(task.dueDate)) {
        const list = listMap.get(task.listId);
        if (task.googleEventId) linkedEventIds.add(task.googleEventId);
        if (task.uuid) linkedTaskUuids.add(task.uuid);
        items.push({
          kind: 'task',
          date: task.dueDate!,
          time: task.dueTime ?? null,
          sortKey: `${task.dueDate!}_${task.dueTime ?? '99:99'}_${task.completed ? '1' : '0'}_t`,
          task,
          listName: list?.name ?? 'Caixa',
          listColor: list?.color ?? 'blue',
        });
      }
    }

    for (const ev of gcal.events) {
      if (!inRange(ev.startDate)) continue;
      // Evita duplicar evento que já está listado como tarefa vinculada do ToDoMind
      if (linkedEventIds.has(ev.id)) continue;
      if (ev.todomindTaskUuid && linkedTaskUuids.has(ev.todomindTaskUuid)) {
        continue;
      }
      items.push({
        kind: 'gcal',
        date: ev.startDate,
        time: ev.startTime,
        sortKey: `${ev.startDate}_${ev.startTime ?? '00:00'}_0_g`,
        event: ev,
      });
    }

    items.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

    const byDate = new Map<string, AgendaItem[]>();
    for (const item of items) {
      const bucket = byDate.get(item.date);
      if (bucket) bucket.push(item);
      else byDate.set(item.date, [item]);
    }

    // Tarefas pendentes sem horário (prontas para time-blocking em 1 toque)
    const candidates = tasks
      .filter(
        (t) =>
          !t.completed &&
          activeListIds.has(t.listId) &&
          (!t.dueTime || (t.dueDate && t.dueDate < todayStr))
      )
      .sort((a, b) => {
        if (a.dueDate && !b.dueDate) return -1;
        if (!a.dueDate && b.dueDate) return 1;
        return a.createdAt - b.createdAt;
      })
      .slice(0, 8);

    return {
      groupedDays: Array.from(byDate.entries()),
      unscheduledCandidates: candidates,
    };
  }, [tasks, gcal.events, scope, todayStr, weekEndStr, activeListIds, listMap]);

  return (
    <div className="agenda-stack">
      {/* Barra de status do Google Agenda */}
      <section className="agenda-status-bar">
        <div className="agenda-status-left">
          <Calendar size={17} className="agenda-status-icon" />
          <div className="agenda-status-text">
            <strong>
              {gcal.connected
                ? 'Google Agenda conectado'
                : 'Agenda do ToDoMind'}
            </strong>
            <span>
              {gcal.connected
                ? gcal.googleEmail || 'Sincronização bidirecional ativa'
                : 'Conecte o Google Agenda para ver e criar eventos aqui'}
            </span>
          </div>
        </div>

        <div className="agenda-status-actions">
          {gcal.connected ? (
            <>
              <button
                type="button"
                className="btn-inline-done"
                disabled={!online || gcal.syncing}
                onClick={() => void gcal.refreshAndSync(false)}
              >
                <RefreshCw
                  size={13}
                  className={gcal.syncing ? 'spin-icon' : ''}
                />
                <span>{gcal.syncing ? 'Sinc...' : 'Atualizar'}</span>
              </button>
              <button
                type="button"
                className="icon-btn-sm"
                aria-label="Configurar Google Agenda"
                title="Configurar Google Agenda"
                onClick={onOpenCalendarSettings}
              >
                <Link2 size={15} />
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn-inline-done"
              onClick={onOpenCalendarSettings}
            >
              <Link2 size={13} />
              <span>Conectar</span>
            </button>
          )}
        </div>
      </section>

      {/* Filtro Hoje / Próximos 7 dias + Criar novo evento */}
      <div className="agenda-toolbar-row">
        <div className="account-tabs agenda-tabs-grow" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'today'}
            className={`account-tab ${scope === 'today' ? 'is-active' : ''}`}
            onClick={() => setScope('today')}
          >
            Hoje
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'week'}
            className={`account-tab ${scope === 'week' ? 'is-active' : ''}`}
            onClick={() => setScope('week')}
          >
            Próximos 7 dias
          </button>
        </div>

        <button
          type="button"
          className="btn btn-primary agenda-add-btn"
          onClick={onCreateCalendarEvent}
        >
          <Plus size={15} />
          <span>Novo evento</span>
        </button>
      </div>

      {gcal.lastError && (
        <div className="account-feedback is-error">{gcal.lastError}</div>
      )}

      {/* Linha do tempo unificada */}
      {groupedDays.length > 0 ? (
        groupedDays.map(([dateStr, dayItems]) => (
          <section key={dateStr} className="agenda-day-group">
            <h3 className="agenda-day-heading">{formatDayHeading(dateStr)}</h3>
            <div className="agenda-items-list">
              {dayItems.map((item) => {
                if (item.kind === 'gcal') {
                  const ev = item.event;
                  return (
                    <div
                      key={`gcal-${ev.id}`}
                      className="card agenda-item-card is-gcal-event"
                    >
                      <div className="agenda-time-col">
                        <span className="agenda-time-main">
                          {ev.allDay ? 'Dia todo' : ev.startTime ?? '--:--'}
                        </span>
                        {!ev.allDay && ev.endTime && (
                          <span className="agenda-time-end">{ev.endTime}</span>
                        )}
                      </div>
                      <div className="card-main">
                        <p className="task-title">{ev.summary}</p>
                        <div className="badges">
                          <span className="badge badge-gcal">
                            <Calendar size={10} />
                            Google Agenda
                          </span>
                        </div>
                      </div>
                      {ev.htmlLink && (
                        <a
                          href={ev.htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="icon-btn-sm"
                          aria-label={`Abrir "${ev.summary}" no Google Agenda`}
                          title="Abrir no Google Agenda"
                        >
                          <ExternalLink size={15} />
                        </a>
                      )}
                    </div>
                  );
                }

                const { task, listName, listColor } = item;
                return (
                  <div
                    key={`task-${task.id}`}
                    data-color={listColor}
                    className={`card agenda-item-card is-task-item ${task.completed ? 'task-completed' : ''}`}
                  >
                    <div className="agenda-time-col">
                      <span className="agenda-time-main">
                        {task.dueTime ?? 'Sem hora'}
                      </span>
                      {task.estimatedMinutes && (
                        <span className="agenda-time-end">
                          {task.estimatedMinutes === 60
                            ? '1h'
                            : `${task.estimatedMinutes}m`}
                        </span>
                      )}
                    </div>

                    <input
                      type="checkbox"
                      className="task-check"
                      checked={task.completed}
                      aria-label={`Marcar "${task.title}" como concluída`}
                      onChange={(e) =>
                        task.id != null &&
                        onToggleTask(task.id, e.target.checked)
                      }
                    />

                    <div className="card-main">
                      <p className="task-title">{task.title}</p>
                      <div className="badges">
                        <span className="badge search-box-origin">
                          {listName}
                        </span>
                        {task.calendarSync && (
                          <span className="badge badge-gcal">
                            <CalendarPlus size={10} />
                            Na agenda
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="card-actions">
                      <button
                        type="button"
                        className="icon-btn-sm"
                        aria-label={`Agendar bloco de horário para "${task.title}"`}
                        title="Time-blocking"
                        onClick={() => onOpenTimeBlock(task)}
                      >
                        <CalendarClock size={15} />
                      </button>
                      {!gcal.connected && task.calendarSync && (
                        <a
                          href={buildGoogleCalendarTemplateUrl(task)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="icon-btn-sm"
                          aria-label="Abrir no Google Agenda"
                          title="Abrir no Google Agenda"
                        >
                          <ExternalLink size={14} />
                        </a>
                      )}
                      <button
                        type="button"
                        className="icon-btn-sm"
                        aria-label={`Editar "${task.title}"`}
                        title="Editar"
                        onClick={() => onEditTask(task)}
                      >
                        <Pencil size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))
      ) : (
        <div className="empty-state">
          <p>
            {scope === 'today'
              ? 'Nenhum compromisso ou ação agendada para hoje.'
              : 'Nenhum compromisso ou ação agendada para os próximos 7 dias.'}
          </p>
          <p>
            Escolha uma ação abaixo para agendar um bloco de horário em 1 toque
            ou marque <strong>Incluir no Google Agenda</strong> ao editar uma
            ação.
          </p>
        </div>
      )}

      {/* Time-blocking em 1 toque para tarefas pendentes sem horário */}
      {unscheduledCandidates.length > 0 && (
        <section className="agenda-timeblock-section">
          <div className="section-divider">
            Agendar bloco em 1 toque ({unscheduledCandidates.length})
          </div>
          <div className="agenda-items-list">
            {unscheduledCandidates.map((task) => {
              const list = listMap.get(task.listId);
              return (
                <div
                  key={`tb-${task.id}`}
                  data-color={list?.color ?? 'blue'}
                  className="card agenda-candidate-card"
                >
                  <div className="card-main">
                    <p className="task-title">{task.title}</p>
                    <div className="badges">
                      <span className="badge search-box-origin">
                        {list?.name ?? 'Caixa'}
                      </span>
                      {task.estimatedMinutes && (
                        <span className="badge badge-time">
                          <Clock size={10} />
                          {task.estimatedMinutes === 60
                            ? '1h'
                            : `${task.estimatedMinutes} min`}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-timeblock-quick"
                    onClick={() => onOpenTimeBlock(task)}
                  >
                    <CalendarClock size={14} />
                    <span>Agendar</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
