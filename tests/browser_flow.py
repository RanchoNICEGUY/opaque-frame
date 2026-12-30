"""从真实 HTML 入口测试「遮页」。不读取真实图片或系统剪贴板。"""
import argparse
from time import monotonic
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from support import ROOT,server
from png_check import source,decode,verify

def file(name,raw,mime='image/png'):
    return {'name':name,'mimeType':mime,'buffer':raw}

def suite(browser,entry,width,height,label,forced=False):
    mobile=width<=600
    ctx=browser.new_context(viewport={'width':width,'height':height},is_mobile=mobile,has_touch=mobile,
        forced_colors='active' if forced else 'none',reduced_motion='reduce' if forced or mobile else 'no-preference',
        locale='zh-CN',accept_downloads=True,service_workers='block')
    requests,errors,checks=[],[],[]
    base=entry.rsplit('/',1)[0]+'/' if entry.startswith('file:') else entry
    def route(r):
        if r.request.url.startswith((base,'data:','blob:','about:')):return r.continue_()
        requests.append(r.request.resource_type)
        return r.abort()
    ctx.route('**/*',route)
    ctx.add_init_script("""window.cspErrors=[];document.addEventListener('securitypolicyviolation',e=>window.cspErrors.push(e.violatedDirective));""")
    p=ctx.new_page();p.set_default_timeout(8000)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text) if m.type=='error' and 'ERR_ABORTED' not in m.text else None)
    cdp=ctx.new_cdp_session(p) if mobile else None
    def check(key,result,extra=None):
        if not result:raise AssertionError((width,len(checks)+1,key,extra,errors))
        checks.append(key)
    def e(selector):return p.locator(selector)
    def click(selector):e(selector).click()
    def see(selector):return e(selector).is_visible()
    def value(id):return e('#'+id).input_value()
    def text(id):return e('#'+id).text_content()
    def key(k):p.keyboard.press(k)
    def rect():return tuple(int(value(k)) for k in 'xywh')
    def setRect(coords):
        for k,n in zip('xywh',coords):p.fill('#'+k,str(n))
        click('#apply')
    def count():return e('#layers button').count()
    def close(sel):e(sel).wait_for(state='hidden')
    def download():
        with p.expect_download() as event:
            click('#download')
        d=event.value
        assert not d.failure()
        return d.suggested_filename,d.path().read_bytes()
    def export():
        click('#export')
        e('#download:enabled').wait_for(state='visible')
    def select(item):
        click('#open')
        p.set_input_files('#image',item)
        click('#load')
    def reset():
        click('#reset')
        if see('#confirmBox'):click('#replace')
        p.wait_for_function("()=>document.querySelectorAll('#layers button').length===2 && !document.getElementById('example').hidden")
    def drag(a,b,escape=False):
        e('#canvas').scroll_into_view_if_needed()
        box=e('#canvas').bounding_box()
        x0,y0=box['x']+a[0],box['y']+a[1];x1,y1=box['x']+b[0],box['y']+b[1]
        if mobile:
            def event(mode,x,y):
                arr=[] if mode in ('touchCancel','touchEnd') else [{'x':x,'y':y,'id':1}]
                cdp.send('Input.dispatchTouchEvent',{'type':mode,'touchPoints':arr})
            event('touchStart',x0,y0)
            for j in range(1,9):event('touchMove',x0+(x1-x0)*j/8,y0+(y1-y0)*j/8)
            event('touchCancel' if escape else 'touchEnd',x1,y1)
        else:
            p.mouse.move(x0,y0);p.mouse.down();p.mouse.move(x1,y1,steps=8)
            if escape:key('Escape')
            p.mouse.up()
        p.wait_for_timeout(60)
    def zoomed_origin():
        # 100% 显示时以画布中心为图像中心。
        r=e('#canvas').bounding_box()
        return ((r['width']-200)/2,(r['height']-128)/2)
    def one_to_one(x,y):
        ox,oy=zoomed_origin();return ox+x,oy+y
    def viewport(note):
        dims=p.evaluate("()=>[innerWidth,document.documentElement.scrollWidth]")
        check(note,dims[1]<=dims[0],dims)
    p.goto(entry,wait_until='load')
    e('body.ready').wait_for()
    check('加载虚构票根',see('#example') and count()==2 and '观星' in text('filename'))
    check('默认选区是演示邮箱',rect()==(873,810,477,74))
    check('实色遮挡像素数', '49,950' in text('status'))
    check('无初始编辑',not see('#dirty') and e('#undo').is_disabled())
    viewport('初始布局')
    click('#help');check('键盘说明',see('#helpBox'))
    key('Escape')
    check('关闭说明焦点归还',p.evaluate("document.activeElement.id==='help'"))
    export()
    check('先解码再开放保存',see('#flat') and e('#download').is_enabled() and '49,950' in text('readback'))
    check('显示 PNG 实际尺寸','1440 × 940' in text('size'))
    click('#inspect')
    check('原大视图可滚动',p.eval_on_selector('#preview','e=>e.scrollWidth>e.clientWidth&&e.classList.contains("actual")'))
    click('#inspect')
    check('恢复适应窗口',p.eval_on_selector('#preview','e=>!e.classList.contains("actual")'))
    name,contents=download()
    check('副本只用中性名称',name=='遮页-1440x940.png')
    w,h,rows=decode(contents)
    check('真实 RGB8 PNG 回读',(w,h)==(1440,940))
    expected=bytes.fromhex('152831')
    check('逐行核对两块完整遮挡',all(row[512*3:710*3]==expected*198 and row[873*3:1350*3]==expected*477 for row in rows[810:884]))
    click('#layers li:first-child button')
    check('切换遮挡框',rect()==(512,810,198,74))
    click('#duplicate')
    check('复制并选择新框',count()==3 and rect()[2:]==(198,74))
    click('#undo');check('撤销添加',count()==2)
    click('#redo');check('重做添加',count()==3)
    click('#remove');check('移除选中框',count()==2)
    p.fill('#x','1400')
    click('#apply')
    check('拒绝越界坐标且焦点指向错误',see('#coordError') and p.evaluate("document.activeElement.getAttribute('aria-invalid')==='true'"))
    key('Escape')
    check('还原坐标草稿',not see('#coordError') and not see('#editrow'))
    click('#crop')
    setRect((0,0,380,240))
    check('裁切后遮挡全部出界停止导出',e('#export').is_disabled() and '裁切外' in text('status'))
    click('#restore')
    check('恢复整张可导出',e('#export').is_enabled() and rect()==(0,0,1440,940))
    click('#finish')
    click('#in')
    check('放大比率变化',text('actual')!='100%')
    click('#actual')
    check('原大视图',text('actual')=='100%')
    click('#pan')
    check('平移工具',see('#panNote'))
    click('#mask');click('#fit')
    click('#reset')
    check('替换前提示未保存',see('#confirmBox'))
    key('Escape');check('取消替换保留编辑',see('#dirty'))
    reset()
    for num,(filename,blob,mime) in enumerate([
        ('图形.svg',b'<svg xmlns="http://www.w3.org/2000/svg"></svg>','image/svg+xml'),
        ('损坏.png',b'wrong file','image/png'),
        ('动图.gif',b'GIF89a','image/gif'),
        ('超限.jpg',b'\0'*(24*1024*1024+1),'image/jpeg'),
    ]):
        select(file(filename,blob,mime))
        e('#openError').wait_for(state='visible')
        check('拒绝不合规输入 '+str(num+1),see('#openError') and count()==2 and see('#example'))
        key('Escape')
    raw=source()
    select(file('测试原图.png',raw))
    close('#openBox')
    check('合成静态图真实导入',not see('#example') and '200 × 128' in text('sourceSize') and count()==0)
    check('禁止直接导出未经遮挡的原图',e('#export').is_disabled() and e('#review').is_disabled())
    click('#actual')
    drag(one_to_one(24,24),one_to_one(104,72))
    check('拖出实色框',count()==1)
    q=rect()
    check('屏幕坐标转换至原图',all(abs(a-b)<=2 for a,b in zip(q,(24,24,80,48))),q)
    drag(one_to_one(64,48),one_to_one(76,56))
    moved=rect()
    check('移动遮挡框',10<=moved[0]-q[0]<=14 and 6<=moved[1]-q[1]<=10,moved)
    corner=(moved[0]+moved[2],moved[1]+moved[3])
    drag(one_to_one(*corner),one_to_one(corner[0]+15,corner[1]+12))
    grown=rect()
    check('右下角改变尺寸',grown[2]>=moved[2]+12 and grown[3]>=moved[3]+10,grown)
    drag(one_to_one(80,60),one_to_one(110,95),escape=True)
    check('取消拖动还原',rect()==grown,rect())
    e('#canvas').focus();key('ArrowLeft');key('Shift+ArrowUp')
    check('键盘微调与十像素移动',rect()==(grown[0]-1,grown[1]-10,grown[2],grown[3]))
    key('Control+z');check('快捷键撤销',rect()[1]==grown[1])
    key('Control+Shift+z');check('快捷键重做',rect()[1]==grown[1]-10)
    setRect((20,20,90,45))
    click('.jade')
    check('实色选择',text('hex')=='#006957')
    click('#add');setRect((75,30,90,65))
    click('.rust')
    check('第二层颜色与坐标',rect()==(75,30,90,65) and text('hex')=='#BA3F20')
    click('#crop')
    setRect((4,15,135,70))
    check('显示裁切后尺寸',text('outputSize')=='135 × 70 px')
    click('#finish')
    export()
    name,buf=download()
    check('文件名不含原图名称',name=='遮页-135x70.png' and '测试' not in name)
    width1,height1,rows=decode(buf)
    check('成品只含 RGB 和标准数据块',(width1,height1)==(135,70))
    c1=(20,20,90,45,(0,105,87));c2=(75,30,90,65,(186,63,32));crop=(4,15,135,70)
    area=verify(rows,crop,[c1,c2])
    check('逐像素核对裁切去重、交叠遮挡、框外原图和透明铺白',area==90*45+64*55-35*35,area)
    check('已请求保存后清除未导出提示',not see('#dirty'))
    click('#layers li:first-child button');click('#front')
    check('改变遮挡顺序',e('#front').is_disabled() and text('hex')=='#006957')
    click('#review');e('#download:enabled').wait_for(state='visible')
    name,changed=download()
    check('置顶后只改变交叠区',changed!=buf and verify(decode(changed)[2],crop,[c2,c1])==area)
    click('#undo');export()
    check('撤销置顶后原输出逐字节一致',download()[1]==buf)
    click('#remove');click('#remove')
    check('无可见遮挡时禁止导出',count()==0 and e('#export').is_disabled())
    click('#undo');check('撤销恢复遮挡',count()==1 and e('#export').is_enabled())
    select(file('替换图片.png',source(80,48)))
    e('#confirmBox').wait_for(state='visible')
    key('Escape')
    close('#confirmBox')
    e('#load:enabled').wait_for(state='visible')
    check('成功解码后取消替换，原编辑仍在',see('#openBox') and count()==1 and '200 × 128' in text('sourceSize'))
    key('Escape');close('#openBox')
    reset()
    p.evaluate("""() => {
        const t=new DataTransfer(); t.items.add(new File([new Uint8Array([0,1])],'错误示例.png',{type:'image/png'}));
        document.dispatchEvent(new DragEvent('drop',{dataTransfer:t,cancelable:true,bubbles:true}));
    }""")
    check('拖放只选中待确认文件',see('#openBox') and '错误示例' in text('picked') and count()==2)
    key('Escape')
    p.evaluate("""() => {
        const t=new DataTransfer(); t.items.add(new File([new Uint8Array([0,1])],'粘贴图片.png',{type:'image/png'}));
        document.body.dispatchEvent(new ClipboardEvent('paste',{clipboardData:t,cancelable:true,bubbles:true}));
    }""")
    p.wait_for_timeout(120)
    check('合成粘贴事件只选中待确认文件',see('#openBox') and '粘贴图片' in text('picked') and count()==2)
    key('Escape')
    # 使用合成票根检查重绘、撤销末项与导出弹窗后的键盘位置。
    def focused(selector):
        return p.evaluate("s=>document.hasFocus() && document.activeElement.matches(s)",selector)
    def focus(selector):
        e(selector).focus()
    click('#add')
    p.fill('#w','56')
    focus('#apply');key('Enter')
    check('应用后焦点仍在可操作控件',focused('button:enabled,input:enabled') and value('w')=='56')
    row='[data-mask="3"]'
    focus(row);key('Control+z')
    check('撤销后第三个框保留焦点',focused(row) and value('w')!='56')
    key('Control+Shift+z')
    check('重做后列表保留焦点',focused(row) and value('w')=='56')
    focus('#undo');key('Enter');key('Enter')
    check('最后一次撤销转到重做',focused('#redo') and e('#undo').is_disabled() and count()==2)
    key('Enter');key('Enter')
    check('最后一次重做转到撤销',focused('#undo') and e('#redo').is_disabled() and count()==3)
    p.fill('#w','72')
    focus(row);key('Control+s')
    e('#download:enabled').wait_for()
    key('Escape');close('#proofBox')
    check('从列表触发导出应用数值并归还焦点',focused(row) and value('w')=='72' and '72' in text('layers'))
    reset()
    # 使用 Tab 触发浏览器的原生滚动，提示不可盖住已聚焦的控件。
    focus('#canvas')
    key('Shift+ArrowRight')
    key('Control+z')
    focus('#add')
    key('Enter')
    surface=p
    note='#notices'
    expected='已撤销。'
    surface.wait_for_timeout(185)
    read_note="""sel=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
        const tip=document.querySelector(sel), f=document.activeElement;
        const a=tip.getBoundingClientRect(), b=f.getBoundingClientRect();
        const visible=b.right>0&&b.bottom>0&&b.x<innerWidth&&b.y<innerHeight&&f.matches(':focus-visible');
        const overlap=visible&&b.x<a.right&&b.right>a.x&&b.y<a.bottom&&b.bottom>a.y;
        done([tip.textContent,tip.getAttribute("role"),tip.getAttribute("aria-live"),
          Number(getComputedStyle(tip).opacity)>0,overlap,f.id||f.tagName,visible])
    })))"""
    samples=[]
    for n in range(18):
        if n:key('Tab')
        samples.append(surface.evaluate(read_note,note))
    live=[r for r in samples if r[3]]
    check('提示保留原文与读屏语义',len(live)>=3 and all(r[:3]==[expected,'status','polite'] for r in live),samples[:2])
    check('连续 Tab 后提示不遮挡当前控件',sum(r[6] for r in live)>2 and not any(r[4] for r in live),[r for r in live if r[4]])
    reset()
    viewport('结束时布局')
    check('无网络越界',not requests,requests)
    check('无内容策略违规',not p.evaluate('window.cspErrors'),p.evaluate('window.cspErrors'))
    check('无运行时错误',not errors,errors)
    ctx.close()
    return {'入口':label,'宽度':width,'高度':height,'触控模拟':mobile,'强制配色':forced,'项目数':len(checks),'项目':checks}

def main():
    arg=argparse.ArgumentParser()
    arg.add_argument('--json',type=Path,help='可选的本地结果路径')
    arg.add_argument('--quick',action='store_true',help='只跑文件入口桌面版')
    arg.add_argument('--channel',default='chrome',help='默认为本机 Google Chrome')
    arg.add_argument('--folder',type=Path,default=ROOT,help='静态站目录，可验证解压后的文件')
    args=arg.parse_args()
    folder=args.folder.resolve()
    start=monotonic()
    report={'浏览器':'','入口验收':[]}
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel=args.channel,headless=True)
        report['浏览器']=b.version
        def run(url,width,height,label,forced=False):
            result=suite(b,url,width,height,label,forced)
            print(label,width,result['项目数'],'项通过',flush=True)
            report['入口验收'].append(result)
        run((folder/'index.html').as_uri(),1440,960,'本地文件')
        if not args.quick:
            with server(folder) as entry:
                run(entry,390,844,'嵌套静态站')
                run(entry,1100,760,'嵌套静态站',forced=True)
        b.close()
    report['合计']=sum(r['项目数'] for r in report['入口验收'])
    print(report['合计'],'项，耗时',round(monotonic()-start,2),'秒')
    if args.json:args.json.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

if __name__=='__main__':main()
