// Run with Node 22. No build or package installation is needed.
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import {parseFile,topology,key,compact,fit,occlusion} from '../js/geometry.js';
import {camera,projectLines,svgText} from '../js/render.js';

const points = 'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\n';
for (const faces of [
  'f 1 2 3\nf 1 3 4', 'f 1 2 3\nf 4 3 1', 'f -4 -3 -2 -1',
  'v 1 1 0\nf 1/1 2/2 3/3\nf 1 5 4'
]) {
  const s=topology(parseFile(points+faces,false));
  assert.equal(s.structure.length,4);
  assert.equal(s.triangles.length,2);
  assert(!s.structure.some(e=>key(...e)==='0:2'));
}
// A near-reversal at a sharp folded edge should not disappear.
const folded=topology(parseFile(points+'v 1 0.02 0.01\nf 1 2 3\nf 3 5 1',false));
assert(folded.structure.some(e=>key(...e)==='0:2'));
assert.throws(()=>parseFile('v 0 0 0\nv 1 1 1\nl 1 3',false));

const clip=occlusion([[0,1,2]],[[20,20,2],[80,20,2],[50,80,2]],.0001,100,100);
const spans=clip([0,40,0],[100,40,0]);
assert.equal(spans.length,2);
assert(Math.abs(spans[0][1]-.3)<1e-6 && Math.abs(spans[1][0]-.7)<1e-6);
assert.deepEqual(clip([0,40,4],[100,40,4]),[[0,1]]);

const folder=new URL('../assets/samples/',import.meta.url);
const read=async id=>JSON.parse(await readFile(new URL(id+'.json',folder),'utf8'));
const catalog=await read('catalog');
assert.equal(new Set(catalog.map(m=>m.id)).size,catalog.length);
let frames=0,total=0;
for(const entry of catalog){
  const data=await read(entry.id);
  for(const file of [entry.image,entry.prior].filter(Boolean))await access(new URL(file,folder));
  const source=topology(data,entry.crease);
  const sketch={vertices:source.vertices,edges:source.structure};
  const graph=compact(sketch);
  assert.deepEqual(Object.keys(graph),['vertices','edges']);
  const keys=new Set(graph.edges.map(e=>key(...e)));
  assert.equal(keys.size,graph.edges.length);
  assert(keys.size>0 && keys.size<=source.wire.length);
  const roundTrip=topology(parseFile(JSON.stringify(graph),true));
  assert.equal(roundTrip.triangles.length,0);
  assert.deepEqual(roundTrip.structure,graph.edges);
  total+=keys.size;
  for(const angle of [entry.view,[0,90],[0,0],[90,0],[-120,21]]){
    for(const projection of ['ortho','persp']){
      const view={...camera(angle),projection};
      fit(source.frame,view,source.vertices,800,600,80,75);
      const scene=projectLines({source,sketch},view,800,600);
      const paths=svgText(scene,800,600,{color:'#123456',weight:1.7});
      assert.match(paths,/fill="none"/);
      assert.doesNotMatch(paths,/NaN|Infinity|<polygon|<image/);
      assert(scene.visible.length>0,entry.id);
      assert(scene.points.flat().every(Number.isFinite));
      frames++;
    }
  }
}
console.log(catalog.length+' samples, '+total+' editable edges, '+frames+' camera checks and all line-only round trips passed.');
