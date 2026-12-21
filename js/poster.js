import {icon} from './icons.js?v=poster1';
import {topology,fit,clamp} from './geometry.js';
import {camera,projectLines,paint,setup,pointPreview} from './render.js';
import {load} from './studio.js?v=poster1';

const $=id=>document.getElementById(id);
const sampleImage=name=>'assets/samples/'+name;

function mountRoof(){
  const knob=$('lift'),svg=document.querySelector('.roof'),layer=$('roofLayer');
  const lines=[...svg.querySelectorAll('.leaders line')];
  let lift=60,drag=null;
  // In an orthographic view, translation along Z projects to a vertical offset.
  function setLift(value){
    lift=clamp(Math.round(value),0,100);
    const dy=lift*2.60;
    layer.setAttribute('transform','translate(0 '+(-dy)+')');
    for(const line of lines)line.setAttribute('y2',line.y1.baseVal.value-dy);
    knob.style.top=(lines[1].y2.baseVal.value/10)+'%';
    knob.setAttribute('aria-valuenow',String(lift));
    knob.setAttribute('aria-valuetext',lift?lift+'% raised':'Closed');
  }
  function down(e){
    if(drag||e.button!==0)return;
    knob.focus({preventScroll:true});
    e.currentTarget.setPointerCapture(e.pointerId);
    drag={y:e.clientY,initial:lift,id:e.pointerId,changed:false};
  }
  function move(e){
    if(drag?.id!==e.pointerId)return;
    const dy=drag.y-e.clientY;
    if(Math.abs(dy)>2)drag.changed=true;
    if(drag.changed)setLift(drag.initial+dy*1000/svg.getBoundingClientRect().height/2.60);
  }
  function up(e){
    if(drag?.id!==e.pointerId)return;
    if(!drag.changed&&e.type==='pointerup')setLift(lift>=50?0:75);
    drag=null;
  }
  for(const el of [knob,layer]){
    el.onpointerdown=down;el.onpointermove=move;
    el.onpointerup=el.onpointercancel=el.onlostpointercapture=up;
  }
  knob.onclick=e=>{if(e.detail===0)setLift(lift>=50?0:75)};
  knob.onkeydown=e=>{
    const values={ArrowUp:lift+5,ArrowRight:lift+5,ArrowLeft:lift-5,ArrowDown:lift-5,Home:0,End:100};
    if(!(e.key in values))return;
    e.preventDefault();setLift(values[e.key]);
  };
  setLift(lift);
}

const cache=new Map();
async function getModel(record){
  if(!cache.has(record.id)){
    const data=await load(record.id);
    const source=topology(data,record.crease);
    const sketch={vertices:source.vertices,edges:source.structure};
    cache.set(record.id,{source,sketch,points:data.points});
  }
  return cache.get(record.id);
}
function draw(canvas,model,angle){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(w<1||h<1)return;
  const ctx=setup(canvas,w,h);
  const view=camera(angle),{source,sketch}=model;
  const gap=Math.max(5,Math.min(w,h)*.07);
  fit(source.frame,view,source.vertices,w,h,gap,gap);
  const scene=projectLines(model,view,w,h);
  const groups=[[],[]],low=source.frame.lo[2],limit=low+(source.frame.hi[2]-low)*.57;
  for(const line of scene.visible){
    const edge=sketch.edges[line.i];
    groups[+edge.every(i=>source.vertices[i][2]>=limit)].push(line);
  }
  const weight=w>245?1.9:w>145?1.46:1.22;
  for(let i=0;i<2;i++)paint(ctx,{visible:groups[i]},{color:i?'#008d81':'#123348',weight});
}

function comparison(records,id,dialog){
  const modal=$('modal');
  dialog('Image to sketch',
    '<div class="compare">'+
      '<div class="side-by-side">'+
      '<figure><div class="plate"><img id="original" alt=""><canvas hidden id="obsPoints" aria-label="Partial point cloud"></canvas></div><figcaption><span id="observationLabel"></span><button hidden id="showInput"></button></figcaption></figure>'+
      '<figure><div class="plate"><canvas id="comparison" tabindex="0" aria-label="3D line sketch. Drag or use the arrow keys to rotate."></canvas><span id="compareLoading" role="status"></span><span id="rotateHint">Drag to rotate</span></div>'+
      '<figcaption><span id="sketchLabel"></span><button id="refit">'+icon('reset')+' Reset view</button></figcaption></figure></div>'+
      '<div class="comparison-nav"><button id="previous" aria-label="Previous image">'+icon('left')+'</button>'+
      '<span id="compareIndex" aria-live="polite"></span><button id="next" aria-label="Next image">'+icon('right')+'</button></div>'+
      '<div class="contact-strip" aria-label="Image studies"></div></div>');
  const strip=modal.querySelector('.contact-strip'),canvas=$('comparison');
  let k=0,model,version=0,angle,drag=null,frame=0;
  function render(){
    if(frame)return;
    frame=requestAnimationFrame(()=>{frame=0;if(model)draw(canvas,model,angle)});
  }
  const observer=new ResizeObserver(render);observer.observe(canvas);
  function orbit(dx,dy){
    $('rotateHint').hidden=true;
    angle=[angle[0]+dx,clamp(angle[1]+dy,-85,85)];
    render();
  }
  async function show(i){
    const run=++version;
    k=(i+records.length)%records.length;
    const rec=records[k];
    model=null;drag=null;angle=rec.view;
    $('dialogTitle').textContent=rec.name;
    $('rotateHint').hidden=false;
    $('obsPoints').hidden=true;
    $('original').hidden=false;
    $('showInput').hidden=true;
    $('original').src=sampleImage(rec.image);
    $('original').alt=rec.name+' overhead view';
    $('observationLabel').textContent=rec.id==='prior-3'?'Overhead image':'Aerial image';
    $('sketchLabel').textContent=rec.source==='Reference'?'Reference sketch':'Any2Building sketch';
    $('compareIndex').textContent=(k+1)+' / '+records.length;
    [...strip.children].forEach((b,j)=>b.setAttribute('aria-pressed',String(k===j)));
    strip.children[k].scrollIntoView({block:'nearest',inline:'nearest'});
    canvas.hidden=true;$('compareLoading').textContent='Loading sketch…';
    try{
      const next=await getModel(rec);
      if(run!==version)return;
      model=next;canvas.hidden=false;$('compareLoading').textContent='';render();
      if(rec.prior||model.points){
        const alt=$('showInput'),image=$('original'),cloud=$('obsPoints');
        let second=false;
        const label=rec.prior?'Show prior':'Show points';
        alt.hidden=false;alt.textContent=label;
        alt.onclick=()=>{
          second=!second;
          alt.textContent=second?'Show image':label;
          $('observationLabel').textContent=second?(rec.prior?'Geometric prior':'Point cloud'):(rec.id==='prior-3'?'Overhead image':'Aerial image');
          if(rec.prior){
            image.src=sampleImage(second?rec.prior:rec.image);
            image.alt=rec.name+(second?' geometric prior':' overhead view');
          }else{
            image.hidden=second;cloud.hidden=!second;
            if(second)pointPreview(cloud,model.points,rec.view);
          }
        };
      }
    }catch{if(run===version)$('compareLoading').textContent='Sketch unavailable. Select the image to retry.'}
  }
  for(const [i,rec] of records.entries()){
    const btn=document.createElement('button'),img=new Image();
    btn.title=rec.name;btn.setAttribute('aria-label','Show '+rec.name);
    btn.onclick=()=>show(i);
    img.src=sampleImage(rec.image);img.alt='';
    btn.append(img);strip.append(btn);
  }
  canvas.onpointerdown=e=>{
    if(e.button||drag)return;
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};
  };
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    orbit((e.clientX-drag.x)*.45,(e.clientY-drag.y)*.45);
    drag.x=e.clientX;drag.y=e.clientY;
  };
  canvas.onlostpointercapture=()=>{drag=null};
  $('previous').onclick=()=>show(k-1);$('next').onclick=()=>show(k+1);
  $('refit').onclick=()=>{angle=records[k].view;render()};
  function keys(e){
    if(!e.key.startsWith('Arrow'))return;
    const x=+(e.key==='ArrowRight')-+(e.key==='ArrowLeft');
    const y=+(e.key==='ArrowUp')-+(e.key==='ArrowDown');
    if(e.target!==canvas&&!x)return;
    e.preventDefault();
    if(e.target===canvas)orbit(x*10,y*8);
    else show(k+x);
  }
  modal.addEventListener('keydown',keys);
  modal.addEventListener('close',()=>{
    version++;observer.disconnect();cancelAnimationFrame(frame);
    modal.removeEventListener('keydown',keys);
    strip.closest('.compare')?.remove();
  },{once:true});
  show(Math.max(0,records.findIndex(r=>r.id===id)));
}

export function mountPoster(dialog){
  mountRoof();
  const buttons=[...document.querySelectorAll('.pair')];
  const picks=buttons.map(b=>b.dataset.example);
  let catalog=null;
  function studies(){
    if(!catalog)catalog=load('catalog').then(records=>{
      const rank=r=>picks.includes(r.id)?picks.indexOf(r.id):picks.length;
      return records.filter(r=>r.image).sort((a,b)=>rank(a)-rank(b));
    }).catch(error=>{catalog=null;throw error});
    return catalog;
  }
  async function open(id){
    try{
      const list=await studies();
      if(!$('poster').hidden)comparison(list,id,dialog);
    }catch{dialog('Image studies','<p>Could not load the examples. Check the connection and try again.</p>')}
  }
  $('viewAll').onclick=()=>open(picks[0]);
  for(const btn of buttons){
    const id=btn.dataset.example;
    btn.onclick=()=>open(id);
    studies().then(list=>getModel(list.find(r=>r.id===id)).then(model=>{
      const canvas=btn.querySelector('canvas');
      const rec=list.find(r=>r.id===id);
      new ResizeObserver(()=>draw(canvas,model,rec.view)).observe(canvas);
    })).catch(()=>btn.classList.add('unavailable'));
  }
}
