import { useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  Link2,
  LogIn,
  RefreshCw,
  Unlink,
} from 'lucide-react';
import type { GoogleCalendarController } from '../hooks/useGoogleCalendar';
import { getGoogleCalendarRedirectUri } from '../services/googleCalendar';
import { Modal } from './Modal';

interface GoogleCalendarModalProps {
  open: boolean;
  isSignedIn: boolean;
  online: boolean;
  gcal: GoogleCalendarController;
  onClose: () => void;
  onOpenAccount: () => void;
  onOpenAgenda: () => void;
}

function formatTime(ts: number | null): string {
  if (!ts) return 'Ainda não sincronizado';
  return new Date(ts).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function GoogleCalendarModal({
  open,
  isSignedIn,
  online,
  gcal,
  onClose,
  onOpenAccount,
  onOpenAgenda,
}: GoogleCalendarModalProps) {
  const [connecting, setConnecting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const redirectUri =
    typeof window !== 'undefined' ? getGoogleCalendarRedirectUri() : '';

  const handleConnect = async () => {
    setConnecting(true);
    setLocalError(null);
    try {
      await gcal.connect();
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Não foi possível iniciar a conexão com o Google Agenda.'
      );
      setConnecting(false);
    }
  };

  return (
    <Modal open={open} title="Google Agenda" onClose={onClose}>
      <div className="account-stack">
        {!isSignedIn ? (
          <>
            <div className="account-info-card">
              <div className="account-info-head">
                <Calendar size={18} />
                <strong>Entre na sua conta ToDoMind primeiro</strong>
              </div>
              <p className="account-desc">
                Para proteger os tokens do seu Google Agenda no backend
                (Supabase Edge Functions), é preciso estar conectada na sua
                conta do ToDoMind.
              </p>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onClose();
                onOpenAccount();
              }}
            >
              <LogIn size={15} />
              <span>Entrar / Criar conta</span>
            </button>
          </>
        ) : gcal.connected ? (
          <>
            <div className="account-profile-card">
              <div className="gcal-avatar" aria-hidden="true">
                <Calendar size={19} />
              </div>
              <div className="account-profile-meta">
                <strong>{gcal.googleEmail ?? 'Google Agenda conectado'}</strong>
                <span className="account-sync-line">
                  <CheckCircle2 size={12} />
                  {gcal.syncing
                    ? 'Sincronizando eventos...'
                    : `Atualizado · ${formatTime(gcal.lastSyncedAt)}`}
                </span>
              </div>
            </div>

            <div className="account-migration-note">
              <Calendar size={16} />
              <span>
                Marque a caixinha <strong>&ldquo;Incluir no Google Agenda&rdquo;</strong>{' '}
                em qualquer ação (ou na caixa <em>Compromissos</em>) para criar
                e atualizar eventos automaticamente.
              </span>
            </div>

            {(localError || gcal.lastError) && (
              <div className="account-feedback is-error">
                {localError || gcal.lastError}
              </div>
            )}

            <div className="account-actions-col">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!online || gcal.syncing}
                onClick={() => void gcal.refreshAndSync(false)}
              >
                <RefreshCw
                  size={15}
                  className={gcal.syncing ? 'spin-icon' : ''}
                />
                <span>Sincronizar Google Agenda</span>
              </button>

              <button
                type="button"
                className="btn"
                onClick={() => {
                  onClose();
                  onOpenAgenda();
                }}
              >
                <Calendar size={15} />
                <span>Abrir Agenda de Hoje</span>
              </button>

              <button
                type="button"
                className="btn btn-danger-ghost"
                disabled={gcal.loading}
                onClick={() => void gcal.disconnect()}
              >
                <Unlink size={15} />
                <span>Desconectar Google Agenda</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="account-migration-note">
              <Calendar size={16} />
              <span>
                Sincronize de forma seletiva: só vão para o Google Agenda as
                ações em que você marcar <strong>[✓] Incluir no Google Agenda</strong>.
              </span>
            </div>

            {(!gcal.backendAvailable || !gcal.backendConfigured) && (
              <div className="account-info-card">
                <div className="account-info-head">
                  <ExternalLink size={16} />
                  <strong>Ativar Edge Function no Supabase</strong>
                </div>
                <p className="account-desc">
                  Para habilitar o OAuth seguro sem expor chaves no navegador:
                </p>
                <ol className="account-steps-list">
                  <li>
                    Rode o novo <code>supabase/schema.sql</code> no SQL Editor
                  </li>
                  <li>
                    No Google Cloud, ative a <strong>Google Calendar API</strong>{' '}
                    e adicione em Redirect URIs:{' '}
                    <code>{redirectUri}</code>
                  </li>
                  <li>
                    No Supabase, configure os secrets{' '}
                    <code>GOOGLE_CLIENT_ID</code> e{' '}
                    <code>GOOGLE_CLIENT_SECRET</code> e faça o deploy da função{' '}
                    <code>supabase/functions/google-calendar</code>
                  </li>
                </ol>
              </div>
            )}

            {(localError || gcal.lastError) && (
              <div className="account-feedback is-error">
                {localError || gcal.lastError}
              </div>
            )}

            <div className="account-actions-col">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!online || connecting || gcal.loading}
                onClick={() => void handleConnect()}
              >
                <Link2 size={15} />
                <span>
                  {connecting
                    ? 'Redirecionando ao Google...'
                    : 'Conectar Google Agenda'}
                </span>
              </button>

              <button
                type="button"
                className="btn"
                onClick={() => {
                  onClose();
                  onOpenAgenda();
                }}
              >
                <Calendar size={15} />
                <span>Ver Agenda de Hoje (offline)</span>
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
