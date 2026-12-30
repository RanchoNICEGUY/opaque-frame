/* 每一个图标仅接收预定义图形名。 */
(() => {
  'use strict';
  const paths = {
    undo:'M9 5 3 11l6 6M3 11h11c4 0 6 2 6 6v2',
    redo:'m15 5 6 6-6 6m6-6H10c-4 0-6 2-6 6v2',
    open:'M3 20V6q0-2 2-2h5l2 3h7q2 0 2 2v1M3 20l2.8-9h16l-3 9Z',
    question:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9.3 9a2.8 2.8 0 1 1 4.2 2.5c-1 .6-1.5 1.1-1.5 2.1M12 17v.1',
    export:'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
    minus:'M5 12h14',plus:'M12 5v14M5 12h14',
    fit:'M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4M8 9h8v6H8Z',
    mask:'M4 6h16v12H4ZM7 11h10m-10 2h10',
    crop:'M6 3v15h15M3 6h15v15M10 14l10-10',
    hand:'M7 12V6a1.7 1.7 0 0 1 3.4 0v5M10.4 10V4.5a1.7 1.7 0 1 1 3.4 0v6M13.8 10V6a1.7 1.7 0 1 1 3.4 0v6M17.2 11V9a1.65 1.65 0 0 1 3.3 0v5c0 4-3 7-7 7h-1q-3 0-6-3L3 13q-1-2 1-2c1 0 2 1 3 2v-2',
    image:'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM3 17l5-5 4 4 3-3 6 5M15 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0',
    right:'M4 12h16l-5-5m5 5-5 5',
    target:'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM12 2v5m0 10v5M2 12h5m10 0h5M12 12h.1',
    check:'m5 12 5 5L20 7',
    duplicate:'M9 9h11v11H9zM5 15H4V4h11v1',
    front:'M9 4h11v11H9ZM9 9H4v11h11v-5',
    trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
    shield:'M4 6q5 0 8-3 3 3 8 3v6q0 6-8 9-8-3-8-9ZM8.5 12l2.5 2.5L16 10',
    eye:'M2 12q4-7 10-7t10 7q-4 7-10 7T2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    lock:'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5ZM12 14v3',
    close:'M6 6l12 12M6 18 18 6'
  };
  const ns='http://www.w3.org/2000/svg';
  function icon(name) {
    const svg=document.createElementNS(ns,'svg');
    for (const [key,value] of Object.entries({
      viewBox:'0 0 24 24','aria-hidden':'true',focusable:'false',fill:'none',
      stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round'
    })) svg.setAttribute(key,value);
    const path=document.createElementNS(ns,'path');
    path.setAttribute('d',paths[name]);svg.append(path);return svg;
  }
  document.querySelectorAll('[data-icon]').forEach(el=>el.prepend(icon(el.dataset.icon)));
  window.OpaqueArt=Object.freeze({icon});
})();
