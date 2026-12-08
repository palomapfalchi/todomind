-- ============================================================================
-- ToDoMind v3.0 — Schema Supabase (Postgres + Row Level Security)
-- Execute este script no SQL Editor do seu projeto Supabase.
-- ============================================================================

create table if not exists public.task_lists (
  user_id uuid not null references auth.users (id) on delete cascade,
  uuid uuid not null,
  name text not null,
  color text not null default 'blue',
  icon text not null default 'list',
  pinned boolean not null default false,
  sort_order integer not null default 0,
  is_inbox boolean not null default false,
  sort_mode text not null default 'auto',
  is_reusable boolean not null default false,
  calendar_auto_sync boolean not null default false,
  archived_at bigint,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  primary key (user_id, uuid)
);

alter table public.task_lists
  add column if not exists calendar_auto_sync boolean not null default false;

create index if not exists idx_task_lists_user_updated
  on public.task_lists (user_id, updated_at);

create table if not exists public.tasks (
  user_id uuid not null references auth.users (id) on delete cascade,
  uuid uuid not null,
  list_uuid uuid not null,
  title text not null,
  description text not null default '',
  priority text not null default 'media',
  due_date text,
  due_time text,
  completed boolean not null default false,
  sort_order integer not null default 0,
  subtasks jsonb not null default '[]'::jsonb,
  estimated_minutes integer,
  energy text,
  calendar_sync boolean not null default false,
  google_event_id text,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  primary key (user_id, uuid),
  constraint fk_tasks_list
    foreign key (user_id, list_uuid)
    references public.task_lists (user_id, uuid)
    on delete cascade
);

alter table public.tasks
  add column if not exists calendar_sync boolean not null default false;
alter table public.tasks
  add column if not exists google_event_id text;

create index if not exists idx_tasks_user_updated
  on public.tasks (user_id, updated_at);

create index if not exists idx_tasks_user_list
  on public.tasks (user_id, list_uuid);

-- Conexão OAuth com Google Calendar (tokens acessados APENAS pela Edge Function via service_role)
create table if not exists public.google_calendar_connections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  google_email text,
  access_token text not null,
  refresh_token text,
  expires_at bigint not null,
  calendar_id text not null default 'primary',
  updated_at bigint not null
);

alter table public.google_calendar_connections enable row level security;
revoke all on table public.google_calendar_connections from anon, authenticated;
grant all on table public.google_calendar_connections to service_role;

-- Permissões de tabela (necessário para o role authenticated acessar via API)
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.task_lists to authenticated;
grant select, insert, update, delete on table public.tasks to authenticated;
revoke all on table public.task_lists from anon;
revoke all on table public.tasks from anon;

-- Habilita Row Level Security (cada usuário acessa apenas seus próprios dados)
alter table public.task_lists enable row level security;
alter table public.tasks enable row level security;

drop policy if exists "task_lists_own_rows" on public.task_lists;
create policy "task_lists_own_rows"
  on public.task_lists
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "tasks_own_rows" on public.tasks;
create policy "tasks_own_rows"
  on public.tasks
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
