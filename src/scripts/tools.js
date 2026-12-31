import {enhance} from './workbench.js';
import {mountPromptLyrics} from './prompt-lyrics.js';
import {mountAudioProcessing} from './audio-processing.js';
import {mountAnalysisTools} from './analysis-tools.js';
import {mountVideoTools} from './video-tools.js';
import {mountInspectTools} from './inspect-tools.js';
const root=document.querySelector('#tool');
if(root){
 const type=root.dataset.type;
 try{
  const mounted=[mountPromptLyrics,mountAudioProcessing,mountAnalysisTools,mountVideoTools,mountInspectTools].some(mount=>mount(root,type,{}));
  if(!mounted)throw new Error('Tool type is not available');
  enhance(root,{base:root.dataset.base,slug:root.dataset.slug});
 }catch(error){root.replaceChildren();const p=document.createElement('p');p.setAttribute('role','alert');p.textContent='Unable to initialize this tool: '+error.message;root.appendChild(p);console.error(error)}
}
