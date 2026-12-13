// IPL Auction (short) - multiplayer server. No packages needed. Run: node server.js
const http=require("http"),fs=require("fs"),path=require("path"),os=require("os");
const PL=require("./data.js");
const K=+process.env.SPEED||1,PORT=process.env.PORT||3001;
const CODES=["MI","CSK","RCB","KKR","DC","SRH","RR","PBKS","LSG","GT"];
const rooms={};
const rid=()=>Math.random().toString(36).slice(2,10);
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
// Official BCCI increments (in lakh): up to 1cr:5L, 1-2cr:10L, 2-5cr:20L, above 5cr:25L
const inc=p=>p<100?5:p<200?10:p<500?20:25;
const worth=v=>Math.round((0.5+24*Math.pow(Math.max(0,v-60)/36,2.2))*100);
const maxBid=(g,t)=>t.purse-(g.target-t.squad.length-1)*50;
const canBid=(g,t,p)=>t.squad.length<g.target&&p<=maxBid(g,t);
const nextPrice=l=>l.leader<0?l.price:l.price+inc(l.price);
const fmt=l=>"₹"+(l/100).toFixed(2).replace(/\.?0+$/,"")+" cr";
function newCode(){const L="ABCDEFGHJKLMNPQRSTUVWXYZ";let c;do{c="";for(let i=0;i<4;i++)c+=L[Math.floor(Math.random()*L.length)]}while(rooms[c]);return c}
function buildSets(){
  const all=PL.map((_,i)=>i),stars=all.filter(i=>PL[i].v>=88),rest=all.filter(i=>PL[i].v<88);
  const sets=[{name:"⭐ Star Players",ids:shuffle(stars)}];
  [["B","Batters"],["W","Wicketkeepers"],["A","All-rounders"],["P","Fast Bowlers"],["S","Spinners"]].forEach(([r,n])=>{
    const ids=shuffle(rest.filter(i=>PL[i].r===r));if(ids.length)sets.push({name:n,ids})});
  return sets}
function start(rm){
  const h=rm.pl.length,N=rm.cfg.bots?Math.max(rm.cfg.n,h):h;
  if(N<2)return"Need at least 2 teams. Turn on AI bots or wait for a friend.";
  const teams=[];for(let i=0;i<N;i++)teams.push({ix:i,code:CODES[i],pid:i<h?rm.pl[i].id:null,owner:i<h?rm.pl[i].name:null,purse:10000,squad:[]});
  rm.g={ph:"auction",teams,target:rm.cfg.target,sets:buildSets(),si:0,li:-1,lot:null,votes:[],skip:false,log:[]};return null}
function botVal(g,t,p){
  const left=g.target-t.squad.length;if(left<=0)return 0;
  let v=worth(p.v)*(0.75+Math.random()*0.5);
  const cnt=r=>t.squad.filter(s=>PL[s.id].r===r).length;
  const lim=Math.max(1,Math.round({B:4,W:2,A:4,P:4,S:2}[p.r]*g.target/11));
  if(cnt(p.r)>=lim)v*=0.3;
  if(p.r==="W"&&cnt("W")===0)v*=1.25;
  if(Math.random()<0.5)v=Math.max(v,p.b);
  return Math.min(v,maxBid(g,t))}
function nextLot(g){
  if(g.teams.every(t=>t.squad.length>=g.target)){g.ph="end";return}
  g.li++;
  if(g.skip||g.li>=g.sets[g.si].ids.length){g.si++;g.li=0;g.skip=false;g.votes=[]}
  if(g.si>=g.sets.length){g.ph="end";return}
  const id=g.sets[g.si].ids[g.li],p=PL[id],now=Date.now();
  g.lot={id,price:p.b,leader:-1,passed:[],val:g.teams.map(t=>t.pid?0:botVal(g,t,p)),dl:now+9000/K,min:now+1600/K,botAt:now+700/K,res:null}}
function place(g,t,steps){const l=g.lot;let n=steps||1;l.price=nextPrice(l);
  while(--n>0){const np=l.price+inc(l.price);if(!canBid(g,t,np)||(!t.pid&&np>l.val[t.ix]))break;l.price=np}
  l.leader=t.ix;l.dl=Date.now()+5500/K}
function done(g,l){const np=nextPrice(l);return g.teams.every(t=>t.ix===l.leader||l.passed.includes(t.ix)||!canBid(g,t,np)||(!t.pid&&l.val[t.ix]<np))}
function close(g,l,now){
  const p=PL[l.id];
  if(l.leader>=0){const t=g.teams[l.leader];t.purse-=l.price;t.squad.push({id:l.id,pr:l.price});l.res={sold:1,t:t.ix,price:l.price};g.log.unshift("✅ "+p.n+" → "+t.code+" for "+fmt(l.price))}
  else{l.res={sold:0};g.log.unshift("❌ "+p.n+" unsold")}
  g.log=g.log.slice(0,6);l.until=now+(l.res.sold?2600:1800)/K}
function tick(rm){
  const g=rm.g;if(!g||g.ph!=="auction")return;const now=Date.now();
  if(!g.lot){nextLot(g);return}
  const l=g.lot;
  if(l.res){if(now>=l.until)g.lot=null;return}
  if(now>=l.botAt){const np=nextPrice(l);
    const c=g.teams.filter(t=>!t.pid&&t.ix!==l.leader&&canBid(g,t,np)&&l.val[t.ix]>=np);
    if(c.length){const np2=np,jump=np2>=500?1+Math.floor(Math.random()*4):np2>=200?1+Math.floor(Math.random()*2):1;place(g,c[Math.floor(Math.random()*c.length)],jump)}
    l.botAt=now+(350+Math.random()*450)/K}
  if(now>=l.dl||(now>=l.min&&done(g,l)))close(g,l,now)}
setInterval(()=>{for(const c in rooms){tick(rooms[c]);if(Date.now()-rooms[c].seen>3*3600*1000)delete rooms[c]}},300/K>100?300:Math.max(20,300/K));
function view(rm,i){
  const g=rm.g,base={code:rm.code,you:i,cfg:rm.cfg};
  if(!g)return{...base,ph:"lobby",names:rm.pl.map(p=>p.name)};
  const teams=g.teams.map(t=>({ix:t.ix,code:t.code,owner:t.owner,bot:!t.pid,purse:t.purse,count:t.squad.length}));
  const me=g.teams[i];
  if(g.ph==="end"){
    const res=g.teams.map(t=>({code:t.code,owner:t.owner,bot:!t.pid,purse:t.purse,score:t.squad.reduce((a,s)=>a+PL[s.id].v,0),squad:t.squad.map(s=>({n:PL[s.id].n,r:PL[s.id].r,v:PL[s.id].v,pr:s.pr}))})).sort((a,b)=>b.score-a.score||b.purse-a.purse);
    return{...base,ph:"end",teams,res}}
  const o={...base,ph:"auction",teams,target:g.target,log:g.log,mine:me.squad.map(s=>({n:PL[s.id].n,r:PL[s.id].r,pr:s.pr})),purse:me.purse};
  const humans=g.teams.filter(t=>t.pid).length;
  const set=g.sets[Math.min(g.si,g.sets.length-1)];
  o.setName=set.name;o.setLeft=Math.max(0,set.ids.length-g.li-1);o.votes=g.votes.length;o.need=humans;o.voted=g.votes.includes(i);
  const l=g.lot;
  if(l){const p=PL[l.id],np=nextPrice(l);
    o.lot={name:p.n,t:p.t,r:p.r,v:p.v,b:p.b,price:l.price,leader:l.leader,np,left:Math.max(0,(l.res?l.until:l.dl)-Date.now())*K,res:l.res,passed:l.passed.includes(i),can:!l.res&&l.leader!==i&&!l.passed.includes(i)&&canBid(g,me,np),pos:g.li+1,of:set.ids.length}}
  return o}
const find=(code,pid)=>{const rm=rooms[String(code||"").toUpperCase()];return rm?[rm,rm.pl.findIndex(p=>p.id===pid)]:[null,-1]};
const body=req=>new Promise(r=>{let d="";req.on("data",c=>{d+=c;if(d.length>4000)req.destroy()});req.on("end",()=>{try{r(JSON.parse(d||"{}"))}catch(e){r({})}})});
const send=(res,o,c)=>{res.writeHead(c||200,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify(o))};
http.createServer(async(req,res)=>{
  const u=new URL(req.url,"http://x");
  if(req.method==="GET"&&u.pathname==="/")return fs.readFile(path.join(__dirname,"index.html"),(e,d)=>{res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});res.end(d)});
  if(req.method==="GET"&&u.pathname==="/api/state"){const[rm,i]=find(u.searchParams.get("code"),u.searchParams.get("pid"));if(!rm||i<0)return send(res,{err:"Game not found"},404);rm.seen=Date.now();return send(res,view(rm,i))}
  if(req.method!=="POST"){res.writeHead(404);return res.end("Not found")}
  const b=await body(req);
  if(u.pathname==="/api/create"){
    const code=newCode(),pid=rid(),n=Math.min(10,Math.max(2,+b.n||4)),target=[11,13,15].includes(+b.target)?+b.target:11;
    rooms[code]={code,pl:[{id:pid,name:String(b.name||"Player 1").slice(0,14)}],cfg:{n,bots:!!b.bots,target},g:null,seen:Date.now()};return send(res,{code,pid})}
  if(u.pathname==="/api/join"){
    const rm=rooms[String(b.code||"").toUpperCase()];if(!rm)return send(res,{err:"No game with that code"},404);
    if(rm.g)return send(res,{err:"Auction already started"},400);
    if(rm.pl.length>=10||(rm.cfg.bots&&rm.pl.length>=rm.cfg.n))return send(res,{err:"Game is full"},400);
    const pid=rid();rm.pl.push({id:pid,name:String(b.name||"Player").slice(0,14)});return send(res,{code:rm.code,pid})}
  const[rm,i]=find(b.code,b.pid);if(!rm||i<0)return send(res,{err:"Game not found"},404);
  rm.seen=Date.now();const g=rm.g;
  if(u.pathname==="/api/start"&&i===0&&!g){const e=start(rm);if(e)return send(res,{err:e},400)}
  if(u.pathname==="/api/again"&&i===0&&g&&g.ph==="end")rm.g=null;
  if(g&&g.ph==="auction"&&g.lot&&!g.lot.res){
    const l=g.lot,me=g.teams[i];
    if(u.pathname==="/api/bid"&&l.leader!==i&&!l.passed.includes(i)&&canBid(g,me,nextPrice(l)))place(g,me);
    if(u.pathname==="/api/pass"&&!l.passed.includes(i))l.passed.push(i);
    if(u.pathname==="/api/skip"&&!g.votes.includes(i)){g.votes.push(i);
      if(g.votes.length>=g.teams.filter(t=>t.pid).length){g.skip=true;g.log.unshift("⏭ Set skipped");if(l.leader<0)close(g,l,Date.now())}}}
  return send(res,view(rm,i))
}).listen(PORT,"0.0.0.0",()=>{
  console.log("\n🏏 IPL Auction server is running!\n\n  On this device:  http://localhost:"+PORT);
  const ips=[];try{for(const l of Object.values(os.networkInterfaces()))for(const a of l)if(a.family==="IPv4"&&!a.internal)ips.push(a.address)}catch(e){}
  ips.forEach(ip=>console.log("  Friends on same Wi-Fi:  http://"+ip+":"+PORT));
  if(!ips.length)console.log("  Find this phone's Wi-Fi IP in Settings > Wi-Fi, then friends open http://THAT-IP:"+PORT+"\n  (Hotspot is usually http://192.168.43.1:"+PORT+")");
  console.log("\nKeep this window open while playing. Press Ctrl+C to stop.\n")});
