import tools from './tools.json';
const bySlug = Object.fromEntries(tools.map(tool => [tool.slug, tool]));
const groups = [
 {key:'prompt',name:'Prompts & Styles',hubName:'Style prompts',icon:'✦',description:'Build, trim and vary your Style prompts.',slugs:['builder','cleaner','exclude','random']},
 {key:'audio',name:'Audio & Tags',hubName:'Audio, tempo & tags',icon:'▥',description:'Convert, cut, level and tag your own audio; find tempo and key.',slugs:['audio-trimmer','slowed-reverb','spectrogram-viewer','lufs-meter','distribution-checker','canvas-video-maker','audio-normalizer','mp3-tag-editor','mp3-bitrate-converter','audio-converter','audio-joiner','ringtone-maker','cover-art-resizer','m4a-to-mp3','wav-to-mp3','mp3-to-wav','bpm-key-finder','tap-bpm']},
 {key:'lyrics',name:'Lyrics, subtitles & video',hubName:'Lyrics & video',icon:'≋',description:'Compare drafts, fix section tags, synchronize lines and make lyric videos.',slugs:['lyrics-mv','lyrics-timestamp','diff','formatter','normalize','lyrics-tag-remover','song-description-generator','rhyme-syllable-checker','timing','lrc-to-srt','srt-to-lrc','lrc-to-txt']},
 {key:'inspect',name:'Inspect',hubName:'Public song details',icon:'⌕',description:'Inspect local audio and metadata you have permission to access.',slugs:['parser','profile-downloader']}
];
export default groups.map(g=>({...g,tools:g.slugs.map(slug=>bySlug[slug]).filter(Boolean)}));
