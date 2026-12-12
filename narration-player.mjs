export const names = Object.freeze({gabriel:'Gabriel',nora:'Nora',camille:'Camille'});
export const ids = Object.freeze(Object.keys(names));

export function readManifest(raw, {base, origins=[], expectedParagraphs}) {
  if (raw?.version !== 1 || raw.book !== 'scribe-anubis' || !Array.isArray(raw.chapters)) throw Error('Manifest incompatible');
  const sections = new Map(), duplicated = new Set(), allowed = new Set([new URL(base).origin,...origins]);
  for (const chapter of raw.chapters) {
    if (!Number.isInteger(chapter?.section) || chapter.section<0 || typeof chapter.title!=='string' || !chapter.title.trim()) continue;
    if (sections.has(chapter.section)||duplicated.has(chapter.section)) { sections.delete(chapter.section); duplicated.add(chapter.section); continue; }
    try {
      const voices = {}, expected = expectedParagraphs(chapter.section);
      if(!Array.isArray(expected)||!expected.length)throw Error();
      for (const id of ids) {
        const t=chapter.voices?.[id], u=new URL(t.url,base);
        if (!allowed.has(u.origin)||u.protocol!=='https:'&&u.origin!==new URL(base).origin||u.username||u.password||!Number.isFinite(t.duration)||t.duration<=0||!Array.isArray(t.cues)||!t.cues.length) throw Error();
        const cues=t.cues.map(({paragraph,time},i)=>{
          const prev=t.cues[i-1];
          if (!Number.isInteger(paragraph)||paragraph<0||expected[i]!==paragraph||!Number.isFinite(time)||time<0||time>=t.duration||(prev&&(prev.paragraph>=paragraph||prev.time>=time))||(!i&&time!==0))throw Error();
          return {paragraph,time};
        });
        if(expected.length!==cues.length) throw Error();
        voices[id]={url:u.href,duration:t.duration,cues};
      }
      if(new Set(ids.map(id=>voices[id].url)).size!==ids.length) throw Error();
      sections.set(chapter.section, {section:chapter.section,title:chapter.title.trim(),voices});
    } catch { /* An incomplete chapter must not replace the live reader. */ }
  }
  return sections;
}

export function cueAt(cues, value, key) {
  let lo=0, hi=cues.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(cues[mid][key]<=value)lo=mid+1;else hi=mid;}
  return cues[Math.max(0,lo-1)];
}

export function setupPlayer({player, chapters, currentAnchor, syncAnchor, clearAnchor, onStatus, onSelection, initialVoice}) {
  let section=null, voice=ids.includes(initialVoice)?initialVoice:ids[0], loaded=null, last=null, generation=0, pending=null, requestedPlay=false, requestedParagraph=0;
  function reset(){
    generation++;
    pending?.();
    pending=null;
    player.pause();
    last=null;
    loaded=null;
    clearAnchor();
  }
  function report(){onSelection({section,voice});}
  function select(nextSection, nextVoice, paragraph=0, play=false) {
    const track=chapters.get(nextSection)?.voices[nextVoice];
    if(!track)return false;
    reset();
    section=nextSection;voice=nextVoice;report();
    const epoch=generation;
    requestedPlay=play;
    requestedParagraph=paragraph;
    const pos=cueAt(track.cues,paragraph,'paragraph');
    const onData=()=>{
      if(epoch!==generation||player.currentSrc!==track.url)return;
      detach();
      if(!Number.isFinite(player.duration)||Math.abs(player.duration-track.duration)>Math.max(.5,track.duration*.01)){
        onStatus('La piste ne correspond pas à cette édition.');player.pause();return;
      }
      loaded=track;
      player.currentTime=Math.min(pos.time,player.duration-.05);
      onStatus('');
      if(play)requestPlay(epoch);
    };
    const onError=()=>{if(epoch===generation){detach();onStatus('Piste indisponible. Réessaie dans un instant.');}};
    function detach(){player.removeEventListener('loadedmetadata',onData);player.removeEventListener('error',onError);if(epoch===generation)pending=null;}
    pending=detach;
    player.addEventListener('loadedmetadata',onData);
    player.addEventListener('error',onError);
    player.src=track.url;player.load();
    if(player.readyState>=1)onData();
    return true;
  }
  async function requestPlay(epoch=generation) {
    try{await player.play();}
    catch{if(epoch===generation)onStatus('Appuie sur Lecture pour démarrer la piste.');}
  }
  function onTick(){
    if(!loaded||player.paused||!Number.isFinite(player.currentTime))return;
    if(player.currentSrc!==loaded.url)return;
    const cue=cueAt(loaded.cues,player.currentTime,'time');
    if(cue.paragraph!==last){last=cue.paragraph;syncAnchor(section,cue.paragraph);}
  }
  function onEnded(){
    if(loaded&&player.currentSrc===loaded.url&&chapters.has(section+1))select(section+1,voice,0,true);
  }
  player.addEventListener('timeupdate',onTick);
  player.addEventListener('seeked',onTick);
  player.addEventListener('play',onTick);
  player.addEventListener('ended',onEnded);
  return {
    selectSection(nextSection){return select(nextSection,voice,0,false);},
    selectVoice(nextVoice){return section!==null&&ids.includes(nextVoice)&&select(section,nextVoice,loaded?cueAt(loaded.cues,player.currentTime,'time').paragraph:requestedParagraph,!player.paused||Boolean(pending&&requestedPlay));},
    playFromCurrent(){const [s,p]=currentAnchor().split('-').map(Number);return select(s,voice,p,true);},
    stop(){reset();section=null;player.removeAttribute('src');player.load();report();},
    get section(){return section;}, get voice(){return voice;}
  };
}
