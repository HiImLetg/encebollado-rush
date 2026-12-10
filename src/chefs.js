const chefs = [
  { id: 'white', name: 'Nube' },
  { id: 'ginger', name: 'Chifle' },
  { id: 'siamese', name: 'Marea', requirement: 'Consigue el cuchillo afilado.', unlocked: p => p?.knife_sharp },
  { id: 'calico', name: 'Concha', requirement: 'Consigue el cuchillo grande.', unlocked: p => p?.knife_big },
  { id: 'black', name: 'Sombra', requirement: 'Consigue el corte automático.', unlocked: p => p?.auto_cut },
  { id: 'tabby', name: 'Canelo', requirement: 'Consigue el plato nivel 2.', unlocked: p => p?.plate_level >= 2 },
  { id: 'tuxedo', name: 'Capitán', requirement: 'Consigue el plato nivel 3.', unlocked: p => p?.plate_level >= 3 },
  { id: 'longhair', name: 'Tarqui', requirement: 'Consigue la albacora recién bajada en Tarqui.', unlocked: p => p?.fish_tier === 4 }
];

const key = 'encebollado.chef';
const select = document.getElementById('chef-select');
const portrait = document.getElementById('chef-portrait');
const list = document.getElementById('chef-catalog');
let player;
let choice = 'white';

function available(chef) {
  return !chef.unlocked || chef.unlocked(player);
}

function path(id) {
  return '/img/chefs/chef-' + id + '.png';
}

function storageKey() {
  return player ? key + '.' + player.id : key;
}

function choose(id) {
  if (!chefs.some(chef => chef.id === id && available(chef))) return;
  choice = id;
  try { localStorage.setItem(storageKey(), choice); } catch {}
  paint();
}

function paint() {
  portrait.src = path(choice);
  select.replaceChildren(...chefs.filter(available).map(chef => new Option(chef.name, chef.id)));
  select.value = choice;
  list.replaceChildren(...chefs.map(chef => {
    const row = document.createElement('li');
    const image = document.createElement('img');
    image.src = path(chef.id);
    image.alt = '';
    image.width = 48;
    image.height = 54;
    image.loading = 'lazy';
    const copy = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = chef.name;
    copy.append(name);
    const unlocked = available(chef);
    if (!unlocked) {
      const detail = document.createElement('p');
      detail.textContent = chef.requirement;
      copy.append(detail);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = !unlocked ? 'Bloqueado' : choice === chef.id ? 'En uso' : 'Elegir';
    button.disabled = !unlocked || choice === chef.id;
    button.setAttribute('aria-label', button.textContent + ': ' + chef.name);
    button.addEventListener('click', () => choose(chef.id));
    row.append(image, copy, button);
    return row;
  }));
}

export function renderChefs(profile) {
  player = profile;
  try {
    choice = localStorage.getItem(storageKey()) ?? localStorage.getItem(key) ?? choice;
  } catch {}
  if (!chefs.some(chef => chef.id === choice && available(chef))) choice = 'white';
  paint();
}

select.addEventListener('change', () => choose(select.value));
