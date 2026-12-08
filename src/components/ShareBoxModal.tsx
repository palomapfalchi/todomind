import { useEffect, useState, type FormEvent } from 'react';
import { LogIn, LogOut, Trash2, UserPlus, Users } from 'lucide-react';
import { db } from '../db/database';
import type { TaskList } from '../db/types';
import type { CloudSyncController } from '../hooks/useCloudSync';
import { getSupabaseClient } from '../services/supabase';
import {
  fetchBoxShares,
  leaveSharedBox,
  removeBoxShare,
  removeSharedBoxLocally,
  shareBoxWithEmail,
  type ListShareRecord,
} from '../services/sharedBoxes';
import { Modal } from './Modal';

interface ShareBoxModalProps {
  open: boolean;
  list: TaskList | null;
  cloud: CloudSyncController;
  onClose: () => void;
  onOpenAccount: () => void;
  onToast: (message: string) => void;
  onLeftSharedBox: (listId: number) => void;
}

export function ShareBoxModal({
  open,
  list,
  cloud,
  onClose,
  onOpenAccount,
  onToast,
  onLeftSharedBox,
}: ShareBoxModalProps) {
  const [memberEmail, setMemberEmail] = useState('');
  const [shares, setShares] = useState<ListShareRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isForeignShared = Boolean(
    list?.ownerId && cloud.user?.id && list.ownerId !== cloud.user.id
  );

  useEffect(() => {
    if (!open || !list || !cloud.user || isForeignShared || !list.uuid) {
      setShares([]);
      setError(null);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase || !cloud.online) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    void fetchBoxShares(supabase, cloud.user.id, list.uuid)
      .then((rows) => {
        if (!cancelled) setShares(rows);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Erro ao carregar compartilhamentos.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, list, cloud.user, cloud.online, isForeignShared]);

  if (!list) return null;

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !cloud.user || !list.uuid || !memberEmail.trim()) return;

    setSubmitting(true);
    setError(null);
    try {
      // Garante que a caixa já exista na nuvem antes de criar o compartilhamento
      const synced = await cloud.syncNow(false);
      if (!synced) {
        throw new Error(
          'Sincronize com a nuvem antes de compartilhar esta caixa.'
        );
      }

      const freshList = list.id != null ? await db.lists.get(list.id) : list;
      const listUuid = freshList?.uuid ?? list.uuid;
      const created = await shareBoxWithEmail(
        supabase,
        cloud.user.id,
        cloud.user.email ?? null,
        listUuid,
        memberEmail
      );

      setShares((prev) => {
        const filtered = prev.filter((item) => item.id !== created.id);
        return [...filtered, created];
      });
      if (list.id != null) {
        await db.lists.update(list.id, { isShared: true });
      }
      setMemberEmail('');
      onToast(`Caixa "${list.name}" compartilhada com ${created.member_email}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível compartilhar.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveShare = async (share: ListShareRecord) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setSubmitting(true);
    setError(null);
    try {
      await removeBoxShare(supabase, share.id);
      const remaining = shares.filter((s) => s.id !== share.id);
      setShares(remaining);
      if (list.id != null && remaining.length === 0) {
        await db.lists.update(list.id, { isShared: false });
      }
      onToast(`Acesso de ${share.member_email} removido`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao remover acesso.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeaveShared = async () => {
    const supabase = getSupabaseClient();
    if (
      !supabase ||
      !cloud.user?.email ||
      !list.ownerId ||
      !list.uuid ||
      list.id == null
    ) {
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await leaveSharedBox(
        supabase,
        list.ownerId,
        list.uuid,
        cloud.user.email
      );
      await removeSharedBoxLocally(list.id);
      onLeftSharedBox(list.id);
      onToast(`Você saiu da caixa compartilhada "${list.name}"`);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao sair da caixa.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} title={`Compartilhar "${list.name}"`} onClose={onClose}>
      <div className="account-stack">
        {!cloud.user ? (
          <>
            <div className="account-info-card">
              <div className="account-info-head">
                <Users size={18} />
                <strong>Entre na sua conta para compartilhar caixas</strong>
              </div>
              <p className="account-desc">
                O compartilhamento de caixas específicas (como <em>Mercado</em>{' '}
                com família) usa a sincronização em nuvem do ToDoMind.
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
        ) : isForeignShared ? (
          <>
            <div className="account-migration-note">
              <Users size={16} />
              <span>
                Esta caixa foi compartilhada com você por{' '}
                <strong>{list.sharedByEmail ?? 'outra conta'}</strong>. Você
                pode adicionar, editar e concluir ações normalmente.
              </span>
            </div>

            {error && <div className="account-feedback is-error">{error}</div>}

            <button
              type="button"
              className="btn btn-danger-ghost"
              disabled={submitting || !cloud.online}
              onClick={() => void handleLeaveShared()}
            >
              <LogOut size={15} />
              <span>Sair desta caixa compartilhada</span>
            </button>
          </>
        ) : (
          <>
            <div className="account-migration-note">
              <Users size={16} />
              <span>
                Quem você convidar verá <strong>apenas esta caixa</strong> ao
                entrar no ToDoMind com o mesmo e-mail e poderá marcar ou
                adicionar itens junto com você.
              </span>
            </div>

            <form className="account-form" onSubmit={handleInvite}>
              <div className="form-group">
                <label className="form-label" htmlFor="share-member-email">
                  E-mail da pessoa
                </label>
                <div className="subtask-add-row">
                  <input
                    id="share-member-email"
                    type="email"
                    className="input"
                    placeholder="pessoa@email.com"
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    required
                  />
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={submitting || !cloud.online || !memberEmail.trim()}
                  >
                    <UserPlus size={15} />
                    <span>Convidar</span>
                  </button>
                </div>
              </div>
            </form>

            {error && <div className="account-feedback is-error">{error}</div>}

            <div className="share-members-section">
              <span className="form-label">
                Pessoas com acesso ({shares.length})
              </span>
              {loading ? (
                <p className="account-desc">Carregando...</p>
              ) : shares.length > 0 ? (
                <ul className="share-members-list">
                  {shares.map((share) => (
                    <li key={share.id} className="share-member-item">
                      <span>{share.member_email}</span>
                      <button
                        type="button"
                        className="icon-btn-xs"
                        aria-label={`Remover ${share.member_email}`}
                        title="Remover acesso"
                        disabled={submitting || !cloud.online}
                        onClick={() => void handleRemoveShare(share)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="account-desc">
                  Somente você tem acesso a esta caixa por enquanto.
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
