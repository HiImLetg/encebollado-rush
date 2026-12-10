create or replace function public.buy_item(p_item text)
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
    when 'knife_sharp' then price := 30; eligible := not player.knife_sharp;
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
