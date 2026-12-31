// Original browser-only audio processors. No file or audio is sent to a service.
const SUPPORTED = new Set(['convert','convertwav','bitrate','trim','normalize-audio','join','ringtone','slowed']);
const MAX_BYTES = 200 * 1024 * 1024;
const MAX_SECONDS = 1800;
const clamp = (n,min,max) => Math.max(min, Math.min(max,n));
const db = x => x > 0 ? 20*Math.log10(x) : -Infinity;
const gain = d => 10**(d/20);
const showDb = x => Number.isFinite(x) ? x.toFixed(1) : '−∞';
const pause = () => new Promise(ok=>setTimeout(ok,0));
const cleanName = s => (String(s||'audio').replace(/\.[^/.]+$/,'').replace(/[\/\\:*?"<>|\x00-\x1f]/g,'_').trim() || 'audio');
const clock = s => Math.floor(s/60)+':'+(s%60).toFixed(2).padStart(5,'0');
const formatSize = n => n >= 1048576 ? (n/1048576).toFixed(1)+' MB' : (n/1024).toFixed(1)+' KB';
const enc = new TextEncoder();
let AC, lamePromise;
function audioContext(){
  const C=window.AudioContext||window.webkitAudioContext;
  if(!C) throw new Error('Audio processing is not available in this browser.');
  return AC ||= new C();
}
const make = (channels,length,sr) => audioContext().createBuffer(channels,Math.max(1,length),sr);
function copyBuffer(b, channels=Math.min(2,b.numberOfChannels)) {
  const o=make(channels,b.length,b.sampleRate);
  if(channels===1 && b.numberOfChannels>1){const a=o.getChannelData(0);for(let c=0;c<b.numberOfChannels;c++){const v=b.getChannelData(c);for(let i=0;i<a.length;i++)a[i]+=v[i]/b.numberOfChannels;}}
  else for(let c=0;c<channels;c++) o.getChannelData(c).set(b.getChannelData(Math.min(c,b.numberOfChannels-1)));
  return o;
}
async function readAudio(file){
  if(!file || !file.size) throw new Error('Select a nonempty audio file.');
  if(file.size>MAX_BYTES) throw new Error('This tool accepts files up to 200 MB to protect device memory.');
  const bytes=await file.arrayBuffer();
  let b;
  try{b=await audioContext().decodeAudioData(bytes.slice(0));}
  catch{throw new Error('Your browser could not decode this file. Try a WAV or MP3 version.');}
  if(!b.length || b.duration>MAX_SECONDS) throw new Error('Use tracks of 30 minutes or less.');
  return {buffer:b,meta:readMetadata(bytes),rate:sourceRate(bytes),file};
}
async function convertBuffer(b, rate, channels){
  channels=channels||Math.min(2,b.numberOfChannels);
  let out=copyBuffer(b,channels);
  if(!rate || out.sampleRate===rate) return out;
  const o=new OfflineAudioContext(channels,Math.max(1,Math.round(out.duration*rate)),rate);
  const s=o.createBufferSource();s.buffer=out;s.connect(o.destination);s.start();
  return o.startRendering();
}
export function peakLevel(b){
  let p=0;
  for(let c=0;c<b.numberOfChannels;c++) for(const v of b.getChannelData(c)) p=Math.max(p,Math.abs(v));
  return p;
}
// BS.1770-style K weighting and absolute/relative gating. Mono/stereo estimates.
function kCoefficients(sr){
  const f=1681.974450955533,q=.7071752369554196,vh=10**(3.99984385397/20),vb=vh**.4996667741545416;
  let k=Math.tan(Math.PI*f/sr),a0=1+k/q+k*k;
  const shelf=[(vh+vb*k/q+k*k)/a0,2*(k*k-vh)/a0,(vh-vb*k/q+k*k)/a0,2*(k*k-1)/a0,(1-k/q+k*k)/a0];
  k=Math.tan(Math.PI*38.13547087602444/sr);a0=1+k/.5003270373238773+k*k;
  const pass=[1,-2,1,2*(k*k-1)/a0,(1-k/.5003270373238773+k*k)/a0];
  return [shelf,pass];
}
function energyToLufs(e){return e>0 ? -.691+10*Math.log10(e) : -Infinity;}
export function estimateLoudness(b){
  const sr=b.sampleRate, block=Math.max(1,Math.round(sr*.1)), blocks=Math.ceil(b.length/block);
  const energies=new Float64Array(blocks), coeff=kCoefficients(sr);
  for(let c=0;c<Math.min(2,b.numberOfChannels);c++){
    const data=b.getChannelData(c);
    let x1=0,x2=0,y1=0,y2=0,z1=0,z2=0,w1=0,w2=0, sum=0,bi=0;
    const [a,d]=coeff;
    for(let i=0;i<data.length;i++){
      const x=data[i], y=a[0]*x+a[1]*x1+a[2]*x2-a[3]*y1-a[4]*y2;
      const z=d[0]*y+d[1]*z1+d[2]*z2-d[3]*w1-d[4]*w2;
      x2=x1;x1=x;y2=y1;y1=y;z2=z1;z1=y;w2=w1;w1=z;
      sum+=z*z;
      if((i+1)%block===0||i===data.length-1){energies[bi++]+=sum;sum=0;}
    }
  }
  const windows=[];
  if(b.length<block*4){windows.push(energies.reduce((a,v)=>a+v,0)/b.length);}
  else{
    for(let j=0;j+3<blocks;j++){
      let count=Math.min(b.length,(j+4)*block)-j*block;
      if(count<block*3.9) continue;
      windows.push((energies[j]+energies[j+1]+energies[j+2]+energies[j+3])/count);
    }
  }
  const abs=windows.filter(v=>energyToLufs(v)>=-70);
  if(!abs.length) return -Infinity;
  const mean=abs.reduce((x,y)=>x+y,0)/abs.length;
  const rel=abs.filter(v=>v>=mean/10);
  return energyToLufs(rel.reduce((x,y)=>x+y,0)/rel.length);
}
function applyGain(b,g,limit=true){
  const o=copyBuffer(b);let clipped=0;
  for(let c=0;c<o.numberOfChannels;c++){
    const a=o.getChannelData(c);
    for(let i=0;i<a.length;i++){const v=a[i]*g;if(Math.abs(v)>1)clipped++;a[i]=limit?clamp(v,-1,1):v;}
  }
  return {buffer:o,clipped};
}
function fadeBuffer(b,inS=0,outS=0){
  const fi=clamp(Math.round(inS*b.sampleRate),0,b.length),fo=clamp(Math.round(outS*b.sampleRate),0,b.length);
  for(let c=0;c<b.numberOfChannels;c++){
    const a=b.getChannelData(c);
    for(let i=0;i<fi;i++) a[i]*=Math.sin(Math.PI*.5*i/Math.max(1,fi-1));
    for(let i=0;i<fo;i++) a[a.length-1-i]*=Math.sin(Math.PI*.5*i/Math.max(1,fo-1));
  }
  return b;
}
function cutBuffer(b,start,end,remove=false,fadeIn=0,fadeOut=0){
  const a=clamp(Math.round(start*b.sampleRate),0,b.length),z=clamp(Math.round(end*b.sampleRate),0,b.length);
  if(z<=a) throw new Error('End must be after start.');
  const n=remove? b.length-(z-a) : z-a;
  if(n<=0) throw new Error('The output would have no audio.');
  const o=make(Math.min(2,b.numberOfChannels),n,b.sampleRate);
  for(let c=0;c<o.numberOfChannels;c++){
    const src=b.getChannelData(c),dst=o.getChannelData(c);
    if(remove){dst.set(src.subarray(0,a));dst.set(src.subarray(z),a);}
    else dst.set(src.subarray(a,z));
  }
  return fadeBuffer(o,fadeIn,fadeOut);
}
function ascii(data,start,length){return String.fromCharCode(...data.subarray(start,start+length));}
function synchsafe(n){return [(n>>21)&127,(n>>14)&127,(n>>7)&127,n&127];}
function unsyncInt(a,i){return (a[i]<<21)|(a[i+1]<<14)|(a[i+2]<<7)|a[i+3];}
function writeAscii(a,i,s){for(let j=0;j<s.length;j++)a[i+j]=s.charCodeAt(j);}
function joinBytes(arrays){let p=0;const out=new Uint8Array(arrays.reduce((s,a)=>s+a.length,0));for(const a of arrays){out.set(a,p);p+=a.length;}return out;}
function decodeText(a,e=3){
  try{return new TextDecoder(e===0?'windows-1252':e===1?(a[0]===254&&a[1]===255?'utf-16be':'utf-16le'):e===2?'utf-16be':'utf-8').decode(a).replace(/^\uFEFF/,'').replace(/\0.*$/s,'').trim();}catch{return '';}
}
const tagMap={TIT2:'title',TPE1:'artist',TALB:'album',TCON:'genre',TYER:'date',TDRC:'date',TRCK:'track',COMM:'comment'};
const riffMap={INAM:'title',IART:'artist',IPRD:'album',IGNR:'genre',ICRD:'date',ITRK:'track',ICMT:'comment'};
function readId3(a,m){
  const dv=new DataView(a.buffer,a.byteOffset,a.length),version=a[3],limit=Math.min(a.length,10+unsyncInt(a,6));
  if(![3,4].includes(version)||a[5]&0xc0) return;
  for(let i=10;i+10<=limit;){
    const id=ascii(a,i,4),n=version===4?unsyncInt(a,i+4):dv.getUint32(i+4);
    if(!/^[A-Z0-9]{4}$/.test(id)||n<1||i+10+n>limit) break;
    const flag=a[i+9],d=a.subarray(i+10,i+10+n);
    if(!flag && tagMap[id] && id!=='COMM') m[tagMap[id]]=decodeText(d.subarray(1),d[0]);
    if(!flag && id==='APIC'){
      const zero=d.indexOf(0,1);
      if(zero>1&&zero+2<d.length){
        const mime=ascii(d,1,zero-1),st=zero+2,wide=d[0]===1||d[0]===2;let e=st;
        if(wide){for(;e+1<d.length;e+=2)if(!d[e]&&!d[e+1])break;e+=2;}
        else{while(e<d.length&&d[e])e++;e++;}
        if(/^image\/(jpeg|png)$/.test(mime)&&e<d.length&&d.length-e<5*1024*1024)m.cover={mime,bytes:d.slice(e)};
      }
    }
    i+=10+n;
  }
}
function parseMp4Tags(a,m){
  const dv=new DataView(a.buffer,a.byteOffset,a.length);
  const keys={'©nam':'title','©ART':'artist','©alb':'album','©gen':'genre','©day':'date','aART':'artist'};
  function scan(start,end,depth=0){
    if(depth>8) return;
    for(let i=start;i+8<=end;){
      let n=dv.getUint32(i),id=ascii(a,i+4,4),head=8;
      if(n===1){if(i+16>end)break;const big=dv.getBigUint64(i+8);if(big>BigInt(end-i))break;n=Number(big);head=16;}
      else if(n===0)n=end-i;
      if(n<head || i+n>end)break;
      if(['moov','udta','ilst'].includes(id))scan(i+head,i+n,depth+1);
      else if(id==='meta')scan(i+head+4,i+n,depth+1);
      else if(keys[id]||id==='covr'){
        for(let j=i+head;j+16<=i+n;){
          const q=dv.getUint32(j);if(q<16||j+q>i+n)break;
          if(ascii(a,j+4,4)==='data'){
            const flag=dv.getUint32(j+8),d=a.subarray(j+16,j+q);
            if(keys[id]&&flag===1)m[keys[id]]=decodeText(d);
            else if(id==='covr'&&[13,14].includes(flag)&&d.length<5*1024*1024)m.cover={mime:flag===13?'image/jpeg':'image/png',bytes:d.slice()};
          }
          j+=q;
        }
      }
      i+=n;
    }
  }
  scan(0,a.length);
}
function parseFlacTags(a,m){
  const dv=new DataView(a.buffer,a.byteOffset,a.length);
  const keys={TITLE:'title',ARTIST:'artist',ALBUM:'album',GENRE:'genre',DATE:'date',TRACKNUMBER:'track',COMMENT:'comment'};
  let i=4;
  while(i+4<a.length){
    const last=a[i]&128,t=a[i]&127,n=(a[i+1]<<16)|(a[i+2]<<8)|a[i+3],s=i+4,z=s+n;
    if(z>a.length)break;
    if(t===4&&n>=8){let j=s+4+dv.getUint32(s,true);if(j+4<=z){let count=dv.getUint32(j,true);j+=4;for(let k=0;k<count&&j+4<=z;k++){const len=dv.getUint32(j,true);j+=4;if(j+len>z)break;const str=decodeText(a.subarray(j,j+len)),eq=str.indexOf('=');if(eq>0&&keys[str.slice(0,eq).toUpperCase()])m[keys[str.slice(0,eq).toUpperCase()]]=str.slice(eq+1);j+=len;}}}
    if(t===6&&n>32){let j=s+4;const ml=dv.getUint32(j);j+=4;if(j+ml+4<=z){const mime=ascii(a,j,ml);j+=ml;const dl=dv.getUint32(j);j+=4+dl+16;if(j+4<=z){const size=dv.getUint32(j);j+=4;if(j+size<=z&&size<5*1024*1024&&/^image\/(png|jpeg)$/.test(mime))m.cover={mime,bytes:a.slice(j,j+size)};}}}
    i=z;if(last)break;
  }
}
function readMetadata(bytes){
  const a=new Uint8Array(bytes),m={},v=new DataView(bytes);
  try{
    if(a.length>=10 && ascii(a,0,3)==='ID3')readId3(a,m);
    if(a.length>=128 && ascii(a,a.length-128,3)==='TAG'){
      const start=a.length-125;
      for(const [name,off,len] of [['title',0,30],['artist',30,30],['album',60,30],['date',90,4]])if(!m[name])m[name]=decodeText(a.subarray(start+off,start+off+len),0);
    }
    if(a.length>=12&&ascii(a,0,4)==='RIFF'&&ascii(a,8,4)==='WAVE'){
      for(let i=12;i+8<=a.length;){const n=v.getUint32(i+4,true),id=ascii(a,i,4),end=i+8+n;if(end>a.length)break;
        if(id==='LIST'&&n>=4&&ascii(a,i+8,4)==='INFO')for(let j=i+12;j+8<=end;){const q=v.getUint32(j+4,true),key=riffMap[ascii(a,j,4)];if(j+8+q>end)break;if(key)m[key]=decodeText(a.subarray(j+8,j+8+q),0);j+=8+q+(q&1);}
        if((id==='id3 '||id==='ID3 ')&&n>=10)readId3(a.subarray(i+8,end),m);
        i=end+(n&1);
      }
    }else if(a.length>=4&&ascii(a,0,4)==='fLaC')parseFlacTags(a,m);
    else if(a.length>=12&&ascii(a,4,4)==='ftyp')parseMp4Tags(a,m);
  }catch{/* Malformed metadata should never prevent audio conversion. */}
  return m;
}
function sourceRate(bytes){
  const a=new Uint8Array(bytes),v=new DataView(bytes);
  try{
    if(ascii(a,0,4)==='RIFF'&&ascii(a,8,4)==='WAVE'){for(let i=12;i+16<=a.length;){let n=v.getUint32(i+4,true);if(ascii(a,i,4)==='fmt ')return v.getUint32(i+12,true);i+=8+n+(n&1);}}
    if(ascii(a,0,4)==='fLaC'&&a.length>22)return (a[18]<<12)|(a[19]<<4)|(a[20]>>4);
    let start=ascii(a,0,3)==='ID3'?10+unsyncInt(a,6):0;
    for(let i=start;i<Math.min(start+4096,a.length-4);i++)if(a[i]===255&&(a[i+1]&0xe0)===0xe0&&((a[i+1]>>1)&3)===1){
      const version=(a[i+1]>>3)&3,sr=[44100,48000,32000][(a[i+2]>>2)&3];
      if(sr&&version!==1)return sr/(version===3?1:version===2?2:4);
    }
  }catch{}
  return null;
}
function utf16Text(s){const a=new Uint8Array(3+s.length*2);a[0]=1;a[1]=255;a[2]=254;const v=new DataView(a.buffer);for(let i=0;i<s.length;i++)v.setUint16(3+i*2,s.charCodeAt(i),true);return a;}
function id3Frame(id,data){const h=new Uint8Array(10);writeAscii(h,0,id);new DataView(h.buffer).setUint32(4,data.length);return joinBytes([h,data]);}
function makeId3(m){
  const frames=[];
  for(const [id,key] of Object.entries(tagMap)){if(id!=='TDRC'&&id!=='COMM'&&m[key])frames.push(id3Frame(id,utf16Text(String(m[key]).slice(0,4000))));}
  if(m.cover?.bytes){const p=joinBytes([Uint8Array.of(0),enc.encode(m.cover.mime),Uint8Array.of(0,3,0),m.cover.bytes]);frames.push(id3Frame('APIC',p));}
  if(!frames.length)return new Uint8Array(0);
  const body=joinBytes(frames);return joinBytes([Uint8Array.of(73,68,51,3,0,0,...synchsafe(body.length)),body]);
}
function wavMetadata(m){
  const chunks=[];
  for(const [code,key] of Object.entries(riffMap))if(m[key]){
    const text=enc.encode(String(m[key]).slice(0,4000)+'\0'),h=new Uint8Array(8);
    writeAscii(h,0,code);new DataView(h.buffer).setUint32(4,text.length,true);
    chunks.push(h,text,...(text.length&1?[Uint8Array.of(0)]:[]));
  }
  if(!chunks.length)return new Uint8Array(0);
  const body=joinBytes([enc.encode('INFO'),...chunks]),h=new Uint8Array(8);
  writeAscii(h,0,'LIST');new DataView(h.buffer).setUint32(4,body.length,true);return joinBytes([h,body]);
}
export function encodeWav(b,bits=16,meta={}){
  bits=Number(bits);if(![16,24,32].includes(bits))throw new Error('Unsupported WAV encoding.');
  const ch=Math.min(2,b.numberOfChannels),width=bits/8,n=b.length*ch*width,pad=n&1,tags=wavMetadata(meta);
  if(n>400*1024*1024)throw new Error('Encoded WAV would exceed 400 MB. Choose MP3, a shorter clip, or a lower sample rate.');
  const a=new Uint8Array(44+n+pad+tags.length),v=new DataView(a.buffer);
  writeAscii(a,0,'RIFF');v.setUint32(4,a.length-8,true);writeAscii(a,8,'WAVEfmt ');
  v.setUint32(16,16,true);v.setUint16(20,bits===32?3:1,true);v.setUint16(22,ch,true);
  v.setUint32(24,b.sampleRate,true);v.setUint32(28,b.sampleRate*ch*width,true);v.setUint16(32,ch*width,true);v.setUint16(34,bits,true);writeAscii(a,36,'data');v.setUint32(40,n,true);
  let i=44;const channels=Array.from({length:ch},(_,c)=>b.getChannelData(c));
  for(let x=0;x<b.length;x++)for(let c=0;c<ch;c++){
    const s=clamp(channels[c][x],-1,1);
    if(bits===16)v.setInt16(i,Math.round(s*(s<0?32768:32767)),true);
    else if(bits===24){const val=Math.round(s*(s<0?8388608:8388607));a[i]=val&255;a[i+1]=(val>>8)&255;a[i+2]=(val>>16)&255;}
    else v.setFloat32(i,channels[c][x],true);
    i+=width;
  }
  a.set(tags,44+n+pad);return new Blob([a],{type:'audio/wav'});
}
async function getLame(){
  if(!lamePromise)lamePromise=import('lamejs/lame.min.js?raw').then(({default:src})=>{
    // The package's self-contained build avoids missing globals in its CommonJS entry.
    return new Function(src+'\nreturn lamejs;')();
  });
  return lamePromise;
}
async function encodeMp3(b,kbps=192,meta={}){
  if(![32000,44100,48000].includes(b.sampleRate))b=await convertBuffer(b,44100,Math.min(2,b.numberOfChannels));
  const {Mp3Encoder}=await getLame(),ch=Math.min(2,b.numberOfChannels),encoder=new Mp3Encoder(ch,b.sampleRate,kbps);
  const left=b.getChannelData(0),right=ch===2?b.getChannelData(1):null,parts=[makeId3(meta)];
  const to16=(x,p,n)=>{const a=new Int16Array(n);for(let i=0;i<n;i++)a[i]=Math.round(clamp(x[p+i],-1,1)*(x[p+i]<0?32768:32767));return a;};
  for(let p=0;p<b.length;p+=1152){const n=Math.min(1152,b.length-p),l=to16(left,p,n),r=right?to16(right,p,n):undefined;const data=ch===1?encoder.encodeBuffer(l):encoder.encodeBuffer(l,r);if(data.length)parts.push(new Uint8Array(data));if(p%(1152*250)===0)await pause();}
  parts.push(new Uint8Array(encoder.flush()));return new Blob(parts,{type:'audio/mpeg'});
}
const crcTable=Uint32Array.from({length:256},(_,i)=>{let v=i;for(let j=0;j<8;j++)v=v&1?0xedb88320^(v>>>1):v>>>1;return v>>>0;});
function crc32(a){let c=0xffffffff;for(const x of a)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
export async function zipFiles(items){
  if(items.reduce((n,i)=>n+i.blob.size,0)>500*1024*1024)throw new Error('ZIP would exceed 500 MB. Download results individually.');
  const loc=[],central=[];let pos=0,sz=0;
  for(const {name,blob} of items){
    const filename=enc.encode(name),data=new Uint8Array(await blob.arrayBuffer()),crc=crc32(data);
    const h=new Uint8Array(30+filename.length),v=new DataView(h.buffer);
    v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x0800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,filename.length,true);h.set(filename,30);
    const c=new Uint8Array(46+filename.length),w=new DataView(c.buffer);
    w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x0800,true);w.setUint16(14,33,true);w.setUint32(16,crc,true);w.setUint32(20,data.length,true);w.setUint32(24,data.length,true);w.setUint16(28,filename.length,true);w.setUint32(42,pos,true);c.set(filename,46);
    pos+=h.length+data.length;sz+=c.length;loc.push(h,data);central.push(c);
  }
  const e=new Uint8Array(22),v=new DataView(e.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,items.length,true);v.setUint16(10,items.length,true);v.setUint32(12,sz,true);v.setUint32(16,pos,true);
  return new Blob([...loc,...central,e],{type:'application/zip'});
}
function element(html){const t=document.createElement('template');t.innerHTML=html.trim();return t.content;}
const BITRATES=[96,128,160,192,224,256,320];
function optionList(values,selected){return values.map(v=>{const [key,label]=Array.isArray(v)?v:[v,v];return '<option value="'+key+'"'+(String(key)===String(selected)?' selected':'')+'>'+label+'</option>';}).join('');}
function select(label,id,values,selected){return '<label>'+label+'<select id="'+id+'">'+optionList(values,selected)+'</select></label>';}
function num(label,id,value,min,max,step='0.1'){return '<label>'+label+'<input id="'+id+'" type="number" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"></label>';}
function formats(initial='mp3',fixed=false,keepTags=true){
  return '<div class="row">'+select('Output format','ap-format',fixed?[initial]:[['mp3','MP3 — compact'],['wav','WAV — uncompressed']],initial)+select('Bitrate (kbps)','ap-bitrate',BITRATES,192)+select('WAV encoding','ap-depth',[[16,'16-bit PCM'],[24,'24-bit PCM'],[32,'32-bit float']],16)+'</div>'+
  (keepTags?'<label style="display:flex;align-items:center;gap:.6rem"><input id="ap-tags" style="width:auto" type="checkbox" checked> Keep supported tags &amp; cover art (MP3 only)</label>':'');
}
function toggleFormats(root){
  const format=root.querySelector('#ap-format'),br=root.querySelector('#ap-bitrate'),depth=root.querySelector('#ap-depth');
  if(!format)return;
  const update=()=>{br.closest('label').hidden=format.value!=='mp3';depth.closest('label').hidden=format.value!=='wav';};
  format.addEventListener('change',update);update();
}
function outputOptions(root){const q=id=>root.querySelector('#ap-'+id);return{format:q('format')?.value||'mp3',kbps:Number(q('bitrate')?.value||192),bits:Number(q('depth')?.value||16),tags:!!q('tags')?.checked};}
async function renderFile(b,opts,meta={}){return opts.format==='wav'?encodeWav(b,opts.bits,opts.tags?meta:{}):encodeMp3(b,opts.kbps,opts.tags?meta:{});}
function contextUi(root,html){
  root.replaceChildren(element('<div class="audio-processing">'+html+'</div><div class="out" id="ap-status" role="status" aria-live="polite">Choose a local audio file to begin. Nothing is uploaded.</div><div id="ap-results"></div>'));
  const status=root.querySelector('#ap-status'),results=root.querySelector('#ap-results'),urls=new Set();
  const q=id=>root.querySelector('#ap-'+id),n=id=>Number(q(id)?.value||0);
  const url=blob=>{const u=URL.createObjectURL(blob);urls.add(u);return u;};
  function clear(){for(const u of urls)URL.revokeObjectURL(u);urls.clear();results.replaceChildren();}
  function result(blob,name,label='Download',audio=true){
    const d=document.createElement('div');d.className='card';d.style.marginTop='1rem';
    const t=document.createElement('strong');t.textContent=name+' · '+formatSize(blob.size);d.append(t);
    const u=url(blob);
    if(audio){const a=document.createElement('audio');a.controls=true;a.preload='metadata';a.src=u;d.append(a);}
    const link=document.createElement('a');link.href=u;link.download=name;link.className='btn';link.textContent=label;link.style.display='inline-block';link.style.marginTop='.7rem';d.append(link);results.append(d);
    return d;
  }
  function busy(btn,fn){return async()=>{if(btn.disabled)return;btn.disabled=true;try{await fn();}catch(e){status.textContent='Error: '+(e?.message||String(e));}finally{btn.disabled=false;}};}
  window.addEventListener('pagehide',clear,{once:true});
  return {q,n,status,results,clear,result,busy,url};
}
function filePicker(multiple=false,label='Choose audio file'){
  return '<div id="ap-drop" class="card" style="border-style:dashed;text-align:center;margin-bottom:1rem"><label style="margin:0;cursor:pointer">'+label+'<input id="ap-files" type="file" accept="audio/*,.flac,.ogg,.opus,.m4a,.aac,.wav,.mp3,.aiff" '+(multiple?'multiple':'')+'></label><p class="muted small">Or drop '+(multiple?'files':'a file')+' here · processed on this device</p></div>';
}
function bindPicker(ui,handler){
  const f=ui.q('files'),drop=ui.q('drop');
  f.addEventListener('change',()=>{handler(Array.from(f.files||[]));f.value='';});
  for(const event of ['dragenter','dragover'])drop.addEventListener(event,e=>{e.preventDefault();drop.style.borderColor='var(--accent)';});
  drop.addEventListener('dragleave',()=>{drop.style.borderColor='';});
  drop.addEventListener('drop',e=>{e.preventDefault();drop.style.borderColor='';handler(Array.from(e.dataTransfer.files||[]));});
}
function btn(label,id){return '<button class="btn" type="button" id="ap-'+id+'">'+label+'</button>';}
function drawWave(canvas,b,start=0,end=b.duration,remove=false){
  const w=canvas.width,h=canvas.height,c=canvas.getContext('2d'),a=b.getChannelData(0);
  c.clearRect(0,0,w,h);c.fillStyle='#0e1728';c.fillRect(0,0,w,h);
  const px=s=>clamp(s/b.duration,0,1)*w;
  c.fillStyle=remove?'rgba(239,68,68,.23)':'rgba(34,211,238,.16)';c.fillRect(px(start),0,px(end)-px(start),h);
  c.strokeStyle='#32445d';c.beginPath();c.moveTo(0,h/2);c.lineTo(w,h/2);c.stroke();
  c.strokeStyle='#67e8f9';c.lineWidth=1;c.beginPath();
  for(let x=0;x<w;x++){let lo=0,hi=0;const p=Math.floor(x*a.length/w),z=Math.max(p+1,Math.floor((x+1)*a.length/w));const stride=Math.max(1,Math.ceil((z-p)/120));for(let i=p;i<z&&i<a.length;i+=stride){lo=Math.min(lo,a[i]);hi=Math.max(hi,a[i]);}c.moveTo(x,h/2-lo*h*.45);c.lineTo(x,h/2-hi*h*.45);}c.stroke();
  c.strokeStyle='#f5b85a';c.lineWidth=3;for(const x of [px(start),px(end)]){c.beginPath();c.moveTo(x,0);c.lineTo(x,h);c.stroke();}
}
function waveMarkup(){return '<canvas id="ap-wave" width="1000" height="180" style="width:100%;height:auto;touch-action:none" aria-label="Audio waveform. Set selection with the start and end controls." hidden></canvas><p id="ap-time" class="muted small"></p><audio id="ap-original" controls preload="metadata" hidden></audio>';}
function selectedAudio(root,ui,onLoad){
  let state=null,seq=0,originalUrl;
  const load=async files=>{
    let thisSeq=++seq;state=null;if(!files.length)return;
    ui.clear();ui.status.textContent='Reading '+files[0].name+'…';
    if(originalUrl)URL.revokeObjectURL(originalUrl);ui.q('original').hidden=true;ui.q('wave').hidden=true;ui.q('time').textContent='';
    try{const data=await readAudio(files[0]);if(thisSeq!==seq)return;state=data;
      originalUrl=URL.createObjectURL(data.file);ui.q('original').src=originalUrl;ui.q('original').hidden=false;
      ui.q('wave').hidden=false;drawWave(ui.q('wave'),data.buffer);
      ui.status.textContent=data.file.name+' · '+clock(data.buffer.duration)+' · '+data.buffer.numberOfChannels+' channel(s)';
      onLoad?.(data);
    }catch(e){if(thisSeq===seq)ui.status.textContent='Error: '+e.message;}
  };
  bindPicker(ui,load);window.addEventListener('pagehide',()=>{if(originalUrl)URL.revokeObjectURL(originalUrl);},{once:true});
  return ()=>{if(!state)throw new Error('Choose an audio file first.');return state;};
}
function attachSelection(ui,get,ring=false){
  let drag=null;const wave=ui.q('wave'),start=ui.q('start'),end=ui.q('end');
  const redraw=()=>{
    try{const b=get().buffer;let s=clamp(Number(start.value)||0,0,b.duration),e=clamp(Number(end.value)||0,s,b.duration);if(ring)e=Math.min(e,s+40);start.max=end.max=b.duration.toFixed(3);
      drawWave(wave,b,s,e,ui.q('mode')?.value==='remove');ui.q('time').textContent='Selected: '+clock(s)+' – '+clock(e)+' ('+clock(e-s)+') / '+clock(b.duration);
    }catch{}
  };
  const move=e=>{if(!drag)return;const b=get().buffer,box=wave.getBoundingClientRect(),v=clamp((e.clientX-box.left)/box.width*b.duration,0,b.duration);if(drag==='start')start.value=Math.min(v,Number(end.value)-.001).toFixed(3);else end.value=Math.max(v,Number(start.value)+.001).toFixed(3);if(ring&&Number(end.value)-Number(start.value)>40){if(drag==='end')end.value=(Number(start.value)+40).toFixed(3);else start.value=(Number(end.value)-40).toFixed(3);}redraw();};
  wave.addEventListener('pointerdown',e=>{try{const b=get().buffer,box=wave.getBoundingClientRect(),v=clamp((e.clientX-box.left)/box.width*b.duration,0,b.duration);drag=Math.abs(v-Number(start.value))<Math.abs(v-Number(end.value))?'start':'end';wave.setPointerCapture(e.pointerId);move(e);}catch{}});
  wave.addEventListener('pointermove',move);for(const e of ['pointerup','pointercancel'])wave.addEventListener(e,()=>drag=null);
  start.addEventListener('input',redraw);end.addEventListener('input',redraw);ui.q('mode')?.addEventListener('change',redraw);
  return redraw;
}
function converter(root,type){
  const slug=root.dataset.slug||location.pathname.replace(/\/$/,'').split('/').pop();
  const fixed=type==='convertwav'||type==='bitrate'||/^(m4a-to-mp3|wav-to-mp3)$/.test(slug);
  const ui=contextUi(root,formats(type==='convertwav'?'wav':'mp3',fixed)+
    '<div class="row">'+select('Sample rate','ap-rate',[[0,'Auto (source / browser)'],[32000,'32 kHz'],[44100,'44.1 kHz'],[48000,'48 kHz'],[96000,'96 kHz (WAV)']],0)+select('Channels','ap-channels',[[0,'Same as decoded audio'],[1,'Mono'],[2,'Stereo']],0)+'</div>'+
    '<p class="muted small">Valid source tags in MP3, WAV, M4A and FLAC are retained where supported. WAV stores text tags, not cover images. Other formats may lose metadata.</p>'+
    filePicker(true,'Select audio files')+'<div id="ap-queue"></div><div class="row">'+btn('Convert all','go')+btn('Download ZIP','zip')+btn('Clear queue','clear')+'</div>');
  toggleFormats(root);
  let files=[],outputs=[];
  ui.q('zip').disabled=true;
  function queue(){
    ui.q('queue').replaceChildren();
    files.forEach((f,i)=>{
      const d=document.createElement('div');d.className='row card';d.style.margin='.4rem 0';
      const name=document.createElement('span');name.textContent=f.name+' · '+formatSize(f.size);
      const remove=document.createElement('button');remove.type='button';remove.className='btn ghost';remove.textContent='Remove';remove.onclick=()=>{files.splice(i,1);outputs=[];ui.clear();ui.q('zip').disabled=true;queue();};
      d.append(name,remove);ui.q('queue').append(d);
    });ui.status.textContent=files.length?files.length+' file(s) ready for local processing.':'Choose files.';
  }
  bindPicker(ui,list=>{files=files.concat(list).slice(0,20);queue();});
  ui.q('clear').onclick=()=>{if(ui.q('go').disabled)return;files=[];outputs=[];ui.clear();ui.q('zip').disabled=true;queue();};
  ui.q('go').onclick=ui.busy(ui.q('go'),async()=>{
    if(!files.length)throw new Error('Choose at least one audio file.');
    ui.clear();outputs=[];ui.q('zip').disabled=true;
    const snapshot=[...files], opts=outputOptions(root), rate=ui.n('rate'),ch=ui.n('channels');
    if(opts.format==='mp3'&&rate===96000)throw new Error('MP3 output supports 32, 44.1 and 48 kHz. Select one of these rates.');
    const errors=[],names=new Set();
    for(let i=0;i<snapshot.length;i++){
      const file=snapshot[i];ui.status.textContent='Converting '+(i+1)+' of '+snapshot.length+': '+file.name;
      try{
        const {buffer,meta,rate:originalRate}=await readAudio(file);
        const desired=rate||([32000,44100,48000,88200,96000].includes(originalRate)?originalRate:buffer.sampleRate);
        const b=await convertBuffer(buffer,opts.format==='mp3'&&![32000,44100,48000].includes(desired)?44100:desired,ch);
        const blob=await renderFile(b,opts,meta);
        const prefix=cleanName(file.name);let name=prefix+'.'+opts.format,k=2;while(names.has(name))name=prefix+'-'+k+++'.'+opts.format;names.add(name);
        outputs.push({name,blob});ui.result(blob,name);
      }catch(e){errors.push(file.name+': '+e.message);}
      await pause();
    }
    ui.q('zip').disabled=!outputs.length;
    ui.status.textContent='Done: '+outputs.length+' of '+snapshot.length+' file(s).'+(errors.length?'\n'+errors.join('\n'):'');
  });
  ui.q('zip').onclick=ui.busy(ui.q('zip'),async()=>{
    if(!outputs.length)throw new Error('Convert files first.');
    ui.status.textContent='Packing converted files…';
    const blob=await zipFiles(outputs);ui.result(blob,'converted-audio.zip','Download ZIP',false);
    ui.status.textContent='ZIP ready: '+outputs.length+' files.';
  });
}
function trimmer(root,ring=false){
  let redraw=()=>{};
  const ui=contextUi(root,filePicker()+waveMarkup()+
    (ring?'<p class="muted">Create a ringtone up to 40 seconds. iPhone M4R export is offered only when an AAC/MP4 recorder is supported.</p>':select('Selection mode','ap-mode',[['keep','Keep selected audio'],['remove','Remove selected audio']],'keep'))+
    '<div class="row">'+num('Start (seconds)','ap-start',0,0,1800,.001)+num('End (seconds)','ap-end',0,0,1800,.001)+'</div>'+
    '<div class="row">'+num('Fade in (seconds)','ap-fi',ring ? .4 : 0,0,20,.1)+num('Fade out (seconds)','ap-fo',ring ? .5 : 0,0,20,.1)+'</div>'+
    formats('mp3',false,true)+(ring?'<p class="muted small" id="ap-aac-note"></p>':'')+'<div class="row">'+btn('Preview selection','preview')+btn(ring?'Create ringtone':'Export trimmed audio','go')+'</div><div id="ap-preview-wrap" hidden><p>Preview of the processed selection</p><audio id="ap-selection-preview" controls preload="metadata"></audio></div>');
  const get=selectedAudio(root,ui,d=>{ui.q('start').value='0';ui.q('end').value=Math.min(d.buffer.duration,ring?40:d.buffer.duration).toFixed(3);redraw();});
  redraw=attachSelection(ui,get,ring);
  let aacType=null;
  if(ring&&window.MediaRecorder) aacType=['audio/mp4;codecs=mp4a.40.2','audio/mp4; codecs=mp4a.40.2'].find(t=>MediaRecorder.isTypeSupported(t))||null;
  if(ring){
    if(aacType){const o=document.createElement('option');o.value='m4r';o.textContent='M4R — iPhone (AAC/MP4)';ui.q('format').append(o);}
    ui.q('aac-note').textContent=aacType?'M4R uses a real-time AAC recorder; its export can take as long as the clip.':'This browser cannot export AAC/MP4. MP3 and WAV remain available instead.';
  }
  toggleFormats(root);
  let previewUrl;
  function selection(){
    const d=get(),s=ui.n('start'),e=ui.n('end');
    if(!Number.isFinite(s)||!Number.isFinite(e)||s<0||e>d.buffer.duration+.001||e<=s)throw new Error('Enter a valid start and end within the source duration.');
    if(ring&&e-s>40.001)throw new Error('A ringtone must be no longer than 40 seconds.');
    return {data:d,buffer:cutBuffer(d.buffer,s,e,!ring&&ui.q('mode').value==='remove',ui.n('fi'),ui.n('fo'))};
  }
  ui.q('preview').onclick=ui.busy(ui.q('preview'),async()=>{
    const {buffer}=selection();
    if(previewUrl)URL.revokeObjectURL(previewUrl);
    previewUrl=URL.createObjectURL(encodeWav(buffer));
    ui.q('preview-wrap').hidden=false;ui.q('preview').textContent='Refresh preview';
    // Offline WAV preview is representative of the selected samples and fades.
    ui.q('preview-wrap').querySelector('audio').src=previewUrl;
    ui.status.textContent='Preview ready · '+clock(buffer.duration);
  });
  ui.q('go').onclick=ui.busy(ui.q('go'),async()=>{
    const {data,buffer}=selection(),opts=outputOptions(root);
    ui.clear();ui.status.textContent='Preparing '+(ring?'ringtone':'trimmed file')+'…';
    const blob=opts.format==='m4r'?await recordM4r(buffer,aacType):await renderFile(buffer,opts,data.meta);
    ui.result(blob,cleanName(data.file.name)+(ring?'-ringtone':'-trimmed')+'.'+opts.format);
    ui.status.textContent='Ready · '+clock(buffer.duration)+' · '+formatSize(blob.size);
  });
  window.addEventListener('pagehide',()=>{if(previewUrl)URL.revokeObjectURL(previewUrl);},{once:true});
}
async function recordM4r(b,mimeType){
  if(!mimeType)throw new Error('AAC/MP4 export is unavailable in this browser.');
  const c=audioContext();await c.resume();const source=c.createBufferSource(),dest=c.createMediaStreamDestination();
  source.buffer=b;source.connect(dest);
  return new Promise((resolve,reject)=>{
    let recorder,chunks=[];
    try{recorder=new MediaRecorder(dest.stream,{mimeType,audioBitsPerSecond:128000});}
    catch(e){reject(new Error('AAC recorder could not start. Try MP3.'));return;}
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    recorder.onerror=()=>reject(new Error('AAC recorder failed.'));
    recorder.onstop=async()=>{
      source.disconnect();dest.disconnect();dest.stream.getTracks().forEach(t=>t.stop());
      const blob=new Blob(chunks,{type:'audio/mp4'});
      const header=new Uint8Array(await blob.slice(0,12).arrayBuffer());
      if(header.length<12||ascii(header,4,4)!=='ftyp'){reject(new Error('The recorder did not create a valid MP4 container. Try MP3.'));return;}
      resolve(blob);
    };
    source.onended=()=>{if(recorder.state==='recording')recorder.stop();};
    recorder.start();source.start();
  });
}
function normalization(root){
  const ui=contextUi(root,filePicker()+waveMarkup()+
    '<div class="card" style="margin-top:1rem"><strong>Measurements</strong><p id="ap-metrics" class="muted">Load a file to measure it.</p></div>'+
    select('Normalization method','ap-mode',[['lufs','Integrated loudness (LUFS estimate)'],['peak','Sample peak (dBFS)'],['manual','Manual gain (dB)']],'lufs')+
    '<div class="row">'+select('Loudness target','ap-lufs',[[-9,'−9 LUFS'],[-12,'−12 LUFS'],[-14,'−14 LUFS'],[-16,'−16 LUFS'],[-18,'−18 LUFS'],[-23,'−23 LUFS']],-14)+num('Target sample peak (dBFS)','ap-peak',-1,-20,0,.1)+num('Manual gain (dB)','ap-manual',0,-30,24,.1)+'</div>'+
    '<p id="ap-estimate" role="status" class="muted"></p>'+formats('mp3')+'<div class="row">'+btn('Preview adjusted audio','preview')+btn('Export normalized audio','go')+'</div><audio id="ap-processed" controls preload="metadata" hidden></audio>'+
    '<p class="muted small">Gated K-weighted loudness estimate for mono/stereo; not a certified true-peak meter. Loudness mode limits the boost at the selected peak ceiling without compressing the track.</p>');
  let metrics=null,previewUrl;
  const get=selectedAudio(root,ui,d=>{
    metrics={peak:peakLevel(d.buffer),lufs:estimateLoudness(d.buffer)};
    ui.q('metrics').textContent='Integrated estimate: '+showDb(metrics.lufs)+' LUFS · Sample peak: '+showDb(db(metrics.peak))+' dBFS';update();
  });
  function setting(){
    if(!metrics)throw new Error('Load a source first.');
    const mode=ui.q('mode').value,ceiling=clamp(ui.n('peak'),-20,0);
    let amount=mode==='manual'?clamp(ui.n('manual'),-30,24):mode==='peak'?ceiling-db(metrics.peak):ui.n('lufs')-metrics.lufs;
    if(!Number.isFinite(amount))amount=0;
    const wanted=amount;if(mode==='lufs'&&metrics.peak>0)amount=Math.min(amount,ceiling-db(metrics.peak));
    return{amount,wanted};
  }
  function update(){const mode=ui.q('mode').value;ui.q('lufs').closest('label').hidden=mode!=='lufs';ui.q('peak').closest('label').hidden=mode==='manual';ui.q('manual').closest('label').hidden=mode!=='manual';
    try{const {amount,wanted}=setting(),p=db(metrics.peak)+amount;
      ui.q('estimate').textContent='Gain '+(amount>=0?'+':'')+amount.toFixed(1)+' dB · Estimated result '+showDb(metrics.lufs+amount)+' LUFS; peak '+showDb(p)+' dBFS'+(wanted!==amount?' (boost limited by peak ceiling).':p>0?' — warning: clipping is expected.':'.');
    }catch{}
  }
  for(const id of ['mode','lufs','peak','manual'])ui.q(id).addEventListener('input',update);update();toggleFormats(root);
  const process=()=>{const d=get(),{amount}=setting();return {d,amount,...applyGain(d.buffer,gain(amount))};};
  ui.q('preview').onclick=ui.busy(ui.q('preview'),async()=>{
    const {buffer,clipped}=process();if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=URL.createObjectURL(encodeWav(buffer));
    ui.q('processed').src=previewUrl;ui.q('processed').hidden=false;ui.status.textContent='Compare the original player above with the adjusted player below.'+(clipped?' '+clipped+' sample values clipped.':' No sample clipping detected.');
  });
  ui.q('go').onclick=ui.busy(ui.q('go'),async()=>{
    const {d,buffer,amount,clipped}=process(),opts=outputOptions(root);ui.clear();ui.status.textContent='Encoding adjusted audio…';
    const blob=await renderFile(buffer,opts,d.meta);ui.result(blob,cleanName(d.file.name)+'-normalized.'+opts.format);
    ui.status.textContent='Ready: '+amount.toFixed(1)+' dB gain · '+showDb(estimateLoudness(buffer))+' estimated LUFS · '+showDb(db(peakLevel(buffer)))+' dBFS.'+(clipped?' Warning: '+clipped+' clipped samples.':'');
  });window.addEventListener('pagehide',()=>{if(previewUrl)URL.revokeObjectURL(previewUrl);},{once:true});
}
function joiner(root){
  const ui=contextUi(root,filePicker(true,'Choose 2–20 audio tracks')+'<div id="ap-tracks"></div>'+
    '<div class="row">'+select('Between tracks','ap-mode',[['none','No gap'],['gap','Silence gap'],['cross','Crossfade'],['fade','Fade out/in (no overlap)']],'none')+num('Transition duration (seconds)','ap-transition',.5,0,15,.1)+'</div>'+
    '<div class="row">'+num('First fade in (seconds)','ap-fi',0,0,20,.1)+num('Last fade out (seconds)','ap-fo',0,0,20,.1)+'</div>'+
    '<label style="display:flex;gap:.6rem;align-items:center"><input id="ap-match" type="checkbox" style="width:auto"> Match estimated track loudness (peak-safe)</label>'+
    formats('mp3')+'<p class="muted small">Output can hold up to 30 minutes of audio. The first track’s supported metadata can be kept.</p><div class="row">'+btn('Join and export','go')+btn('Clear tracks','clear')+'</div>');
  toggleFormats(root);let tracks=[];const overrides=new WeakMap();
  function list(){
    ui.q('tracks').replaceChildren();
    tracks.forEach((f,i)=>{
      const wrapper=document.createElement('div');wrapper.className='card';wrapper.style.margin='.5rem 0';const d=document.createElement('div');d.className='row';
      const title=document.createElement('span');title.textContent=(i+1)+'. '+f.name+' · '+formatSize(f.size);d.append(title);
      for(const [label,act,disabled] of [['↑',()=>{[tracks[i-1],tracks[i]]=[tracks[i],tracks[i-1]];list();},i===0],['↓',()=>{[tracks[i+1],tracks[i]]=[tracks[i],tracks[i+1]];list();},i===tracks.length-1],['Remove',()=>{tracks.splice(i,1);list();},false]]){
        const b=document.createElement('button');b.type='button';b.className='btn ghost';b.textContent=label;b.setAttribute('aria-label',label==='↑'?'Move '+f.name+' up':label==='↓'?'Move '+f.name+' down':label+' '+f.name);b.disabled=disabled;b.onclick=act;d.append(b);
      }wrapper.append(d);
      if(i>0){
        const options=overrides.get(f)||{mode:'default',seconds:.5};
        const r=document.createElement('div');r.className='row';r.append(element(select('Transition before this track','join-mode-'+i,[['default','Use global setting'],['none','No gap'],['gap','Silence gap'],['cross','Crossfade'],['fade','Fade out/in'] ],options.mode)+num('Seconds','join-seconds-'+i,options.seconds,0,15,.1)));
        const m=r.querySelector('select'),v=r.querySelector('input'),sync=()=>{v.disabled=m.value==='default'||m.value==='none';overrides.set(f,{mode:m.value,seconds:clamp(Number(v.value),0,15)});};m.oninput=v.oninput=sync;sync();wrapper.append(r);
      }
      ui.q('tracks').append(wrapper);
    });
    ui.status.textContent=tracks.length+' track(s) selected.';
  }
  bindPicker(ui,f=>{tracks=tracks.concat(f).slice(0,20);list();});ui.q('clear').onclick=()=>{if(ui.q('go').disabled)return;tracks=[];ui.clear();list();};
  ui.q('go').onclick=ui.busy(ui.q('go'),async()=>{
    if(tracks.length<2)throw new Error('Select at least two audio tracks.');
    const snapshot=[...tracks],inputs=[];let total=0;ui.clear();
    for(let i=0;i<snapshot.length;i++){ui.status.textContent='Decoding '+(i+1)+' of '+snapshot.length+'…';const d=await readAudio(snapshot[i]);total+=d.buffer.duration;if(total>MAX_SECONDS)throw new Error('Total audio must be 30 minutes or less.');inputs.push(d);await pause();}
    const sr=Math.min(48000,Math.max(...inputs.map(d=>d.buffer.sampleRate))),ch=Math.min(2,Math.max(...inputs.map(d=>d.buffer.numberOfChannels)));
    const buffers=[];for(const d of inputs)buffers.push(await convertBuffer(d.buffer,sr,ch));
    if(ui.q('match').checked){
      const ls=buffers.map(estimateLoudness),finite=ls.filter(Number.isFinite),target=finite.reduce((a,b)=>a+b,0)/Math.max(1,finite.length);
      for(let i=0;i<buffers.length;i++)if(Number.isFinite(ls[i])){const p=peakLevel(buffers[i]);buffers[i]=applyGain(buffers[i],gain(Math.min(target-ls[i],p>0?-1-db(p):0)),false).buffer;}
    }
    const globalMode=ui.q('mode').value,globalSeconds=clamp(ui.n('transition'),0,15),overlap=[],modes=[],seconds=[],offsets=[0];
    for(let i=1;i<buffers.length;i++){
      const option=overrides.get(snapshot[i]);modes[i]=option&&option.mode!=='default'?option.mode:globalMode;
      seconds[i]=option&&option.mode!=='default'?option.seconds:globalSeconds;
      overlap[i]=modes[i]==='cross'?Math.min(Math.round(seconds[i]*sr),Math.floor(buffers[i-1].length/2),Math.floor(buffers[i].length/2)):0;
      offsets[i]=offsets[i-1]+buffers[i-1].length-overlap[i]+(modes[i]==='gap'?Math.round(seconds[i]*sr):0);
    }
    const length=offsets.at(-1)+buffers.at(-1).length;if(length>sr*MAX_SECONDS)throw new Error('Joined result exceeds 30 minutes.');
    let merged=make(ch,length,sr);
    for(let i=0;i<buffers.length;i++){
      const b=buffers[i],off=offsets[i],prev=overlap[i]||0,next=overlap[i+1]||0;
      const fadeIn=modes[i]==='fade'?Math.min(Math.round(seconds[i]*sr),Math.floor(b.length/2)):0,fadeOut=modes[i+1]==='fade'?Math.min(Math.round(seconds[i+1]*sr),Math.floor(b.length/2)):0;
      for(let c=0;c<ch;c++){const a=b.getChannelData(c),o=merged.getChannelData(c);for(let j=0;j<b.length;j++){
        let g=1;if(prev&&j<prev)g*=Math.sin(Math.PI*.5*j/Math.max(1,prev-1));if(next&&j>=b.length-next)g*=Math.cos(Math.PI*.5*(j-b.length+next)/Math.max(1,next-1));
        if(fadeIn&&j<fadeIn)g*=Math.sin(Math.PI*.5*j/Math.max(1,fadeIn-1));if(fadeOut&&j>=b.length-fadeOut)g*=Math.cos(Math.PI*.5*(j-b.length+fadeOut)/Math.max(1,fadeOut-1));
        o[off+j]+=a[j]*g;
      }}await pause();
    }
    fadeBuffer(merged,ui.n('fi'),ui.n('fo'));
    let note='';const p=peakLevel(merged);if(p>1){const g=gain(-.1)/p;merged=applyGain(merged,g,false).buffer;note=' Peak reduced by '+(-db(g)).toFixed(1)+' dB to avoid clipping.';}
    const opts=outputOptions(root);ui.status.textContent='Encoding joined audio…';const blob=await renderFile(merged,opts,inputs[0].meta);ui.result(blob,'joined-audio.'+opts.format);
    ui.status.textContent='Joined '+buffers.length+' tracks · '+clock(merged.duration)+'.'+note;
  });
}
async function effect(b,speed,mix,bass){
  speed=clamp(speed,.5,1.5);mix=clamp(mix,0,1);bass=clamp(bass,-12,12);
  const channels=Math.min(2,b.numberOfChannels),sr=b.sampleRate,tail=mix>0?1.8:0,length=Math.ceil((b.duration/speed+tail)*sr);
  if(length>MAX_SECONDS*sr)throw new Error('Effect output would exceed 30 minutes.');
  const c=new OfflineAudioContext(channels,length,sr),s=c.createBufferSource(),eq=c.createBiquadFilter(),dry=c.createGain();
  s.buffer=copyBuffer(b,channels);s.playbackRate.value=speed;eq.type='lowshelf';eq.frequency.value=120;eq.gain.value=bass;
  s.connect(eq);eq.connect(dry);dry.gain.value=1-mix*.4;dry.connect(c.destination);
  if(mix>0){
    const conv=c.createConvolver(),imp=c.createBuffer(channels,Math.floor(tail*sr),sr);
    let seed=1729;for(let ch=0;ch<channels;ch++){const data=imp.getChannelData(ch);for(let i=0;i<data.length;i++){seed=(Math.imul(1664525,seed)+1013904223)>>>0;data[i]=(seed/2**31-1)*Math.pow(1-i/data.length,3.5);}}
    conv.buffer=imp;const wet=c.createGain();wet.gain.value=mix*.8;eq.connect(conv);conv.connect(wet);wet.connect(c.destination);
  }
  s.start();let o=await c.startRendering();const p=peakLevel(o);if(p>1)o=applyGain(o,gain(-.1)/p,false).buffer;
  return o;
}
function slowed(root){
  const ui=contextUi(root,filePicker()+waveMarkup()+
    '<div class="row">'+btn('Slowed preset','slow')+btn('Nightcore preset','fast')+btn('Reset effects','reset')+'</div>'+
    '<div class="row">'+num('Playback speed (1 = original)','ap-speed',.8,.5,1.5,.01)+num('Reverb amount (%)','ap-reverb',25,0,80,1)+num('Bass adjustment (dB)','ap-bass',0,-12,12,.5)+'</div>'+
    '<p class="muted small">Speed also changes pitch. Reverb adds a short tail; processing keeps sample peaks within the playable range.</p>'+
    formats('mp3')+'<div class="row">'+btn('Preview effects','preview')+btn('Export audio','go')+'</div><audio id="ap-processed" controls preload="metadata" hidden></audio>');
  const get=selectedAudio(root,ui,d=>ui.q('time').textContent='Original duration: '+clock(d.buffer.duration));
  toggleFormats(root);
  const preset=(s,r,b)=>()=>{ui.q('speed').value=s;ui.q('reverb').value=r;ui.q('bass').value=b;};
  ui.q('slow').onclick=preset(.8,25,1.5);ui.q('fast').onclick=preset(1.25,10,0);ui.q('reset').onclick=preset(1,0,0);
  let previewUrl;
  const render=async()=>effect(get().buffer,ui.n('speed'),ui.n('reverb')/100,ui.n('bass'));
  ui.q('preview').onclick=ui.busy(ui.q('preview'),async()=>{ui.status.textContent='Rendering preview…';const b=await render();if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=URL.createObjectURL(encodeWav(b));ui.q('processed').src=previewUrl;ui.q('processed').hidden=false;ui.status.textContent='Preview ready · '+clock(b.duration);});
  ui.q('go').onclick=ui.busy(ui.q('go'),async()=>{const d=get();ui.clear();ui.status.textContent='Rendering effects…';const b=await render(),opts=outputOptions(root),blob=await renderFile(b,opts,d.meta);ui.result(blob,cleanName(d.file.name)+'-effects.'+opts.format);ui.status.textContent='Ready · '+clock(b.duration)+' · '+showDb(db(peakLevel(b)))+' dBFS peak.';});
  window.addEventListener('pagehide',()=>{if(previewUrl)URL.revokeObjectURL(previewUrl);},{once:true});
}
export function mountAudioProcessing(root,type,_helpers){
  if(!SUPPORTED.has(type))return false;
  if(type==='convert'||type==='convertwav'||type==='bitrate')converter(root,type);
  else if(type==='trim'||type==='ringtone')trimmer(root,type==='ringtone');
  else if(type==='normalize-audio')normalization(root);
  else if(type==='join')joiner(root);
  else if(type==='slowed')slowed(root);
  return true;
}
