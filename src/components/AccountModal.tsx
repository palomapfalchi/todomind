import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  Settings2,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import type { CloudSyncController } from '../hooks/useCloudSync';
import { Modal } from './Modal';

interface AccountModalProps {
  open: boolean;
  cloud: CloudSyncController;
  onClose: () => void;
  onToast: (message: string) => void;
}

type AuthTab = 'password' | 'magic-link';
type PasswordMode = 'signin' | 'signup';

function formatSyncTime(timestamp: number | null): string {
  if (!timestamp) return 'Ainda não sincronizado';
  return new Date(timestamp).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'E-mail ou senha incorretos.';
  }
  if (lower.includes('user already registered')) {
    return 'Este e-mail já possui conta. Tente entrar ou usar Magic Link.';
  }
  if (lower.includes('password should be at least')) {
    return 'A senha precisa ter pelo menos 6 caracteres.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Confirme o link enviado para o seu e-mail antes de entrar.';
  }
  if (lower.includes('rate limit')) {
    return 'Muitas tentativas seguidas. Aguarde um minutinho e tente de novo.';
  }
  return message;
}

export function AccountModal({
  open,
  cloud,
  onClose,
  onToast,
}: AccountModalProps) {
  const [authTab, setAuthTab] = useState<AuthTab>('password');
  const [passwordMode, setPasswordMode] = useState<PasswordMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);

  // Configuração manual opcional (quando ainda não há .env / GitHub Secrets)
  const [showManualSetup, setShowManualSetup] = useState(false);
  const [manualUrl, setManualUrl] = useState('');
  const [manualAnonKey, setManualAnonKey] = useState('');

  useEffect(() => {
    if (open) {
      setFeedback(null);
      setPassword('');
    }
  }, [open]);

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      if (passwordMode === 'signin') {
        await cloud.signInWithPassword(email, password);
        onToast('Login realizado! Sincronizando sua nuvem...');
        onClose();
      } else {
        const { needsEmailConfirmation } = await cloud.signUpWithPassword(
          email,
          password
        );
        if (needsEmailConfirmation) {
          setFeedback({
            type: 'success',
            text: 'Conta criada! Verifique sua caixa de entrada para confirmar o e-mail e ativar a sincronização.',
          });
        } else {
          onToast('Conta criada! Migrando seus dados locais...');
          onClose();
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao autenticar.';
      setFeedback({ type: 'error', text: translateAuthError(msg) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleMagicLinkSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await cloud.sendMagicLink(email);
      setFeedback({
        type: 'success',
        text: 'Link mágico enviado! Abra seu e-mail neste dispositivo para entrar sem senha.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao enviar link.';
      setFeedback({ type: 'error', text: translateAuthError(msg) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setSubmitting(true);
    setFeedback(null);
    try {
      await cloud.signInWithGoogle();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Erro ao iniciar login Google.';
      setFeedback({ type: 'error', text: translateAuthError(msg) });
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setSubmitting(true);
    try {
      await cloud.signOut();
      onToast('Você saiu da conta. Seus dados continuam salvos offline aqui.');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveManualConfig = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      cloud.configureSupabase(manualUrl, manualAnonKey);
      setShowManualSetup(false);
      setManualUrl('');
      setManualAnonKey('');
      onToast('Conexão Supabase salva neste dispositivo');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Configuração inválida.',
      });
    }
  };

  return (
    <Modal open={open} title="Conta & Nuvem" onClose={onClose}>
      {!cloud.configured ? (
        <div className="account-stack">
          <div className="account-info-card">
            <div className="account-info-head">
              <CloudOff size={18} />
              <strong>Sincronização em nuvem aguardando Supabase</strong>
            </div>
            <p className="account-desc">
              O ToDoMind já funciona 100% offline. Para sincronizar entre celular
              e computador com e-mail, Magic Link ou Google:
            </p>
            <ol className="account-steps-list">
              <li>
                Crie um projeto gratuito em{' '}
                <strong>supabase.com</strong>
              </li>
              <li>
                No <strong>SQL Editor</strong>, execute o arquivo{' '}
                <code>supabase/schema.sql</code> do projeto
              </li>
              <li>
                Adicione <code>VITE_SUPABASE_URL</code> e{' '}
                <code>VITE_SUPABASE_ANON_KEY</code> nos{' '}
                <strong>Secrets do GitHub Actions</strong> (ou no{' '}
                <code>.env.local</code>)
              </li>
            </ol>
          </div>

          <button
            type="button"
            className="btn account-toggle-manual"
            onClick={() => setShowManualSetup((v) => !v)}
          >
            <Settings2 size={15} />
            <span>
              {showManualSetup
                ? 'Ocultar configuração manual'
                : 'Ou colar chaves do Supabase agora'}
            </span>
          </button>

          {showManualSetup && (
            <form
              className="account-form"
              onSubmit={handleSaveManualConfig}
            >
              <div className="form-group">
                <label className="form-label" htmlFor="sb-url">
                  Project URL (Supabase)
                </label>
                <input
                  id="sb-url"
                  type="url"
                  className="input"
                  placeholder="https://xxxxx.supabase.co"
                  value={manualUrl}
                  onChange={(e) => setManualUrl(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="sb-anon">
                  Publishable / Anon Key
                </label>
                <input
                  id="sb-anon"
                  type="text"
                  className="input"
                  placeholder="eyJhbGciOi..."
                  value={manualAnonKey}
                  onChange={(e) => setManualAnonKey(e.target.value)}
                  required
                />
              </div>
              {feedback && (
                <div className={`account-feedback is-${feedback.type}`}>
                  {feedback.text}
                </div>
              )}
              <button type="submit" className="btn btn-primary">
                Conectar projeto Supabase
              </button>
            </form>
          )}
        </div>
      ) : cloud.user ? (
        <div className="account-stack">
          <div className="account-profile-card">
            <div className="account-avatar" aria-hidden="true">
              {(cloud.user.email ?? 'U').slice(0, 1).toUpperCase()}
            </div>
            <div className="account-profile-meta">
              <strong>{cloud.user.email}</strong>
              <span className="account-sync-line">
                {cloud.syncState === 'syncing' && (
                  <>
                    <RefreshCw size={12} className="spin-icon" />
                    Sincronizando...
                  </>
                )}
                {cloud.syncState === 'synced' && (
                  <>
                    <CheckCircle2 size={12} />
                    Sincronizado · {formatSyncTime(cloud.lastSyncedAt)}
                  </>
                )}
                {cloud.syncState === 'offline' && (
                  <>
                    <WifiOff size={12} />
                    Offline — alterações serão enviadas ao reconectar
                  </>
                )}
                {cloud.syncState === 'error' && (
                  <>
                    <CloudOff size={12} />
                    Atenção: erro na última sincronização
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="account-stats-row">
            <div className="account-stat-pill">
              <span className="account-stat-label">Status</span>
              <strong>{cloud.online ? 'Online' : 'Offline'}</strong>
            </div>
            <div className="account-stat-pill">
              <span className="account-stat-label">Pendentes</span>
              <strong>{cloud.pendingCount}</strong>
            </div>
          </div>

          {cloud.lastError && (
            <div className="account-feedback is-error">{cloud.lastError}</div>
          )}

          <div className="account-actions-col">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!cloud.online || cloud.syncState === 'syncing'}
              onClick={() => void cloud.syncNow(true)}
            >
              <RefreshCw
                size={15}
                className={cloud.syncState === 'syncing' ? 'spin-icon' : ''}
              />
              <span>Sincronizar agora</span>
            </button>

            <button
              type="button"
              className="btn"
              disabled={submitting}
              onClick={() => void handleSignOut()}
            >
              <LogOut size={15} />
              <span>Sair da conta</span>
            </button>

            {cloud.configSource === 'manual' && (
              <button
                type="button"
                className="btn account-subtle-btn"
                onClick={() => {
                  cloud.resetManualSupabaseConfig();
                  onToast('Configuração manual do Supabase removida');
                }}
              >
                Alterar projeto Supabase
              </button>
            )}
          </div>

          <p className="account-footnote">
            Seus dados continuam salvos localmente neste dispositivo para acesso
            instantâneo mesmo sem internet.
          </p>
        </div>
      ) : (
        <div className="account-stack">
          <div className="account-migration-note">
            <Cloud size={16} />
            <span>
              Suas caixas e ações salvas neste dispositivo serão migradas
              automaticamente ao entrar — nada se perde.
            </span>
          </div>

          <button
            type="button"
            className="btn account-google-btn"
            disabled={submitting || !cloud.online}
            onClick={() => void handleGoogleSignIn()}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.65z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.88-3c-1.07.72-2.45 1.15-4.05 1.15-3.11 0-5.75-2.1-6.69-4.93H1.3v3.1A12 12 0 0 0 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.31 14.31A7.2 7.2 0 0 1 4.93 12c0-.8.14-1.58.38-2.31V6.59H1.3A12 12 0 0 0 0 12c0 1.94.46 3.78 1.3 5.41l4.01-3.1z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.3 6.59l4.01 3.1C6.25 6.85 8.89 4.75 12 4.75z"
              />
            </svg>
            <span>Entrar com Google</span>
          </button>

          <div className="account-divider">
            <span>ou com seu e-mail</span>
          </div>

          <div className="account-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={authTab === 'password'}
              className={`account-tab ${authTab === 'password' ? 'is-active' : ''}`}
              onClick={() => {
                setAuthTab('password');
                setFeedback(null);
              }}
            >
              <KeyRound size={14} />
              <span>E-mail e senha</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authTab === 'magic-link'}
              className={`account-tab ${authTab === 'magic-link' ? 'is-active' : ''}`}
              onClick={() => {
                setAuthTab('magic-link');
                setFeedback(null);
              }}
            >
              <Sparkles size={14} />
              <span>Magic Link</span>
            </button>
          </div>

          {authTab === 'password' ? (
            <form className="account-form" onSubmit={handlePasswordSubmit}>
              <div className="form-group">
                <label className="form-label" htmlFor="auth-email">
                  E-mail
                </label>
                <input
                  id="auth-email"
                  type="email"
                  className="input"
                  placeholder="voce@email.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="auth-password">
                  Senha
                </label>
                <input
                  id="auth-password"
                  type="password"
                  className="input"
                  placeholder="Mínimo 6 caracteres"
                  autoComplete={
                    passwordMode === 'signin'
                      ? 'current-password'
                      : 'new-password'
                  }
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              {feedback && (
                <div className={`account-feedback is-${feedback.type}`}>
                  {feedback.text}
                </div>
              )}

              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting || !cloud.online}
              >
                {submitting
                  ? 'Aguarde...'
                  : passwordMode === 'signin'
                    ? 'Entrar'
                    : 'Criar conta gratuita'}
              </button>

              <button
                type="button"
                className="account-switch-mode"
                onClick={() => {
                  setPasswordMode((m) => (m === 'signin' ? 'signup' : 'signin'));
                  setFeedback(null);
                }}
              >
                {passwordMode === 'signin'
                  ? 'Não tem conta ainda? Criar agora'
                  : 'Já possui conta? Entrar'}
              </button>
            </form>
          ) : (
            <form className="account-form" onSubmit={handleMagicLinkSubmit}>
              <div className="form-group">
                <label className="form-label" htmlFor="magic-email">
                  E-mail para receber o link de acesso
                </label>
                <input
                  id="magic-email"
                  type="email"
                  className="input"
                  placeholder="voce@email.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              {feedback && (
                <div className={`account-feedback is-${feedback.type}`}>
                  {feedback.text}
                </div>
              )}

              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting || !cloud.online}
              >
                <Mail size={15} />
                <span>{submitting ? 'Enviando...' : 'Enviar Magic Link'}</span>
              </button>
            </form>
          )}

          {!cloud.online && (
            <p className="account-footnote">
              Você está offline no momento. Conecte-se à internet para entrar na
              sua conta.
            </p>
          )}

          {cloud.configSource === 'manual' && (
            <button
              type="button"
              className="btn account-subtle-btn"
              onClick={() => {
                cloud.resetManualSupabaseConfig();
                onToast('Configuração manual do Supabase removida');
              }}
            >
              Alterar projeto Supabase
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}
