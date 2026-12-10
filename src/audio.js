const volumes = {
  music: 0.23, ambience: 0.16, onion: 0.48, yuca: 0.48, fish: 0.48,
  'knife-big': 0.48, 'knife-sharp': 0.48, serve: 0.55, happy: 0.32,
  'serve-voice': 0.72, 'end-voice': 0.72, 'rare-voice': 0.72,
  purchase: 0.48, chifle: 0.52, 'fish-box': 0.55, tap: 0.35, bonus: 0.28,
  'round-end': 0.3, rare: 0.33
};
const loops = ['music', 'ambience'];
const playing = new Map();
const buffers = new Map();
let context;
let enabled = true;
let inRound = false;
let generation = 0;

try {
  enabled = localStorage.getItem('encebollado.audio') !== 'off';
} catch {
  // The game also works when browser storage is unavailable.
}

function load(name) {
  if (!buffers.has(name)) {
    const pending = fetch(`/audio/${name}.mp3`)
      .then(response => {
        if (!response.ok) throw new Error('Audio unavailable');
        return response.arrayBuffer();
      })
      .then(bytes => context.decodeAudioData(bytes))
      .catch(() => {
        buffers.delete(name);
        return null;
      });
    buffers.set(name, pending);
  }
  return buffers.get(name);
}

function stop(group) {
  const source = playing.get(group);
  if (!source) return;
  playing.delete(group);
  source.stop();
}

export function unlockAudio() {
  if (!enabled || !window.AudioContext) return;
  if (!context) {
    context = new AudioContext();
    if (inRound) startAudioRound();
  }
  if (context.state === 'suspended') void context.resume().catch(() => {});
}

export async function playSound(name, { group = name, loop = false, duration } = {}) {
  if (!enabled || !context || !Object.hasOwn(volumes, name)) return;
  const version = generation;
  const buffer = await load(name);
  if (!buffer || !enabled || version !== generation || (loop && !inRound)) return;
  stop(group);
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  source.loop = loop;
  gain.gain.value = volumes[name];
  source.connect(gain).connect(context.destination);
  playing.set(group, source);
  source.onended = () => {
    if (playing.get(group) === source) playing.delete(group);
    source.disconnect();
    gain.disconnect();
  };
  if (duration) {
    const end = context.currentTime + duration;
    gain.gain.setValueAtTime(volumes[name], end - 0.025);
    gain.gain.linearRampToValueAtTime(0, end);
    source.start(0, 0, duration);
  } else {
    source.start();
  }
}

export function startAudioRound() {
  inRound = true;
  if (!enabled || !context) return;
  for (const name of loops) void playSound(name, { loop: true });
  for (const name of ['onion', 'yuca', 'fish', 'knife-sharp', 'knife-big', 'serve', 'bonus', 'round-end']) void load(name);
}

export function endAudioRound() {
  inRound = false;
  generation++;
  for (const group of playing.keys()) stop(group);
}

export function setupAudioButton(button) {
  function render() {
    button.setAttribute('aria-pressed', String(enabled));
    button.textContent = enabled ? 'Sonido activado' : 'Sonido silenciado';
  }
  render();
  button.addEventListener('click', () => {
    enabled = !enabled;
    generation++;
    try {
      localStorage.setItem('encebollado.audio', enabled ? 'on' : 'off');
    } catch {
      // The button remains usable without storage.
    }
    if (enabled) {
      const hadContext = Boolean(context);
      unlockAudio();
      if (inRound && hadContext) startAudioRound();
    } else {
      for (const group of playing.keys()) stop(group);
    }
    render();
  });
}
