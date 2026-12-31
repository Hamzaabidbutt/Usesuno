// Makes practice files on the fly so every tool can be tried without owning a file.
// The clip is synthesised here: four chords, bass and a kick at 100 BPM in A minor.
export const SAMPLE_BPM = 100;
export function sampleSong(seconds = 14, sr = 44100) {
  const n = Math.round(seconds * sr), out = new Float32Array(n), beat = 60 / SAMPLE_BPM;
  const hz = m => 440 * 2 ** ((m - 69) / 12);
  const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;
  for (let i = 0; i < n; i++) {
    const t = i / sr, bar = Math.floor(t / (beat * 4)) % 4, inBeat = t % beat, chord = chords[bar];
    let v = 0;
    for (const m of chord) v += 0.07 * Math.sin(2 * Math.PI * hz(m) * t) + 0.02 * Math.sin(4 * Math.PI * hz(m) * t);
    v += 0.16 * Math.sin(2 * Math.PI * hz(chord[0] - 24) * t) * Math.exp(-inBeat * 2);
    v += 0.42 * Math.sin(2 * Math.PI * (48 + 90 * Math.exp(-inBeat * 28)) * inBeat) * Math.exp(-inBeat * 11);
    const half = (t + beat / 2) % beat;
    v += 0.05 * noise() * Math.exp(-half * 45);
    const edge = Math.min(1, t / 0.02, Math.max(0, seconds - 0.6 - t) / 1.2);
    out[i] = v * Math.max(0, edge);
  }
  return new File([wav(out, sr)], 'practice-clip.wav', { type: 'audio/wav' });
}
function wav(mono, sr) {
  const data = mono.length * 4, b = new DataView(new ArrayBuffer(44 + data));
  const text = (o, s) => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); b.setUint32(4, 36 + data, true); text(8, 'WAVEfmt ');
  b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 2, true);
  b.setUint32(24, sr, true); b.setUint32(28, sr * 4, true); b.setUint16(32, 4, true); b.setUint16(34, 16, true);
  text(36, 'data'); b.setUint32(40, data, true);
  for (let i = 0; i < mono.length; i++) {
    const s = Math.round(Math.max(-1, Math.min(1, mono[i])) * 32767);
    b.setInt16(44 + i * 4, s, true); b.setInt16(46 + i * 4, s, true);
  }
  return b.buffer;
}
export function sampleCover() {
  const c = document.createElement('canvas'); c.width = 1400; c.height = 1000;
  const g = c.getContext('2d'), bg = g.createLinearGradient(0, 0, 1400, 1000);
  bg.addColorStop(0, '#2f4be0'); bg.addColorStop(1, '#d6456b'); g.fillStyle = bg; g.fillRect(0, 0, 1400, 1000);
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 14;
  for (let r = 90; r < 520; r += 70) { g.beginPath(); g.arc(700, 500, r, 0, Math.PI * 2); g.stroke(); }
  g.fillStyle = '#fff'; g.font = '700 110px sans-serif'; g.textAlign = 'center'; g.fillText('Practice cover', 700, 930);
  return new Promise(ok => c.toBlob(blob => ok(new File([blob], 'practice-cover.png', { type: 'image/png' })), 'image/png'));
}
