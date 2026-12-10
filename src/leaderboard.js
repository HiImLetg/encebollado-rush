import { loadLeaderboard, subscribeLeaderboard } from './api.js';

export function displayLeaderboard(list, status) {
  let request = 0;
  async function refresh() {
    const id = ++request;
    try {
      const leaders = await loadLeaderboard();
      if (id !== request) return;
      list.replaceChildren(...leaders.map(({ nickname, plates }) => {
        const row = document.createElement('li');
        const name = document.createElement('span');
        const score = document.createElement('strong');
        name.textContent = nickname;
        score.textContent = String(plates);
        score.setAttribute('aria-label', `${plates} platos`);
        row.append(name, score);
        return row;
      }));
      status.textContent = leaders.length ? '' : 'Todavía no hay récords. ¡Sirve el primer plato!';
    } catch {
      if (id === request) status.textContent = 'El ranking está momentáneamente fuera de servicio.';
    }
  }
  subscribeLeaderboard(refresh);
  refresh();
  return refresh;
}
