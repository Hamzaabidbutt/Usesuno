// Song blueprint: a Style line, an exclude list, a tagged lyric sheet and a section timeline.
// A reference file, if given, is measured here in the browser and sets tempo, key and shape.
import GENRES, { SECTIONS } from '../data/blueprints.js';
import { analyzeTempoKey } from './analysis-tools.js';
import { collect } from './handoff.js';

export function planFromForm(form, bpm) {
  let count = {};
  const parts = form.split(' ').map(p => { const [id, bars] = p.split(':'); return { id, bars: +bars, level: SECTIONS[id][1] }; });
  const total = parts.reduce((n, p) => n + p.bars, 0);
  return { parts: name(parts), seconds: total * 240 / bpm };
  function name(list) { return list.map(p => { count[p.id] = (count[p.id] || 0) + 1; const many = list.filter(x => x.id === p.id).length > 1; return { ...p, title: SECTIONS[p.id][0] + (many && p.id === 'verse' ? ' ' + count[p.id] : '') }; }); }
}
// Turns loudness per 8-bar block into section names: a map of the reference's energy, not of its words.
export function planFromEnergy(levels, bars) {
  const max = Math.max(...levels, 1e-6), rel = levels.map(v => v / max);
  const ids = rel.map((v, i) => {
    if (i === 0 && v < 0.8) return 'intro';
    if (i === rel.length - 1 && v < 0.8) return 'outro';
    if (v >= 0.85) return 'chorus';
    if (v < 0.55 && i > rel.length / 2) return 'bridge';
    return 'verse';
  });
  let verse = 0;
  return ids.map((id, i) => ({ id, bars: bars[i], level: Math.max(1, Math.round(rel[i] * 5)), title: id === 'verse' ? 'Verse ' + (++verse) : SECTIONS[id][0] }));
}
export function writeFields({ genre, bpm, key, mood, voice, theme, parts }) {
  const instrumental = voice === 'instrumental';
  const singer = { female: 'female vocal, ', male: 'male vocal, ', duet: 'male and female duet, ', any: '', instrumental: '' }[voice];
  const style = [genre.core, genre.drums, instrumental ? 'instrumental' : singer + genre.vocal, mood && mood.toLowerCase(), bpm + ' BPM', key, genre.mix]
    .filter(Boolean).join(', ').slice(0, 1000);
  const exclude = genre.avoid + (instrumental ? ', vocals' : '');
  const lines = [];
  for (const p of parts) {
    lines.push('[' + p.title + ': ' + SECTIONS[p.id][2] + ']', '');
  }
  return { style, exclude, lyrics: lines.join('\n').trim() };
}

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const time = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0');

async function measure(file) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  let buffer;
  try { buffer = await ctx.decodeAudioData(await file.arrayBuffer()); }
  catch { throw new Error('This browser could not read that file. Try an MP3 or WAV copy.'); }
  finally { ctx.close(); }
  if (buffer.duration < 10) throw new Error('Use a reference of at least 10 seconds.');
  if (buffer.duration > 900) throw new Error('Use a reference of 15 minutes or less.');
  const a = await analyzeTempoKey(buffer);
  if (!a.tempo) throw new Error('No steady beat found in that file, so the shape cannot be mapped.');
  // A very low reading is almost always the half-time pulse, so fold it up.
  const bpm = Math.round(a.tempo < 70 ? a.tempo * 2 : a.tempo), bar = 240 / bpm, data = buffer.getChannelData(0);
  const totalBars = Math.max(4, Math.round(buffer.duration / bar)), bars = [], levels = [];
  for (let at = 0; at < totalBars; at += 8) {
    const n = Math.min(8, totalBars - at);
    if (n < 4 && bars.length) { bars[bars.length - 1] += n; break; }
    const from = Math.floor(at * bar * buffer.sampleRate), to = Math.min(data.length, Math.floor((at + n) * bar * buffer.sampleRate));
    let sum = 0;
    for (let i = from; i < to; i += 4) sum += data[i] * data[i];
    bars.push(n); levels.push(Math.sqrt(sum / Math.max(1, (to - from) / 4)));
  }
  return { bpm, key: a.keys[0] ? a.keys[0].label : '', parts: planFromEnergy(levels, bars), seconds: buffer.duration };
}

export function mount(root) {
  const q = s => root.querySelector(s);
  const genre = q('[data-genre]'), bpm = q('[data-bpm]'), key = q('[data-key]'), mood = q('[data-mood]'), voice = q('[data-voice]'), theme = q('[data-theme]');
  const file = q('[data-file]'), status = q('[data-status]'), timeline = q('[data-timeline]');
  let measured = null, turn = 0;
  for (const g of GENRES) genre.append(new Option(g.name, g.id));
  const current = () => GENRES.find(g => g.id === genre.value);
  function preset() { bpm.value = current().bpm; key.value = current().key; measured = null; file.value = ''; status.textContent = 'Using the usual shape for ' + current().name + '.'; build(); }
  function build() {
    const g = current(), tempo = Math.min(220, Math.max(40, +bpm.value || g.bpm));
    const plan = measured || planFromForm(g.form, tempo);
    const out = writeFields({ genre: g, bpm: tempo, key: key.value.trim(), mood: mood.value, voice: voice.value, theme: theme.value, parts: plan.parts });
    q('[data-style]').value = out.style; q('[data-exclude]').value = out.exclude; q('[data-lyrics]').value = out.lyrics;
    q('[data-count]').textContent = out.style.length + ' characters';
    q('[data-length]').textContent = 'About ' + time(measured ? measured.seconds : plan.seconds) + ' at ' + tempo + ' BPM';
    timeline.replaceChildren(...plan.parts.map(p => {
      const li = el('li'); li.style.flexGrow = p.bars; li.dataset.level = p.level;
      const bar = el('i'); bar.style.height = (p.level * 20) + '%';
      const words = voice.value === 'instrumental' ? 0 : SECTIONS[p.id][3];
      li.title = p.title + ', ' + p.bars + ' bars' + (words ? ', about ' + words + ' lines' : '');
      li.append(bar, el('strong', '', p.title), el('span', '', p.bars + ' bars' + (words ? ' · ' + words + ' lines' : '')));
      return li;
    }));
    const wild = /experimental|cinematic|lofi/.test(g.id) ? 45 : 30;
    q('[data-settings]').textContent = 'A starting point for the sliders: Weirdness about ' + wild + '%, Style Influence about 65%, Variety 0 while you are testing.';
    q('[data-about]').textContent = theme.value.trim() ? 'Write your verses about: ' + theme.value.trim() : 'Write your lines under each tag in the lyric box before you paste it.';
  }
  genre.addEventListener('change', preset);
  for (const e of [bpm, key, mood, voice, theme]) e.addEventListener('input', build);
  q('[data-pick]').onclick = () => file.click();
  async function load(f) {
    const mine = ++turn; status.textContent = 'Listening to ' + f.name + '…';
    try {
      const m = await measure(f);
      if (mine !== turn) return;
      measured = m; bpm.value = m.bpm; if (m.key) key.value = m.key;
      status.textContent = f.name + ': ' + m.bpm + ' BPM, ' + (m.key || 'key unclear') + '. The timeline follows its energy.';
      build();
    } catch (e) { if (mine === turn) status.textContent = e.message; }
  }
  file.addEventListener('change', () => file.files[0] && load(file.files[0]));
  const drop = q('.bp-ref');
  for (const t of ['dragenter', 'dragover']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); });
  root.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => {
    const was = b.textContent;
    try { await navigator.clipboard.writeText(q('[data-' + b.dataset.copy + ']').value); b.textContent = 'Copied'; }
    catch { b.textContent = 'Select the text and copy'; }
    setTimeout(() => (b.textContent = was), 1600);
  });
  preset();
  collect('blueprint').then(f => f && load(f)).catch(() => {});
}
