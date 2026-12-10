import './styles.css';
import { cutImpact, flyIngredient, ingredientFrame, preloadCutSprites, showReward, swingKnife } from './cut-visuals.js';
import { endAudioRound, playSound, setupAudioButton, startAudioRound, unlockAudio } from './audio.js';
import { configured, finishRun, startRun } from './api.js';
import { currentPlayer, login } from './auth.js';
import { renderChefs } from './chefs.js';
import { ingredients, Round } from './game.js';
import { displayLeaderboard } from './leaderboard.js';
import { catalogs, fishNames, purchase } from './shop.js';

const byId = id => document.getElementById(id);
const form = byId('login');
const board = byId('board');
const countdown = byId('countdown');
const countdownValue = byId('countdown-value');
const timeDisplay = byId('time');
const bowl = byId('current-bowl');
const bowlCuts = [...board.querySelectorAll('.bowl-cut')];
const cutIngredient = byId('cut-ingredient');
const cutTarget = byId('cut-target');
const cutStage = byId('cut-stage');
const cutKnife = byId('cut-knife');
const rewardCoin = byId('reward-coin');
const comboDisplay = byId('combo');
const comboWindow = 6000;
const tutorial = byId('tutorial');
const tutorialStart = byId('tutorial-start');
const tutorialClose = byId('tutorial-close');
const tutorialStatus = byId('tutorial-status');
const tutorialKey = 'encebollado.tutorial-seen';
const resultDialog = byId('round-result');
const startButton = byId('start');
const status = byId('game-status');
const accountStatus = byId('account-status');
const retry = byId('retry');
const purchaseStatus = byId('purchase-status');
const controls = Object.fromEntries([...board.querySelectorAll('[data-action]')].map(button => [button.dataset.action, button]));
const prep = ingredients.map(name => ({
  button: controls[name],
  sprite: controls[name].querySelector('img'),
  count: controls[name].querySelector('small'),
  progress: controls[name].parentElement.querySelector('progress')
}));
const screens = new Set(['kitchen', 'upgrades', 'shop', 'ranking']);
const screenViews = [...document.querySelectorAll('[data-screen]')];
const screenLinks = [...document.querySelectorAll('nav a[href^="#"]')];
const formatter = new Intl.NumberFormat('es-EC', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
let profile;
let round;
let settings;
let timer;
let busy = false;
let active = false;
let refreshRanking;
let deliveredAt = -Infinity;
let combo = 0;
let pouredAt = -Infinity;
let openedBox = false;
let selected = null;
let tutorialSeen = false;
let preloaded;
try { tutorialSeen = localStorage.getItem(tutorialKey) === '1'; } catch {}

function updateText(element, value) {
  if (element.textContent !== value) element.textContent = value;
}

function renderScreen() {
  const requested = location.hash.slice(1);
  const screen = screens.has(requested) ? requested : 'kitchen';
  screenViews.forEach(view => { view.hidden = !view.dataset.screen.split(' ').includes(screen); });
  byId('upgrades').hidden = screen !== 'upgrades';
  byId('shop').hidden = screen !== 'shop';
  screenLinks.forEach(link => {
    if (link.hash === '#' + screen) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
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
    sessionStorage.setItem(cacheKey(), JSON.stringify({ settings, state: { ...round.snapshot(), selected } }));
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
  renderChefs(profile);
  form.hidden = true;
  byId('player').hidden = false;
  byId('player-name').textContent = profile.nickname;
  byId('balance').textContent = `${profile.coins} monedas`;
  byId('round-coins').textContent = String(profile.coins);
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
    if (openedBox && oldTier < 4 && profile.fish_tier === 4) {
      void playSound('rare');
      void playSound('rare-voice', { group: 'voice' });
    }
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
  const remaining = round.remaining(now);
  updateText(timeDisplay, `${formatter.format(Math.ceil(remaining / 100) / 10)} s`);
  timeDisplay.classList.toggle('time-urgent', active && remaining <= 5000);
  updateText(byId('bonus'), `+${formatter.format(round.bonus / 1000)} s`);
  byId('bonus-bar').value = round.bonus;
  updateText(byId('plates'), String(round.plates));
  updateText(byId('round-coins'), String(profile.coins + round.estimatedCoins()));
  cutTarget.disabled = !active;
  prep.forEach(({ button, sprite, count, progress }, index) => {
    const cut = Math.floor(round.cuts[index]);
    const done = cut >= round.targets[index];
    button.disabled = !active || done || (selected !== null && selected !== index);
    button.dataset.complete = String(done);
    button.dataset.selected = String(selected === index);
    progress.max = round.targets[index];
    progress.value = round.cuts[index];
    setSprite(sprite, ingredientFrame(ingredients[index], Math.floor(round.cuts[index] / round.targets[index] * 3)));
    updateText(count, done ? 'Listo' : `${cut} / ${round.targets[index]}`);
  });
  controls.broth.disabled = !active || !round.ready || round.broth;
  controls.serve.disabled = !active || !round.broth;
  const celebrating = now - deliveredAt < 660;
  comboDisplay.hidden = !active || combo < 2 || now - deliveredAt >= comboWindow;
  const pouring = now - pouredAt < 240;
  const customerIndex = (celebrating ? round.plates - 1 : round.plates) % 4;
  rewardCoin.hidden = !celebrating;
  setSprite(byId('customer'), `/img/customers/customer-${customerIndex}${celebrating ? '-happy' : ''}.png`);
  setSprite(bowl, `/img/dishes/bowl-${round.broth ? (pouring ? 2 : 3) : round.ready ? 1 : 0}.png`);
  bowlCuts.forEach((sprite, index) => {
    sprite.hidden = round.ready || round.cuts[index] < round.targets[index];
  });
  if (active) updateText(status, celebrating
    ? 'Plato entregado. +0,1 s.'
    : round.broth ? 'El pedido está listo para entregar.'
      : round.ready ? 'Añade el caldo.' : 'Corta cebolla, yuca y albacora en cualquier orden.');
}

async function closeRound() {
  if (busy || !round) return;
  const wasActive = active;
  active = false;
  busy = true;
  clearInterval(timer);
  if (wasActive) {
    endAudioRound();
    void playSound('round-end');
    void playSound('end-voice', { group: 'voice' });
  }
  retry.hidden = true;
  renderRound();
  updateLocks();
  saveRound();
  status.textContent = 'Guardando resultado…';
  try {
    const result = await finishRun(round.id, round.plates);
    byId('result-plates').textContent = String(round.plates);
    byId('result-coins').textContent = '+' + result.coins_earned;
    byId('result-best').textContent = String(result.personal_best);
    profile = { ...profile, coins: result.coins };
    clearSave();
    status.textContent = `Ronda cerrada. +${result.coins_earned} monedas · Récord personal: ${result.personal_best} platos.`;
    round = null;
    showPlayer();
    resultDialog.showModal();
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

function updateCutStage() {
  if (selected === null) return;
  const amount = round.cuts[selected] / round.targets[selected];
  cutTarget.hidden = false;
  cutTarget.setAttribute('aria-label', 'Cortar ' + prep[selected].button.querySelector('span').textContent.toLowerCase() + ' en la tabla');
  setSprite(cutIngredient, ingredientFrame(ingredients[selected], Math.floor(amount * 3)));
  if (amount >= 1) {
    flyIngredient(cutIngredient, bowl);
    cutTarget.hidden = true;
    selected = null;
  }
}

function frame() {
  const now = Date.now();
  round.tick(now);
  updateCutStage();
  if (!round.remaining(now)) {
    void closeRound();
  } else {
    renderRound(now);
  }
}

function resumeRun(serverSettings, saved, receivedAt) {
  settings = serverSettings;
  round = new Round(settings, saved, receivedAt);
  selected = Number.isInteger(saved?.selected) && ingredients[saved.selected] ? saved.selected : null;
  cutTarget.hidden = true;
  profile = { ...profile, chifle: false };
  active = true;
  deliveredAt = -Infinity;
  combo = 0;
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
  const fromTutorial = tutorial.open;
  if (fromTutorial) tutorial.close();
  board.focus({ preventScroll: true });
  board.scrollIntoView({ block: 'start' });
  status.textContent = 'Preparando la ronda…';
  tutorialStart.disabled = true;
  tutorialClose.disabled = true;
  tutorialStatus.textContent = 'Preparando la ronda…';
  try {
    countdown.hidden = false;
    for (const value of [3, 2, 1]) {
      countdownValue.textContent = String(value);
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    countdownValue.textContent = '¡Ya!';
    const serverSettings = await startRun();
    const receivedAt = Date.now();
    const saved = readSave();
    resumeRun(serverSettings, saved?.state.id === serverSettings.run_id ? saved.state : null, receivedAt);
    tutorialSeen = true;
    try { localStorage.setItem(tutorialKey, '1'); } catch {}
    board.focus({ preventScroll: true });
    board.scrollIntoView({ block: 'start' });
  } catch {
    status.textContent = tutorialStatus.textContent = 'No se pudo empezar. Revisa tu conexión y vuelve a intentar.';
    if (fromTutorial) tutorial.showModal();
  } finally {
    countdown.hidden = true;
    busy = false;
    updateLocks();
    tutorialStart.disabled = false;
    tutorialClose.disabled = false;
    if (active && !round.remaining()) frame();
  }
}

function act(action, event) {
    if (!active || !round.act(action)) return;
    unlockAudio();
    if (action === 'serve') {
      const servedAt = Date.now();
      combo = servedAt - deliveredAt < comboWindow ? combo + 1 : 1;
      deliveredAt = servedAt;
      updateText(comboDisplay, 'Combo ×' + combo);
      byId('reward-amount').textContent = '+' + (round.estimatedCoins() - round.estimatedCoins(round.plates - 1));
      rewardCoin.hidden = false;
      showReward(rewardCoin, event.detail > 0);
      void playSound('serve');
      void playSound('bonus', { duration: 0.3 });
      if (round.plates % 5 === 0) void playSound('serve-voice', { group: 'voice' });
      else void playSound('happy', { group: 'reaction', duration: 0.42 });
    } else if (action === 'broth') {
      pouredAt = Date.now();
      void playSound('tap', { duration: 0.25 });
    } else {
      selected = ingredients.indexOf(action);
      updateCutStage();
      swingKnife(cutKnife);
      cutImpact(cutStage, action);
      const cutSound = settings.knife_big ? 'knife-big' : settings.knife_sharp ? 'knife-sharp' : action;
      void playSound(cutSound, { group: 'cut', duration: 0.25 });
    }
    saveRound();
    renderRound();
}

for (const [action, button] of Object.entries(controls)) {
  button.addEventListener('click', event => act(action, event));
}
cutTarget.addEventListener('click', event => {
  if (selected !== null) act(ingredients[selected], event);
});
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

startButton.addEventListener('click', () => {
  preloaded ??= preloadCutSprites();
  if (tutorialSeen) {
    void play();
    return;
  }
  tutorialStatus.textContent = 'Cargando la guía…';
  tutorialStart.disabled = true;
  tutorial.showModal();
  void Promise.allSettled([preloaded, tutorialStart.querySelector('img').decode()]).then(() => {
    if (!tutorial.open) return;
    tutorialStatus.textContent = '';
    tutorialStart.disabled = false;
    tutorialStart.focus({ preventScroll: true });
  });
});
tutorialStart.addEventListener('click', play);
tutorialClose.addEventListener('click', () => tutorial.close());
tutorial.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
retry.addEventListener('click', closeRound);
byId('result-replay').addEventListener('click', () => {
  resultDialog.close();
  void play();
});
byId('result-ranking').addEventListener('click', () => {
  resultDialog.close();
  if (location.hash !== '#ranking') location.hash = 'ranking';
  else byId('ranking').scrollIntoView({ block: 'start' });
});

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
renderChefs();
window.addEventListener('hashchange', renderScreen);
renderScreen();
void init();
