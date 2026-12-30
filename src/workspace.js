/* 交互画布只显示当前编辑状态。导出引擎从原图独立重绘，不裁取这里的低分辨率画面。 */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const G=window.OpaqueGeometry;
  window.createOpaqueWorkspace=function (actions) {
    const canvas=$('canvas'),surface=$('surface'),sizeTag=$('sizeTag');
    const ctx=canvas.getContext('2d',{alpha:true});
    const pointers=new Map();
    let view={w:1,h:1},pose={x:0,y:0,scale:1};
    let following=true,drag=null,hold=false,pinch=null,ticket=0;
    const middle=()=>({x:view.w/2,y:view.h/2});
    const inside=pt=>G.contains(G.full(actions.read().image),pt);
    const toLocal=e=>{
      const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};
    };
    const selectedOf=s=>s.tool==='crop'?s.data.crop||G.full(s.image):s.data.masks.find(q=>q.id===s.current);
    function updateScale() {
      const ratio=pose.scale*100;
      $('actual').textContent=(ratio<10?ratio.toFixed(1):Math.round(ratio))+'%';
      $('actual').setAttribute('aria-label','当前缩放 '+$('actual').textContent+'，点击恢复原大');
      $('in').disabled=pose.scale>=16;
      $('out').disabled=pose.scale<=Math.min(.1,G.extent(view,actions.read().image,16)/2)+.000001;
    }
    function resize() {
      const image=actions.read().image;
      const before=G.toImage(pose,middle());
      view={w:Math.max(1,surface.clientWidth),h:Math.max(1,surface.clientHeight)};
      const dpr=G.clamp(devicePixelRatio||1,1,2.5);
      canvas.width=Math.round(view.w*dpr);canvas.height=Math.round(view.h*dpr);
      ctx.setTransform(canvas.width/view.w,0,0,canvas.height/view.h,0,0);
      if (following) pose=G.fit(view,image,view.w<680?15:34);
      else pose=G.center(view,image,pose,{...before,w:0,h:0});
      updateScale();schedule();
    }
    function schedule() {
      // 离屏 WebKit 可能暂停动画帧。此时按实际编辑事件单次重绘，不建立定时循环。
      if (document.visibilityState==='hidden') {
        if (ticket) cancelAnimationFrame(ticket);
        ticket=0;draw();return;
      }
      if (!ticket) ticket=requestAnimationFrame(()=>{ticket=0;draw();});
    }
    function fit() {
      following=true;resize();
    }
    function zoom(scale,at=middle()) {
      cancel();
      following=false;
      pose=G.zoom(view,actions.read().image,pose,at,scale);
      updateScale();schedule();
    }
    function locate(box) {
      if (!box) return;
      const image=actions.read().image;
      following=false;
      const target=Math.min(view.w/(box.w*1.65),view.h/(box.h*1.75));
      pose=G.center(view,image,{scale:G.clamp(target,G.extent(view,image,16)*.8,12)},box);
      updateScale();schedule();
    }
    function centerBox(box) {
      const rect=G.toView(pose,box);
      if (rect.x+rect.w<12||rect.y+rect.h<12||rect.x>view.w-12||rect.y>view.h-12) {
        following=false;pose=G.center(view,actions.read().image,pose,box);
      }
      schedule();
    }
    function centerOfImage() {
      const image=actions.read().image;
      const center=G.toImage(pose,middle());
      return {x:G.clamp(Math.round(center.x),0,image.width),y:G.clamp(Math.round(center.y),0,image.height)};
    }
    function outline(rect,crop) {
      ctx.lineWidth=3;ctx.strokeStyle='#ffffff';
      ctx.strokeRect(rect.x,rect.y,rect.w,rect.h);
      ctx.lineWidth=1.5;ctx.strokeStyle='#007866';
      if (crop)ctx.setLineDash([6,4]);
      ctx.strokeRect(rect.x,rect.y,rect.w,rect.h);
      ctx.setLineDash([]);
      for (const [side,x,y] of G.handles(rect)) {
        if ((side==='n'||side==='s')&&rect.w<43) continue;
        if ((side==='e'||side==='w')&&rect.h<40) continue;
        ctx.fillStyle='#fff';
        ctx.beginPath();ctx.rect(x-3.75,y-3.75,7.5,7.5);ctx.fill();ctx.stroke();
      }
    }
    function draw() {
      const s=actions.read(),img=s.image;
      const extent=G.toView(pose,G.full(img));
      const {x,y,w,h}=extent;
      ctx.clearRect(0,0,view.w,view.h);
      ctx.save();
      if (!drag&&!pinch) {
        ctx.shadowColor='rgba(23,37,32,.15)';
        ctx.shadowBlur=20;ctx.shadowOffsetY=7;
      }
      ctx.fillStyle='#fff';ctx.fillRect(x,y,w,h);
      ctx.restore();
      ctx.imageSmoothingEnabled=pose.scale<1;
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(img.source,x,y,w,h);
      const changing=drag?.preview;
      const crop=s.tool==='crop'&&changing?changing:s.data.crop;
      let focus=s.tool==='crop'?crop||G.full(img):selectedOf(s);
      function patch(box) {
        const rect=G.toView(pose,box);
        ctx.fillStyle=box.color;
        ctx.fillRect(rect.x,rect.y,rect.w,rect.h);
      }
      for (const q of s.data.masks) {
        if (s.tool==='mask'&&q.id===s.current&&changing&&drag.type!=='new') {
          focus=changing;patch(changing);
        } else patch(q);
      }
      if (s.tool==='mask'&&drag?.type==='new'&&changing) {
        focus=changing;patch(changing);
      }
      if (crop) {
        const r=G.toView(pose,crop);
        ctx.save();
        ctx.beginPath();ctx.rect(x,y,w,h);ctx.rect(r.x,r.y,r.w,r.h);
        ctx.fillStyle='rgba(5,23,23,.64)';ctx.fill('evenodd');
        ctx.lineWidth=1;ctx.strokeStyle='#fff';ctx.strokeRect(r.x,r.y,r.w,r.h);
        ctx.restore();
      }
      if (s.tool!=='pan'&&!hold&&focus&&!pinch) outline(G.toView(pose,focus),s.tool==='crop');
      if (changing&&focus&&s.tool!=='pan') {
        const rect=G.toView(pose,focus);
        sizeTag.textContent=focus.w+' × '+focus.h;
        sizeTag.hidden=false;
        const left=G.clamp(rect.x+rect.w/2-sizeTag.offsetWidth/2,4,view.w-sizeTag.offsetWidth-4);
        const top=G.clamp(rect.y<40?rect.y+rect.h+11:rect.y-39,4,view.h-32);
        sizeTag.style.transform='translate('+left+'px, '+top+'px)';
      } else sizeTag.hidden=true;
    }
    function hit(pt,touch) {
      const s=actions.read(),point=G.toImage(pose,pt);
      if (hold||s.tool==='pan') return {type:'pan'};
      const active=selectedOf(s);
      const side=active?G.handleAt(G.toView(pose,active),pt,touch?17:9):'';
      if (side) return {type:'size',side,box:active};
      if (s.tool==='crop') {
        if (s.data.crop&&G.contains(s.data.crop,point)) return {type:'move',box:s.data.crop};
      } else {
        for (let i=s.data.masks.length-1;i>=0;i--) {
          const box=s.data.masks[i];
          if (G.contains(box,point)) return {type:'move',box};
        }
      }
      return inside(point)?{type:'new'}:{type:'pan'};
    }
    function cursor(action) {
      const style=action.type==='pan'?(drag||pinch?'grabbing':'grab'):action.type==='move'?'move':
        action.type==='size'?action.side+'-resize':'crosshair';
      canvas.style.cursor=style;
    }
    function pinchData() {
      const [a,b]=[...pointers.values()];
      const middle={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      return {middle,distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
    }
    function start(e) {
      if (e.button!==0&&e.button!==1) return;
      if (actions.blocked()||!actions.prepare()) return;
      e.preventDefault();
      canvas.focus({preventScroll:true});
      canvas.setPointerCapture(e.pointerId);
      const pt=toLocal(e);
      pointers.set(e.pointerId,pt);
      if (pointers.size===2) {
        drag=null;pinch={...pinchData(),pose};following=false;
        cursor({type:'pan'});schedule();return;
      }
      if (pointers.size>2||pinch) return;
      const move=e.button===1?{type:'pan'}:hit(pt,e.pointerType==='touch');
      if (move.box&&move.box.id!=null) actions.select(move.box.id);
      drag={...move,start:pt,origin:G.toImage(pose,pt),pose,id:e.pointerId,preview:null};
      cursor(drag);schedule();
    }
    function preview(pt) {
      const dx=pt.x-drag.start.x,dy=pt.y-drag.start.y;
      const s=actions.read(),img=s.image;
      if (drag.type==='pan') {
        if (dx||dy) following=false;
        pose=G.constrain(view,img,{x:drag.pose.x+dx,y:drag.pose.y+dy,scale:pose.scale});
      } else if (drag.type==='new') {
        if (Math.max(Math.abs(dx),Math.abs(dy))<3) {drag.preview=null;return;}
        const rect=G.bounds(img,drag.origin,G.toImage(pose,pt));
        drag.preview=s.tool==='crop'?rect:{...rect,color:s.color};
      } else if (drag.type==='size') {
        drag.preview=G.resize(img,drag.box,drag.side,dx/pose.scale,dy/pose.scale);
      } else {
        drag.preview=G.translate(img,drag.box,dx/pose.scale,dy/pose.scale);
      }
    }
    function move(e) {
      const pt=toLocal(e);
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId,pt);
      if (pinch) {
        if (pointers.size===2) {
          const p=pinchData(),img=actions.read().image;
          const base=G.zoom(view,img,pinch.pose,pinch.middle,pinch.pose.scale*p.distance/pinch.distance);
          pose=G.constrain(view,img,{...base,x:base.x+p.middle.x-pinch.middle.x,y:base.y+p.middle.y-pinch.middle.y});
          updateScale();schedule();
        }
        return;
      }
      if (!drag) {cursor(hit(pt,e.pointerType==='touch'));return;}
      if (drag.id!==e.pointerId) return;
      e.preventDefault();preview(pt);schedule();
    }
    function complete(e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (pinch) {
        if (pointers.size===0) pinch=null;
        schedule();return;
      }
      if (!drag||drag.id!==e.pointerId) return;
      const pt=toLocal(e);preview(pt);
      const final=drag;drag=null;
      if (final.preview&&!G.equal(final.preview,final.box)) actions.commit(final.type,final.preview);
      cursor(hit(pt,false));schedule();
    }
    function cancel() {
      if (drag?.type==='pan') pose=drag.pose;
      if (pinch) pose=pinch.pose;
      drag=pinch=null;
      const ids=[...pointers.keys()];pointers.clear();
      for (const id of ids) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
      hold=false;updateScale();schedule();
    }
    function setTool() {
      cancel();
      const pan=actions.read().tool==='pan';
      $('panNote').hidden=!pan;
      cursor({type:pan?'pan':'new'});
    }
    for (const [name,fn] of Object.entries({pointerdown:start,pointermove:move,pointerup:complete,pointercancel:cancel})) {
      canvas.addEventListener(name,fn);
    }
    canvas.addEventListener('lostpointercapture',e=>{if (pointers.has(e.pointerId))cancel();});
    canvas.addEventListener('keydown',e=>{
      if (e.key==='Escape') {
        e.preventDefault();cancel();return;
      }
      if (drag||pinch||actions.blocked()||e.ctrlKey||e.metaKey||e.altKey) return;
      if (e.key===' ') {
        e.preventDefault();hold=true;cursor({type:'pan'});schedule();
      } else if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) {
        e.preventDefault();
        const step=e.shiftKey?10:1;
        const x=(e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0)*step;
        const y=(e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0)*step;
        const s=actions.read(),box=selectedOf(s);
        if (hold||s.tool==='pan') {
          following=false;pose=G.constrain(view,s.image,{...pose,x:pose.x+x*8,y:pose.y+y*8});schedule();
        } else if (box) {
          const next=G.translate(s.image,box,x,y);
          if (!G.equal(next,box)) actions.commit('move',next);
        }
      } else if (e.key==='Backspace'||e.key==='Delete') {
        e.preventDefault();actions.remove();
      } else if (e.key==='+'||e.key==='=') {
        e.preventDefault();zoom(pose.scale*1.25);
      } else if (e.key==='-') {
        e.preventDefault();zoom(pose.scale/1.25);
      }
    });
    function release() {
      if (!hold) return;
      hold=false;cursor({type:actions.read().tool==='pan'?'pan':'new'});schedule();
    }
    canvas.addEventListener('keyup',e=>{if (e.key===' ') release();});
    canvas.addEventListener('blur',release);
    window.addEventListener('blur',cancel);
    canvas.addEventListener('wheel',e=>{
      if (!e.altKey||drag||pinch) return;
      e.preventDefault();
      zoom(pose.scale*(e.deltaY<0?1.18:1/1.18),toLocal(e));
    },{passive:false});
    $('out').addEventListener('click',()=>zoom(pose.scale/1.25));
    $('in').addEventListener('click',()=>zoom(pose.scale*1.25));
    $('fit').addEventListener('click',()=>{cancel();fit();});
    $('actual').addEventListener('click',()=>zoom(1));
    if (typeof ResizeObserver==='function') new ResizeObserver(resize).observe(surface);
    else window.addEventListener('resize',resize);
    resize();
    return Object.freeze({schedule,fit,locate,centerOfImage,centerBox,cancel,setTool,busy:()=>!!(drag||pinch)});
  };
})();
