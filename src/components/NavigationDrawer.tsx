import { useEffect } from 'react';
import {
  Archive,
  ArrowUpDown,
  Bell,
  BellOff,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  Cloud,
  CloudOff,
  EyeOff,
  HardDriveDownload,
  Heart,
  LayoutGrid,
  LogIn,
  Moon,
  RefreshCw,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import type { CloudSyncState } from '../hooks/useCloudSync';

interface NavigationDrawerProps {
  open: boolean;
  currentView: 'home' | 'agenda' | 'progress' | 'archived';
  todayAgendaCount: number;
  archivedCount: number;
  canReorderBoxes: boolean;
  reorderBoxesMode: boolean;
  remindersEnabled: boolean;
  remindersSupported: boolean;
  theme: 'light' | 'dark';
  lowStimulus: boolean;
  cloudConfigured: boolean;
  cloudUserEmail: string | null;
  cloudSyncState: CloudSyncState;
  cloudPendingCount: number;
  googleCalendarConnected: boolean;
  onClose: () => void;
  onOpenAccount: () => void;
  onOpenGoogleCalendar: () => void;
  onSyncNow: () => void;
  onSelectHome: () => void;
  onSelectAgenda: () => void;
  onSelectProgress: () => void;
  onSelectArchived: () => void;
  onToggleReorderBoxes: () => void;
  onToggleReminders: () => void;
  onToggleTheme: () => void;
  onToggleLowStimulus: () => void;
  onOpenBackup: () => void;
}

export function NavigationDrawer({
  open,
  currentView,
  todayAgendaCount,
  archivedCount,
  canReorderBoxes,
  reorderBoxesMode,
  remindersEnabled,
  remindersSupported,
  theme,
  lowStimulus,
  cloudConfigured,
  cloudUserEmail,
  cloudSyncState,
  cloudPendingCount,
  googleCalendarConnected,
  onClose,
  onOpenAccount,
  onOpenGoogleCalendar,
  onSyncNow,
  onSelectHome,
  onSelectAgenda,
  onSelectProgress,
  onSelectArchived,
  onToggleReorderBoxes,
  onToggleReminders,
  onToggleTheme,
  onToggleLowStimulus,
  onOpenBackup,
}: NavigationDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const syncBadgeLabel = (() => {
    if (cloudSyncState === 'syncing') return 'Sincronizando...';
    if (cloudSyncState === 'offline') return 'Offline';
    if (cloudSyncState === 'error') return 'Erro sync';
    if (cloudPendingCount > 0) return `Pendente (${cloudPendingCount})`;
    return 'Sincronizado';
  })();

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Menu principal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="drawer-panel">
        <div className="drawer-header">
          <div>
            <h2 className="drawer-brand">ToDoMind</h2>
            <span className="drawer-version">
              v4.5 · Offline-first + Nuvem + Voz
            </span>
          </div>
          <button
            type="button"
            className="icon-btn-sm"
            aria-label="Fechar menu"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="drawer-scroll">
          <div className="drawer-section">
            <span className="drawer-section-label">Conta & Nuvem</span>

            {cloudUserEmail ? (
              <div className="drawer-account-card">
                <button
                  type="button"
                  className="drawer-account-main"
                  onClick={() => {
                    onClose();
                    onOpenAccount();
                  }}
                >
                  <div className="drawer-account-avatar" aria-hidden="true">
                    {cloudUserEmail.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="drawer-account-info">
                    <span className="drawer-account-email">
                      {cloudUserEmail}
                    </span>
                    <span
                      className={`drawer-account-status is-${cloudSyncState}`}
                    >
                      {cloudSyncState === 'syncing' && (
                        <RefreshCw size={11} className="spin-icon" />
                      )}
                      {cloudSyncState === 'synced' && <CheckCircle2 size={11} />}
                      {cloudSyncState === 'offline' && <WifiOff size={11} />}
                      {cloudSyncState === 'error' && <CloudOff size={11} />}
                      <span>{syncBadgeLabel}</span>
                    </span>
                  </div>
                </button>
                <button
                  type="button"
                  className="icon-btn-sm drawer-account-sync-btn"
                  aria-label="Sincronizar agora"
                  title="Sincronizar agora"
                  disabled={
                    cloudSyncState === 'syncing' || cloudSyncState === 'offline'
                  }
                  onClick={onSyncNow}
                >
                  <RefreshCw
                    size={15}
                    className={cloudSyncState === 'syncing' ? 'spin-icon' : ''}
                  />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="drawer-account-cta"
                onClick={() => {
                  onClose();
                  onOpenAccount();
                }}
              >
                <span className="drawer-account-cta-icon">
                  {cloudConfigured ? <LogIn size={16} /> : <Cloud size={16} />}
                </span>
                <span className="drawer-account-cta-text">
                  <strong>
                    {cloudConfigured
                      ? 'Entrar ou criar conta'
                      : 'Ativar nuvem (Supabase)'}
                  </strong>
                  <small>
                    {cloudConfigured
                      ? 'Sincronize celular e computador'
                      : 'Opcional · app segue 100% offline'}
                  </small>
                </span>
              </button>
            )}
          </div>

          <div className="drawer-section">
            <span className="drawer-section-label">Visões</span>

            <button
              type="button"
              className={`drawer-item ${currentView === 'home' ? 'is-active' : ''}`}
              onClick={() => {
                onSelectHome();
                onClose();
              }}
            >
              <LayoutGrid size={17} />
              <span className="drawer-item-text">Minhas caixas</span>
            </button>

            <button
              type="button"
              className={`drawer-item ${currentView === 'agenda' ? 'is-active' : ''}`}
              onClick={() => {
                onSelectAgenda();
                onClose();
              }}
            >
              <Calendar size={17} />
              <span className="drawer-item-text">Agenda de Hoje</span>
              {todayAgendaCount > 0 && (
                <span className="drawer-badge">{todayAgendaCount}</span>
              )}
            </button>

            <button
              type="button"
              className={`drawer-item ${currentView === 'progress' ? 'is-active' : ''}`}
              onClick={() => {
                onSelectProgress();
                onClose();
              }}
            >
              <Heart size={17} />
              <span className="drawer-item-text">Meu progresso</span>
            </button>

            <button
              type="button"
              className={`drawer-item ${currentView === 'archived' ? 'is-active' : ''}`}
              onClick={() => {
                onSelectArchived();
                onClose();
              }}
            >
              <Archive size={17} />
              <span className="drawer-item-text">Caixas arquivadas</span>
              {archivedCount > 0 && (
                <span className="drawer-badge">{archivedCount}</span>
              )}
            </button>
          </div>

          <div className="drawer-section">
            <span className="drawer-section-label">Integrações & Organização</span>

            <button
              type="button"
              className={`drawer-item ${googleCalendarConnected ? 'is-active' : ''}`}
              onClick={() => {
                onClose();
                onOpenGoogleCalendar();
              }}
            >
              <CalendarCheck2 size={17} />
              <span className="drawer-item-text">Google Agenda</span>
              <span className="drawer-pill-state">
                {googleCalendarConnected ? 'Conectado' : 'Config.'}
              </span>
            </button>

            {canReorderBoxes && (
              <button
                type="button"
                className={`drawer-item ${reorderBoxesMode ? 'is-active' : ''}`}
                onClick={() => {
                  onToggleReorderBoxes();
                  onClose();
                }}
              >
                <ArrowUpDown size={17} />
                <span className="drawer-item-text">
                  {reorderBoxesMode
                    ? 'Sair da reordenação'
                    : 'Reordenar caixas'}
                </span>
              </button>
            )}

            <button
              type="button"
              className={`drawer-item ${remindersEnabled ? 'is-active' : ''}`}
              disabled={!remindersSupported}
              onClick={() => {
                onToggleReminders();
              }}
            >
              {remindersEnabled ? <Bell size={17} /> : <BellOff size={17} />}
              <span className="drawer-item-text">Lembretes de horário</span>
              <span className="drawer-pill-state">
                {!remindersSupported
                  ? 'Indisp.'
                  : remindersEnabled
                    ? 'Ativo'
                    : 'Off'}
              </span>
            </button>
          </div>

          <div className="drawer-section">
            <span className="drawer-section-label">Preferências & Dados</span>

            <button
              type="button"
              className={`drawer-item ${lowStimulus ? 'is-active' : ''}`}
              onClick={onToggleLowStimulus}
            >
              <EyeOff size={17} />
              <span className="drawer-item-text">Modo baixo estímulo</span>
              <span className="drawer-pill-state">
                {lowStimulus ? 'Ativo' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              className="drawer-item"
              onClick={onToggleTheme}
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
              <span className="drawer-item-text">
                {theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
              </span>
            </button>

            <button
              type="button"
              className="drawer-item"
              onClick={() => {
                onClose();
                onOpenBackup();
              }}
            >
              <HardDriveDownload size={17} />
              <span className="drawer-item-text">Backup local (JSON)</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
