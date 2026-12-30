/* 所有编辑都留在本页内存。源图只读，编辑历史只含矩形和颜色。 */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const G=window.OpaqueGeometry;
  const icon=window.OpaqueArt.icon;
  const on=(id,type,fn)=>$(id).addEventListener(type,fn);
  const click=(id,fn)=>on(id,'click',fn);
  const pointKeys=['x','y','w','h'];
  const swatches=[...document.querySelectorAll('[data-color]')];
  const cleanName=name=>String(name||'剪贴板图片').replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,240);
  const badge=n=>String(n).padStart(2,'0');
  const rectSize=r=>r.w+' × '+r.h;
  const rectKeys=q=>({x:q.x,y:q.y,w:q.w,h:q.h});
  let image=window.OpaqueTicket.make();
  let fileLabel='观星之夜',nextId=0,tool='mask',color='#152831';
  let data={masks:image.masks.map(box=>({...box,id:++nextId})),crop:null};
  let current=data.masks[data.masks.length-1]?.id??null;
  let saved=data,editing=false,reading=false,working=false,flash;
  const undo=[],redo=[];
  const active=()=>data.masks.find(q=>q.id===current);
  const extent=()=>data.crop||G.full(image);
  const value=()=>tool==='crop'?extent():active();
  const changed=()=>data!==saved||editing;
  const state=()=>({data,current,tool});
  // Tab 完成原生滚动后再比较。提示只换位置，不清空辅助技术正在读取的文本。
  function clearFocusArea() {
    const tip=$('notices'),focused=keyFocus();
    if (!focused||!tip.classList.contains('show')) return;
    const a=focused.getBoundingClientRect(),b=tip.getBoundingClientRect();
    if (a.left<b.right+5&&a.right>b.left-5&&a.top<b.bottom+5&&a.bottom>b.top-5) {
      const top=Math.max(18,Math.min($('canvas').getBoundingClientRect().top+10,a.top-b.height-8));
      tip.style.insetBlock=tip.style.insetBlock?'':'max('+top+'px, env(safe-area-inset-top, 0px)) auto';
    }
  }
  const notify=message=>{
    clearTimeout(flash);$('notices').textContent=message;
    $('notices').style.insetBlock='';
    $('notices').classList.add('show');
    if (keyFocus()) requestAnimationFrame(clearFocusArea);
    flash=setTimeout(()=>$('notices').classList.remove('show'),3500);
  };
  const locked=()=>reading||working||!!document.querySelector('dialog[open]');
  const desk=window.createOpaqueWorkspace({
    read:()=>({data,current,tool,image,color}),
    blocked:locked,prepare,select:id=>select(id,false),commit:fromCanvas,remove
  });
  // 仅接续键盘焦点。点击或触摸按钮后不强制拉回输入框。
  function keyFocus() {
    const el=document.activeElement;
    return el?.matches(':focus-visible')?el:null;
  }
  function focusNear(el) {
    if (!el||el.disabled||!document.hasFocus()) return;
    el.focus({preventScroll:true});
    el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  }
  function rememberLayer() {
    const row=keyFocus();
    if (!row?.matches('#layers button[data-mask]')) return;
    return ()=>{
      if (row.isConnected||(document.activeElement&&document.activeElement!==document.body)) return;
      const list=$('layers');
      focusNear(list.querySelector('[data-mask="'+row.dataset.mask+'"]')||
        list.querySelector('[aria-current=true]')||list.querySelector('button')||$('add'));
    };
  }
  let edited='w';
  function updateHistory() {
    const from=keyFocus();
    $('undo').disabled=!undo.length&&!editing;
    $('redo').disabled=editing||!redo.length;
    $('dirty').hidden=!changed();
    $('editrow').hidden=!editing;
    if (from===$('undo')&&from.disabled) focusNear($('redo').disabled?$(edited):$('redo'));
    else if (from===$('redo')&&from.disabled) focusNear($('undo'));
    else if (!editing&&(from===$('apply')||from===$('revert'))) focusNear($(edited));
  }
  function setCoords() {
    const q=value();
    $('coordError').textContent='';
    $('coords').disabled=!q;
    $('locate').disabled=!q;
    for (const key of pointKeys) {
      $(key).value=q?q[key]:'';
      $(key).max=key==='x'?image.width-1:key==='y'?image.height-1:key==='w'?image.width:image.height;
      $(key).removeAttribute('aria-invalid');
    }
    editing=false;updateHistory();
  }
  function renderLayers(focus=false) {
    $('total').textContent=data.masks.length;
    $('empty').hidden=data.masks.length!==0;
    const fragment=document.createDocumentFragment();
    let chosen;
    for (let i=0;i<data.masks.length;i++) {
      const q=data.masks[i],li=document.createElement('li'),btn=document.createElement('button');
      const patch=document.createElement('span'),title=document.createElement('span'),size=document.createElement('span');
      patch.className='patch';patch.style.backgroundColor=q.color;patch.setAttribute('aria-hidden','true');
      title.textContent='遮挡 '+badge(i+1);size.className='measure';
      const overlap=G.intersect(extent(),q);
      size.textContent=overlap?rectSize(q):'裁切外';
      if (!overlap) size.classList.add('off');
      btn.dataset.mask=String(q.id);
      const shade=document.createElement('span');
      shade.className='sr';shade.textContent='，颜色 '+q.color;
      if (q.id===current&&tool!=='crop') {btn.setAttribute('aria-current','true');chosen=btn;}
      btn.append(patch,title,size,shade);li.append(btn);fragment.append(li);
    }
    const list=$('layers'),lastScroll=[list.scrollLeft,list.scrollTop];
    list.replaceChildren(fragment);
    list.scrollLeft=lastScroll[0];list.scrollTop=lastScroll[1];
    if (chosen) {
      const viewport=list.getBoundingClientRect(),rect=chosen.getBoundingClientRect();
      if (rect.top<viewport.top) list.scrollTop-=viewport.top-rect.top+3;
      else if (rect.bottom>viewport.bottom) list.scrollTop+=rect.bottom-viewport.bottom+3;
      if (rect.left<viewport.left) list.scrollLeft-=viewport.left-rect.left+3;
      else if (rect.right>viewport.right) list.scrollLeft+=rect.right-viewport.right+3;
      if (focus) chosen.focus({preventScroll:true});
    }
  }
  function paintColor() {
    color=(active()?.color||color).toUpperCase();
    for (const button of swatches) {
      button.setAttribute('aria-pressed',String(button.dataset.color===color));
    }
    $('color').value=color;$('hex').textContent=color;
    $('customPreview').style.backgroundColor=color;
  }
  function refresh(focus=false) {
    const from=keyFocus();
    $('filename').textContent=fileLabel;$('filename').title=fileLabel;
    $('example').hidden=image.kind!=='sample';
    $('sourceSize').replaceChildren(icon('image'),image.width+' × '+image.height+' px');
    $('outputSize').hidden=$('dimArrow').hidden=!data.crop;
    $('outputSize').textContent=rectSize(extent())+' px';
    $('properties').textContent=tool==='crop'?'裁切范围':'位置与大小';
    $('cropTools').hidden=tool!=='crop';
    $('layerActions').hidden=$('colorBlock').hidden=tool==='crop';
    $('restore').disabled=!data.crop;
    $('duplicate').disabled=$('remove').disabled=!active();
    $('front').disabled=!active()||active()===data.masks[data.masks.length-1];
    for (const option of ['mask','crop','pan']) $(option).setAttribute('aria-pressed',String(tool===option));
    const q=value();
    $('activeInfo').textContent=q?(tool==='crop'?'裁切框':'遮挡 '+(data.masks.indexOf(q)+1))+'，左 '+q.x+'，上 '+q.y+'，宽 '+q.w+'，高 '+q.h+' 像素':'没有选中的遮挡框。';
    $('canvasHelp').textContent=tool==='mask'?'拖出遮挡框，拖动边角调整大小。':tool==='crop'?'框内将被保留，拖动边角或在外面重画。':'拖动画布，按比例按钮恢复原大。';
    renderLayers(focus);setCoords();paintColor();
    const stats=G.visible(extent(),data.masks);
    $('export').disabled=$('review').disabled=!stats.count;
    $('status').textContent=!stats.count?(data.masks.length?'所有遮挡框都在裁切外。请调整裁切范围或添加遮挡框。':'请添加至少一处实色遮挡。'):
      stats.count+' 处可见遮挡，共 '+stats.area.toLocaleString('zh-CN')+' 像素。请核对框外是否还有遗漏。';
    desk.schedule();
    if (from===$('remove')&&from.disabled) focusNear($('add'));
    else if (from===$('finish')&&tool!=='crop') focusNear($('mask'));
    else if (from===$('restore')&&from.disabled) focusNear($('finish'));
    else if (from===$('front')&&from.disabled) focusNear($('layers').querySelector('[aria-current=true]'));
  }
  function record(next,id=current,nextTool=tool) {
    undo.push(state());
    if (undo.length>80) undo.shift();
    redo.length=0;
    const change=tool!==nextTool;
    data=next;current=id;tool=nextTool;
    if (change) desk.setTool();
    refresh();
  }
  function step(source,target,label) {
    if (desk.busy()||locked()) return;
    if (editing) {setCoords();notify('已还原未应用的坐标。');return;}
    if (!source.length) return;
    const restore=rememberLayer();
    target.push(state());
    ({data,current,tool}=source.pop());
    desk.setTool();refresh();
    if (value()) desk.centerBox(value());
    restore?.();notify(label);
  }
  function select(id,focus=true) {
    if (!data.masks.some(q=>q.id===id)) return;
    current=id;
    if (tool!=='mask') {tool='mask';desk.setTool();}
    refresh(focus);
    if (focus) desk.centerBox(active());
  }
  function setTool(to) {
    if (!prepare()||desk.busy()) return;
    tool=to;desk.setTool();refresh();
  }
  function update(box) {
    if (!G.valid(box,image)) return;
    if (tool==='crop') {
      if (G.equal(extent(),box)) return;
      record({...data,crop:G.equal(G.full(image),box)?null:rectKeys(box)});
    } else if (active()) {
      if (G.equal(active(),box)&&active().color===box.color) return;
      record({...data,masks:data.masks.map(q=>q.id===current?{...q,...rectKeys(box),color:box.color||q.color}:q)});
    }
  }
  function append(box) {
    if (!G.valid(box,image)) return;
    if (data.masks.length>=256) {notify('单张图最多支持 256 个遮挡框。');return;}
    const mask={...rectKeys(box),color:box.color||color,id:++nextId};
    record({...data,masks:[...data.masks,mask]},mask.id,'mask');
    desk.centerBox(mask);
  }
  function fromCanvas(type,box) {
    if (tool==='mask'&&type==='new') append(box);
    else update(box);
  }
  function remove() {
    if (!prepare()) return;
    if (tool==='crop') {
      if (data.crop) record({...data,crop:null});
      return;
    }
    if (!active()) return;
    const index=data.masks.indexOf(active());
    const rest=data.masks.filter(q=>q.id!==current);
    record({...data,masks:rest},rest[Math.min(index,rest.length-1)]?.id??null);
    notify('遮挡已移除，可撤销。');
  }
  function prepare() {
    if (!editing||!value()) return true;
    const next={...value()};
    let wrong=null;
    for (const key of pointKeys) {
      const f=$(key);
      f.removeAttribute('aria-invalid');
      if (f.value.trim()===''||!f.validity.valid||!Number.isSafeInteger(f.valueAsNumber)) {wrong=key;break;}
      next[key]=f.valueAsNumber;
    }
    if (!wrong&&!G.valid(next,image)) wrong=next.x+next.w>image.width?'w':'h';
    if (wrong) {
      $('coordError').textContent='请填写整数像素。宽高至少为 1，区域须位于 '+image.width+' × '+image.height+' 的原图内。';
      $(wrong).setAttribute('aria-invalid','true');$(wrong).focus();
      return false;
    }
    if (G.equal(next,value())) setCoords();
    else {
      update(next);
      desk.centerBox(next);
    }
    return true;
  }
  for (const key of pointKeys) {
    on(key,'input',()=>{
      edited=key;editing=true;
      $('coordError').textContent='';
      $(key).removeAttribute('aria-invalid');updateHistory();
    });
    on(key,'keydown',e=>{
      if (e.isComposing) return;
      if (e.key==='Enter') {e.preventDefault();prepare();}
      if (e.key==='Escape') {e.preventDefault();setCoords();}
    });
  }
  click('apply',prepare);click('revert',setCoords);
  click('undo',()=>step(undo,redo,'已撤销。'));click('redo',()=>step(redo,undo,'已重做。'));
  for(const mode of ['mask','crop','pan']) click(mode,()=>setTool(mode));
  click('finish',()=>setTool('mask'));
  click('restore',()=>{if(prepare()&&data.crop)record({...data,crop:null});});
  click('locate',()=>{if(prepare())desk.locate(value());});
  click('remove',remove);
  on('layers','click',e=>{
    const btn=e.target.closest('button[data-mask]');
    if (btn&&prepare()) select(Number(btn.dataset.mask));
  });
  click('front',()=>{
    if (!prepare()||!active()) return;
    record({...data,masks:[...data.masks.filter(q=>q.id!==current),active()]},current,'mask');
  });
  click('add',()=>{
    if (!prepare()) return;
    const region=extent(),center=desk.centerOfImage();
    const w=Math.max(1,Math.round(region.w*.29)),h=Math.max(1,Math.round(region.h*.10));
    const x=G.clamp(Math.round(center.x-w/2),region.x,region.x+region.w-w);
    const y=G.clamp(Math.round(center.y-h/2),region.y,region.y+region.h-h);
    append({x,y,w,h,color});
    if (active()) {desk.centerBox(active());$('canvas').focus({preventScroll:true});}
  });
  click('duplicate',()=>{
    if (!prepare()||!active()) return;
    const q=active(),dx=Math.max(1,Math.round(image.width*.02)),dy=Math.max(1,Math.round(image.height*.02));
    const next=G.translate(image,q,q.x+q.w+dx<=image.width?dx:-dx,q.y+q.h+dy<=image.height?dy:-dy);
    append(next);
  });
  function changeColor(hex) {
    if (!prepare()) {paintColor();return;}
    color=hex.toUpperCase();
    if (active()) update({...active(),color});
    else paintColor();
  }
  for (const swatch of swatches) swatch.addEventListener('click',()=>changeColor(swatch.dataset.color));
  on('color','change',()=>changeColor($('color').value));

  // 对话框和文件导入。上一个图像仅在下一个图像成功解码并确认替换后释放。
  document.querySelectorAll('[data-close]').forEach(btn=>btn.addEventListener('click',()=>btn.closest('dialog').close('cancel')));
  function show(id,focus) {
    desk.cancel();
    const dlg=$(id);dlg.returnValue='';dlg.showModal();
    if (focus) $(focus).focus();
  }
  click('help',()=>show('helpBox'));
  const canReplace=()=>!changed()||new Promise(resolve=>{
    const dlg=$('confirmBox');
    dlg.addEventListener('close',()=>resolve(dlg.returnValue==='yes'),{once:true});
    show('confirmBox');
  });
  click('replace',()=>$('confirmBox').close('yes'));
  function swap(resource,name) {
    const previous=image;
    image=resource;fileLabel=name;nextId=0;
    data={masks:(image.masks||[]).map(q=>({...q,id:++nextId})),crop:null};
    current=data.masks[data.masks.length-1]?.id??null;tool='mask';color='#152831';
    undo.length=redo.length=0;saved=data;
    desk.setTool();desk.fit();refresh();
    previous.dispose();
  }
  let file=null;
  function picked(candidate,invalid=false) {
    file=candidate||null;
    $('picked').textContent=file?cleanName(file.name)+'　·　'+Math.ceil(file.size/1024).toLocaleString('zh-CN')+' KiB':'';
    $('openError').textContent=invalid?'每次只能打开一张图片。请重新选择。':'';
    $('load').disabled=!file;
  }
  function showFiles(files=[]) {
    if (locked()) return;
    $('image').value='';
    picked(files.length===1?files[0]:null,files.length>1);
    show('openBox',file?'load':'image');
  }
  click('open',()=>showFiles());
  on('image','change',()=>picked($('image').files[0]));
  on('openBox','cancel',e=>{if (reading)e.preventDefault();});
  on('openBox','close',()=>{
    // close 在下一次事件循环才触发，不能清掉新打开的一份图片。
    if ($('openBox').open) return;
    file=null;$('image').value='';$('picked').textContent='';});
  function busy(flag) {
    reading=flag;
    $('image').disabled=flag;$('load').disabled=flag||!file;
    $('load').textContent=flag?'正在解码…':'打开图片';
    for (const b of $('openBox').querySelectorAll('[data-close]')) b.disabled=flag;
  }
  click('load',async()=>{
    if (!file||reading) return;
    const item=file;
    $('openError').textContent='';busy(true);
    let pending=null;
    try {
      pending=await window.OpaqueInput.open(item);
      if (!await canReplace()) return;
      swap(pending,cleanName(item.name));pending=null;
      $('openBox').close();
      notify('已在本机打开。拖出矩形来遮挡信息。');
      window.scrollTo(0,0);
    } catch(e) {
      $('openError').textContent=e.message||'没能打开这张图片，请更换文件。';
    } finally {
      pending?.dispose();busy(false);
    }
  });
  click('reset',async()=>{
    if (!await canReplace()) return;
    swap(window.OpaqueTicket.make(),'观星之夜');
    window.scrollTo(0,0);
    if (keyFocus()===$('reset')) focusNear($('canvas'));
    notify('已重新打开虚构示例。');
  });
  let depth=0;
  const hasFiles=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
  function hideDrop(){depth=0;$('drop').hidden=true;}
  document.addEventListener('dragenter',e=>{
    if (!hasFiles(e)) return;
    e.preventDefault();depth++;
    if (!locked()) $('drop').hidden=false;
  });
  document.addEventListener('dragleave',()=>{if (--depth<1) hideDrop();});
  document.addEventListener('dragover',e=>{if(hasFiles(e))e.preventDefault();});
  document.addEventListener('drop',e=>{
    if (!hasFiles(e)) return;
    e.preventDefault();hideDrop();
    if (!locked()) showFiles([...e.dataTransfer.files]);
  });
  window.addEventListener('blur',hideDrop);
  document.addEventListener('paste',e=>{
    if (locked()||e.target.matches('input,textarea,[contenteditable=true]')) return;
    const pics=Array.from(e.clipboardData?.files||[]).filter(f=>f.type.startsWith('image/'));
    if (pics.length) {e.preventDefault();showFiles(pics);}
  });
  // 预览和下载共享完全相同的成品。拒绝把编辑中的画布或原图作为回退文件。
  let exportURL='',ready=null,proofVersion=0;
  function clearProof() {
    ++proofVersion;working=false;ready=null;
    $('download').disabled=true;$('preview').hidden=true;$('inspect').hidden=true;
    $('preview').classList.remove('actual');
    $('proofBox').removeAttribute('aria-busy');
    $('inspect').setAttribute('aria-pressed','false');$('inspect').textContent='查看原大';
    $('flat').removeAttribute('src');
    if (exportURL) {URL.revokeObjectURL(exportURL);exportURL='';}
    $('size').textContent='';$('readback').textContent='';$('proofError').textContent='';
  }
  async function proof() {
    const restore=rememberLayer();
    if (locked()||desk.busy()||!prepare()) return;
    restore?.();
    if (!G.visible(extent(),data.masks).count) {
      notify('请先在裁切范围内添加遮挡。');return;
    }
    clearProof();working=true;
    const token=proofVersion,sourceData=data;
    $('readback').textContent='正在合成并回读核对遮挡像素…';
    $('proofBox').setAttribute('aria-busy','true');
    show('proofBox');
    try {
      // 让浏览器有机会先绘制状态提示。没有与实际进度脱钩的进度条。
      await new Promise(resolve=>setTimeout(resolve,0));
      if (token!==proofVersion) return;
      const result=await window.OpaqueRaster.freeze(image.source,data.crop,data.masks);
      if (token!==proofVersion||sourceData!==data) return;
      const {blob,width,height,verified,maskedPixels,visibleMasks}=result;
      const expected=G.visible(extent(),data.masks);
      if (!verified||maskedPixels!==expected.area||visibleMasks!==expected.count||
          width!==extent().w||height!==extent().h||blob.type!=='image/png') {
        throw new Error('成品尺寸或遮挡面积与编辑结果不一致，已停止导出。');
      }
      exportURL=URL.createObjectURL(blob);
      $('flat').src=exportURL;
      await $('flat').decode();
      if (token!==proofVersion) return;
      if ($('flat').naturalWidth!==width||$('flat').naturalHeight!==height) {
        throw new Error('预览与导出尺寸不符，已停止导出。');
      }
      ready={blob,sourceData,filename:'遮页-'+width+'x'+height+'.png'};
      $('readback').textContent=visibleMasks+' 处遮挡已回读，共核对 '+maskedPixels.toLocaleString('zh-CN')+' 个实色像素。';
      $('size').textContent=width+' × '+height+' px · '+Math.ceil(blob.size/1024).toLocaleString('zh-CN')+' KiB';
      $('preview').hidden=false;$('inspect').hidden=false;$('download').disabled=false;
      $('preview').scrollTop=$('preview').scrollLeft=0;
    } catch(e) {
      if (token!==proofVersion) return;
      $('readback').textContent='';
      $('proofError').textContent=e.message||'无法完成成品校验。请缩小图片后再试。';
    } finally {
      if (token===proofVersion) {
        working=false;$('proofBox').removeAttribute('aria-busy');
      }
    }
  }
  on('proofBox','close',()=>{if (!$('proofBox').open) clearProof();});
  click('export',proof);click('review',proof);
  function magnify(e) {
    if (!ready) return;
    const viewport=$('preview'),flat=$('flat'),r=flat.getBoundingClientRect();
    const px=e.target===flat?(e.clientX-r.left)/r.width:.5;
    const py=e.target===flat?(e.clientY-r.top)/r.height:.5;
    const large=viewport.classList.toggle('actual');
    $('inspect').setAttribute('aria-pressed',String(large));
    $('inspect').textContent=large?'适应窗口':'查看原大';
    viewport.scrollLeft=large?px*flat.naturalWidth-viewport.clientWidth/2:0;
    viewport.scrollTop=large?py*flat.naturalHeight-viewport.clientHeight/2:0;
  }
  click('inspect',magnify);click('flat',magnify);
  click('download',()=>{
    if (!ready||ready.sourceData!==data) return;
    const link=document.createElement('a'),uri=URL.createObjectURL(ready.blob);
    link.href=uri;link.download=ready.filename;
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(uri),60000);
    saved=data;updateHistory();$('proofBox').close();
    notify('已请求下载 PNG，请核对浏览器中的成品。');
  });
  document.addEventListener('keydown',e=>{
    if (locked()||e.defaultPrevented||e.isComposing||e.altKey||desk.busy()) return;
    const key=e.key.toLowerCase();
    if (key==='tab'&&$('notices').classList.contains('show')) requestAnimationFrame(clearFocusArea);
    if (e.repeat&&key==='enter'&&e.target.matches('#undo,#redo,#add,#finish')) {e.preventDefault();return;}
    const control=e.ctrlKey||e.metaKey;
    if (control&&key==='s') {e.preventDefault();proof();return;}
    if (e.target.matches('input,textarea,[contenteditable=true]')) return;
    if (control&&(key==='z'||key==='y')) {
      e.preventDefault();$(key==='y'||e.shiftKey?'redo':'undo').click();
    }
  });
  window.addEventListener('beforeunload',e=>{
    if (changed()) {e.preventDefault();e.returnValue=true;}
  });
  refresh();$('nojs').hidden=true;
  document.body.classList.add('ready');
})();
