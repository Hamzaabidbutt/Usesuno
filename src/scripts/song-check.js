// Song check: one drop, a full technical read of the track, and a fix for each issue.
import { analyzeTempoKey, fft } from './analysis-tools.js';
import { estimateLoudness, peakLevel } from './audio-processing.js';
import { stash } from './handoff.js';

export function edges(buffer, floor = 0.001) {
  const chans = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const loud = i => chans.some(c => Math.abs(c[i]) > floor);
  let a = 0, z = buffer.length - 1;
  while (a < buffer.length && !loud(a)) a++;
  while (z > a && !loud(z)) z--;
  return { lead: a / buffer.sampleRate, tail: (buffer.length - 1 - z) / buffer.sampleRate };
}
export function clippedRuns(buffer) {
  let runs = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    let streak = 0;
    for (let i = 0; i < d.length; i++) {
      if (Math.abs(d[i]) >= 0.999) { if (++streak === 3) runs++; } else streak = 0;
    }
  }
  return runs;
}
// Highest frequency that still carries energy: a sharp low ceiling often means a lossy source.
export function ceiling(buffer) {
  const size = 4096, d = buffer.getChannelData(0), sum = new Float64Array(size / 2);
  if (d.length < size) return 0;
  const frames = Math.min(160, Math.floor(d.length / size));
  for (let f = 0; f < frames; f++) {
    const start = Math.floor(f * (d.length - size) / Math.max(1, frames - 1));
    const re = new Float64Array(size), im = new Float64Array(size);
    for (let i = 0; i < size; i++) re[i] = d[start + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (size - 1)));
    fft(re, im);
    for (let k = 0; k < size / 2; k++) sum[k] += re[k] * re[k] + im[k] * im[k];
  }
  const top = Math.max(...sum);
  if (!top) return 0;
  for (let k = size / 2 - 1; k > 0; k--) if (sum[k] > top * 1e-7) return k * buffer.sampleRate / size;
  return 0;
}

const time = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export function draw(canvas, buffer) {
  const w = canvas.width = 1200, h = canvas.height = 220, g = canvas.getContext('2d');
  const d = buffer.getChannelData(0), bars = 150, step = w / bars;
  g.clearRect(0, 0, w, h);
  let max = 0.001;
  const peaks = Array.from({ length: bars }, (_, x) => {
    const a = Math.floor(x * d.length / bars), z = Math.floor((x + 1) * d.length / bars);
    let p = 0;
    for (let i = a; i < z; i += 8) p = Math.max(p, Math.abs(d[i]));
    max = Math.max(max, p);
    return p;
  });
  const colors = ['#8f7bff', '#2fc4b2', '#ff6f91', '#ffb547'];
  peaks.forEach((p, x) => {
    const bar = Math.max(4, (p / max) * (h - 16));
    g.fillStyle = colors[Math.floor(x / bars * colors.length)];
    g.fillRect(x * step + 1.5, (h - bar) / 2, step - 3, bar);
  });
}

export async function report(file, base) {
  const Ctx = window.AudioContext || window.webkitAudioContext, ctx = new Ctx();
  let buffer;
  try { buffer = await ctx.decodeAudioData(await file.arrayBuffer()); }
  catch { throw new Error('This browser could not read that file. Try an MP3 or WAV copy.'); }
  finally { ctx.close(); }
  if (buffer.duration > 900) throw new Error('Song check reads tracks of 15 minutes or less.');
  const lufs = estimateLoudness(buffer), peak = 20 * Math.log10(peakLevel(buffer) || 1e-9);
  const { lead, tail } = edges(buffer), clips = clippedRuns(buffer), top = ceiling(buffer);
  let tempo = null, key = null;
  if (buffer.duration >= 3) {
    const a = await analyzeTempoKey(buffer);
    tempo = a.tempo ? Math.round(a.tempo) : null;
    key = a.keys[0] || null;
  }
  const checks = [];
  const add = (ok, name, detail, slug, action) => checks.push({ ok, name, detail, slug, action });
  if (!Number.isFinite(lufs)) add(false, 'Loudness', 'The track is silent or close to it.');
  else if (lufs > -9) add(false, 'Loudness', lufs.toFixed(1) + ' LUFS is very loud. Streaming services will turn it down.', 'audio-normalizer', 'Set the loudness');
  else if (lufs < -16) add(false, 'Loudness', lufs.toFixed(1) + ' LUFS is quiet next to most releases (around -14).', 'audio-normalizer', 'Set the loudness');
  else add(true, 'Loudness', lufs.toFixed(1) + ' LUFS sits in the usual streaming range.');
  if (peak > -1) add(false, 'Headroom', 'Sample peak is ' + peak.toFixed(1) + ' dBFS. Leave about 1 dB free before lossy encoding.', 'audio-normalizer', 'Lower the peak');
  else add(true, 'Headroom', 'Sample peak is ' + peak.toFixed(1) + ' dBFS.');
  if (clips) add(false, 'Clipping', clips + (clips === 1 ? ' place' : ' places') + ' where the wave hits the ceiling. Listen there, and use a cleaner source if you have one.');
  else add(true, 'Clipping', 'No flat-topped samples found.');
  if (lead > 0.6 || tail > 2.5) add(false, 'Silence', lead.toFixed(1) + ' s before the music and ' + tail.toFixed(1) + ' s after it.', 'audio-trimmer', 'Trim the ends');
  else add(true, 'Silence', 'The start and end are tight.');
  if (top && top < 16500) add(false, 'Top end', 'Little sound above ' + (top / 1000).toFixed(1) + ' kHz. The file may come from a compressed source.', 'spectrogram-viewer', 'Look at the spectrum');
  else if (top) add(true, 'Top end', 'Content reaches ' + (top / 1000).toFixed(1) + ' kHz.');
  return { file, buffer, lufs, peak, tempo, key, checks, base };
}

export function render(r, out) {
  out.replaceChildren();
  const stats = el('dl', 'readout');
  const stat = (k, v) => { const d = el('div'); d.append(el('dt', '', k), el('dd', '', v)); stats.append(d); };
  stat('Length', time(r.buffer.duration));
  stat('Tempo', r.tempo ? r.tempo + ' BPM' : 'Unclear');
  stat('Key', r.key ? r.key.label : 'Unclear');
  stat('Camelot', r.key ? r.key.code : 'Unclear');
  stat('Loudness', Number.isFinite(r.lufs) ? r.lufs.toFixed(1) + ' LUFS' : 'Silent');
  stat('Peak', r.peak.toFixed(1) + ' dBFS');
  const list = el('ul', 'checks');
  for (const c of r.checks) {
    const li = el('li', c.ok ? 'pass' : 'warn');
    const text = el('div');
    text.append(el('strong', '', c.name + (c.ok ? ': fine' : ': worth fixing')), el('span', '', c.detail));
    li.append(text);
    if (!c.ok && c.slug) {
      const b = el('button', 'chip', c.action); b.type = 'button';
      b.onclick = async () => { b.disabled = true; try { await stash(r.file, c.slug); location.href = r.base + '/tools/' + c.slug + '/'; } catch { b.textContent = 'Open the tool and choose the file'; b.onclick = () => { location.href = r.base + '/tools/' + c.slug + '/'; }; b.disabled = false; } };
      li.append(b);
    }
    list.append(li);
  }
  const actions = el('div', 'dz-actions');
  const copy = el('button', 'btn ghost', 'Copy the report'); copy.type = 'button';
  copy.onclick = async () => {
    const text = [r.file.name, 'Length ' + time(r.buffer.duration), 'Tempo ' + (r.tempo || 'unclear'), 'Key ' + (r.key ? r.key.label + ' (' + r.key.code + ')' : 'unclear'), ...r.checks.map(c => c.name + ': ' + c.detail)].join('\n');
    try { await navigator.clipboard.writeText(text); copy.textContent = 'Report copied'; } catch { copy.textContent = 'Copy did not work here'; }
  };
  const plan = el('button', 'btn ghost', 'Plan a song with this shape'); plan.type = 'button';
  plan.onclick = async () => { try { await stash(r.file, 'blueprint'); } catch { /* the page opens either way */ } location.href = r.base + '/blueprint/'; };
  actions.append(copy, plan);
  out.append(stats, list, actions, el('p', 'dz-note', 'Tempo, key and loudness are estimates from your browser, not a mastering meter.'));
}

export function mount(root) {
  const base = root.dataset.base || '';
  const input = root.querySelector('input[type=file]'), canvas = root.querySelector('canvas');
  const status = root.querySelector('[data-status]'), out = root.querySelector('[data-out]'), zone = root;
  let turn = 0;
  const load = async file => {
    const mine = ++turn;
    out.replaceChildren(); status.textContent = 'Reading ' + file.name + '…'; zone.classList.add('busy');
    try {
      const r = await report(file, base);
      if (mine !== turn) return;
      canvas.hidden = false; draw(canvas, r.buffer);
      const issues = r.checks.filter(c => !c.ok).length;
      status.textContent = file.name + ': ' + (issues ? issues + (issues === 1 ? ' thing' : ' things') + ' worth fixing.' : 'no problems found.');
      render(r, out);
    } catch (e) { if (mine === turn) status.textContent = e.message; }
    finally { if (mine === turn) zone.classList.remove('busy'); }
  };
  input.addEventListener('change', () => input.files[0] && load(input.files[0]));
  root.querySelector('[data-pick]').onclick = () => input.click();
  root.querySelector('[data-demo]').onclick = async () => { const { sampleSong } = await import('./sample.js'); load(sampleSong()); };
  for (const t of ['dragenter', 'dragover']) zone.addEventListener(t, e => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('over'); if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); });
  import('./handoff.js').then(h => h.collect('song-check')).then(f => f && load(f)).catch(() => {});
}
