-- הריצו את כל הקובץ פעם אחת ב-Supabase: SQL Editor → New query → Run
-- כל משתמש רואה ועורך רק את הנתונים שלו.

create table if not exists public.items (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  kind text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.items enable row level security;

drop policy if exists "own read"   on public.items;
drop policy if exists "own insert" on public.items;
drop policy if exists "own update" on public.items;
drop policy if exists "own delete" on public.items;
create policy "own read"   on public.items for select to authenticated using (user_id = auth.uid());
create policy "own insert" on public.items for insert to authenticated with check (user_id = auth.uid());
create policy "own update" on public.items for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own delete" on public.items for delete to authenticated using (user_id = auth.uid());

-- עדכונים חיים בין מכשירים של אותו משתמש
do $$ begin
  alter publication supabase_realtime add table public.items;
exception when duplicate_object then null; end $$;
