import type { SupabaseClient } from '@supabase/supabase-js';
import { db } from '../db/database';

export interface ListShareRecord {
  id: string;
  owner_id: string;
  list_uuid: string;
  owner_email: string | null;
  member_email: string;
  role: string;
  created_at: number;
}

export async function fetchBoxShares(
  supabase: SupabaseClient,
  ownerId: string,
  listUuid: string
): Promise<ListShareRecord[]> {
  const { data, error } = await supabase
    .from('list_shares')
    .select('*')
    .eq('owner_id', ownerId)
    .eq('list_uuid', listUuid)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []) as ListShareRecord[];
}

export async function shareBoxWithEmail(
  supabase: SupabaseClient,
  ownerId: string,
  ownerEmail: string | null,
  listUuid: string,
  memberEmail: string
): Promise<ListShareRecord> {
  const normalized = memberEmail.trim().toLowerCase();
  if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new Error('Informe um e-mail válido.');
  }
  if (ownerEmail && normalized === ownerEmail.trim().toLowerCase()) {
    throw new Error('Você já é dona(o) desta caixa.');
  }

  const { data, error } = await supabase
    .from('list_shares')
    .upsert(
      {
        owner_id: ownerId,
        list_uuid: listUuid,
        owner_email: ownerEmail?.trim().toLowerCase() ?? null,
        member_email: normalized,
        role: 'editor',
        created_at: Date.now(),
      },
      { onConflict: 'owner_id,list_uuid,member_email' }
    )
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return data as ListShareRecord;
}

export async function removeBoxShare(
  supabase: SupabaseClient,
  shareId: string
): Promise<void> {
  const { error } = await supabase
    .from('list_shares')
    .delete()
    .eq('id', shareId);
  if (error) {
    throw new Error(error.message);
  }
}

export async function leaveSharedBox(
  supabase: SupabaseClient,
  ownerId: string,
  listUuid: string,
  memberEmail: string
): Promise<void> {
  const { error } = await supabase
    .from('list_shares')
    .delete()
    .eq('owner_id', ownerId)
    .eq('list_uuid', listUuid)
    .eq('member_email', memberEmail.trim().toLowerCase());

  if (error) {
    throw new Error(error.message);
  }
}

export async function removeSharedBoxLocally(listId: number): Promise<void> {
  await db.transaction('rw', db.lists, db.tasks, async () => {
    await db.tasks.where('listId').equals(listId).delete();
    await db.lists.delete(listId);
  });
}
