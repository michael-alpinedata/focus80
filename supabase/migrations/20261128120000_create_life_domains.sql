create table public.life_domains (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  name_key text generated always as (lower(btrim(name))) stored,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint life_domains_name_not_empty check (btrim(name) <> ''),
  constraint life_domains_user_name_key_unique unique (user_id, name_key)
);

alter table public.life_domains enable row level security;

revoke all on table public.life_domains from public, anon, authenticated;
grant select, insert, update on table public.life_domains to authenticated;

create policy "Users can read their own life domains"
  on public.life_domains for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can create their own life domains"
  on public.life_domains for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own life domains"
  on public.life_domains for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create function public.seed_life_domains_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.life_domains (user_id, name)
  values
    (new.id, 'Professionnel'),
    (new.id, 'Personnel & Famille'),
    (new.id, 'Maison & Quotidien'),
    (new.id, 'Santé & Bien-être')
  on conflict (user_id, name_key) do nothing;
  return new;
end;
$$;

revoke all on function public.seed_life_domains_for_new_user() from public, anon, authenticated;

create trigger on_auth_user_created_life_domains
  after insert on auth.users
  for each row execute function public.seed_life_domains_for_new_user();

insert into public.life_domains (user_id, name)
select users.id, defaults.name
from auth.users as users
cross join (
  values
    ('Professionnel'),
    ('Personnel & Famille'),
    ('Maison & Quotidien'),
    ('Santé & Bien-être')
) as defaults(name)
on conflict (user_id, name_key) do nothing;
