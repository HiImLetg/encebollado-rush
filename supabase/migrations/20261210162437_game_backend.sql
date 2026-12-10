create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  nickname text not null check (nickname = btrim(nickname) and char_length(nickname) between 1 and 24),
  coins integer not null default 0 check (coins >= 0),
  knife_sharp boolean not null default false,
  knife_big boolean not null default false,
  auto_cut boolean not null default false,
  plate_level integer not null default 1 check (plate_level between 1 and 3),
  fish_tier integer not null default 1 check (fish_tier between 1 and 4),
  chifle boolean not null default false,
  check (not auto_cut or (knife_sharp and knife_big))
);

create table public.runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  nickname text not null,
  started_at timestamptz not null default clock_timestamp(),
  ended_at timestamptz,
  plates integer check (plates between 0 and 112),
  coins_earned integer check (coins_earned >= 0),
  constraint consistent_result check (
    (ended_at is null and plates is null and coins_earned is null)
    or (ended_at is not null and plates is not null and coins_earned is not null)
  )
);

create index runs_recent_by_player on public.runs (user_id, started_at desc);
create index runs_leaderboard on public.runs (plates desc, ended_at, id)
  where ended_at is not null;

create schema private;
revoke all on schema private from public, anon, authenticated;

create table private.run_settings (
  run_id uuid primary key references public.runs on delete cascade,
  knife_sharp boolean not null,
  knife_big boolean not null,
  auto_cut boolean not null,
  plate_level integer not null,
  fish_tier integer not null,
  chifle boolean not null
);

alter table public.profiles enable row level security;
alter table public.runs enable row level security;
alter table private.run_settings enable row level security;

revoke all on public.profiles, public.runs from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant select on public.runs to anon, authenticated;

create policy read_own_profile on public.profiles for select
  to authenticated using (id = (select auth.uid()));

create policy read_finished_runs on public.runs for select
  to anon, authenticated using (ended_at is not null);

alter publication supabase_realtime add table public.runs;

create function public.set_nickname(p_nickname text)
returns public.profiles
language sql security definer set search_path = ''
as $$
  insert into public.profiles (id, nickname)
  values (auth.uid(), pg_catalog.btrim(p_nickname))
  on conflict (id) do update set nickname = excluded.nickname
  returning *;
$$;

create function public.start_run()
returns table (
  run_id uuid, started_at timestamptz, knife_sharp boolean,
  knife_big boolean, auto_cut boolean, plate_level integer,
  fish_tier integer, chifle boolean
)
language plpgsql security definer set search_path = ''
as $$
declare
  player public.profiles;
  active_run public.runs;
begin
  select p.* into strict player from public.profiles p
    where p.id = auth.uid() for update;

  select r.* into active_run from public.runs r
    where r.user_id = player.id and r.ended_at is null
      and r.started_at >= clock_timestamp() - interval '95 seconds'
    order by r.started_at desc limit 1;

  if not found then
    insert into public.runs (user_id, nickname)
      values (player.id, player.nickname) returning * into active_run;
    insert into private.run_settings
      values (active_run.id, player.knife_sharp, player.knife_big,
        player.auto_cut, player.plate_level, player.fish_tier, player.chifle);
    update public.profiles set chifle = false where id = player.id and player.chifle;
  end if;

  return query select active_run.id, active_run.started_at, s.knife_sharp,
    s.knife_big, s.auto_cut, s.plate_level, s.fish_tier, s.chifle
    from private.run_settings s where s.run_id = active_run.id;
end;
$$;

create function public.finish_run(p_run_id uuid, p_plates integer)
returns table (coins integer, coins_earned integer, personal_best integer)
language plpgsql security definer set search_path = ''
as $$
declare
  player public.profiles;
  current_run public.runs;
  settings private.run_settings;
  finished_at timestamptz;
  elapsed numeric;
  reward integer;
  fish_multipliers numeric[] := array[1, 1.25, 1.5, 2];
begin
  select p.* into strict player from public.profiles p
    where p.id = auth.uid() for update;
  select r.* into strict current_run from public.runs r
    where r.id = p_run_id and r.user_id = player.id for update;

  if current_run.ended_at is null then
    finished_at := clock_timestamp();
    elapsed := extract(epoch from finished_at - current_run.started_at);
    if elapsed > 95 or p_plates is null or p_plates < 0
        or p_plates > floor(least(elapsed, 90) / 0.8) then
      raise exception 'invalid_run';
    end if;

    select s.* into strict settings from private.run_settings s where s.run_id = p_run_id;
    reward := round(p_plates * (
      (10 + 3 * (settings.plate_level - 1)) * fish_multipliers[settings.fish_tier]
      + case when settings.chifle then 5 else 0 end
    ));
    update public.runs set ended_at = finished_at, plates = p_plates, coins_earned = reward
      where id = p_run_id returning * into current_run;
    update public.profiles p set coins = p.coins + reward
      where p.id = player.id returning p.* into player;
  elsif p_plates is distinct from current_run.plates then
    raise exception 'run_already_finished';
  end if;

  return query select player.coins, current_run.coins_earned, max(r.plates)
    from public.runs r where r.user_id = player.id and r.ended_at is not null;
end;
$$;

create function public.buy_item(p_item text)
returns public.profiles
language plpgsql security definer set search_path = ''
as $$
declare
  player public.profiles;
  price integer;
  eligible boolean;
begin
  select p.* into strict player from public.profiles p
    where p.id = auth.uid() for update;

  case p_item
    when 'knife_sharp' then price := 120; eligible := not player.knife_sharp;
    when 'knife_big' then price := 250; eligible := not player.knife_big;
    when 'auto_cut' then price := 600; eligible := not player.auto_cut and player.knife_sharp and player.knife_big;
    when 'plate_2' then price := 200; eligible := player.plate_level = 1;
    when 'plate_3' then price := 500; eligible := player.plate_level = 2;
    when 'chifle' then price := 60; eligible := not player.chifle and not exists (
      select 1 from public.runs r join private.run_settings s on s.run_id = r.id
      where r.user_id = player.id and r.ended_at is null and s.chifle
        and r.started_at >= clock_timestamp() - interval '95 seconds'
    );
    else raise exception 'unknown_item';
  end case;

  if not eligible then raise exception 'item_unavailable'; end if;
  if player.coins < price then raise exception 'insufficient_coins'; end if;

  update public.profiles set
    coins = player.coins - price,
    knife_sharp = player.knife_sharp or p_item = 'knife_sharp',
    knife_big = player.knife_big or p_item = 'knife_big',
    auto_cut = player.auto_cut or p_item = 'auto_cut',
    plate_level = player.plate_level + case when p_item in ('plate_2', 'plate_3') then 1 else 0 end,
    chifle = player.chifle or p_item = 'chifle'
  where id = player.id returning * into player;

  return player;
end;
$$;

create function public.open_fish_box()
returns table (rolled_tier integer, fish_tier integer, coins integer, refund integer)
language plpgsql security definer set search_path = ''
as $$
declare
  player public.profiles;
  roll double precision;
  tier integer;
  reimbursement integer;
begin
  select p.* into strict player from public.profiles p
    where p.id = auth.uid() for update;
  if player.coins < 150 then raise exception 'insufficient_coins'; end if;

  roll := random();
  tier := case when roll < 0.55 then 1 when roll < 0.83 then 2 when roll < 0.96 then 3 else 4 end;
  reimbursement := case when tier <= player.fish_tier then 50 else 0 end;

  update public.profiles set
    coins = player.coins - 150 + reimbursement,
    fish_tier = greatest(player.fish_tier, tier)
  where id = player.id returning * into player;

  return query select tier, player.fish_tier, player.coins, reimbursement;
end;
$$;

revoke execute on function public.set_nickname(text), public.start_run(),
  public.finish_run(uuid, integer), public.buy_item(text), public.open_fish_box()
  from public, anon, authenticated;

grant execute on function public.set_nickname(text), public.start_run(),
  public.finish_run(uuid, integer), public.buy_item(text), public.open_fish_box()
  to authenticated;

create function public.get_leaderboard()
returns table (nickname text, plates integer, ended_at timestamptz)
language sql stable set search_path = ''
as $$
  select best.nickname, best.plates, best.ended_at
  from (
    select distinct on (r.user_id) r.id, r.nickname, r.plates, r.ended_at
    from public.runs r
    where r.ended_at is not null
    order by r.user_id, r.plates desc, r.ended_at, r.id
  ) best
  order by best.plates desc, best.ended_at, best.id
  limit 10;
$$;

revoke execute on function public.get_leaderboard() from public;
grant execute on function public.get_leaderboard() to anon, authenticated;
