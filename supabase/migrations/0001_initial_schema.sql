-- Romio & Julet: Production Postgres + PostGIS Schema for Supabase
-- All tables, indexes, functions, triggers, RLS policies, and storage bucket use the `xv1_` prefix
-- so they never collide with other schemas/tables in a shared Supabase project.
-- Uses Supabase Third-Party Auth integration with Clerk (auth.jwt()->>'sub').

create extension if not exists postgis;
create extension if not exists pgcrypto;

-- Helper returning Clerk string user ID from verified JWT
create or replace function public.xv1_current_user_id()
returns text
language sql
stable
as $$
  select nullif(auth.jwt() ->> 'sub', '');
$$;

-- 1. Profiles (Clerk IDs are text, never UUID)
create table if not exists public.xv1_profiles (
  id text primary key,
  display_name text not null,
  birthdate date not null,
  gender text not null check (gender in ('woman', 'man', 'nonbinary')),
  interested_in text[] not null default array['woman','man','nonbinary'],
  bio text not null default '',
  location geography(Point, 4326),
  city text not null default '',
  min_age integer not null default 18 check (min_age >= 18),
  max_age integer not null default 99 check (max_age >= min_age and max_age <= 115),
  max_distance_km integer not null default 100 check (max_distance_km >= 5),
  is_premium boolean not null default false,
  premium_until timestamptz,
  super_likes integer not null default 3 check (super_likes >= 0),
  stripe_customer_id text,
  is_demo boolean not null default false,
  onboarding_complete boolean not null default false,
  created_at timestamptz not null default now(),
  constraint xv1_profiles_must_be_adult check (
    birthdate <= (current_date - interval '18 years')::date
  )
);

create index if not exists xv1_profiles_location_gix on public.xv1_profiles using gist (location);
create index if not exists xv1_profiles_demo_idx on public.xv1_profiles (is_demo);

-- 2. Photos
create table if not exists public.xv1_photos (
  id uuid primary key default gen_random_uuid(),
  profile_id text not null references public.xv1_profiles(id) on delete cascade,
  storage_path text not null,
  position integer not null check (position >= 0 and position < 6),
  created_at timestamptz not null default now(),
  unique (profile_id, position)
);

create index if not exists xv1_photos_profile_idx on public.xv1_photos (profile_id);

-- 3. Prompt catalog (seeded below)
create table if not exists public.xv1_prompt_catalog (
  id text primary key,
  text text not null
);

-- 4. Profile prompts
create table if not exists public.xv1_profile_prompts (
  id uuid primary key default gen_random_uuid(),
  profile_id text not null references public.xv1_profiles(id) on delete cascade,
  prompt_id text not null references public.xv1_prompt_catalog(id) on delete restrict,
  answer text not null check (char_length(trim(answer)) between 3 and 240),
  position integer not null check (position >= 0 and position < 3),
  unique (profile_id, position)
);

create index if not exists xv1_profile_prompts_profile_idx on public.xv1_profile_prompts (profile_id);

-- 5. Swipes (direct client inserts denied by RLS; must go through xv1_perform_swipe RPC)
create table if not exists public.xv1_swipes (
  id uuid primary key default gen_random_uuid(),
  swiper_id text not null references public.xv1_profiles(id) on delete cascade,
  target_id text not null references public.xv1_profiles(id) on delete cascade,
  action text not null check (action in ('like', 'pass', 'super')),
  liked_item_type text check (liked_item_type in ('photo', 'prompt')),
  liked_item_id text,
  comment text check (comment is null or char_length(comment) <= 240),
  created_at timestamptz not null default now(),
  unique (swiper_id, target_id),
  check (swiper_id <> target_id)
);

create index if not exists xv1_swipes_target_idx on public.xv1_swipes (target_id, action);

-- 6. Matches (always stored with user_a < user_b)
create table if not exists public.xv1_matches (
  id uuid primary key default gen_random_uuid(),
  user_a text not null references public.xv1_profiles(id) on delete cascade,
  user_b text not null references public.xv1_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  first_message_at timestamptz,
  context jsonb,
  user_a_last_read_at timestamptz,
  user_b_last_read_at timestamptz,
  check (user_a < user_b),
  unique (user_a, user_b)
);

create index if not exists xv1_matches_users_idx on public.xv1_matches (user_a, user_b);

-- 7. Messages
create table if not exists public.xv1_messages (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.xv1_matches(id) on delete cascade,
  sender_id text not null references public.xv1_profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists xv1_messages_match_created_idx on public.xv1_messages (match_id, created_at desc);

-- 8. Blocks & Reports
create table if not exists public.xv1_blocks (
  blocker_id text not null references public.xv1_profiles(id) on delete cascade,
  blocked_id text not null references public.xv1_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.xv1_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id text not null references public.xv1_profiles(id) on delete cascade,
  reported_id text not null references public.xv1_profiles(id) on delete cascade,
  reason text not null,
  details text,
  created_at timestamptz not null default now()
);

-- 9. Stripe Webhook Idempotency
create table if not exists public.xv1_stripe_events (
  id text primary key,
  type text not null,
  processed_at timestamptz not null default now()
);

-- Triggers: Match creation on mutual like/super
create or replace function public.xv1_handle_swipe_match()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  reverse_swipe public.xv1_swipes%rowtype;
  low_id text;
  high_id text;
  match_context jsonb;
begin
  if new.action not in ('like', 'super') then
    return new;
  end if;

  select * into reverse_swipe
  from public.xv1_swipes
  where swiper_id = new.target_id
    and target_id = new.swiper_id
    and action in ('like', 'super')
  limit 1;

  if found then
    if new.swiper_id < new.target_id then
      low_id := new.swiper_id;
      high_id := new.target_id;
    else
      low_id := new.target_id;
      high_id := new.swiper_id;
    end if;

    match_context := jsonb_build_object(
      'likedItemType', coalesce(new.liked_item_type, reverse_swipe.liked_item_type),
      'likedItemId', coalesce(new.liked_item_id, reverse_swipe.liked_item_id),
      'comment', coalesce(new.comment, reverse_swipe.comment),
      'initiatorId', reverse_swipe.swiper_id
    );

    insert into public.xv1_matches (user_a, user_b, context)
    values (low_id, high_id, match_context)
    on conflict (user_a, user_b) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists xv1_on_swipe_check_match on public.xv1_swipes;
create trigger xv1_on_swipe_check_match
after insert on public.xv1_swipes
for each row execute function public.xv1_handle_swipe_match();

-- Trigger: Lock in match permanency on first message
create or replace function public.xv1_handle_first_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.xv1_matches
  set first_message_at = coalesce(first_message_at, new.created_at)
  where id = new.match_id;
  return new;
end;
$$;

drop trigger if exists xv1_on_message_set_first_message on public.xv1_messages;
create trigger xv1_on_message_set_first_message
after insert on public.xv1_messages
for each row execute function public.xv1_handle_first_message();

-- RPC: xv1_perform_swipe (atomic Super Like deduction, block check, swipe insert, match check)
create or replace function public.xv1_perform_swipe(
  p_target_id text,
  p_action text,
  p_liked_item_type text default null,
  p_liked_item_id text default null,
  p_comment text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id text := public.xv1_current_user_id();
  v_blocked boolean;
  v_match_id uuid;
  v_low text;
  v_high text;
  v_remaining_super integer;
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;

  if v_user_id = p_target_id then
    raise exception 'Cannot swipe on yourself';
  end if;

  if p_action not in ('like', 'pass', 'super') then
    raise exception 'Invalid swipe action';
  end if;

  select exists (
    select 1 from public.xv1_blocks
    where (blocker_id = v_user_id and blocked_id = p_target_id)
       or (blocker_id = p_target_id and blocked_id = v_user_id)
  ) into v_blocked;

  if v_blocked then
    raise exception 'User is blocked';
  end if;

  if p_action = 'super' then
    update public.xv1_profiles
    set super_likes = super_likes - 1
    where id = v_user_id and super_likes > 0
    returning super_likes into v_remaining_super;

    if not found then
      raise exception 'Insufficient Super Likes';
    end if;
  else
    select super_likes into v_remaining_super from public.xv1_profiles where id = v_user_id;
  end if;

  insert into public.xv1_swipes (swiper_id, target_id, action, liked_item_type, liked_item_id, comment)
  values (v_user_id, p_target_id, p_action, p_liked_item_type, p_liked_item_id, p_comment)
  on conflict (swiper_id, target_id) do nothing;

  v_low := least(v_user_id, p_target_id);
  v_high := greatest(v_user_id, p_target_id);

  select id into v_match_id
  from public.xv1_matches
  where user_a = v_low and user_b = v_high
    and (first_message_at is not null or expires_at > now());

  return jsonb_build_object(
    'matched', v_match_id is not null,
    'match_id', v_match_id,
    'super_likes', coalesce(v_remaining_super, 0)
  );
end;
$$;

-- RPC: xv1_get_deck (mutual preferences, ST_DWithin, never exposes exact coords or birthdate)
create or replace function public.xv1_get_deck(p_limit integer default 20)
returns table (
  id text,
  display_name text,
  age integer,
  gender text,
  bio text,
  city text,
  distance_km integer,
  is_demo boolean
)
language sql
security definer
set search_path = public
as $$
  with me as (
    select * from public.xv1_profiles where id = public.xv1_current_user_id()
  )
  select
    p.id,
    p.display_name,
    extract(year from age(current_date, p.birthdate))::integer as age,
    p.gender,
    p.bio,
    p.city,
    greatest(1, round((st_distance(me.location, p.location) / 1000.0))::integer) as distance_km,
    p.is_demo
  from public.xv1_profiles p, me
  where p.id <> me.id
    and p.onboarding_complete = true
    and p.gender = any(me.interested_in)
    and me.gender = any(p.interested_in)
    and extract(year from age(current_date, p.birthdate))::integer between me.min_age and me.max_age
    and extract(year from age(current_date, me.birthdate))::integer between p.min_age and p.max_age
    and (
      me.location is null or p.location is null
      or st_dwithin(me.location, p.location, me.max_distance_km * 1000.0)
    )
    and not exists (
      select 1 from public.xv1_swipes s where s.swiper_id = me.id and s.target_id = p.id
    )
    and not exists (
      select 1 from public.xv1_blocks b
      where (b.blocker_id = me.id and b.blocked_id = p.id)
         or (b.blocker_id = p.id and b.blocked_id = me.id)
    )
  order by p.is_demo asc, p.created_at desc
  limit greatest(1, least(p_limit, 50));
$$;

-- RPC: xv1_get_who_liked_me (free users get count only; never leaks liker URLs)
create or replace function public.xv1_get_who_liked_me()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id text := public.xv1_current_user_id();
  v_is_premium boolean;
  v_count integer;
  v_likers jsonb;
begin
  select is_premium into v_is_premium from public.xv1_profiles where id = v_user_id;

  select count(*) into v_count
  from public.xv1_swipes s
  where s.target_id = v_user_id
    and s.action in ('like', 'super')
    and not exists (select 1 from public.xv1_swipes s2 where s2.swiper_id = v_user_id and s2.target_id = s.swiper_id)
    and not exists (
      select 1 from public.xv1_blocks b
      where (b.blocker_id = v_user_id and b.blocked_id = s.swiper_id)
         or (b.blocker_id = s.swiper_id and b.blocked_id = v_user_id)
    );

  if coalesce(v_is_premium, false) then
    select coalesce(jsonb_agg(jsonb_build_object(
      'swipe_id', s.id,
      'profile_id', p.id,
      'display_name', p.display_name,
      'age', extract(year from age(current_date, p.birthdate))::integer,
      'city', p.city,
      'action', s.action,
      'comment', s.comment,
      'created_at', s.created_at
    ) order by s.created_at desc), '[]'::jsonb)
    into v_likers
    from public.xv1_swipes s
    join public.xv1_profiles p on p.id = s.swiper_id
    where s.target_id = v_user_id
      and s.action in ('like', 'super')
      and not exists (select 1 from public.xv1_swipes s2 where s2.swiper_id = v_user_id and s2.target_id = s.swiper_id)
      and not exists (
        select 1 from public.xv1_blocks b
        where (b.blocker_id = v_user_id and b.blocked_id = s.swiper_id)
           or (b.blocker_id = s.swiper_id and b.blocked_id = v_user_id)
      );
  else
    v_likers := '[]'::jsonb;
  end if;

  return jsonb_build_object(
    'count', v_count,
    'is_premium', coalesce(v_is_premium, false),
    'likers', v_likers
  );
end;
$$;

-- Enable RLS on EVERY xv1_ table
alter table public.xv1_profiles enable row level security;
alter table public.xv1_photos enable row level security;
alter table public.xv1_prompt_catalog enable row level security;
alter table public.xv1_profile_prompts enable row level security;
alter table public.xv1_swipes enable row level security;
alter table public.xv1_matches enable row level security;
alter table public.xv1_messages enable row level security;
alter table public.xv1_blocks enable row level security;
alter table public.xv1_reports enable row level security;
alter table public.xv1_stripe_events enable row level security;

-- RLS Policies (idempotent drop + create)
drop policy if exists "xv1_profiles_select_own" on public.xv1_profiles;
create policy "xv1_profiles_select_own" on public.xv1_profiles
  for select using (id = public.xv1_current_user_id());

drop policy if exists "xv1_profiles_insert_own" on public.xv1_profiles;
create policy "xv1_profiles_insert_own" on public.xv1_profiles
  for insert with check (id = public.xv1_current_user_id());

drop policy if exists "xv1_profiles_update_own" on public.xv1_profiles;
create policy "xv1_profiles_update_own" on public.xv1_profiles
  for update using (id = public.xv1_current_user_id())
  with check (id = public.xv1_current_user_id());

drop policy if exists "xv1_profiles_delete_own" on public.xv1_profiles;
create policy "xv1_profiles_delete_own" on public.xv1_profiles
  for delete using (id = public.xv1_current_user_id());

drop policy if exists "xv1_photos_select_authenticated" on public.xv1_photos;
create policy "xv1_photos_select_authenticated" on public.xv1_photos
  for select using (
    public.xv1_current_user_id() is not null
    and not exists (
      select 1 from public.xv1_blocks b
      where (b.blocker_id = public.xv1_current_user_id() and b.blocked_id = profile_id)
         or (b.blocker_id = profile_id and b.blocked_id = public.xv1_current_user_id())
    )
  );

drop policy if exists "xv1_photos_manage_own" on public.xv1_photos;
create policy "xv1_photos_manage_own" on public.xv1_photos
  for all using (profile_id = public.xv1_current_user_id())
  with check (profile_id = public.xv1_current_user_id());

drop policy if exists "xv1_prompt_catalog_read" on public.xv1_prompt_catalog;
create policy "xv1_prompt_catalog_read" on public.xv1_prompt_catalog
  for select using (true);

drop policy if exists "xv1_profile_prompts_read" on public.xv1_profile_prompts;
create policy "xv1_profile_prompts_read" on public.xv1_profile_prompts
  for select using (public.xv1_current_user_id() is not null);

drop policy if exists "xv1_profile_prompts_manage_own" on public.xv1_profile_prompts;
create policy "xv1_profile_prompts_manage_own" on public.xv1_profile_prompts
  for all using (profile_id = public.xv1_current_user_id())
  with check (profile_id = public.xv1_current_user_id());

-- Swipes: users can read their own outgoing swipes, direct inserts denied (use xv1_perform_swipe RPC)
drop policy if exists "xv1_swipes_select_own" on public.xv1_swipes;
create policy "xv1_swipes_select_own" on public.xv1_swipes
  for select using (swiper_id = public.xv1_current_user_id());

drop policy if exists "xv1_matches_select_participant" on public.xv1_matches;
create policy "xv1_matches_select_participant" on public.xv1_matches
  for select using (
    (user_a = public.xv1_current_user_id() or user_b = public.xv1_current_user_id())
    and (first_message_at is not null or expires_at > now())
    and not exists (
      select 1 from public.xv1_blocks b
      where (b.blocker_id = user_a and b.blocked_id = user_b)
         or (b.blocker_id = user_b and b.blocked_id = user_a)
    )
  );

drop policy if exists "xv1_matches_update_read_cursor" on public.xv1_matches;
create policy "xv1_matches_update_read_cursor" on public.xv1_matches
  for update using (user_a = public.xv1_current_user_id() or user_b = public.xv1_current_user_id());

drop policy if exists "xv1_matches_delete_unmatch" on public.xv1_matches;
create policy "xv1_matches_delete_unmatch" on public.xv1_matches
  for delete using (user_a = public.xv1_current_user_id() or user_b = public.xv1_current_user_id());

drop policy if exists "xv1_messages_select_match_participant" on public.xv1_messages;
create policy "xv1_messages_select_match_participant" on public.xv1_messages
  for select using (
    exists (
      select 1 from public.xv1_matches m
      where m.id = match_id
        and (m.user_a = public.xv1_current_user_id() or m.user_b = public.xv1_current_user_id())
        and (m.first_message_at is not null or m.expires_at > now())
        and not exists (
          select 1 from public.xv1_blocks b
          where (b.blocker_id = m.user_a and b.blocked_id = m.user_b)
             or (b.blocker_id = m.user_b and b.blocked_id = m.user_a)
        )
    )
  );

drop policy if exists "xv1_messages_insert_match_participant" on public.xv1_messages;
create policy "xv1_messages_insert_match_participant" on public.xv1_messages
  for insert with check (
    sender_id = public.xv1_current_user_id()
    and exists (
      select 1 from public.xv1_matches m
      where m.id = match_id
        and (m.user_a = public.xv1_current_user_id() or m.user_b = public.xv1_current_user_id())
        and (m.first_message_at is not null or m.expires_at > now())
        and not exists (
          select 1 from public.xv1_blocks b
          where (b.blocker_id = m.user_a and b.blocked_id = m.user_b)
             or (b.blocker_id = m.user_b and b.blocked_id = m.user_a)
        )
    )
  );

drop policy if exists "xv1_blocks_own" on public.xv1_blocks;
create policy "xv1_blocks_own" on public.xv1_blocks
  for all using (blocker_id = public.xv1_current_user_id())
  with check (blocker_id = public.xv1_current_user_id());

drop policy if exists "xv1_reports_insert_own" on public.xv1_reports;
create policy "xv1_reports_insert_own" on public.xv1_reports
  for insert with check (reporter_id = public.xv1_current_user_id());

-- Storage bucket & policies (prefixed with xv1)
insert into storage.buckets (id, name, public)
values ('xv1-profile-photos', 'xv1-profile-photos', false)
on conflict (id) do nothing;

drop policy if exists "xv1_upload_own_folder" on storage.objects;
create policy "xv1_upload_own_folder" on storage.objects
  for insert with check (
    bucket_id = 'xv1-profile-photos'
    and (storage.foldername(name))[1] = public.xv1_current_user_id()
  );

drop policy if exists "xv1_delete_own_folder" on storage.objects;
create policy "xv1_delete_own_folder" on storage.objects
  for delete using (
    bucket_id = 'xv1-profile-photos'
    and (storage.foldername(name))[1] = public.xv1_current_user_id()
  );

drop policy if exists "xv1_read_profile_photos" on storage.objects;
create policy "xv1_read_profile_photos" on storage.objects
  for select using (
    bucket_id = 'xv1-profile-photos'
    and public.xv1_current_user_id() is not null
  );

-- Seed 25 Prompt Catalog rows
insert into public.xv1_prompt_catalog (id, text) values
  ('p-sunday', 'My ideal Sunday is...'),
  ('p-truths', 'Two truths and a lie'),
  ('p-win-over', 'The way to win me over is...'),
  ('p-ending', 'If our story were a play, the first scene would be...'),
  ('p-weird-hill', 'A hill I will happily die on'),
  ('p-first-round', 'First round is on me if you...'),
  ('p-green-flag', 'My biggest green flag'),
  ('p-soundtrack', 'The song I play when cooking dinner'),
  ('p-obsession', 'A strangely specific thing I love'),
  ('p-spontaneous', 'Most spontaneous thing I did this year'),
  ('p-coffee-order', 'My coffee or tea order says I am...'),
  ('p-rainy-day', 'Best rainy-day ritual'),
  ('p-book-film', 'A book or movie I keep recommending'),
  ('p-travel', 'Next stamp I want in my passport'),
  ('p-dinner-guest', 'Secret talent nobody expects'),
  ('p-love-language', 'How I show someone I care'),
  ('p-late-night', 'Late-night snack of choice'),
  ('p-hobby', 'Weekend hobby I take a little too seriously'),
  ('p-unpopular', 'My harmless unpopular opinion'),
  ('p-together', 'Together, we could...'),
  ('p-pet-peeve', 'Tiny joy that always brightens my week'),
  ('p-playlist', 'Two artists always on my road-trip playlist'),
  ('p-neighborhood', 'Favorite corner of my city'),
  ('p-karaoke', 'My go-to karaoke duet'),
  ('p-ask-me', 'Ask me about...')
on conflict (id) do update set text = excluded.text;
