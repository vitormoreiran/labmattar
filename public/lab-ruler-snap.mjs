// Page-space guides shared by editable images and videos.
export function alignmentTargets(board,zoom,hasText){
  const bounds=board.getBoundingClientRect();
  const reading=board.querySelector('#labReading').getBoundingClientRect();
  const copy=board.querySelector('#labCopy').getBoundingClientRect();
  const xEdges=hasText?[reading.left,reading.right,copy.left,copy.right]:[reading.left,reading.right];
  return {
    x:{edges:xEdges.map(x=>(x-bounds.left)/zoom),center:board.offsetWidth/2},
    y:{edges:[reading.top,reading.bottom].map(y=>(y-bounds.top)/zoom),center:board.offsetHeight/2}
  };
}

export function snapAxis(start,size,maximum,{edges,center},tolerance){
  let best={start,line:null},distance=tolerance;
  const anchors=[...edges.flatMap(line=>[{line,offset:0},{line,offset:size}]),{line:center,offset:size/2}];
  for(const {line,offset} of anchors){
    const target=line-offset,delta=Math.abs(target-start);
    if(target<0||target>maximum||delta>distance)continue;
    best={start:target,line};distance=delta;
  }
  return best;
}

export function mountSnapGuides(board){
  const layer=document.createElement('div'),x=document.createElement('span'),y=document.createElement('span');
  layer.className='lab-gallery-snap-guides';
  layer.setAttribute('aria-hidden','true');
  x.className='lab-gallery-snap-x';y.className='lab-gallery-snap-y';
  layer.hidden=x.hidden=y.hidden=true;
  layer.append(x,y);board.append(layer);
  return (left=null,top=null)=>{
    x.hidden=left===null;y.hidden=top===null;
    if(left!==null)x.style.left=left+'px';
    if(top!==null)y.style.top=top+'px';
    layer.hidden=x.hidden&&y.hidden;
  };
}
