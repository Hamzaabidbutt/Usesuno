import lamejs from 'lamejs';
const root = document.getElementById('tool');
const type = root.dataset.type;
const el = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d; };
const esc = s => s.replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function out(html=''){ const o=document.createElement('div'); o.className='out'; o.innerHTML=html; return o; }
function download(blob, name){ const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; a.textContent='Download '+name; a.className='btn'; return a; }
function copyBtn(getText){ const b=document.createElement('button'); b.className='btn ghost'; b.textContent='Copy result';
  b.onclick=async()=>{ await navigator.clipboard.writeText(getText()); b.textContent='Copied'; setTimeout(()=>b.textContent='Copy result',1500); }; return b; }
const SAMPLE_LYRICS = `[Verse 1]\nWe packed the car before the light\nCoffee cold and the road was bright\n[Chorus]\nTake me where the summer stays\nThrough the long and golden days`;
const SAMPLE_STYLE = 'indie pop, breathy female vocal, jangly guitar, warm analog mix, mid-tempo, no rap';

/* ---------- audio helpers ---------- */
let AC; const ctx = () => AC ||= new (window.AudioContext||window.webkitAudioContext)();
async function decode(file){ return await ctx().decodeAudioData(await file.arrayBuffer()); }
function bufferToWav(buf){
  const nCh=Math.min(2,buf.numberOfChannels), sr=buf.sampleRate, len=buf.length;
  const bytes=44+len*nCh*2, ab=new ArrayBuffer(bytes), v=new DataView(ab);
  const ws=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i))};
  ws(0,'RIFF'); v.setUint32(4,bytes-8,true); ws(8,'WAVEfmt '); v.setUint32(16,16,true);
  v.setUint16(20,1,true); v.setUint16(22,nCh,true); v.setUint32(24,sr,true);
  v.setUint32(28,sr*nCh*2,true); v.setUint16(32,nCh*2,true); v.setUint16(34,16,true);
  ws(36,'data'); v.setUint32(40,len*nCh*2,true);
  const chans=[...Array(nCh)].map((_,c)=>buf.getChannelData(c)); let o=44;
  for(let i=0;i<len;i++) for(let c=0;c<nCh;c++){ const s=Math.max(-1,Math.min(1,chans[c][i])); v.setInt16(o,s*32767,true); o+=2; }
  return new Blob([ab],{type:'audio/wav'});
}
function bufferToMp3(buf, kbps=192){
  const nCh=Math.min(2,buf.numberOfChannels), sr=buf.sampleRate;
  const enc=new lamejs.Mp3Encoder(nCh,sr,kbps), parts=[];
  const to16=f=>{const a=new Int16Array(f.length);for(let i=0;i<f.length;i++)a[i]=Math.max(-32768,Math.min(32767,f[i]*32767));return a};
  const L=to16(buf.getChannelData(0)), R=nCh>1?to16(buf.getChannelData(1)):L;
  for(let i=0;i<L.length;i+=1152){ const d=enc.encodeBuffer(L.subarray(i,i+1152),R.subarray(i,i+1152)); if(d.length)parts.push(new Uint8Array(d)); }
  const end=enc.flush(); if(end.length)parts.push(new Uint8Array(end));
  return new Blob(parts,{type:'audio/mpeg'});
}
function sliceBuffer(buf,start,end,fade=0){
  const sr=buf.sampleRate, s=Math.floor(start*sr), e=Math.min(buf.length,Math.floor(end*sr));
  const outB=ctx().createBuffer(buf.numberOfChannels,Math.max(1,e-s),sr);
  for(let c=0;c<buf.numberOfChannels;c++){ const d=buf.getChannelData(c).subarray(s,e), o=outB.getChannelData(c); o.set(d);
    if(fade>0){ const f=Math.min(o.length,Math.floor(fade*sr)); for(let i=0;i<f;i++){ o[i]*=i/f; o[o.length-1-i]*=i/f; } } }
  return outB;
}
function peak(buf){ let p=0; for(let c=0;c<buf.numberOfChannels;c++){const d=buf.getChannelData(c); for(let i=0;i<d.length;i+=7) p=Math.max(p,Math.abs(d[i]));} return p; }
function gainBuffer(buf,g){ const o=ctx().createBuffer(buf.numberOfChannels,buf.length,buf.sampleRate);
  for(let c=0;c<buf.numberOfChannels;c++){const d=buf.getChannelData(c),od=o.getChannelData(c); for(let i=0;i<d.length;i++)od[i]=Math.max(-1,Math.min(1,d[i]*g));} return o; }
function audioTool({accept='audio/*',multiple=false,extra='',run}){
  root.append(el(`<label>Audio file${multiple?'s':''}<input type="file" id="f" accept="${accept}" ${multiple?'multiple':''}></label>${extra}
  <p class="row"><button class="btn" id="go">Process</button></p>`));
  const o=out('Choose a file to begin.'); root.append(o);
  root.querySelector('#go').onclick=async()=>{
    const files=[...root.querySelector('#f').files];
    if(!files.length){o.textContent='Please choose a file first.';return;}
    o.textContent='Working…';
    try{ await run(files,o,root); }catch(e){ o.textContent='Could not process that file: '+e.message; }
  };
}
const baseName=f=>f.name.replace(/\.[^.]+$/,'');

/* ---------- text helpers ---------- */
function textTool({label='Input',sample='',extra='',run,rows=10}){
  root.append(el(`<label>${label}<textarea id="in" rows="${rows}">${esc(sample)}</textarea></label>${extra}
  <p class="row"><button class="btn" id="go">Run</button></p>`));
  const o=out('Result will appear here.'); root.append(o);
  const btn=copyBtn(()=>o.dataset.raw||o.textContent); root.append(el('<p></p>')); root.lastChild.append(btn);
  root.querySelector('#go').onclick=()=>{ try{ const r=run(root.querySelector('#in').value,root); o.dataset.raw=r; o.textContent=r; }catch(e){ o.textContent=e.message; } };
}
const parseLrc=t=>[...t.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)/g)].map(m=>({t:+m[1]*60+ +m[2],text:m[3]}));
const fmtLrc=t=>`[${String(Math.floor(t/60)).padStart(2,'0')}:${(t%60).toFixed(2).padStart(5,'0')}]`;
const fmtSrt=t=>{const h=String(Math.floor(t/3600)).padStart(2,'0'),m=String(Math.floor(t%3600/60)).padStart(2,'0'),s=(t%60).toFixed(3).padStart(6,'0');return `${h}:${m}:${s.replace('.',',')}`};
const parseSrt=t=>[...t.matchAll(/(\d+):(\d+):(\d+),(\d+)\s*-->[^\n]*\n([^\n]+)/g)].map(m=>({t:+m[1]*3600+ +m[2]*60+ +m[3]+ +m[4]/1000,text:m[5].trim()}));
const cleanTags=t=>t.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);

/* ---------- tools ---------- */
const GENRES=['indie pop','trap','lo-fi hip hop','synthwave','folk rock','neo soul','deep house','post-rock','afrobeats','chamber pop','drum and bass','americana'];
const VOCALS=['breathy female vocal','warm male baritone','soulful alto','intimate whispered vocal','powerful belting vocal','soft falsetto','gritty rock vocal','choir backing vocals'];
const INSTRUMENTS=['felt piano','jangly guitar','808 bass','analog synth pads','string quartet','brushed drums','upright bass','Rhodes piano','fingerpicked guitar','supersaw chords'];
const MOODS=['nostalgic','euphoric','melancholic','sunny','late-night','cinematic','playful','haunting'];
const PRODUCTION=['warm analog mix','polished modern mix','lo-fi tape warmth','wide stereo chorus','sparse verses, huge chorus','dry intimate production'];

switch(type){
case 'builder':{
  const sel=(id,label,opts)=>`<div><label>${label}<select id="${id}">${opts.map(o=>`<option>${o}</option>`).join('')}</select></label></div>`;
  root.append(el(`<div class="row">${sel('g','Genre',GENRES)}${sel('v','Vocal',VOCALS)}</div>
  <div class="row">${sel('i','Lead instrument',INSTRUMENTS)}${sel('m','Mood',MOODS)}${sel('p','Production',PRODUCTION)}</div>
  <label>Exclude (optional)<input id="x" placeholder="e.g. rap, heavy metal"></label>
  <p><button class="btn" id="go">Build prompt</button></p>`));
  const o=out(); root.append(o); root.append(copyBtn(()=>o.dataset.raw||''));
  root.querySelector('#go').onclick=()=>{ const v=id=>root.querySelector('#'+id).value;
    let s=`${v('g')}, ${v('m')}, ${v('v')}, ${v('i')}, ${v('p')}, clear chorus lift`;
    if(v('x').trim()) s+=`, no ${v('x').trim()}`;
    o.dataset.raw=s; o.textContent=s; };
  break;}
case 'random':{
  root.append(el('<p><button class="btn" id="go">Generate a prompt</button></p>'));
  const o=out('Press generate.'); root.append(o); root.append(copyBtn(()=>o.dataset.raw||''));
  const pick=a=>a[Math.floor(Math.random()*a.length)];
  root.querySelector('#go').onclick=()=>{ const s=`${pick(GENRES)}, ${pick(MOODS)}, ${pick(VOCALS)}, ${pick(INSTRUMENTS)}, ${pick(PRODUCTION)}`;
    o.dataset.raw=s; o.textContent=s; };
  break;}
case 'parser': textTool({label:'Style prompt',sample:SAMPLE_STYLE,rows:4,run:t=>{
  const parts=cleanTags(t);
  const find=(list)=>parts.filter(p=>list.some(k=>p.includes(k.split(' ').pop())));
  return `Genre: ${parts[0]||'—'}\nVocal: ${parts.filter(p=>/vocal|voice|singer|choir/.test(p)).join(', ')||'not specified'}\nInstruments: ${parts.filter(p=>/piano|guitar|bass|drums|synth|strings|rhodes/.test(p)).join(', ')||'not specified'}\nMood: ${parts.filter(p=>MOODS.some(m=>p.includes(m))).join(', ')||'not specified'}\nProduction: ${parts.filter(p=>/mix|reverb|analog|lo-fi|stereo|tape/.test(p)).join(', ')||'not specified'}\nAll tags (${parts.length}): ${parts.join(' · ')}`;
}}); break;
case 'exclude': textTool({label:'Styles to exclude (comma separated)',sample:'rap, heavy metal, autotune, rap',rows:3,run:t=>{
  const list=[...new Set(cleanTags(t))];
  return `Exclude styles: ${list.join(', ')}\n\nTip: keep this list short. Excluding everything leaves the model nothing to build with; exclude only what would genuinely ruin the song.`;
}}); break;
case 'normalize': textTool({label:'Messy style tags',sample:'Indie Pop, indie pop , BREATHY vocal,, warm mix, Warm Mix',rows:4,run:t=>{
  return [...new Set(cleanTags(t.replace(/\s+/g,' ')))].join(', ');
}}); break;
case 'cleaner': textTool({label:'Lyrics',sample:SAMPLE_LYRICS+'\n\n\n(softly)  ***  \nTake me where the summer stays',run:t=>
  t.replace(/\([^)]*\)/g,'').replace(/[*_#~]+/g,'').split('\n').map(l=>l.trim()).join('\n').replace(/\n{3,}/g,'\n\n').trim()
}); break;
case 'tagremover': textTool({label:'Lyrics with section tags',sample:SAMPLE_LYRICS,run:t=>
  t.replace(/^\s*\[[^\]]+\]\s*$/gm,'').replace(/\n{3,}/g,'\n\n').trim()
}); break;
case 'formatter': textTool({label:'Raw lyrics',sample:'verse 1\nwe packed the car before the light\ncoffee cold and the road was bright\nchorus\ntake me where the summer stays',run:t=>{
  return t.split('\n').map(l=>{ const s=l.trim();
    if(/^(verse|chorus|bridge|intro|outro|pre-chorus|hook)(\s*\d+)?$/i.test(s)) return `\n[${s.replace(/\b\w/g,c=>c.toUpperCase())}]`;
    return s? s[0].toUpperCase()+s.slice(1):''; }).join('\n').replace(/\n{3,}/g,'\n\n').trim();
}}); break;
case 'diff':{
  root.append(el(`<div class="row"><div><label>Draft A<textarea id="a" rows="9">${esc(SAMPLE_LYRICS)}</textarea></label></div>
  <div><label>Draft B<textarea id="b" rows="9">${esc(SAMPLE_LYRICS.replace('summer stays','summer waits'))}</textarea></label></div></div>
  <p><button class="btn" id="go">Compare</button></p>`));
  const o=out(); root.append(o);
  root.querySelector('#go').onclick=()=>{
    const A=root.querySelector('#a').value.split('\n'), B=root.querySelector('#b').value.split('\n');
    const setB=new Set(B), setA=new Set(A); let html='';
    A.forEach(l=>{ if(!setB.has(l)&&l.trim()) html+=`<div style="color:#ff8a8a">− ${esc(l)}</div>`; });
    B.forEach(l=>{ if(!setA.has(l)&&l.trim()) html+=`<div style="color:#3ddc97">+ ${esc(l)}</div>`; });
    o.innerHTML=html||'No differences — the drafts are identical line by line.';
  }; break;}
case 'timing': textTool({label:'Lyrics',sample:SAMPLE_LYRICS,
  extra:'<div class="row"><div><label>Tempo (BPM)<input id="bpm" type="number" value="100" min="40" max="220"></label></div><div><label>Delivery<select id="sp"><option value="2.2">Slow ballad</option><option value="2.8" selected>Normal singing</option><option value="3.6">Fast / rap</option></select></label></div></div>',
  run:(t,r)=>{ const words=t.replace(/\[[^\]]+\]/g,'').split(/\s+/).filter(Boolean).length;
    const lines=t.split('\n').filter(l=>l.trim()&&!/^\[/.test(l.trim())).length;
    const wps=+r.querySelector('#sp').value*(+r.querySelector('#bpm').value/100);
    const secs=words/wps+lines*0.4;
    return `Words: ${words}\nSung lines: ${lines}\nEstimated duration: about ${Math.floor(secs/60)}:${String(Math.round(secs%60)).padStart(2,'0')} (range ${Math.floor(secs*0.85/60)}:${String(Math.round(secs*0.85%60)).padStart(2,'0')}–${Math.floor(secs*1.15/60)}:${String(Math.round(secs*1.15%60)).padStart(2,'0')})\n\nEstimate only — held notes, intros and instrumental breaks add time.`;
  }}); break;
case 'rhyme': textTool({label:'Lyrics',sample:SAMPLE_LYRICS,run:t=>{
  const syll=w=>{w=w.toLowerCase().replace(/[^a-z]/g,''); if(!w)return 0;
    const m=w.replace(/e$/,'').match(/[aeiouy]+/g); return Math.max(1,m?m.length:1);};
  const lines=t.split('\n').map(l=>l.trim()).filter(l=>l&&!/^\[/.test(l));
  const ends=lines.map(l=>l.split(/\s+/).pop().toLowerCase().replace(/[^a-z]/g,''));
  const scheme={}; let next=65;
  const letters=ends.map(w=>{ const key=w.slice(-3);
    for(const k in scheme) if(k===key||k.slice(-2)===key.slice(-2)) return scheme[k];
    return scheme[key]=String.fromCharCode(next++); });
  return lines.map((l,i)=>`${letters[i]}  ${l.split(/\s+/).reduce((a,w)=>a+syll(w),0)} syllables  ${l}`).join('\n')
    +`\n\nRhyme scheme: ${letters.join('')}\nSyllable counts are estimates — sung delivery stretches and compresses words.`;
}}); break;
case 'lrcsrt': textTool({label:'LRC lyrics',sample:'[00:05.00]We packed the car before the light\n[00:09.50]Coffee cold and the road was bright\n[00:14.00]Take me where the summer stays',run:t=>{
  const rows=parseLrc(t); if(!rows.length) throw new Error('No LRC timestamps found. Lines should look like [00:05.00]lyric');
  return rows.map((r,i)=>`${i+1}\n${fmtSrt(r.t)} --> ${fmtSrt(rows[i+1]?rows[i+1].t:r.t+4)}\n${r.text}`).join('\n\n');
}}); break;
case 'srtlrc': textTool({label:'SRT subtitles',sample:'1\n00:00:05,000 --> 00:00:09,500\nWe packed the car before the light\n\n2\n00:00:09,500 --> 00:00:14,000\nCoffee cold and the road was bright',run:t=>{
  const rows=parseSrt(t); if(!rows.length) throw new Error('No SRT cues found.');
  return rows.map(r=>`${fmtLrc(r.t)}${r.text}`).join('\n');
}}); break;
case 'lrctxt': textTool({label:'LRC lyrics',sample:'[00:05.00]We packed the car before the light\n[00:09.50]Coffee cold and the road was bright',run:t=>{
  const rows=parseLrc(t); if(!rows.length) throw new Error('No LRC timestamps found.');
  return rows.map(r=>r.text).join('\n');
}}); break;
case 'description':{
  root.append(el(`<div class="row"><div><label>Song title<input id="t" value="Golden Days"></label></div>
  <div><label>Genre<input id="g" value="indie pop"></label></div><div><label>Mood<input id="m" value="nostalgic and sunny"></label></div></div>
  <label>What is the song about?<input id="s" value="a road trip that turns into a promise to stay"></label>
  <p><button class="btn" id="go">Generate description</button></p>`));
  const o=out(); root.append(o); root.append(copyBtn(()=>o.dataset.raw||''));
  root.querySelector('#go').onclick=()=>{ const v=id=>root.querySelector('#'+id).value.trim();
    const s=`"${v('t')}" is a ${v('m')} ${v('g')} song about ${v('s')}. Built around a chorus that opens up like sunlight through a windshield, it pairs an intimate vocal with a warm, modern production. For listeners who like their pop honest, melodic and made to be replayed.`;
    o.dataset.raw=s; o.textContent=s; };
  break;}
case 'distribution':{
  root.append(el(`<div class="row"><div><label>Song title<input id="t" placeholder="Golden Days"></label></div>
  <div><label>Artist name<input id="a" placeholder="Your artist name"></label></div></div>
  <label>Cover art file<input id="img" type="file" accept="image/*"></label>
  <label>Audio file<input id="aud" type="file" accept="audio/*"></label>
  <p><button class="btn" id="go">Check readiness</button></p>`));
  const o=out('Fill in what you have; empty items will be flagged.'); root.append(o);
  root.querySelector('#go').onclick=async()=>{
    const rows=[]; const t=root.querySelector('#t').value.trim(), a=root.querySelector('#a').value.trim();
    rows.push([!!t,'Title present',t||'missing']); rows.push([!!a,'Artist name present',a||'missing']);
    rows.push([!/feat\.|ft\.|\(.*remix/i.test(t),'Title has no featuring/remix clutter','distributors often reject these in titles']);
    const img=root.querySelector('#img').files[0];
    if(img){ const bmp=await createImageBitmap(img);
      rows.push([bmp.width===bmp.height&&bmp.width>=1400,'Cover art square and at least 1400px',`${bmp.width}×${bmp.height}`]); }
    else rows.push([false,'Cover art','not checked — no file chosen']);
    const aud=root.querySelector('#aud').files[0];
    if(aud){ const buf=await decode(aud); const p=peak(buf);
      rows.push([buf.sampleRate>=44100,'Sample rate at least 44.1 kHz',buf.sampleRate+' Hz']);
      rows.push([p<=0.99,'Peak below clipping',(20*Math.log10(p||1e-9)).toFixed(1)+' dBFS']);
      rows.push([buf.duration>30,'Duration over 30 seconds',buf.duration.toFixed(0)+'s']); }
    else rows.push([false,'Audio file','not checked — no file chosen']);
    o.innerHTML=rows.map(r=>`<div>${r[0]?'✅':'⚠️'} <b>${esc(r[1])}</b> — ${esc(r[2])}</div>`).join('')
      +'<p class="muted small">A readiness checklist, not a guarantee of distributor acceptance. Confirm your Suno plan rights before commercial release.</p>';
  }; break;}
case 'inspect': textTool({label:'Suno song or profile URL',sample:'https://suno.com/song/00000000-0000-0000-0000-000000000000',rows:2,run:t=>{
  let u; try{ u=new URL(t.trim()); }catch{ throw new Error('That does not look like a valid URL.'); }
  const id=(u.pathname.match(/[0-9a-f]{8}-[0-9a-f-]{27,}/i)||[])[0];
  const kind=/\/song\//.test(u.pathname)?'song':/@|\/profile/.test(u.pathname)?'profile':'page';
  return `Host: ${u.hostname}\nType: ${kind}\nID: ${id||'none found in URL'}\nClean share link: ${u.origin}${u.pathname}\n\nThis inspector reads the URL only — it does not download anyone's songs. Download your own tracks from your Suno library.`;
}}); break;
case 'timestamp':{
  root.append(el(`<label>Audio file<input id="f" type="file" accept="audio/*"></label>
  <label>Lyrics (one line per row)<textarea id="ly" rows="8">${esc(SAMPLE_LYRICS.replace(/\[[^\]]+\]\n?/g,''))}</textarea></label>
  <p class="row"><button class="btn" id="play">Play & start tapping</button><button class="btn ghost" id="tap" disabled>Tap for this line (Space)</button></p>
  <div class="out" id="cur">Load audio, press play, then tap at the start of each line.</div>
  <p class="row"><button class="btn ghost" id="exp">Export LRC / SRT / TXT</button></p>`));
  const o=out(''); root.append(o);
  let audio, lines=[], idx=0, stamps=[];
  root.querySelector('#play').onclick=async()=>{
    const f=root.querySelector('#f').files[0]; if(!f){o.textContent='Choose an audio file first.';return;}
    lines=root.querySelector('#ly').value.split('\n').map(s=>s.trim()).filter(Boolean);
    idx=0; stamps=[]; audio=new Audio(URL.createObjectURL(f)); await audio.play();
    root.querySelector('#tap').disabled=false;
    root.querySelector('#cur').textContent='Next line: '+lines[0];
  };
  const tap=()=>{ if(!audio||idx>=lines.length)return; stamps.push({t:audio.currentTime,text:lines[idx]}); idx++;
    root.querySelector('#cur').textContent=idx<lines.length?'Next line: '+lines[idx]:'All lines stamped. Export below.'; };
  root.querySelector('#tap').onclick=tap;
  document.addEventListener('keydown',e=>{ if(e.code==='Space'&&audio&&!audio.paused&&document.activeElement.tagName!=='TEXTAREA'){e.preventDefault();tap();} });
  root.querySelector('#exp').onclick=()=>{ if(!stamps.length){o.textContent='No stamps yet.';return;}
    o.innerHTML='';
    o.append(download(new Blob([stamps.map(s=>fmtLrc(s.t)+s.text).join('\n')],{type:'text/plain'}),'lyrics.lrc'),document.createTextNode(' '),
      download(new Blob([stamps.map((s,i)=>`${i+1}\n${fmtSrt(s.t)} --> ${fmtSrt(stamps[i+1]?stamps[i+1].t:s.t+4)}\n${s.text}`).join('\n\n')],{type:'text/plain'}),'lyrics.srt'),document.createTextNode(' '),
      download(new Blob([stamps.map(s=>s.text).join('\n')],{type:'text/plain'}),'lyrics.txt'));
  }; break;}
case 'tapbpm':{
  root.append(el('<p><button class="btn" id="tap" style="font-size:1.3rem;padding:26px 44px">Tap on the beat</button> <button class="btn ghost" id="reset">Reset</button></p>'));
  const o=out('Tap at least four times.'); root.append(o);
  let taps=[];
  root.querySelector('#tap').onclick=()=>{ const now=performance.now();
    if(taps.length&&now-taps[taps.length-1]>2500)taps=[]; taps.push(now);
    if(taps.length>1){ const iv=(taps[taps.length-1]-taps[0])/(taps.length-1);
      o.textContent=`${Math.round(60000/iv)} BPM  (${taps.length} taps)`; } };
  root.querySelector('#reset').onclick=()=>{taps=[];o.textContent='Tap at least four times.';};
  break;}
case 'convert': audioTool({extra:'<label>MP3 bitrate<select id="br"><option>128</option><option selected>192</option><option>256</option><option>320</option></select></label>',
  run:async(files,o,r)=>{ const buf=await decode(files[0]);
    o.innerHTML=`${esc(files[0].name)} → MP3 (${buf.duration.toFixed(1)}s)\n`; o.append(download(bufferToMp3(buf,+r.querySelector('#br').value),baseName(files[0])+'.mp3')); }});
  break;
case 'convertwav': audioTool({run:async(files,o)=>{ const buf=await decode(files[0]);
  o.innerHTML=`${esc(files[0].name)} → WAV (${buf.duration.toFixed(1)}s, ${buf.sampleRate} Hz)\n`;
  o.append(download(bufferToWav(buf),baseName(files[0])+'.wav')); }}); break;
case 'bitrate': audioTool({extra:'<label>New bitrate (kbps)<select id="br"><option>96</option><option>128</option><option selected>192</option><option>256</option><option>320</option></select></label>',
  run:async(files,o,r)=>{ const buf=await decode(files[0]); const br=+r.querySelector('#br').value;
    o.innerHTML=`Re-encoded at ${br} kbps. Note: raising bitrate cannot restore lost quality.\n`;
    o.append(download(bufferToMp3(buf,br),baseName(files[0])+'-'+br+'kbps.mp3')); }}); break;
case 'trim': audioTool({extra:'<div class="row"><div><label>Start (seconds)<input id="s" type="number" value="0" min="0" step="0.1"></label></div><div><label>End (seconds, 0 = full)<input id="e" type="number" value="0" min="0" step="0.1"></label></div></div>',
  run:async(files,o,r)=>{ const buf=await decode(files[0]);
    const s=+r.querySelector('#s').value, e=+r.querySelector('#e').value||buf.duration;
    if(e<=s) throw new Error('End must be after start.');
    const cut=sliceBuffer(buf,s,e);
    o.innerHTML=`Trimmed to ${cut.duration.toFixed(1)}s\n`; o.append(download(bufferToWav(cut),baseName(files[0])+'-trimmed.wav')); }}); break;
case 'ringtone': audioTool({extra:'<div class="row"><div><label>Start (seconds)<input id="s" type="number" value="0" min="0" step="0.1"></label></div><div><label>Length (seconds, max 40)<input id="l" type="number" value="30" min="5" max="40"></label></div></div>',
  run:async(files,o,r)=>{ const buf=await decode(files[0]); const s=+r.querySelector('#s').value;
    const cut=sliceBuffer(buf,s,s+Math.min(40,+r.querySelector('#l').value),0.8);
    o.innerHTML=`Ringtone ready (${cut.duration.toFixed(1)}s, faded in/out)\n`;
    o.append(download(bufferToMp3(cut,192),baseName(files[0])+'-ringtone.mp3')); }}); break;
case 'normalize-audio': audioTool({extra:'<label>Target peak (dBFS)<select id="db"><option value="-1" selected>-1 dB (streaming-safe)</option><option value="-0.3">-0.3 dB</option><option value="-3">-3 dB</option></select></label>',
  run:async(files,o,r)=>{ const buf=await decode(files[0]); const p=peak(buf)||1e-9;
    const target=Math.pow(10,+r.querySelector('#db').value/20);
    const outB=gainBuffer(buf,target/p);
    o.innerHTML=`Peak was ${(20*Math.log10(p)).toFixed(1)} dBFS → now ${r.querySelector('#db').value} dBFS\n`;
    o.append(download(bufferToWav(outB),baseName(files[0])+'-normalized.wav')); }}); break;
case 'join': audioTool({multiple:true,run:async(files,o)=>{
  if(files.length<2) throw new Error('Choose at least two files.');
  const bufs=[]; for(const f of files) bufs.push(await decode(f));
  const sr=bufs[0].sampleRate, ch=Math.max(...bufs.map(b=>b.numberOfChannels));
  const total=bufs.reduce((a,b)=>a+b.length,0), outB=ctx().createBuffer(ch,total,sr);
  let off=0; for(const b of bufs){ for(let c=0;c<ch;c++) outB.getChannelData(c).set(b.getChannelData(Math.min(c,b.numberOfChannels-1)),off); off+=b.length; }
  o.innerHTML=`Joined ${files.length} files → ${outB.duration.toFixed(1)}s\n`;
  o.append(download(bufferToWav(outB),'joined.wav')); }}); break;
case 'slowed': audioTool({extra:'<div class="row"><div><label>Speed<select id="sp"><option value="0.85">85% (gentle)</option><option value="0.8" selected>80% (classic slowed)</option><option value="0.7">70% (deep)</option></select></label></div><div><label>Reverb amount<select id="rv"><option value="0.2">Light</option><option value="0.35" selected>Medium</option><option value="0.55">Heavy</option></select></label></div></div>',
  run:async(files,o,r)=>{ const buf=await decode(files[0]); const rate=+r.querySelector('#sp').value, wet=+r.querySelector('#rv').value;
    const dur=buf.duration/rate+2, off=new OfflineAudioContext(2,Math.ceil(dur*buf.sampleRate),buf.sampleRate);
    const src=off.createBufferSource(); src.buffer=buf; src.playbackRate.value=rate;
    const dry=off.createGain(); dry.gain.value=1-wet*0.6;
    const conv=off.createConvolver(); const irLen=buf.sampleRate*2.5, ir=off.createBuffer(2,irLen,buf.sampleRate);
    for(let c=0;c<2;c++){const d=ir.getChannelData(c); for(let i=0;i<irLen;i++) d[i]=(Math.random()*2-1)*Math.pow(1-i/irLen,2.6);}
    conv.buffer=ir; const wetG=off.createGain(); wetG.gain.value=wet;
    src.connect(dry).connect(off.destination); src.connect(conv).connect(wetG).connect(off.destination); src.start();
    const rendered=await off.startRendering();
    o.innerHTML=`Slowed to ${rate*100}% with reverb → ${rendered.duration.toFixed(1)}s\n`;
    o.append(download(bufferToWav(rendered),baseName(files[0])+'-slowed-reverb.wav')); }}); break;
case 'bpmkey': audioTool({run:async(files,o)=>{
  const buf=await decode(files[0]); const d=buf.getChannelData(0), sr=buf.sampleRate;
  // onset envelope -> autocorrelation for tempo
  const hop=512, env=[]; let prev=0;
  for(let i=0;i+hop<d.length;i+=hop){ let e=0; for(let j=0;j<hop;j+=4)e+=Math.abs(d[i+j]); env.push(Math.max(0,e-prev)); prev=e; }
  const fps=sr/hop; let best={lag:0,score:-1};
  for(let bpm=60;bpm<=180;bpm++){ const lag=Math.round(fps*60/bpm); let s=0;
    for(let i=0;i+lag<env.length;i++) s+=env[i]*env[i+lag];
    if(s>best.score)best={lag,score:s,bpm}; }
  // chroma via Goertzel on a middle slice
  const start=Math.floor(d.length*0.3), N=Math.min(sr*8,d.length-start), chroma=new Array(12).fill(0);
  const names=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  for(let midi=48;midi<84;midi++){ const f=440*Math.pow(2,(midi-69)/12), w=2*Math.PI*f/sr, coeff=2*Math.cos(w);
    let s0=0,s1=0,s2=0; for(let i=0;i<N;i+=2){ s0=d[start+i]+coeff*s1-s2; s2=s1; s1=s0; }
    chroma[midi%12]+=Math.sqrt(Math.max(0,s1*s1+s2*s2-coeff*s1*s2)); }
  const major=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
  const minor=[6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
  let bk={score:-1,label:''};
  for(let root=0;root<12;root++) for(const [prof,label] of [[major,'major'],[minor,'minor']]){
    let s=0; for(let i=0;i<12;i++) s+=chroma[(root+i)%12]*prof[i];
    if(s>bk.score)bk={score:s,label:names[root]+' '+label}; }
  o.textContent=`Estimated tempo: ${best.bpm} BPM\nEstimated key: ${bk.label}\nDuration: ${buf.duration.toFixed(1)}s · ${buf.sampleRate} Hz · ${buf.numberOfChannels} channel(s)\n\nEstimates from local analysis — confirm by ear, especially for sparse or ambient tracks.`;
}}); break;
case 'lufs': audioTool({run:async(files,o)=>{
  const buf=await decode(files[0]); let sum=0,n=0;
  for(let c=0;c<buf.numberOfChannels;c++){const d=buf.getChannelData(c); for(let i=0;i<d.length;i++){sum+=d[i]*d[i];n++;}}
  const rms=Math.sqrt(sum/n), lufs=-0.691+10*Math.log10(sum/n||1e-12), p=peak(buf);
  o.textContent=`Approximate integrated loudness: ${lufs.toFixed(1)} LUFS\nTrue peak (sample peak): ${(20*Math.log10(p||1e-9)).toFixed(1)} dBFS\nRMS: ${(20*Math.log10(rms||1e-9)).toFixed(1)} dBFS\n\nStreaming services typically normalize around -14 LUFS. This is an unweighted approximation, not a certified BS.1770 measurement.`;
}}); break;
case 'spectrogram':{
  root.append(el('<label>Audio file<input id="f" type="file" accept="audio/*"></label><p><button class="btn" id="go">Draw spectrogram</button></p><canvas id="cv" width="960" height="420"></canvas>'));
  const o=out('Frequency (vertical) over time (horizontal). Brighter = louder.'); root.append(o);
  root.querySelector('#go').onclick=async()=>{ const f=root.querySelector('#f').files[0];
    if(!f){o.textContent='Choose a file first.';return;}
    const buf=await decode(f), d=buf.getChannelData(0), cv=root.querySelector('#cv'), g=cv.getContext('2d');
    g.fillStyle='#0d1120'; g.fillRect(0,0,cv.width,cv.height);
    const cols=cv.width, win=2048;
    for(let x=0;x<cols;x++){ const start=Math.floor(x/cols*(d.length-win));
      for(let y=0;y<cv.height;y+=3){ const freq=Math.pow(2,y/cv.height*9)*40; // 40Hz..~20k log
        const w=2*Math.PI*freq/buf.sampleRate, coeff=2*Math.cos(w); let s0=0,s1=0,s2=0;
        for(let i=0;i<win;i+=4){ s0=d[start+i]+coeff*s1-s2; s2=s1; s1=s0; }
        const mag=Math.min(1,Math.log10(1+Math.sqrt(Math.max(0,s1*s1+s2*s2-coeff*s1*s2)))/2.2);
        g.fillStyle=`hsl(${260-mag*220},90%,${mag*60}%)`; g.fillRect(x,cv.height-y-3,1,3); } }
    o.textContent=`${f.name} · ${buf.duration.toFixed(1)}s · ${buf.sampleRate} Hz`;
  }; break;}
case 'id3':{
  root.append(el(`<label>MP3 file<input id="f" type="file" accept="audio/mpeg,.mp3"></label>
  <div class="row"><div><label>Title<input id="t"></label></div><div><label>Artist<input id="a"></label></div><div><label>Album<input id="al"></label></div></div>
  <p class="row"><button class="btn ghost" id="read">Read tags</button><button class="btn" id="write">Write tags & download</button></p>`));
  const o=out('Choose an MP3, read its current tags, edit, then download the tagged copy.'); root.append(o);
  const parse=async f=>{ const b=new Uint8Array(await f.arrayBuffer()); const tags={};
    if(b[0]===0x49&&b[1]===0x44&&b[2]===0x33){ const size=((b[6]&127)<<21)|((b[7]&127)<<14)|((b[8]&127)<<7)|(b[9]&127);
      let p=10; const dec=new TextDecoder('utf-8');
      while(p<10+size-10){ const id=String.fromCharCode(...b.subarray(p,p+4));
        const sz=(b[p+4]<<24)|(b[p+5]<<16)|(b[p+6]<<8)|b[p+7]; if(sz<=0)break;
        if(['TIT2','TPE1','TALB'].includes(id)) tags[id]=dec.decode(b.subarray(p+11,p+10+sz)).replace(/\0/g,'');
        p+=10+sz; }
      return {tags,audio:b.subarray(10+size)}; }
    return {tags,audio:b}; };
  root.querySelector('#read').onclick=async()=>{ const f=root.querySelector('#f').files[0];
    if(!f){o.textContent='Choose an MP3 first.';return;}
    const {tags}=await parse(f);
    root.querySelector('#t').value=tags.TIT2||''; root.querySelector('#a').value=tags.TPE1||''; root.querySelector('#al').value=tags.TALB||'';
    o.textContent=Object.keys(tags).length?'Current tags loaded above.':'No ID3v2 tags found — fill the fields and write new ones.'; };
  root.querySelector('#write').onclick=async()=>{ const f=root.querySelector('#f').files[0];
    if(!f){o.textContent='Choose an MP3 first.';return;}
    const {audio}=await parse(f); const enc=new TextEncoder();
    const frame=(id,text)=>{ const data=enc.encode(text); const fr=new Uint8Array(11+data.length);
      fr.set(enc.encode(id),0); const sz=data.length+1;
      fr[4]=(sz>>24)&255; fr[5]=(sz>>16)&255; fr[6]=(sz>>8)&255; fr[7]=sz&255; fr[10]=3; fr.set(data,11); return fr; };
    const frames=[frame('TIT2',root.querySelector('#t').value),frame('TPE1',root.querySelector('#a').value),frame('TALB',root.querySelector('#al').value)];
    const size=frames.reduce((a,f)=>a+f.length,0);
    const head=new Uint8Array(10); head.set(enc.encode('ID3'),0); head[3]=3;
    head[6]=(size>>21)&127; head[7]=(size>>14)&127; head[8]=(size>>7)&127; head[9]=size&127;
    o.innerHTML='Tagged copy ready.\n';
    o.append(download(new Blob([head,...frames,audio],{type:'audio/mpeg'}),baseName(f)+'-tagged.mp3')); };
  break;}
case 'cover':{
  root.append(el(`<label>Cover image<input id="f" type="file" accept="image/*"></label>
  <label>Output size<select id="sz"><option>3000</option><option selected>1400</option><option>1000</option><option>500</option></select></label>
  <p><button class="btn" id="go">Resize (center-crop square)</button></p><canvas id="cv" width="360" height="360"></canvas>`));
  const o=out('Distributors usually want square art, 1400–3000px.'); root.append(o);
  root.querySelector('#go').onclick=async()=>{ const f=root.querySelector('#f').files[0];
    if(!f){o.textContent='Choose an image first.';return;}
    const bmp=await createImageBitmap(f), size=+root.querySelector('#sz').value;
    const side=Math.min(bmp.width,bmp.height);
    const cv=document.createElement('canvas'); cv.width=cv.height=size;
    cv.getContext('2d').drawImage(bmp,(bmp.width-side)/2,(bmp.height-side)/2,side,side,0,0,size,size);
    const prev=root.querySelector('#cv'); prev.getContext('2d').drawImage(cv,0,0,360,360);
    cv.toBlob(b=>{ o.innerHTML=`Resized to ${size}×${size}px\n`; o.append(download(b,'cover-'+size+'.jpg')); },'image/jpeg',0.92);
  }; break;}
case 'canvasvideo': case 'mv':{
  const isMv=type==='mv';
  root.append(el(`<label>Audio file<input id="f" type="file" accept="audio/*"></label>
  ${isMv?`<label>Lyrics (one line per row)<textarea id="ly" rows="7">${esc(SAMPLE_LYRICS.replace(/\[[^\]]+\]\n?/g,''))}</textarea></label>`
        :`<label>Artwork image (optional)<input id="img" type="file" accept="image/*"></label>
          <label>Title text<input id="t" value="Golden Days"></label>`}
  <p class="row"><button class="btn" id="go">Record video (plays in real time)</button></p>
  <canvas id="cv" width="1280" height="720"></canvas>`));
  const o=out('Recording captures the canvas while the audio plays. Keep this tab in front; short clips work best.'); root.append(o);
  root.querySelector('#go').onclick=async()=>{
    const f=root.querySelector('#f').files[0]; if(!f){o.textContent='Choose an audio file first.';return;}
    const buf=await decode(f), cv=root.querySelector('#cv'), g=cv.getContext('2d');
    let img=null;
    if(!isMv){ const im=root.querySelector('#img').files[0]; if(im) img=await createImageBitmap(im); }
    const lines=isMv?root.querySelector('#ly').value.split('\n').map(s=>s.trim()).filter(Boolean):[];
    const ac=ctx(), src=ac.createBufferSource(); src.buffer=buf;
    const dest=ac.createMediaStreamDestination(); src.connect(dest); src.connect(ac.destination);
    const stream=new MediaStream([...cv.captureStream(30).getVideoTracks(),...dest.stream.getAudioTracks()]);
    const rec=new MediaRecorder(stream,{mimeType:MediaRecorder.isTypeSupported('video/webm;codecs=vp9')?'video/webm;codecs=vp9':'video/webm'});
    const chunks=[]; rec.ondataavailable=e=>chunks.push(e.data);
    rec.onstop=()=>{ o.innerHTML='Video ready.\n'; o.append(download(new Blob(chunks,{type:'video/webm'}),isMv?'lyrics-video.webm':'canvas-video.webm')); };
    const t0=performance.now(); rec.start(); src.start();
    o.textContent='Recording… '+buf.duration.toFixed(0)+'s';
    const draw=()=>{ const t=(performance.now()-t0)/1000;
      const grad=g.createLinearGradient(0,0,1280,720); grad.addColorStop(0,'#131829'); grad.addColorStop(1,'#2a2150');
      g.fillStyle=grad; g.fillRect(0,0,1280,720);
      if(img){ const s=Math.min(560/img.width,560/img.height); g.drawImage(img,640-img.width*s/2,300-img.height*s/2,img.width*s,img.height*s); }
      g.fillStyle='#ffb347'; g.beginPath(); g.arc(640,300,90+Math.sin(t*2)*10,0,7); g.fill();
      g.fillStyle='#eef1f8'; g.textAlign='center'; g.font='bold 54px system-ui';
      const text=isMv?(lines[Math.min(lines.length-1,Math.floor(t/buf.duration*lines.length))]||''):root.querySelector('#t').value;
      g.fillText(text,640,isMv?620:600,1100);
      if(t<buf.duration) requestAnimationFrame(draw); else rec.stop(); };
    draw();
  }; break;}
default:
  root.append(el('<p>This tool is being prepared.</p>'));
}
