/* 遮页内置样例。自绘的虚构票根，所有元素仅由本地 Canvas 和系统字体生成。 */
(() => {
  'use strict';
  const WIDTH = 1440, HEIGHT = 940, HORIZON = 570;
  const ink = '#152831', paper = '#f8f3e5', apricot = '#ffa165';
  const display = '"Songti SC", "STSong", "Noto Serif CJK SC", SimSun, serif';
  const ui = '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif';

  function make() {
    const source = document.createElement('canvas');
    source.width = WIDTH;
    source.height = HEIGHT;
    const g = source.getContext('2d', { alpha: false });
    const tau = 2 * Math.PI;
    let seed = 71239;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    function draw(path, fill, stroke, width = 1) {
      const shape = new Path2D(path);
      if (fill) { g.fillStyle = fill; g.fill(shape); }
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(shape); }
    }
    function rect(x, y, w, h, color) {
      g.fillStyle = color;
      g.fillRect(x, y, w, h);
    }
    function dot(x, y, r, color) {
      g.fillStyle = color;
      g.beginPath();
      g.arc(x, y, r, 0, tau);
      g.fill();
    }
    function arc(x, y, radius, a, b, color, width = 1) {
      g.beginPath();
      g.arc(x, y, radius, a, b);
      g.strokeStyle = color;
      g.lineWidth = width;
      g.stroke();
    }
    function label(text, x, y, font, color, spacing = 0, max = WIDTH) {
      g.fillStyle = color;
      g.font = font;
      g.textBaseline = 'alphabetic';
      const glyphs = Array.from(text);
      const measured = glyphs.map(s => g.measureText(s).width);
      const width = measured.reduce((sum, n) => sum+n, 0) + (glyphs.length-1)*spacing;
      g.save();
      g.translate(x,y);
      if (width > max) g.scale(max/width,1);
      if (spacing) {
        let dx = 0;
        glyphs.forEach((s,i) => { g.fillText(s,dx,0); dx += measured[i]+spacing; });
      } else {
        g.fillText(text,0,0,max);
      }
      g.restore();
    }
    function gradient(x0, y0, x1, y1, stops) {
      const fill = g.createLinearGradient(x0, y0, x1, y1);
      for (const [at, color] of stops) fill.addColorStop(at, color);
      return fill;
    }
    function star(x,y,r,color) {
      g.save();
      g.translate(x,y);
      g.scale(r/12,r/12);
      draw('M0 -16 Q1 -2 12 0 Q1 2 0 16 Q-1 2 -12 0 Q-1 -2 0 -16Z',color);
      g.restore();
    }

    // 顶部版画在纸面内满幅出血。
    g.save();
    g.beginPath();
    g.rect(0,0,WIDTH,HORIZON);
    g.clip();
    rect(0,0,WIDTH,HORIZON,gradient(0,0,0,505,[
      [0,'#061d34'],[.37,'#0c3850'],[.71,'#307981'],[.96,'#93c1af'],[1,'#d0c49d']
    ]));
    const shade = g.createRadialGradient(180,190,90,180,190,565);
    shade.addColorStop(0,'#071e37dc');
    shade.addColorStop(1,'#071e3700');
    rect(0,0,WIDTH,500,shade);
    // 近极地长曝光星轨。分段描弧，让远近层次和亮度各异。
    const px=1125, py=35;
    for (let i=0;i<164;i++) {
      const radius = 42 + random()*570;
      const start = random()*Math.PI*1.1-.1;
      const length = .12 + random()*.63;
      const thickness = .5+random()*1.35;
      const color = i%12===0?'#ffd3a7':'#aad7d6';
      for (let j=0;j<7;j++) {
        g.globalAlpha=(.05+j*.045)*(radius>530?.45:1);
        arc(px,py,radius,start+j*length/7,start+(j+1)*length/7,color,thickness);
      }
      g.globalAlpha = .7;
      dot(px+Math.cos(start+length)*radius,py+Math.sin(start+length)*radius,thickness*.8,color);
      g.globalAlpha=1;
    }
    for (let i=0;i<760;i++) {
      const x=random()*WIDTH, y=random()*401;
      if ((x<600 && y<327 && random()<.9) || (x<750&&y>335)) continue;
      const radius=.35+1.5*random()**3;
      g.globalAlpha=.25+random()*.7;
      dot(x,y,radius,i%17===0?'#ffd097':'#d6f5e5');
    }
    g.globalAlpha=1;
    for (const [x,y,r] of [[646,78,7],[924,166,5],[px,py,9],[559,293,4],[1348,124,7],[688,249,5],[333,106,4]]) {
      star(x,y,r,'#ffedc5');
    }
    // 月面保留套色印刷般的不规则色点和微小斑纹。
    const moonX=782, moonY=190, moonR=83;
    const glow=g.createRadialGradient(moonX,moonY,65,moonX,moonY,194);
    glow.addColorStop(0,'#ffaf6c33');
    glow.addColorStop(1,'#ffc78600');
    rect(moonX-200,moonY-200,400,400,glow);
    dot(moonX,moonY,moonR,gradient(756,104,810,270,[[0,'#ffd090'],[1,'#ff8150']]));
    g.save();
    g.beginPath();
    g.arc(moonX,moonY,moonR,0,tau);
    g.clip();
    for(let i=0;i<145;i++) {
      const x=699+random()*166, y=107+random()*166;
      dot(x,y,random()**3*9, i%3?'#de572019':'#ffe09b38');
    }
    for(let i=0;i<35;i++) {
      const y=210+random()*64;
      rect(693+random()*122,y,14+random()*44,.5+random()*1.1,'#d6412135');
    }
    g.restore();
    arc(moonX,moonY,moonR+10,-2.96,-.36,'#ffdda777',1.5);
    draw('M535 341 Q633 338 683 322 T794 321 L715 325 Q670 330 632 337Z M840 278 Q890 271 915 275 T1016 264 Q940 282 894 278Z M624 243 Q655 235 696 236 T771 239 Q669 239 624 243Z','#eadcb853');
    function ridge(points,color,roughness=4) {
      g.beginPath();
      g.moveTo(0,HORIZON);
      for (let i=1;i<points.length;i++) {
        const [x0,y0]=points[i-1], [x1,y1]=points[i];
        const steps=Math.ceil((x1-x0)/5);
        for (let j=0;j<=steps;j++) {
          const t=j/steps;
          g.lineTo(x0+(x1-x0)*t,y0+(y1-y0)*t+(random()-.5)*roughness);
        }
      }
      g.lineTo(WIDTH,HORIZON);
      g.closePath();
      g.fillStyle=color;
      g.fill();
    }
    ridge([[0,360],[77,359],[150,375],[281,346],[330,362],[421,343],[480,364],[505,358],[570,390],[631,354],[689,362],[803,299],[836,308],[906,274],[973,306],[1021,293],[1093,329],[1256,287],[1309,290],[1440,236]],'#518d90');
    draw('M668 378L803 299L770 340L811 326L755 355L789 346L700 383Z M836 308L906 274L867 316L883 313L846 343L786 357Z M1261 313L1369 266L1440 236V254L1384 285L1404 257L1346 291Z','#8fb4a6');
    ridge([[0,319],[77,346],[125,368],[200,370],[235,382],[284,375],[360,406],[419,391],[459,394],[547,365],[575,367],[611,345],[680,371],[741,386],[845,362],[896,365],[1023,330],[1054,351],[1210,289],[1266,305],[1332,260],[1383,278],[1440,261]],'#276574',6);
    draw('M527 402L611 345L574 395L613 377L562 419Z M664 401L611 345L674 373L716 406Z M788 411L900 365L875 391L944 354L1023 330L968 381L995 379L897 420Z M1218 337L1332 260L1301 314L1363 277L1334 336Z','#387c7d');
    ridge([[0,419],[57,373],[147,338],[177,341],[228,367],[260,377],[285,397],[347,403],[384,423],[463,398],[517,416],[600,425],[691,404],[765,417],[842,400],[869,404],[956,344],[1022,376],[1110,353],[1274,341],[1366,324],[1440,344]],'#16475a',5);
    draw('M0 390L147 338L112 377L165 356L87 427L0 448Z M180 343L228 367L252 399L336 414L278 425L224 391Z M346 455L463 398L398 451Z M510 465L691 404L639 432L602 441L592 451Z M740 474L858 412L829 442L914 395L929 419Z','#1f5964');
    // 溪谷里的亮水与远处微弱灯火。
    draw('M0 435 Q277 414 450 434 T860 433 L945 486 L805 571 H0Z',gradient(450,426,425,563,[[0,'#599797'],[1,'#1c5664']]));
    for(let i=0;i<240;i++) {
      const x=random()*910, y=426+random()*130;
      const color=Math.abs(x-717)<(y-402)*.73&&i%2?'#eab47880':'#9abeb461';
      rect(x,y,1+random()*32,.35+random()*1.65,color);
    }
    ridge([[0,400],[75,384],[192,411],[252,413],[371,447],[513,467],[556,503],[812,552],[881,552],[1100,485],[1440,495]],'#10394d',4);
    ridge([[0,534],[145,538],[233,552],[551,526],[650,532],[717,516],[802,514],[890,490],[931,492],[1010,466],[1100,476],[1250,404],[1300,383],[1370,373],[1440,357]],'#103847',6);
    for (let i=0;i<70;i++) {
      const x=261+random()*227, y=421+(x-261)*.225+random()*7;
      rect(x,y,random()*2.3+1,1.7,i%3?'#ffcca4':'#ff885c');
    }

    function pine(x,y,h,color) {
      g.save();
      g.translate(x,y);
      g.scale(h/70,h/70);
      draw('M-1 0L-1 -8L-14 -7L-7 -14L-13 -13L-5 -23L-11 -20L-6 -30L-9 -28L-4 -38L-7 -36L-3 -46L-5 -45L0 -70L4 -47L2 -49L7 -36L4 -38L9 -27L5 -29L11 -19L5 -22L13 -11L8 -12L14 -7L1 -8L1 0Z',color);
      g.restore();
    }
    for (let i=0;i<155;i++) {
      const x=930+random()*520, y=488-(x-930)*.27;
      pine(x,y,11+random()**2*53,'#103847');
    }
    // 天文台主楼与环形基座。
    const shadow='#092439', ocean='#31616a', brass='#ffbb73';
    draw('M912 445H1000V472H930L906 461Z',ocean);
    rect(902,435,101,10,shadow);
    rect(930,446,72,29,'#193f50');
    for(let i=0;i<4;i++) rect(936+16*i,451,9,10,brass);
    rect(911,402,3,34,shadow);
    rect(910,399,5,4,apricot);
    draw('M906 417H922M907 422H919M957 435V421H983V435',null,shadow,2);
    draw('M998 348 Q1118 374 1240 349 V467 Q1118 486 998 465Z',gradient(998,0,1238,0,[
      [0,'#ddbc8e'],[.08,'#98b39f'],[.35,'#668f8a'],[.52,'#346475'],[.8,'#13394e'],[1,shadow]
    ]));
    draw('M997 348 Q1118 370 1240 349 V388 Q1118 404 997 388Z',shadow);
    draw('M989 352 Q1112 380 1248 352 L1248 367 Q1113 392 989 367Z','#123a50');
    draw('M997 430 Q1117 449 1240 430 V442 Q1117 460 997 442Z M995 462 Q1117 479 1240 462 V475 H995Z','#0a2a3d');
    // 狭窗跟随圆柱体的透视缩短。
    for(let i=0;i<12;i++) {
      const t=(i+.5)*Math.PI/12, x=1118-Math.cos(t)*112, w=14*Math.sin(t);
      const y=397+9*Math.sin(t);
      rect(x-w/2,y,w,23,shadow);
      if (i!==3&&i!==6&&i<9) rect(x-w/2+1,y+2,Math.max(1,w-2),18,brass);
      rect(x-w/2,y+8,w,2,shadow);
    }
    // 圆顶狭缝、分瓣金属、可见的镜筒。
    g.save();
    const dome=new Path2D('M996 355 C992 191 1242 171 1242 355 Q1118 376 996 355Z');
    g.clip(dome);
    rect(990,200,260,179,gradient(992,258,1225,340,[
      [0,'#fae2b4'],[.24,'#c5ceaf'],[.49,'#80a498'],[.61,'#507985'],[.78,'#24536a'],[1,'#0c3146']
    ]));
    draw('M1111 220Q1200 264 1180 370 M1111 222Q1240 254 1224 370 M1110 220Q1140 265 1116 371 M1110 222Q986 254 1006 365 M1110 222Q1020 270 1029 366 M990 318Q1125 340 1258 318 M997 286Q1130 304 1242 287 M990 348Q1118 364 1252 348',null,'#0d36436e',2);
    draw('M990 350Q1118 370 1250 351M1001 288Q1110 308 1250 290',null,'#fff0b74d',2);
    draw('M1032 370Q1030 256 1090 222L1134 222Q1088 274 1092 370Z',shadow,'#f3d297',6);
    draw('M1037 357Q1036 261 1094 219 L1122 222Q1081 267 1082 360Z','#061a2b');
    g.restore();
    draw('M996 352C992 191 1242 171 1242 354',null,'#0b293c',3);
    draw('M994 347Q1119 372 1247 348L1247 356Q1119 383 994 355Z','#092237');
    draw('M996 341Q1118 364 1242 342',null,'#fce0a78f',2);
    g.save();
    g.translate(1065,310);
    g.rotate(.7);
    rect(-135,-14,140,28,shadow);
    rect(-124,-20,88,40,gradient(0,-20,0,20,[[0,'#fae3b4'],[.3,'#b2bc99'],[.53,'#61918b'],[.87,'#1e5365'],[1,shadow]]));
    for (const x of [-129,-110,-52,-42]) {
      rect(x,-22,7,44,shadow);
      rect(x,-21,2,37,'#ecaa66');
    }
    rect(-138,-23,9,46,'#071d31');
    rect(-142,-19,4,38,'#abc4a8');
    rect(-27,-16,6,32,'#c4bc95');
    g.restore();
    // 屋顶护栏和观测台旁的低平附楼。
    draw('M1275 405H1356V452H1275Z','#547d78');
    rect(1262,399,101,9,'#0d3447');
    rect(1290,420,69,21,'#072637');
    rect(1294,424,54,10,'#ffc57c');
    for(let i=0;i<3;i++)rect(1306+i*14,422,3,15,shadow);
    draw('M993 371Q1118 396 1245 371 M993 379Q1118 404 1245 379',null,'#082537',2);
    for(let i=0;i<14;i++) {
      const t=i/13;
      rect(993+252*t,370+48*t*(1-t),2,19,'#092539');
    }
    ridge([[0,415],[47,417],[213,457],[295,490],[393,495],[492,564],[620,542],[655,531],[729,527],[754,508],[828,510],[912,464],[965,463],[999,458],[1081,463],[1158,454],[1238,455],[1260,436],[1330,445],[1440,421]],'#092539',6);
    for (let i=0;i<62;i++) {
      const x=random()*495;
      pine(x,412+x*.31,15+random()**1.5*65,'#092539');
    }
    draw('M890 570 Q827 530 958 513 T1024 478 L1043 476 Q1091 503 960 519 T927 570Z','#27616b');
    draw('M902 570 Q833 531 962 515 T1034 477',null,'#f89a5c',2.7);
    for(const [x,y] of [[875,536],[912,524],[991,511],[1040,499],[1043,486]]) {
      rect(x,y-10,2,11,'#9c7059');
      dot(x+1,y-10,8,'#f7a15314');
      dot(x+1,y-10,2.5,'#ffcb88');
    }
    for(let i=0;i<170;i++) {
      const x=random()*WIDTH;
      if(x>775&&x<1060)continue;
      const h=random()**2*88+(x>1284||x<250?58:0);
      pine(x,571+random()*15,15+h,'#061c2c');
    }
    for (const [x,h] of [[26,263],[118,188],[308,133],[1330,202],[1384,287],[1432,252],[1297,150]]) {
      pine(x,584,h,'#061c2c');
    }
    // 原创星芒标记与标题。
    arc(99,80,24,0,tau,'#f5eed4',2);
    g.save();
    g.translate(99,80);
    g.rotate(-.46);
    draw('M-29 -6C-56 11 8 16 32 1Q42 -6 25 -7',null,'#f5eed4',2.3);
    g.restore();
    star(99,80,12,'#ffab72');
    label('浮光天文台',143,91,'580 31px '+ui,'#fff5da',5,275);
    label('观星之夜',67,239,'700 119px '+display,'#fff4dc',7,540);
    rect(78,291,43,3,apricot);
    label('STARGAZING NIGHT',141,300,'550 23px '+ui,'#fce7bd',5.6,410);
    g.restore();

    // 信息区基于原图像素定位。姓名、邮箱两项均为演示文字。
    rect(0,HORIZON,WIDTH,HEIGHT-HORIZON,paper);
    rect(0,HORIZON,WIDTH,5,'#ed8556');
    label('夜间观测预约凭证',75,665,'620 44px '+ui,ink,2.6,680);
    g.save();
    g.setLineDash([12,9]);
    draw('M0 713H1440',null,'#aba892',1.7);
    g.restore();
    draw('M998 627V613H1012 M1350 613H1364V627 M1364 656V670H1350 M1012 670H998V656',null,'#b24828',3);
    label('虚构示例 · 不可入场',1023,653,'560 30px '+ui,'#9f3c22',2.2,320);
    draw('M438 767V878M797 767V878',null,'#b6b7a7',1.5);
    const field='550 27px '+ui, secondary='#465c5b';
    label('观测场次',76,790,field,secondary,2,330);
    label('示例访客姓名',512,790,field,secondary,2,250);
    label('演示邮箱',873,790,field,secondary,2,400);
    label('夏夜场',74,864,'610 42px '+ui,ink,2,144);
    label('20:30',235,865,'600 48px '+ui,ink,0,168);
    const masks = [
      {x:512,y:810,w:198,h:74,color:ink},
      {x:873,y:810,w:477,h:74,color:ink}
    ];
    label('访客甲',528,864,'600 43px '+ui,ink,4,162);
    label('star@example.org',890,862,'540 42px '+ui,ink,0,436);

    // 固定种子的细小纸纹，不依赖外部图片。
    const tile=document.createElement('canvas');
    tile.width=tile.height=197;
    const tg=tile.getContext('2d');
    const noise=tg.createImageData(tile.width,tile.height);
    for (let i=0;i<noise.data.length;i+=4) {
      const value=random()>.5?255:0;
      noise.data[i]=noise.data[i+1]=noise.data[i+2]=value;
      noise.data[i+3]=Math.floor(15*random());
    }
    tg.putImageData(noise,0,0);
    g.fillStyle=g.createPattern(tile,'repeat');
    g.globalAlpha=.7;
    g.fillRect(0,0,WIDTH,HORIZON);
    g.globalAlpha=.24;
    g.fillRect(0,HORIZON,WIDTH,HEIGHT-HORIZON);
    g.globalAlpha=1;
    return {
      source,width:WIDTH,height:HEIGHT,kind:'sample',masks,
      dispose() { source.width=source.height=0; }
    };
  }
  window.OpaqueTicket=Object.freeze({make});
})();
