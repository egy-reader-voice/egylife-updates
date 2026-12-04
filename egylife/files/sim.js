window.SIM=(function(){const mods={};const defs={
'./core.js':function(module,exports,require){
'use strict';
// Stage 0 shared core: format-agnostic simulation (no rendering). A renderer (side view, top-down, 3D) reads state only.
// World units: meters. x = right, z = depth. Lane mode locks z; free mode moves on x,z.
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const overlap=(ax,az,ar,b)=>Math.abs(ax-b.x)<ar+b.hw&&Math.abs(az-b.z)<ar+b.hd;
class Scene{
  constructor(o){this.id=o.id;this.bounds=o.bounds;this.colliders=o.colliders||[];this.portals=o.portals||[];this.npcSpawns=o.npcs||[];this.spawn=o.spawn||{x:0,z:0}}
}
class Game{
  constructor(opts){this.seed=opts.seed||1;this.rng=mulberry32(this.seed);this.mode=opts.mode||'lane';this.scenes=new Map();
    for(const s of opts.scenes)this.scenes.set(s.id,new Scene(s));
    this.sceneId=opts.start;this.player={x:0,z:0,r:0.3,speed:opts.speed||1.8,dir:1,vx:0};this.stack=[];this.npcs=[];this.t=0;this.interact=null;this.camera={x:0,z:0,halfW:opts.viewHalfWidth||6};this.log=[];this.frameMs=[];
    this._enter(this.sceneId,this.scene().spawn)}
  scene(){return this.scenes.get(this.sceneId)}
  _enter(id,pos){this.sceneId=id;const s=this.scene();this.player.x=pos.x;this.player.z=this.mode==='lane'?0:pos.z;this.npcs=s.npcSpawns.map((n,i)=>({id:id+':'+i,x:n.path[0].x,z:this.mode==='lane'?0:n.path[0].z,r:0.3,speed:n.speed||1.0,path:n.path,wp:1%n.path.length,wait:0,dir:1,state:'walk'}));this.camera.x=this.player.x;this.camera.z=this.player.z}
  _blocked(x,z,r,ignoreNpc){const s=this.scene();for(const c of s.colliders)if(overlap(x,z,r,c))return true;return false}
  _bounded(x,z,r){const b=this.scene().bounds;return {x:Math.max(b.minX+r,Math.min(b.maxX-r,x)),z:Math.max(b.minZ+r,Math.min(b.maxZ-r,z))}}
  _move(e,dx,dz){ // axis-separated so entities slide along walls
    let nx=e.x+dx,nz=e.z+dz;let p=this._bounded(nx,e.z,e.r);if(!this._blocked(p.x,e.z,e.r))e.x=p.x;
    p=this._bounded(e.x,nz,e.r);if(!this._blocked(e.x,p.z,e.r))e.z=p.z}
  step(input,dt){ // input:{x:-1..1,z:-1..1,act:bool}
    const t0=process.hrtime?process.hrtime.bigint():0n;this.t+=dt;const p=this.player;
    let ix=Math.max(-1,Math.min(1,input.x||0)),iz=this.mode==='lane'?0:Math.max(-1,Math.min(1,input.z||0));
    const len=Math.hypot(ix,iz);if(len>1){ix/=len;iz/=len}
    if(ix)p.dir=ix>0?1:-1;p.vx=ix*p.speed;this._move(p,ix*p.speed*dt,iz*p.speed*dt);
    for(const n of this.npcs)this._npc(n,dt);
    // portals
    this.interact=null;for(const po of this.scene().portals){if(Math.hypot(p.x-po.x,(this.mode==='lane'?0:p.z-po.z))<po.radius){this.interact=po;if(input.act&&!this._cool){this._use(po);break}}}
    if(this._cool>0)this._cool-=dt;if(!input.act&&this._cool<=0)this._cool=0;
    // camera: smooth follow, clamped so view never leaves scene bounds
    const b=this.scene().bounds,k=1-Math.exp(-6*dt),c=this.camera;c.x+=(p.x-c.x)*k;c.z+=(p.z-c.z)*k;
    const w=Math.min(c.halfW,(b.maxX-b.minX)/2);c.x=Math.max(b.minX+w,Math.min(b.maxX-w,c.x));
    if(process.hrtime){this.frameMs.push(Number(process.hrtime.bigint()-t0)/1e6);if(this.frameMs.length>600)this.frameMs.shift()}}
  _use(po){this._cool=0.4;if(po.to==='$back'){const r=this.stack.pop();if(r)this._enter(r.id,r.pos)}else{this.stack.push({id:this.sceneId,pos:{x:po.x,z:po.z+(po.exitDz||0)}});this._enter(po.to,po.toPos||this.scenes.get(po.to).spawn)}}
  _npc(n,dt){
    if(n.wait>0){n.wait-=dt;n.state='wait';return}
    const w=n.path[n.wp];const dx=w.x-n.x,dz=this.mode==='lane'?0:w.z-n.z,d=Math.hypot(dx,dz);
    if(d<0.1){n.wp=(n.wp+1)%n.path.length;n.wait=0.5+this.rng()*2;return}
    const sx=dx/d*n.speed*dt,sz=dz/d*n.speed*dt;if(dx)n.dir=dx>0?1:-1;
    // yield to the player instead of walking through
    const p=this.player;if(Math.hypot(n.x+sx-p.x,n.z+sz-p.z)<n.r+p.r+0.05){n.state='yield';return}
    const ox=n.x,oz=n.z;this._move(n,sx,sz);n.state='walk';
    if(Math.hypot(n.x-ox,n.z-oz)<1e-6){n.stuck=(n.stuck||0)+dt;if(n.stuck>1.5){n.wp=(n.wp+1)%n.path.length;n.stuck=0}}else n.stuck=0}
  quality(frameMsAvg){return frameMsAvg>28?'low':frameMsAvg>18?'mid':'high'} // tier hook for later on-device use; thresholds untested on phone
}
module.exports={Game,Scene,mulberry32};
},
'./tawla.js':function(module,exports,require){
// Tawla (backgammon rules): 24 points, 15 checkers each, bar, hitting, bearing off, doubles, must-use-max-dice rule.
// Player 1 moves from high index to low (enters at 24-d, home 0..5, bears off below 0). Player -1 mirrored (enters at d-1, home 18..23).
'use strict';
function newGame(){const pts=new Array(24).fill(0);pts[23]=2;pts[12]=5;pts[7]=3;pts[5]=5;pts[0]=-2;pts[11]=-5;pts[16]=-3;pts[18]=-5;return{pts,bar:{1:0,'-1':0},off:{1:0,'-1':0},turn:1}}
function clone(s){return{pts:s.pts.slice(),bar:{1:s.bar[1],'-1':s.bar[-1]},off:{1:s.off[1],'-1':s.off[-1]},turn:s.turn}}
function allHome(s,pl){if(s.bar[pl])return false;for(let i=0;i<24;i++){if(s.pts[i]*pl>0){if(pl===1&&i>5)return false;if(pl===-1&&i<18)return false}}return true}
function single(s,pl,d){const m=[],opp=-pl;const canLand=i=>s.pts[i]*opp<2;
 if(s.bar[pl]){const to=pl===1?24-d:d-1;if(canLand(to))m.push({from:'bar',to,die:d});return m}
 const home=allHome(s,pl);
 for(let i=0;i<24;i++){if(s.pts[i]*pl<=0)continue;const to=pl===1?i-d:i+d;
  if(to>=0&&to<24){if(canLand(to))m.push({from:i,to,die:d})}
  else if(home){const dist=pl===1?i+1:24-i;if(d===dist)m.push({from:i,to:'off',die:d});else if(d>dist){let far=false;for(let j=0;j<24;j++)if(s.pts[j]*pl>0&&(pl===1?j+1:24-j)>dist){far=true;break}if(!far)m.push({from:i,to:'off',die:d})}}}
 return m}
function apply(s,pl,mv){const n=clone(s),opp=-pl;if(mv.from==='bar')n.bar[pl]--;else n.pts[mv.from]-=pl;
 if(mv.to==='off')n.off[pl]++;else{if(n.pts[mv.to]*opp===1){n.pts[mv.to]=0;n.bar[opp]++;mv=Object.assign({},mv,{hit:true})}n.pts[mv.to]+=pl}return n}
function diceList(dice){return dice[0]===dice[1]?[dice[0],dice[0],dice[0],dice[0]]:[dice[0],dice[1]]}
function maxDepth(s,pl,dl){let best=0;const seen=new Set();for(let k=0;k<dl.length;k++){if(seen.has(dl[k]))continue;seen.add(dl[k]);const rest=dl.slice(0,k).concat(dl.slice(k+1));for(const mv of single(s,pl,dl[k])){best=Math.max(best,1+maxDepth(apply(s,pl,mv),pl,rest));if(best===dl.length)return best}}return best}
// legal first moves given the remaining dice list: only those that keep the maximum number of dice usable
function legalMoves(s,pl,dl){if(!dl.length)return[];const target=maxDepth(s,pl,dl);if(!target)return[];const out=[],seen=new Set();
 for(let k=0;k<dl.length;k++){if(seen.has(dl[k]))continue;seen.add(dl[k]);const rest=dl.slice(0,k).concat(dl.slice(k+1));
  for(const mv of single(s,pl,dl[k])){if(1+maxDepth(apply(s,pl,mv),pl,rest)===target)out.push(mv)}}
 // when only one die can be played and both dice are legal first moves, the larger die must be used
 if(target===1&&dl.length===2&&dl[0]!==dl[1]){const mx=Math.max(dl[0],dl[1]);const big=out.filter(m=>m.die===mx);if(big.length)return big}
 return out}
function play(s,pl,mv,dl){const n=apply(s,pl,mv),i=dl.indexOf(mv.die);const rest=dl.slice(0,i).concat(dl.slice(i+1));return{state:n,rest}}
function winner(s){return s.off[1]===15?1:s.off[-1]===15?-1:0}
// simple heuristic opponent: bear off > hit > make/keep safe points > advance
function aiPick(s,pl,moves){let best=null,bs=-1e9;for(const m of moves){const n=apply(s,pl,m);let sc=0;if(m.to==='off')sc+=50;if(n.bar[-pl]>s.bar[-pl])sc+=30;
  if(m.to!=='off'){const c=n.pts[m.to]*pl;if(c>=2)sc+=8;else sc-=6;if(m.from!=='bar'&&n.pts[m.from]*pl===1)sc-=4}
  sc+=(pl===1?(m.from==='bar'?24:m.from)-(m.to==='off'?-1:m.to):(m.to==='off'?24:m.to)-(m.from==='bar'?-1:m.from))*.2;if(sc>bs){bs=sc;best=m}}return best}
module.exports={newGame,clone,single,apply,diceList,legalMoves,play,winner,aiPick,allHome};
},
'./domino.js':function(module,exports,require){
// Dominoes (double-six, 2 players, draw game): 28 tiles, 7 each, boneyard of 14. Play to either end; no playable tile => draw; empty boneyard => pass.
// Round ends when a hand is empty (winner) or both players are blocked (lower pip total wins, equal = draw).
'use strict';
function shuffle(a,rng){for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function newGame(rng){const t=[];for(let a=0;a<=6;a++)for(let b=a;b<=6;b++)t.push([a,b]);shuffle(t,rng);const hands={1:t.slice(0,7),'-1':t.slice(7,14)},bone=t.slice(14);
 // the holder of the highest double (else the highest tile) opens
 const best=h=>h.reduce((m,x)=>Math.max(m,x[0]===x[1]?100+x[0]:x[0]+x[1]),-1);return{hands,bone,line:[],turn:best(hands[1])>=best(hands[-1])?1:-1,passes:0,over:0}}
function ends(s){return s.line.length?[s.line[0][0],s.line[s.line.length-1][1]]:null}
function moves(s,pl){const h=s.hands[pl],e=ends(s),m=[];if(!e){h.forEach((t,i)=>m.push({i,side:'R'}));return m}
 h.forEach((t,i)=>{if(t[0]===e[0]||t[1]===e[0])m.push({i,side:'L'});if(t[0]===e[1]||t[1]===e[1])m.push({i,side:'R'})});return m}
function pips(h){return h.reduce((a,t)=>a+t[0]+t[1],0)}
function clone(s){return{hands:{1:s.hands[1].slice(),'-1':s.hands[-1].slice()},bone:s.bone.slice(),line:s.line.map(t=>t.slice()),turn:s.turn,passes:s.passes,over:s.over}}
function play(s,pl,mv){const n=clone(s),t=n.hands[pl].splice(mv.i,1)[0],e=ends(n);
 if(!e)n.line.push(t.slice());else if(mv.side==='L'){n.line.unshift(t[1]===e[0]?t.slice():[t[1],t[0]])}else{n.line.push(t[0]===e[1]?t.slice():[t[1],t[0]])}
 n.passes=0;if(!n.hands[pl].length)n.over=pl;else n.turn=-pl;return n}
function draw(s,pl){const n=clone(s);if(!n.bone.length)return null;n.hands[pl].push(n.bone.pop());return n}
function pass(s,pl){const n=clone(s);n.passes++;n.turn=-pl;if(n.passes>=2){const a=pips(n.hands[1]),b=pips(n.hands[-1]);n.over=a<b?1:b<a?-1:2}return n}
function aiStep(s,pl){const ms=moves(s,pl);if(ms.length){let best=ms[0],bs=-1;for(const m of ms){const t=s.hands[pl][m.i],sc=t[0]+t[1]+(t[0]===t[1]?3:0);if(sc>bs){bs=sc;best=m}}return{s:play(s,pl,best),act:'play'}}
 if(s.bone.length)return{s:draw(s,pl),act:'draw'};return{s:pass(s,pl),act:'pass'}}
module.exports={newGame,moves,play,draw,pass,aiStep,pips,ends};
},
'./world.js':function(module,exports,require){
'use strict';
// S1+S2: one continuous explorable world (no scene teleport). Doors are stateful, interiors are zones in the same map,
// interactables (TV, food cart), vehicles (car, donkey cart). Rendering-free. Meters; x right, z depth.
const {mulberry32}=require('./core.js');const TW=require('./tawla.js'),DM=require('./domino.js');
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// Daily side missions: 3 per in-game day, seeded by day. Fictional rewards only (small money + mood).
let MSN_ON=true; // tests can disable via World.disableMissions()
const MSNDEF=[
 {id:'eat2',rw:15,st:(w,p)=>p.eaten.includes('ful')&&(p.eaten.includes('taameya')||p.eaten.includes('koshari'))},
 {id:'job2',rw:20,ev:['paid:','wpaid:'],n:2},
 {id:'donkey',rw:10,ev:['donkey_drank']},
 {id:'help',rw:15,ev:['helped:']},
 {id:'ball',rw:10,ev:['kick:1']},
 {id:'coffee',rw:15,ev:['tawla_end:','domino_end:','ahwa:']},
 {id:'teabread',rw:10,st:(w,p)=>(p.tea||0)>0&&(p.bread||0)>0},
 {id:'rich',rw:25,st:(w,p)=>p.money>=150}];
const hit=(x,z,r,c)=>Math.abs(x-c.x)<r+c.hw&&Math.abs(z-c.z)<r+c.hd;
class World{
  constructor(o){this.seed=o.seed||1;this.rng=mulberry32(this.seed);this.bounds=o.bounds;this.nile=o.nile;this.walls=o.walls||[];this.doors=(o.doors||[]).map(d=>({open:false,...d}));
    this.zones=o.zones||[];this.items=(o.items||[]).map(i=>({state:{},...i}));this.vehicles=(o.vehicles||[]).map(v=>({heading:0,speed:0,driver:false,...v}));
    this.crew=(o.crew||[]).map((c,i)=>({id:'crew'+i,x:c.x,z:c.z,hx:c.x,hz:c.z,hp:3,st:'idle',t:0,cool:0,r:.35,boss:!!c.boss,face:Math.PI}));this.npcs=(o.npcs||[]).map((n,i)=>({id:'n'+i,x:n.path[0].x,z:n.path[0].z,r:0.3,speed:n.speed||1,path:n.path,wp:1%n.path.length,wait:0,dir:1,state:'walk'}));
    this.player={x:o.spawn.x,z:o.spawn.z,r:0.3,speed:o.walkSpeed||1.8,dir:1,mode:'walk',vehicle:null,zone:null,fed:0,eaten:[],cool:0,money:o.startMoney===undefined?30:o.startMoney,job:{i:0,stage:0,done:0}};this.jobs=o.jobs||[];this.busStops=o.busStops||[];this.waterJobs=o.waterJobs||[];this.pool=o.pool||null;
    this.roof={}; for(const z of this.zones)this.roof[z.id]=1;this.t=0;this.clock=o.startHour===undefined?9:o.startHour;this.day=1;this.hourSec=o.hourSec||45;this.rent=o.rent||0;this.rent0=this.rent;this.bills=o.bills||[];this.p0=0;this.events=[];this.prevAct=false;this.camera={x:o.spawn.x,z:o.spawn.z}}
  solids(){const a=this.walls.slice();for(const d of this.doors)if(!d.open)a.push(d);return a}
  _free(x,z,r){const b=this.bounds;if(r>=1&&this.nile&&z+r>this.nile.z0)return false;if(x<b.minX+r||x>b.maxX-r||z<b.minZ+r||z>b.maxZ-r)return false;if(this._gn!==this.walls.length)this._buildGrid();const G=this._g,CS=10,k=Math.floor(x/CS)+','+Math.floor(z/CS);const L=G.get(k);if(L)for(const c of L)if(hit(x,z,r,c))return false;for(const d of this.doors)if(!d.open&&hit(x,z,r,d))return false;return true}
  wallHit(x,z,r){if(this._gn!==this.walls.length)this._buildGrid();const L=this._g.get(Math.floor(x/10)+','+Math.floor(z/10));if(L)for(const c of L)if(hit(x,z,r,c))return true;return false}
  _buildGrid(){const G=new Map(),CS=10;for(const w of this.walls){const hw=w.hw+1.5,hd=w.hd+1.5;for(let i=Math.floor((w.x-hw)/CS);i<=Math.floor((w.x+hw)/CS);i++)for(let j=Math.floor((w.z-hd)/CS);j<=Math.floor((w.z+hd)/CS);j++){const k=i+','+j;if(!G.has(k))G.set(k,[]);G.get(k).push(w)}}this._g=G;this._gn=this.walls.length}
  _walk(e,dx,dz){if(this._free(e.x+dx,e.z,e.r))e.x+=dx;if(this._free(e.x,e.z+dz,e.r))e.z+=dz}
  // vehicle body = circles along its heading axis
  // Stuck-vehicle recovery: a nearby free spot (no teleport across the map, no job/money change, never overlapping anything).
  tow(){const p=this.player;if(p.mode!=='drive')return false;const v=this.vehicles.find(x=>x.id===p.vehicle);if(!v||!(v.stuckL||(v.stuckT||0)>=5)){this.events.push('tow_refused');return false}
    let best=null,bd=1e9;for(let r=2;r<=15;r+=1){for(let k=0;k<16;k++){const a=k*Math.PI/8,x=v.x+Math.cos(a)*r,z=v.z+Math.sin(a)*r;for(const h of [v.heading,v.heading+Math.PI]){
      if(!this._vfree(v,x,z,h))continue;const sx=Math.sin(h),sz=Math.cos(h);if(!this._vfree(v,x+sx*3,z+sz*3,h)||!this._vfree(v,x-sx*3,z-sz*3,h))continue;if(r<bd){bd=r;best=[x,z,h]}}}if(best)break}
    if(!best){this.events.push('tow_failed');return false}
    v.x=best[0];v.z=best[1];v.heading=best[2];v.speed=0;v.stuckT=0;v.stuckL=false;p.stuck=false;p.x=v.x;p.z=v.z;this.events.push('towed:'+v.id);return true}
  _vbody(v,x,z,h){const n=3,out=[];for(let i=0;i<n;i++){const o=(i-(n-1)/2)*(v.len/ (n-1));out.push([x+Math.sin(h)*o,z+Math.cos(h)*o])}return out}
  _vfree(v,x,z,h){const r=v.width/2;for(const [px,pz] of this._vbody(v,x,z,h)){if(!this._free(px,pz,r))return false;for(const n of this.npcs)if(Math.hypot(px-n.x,pz-n.z)<r+n.r)return false;for(const o of this.vehicles){if(o===v||o.id===v.id)continue;for(const [qx,qz] of this._vbody(o,o.x,o.z,o.heading))if(Math.hypot(px-qx,pz-qz)<r+o.width/2)return false}}return true}
  step(inp,dt){this.t+=dt;this.events.length=0;if(inp.x||inp.z||inp.act||inp.y)this.active=true;this._clock(dt);this._ensureWife();this._wifeMove(dt);const p=this.player;this.applyVilla();{const q=this.pool,nl=this.nile,sw=!!(q&&p.villa&&p.mode==='walk'&&Math.abs(p.x-q.x)<q.hw&&Math.abs(p.z-q.z)<q.hd)||!!(nl&&p.mode==='walk'&&p.z>nl.z0+.3);if(sw!==!!p.swim){p.swim=sw;this.events.push(sw?'swim_in':'swim_out')}}p.fireCool=Math.max(0,(p.fireCool||0)-dt);p.gunCool=Math.max(0,(p.gunCool||0)-dt);const act=!!inp.act&&!this.prevAct&&!p.ride;this.prevAct=!!inp.act;if(p.cool>0)p.cool-=dt;
    if(p.mode==='walk'&&p.ride){const r=p.ride;inp=Object.assign({},inp,{x:0,z:0,run:0,fire:0});const dx=r.tx-p.x,L=Math.abs(dx),st=Math.min(L,16*dt);p.x+=Math.sign(dx)*st;p.z=r.rz;p.face=dx>0?Math.PI/2:-Math.PI/2;p.dir=dx>0?1:-1;if(L-st<.05){p.x=r.tx;p.z=r.ez;p.ride=null;(this.taxiBack=this.taxiBack||{})[r.from]=this.t+25;this.events.push('taxi_end:'+r.to);p.cool=1}}
    if(p.mode==='walk'&&p.helpT>0){inp=Object.assign({},inp,{x:0,z:0});p.helpT-=dt;if(p.helpT<=0){p.helpT=0;const o=this.items.find(i=>i.id===p.helpId);if(o&&o.type==='trough'){o.state.day=this.day;p.mood=Math.min(10,(p.mood||0)+1);this._clock(this.hourSec*.1);this._rep(1);this.events.push('donkey_drank:'+o.id)}else if(o){o.state.day=this.day;p.money+=o.tip;this._clock(this.hourSec*.25);this._rep(1);this.events.push('helped:'+o.id+':'+o.tip)}p.helpId=null}}
    if(p.mode==='walk'){let ix=clamp(inp.x||0,-1,1),iz=clamp(inp.z||0,-1,1);const l=Math.hypot(ix,iz);if(l>1){ix/=l;iz/=l}if(ix)p.dir=ix>0?1:-1;if(ix||iz)p.face=Math.atan2(ix,iz);if(inp.fire)this._fire();const rm=(inp.run?(p.swim?1.3:(inp.rl||1.7)):1)*(p.swim?.55:1)*((p.health===undefined?10:p.health)<=3?.75:1);p.running=!!inp.run&&(ix!==0||iz!==0);{const ns=Math.max(1,Math.ceil(p.speed*rm*dt/.15));for(let si=0;si<ns;si++)this._walk(p,ix*p.speed*rm*dt/ns,iz*p.speed*rm*dt/ns)}if(act&&!(p.helpT>0))this._interact()}
    else{const v=this.vehicles.find(x=>x.id===p.vehicle);if(v&&v.type==='donkeycart'&&inp.load)this.setLoad(inp.load);if(v){const push=Math.abs(inp.z||0)>.3||Math.abs(inp.x||0)>.3;if(!inp.tow)v.stuckT=(push&&Math.abs(v.speed)<.25)?(v.stuckT||0)+dt:0;if(v.stuckT>=5)v.stuckL=true;else if(Math.abs(v.speed)>.5)v.stuckL=false;p.stuck=!!v.stuckL;if(inp.tow)this.tow()}if(v&&v.id==='vcar'&&v.ap)inp=this._apInp(v,inp,dt);this._drive(inp,dt,act)}
    for(const n of this.npcs)this._npc(n,dt);
    this._dog(dt);
    this._patrolWarn(dt);this._crewStep(dt);this._kioskStep(dt);if(this.player.carModel==='van')this._applyCar();
    for(const v of this.vehicles)if(v.route)this._ai(v,dt);
    this._dtl=dt;this._job();this._bus(inp);this._msnTick();
    p.zone=null;for(const z of this.zones)if(Math.abs(p.x-z.x)<z.hw&&Math.abs(p.z-z.z)<z.hd){p.zone=z.id}
    if(p.game){const ah=this.items.find(i=>i.id===p.game.at);if(ah&&Math.hypot(p.x-ah.x,p.z-ah.z)>8){p.game=null;this.events.push('game_left')}}
    for(const z of this.zones){const target=p.zone===z.id?0:1;this.roof[z.id]+=(target-this.roof[z.id])*(1-Math.exp(-8*dt))}
    this.camera.x+=(p.x-this.camera.x)*(1-Math.exp(-6*dt));this.camera.z+=(p.z-this.camera.z)*(1-Math.exp(-6*dt))}
  // Housing tier 1: flat extension (annex room east of the flat). Price/rent are UNBALANCED placeholders (no source), see COVERAGE.
  applyVilla(){const p=this.player;if((this._vOn||0)===(p.villa?1:2))return;this._vOn=p.villa?1:2;{const vc=this.vehicles.find(v=>v.id==='vcar');if(vc){vc.noBoard=!p.villa;if(!p.villa){vc.ap=null;if(p.vehicle==='vcar'){p.mode='walk';p.vehicle=null}}}}this.walls=this.walls.filter(q=>!q.vgate);if(!p.villa)this.walls.push({x:240,z:73,hw:3,hd:.3,vgate:1})}
  applyExt(){const p=this.player,n=p.ext||0;if((this._extOn||0)===n)return;this._extOn=n;
    const z=this.zones.find(q=>q.id==='house');
    this.walls=this.walls.filter(q=>!q.ann&&!(q.x===30&&q.z===0&&q.hd===4));
    if(n<1)this.walls.push({x:30,z:0,hw:.15,hd:4});
    if(n>=1){this.walls.push({x:30,z:-2.6,hw:.15,hd:1.4,ann:1},{x:30,z:2.6,hw:.15,hd:1.4,ann:1},{x:34,z:-4,hw:4.1,hd:.15,ann:1},{x:34,z:4,hw:4.1,hd:.15,ann:1},
        {x:34.5,z:-.2,hw:1.0,hd:.55,ann:1},{x:36.9,z:2.6,hw:.5,hd:1.0,ann:1},{x:36.9,z:.2,hw:.5,hd:1.0,ann:1},{x:34.5,z:3.2,hw:1.3,hd:.5,ann:1})}
    if(n===1)this.walls.push({x:38,z:0,hw:.15,hd:4,ann:1});
    if(n===2)this.walls.push({x:46,z:0,hw:.15,hd:4,ann:1});
    if(n>=2){this.walls.push({x:38,z:-3.65,hw:.15,hd:.35,ann:1},{x:38,z:1.35,hw:.15,hd:2.65,ann:1},{x:42,z:-4,hw:4.1,hd:.15,ann:1},{x:42,z:4,hw:4.1,hd:.15,ann:1},
        {x:44.6,z:2.4,hw:1.1,hd:1.0,ann:1},{x:41.2,z:-3.0,hw:.3,hd:1.0,ann:1},{x:42.5,z:-.5,hw:1.0,hd:.5,ann:1})}
    if(n>=3){this.walls.push({x:46,z:-2.6,hw:.15,hd:1.4,ann:1},{x:46,z:2.6,hw:.15,hd:1.4,ann:1},{x:50,z:-4,hw:4.1,hd:.15,ann:1},{x:50,z:4,hw:4.1,hd:.15,ann:1},{x:54,z:0,hw:.15,hd:4,ann:1},
        {x:50,z:0,hw:1.1,hd:1.1,ann:1},{x:50,z:-3.0,hw:1.6,hd:.5,ann:1},{x:52.8,z:2.6,hw:.6,hd:1.0,ann:1})}
    z.x=n>=3?37:n>=2?33:n>=1?29:25;z.hw=n>=3?17:n>=2?13:n>=1?9:5;this.rent=this.rent0+5*n}
  // ---- gangs / gunplay (stylised fictional street crew, no gore). Rules (all tested):
  // gun: 80 EGP at the crate (one time), 12 rounds, refill 10 EGP. Fire: 0.45 s cooldown, aim = nearest living crew member within 16 m and 0.6 rad of facing,
  // clear line; hit certain within 10 m, else 60%. Crew hp 3: hp1 flees 6 s, hp0 is knocked out (60 s then recovers). Crew melee: within 1.2 m, -1 player health (floor 1), 2 s cooldown.
  // Knock out whole crew: +50 EGP (shopkeepers thank you) and rep +2, once per game day. Join crew at the boss spot: +60 EGP once, rep -2, crew stops attacking; shooting them later breaks it (rep -1).
  // Firing within 40 m of a patrol car: rep -1 (20 s cooldown) and that patrol chases. Nothing else changes money/health.
  _fire(){const p=this.player;if(!p.gun||(p.ammo||0)<=0||p.fireCool>0||p.mode!=='walk')return;p.fireCool=.45;p.ammo--;
    let best=null,bd=16;const f=p.face||0;for(const m of this.crew){if(m.st==='down')continue;const dx=m.x-p.x,dz=m.z-p.z,d=Math.hypot(dx,dz);if(d>=bd)continue;let df=Math.atan2(dx,dz)-f;df=Math.atan2(Math.sin(df),Math.cos(df));if(Math.abs(df)>.6)continue;let ok=true;for(let s=.5;s<d;s+=.5)if(!this._free(p.x+dx/d*s,p.z+dz/d*s,.05)){ok=false;break}if(ok){best=m;bd=d}}
    let hit=false;if(best&&(bd<=10||this.rng()<.6)){hit=true;best.hp--;best.hit=1;if(p.crewJoined){p.crewJoined=0;this._rep(-1);this.events.push('crew_betrayed')}best.cool=Math.max(best.cool,.8);
      if(best.hp<=0){best.st='down';best.t=0;this.events.push('crew_down:'+best.id)}else if(best.hp===1){best.st='flee';best.t=0;this.events.push('crew_flee:'+best.id)}else{best.st='aggro';this.events.push('crew_hit:'+best.id)}}
    const ex=best?best.x:p.x+Math.sin(f)*16,ez=best?best.z:p.z+Math.cos(f)*16;this.lastShot={x0:p.x,z0:p.z,x1:ex,z1:ez,t:this.t,hit};this.events.push('shot'+(hit?':hit':''));
    if(p.gunCool<=0){let pb=null,pd=40;for(const v of this.vehicles)if(v.type==='police'){const d=Math.hypot(v.x-p.x,v.z-p.z);if(d<pd){pd=d;pb=v}}
      if(pb){p.gunCool=20;this._rep(-1);this.events.push('police_gunfire');if(!this.vehicles.some(v=>v.chase)){pb.chase=true;pb.chaseT=0;pb.stopT=0;pb.farT=0;pb.chaseZ=pb.z;this.events.push('police_chase')}}}}
  // Tawla vs the ahwa regular (no stakes, no money). Human = player 1; opponent plays instantly on its turn.
  tawlaStart(){this.tw={s:TW.newGame(),dl:[],dice:null,pl:1,msg:'roll',over:0};this._clock(this.hourSec*.25)}
  tawlaRoll(){const t=this.tw;if(!t||t.over||t.pl!==1||t.dl.length||t.dice)return false;t.dice=[1+Math.floor(this.rng()*6),1+Math.floor(this.rng()*6)];t.dl=TW.diceList(t.dice);if(!TW.legalMoves(t.s,1,t.dl).length){t.msg='no_move';t.dl=[];t.dice=null;this.events.push('tawla_nomove');this._tawlaOpp()}else t.msg='move';return true}
  tawlaMoves(){const t=this.tw;return t&&!t.over&&t.pl===1&&t.dl.length?TW.legalMoves(t.s,1,t.dl):[]}
  tawlaMove(from,to){const t=this.tw,ms=this.tawlaMoves(),m=ms.find(x=>x.from===from&&x.to===to);if(!m)return false;const r=TW.play(t.s,1,m,t.dl);t.s=r.state;t.dl=r.rest;if(TW.winner(t.s)){this._tawlaEnd();return true}
    if(!t.dl.length||!TW.legalMoves(t.s,1,t.dl).length){t.dl=[];t.dice=null;this._tawlaOpp()}return true}
  _tawlaOpp(){const t=this.tw;t.pl=-1;const dice=[1+Math.floor(this.rng()*6),1+Math.floor(this.rng()*6)];let dl=TW.diceList(dice);t.odice=dice;
    for(;;){const ms=TW.legalMoves(t.s,-1,dl);if(!ms.length)break;const mv=TW.aiPick(t.s,-1,ms),r=TW.play(t.s,-1,mv,dl);t.s=r.state;dl=r.rest;if(TW.winner(t.s))break}
    this._clock(this.hourSec*.02);if(TW.winner(t.s))this._tawlaEnd();else{t.pl=1;t.msg='roll'}}
  _tawlaEnd(){const t=this.tw,p=this.player,win=TW.winner(t.s)===1;t.over=win?1:-1;p.mood=Math.min(10,(p.mood||0)+(win?2:1));this._clock(this.hourSec*.25);this.events.push('tawla_end:'+(win?'win':'loss')+':'+t.s.off[1]+':'+t.s.off[-1])}
  tawlaClose(){this.tw=null}
  // Dominoes vs the ahwa regular (no stakes). Human = player 1.
  dominoStart(){this.dm={s:DM.newGame(this.rng),over:0,log:''};this._clock(this.hourSec*.25);this._dominoAdvance()}
  dominoMoves(){const d=this.dm;return d&&!d.over&&d.s.turn===1?DM.moves(d.s,1):[]}
  dominoPlay(i,side){const d=this.dm;if(!d||d.over||d.s.turn!==1)return false;const m=this.dominoMoves().find(x=>x.i===i&&x.side===side);if(!m)return false;d.s=DM.play(d.s,1,m);this._dominoAdvance();return true}
  dominoDraw(){const d=this.dm;if(!d||d.over||d.s.turn!==1||this.dominoMoves().length||!d.s.bone.length)return false;d.s=DM.draw(d.s,1);this._dominoAdvance();return true}
  _dominoAdvance(){const d=this.dm;for(let n=0;n<200;n++){if(d.s.over){this._dominoEnd();return}
    if(d.s.turn===1){if(DM.moves(d.s,1).length||d.s.bone.length)return;d.s=DM.pass(d.s,1);d.log='pass';continue}
    d.s=DM.aiStep(d.s,-1).s}}
  _dominoEnd(){const d=this.dm,p=this.player,win=d.s.over===1;d.over=d.s.over===2?2:win?1:-1;p.mood=Math.min(10,(p.mood||0)+(win?2:1));this._clock(this.hourSec*.25);this.events.push('domino_end:'+(d.over===2?'draw':win?'win':'loss'))}
  dominoClose(){this.dm=null}
  // Dealer upgrade: the player's car becomes a microbus (van model): longer, slower to accelerate, lower top speed, tougher. Price is a placeholder.
  _applyCar(){const c=this.vehicles.find(v=>v.id==='car'),p=this.player;if(!c||p.carModel!=='van'||c.model==='van')return;c.model='van';c.len=4.8;c.width=2.0;c.accel=4.6;c.maxSpeed=10.5;c.hp=Math.max(c.hp||0,100);c.hpMax=140;c.hp=Math.min(140,c.hp+40)}
  // Player-run kiosk: customers arrive in open hours (8-22), buy 1 unit at o.sell if stock>0 (cash waits at the counter until collected), else walk away (lost sale).
  _kioskStep(dt){const o=this.items.find(i=>i.type==='kiosk'),p=this.player,k=p.k;if(!o)return;this.kc=this.kc||[];
    if(k&&k.own&&this.clock>=8&&this.clock<22){this.kNext=(this.kNext===undefined?this.t+5:this.kNext);if(this.t>=this.kNext&&this.kc.length<3){this.kNext=this.t+this.hourSec*(.35+this.rng()*.5);this.kc.push({x:o.x+10,z:o.z+.8+this.rng()*.6,st:'in',t:0,id:(this.kid=(this.kid||0)+1)})}}
    for(const c of this.kc){if(c.st==='in'){const tx=o.x+1.3;c.x-=1.3*dt;if(c.x<=tx){c.x=tx;c.st='buy';c.t=0}}
      else if(c.st==='buy'){c.t+=dt;if(c.t>=1.8){if(k.stock>0){k.stock--;k.cash+=o.sell;k.sold++;this.events.push('kiosk_sale:'+o.sell)}else this.events.push('kiosk_miss');c.st='out'}}
      else c.x+=1.3*dt}
    this.kc=this.kc.filter(c=>!(c.st==='out'&&c.x>o.x+10))}
  _crewStep(dt){const p=this.player;if(!this.crew.length)return;let allDown=true;
    for(const m of this.crew){m.cool=Math.max(0,m.cool-dt);const dx=p.x-m.x,dz=p.z-m.z,d=Math.hypot(dx,dz);
      if(m.st==='down'){m.t+=dt;if(m.t>=60){m.hp=3;m.st='idle';m.x=m.hx;m.z=m.hz;m.t=0;allDown=false}continue}
      allDown=false;
      if(m.st==='idle'){if(!p.crewJoined&&p.mode==='walk'&&d<7)m.st='aggro';m.face=Math.atan2(dx,dz)}
      else if(m.st==='aggro'){if(p.crewJoined||d>25){m.st='idle'}else{if(d>1.1){const s=2.4*dt,nx=m.x+dx/d*s,nz=m.z+dz/d*s;if(this._free(nx,nz,.3)){m.x=nx;m.z=nz}else if(this._free(nx,m.z,.3))m.x=nx;else if(this._free(m.x,nz,.3))m.z=nz;m.face=Math.atan2(dx,dz)}
        if(d>=3&&d<=12&&m.cool<=0&&p.mode==='walk'&&m.armed!==false){let ok=true;for(let q=.5;q<d;q+=.5)if(!this._free(m.x+dx/d*q,m.z+dz/d*q,.05)){ok=false;break}if(ok){m.cool=3;const hit=this.rng()<.4;if(hit){const h=p.health===undefined?10:p.health;p.health=Math.max(1,h-1)}this.crewShot={x0:m.x,z0:m.z,x1:p.x,z1:p.z,t:this.t,hit};this.events.push('crew_shot'+(hit?':hit':''))}}
        if(d<1.2&&m.cool<=0&&p.mode==='walk'){m.cool=2;const h=p.health===undefined?10:p.health;p.health=Math.max(1,h-1);this.events.push('crew_punch:'+p.health)}}}
      else if(m.st==='flee'){m.t+=dt;if(d>.1){const s=3*dt,nx=m.x-dx/d*s,nz=m.z-dz/d*s;if(this._free(nx,nz,.3)){m.x=nx;m.z=nz}}m.face=Math.atan2(-dx,-dz);if(m.t>=6){m.st='idle';m.t=0}}}
    if(allDown&&!this._crewCleared){this._crewCleared=1}
    if(allDown&&this.crew.length&&p.crewDay!==this.day&&!p.crewJoined){p.crewDay=this.day;p.money+=50;this._rep(2);this.events.push('crew_cleared:50')}}
  _patrolWarn(dt){const p=this.player;if(p.warnAge!==undefined)p.warnAge+=dt;p.warnCool=Math.max(0,(p.warnCool||0)-dt);for(const v of this.vehicles)if(v.alert>0)v.alert-=dt;
    // reckless driving: crashing your car within 30 m of a patrol starts a chase (fine on stop)
    if(this._reckless!==undefined&&this.t-this._reckless<1&&this.t-(p.fineCool===undefined?-999:p.fineCool)>60&&!this.vehicles.some(v=>v.chase)){const car=this.vehicles.find(v=>v.id===p.vehicle);if(car){let bp=null,bpd=30;for(const v of this.vehicles)if(v.type==='police'){const d=Math.hypot(v.x-car.x,v.z-car.z);if(d<bpd){bpd=d;bp=v}}if(bp){bp.chase=true;bp.chaseT=0;bp.stopT=0;bp.farT=0;bp.chaseZ=bp.z;bp.chaseFine=1;this._reckless=undefined;this.events.push('police_chase')}}}
    // no penalty: a warning only. Speeding = driving faster than 10.5 m/s (car top speed 12) within 30 m of a patrol car.
    if(p.mode!=='drive'||p.warnCool>0)return;const car=this.vehicles.find(v=>v.id===p.vehicle);if(!car||Math.abs(car.speed)<10.5)return;
    let best=null,bd=30;for(const v of this.vehicles)if(v.type==='police'){const d=Math.hypot(v.x-car.x,v.z-car.z);if(d<bd){bd=d;best=v}}
    if(best){best.alert=4;p.warnCool=25;p.policeWarns=(p.policeWarns||0)+1;this.events.push('police_warn');
      // repeat offence within 40 s, or a bad reputation (rep<=-2): the patrol gives chase (no money/health/clock effect)
      if(!this.vehicles.some(v=>v.chase)&&((p.warnAge!==undefined&&p.warnAge<40)||(p.rep||0)<=-2)){best.chase=true;best.chaseT=0;best.stopT=0;best.farT=0;best.chaseZ=best.z;best.chaseFine=(p.warnAge!==undefined&&p.warnAge<40)?1:0;this.events.push('police_chase')}
      p.warnAge=0}}
  _chase(v,dt){const p=this.player,car=p.mode==='drive'?this.vehicles.find(x=>x.id===p.vehicle):null,tg=car||p,tx=tg.x;
    // real movement of the target (car.speed can stay high while the car is pinned against the patrol)
    const mv=v.lx===undefined?0:Math.hypot(tg.x-v.lx,tg.z-v.lz)/Math.max(dt,1e-4);v.lx=tg.x;v.lz=tg.z;v.tsm=(v.tsm===undefined?mv:v.tsm*.9+mv*.1);const ts=car?Math.min(Math.abs(car.speed),v.tsm):0;v.chaseT+=dt;
    const dist=Math.hypot(tg.x-v.x,tg.z-v.z);
    v.stopT=(dist<12&&ts<2)?v.stopT+dt:0;v.farT=dist>45?v.farT+dt:0;
    const end=ev=>{v.chase=false;v.speed=Math.min(v.speed,v.cruise);let b=0,bd=1e9;v.route.forEach((r,i)=>{const d=Math.hypot(r.x-v.x,r.z-v.z);if(d<bd){bd=d;b=i}});v.wp=b;this._rep(ev==='police_stop'?1:-1);
      if(ev==='police_stop'&&v.chaseFine){v.chaseFine=0;this.lastStop={x:v.x,z:v.z,t:this.t};const f=Math.min(40,p.money);p.money-=f;if(f<40)p.debt=(p.debt||0)+(40-f);p.fineCool=this.t;this.events.push('police_fine:40');return}
      v.chaseFine=0;if(ev==='police_stop')this.lastStop={x:v.x,z:v.z,t:this.t};this.events.push(ev)};
    if(v.stopT>=3)return end('police_stop');if(v.farT>=5||v.chaseT>60)return end('police_escape');
    const dx=tx-v.x,dz=Math.max(v.chaseZ-4,Math.min(v.chaseZ+4,tg.z))-v.z;let diff=Math.atan2(dx,dz)-v.heading;while(diff>Math.PI)diff-=2*Math.PI;while(diff<-Math.PI)diff+=2*Math.PI;
    v.heading+=Math.max(-v.turn*1.5*dt,Math.min(v.turn*1.5*dt,diff));
    const tgt=dist<5?0:dist<8?Math.max(0,ts):(dist<14&&ts<2?3:10.5);v.speed+=Math.max(-6*dt,Math.min(3*dt,tgt-v.speed));if(v.speed<0)v.speed=0;
    v.x+=Math.sin(v.heading)*v.speed*dt;v.z+=Math.cos(v.heading)*v.speed*dt;v.z=Math.max(v.chaseZ-4,Math.min(v.chaseZ+4,v.z));v.alert=1}
  _dog(dt){const o=this.items.find(i=>i.type==='dog');if(!o)return;const s=o.state,p=this.player;if(s.mode===undefined){s.mode='idle';s.wait=2;s.n=0;s.tx=o.x;s.tz=o.z;o.face=0}
    // flee from a fast vehicle (no collision, no damage: the dog only runs off the lane)
    let fleeFrom=null;for(const v of this.vehicles)if(Math.abs(v.speed)>3&&Math.hypot(v.x-o.x,v.z-o.z)<5)fleeFrom=v;
    if(fleeFrom&&s.mode!=='flee'){s.mode='flee';s.wait=0;s.tx=Math.max(46.5,Math.min(53.5,o.x+(o.x>=fleeFrom.x?9:-9)));s.tz=-5.2;s.fl=(s.fl||0)+1}
    if(s.mode==='pet'){s.wait-=dt;o.face=Math.atan2(p.x-o.x,p.z-o.z);if(s.wait<=0){s.mode='idle';s.wait=1.5}return}
    if(s.mode==='idle'){s.wait-=dt;if(s.wait<=0){s.n++;const r=((s.n*2654435761+this.seed*97)>>>0)%1000/1000,r2=((s.n*40503+this.seed*131)>>>0)%1000/1000;s.tx=46.5+r*7;s.tz=-6+r2*1.2;s.mode='walk'}return}
    const sp=s.mode==='flee'?3.2:.9,dx=s.tx-o.x,dz=s.tz-o.z,d=Math.hypot(dx,dz);
    if(d<.15){s.mode='idle';s.wait=3+((s.n*7)%5);return}
    const st=Math.min(d,sp*dt),nx=o.x+dx/d*st,nz=o.z+dz/d*st;if(this._free(nx,nz,.3)){o.x=nx;o.z=nz;o.face=Math.atan2(dx,dz)}else{s.mode='idle';s.wait=1}}
  _ensureWife(){if(!this.player.wife)return;if(!this.items.find(i=>i.type==='wife')){const sp=this._freeNear(22.4,0.2,.4);this.items.push({id:'wife1',type:'wife',zone:'house',radius:1.7,x:sp[0],z:sp[1],face:0})}}
  _freeNear(x,z,r){if(this._free(x,z,r))return[x,z];for(let k=1;k<=24;k++){const R=k*.25;for(let a=0;a<12;a++){const px=x+Math.cos(a*Math.PI/6)*R,pz=z+Math.sin(a*Math.PI/6)*R;if(this._free(px,pz,r))return[px,pz]}}return[x,z]}
  _wifeMove(dt){const it=this.items.find(i=>i.type==='wife');if(!it)return;const h=this.clock,T0=(h>=6&&h<9)||(h>=17&&h<20)?[21.9,2.4]:(h>=9&&h<17)||(h>=20&&h<23)?[23.6,-0.2]:[27.0,-1.6];if(!this._wt||this._wt.k!==T0[0]+','+T0[1])this._wt={k:T0[0]+','+T0[1],p:this._freeNear(T0[0],T0[1],.4)};const T=this._wt.p;const dx=T[0]-it.x,dz=T[1]-it.z,d=Math.hypot(dx,dz);it.moving=false;if(d>.05){const s=Math.min(d,1.1*dt),nx=it.x+dx/d*s,nz=it.z+dz/d*s;if(this._free(nx,nz,.3)){it.x=nx;it.z=nz;it.moving=true;it.face=Math.atan2(dx,dz)}else if(this._free(nx,it.z,.3)){it.x=nx;it.moving=true;it.face=Math.atan2(dx,0)}else if(this._free(it.x,nz,.3)){it.z=nz;it.moving=true;it.face=Math.atan2(0,dz)}}else{const q=this.player;if(Math.hypot(q.x-it.x,q.z-it.z)<4)it.face=Math.atan2(q.x-it.x,q.z-it.z)}}
  // calendar jump (settings): no rent/bills/health charges. Dailies reopen for days >= target; missions regenerate for that day.
  setDay(d){d=Math.max(1,Math.min(999,Math.floor(d)));const p=this.player;if(d===this.day)return this.day;const back=d<this.day;this.day=d;for(const it of this.items){if(it.stockMax!==undefined)it.stock=it.stockMax;if(it.state&&it.state.day>=d)it.state.day=0}if((p.washDay||0)>=d)p.washDay=0;if((p.talkDay||0)>=d)p.talkDay=0;p.sleptFlag=0;this.msn=null;this._msnInit();this.events.push((back?'day_back:':'day_fwd:')+d);return d}
  _msnInit(){const d=this.day;if(this.msn&&this.msn.day===d)return;const r=mulberry32(((this.seed*7919)^(d*104729))>>>0);const pool=MSNDEF.slice(),list=[];while(list.length<3&&pool.length){const k=Math.floor(r()*pool.length);const def=pool.splice(k,1)[0];list.push({id:def.id,done:false,n:0})}this.msn={day:d,list}}
  _msnTick(){if(!MSN_ON)return;this._msnInit();const p=this.player;for(const m of this.msn.list){if(m.done)continue;const def=MSNDEF.find(q=>q.id===m.id);if(def.ev)for(const e of this.events)if(def.ev.some(x=>e.indexOf(x)===0)){m.n++;break}const ok=def.st?def.st(this,p):m.n>=(def.n||1);if(ok){m.done=true;p.money+=def.rw;p.mood=Math.min(10,(p.mood||0)+1);this.events.push('msn:'+def.id+':'+def.rw)}}}
  // good/evil alignment: rep >=4 good, <=-4 bad. Crossing a band pushes align:<band> once.
  _rep(d){const p=this.player,b0=(p.rep||0)>=4?'good':(p.rep||0)<=-4?'bad':'mid';p.rep=Math.max(-20,Math.min(20,(p.rep||0)+d));const b1=p.rep>=4?'good':p.rep<=-4?'bad':'mid';if(b0!==b1)this.events.push('align:'+b1)}
  _priceMult(){const r=this.player.rep||0;return r>=4?.9:r<=-4?1.1:1}
  setHijri(doy){this.hOff=(((doy-(this.day-1))%354)+354)%354}
  hijri(day){const doy=((this.hOff===undefined?226:this.hOff)+(day===undefined?this.day:day)-1)%354;let r=doy,m=1;for(;m<=12;m++){const L=m%2?30:29;if(r<L)break;r-=L}return{m,d:r+1,ram:m===9,eid:m===10&&r<3}}
  _clock(dt){this.clock+=dt/this.hourSec;if(this.clock>=24){this.clock-=24;this.day++;for(const it of this.items)if(it.stockMax!==undefined)it.stock=it.stockMax;const p=this.player;const act=this.active;this.active=false;if(act&&p.sleptFlag!==1){const h0=p.health===undefined?10:p.health;p.health=Math.max(0,h0-1);this.events.push('tired_day:'+p.health);if(p.health<=3&&h0>3)this.events.push('sick')}p.sleptFlag=0;{const hj=this.hijri();if(act&&hj.eid){const ei=p.wife?150:100;p.money+=ei;this.events.push('eidiya:'+ei)}}if(this.rent>0&&!act){this.events.push('rent_skipped_idle')}else if(this.rent>0){const pay=Math.min(p.money,this.rent);p.money-=pay;p.debt=(p.debt||0)+(this.rent-pay);this.events.push('rent:'+pay+(pay<this.rent?':short':''))}if(act&&p.wife){const fc=3+2*(p.kids||0),fp=Math.min(p.money,fc);p.money-=fp;p.debt=(p.debt||0)+(fc-fp);this.events.push('family_cost:'+fp+(fp<fc?':short':''));if(p.talkDay!==this.day-1&&(p.love||0)>0){p.love--;this.events.push('love_fell:'+p.love)}if((p.kids||0)<2&&this.day-p.wedDay>=5*((p.kids||0)+1)){p.kids=(p.kids||0)+1;this.events.push('child:'+p.kids)}}if(act)for(const b of (this.bills||[])){if(this.day%b.every===0){const bp=Math.min(p.money,b.amt);p.money-=bp;p.debt=(p.debt||0)+(b.amt-bp);this.events.push('bill:'+b.name+':'+bp+(bp<b.amt?':short':''))}}}}
  isOpen(o){if(!o.hours)return true;const h=this.clock,a=o.hours[0],b=o.hours[1];return a<b?(h>=a&&h<b):(h>=a||h<b)}
  _bus(inp){const p=this.player,L=this.busStops;if(!L||!L.length||p.mode!=='drive'||p.carModel!=='van'||p.job.stage!==0)return;const veh=this.vehicles.find(v=>v.id===p.vehicle);if(!veh||veh.id!=='car')return;
    const b=p.bus=p.bus||{at:-1,on:[],earned:0,n:0,bd:-1,dw:0};if(Math.abs(veh.speed)>4)return;let k=-1;for(let i=0;i<L.length;i++)if(Math.hypot(p.x-L[i].x,p.z-L[i].z)<6){k=i;break}
    if(k<0){if(L.every(s=>Math.hypot(p.x-s.x,p.z-s.z)>12)){b.at=-1;b.bd=-1;b.dw=0}return}
    if(k!==b.at){b.at=k;const out=b.on.filter(d=>d===k).length;if(out){b.on=b.on.filter(d=>d!==k);const pay=out*4;p.money+=pay;b.earned+=pay;this.events.push('bus_alight:'+k+':'+out+':'+pay)}}
    b.dw=Math.abs(veh.speed)<.5?(b.dw||0)+(this._dtl||1/60):0;if(inp&&inp.board&&b.dw>=.5&&b.bd!==k){b.bd=k;const room=6-b.on.length,cnt=Math.min(room,1+(b.n%3));if(cnt>0){const dest=(k+1+(b.n%2))%L.length;for(let i=0;i<cnt;i++)b.on.push(dest);this.events.push('bus_board:'+k+':'+cnt+':'+dest)}b.n++}}
  _job(){const p=this.player;if(p.mode!=='drive')return;const veh=this.vehicles.find(v=>v.id===p.vehicle);if(!veh)return;
    const cart=veh.type==='donkeycart';p.water=p.water||{i:0,stage:0,done:0};const Q=cart?this.cartJobs():this.jobs;if(!Q.length)return;const S=cart?p.water:p.job;
    const j=Q[S.i%Q.length],t=S.stage===0?j.pickup:j.drop;if(Math.hypot(p.x-t.x,p.z-t.z)>=6||Math.abs(veh.speed)>(cart?2:4))return;if(!cart&&S.stage===0&&p.carModel==='van'&&p.bus&&p.bus.on.length)return;
    if(S.stage===0){S.stage=1;if(!cart&&p.carModel==='van')p.pax=1+(S.i%4);else p.pax=1;this.events.push((cart?'wpickup:':'pickup:')+S.i)}else{const pax=(!cart&&p.carModel==='van')?(p.pax||1):1;const pay=(!cart&&veh.type==='tuk')?Math.round(j.pay*.6):(!cart&&p.carModel==='van')?Math.round(j.pay*.75*pax):j.pay;p.pax=0;p.money+=pay;S.done++;S.i++;S.stage=0;this.events.push((cart?'wpaid:':'paid:')+pay)}}
  cartJobs(){const L=this.player.cartLoad||'water';return (this.waterJobs||[]).filter(j=>(j.load||'water')===L)}
  setLoad(L){const p=this.player;p.water=p.water||{i:0,stage:0,done:0};if(p.water.stage!==0||!(this.waterJobs||[]).some(j=>(j.load||'water')===L))return false;if((p.cartLoad||'water')===L)return true;p.cartLoad=L;p.water.i=0;this.events.push('cartload:'+L);return true}
  nearest(list,reach){const p=this.player;let best=null,bd=1e9;for(const o of list){const d=Math.hypot(p.x-o.x,p.z-o.z);if(d<(o.radius||reach)&&d<bd){best=o;bd=d}}return best}
  target(){const cands=[...this.doors.map(d=>({...d,_k:'door',_o:d,radius:d.radius||1.4})),...this.items.map(i=>({...i,_k:'item',_o:i,radius:i.radius||1.4})),...this.vehicles.filter(v=>!v.route&&!v.noBoard).map(v=>({...v,_k:'veh',_o:v,radius:(v.len/2)+1.2}))];const h=this.nearest(cands,1.4);return h?{k:h._k,o:h._o}:null}
  _interact(){const p=this.player;
    const hitc0=this.target();if(!hitc0)return;const hitc={_k:hitc0.k,_o:hitc0.o};const o=hitc._o;
    if(hitc._k==='door'){o.open=!o.open;this.events.push(o.open?'door_open:'+o.id:'door_close:'+o.id)}
    else if(hitc._k==='veh'&&(p.can||0)>0&&o.fuel!==undefined&&o.fuel<=50){p.can=0;o.fuel=Math.min(100,o.fuel+50);this.events.push('poured')}
    else if(hitc._k==='veh'){o.driver=true;p.mode='drive';p.vehicle=o.id;this.events.push('enter:'+o.id)}
    else if(o.type==='wife'){if(p.cool<=0&&p.zone===o.zone){p.cool=2.5;o.face=Math.atan2(p.x-o.x,p.z-o.z);const d=this.day;
      if(p.talkDay!==d){p.talkDay=d;p.love=Math.min(10,(p.love||0)+1);p.mood=Math.min(10,(p.mood||0)+1);this.events.push('talk_wife')}
      else if(p.mealDay!==d&&(p.bread||0)>0){p.mealDay=d;p.bread--;p.fed++;p.love=Math.min(10,(p.love||0)+1);p.mood=Math.min(10,(p.mood||0)+1);this.events.push('family_meal')}
      else if((p.kids||0)>0&&p.playDay!==d){p.playDay=d;p.love=Math.min(10,(p.love||0)+1);p.mood=Math.min(10,(p.mood||0)+1);this.events.push('play_kids')}
      else this.events.push('family_enough')}}
    else if(o.type==='marry'){if(p.cool<=0&&p.zone===o.zone){p.cool=2;if(p.wife)this.events.push('already_married');else if(this.day<4||(p.furn||0)<1)this.events.push('marry_not_ready');else if(p.money<150)this.events.push('marry_nomoney');else{p.money-=150;p.wife=1;p.wedDay=this.day;p.kids=0;p.love=3;this._ensureWife();this.events.push('married')}}}
    else if(o.type==='weapon'){if(p.cool<=0){p.cool=1.2;if(!p.gun){if(p.money<o.price)this.events.push('nomoney');else{p.money-=o.price;p.gun=1;p.ammo=12;this.events.push('gun_bought:'+o.price)}}else if((p.ammo||0)>=12)this.events.push('gun_full');else if(p.money<10)this.events.push('nomoney');else{p.money-=10;p.ammo=12;this.events.push('ammo_bought:10')}}}
    else if(o.type==='crewboss'){if(p.cool<=0){p.cool=1.5;if(p.crewJoined)this.events.push('crew_have');else if(p.crewJoinedEver)this.events.push('crew_closed');else{p.crewJoined=1;p.crewJoinedEver=1;p.money+=60;this._rep(-2);this.events.push('crew_joined:60')}}}
    else if(o.type==='villa'){if(p.cool<=0){p.cool=1.5;if(p.villa)this.events.push('villa_have');else if(p.money<o.price)this.events.push('nomoney');else{p.money-=o.price;p.villa=1;this.applyVilla();this.events.push('villa_bought:'+o.price)}}}
    else if(o.type==='extend'){if(p.cool<=0&&p.zone===o.zone){p.cool=1.5;const lv=o.lvl||1;if((p.ext||0)>=lv)this.events.push('ext_have');else if((p.ext||0)<lv-1)this.events.push('ext_need');else if(p.money<o.price)this.events.push('nomoney');else{p.money-=o.price;p.ext=lv;this.applyExt();this.events.push('ext_bought:'+o.price)}}}
    else if(o.type==='tv'){if(p.zone===o.zone){o.state.on=!o.state.on;this.events.push('tv_'+(o.state.on?'on':'off'))}}
    else if(o.type==='taxi'){if(p.cool<=0&&p.mode==='walk'&&!p.ride){p.cool=1.5;const d=this.items.find(i=>i.id===o.dest);if(d){if(p.money<o.fare)this.events.push('nomoney');else{p.money-=o.fare;const rz=o.rz===undefined?-9.5:o.rz;p.ride={from:o.id,to:d.id,tx:d.x,rz:rz,ez:d.z};p.x=o.x;p.z=rz;this.events.push('taxi_start:'+o.fare)}}}}
    else if(o.type==='cook'){if(p.cool<=0&&p.zone===o.zone&&p.villa){p.cool=2;if((p.cookDay||0)===this.day)this.events.push('cook_done');else{p.cookDay=this.day;p.mood=Math.min(10,(p.mood||0)+1);p.fed++;this.events.push('cook_ok')}}}
    else if(o.type==='majlis'){if(p.cool<=0&&p.zone===o.zone&&p.villa){p.cool=2;if((p.majDay||0)===this.day)this.events.push('majlis_done');else{p.majDay=this.day;p.mood=Math.min(10,(p.mood||0)+1);this.events.push('majlis_ok')}}}
    else if(o.type==='wardrobe'){if(p.cool<=0&&p.zone===o.zone&&p.villa){p.cool=2;if((p.wardDay||0)===this.day)this.events.push('ward_done');else{p.wardDay=this.day;p.mood=Math.min(10,(p.mood||0)+1);this.events.push('ward_ok')}}}
    else if(o.type==='shower'){if(p.cool<=0&&p.zone===o.zone){p.cool=2;if((p.washDay||0)===this.day)this.events.push('already_clean');else{p.washDay=this.day;p.mood=Math.min(10,(p.mood||0)+1);this._clock(this.hourSec*.25);this.events.push('washed')}}}
    else if(o.type==='fridge'){if(p.cool<=0&&p.zone===o.zone){p.cool=2;if((p.bread||0)>0){p.bread--;p.fed++;this.events.push('ate_home')}else this.events.push('fridge_empty')}}
    else if(o.type==='bed'){if(p.cool<=0&&p.zone===o.zone){p.cool=1;if(this.clock>=5&&this.clock<20)this.events.push('not_tired');else if(o.id==='bed2'&&(p.ext||0)<2)p.cool=0;else if((o.id==='bed3'||o.id==='bed4')&&!p.villa)p.cool=0;else{p.sleptFlag=1;p.bedAt=o.id;const h=(7-this.clock+24)%24;this._clock(h*this.hourSec);p.fed=0;p.health=Math.min(10,(p.health===undefined?10:p.health)+(this.player.health<10?1:0));this.events.push('slept:'+this.day)}}}
    else if(o.type==='domino'){if(p.cool<=0){p.cool=1;if(!this.isOpen(o))this.events.push('closed:'+o.id);else if(this.dm)this.events.push('domino_open');else if((p.tea||0)<=0)this.events.push('ahwa_need_tea');else{p.tea--;this.dominoStart();this.events.push('domino_start')}}}
    else if(o.type==='tawla'){if(p.cool<=0){p.cool=1;if(!this.isOpen(o))this.events.push('closed:'+o.id);else if(this.tw)this.events.push('tawla_open');else if((p.tea||0)<=0)this.events.push('ahwa_need_tea');else{p.tea--;this.tawlaStart();this.events.push('tawla_start')}}}
    else if(o.type==='ahwa'){if(p.cool<=0){p.cool=1;if(!this.isOpen(o))this.events.push('closed:'+o.id);else if(!p.game){if((p.tea||0)<=0)this.events.push('ahwa_need_tea');else{p.tea--;p.game={r:0,y:0,o:0,at:o.id};this._clock(this.hourSec*.25);this.events.push('game_start')}}else{const d=()=>1+Math.floor(this.rng()*6);const a=d()+d(),b=d()+d();p.game.r++;p.game.y+=a>b?1:0;p.game.o+=b>a?1:0;this.events.push('dice:'+a+':'+b);if(p.game.r>=3){const res=p.game.y>p.game.o?'win':p.game.y<p.game.o?'lose':'draw';p.mood=Math.min(10,(p.mood||0)+(res==='win'?2:1));this._clock(this.hourSec*.5);this.events.push('ahwa:'+res+':'+p.game.y+':'+p.game.o);p.game=null}}}}
    else if(o.type==='stranded'){if(p.cool<=0){p.cool=1;if(o.state.day===this.day)this.events.push('str_done');else if(!(p.helpT>0)){p.helpT=3.9;p.helpId=o.id;this.events.push('help_start:'+o.id)}}}
    else if(o.type==='trough'){if(p.cool<=0){p.cool=1;const dk=this.vehicles.find(v=>v.id==='donkey');if(!dk||p.mode!=='walk'||Math.abs(dk.speed)>.6||Math.hypot(dk.x+Math.sin(dk.heading)*4.14-o.x,dk.z+Math.cos(dk.heading)*4.14-o.z)>1.6)this.events.push('trough_nodonkey');else if(o.state.day===this.day)this.events.push('trough_done');else if(!(p.helpT>0)){p.helpT=2.8;p.helpId=o.id;this.events.push('water_donkey:'+o.id)}}}
    else if(o.type==='lionpen'){if(p.cool<=0){p.cool=1.5;this._clock(this.hourSec*.1);if(o.state.day!==this.day){o.state.day=this.day;p.mood=Math.min(10,(p.mood||0)+1);this.events.push('lion_watch:1')}else this.events.push('lion_watch:0')}}
    else if(o.type==='neighbour'){if(p.cool<=0){p.cool=1.2;const s=o.state;if(s.done===this.day)this.events.push('neigh_done:'+o.id);else if(!s.ask){s.ask=1;this.events.push('neigh_ask:'+o.id)}else if((p[o.need||'bread']||0)>=(o.n||2)){p[o.need||'bread']-=(o.n||2);p.money+=(o.pay||14);p.mood=Math.min(10,(p.mood||0)+1);s.ask=0;s.done=this.day;this.events.push('neigh_thanks:'+o.id)}else this.events.push('neigh_need:'+o.id)}}
    else if(o.type==='bumper'){if(p.cool<=0){p.cool=1.5;if(p.money<o.price)this.events.push('nomoney');else{p.money-=o.price;this._clock(this.hourSec*.2);if(o.state.day!==this.day){o.state.day=this.day;p.mood=Math.min(10,(p.mood||0)+1)}p.helpT=10;p.helpId=null;this.events.push('bumper:'+o.price)}}}
    else if(o.type==='ferris'){if(p.cool<=0){p.cool=1.5;if(p.money<o.price)this.events.push('nomoney');else{p.money-=o.price;this._clock(this.hourSec*.2);if(o.state.day!==this.day){o.state.day=this.day;p.mood=Math.min(10,(p.mood||0)+1)}p.helpT=9;p.helpId=null;this.events.push('ferris:'+o.price)}}}
    else if(o.type==='football'){if(p.cool<=0){p.cool=1;this._clock(this.hourSec*.15);if(o.state.day===this.day){this.events.push('kick:0')}else{o.state.day=this.day;p.mood=Math.min(10,(p.mood||0)+1);this.events.push('kick:1');this.events.push(mulberry32((this.seed^0x9e37)+this.day*97)()<.6?'goal':'save')}p.helpT=1.9;p.helpId=null}}
    else if(o.type==='dog'){if(p.cool<=0){p.cool=1.5;o.state.mode='pet';o.state.wait=3;o.state.pets=(o.state.pets||0)+1;this.events.push('dog_pet')}}
    else if(o.type==='station'){if(p.cool<=0){p.cool=1.5;const bad=(p.rep||0)<0,armed=!!p.gun;if(!bad&&!armed&&!p.crewJoined)this.events.push('station_ok');else{if(bad)p.rep=0;if(armed){p.gun=0;p.ammo=0}p.crewJoined=0;this.events.push('station_surrender')}}}
    else if(o.type==='hospital'){if(p.cool<=0&&p.zone===o.zone){p.cool=1;const h=p.health===undefined?10:p.health;if(h>=10)this.events.push('hosp_healthy');else if(p.money<o.price)this.events.push('nomoney');else{p.money-=o.price;p.health=10;this._clock(this.hourSec*2);this.events.push('treated:'+o.price)}}}
    else if(o.type==='kiosk'){if(p.cool<=0){p.cool=1;const k=p.k||(p.k={own:0,stock:0,cash:0,sold:0});
      if(!k.own){if(p.money<o.price)this.events.push('nomoney');else{p.money-=o.price;k.own=1;this.events.push('kiosk_bought:'+o.price)}}
      else if(k.cash>0){const c=k.cash;p.money+=c;k.cash=0;this.events.push('kiosk_collect:'+c)}
      else if(k.stock>=o.cap)this.events.push('kiosk_full');
      else{const n=Math.min(o.cap-k.stock,Math.floor(p.money/o.cost));if(n<=0)this.events.push('nomoney');else{p.money-=n*o.cost;k.stock+=n;this.events.push('kiosk_stock:'+n+':'+n*o.cost)}}}}
    else if(o.type==='dealer'){if(p.cool<=0){p.cool=1.5;const c=this.vehicles.find(v=>v.id==='car');if(p.carModel==='van')this.events.push('dealer_have');else if(!c||Math.hypot(c.x-o.x,c.z-o.z)>12)this.events.push('dealer_far');else if(p.money<o.price)this.events.push('nomoney');else{p.money-=o.price;p.carModel='van';this._applyCar();this.events.push('bought_van:'+o.price)}}}
    else if(o.type==='workshop'){const c=['car','tuk'].map(i=>this.vehicles.find(v=>v.id===i)).filter(Boolean).sort((a,b)=>Math.hypot(a.x-o.x,a.z-o.z)-Math.hypot(b.x-o.x,b.z-o.z))[0];if(p.cool<=0){p.cool=1;if(!c||c.hp===undefined||Math.hypot(c.x-o.x,c.z-o.z)>9)this.events.push('ws_nocar');else if(c.hp>=90)this.events.push('car_fine');else if(p.money<o.price)this.events.push('nomoney');else{p.money-=o.price;c.hp=100;c.hurt=0;this.events.push('repaired:'+o.price)}}}
    else if(o.type==='pump'){const c=['car','tuk'].map(i=>this.vehicles.find(v=>v.id===i)).filter(Boolean).sort((a,b)=>Math.hypot(a.x-o.x,a.z-o.z)-Math.hypot(b.x-o.x,b.z-o.z))[0];if(p.cool<=0){p.cool=1;if(!c||c.fuel===undefined||Math.hypot(c.x-o.x,c.z-o.z)>9){if((p.can||0)>0)this.events.push('has_can');else if(p.money<o.price)this.events.push('nomoney');else{p.money-=o.price;p.can=1;this.events.push('can_bought:'+o.price)}}else if(c.fuel>=90)this.events.push('tank_full');else if(p.money<o.price)this.events.push('nomoney');else{p.money-=o.price;c.fuel=Math.min(100,c.fuel+o.amount);this.events.push('fuel:'+o.price)}}}
    else if((o.type==='shop'||o.type==='foodcart')&&!this.isOpen(o)){if(p.cool<=0){p.cool=1;this.events.push('closed:'+o.id)}}
    else if(o.type==='shop'&&o.haggle&&!(p.deal&&p.deal.id===o.id&&this.t<p.deal.until)){if(p.cool<=0){const ok=this.rng()<.5;p.deal={id:o.id,price:ok?Math.max(1,(o.price||0)-1):(o.price||0),until:this.t+20};p.cool=1;this.events.push(ok?'haggle_ok:'+p.deal.price:'haggle_fail:'+p.deal.price)}}
    else if(o.type==='shop'&&o.stock!==undefined&&o.stock<=0){if(p.cool<=0){p.cool=1;this.events.push('sold_out:'+o.goods)}}
    else if(o.type==='shop'){if(p.cool<=0){const pr=Math.max(1,Math.round(((p.deal&&p.deal.id===o.id&&this.t<p.deal.until)?p.deal.price:(o.price||0))*this._priceMult()));if(o.goods==='furn'&&(p.furn||0)>=3){p.cool=1;this.events.push('full:furn')}else if(p.money<pr){p.cool=1;this.events.push('nomoney')}else{p.money-=pr;p.deal=null;p[o.goods]=(p[o.goods]||0)+1;if(o.stock!==undefined)o.stock--;p.cool=1;this.events.push('buy:'+o.goods)}}}
    else if(o.type==='fstall'){if(p.cool<=0){p.cool=1.2;if(p.money<o.price)this.events.push('nomoney');else{p.money-=o.price;if(o.goods==='ring'){if(this.rng()<.35){p.toys=(p.toys||0)+1;this.events.push('ring_win')}else this.events.push('ring_miss')}else if(o.goods==='can'){if(this.rng()<.3){p.toys=(p.toys||0)+1;this.events.push('can_win')}else this.events.push('can_miss')}else if(o.goods==='candy'){p.fed++;p.eaten.push('candy');if(o.state.day!==this.day){o.state.day=this.day;p.mood=Math.min(10,(p.mood||0)+1)}this.events.push('eat:candy')}else{p.toys=(p.toys||0)+1;if(p.wife&&(p.kids||0)>0&&o.state.day!==this.day){o.state.day=this.day;p.love=Math.min(10,(p.love||0)+1);this.events.push('toy_kids')}else this.events.push('buy:toy')}}}}
    else if(o.type==='foodcart'){const bp=(p.bread||0)>0,pr=Math.max(1,(o.price||0)-(bp?3:0));if(p.cool<=0&&p.money<pr){p.cool=1;this.events.push('nomoney')}else if(p.cool<=0){p.money-=pr;if(bp){p.bread--;this.events.push('bread_used:'+pr)}p.fed++;p.eaten.push(o.food||'ful');p.cool=2;this.events.push('eat:'+(o.food||'ful'))}}}
  _ai(v,dt){if(v.chase)return this._chase(v,dt);if(v.parked){if(v.hx===undefined){v.hx=v.x;v.hz=v.z;v.hh=v.heading}const dx=v.hx-v.x,dz=v.hz-v.z,d=Math.hypot(dx,dz);if(d>.3){v.heading=Math.atan2(dx,dz);v.speed=Math.min(5,d*2+.5);v.x+=Math.sin(v.heading)*v.speed*dt;v.z+=Math.cos(v.heading)*v.speed*dt}else{v.x=v.hx;v.z=v.hz;v.heading=v.hh;v.speed=0}return}const w0=v.route[v.wp],hx=Math.sin(v.heading),hz=Math.cos(v.heading);v.off=v.off||0;const w={x:w0.x+hz*v.off,z:w0.z-hx*v.off},dx=w.x-v.x,dz=w.z-v.z,d=Math.hypot(dx,dz);if(d<3+Math.abs(v.off)){v.wp=(v.wp+1)%v.route.length}
    let want=Math.atan2(dx,dz),diff=want-v.heading;while(diff>Math.PI)diff-=2*Math.PI;while(diff<-Math.PI)diff+=2*Math.PI;
    v.heading+=Math.max(-v.turn*dt,Math.min(v.turn*dt,diff));
    // brake for the player (on foot or in a vehicle) and other vehicles ahead
    let clear=true;const fx=Math.sin(v.heading),fz=Math.cos(v.heading);
    const chk=(x,z)=>{const rx=x-v.x,rz=z-v.z,f=rx*fx+rz*fz,l=Math.abs(rx*fz-rz*fx);if(f>0&&f<7&&l<2.2)clear=false};
    const p=this.player;if(!(p.mode==='drive'&&p.vehicle===v.id))chk(p.x,p.z);
    for(const o of this.vehicles)if(o!==v)chk(o.x,o.z);
    if(clear){v.blk=0;v.off=Math.max(0,v.off-1.5*dt)}else{v.blk=(v.blk||0)+dt;if(v.blk>2.5)v.off=Math.min(5,v.off+1.5*dt)}// stuck behind a vehicle: swing around it
    const tgt=(clear||v.off>1)?v.cruise*(clear?1:.5):0;v.speed+=Math.max(-6*dt,Math.min(3*dt,tgt-v.speed));if(v.speed<0)v.speed=0;
    v.x+=Math.sin(v.heading)*v.speed*dt;v.z+=Math.cos(v.heading)*v.speed*dt}
  // villa car autopilot: A* on the car-collision grid, pure pursuit, speed cap below the patrol limit (10.5 m/s)
  autoGo(tx,tz){const p=this.player,v=this.vehicles.find(x=>x.id==='vcar');if(!v||!p.villa||p.mode!=='drive'||p.vehicle!=='vcar')return false;
    const res=1,r=1.3,b=this.bounds,nx=Math.ceil((b.maxX-b.minX)/res),nz=Math.ceil((b.maxZ-b.minZ)/res),id=(i,j)=>j*nx+i,cx=(i)=>b.minX+(i+.5)*res,cz=(j)=>b.minZ+(j+.5)*res;
    const ci=x=>Math.max(0,Math.min(nx-1,Math.floor((x-b.minX)/res))),cj=z=>Math.max(0,Math.min(nz-1,Math.floor((z-b.minZ)/res)));
    const fr=new Map(),free=(i,j)=>{const k=id(i,j);let f=fr.get(k);if(f===undefined){{const X=cx(i),Z=cz(j);f=(this._free(X,Z,r)&&this._free(X+.6,Z,r)&&this._free(X-.6,Z,r)&&this._free(X,Z+.6,r)&&this._free(X,Z-.6,r))?1:0}fr.set(k,f)}return f};
    const tc=new Map(),tight=(i,j)=>{const k=id(i,j);let t=tc.get(k);if(t===undefined){const X=cx(i),Z=cz(j);t=(this._free(X+2.4,Z,.5)&&this._free(X-2.4,Z,.5)&&this._free(X,Z+2.4,.5)&&this._free(X,Z-2.4,.5))?0:1;tc.set(k,t)}return t};
    const si=ci(v.x),sj=cj(v.z);let gi=ci(tx),gj=cj(tz);
    if(!free(gi,gj)){let bd=1e9,bi=-1,bj=-1;for(let d=1;d<=40&&bi<0;d++)for(let di=-d;di<=d;di++)for(let dj=-d;dj<=d;dj++){if(Math.max(Math.abs(di),Math.abs(dj))!==d)continue;const i=gi+di,j=gj+dj;if(i<0||j<0||i>=nx||j>=nz||!free(i,j))continue;const dd=di*di+dj*dj;if(dd<bd){bd=dd;bi=i;bj=j}}if(bi<0)return false;gi=bi;gj=bj}
    const g=new Map(),from=new Map(),open=[[0,si,sj]];g.set(id(si,sj),0);let found=false,it=0;
    const hh=(i,j)=>Math.hypot(i-gi,j-gj);
    while(open.length&&it++<120000){let bi=0;for(let k=1;k<open.length;k++)if(open[k][0]<open[bi][0])bi=k;const [,i,j]=open.splice(bi,1)[0];if(i===gi&&j===gj){found=true;break}const gc=g.get(id(i,j));
      for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){const a=i+di,c=j+dj;if(a<0||c<0||a>=nx||c>=nz)continue;if(!free(a,c))continue;if(di&&dj&&(!free(i+di,j)||!free(i,j+dj)))continue;const ng=gc+(di&&dj?1.414:1)+(tight(a,c)?1.2:0),k=id(a,c);if(g.get(k)===undefined||ng<g.get(k)){g.set(k,ng);from.set(k,id(i,j));open.push([ng+hh(a,c),a,c])}}}
    if(!found)return false;const pts=[];let k=id(gi,gj);while(k!==id(si,sj)){pts.push({x:cx(k%nx),z:cz(Math.floor(k/nx))});k=from.get(k)}pts.reverse();
    const los=(A,B)=>{const d=Math.hypot(B.x-A.x,B.z-A.z),n=Math.ceil(d/.5);for(let s=1;s<n;s++){const X=A.x+(B.x-A.x)*s/n,Z=A.z+(B.z-A.z)*s/n;if(!this._free(X,Z,1.35)||!this._free(X+.6,Z,1.35)||!this._free(X-.6,Z,1.35)||!this._free(X,Z+.6,1.35)||!this._free(X,Z-.6,1.35))return false}return true};
    const out=[];{let a=0;const full=[{x:v.x,z:v.z},...pts];while(a<full.length-1){let b=Math.min(full.length-1,a+8);while(b>a+1&&!los(full[a],full[b]))b--;out.push(full[b]);a=b}}
    v.ap={path:out,i:0,stuck:0,gx:cx(gi),gz:cz(gj)};this.events.push('ap_start');return true}
  apStop(){const v=this.vehicles.find(x=>x.id==='vcar');if(v)v.ap=null}
  _apInp(v,inp,dt){const ap=v.ap;if(Math.abs(inp.x||0)>.5||(inp.z||0)<-.5){v.ap=null;this.events.push('ap_off');return inp}
    while(ap.i<ap.path.length-1&&Math.hypot(ap.path[ap.i].x-v.x,ap.path[ap.i].z-v.z)<2.6)ap.i++;
    const dEnd=Math.hypot(ap.gx-v.x,ap.gz-v.z);if(ap.blk>12){v.ap=null;this.events.push('ap_stuck');return inp}if(dEnd<4&&ap.i>=ap.path.length-1){v.ap=null;this.events.push('ap_arrive');return {x:0,z:-1,boost:1}}
    const t=ap.path[ap.i],dx=t.x-v.x,dz=t.z-v.z;let e=Math.atan2(dx,dz)-v.heading;e=Math.atan2(Math.sin(e),Math.cos(e));
    const cap=Math.min(this.apCap||6.5,10);let blk=false;for(const L of[3.5,7,11]){if(L>3.5&&v.speed<3.5)break;if(!this._vfree(v,v.x+Math.sin(v.heading)*L,v.z+Math.cos(v.heading)*L,v.heading)){blk=true;break}}let pslow=99;{const hx=Math.sin(v.heading),hz=Math.cos(v.heading);for(const n of this.npcs){const rx=n.x-v.x,rz=n.z-v.z;if(rx>12||rx<-12||rz>12||rz<-12)continue;const f=rx*hx+rz*hz,l=Math.abs(rx*hz-rz*hx);if(f>-1&&f<9&&l<2.3){if(f<4.2){blk=true;break}pslow=Math.min(pslow,1.4)}}for(const o of this.vehicles){if(o===v||o.parked)continue;const rx=o.x-v.x,rz=o.z-v.z;if(rx>14||rx<-14||rz>14||rz<-14)continue;if(rx*rx+rz*rz<64&&Math.abs(o.speed)>1)pslow=Math.min(pslow,1.8);const f=rx*hx+rz*hz,l=Math.abs(rx*hz-rz*hx);if(f>0&&f<11&&l<3.4){if(f<6.5){blk=true;break}pslow=Math.min(pslow,2)}}}
    ap.blk=blk?(ap.blk||0)+dt:0;let near=false;for(const o of this.vehicles)if(o!==v&&!o.parked&&Math.hypot(o.x-v.x,o.z-v.z)<26){near=true;break}if(near)ap.near=1;const want=blk?0:Math.min(pslow,near?3.5:99,cap,Math.abs(e)>.25?3.5:cap,Math.max(2,dEnd*.5)),thr=v.speed<want?1:(v.speed>want+.6?-1:0);
    ap.pt=(ap.pt||0)+dt;if(ap.pt>25){if(ap.bd===undefined||dEnd<ap.bd-5){ap.bd=dEnd;ap.pt=0}else{v.ap=null;this.events.push('ap_stuck');return inp}}
    if(Math.abs(v.speed)<.3&&!blk){ap.stuck+=dt;if(ap.stuck>4){v.ap=null;this.events.push('ap_stuck')}}else ap.stuck=0;
    if(blk&&v.speed<2){for(const sg of[e>=0?1:-1,e>=0?-1:1]){const hd=v.heading+sg*.7;if(this._vfree(v,v.x+Math.sin(hd)*2.5,v.z+Math.cos(hd)*2.5,hd)&&this._vfree(v,v.x+Math.sin(hd)*5,v.z+Math.cos(hd)*5,hd))return{x:sg,z:v.speed<.8?.35:-.5,boost:1}}return{x:0,z:0,boost:1}}
    return {x:Math.max(-1,Math.min(1,e*2)),z:thr,boost:1}}
  _drive(inp,dt,act){const p=this.player;const v=this.vehicles.find(x=>x.id===p.vehicle);const steer=clamp(inp.x||0,-1,1);let thr=clamp(inp.z||0,-1,1);
    if(v.fuel!==undefined){if(v.fuel<=0){if(thr>0){thr=0;if(!v.emptyWarn||this.t-v.emptyWarn>5){v.emptyWarn=this.t;this.events.push('out_of_fuel')}}}else v.fuel=Math.max(0,v.fuel-Math.abs(v.speed)*dt*(v.burn||0))}
    const boost=Math.max(.25,Math.min(4,inp.boost||1));const acc=v.accel*thr*boost;if(thr!==0)v.speed+=acc*dt;else v.speed-=Math.sign(v.speed)*Math.min(Math.abs(v.speed),v.drag*dt);
    v.speed=clamp(v.speed,-v.maxRev,v.maxSpeed*boost*(v.hp!==undefined&&v.hp<=40?.6:1));v.heading+=steer*v.turn*Math.min(1,Math.abs(v.speed)/2)*Math.sign(v.speed||1)*dt;
    const nx=v.x+Math.sin(v.heading)*v.speed*dt,nz=v.z+Math.cos(v.heading)*v.speed*dt;
    if(this._vfree(v,nx,nz,v.heading)){v.x=nx;v.z=nz}else{if(Math.abs(v.speed)>1.0){this.events.push('crash:'+v.id);if(v.id===this.player.vehicle&&Math.abs(v.speed)>5)this._reckless=this.t;if(v.hp!==undefined){v.hp=Math.max(0,v.hp-Math.min(30,Math.abs(v.speed)*3));if(v.hp<=40&&!v.hurt){v.hurt=1;this.events.push('car_damaged')}}}v.speed=0}
    p.x=v.x;p.z=v.z;p.dir=1;
    if(act&&Math.abs(v.speed)<0.6){for(const a of [Math.PI/2,-Math.PI/2,Math.PI,0]){const ex=v.x+Math.sin(v.heading+a)*(v.width/2+0.8),ez=v.z+Math.cos(v.heading+a)*(v.width/2+0.8);if(this._free(ex,ez,p.r)){p.x=ex;p.z=ez;p.mode='walk';p.vehicle=null;v.driver=false;v.speed=0;this.events.push('exit:'+v.id);return}}}}
  _npc(n,dt){if(n.wait>0){n.wait-=dt;n.state='wait';return}const w=n.path[n.wp];const dx=w.x-n.x,dz=w.z-n.z,d=Math.hypot(dx,dz);if(d<0.1){n.wp=(n.wp+1)%n.path.length;n.wait=0.5+this.rng()*2;return}
    const sx=dx/d*n.speed*dt,sz=dz/d*n.speed*dt;const p=this.player;if(Math.hypot(n.x+sx-p.x,n.z+sz-p.z)<n.r+p.r+0.05){n.state='yield';return}
    for(const v of this.vehicles){if(v.driver||Math.abs(v.speed)>0.1)for(const [bx,bz] of this._vbody(v,v.x,v.z,v.heading)){if(Math.hypot(n.x+sx-bx,n.z+sz-bz)<n.r+v.width/2+0.6){n.state='yield';return}}}
    const ox=n.x,oz=n.z;this._walk(n,sx,sz);n.state='walk';if(Math.hypot(n.x-ox,n.z-oz)<1e-6){n.stuck=(n.stuck||0)+dt;if(n.stuck>1.5){n.wp=(n.wp+1)%n.path.length;n.stuck=0}}else n.stuck=0;if(dx)n.dir=dx>0?1:-1}
}
module.exports={World};World.disableMissions=()=>{MSN_ON=false};World.enableMissions=()=>{MSN_ON=true};;
},
'./scenario.js':function(module,exports,require){
'use strict';
// Shared by node (headless sim check) and the browser bundle. World layout in meters.
const CONFIG0=()=>({seed:7,bounds:{minX:0,maxX:120,minZ:-14,maxZ:12},spawn:{x:25,z:-8},
 walls:[{x:115.6,z:0.4,hw:1.5,hd:.15},{x:120.4,z:0.4,hw:1.5,hd:.15},{x:114.1,z:2.5,hw:.15,hd:2.25},{x:121.9,z:2.5,hw:.15,hd:2.25},{x:118,z:4.6,hw:3.95,hd:.15},{x:116.3,z:3.9,hw:.8,hd:.35},{x:120.2,z:3.7,hw:.95,hd:.5},{x:56,z:-4.5,hw:1.2,hd:.7},{x:22.2,z:-4,hw:2.2,hd:.15},{x:27.8,z:-4,hw:2.2,hd:.15},{x:20,z:0,hw:.15,hd:4},{x:30,z:0,hw:.15,hd:4},{x:25,z:4,hw:5,hd:.15},{x:70,z:-5,hw:2,hd:1},{x:23.2,z:2.6,hw:1.3,hd:.5},{x:26.4,z:-.4,hw:.5,hd:1.3},{x:25,z:-.3,hw:.7,hd:.4},{x:22.57,z:-1.84,hw:.7,hd:.7},{x:26.2,z:-2.6,hw:.5,hd:.35},{x:25,z:3.45,hw:.8,hd:.3},{x:28.9,z:-2.8,hw:.9,hd:.6},{x:20.9,z:3.4,hw:.4,hd:.4},{x:20.9,z:2.5,hw:.4,hd:.4},{x:28.2,z:2.5,hw:.1,hd:1.5},{x:28.6,z:1.0,hw:.4,hd:.1},{x:29.5,z:3.6,hw:.35,hd:.35}],
 crew:[{x:105.5,z:2.6,boss:1},{x:107.5,z:4.2},{x:103.2,z:4.4}],
 doors:[{id:'front',x:25,z:-4,hw:.6,hd:.15}],zones:[{id:'house',x:25,z:0,hw:5,hd:4},{id:'hosp',x:118,z:2.2,hw:3.85,hd:2.4},{id:'villa',x:240,z:109,hw:23.2,hd:5.7},{id:'kitchen',x:232.5,z:98,hw:5.5,hd:5}],
 items:[{id:'kiosk1',type:'kiosk',x:134,z:3,radius:1.9,price:300,cost:3,sell:5,cap:20},{id:'dealer1',type:'dealer',x:110,z:-5.8,radius:2,price:900},{id:'domino1',type:'domino',x:99,z:-5.8,radius:1.6,hours:[12,24]},{id:'tawla1',type:'tawla',x:95,z:-5.8,radius:1.6,hours:[12,24]},{id:'station1',type:'station',x:126,z:4,radius:1.6},{id:'gun1',type:'weapon',x:98,z:2.2,radius:1.4,price:80},{id:'boss1',type:'crewboss',x:104.6,z:3.6,radius:1.4},{id:'ext1',type:'extend',x:29.3,z:0,zone:'house',radius:1.3,price:250,lvl:1},{id:'bed2',type:'bed',x:43.3,z:-1.6,zone:'house',radius:1.6},{id:'ext3',type:'extend',x:44.8,z:0,zone:'house',radius:1.3,price:1000,lvl:3},{id:'ext2',type:'extend',x:36,z:-2.3,zone:'house',radius:1.3,price:500,lvl:2},{id:'cert1',type:'marry',x:22.6,z:-1.0,zone:'house',radius:1.5},{id:'bed3',type:'bed',x:246.6,z:111.5,zone:'villa',radius:1.5},{id:'bed4',type:'bed',x:257.4,z:113.2,zone:'villa',radius:1.4},{id:'fridge2',type:'fridge',x:235.6,z:97.2,zone:'kitchen',radius:1.5},{id:'cook1',type:'cook',x:234.6,z:100.3,zone:'kitchen',radius:1.5},{id:'majlis1',type:'majlis',x:225.2,z:109,zone:'villa',radius:1.5},{id:'wardrobe1',type:'wardrobe',x:260,z:106,zone:'villa',radius:1.4},{id:'taxi1',type:'taxi',x:185,z:-5.5,rz:-9.5,radius:1.6,dest:'taxi2',fare:4},{id:'taxi2',type:'taxi',x:320,z:-5.5,rz:-9.5,radius:1.6,dest:'taxi1',fare:4},{id:'taxi3',type:'taxi',x:215,z:65.5,rz:62,radius:1.6,dest:'taxi4',fare:4},{id:'taxi4',type:'taxi',x:335,z:65.5,rz:62,radius:1.6,dest:'taxi3',fare:4},{id:'tv1',type:'tv',x:25,z:3.2,zone:'house',radius:2},{id:'bed1',type:'bed',x:28.9,z:-2.8,zone:'house',radius:1.9},{id:'fridge1',type:'fridge',x:20.9,z:3.4,zone:'house',radius:1.4},{id:'shower1',type:'shower',x:29.5,z:2.0,zone:'house',radius:1.2},{id:'cart',type:'foodcart',x:40,z:-8,radius:1.6,food:'ful',price:5,hours:[6,16]},{id:'cart2',type:'foodcart',x:44.5,z:-8,radius:1.6,food:'taameya',price:4,hours:[10,22]},{id:'cart3',type:'foodcart',x:34.5,z:-8,radius:1.6,food:'koshari',price:8,hours:[12,24]},{id:'shop1',type:'shop',x:56,z:-5.8,radius:1.8,price:3,goods:'tea',hours:[8,23],haggle:true,stock:6,stockMax:6},{id:'shop2',type:'shop',x:62,z:-5.8,radius:1.8,price:40,goods:'clothes',hours:[10,22]},{id:'shop3',type:'shop',x:68,z:-5.8,radius:1.8,price:60,goods:'furn',hours:[10,22]},{id:'shop4',type:'shop',x:74,z:-5.8,radius:1.8,price:4,goods:'bread',hours:[5,14],stock:6,stockMax:6},{id:'pump1',type:'pump',x:80,z:-5.8,radius:1.8,price:8,amount:50},{id:'ws1',type:'workshop',x:86,z:-5.8,radius:1.8,price:15},{id:'ahwa1',type:'ahwa',x:92,z:-5.8,radius:2,hours:[12,24]},{id:'trough1',type:'trough',x:67.5,z:-11.0,radius:2.2},{id:'dog1',type:'dog',x:50,z:-5.4,radius:1.6},{id:'hosp1',type:'hospital',x:118.7,z:2.5,zone:'hosp',radius:1.5,price:30},{id:'str1',type:'stranded',x:160,z:-6.4,radius:3,tip:8},{id:'str2',type:'stranded',x:262,z:-6.4,radius:3,tip:8},{id:'ball1',type:'football',x:215,z:-6.4,radius:3}],
 vehicles:[{id:'car',type:'car',fuel:100,burn:.02,hp:100,x:50,z:-8,heading:Math.PI/2,len:4,width:1.8,accel:6,maxSpeed:12,maxRev:3,turn:1.6,drag:3},{id:'donkey',type:'donkeycart',x:60,z:-12,heading:Math.PI/2,len:3.2,width:1.4,accel:1.2,maxSpeed:2.8,maxRev:0.5,turn:1.0,drag:1.5}],
 npcs:[{speed:1,path:[{x:10,z:-10},{x:35,z:-10}]},{speed:.8,path:[{x:45,z:-12},{x:15,z:-12}]},{speed:1.1,path:[{x:36,z:-6},{x:58,z:-6}]}]});
// Scripted player: steps through targets with the same input the keyboard gives (x,z in -1..1, act edge).

// ---- city (sim coords: x, z; renderer shows scene z = -sim z). Deterministic from seed.
const CITY_P={x0:135,z0:-8,pitch:70,road:14,nx:8,jmin:-4,jmax:3};
function makeCity(seed){
 let a=seed|0;const rnd=()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
 const P=CITY_P,blocks=[],walls=[],npcs=[],police=[];
 const half=(P.pitch-P.road)/2; // 28
 for(let i=0;i<P.nx;i++)for(let j=P.jmin;j<=P.jmax;j++){
  const cx=P.x0+P.pitch*i+P.pitch/2,cz=P.z0+P.pitch*j+P.pitch/2,id=i+'_'+j;
  const inset=4,hh=half-inset; // buildable half-size 24
  // split the 48x48 lot into 2x2 or 3x2 lots with random sizes
  const cols=rnd()<.5?2:3,rows=2,bl=[];
  const xs=[-hh],zs=[-hh];for(let c=1;c<cols;c++)xs.push(-hh+(2*hh)*c/cols+(rnd()-.5)*4);xs.push(hh);zs.push(-hh+(2*hh)*(.4+rnd()*.2));zs.push(hh);
  for(let c=0;c<cols;c++)for(let r=0;r<rows;r++){
   const x1=xs[c]+(c?.6:0),x2=xs[c+1]-(c<cols-1?.6:0),z1=zs[r]+(r?.6:0),z2=zs[r+1]-(r<rows-1?.6:0);
   const w=x2-x1,d=z2-z1,x=cx+(x1+x2)/2,z=cz+(z1+z2)/2,h=6+Math.floor(rnd()*7)*1.6+((i+j)%3===0?6:0);
   const b={x,z,w,d,h,s:Math.floor(rnd()*3),side:r===0?-1:1,sh:rnd()};bl.push(b);walls.push({x,z,hw:w/2,hd:d/2})}
  blocks.push({id,i,j,cx,cz,half,b:bl});
  // pedestrians: 0-1 per block on the sidewalk ring
  if(rnd()<.8){const g=half-2,ring=[[cx-g,cz-g],[cx+g,cz-g],[cx+g,cz+g],[cx-g,cz+g]];if(rnd()<.5)ring.reverse();const k=Math.floor(rnd()*4);const path=ring.map((_,q)=>{const p=ring[(q+k)%4];return{x:p[0],z:p[1]}});npcs.push({speed:.9+rnd()*.4,path,city:1})}
 }
 // police: patrol loops around some blocks (on the road lane just outside the block edge)
 const lane=half+3.5;let pc=0;
 for(const bk of blocks){if((bk.i*3+bk.j*5+8)%11!==0&&!(bk.i===0&&bk.j===0))continue;if(pc>=7)break;
  const ring=[[bk.cx-lane,bk.cz-lane],[bk.cx+lane,bk.cz-lane],[bk.cx+lane,bk.cz+lane],[bk.cx-lane,bk.cz+lane]];
  // sim heading: 0 = +z, pi/2 = +x. Start at first corner heading to second.
  const k=pc%4,path=ring.map((_,q)=>({x:ring[(q+k)%4][0],z:ring[(q+k)%4][1]}));
  const sx=(path[0].x+path[1].x)/2,sz=(path[0].z+path[1].z)/2;
  police.push({id:'police'+pc,type:'police',x:sx,z:sz,heading:Math.atan2(path[1].x-path[0].x,path[1].z-path[0].z),len:4,width:1.8,accel:3,maxSpeed:9,maxRev:0,turn:1.2,drag:3,route:path,wp:1,cruise:6+rnd()*2});pc++}
 {const fb=blocks.find(b=>b.id==='3_0');if(fb){fb.fair=1;fb.b=[];for(let k=walls.length-1;k>=0;k--)if(Math.abs(walls[k].x-fb.cx)<half&&Math.abs(walls[k].z-fb.cz)<half)walls.splice(k,1)}}
 {const pb=blocks.find(b=>b.id==='1_0');if(pb){pb.plaza=1;pb.b=[];for(let k=walls.length-1;k>=0;k--)if(Math.abs(walls[k].x-pb.cx)<half&&Math.abs(walls[k].z-pb.cz)<half)walls.splice(k,1)}}
 {const vb=blocks.find(b=>b.id==='1_1');if(vb){vb.villa=1;vb.b=[];for(let k=walls.length-1;k>=0;k--)if(Math.abs(walls[k].x-vb.cx)<half&&Math.abs(walls[k].z-vb.cz)<half)walls.splice(k,1)}}
 {const pb=blocks.find(b=>b.id==='5_1');if(pb){pb.palace=1;pb.b=[];for(let k=walls.length-1;k>=0;k--)if(Math.abs(walls[k].x-pb.cx)<half&&Math.abs(walls[k].z-pb.cz)<half)walls.splice(k,1);
  walls.push({x:pb.cx-10.5,z:pb.cz+8.5,hw:7.5,hd:.5},{x:pb.cx+10.5,z:pb.cz+8.5,hw:7.5,hd:.5},{x:pb.cx,z:pb.cz+21.5,hw:18,hd:.5},{x:pb.cx-17.5,z:pb.cz+15,hw:.5,hd:7},{x:pb.cx+17.5,z:pb.cz+15,hw:.5,hd:7},{x:pb.cx-3.9,z:pb.cz+7,hw:.4,hd:.4},{x:pb.cx+3.9,z:pb.cz+7,hw:.4,hd:.4},{x:pb.cx-8,z:pb.cz+13,hw:.6,hd:.6},{x:pb.cx+8,z:pb.cz+13,hw:.6,hd:.6},{x:pb.cx-21-2.35,z:pb.cz-2,hw:1.15,hd:.3},{x:pb.cx-21+2.35,z:pb.cz-2,hw:1.15,hd:.3},{x:pb.cx-21,z:pb.cz+8,hw:3.5,hd:.3},{x:pb.cx-21-3.5,z:pb.cz+3,hw:.3,hd:5},{x:pb.cx-21+3.5,z:pb.cz+3,hw:.3,hd:5},{x:pb.cx-21-2.6,z:pb.cz+3,hw:.4,hd:1.5},{x:pb.cx+21-2.35,z:pb.cz-2,hw:1.15,hd:.3},{x:pb.cx+21+2.35,z:pb.cz-2,hw:1.15,hd:.3},{x:pb.cx+21,z:pb.cz+8,hw:3.5,hd:.3},{x:pb.cx+21-3.5,z:pb.cz+3,hw:.3,hd:5},{x:pb.cx+21+3.5,z:pb.cz+3,hw:.3,hd:5},{x:pb.cx+21-2.6,z:pb.cz+3,hw:.4,hd:1.5},{x:pb.cx,z:pb.cz-6,hw:2.6,hd:2.6})}}
 return {blocks,walls,npcs,police,P};
}
const CITY_SEED=11;
const CONFIG=()=>{const c=CONFIG0(),C=makeCity(CITY_SEED);
 c.pool={x:256,z:84,hw:5.6,hd:3.6};c.busStops=[{x:150,z:-8},{x:260,z:-8},{x:300,z:-8}];c.startMoney=10000000;c.rent=10;c.bills=[{name:'electric',amt:8,every:3},{name:'water',amt:5,every:2}];c.startHour=9;c.waterJobs=[{what:'مياه للبيت',pickup:{x:100,z:-8},drop:{x:205,z:-8},pay:10},{what:'مياه للدكان',pickup:{x:100,z:-8},drop:{x:345,z:-8},pay:16},{load:'veg',what:'خضار للسوق',pickup:{x:205,z:-8},drop:{x:345,z:-8},pay:12},{load:'veg',what:'خضار للدكان',pickup:{x:345,z:62},drop:{x:205,z:62},pay:12},{load:'brick',what:'طوب للبنا',pickup:{x:345,z:-8},drop:{x:205,z:-8},pay:12},{load:'brick',what:'طوب للورشة',pickup:{x:205,z:62},drop:{x:345,z:62},pay:12},{load:'gas',what:'أنابيب بوتاجاز للبيوت',pickup:{x:100,z:-8},drop:{x:205,z:62},pay:15},{load:'gas',what:'أنابيب بوتاجاز للمطعم',pickup:{x:205,z:-8},drop:{x:345,z:62},pay:17},{load:'milk',what:'لبن طازة للبقال',pickup:{x:345,z:62},drop:{x:100,z:-8},pay:20},{load:'milk',what:'لبن وجبنة للدكان',pickup:{x:205,z:62},drop:{x:205,z:-8},pay:9}];c.jobs=[{pickup:{x:205,z:-8},drop:{x:345,z:-8},pay:15},{pickup:{x:345,z:62},drop:{x:205,z:62},pay:15},{pickup:{x:100,z:-8},drop:{x:205,z:62},pay:20},{pickup:{x:345,z:-8},drop:{x:100,z:-8},pay:25},{kind:'delivery',what:'طلب فول',pickup:{x:205,z:-8},drop:{x:345,z:-8},pay:12},{kind:'delivery',what:'عيش وفطير',pickup:{x:345,z:62},drop:{x:205,z:62},pay:18},{kind:'delivery',what:'أنبوبة بوتاجاز',pickup:{x:100,z:-8},drop:{x:345,z:-8},pay:22},{kind:'delivery',what:'بقالة للبيت',pickup:{x:205,z:62},drop:{x:100,z:-8},pay:20}];
 c.bounds={minX:0,maxX:CITY_P.x0+CITY_P.pitch*CITY_P.nx+CITY_P.road/2,minZ:CITY_P.z0+CITY_P.pitch*CITY_P.jmin-CITY_P.road/2,maxZ:CITY_P.z0+CITY_P.pitch*(CITY_P.jmax+1)+CITY_P.road/2};
 const b=c.bounds;c.nile={z0:b.maxZ+8};b.maxZ+=55;
 c.walls.push({x:64,z:(6+b.maxZ)/2,hw:64,hd:(b.maxZ-6)/2},{x:64,z:(b.minZ-14)/2,hw:64,hd:(-14-b.minZ)/2});
 for(const w of C.walls)c.walls.push(w);
 for(const n of C.npcs)c.npcs.push(n);
 for(const v of C.police)c.vehicles.push(v);
 c.vehicles.push({id:'police_stn',type:'police',parked:1,x:128,z:1.5,heading:Math.PI/2,len:4,width:1.8,accel:3,maxSpeed:9,maxRev:0,turn:1.2,drag:3,route:[{x:128,z:1.5},{x:140,z:1.5}],wp:1,cruise:6.5});
 c.vehicles.push({id:'vcar',type:'car',villaCar:1,noBoard:true,fuel:100,burn:.02,hp:100,x:240,z:86,heading:Math.PI,len:4,width:1.8,accel:6,maxSpeed:12,maxRev:3,turn:1.6,drag:3});
 c.vehicles.push({id:'tuk',type:'tuk',hp:100,fuel:60,burn:.03,x:30,z:-11,heading:Math.PI/2,len:2.7,width:1.6,accel:3.4,maxSpeed:7,maxRev:1.5,turn:1.9,drag:3});
 c.items.push({id:'ferris1',type:'ferris',x:380,z:20,radius:2.4,price:5});
 c.items.push({id:'bumper1',type:'bumper',x:352,z:20,radius:2.4,price:8});
 c.items.push({id:'lionpen1',type:'lionpen',x:421,z:27,radius:2.6});
 c.items.push({id:'neigh1',type:'neighbour',x:140,z:6,radius:2,need:'bread',n:2,pay:14});
 c.items.push({id:'neigh2',type:'neighbour',x:200,z:6,radius:2,need:'tea',n:1,pay:9});
 c.items.push({id:'neigh3',type:'neighbour',x:275,z:6,radius:2,need:'clothes',n:1,pay:55});
 c.items.push({id:'fstall1',type:'fstall',goods:'candy',x:366,z:33,radius:1.8,price:5});
 c.items.push({id:'fstall2',type:'fstall',goods:'toy',x:394,z:33,radius:1.8,price:15});
 c.items.push({id:'fstall3',type:'fstall',goods:'ring',x:380,z:33,radius:1.8,price:5});
 c.items.push({id:'fstall4',type:'fstall',goods:'can',x:408,z:33,radius:1.8,price:5});
 // east plaza (block 1_0): spread-out open-front shops so not everything is crammed in the old street
 c.items.push({id:'shop5',type:'shop',x:228,z:15.8,radius:1.9,price:4,goods:'bread',hours:[7,24],stock:8,stockMax:8});
 c.items.push({id:'shop6',type:'shop',x:248,z:15.8,radius:1.9,price:45,goods:'clothes',hours:[10,22]});
 c.items.push({id:'pump2',type:'pump',x:263,z:8,radius:2.4,price:8,amount:50});
 for(const w of [{x:221.2,z:13,hw:.25,hd:5},{x:234.8,z:13,hw:.25,hd:5},{x:228,z:17.8,hw:7,hd:.25},{x:228,z:15,hw:3.4,hd:.4},{x:242.2,z:13,hw:.25,hd:5},{x:253.8,z:13,hw:.25,hd:5},{x:248,z:17.8,hw:6,hd:.25},{x:248,z:15,hw:2.6,hd:.4}])c.walls.push(w);
 // villa compound (block 1_1, centre 240,97): wall with a locked gate until bought, house shell, pool
 c.items.push({id:'villa1',type:'villa',x:240,z:71.2,radius:2.9,price:400000});
 for(const w of [{x:227,z:73,hw:10,hd:.3},{x:253.5,z:73,hw:10.5,hd:.3},{x:240,z:121,hw:24,hd:.3},{x:216,z:97,hw:.3,hd:24},{x:264,z:97,hw:.3,hd:24},
  {x:228.4,z:103,hw:1.4,hd:.3},{x:235.1,z:103,hw:2.9,hd:.3},{x:232.5,z:93,hw:5.5,hd:.3},{x:227,z:98,hw:.3,hd:5},{x:238,z:98,hw:.3,hd:5},{x:235,z:102,hw:2.2,hd:.55},{x:237.2,z:97.2,hw:.6,hd:.6},{x:232.5,z:98.5,hw:1.2,hd:.8},{x:247.5,z:103,hw:5.5,hd:.3},{x:240,z:115,hw:13,hd:.3},{x:227,z:105,hw:.3,hd:2},{x:227,z:113,hw:.3,hd:2},{x:223,z:103,hw:4,hd:.3},{x:223,z:115,hw:4,hd:.3},{x:219,z:109,hw:.3,hd:6},{x:223,z:109,hw:.9,hd:.9},{x:222.5,z:104.6,hw:3,hd:.5},{x:222.5,z:113.4,hw:3,hd:.5},{x:219.7,z:109,hw:.5,hd:2.5},{x:253,z:105,hw:.3,hd:2},{x:253,z:113,hw:.3,hd:2},{x:258.5,z:103,hw:5.5,hd:.3},{x:258.5,z:115,hw:5.5,hd:.3},{x:263,z:109,hw:.3,hd:6},{x:260,z:113.2,hw:1.1,hd:1},{x:260,z:104.4,hw:1.2,hd:.5},
  {x:249,z:111.5,hw:1.2,hd:1.6},{x:251.2,z:109.6,hw:.35,hd:.35},{x:251.2,z:113.5,hw:.35,hd:.35},{x:236,z:109.5,hw:1.5,hd:.8},{x:236,z:106.2,hw:1,hd:.5},{x:232.2,z:110,hw:.5,hd:1},{x:239.4,z:112.2,hw:.5,hd:.5},{x:236,z:114,hw:.7,hd:.35},{x:28.9,z:-3.1,hw:.8,hd:.8},{x:43.3,z:-2.6,hw:.8,hd:.7},{x:25,z:3.6,hw:.8,hd:.3},{x:20.9,z:3.7,hw:.5,hd:.4},{x:34.5,z:-8,hw:1,hd:.5},{x:40,z:-8,hw:1,hd:.5},{x:44.5,z:-8,hw:1,hd:.5},{x:62,z:-4.5,hw:1.2,hd:.7},{x:74,z:-4.5,hw:1.2,hd:.7},{x:80,z:-4.5,hw:1,hd:.5},{x:86,z:-4.4,hw:1.4,hd:.6},{x:92,z:-4.5,hw:1.9,hd:.7}])c.walls.push(w);
 c.walls.push({x:240,z:73,hw:3,hd:.3,vgate:1});
 c.city=C;return c};
const PLAN=[
 {to:[25,-5.2],act:1},            // stand at door, press open
 {to:[25,-3.6]},{to:[25,-1.5]},{to:[23.8,-1.5]},{to:[23.8,1.6]},   // walk in around the furniture
 {to:[25.3,1.9],act:1},           // TV button from inside
 {to:[23.8,1.6]},{to:[23.8,-1.5]},{to:[25,-1.5]},{to:[25,-3.6]},
 {to:[25,-8.5],act:0},            // walk back out
 {to:[30,-9.2]},{to:[39.2,-9.2],act:1},          // eat ful (carts are solid: walk around them)
 {to:[47,-9.3]},{to:[48.2,-8.2],act:1},          // enter car
 {drive:2.6}                        // drive
];
function makeAuto(){let i=0,hold=0,driveT=0,pend=false;
 return function(w,dt){const p=w.player;if(hold>0){hold-=dt;return{}}
  if(pend){pend=false;return{act:true}}
  const s=PLAN[i];if(!s)return{};
  if(s.drive!==undefined){if(p.mode!=='drive')return{};driveT+=dt;if(driveT>s.drive){i++;return{}}return{z:1,x:Math.sin(driveT*1.2)*.12}}
  const dx=s.to[0]-p.x,dz=s.to[1]-p.z,d=Math.hypot(dx,dz);
  if(d<.12){i++;if(s.act){hold=.4;pend=true}else hold=.2;return{}}
  return{x:dx/d,z:dz/d}}}
if(typeof module!=='undefined')module.exports={CONFIG,PLAN,makeAuto,makeCity,CITY_P};
},
};const cache={};function req(p){if(!p.endsWith('.js'))p+='.js';if(!cache[p]){const m={exports:{}};cache[p]=m;defs[p](m,m.exports,req)}return cache[p].exports}
 return {World:req('./world.js').World,...req('./scenario.js')}})();
