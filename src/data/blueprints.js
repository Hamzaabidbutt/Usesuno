// Starting points for the song blueprint. Tempo and form are common habits of each style, not rules.
const G = (id, name, bpm, key, core, drums, vocal, mix, avoid, form) => ({ id, name, bpm, key, core, drums, vocal, mix, avoid, form });
const POP = 'intro:4 verse:8 pre:4 chorus:8 verse:8 pre:4 chorus:8 bridge:8 chorus:8 outro:4';
const BALLAD = 'intro:4 verse:8 verse:8 chorus:8 verse:8 chorus:8 bridge:4 chorus:8 outro:4';
const RAP = 'intro:4 hook:8 verse:16 hook:8 verse:16 hook:8 outro:4';
const CLUB = 'intro:16 build:8 drop:16 break:8 build:8 drop:16 outro:8';
export default [
  G('pop', 'Pop', 112, 'C major', 'modern pop, rubbery synth bass, bright keys', 'tight drums with a clap on the backbeat', 'confident clear lead', 'polished, vocal upfront, wide chorus', 'screaming, distorted guitar', POP),
  G('indie', 'Indie pop', 104, 'A major', 'indie pop, jangly guitar, warm bass', 'loose live drums', 'casual airy lead', 'warm, slightly raw', 'autotune, trap hi-hats', POP),
  G('synthwave', 'Synthwave', 100, 'F# minor', 'synthwave, analog arpeggios, soaring lead synth', 'gated snare, steady kick', 'cool distant lead', 'glossy, long reverb tails', 'acoustic guitar, banjo', POP),
  G('hiphop', 'Boom bap', 90, 'D minor', 'boom bap, dusty sampled piano, upright bass', 'swung kick and snare', 'relaxed storytelling flow', 'gritty, warm, mid-forward', 'orchestra, autotune', RAP),
  G('trap', 'Trap', 140, 'C# minor', 'trap, long 808 bass, dark bell melody', 'half-time drums with rolling hats', 'melodic rap with ad-libs', 'deep low end, crisp top', 'live band, choir', RAP),
  G('rnb', 'R&B', 84, 'Eb major', 'contemporary R&B, electric piano, deep sub bass', 'sparse behind-the-beat drums', 'smooth lead with gentle runs', 'intimate, spacious', 'distorted guitar, shouting', POP),
  G('rock', 'Rock', 128, 'E minor', 'alternative rock, crunchy guitars, driving bass', 'big live drums', 'strong raw lead', 'punchy, roomy', '808 bass, autotune', POP),
  G('folk', 'Indie folk', 92, 'G major', 'indie folk, fingerpicked acoustic guitar, soft upright bass', 'brushes and shaker', 'close intimate lead', 'natural room sound', 'synth drops, heavy drums', BALLAD),
  G('country', 'Country', 96, 'D major', 'country, acoustic strum, pedal steel', 'steady backbeat', 'warm storytelling lead with slight twang', 'clean, open', 'trap drums, synth leads', BALLAD),
  G('house', 'House', 124, 'A minor', 'melodic house, rolling bass, filtered chords', 'four-on-the-floor kick, open hats', 'airy vocal chops', 'club mix, sidechained pads', 'acoustic ballad, rock drums', CLUB),
  G('dnb', 'Drum and bass', 172, 'F minor', 'drum and bass, deep moving bass, liquid pads', 'fast breakbeat', 'floating soulful lead', 'wide, clean sub', 'slow ballad, swing', CLUB),
  G('lofi', 'Lo-fi beats', 76, 'F major', 'lo-fi hip hop, mellow Rhodes, vinyl crackle', 'soft swung drums', 'soft half-spoken lead', 'dusty, narrow top end', 'loud drop, screaming', BALLAD),
  G('cinematic', 'Cinematic', 80, 'D minor', 'cinematic orchestral, strings, French horns, piano', 'deep percussion swells', 'wordless choir', 'huge hall, wide', 'drum machine, rap', 'intro:8 theme:8 build:8 climax:16 outro:8'),
  G('afrobeats', 'Afrobeats', 106, 'B minor', 'afrobeats, bright guitar licks, log drum bass', 'syncopated percussion', 'relaxed melodic lead', 'warm, bouncy', 'heavy metal, waltz', POP),
];
export const SECTIONS = {
  intro: ['Intro', 1, 'sparse, set the motif', 0], verse: ['Verse', 2, 'close and restrained', 4], pre: ['Pre-Chorus', 3, 'building', 2],
  chorus: ['Chorus', 4, 'full and open', 4], hook: ['Hook', 4, 'catchy, repeated', 4], bridge: ['Bridge', 2, 'stripped back, new angle', 4],
  build: ['Build', 3, 'rising tension', 0], drop: ['Drop', 5, 'full energy', 0], break: ['Breakdown', 1, 'open space', 0],
  theme: ['Theme', 2, 'main melody', 0], climax: ['Climax', 5, 'everything at once', 0], outro: ['Outro', 1, 'resolve and fade', 0],
};
