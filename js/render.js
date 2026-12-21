import {projector,occlusion,fit,lerp,bounds,sub,length3} from './geometry.js';

export function camera(view=[35,25]){
  return {a:view[0]*Math.PI/180,e:view[1]*Math.PI/180,x:0,y:0,zoom:1,view:'Iso',projection:'ortho'};
}

export function setup(canvas,w,h){
  const ratio=Math.min(2,window.devicePixelRatio||1);
  const width=Math.round(w*ratio),height=Math.round(h*ratio);
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
  const ctx=canvas.getContext('2d');
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,w,h);
  ctx.lineCap='round';ctx.lineJoin='round';
  return ctx;
}

export function line(c,a,b,col,width=1){
  c.strokeStyle=col;c.lineWidth=width;
  c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.stroke();
}

export function marker(c,p,size=4,color='#00998b'){
  c.beginPath();c.arc(p[0],p[1],size,0,Math.PI*2);
  c.fillStyle='white';c.fill();c.strokeStyle=color;c.lineWidth=1.7;c.stroke();
}

function grid(c,pr,frame,w,h){
  const [x,y]=frame.center,z=frame.lo[2],unit=frame.radius/6;
  const span=unit*16;
  c.save();
  const grad=c.createRadialGradient(w/2,h/2,10,w/2,h/2,Math.max(w,h)*.68);
  grad.addColorStop(0,'#b0c8d81e');grad.addColorStop(.68,'#aec9d54a');grad.addColorStop(1,'#bfd4e100');
  for(let i=-16;i<=16;i++){
    line(c,pr.p([x+i*unit,y-span,z]),pr.p([x+i*unit,y+span,z]),grad,.83);
    line(c,pr.p([x-span,y+i*unit,z]),pr.p([x+span,y+i*unit,z]),grad,.83);
  }
  c.restore();
}

export function compass(c,pr,w,h){
  const small=w<540||h<425,o=[small?35:50,h-(small?42:52)];
  c.font='600 11px Inter, sans-serif';
  c.textAlign='center';c.textBaseline='middle';
  for(let i=0;i<3;i++){
    const x=pr.right[i],y=-pr.up[i],len=Math.hypot(x,y);
    if(len<.07)continue;
    const r=(small?17:25)*Math.pow(len,.4);
    const a=t=>[o[0]+x*t/len,o[1]+y*t/len];
    const color=['#cf615c','#28966f','#327ada'][i];
    line(c,o,a(r),color,1.7);c.fillStyle=color;c.fillText('XYZ'[i],...a(r+8));
  }
  marker(c,o,2.2,'#647b8f');
}

// The depth test reads source triangles only. The returned drawing contains segments.
export function projectLines(m,cam,w,h,wire=false){
  const {source:g,sketch}=m;
  const pr=projector(g.frame,cam,w,h);
  const ref=g.vertices.map(pr.p);
  const vis=occlusion(g.triangles,ref,g.frame.radius*.00018,w,h);
  const points=wire?ref:sketch.vertices.map(pr.p);
  const edges=wire?g.wire:sketch.edges;
  const visible=[],hidden=[],nodes=new Set();
  for(let i=0;i<edges.length;i++){
    const [u,v]=edges[i],a=points[u],b=points[v];
    if(Math.hypot(a[0]-b[0],a[1]-b[1])<.05)continue;
    // Draw additions and moved parts independently from the immutable source.
    const moved=!wire&&(u>=ref.length||v>=ref.length||
      length3(sub(points[u],ref[u]))>1e-7||length3(sub(points[v],ref[v]))>1e-7);
    const runs=moved?[[0,1]]:vis(a,b);
    let from=0;
    for(const [lo,hi] of runs){
      if(lo<=1e-5)nodes.add(u);
      if(hi>=.99999)nodes.add(v);
      if(lo>from)hidden.push({a:lerp(a,b,from),b:lerp(a,b,lo),i});
      visible.push({a:lerp(a,b,lo),b:lerp(a,b,hi),i});
      from=hi;
    }
    if(from<1)hidden.push({a:lerp(a,b,from),b,i});
  }
  return {pr,visible,hidden,points,nodes};
}

export function strokes({a,b,i},pencil){
  if(!pencil)return [[a,b]];
  // Stable overlapping lead strokes, with small overruns at architectural corners.
  const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1;
  const over=Math.min(2.7,len*.045);
  const pt=(u,n)=>[a[0]+dx*u-dy*n/len,a[1]+dy*u+dx*n/len];
  return [0,1].map(pass=>{
    const list=[pt(-over/len,pass*.35)];
    const count=Math.ceil(len/19);
    for(let j=1;j<count;j++){
      const f=j/count;
      list.push(pt(f,(Math.sin(i*12.7+j*3.5+pass*7.2)*.4+.55*Math.sin(i+f*5+3*pass))*Math.sin(Math.PI*f)));
    }
    list.push(pt(1+over/len,pass*.35));
    return list;
  });
}

export function paint(ctx,scene,style){
  const {color,weight,pencil,hidden}=style;
  ctx.save();
  if(hidden){
    ctx.setLineDash([4,4]);ctx.globalAlpha=.25;
    for(const s of scene.hidden)line(ctx,s.a,s.b,color,Math.max(.7,weight*.68));
    ctx.setLineDash([]);ctx.globalAlpha=1;
  }
  for(const s of scene.visible){
    if(!pencil){line(ctx,s.a,s.b,color,weight);continue}
    for(const [i,path] of strokes(s,true).entries()){
      ctx.globalAlpha=i?.43:.72;ctx.lineWidth=weight*(i?.48:.76);ctx.strokeStyle=color;
      ctx.beginPath();ctx.moveTo(path[0][0],path[0][1]);
      for(const p of path.slice(1))ctx.lineTo(p[0],p[1]);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawScene(canvas,m,cam,w,h,wire,style){
  const ctx=setup(canvas,w,h), scene=projectLines(m,cam,w,h,wire);
  if(style.grid)grid(ctx,scene.pr,m.source.frame,w,h);
  paint(ctx,scene,style);
  compass(ctx,scene.pr,w,h);
  return scene;
}

export function thumbnail(canvas,m){
  const w=156,h=100,c=canvas.getContext('2d'),cam=camera(m.view);
  canvas.width=w;canvas.height=h;
  c.lineCap='round';
  fit(m.source.frame,cam,m.source.vertices,w,h,6,7);
  const scene=projectLines(m,cam,w,h);
  paint(c,scene,{color:'#224457',weight:m.buildings>1?1.05:1.65});
}

export function pointPreview(canvas,points,view){
  const w=canvas.width=640,h=canvas.height=442;
  const c=canvas.getContext('2d'),cam=camera(view);
  const vs=[];
  for(let i=0;i<points.length;i+=3)vs.push(points.slice(i,i+3));
  const frame=bounds(vs);
  fit(frame,cam,vs,w,h,36,36);
  const pr=projector(frame,cam,w,h);
  for(const v of vs){
    const p=pr.p(v),f=(v[2]-frame.lo[2])/(frame.hi[2]-frame.lo[2]||1);
    c.fillStyle='hsla('+(209-f*42)+',65%,'+(23+f*25)+'%,.79)';
    const size=vs.length<1800?6:4.1;
    c.beginPath();c.arc(p[0],p[1],size/2,0,Math.PI*2);c.fill();
  }
}

export function svgText(scene,w,h,style){
  const fmt=v=>v.toFixed(2);
  const path=pts=>pts.map((p,i)=>(i?'L':'M')+fmt(p[0])+' '+fmt(p[1])).join('');
  const rows=['<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" fill="none" stroke="'+style.color+'" stroke-linecap="round" stroke-linejoin="round">'];
  if(style.hidden){
    rows.push('<g stroke-dasharray="4 4" opacity=".25" stroke-width="'+Math.max(.7,style.weight*.68)+'">');
    for(const s of scene.hidden)rows.push('<path d="'+path([s.a,s.b])+'"/>');
    rows.push('</g>');
  }
  for(const s of scene.visible){
    for(const [i,points] of strokes(s,style.pencil).entries()){
      const factor=style.pencil?(i?.48:.76):1,alpha=style.pencil?(i?.43:.72):1;
      rows.push('<path d="'+path(points)+'" stroke-width="'+fmt(style.weight*factor)+'" opacity="'+alpha+'"/>');
    }
  }
  return rows.concat('</svg>').join('\n');
}
