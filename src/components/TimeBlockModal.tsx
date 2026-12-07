import { useEffect, useState, type FormEvent } from 'react';
import { CalendarPlus, Clock, ExternalLink } from 'lucide-react';
import { getLocalDateString } from '../db/repositories';
import {
  ESTIMATED_MINUTES_OPTIONS,
  type EstimatedMinutes,
  type Task,
} from '../db/types';
import { buildGoogleCalendarTemplateUrl } from '../services/googleCalendar';
import { Modal } from './Modal';

interface TimeBlockModalProps {
  open: boolean;
  task: Task | null;
  googleCalendarConnected: boolean;
  onClose: () => void;
  onConfirm: (
    task: Task,
    data: {
      dueDate: string;
      dueTime: string | null;
      estimatedMinutes: EstimatedMinutes | null;
      calendarSync: boolean;
    }
  ) => Promise<void>;
}

function getTimeInMinutes(offsetMinutes: number): string {
  const dt = new Date(Date.now() + offsetMinutes * 60_000);
  // Arredonda para o múltiplo de 5 minutos mais próximo
  const rounded = Math.ceil(dt.getMinutes() / 5) * 5;
  dt.setMinutes(rounded, 0, 0);
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function getNextWholeHour(): string {
  const dt = new Date();
  dt.setHours(dt.getHours() + 1, 0, 0, 0);
  const hh = String(dt.getHours()).padStart(2, '0');
  return `${hh}:00`;
}

const FIXED_SLOTS = ['09:00', '11:00', '14:00', '16:00', '19:00'];

export function TimeBlockModal({
  open,
  task,
  googleCalendarConnected,
  onClose,
  onConfirm,
}: TimeBlockModalProps) {
  const [dueDate, setDueDate] = useState(getLocalDateString(0));
  const [dueTime, setDueTime] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] =
    useState<EstimatedMinutes | null>(30);
  const [calendarSync, setCalendarSync] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && task) {
      setDueDate(task.dueDate || getLocalDateString(0));
      setDueTime(task.dueTime || getNextWholeHour());
      setEstimatedMinutes(task.estimatedMinutes ?? 30);
      setCalendarSync(task.calendarSync ?? true);
    }
  }, [open, task]);

  if (!task) return null;

  const todayStr = getLocalDateString(0);
  const tomorrowStr = getLocalDateString(1);
  const quickIn15 = getTimeInMinutes(15);
  const quickNextHour = getNextWholeHour();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dueDate) return;
    setSaving(true);
    try {
      await onConfirm(task, {
        dueDate,
        dueTime: dueTime || null,
        estimatedMinutes,
        calendarSync,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const fallbackUrl = buildGoogleCalendarTemplateUrl({
    title: task.title,
    description: task.description,
    dueDate,
    dueTime: dueTime || null,
    estimatedMinutes,
  });

  return (
    <Modal open={open} title="Agendar bloco (Time-blocking)" onClose={onClose}>
      <form className="timeblock-form" onSubmit={handleSubmit}>
        <div className="timeblock-task-preview">
          <CalendarPlus size={16} />
          <strong>{task.title}</strong>
        </div>

        <div className="form-group">
          <span className="form-label">Dia</span>
          <div className="pill-selector-row">
            <button
              type="button"
              className={`pill-option ${dueDate === todayStr ? 'is-selected' : ''}`}
              onClick={() => setDueDate(todayStr)}
            >
              Hoje
            </button>
            <button
              type="button"
              className={`pill-option ${dueDate === tomorrowStr ? 'is-selected' : ''}`}
              onClick={() => setDueDate(tomorrowStr)}
            >
              Amanhã
            </button>
          </div>
          <input
            type="date"
            className="input timeblock-date-input"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            required
          />
        </div>

        <div className="form-group">
          <span className="form-label">Horário em 1 toque</span>
          <div className="pill-selector-row">
            <button
              type="button"
              className={`pill-option ${dueTime === quickIn15 && dueDate === todayStr ? 'is-selected' : ''}`}
              onClick={() => {
                setDueDate(todayStr);
                setDueTime(quickIn15);
              }}
            >
              Em 15 min ({quickIn15})
            </button>
            <button
              type="button"
              className={`pill-option ${dueTime === quickNextHour && dueDate === todayStr ? 'is-selected' : ''}`}
              onClick={() => {
                setDueDate(todayStr);
                setDueTime(quickNextHour);
              }}
            >
              Próx. hora ({quickNextHour})
            </button>
            {FIXED_SLOTS.map((slot) => (
              <button
                key={slot}
                type="button"
                className={`pill-option ${dueTime === slot ? 'is-selected' : ''}`}
                onClick={() => setDueTime(slot)}
              >
                {slot}
              </button>
            ))}
          </div>
          <input
            type="time"
            className="input timeblock-date-input"
            value={dueTime}
            onChange={(e) => setDueTime(e.target.value)}
          />
        </div>

        <div className="form-group">
          <span className="form-label">Duração do bloco</span>
          <div className="pill-selector-row">
            {ESTIMATED_MINUTES_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`pill-option ${estimatedMinutes === opt.value ? 'is-selected' : ''}`}
                onClick={() => setEstimatedMinutes(opt.value)}
              >
                <Clock size={12} />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="form-group">
          <label className="calendar-sync-toggle">
            <input
              type="checkbox"
              checked={calendarSync}
              onChange={(e) => setCalendarSync(e.target.checked)}
            />
            <CalendarPlus size={16} className="calendar-sync-toggle-icon" />
            <span className="calendar-sync-toggle-text">
              <strong>Incluir no Google Agenda</strong>
              <small>
                {googleCalendarConnected
                  ? 'Cria/atualiza o bloco direto no seu Google Calendar'
                  : 'Salva no ToDoMind; conecte no Menu ☰ para sync automático'}
              </small>
            </span>
          </label>
        </div>

        {!googleCalendarConnected && (
          <a
            href={fallbackUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn timeblock-external-link"
          >
            <ExternalLink size={14} />
            <span>Abrir direto no Google Agenda</span>
          </a>
        )}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving || !dueDate}
          >
            {saving ? 'Agendando...' : 'Agendar bloco'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
