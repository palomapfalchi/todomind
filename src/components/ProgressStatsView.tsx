import { useMemo } from 'react';
import { CheckCircle2, Heart, ListChecks, Sparkles } from 'lucide-react';
import type { Task, TaskList } from '../db/types';

interface ProgressStatsViewProps {
  lists: TaskList[];
  tasks: Task[];
  onOpenBox: (listId: number) => void;
}

function getLocalDayKey(timestamp: number): string {
  const dt = new Date(timestamp);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getWeekdayShort(offsetDays: number): {
  key: string;
  label: string;
  isToday: boolean;
} {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
  const key = getLocalDayKey(dt.getTime());
  const raw = dt
    .toLocaleDateString('pt-BR', { weekday: 'short' })
    .replace('.', '');
  const label = raw.charAt(0).toUpperCase() + raw.slice(1, 3);
  return { key, label, isToday: offsetDays === 0 };
}

export function ProgressStatsView({
  lists,
  tasks,
  onOpenBox,
}: ProgressStatsViewProps) {
  const stats = useMemo(() => {
    const listMap = new Map<number, TaskList>();
    for (const l of lists) {
      if (l.id != null) listMap.set(l.id, l);
    }

    const completedTasks = tasks.filter((t) => t.completed);
    const todayKey = getLocalDayKey(Date.now());

    // Últimos 7 dias (do mais antigo para hoje)
    const days = Array.from({ length: 7 }, (_, i) => getWeekdayShort(i - 6));
    const countsByDay = new Map<string, number>();
    for (const day of days) countsByDay.set(day.key, 0);

    let doneToday = 0;
    let doneLast7 = 0;

    for (const t of completedTasks) {
      const dayKey = getLocalDayKey(t.updatedAt);
      if (dayKey === todayKey) doneToday += 1;
      if (countsByDay.has(dayKey)) {
        countsByDay.set(dayKey, (countsByDay.get(dayKey) ?? 0) + 1);
        doneLast7 += 1;
      }
    }

    const chartDays = days.map((d) => ({
      ...d,
      count: countsByDay.get(d.key) ?? 0,
    }));
    const maxDayCount = Math.max(1, ...chartDays.map((d) => d.count));

    // Micropassos concluídos em todas as tarefas (mesmo nas ainda em andamento!)
    let doneMicrosteps = 0;
    for (const t of tasks) {
      for (const st of t.subtasks ?? []) {
        if (st.completed) doneMicrosteps += 1;
      }
    }

    // Top caixas por conquistas
    const byList = new Map<number, number>();
    for (const t of completedTasks) {
      byList.set(t.listId, (byList.get(t.listId) ?? 0) + 1);
    }
    const topBoxes = Array.from(byList.entries())
      .map(([listId, count]) => ({
        list: listMap.get(listId),
        count,
      }))
      .filter((entry): entry is { list: TaskList; count: number } =>
        Boolean(entry.list && !entry.list.archivedAt)
      )
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);

    // Conquistas mais recentes
    const recentWins = [...completedTasks]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 6)
      .map((t) => ({
        task: t,
        listName: listMap.get(t.listId)?.name ?? 'Caixa',
        listColor: listMap.get(t.listId)?.color ?? 'blue',
      }));

    return {
      doneToday,
      doneLast7,
      totalDone: completedTasks.length,
      doneMicrosteps,
      chartDays,
      maxDayCount,
      topBoxes,
      recentWins,
    };
  }, [lists, tasks]);

  const gentleMessage = (() => {
    if (stats.doneToday >= 5) {
      return 'Que ritmo leve! Você já tirou várias coisas da cabeça hoje — lembre-se de fazer uma pausa também.';
    }
    if (stats.doneToday >= 1) {
      return `Cada item concluído conta. Hoje você já venceu ${stats.doneToday} ${stats.doneToday === 1 ? 'ação' : 'ações'}!`;
    }
    if (stats.doneMicrosteps > 0 || stats.doneLast7 > 0) {
      return 'Dias tranquilos também fazem parte do processo. Sem culpa por sequências — comece por um passo pequeno só quando fizer sentido.';
    }
    return 'Tudo bem começar devagar. Escolher 1 ação de 2 minutos já é uma vitória real.';
  })();

  return (
    <div className="progress-stack">
      <section className="progress-hero-card">
        <div className="progress-hero-icon" aria-hidden="true">
          <Heart size={18} />
        </div>
        <div className="progress-hero-text">
          <strong>Progresso no seu ritmo</strong>
          <p>{gentleMessage}</p>
        </div>
      </section>

      <section className="progress-kpi-grid" aria-label="Resumo de conquistas">
        <div className="progress-kpi-card">
          <span className="progress-kpi-value">{stats.doneToday}</span>
          <span className="progress-kpi-label">Feitas hoje</span>
        </div>
        <div className="progress-kpi-card">
          <span className="progress-kpi-value">{stats.doneLast7}</span>
          <span className="progress-kpi-label">Últimos 7 dias</span>
        </div>
        <div className="progress-kpi-card">
          <span className="progress-kpi-value">{stats.totalDone}</span>
          <span className="progress-kpi-label">Total concluídas</span>
        </div>
        <div className="progress-kpi-card">
          <span className="progress-kpi-value">{stats.doneMicrosteps}</span>
          <span className="progress-kpi-label">Micropassos</span>
        </div>
      </section>

      <section className="progress-chart-card">
        <div className="progress-section-head">
          <Sparkles size={15} />
          <h3>O que você realizou nos últimos 7 dias</h3>
        </div>
        <div className="progress-bars-row" role="list">
          {stats.chartDays.map((day) => {
            const heightPct =
              day.count === 0
                ? 8
                : Math.max(18, Math.round((day.count / stats.maxDayCount) * 100));
            return (
              <div
                key={day.key}
                role="listitem"
                className={`progress-bar-col ${day.isToday ? 'is-today' : ''}`}
              >
                <span className="progress-bar-num">
                  {day.count > 0 ? day.count : '·'}
                </span>
                <div className="progress-bar-track">
                  <div
                    className={`progress-bar-fill ${day.count === 0 ? 'is-empty' : ''}`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="progress-bar-day">{day.label}</span>
              </div>
            );
          })}
        </div>
        <p className="progress-chart-note">
          Dias sem marcação são apenas descanso — aqui não existe punição por
          sequência perdida.
        </p>
      </section>

      {stats.topBoxes.length > 0 && (
        <section className="progress-chart-card">
          <div className="progress-section-head">
            <ListChecks size={15} />
            <h3>Caixas onde você mais avançou</h3>
          </div>
          <div className="progress-top-boxes">
            {stats.topBoxes.map(({ list, count }) => (
              <button
                key={list.id}
                type="button"
                className="progress-box-pill"
                data-color={list.color || 'blue'}
                onClick={() => list.id != null && onOpenBox(list.id)}
              >
                <span>{list.name}</span>
                <strong>{count}</strong>
              </button>
            ))}
          </div>
        </section>
      )}

      {stats.recentWins.length > 0 && (
        <section className="progress-chart-card">
          <div className="progress-section-head">
            <CheckCircle2 size={15} />
            <h3>Conquistas recentes</h3>
          </div>
          <ul className="progress-wins-list">
            {stats.recentWins.map(({ task, listName, listColor }) => (
              <li
                key={task.id}
                data-color={listColor}
                className="progress-win-item"
              >
                <CheckCircle2 size={15} className="progress-win-check" />
                <span className="progress-win-title">{task.title}</span>
                <span className="badge search-box-origin">{listName}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
