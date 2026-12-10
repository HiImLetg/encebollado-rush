import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(url && key);
const client = configured ? createClient(url, key) : null;

async function result(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}

export async function getSession() {
  return (await result(client.auth.getSession())).session;
}

export async function signIn() {
  return (await result(client.auth.signInAnonymously())).session;
}

export function loadProfile(id) {
  return result(client.from('profiles').select('*').eq('id', id).maybeSingle());
}

export function setNickname(nickname) {
  return result(client.rpc('set_nickname', { p_nickname: nickname }));
}

export function startRun() {
  return result(client.rpc('start_run').single());
}

export function finishRun(id, plates) {
  return result(client.rpc('finish_run', { p_run_id: id, p_plates: plates }).single());
}

export function buyItem(item) {
  return result(client.rpc('buy_item', { p_item: item }));
}

export function openFishBox() {
  return result(client.rpc('open_fish_box').single());
}

export function loadLeaderboard() {
  return result(client.rpc('get_leaderboard'));
}

export function subscribeLeaderboard(onChange) {
  return client.channel('ranking')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'runs' }, onChange)
    .subscribe(status => {
      if (status === 'SUBSCRIBED') onChange();
    });
}
