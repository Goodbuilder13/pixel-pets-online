// pet-widget.js - Browser pet companion
// Loads data.js from server for matching sprites
(function(){
'use strict';
if(document.getElementById('ppet-root')){document.getElementById('ppet-root').remove();return;}

var SERVER=window._PP_SERVER||null,USERNAME=window._PP_USER||null;
try{SERVER=SERVER||localStorage.getItem('pixelpets_server');USERNAME=USERNAME||localStorage.getItem('pixelpets_username');}catch(e){}
if(!SERVER||!USERNAME){alert('Play Pixel Pets first to link your account!');return;}

// Load data.js from server
var dataScript=document.createElement('script');
dataScript.src=SERVER+'/data.js?t='+Date.now();
dataScript.onload=function(){initWidget();};
dataScript.onerror=function(){alert('Cannot load Pixel Pets data from '+SERVER);};
document.head.appendChild(dataScript);

function initWidget(){
// ===== RENDERER (same as game) =====
var animFrame=0;
setInterval(function(){animFrame++;},100);

function hex2rgb(h){if(!h)return[128,128,128];h=h.replace('#','');if(h.length===3)return[parseInt(h[0]+h[0],16),parseInt(h[1]+h[1],16),parseInt(h[2]+h[2],16)];return[parseInt(h.substr(0,2),16),parseInt(h.substr(2,2),16),parseInt(h.substr(4,2),16)];}
function cl(v){return Math.max(0,Math.min(255,Math.round(v)));}

function applyTrait(c,tr,x,y){
  switch(tr){
    case 'rainbow':return'hsl('+((x*30+y*20+animFrame*5)%360)+',80%,55%)';
    case 'shiny':if(Math.sin((x+y)*0.5+animFrame*0.15)*0.5+0.5>0.85)return'#fffbe6';break;
    case 'golden':var rgb=hex2rgb(c);return'rgb('+cl(rgb[0]*0.6+153)+','+cl(rgb[1]*0.5+107)+','+cl(rgb[2]*0.2)+')';
    case 'shadow':var rgb=hex2rgb(c);return'rgb('+cl(rgb[0]*0.25)+','+cl(rgb[1]*0.2)+','+cl(rgb[2]*0.3+20)+')';
    case 'cosmic':var rgb=hex2rgb(c);return'rgb('+cl(rgb[0]*0.7+50)+','+cl(rgb[1]*0.5+30)+','+cl(rgb[2]*0.8+80)+')';
    case 'void':var rgb=hex2rgb(c);return'rgb('+cl(rgb[0]*0.12+10)+','+cl(rgb[1]*0.08)+','+cl(rgb[2]*0.15+15)+')';
    case 'glitched':if(Math.random()<0.1){var gc=['#0ff','#f0f','#ff0','#0f0','#f00'];return gc[Math.floor(Math.random()*gc.length)];}break;
    case 'celestial':var rgb=hex2rgb(c);var g=Math.sin(animFrame*0.1+x*0.3)*30;return'rgb('+cl(rgb[0]+g+20)+','+cl(rgb[1]+g)+','+cl(rgb[2]*0.6)+')';
    case 'ethereal':var rgb=hex2rgb(c);return'rgba('+cl(rgb[0]*1.2+30)+','+cl(rgb[1]*1.2+30)+','+cl(rgb[2]*1.2+30)+',0.55)';
    case 'divine':var rgb=hex2rgb(c);var g=Math.sin(animFrame*0.08+x*0.4)*20+20;return'rgb('+cl(rgb[0]+g)+','+cl(rgb[1]+g*0.8)+','+cl(rgb[2]*0.3)+')';
  }
  return c;
}

function drawPet(ctx,pet,size,frame,ox,oy,flip){
  ox=ox||0;oy=oy||0;
  var speciesKey=pet.species;
  // Find sprite key - handle species->sprite mapping
  var spObj=null;
  if(typeof SPECIES!=='undefined'){for(var i=0;i<SPECIES.length;i++){if(SPECIES[i].id===pet.species){spObj=SPECIES[i];break;}}}
  var spriteKey=spObj?spObj.sprite:speciesKey;
  var palKey=spObj?spObj.pal:speciesKey;
  var sd=SP[spriteKey];if(!sd)return;
  var pal=PAL[palKey];if(!pal)return;
  var rows=sd.f[(frame||0)%sd.f.length];
  var gh=rows.length,gw=rows[0].length;
  var traitObj=null;
  if(typeof TRAITS!=='undefined'){for(var i=0;i<TRAITS.length;i++){if(TRAITS[i].id===pet.trait){traitObj=TRAITS[i];break;}}}
  var scale=(traitObj&&traitObj.scale)||1;
  var px=(size/Math.max(gw,gh))*scale;
  var sx=ox+(size-gw*px)/2,sy=oy+(size-gh*px)/2;
  ctx.save();
  if(flip){ctx.translate(ox*2+size,0);ctx.scale(-1,1);}
  // Grid
  var grid=[];
  for(var y=0;y<gh;y++){grid[y]=[];for(var x=0;x<gw;x++){var ch=rows[y]?rows[y][x]:'.';grid[y][x]=(ch&&ch!=='.')?ch:null;}}
  // Outlines
  ctx.fillStyle='#111';
  var dirs=[[-1,0],[1,0],[0,-1],[0,1]];
  for(var y=0;y<gh;y++)for(var x=0;x<gw;x++){
    if(!grid[y][x]){var adj=false;for(var d=0;d<dirs.length;d++){var ny=y+dirs[d][0],nx=x+dirs[d][1];if(ny>=0&&ny<gh&&nx>=0&&nx<gw&&grid[ny][nx])adj=true;}
    if(adj)ctx.fillRect(Math.round(sx+x*px),Math.round(sy+y*px),Math.ceil(px),Math.ceil(px));}
  }
  // Pixels
  for(var y=0;y<gh;y++)for(var x=0;x<gw;x++){
    if(!grid[y][x])continue;
    var c=pal[grid[y][x]]||'#f0f';
    c=applyTrait(c,pet.trait,x,y);
    ctx.fillStyle=c;
    var dx=Math.round(sx+x*px),dy=Math.round(sy+y*px),dw=Math.ceil(px),dh=Math.ceil(px);
    ctx.fillRect(dx,dy,dw,dh);
    if(px>=2.5){ctx.fillStyle='rgba(255,255,255,0.1)';ctx.fillRect(dx,dy,dw,1);ctx.fillStyle='rgba(0,0,0,0.12)';ctx.fillRect(dx,dy+dh-1,dw,1);}
  }
  ctx.restore();
}

// ===== PET SPAWNING & WALKING =====
var MAX_PETS=5;
var spawnedPets=[];

function spawnPet(pet,root){
  if(spawnedPets.length>=MAX_PETS){
    var old=spawnedPets.shift();
    if(old.el&&old.el.parentNode)old.el.parentNode.removeChild(old.el);
    if(old.interval)clearInterval(old.interval);
  }
  var wrap=document.createElement('div');
  wrap.style.cssText='position:fixed;z-index:2147483646;cursor:grab;user-select:none;pointer-events:auto;';
  wrap.style.bottom='10px';
  wrap.style.left=(50+Math.random()*(window.innerWidth-200))+'px';

  var cvSize=80;
  var cv=document.createElement('canvas');
  cv.width=cvSize;cv.height=cvSize;
  cv.style.cssText='width:'+cvSize+'px;height:'+cvSize+'px;image-rendering:pixelated;image-rendering:crisp-edges;display:block;';
  wrap.appendChild(cv);

  var rc=RARITY_COLORS||{};
  var lbl=document.createElement('div');
  lbl.textContent=pet.name;
  lbl.style.cssText='text-align:center;font-size:9px;font-family:monospace;color:'+(rc[pet.rarity]||'#e94560')+';text-shadow:0 1px 3px rgba(0,0,0,0.9);white-space:nowrap;max-width:120px;overflow:hidden;text-overflow:ellipsis;margin:0 auto;';
  wrap.appendChild(lbl);

  // Signed tag
  if(pet.signedBy){
    var stag=document.createElement('div');
    stag.textContent='✍️ '+pet.signedBy;
    stag.style.cssText='text-align:center;font-size:7px;font-family:monospace;background:linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-size:200%;animation:ppRbw 1.5s linear infinite;';
    wrap.insertBefore(stag,lbl);
  }

  var rl=RARITY_LABELS||{};
  var traitLbl=document.createElement('div');
  traitLbl.style.cssText='text-align:center;font-size:7px;font-family:monospace;color:#8088a8;';
  traitLbl.textContent=(pet.trait!=='normal'?pet.trait+' ':'')+(pet.rarity==='unknown'?'???':(rl[pet.rarity]||''))+' '+(function(){if(typeof SPECIES==='undefined')return pet.species;for(var i=0;i<SPECIES.length;i++)if(SPECIES[i].id===pet.species)return SPECIES[i].name;return pet.species;})();
  wrap.appendChild(traitLbl);

  root.appendChild(wrap);

  var state={
    el:wrap,pet:pet,cv:cv,
    x:parseFloat(wrap.style.left),y:window.innerHeight-110,
    vx:(Math.random()>0.5?1:-1)*(0.4+Math.random()*0.8),
    vy:(Math.random()-0.5)*0.3,
    frame:0,animTick:0,
    dragging:false,dragOX:0,dragOY:0,
    walking:true,walkTimer:0,
    nextDir:80+Math.random()*180,
    idleTicks:0,interval:null
  };

  // Drag - mouse + touch
  function startDrag(cx,cy,e){state.dragging=true;state.dragOX=cx-state.x;state.dragOY=cy-state.y;wrap.style.cursor='grabbing';wrap.style.bottom='auto';if(e)e.preventDefault();}
  function moveDrag(cx,cy){if(!state.dragging)return;state.x=cx-state.dragOX;state.y=cy-state.dragOY;wrap.style.left=state.x+'px';wrap.style.top=state.y+'px';}
  function endDrag(){if(state.dragging){state.dragging=false;wrap.style.cursor='grab';}}
  wrap.addEventListener('mousedown',function(e){startDrag(e.clientX,e.clientY,e);});
  document.addEventListener('mousemove',function(e){moveDrag(e.clientX,e.clientY);});
  document.addEventListener('mouseup',endDrag);
  wrap.addEventListener('touchstart',function(e){var t=e.touches[0];startDrag(t.clientX,t.clientY,e);},{passive:false});
  document.addEventListener('touchmove',function(e){if(!state.dragging)return;var t=e.touches[0];moveDrag(t.clientX,t.clientY);},{passive:false});
  document.addEventListener('touchend',endDrag);
  wrap.addEventListener('dblclick',function(){wrap.remove();if(state.interval)clearInterval(state.interval);spawnedPets=spawnedPets.filter(function(s){return s!==state;});});

  // Animation + movement loop (~30fps)
  state.interval=setInterval(function(){
    state.animTick++;
    if(state.animTick%6===0)state.frame++;

    if(!state.dragging){
      state.walkTimer++;
      if(state.walkTimer>state.nextDir){
        state.walkTimer=0;state.nextDir=60+Math.random()*180;
        if(Math.random()<0.3){state.walking=false;state.idleTicks=30+Math.random()*60;}
        else{state.walking=true;state.vx=(Math.random()>0.5?1:-1)*(0.4+Math.random()*1);state.vy=(Math.random()-0.5)*0.5;}
      }
      if(!state.walking){state.idleTicks--;if(state.idleTicks<=0){state.walking=true;state.vx=(Math.random()>0.5?1:-1)*(0.3+Math.random()*0.8);state.vy=(Math.random()-0.5)*0.4;}}
      if(state.walking){
        state.x+=state.vx;state.y+=state.vy;
        if(state.x<10){state.x=10;state.vx=Math.abs(state.vx);}
        if(state.x>window.innerWidth-100){state.x=window.innerWidth-100;state.vx=-Math.abs(state.vx);}
        if(state.y<10){state.y=10;state.vy=Math.abs(state.vy);}
        if(state.y>window.innerHeight-110){state.y=window.innerHeight-110;state.vy=-Math.abs(state.vy);}
        wrap.style.left=Math.round(state.x)+'px';wrap.style.top=Math.round(state.y)+'px';wrap.style.bottom='auto';
      }
    }
    // Render
    var ctx=cv.getContext('2d');ctx.clearRect(0,0,cvSize,cvSize);
    var flip=state.walking?state.vx>0:false;
    drawPet(ctx,pet,cvSize,state.walking?state.frame:0,0,0,flip);
  },33);

  spawnedPets.push(state);
}

// ===== UI PANEL =====
fetch(SERVER+'/api/pets/'+USERNAME).then(function(r){return r.json();}).then(function(d){
  if(!d.pets||!d.pets.length){alert('No pets found for '+USERNAME+'! Play the game first.');return;}

  // Inject rainbow animation CSS
  var style=document.createElement('style');
  style.textContent='@keyframes ppRbw{0%{background-position:0%}100%{background-position:200%}}';
  document.head.appendChild(style);

  var root=document.createElement('div');root.id='ppet-root';

  var panel=document.createElement('div');
  panel.style.cssText='position:fixed;top:10px;right:10px;z-index:2147483647;background:rgba(12,14,26,0.97);border:2px solid rgba(233,69,96,0.4);border-radius:12px;padding:14px;font-family:monospace;color:#e8e8e8;max-height:80vh;overflow-y:auto;min-width:260px;box-shadow:0 8px 40px rgba(0,0,0,0.7);backdrop-filter:blur(10px);';

  panel.innerHTML='<div style="font-size:14px;font-weight:bold;color:#e94560;margin-bottom:4px;text-align:center">PIXEL PETS</div>'+
    '<div style="font-size:10px;color:#8088a8;margin-bottom:4px;text-align:center">'+d.pets.length+' pets (max '+MAX_PETS+' on screen)</div>'+
    '<div style="font-size:8px;color:#556;margin-bottom:10px;text-align:center">Click=spawn | Drag=move | DblClick=remove</div>';

  d.pets.forEach(function(p){
    var btn=document.createElement('button');
    btn.style.cssText='display:flex;align-items:center;gap:8px;width:100%;padding:7px 8px;margin:2px 0;background:rgba(26,30,58,0.8);border:1px solid rgba(233,69,96,0.12);border-radius:5px;color:#e8e8e8;font-family:monospace;font-size:10px;cursor:pointer;text-align:left;transition:border-color 0.15s;';
    btn.onmouseover=function(){this.style.borderColor='#e94560';};
    btn.onmouseout=function(){this.style.borderColor='rgba(233,69,96,0.12)';};

    var miniCv=document.createElement('canvas');
    miniCv.width=40;miniCv.height=40;
    miniCv.style.cssText='width:40px;height:40px;image-rendering:pixelated;flex-shrink:0;';
    drawPet(miniCv.getContext('2d'),p,40,0);
    btn.appendChild(miniCv);

    var rl=RARITY_LABELS||{};var rc=RARITY_COLORS||{};
    var info=document.createElement('span');
    var signedStr=p.signedBy?'<span style="background:linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-size:200%;animation:ppRbw 1.5s linear infinite;font-size:7px">✍️ '+p.signedBy+'</span><br>':'';
    info.innerHTML=signedStr+'<b>'+p.name+'</b><br><span style="color:#8088a8;font-size:8px">'+(p.trait!=='normal'?p.trait+' ':'')+'<span style="color:'+(rc[p.rarity]||'#888')+'">'+(p.rarity==='unknown'?'???':(rl[p.rarity]||p.rarity))+'</span> '+(function(){if(typeof SPECIES==='undefined')return p.species;for(var i=0;i<SPECIES.length;i++)if(SPECIES[i].id===p.species)return SPECIES[i].name;return p.species;})()+'</span>';
    btn.appendChild(info);
    btn.onclick=function(){spawnPet(p,root);};
    panel.appendChild(btn);
  });

  var cls=document.createElement('button');
  cls.textContent='Close Panel';
  cls.style.cssText='display:block;width:100%;padding:7px;margin-top:8px;background:#e94560;border:none;border-radius:5px;color:white;font-family:monospace;cursor:pointer;font-size:10px;';
  cls.onclick=function(){panel.remove();};
  panel.appendChild(cls);

  var rmAll=document.createElement('button');
  rmAll.textContent='Remove All Pets';
  rmAll.style.cssText='display:block;width:100%;padding:5px;margin-top:4px;background:rgba(26,30,58,0.8);border:1px solid rgba(233,69,96,0.25);border-radius:5px;color:#e94560;font-family:monospace;cursor:pointer;font-size:8px;';
  rmAll.onclick=function(){spawnedPets.forEach(function(s){if(s.el)s.el.remove();if(s.interval)clearInterval(s.interval);});spawnedPets=[];};
  panel.appendChild(rmAll);

  root.appendChild(panel);
  document.body.appendChild(root);
}).catch(function(e){alert('Cannot connect to Pixel Pets: '+e.message);});

} // end initWidget
})();
