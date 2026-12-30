// scene.js: the 3D view, drawn with three.js (loaded from vendor/).
//
// build() turns the layout into 3D: slabs, walls with their windows, stairs,
// the study roof, neighbours and roads, then furniture, electric points with
// their cables, and water points with their pipes. Everything is made of boxes
// in the house frame (see geometry.js) and mirrored when the side road is on the left.
// The heat view colours each face of each building part by the sunlight it absorbs.

import { L, V, hub } from './state.js';
import { C, USES, FURN, CIRC_COLORS } from './data.js';
import { $, r2, rad, deg, cells, inRect, unionIv, subIv } from './util.js';
import { sunAt, sunVec, beam, diffuse, fmtTime } from './sun.js';
import { TH, SLAB, IW, nF, E, H, Wd, Dp, sx, faceDeg, roomsOn, roomAt, isTerrace, stairRect, voidsFor, intWalls, mountPos, elecZ, waterZ, tankDims, WALLMOUNT } from './geometry.js';
import { elecRoute, waterRoutes } from './systems.js';

// Load the three.js files from vendor/ one after another (they depend on each other).
export function loadThree(){
  if (window.THREE && window.THREE.OrbitControls) return Promise.resolve();
  const one = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); });
  return one('vendor/three.min.js').then(() => one('vendor/OrbitControls.js')).then(() => one('vendor/BufferGeometryUtils.js'));
}

export function init3D(view){
  const T = window.THREE;
  if (!T || !T.OrbitControls) throw new Error('The 3D library did not load.');
  const phone = Math.min(screen.width, screen.height) < 700;           // smaller shadow maps and fewer pixels on phones
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new T.WebGLRenderer({antialias:!phone, alpha:true, preserveDrawingBuffer:true});
  renderer.setPixelRatio(Math.min(phone ? 1.5 : 2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  view.prepend(renderer.domElement);
  renderer.domElement.setAttribute('tabindex','0');
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(38, 1, 0.3, 500);
  const controls = new T.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !reduce; controls.maxPolarAngle = Math.PI*0.495; controls.minDistance = 3; controls.maxDistance = 120;
  scene.add(new T.HemisphereLight(0xffffff, 0x8a7a66, 0.6));
  const sunL = new T.DirectionalLight(0xfff1d6, 1);
  sunL.castShadow = true; sunL.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
  Object.assign(sunL.shadow.camera, {left:-22, right:22, top:22, bottom:-22, near:1, far:140});
  sunL.shadow.bias = -0.0005; sunL.shadow.normalBias = 0.02;
  sunL.target.position.set(0, 5, 0); scene.add(sunL, sunL.target);
  const sunBall = new T.Mesh(new T.SphereGeometry(0.9, 20, 14), new T.MeshBasicMaterial({color:0xffc83a})); scene.add(sunBall);
  const arcMat = new T.LineDashedMaterial({color:0xffb020, dashSize:0.6, gapSize:0.4}); let arc = null;
  const ground = new T.Mesh(new T.PlaneGeometry(160, 160), new T.MeshLambertMaterial({color:0xb9b1a3}));
  ground.rotation.x = -Math.PI/2; ground.position.y = -0.17; ground.receiveShadow = true; scene.add(ground);

  const mats = {};
  const FM = {wood:0xb07a4a, wood2:0x6e4b32, paleWood:0xd9c3a0, fabric:0x5f7f99, cushion:0x87a2b8, white:0xf3f1ec, dark:0x2f3133, metal:0xa9afb5, stone:0x8d8a86,
    fridge:0xe8eaec, glassF:0x9fd3ea, stool:0x8a5a35, tyre:0x1f1f1f, bikeBody:0xb23a2a, pot:0xb8643c, soil:0x5b3d27, plant:0x4f8a3c, plant2:0x6aa84f, rug:0xc9a27a,
    mirror:0xcfe3ea, bk1:0x9b2c2c, bk2:0x2b5c8a, bk3:0xc79a3b, bk4:0x3d6b4a, steel:0xd5d9dd, pumpBlue:0x1d5fa8, chrome:0xd0d4d8, socket:0xfafafa, grey:0x8b9096, lamp:0xfff2c0};
  const matFor = k => {
    if (mats[k]) return mats[k];
    let m;
    if (k.startsWith('fin:')) m = new T.MeshLambertMaterial({color:(USES[k.slice(4)]||USES.other).c});
    else if (k.startsWith('wire:')) m = new T.MeshBasicMaterial({color:new T.Color(k.slice(5))});
    else if (k === 'pipeS') m = new T.MeshLambertMaterial({color:0x1c7ed6});
    else if (k === 'pipeP') m = new T.MeshLambertMaterial({color:0x0ca678});
    else if (k === 'pipeD') m = new T.MeshLambertMaterial({color:0x7d746a});
    else if (k === 'lampOn') m = new T.MeshBasicMaterial({color:0xfff2c0});
    else if (C[k]){ m = new T.MeshLambertMaterial({color:C[k].color}); if (C[k].glass){ m.transparent = true; m.opacity = 0.35; m.depthWrite = false; } if (k === 'neighbour'){ m.transparent = true; m.opacity = 0.28; m.depthWrite = false; } }
    else if (FM[k] != null){ m = new T.MeshLambertMaterial({color:FM[k]}); if (k === 'glassF'){ m.transparent = true; m.opacity = 0.35; m.depthWrite = false; } }
    else m = new T.MeshLambertMaterial({color:0xcccccc});
    m.userData.base = {op:m.opacity, tr:m.transparent, dw:m.depthWrite};
    return mats[k] = m;
  };
  const edgeMat = new T.LineBasicMaterial({color:0x2a2825, transparent:true, opacity:0.28});
  const selMat = new T.LineBasicMaterial({color:0xff6a00});
  const heatMat = new T.MeshBasicMaterial({vertexColors:true});
  const ray = new T.Raycaster();
  let house = null, levels = [], nbGroup = null, parts = [], picks = [], tags = [], selHelper = null;

  function world(x, y){ return [sx()*(x - Wd()/2), Dp()/2 - y]; }
  // box in house frame: x across from the neighbour wall, y back from the highway, z up
  function box(k, lvl, x0,x1, y0,y1, z0,z1, o={}){
    if (x1 < x0) [x0,x1] = [x1,x0]; if (y1 < y0) [y0,y1] = [y1,y0];
    if (x1-x0 < 1e-3 || y1-y0 < 1e-3 || z1-z0 < 1e-3) return null;
    const g = new T.BoxGeometry(x1-x0, z1-z0, y1-y0);
    const m = new T.Mesh(g, o.mat || matFor(k));
    const [X, Z] = world((x0+x1)/2, (y0+y1)/2);
    m.position.set(X, (z0+z1)/2, Z);
    const isPart = o.part !== false && !!C[k];
    m.castShadow = o.shadow !== false && !(C[k] && C[k].glass); m.receiveShadow = true;
    m.userData = {k, mat:m.material, cat:o.cat || (isPart ? 'build' : ''), sel:o.sel || null, part:isPart, xr:o.xr};
    if (isPart && !o.noEdge){ const e = new T.LineSegments(new T.EdgesGeometry(g), edgeMat); m.add(e); m.userData.edge = e; }
    (lvl === 'nb' ? nbGroup : levels[lvl]).add(m);
    if (isPart) parts.push(m);
    if (o.sel || isPart) picks.push(m);
    return m;
  }
  // wall in the u–z plane with rectangular holes [u0,u1,z0,z1]; place(u0,u1) returns [x0,x1,y0,y1]
  function wallUZ(k, lvl, place, u0,u1, z0,z1, holes, o){
    const us = [u0,u1], zs = [z0,z1];
    holes.forEach(h => { us.push(Math.max(u0,Math.min(u1,h[0])), Math.max(u0,Math.min(u1,h[1]))); zs.push(Math.max(z0,Math.min(z1,h[2])), Math.max(z0,Math.min(z1,h[3]))); });
    const U = [...new Set(us.map(r2))].sort((a,b)=>a-b), Zs = [...new Set(zs.map(r2))].sort((a,b)=>a-b);
    const inHole = (u,z) => holes.some(h => u>h[0] && u<h[1] && z>h[2] && z<h[3]);
    for (let j=0; j<Zs.length-1; j++){
      const zm = (Zs[j]+Zs[j+1])/2; let i = 0;
      while (i < U.length-1){
        if (inHole((U[i]+U[i+1])/2, zm)){ i++; continue; }
        let e = i; while (e < U.length-1 && !inHole((U[e]+U[e+1])/2, zm)) e++;
        const [x0,x1,y0,y1] = place(U[i], U[e]); box(k, lvl, x0,x1, y0,y1, Zs[j], Zs[j+1], o);
        i = e;
      }
    }
  }
  const SIDE_K = {front:'frontWall', back:'rearWall', road:'roadWall', party:'partyWall'};
  function sidePlace(side){
    const W = Wd(), D = Dp();
    if (side === 'front') return (a,b) => [a, b, 0, TH.front];
    if (side === 'back') return (a,b) => [a, b, D-TH.back, D];
    if (side === 'party') return (a,b) => [0, TH.party, a, b];
    return (a,b) => [W-TH.road, W, a, b];
  }
  function sideRange(side){ const W = Wd(), D = Dp(); return side === 'front' || side === 'back' ? [0, W] : [TH.front, D-TH.back]; }
  function touching(r, side){ const W = Wd(), D = Dp(); if (side === 'front') return r.y < 0.01 && [r.x, r.x+r.w]; if (side === 'back') return r.y+r.d > D-0.01 && [r.x, r.x+r.w]; if (side === 'party') return r.x < 0.01 && [r.y, r.y+r.d]; return r.x+r.w > W-0.01 && [r.y, r.y+r.d]; }

  function buildRoads(g){
    const W = Wd(), D = Dp();
    const flat = (x0,x1,y0,y1,z,c) => { const [X0,Z0] = world(x0,y0), [X1,Z1] = world(x1,y1); const m = new T.Mesh(new T.PlaneGeometry(Math.abs(X1-X0), Math.abs(Z1-Z0)), new T.MeshLambertMaterial({color:c})); m.rotation.x = -Math.PI/2; m.position.set((X0+X1)/2, z, (Z0+Z1)/2); m.receiveShadow = true; g.add(m); };
    flat(-40, W+45, -17, -3.2, -0.155, 0x4b4d51);
    flat(-40, W+45, -3.2, 0, -0.15, 0xa7a39b);
    flat(W, W+0.8, 0, D+40, -0.15, 0xa7a39b);
    flat(W+0.8, W+5.6, -3.2, D+40, -0.155, 0x55575b);
    for (let x=-38; x<W+44; x+=6) flat(x, x+3, -10.2, -10.0, -0.15, 0xf2f2f2);
  }
  function buildNeighbours(){
    const W = Wd(), D = Dp(), s = L.site, hN = Math.max(1, s.nbStoreys||3)*3.5;
    box('neighbour','nb', -5.5,-0.01, 0,D, 0,hN);
    box('neighbour','nb', -10.5,-5.51, 0,D-1, 0,7.2);
    box('neighbour','nb', -16,-10.51, 0,D+1, 0,10.6);
    if (s.behind === 'house') box('neighbour','nb', -16,W, D+0.01,D+9, 0,10.4);
    box('neighbour','nb', W+5.6,W+11, 0,8.6, 0,7.4); box('neighbour','nb', W+5.6,W+11, 8.8,17, 0,10.8); box('neighbour','nb', W+5.6,W+11, 17.2,27, 0,7.0);
    box('neighbour','nb', W+11.2,W+17, 0,27, 0,11.5);
  }

  function buildFurniture(it){
    const kd = FURN[it.k]; if (!kd) return;
    const w = it.w || kd.w, d = it.d || kd.d, h = it.h || kd.h, S = sx();
    const g = new T.Group(); const [X,Z] = world(it.x, it.y);
    g.position.set(X, E(it.f) + 0.015, Z);
    const th = rad(it.rot || 0); g.rotation.y = Math.atan2(Math.sin(th), S*Math.cos(th));
    const sel = {t:'furn', id:it.id};
    const add = (geo, mk, px, py, pz) => { const m = new T.Mesh(geo, matFor(mk)); m.position.set(px, py, pz); m.castShadow = mk !== 'rug' && mk !== 'glassF'; m.receiveShadow = true; m.userData = {sel, cat:'furn'}; g.add(m); picks.push(m); return m; };
    const b = {
      box:(u,v,z0,bw,bd,bh,mk) => add(new T.BoxGeometry(bw,bh,bd), mk, u, z0+bh/2, -S*v),
      cyl:(u,v,z0,r,hh,mk,axis) => { const m = add(new T.CylinderGeometry(r,r,hh,20), mk, u, axis ? z0 : z0+hh/2, -S*v); if (axis) m.rotation.x = Math.PI/2; return m; },
      sph:(u,v,z,r,mk) => add(new T.SphereGeometry(r,14,10), mk, u, z, -S*v)
    };
    kd.draw(b, w, d, h);
    levels[Math.min(it.f, nF())].add(g);
  }
  function itemBox(cat, sel, f, x0,x1,y0,y1,z0,z1, mk){ return box(mk, f, x0,x1,y0,y1,z0,z1, {sel, cat, part:false, mat:matFor(mk), shadow:false}); }
  function buildElec(p){
    const sel = {t:'elec', id:p.id}, f = Math.min(p.f, nF()), z = E(p.f) + elecZ(p);
    if (p.k === 'light'){ const m = itemBox('elec', sel, f, p.x-0.16,p.x+0.16, p.y-0.16,p.y+0.16, z-0.04,z, 'lampOn'); return; }
    if (p.k === 'fan'){ itemBox('elec', sel, f, p.x-0.1,p.x+0.1,p.y-0.1,p.y+0.1, z-0.35,z, 'white'); itemBox('elec', sel, f, p.x-0.65,p.x+0.65,p.y-0.06,p.y+0.06, z-0.36,z-0.33, 'paleWood'); itemBox('elec', sel, f, p.x-0.06,p.x+0.06,p.y-0.65,p.y+0.65, z-0.36,z-0.33, 'paleWood'); return; }
    const dims = WALLMOUNT[p.k] || [0.12,0.03,0.1], P = mountPos(p);
    const [a, t, hh] = dims, mk = p.k === 'panel' || p.k === 'meter' ? 'grey' : p.k === 'pump' ? 'socket' : 'white';
    if (P.ax === 'x') itemBox('elec', sel, f, P.x-t/2,P.x+t/2, P.y-a/2,P.y+a/2, z-hh/2,z+hh/2, mk);
    else itemBox('elec', sel, f, P.x-a/2,P.x+a/2, P.y-t/2,P.y+t/2, z-hh/2,z+hh/2, mk);
  }
  function buildWater(p){
    const sel = {t:'water', id:p.id}, f = Math.min(p.f, nF()), z0 = E(p.f), z = z0 + waterZ(p);
    if (p.k === 'tank'){
      const td = tankDims(p), st = p.stand || 0.8, S = sx();
      [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([i,j]) => itemBox('water', sel, f, p.x+i*(td.len/2-0.15)-0.03,p.x+i*(td.len/2-0.15)+0.03, p.y+j*0.38-0.03,p.y+j*0.38+0.03, z0,z0+st, 'metal'));
      [-1,1].forEach(i => itemBox('water', sel, f, p.x+i*(td.len/2-0.3)-0.04,p.x+i*(td.len/2-0.3)+0.04, p.y-0.45,p.y+0.45, z0+st-0.06,z0+st+0.12, 'metal'));
      const geo = new T.CylinderGeometry(td.dia/2, td.dia/2, td.len, 28), m = new T.Mesh(geo, matFor('steel'));
      const [X,Z] = world(p.x, p.y); m.position.set(X, z0+st+td.dia/2, Z); m.rotation.z = Math.PI/2; m.castShadow = true; m.receiveShadow = true;
      m.userData = {sel, cat:'water'}; levels[f].add(m); picks.push(m);
      return;
    }
    if (p.k === 'pump'){ itemBox('water', sel, f, p.x-0.2,p.x+0.2, p.y-0.13,p.y+0.13, z0+0.02,z0+0.3, 'pumpBlue'); itemBox('water', sel, f, p.x-0.05,p.x+0.05, p.y-0.05,p.y+0.05, z0+0.3,z0+0.5, 'metal'); return; }
    if (p.k === 'mains'){ itemBox('water', sel, f, p.x-0.12,p.x+0.12, p.y-0.1,p.y+0.1, z0+0.15,z0+0.42, 'pumpBlue'); return; }
    if (p.k === 'drain'){ itemBox('water', sel, f, p.x-0.08,p.x+0.08, p.y-0.08,p.y+0.08, z0+0.012,z0+0.022, 'dark'); return; }
    if (p.k === 'shower'){ itemBox('water', sel, f, p.x-0.1,p.x+0.1, p.y-0.1,p.y+0.1, z-0.02,z+0.01, 'chrome'); itemBox('water', sel, f, p.x-0.015,p.x+0.015, p.y-0.015,p.y+0.015, z,z+0.25, 'chrome'); return; }
    itemBox('water', sel, f, p.x-0.025,p.x+0.025, p.y-0.025,p.y+0.025, z-0.05,z+0.08, 'chrome');
    itemBox('water', sel, f, p.x-0.02,p.x+0.02, p.y-0.1,p.y+0.0, z+0.05,z+0.08, 'chrome');
  }
  // axis-aligned polyline as thin boxes, vertical runs split by floor so pulled-apart floors stay right
  function lvlOfZ(z){ for (let f=nF()-1; f>=0; f--) if (z >= E(f)-0.3) return f; return 0; }
  function polyline(pts, mk, th, cat, seen){
    for (let i=1; i<pts.length; i++){
      const a = pts[i-1], b = pts[i];
      const key = [a,b].map(p => p.map(v => v.toFixed(2)).join(',')).sort().join('|') + mk;
      if (seen){ if (seen.has(key)) continue; seen.add(key); }
      if (Math.abs(a[2]-b[2]) > 1e-3){
        const lo = Math.min(a[2],b[2]), hi = Math.max(a[2],b[2]), cuts = [lo];
        for (let f=1; f<=nF(); f++){ const e = E(f)-SLAB; if (e > lo && e < hi) cuts.push(e); }
        cuts.push(hi);
        for (let j=0; j<cuts.length-1; j++){ const lv = lvlOfZ((cuts[j]+cuts[j+1])/2); box(mk, lv, a[0]-th/2,a[0]+th/2, a[1]-th/2,a[1]+th/2, cuts[j],cuts[j+1], {part:false, cat, mat:matFor(mk), shadow:false}); }
      } else {
        const lv = lvlOfZ(a[2]);
        box(mk, lv, Math.min(a[0],b[0])-th/2, Math.max(a[0],b[0])+th/2, Math.min(a[1],b[1])-th/2, Math.max(a[1],b[1])+th/2, a[2]-th/2, a[2]+th/2, {part:false, cat, mat:matFor(mk), shadow:false});
      }
    }
  }

  function addStair(s){
    const f = s.f, z0 = E(f), Hh = H(f), sel = {t:'stair', id:s.id}, S = sx();
    if (s.type === 'spiral'){
      const R = s.w/2, cx = s.x+R, cy = s.y+R, n = Math.max(12, Math.round(Hh/0.19)), turn = s.turn || 330, step = turn/n;
      const [X, Z] = world(cx, cy);
      const post = new T.Mesh(new T.CylinderGeometry(0.07,0.07,Hh,14), matFor('stair')); post.position.set(X, z0+Hh/2, Z); post.castShadow = true;
      post.userData = {k:'stair', mat:post.material, cat:'build', sel, part:true}; levels[f].add(post); parts.push(post); picks.push(post);
      const rail = [];
      for (let i=0; i<n; i++){
        const phi = rad(-90 + i*step), len = R-0.06, wid = Math.max(0.22, 2*Math.PI*R*(turn/360)/n*1.15), zt = z0+(i+1)*Hh/n;
        const g = new T.BoxGeometry(len, 0.05, wid*0.62), m = new T.Mesh(g, matFor('stair'));
        const ux = Math.cos(phi), uy = Math.sin(phi), mx = cx + ux*(len/2+0.05), my = cy + uy*(len/2+0.05), [MX, MZ] = world(mx, my);
        m.position.set(MX, zt-0.025, MZ); m.rotation.y = Math.atan2(uy, S*ux);
        m.castShadow = true; m.receiveShadow = true; m.userData = {k:'stair', mat:m.material, cat:'build', sel, part:true};
        const e = new T.LineSegments(new T.EdgesGeometry(g), edgeMat); m.add(e); m.userData.edge = e;
        levels[f].add(m); parts.push(m); picks.push(m);
        const [RX, RZ] = world(cx + ux*(R-0.03), cy + uy*(R-0.03)); rail.push(new T.Vector3(RX, zt+0.9, RZ));
      }
      if (rail.length > 2){ const tube = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(rail), 80, 0.02, 6), matFor('dark')); tube.userData = {cat:'build', sel}; levels[f].add(tube); }
      return;
    }
    const n = Math.max(8, Math.round(Hh/0.18)), rs = Hh/n;
    const blk = (x0,x1,y0,y1,i) => box('stair', f, x0,x1, y0,y1, z0+Math.max(0,(i)*rs-0.12), z0+(i+1)*rs, {sel});
    if (s.type === 'straight'){
      const g = s.d/n; for (let i=0; i<n; i++) blk(s.x, s.x+s.w, s.y+i*g, s.y+(i+1)*g, i); return;
    }
    const wd = s.wd || 0.95, lenA = Math.max(0.3, s.d - wd), lenB = Math.max(0.3, s.w - wd);
    const nA = Math.max(1, Math.round((n-1)*lenA/(lenA+lenB))), nB = Math.max(1, n-1-nA);
    const toRoad = s.turn !== 'party', xa0 = toRoad ? s.x : s.x+s.w-wd;
    for (let i=0; i<nA; i++) blk(xa0, xa0+wd, s.y+i*lenA/nA, s.y+(i+1)*lenA/nA, i);
    blk(xa0, xa0+wd, s.y+lenA, s.y+s.d, nA);
    for (let j=0; j<nB; j++){ const a = j*lenB/nB, b = (j+1)*lenB/nB; if (toRoad) blk(s.x+wd+a, s.x+wd+b, s.y+lenA, s.y+s.d, nA+1+j); else blk(s.x+s.w-wd-b, s.x+s.w-wd-a, s.y+lenA, s.y+s.d, nA+1+j); }
  }

  function build(){
    if (house){ house.traverse(o => { if (o.geometry) o.geometry.dispose(); }); scene.remove(house); }
    house = new T.Group(); scene.add(house);
    levels = []; for (let i=0; i<=nF(); i++){ const g = new T.Group(); house.add(g); levels.push(g); }
    nbGroup = new T.Group(); house.add(nbGroup);
    parts = []; picks = []; tags.forEach(t => t.el.remove()); tags = [];
    const site = new T.Group(); house.add(site); buildRoads(site);
    const W = Wd(), D = Dp(), top = nF()-1;
    box('groundSlab', 0, 0,W, 0,D, -0.15,0);
    for (let f=0; f<nF(); f++){
      const z0 = E(f), zt = z0 + H(f) - SLAB, voids = voidsFor(f);
      if (f > 0) cells({x:0,y:0,w:W,d:D}, voids.concat(roomsOn(f).filter(isTerrace)), (cx,cy) => voids.some(v => inRect(v,cx,cy)) ? null : (isTerrace(roomAt(f,cx,cy)) ? 'terraceSlab' : 'floorSlab'))
        .forEach(c => box(c.c, f, c.x0,c.x1, c.y0,c.y1, z0-SLAB, z0));
      roomsOn(f).forEach(r => cells({x:r.x,y:r.y,w:r.w,d:r.d}, voids, (cx,cy) => voids.some(v => inRect(v,cx,cy)) ? null : 1)
        .forEach(c => { const k = r.use === 'terrace' ? 'terraceSlab' : 'finish'; box(k, f, c.x0,c.x1, c.y0,c.y1, z0+0.002, z0+0.014, {mat:matFor('fin:'+r.use), noEdge:true, sel:{t:'room', id:r.id}}); }));
      ['front','back','party','road'].forEach(side => {
        const [u0,u1] = sideRange(side), place = sidePlace(side);
        const ter = unionIv(roomsOn(f).filter(isTerrace).map(r => touching(r, side)).filter(Boolean));
        const full = subIv([[u0,u1]], ter);
        const ops = L.openings.filter(o => o.f === f && o.wall === side);
        const holes = ops.map(o => [o.from, o.to, z0+o.sill, z0+Math.min(o.top, H(f)-SLAB-0.05)]);
        full.forEach(([a,b]) => wallUZ(SIDE_K[side], f, place, a, b, z0, zt, holes.filter(hh => hh[1] > a && hh[0] < b)));
        ter.forEach(([a,b]) => { const [x0,x1,y0,y1] = place(Math.max(a,u0), Math.min(b,u1)); const t = side === 'front' ? [x0,x1,y0,y0+0.1] : side === 'back' ? [x0,x1,y1-0.1,y1] : side === 'party' ? [x0,x0+0.1,y0,y1] : [x1-0.1,x1,y0,y1]; box('parapet', f, t[0],t[1],t[2],t[3], z0, z0+1.05); });
        ops.forEach(o => {
          const zA = z0+o.sill, zB = z0+Math.min(o.top, H(f)-SLAB-0.05), [x0,x1,y0,y1] = place(o.from, o.to), thin = side === 'front' || side === 'back';
          const sel = {t:'open', id:o.id};
          const mid = thin ? [(y0+y1)/2-0.012, (y0+y1)/2+0.012] : [(x0+x1)/2-0.012, (x0+x1)/2+0.012];
          if (o.type === 'glass' || o.type === 'window'){ if (thin) box('glass', f, x0,x1, mid[0],mid[1], zA,zB, {sel}); else box('glass', f, mid[0],mid[1], y0,y1, zA,zB, {sel});
            const fr = (a0,a1,b0,b1,c0,c1) => box('dark', f, a0,a1,b0,b1,c0,c1, {part:false, mat:matFor('grey'), sel, shadow:false});
            if (thin){ fr(x0,x1, mid[0]-0.02,mid[1]+0.02, zA,zA+0.04); fr(x0,x1, mid[0]-0.02,mid[1]+0.02, zB-0.04,zB); fr(x0,x0+0.04, mid[0]-0.02,mid[1]+0.02, zA,zB); fr(x1-0.04,x1, mid[0]-0.02,mid[1]+0.02, zA,zB); }
            else { fr(mid[0]-0.02,mid[1]+0.02, y0,y1, zA,zA+0.04); fr(mid[0]-0.02,mid[1]+0.02, y0,y1, zB-0.04,zB); fr(mid[0]-0.02,mid[1]+0.02, y0,y0+0.04, zA,zB); fr(mid[0]-0.02,mid[1]+0.02, y1-0.04,y1, zA,zB); }
          }
          if (o.type === 'door'){ if (thin) box('door', f, x0,x1, mid[0]-0.02,mid[1]+0.02, zA,zB, {sel}); else box('door', f, mid[0]-0.02,mid[1]+0.02, y0,y1, zA,zB, {sel}); }
          if (o.type === 'louvre'){ for (let z=zA+0.05; z<zB; z+=0.12){ if (thin) box('shutter', f, x0,x1, mid[0]-0.03,mid[1]+0.03, z,z+0.02, {sel}); else box('shutter', f, mid[0]-0.03,mid[1]+0.03, y0,y1, z,z+0.02, {sel}); } }
          if (o.type === 'open'){
            if (f === 0){ if (thin) box('shutter', f, x0,x1, -0.35,0, zB,zB+0.32, {sel}); else box('shutter', f, x1,x1+0.35, y0,y1, zB,zB+0.32, {sel}); }
            const pos = [o.from, o.to]; const span = o.to-o.from, nMid = Math.floor(span/4.2); for (let i=1; i<=nMid; i++) pos.push(o.from + span*i/(nMid+1));
            pos.forEach(u => { if ((side==='front'||side==='back') && u < 0.3) return; const c = 0.22;
              const [a0,a1,b0,b1] = place(Math.max(u0, Math.min(u-c/2, u1-c)), Math.max(u0, Math.min(u-c/2, u1-c))+c);
              const rr = thin ? [a0,a1, side==='front'?0:D-c, side==='front'?c:D] : [side==='road'?W-c:0, side==='road'?W:c, b0,b1];
              box('column', f, rr[0],rr[1],rr[2],rr[3], z0, zt);
            });
          }
        });
      });
      const iw = intWalls(f);
      iw.segs.forEach(sg => { const t = sg.ax === 'h' ? [sg.a0, sg.a1, sg.c-IW/2, sg.c+IW/2] : [sg.c-IW/2, sg.c+IW/2, sg.a0, sg.a1]; box('intWall', f, t[0],t[1],t[2],t[3], z0, zt, {xr:true}); });
      iw.doors.forEach(dr => { const t = dr.ax === 'h' ? [dr.a0, dr.a1, dr.c-0.015, dr.c+0.015] : [dr.c-0.015, dr.c+0.015, dr.a0, dr.a1];
        if (dr.glass) box('glass', f, t[0],t[1],t[2],t[3], z0, z0+2.3);
        const lt = dr.ax === 'h' ? [dr.a0, dr.a1, dr.c-IW/2, dr.c+IW/2] : [dr.c-IW/2, dr.c+IW/2, dr.a0, dr.a1];
        if (zt - z0 > 2.45) box('intWall', f, lt[0],lt[1],lt[2],lt[3], z0+2.35, zt, {xr:true}); });
      L.stairs.filter(s => s.f === f).forEach(addStair);
      roomsOn(f).forEach(r => tags.push({t:r.name, l:f, p:[r.x+r.w/2, r.y+r.d/2, z0+1.5]}));
    }
    const ft = E(nF());
    cells({x:0,y:0,w:W,d:D}, roomsOn(top), (cx,cy) => { const r = roomAt(top,cx,cy); return r && !isTerrace(r) ? 'roofSlab' : null; })
      .forEach(c => { box('roofSlab', nF(), c.x0,c.x1, c.y0,c.y1, ft-SLAB, ft); });
    tags.push({t:'Highway', l:-1, p:[W/2, -8, 0.4]}, {t:'Side road', l:-1, p:[W+3.2, D/2, 0.4]});
    buildNeighbours();
    L.furn.forEach(buildFurniture);
    L.elec.pts.forEach(buildElec);
    L.water.pts.forEach(buildWater);
    // wiring
    const panel = L.elec.pts.find(p => p.k === 'panel'), seen = new Set();
    if (panel){
      L.elec.circuits.forEach((c, ci) => { const mk = 'wire:' + CIRC_COLORS[ci % CIRC_COLORS.length];
        L.elec.pts.filter(p => p.c === c.id).forEach(p => polyline(elecRoute(p, panel, ci), mk, 0.018, 'wire', seen)); });
      const meter = L.elec.pts.find(p => p.k === 'meter');
      if (meter){ const P = mountPos(panel); polyline([[meter.x, meter.y, E(meter.f)+elecZ(meter)], [meter.x, meter.y, E(0)+H(0)-SLAB-0.05], [P.x, meter.y, E(0)+H(0)-SLAB-0.05], [P.x, P.y, E(0)+H(0)-SLAB-0.05], [P.x, P.y, E(panel.f)+elecZ(panel)+0.24]], 'wire:#212529', 0.03, 'wire', seen); }
    }
    const R = waterRoutes(), ps = new Set();
    R.supply.forEach(r => { polyline(r.main, 'pipeS', 0.04, 'pipe', ps); polyline(r.branch, 'pipeS', 0.03, 'pipe', ps); });
    if (R.pumped) polyline(R.pumped.pts, 'pipeP', 0.04, 'pipe', ps);
    R.drains.forEach(d => polyline(d, 'pipeD', 0.06, 'pipe', ps));
    if (R.stack) polyline(R.stack, 'pipeD', 0.1, 'pipe', ps);
    $('labels').innerHTML = '';
    tags.forEach(g => { const el = document.createElement('span'); el.className = 'tag'; el.textContent = g.t; $('labels').appendChild(el); g.el = el; const [X,Z] = world(g.p[0], g.p[1]); g.v = new T.Vector3(X, g.p[2], Z); });
    mergeAll();
    applyVis(); highlight();
    if (V.heat !== 'off') applyHeat();
    dirty = true;
  }

  // Speed: join small meshes that share a material (books, wire pieces, pipe pieces...)
  // into one mesh, so the phone draws a few hundred objects instead of over a thousand.
  // Building parts stay separate, because the heat view colours each of their faces.
  function mergeAll(){
    const BGU = T.BufferGeometryUtils; if (!BGU) return;
    const groups = []; house.traverse(o => { if (o.isGroup) groups.push(o); });
    groups.forEach(g => {
      const buckets = new Map();
      g.children.slice().forEach(m => {
        if (!m.isMesh || m.userData.part || m.children.length || !m.geometry.index) return;
        const s = m.userData.sel, key = m.material.uuid + '|' + (m.userData.cat || '') + '|' + (s ? s.t + ':' + s.id : '');
        if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(m);
      });
      buckets.forEach(list => {
        if (list.length < 2) return;
        const geos = list.map(m => { m.updateMatrix(); const gg = m.geometry.clone(); gg.applyMatrix4(m.matrix); return gg; });
        const merged = BGU.mergeBufferGeometries(geos, false); geos.forEach(x => x.dispose()); if (!merged) return;
        const mm = new T.Mesh(merged, list[0].material); mm.castShadow = list[0].castShadow; mm.receiveShadow = true; mm.userData = Object.assign({}, list[0].userData);
        list.forEach(m => { g.remove(m); m.geometry.dispose(); }); g.add(mm);
      });
    });
    picks = []; house.traverse(o => { if (o.isMesh && (o.userData.sel || o.userData.part)) picks.push(o); });
  }

  /* ----- sun, visibility, heat ----- */
  const isVis = o => { while (o){ if (!o.visible) return false; o = o.parent; } return true; };
  let SV = new T.Vector3(0,1,0);
  function applySun(){
    const sun = sunAt(V.month, V.hour), v = sunVec(sun, faceDeg());
    SV.set(v.x, v.y, v.z).normalize();
    const up = sun.alt > 0;
    sunL.intensity = up ? 0.35 + 0.75*Math.min(1, Math.sin(sun.alt)*1.6) : 0;
    sunL.position.copy(SV).multiplyScalar(70).add(sunL.target.position);
    sunBall.visible = up; sunBall.position.copy(SV).multiplyScalar(42).add(new T.Vector3(0,4,0));
    if (arc){ scene.remove(arc); arc.geometry.dispose(); }
    const pts = [];
    for (let t=5; t<=19; t+=0.25){ const s = sunAt(V.month, t); if (s.alt <= 0) continue; const w = sunVec(s, faceDeg()); pts.push(new T.Vector3(w.x, w.y, w.z).multiplyScalar(42).add(new T.Vector3(0,4,0))); }
    arc = new T.Line(new T.BufferGeometry().setFromPoints(pts), arcMat); arc.computeLineDistances(); scene.add(arc);
  }
  const XR = new Set(['frontWall','rearWall','roadWall','partyWall','intWall','parapet','roofSlab','column']);
  function applyVis(){
    levels.forEach((g, i) => { g.visible = i <= V.lvl; g.position.y = i*V.exp; });
    nbGroup.visible = V.show.nb;
    house.traverse(o => { const c = o.userData && o.userData.cat; if (!c) return;
      if (c === 'furn') o.visible = V.show.furn; else if (c === 'elec' || c === 'wire') o.visible = V.show.elec; else if (c === 'water' || c === 'pipe') o.visible = V.show.water; });
    Object.entries(mats).forEach(([k, m]) => { if (!XR.has(k)) return; const b = m.userData.base;
      if (V.show.xray){ m.transparent = true; m.opacity = 0.16; m.depthWrite = false; } else { m.transparent = b.tr; m.opacity = b.op; m.depthWrite = b.dw; } m.needsUpdate = true; });
    edgeMat.opacity = V.show.xray ? 0.5 : 0.28;
    dirty = true;
  }
  const ramp = [[0,[43,76,126]],[.25,[63,159,176]],[.5,[242,212,92]],[.75,[242,138,46]],[1,[200,30,30]]];
  function rampCol(t){ t = Math.max(0, Math.min(1, t)); for (let i=1; i<ramp.length; i++) if (t <= ramp[i][0]){ const [a,ca] = ramp[i-1], [b,cb] = ramp[i], f = (t-a)/(b-a); return ca.map((v,j)=>(v+(cb[j]-v)*f)/255); } return [.78,.12,.12]; }
  const occluders = () => parts.filter(m => !C[m.userData.k].glass && isVis(m));
  function faceSun(center, n, sv, occ, alt){
    const cos = n.dot(sv); let direct = 0, shade = false;
    if (alt > 0 && cos > 0){ ray.set(center.clone().addScaledVector(n, 0.03), sv); ray.far = 200; shade = ray.intersectObjects(occ, false).length > 0; if (!shade) direct = beam(alt)*cos; }
    return {I: direct + diffuse(alt)*(1+n.y)/2, shade};
  }
  const DAY = []; for (let t=6.5; t<18; t+=1) DAY.push(t);
  function faceDay(center, n, occ){ let tot = 0; DAY.forEach(t => { const s = sunAt(V.month, t), v = sunVec(s, faceDeg()); tot += faceSun(center, n, new T.Vector3(v.x,v.y,v.z), occ, s.alt).I; }); return tot/1000; }
  const _v = new T.Vector3(), _m3 = new T.Matrix3();
  function eachFace(m, fn){
    m.updateMatrixWorld(true);
    const pos = m.geometry.attributes.position, nor = m.geometry.attributes.normal; _m3.getNormalMatrix(m.matrixWorld);
    const nf = pos.count/4;
    if (!m.geometry.index || nf !== 6) return;
    for (let f=0; f<6; f++){
      const c = new T.Vector3(); for (let j=0; j<4; j++){ _v.fromBufferAttribute(pos, f*4+j).applyMatrix4(m.matrixWorld); c.add(_v); } c.multiplyScalar(0.25);
      fn(c, new T.Vector3().fromBufferAttribute(nor, f*4).applyMatrix3(_m3).normalize(), [f*4, f*4+1, f*4+2, f*4+3]);
    }
  }
  function computeHeat(){
    const occ = occluders(), sun = sunAt(V.month, V.hour), max = V.heat === 'now' ? 600 : 5;
    parts.forEach(m => {
      const k = m.userData.k;
      if (k === 'neighbour' || !isVis(m) || !(m.geometry instanceof T.BoxGeometry)){ m.material = m.userData.mat; return; }
      const pos = m.geometry.attributes.position;
      if (!m.geometry.attributes.color) m.geometry.setAttribute('color', new T.BufferAttribute(new Float32Array(pos.count*3), 3));
      const col = m.geometry.attributes.color, a = C[k].abs;
      eachFace(m, (c, n, idx) => { const val = V.heat === 'now' ? faceSun(c, n, SV, occ, sun.alt).I*a : faceDay(c, n, occ)*a; const rgb = rampCol(val/max); idx.forEach(i => col.setXYZ(i, rgb[0], rgb[1], rgb[2])); });
      col.needsUpdate = true; m.material = heatMat;
    });
  }
  function applyHeat(){
    const lg = $('legend');
    if (V.heat === 'off'){ parts.forEach(m => m.material = m.userData.mat); lg.style.display = 'none'; applyVis(); dirty = true; return; }
    lg.style.display = 'block';
    $('legT').textContent = V.heat === 'now' ? `Sun heat absorbed at ${fmtTime(V.hour)}` : 'Sun heat absorbed over the whole day';
    $('legMax').textContent = V.heat === 'now' ? '600+ W/m²' : '5+ kWh/m²';
    $('status').textContent = V.heat === 'day' ? 'Working out the whole day…' : 'Working out the sun…'; $('status').style.display = 'block';
    setTimeout(() => { computeHeat(); $('status').style.display = 'none'; dirty = true; }, 30);
  }

  /* ----- selection ----- */
  function selMeshes(){ if (!V.sel) return []; return picks.filter(m => m.userData.sel && m.userData.sel.t === V.sel.t && m.userData.sel.id === V.sel.id); }
  function highlight(){
    parts.forEach(m => { if (m.userData.edge) m.userData.edge.material = (!V.sel && V.tab === 'part' && m.userData.k === V.part) ? selMat : edgeMat; });
    if (selHelper){ scene.remove(selHelper); selHelper = null; }
    const ms = selMeshes().filter(isVis);
    if (ms.length){ const b = new T.Box3(); ms.forEach(m => b.expandByObject(m)); b.expandByScalar(0.04); selHelper = new T.Box3Helper(b, 0xff6a00); scene.add(selHelper); }
    dirty = true;
  }
  function tapFace(hit){
    const m = hit.object, k = m.userData.k;
    if (!C[k] || k === 'neighbour' || !hit.face){ hub.faceInfo = null; return; }
    const n = hit.face.normal.clone().applyMatrix3(_m3.getNormalMatrix(m.matrixWorld)).normalize();
    const occ = occluders(), sun = sunAt(V.month, V.hour), r = faceSun(hit.point, n, SV, occ, sun.alt);
    hub.faceInfo = {k, now:Math.round(r.I*(C[k].glass ? C[k].abs : 1)), shade:r.shade && sun.alt>0, day:faceDay(hit.point, n, occ)*C[k].abs, p:hit.point.clone(), n};
  }
  function refreshFace(){ const fi = hub.faceInfo; if (!fi || !fi.p) return; const occ = occluders(), sun = sunAt(V.month, V.hour), k = fi.k, r = faceSun(fi.p, fi.n, SV, occ, sun.alt); fi.now = Math.round(r.I*(C[k].glass ? C[k].abs : 1)); fi.shade = r.shade && sun.alt>0; }
  const down = {x:0,y:0};
  renderer.domElement.addEventListener('pointerdown', e => { down.x = e.clientX; down.y = e.clientY; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (Math.hypot(e.clientX-down.x, e.clientY-down.y) > 6 || e.button !== 0) return;
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1, -(e.clientY-r.top)/r.height*2+1), camera); ray.far = 1000;
    const hit = ray.intersectObjects(picks.filter(isVis), false)[0];
    if (!hit){ return; }
    const ud = hit.object.userData;
    if (ud.sel && ud.sel.t !== 'room' && !(ud.part && V.tab === 'part')){ hub.selectItem(ud.sel); return; }
    if (ud.part){ tapFace(hit); hub.selectPart(ud.k); return; }
    if (ud.sel) hub.selectItem(ud.sel);
  });

  /* ----- loop ----- */
  let dirty = true;
  const proj = new T.Vector3();
  function placeTags(){
    const r = view.getBoundingClientRect();
    tags.forEach(g => {
      const grp = g.l >= 0 ? levels[g.l] : null;
      const show = V.show.lab && (!grp || grp.visible) && (g.l < 0 || g.l === Math.min(V.lvl, nF()-1) || V.exp > 0.5);
      if (!show){ g.el.style.display = 'none'; return; }
      proj.copy(g.v); if (grp) proj.y += grp.position.y; proj.project(camera);
      if (proj.z > 1 || Math.abs(proj.x) > 1.1 || Math.abs(proj.y) > 1.1){ g.el.style.display = 'none'; return; }
      g.el.style.display = 'block';
      g.el.style.transform = `translate(${(proj.x+1)/2*r.width - g.el.offsetWidth/2}px, ${(1-proj.y)/2*r.height - 10}px)`;
    });
    const rot = Math.PI - rad(faceDeg()) + controls.getAzimuthalAngle();
    $('needle').setAttribute('transform', `rotate(${deg(rot).toFixed(1)})`);
  }
  function loop(){ requestAnimationFrame(loop); const moved = controls.update(); if (moved || dirty){ renderer.render(scene, camera); placeTags(); dirty = false; } }
  new ResizeObserver(() => { const w = view.clientWidth, h = view.clientHeight; renderer.setSize(w, h, false); camera.aspect = w/h; camera.fov = w < 560 ? 50 : 38; camera.updateProjectionMatrix(); dirty = true; }).observe(view);
  controls.addEventListener('change', () => dirty = true);
  function cam(which){
    const S = sx(), D = Dp();
    const P = {corner:[S*27, 22, 36], top:[0.01, 52, 4], side:[S*34, 11, 2], back:[-S*10, 20, -D-16]}[which] || [S*27,22,36];
    camera.position.set(...P); controls.target.set(0, 4.5, 0); controls.update(); dirty = true;
  }
  cam('corner');
  let heatT = null, buildT = null;
  const api = {
    build(){ clearTimeout(buildT); buildT = setTimeout(() => { build(); refreshFace(); }, 40); },
    buildNow: build,
    update(what){
      if (what.vis) applyVis();
      if (what.sun) applySun();
      if (what.vis || what.sun) refreshFace();
      if (what.heat || ((what.vis || what.sun) && V.heat !== 'off' && !(what.hourOnly && V.heat === 'day'))){ clearTimeout(heatT); heatT = setTimeout(applyHeat, V.heat === 'day' ? 300 : 60); }
      highlight(); dirty = true;
    },
    cam, highlight,
    stats: () => ({parts:parts.length, picks:picks.length, meshes:(() => { let n = 0; house.traverse(o => { if (o.isMesh) n++; }); return n; })()}),
    shot: () => renderer.domElement.toDataURL('image/png')
  };
  build(); applySun();
  $('status').style.display = 'none';
  loop();
  return api;
}
