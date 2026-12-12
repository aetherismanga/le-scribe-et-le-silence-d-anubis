import {readFile,writeFile} from 'node:fs/promises';
import {ids} from './narration-player.mjs';
export function pack(raw){
  if(!Array.isArray(raw?.tracks))throw Error('Missing tracks');
  const chapters=new Map();
  for(const t of raw.tracks){
    if(!ids.includes(t.voice)||!Array.isArray(t.cues)||!t.cues.length||!Number.isFinite(t.duration)||t.duration<=0||typeof t.url!=='string'||!t.url)throw Error('Invalid track');
    const arr=t.cues.map(([anchor,time])=>{
      const match=/^(\d+)-(\d+)$/.exec(anchor);
      if(!match||!Number.isFinite(time))throw Error('Invalid cue');
      return {section:Number(match[1]),paragraph:Number(match[2]),time};
    });
    const section=arr[0].section;
    if((t.section!==undefined&&section!==t.section)||arr.some(a=>a.section!==section))throw Error('Cannot cross Anubis chapters');
    const title=t.title??(section<2?'Section '+section:'Chapitre '+(section-1));
    const chapter=chapters.get(section)??{section,title,voices:{}};
    if(chapter.voices[t.voice])throw Error('Duplicate voice track');
    chapter.voices[t.voice]={url:t.url,duration:t.duration,cues:arr.map(({paragraph,time})=>({paragraph,time}))};
    chapters.set(section,chapter);
  }
  for(const chapter of chapters.values())if(ids.some(id=>!chapter.voices[id]))throw Error('Incomplete chapter '+chapter.section);
  return {version:1,book:'scribe-anubis',chapters:[...chapters.values()].sort((a,b)=>a.section-b.section)};
}
if(process.argv[1]?.endsWith('pack-narration.mjs')){
  const [input,output]=process.argv.slice(2);
  if(!input||!output)throw Error('Usage: node pack-narration.mjs input.json manifest.json');
  await writeFile(output,JSON.stringify(pack(JSON.parse(await readFile(input,'utf8'))),null,2)+'\n');
}
