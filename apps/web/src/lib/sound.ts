/**
 * The sound for a new help request, on the staff screens. Off until someone turns it on, and
 * remembered on this phone or computer. Made with Web Audio: no file to download, so it works
 * without signal too.
 *
 * Browsers keep a page silent until the person has touched it, also after every reload. `blocked`
 * is that state: the screen says so, because a responder must not count on a sound that can't play.
 */
export type SoundState = 'off' | 'on' | 'blocked';

const KEY = 'request-sound';
const AGAIN_AFTER_MS = 3000;

let wanted = readWanted();
let audio: AudioContext | null = null;
let playedAt = -Infinity;
let listening = false;
const listeners = new Set<() => void>();

function readWanted(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false; // storage blocked: the choice lasts until the page is closed
  }
}

function notify() {
  for (const listener of listeners) listener();
}

export const canPlaySound = () => typeof AudioContext !== 'undefined';

export function soundState(): SoundState {
  if (!wanted || !canPlaySound()) return 'off';
  return audio?.state === 'running' ? 'on' : 'blocked';
}

export function subscribeSound(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Asks the browser to let the page play. It says yes during or after a press. */
async function wake(): Promise<void> {
  if (!wanted || !canPlaySound() || audio?.state === 'running') return;
  if (!audio) {
    audio = new AudioContext();
    audio.addEventListener('statechange', notify); // a phone call can take the sound away, too
  }
  await audio.resume().catch(() => {});
  notify();
}

/** Called once the staff screens open: a sound turned on earlier comes back with the first press. */
export function prepareSound() {
  if (!listening) {
    listening = true;
    for (const press of ['pointerdown', 'keydown'] as const) {
      window.addEventListener(press, () => void wake(), { passive: true });
    }
  }
  // Signing in was a press already, so no need to wait for another one.
  if (navigator.userActivation?.hasBeenActive) void wake();
}

/** Turning it on plays it once, so the person knows what to listen for and how loud it is. */
export function setSound(on: boolean) {
  wanted = on;
  try {
    if (on) localStorage.setItem(KEY, 'on');
    else localStorage.removeItem(KEY);
  } catch {
    // Not fatal: the choice just won't be remembered next time.
  }
  if (on) {
    playedAt = -Infinity;
    void wake().then(playSound);
  } else {
    void audio?.close();
    audio = null;
  }
  notify();
}

/** Two rising notes, twice: about a second. Requests arriving together sound once. */
export function playSound() {
  if (soundState() !== 'on' || !audio || Date.now() - playedAt < AGAIN_AFTER_MS) return;
  playedAt = Date.now();
  const start = audio.currentTime + 0.02;
  for (const [hz, at] of [
    [660, 0],
    [880, 0.16],
    [660, 0.55],
    [880, 0.71],
  ] as const) {
    const note = audio.createOscillator();
    const volume = audio.createGain();
    note.type = 'triangle';
    note.frequency.value = hz;
    // A soft start and end: a bare on/off clicks.
    volume.gain.setValueAtTime(0.0001, start + at);
    volume.gain.linearRampToValueAtTime(0.35, start + at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + at + 0.3);
    note.connect(volume).connect(audio.destination);
    note.start(start + at);
    note.stop(start + at + 0.32);
  }
}
