import './styles.css';
import { endAudioRound, playSound, setupAudioButton, startAudioRound, unlockAudio } from './audio.js';
import { configured, finishRun, startRun } from './api.js';
import { currentPlayer, login } from './auth.js';
import { ingredients, Round } from './game.js';
import { displayLeaderboard } from './leaderboard.js';
import { catalogs, fishNames, purchase } from './shop.js';

const byId = id => document.getElementById(id);
const form = byId('login');
const board = byId('board');
const startButton = byId('start');
const status = byId('game-status');
const accountStatus = byId('account-status');
const retry = byId('retry');
const purchaseStatus = byId('purchase-status');
const controls = Object.fromEntries([...board.querySelectorAll('[data-action]')].map(button => [button.dataset.action, button]));
const prep = ingredients.map(name => ({
  button: controls[name],
  sprite: controls[name].querySelector('img'),
  count: controls[name].querySelector('small')
}));
const formatter = new Intl.NumberFormat('es-EC', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
let profile;
let round;
let settings;
let timer;
let busy = false;
let active = false;
let refreshRanking;
let deliveredAt = -Infinity;
let pouredAt = -Infinity;
let openedBox = false;

function updateText(element, value) {
  if (element.textContent !== value) element.textContent = value;
}

function setSprite(element, path) {
  if (element.getAttribute('src') !== path) element.src = path;
}

function cacheKey() {
  return `encebollado.round.${profile.id}`;
}

function readSave() {
  try {
    return JSON.parse(sessionStorage.getItem(cacheKey()));
  } catch {
    return null;
  }
}

function saveRound() {
  try {
    sessionStorage.setItem(cacheKey(), JSON.stringify({ settings, state: round.snapshot() }));
  } catch {
    // Storage is optional when the browser restricts it.
  }
}

function clearSave() {
  try {
    sessionStorage.removeItem(cacheKey());
  } catch {
    // Storage is optional when the browser restricts it.
  }
}

function showPlayer() {
  form.hidden = true;
  byId('player').hidden = false;
  byId('player-name').textContent = profile.nickname;
  byId('balance').textContent = `${profile.coins} monedas`;
  byId('quality').textContent = `Pescado actual: ${fishNames[profile.fish_tier - 1]}`;
  accountStatus.textContent = '';
  updateLocks();
}

function updateLocks() {
  startButton.disabled = busy || Boolean(round);
  retry.disabled = busy;
  renderCatalogs();
}

function renderCatalogs() {
  for (const [catalog, items] of Object.entries(catalogs)) {
    const list = document.querySelector(`[data-catalog="${catalog}"]`);
    list.replaceChildren(...items.map(item => {
      const row = document.createElement('li');
      const info = document.createElement('div');
      const name = document.createElement('strong');
      const detail = document.createElement('p');
      const button = document.createElement('button');
      const sprite = item.sprite && document.createElement('img');
      if (sprite) {
        const group = catalog === 'upgrades' ? 'knives' : item.id.startsWith('plate_') ? 'dishes' : 'shop';
        sprite.src = `/img/${group}/${item.id === 'fish_box' && openedBox ? 'fish-box-open' : item.sprite}.png`;
        sprite.alt = '';
        sprite.width = 48;
        sprite.height = 48;
        sprite.loading = 'lazy';
        row.append(sprite);
      }
      const owned = profile && item.owned?.(profile);
      const available = profile && (item.available?.(profile) ?? true);
      name.textContent = item.name;
      detail.textContent = item.description;
      button.type = 'button';
      button.textContent = owned ? 'Comprado' : `${item.price} monedas`;
      button.setAttribute('aria-label', `${owned ? 'Comprado' : 'Comprar'}: ${item.name}${owned ? '' : ` por ${item.price} monedas`}`);
      button.disabled = busy || Boolean(round) || !available || owned || profile.coins < item.price;
      button.addEventListener('click', () => buy(item.id));
      info.append(name, detail);
      row.append(info, button);
      return row;
    }));
  }
}

async function buy(id) {
  if (busy || round) return;
  unlockAudio();
  busy = true;
  updateLocks();
  purchaseStatus.textContent = 'Procesando compra…';
  try {
    const result = await purchase(id, profile);
    const oldTier = profile.fish_tier;
    profile = result.profile;
    openedBox = id === 'fish_box';
    void playSound(openedBox ? 'fish-box' : id === 'chifle' ? 'chifle' : 'purchase');
    if (openedBox && oldTier < 4 && profile.fish_tier === 4) void playSound('rare-voice', { group: 'voice' });
    showPlayer();
    purchaseStatus.textContent = result.message;
  } catch {
    purchaseStatus.textContent = 'No pudimos confirmar la compra. Revisa tu saldo antes de volver a intentarlo.';
    try {
      profile = await currentPlayer() ?? profile;
      showPlayer();
    } catch {
      // Preserve the previously confirmed balance.
    }
  } finally {
    busy = false;
    updateLocks();
  }
}

function renderRound(now = Date.now()) {
  updateText(byId('time'), `${Math.ceil(round.remaining(now) / 1000)} s`);
  updateText(byId('bonus'), `+${formatter.format(round.bonus / 1000)} s`);
  byId('bonus-bar').value = round.bonus;
  updateText(byId('plates'), String(round.plates));
  prep.forEach(({ button, sprite, count }, index) => {
    const cut = Math.floor(round.cuts[index]);
    const done = cut >= round.targets[index];
    button.disabled = !active || done;
    button.dataset.complete = String(done);
    setSprite(sprite, `/img/ingredients/${ingredients[index]}${done ? '-cut' : ''}.png`);
    updateText(count, done ? 'Listo' : `${cut} / ${round.targets[index]}`);
  });
  controls.broth.disabled = !active || !round.ready || round.broth;
  controls.serve.disabled = !active || !round.broth;
  const celebrating = now - deliveredAt < 660;
  const pouring = now - pouredAt < 240;
  const customerIndex = (celebrating ? round.plates - 1 : round.plates) % 4;
  setSprite(byId('customer'), `/img/customers/customer-${customerIndex}${celebrating ? '-happy' : ''}.png`);
  setSprite(byId('current-bowl'), `/img/dishes/bowl-${round.broth ? (pouring ? 2 : 3) : round.ready ? 1 : 0}.png`);
  if (active) updateText(status, round.broth ? 'El pedido está listo para entregar.' : round.ready ? 'Añade el caldo.' : 'Corta cebolla, yuca y albacora en cualquier orden.');
}

async function closeRound() {
  if (busy || !round) return;
  const wasActive = active;
  active = false;
  busy = true;
  clearInterval(timer);
  if (wasActive) {
    endAudioRound();
    void playSound('end-voice', { group: 'voice' });
  }
  retry.hidden = true;
  renderRound();
  updateLocks();
  saveRound();
  status.textContent = 'Guardando resultado…';
  try {
    const result = await finishRun(round.id, round.plates);
    profile = { ...profile, coins: result.coins };
    clearSave();
    status.textContent = `Ronda cerrada. +${result.coins_earned} monedas · Récord personal: ${result.personal_best} platos.`;
    round = null;
    showPlayer();
    refreshRanking?.();
  } catch (error) {
    if (error.message === 'invalid_run' || error.message === 'run_already_finished') {
      clearSave();
      round = null;
      status.textContent = 'El servidor no aceptó el resultado de esta ronda. Puedes empezar otra.';
    } else {
      retry.hidden = false;
      status.textContent = 'No se pudo confirmar el resultado. Reintenta cuando vuelva la conexión.';
    }
  } finally {
    busy = false;
    updateLocks();
  }
}

function frame() {
  const now = Date.now();
  round.tick(now);
  if (!round.remaining(now)) {
    void closeRound();
  } else {
    renderRound(now);
  }
}

function resumeRun(serverSettings, saved) {
  settings = serverSettings;
  round = new Round(settings, saved);
  profile = { ...profile, chifle: false };
  active = true;
  deliveredAt = -Infinity;
  pouredAt = -Infinity;
  startAudioRound();
  saveRound();
  updateLocks();
  timer = setInterval(frame, 100);
  frame();
}

async function play() {
  if (!profile || round || busy) return;
  unlockAudio();
  busy = true;
  updateLocks();
  status.textContent = 'Preparando la ronda…';
  try {
    const serverSettings = await startRun();
    const saved = readSave();
    resumeRun(serverSettings, saved?.state.id === serverSettings.run_id ? saved.state : null);
    board.scrollIntoView({ block: 'start' });
  } catch {
    status.textContent = 'No se pudo empezar la ronda. Comprueba tu conexión y vuelve a intentar.';
  } finally {
    busy = false;
    updateLocks();
    if (active && !round.remaining()) frame();
  }
}

for (const [action, button] of Object.entries(controls)) {
  button.addEventListener('click', () => {
    if (!active || !round.act(action)) return;
    unlockAudio();
    if (action === 'serve') {
      deliveredAt = Date.now();
      void playSound('serve');
      if (round.plates % 5 === 0) void playSound('serve-voice', { group: 'voice' });
      else void playSound('happy', { group: 'reaction', duration: 0.42 });
    } else if (action === 'broth') {
      pouredAt = Date.now();
    } else {
      const cutSound = settings.knife_big ? 'knife-big' : settings.knife_sharp ? 'knife-sharp' : action;
      void playSound(cutSound, { group: 'cut', duration: 0.25 });
    }
    saveRound();
    renderRound();
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && round) saveRound();
  if (!document.hidden && active) frame();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const nickname = byId('nickname').value.trim();
  if (!nickname) {
    accountStatus.textContent = 'Escribe un apodo para continuar.';
    return;
  }
  const submit = form.querySelector('button');
  submit.disabled = true;
  accountStatus.textContent = 'Creando tu perfil…';
  try {
    profile = await login(nickname);
    showPlayer();
    status.textContent = 'Pulsa Jugar ronda cuando estés listo.';
    startButton.focus();
  } catch {
    accountStatus.textContent = 'No pudimos abrir tu perfil. Vuelve a intentar.';
  } finally {
    submit.disabled = false;
  }
});

startButton.addEventListener('click', play);
retry.addEventListener('click', closeRound);

async function init() {
  renderCatalogs();
  if (!configured) {
    accountStatus.textContent = 'Falta configurar la conexión con Supabase.';
    byId('ranking-status').textContent = 'Ranking sin conexión.';
    return;
  }
  refreshRanking = displayLeaderboard(byId('leaderboard'), byId('ranking-status'));
  try {
    profile = await currentPlayer();
    if (!profile) {
      form.hidden = false;
      accountStatus.textContent = '';
      return;
    }
    showPlayer();
    status.textContent = 'Pulsa Jugar ronda cuando estés listo.';
    const saved = readSave();
    if (saved) resumeRun(saved.settings, saved.state);
  } catch {
    accountStatus.textContent = 'No se pudo recuperar tu perfil. Recarga la página para volver a intentar.';
  }
}

setupAudioButton(byId('sound-toggle'));
void init();
