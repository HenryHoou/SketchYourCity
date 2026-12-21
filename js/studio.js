import {icon} from './icons.js';
import {add,sub,mul,length3,clamp,key,segmentDistance,simplify,fit,topology,compact,parseFile} from './geometry.js';
import {camera,drawScene,thumbnail,pointPreview,projectLines,paint,svgText,marker,line} from './render.js';

const $=id=>document.getElementById(id);
const canvas=$('scene'),wrap=$('canvaswrap'),ctx=canvas.getContext('2d');
const copy=value=>structuredClone(value);
const fmt=v=>Math.abs(v)<.005?'0.00':v.toFixed(2);
const unitAxis=i=>[0,1,2].map(j=>+(i===j));
const axes='XYZ', prefix='assets/samples/';
let catalog=[],models=new Map(),entries=[],current,profile,dialog;
let group='prior',wire=false,tool='select',selection,drawStart,hover,axis=2;
let view=camera(),views={},scene,W=0,H=0,raf=0,auto=false,lastTime=0;
let gesture=null,pointers=new Map(),ticket=0,notice,previewType='image';
let savedOK=true,plane='view',lastBuildingGroup='prior';
const tools=[
  ['select','Select edge or vertex','V'],['move','Move selection','M'],
  ['draw','Connect vertices','L'],['pen','Freehand 3D stroke','P'],
  ['vertex','Select vertices','N'],['box','Box select','B'],['trash','Delete selection','Delete']
];

function toast(s){
  const el=$('toast');el.textContent=s;el.classList.add('show');
  clearTimeout(notice);notice=setTimeout(()=>el.classList.remove('show'),2600);
}

async function load(id){
  const r=await fetch(prefix+id+'.json');
  if(!r.ok)throw Error('Sample unavailable. Refresh to retry.');
  return r.json();
}
function storageKey(m){
  return 'sketch-v1:'+encodeURIComponent(profile)+':'+m.id;
}
function model(meta,data){
  const source=topology(data,meta.crease);
  const base={vertices:source.vertices,edges:source.structure};
  const m={...meta,origin:meta.source,source,base,sketch:copy(base),points:data.points,undo:[],redo:[]};
  if(!meta.local){
    try{
      const saved=localStorage.getItem(storageKey(m));
      if(saved){
        const value=JSON.parse(saved);
        if(Array.isArray(value.vertices)&&Array.isArray(value.edges)&&value.vertices.length>=source.vertices.length&&
          value.vertices.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite))&&
          value.edges.every(e=>Array.isArray(e)&&e.length===2&&e.every(i=>Number.isInteger(i)&&i>=0&&i<value.vertices.length)))
          m.sketch=value;
      }
    }catch{savedOK=false}
  }
  return m;
}
function persist(){
  const m=current;
  if(!m.local){
    try{
      if(JSON.stringify(m.sketch)===JSON.stringify(m.base))localStorage.removeItem(storageKey(m));
      else localStorage.setItem(storageKey(m),JSON.stringify(m.sketch));
      savedOK=true;
    }catch{savedOK=false;toast('Browser storage unavailable. Export to keep your sketch.')}
  }
  const row=document.querySelector('.sample.chosen canvas');
  if(row)thumbnail(row,m);
}
function snapshot(){
  const m=current;
  m.undo.push(copy(m.sketch));
  const max=Math.max(2,Math.min(64,Math.floor(150000/(m.sketch.edges.length+m.sketch.vertices.length))));
  if(m.undo.length>max)m.undo.shift();
  m.redo.length=0;
}
function changed(text){
  persist();update();if(text)toast(text);
}
function history(back){
  if(wire||!current||gesture)return;
  const past=back?current.undo:current.redo,future=back?current.redo:current.undo;
  if(!past.length)return;
  future.push(current.sketch);current.sketch=past.pop();clearSelection();
  changed(back?'Edit undone':'Edit restored');
}
function reset(){
  if(!current||wire||gesture)return;
  snapshot();current.sketch=copy(current.base);clearSelection();setView('Iso');
  selectRoof();changed('Original lines restored');
}

export async function start(name,openDialog){
  profile=name;dialog=openDialog;
  $('observation').value='prior';
  $('loading').hidden=false;
  try{
    if(!catalog.length)catalog=await load('catalog');
    if($('studio').hidden)return;
    resize();await loadGroup('prior');
  }catch{
    loadError();
  }
}
function loadError(){
  $('loading').hidden=false;
  $('loading').innerHTML='Could not load samples. <button id="retry" class="text-btn">Try again</button>';
  $('retry').onclick=()=>start(profile,dialog);
}
export function stop(){
  ticket++;setAuto(false);models.clear();entries=[];current=null;scene=null;
  pointers.clear();gesture=null;clearSelection();wire=false;tool='select';axis=2;plane='view';
  $('samples').replaceChildren();$('preview').replaceChildren();$('inspector').replaceChildren();
  $('observation').querySelector('[value=local]').disabled=true;
  $('loading').textContent='Loading sample…';closePanel();
  $('viewport').classList.remove('expanded');$('toast').classList.remove('show');
  ctx.clearRect(0,0,W,H);
}

async function loadGroup(next,pick=null){
  const id=++ticket;
  $('loading').hidden=false;$('loading').textContent='Loading samples…';
  $('observation').value=next;
  const meta=next==='local'?[...models.values()].filter(m=>m.local):catalog.filter(m=>m.group===next);
  try{
    const list=await Promise.all(meta.map(async info=>{
      if(models.has(info.id))return models.get(info.id);
      const data=await load(info.id);
      if(id!==ticket)return;
      const m=model(info,data);models.set(info.id,m);return m;
    }));
    if(id!==ticket)return;
    group=next;entries=list;
    if(!['local','block'].includes(group))lastBuildingGroup=group;
    $('blocks').textContent=group==='block'?'Buildings':'City blocks';
    $('blocks').title=group==='block'?'Return to single buildings':'Explore city blocks';
    $('sampleTitle').textContent=group==='block'?'City Blocks':group==='local'?'My Imports':'Building Samples';
    $('samples').replaceChildren();
    $('inputs').querySelector('.scroll').scrollTop=0;
    for(const item of entries){
      const b=document.createElement('button');b.className='sample';
      b.innerHTML='<canvas aria-hidden="true"></canvas><span></span>'+icon('check');
      b.querySelector('span').textContent=item.name;b.title=item.name;
      b.onclick=()=>{choose(item);closePanel()};
      $('samples').append(b);thumbnail(b.firstChild,item);
    }
    choose(pick||entries[0]);
    $('loading').hidden=true;
  }catch(err){
    if(id!==ticket)return;
    console.error(err);
    $('loading').innerHTML='Sample unavailable. <button class="text-btn" id="retry">Retry</button>';
    $('retry').onclick=()=>loadGroup(next,pick);
  }
}
function choose(item){
  setAuto(false);clearSelection();pointers.clear();gesture=null;
  current=item;tool='select';views={};scene=null;
  for(const [i,b] of [...$('samples').children].entries()){
    b.classList.toggle('chosen',item===entries[i]);
    b.setAttribute('aria-pressed',String(item===entries[i]));
  }
  previewType=item.image?'image':'points';preview();
  view=camera(item.view);view.projection=$('projection').value;
  setView('Iso');selectRoof();update();
}
function preview(){
  const m=current,area=$('preview');
  $('observationArea').hidden=!!m.local;
  if(m.local)return;
  area.replaceChildren();$('obsOptions').replaceChildren();
  const options=[['image','Image'],['prior','Prior'],['points','Points']].filter(([k])=>m[k]);
  const makeContent=()=>{
    if(previewType==='points'){
      const c=document.createElement('canvas');pointPreview(c,m.points,m.view);return c;
    }
    const img=new Image();
    img.alt=m.name+(previewType==='image'?' overhead image':' geometric prior');
    img.src=prefix+m[previewType];return img;
  };
  area.append(makeContent());area.insertAdjacentHTML('beforeend',icon('full'));
  area.onclick=()=>{dialog(m.name,'<div class="full-preview"></div>');document.querySelector('.full-preview').append(makeContent())};
  if(options.length>1)for(const [type,name] of options){
    const b=document.createElement('button');b.textContent=name;
    b.setAttribute('aria-pressed',String(type===previewType));
    b.onclick=()=>{previewType=type;preview()};$('obsOptions').append(b);
  }
  const source=document.createElement('small');
  source.textContent=m.buildings>1?m.buildings+' buildings · Reference':m.origin==='Reference'?'Reference':m.origin;
  source.title=source.textContent;$('obsOptions').append(source);
}
function style(){
  return {color:wire?'#008c84':$('color').value,weight:wire?1.12:Number($('weight').value),
    hidden:$('hiddenLines').checked,grid:$('grid').checked,pencil:!wire&&$('style').value==='pencil'};
}
function sizeFit(){
  if(!current||W<20||H<20)return;
  const horizontalTools=innerWidth<=620&&innerHeight>=480;
  const padX=horizontalTools?Math.max(20,W*.078):Math.min(112,Math.max(73,W*.133));
  const padY=horizontalTools?Math.min(H*.36,Math.max(95,H*.14)):Math.min(H*.28,Math.max(75,H*.137));
  const vs=wire?current.source.vertices:current.sketch.vertices;
  fit(current.source.frame,view,vs,W,H,padX,padY);
  if(horizontalTools)view.y+=14;
}
function setView(name){
  if(!current)return;
  setAuto(false);
  const angles={Top:[0,90],Front:[0,0],Right:[90,0],Iso:current.view};
  view={...camera(angles[name]),view:name,projection:view.projection};
  sizeFit();updateViews();schedule();
}
function switchMode(next){
  if(!current||gesture||wire===next)return;
  setAuto(false);
  if(!$('sync').checked){
    views[wire]=copy(view);view=copy(views[next]||view);
  }
  wire=next;tool='select';drawStart=null;hover=null;
  $('projection').value=view.projection;update();
}
function updateViews(){
  for(const b of $('views').children)b.setAttribute('aria-pressed',String(view.view===b.textContent));
  $('rotate').setAttribute('aria-pressed',String(auto));
  $('rotate').innerHTML=icon(auto?'pause':'rotate');
  $('rotate').title=auto?'Pause orbit':'Auto orbit';
  $('rotate').setAttribute('aria-label',$('rotate').title);
}
function setAuto(value){
  auto=value;lastTime=0;
  if(value){
    view.view='';hover=null;drawStart=null;selection=null;
    view.x=view.y=0;
    // A bounding sphere keeps every viewing angle in frame on a turntable.
    view.zoom=Math.min(view.zoom,Math.max(.25,Math.min((W-110)/Math.min(W,H),(H-125)/Math.min(W,H))))*(view.projection==='persp'?.965:1);
    update();
  }
  updateViews();schedule();
}
function resize(){
  const w=wrap.clientWidth,h=wrap.clientHeight;
  if(!w||!h)return;
  if(W&&H&&current){
    const factor=Math.min(w,h)/Math.min(W,H);
    view.x*=factor;view.y*=factor;
  }
  W=w;H=h;
  if(current&&view.view&&!gesture)sizeFit();
  schedule();
}
function schedule(){if(!raf)raf=requestAnimationFrame(render)}
function render(t){
  raf=0;
  if(!current||!W||!H)return;
  if(auto){
    if(lastTime)view.a+=Math.min(50,t-lastTime)*.00033;
    lastTime=t;schedule();
  }
  scene=drawScene(canvas,current,view,W,H,wire,style());
  if(wire)return;
  const points=scene.points,ids=selected();
  if(hover&&!gesture&&!auto){
    if(hover.kind==='vertex')marker(ctx,points[hover.i],5);
    else for(const s of scene.visible)if(s.i===hover.i)line(ctx,s.a,s.b,'#25b5a7',3);
  }
  if(tool==='vertex'||tool==='draw')for(const i of scene.nodes)marker(ctx,points[i],2.5,'#5a8390');
  if(selection?.kind==='edge'&&ids.length===2)line(ctx,points[ids[0]],points[ids[1]],'#009f91',3);
  for(const i of ids)marker(ctx,points[i],4.4);
  if(drawStart!=null)marker(ctx,points[drawStart],6);
  if(gesture?.kind==='box'){
    const {start:[x,y],last:[x2,y2]}=gesture;
    ctx.save();ctx.setLineDash([5,4]);ctx.fillStyle='#15b5a51a';ctx.strokeStyle='#009b8f';ctx.lineWidth=1.4;
    ctx.fillRect(x,y,x2-x,y2-y);ctx.strokeRect(x,y,x2-x,y2-y);ctx.restore();
  }
  if(gesture?.kind==='pen'){
    const pts=gesture.stroke;
    for(let i=1;i<pts.length;i++)line(ctx,pts[i-1],pts[i],'#009f91',style().weight);
  }
}
function selectRoof(){
  if(!current)return;
  const sc=projectLines(current,view,W,H);
  let best=-Infinity;
  for(const s of sc.visible){
    const [u,v]=current.sketch.edges[s.i];
    const a=sc.points[u],b=sc.points[v];
    if(length3(sub(a,s.a))>1||length3(sub(b,s.b))>1)continue;
    const extent=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(extent<30||Math.abs(b[0]-a[0])<extent*.65)continue;
    const score=Math.min(extent,W*.28)-.48*(a[1]+b[1])*.5;
    if(score>best){best=score;selection={kind:'edge',i:s.i}}
  }
}
function clearSelection(){selection=null;drawStart=null;hover=null}
function selected(){
  if(!current||!selection)return [];
  if(selection.kind==='multi')return selection.ids;
  if(selection.kind==='edge')return current.sketch.edges[selection.i]||[];
  return [selection.i];
}
function applyMove(delta){
  if(wire||!selected().length||!delta.some(Boolean))return;
  if(!delta.every(x=>Number.isFinite(x)&&Math.abs(x)<=current.source.frame.radius*100)){
    toast('Choose a smaller offset.');return;
  }
  snapshot();
  const vs=current.sketch.vertices;
  for(const i of selected())vs[i]=add(vs[i],delta);
  changed('Offset applied');
}
function remove(){
  if(wire||!current||!selection||gesture)return;
  const ids=new Set(selected()),sk=current.sketch;
  snapshot();
  if(selection.kind==='edge')sk.edges.splice(selection.i,1);
  else sk.edges=sk.edges.filter(([u,v])=>!ids.has(u)&&!ids.has(v));
  clearSelection();changed('Selection deleted');
}
function coords(title,p){
  return '<div class="coord"><b>'+title+'</b>'+p.map((v,i)=>'<div><span>'+axes[i]+'</span>'+fmt(v)+'</div>').join('')+'</div>';
}
function renderInspector(){
  const el=$('inspector'),m=current,ids=selected();
  const isEdge=selection?.kind==='edge';
  $('color').disabled=wire;$('weight').disabled=wire;$('style').disabled=wire;
  $('weightVal').textContent=style().weight.toFixed(1)+' px';
  if(wire){
    el.innerHTML=`<h3>Original mesh</h3><div class="selection-card">
      <div class="selection-title">${icon('cube')}Wireframe</div>
      <div class="kv">Source <b>${m.local?'Local file':m.origin}</b></div>
      <div class="kv">Edges <b>${m.source.wire.length}</b></div>
      <div class="kv">Structural edges <b>${m.source.structure.length}</b></div></div>
      <p class="note">The teal lines show the original topology. Switch to Sketch to edit the structural lines.</p>
      <button class="primary" id="toSketch">${icon('sketch')}View sketch</button>`;
    $('toSketch').onclick=()=>switchMode(false);
    return;
  }
  const info=tool==='pen'?`<div class="tip">
    <label class="kv">Draw on<select id="plane">
      <option value="view">View plane</option><option value="2">XY · Floor</option>
      <option value="1">XZ · Front</option><option value="0">YZ · Side</option>
    </select></label>
    <p>Strokes pass through the selection depth. With no selection, use the center or the ground (XY).</p></div>`:'';
  const bindPlane=()=>{
    if(tool!=='pen')return;
    $('plane').value=plane;
    $('plane').onchange=e=>{plane=e.target.value;instruction()};
  };
  if(!ids.length){
    el.innerHTML='<h3>Selection</h3>'+info+'<div class="empty">'+icon('edge')+'<p>Choose a line or vertex to edit its position.</p></div>';bindPlane();return;
  }
  const pts=ids.map(i=>m.sketch.vertices[i]);
  const d=isEdge?sub(pts[0],pts[1]):null;
  const type=isEdge?(Math.abs(d[2])<.005*length3(d)?'Horizontal':Math.hypot(d[0],d[1])<.005*length3(d)?'Vertical':'Sloping'):'Control point';
  el.innerHTML=`
    <h3>Selection</h3>${info}
    <div class="selection-card">
      <div class="selection-title">${icon(isEdge?'edge':'vertex')}${isEdge?'Edge':ids.length>1?'Vertices':'Vertex'}<small>${isEdge?1:ids.length} selected</small></div>
      <div class="kv">Type <span class="badge">${type}${isEdge?' edge':''}</span></div>
      ${isEdge?'<div class="kv">Length <b>'+fmt(length3(d))+' u</b></div>':''}
    </div>
    <section><h3>Coordinates <small>u</small></h3>
      <div class="coords">${coords(isEdge?'Start vertex':ids.length>1?'First vertex':'Vertex',pts[0])}${isEdge?coords('End vertex',pts[1]):''}</div>
    </section>
    <section><h3>Edit</h3>
      <form id="moveForm"><div class="movegrid">
        ${[...axes].map((a,i)=>'<label>Δ'+a+'<input type="number" id="delta'+i+'" step="any" value="0" aria-label="Move '+a+'"></label>').join('')}
      </div><button class="primary" id="apply" type="submit">Apply offset</button></form>
      <div class="field-label">Drag constraint</div>
      <div class="axis">${[...axes].map((a,i)=>'<button aria-pressed="'+(axis===i)+'" data-axis="'+i+'">'+a+'</button>').join('')}</div>
      <p class="note">Drag the selection along this axis. Offsets use model units (u).</p>
    </section>`;
  bindPlane();
  $('moveForm').onsubmit=e=>{e.preventDefault();applyMove([0,1,2].map(i=>Number($('delta'+i).value)))};
  el.querySelectorAll('[data-axis]').forEach(b=>b.onclick=()=>setAxis(+b.dataset.axis));
}
function setAxis(i){
  axis=i;
  for(const b of document.querySelectorAll('[data-axis]'))b.setAttribute('aria-pressed',String(+b.dataset.axis===i));
  instruction();
}
function status(){
  const m=current,ids=selected();
  $('statusName').textContent=m.name;
  $('statusMode').textContent=wire?'Wireframe':'3D Sketch';
  const edges=wire?m.source.wire:m.sketch.edges;
  const count=new Set(edges.flat()).size;
  $('counts').textContent=count+' vertices   ·   '+edges.length+' edges   ·   0 faces';
  $('position').textContent=!wire&&ids.length?m.sketch.vertices[ids[0]].map((v,i)=>axes[i]+' '+fmt(v)).join('    '):'';
  $('saved').textContent=m.local?'Local file':savedOK?'Saved locally':'Session only';
  $('undo').disabled=wire||!m.undo.length;
  $('redo').disabled=wire||!m.redo.length;
  $('reset').disabled=wire;
  $('export').disabled=wire||!edges.length;
}
function instruction(){
  $('instruction').textContent=wire?'Original wireframe · Drag to orbit':({
    select:'Select a line or vertex  ·  Drag empty space to orbit',
    move:'Drag along '+axes[axis]+'  ·  Shift-drag to pan',
    draw:drawStart==null?'Choose a start vertex':'Choose the end vertex',
    pen:'Freehand · '+({view:'View plane',2:'XY floor',1:'XZ front',0:'YZ side'})[plane]+' · Select to orbit',
    vertex:'Choose a vertex  ·  Drag to move along '+axes[axis],
    box:'Drag a box around visible vertices'
  })[tool];
  canvas.style.cursor=tool==='draw'||tool==='pen'||tool==='box'?'crosshair':tool==='move'?'move':'grab';
}
function update(){
  if(!current)return;
  $('meshTab').setAttribute('aria-pressed',String(wire));
  $('sketchTab').setAttribute('aria-pressed',String(!wire));
  for(const b of $('tools').children){
    b.disabled=wire||(b.dataset.tool==='trash'&&!selection);
    if(b.dataset.tool!=='trash')b.setAttribute('aria-pressed',String(tool===b.dataset.tool&&!wire));
  }
  updateViews();instruction();status();renderInspector();schedule();
}
function activate(which){
  if(!current||wire)return;
  setAuto(false);
  if(which==='trash'){remove();return}
  tool=which;drawStart=null;hover=null;update();
}
function closePanel(){
  $('shade').hidden=true;
  document.querySelectorAll('.drawer-open').forEach(el=>el.classList.remove('drawer-open'));
}
function expand(active){
  $('viewport').classList.toggle('expanded',active);
  $('fullscreen').innerHTML=icon(active?'shrink':'full');
  $('fullscreen').title=active?'Exit expanded view':'Expand view';
  $('fullscreen').setAttribute('aria-label',$('fullscreen').title);
  closePanel();
}
function hit(xy,verticesOnly=false,touch=false){
  const radius=touch?14:8;
  let best=null,dist=radius;
  for(const i of scene.nodes){
    const p=scene.points[i],d=Math.hypot(p[0]-xy[0],p[1]-xy[1]);
    if(d<dist){best={kind:'vertex',i};dist=d}
  }
  if(best||verticesOnly)return best;
  for(const seg of scene.visible){
    const d=segmentDistance(xy,seg.a,seg.b);
    if(d<dist){dist=d;best={kind:'edge',i:seg.i}}
  }
  return best;
}
function pos(e){
  const rect=canvas.getBoundingClientRect();
  return [e.clientX-rect.left,e.clientY-rect.top];
}
function zoomAt(xy,factor){
  const z=clamp(view.zoom*factor,.12,24),scale=z/view.zoom;
  view.x+=(xy[0]-W/2-view.x)*(1-scale);
  view.y+=(xy[1]-H/2-view.y)*(1-scale);
  view.zoom=z;view.view='';updateViews();schedule();
}
function pinch(){
  const [a,b]=[...pointers.values()];
  return {point:[(a[0]+b[0])/2,(a[1]+b[1])/2],gap:Math.max(2,Math.hypot(a[0]-b[0],a[1]-b[1]))};
}
function pointerDown(e){
  if(!current||!scene||pointers.size>=2)return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,pos(e));
  if(auto)setAuto(false);
  hover=null;
  if(pointers.size===2){
    if(gesture?.moved)persist();
    gesture={kind:'pinch',...pinch()};return;
  }
  const p=pos(e),target=wire?null:hit(p,tool==='vertex'||tool==='draw',e.pointerType==='touch');
  const g={start:p,last:p,kind:'orbit',target,started:false};
  if(e.shiftKey||e.button===1||e.button===2)g.kind='pan';
  else if(!wire){
    if(tool==='box'||tool==='draw')g.kind=tool;
    else if(tool==='pen'){
      g.kind='pen';g.stroke=[p];g.pr=scene.pr;
      g.normal=plane==='view'?scene.pr.eye:unitAxis(+plane);
      const origin=[...current.source.frame.center];
      if(plane==='2')origin[2]=current.source.frame.lo[2];
      g.anchor=current.sketch.vertices[selected()[0]]||origin;
    }else if(target||(tool==='move'&&selection)){
      const multi=selection?.kind==='multi'&&tool==='move'&&target?.kind==='vertex'&&selection.ids.includes(target.i);
      if(target&&!multi)selection=target;
      g.kind='edit';g.ids=selected();
      g.prev=g.ids.map(i=>current.sketch.vertices[i]);g.pr=scene.pr;
      g.axis=axis;update();
    }
  }
  gesture=g;
  canvas.style.cursor=g.kind==='edit'?'move':['orbit','pan'].includes(g.kind)?'grabbing':'crosshair';
  schedule();
}
function pointerMove(e){
  if(!scene||!current)return;
  const p=pos(e),g=gesture;
  if(!g){
    if(!wire&&!auto&&e.pointerType!=='touch'&&['select','move','vertex','draw'].includes(tool)){
      const next=hit(p,tool==='draw'||tool==='vertex');
      if(next?.kind!==hover?.kind||next?.i!==hover?.i){
        hover=next;canvas.style.cursor=next?'pointer':tool==='draw'?'crosshair':tool==='move'?'move':'grab';schedule();
      }
    }
    return;
  }
  if(!pointers.has(e.pointerId))return;
  pointers.set(e.pointerId,p);
  if(g.kind==='pinch'){
    if(pointers.size!==2)return;
    const next=pinch();zoomAt(g.point,next.gap/g.gap);
    view.x+=next.point[0]-g.point[0];view.y+=next.point[1]-g.point[1];
    Object.assign(g,next);return;
  }
  const dx=p[0]-g.last[0],dy=p[1]-g.last[1],tx=p[0]-g.start[0],ty=p[1]-g.start[1];
  if(Math.hypot(tx,ty)>3)g.started=true;
  if(!g.started)return;
  if(g.kind==='orbit'){
    view.a-=dx*.008;view.e=clamp(view.e+dy*.008,-Math.PI/2,Math.PI/2);view.view='';updateViews();
  }else if(g.kind==='pan'){
    view.x+=dx;view.y+=dy;view.view='';updateViews();
  }else if(g.kind==='pen'){
    if(Math.hypot(dx,dy)<1.6)return;
    g.stroke.push(p);
  }else if(g.kind==='edit'){
    if(!g.moved){snapshot();g.moved=true}
    const j=g.axis,pr=g.pr;
    const a=pr.p(g.prev[0]),b=pr.p(add(g.prev[0],unitAxis(j)));
    const x=b[0]-a[0],y=b[1]-a[1],den=x*x+y*y;
    const amount=den>pr.scale*pr.scale*.01?(tx*x+ty*y)/den:-ty/pr.scale;
    g.ids.forEach((id,i)=>{current.sketch.vertices[id]=add(g.prev[i],mul(unitAxis(j),amount))});
    $('position').textContent=axes[j]+'  Δ '+fmt(amount)+' u';
  }
  g.last=p;schedule();
}
function connect(i){
  if(i===undefined)return;
  if(drawStart==null){drawStart=i;return}
  const a=drawStart;drawStart=null;
  if(a===i)return;
  const edges=current.sketch.edges;
  if(edges.some(([u,v])=>key(a,i)===key(u,v))){toast('This line already exists.');return}
  snapshot();edges.push([a,i]);selection={kind:'edge',i:edges.length-1};persist();
}
function freehand(g){
  if(g.stroke.length<2)return;
  const pts=simplify(g.stroke,1.25).map(p=>g.pr.onPlane(p,g.anchor,g.normal));
  if(pts.some(p=>!p))return toast('Rotate to face the drawing plane, then try again.');
  const s=current.sketch;
  if(s.vertices.length+pts.length>30000)return toast('Vertex limit reached. Export the sketch first.');
  snapshot();const base=s.vertices.length;
  s.vertices.push(...pts);
  for(let i=1;i<pts.length;i++)s.edges.push([base+i-1,base+i]);
  selection={kind:'multi',ids:pts.map((p,i)=>base+i)};
  persist();
}
function pointerEnd(e){
  const g=gesture;
  if(!g||!pointers.has(e.pointerId))return;
  pointers.delete(e.pointerId);
  if(g.kind==='pinch'&&pointers.size)return;
  const p=pos(e);
  if(g.moved)persist();
  else if(e.type!=='pointercancel'){
    if(g.kind==='draw'&&!g.started)connect(g.target?.i);
    else if(g.kind==='box'){
      const [x,y]=g.start;
      const ids=[...scene.nodes].filter(i=>{
        const q=scene.points[i];
        return (x-q[0])*(p[0]-q[0])<=0&&(y-q[1])*(p[1]-q[1])<=0;
      });
      selection=ids.length?{kind:'multi',ids}:null;
    }else if(g.kind==='pen')freehand(g);
    else if(g.kind==='orbit'&&!g.started&&!wire)clearSelection();
  }
  gesture=null;update();
}

function help(){
  dialog('Sketch Your City',`
    <h3>From mesh to 3D lines</h3>
    <p>Mesh shows the original wireframe. Sketch keeps the boundaries, corners and roof ridges. The source surface only determines which lines are visible. Turn on Hidden lines to see through the building.</p>
    <ul>
      <li><b>Look around.</b> Drag empty space to orbit. Scroll or pinch to zoom. Shift-drag, right-drag or use two fingers to pan.</li>
      <li><b>Edit.</b> Pick a line or vertex, then drag along X, Y or Z. Use the inspector for an exact offset. Box select (B) moves groups of vertices.</li>
      <li><b>Draw.</b> Use Connect (L) to join two existing vertices. Use the pen (P) to sketch at the selection depth. In the inspector, choose a view, floor or wall plane. Switch to Select (V) to orbit.</li>
      <li><b>Revise.</b> Delete removes the selection. Undo with Ctrl/⌘ Z. Redo with Ctrl/⌘ Shift Z. Reset restores the starting lines.</li>
      <li><b>Save.</b> Sample edits stay in this browser. Import an OBJ or JSON file to work locally. Export your imports before closing the tab.</li>
    </ul>
    <p class="note">Sketch course demo based on <a href="https://henryhoou.github.io/Any2Building/" target="_blank" rel="noopener">Any2Building</a>. The gallery includes precomputed reconstructions and reference models. Units are relative. No models or passwords are uploaded.</p>
    <button id="closeHelp" class="primary">Got it</button>`);
  $('closeHelp').onclick=()=>$('modal').close();
}

async function importFile(){
  const f=$('file').files[0];
  if(!f)return;
  $('file').value='';
  try{
    if(f.size>14*1024*1024)throw Error('Please choose a file under 14 MB.');
    const data=parseFile(await f.text(),/\.json$/i.test(f.name));
    const m=model({name:f.name.replace(/\.(obj|json)$/i,'').slice(0,42)||'Untitled',local:true,view:[33,25],
      group:'local',id:'user-'+models.size,source:'Local file',crease:10,buildings:1},data);
    if($('studio').hidden)return;
    models.set(m.id,m);$('observation').querySelector('[value=local]').disabled=false;
    wire=false;await loadGroup('local',m);closePanel();
    toast(m.sketch.edges.length+' sketch lines imported');
  }catch(err){toast('Cannot import. '+(err instanceof SyntaxError?'Check the JSON format.':err.message))}
}
function download(content,ext,mime){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(content instanceof Blob?content:new Blob([content],{type:mime}));
  a.download=current.name.replace(/[^a-zA-Z0-9_\-\u4e00-\u9fff]+/g,'_')+'_sketch.'+ext;
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  $('modal').close();
}
function exportSketch(){
  if(!current||wire)return;
  setAuto(false);
  const {vertices,edges}=compact(current.sketch);
  const data={name:current.name,units:'model units',vertices,edges};
  dialog('Export sketch',`<p>${vertices.length} vertices · ${edges.length} edges · No faces</p>
    <div class="formats">
      <button id="obj"><span>OBJ</span>3D line geometry</button>
      <button id="json"><span>JSON</span>Editable sketch data</button>
      <button id="svg"><span>SVG</span>Vector drawing</button>
      <button id="png"><span>PNG</span>High-resolution image</button>
    </div>
    <p class="note">3D files include every edge. SVG and PNG capture the current view and line style without guides or selection marks.</p>`);
  $('json').onclick=()=>download(JSON.stringify(data,null,2),'json','application/json');
  $('obj').onclick=()=>download(['# Sketch Your City',...vertices.map(v=>'v '+v.join(' ')),...edges.map(([u,v])=>'l '+(u+1)+' '+(v+1))].join('\n')+'\n','obj','text/plain');
  const drawing=projectLines(current,view,W,H);
  $('svg').onclick=()=>download(svgText(drawing,W,H,style()),'svg','image/svg+xml');
  $('png').onclick=()=>{
    const cv=document.createElement('canvas'),scale=Math.min(4,Math.max(1,3600/Math.max(W,H)));
    cv.width=W*scale;cv.height=H*scale;
    const c=cv.getContext('2d');c.scale(scale,scale);c.fillStyle='white';c.fillRect(0,0,W,H);
    c.lineJoin='round';c.lineCap='round';paint(c,drawing,style());cv.toBlob(blob=>download(blob,'png','image/png'));
  };
}
function keyboard(e){
  if(!current||$('modal').open||$('studio').hidden)return;
  if(e.key==='Escape'){
    if(!$('shade').hidden)return closePanel();
    if($('viewport').classList.contains('expanded'))return expand(false);
    clearSelection();activate('select');return;
  }
  if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)||gesture)return;
  const k=e.key.toUpperCase();
  if(e.ctrlKey||e.metaKey){
    if(k==='Z'||k==='Y'){e.preventDefault();history(k==='Z'&&!e.shiftKey)}
    return;
  }
  if(axes.includes(k))setAxis(axes.indexOf(k));
  const def=tools.find(t=>t[2].toUpperCase()===k);
  if(def)activate(def[0]);
  if(k==='HOME')setView('Iso');
  if(e.target===canvas&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','+','-','='].includes(e.key)){
    e.preventDefault();setAuto(false);view.view='';
    if(k.startsWith('ARROW')){
      view.a+=k==='ARROWLEFT'?-.12:k==='ARROWRIGHT'?.12:0;
      view.e=clamp(view.e+(k==='ARROWUP'?.1:k==='ARROWDOWN'?-.1:0),-Math.PI/2,Math.PI/2);
    }else zoomAt([W/2,H/2],k==='-'?.88:1.14);
    updateViews();schedule();
  }
}

// Bind once, including across local profile changes.
for(const [name,label,shortcut] of tools){
  const b=document.createElement('button');
  b.dataset.tool=name;b.title=label+' ('+shortcut+')';b.setAttribute('aria-label',label);
  b.innerHTML=icon(name);b.onclick=()=>activate(name);$('tools').append(b);
}
for(const name of ['Top','Front','Right','Iso']){
  const b=document.createElement('button');b.textContent=name;
  b.onclick=()=>setView(name);$('views').append(b);
}
$('views').insertAdjacentHTML('afterend','<button id="rotate" title="Auto orbit">'+icon('rotate')+'</button>');
$('rotate').onclick=()=>{if(current)setAuto(!auto)};
$('projection').onchange=e=>{view.projection=e.target.value;if(view.view)sizeFit();schedule()};
$('sync').onchange=()=>{views={}};
$('meshTab').onclick=()=>switchMode(true);
$('sketchTab').onclick=()=>switchMode(false);
$('home').onclick=()=>setView('Iso');
$('fullscreen').onclick=()=>expand(!$('viewport').classList.contains('expanded'));
$('observation').onchange=e=>loadGroup(e.target.value);
$('blocks').onclick=()=>loadGroup(group==='block'?lastBuildingGroup:'block');
$('undo').onclick=()=>history(true);$('redo').onclick=()=>history(false);
$('reset').onclick=reset;$('help').onclick=help;
$('importLink').onclick=$('importBtn').onclick=()=>$('file').click();
$('file').onchange=importFile;$('export').onclick=exportSketch;
for(const id of ['style','weight','color','grid','hiddenLines']){
  $(id).oninput=()=>{$('weightVal').textContent=style().weight.toFixed(1)+' px';schedule()};
}
for(const b of document.querySelectorAll('[data-open]')){
  b.onclick=()=>{
    closePanel();
    $(b.dataset.open).classList.add('drawer-open');$('shade').hidden=false;
    $(b.dataset.open).querySelector('button').focus();
  };
}
for(const b of document.querySelectorAll('.drawer-close'))b.onclick=closePanel;
$('shade').onclick=closePanel;
document.addEventListener('keydown',keyboard);
document.addEventListener('pointerdown',e=>{
  if(!current||!auto||e.target===canvas||e.target.closest('#rotate'))return;
  setAuto(false);
});
window.addEventListener('resize',()=>{if(innerWidth>1040)closePanel()});
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerdown=pointerDown;canvas.onpointermove=pointerMove;
canvas.onpointerup=canvas.onpointercancel=pointerEnd;
canvas.onpointerleave=()=>{hover=null;schedule()};
canvas.addEventListener('wheel',e=>{
  if(!current)return;
  e.preventDefault();setAuto(false);
  zoomAt(pos(e),Math.exp(-e.deltaY*(e.deltaMode===1?.05:.0015)));hover=null;
},{passive:false});
new ResizeObserver(resize).observe(wrap);
