// The shared layer every file tool gets: a clear drop area, a practice file,
// and a one-click way to carry the result into the next tool.
import { stash, collect } from './handoff.js';
import { sampleSong, sampleCover } from './sample.js';

const NEXT = {
  audio: [['audio-trimmer', 'Trim it'], ['audio-normalizer', 'Set the loudness'], ['audio-converter', 'Change format'], ['mp3-tag-editor', 'Add tags'], ['slowed-reverb', 'Slow it down'], ['song-check', 'Check the song']],
  image: [['canvas-video-maker', 'Make a canvas video'], ['distribution-checker', 'Check for release']],
};
const kindOfName = name => /\.(mp3|wav|m4a|m4r|flac|ogg|opus|aac)$/i.test(name) ? 'audio' : /\.(jpe?g|png|webp)$/i.test(name) ? 'image' : null;
const accepts = input => {
  const a = (input.getAttribute('accept') || '').toLowerCase();
  if (/audio|\.mp3|\.wav/.test(a)) return 'audio';
  if (/image|\.png|\.jpg/.test(a)) return 'image';
  return 'other';
};
export function give(input, files) {
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(f);
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function dress(input, base) {
  if (input.dataset.dressed) return;
  input.dataset.dressed = '1';
  const kind = accepts(input);
  const zone = document.createElement('div');
  zone.className = 'dropzone';
  const host = input.closest('#ap-drop, .analysis-drop') || input;
  host.before(zone);
  const title = document.createElement('p');
  title.className = 'dz-title';
  title.textContent = kind === 'audio' ? (input.multiple ? 'Drop your audio files here' : 'Drop your audio file here')
    : kind === 'image' ? 'Drop your picture here' : 'Drop your file here';
  const row = document.createElement('div');
  row.className = 'dz-actions';
  const pick = document.createElement('button');
  pick.type = 'button'; pick.className = 'btn';
  pick.textContent = input.multiple ? 'Choose files' : 'Choose a file';
  pick.onclick = () => input.click();
  row.append(pick);
  if (kind === 'audio' || kind === 'image') {
    const demo = document.createElement('button');
    demo.type = 'button'; demo.className = 'btn ghost';
    demo.textContent = kind === 'audio' ? 'Try a practice clip' : 'Try a practice picture';
    demo.onclick = async () => {
      demo.disabled = true;
      const files = kind === 'audio'
        ? (input.multiple ? [sampleSong(8), sampleSong(6)] : [sampleSong()])
        : [await sampleCover()];
      give(input, files);
      demo.disabled = false;
    };
    row.append(demo);
  }
  const note = document.createElement('p');
  note.className = 'dz-note';
  note.textContent = 'Your file stays on this device.';
  input.classList.add('dz-input');
  input.addEventListener('change', () => {
    const f = input.files && input.files[0];
    if (!f) return;
    note.textContent = input.files.length > 1 ? input.files.length + ' files added.' : f.name + ' added.';
    zone.classList.add('has-file');
  });
  zone.append(title, row, note, input);
  if (host !== input) host.remove();
  for (const type of ['dragenter', 'dragover']) zone.addEventListener(type, e => { e.preventDefault(); e.stopPropagation(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', e => {
    e.preventDefault(); e.stopPropagation(); zone.classList.remove('over');
    const files = [...e.dataTransfer.files];
    if (files.length) give(input, input.multiple ? files : [files[0]]);
  });
}

function offerNext(link, base, current) {
  if (link.dataset.chained || !link.href.startsWith('blob:')) return;
  const kind = kindOfName(link.download || '');
  if (!kind) return;
  link.dataset.chained = '1';
  const bar = document.createElement('div');
  bar.className = 'next-bar';
  const label = document.createElement('span');
  label.textContent = 'Keep going with this file:';
  bar.append(label);
  for (const [slug, text] of NEXT[kind].filter(([s]) => s !== current).slice(0, 4)) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = text;
    b.onclick = async () => {
      b.disabled = true;
      try {
        const blob = await (await fetch(link.href)).blob();
        await stash(new File([blob], link.download, { type: blob.type }), slug);
        location.href = base + (slug === 'song-check' ? '/song-check/' : '/tools/' + slug + '/');
      } catch { b.disabled = false; label.textContent = 'This browser would not keep the file. Download it, then open the next tool.'; }
    };
    bar.append(b);
  }
  link.after(bar);
}

export async function enhance(root, { base = '', slug = '' } = {}) {
  const scan = () => {
    root.querySelectorAll('input[type=file]').forEach(i => { if (!/\.json|lyricmv/.test(i.accept) && accepts(i) !== 'other') dress(i, base); });
    root.querySelectorAll('a[download]').forEach(a => offerNext(a, base, slug));
  };
  scan();
  new MutationObserver(scan).observe(root, { childList: true, subtree: true });
  try {
    const file = await collect(slug);
    if (!file) return;
    const kind = kindOfName(file.name);
    const input = [...root.querySelectorAll('input[type=file]')].find(i => accepts(i) === kind);
    if (input) give(input, [file]);
  } catch { /* storage can be blocked; the tool still works with a chosen file */ }
}
