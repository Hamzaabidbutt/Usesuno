/** Independent, local-only text utilities. No API calls or audio generation. */
const SAMPLE = '[Verse 1]\nA paper boat beside the quay\nThe tide rolls out beyond the bay\n\n[Chorus]\nFold the map and head for home\nAcross the sand we used to roam';
const LRC_SAMPLE = '[ti:Example]\n[ar:Your artist]\n[00:01.00]First line\n[00:05.10]Second line\n[00:08.40]\n[00:10.00]Last line';
const SRT_SAMPLE='1\n00:00:01,000 --> 00:00:05,100\nFirst line\n\n2\n00:00:05,100 --> 00:00:08,400\nSecond line\n\n3\n00:00:10,000 --> 00:00:13,000\nLast line';
const PILLARS = [
 ['genre','Genre & style','indie folk, neo-soul, synthpop',['Indie folk','Neo-soul','Chamber pop','Synthpop','Alternative rock','Afrobeats','UK garage','Dream pop','Jazz fusion']],
 ['instruments','Instruments & texture','felt piano, bowed strings',['Felt piano','Bowed strings','Fingerpicked guitar','Brushed kit','Sub bass','Analog keys','Handclaps','Muted trumpet','Electric piano']],
 ['mood','Mood & energy','thoughtful, gently urgent',['Thoughtful','Joyful','Wistful','Restless','Tender','Melancholy','Tense','Hopeful','Driving']],
 ['vocal','Vocal delivery','soft alto, harmony layers',['Conversational alto','Warm baritone','Gentle falsetto','Belted chorus','Layered harmonies','Whispered duet','Spoken verses','Call and response']],
 ['production','Production & effects','room ambience, tape warmth',['Room ambience','Tape warmth','Upfront dry mix','Wide stereo','Sparse production','Punchy drums','Soft saturation','Close mic']],
 ['tempo','Tempo & groove','loose 6/8, slow pulse',['Mid-tempo pulse','Slow 6/8','Syncopated','Swung','Half-time','Steady four-on-floor','Light shuffle']],
 ['arc','Song arc','quiet opening, growing chorus',['Quiet opening','Gradual build','Understated refrain','Large chorus','Instrumental bridge','Abrupt ending','Gentle fade']],
 ['harmony','Melody & harmony','major-key lift, suspended color',['Minor-key tension','Warm major','Suspended chords','Jazz harmony','Ascending motif','Stepwise movement','Unresolved close']]
];
const EXCLUSIONS = [
 ['Genre',['Heavy metal','Trap','Country','Jazz','Dubstep','Hard techno','Rap']],
 ['Instruments',['Distorted guitar','Synth bass','Brass','Piano','String section','Heavy percussion']],
 ['Voice',['Spoken word','Screaming','Autotune','Choir','Ad-libs','Harmony vocals']],
 ['Mix & production',['Heavy reverb','Vinyl noise','Clipping','Crowd noise','Harsh highs','Long instrumental intro']]
];
const TAGS = ['Intro','Verse','Verse 1','Verse 2','Pre-Chorus','Chorus','Post-Chorus','Hook','Bridge','Instrumental','Breakdown','Solo','Refrain','Interlude','Outro','End'];
const ALIASES={
 'intro':['intro','introduction','前奏','イントロ','도입부','인스트로','entrada','introducción','introduction','вступление','イントロダクション','引子'],
 'verse':['verse','verses','主歌','歌詩','歌诗','诗节','诗','aメロ','ヴァース','벌스','절','estrofa','verso','couplet','strophe','strofe','куплет','verset'],
 'pre-chorus':['pre chorus','prechorus','pre-chorus','预副歌','前副歌','副歌前','bメロ','프리코러스','프리 코러스','pre-estribillo','pre coro','pré-refrain','предприпев'],
 'chorus':['chorus','coro','estribillo','refrão','refrain','refrain choral','副歌','合唱','サビ','コーラス','후렴','코러스','припев','kehre','refrain'],
 'post-chorus':['post chorus','post-chorus','postchorus','后副歌','後副歌','サビ後','포스트코러스'],
 'bridge':['bridge','桥段','橋段','过渡','間奏ブリッジ','ブリッジ','브릿지','브리지','puente','pont','ponte','мост','бридж','überleitung'],
 'instrumental':['instrumental','器乐','器樂','间奏','間奏','연주','instrumentale','инструментал'],
 'interlude':['interlude','间曲','間曲','間奏曲','interludio','intermède'],
 'breakdown':['breakdown','break down','分解段','ブレイク','브레이크다운'],
 'hook':['hook','钩子','フック','훅','gancho'],
 'solo':['solo','独奏','獨奏','ソロ','솔로'],
 'refrain':['refrain lyric'],
 'outro':['outro','ending','尾奏','結尾','结尾','アウトロ','아웃트로','salida','final','fin','заключение'],
 'end':['end','结束','終わり','끝']
};
const titleCase = s => s.replace(/(^|[- ])([a-z])/g,(_,p,ch)=>p+ch.toUpperCase());
const cleanParts = s => s.split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean);
const unique = arr => arr.filter((s,i,a)=>a.findIndex(x=>x.toLocaleLowerCase()===s.toLocaleLowerCase())===i);
const normalizeLines = s => String(s||'').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
const linesOf = s => normalizeLines(s).split('\n');
const wordList = s => s.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)||[];
const countChars = s=>[...s].length;
const clamp = (n,a,b)=>Math.min(b,Math.max(a,Number(n)||0));

/* Exported pure functions also allow test coverage without a browser. */
export function cleanStyle(text, options={}) {
 const {dedupe=true,trim=true,hype=true,lower=false,budget=1000}=options;
 const stop=/\b(?:epic masterpiece|masterpiece|best ever|world class|perfect song|award[- ]winning|viral hit|high quality|amazing|incredible|top quality|professional quality|mind blowing)\b/gi;
 let arr=String(text??'').split(/[,;\n]+/).filter(x=>x.trim());
 if(hype)arr=arr.map(x=>x.replace(stop,'').replace(/^[\s-]+|[\s-]+$/g,'')).filter(Boolean);
 if(trim)arr=arr.map(x=>x.trim().replace(/\s+/g,' '));
 if(lower)arr=arr.map(x=>x.toLowerCase());
 if(dedupe){const seen=new Set;arr=arr.filter(x=>{const k=x.trim().replace(/\s+/g,' ').toLowerCase();if(seen.has(k))return false;seen.add(k);return true});}
 const full=arr.join(', '); const kept=[]; let used=0, omitted=0;
 for(const part of arr){let n=countChars(part)+(kept.length?2:0); if(used+n<=budget){kept.push(part);used+=n}else omitted++;}
 return {text:kept.join(', '),originalCount:countChars(full),omitted,parts:kept.length};
}
function tagName(raw) {
 let s=raw.normalize('NFKC').trim().toLocaleLowerCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ');
 const match=s.match(/^(.*?)(?:\s*(\d+))?$/); if(!match)return null;
 let base=match[1].trim(), num=match[2]?' '+match[2]:'';
 for(const [k,arr] of Object.entries(ALIASES))if(arr.includes(base))return titleCase(k)+num;
 return null;
}
const TAG_LINE=/^\s*(?:\[([^\]]+)\]|［([^］]+)］|【([^】]+)】|〖([^〗]+)〗|\(([^)]+)\)|（([^）]+)）|〈([^〉]+)〉|<([^>]+)>)\s*$/;
function rawTag(l){const m=l.match(TAG_LINE);return m?m.slice(1).find(x=>x!==undefined):null}
export function normalizeTags(text,{bare=false,tidy=false}={}){
 let converted=0,unknown=[];
 let r=linesOf(text).map(line=>{
  const raw=rawTag(line)??(bare?line.trim():null); if(!raw)return line;
  const name=tagName(raw);
  if(name){const replacement='['+name+']';if(replacement!==line)converted++;return replacement}
  if(rawTag(line)!==null&&!/^\d+:\d/.test(raw)&&!/^\d+\s*$/.test(raw))unknown.push(raw);
  return line;
 }).join('\n');
 if(tidy)r=r.split('\n').map(x=>x.trimEnd()).join('\n').replace(/\n[ \t]+\n/g,'\n\n').replace(/([^\n])\n(\[[^\]]+\]\n)/g,'$1\n\n$2').replace(/\n{3,}/g,'\n\n').trim();
 return {text:r,converted,unknown:unique(unknown)};
}
export function removeTags(text,{brackets=true,parens=false,breaks=true}={}){
 let s=normalizeLines(text);
 if(brackets){
  s=s.replace(/^\s*(?:\[[^\]\n]+\]|【[^】\n]+】|［[^］\n]+］|〖[^〗\n]+〗)\s*$/gm,breaks?'\n':'');
  s=s.replace(/\[[^\]\n]+\]|【[^】\n]+】|［[^］\n]+］|〖[^〗\n]+〗/g,'');
 }
 if(parens)s=s.replace(/\([^()\n]*\)|（[^（）\n]*）/g,'');
 return s.split('\n').map(l=>l.replace(/[ \t]+$/g,'').replace(/^[ \t]+/,'')).join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
function fractionSeconds(s){return Number('0.'+String(s||'0'))}
function timestampToSeconds(m){return Number(m[1])*60+Number(m[2])+fractionSeconds(m[3])}
const TIME_TAG=/\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const ENHANCED=/<\d+:\d{1,2}(?:[.:]\d{1,3})?>/g;
const META=/^\s*\[([a-zA-Z][\w-]*):([^\]]*)\]\s*$/;
export function parseLrc(text,{applyOffset=true,shift=0}={}){
 let offset=0;const rows=[];
 for(const line of linesOf(text)){
  const meta=line.match(META);if(meta){if(meta[1].toLowerCase()==='offset'&&Number.isFinite(+meta[2]))offset=Number(meta[2])/1000;continue}
  const matches=[...line.matchAll(TIME_TAG)];if(matches.length===0)continue;
  const value=line.replace(TIME_TAG,'').replace(ENHANCED,'').trim();
  for(const m of matches)if(Number(m[2])<60)rows.push({start:timestampToSeconds(m),text:value});
 }
 return rows.map(r=>({...r,start:Math.max(0,r.start+Number(shift||0)+(applyOffset?offset:0))})).sort((a,b)=>a.start-b.start);
}
function clockParts(sec,scale){
 let ticks=Math.max(0,Math.round(sec*scale)), fraction=ticks%scale, whole=Math.floor(ticks/scale);
 return {h:Math.floor(whole/3600),m:Math.floor(whole%3600/60),min:Math.floor(whole/60),s:whole%60,fraction};
}
const pad=(n,k=2)=>String(n).padStart(k,'0');
export function formatSrt(seconds){const p=clockParts(seconds,1000);return pad(p.h)+':'+pad(p.m)+':'+pad(p.s)+','+pad(p.fraction,3)}
export function formatLrc(seconds){const p=clockParts(seconds,100);return '['+pad(p.min)+':'+pad(p.s)+'.'+pad(p.fraction)+']'}
export function lrcToSrt(text,{lastDuration=4,...opts}={}){
 const rows=parseLrc(text,opts), entries=[];
 for(let i=0;i<rows.length;i++){
  const r=rows[i];if(!r.text)continue;
  let end=rows[i+1]?.start??r.start+lastDuration;
  // Merge cues with coincident start times; don't create zero-length subtitles.
  let cue=r.text;
  while(rows[i+1]&&rows[i+1].start===r.start){i++;if(rows[i].text)cue+='\n'+rows[i].text;end=rows[i+1]?.start??r.start+lastDuration}
  entries.push({start:r.start,end:Math.max(r.start+0.001,end),text:cue});
 }
 return entries.map((r,i)=>[i+1,formatSrt(r.start)+' --> '+formatSrt(r.end),r.text].join('\n')).join('\n\n');
}
const CUE_TIME='(\\d{1,3}:)?(\\d{1,2}):(\\d{2})[,.](\\d{1,3})';
const CUE_RE=new RegExp('^\\s*'+CUE_TIME+'\\s*-->\\s*'+CUE_TIME);
function cueSeconds(m,i){return +(m[i]||'0').replace(':','')*3600+(+m[i+1])*60+(+m[i+2])+fractionSeconds(m[i+3])}
export function parseSrt(text){
 const rows=[], ls=linesOf(text); let active=null;
 for(let i=0;i<ls.length;i++){
  const l=ls[i]; const m=l.match(CUE_RE);
  if(m){if(active)rows.push(active);active={start:cueSeconds(m,1),end:cueSeconds(m,5),lines:[]};continue}
  if(active){if(/^\s*$/.test(l)||(ls[i+1]?.match(CUE_RE)&&/^\s*\d+\s*$/.test(l))){rows.push(active);active=null;continue}active.lines.push(l.replace(/^\s*<\/?[^>]+>\s*$/g,''));}
 }
 if(active)rows.push(active);
 return rows.sort((a,b)=>a.start-b.start);
}
export function srtToLrc(text,{shift=0,breakMarkers=true,join=true}={}){
 const rows=parseSrt(text), result=[];
 for(let i=0;i<rows.length;i++){
  const r=rows[i];const stamp=formatLrc(r.start+shift);
  if(join)result.push(stamp+r.lines.map(l=>l.trim()).filter(Boolean).join(' '));
  else for(const l of r.lines) if(l.trim()) result.push(stamp+l.trim());
  if(breakMarkers&&i+1<rows.length&&rows[i+1].start-r.end>=0.6&&r.end>r.start)result.push(formatLrc(r.end+shift));
 }
 return result.join('\n');
}
export function lrcToText(text,{stripMeta=true,collapse=true}={}){
 let r=linesOf(text).filter(l=>!stripMeta||!META.test(l)).map(l=>l.replace(TIME_TAG,'').replace(ENHANCED,'')).join('\n');
 return (collapse?r.replace(/\n[ \t]*\n(?:[ \t]*\n)+/g,'\n\n'):r).trim();
}
export function syllables(word){
 let w=word.toLocaleLowerCase().replace(/[^a-z]/g,'');
 if(!w)return /^[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]+$/u.test(word)?[...word].length:1;
 if(w.length<=3)return 1;
 const special={every:2,people:2,beautiful:3,poem:2,fire:1,hour:1,our:1,queue:1};
 if(w in special)return special[w];
 let n=(w.match(/[aeiouy]+/g)||[]).length;
 if(/e$/.test(w)&&!/[bcdfghjklmnpqrstvwxyz]le$/.test(w))n--;
 if(/(?:ed|es)$/.test(w)&&!/(?:ted|ded|ses|xes|ches|shes|zes)$/.test(w)&&/[aeiouy][bcdfghjklmnpqrstvwxyz]+(?:ed|es)$/.test(w))n--;
 return Math.max(1,n);
}
const lyricContent=(line,backing=true)=>{let s=line.replace(/\[[^\]]*\]/g,'');return backing?s:s.replace(/\([^()]*\)|（[^（）]*）/g,'')};
function lineInfo(line,backing=true){let words=wordList(lyricContent(line,backing));return {words:words.length,syllables:words.reduce((n,x)=>n+syllables(x),0),last:words.at(-1)||''}}
function sectionRows(text,backing=true){
 let rows=[],name='Lyrics',idx=0,section=0;
 for(const l of linesOf(text)){idx++;const tag=rawTag(l);if(tag!==null){name=tagName(tag)||tag;section++;continue}
 if(l.trim()){const info=lineInfo(l,backing);if(info.words)rows.push({section,name,line:idx,text:l,...info})}}
 return rows;
}
function rhymeKey(w){const s=w.toLowerCase().replace(/[^a-z]/g,'').replace(/(?:e)$/,'');return (s.match(/[aeiouy]+[^aeiouy]*$/)||[])[0]||s;}
function rhymeScheme(rows,near){
 const bySection=new Map;return rows.map(r=>{
 const dict=bySection.get(r.section)||[];bySection.set(r.section,dict);
 const k=rhymeKey(r.last);
 let found=dict.find(x=>x.word===r.last.toLowerCase()||x.key===k);
 let kind=found?(found.word===r.last.toLowerCase()?'Repeat':'Rhyme'):'';
 if(!found&&near){found=dict.find(x=>k.length>1&&x.key.length>1&&k.at(-1)===x.key.at(-1)&&k[0]===x.key[0]);if(found)kind='Near rhyme'}
 if(!found){found={word:r.last.toLowerCase(),key:k,letter:String.fromCharCode(65+dict.length%26)+(dict.length>=26?Math.floor(dict.length/26)+1:'')};dict.push(found);kind='New ending'}
 return {...r,letter:found.letter,kind};
 });
}
export function diffLines(left,right){
 const a=linesOf(left),b=linesOf(right),n=a.length,m=b.length;
 // A bounded LCS retains repeated lines and order rather than treating lyrics as sets.
 if(n*m>4e6)return Array.from({length:Math.max(n,m)},(_,i)=>({a:a[i]??'',b:b[i]??'',ai:i<n?i+1:null,bi:i<m?i+1:null,status:a[i]===b[i]?'Same':a[i]===undefined?'Added':b[i]===undefined?'Removed':'Changed'}));
 const dp=Array.from({length:n+1},()=>new Uint16Array(m+1));
 for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)dp[i][j]=a[i]===b[j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
 const rows=[];let i=0,j=0;
 while(i<n||j<m){if(i<n&&j<m&&a[i]===b[j])rows.push({a:a[i],b:b[j],ai:++i,bi:++j,status:'Same'});
 else if(j===m||i<n&&dp[i+1][j]>=dp[i][j+1])rows.push({a:a[i],b:'',ai:++i,bi:null,status:'Removed'});
 else rows.push({a:'',b:b[j],ai:null,bi:++j,status:'Added'});}
 const out=[];
 for(let k=0;k<rows.length;){if(rows[k].status==='Same'){out.push(rows[k++]);continue;}
 let end=k;while(end<rows.length&&rows[end].status!=='Same')end++;
 const removed=rows.slice(k,end).filter(r=>r.status==='Removed'),added=rows.slice(k,end).filter(r=>r.status==='Added');
 for(let t=0;t<Math.max(removed.length,added.length);t++){const l=removed[t],r=added[t];out.push(l&&r?{a:l.a,b:r.b,ai:l.ai,bi:r.bi,status:'Changed'}:l||r)}k=end;}
 return out;
}

/* DOM helpers; result text is always assigned as text/value, never injected HTML. */
function node(tag,attrs={},children=[]){
 let e=document.createElement(tag);
 for(let[k,v] of Object.entries(attrs)){if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(typeof v==='boolean')e[k]=v;else e.setAttribute(k,v);}
 for(const c of children)e.append(typeof c==='string'?document.createTextNode(c):c);
 return e;
}
const box=(...children)=>node('div',{class:'pl-box'},children);
const row=(...children)=>node('div',{class:'pl-row'},children);
const group=(...children)=>node('div',{class:'pl-actions'},children);
function button(label,fn,{ghost=true}={}){const b=node('button',{type:'button',class:'btn'+(ghost?' ghost':''),text:label});b.addEventListener('click',()=>fn(b));return b}
function field(label,control){return node('label',{class:'pl-field'},[node('span',{text:label}),control])}
function area(placeholder='',rows=9,value=''){let e=node('textarea',{rows,placeholder,spellcheck:false});e.value=value;return e}
function input(placeholder='',value=''){let e=node('input',{type:'text',placeholder});e.value=value;return e}
function check(label,checked=true,onChange=()=>{}){const e=node('input',{type:'checkbox',checked});e.addEventListener('change',onChange);return {input:e,label:node('label',{class:'pl-check'},[e,label])}}
function number(value,min,max,step,onChange=()=>{}){const e=node('input',{type:'number',value,min,max,step});e.addEventListener('input',onChange);return e}
function select(values,active,onChange=()=>{}){const e=node('select');for(const [v,label] of values)e.append(node('option',{value:v,text:label}));e.value=active;e.addEventListener('change',onChange);return e}
function status(text=''){return node('p',{class:'muted small pl-status',role:'status',text})}
function copy(text,btn,s){async function run(){try{if(navigator.clipboard&&isSecureContext)await navigator.clipboard.writeText(text);else{let t=area('',1,text);t.style.position='fixed';t.style.left='-9999px';document.body.append(t);t.select();const ok=document.execCommand('copy');t.remove();if(!ok)throw Error();}s.textContent='Copied to clipboard.';let label=btn.textContent;btn.textContent='Copied';setTimeout(()=>btn.textContent=label,1100)}catch{s.textContent='Copy did not work. Select the result and copy it manually.'}}run()}
function copyAction(value,s,label='Copy'){return button(label,b=>copy(value(),b,s))}
function save(text,name){const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})),a=node('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)}
function loadFile(area,accept,s){
 const file=node('input',{type:'file',accept});
 async function read(f){if(!f)return;if(f.size>4*1024*1024){s.textContent='Choose a text file under 4 MB.';return}try{area.value=await f.text();area.dispatchEvent(new Event('input',{bubbles:true}));s.textContent='Loaded '+f.name}catch{s.textContent='Unable to read file.'}}
 file.addEventListener('change',()=>read(file.files[0]));
 area.addEventListener('dragover',e=>e.preventDefault());area.addEventListener('drop',e=>{e.preventDefault();read(e.dataTransfer.files[0])});
 return field('Open local text file',file);
}
function chips(values,get,set){const container=node('div',{class:'pl-chips'});for(const v of values){const chip=button(v,()=>{const a=get();let idx=a.findIndex(x=>x.toLowerCase()===v.toLowerCase());if(idx>=0)a.splice(idx,1);else a.push(v);set(a);refresh()});chip.classList.add('pl-chip');chip.setAttribute('aria-pressed','false');container.append(chip);}
 function refresh(){for(const c of container.children)c.setAttribute('aria-pressed',String(get().some(v=>v.toLowerCase()===c.textContent.toLowerCase())))}
 refresh();return {container,refresh};
}
function mountBuilder(root){
 const s=status(), result=area('Your style direction appears here.',7);
 const fields={}, drafts={compact:null,detailed:null}, pillarNav=node('div',{class:'pl-chips'});let mode='compact',base='';
 result.setAttribute('aria-label','Style prompt output');
 const labels={}, props=[];
 function values(){return PILLARS.map(([id,label])=>[label,fields[id]?.value.trim()||'']).filter(x=>x[1]);}
 function compose(which){const chosen=values();const draft=which==='compact'?chosen.map(([k,v])=>k+': '+v).join('\n'):chosen.map(([k,v])=>'Aim for '+k.toLowerCase()+' built around '+v.replace(/[.!?]+$/,'')+'.').join(' ');return [base,draft].filter(Boolean).join(which==='compact'?'\n':' ')}
 function refresh(reset=true){if(reset){drafts.compact=null;drafts.detailed=null;}result.value=drafts[mode]??compose(mode);s.textContent=countChars(result.value)+' characters · '+values().length+' of 8 directions';for(const [k,l] of Object.entries(labels))l.textContent=fields[k]?.value.trim()||'Not specified'}
 function choose(which){drafts[mode]=result.value;mode=which;for(const b of modeButtons)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));refresh(false)}
 const modeButtons=['compact','detailed'].map(k=>{let b=button(titleCase(k),()=>choose(k));b.dataset.mode=k;b.setAttribute('aria-pressed',String(k===mode));return b});
 result.addEventListener('input',()=>{drafts[mode]=result.value;s.textContent=countChars(result.value)+' characters · edited output'});
 root.append(box(row(node('h2',{text:'Style prompt'}),group(...modeButtons,button('Clear',()=>{for(const f of Object.values(fields))f.value='';base='';baseField.value='';props.forEach(x=>x.refresh());refresh()}),copyAction(()=>result.value,s))),result,s,pillarNav));
 const baseField=area('Optional: paste a starting prompt to extend.',3);
 baseField.addEventListener('input',()=>{base=baseField.value.trim();refresh()});
 root.append(box(field('Starting prompt (optional)',baseField),group(button('Remove starting prompt',()=>{base='';baseField.value='';refresh()}))));
 const review=node('div',{class:'pl-review'});
 for(const [id,display,placeholder,list] of PILLARS){const item=input(placeholder);fields[id]=item;
  const l=node('div',{class:'muted small',text:'Not specified'});labels[id]=l;
  const chip=chips(list,()=>cleanParts(item.value),a=>{item.value=unique(a).join(', ');refresh()});props.push(chip);item.addEventListener('input',()=>{chip.refresh();refresh()});
  review.append(node('div',{},[node('strong',{text:display}),l]));
  const detail=node('details',{class:'pl-box',id:'pillar-'+id});detail.append(node('summary',{text:display}),item,chip.container);item.setAttribute('aria-label',display);root.append(detail);pillarNav.append(button(display,()=>{detail.open=true;detail.scrollIntoView({behavior:'smooth',block:'center'});item.focus({preventScroll:true})}));
 }
 root.insertBefore(box(node('h3',{text:'Review your directions'}),review),root.querySelector('#pillar-genre'));
 const incoming=new URLSearchParams(location.search).get('style');if(incoming){base=incoming.slice(0,1000).trim();baseField.value=base;}refresh();
}
function mountRandom(root){
 const state=PILLARS.slice(0,5).map(([id,label,,choices])=>({id,label,choices,value:'',lock:false})),result=area('',4),s=status();
 const cards=state.map(p=>{const val=input('',p.value);val.addEventListener('input',()=>{p.value=val.value;compose()});const locked=check('Lock this direction',false,()=>{p.lock=locked.input.checked});
  const reroll=button('Reroll',()=>{if(!p.lock){generate(p);val.value=p.value;compose()}});locked.input.addEventListener('change',()=>reroll.disabled=p.lock);
  p.field=val; return box(row(node('h3',{text:p.label}),locked.label),row(val,reroll));
 });
 function generate(p){const pool=p.choices.filter(x=>x!==p.value);p.value=pool[Math.floor(Math.random()*pool.length)]||p.value}
 function compose(){result.value=state.map(p=>p.value.trim()).filter(Boolean).join(', ');s.textContent=countChars(result.value)+' characters'}
 function roll(){for(const p of state)if(!p.lock){generate(p);p.field.value=p.value}compose()}
 root.append(group(button('Roll new style',roll,{ghost:false}),copyAction(()=>result.value,s,'Copy style')),result,s,...cards);roll();
}
function mountCleaner(root){
 const source=area('Paste a comma-separated Style description.',7),target=area('Clean Style string',7);
 const s=status();const budget=number(1000,1,5000,1,run);
 const checks=[check('Remove duplicate phrases',true,run),check('Trim extra spaces',true,run),check('Drop exaggerated quality words',true,run),check('Lowercase',false,run)];
 function run(){const r=cleanStyle(source.value,{dedupe:checks[0].input.checked,trim:checks[1].input.checked,hype:checks[2].input.checked,lower:checks[3].input.checked,budget:clamp(budget.value,1,5000)});target.value=r.text;s.textContent=countChars(r.text)+' / '+budget.value+' characters · '+r.parts+' phrases'+(r.omitted?' · '+r.omitted+' over-budget phrase(s) omitted':'')}
 source.addEventListener('input',run);
 root.append(row(...checks.map(x=>x.label)),field('Character budget',budget),row(field('Original Style',source),field('Cleaned Style',target)),group(button('Load example',()=>{source.value='indie folk, Indie Folk,  warm piano, amazing masterpiece, soft drums';run()}),button('Clear',()=>{source.value='';run()}),copyAction(()=>target.value,s,'Copy clean text')),s);run();
}
function mountExclude(root){
 const target=area('Choose sounds to exclude…',4),s=status(),values=[];
 const prefix=check('Prefix each item with “no”',false,refresh);
 const custom=input('Enter additional style or sound');
 const chipGroups=[];
 function set(a){values.splice(0,values.length,...unique(a));refresh();chipGroups.forEach(c=>c.refresh());}
 function refresh(){target.value=values.map(v=>prefix.input.checked?'no '+v.replace(/^no\s+/i,''):v).join(', ');s.textContent=values.length+' exclusions · '+countChars(target.value)+' characters';if(!customList)return;customList.replaceChildren();for(const v of values)if(!EXCLUSIONS.some(([,arr])=>arr.includes(v)))customList.append(button(v+' ×',()=>set(values.filter(x=>x!==v))))}
 function add(){const a=cleanParts(custom.value);if(a.length)set([...values,...a]);custom.value=''}
 custom.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();add()}});
 const customList=group();
 root.append(box(row(node('h2',{text:'Exclude list'}),group(button('Clear',()=>set([])),copyAction(()=>target.value,s))),target,prefix.label,s));
 for(const [title,list] of EXCLUSIONS){const c=chips(list,()=>[...values],set);chipGroups.push(c);root.append(box(node('h3',{text:title}),c.container));}
 root.append(box(field('Add your own',custom),group(button('Add',add)),customList));refresh();
}
function mountNormalizeTags(root){
 const before=area('Paste lyrics with section labels.',12),after=area('Normalized labels',12),s=status();
 function run(){const r=normalizeTags(before.value);after.value=r.text;s.textContent=r.converted+' label(s) normalized'+(r.unknown.length?' · Review: '+r.unknown.join(', '):'')}
 before.addEventListener('input',run);
 root.append(row(field('Original lyrics',before),field('Normalized lyrics',after)),group(button('Load example',()=>{before.value='[主歌 1]\nFirst line\n\n〖サビ〗\nNext line\n\n(Estribillo)\nLast line';run()}),button('Clear',()=>{before.value='';run()}),copyAction(()=>after.value,s,'Copy lyrics')),s);run();
}
function mountFormatter(root){
 const source=area('Paste lyrics and mark sections.',14),s=status(),r=status();
 function run(){const o=normalizeTags(source.value);r.textContent=o.unknown.length?'Unrecognized labels: '+o.unknown.join(', '):'No unfamiliar standalone tags found.';s.textContent=linesOf(source.value).filter(l=>l.trim()).length+' nonempty lines'}
 const tags=node('div',{class:'pl-chips'});
 for(const v of TAGS)tags.append(button('['+v+']',()=>{const pos=source.selectionStart,end=source.selectionEnd;const prefix=pos>0&&source.value[pos-1]!=='\n'?'\n':'';const suffix=source.value[end]!=='\n'?'\n':'';source.setRangeText(prefix+'['+v+']'+suffix,pos,end,'end');source.focus();run()}));
 source.addEventListener('input',run);
 root.append(tags,field('Lyrics',source),group(button('Tidy spacing',()=>{source.value=normalizeTags(source.value,{bare:true,tidy:true}).text;run()}),button('Load sample',()=>{source.value=SAMPLE;run()}),button('Clear',()=>{source.value='';run()}),copyAction(()=>source.value,s,'Copy lyrics')),r,s);run();
}
function mountDiff(root){
 const a=area('Original lyrics',14),b=area('Revised lyrics',14),s=status(),table=node('div',{class:'pl-table-scroll'}),changed=check('Changed lines only',false,run),sync=check('Sync editor scroll',true),guides=check('Show line guides',false,()=>{a.classList.toggle('pl-guides',guides.input.checked);b.classList.toggle('pl-guides',guides.input.checked)});
 let busy=false;
 for(const [x,y] of [[a,b],[b,a]])x.addEventListener('scroll',()=>{if(!sync.input.checked||busy)return;busy=true;y.scrollTop=x.scrollTop;requestAnimationFrame(()=>busy=false)});
 function run(){const rows=diffLines(a.value,b.value);const t=node('table');t.append(node('thead',{},[node('tr',{},['Original line','Revised line','Change','Syllable difference'].map(x=>node('th',{text:x})))]));let body=node('tbody');
 for(const r of rows.filter(x=>!changed.input.checked||x.status!=='Same')){const left=lineInfo(r.a),right=lineInfo(r.b);const delta=right.syllables-left.syllables;const tr=node('tr',{class:'pl-'+r.status.toLowerCase()},[node('td',{text:(r.ai??'–')+' · '+r.a}),node('td',{text:(r.bi??'–')+' · '+r.b}),node('td',{text:r.status}),node('td',{text:(delta>0?'+':'')+delta})]);body.append(tr)}
 t.append(body);table.replaceChildren(t);const count={Changed:0,Removed:0,Added:0};for(const r of rows)if(r.status in count)count[r.status]++;
 s.textContent=count.Changed+' changed · '+count.Removed+' removed · '+count.Added+' added · '+wordList(a.value).length+' → '+wordList(b.value).length+' words';
 }
 a.addEventListener('input',run);b.addEventListener('input',run);
 root.append(group(sync.label,guides.label,changed.label,button('Focus editor',btn=>{root.classList.toggle('pl-focused');btn.textContent=root.classList.contains('pl-focused')?'Exit focus':'Focus editor';a.focus()}),button('Load example',()=>{a.value=SAMPLE;b.value=SAMPLE.replace('tide rolls out','wind has changed');run()}),button('Clear',()=>{a.value=b.value='';run()})),row(field('Original version',a),field('Revised version',b)),s,table);run();
}
function mountDuration(root){
 const a=area('Paste lyrics, with optional [Verse] / [Chorus] tags.',12),s=status(),table=node('div',{class:'pl-table-scroll'}),pacing=select([['2','Ballad – slow'],['3.3','Mid-tempo'],['4.5','Uptempo'],['6','Rap – dense']],'3.3',run),breakTime=number(0.5,0,10,0.1,run);
 function fmt(x){const n=Math.round(Math.max(0,x));return Math.floor(n/60)+':'+pad(n%60)}
 function run(){const rows=sectionRows(a.value);const sums=new Map;for(const r of rows){let g=sums.get(r.section)||{name:r.name,words:0,syll:0,lines:0};g.words+=r.words;g.syll+=r.syllables;g.lines++;sums.set(r.section,g)}
 const t=node('table',{},[node('thead',{},[node('tr',{},['Section','Lines','Words','Estimated syllables','Singing time','Review'].map(x=>node('th',{text:x})))])]);let body=node('tbody'),total=0,all=0;
 for(const r of sums.values()){const secs=r.syll/(+pacing.value)+r.lines*(+breakTime.value||0);total+=secs;all+=r.syll;body.append(node('tr',{},[r.name,r.lines,r.words,r.syll,fmt(secs),secs>45?'Long section':'—'].map(v=>node('td',{text:String(v)}))))}t.append(body);table.replaceChildren(t);s.textContent=all+' estimated syllables · '+fmt(total)+' singing time (rough range '+fmt(total*.85)+'–'+fmt(total*1.2)+'). Instrumentals and held notes add time.'}
 a.addEventListener('input',run);root.append(row(field('Pace',pacing),field('Pause per line (seconds)',breakTime)),field('Lyrics',a),group(button('Load sample',()=>{a.value=SAMPLE;run()}),button('Clear',()=>{a.value='';run()})),s,table,node('p',{class:'muted small',text:'English syllable estimates use spelling; delivery, language and sustained notes can change the result.'}));run();
}
function mountRhyme(root){
 const a=area('Paste lyrics to estimate syllables and end rhymes.',12),s=status(),table=node('div',{class:'pl-table-scroll'}),countBacking=check('Count backing phrases in parentheses',false,run),near=check('Include estimated near rhymes',true,run),threshold=number(3,1,15,1,run);let annotation='';
 function run(){const rows=rhymeScheme(sectionRows(a.value,countBacking.input.checked),near.input.checked);const by=new Map();
 for(const r of rows){const v=by.get(r.section)||[];v.push(r.syllables);by.set(r.section,v)}
 const t=node('table',{},[node('thead',{},[node('tr',{},['Section','Line','Syllables','Ending','Rhyme','Length'].map(x=>node('th',{text:x})))])]);let body=node('tbody');
 annotation=rows.map(r=>{const v=by.get(r.section).sort((x,y)=>x-y);const med=v[Math.floor(v.length/2)],delta=r.syllables-med;let flag=Math.abs(delta)>=+threshold.value?(delta>0?'Longer':'Shorter'):'—';
 body.append(node('tr',{},[r.name,r.text,r.syllables,r.last,r.letter+' · '+r.kind,flag].map(v=>node('td',{text:String(v)}))));return '['+r.name+' '+r.letter+' · '+r.syllables+' syll.] '+r.text}).join('\n');
 t.append(body);table.replaceChildren(t);s.textContent=rows.length+' sung lines · '+rows.reduce((n,r)=>n+r.syllables,0)+' estimated syllables. Rhymes use spelling heuristics; verify by ear.'}
 a.addEventListener('input',run);root.append(group(countBacking.label,near.label,field('Length warning difference',threshold)),field('Lyrics',a),group(button('Load sample',()=>{a.value=SAMPLE;run()}),button('Clear',()=>{a.value='';run()}),copyAction(()=>annotation,s,'Copy annotated lyrics')),s,table);run();
}
function mountConverter(root,type){
 const source=area('Paste timed lyrics or drop a text file.',12),target=area('Converted text appears here.',12),s=status(),options=[];
 const meta=check(type==='lrcsrt'?'Apply LRC offset metadata':'Remove metadata headers',true,run);
 const blanks=check('Collapse excess blank lines',true,run),breaks=check('Add empty time markers at gaps',true,run),join=check('Combine multiline subtitle cues',true,run),brackets=check('Remove bracketed tags and timestamps',true,run),parens=check('Remove parenthesized ad-libs',false,run),tagBreaks=check('Leave space between sections',true,run);
 const shift=number(0,-600,600,0.1,run),duration=select([['3','3 seconds'],['4','4 seconds'],['5','5 seconds'],['8','8 seconds']],'4',run);
 let name=type==='lrcsrt'?'converted.srt':type==='srtlrc'?'converted.lrc':'lyrics.txt';
 let sample=type==='srtlrc'?SRT_SAMPLE:type==='tagremover'?SAMPLE+' (oh)\n':LRC_SAMPLE;
 const fileTypes=type==='srtlrc'?'.srt,.vtt,.txt':type==='tagremover'?'.txt,.lrc':'.lrc,.txt';
 function run(){let output='';
 try{
 if(type==='lrcsrt')output=lrcToSrt(source.value,{applyOffset:meta.input.checked,shift:+shift.value,lastDuration:+duration.value});
 else if(type==='srtlrc')output=srtToLrc(source.value,{shift:+shift.value,breakMarkers:breaks.input.checked,join:join.input.checked});
 else if(type==='lrctxt')output=lrcToText(source.value,{stripMeta:meta.input.checked,collapse:blanks.input.checked});
 else output=removeTags(source.value,{brackets:brackets.input.checked,parens:parens.input.checked,breaks:tagBreaks.input.checked});
 target.value=output;s.textContent=output?linesOf(output).length+' output lines · '+countChars(output)+' characters':source.value?'No matching text or valid timestamps found.':'Paste or load your text to begin.';
 }catch(e){s.textContent='Could not convert text: '+e.message;target.value='';}}
 if(type==='lrcsrt')options.push(meta.label,field('Last subtitle duration',duration),field('Time shift (seconds)',shift));
 if(type==='srtlrc')options.push(breaks.label,join.label,field('Time shift (seconds)',shift));
 if(type==='lrctxt')options.push(meta.label,blanks.label);
 if(type==='tagremover')options.push(brackets.label,parens.label,tagBreaks.label);
 source.addEventListener('input',run);
 root.append(group(loadFile(source,fileTypes,s),button('Load sample',()=>{source.value=sample;run()}),button('Clear',()=>{source.value='';run()})),group(...options),row(field('Input text',source),field('Converted text',target)),group(copyAction(()=>target.value,s,'Copy result'),button('Download '+name.split('.').at(-1).toUpperCase(),()=>{if(!target.value){s.textContent='No result to download yet.';return}save(target.value,name)},{ghost:false})),s);run();
}
function mountDescription(root){
 const controls={title:input('Song title'),artist:input('Artist or channel'),styles:area('Genre and style tags',3),mood:input('Optional mood'),lyrics:area('Optional user-written lyrics',4),suno:input('https://suno.com/song/...'),links:area('One release link per line',3)};
 const outputs={};const checks={lyrics:check('Include lyrics in description',false,run),credit:check('Credit Suno',false,run),disclosure:check('Mention AI assistance',true,run)};
 const titleFormat=select([['plain','Title – Artist'],['audio','Artist – Title (Official Audio)'],['style','Title | Main genre']],'plain',run);
 const s=status(),descs=[['ytTitle','YouTube title',100],['ytDescription','YouTube description',5000],['ytTags','YouTube tags',500],['caption','Instagram / TikTok caption',2200],['x','X post',280]];
 function validLinks(s){return linesOf(s).map(x=>x.trim()).filter(x=>/^https?:\/\/[^\s]+$/i.test(x))}
 function shorten(text,max){return [...text].length<=max?text:[...text].slice(0,max-1).join('').replace(/\s+$/,'')+'…'}
 function counters(){for(const [id,,limit] of descs){let current=outputs[id]?.value||'';if(outputs[id]?.counter)outputs[id].counter.textContent=countChars(current)+' / '+limit+' characters'+(countChars(current)>limit?' · Over limit':'');}}
 function run(){if(!outputs.ytTitle)return;const [title,artist,style,mood,lyrics,suno,links]=Object.values(controls).map(x=>x.value.trim());const styles=unique(cleanParts(style)),hashtags=styles.slice(0,5).map(x=>'#'+x.replace(/[^\p{L}\p{N}]/gu,'')).filter(x=>x.length>1),realTitle=title||'Untitled song';
 const label=artist?realTitle+' — '+artist:realTitle;const intro=[label,styles.length?'Style: '+styles.join(', ')+'.':'',mood?'Mood: '+mood+'.':''].filter(Boolean).join('\n');
 const urls=unique([...validLinks(suno),...validLinks(links)]);const credit=[checks.credit.input.checked?'Made with Suno.':'',checks.disclosure.input.checked?'Created with AI assistance.':''].filter(Boolean).join(' ');
 outputs.ytTitle.value=titleFormat.value==='audio'?(artist?artist+' – ':'')+realTitle+' (Official Audio)':titleFormat.value==='style'?realTitle+(styles[0]?' | '+styles[0]:''):label;
 outputs.ytDescription.value=[intro,credit,checks.lyrics.input.checked&&lyrics?'Lyrics\n'+removeTags(lyrics):'',urls.join('\n'),hashtags.join(' ')].filter(Boolean).join('\n\n');
 outputs.ytTags.value=unique([title,artist,...styles,mood].filter(Boolean)).join(', ');
 outputs.caption.value=[label,styles[0],mood,credit,hashtags.join(' '),urls[0]].filter(Boolean).join('\n\n');
 outputs.x.value=[label,styles[0],credit,urls[0],hashtags.slice(0,3).join(' ')].filter(Boolean).join(' ');
 counters();
 }
 for(const c of Object.values(controls))c.addEventListener('input',run);
 root.append(group(button('Load example',()=>{controls.title.value='Paper Boat';controls.artist.value='Your artist';controls.styles.value='indie folk, warm keys';controls.mood.value='reflective';run()}),button('Clear',()=>{Object.values(controls).forEach(c=>c.value='');run()}),...Object.values(checks).map(c=>c.label)),row(field('Song title',controls.title),field('Artist / channel',controls.artist)),row(field('Style tags',controls.styles),field('Mood',controls.mood)),row(field('Lyrics (optional)',controls.lyrics),field('Other links',controls.links)),field('Your public song URL (optional)',controls.suno),field('Title layout',titleFormat));
 for(const [id,label,limit] of descs){const a=area('Enter song details above.',id==='ytDescription'?8:3);outputs[id]=a;a.counter=status();a.addEventListener('input',counters);root.append(box(field(label,a),group(a.counter,button('Trim to limit',()=>{a.value=shorten(a.value,limit);counters()}),copyAction(()=>a.value,s,'Copy'))));}
 const all=()=>descs.map(([id,label])=>label+'\n'+outputs[id].value).join('\n\n');
 root.append(group(copyAction(all,s,'Copy all outputs'),button('Download .txt',()=>save(all(),'song-description.txt'))),s);run();
}
const MOUNTS={
 builder:mountBuilder,random:mountRandom,normalize:mountCleaner,exclude:mountExclude,
 formatter:mountFormatter,cleaner:mountNormalizeTags,tagremover:root=>mountConverter(root,'tagremover'),
 diff:mountDiff,timing:mountDuration,rhyme:mountRhyme,lrcsrt:root=>mountConverter(root,'lrcsrt'),
 srtlrc:root=>mountConverter(root,'srtlrc'),lrctxt:root=>mountConverter(root,'lrctxt'),description:mountDescription
};
export function mountPromptLyrics(root,type,helpers={}){
 const mount=MOUNTS[type];if(!mount)return false;
 root.classList.add('prompt-lyrics');
 const style=node('style');style.textContent=`
 .prompt-lyrics .pl-row{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}.prompt-lyrics .pl-row>*{flex:1;min-width:min(240px,100%)}
 .prompt-lyrics .pl-box{border:1px solid var(--line,#dedede);border-radius:12px;padding:15px;margin:12px 0}
 .prompt-lyrics .pl-actions,.prompt-lyrics .pl-chips{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0}
 .prompt-lyrics .pl-box h2,.prompt-lyrics .pl-box h3{margin:0 0 10px}
 .prompt-lyrics .pl-field{display:flex;flex-direction:column;gap:6px;min-width:0;flex:1}
 .prompt-lyrics .pl-field>span{font-weight:600}.prompt-lyrics .pl-field textarea{resize:vertical;min-height:70px}
 .prompt-lyrics .pl-check{display:inline-flex;gap:7px;align-items:center;margin:0;font-size:.89rem;font-weight:500}
 .prompt-lyrics .pl-check input{width:auto!important;margin:0;accent-color:var(--accent,#8c55ea)}
 .prompt-lyrics .pl-actions .pl-field{flex:0 1 auto;min-width:125px;margin:0}.prompt-lyrics .pl-actions input[type=number]{max-width:135px}
 .prompt-lyrics button{white-space:normal}.prompt-lyrics button.pl-chip{font-size:.83rem;border-radius:100px;padding:7px 12px}
 .prompt-lyrics button[aria-pressed=true]{background:var(--accent,#7546d5);color:var(--bg,#fff);border-color:var(--accent,#7546d5)}
 .prompt-lyrics .pl-review{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
 .prompt-lyrics .pl-review>div{border:1px solid var(--line,#ddd);border-radius:8px;padding:9px;overflow-wrap:anywhere}
 .prompt-lyrics .pl-status{margin:9px 0}.prompt-lyrics textarea{line-height:1.5}
 .prompt-lyrics .pl-guides{line-height:24px;background-image:repeating-linear-gradient(transparent 0 23px,var(--line,#ddd) 23px 24px);background-attachment:local}
 .prompt-lyrics .pl-table-scroll{overflow:auto;max-width:100%;max-height:550px}.prompt-lyrics table td{white-space:pre-wrap;overflow-wrap:anywhere}
 .prompt-lyrics tr.pl-added{background:rgba(37,150,88,.13)}.prompt-lyrics tr.pl-removed{background:rgba(204,53,53,.13)}.prompt-lyrics tr.pl-changed{background:rgba(255,185,39,.13)}
 .prompt-lyrics.pl-focused textarea{min-height:55vh}
 @media(max-width:640px){.prompt-lyrics .pl-box{padding:10px}.prompt-lyrics .pl-row>*{min-width:100%}.prompt-lyrics .pl-table-scroll table{min-width:480px}}
 `;root.append(style);mount(root);return true;
}
