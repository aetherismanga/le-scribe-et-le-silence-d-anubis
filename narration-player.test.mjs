import test from 'node:test';
import assert from 'node:assert/strict';
import {ids,readManifest,setupPlayer} from './narration-player.mjs';
import {pack} from './pack-narration.mjs';

// Metadata of three short non-vocal tone fixtures. No narrator samples required.
const base='https://example.test/audio/narration-manifest.v1.json';
const raw={tracks:[3,4].flatMap(section=>ids.map((voice,i)=>({
  section,title:'Chapter '+section,voice,url:section+'-'+voice+'.wav',duration:2,
  cues:[[section+'-0',0],[section+'-4',.5+i*.2]]
})))};
const opts={base,expectedParagraphs:s=>s===3||s===4?[0,4]:[]};
class AudioDouble extends EventTarget{
  src='';currentSrc='';currentTime=0;duration=2;paused=true;readyState=0;
  signal(name){this.dispatchEvent(new Event(name));}
  load(){this.currentSrc=this.src;this.currentTime=0;this.readyState=0;}
  metadata(d=2){this.duration=d;this.readyState=1;this.signal('loadedmetadata');}
  pause(){this.paused=true;}
  async play(){this.paused=false;this.signal('play');}
  removeAttribute(){this.src='';}
}
test('pack preserves canonical anchors and completeness',()=>{
  const result=pack(raw);
  assert.deepEqual(result.chapters[0].voices.camille.cues,[{paragraph:0,time:0},{paragraph:4,time:.9}]);
  assert.throws(()=>pack({tracks:[raw.tracks[0]]}),/Incomplete/);
  const mismatch=structuredClone(raw);mismatch.tracks[0].cues[0][0]='4-0';assert.throws(()=>pack(mismatch),/cross/);
});
test('manifest rejects missing coverage, unknown origin and duplicates; preserves eligible chapters',()=>{
  const good=pack(raw);
  assert.deepEqual([...readManifest(good,opts).keys()],[3,4]);
  const missing=structuredClone(good);missing.chapters[0].voices.nora.cues.pop();assert.deepEqual([...readManifest(missing,opts).keys()],[4]);
  const unsafe=structuredClone(good);unsafe.chapters[1].voices.gabriel.url='https://unlisted.test/track.wav';assert.deepEqual([...readManifest(unsafe,opts).keys()],[3]);
  const dup=structuredClone(good);dup.chapters.push(dup.chapters[0]);assert.deepEqual([...readManifest(dup,opts).keys()],[4]);
  const mediaDup=structuredClone(good);mediaDup.chapters[0].voices.nora.url=mediaDup.chapters[0].voices.camille.url;assert.deepEqual([...readManifest(mediaDup,opts).keys()],[4]);
});
function harness(){
  const player=new AudioDouble(), synced=[], statuses=[], selection=[];
  const controller=setupPlayer({player,chapters:readManifest(pack(raw),opts),currentAnchor:()=>'3-4',
    syncAnchor:(...args)=>synced.push(args), clearAnchor:()=>{},onStatus:m=>statuses.push(m),onSelection:s=>selection.push(s)});
  return {player,controller,synced,statuses,selection};
}
test('from page, semantic voice switching and sequential next chapter',()=>{
  const {player,controller,synced}=harness();
  assert.ok(controller.playFromCurrent());
  player.metadata();
  assert.equal(player.currentTime,.5);
  assert.deepEqual(synced.at(-1),[3,4]);
  assert.ok(controller.selectVoice('camille'));
  player.metadata();
  assert.equal(player.currentTime,.9);
  assert.equal(player.paused,false);
  assert.deepEqual(synced.at(-1),[3,4]);
  player.signal('ended');
  player.metadata();
  assert.deepEqual(synced.at(-1),[4,0]);
  player.signal('ended');
  assert.equal(controller.section,4);
});
test('duration mismatch never syncs and rapid pending selections can be stopped',()=>{
  const {player,controller,statuses,synced}=harness();
  controller.selectSection(3);controller.selectVoice('nora');controller.selectVoice('camille');player.metadata(12);
  assert.match(statuses.at(-1),/édition/);
  assert.deepEqual(synced,[]);
  controller.selectSection(4);controller.stop();player.metadata();
  assert.equal(player.src,'');
  assert.equal(controller.section,null);
});
test('rapid voice changes keep the intended paragraph and playing state',()=>{
  const {player,controller,synced}=harness();
  controller.playFromCurrent();
  controller.selectVoice('nora');
  controller.selectVoice('camille');
  player.metadata();
  assert.equal(player.currentTime,.9);
  assert.equal(player.paused,false);
  assert.deepEqual(synced.at(-1),[3,4]);
});
