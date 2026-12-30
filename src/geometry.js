/* 原图左上为 (0, 0)。区间左闭右开，所有最终矩形均以原图整数像素表示。 */
(function (root, factory) {
  'use strict';
  const api=factory();
  if (typeof module!=='undefined'&&module.exports) module.exports=api;
  else root.OpaqueGeometry=api;
})(globalThis, function() {
  'use strict';
  const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
  const full=image=>({x:0,y:0,w:image.width,h:image.height});
  const contains=(box,pt)=>pt.x>=box.x&&pt.x<box.x+box.w&&pt.y>=box.y&&pt.y<box.y+box.h;
  const equal=(a,b)=>a===b||!!a&&!!b&&a.x===b.x&&a.y===b.y&&a.w===b.w&&a.h===b.h;
  function valid(box,image) {
    return !!box&&[box.x,box.y,box.w,box.h].every(Number.isSafeInteger)&&
      box.x>=0&&box.y>=0&&box.w>=1&&box.h>=1&&box.x+box.w<=image.width&&box.y+box.h<=image.height;
  }
  function bounds(image,from,to) {
    // 创建时向外取整，避免拖到的边缘在导出时少一个像素。
    const x=clamp(Math.floor(Math.min(from.x,to.x)),0,image.width-1);
    const y=clamp(Math.floor(Math.min(from.y,to.y)),0,image.height-1);
    const right=clamp(Math.ceil(Math.max(from.x,to.x)),x+1,image.width);
    const bottom=clamp(Math.ceil(Math.max(from.y,to.y)),y+1,image.height);
    return {x,y,w:right-x,h:bottom-y};
  }
  function translate(image,box,dx,dy) {
    return {...box,x:clamp(box.x+Math.round(dx),0,image.width-box.w),y:clamp(box.y+Math.round(dy),0,image.height-box.h)};
  }
  function resize(image,box,side,dx,dy) {
    let x=box.x,y=box.y,x2=box.x+box.w,y2=box.y+box.h;
    if (side.includes('w')) x=clamp(x+Math.round(dx),0,x2-1);
    if (side.includes('e')) x2=clamp(x2+Math.round(dx),x+1,image.width);
    if (side.includes('n')) y=clamp(y+Math.round(dy),0,y2-1);
    if (side.includes('s')) y2=clamp(y2+Math.round(dy),y+1,image.height);
    return {...box,x,y,w:x2-x,h:y2-y};
  }
  function intersect(a,b) {
    const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y);
    const right=Math.min(a.x+a.w,b.x+b.w),bottom=Math.min(a.y+a.h,b.y+b.h);
    return right>x&&bottom>y?{x,y,w:right-x,h:bottom-y}:null;
  }
  function handles(box) {
    const x=box.x,y=box.y,r=x+box.w,b=y+box.h,mx=(x+r)/2,my=(y+b)/2;
    return [['nw',x,y],['ne',r,y],['se',r,b],['sw',x,b],['n',mx,y],['e',r,my],['s',mx,b],['w',x,my]];
  }
  function handleAt(rect,pt,radius=8) {
    if (!rect) return '';
    // 小框优先保留中央的拖动区域，角手柄仍可从框外抓取。
    const center=contains(rect,pt)&&Math.abs(pt.x-rect.x-rect.w/2)<Math.min(radius,rect.w*.27)&&
      Math.abs(pt.y-rect.y-rect.h/2)<Math.min(radius,rect.h*.27);
    if (center) return '';
    let found='',dist=radius+0.001;
    for(const [side,x,y] of handles(rect)) {
      const d=Math.hypot(x-pt.x,y-pt.y);
      if (d<dist) {found=side;dist=d;}
    }
    return found;
  }
  function extent(view,image,padding) {
    const fit=Math.min((view.w-2*padding)/image.width,(view.h-2*padding)/image.height);
    return clamp(fit,.001,4);
  }
  function fit(view,image,padding=26) {
    const scale=extent(view,image,padding);
    return {scale,x:(view.w-image.width*scale)/2,y:(view.h-image.height*scale)/2};
  }
  // 缩放反算可能将精确像素边界映射到 119.99999999999999；只消除舍入噪声。
  const snap=value=>Math.abs(value-Math.round(value))<1e-9?Math.round(value):value;
  const toImage=(pose,pt)=>({x:snap((pt.x-pose.x)/pose.scale),y:snap((pt.y-pose.y)/pose.scale)});
  const toView=(pose,box)=>({x:pose.x+box.x*pose.scale,y:pose.y+box.y*pose.scale,w:box.w*pose.scale,h:box.h*pose.scale});
  function constrain(view,image,pose) {
    const w=image.width*pose.scale,h=image.height*pose.scale;
    const mx=Math.min(view.w*.3,w/2,82),my=Math.min(view.h*.3,h/2,82);
    return {...pose,x:clamp(pose.x,mx-w,view.w-mx),y:clamp(pose.y,my-h,view.h-my)};
  }
  function zoom(view,image,old,point,requested) {
    const pivot=toImage(old,point);
    const scale=clamp(requested,Math.min(.1,extent(view,image,16)/2),16);
    return constrain(view,image,{scale,x:point.x-pivot.x*scale,y:point.y-pivot.y*scale});
  }
  function center(view,image,pose,box) {
    return constrain(view,image,{scale:pose.scale,
      x:view.w/2-(box.x+box.w/2)*pose.scale,
      y:view.h/2-(box.y+box.h/2)*pose.scale});
  }
  function visible(crop,masks) {
    const items=masks.map(box=>intersect(crop,box)).filter(Boolean);
    // 只在事件结束后处理面积。扫过 x 轴的每个竖条，合并重叠 y 区间。
    const edges=[...new Set(items.flatMap(q=>[q.x,q.x+q.w]))].sort((a,b)=>a-b);
    let area=0;
    for (let i=1;i<edges.length;i++) {
      const l=edges[i-1],r=edges[i];
      const strip=items.filter(q=>q.x<r&&q.x+q.w>l).sort((a,b)=>a.y-b.y);
      let end=-1;
      for (const q of strip) {
        area+=Math.max(0,q.y+q.h-Math.max(q.y,end))*(r-l);
        end=Math.max(end,q.y+q.h);
      }
    }
    return {count:items.length,area};
  }
  return Object.freeze({clamp,valid,full,contains,equal,bounds,translate,resize,intersect,handles,handleAt,extent,fit,toImage,toView,constrain,zoom,center,visible});
});
