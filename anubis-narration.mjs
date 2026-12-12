import {ids,names,readManifest,setupPlayer} from './narration-player.mjs';

const bridge=window.tmfAnubisNarration;
const modern=document.getElementById('chapterNarration');
const legacy=document.getElementById('chapterOneAudio');
const voice=document.getElementById('fullNarrationVoice');
const chaptersSelect=document.getElementById('fullNarrationChapter');
const player=document.getElementById('fullNarrationAudio');
const status=document.getElementById('fullNarrationStatus');
const fromPage=document.getElementById('fullNarrationFromPage');
const stop=document.getElementById('fullNarrationStop');
const legacyBox=legacy?.closest('.audio-setting');
const pref='tmf-narrator-v1';
async function activate(){
  const url=new URL('./audio/narration-manifest.v1.json',import.meta.url);
  const response=await fetch(url,{cache:'no-cache'});
  if(!response.ok)return;
  // External storage origins, if later configured, must be pinned here at release.
  const allowedMediaOrigins=[];
  const data=readManifest(await response.json(),{base:url.href,origins:allowedMediaOrigins,expectedParagraphs:bridge.paragraphs});
  if(!data.size)return;
  let initialVoice;
  try {initialVoice=localStorage.getItem(pref);}catch{}
  const persist=id=>{try{localStorage.setItem(pref,id);}catch{}};
  const controller=setupPlayer({
    player,chapters:data,currentAnchor:bridge.current,syncAnchor:bridge.sync,clearAnchor:bridge.clear,initialVoice,
    onStatus(message){status.textContent=message;},
    onSelection(s){voice.value=s.voice;if(s.section!==null)chaptersSelect.value=String(s.section);}
  });
  for(const id of ids) voice.add(new Option(names[id],id));
  for(const [section,{title}] of Array.from(data.entries()).sort(([a],[b])=>a-b)) chaptersSelect.add(new Option(title,String(section)));
  const current=Number(bridge.current().split('-')[0]);
  controller.selectSection(data.has(current)?current:Number(chaptersSelect.options[0].value));
  voice.addEventListener('change',()=>{if(controller.selectVoice(voice.value))persist(voice.value);});
  chaptersSelect.addEventListener('change',()=>controller.selectSection(Number(chaptersSelect.value)));
  fromPage.addEventListener('click',()=>{if(!controller.playFromCurrent())status.textContent='Ce chapitre n’est pas encore disponible en narration de synthèse.';});
  stop.addEventListener('click',()=>{controller.stop();controller.selectSection(Number(chaptersSelect.value));});
  legacy?.addEventListener('play',()=>player.pause());
  player.addEventListener('play',()=>legacy?.pause());
  if(data.has(2)&&legacyBox){legacy.pause();legacyBox.hidden=true;}
  modern.hidden=false;
}
if(bridge&&modern&&legacy&&voice&&chaptersSelect&&player){
  let attempted=false;
  for(const id of ['audioBtn','fsAudioToggle'])document.getElementById(id)?.addEventListener('click',()=>{
    if(attempted)return;
    attempted=true;
    activate().catch(()=>{ /* Keep the original chapter I player. */ });
  });
}
