// Local-first lyric timing and canvas editors. No network services or libraries.
const $ = (r, selector) => r.querySelector(selector);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const str = v => String(v ?? '');
const round = (n, digits = 3) => Number(Number(n).toFixed(digits));
const textBlob = (text, type = 'text/plain') => new Blob([text], {type: type + ';charset=utf-8'});
const defaultWords = 'A quiet street at dawn\nA paper lantern sways';
const storageKey = 'usesuno-lyric-timing-v1';
const safeName = name => (str(name).replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_ -]/gu, '').trim() || 'lyrics').slice(0, 96);
function saveBlob(blob, filename, container) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = filename; a.className = 'btn'; a.textContent = 'Download ' + filename;
  if (container) { container.replaceChildren(a); setTimeout(() => URL.revokeObjectURL(url), 600000); }
  else { document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); }
  return a;
}
function validTime(t) { return typeof t === 'number' && Number.isFinite(t) && t >= 0; }
function parseClock(v) {
  const parts = str(v).trim().replace(',', '.').split(':');
  if (parts.length > 3 || !parts.every(p => /^\d+(?:\.\d+)?$/.test(p))) return null;
  const seconds = parts.reduce((acc, p) => acc * 60 + Number(p), 0);
  return validTime(seconds) ? seconds : null;
}
function stampTime(v, dp = 3) {
  if (!validTime(v)) return '—';
  const units = Math.round(v * (10 ** dp)), base = 10 ** dp;
  return `${String(Math.floor(units / (60 * base))).padStart(2, '0')}:${String(Math.floor(units / base) % 60).padStart(2, '0')}.${String(units % base).padStart(dp, '0')}`;
}
function subtitleTime(v, sep) {
  const ms = Math.round(Math.max(0, v) * 1000), s = Math.floor(ms / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':') + sep + String(ms % 1000).padStart(3, '0');
}
function lineFrom(text, t = null, end = null) {
  return {text, words: text.split(/\s+/).filter(Boolean).map((text, i) => ({text, t: i === 0 ? t : null})), end};
}
function untimedLines(raw) {
  return raw.split(/\r?\n/).map(l => l.trim()).filter(l => l && !/^\[[^\]]+\]$/.test(l)).slice(0, 10000).map(l => lineFrom(l));
}
export function parseTimedLyrics(raw) {
  const strValue = str(raw).replace(/^\uFEFF/, '').replace(/\r/g, '');
  const subtitleRows = [];
  let re = /(?:^|\n)((?:\d+:)?\d{1,2}:\d{2}([.,]\d{1,3})?)\s+-->\s+((?:\d+:)?\d{1,2}:\d{2}([.,]\d{1,3})?)[^\n]*\n([\s\S]*?)(?=\n\s*\n|$)/g;
  for (const m of strValue.matchAll(re)) {
    const t = parseClock(m[1]), end = parseClock(m[3]), lyric = m[5].replace(/\n/g, ' ').trim();
    if (validTime(t) && lyric) subtitleRows.push(lineFrom(lyric, t, validTime(end) ? end : null));
  }
  if (subtitleRows.length) return subtitleRows.sort((a,b) => a.words[0].t - b.words[0].t);
  const lines = [], off = Number(strValue.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0) / 1000;
  const clip = t => Math.max(0, t + off);
  for (const ln of strValue.split('\n')) {
    const times = [...ln.matchAll(/\[(\d+:\d+(?:[.,]\d+)?)\]/g)];
    if (!times.length) continue;
    const lyric = ln.trimStart().replace(/^(?:\[\d+:\d+(?:[.,]\d+)?\]\s*)+/, '');
    for (const tm of times) {
      const t = parseClock(tm[1]); if (!validTime(t)) continue;
      const words = [], timed = [...lyric.matchAll(/<(\d+:\d+(?:[.,]\d+)?)>([^<]*)/g)];
      if (timed.length) {
        let end = null;
        for (const m of timed) {
          const wt = parseClock(m[1]), parts = m[2].trim().split(/\s+/).filter(Boolean);
          if (!validTime(wt)) continue;
          if (!parts.length) end = clip(wt);
          parts.forEach((text,i) => words.push({text, t:i ? null : clip(wt)}));
        }
        if (words.length) { if (!validTime(words[0].t)) words[0].t = clip(t); lines.push({text: words.map(w=>w.text).join(' '), words, end}); }
      } else {
        const plain = lyric.trim(); if (plain) lines.push(lineFrom(plain, clip(t)));
      }
    }
  }
  return lines.sort((a,b) => a.words[0].t - b.words[0].t);
}
export function buildCues(lines, duration = Infinity) {
  if (!lines.length || !lines.every(l => validTime(l.words[0]?.t))) throw Error('Mark the first word of all lines before exporting.');
  let previous = -1;
  for (const line of lines) for (const w of line.words) if (validTime(w.t)) {
    if (w.t < previous || w.t > duration) throw Error('Review timestamps: they must be in order and within the song.');
    previous = w.t;
  }
  return lines.map((line, i) => {
    const start = line.words[0].t, next = lines[i+1]?.words[0].t,
      lastAnchor = Math.max(...line.words.map(w => validTime(w.t) ? w.t : start));
    const cap = validTime(next) ? next : (Number.isFinite(duration) ? duration : Math.max(start + 4, lastAnchor + .5));
    if (cap <= start) throw Error('Each lyric line must have a distinct start time before the end of the song.');
    let end = validTime(line.end) ? line.end : (validTime(next) ? next : Math.max(start + 4, lastAnchor + .5));
    end = Math.min(cap, Math.max(start + .001, lastAnchor + .001, end));
    if (validTime(line.end) && line.end < lastAnchor) throw Error('A line ends before its last timed word. Adjust the end marker.');
    const words = line.words.map(w=>({...w}));
    let j = 0;
    while (j < words.length) {
      let k = j + 1; while (k < words.length && !validTime(words[k].t)) k++;
      if (k > j+1) { const a=words[j].t, b=k < words.length ? words[k].t : end; for(let m=j+1;m<k;m++)words[m].t = a+(b-a)*(m-j)/(k-j); }
      j=k;
    }
    return {text: line.text, start, end, words};
  });
}
export function exportCues(cues, type) {
  if (type === 'lrc' || type === 'words') return cues.map(c => '[' + stampTime(c.start,2) + ']' +
    (type==='words' ? c.words.map(w=>'<'+stampTime(w.t,2)+'>'+w.text).join(' ')+'<'+stampTime(c.end,2)+'>' : c.text)).join('\n') + '\n';
  let vtt = type==='vtt', sep=vtt?'.':',';
  return (vtt?'WEBVTT\n\n':'') + cues.map((c,i)=> (vtt?'':(i+1)+'\n')+subtitleTime(c.start,sep)+' --> '+subtitleTime(c.end,sep)+'\n'+c.text).join('\n\n')+'\n';
}
function chooseFile(root, status, cb) {
  root.addEventListener('dragover', e=>{ if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  root.addEventListener('drop', e=>{ e.preventDefault(); const files=[...e.dataTransfer.files]; if(!files.length)return; Promise.resolve(cb(files)).catch(err=>status(err.message)); });
}

// ID3v2.3/2.4 lyric tags. Keep ordinary existing frames; reject transformed tags
// where safe preservation cannot be guaranteed. Never change original file bytes.
const encoder = new TextEncoder();
function be(n, width=4) { return Uint8Array.from({length:width},(_,i)=>Math.floor(n/2**(8*(width-i-1)))&255); }
function syncSafe(n) { return Uint8Array.from([21,14,7,0], s=>(n>>>s)&127); }
function fromSync(bytes) { return bytes.reduce((v,b)=>(v<<7)|(b&127),0); }
function fromBE(bytes) { return bytes.reduce((v,b)=>v*256+b,0); }
function mergeBytes(...arrays) { const a=new Uint8Array(arrays.reduce((n,x)=>n+x.length,0)); let i=0; for(const x of arrays){a.set(x,i);i+=x.length;}return a; }
function utf16(s) {const out=new Uint8Array(s.length*2+2);out[0]=255;out[1]=254;const dv=new DataView(out.buffer); for(let i=0;i<s.length;i++)dv.setUint16(2+i*2,s.charCodeAt(i),true);return out;}
export function embedMp3Lyrics(source, cues) {
  let version=3, start=0, frames=[];
  const ascii=(a,b)=>String.fromCharCode(...source.slice(a,b));
  if(ascii(0,3)==='ID3'){
    version=source[3]; const flags=source[5], size=fromSync(source.slice(6,10));
    if(![3,4].includes(version)||flags)throw Error('This MP3 uses a special ID3 header. Save the LRC instead or use an ordinary ID3v2.3/2.4 MP3.');
    start=10+size; if(start>source.length)throw Error('The MP3 tag appears truncated.');
    for(let p=10;p+10<=start;){
      let id=ascii(p,p+4);if(!/^[A-Z0-9]{4}$/.test(id))break;
      const len=version===4?fromSync(source.slice(p+4,p+8)):fromBE(source.slice(p+4,p+8));
      if(len<=0||p+10+len>start)throw Error('Could not preserve an invalid ID3 frame.');
      if(!['SYLT','USLT'].includes(id))frames.push(source.slice(p,p+10+len)); p+=10+len;
    }
  }
  if(source[start]!==255 || (source[start+1]&224)!==224)throw Error('The file does not begin with a valid MPEG audio frame.');
  const f=(id,body)=>mergeBytes(encoder.encode(id),version===4?syncSafe(body.length):be(body.length),new Uint8Array(2),body),
    encoding=version===3?1:3, term=new Uint8Array(version===3?2:1), enc=s=>version===3?utf16(s):encoder.encode(s),
    desc=mergeBytes(enc(''),term);
  const syn=mergeBytes(Uint8Array.of(encoding),encoder.encode('eng'),Uint8Array.of(2,1),desc,
    ...cues.flatMap(c=>[enc(c.text),term,be(Math.round(c.start*1000))]));
  const plain=mergeBytes(Uint8Array.of(encoding),encoder.encode('eng'),desc,enc(cues.map(c=>c.text).join('\n')));
  const payload=mergeBytes(...frames,f('USLT',plain),f('SYLT',syn));
  return mergeBytes(encoder.encode('ID3'),Uint8Array.of(version,0,0),syncSafe(payload.length),payload,source.slice(start));
}

function mountTimestamp(root) {
  root.innerHTML=`<style>.vt-toolbar{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin:1rem 0}.vt-toolbar button{width:auto}.vt-editor{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:1rem}.vt-lines{max-height:410px;overflow:auto;border:1px solid var(--line,#b9c0d0);border-radius:12px;padding:.6rem}.vt-line{display:flex;flex-wrap:wrap;gap:.3rem;padding:.55rem 0;align-items:center;border-bottom:1px solid var(--line,#b9c0d0)}.vt-word{font:inherit;border:1px solid var(--line,#b9c0d0);border-radius:8px;background:var(--panel2,#eee);color:var(--text,#222);padding:.45rem .65rem;cursor:pointer}.vt-word small{display:block;font-size:.67rem;opacity:.75}.vt-word[aria-current=true]{outline:2px solid var(--accent,#7251e5);outline-offset:1px}.vt-word[data-timed=true]{color:var(--ok,#15945d)}.vt-line.vt-playing{background:color-mix(in srgb,var(--accent,#7251e5) 12%,transparent)}.vt-control{max-width:15rem}.vt-editor input[type=number]{max-width:8rem}.vt-label{font-size:.86rem;opacity:.8}.vt-line-preview{font-size:1.3rem;font-weight:600;min-height:3rem;white-space:pre-wrap}</style>
  <div class="vt-editor"><section><h2>1. Load a song and lyrics</h2><p class="muted">Select your own audio and lyrics. All editing takes place locally.</p>
  <label>Audio file (MP3, WAV, M4A, OGG, FLAC)<input type="file" accept="audio/*,.flac,.m4a" data-audio></label>
  <audio controls preload="metadata"></audio><p class="muted" data-audio-name>No audio loaded.</p>
  <label>Lyrics<textarea data-lyrics rows="9" placeholder="Paste one sung line per row. Section tags are skipped."></textarea></label>
  <div class="vt-toolbar"><button class="btn ghost" data-remove>Remove bracketed tags</button><button class="btn ghost" data-example>Example text</button></div>
  <label>Open existing timed lyrics (.lrc / .srt / .vtt)<input data-import type="file" accept=".lrc,.srt,.vtt,.txt,text/plain"></label>
  <div class="vt-toolbar"><button data-start class="btn">Start lyric timing</button><button data-restore class="btn ghost">Restore last session</button><button data-clear class="btn ghost">Reset timing</button></div>
  </section><section><h2>2. Stamp and review</h2>
  <div class="row"><div><label>Timing mode<select data-mode><option value="words">Word timing</option><option value="lines">Line timing</option></select></label></div><div><label>Playback speed<select data-speed><option value=".5">0.5×</option><option value=".75">0.75×</option><option selected value="1">1×</option><option value="1.25">1.25×</option></select></label></div></div>
  <div class="vt-toolbar"><button class="btn" data-stamp>Stamp</button><button class="btn ghost" data-end>End line</button><button class="btn ghost" data-undo>Undo</button></div>
  <p data-current aria-live="polite">No lyrics ready.</p><div class="vt-lines" data-lines></div>
  <div class="row"><div><label>Selected word time (min:sec.ms)<input data-time type="text" placeholder="00:00.000"></label><button class="btn ghost" data-nudge="-0.1">−0.1 s</button> <button class="btn ghost" data-nudge="0.1">+0.1 s</button></div><div><label>Shift every mark (seconds)<input data-shift type="number" step=".1" value="0"></label><button class="btn ghost" data-global>Apply shift</button></div></div>
  <p class="small muted">When audio plays: Tab stamps, Enter ends the line; arrows select words, [ and ] nudge 0.1 s, Ctrl/Cmd+Z undoes. Pause for ordinary Tab navigation.</p>
  <div class="vt-line-preview" data-preview aria-live="off"></div>
  </section></div>
  <section><h2>3. Save synchronized lyrics</h2><label>Output format<select data-format><option value="lrc">LRC · line timing</option><option value="words">LRC · enhanced word timing</option><option value="srt">SRT subtitles</option><option value="vtt">WebVTT captions</option></select></label>
  <p class="muted" data-progress>Mark all line starts to enable export.</p><label>Output<textarea data-output readonly rows="6"></textarea></label>
  <div class="vt-toolbar"><button class="btn" data-save disabled>Save file</button><button class="btn ghost" data-copy disabled>Copy</button><button class="btn ghost" data-embed disabled>Embed lyrics in a new MP3</button></div>
  <div class="out" data-status role="status">Add your own song to get started. This is manual timing, not transcription.</div></section>`;
  const q=s=>$(root,s), audio=q('audio'), status=msg=>{q('[data-status]').textContent=msg;};
  let lines=[], cursor=[0,0], undo=[], file=null, url=null, countdown=0, format='lrc', lastStampedLine=-1;
  const snapshot = () => { undo.push(JSON.stringify({lines,cursor})); if(undo.length>150)undo.shift(); };
  const selected = () => lines[cursor[0]]?.words[cursor[1]];
  function move(delta) {
    const all=lines.flatMap((l,i)=>l.words.map((w,j)=>[i,j]));
    if(!all.length)return;let p=all.findIndex(([i,j])=>i===cursor[0]&&j===cursor[1]);
    cursor=all[clamp(p+delta,0,all.length-1)];render();
  }
  function refreshExports() {
    let timed=lines.filter(l=>validTime(l.words[0]?.t)).length;
    q('[data-progress]').textContent=`${timed} of ${lines.length} lines ready`;
    q('[data-save]').disabled=q('[data-copy]').disabled=q('[data-embed]').disabled=true; q('[data-output]').value='';
    try{
      const cues=buildCues(lines, Number.isFinite(audio.duration)?audio.duration:Infinity);
      q('[data-output]').value=exportCues(cues,format);
      q('[data-save]').disabled=q('[data-copy]').disabled=false;q('[data-embed]').disabled=!file||!(file.type==='audio/mpeg'||/\.mp3$/i.test(file.name));
    }catch(e){ if(lines.length&&timed===lines.length)q('[data-progress]').textContent=e.message; }
  }
  function updatePlayback() {
    const current=audio.currentTime||0; let active=-1;
    lines.forEach((l,i)=>{if(validTime(l.words[0]?.t)&&l.words[0].t<=current)active=i;});
    root.querySelectorAll('.vt-line').forEach((l,i)=>l.classList.toggle('vt-playing',i===active));
    const activeLine=lines[active];
    q('[data-preview]').textContent=activeLine&&(!validTime(activeLine.end)||activeLine.end>=current)?activeLine.text:'';
    q('[data-current]').textContent=`${stampTime(current)} / ${stampTime(audio.duration)} · ${selected()?.text?'Selected: '+selected().text:'Select a lyric'}`;
  }
  function render() {
    const list=q('[data-lines]'); list.replaceChildren();
    lines.forEach((l,i)=>{
      const row=document.createElement('div');row.className='vt-line';
      const label=document.createElement('small');label.className='vt-label';label.textContent=`${i+1} · ${stampTime(l.words[0]?.t,2)}`;row.append(label);
      l.words.forEach((w,j)=>{
        const b=document.createElement('button');b.type='button';b.className='vt-word';b.dataset.timed=validTime(w.t)?'true':'false';b.setAttribute('aria-current',i===cursor[0]&&j===cursor[1]?'true':'false');b.append(document.createTextNode(w.text));
        const s=document.createElement('small');s.textContent=stampTime(w.t,3);b.append(s);b.onclick=()=>{cursor=[i,j];lastStampedLine=-1;render();};row.append(b);
      });
      const re=document.createElement('button');re.className='btn ghost';re.textContent='Re-time';re.onclick=()=>{snapshot();l.words.forEach(w=>w.t=null);l.end=null;cursor=[i,0];render();};row.append(re);
      list.append(row);
    });
    q('[data-time]').value=validTime(selected()?.t)?stampTime(selected().t):'';
    updatePlayback();refreshExports();
    try{if(lines.length || q('[data-lyrics]').value.trim())localStorage.setItem(storageKey,JSON.stringify({lyrics:q('[data-lyrics]').value,lines,cursor}));}catch(_){}
  }
  function prepare(raw) {
    const timed=parseTimedLyrics(raw);
    if(timed.length){lines=timed;}
    else {
      // Reuse timings of unmodified lyric lines, including duplicate lines in order.
      const previous = new Map(); for(const l of lines){if(!previous.has(l.text))previous.set(l.text,[]);previous.get(l.text).push(l);}
      lines=untimedLines(raw).map(l=>previous.get(l.text)?.shift()||l);
    }
    let nextLine=lines.findIndex(l=>l.words.some(w=>!validTime(w.t)));if(nextLine<0)nextLine=0;
    const nextWord=lines[nextLine]?.words.findIndex(w=>!validTime(w.t))??0;cursor=[nextLine,Math.max(0,nextWord)];lastStampedLine=-1;render();
  }
  function setAudio(f) {
    if(!f)return; audio.pause();if(url)URL.revokeObjectURL(url);
    file=f;url=URL.createObjectURL(f);audio.src=url;q('[data-audio-name]').textContent=f.name;audio.load();status('Audio selected. Press Play or Start lyric timing.');refreshExports();
  }
  q('[data-audio]').onchange=e=>setAudio(e.target.files[0]);
  audio.addEventListener('loadedmetadata',()=>{render();status('Audio loaded.');});
  audio.addEventListener('timeupdate',updatePlayback);
  audio.addEventListener('error',()=>status('The selected audio codec could not be played. Try a locally converted WAV or MP3.'));
  q('[data-mode]').onchange=()=>{if(q('[data-mode]').value==='lines')cursor[1]=0;render();};
  q('[data-speed]').onchange=e=>audio.playbackRate=Number(e.target.value);
  q('[data-remove]').onclick=()=>{q('[data-lyrics]').value=q('[data-lyrics]').value.replace(/\[[^\]]*\]/g,'').replace(/\n\s*\n/g,'\n').trim();prepare(q('[data-lyrics]').value);};
  q('[data-example]').onclick=()=>{q('[data-lyrics]').value=defaultWords;prepare(defaultWords);};
  q('[data-import]').onchange=async e=>{const f=e.target.files[0];if(!f)return;const raw=await f.text(), parsed=parseTimedLyrics(raw);snapshot();q('[data-lyrics]').value=parsed.length?parsed.map(l=>l.text).join('\n'):raw;prepare(parsed.length?raw:q('[data-lyrics]').value);status(parsed.length?'Timing file imported.':'Plain lyrics imported; add timestamps manually.');};
  q('[data-restore]').onclick=()=>{try{const data=JSON.parse(localStorage.getItem(storageKey));if(!data?.lines?.length){status('No saved timing session.');return;}lines=data.lines;cursor=data.cursor||[0,0];q('[data-lyrics]').value=data.lyrics||lines.map(l=>l.text).join('\n');render();status('Restored lyrics and timing. Re-open the matching audio.');}catch(e){status('Unable to restore saved timing.');}};
  q('[data-clear]').onclick=()=>{snapshot();lines=untimedLines(q('[data-lyrics]').value);cursor=[0,0];lastStampedLine=-1;render();status('Removed timing marks, keeping your lyric text.');};
  q('[data-start]').onclick=async()=>{
    if(countdown){clearInterval(countdown);countdown=0;q('[data-start]').textContent='Start lyric timing';return;}
    prepare(q('[data-lyrics]').value);if(!lines.length){status('Paste some lyrics first.');return;}if(!file){status('Lyrics ready. Select your audio before playback. You can also manually enter times.');return;}
    audio.pause();let n=3;q('[data-start]').textContent='Cancel ('+n+')';status('Get ready: '+n);
    countdown=setInterval(async()=>{if(--n>0){q('[data-start]').textContent='Cancel ('+n+')';status('Get ready: '+n);return;}clearInterval(countdown);countdown=0;q('[data-start]').textContent='Continue lyric timing';try{await audio.play();status('Stamp along with the song.');}catch(e){status('Use the audio Play button to continue.');}},1000);
  };
  function stamp(){
    if(!file||!selected()){status('Choose your audio and prepare lyrics first.');return;}
    snapshot();let mode=q('[data-mode]').value, line=lines[cursor[0]], word=mode==='lines'?line.words[0]:selected();word.t=round(audio.currentTime);lastStampedLine=cursor[0];
    if(mode==='lines')cursor=[Math.min(lines.length-1,cursor[0]+1),0];else {const next=cursor[1]+1;cursor=next<line.words.length?[cursor[0],next]:cursor[0]+1<lines.length?[cursor[0]+1,0]:[cursor[0],line.words.length-1];}
    render();
  }
  function endLine(){if(!file||!lines[cursor[0]])return;snapshot();const i=lastStampedLine>=0?lastStampedLine:cursor[0];lines[i].end=round(audio.currentTime);cursor=[Math.min(lines.length-1,i+1),0];lastStampedLine=-1;render();}
  function undoOne(){const snap=undo.pop();if(!snap){status('No timing change to undo.');return;}({lines,cursor}=JSON.parse(snap));lastStampedLine=-1;render();}
  function nudge(d){if(!selected())return;snapshot();selected().t=round(Math.max(0,(selected().t??audio.currentTime??0)+d));render();}
  q('[data-stamp]').onclick=stamp;q('[data-end]').onclick=endLine;q('[data-undo]').onclick=undoOne;
  q('[data-time]').onchange=e=>{if(!selected())return;const t=parseClock(e.target.value);if(t===null&&e.target.value.trim()){status('Enter a valid time, e.g. 01:03.250.');return;}snapshot();selected().t=t;render();};
  root.querySelectorAll('[data-nudge]').forEach(b=>b.onclick=()=>nudge(Number(b.dataset.nudge)));
  q('[data-global]').onclick=()=>{const d=Number(q('[data-shift]').value);if(!Number.isFinite(d))return;snapshot();lines.forEach(l=>{l.words.forEach(w=>{if(validTime(w.t))w.t=round(Math.max(0,w.t+d));});if(validTime(l.end))l.end=round(Math.max(0,l.end+d));});q('[data-shift]').value='0';render();};
  q('[data-format]').onchange=e=>{format=e.target.value;refreshExports();};
  q('[data-save]').onclick=()=>{saveBlob(textBlob(q('[data-output]').value,format==='vtt'?'text/vtt':'text/plain'),safeName(file?.name)+(format==='words'?'-words.lrc':'.'+format));status('Lyrics downloaded.');};
  q('[data-copy]').onclick=async()=>{try{await navigator.clipboard.writeText(q('[data-output]').value);status('Copied.');}catch(e){q('[data-output]').select();status('Select and copy the output manually.');}};
  q('[data-embed]').onclick=async()=>{try{const cues=buildCues(lines,audio.duration||Infinity), source=new Uint8Array(await file.arrayBuffer()), result=embedMp3Lyrics(source,cues);saveBlob(new Blob([result],{type:'audio/mpeg'}),safeName(file.name)+'-lyrics.mp3');status('Saved a new MP3 with plain and synchronized lyric tags.');}catch(e){status(e.message);}};
  document.addEventListener('keydown', e=>{if(!root.isConnected)return;if(/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undoOne();}else if(!audio.paused&&e.key==='Tab'){e.preventDefault();stamp();}else if(!audio.paused&&e.key==='Enter'&&document.activeElement?.tagName!=='BUTTON'){e.preventDefault();endLine();}else if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();move(e.key==='ArrowUp'?-1:1);}else if(e.key==='['||e.key===']'){e.preventDefault();nudge(e.key==='['?-.1:.1);}else if(e.key==='Escape'&&countdown){clearInterval(countdown);countdown=0;q('[data-start]').textContent='Start lyric timing';}});
  chooseFile(root,status,async files=>{for(const f of files){if(f.type.startsWith('audio/')||/\.(mp3|wav|flac|m4a|ogg)$/i.test(f.name))setAudio(f);else if(/\.(lrc|srt|vtt|txt)$/i.test(f.name)){const raw=await f.text();q('[data-lyrics]').value=parseTimedLyrics(raw).length?parseTimedLyrics(raw).map(l=>l.text).join('\n'):raw;prepare(raw);}}});
  // Do not overwrite a previous session at initial mount.
  updatePlayback();refreshExports();
}

// Video editor: generate visuals entirely from the selected cover, typed lyrics,
// and the user's audio. Use actual browser recording containers and codecs.
const opts = (values) => values.map(v=>{const a=Array.isArray(v)?v:[v,v];return '<option value="'+a[0]+'">'+a[1]+'</option>';}).join('');
const lyricStyles=[['fade','Soft fade'],['slide','Rising text'],['type','Typewriter'],['karaoke','Word highlight'],['bounce','Gentle bounce'],['scale','Grow in'],['glow','Neon glow'],['outline','Outlined type'],['shadow','Deep shadow'],['ribbon','Caption ribbon'],['stack','Line stack'],['tracking','Spread letters'],['blur','Focus reveal'],['still','Static caption']];
const coverMotions=[['zoom','Slow breathing zoom'],['float','Gentle float'],['vinyl','Spinning record'],['pulse','Beat pulse'],['drift','Background drift'],['still','Still frame']];
const fontChoices=[['system-ui','Modern sans-serif'],['Georgia','Serif'],['monospace','Monospace'],['Arial','Arial']];
function imageFit(ctx, image, x,y,w,h, fit='cover') {
  const scale=(fit==='contain'?Math.min:Math.max)(w/image.width,h/image.height);
  const dw=image.width*scale, dh=image.height*scale;
  ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.drawImage(image,x+(w-dw)/2,y+(h-dh)/2,dw,dh);ctx.restore();
}
function roundedPath(g,x,y,w,h,r){r=clamp(r,0,Math.min(w,h)/2);g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();}
function wrapText(g, text, maxWidth) {
  const words=text.split(/\s+/).filter(Boolean), lines=[];let line='';
  for(const word of words){
    if(g.measureText(word).width>maxWidth) {
      if(line){lines.push(line);line='';}
      let token='';for(const char of word){if(g.measureText(token+char).width>maxWidth&&token){lines.push(token);token='';}token+=char;}line=token;
    }else if(line&&g.measureText(line+' '+word).width>maxWidth){lines.push(line);line=word;}else line+=(line?' ':'')+word;
  }
  if(line)lines.push(line);return lines;
}
export function supportedContainers() {
  if(typeof MediaRecorder==='undefined')return [];
  const choices=[['video/mp4;codecs=avc1.42001f,mp4a.40.2','MP4 (H.264 + AAC)','mp4'],
    ['video/mp4','MP4','mp4'],['video/webm;codecs=vp9,opus','WebM (VP9 + Opus)','webm'],
    ['video/webm;codecs=vp8,opus','WebM (VP8 + Opus)','webm'],['video/webm','WebM','webm']];
  // Offer a single actually advertised solution for each container.
  const found=[];for(const c of choices){if(found.some(x=>x[2]===c[2]))continue;try{if(MediaRecorder.isTypeSupported(c[0]))found.push(c);}catch(_){}}
  return found;
}
function mountVideoEditor(root,mv) {
  const title=mv?'Lyric video composition':'Cover animation loop';
  root.innerHTML=`<style>.vt-video-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1.25rem}.vt-video-grid canvas{display:block;width:100%;max-height:560px;object-fit:contain;border:1px solid var(--line,#aaa)}.vt-video-grid .row{gap:.5rem}.vt-video-grid label{margin:.75rem 0 .25rem}.vt-video-grid input[type=range]{padding:4px 0}.vt-video-grid input[type=color]{height:44px;padding:4px}.vt-video-grid h2{margin-top:.7rem}.vt-export-bar{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:1rem 0}.vt-video-grid .vt-editor-fields{min-width:0}.vt-preview{min-width:0}.vt-video-grid progress{width:100%;height:18px}.vt-color-pair{display:grid;grid-template-columns:1fr 1fr;gap:1rem}.vt-output video{max-width:100%;max-height:360px;display:block;margin:1rem auto}@media(max-width:760px){.vt-video-grid{grid-template-columns:1fr}.vt-preview{grid-row:1}.vt-video-grid canvas{max-height:440px}}</style>
  <div class="vt-video-grid"><section class="vt-editor-fields"><h2>${title}</h2><p class="muted">Work with files from your device. No upload or account.</p>
  <label>${mv?'Optional artwork':'Cover image'} (JPG, PNG, WebP)<input type="file" accept="image/*" data-image></label>
  <label>${mv?'Song audio':'Optional audio for social clips'}<input type="file" accept="audio/*,.m4a,.flac" data-audio></label>
  <audio data-player controls preload="metadata"></audio>
  ${mv?`<label>Lyrics / LRC / SRT / VTT<textarea data-lyric rows="8" placeholder="Paste timed lyrics or plain lyrics to estimate timing."></textarea></label><label>Import lyric file<input type="file" accept=".lrc,.srt,.vtt,.txt,text/plain" data-lyric-file></label><p class="small muted" data-lyric-state>Use LRC for accurate synchronization. Untimed text uses even spacing; no automatic transcription.</p><label>Lyric treatment<select data-treatment>${opts(lyricStyles)}</select></label><div class="row"><div><label>Font<select data-font>${opts(fontChoices)}</select></label></div><div><label>Text color<input type="color" data-text-color value="#ffffff"></label></div></div><label>Text size <span data-value="size"></span><input type="range" data-size min="30" max="100" value="58"></label><label>Aspect ratio<select data-ratio>${opts([['16:9','16:9 · widescreen'],['9:16','9:16 · portrait'],['1:1','1:1 · square']])}</select></label>`:`<label>Motion preset<select data-treatment>${opts(coverMotions)}</select></label><label>Movement intensity <span data-value="intensity"></span><input type="range" data-intensity min="0" max="100" value="50"></label><label>Loop length (3–8 seconds) <span data-value="loop"></span><input type="range" data-loop min="3" max="8" step=".1" value="6"></label><label>Pulse tempo (BPM)<input type="number" data-bpm min="40" max="240" step="1" value="120"></label><label>Cover size <span data-value="size"></span><input type="range" data-size min="35" max="94" value="80"></label><label>Rounded corners <span data-value="corners"></span><input type="range" data-corners min="0" max="30" value="4"></label><label>Cover shadow <span data-value="shadow"></span><input type="range" data-shadow min="0" max="100" value="60"></label>`}
  <label>Background<select data-bg>${opts([['gradient','Gradient'],['solid','Solid color'],['blurred','Blurred artwork'],...mv?[['particles','Moving particles']]:[]])}</select></label>
  <div class="vt-color-pair"><label>Background color<input type="color" data-color1 value="#13213c"></label><label>Second color<input type="color" data-color2 value="#432a63"></label></div>
  <h2>Render settings</h2>
  ${mv?`<label>Render range<select data-range>${opts([['full','Full song'],['short','Short test / clip']])}</select></label><div class="row"><label>Start (seconds)<input type="number" min="0" step=".1" data-start value="0"></label><label>Test length (seconds)<input type="number" min="1" max="60" step="1" data-duration value="10"></label></div>`:`<label>Export mode<select data-range>${opts([['silent','Silent Canvas loop'],['song','Social clip with song']])}</select></label><div class="row"><label>Clip start (seconds)<input type="number" min="0" step=".1" data-start value="0"></label><label>Clip length<select data-duration>${opts(['15','30','60'])}</select></label></div>`}
  <label>Resolution<select data-resolution>${opts([['720','720p · faster'],['1080','1080p · sharper']])}</select></label>
  <label>Video file format<select data-container></select></label>
  <p class="small muted" data-support></p>
  ${mv?`<div class="vt-export-bar"><button class="btn ghost" data-save-project>Save editing project</button></div><label>Open editing project (reselect your audio/artwork)<input data-open-project type="file" accept=".json,.lyricmv,application/json"></label>`:''}
  </section><section class="vt-preview"><h2>Live preview</h2><canvas data-canvas width="720" height="1280" aria-label="Video preview"></canvas>
  <div class="vt-export-bar"><button class="btn ghost" data-play>Play preview</button><button class="btn ghost" data-first>Save first frame JPG</button></div>
  <label>Preview position <span data-value="position">0:00</span><input type="range" data-position min="0" max="8" step=".05" value="0"></label>
  <div class="vt-export-bar"><button class="btn" data-render>Export video</button><button class="btn ghost" data-cancel disabled>Cancel export</button></div>
  <progress data-progress value="0" max="1" hidden></progress><div class="out" data-status role="status">Choose ${mv?'an audio file':'an image'} and arrange the preview.</div>
  <div class="vt-output" data-result></div></section></div>`;
  const q=s=>$(root,s), value=(k,fallback='')=>q('[data-'+k+']')?.value??fallback, number=(k,fallback=0)=>Number(value(k,fallback)), status=s=>q('[data-status]').textContent=s;
  const canvas=q('[data-canvas]'), player=q('[data-player]'), g=canvas.getContext('2d');
  let image=null,audioFile=null,audioUrl=null,coverFile=null,contents=[],audioDur=0,anim=0,playing=false,rendering=false,cancelRecord=null,previewStart=0,position=0,previewBlobUrl=null;
  const initial=()=>{const r=mv?value('ratio'):'9:16',p=number('resolution',720);return r==='9:16'?[p,Math.round(p*16/9)]:r==='1:1'?[p,p]:[Math.round(p*16/9),p];};
  const duration=()=>{
    if(mv)return audioDur||8;if(value('range')==='song')return Math.max(0,Math.min(number('duration',15),audioDur-number('start')))||number('duration',15);return loopDuration();
  };
  function loopDuration(){let len=clamp(number('loop',6),3,8);if(value('treatment')==='pulse'){let beat=60/clamp(number('bpm',120),40,240);let n=clamp(Math.round(len/beat),Math.ceil(3/beat),Math.floor(8/beat));len=n*beat;}return len;}
  function refreshLyrics(){
    if(!mv)return;const raw=value('lyric');contents=parseTimedLyrics(raw);
    if(contents.length){try{contents=buildCues(contents,audioDur||Infinity);q('[data-lyric-state]').textContent='Imported '+contents.length+' timed lyric lines.';}catch(e){contents=[];q('[data-lyric-state]').textContent=e.message;}}
    else {const plain=untimedLines(raw);const d=audioDur||8;contents=plain.map((l,i)=>({text:l.text,start:i*d/plain.length,end:(i+1)*d/plain.length,words:l.words.map((w,j)=>({...w,t:(i+j/l.words.length)*d/plain.length}))}));q('[data-lyric-state]').textContent=plain.length?'Untimed lyrics: evenly spaced approximation. Import a timed lyric file for precise timing.':'Paste lyric text or import a timing file.';}
  }
  function draw(t){
    const w=canvas.width,h=canvas.height, bg=value('bg'), color1=value('color1'),color2=value('color2');
    let T=mv?t:(t%loopDuration()+loopDuration())%loopDuration(),phase=2*Math.PI*T/(mv?Math.max(8,audioDur||8):loopDuration()),motion=value('treatment'),intensity=number('intensity',50)/100;
    g.save();g.clearRect(0,0,w,h);
    if(bg==='solid'){g.fillStyle=color1;g.fillRect(0,0,w,h);}
    else {const grad=g.createLinearGradient(0,0,w,h);grad.addColorStop(0,color1);grad.addColorStop(1,color2);g.fillStyle=grad;g.fillRect(0,0,w,h);}
    if(bg==='blurred'&&image){g.save();g.filter='blur('+Math.round(w*.045)+'px)';imageFit(g,image,-w*.15+(motion==='drift'?Math.sin(phase)*w*.04*intensity:0),-h*.15,w*1.3,h*1.3);g.restore();g.fillStyle='rgba(0,0,0,.35)';g.fillRect(0,0,w,h);}
    if(bg==='particles'){for(let i=0;i<32;i++){const x=(Math.sin(i*17.2)*.45+.5)*w+Math.sin(phase+i)*w*.035,y=(Math.cos(i*9.3)*.45+.5)*h+Math.cos(phase+i)*h*.02;g.fillStyle='rgba(255,255,255,'+(.05+(i%5)*.024)+')';g.beginPath();g.arc(x,y,h*(.002+(i%4)*.002),0,Math.PI*2);g.fill();}}
    if(!mv){
      const size=Math.min(w,h)*number('size',80)/100;
      let scale=1, dy=0,angle=0;
      if(motion==='zoom')scale=1+.06*(1-Math.cos(phase))*intensity;
      if(motion==='float')dy=Math.sin(phase)*h*.03*intensity;
      if(motion==='pulse')scale=1+.04*(1-Math.cos(2*Math.PI*T*clamp(number('bpm',120),40,240)/60))*intensity;
      if(motion==='vinyl')angle=phase;
      g.save();g.translate(w/2,h/2+dy);g.scale(scale,scale);g.rotate(angle);
      g.shadowColor='rgba(0,0,0,'+number('shadow',60)/100+')';g.shadowBlur=size*.07;g.shadowOffsetY=size*.025;
      if(motion==='vinyl'){g.beginPath();g.arc(0,0,size/2,0,2*Math.PI);}else roundedPath(g,-size/2,-size/2,size,size,size*number('corners',4)/100);g.fillStyle='rgba(0,0,0,.3)';g.fill();g.shadowBlur=0;g.shadowOffsetY=0;g.clip();
      if(image)imageFit(g,image,-size/2,-size/2,size,size);else {g.fillStyle='rgba(255,255,255,.08)';g.fillRect(-size/2,-size/2,size,size);g.font=Math.round(size/18)+'px system-ui';g.fillStyle='#ddd';g.textAlign='center';g.fillText('Choose artwork',0,0);}
      if(motion==='vinyl'){g.fillStyle='#20232b';g.beginPath();g.arc(0,0,size*.035,0,Math.PI*2);g.fill();}g.restore();
    }else{
      if(image&&bg!=='blurred'){let art=Math.min(w,h)*.42;g.save();roundedPath(g,(w-art)/2,h*.08,art,art,art*.035);g.clip();imageFit(g,image,(w-art)/2,h*.08,art,art);g.restore();}
      if(image&&bg==='blurred'){g.fillStyle='rgba(0,0,0,.18)';g.fillRect(0,0,w,h);}
      const i=contents.findIndex((c,index)=>t>=c.start&&t<c.end), c=contents[i];
      const placeholder=!contents.length?'Your lyrics appear here':'';
      if(c||placeholder){
        let txt=c?.text||placeholder, elapsed=c?Math.max(0,t-c.start):1, life=c?c.end-c.start:5;
        const appear=clamp(elapsed/.45,0,1), disappear=clamp((life-elapsed)/.28,0,1), opacity=Math.min(appear,disappear);
        let y=image&&bg!=='blurred'?h*.70:h*.53, scale=1, fsize=Math.max(22,Math.round(Math.min(w,h)*number('size',58)/1000));
        g.save();g.translate(w/2,y);
        if(motion==='fade')g.globalAlpha=opacity;
        if(motion==='slide'){g.globalAlpha=opacity;g.translate(0,(1-appear)*h*.055);}
        if(motion==='type')txt=txt.slice(0,Math.max(1,Math.floor(txt.length*clamp(elapsed/Math.max(.5,life*.65),0,1))));
        if(motion==='bounce')g.translate(0,-Math.sin(elapsed*4)*h*.009*Math.max(0,1-elapsed/2));
        if(motion==='scale'){scale=.88+.12*appear;g.scale(scale,scale);g.globalAlpha=opacity;}
        if(motion==='blur'){g.filter='blur('+Math.round((1-appear)*fsize*.15)+'px)';g.globalAlpha=appear;}
        if(motion==='tracking')txt=txt.split('').join(' ');
        g.font='700 '+fsize+'px '+value('font','system-ui');g.textBaseline='middle';g.textAlign='center';
        const max=w*.87;let wrapped=wrapText(g,txt,max);
        while(wrapped.length*fsize*1.2>h*.37&&fsize>17){fsize=Math.round(fsize*.88);g.font='700 '+fsize+'px '+value('font','system-ui');wrapped=wrapText(g,txt,max);}
        if(motion==='ribbon'){g.fillStyle='rgba(0,0,0,.65)';roundedPath(g,-max/2-12,-wrapped.length*fsize*.61-14,max+24,wrapped.length*fsize*1.22+28,18);g.fill();}
        g.fillStyle=value('text-color','#fff');g.shadowColor='rgba(0,0,0,.7)';g.shadowBlur=motion==='glow'?fsize*.3:motion==='shadow'?fsize*.16:fsize*.06;
        if(motion==='glow')g.shadowColor=value('text-color','#fff');
        wrapped.forEach((l,j)=>{
          const yy=(j-(wrapped.length-1)/2)*fsize*1.22;
          if(motion==='outline'){g.lineWidth=fsize*.045;g.strokeStyle='#080b13';g.strokeText(l,0,yy,max);}
          if(motion==='karaoke'&&c){g.fillStyle='rgba(255,255,255,.53)';g.fillText(l,0,yy,max);const timedCount=c.words.filter(v=>v.t<=t).length;let prior=wrapped.slice(0,j).reduce((n,line)=>n+line.split(/\s+/).length,0);let count=clamp(timedCount-prior,0,l.split(/\s+/).length);const filled=l.split(/\s+/).slice(0,count).join(' ');g.save();g.beginPath();g.rect(-g.measureText(l).width/2,yy-fsize,g.measureText(filled).width,fsize*2);g.clip();g.fillStyle=value('text-color','#fff');g.fillText(l,0,yy,max);g.restore();}
          else g.fillText(l,0,yy,max);
        });
        if(motion==='stack'&&contents[i+1]){g.font='400 '+Math.round(fsize*.55)+'px '+value('font','system-ui');g.fillStyle='rgba(255,255,255,.48)';g.fillText(contents[i+1].text,0,wrapped.length*fsize*.65+fsize,max);}
        g.restore();
      }
    }
    g.restore();
  }
  function tick(){
    if(!playing||rendering)return;
    if(mv||value('range')==='song'){if(!player.paused)position=mv?player.currentTime:player.currentTime-Math.max(0,number('start'));else if(audioFile)stopPreview();}
    else position=((performance.now()-previewStart)/1000)%loopDuration();
    if(!mv&&value('range')==='song'&&position>=duration())stopPreview();
    q('[data-position]').value=String(clamp(position,0,duration()));q('[data-value="position"]').textContent=stampTime(position,2);draw(position);
    if(playing)anim=requestAnimationFrame(tick);
  }
  function stopPreview(){playing=false;cancelAnimationFrame(anim);player.pause();q('[data-play]').textContent='Play preview';}
  function update(){
    if(rendering)return;
    const [w,h]=initial();if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    refreshLyrics();
    for(const k of ['size','intensity','corners','shadow','loop']){const el=q('[data-value="'+k+'"]');if(el)el.textContent=k==='loop'?loopDuration().toFixed(2)+' s':number(k)+'%';}
    const dur=Math.max(.1,duration());q('[data-position]').max=String(dur);position=clamp(position,0,dur);q('[data-position]').value=String(position);q('[data-value="position"]').textContent=stampTime(position,2);draw(position);
    q('[data-render]').disabled=!containers.length;
  }
  async function setImage(f){if(!f)return;if(f.size>50*1024*1024)throw Error('Choose an image below 50 MB.');const bitmap=await createImageBitmap(f);if(image?.close)image.close();image=bitmap;coverFile=f;update();status('Artwork loaded: '+f.name);}
  function setAudio(f){if(!f)return;stopPreview();audioFile=f;if(audioUrl)URL.revokeObjectURL(audioUrl);audioUrl=URL.createObjectURL(f);player.src=audioUrl;player.load();status('Audio selected: '+f.name);}
  const containers=supportedContainers();q('[data-container]').innerHTML=containers.length?opts(containers.map(v=>[v[0],v[1]])):'<option value="">Unsupported browser</option>';
  q('[data-support]').textContent=containers.length?(containers.some(v=>v[2]==='mp4')?'MP4 is available according to this browser; real-time encoding support may vary.':'This browser can record WebM only. For an MP4 Canvas or social upload, use an MP4-capable browser or convert after export.'):'This browser cannot record canvas video. Preview and JPG export may still work.';
  q('[data-image]').onchange=e=>setImage(e.target.files[0]).catch(err=>status(err.message));q('[data-audio]').onchange=e=>setAudio(e.target.files[0]);
  player.onloadedmetadata=()=>{audioDur=Number.isFinite(player.duration)?player.duration:0;update();};
  player.onerror=()=>status('This audio codec could not be played. Try a locally converted MP3 or WAV.');
  player.onended=()=>stopPreview();player.ontimeupdate=()=>{if(!rendering&&!playing&&audioFile){position=mv?player.currentTime:player.currentTime-number('start');position=clamp(position,0,duration());q('[data-position]').value=String(position);draw(position);}};
  q('[data-play]').onclick=async()=>{
    if(playing){stopPreview();return;}if((mv||value('range')==='song')&&!audioFile){status('Choose a song before playing a synchronized preview.');return;}
    playing=true;q('[data-play]').textContent='Pause preview';previewStart=performance.now()-position*1000;
    if(mv||value('range')==='song'){try{player.currentTime=(mv?0:number('start'))+position;await player.play();}catch(e){stopPreview();status(e.message);return;}}
    anim=requestAnimationFrame(tick);
  };
  q('[data-position]').oninput=e=>{position=Number(e.target.value);if(playing&&!(mv||value('range')==='song'))previewStart=performance.now()-position*1000;if((mv||value('range')==='song')&&audioFile)player.currentTime=(mv?0:number('start'))+position;q('[data-value="position"]').textContent=stampTime(position,2);draw(position);};
  root.querySelectorAll('input:not([type=file]),select,textarea').forEach(e=>{if(!e.matches('[data-position]'))e.addEventListener('input',update);});
  if(mv)q('[data-lyric-file]').onchange=async e=>{if(e.target.files[0]){q('[data-lyric]').value=await e.target.files[0].text();refreshLyrics();update();}};
  q('[data-first]').onclick=()=>{if(rendering)return;const p=position;draw(0);canvas.toBlob(b=>{if(b)saveBlob(b,'video-first-frame.jpg');else status('Could not export preview image.');draw(p);},'image/jpeg',.94);};
  if(mv){
    const fields=['lyric','treatment','font','text-color','size','ratio','bg','color1','color2','range','start','duration','resolution'];
    q('[data-save-project]').onclick=()=>{const settings=Object.fromEntries(fields.map(k=>[k,value(k)]));saveBlob(textBlob(JSON.stringify({version:1,settings,audioName:audioFile?.name||null,coverName:coverFile?.name||null},null,2),'application/json'),'lyric-video.lyricmv');status('Saved editable text and settings. Audio and artwork remain separate local files.');};
    q('[data-open-project]').onchange=async e=>{try{const data=JSON.parse(await e.target.files[0].text());if(data.version!==1||typeof data.settings!=='object')throw Error('Unrecognized project format.');for(const k of fields)if(typeof data.settings[k]==='string'||typeof data.settings[k]==='number')q('[data-'+k+']').value=String(data.settings[k]);update();status('Project opened. Re-select the matching original audio and artwork.');}catch(err){status(err.message);}};
  }
  chooseFile(root,status,async files=>{for(const f of files){if(f.type.startsWith('image/')||/\.(jpg|jpeg|png|webp)$/i.test(f.name))await setImage(f);else if(f.type.startsWith('audio/')||/\.(mp3|wav|m4a|flac|ogg)$/i.test(f.name))setAudio(f);else if(mv&&/\.(lrc|srt|vtt|txt)$/i.test(f.name)){q('[data-lyric]').value=await f.text();update();}}});
  q('[data-render]').onclick=async()=>{
    if(rendering)return;stopPreview();const hasAudio=mv||value('range')==='song';
    if(hasAudio&&!audioFile){status('Select audio before exporting.');return;}if(!mv&&!image){status('Select your cover image before exporting.');return;}
    if(!canvas.captureStream||typeof MediaRecorder==='undefined'||!containers.length){status('Real-time video encoding is not supported in this browser.');return;}
    const defaultControls=[...root.querySelectorAll('input,select,textarea,button')],states=defaultControls.map(el=>el.disabled);
    const requested=value('container');let ac=null,src=null,stream=null,rec=null,frame=0,timer=0,canceled=false;
    rendering=true;defaultControls.forEach(el=>el.disabled=true);q('[data-cancel]').disabled=false;q('[data-progress]').hidden=false;q('[data-progress]').value=0;q('[data-result]').replaceChildren();
    if(previewBlobUrl){URL.revokeObjectURL(previewBlobUrl);previewBlobUrl=null;}
    cancelRecord=()=>{canceled=true;status('Canceling export…');if(rec?.state==='recording')rec.stop();try{src?.stop();}catch(_){}};
    try{
      status(hasAudio?'Preparing local audio…':'Preparing canvas export…');
      let buf=null,start=0,seconds=loopDuration();
      if(hasAudio){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Audio decoding not supported.');ac=new AC();await ac.resume();buf=await ac.decodeAudioData(await audioFile.arrayBuffer());if(canceled)throw Error('Export canceled.');
        start=mv&&value('range')==='full'?0:clamp(number('start'),0,Math.max(0,buf.duration-.05));
        seconds=mv&&value('range')==='full'?buf.duration:Math.min(number('duration',15),buf.duration-start);
        if(seconds<=0)throw Error('Clip range is empty.');}
      if(seconds>1800)throw Error('This real-time encoder is limited to 30 minutes. Export a shorter range.');
      if(canceled)throw Error('Export canceled.');
      const vs=canvas.captureStream(30);let tracks=[...vs.getVideoTracks()];
      if(hasAudio){const dest=ac.createMediaStreamDestination();src=ac.createBufferSource();src.buffer=buf;src.connect(dest);tracks.push(...dest.stream.getAudioTracks());}
      stream=new MediaStream(tracks);
      let candidates=containers.filter(c=>c[0]===requested);if(!candidates.length)candidates=containers.slice(0,1);
      // Do not silently switch containers. The user can select another in the editor.
      try{rec=new MediaRecorder(stream,{mimeType:candidates[0][0],videoBitsPerSecond:number('resolution')===1080?7000000:4200000,audioBitsPerSecond:160000});}catch(e){throw Error('Could not initialize the selected codec. Choose another available format.');}
      const chunks=[];let recordError;
      const result=new Promise((resolve,reject)=>{rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};rec.onerror=e=>{recordError=e.error||Error('Video encoder failed.');if(rec.state!=='inactive')rec.stop();else reject(recordError);};rec.onstop=()=>recordError?reject(recordError):resolve(chunks);});
      draw(mv?start:0);rec.start(1000);if(src)src.start(0,start,seconds);
      const t0=hasAudio?ac.currentTime:performance.now()/1000;
      const clock=()=>Math.max(0,(hasAudio?ac.currentTime:performance.now()/1000)-t0);
      status('Recording '+seconds.toFixed(1)+' seconds. Keep this tab active until the export finishes.');
      const capture=()=>{const t=clock();draw(mv?start+Math.min(seconds,t):Math.min(seconds,t));q('[data-progress]').value=clamp(t/seconds,0,1);if(t<seconds&&!canceled&&rec.state==='recording')frame=requestAnimationFrame(capture);};frame=requestAnimationFrame(capture);
      timer=setTimeout(()=>{if(rec.state==='recording')rec.stop();},seconds*1000+40);
      const parts=await result;
      if(canceled)throw Error('Export canceled.');
      const actual=rec.mimeType||parts[0]?.type||requested, extension=/\bmp4\b/i.test(actual)?'mp4':/\bwebm\b/i.test(actual)?'webm':null;
      if(!extension)throw Error('The encoder returned an unknown container. No mislabeled download was created.');
      const b=new Blob(parts,{type:actual.split(';')[0]});if(!b.size)throw Error('Encoder returned an empty file.');
      const resultEl=q('[data-result]'), download=document.createElement('div');resultEl.append(download);
      saveBlob(b,(mv?safeName(audioFile?.name)+'-lyric-video':safeName(coverFile?.name)+(hasAudio?'-social':'-canvas'))+'.'+extension,download);
      const vid=document.createElement('video');vid.controls=true;vid.preload='metadata';previewBlobUrl=URL.createObjectURL(b);vid.src=previewBlobUrl;resultEl.append(vid);
      status('Finished · '+extension.toUpperCase()+' · '+(b.size/1024/1024).toFixed(2)+' MB'+(!mv&&!hasAudio&&extension!=='mp4'?' · Convert to MP4 before submitting to a service that requires it.':''));
    }catch(e){status(e.message||'Video export failed.');}
    finally{clearTimeout(timer);cancelAnimationFrame(frame);try{src?.stop();}catch(_){}try{if(rec?.state==='recording')rec.stop();}catch(_){}stream?.getTracks().forEach(t=>t.stop());if(ac)try{await ac.close();}catch(_){}rendering=false;cancelRecord=null;defaultControls.forEach((el,i)=>el.disabled=states[i]);q('[data-cancel]').disabled=true;update();}
  };
  q('[data-cancel]').onclick=()=>cancelRecord?.();
  update();
}
export function mountVideoTools(root,type,helpers={}) {
  if(type==='timestamp'){mountTimestamp(root);return true;}
  if(type==='mv'||type==='canvasvideo'){mountVideoEditor(root,type==='mv');return true;}
  return false;
}
