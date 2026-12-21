// The editable graph is independent of the read-only reference surface.
export const sub = (a,b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
export const add = (a,b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
export const mul = (a,k) => [a[0]*k, a[1]*k, a[2]*k];
export const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const length3 = a => Math.hypot(...a);
const unit = a => mul(a,1/(length3(a)||1));
export const key = (a,b) => a < b ? a+':'+b : b+':'+a;
export const lerp = (a,b,t) => add(a,mul(sub(b,a),t));
export const clamp = (x,lo,hi) => Math.max(lo,Math.min(hi,x));
export function bounds(vertices){
  const lo = [Infinity,Infinity,Infinity], hi = lo.map(x=>-x);
  for(const v of vertices) for(let i=0;i<3;i++){
    lo[i]=Math.min(lo[i],v[i]);
    hi[i]=Math.max(hi[i],v[i]);
  }
  const center=mul(add(lo,hi),.5);
  let radius=0;
  for(const v of vertices) radius=Math.max(radius,length3(sub(v,center)));
  return {lo,hi,center,radius:radius||1};
}

export function topology({vertices,faces=[],edges=[]}, crease=10){
  // Newell normals support n-gons, including a collinear first triple.
  const map=new Map(), normals=[],triangles=[];
  const connect=(a,b,fi)=>{
    if(a===b)return;
    const id=key(a,b);
    if(!map.has(id))map.set(id,{a,b,adj:[]});
    const record=map.get(id);
    if(fi==null)record.explicit=true;
    else record.adj.push({fi,dir:a===record.a?1:-1});
  };
  for(const f of faces){
    let n=[0,0,0];
    const origin=vertices[f[0]];
    for(let i=1;i<f.length-1;i++){
      const b=f[i],c=f[i+1];
      n=add(n,cross(sub(vertices[b],origin),sub(vertices[c],origin)));
    }
    if(!length3(n))continue;
    const fi=normals.push(unit(n))-1;
    f.forEach((a,i)=>connect(a,f[(i+1)%f.length],fi));
    if(f.length===3)triangles.push(f);
    else triangulate(f,vertices,n,triangles);
  }
  for(const [a,b] of edges)connect(a,b);
  const threshold=Math.cos(crease*Math.PI/180), structure=[], wire=[];
  for(const {a,b,adj,explicit} of map.values()){
    wire.push([a,b]);
    // Compare normals after reconciling the winding on this shared edge.
    // A folded roof can turn nearly 180 degrees and must keep its silhouette.
    if(explicit || adj.length===1 || adj.slice(1).some(({fi,dir})=>
      -dir*adj[0].dir*dot(normals[fi],normals[adj[0].fi])<threshold))
      structure.push([a,b]);
  }
  if(!wire.length)throw Error('No usable edges in this file.');
  return {vertices,triangles,wire,structure,frame:bounds(vertices)};
}

// Triangulation is used for visibility only. No new diagonals enter the sketch.
function triangulate(face,vs,n,out){
  const ax=n.map(Math.abs),k=ax.indexOf(Math.max(...ax)),i=(k+1)%3,j=(k+2)%3;
  const turn=(a,b,c)=>Math.sign(n[k])*((vs[b][i]-vs[a][i])*(vs[c][j]-vs[a][j])-(vs[c][i]-vs[a][i])*(vs[b][j]-vs[a][j]));
  const polygon=face.slice();
  while(polygon.length>3){
    const size=polygon.length;
    let found=false;
    for(let m=0;m<size;m++){
      const a=polygon[(m+size-1)%size],b=polygon[m],c=polygon[(m+1)%size];
      if(turn(a,b,c)<=0) continue;
      if(polygon.some(t=>t!==a&&t!==b&&t!==c&&turn(a,b,t)>0&&turn(b,c,t)>0&&turn(c,a,t)>0)) continue;
      out.push([a,b,c]); polygon.splice(m,1);found=true;break;
    }
    if(!found)return;
  }
  out.push(polygon);
}

function checkGraph(vertices,edges,faces){
  if(!Array.isArray(vertices)||!Array.isArray(edges)||!Array.isArray(faces)||vertices.length<2||!(edges.length||faces.length))
    throw Error('Choose an OBJ mesh, OBJ lines, or an exported JSON sketch.');
  if(vertices.length>30000||edges.length>60000||faces.length>30000)throw Error('Please choose a smaller low-poly model.');
  if(!vertices.every(p=>Array.isArray(p)&&p.length===3&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<1e12)))throw Error('Invalid XYZ coordinates.');
  const valid=i=>Number.isInteger(i)&&i>=0&&i<vertices.length;
  if(!edges.every(e=>Array.isArray(e)&&e.length===2&&e.every(valid)&&e[0]!==e[1])||
     !faces.every(f=>Array.isArray(f)&&f.length>=3&&f.length<=512&&f.every(valid)))
    throw Error('Invalid or unsupported vertex indices.');
  return {vertices,edges,faces};
}
export function parseFile(text,json){
  if(json){
    const {vertices,edges}=JSON.parse(text);
    return checkGraph(vertices,edges,[]);
  }
  const raw=[],faces=[],edges=[];
  for(const row of text.split(/\r?\n/)){
    const [type,...values]=row.replace(/#.*/,'').trim().split(/\s+/);
    if(type==='v')raw.push(values.slice(0,3).map(Number));
    if(type!=='l'&&type!=='f') continue;
    const ids=values.map(v=>Number(v.split('/')[0])).map(x=>x<0?raw.length+x:x-1);
    if(type==='f')faces.push(ids);
    else for(let i=1;i<ids.length;i++) edges.push([ids[i-1],ids[i]]);
  }
  checkGraph(raw,edges,faces);
  // Weld identical OBJ positions across material and texture seams.
  const seen=new Map(),vertices=[];
  const ids=raw.map(p=>{
    const s=p.join(',');
    if(!seen.has(s))seen.set(s,vertices.push(p)-1);
    return seen.get(s);
  });
  return {vertices,edges:edges.map(e=>e.map(i=>ids[i])),faces:faces.map(f=>f.map(i=>ids[i]))};
}

export function compact({vertices,edges}){
  const used=new Map(),points=[];
  const lines=edges.map(e=>e.map(i=>{
    if(!used.has(i))used.set(i,points.push(vertices[i])-1);
    return used.get(i);
  }));
  return {vertices:points,edges:lines};
}

export function projector(frame,cam,w,h){
  const ca=Math.cos(cam.a),sa=Math.sin(cam.a),ce=Math.cos(cam.e),se=Math.sin(cam.e);
  const right=[ca,sa,0],up=[-sa*se,ca*se,ce],eye=[sa*ce,-ca*ce,se];
  const scale=cam.zoom*Math.min(w,h)/frame.radius/2, dist=frame.radius*4;
  const cx=w/2+cam.x,cy=h/2+cam.y;
  const perspective=cam.projection==='persp';
  function p(v){
    const q=sub(v,frame.center),z=dot(q,eye);
    const k=perspective?dist/Math.max(.05*dist,dist-z):1;
    // z*k is linear in screen space, also for perspective projections.
    return [cx+dot(q,right)*scale*k,cy-dot(q,up)*scale*k,z*k];
  }
  function ray([x,y]){
    const offset=add(mul(right,(x-cx)/scale),mul(up,(cy-y)/scale));
    return perspective?[add(frame.center,mul(eye,dist)),sub(offset,mul(eye,dist))]:
      [add(frame.center,offset),mul(eye,-1)];
  }
  function onPlane(xy,through,normal){
    const [o,d]=ray(xy),den=dot(d,normal);
    if(Math.abs(den)<length3(d)*.02)return null;
    const v=add(o,mul(d,dot(sub(through,o),normal)/den));
    return length3(sub(v,frame.center))<frame.radius*15?v:null;
  }
  return {p,scale,right,up,eye,ray,onPlane};
}

export function fit(frame,cam,vs,w,h,padX,padY){
  cam.zoom=1;cam.x=cam.y=0;
  const {p}=projector(frame,cam,w,h);
  const {lo,hi,center}=bounds(vs.map(p));
  cam.zoom=clamp(Math.min((w-2*padX)/Math.max(.001,hi[0]-lo[0]),(h-2*padY)/Math.max(.001,hi[1]-lo[1])),.1,15);
  cam.x=(w/2-center[0])*cam.zoom;
  cam.y=(h/2-center[1])*cam.zoom;
}

// Subtract intervals covered by a nearer triangle in the current camera.
// A small spatial index bounds the amount of work per edge. Nothing is filled.
export function occlusion(triangles,points,epsilon,w,h){
  const dim=20,cells=Array.from({length:dim*dim},()=>[]);
  const ix=x=>clamp(Math.floor(x/w*dim),0,dim-1),iy=y=>clamp(Math.floor(y/h*dim),0,dim-1);
  for(const face of triangles){
    const a=points[face[0]],b=points[face[1]],c=points[face[2]];
    const bx=b[0]-a[0],by=b[1]-a[1],cx=c[0]-a[0],cy=c[1]-a[1],det=bx*cy-cx*by;
    if(Math.abs(det)<1e-6)continue;
    const xmin=Math.min(a[0],b[0],c[0]),xmax=Math.max(a[0],b[0],c[0]);
    const ymin=Math.min(a[1],b[1],c[1]),ymax=Math.max(a[1],b[1],c[1]);
    if(xmax<0||ymax<0||xmin>w||ymin>h)continue;
    const t={a,ux:cy/det,uy:-cx/det,vx:-by/det,vy:bx/det,dz1:b[2]-a[2],dz2:c[2]-a[2],
      xmin,xmax,ymin,ymax,zmax:Math.max(a[2],b[2],c[2]),stamp:0};
    const x1=ix(xmax),y1=iy(ymax);
    for(let y=iy(ymin);y<=y1;y++)for(let x=ix(xmin);x<=x1;x++)cells[y*dim+x].push(t);
  }
  let stamp=0;
  return (a,b)=>{
    if(!triangles.length)return [[0,1]];
    const minX=Math.min(a[0],b[0]),maxX=Math.max(a[0],b[0]),minY=Math.min(a[1],b[1]),maxY=Math.max(a[1],b[1]);
    if(maxX<0||maxY<0||minX>w||minY>h)return [];
    const x1=ix(maxX),y1=iy(maxY),minZ=Math.min(a[2],b[2]);
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],covered=[];
    stamp++;
    for(let y=iy(minY);y<=y1;y++)for(let x=ix(minX);x<=x1;x++)for(const t of cells[y*dim+x]){
      if(t.stamp===stamp)continue;
      t.stamp=stamp;
      if(t.xmin>maxX||t.xmax<minX||t.ymin>maxY||t.ymax<minY||t.zmax<=minZ+epsilon)continue;
      const rx=a[0]-t.a[0],ry=a[1]-t.a[1];
      const u=t.ux*rx+t.uy*ry,v=t.vx*rx+t.vy*ry,du=t.ux*dx+t.uy*dy,dv=t.vx*dx+t.vy*dy;
      const d=t.a[2]+u*t.dz1+v*t.dz2-a[2]-epsilon,dd=du*t.dz1+dv*t.dz2-dz;
      let lo=0,hi=1;
      // Intersect the three projected half-planes and the depth inequality.
      for(let k=0;k<4;k++){
        const start=k===0?u:k===1?v:k===2?1-u-v:d;
        const delta=k===0?du:k===1?dv:k===2?-du-dv:dd;
        if(start<0){
          if(start+delta<0){hi=0;break}
          lo=Math.max(lo,-start/delta);
        }else if(start+delta<0)hi=Math.min(hi,-start/delta);
      }
      if(hi-lo>1e-7)covered.push([lo,hi]);
    }
    covered.sort((l,r)=>l[0]-r[0]);
    let left=0;
    const visible=[];
    for(const [start,end] of covered){
      if(start-left>1e-6)visible.push([left,start]);
      left=Math.max(left,end);
    }
    if(1-left>1e-6)visible.push([left,1]);
    return visible;
  };
}

export function segmentDistance(p,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1];
  const t=clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1),0,1);
  return Math.hypot(p[0]-a[0]-dx*t,p[1]-a[1]-dy*t);
}
export function simplify(points,tolerance=1.4){
  const keep=new Set([0,points.length-1]), stack=[[0,points.length-1]];
  while(stack.length){
    const [a,b]=stack.pop();
    let dist=tolerance,mid=-1;
    for(let i=a+1;i<b;i++){
      const d=segmentDistance(points[i],points[a],points[b]);
      if(d>dist){dist=d;mid=i}
    }
    if(mid>0){keep.add(mid);stack.push([a,mid],[mid,b])}
  }
  return [...keep].sort((a,b)=>a-b).map(i=>points[i]);
}
