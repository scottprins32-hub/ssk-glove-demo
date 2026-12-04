// A moved point replaces only its adjacent spans. Preserve the photographed
// stitch phase on every original segment that is still present in the tracer.
const edgeKey=(p,q)=>p.join(',')+';'+q.join(',');

function edgeKeys(points){
  return points.slice(1).map((q,i)=>edgeKey(points[i],q));
}

function changedSpans(points,edges,retained){
  const spans=[];
  let current=null;
  for(let i=0;i<edges.length;i++){
    if(retained.has(edges[i])){current=null;continue;}
    if(!current){current={pts:[points[i]]};spans.push(current);}
    current.pts.push(points[i+1]);
  }
  return spans;
}

function eraseChangedEdges(original,kept,photograph,erased,w,h){
  const keys=edgeKeys(original.pts);
  const spans=changedSpans(original.pts,keys,kept);
  if(!spans.length)return;
  const segments=keys.map((key,i)=>{
    const [x,y]=original.pts[i], [u,v]=original.pts[i+1], dx=u-x, dy=v-y;
    return {x,y,dx,dy,length:dx*dx+dy*dy,removed:!kept.has(key)};
  });
  const ends=spans.flatMap(span=>span.pts);
  const minX=Math.max(0,Math.floor(Math.min(...ends.map(p=>p[0]))-4));
  const maxX=Math.min(w-1,Math.ceil(Math.max(...ends.map(p=>p[0]))+4));
  const minY=Math.max(0,Math.floor(Math.min(...ends.map(p=>p[1]))-4));
  const maxY=Math.min(h-1,Math.ceil(Math.max(...ends.map(p=>p[1]))+4));
  for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
    const j=y*w+x;
    if(photograph[4*j]!==original.palmRow)continue;
    let closest=Infinity,removed=false;
    for(const segment of segments){
      const vx=x-segment.x,vy=y-segment.y;
      const t=segment.length?Math.max(0,Math.min(1,(vx*segment.dx+vy*segment.dy)/segment.length)):0;
      const distance=(vx-t*segment.dx)**2+(vy-t*segment.dy)**2;
      if(distance<closest){closest=distance;removed=segment.removed;}
    }
    if(removed)erased[j]=1;
  }
}

export function palmPaths(defaults, edited, photograph, w, h){
  const originals=defaults.filter(shape=>shape.view==='catcher-palm'&&shape.palmRow);
  const present=new Uint8Array(originals.length+1),drawn=[];
  if(!edited){present.fill(1,1);return {present,drawn,erased:null};}
  const byGeometry=new Map(originals.map(shape=>[JSON.stringify(shape.pts),shape]));
  const byRow=new Map(originals.map(shape=>[shape.palmRow,shape]));
  const byEdge=new Map();
  for(const shape of originals)for(const edge of edgeKeys(shape.pts))byEdge.set(edge,shape);
  const retained=new Map();
  for(const shape of edited){
    const same=byGeometry.get(JSON.stringify(shape.pts));
    if(same){present[same.palmRow]=1;continue;}
    const edges=edgeKeys(shape.pts);
    const original=byRow.get(shape.palmRow)??byEdge.get(edges.find(edge=>byEdge.has(edge)));
    if(!original){drawn.push(shape);continue;}
    const originalEdges=new Set(edgeKeys(original.pts));
    const keep=retained.get(original.palmRow)??new Set();
    for(const edge of edges)if(originalEdges.has(edge))keep.add(edge);
    retained.set(original.palmRow,keep);
    drawn.push(...changedSpans(shape.pts,edges,originalEdges));
  }
  let erased=null;
  for(const [row,keep] of retained){
    if(present[row]||!keep.size)continue;
    present[row]=1;
    erased??=new Uint8Array(w*h);
    eraseChangedEdges(byRow.get(row),keep,photograph,erased,w,h);
  }
  return {present,drawn,erased};
}
