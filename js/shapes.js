// shapes.js: how each kind of furniture is drawn, as a few simple blocks.
//
// Each recipe gets a builder `b` and the piece's width w, depth d and height h (metres).
//   b.box(u, v, z0, width, depth, height, material)  a block
//   b.cyl(u, v, z0, radius, height, material, axis)  a cylinder (axis set = lying on its side)
//   b.sph(u, v, z, radius, material)                 a ball
// u runs across the piece, v runs front to back (v = -d/2 is the back), z is up from the floor.
// Names, sizes and labels for each kind are in data/catalog.json. A kind with no recipe
// here is drawn as a plain block by `generic`, so new kinds can be added in JSON alone.

export const SHAPES = {
  generic(b, w, d, h){ b.box(0, 0, 0, w, d, h, 'paleWood'); },
  bedDouble(b,w,d){ b.box(0,0,0,w,d,0.3,'wood'); b.box(0,0.03,0.3,w-0.06,d-0.1,0.2,'white'); b.box(0,-d/2+0.03,0,w,0.06,0.95,'wood2');
    b.box(-w/4,-d/2+0.3,0.5,w/2-0.12,0.35,0.1,'white'); b.box(w/4,-d/2+0.3,0.5,w/2-0.12,0.35,0.1,'white'); b.box(0,d*0.15,0.5,w-0.02,d*0.62,0.05,'fabric'); },
  bedSingle(b,w,d){ SHAPES.bedDouble(b,w,d); },
  bedside(b,w,d,h){ b.box(0,0,0,w,d,h,'wood2'); b.cyl(0,0,h,0.07,0.28,'white'); },
  wardrobe(b,w,d,h){ b.box(0,0,0,w,d,h,'paleWood'); b.box(0,d/2,0.05,0.01,0.01,h-0.1,'dark'); b.box(-0.06,d/2+0.01,h*0.45,0.02,0.02,0.25,'metal'); b.box(0.06,d/2+0.01,h*0.45,0.02,0.02,0.25,'metal'); },
  sofa(b,w,d,h){ b.box(0,0.05,0,w,d-0.1,0.42,'fabric'); b.box(0,-d/2+0.1,0,w,0.2,h,'fabric');
    b.box(-w/2+0.1,0.05,0,0.2,d-0.1,0.62,'fabric'); b.box(w/2-0.1,0.05,0,0.2,d-0.1,0.62,'fabric'); b.box(-w/4+0.05,0.08,0.42,w/2-0.25,d-0.35,0.12,'cushion'); b.box(w/4-0.05,0.08,0.42,w/2-0.25,d-0.35,0.12,'cushion'); },
  armchair(b,w,d,h){ SHAPES.sofa(b,w,d,h); },
  coffeeTable(b,w,d,h){ b.box(0,0,h-0.04,w,d,0.04,'wood'); b.box(0,0,0.1,w-0.12,d-0.12,0.02,'wood2');
    [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([i,j]) => b.box(i*(w/2-0.05),j*(d/2-0.05),0,0.04,0.04,h-0.04,'wood2')); },
  tvUnit(b,w,d,h){ b.box(0,0,0.08,w,d,h-0.08,'wood2'); b.box(0,-0.05,h,w*0.75,0.05,0.7,'dark'); b.box(0,-0.08,h,0.25,0.12,0.03,'dark'); },
  bookshelf(b,w,d,h){ b.box(-w/2+0.01,0,0,0.02,d,h,'wood'); b.box(w/2-0.01,0,0,0.02,d,h,'wood'); b.box(0,-d/2+0.01,0,w,0.02,h,'wood2');
    const cols = ['bk1','bk2','bk3','bk4'];
    for (let i=0;i<=5;i++){ const z = i*(h-0.02)/5; b.box(0,0,z,w,d,0.02,'wood'); if (i<5){ let u=-w/2+0.04, k=i; while (u < w/2-0.12){ const bw = 0.03+((k*7)%5)*0.012, bh = (h/5-0.06)*(0.75+((k*3)%4)*0.07); b.box(u+bw/2,0.02,z+0.02,bw,d-0.08,bh,cols[k%4]); u += bw+0.006; k++; } } } },
  desk(b,w,d,h){ b.box(0,0,h-0.03,w,d,0.03,'wood'); b.box(-w/2+0.03,0,0,0.04,d-0.04,h-0.03,'metal'); b.box(w/2-0.03,0,0,0.04,d-0.04,h-0.03,'metal');
    b.box(0,-d/2+0.12,h,0.55,0.03,0.33,'dark'); b.box(0,-d/2+0.14,h,0.18,0.12,0.02,'dark'); b.box(0,0.08,h,0.42,0.14,0.02,'dark'); },
  chair(b,w,d,h){ b.box(0,0,0.42,w,d,0.05,'wood'); b.box(0,-d/2+0.02,0.47,w,0.04,h-0.47,'wood');
    [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([i,j]) => b.box(i*(w/2-0.03),j*(d/2-0.03),0,0.035,0.035,0.42,'wood2')); },
  dining(b,w,d,h){ b.box(0,0,h-0.04,w,d,0.04,'wood');
    [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([i,j]) => b.box(i*(w/2-0.05),j*(d/2-0.05),0,0.05,0.05,h-0.04,'wood2'));
    [[-w/4,-d/2-0.18,0],[w/4,-d/2-0.18,0],[-w/4,d/2+0.18,1],[w/4,d/2+0.18,1]].forEach(([u,v,f]) => { b.box(u,v,0.43,0.42,0.42,0.04,'wood2'); b.box(u,v+(f?0.19:-0.19),0.47,0.42,0.03,0.42,'wood2'); }); },
  kitchenCounter(b,w,d,h){ b.box(0,0,0.1,w,d-0.04,h-0.14,'white'); b.box(0,0.02,h-0.04,w,d,0.04,'stone');
    b.box(-w/4,0.02,h-0.03,0.55,0.4,0.04,'metal'); b.box(w/4,0.02,h,0.6,0.5,0.01,'dark'); b.box(0,-d/2+0.05,h,0.03,0.03,0.3,'metal'); b.box(0,-d/2-0.02,1.5,w,0.35,0.7,'paleWood'); },
  fridge(b,w,d,h){ b.box(0,0,0,w,d,h,'fridge'); b.box(-w/2+0.08,d/2,h*0.35,0.02,0.02,0.5,'metal'); b.box(0,d/2,h*0.62,w,0.005,0.01,'dark'); },
  washer(b,w,d,h){ b.box(0,0,0,w,d,h,'white'); b.cyl(0,d/2,h*0.45,0.18,0.02,'glassF','v'); },
  cafeTable(b,w,d,h){ b.cyl(0,0,h-0.03,w/2,0.03,'wood'); b.cyl(0,0,0,0.03,h-0.03,'dark'); b.cyl(0,0,0,0.2,0.02,'dark');
    b.cyl(-0.5,0,0,0.17,0.42,'stool'); b.cyl(0.5,0,0,0.17,0.42,'stool'); },
  cafeCounter(b,w,d,h){ b.box(0,0,0,w,d,h-0.04,'wood'); b.box(0,0.04,h-0.04,w+0.04,d+0.1,0.04,'stone');
    b.box(-w/4,-0.05,h,0.55,0.45,0.42,'metal'); b.box(w/4,0,h,0.3,0.3,0.25,'dark'); b.box(w/2-0.3,0,h,0.35,0.3,0.03,'white'); },
  motorbike(b,w){ b.cyl(-w/2+0.3,0,0.29,0.29,0.1,'tyre','u2'); b.cyl(w/2-0.3,0,0.29,0.29,0.1,'tyre','u2');
    b.box(0,0,0.3,w*0.55,0.3,0.32,'bikeBody'); b.box(-0.1,0,0.62,0.7,0.28,0.1,'dark'); b.box(w/2-0.42,0,0.35,0.12,0.12,0.6,'bikeBody'); b.box(w/2-0.42,0,0.98,0.08,0.65,0.04,'metal'); },
  wc(b,w,d,h){ b.box(0,0.06,0,w*0.85,d-0.2,0.4,'white'); b.box(0,-d/2+0.09,0,w,0.18,h,'white'); },
  basin(b,w,d,h){ b.box(0,0,0.45,w,d,0.4,'paleWood'); b.box(0,0.02,h,w-0.08,d-0.1,0.06,'white'); b.box(0,-d/2+0.05,h,0.03,0.03,0.15,'metal'); b.box(0,-d/2,h+0.25,w,0.02,0.6,'mirror'); },
  showerTray(b,w,d,h){ b.box(0,0,0,w,d,0.05,'white'); b.box(w/2-0.01,0,0.05,0.01,d,h-0.1,'glassF'); },
  planter(b,w,d,h){ b.box(0,0,0,w,d,h,'pot'); b.box(0,0,h-0.05,w-0.06,d-0.06,0.04,'soil');
    for (let i=0;i<3;i++) b.sph(-w/2+w*(i+0.5)/3,0,h+0.2,0.24,'plant'); },
  treePot(b,w,d,h){ b.cyl(0,0,0,w/2,0.5,'pot'); b.cyl(0,0,0.5,0.04,0.9,'wood2'); b.sph(0,0,1.55,0.5,'plant'); b.sph(0.18,0.1,1.75,0.32,'plant2'); },
  plant(b,w){ b.cyl(0,0,0,w/2,0.35,'pot'); b.sph(0,0,0.58,0.26,'plant'); },
  bench(b,w,d,h){ b.box(0,0,h-0.05,w,d,0.05,'wood'); b.box(-w/2+0.12,0,0,0.06,d,h-0.05,'dark'); b.box(w/2-0.12,0,0,0.06,d,h-0.05,'dark'); },
  rug(b,w,d){ b.box(0,0,0,w,d,0.012,'rug'); }
};
