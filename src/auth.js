import { getSession, loadProfile, setNickname, signIn } from './api.js';

export async function currentPlayer() {
  const session = await getSession();
  return session ? loadProfile(session.user.id) : null;
}

export async function login(nickname) {
  if (!(await getSession())) await signIn();
  return setNickname(nickname);
}
