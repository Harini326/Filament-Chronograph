(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const $ = id => document.getElementById(id);
  const W = canvas.width, H = canvas.height;
  const target = 50;
  let stage = 1, running = false, paused = false, won = false, moves = 0, sound = false;
  let rotors = [], towers = [], barriers = [], tiles = [], player = createPlayer();
  const PHYSICS = { moveSpeed: 210, jumpVelocity: -360, gravity: 780, floorY: 548 };
  function createPlayer(x = 110, y = 485) {
    return { x, y, vx: 0, vy: 0, w: 28, h: 38, facing: 1, onGround: false, animTime: 0 };
  }
  let last = 0, particles = [], bubbles = [], kelp = [], message = 'Tune the rotors';
  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  const palette = {
    deep: '#051923',
    mid: '#0a3340',
    upper: '#0f4c58',
    cyan: '#61e5d2',
    coral: '#ff826f',
    gold: '#ffd27a',
    ink: '#eaf8f5'
  };
  function initEnvironment() {
    particles = Array.from({length: 42}, (_, i) => ({
      x: (i * 197 + 43) % W,
      y: (i * 131 + 29) % H,
      r: 1.2 + (i % 3) * 0.9,
      vx: ((i % 5) - 2) * 5,
      vy: -6 - (i % 4) * 3,
      phase: i * 0.7,
      hue: i % 5 === 0 ? palette.gold : (i % 4 === 0 ? palette.coral : palette.cyan)
    }));
    bubbles = Array.from({length: 20}, (_, i) => ({
      x: 40 + ((i * 149) % (W - 80)),
      y: (i * 93) % H,
      r: 2.5 + (i % 4) * 2.2,
      speed: 22 + (i % 5) * 9,
      wobble: i * 1.1,
      amp: 8 + (i % 3) * 5
    }));
    kelp = [
      {x: 42, h: 120, segs: 6, phase: 0.2, color: '#0e5a5c'},
      {x: 68, h: 95, segs: 5, phase: 1.4, color: '#146d6b'},
      {x: 112, h: 110, segs: 5, phase: 2.1, color: '#0f5e60'},
      {x: 848, h: 130, segs: 6, phase: 0.8, color: '#0e5a5c'},
      {x: 878, h: 100, segs: 5, phase: 1.9, color: '#146d6b'},
      {x: 916, h: 145, segs: 7, phase: 2.7, color: '#0b4b50'}
    ];
  }
  function updateEnvironment(dt) {
    particles.forEach(p => {
      p.x += (p.vx + Math.sin(performance.now() * 0.001 + p.phase) * 4) * dt;
      p.y += p.vy * dt;
      if (p.y < -10) { p.y = H + 10; p.x = Math.random() * W; }
      if (p.x < -10) p.x = W + 10;
      if (p.x > W + 10) p.x = -10;
    });
    bubbles.forEach(b => {
      b.y -= b.speed * dt;
      if (b.y < -16) { b.y = H + 16; b.x = 30 + Math.random() * (W - 60); }
    });
  }
  function setup(level) {
    stage=level; moves=0; won=false; running=true;
    initEnvironment();
    rotors = level===1
      ? [{x:355,y:290,angle:0,base:34},{x:605,y:290,angle:2,base:28}]
      : [{x:260,y:230,angle:1,base:22},{x:485,y:365,angle:3,base:18},{x:700,y:220,angle:0,base:20}];
    towers = level===1
      ? [{x:160,y:190,value:0},{x:800,y:190,value:0}]
      : [{x:130,y:160,value:0},{x:480,y:145,value:0},{x:825,y:165,value:0}];
    barriers = level===1 ? [] : [{x:370,y:220,w:70,h:105,phase:0},{x:625,y:390,w:105,h:55,phase:1}];
    tiles = level===1 ? [] : Array.from({length:7},(_,i)=>({x:155+i*102,y:480,w:76,h:54,age:-1,cracked:false}));
    player = createPlayer(110, 485); message='Click a rotor to turn it'; updateHud();
    $('levelTag').textContent=`STAGE 0${level} / 02`;
  }
  function flowValues(){
    // Rotor orientation controls how much wind reaches each tower.
    const vals = towers.map((t,i)=>{
      let total=0;
      rotors.forEach((r,j)=>{
        const dx=t.x-r.x, dy=t.y-r.y;
        const direction=Math.atan2(dy,dx);
        const alignment=Math.max(0,Math.cos(direction-r.angle));
        const distance=Math.hypot(dx,dy);
        total += r.base*alignment*(stage===1?1.12:1.05)/(1+distance/650);
      });
      return Math.round(total*1.45);
    });
    return vals;
  }
  function updateHud(){
    const vals=flowValues();
    $('targetValue').textContent=target;
    $('movesValue').textContent=moves;
    $('statusText').textContent=message;
    $('gauges').innerHTML=vals.map((v,i)=>`<div class="gauge"><span>TOWER 0${i+1}</span><b>${v}</b><em><i style="width:${clamp(v/target*100,0,100)}%"></i></em></div>`).join('');
  }
  function checkWin(){
    const vals=flowValues();
    if(vals.every(v=>Math.abs(v-target)<=4)){
      won=true; running=false;
      $('panelEyebrow').textContent='REEF NETWORK STABILIZED';
      $('panelTitle').textContent=stage===1?'First current aligned!':'Both shelves are in harmony!';
      $('panelText').textContent=stage===1?'The two-node anemometer is balanced. The advanced shelf is ready.':'Excellent work. Every wind gauge is synchronized and the reef is stable.';
      $('startBtn').textContent=stage===1?'Enter stage 2 →':'Play again ↻';
      $('overlay').classList.remove('hidden');
    }
  }
  function showOverlay(eyebrow, title, text, buttonLabel) {
    $('panelEyebrow').textContent = eyebrow;
    $('panelTitle').textContent = title;
    $('panelText').textContent = text;
    $('startBtn').innerHTML = buttonLabel;
    $('overlay').classList.remove('hidden');
  }
  function togglePause() {
    if (won || (!running && !paused)) return;
    paused = !paused;
    if (paused) {
      running = false;
      $('pauseBtn').textContent = '▶';
      showOverlay('EXPEDITION PAUSED', 'Holding current.', 'Take a breath. Choose a stage or resume when ready.', 'Resume <span>→</span>');
    } else {
      running = true;
      $('pauseBtn').textContent = '⏸';
      $('overlay').classList.add('hidden');
      last = performance.now();
      requestAnimationFrame(loop);
    }
  }
  function restartLevel() {
    paused = false;
    $('pauseBtn').textContent = '⏸';
    $('overlay').classList.add('hidden');
    setup(stage);
    last = performance.now();
    requestAnimationFrame(loop);
  }
  function start(){
    if (paused) { togglePause(); return; }
    $('overlay').classList.add('hidden');
    paused = false;
    $('pauseBtn').textContent = '⏸';
    if(won && stage===1) setup(2);
    else if(won && stage===2) setup(1);
    else setup(stage);
    last=performance.now(); requestAnimationFrame(loop);
  }
  function drawCoralShelf(x, y, w, h, glowColor, time) {
    const pulse = 0.22 + 0.12 * Math.sin(time * 2.1 + x * 0.02);
    ctx.save();
    // Bioluminescent under-glow
    const glow = ctx.createRadialGradient(x + w / 2, y + h * 0.35, 6, x + w / 2, y + h * 0.35, w * 0.72);
    glow.addColorStop(0, glowColor === 'cyan' ? `rgba(97,229,210,${pulse})` : `rgba(255,130,111,${pulse})`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - w * 0.35, y - h * 0.9, w * 1.7, h * 2.4);

    // Shelf platform body
    const body = ctx.createLinearGradient(x, y, x, y + h);
    body.addColorStop(0, '#1c636c');
    body.addColorStop(0.5, '#0f3f4a');
    body.addColorStop(1, '#08252f');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, [12, 12, 6, 6]);
    ctx.fill();

    // Glowing lip highlight
    ctx.strokeStyle = glowColor === 'cyan' ? 'rgba(97,229,210,0.75)' : 'rgba(255,130,111,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 10, y + 1);
    ctx.lineTo(x + w - 10, y + 1);
    ctx.stroke();

    // Small glowing coral polyps along shelf edge
    const count = Math.max(3, Math.floor(w / 32));
    for (let i = 0; i < count; i++) {
      const px = x + 16 + (i * (w - 32)) / (count - 1);
      ctx.fillStyle = glowColor === 'cyan' ? palette.cyan : palette.coral;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(time * 2.8 + i + x);
      ctx.beginPath();
      ctx.arc(px, y + 7, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }
  function drawBranchCoral(x, y, scale, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(-4, -22); ctx.lineTo(-14, -38);
    ctx.moveTo(-4, -22); ctx.lineTo(5, -40);
    ctx.moveTo(0, -12); ctx.lineTo(14, -28); ctx.lineTo(20, -40);
    ctx.stroke();
    ctx.restore();
  }
  function drawKelp(time) {
    kelp.forEach(k => {
      ctx.save();
      ctx.strokeStyle = k.color;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(k.x, H);
      for (let s = 1; s <= k.segs; s++) {
        const sy = H - (k.h / k.segs) * s;
        const sway = Math.sin(time * 1.4 + k.phase + s * 0.55) * (s * 2.8);
        ctx.lineTo(k.x + sway, sy);
      }
      ctx.stroke();
      ctx.restore();
    });
  }
  function drawBackground(){
    const time = performance.now() * 0.001;
    // Deep ocean vertical gradient
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, palette.upper);
    g.addColorStop(0.42, palette.mid);
    g.addColorStop(1, palette.deep);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Animated caustic sun rays from above
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const rx = 80 + i * 165 + Math.sin(time * 0.35 + i * 1.2) * 32;
      const rw = 55 + (i % 3) * 28;
      const ray = ctx.createLinearGradient(rx, 0, rx + 70, H * 0.85);
      ray.addColorStop(0, 'rgba(97,229,210,0.095)');
      ray.addColorStop(0.6, 'rgba(97,229,210,0.025)');
      ray.addColorStop(1, 'rgba(97,229,210,0)');
      ctx.fillStyle = ray;
      ctx.beginPath();
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx + rw, 0);
      ctx.lineTo(rx + rw + 95, H * 0.85);
      ctx.lineTo(rx + 25, H * 0.85);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Far reef ridge silhouettes
    ctx.fillStyle = '#082c38';
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 60) {
      const y = 390 + Math.sin(x * 0.011) * 34 + Math.cos(x * 0.024) * 18;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    // Mid reef formations
    for (let i = 0; i < 11; i++) {
      const x = i * 100 - 20;
      ctx.fillStyle = i % 2 ? '#0c4850' : '#0a3d47';
      ctx.beginPath();
      ctx.moveTo(x, H);
      ctx.lineTo(x + 18, 435);
      ctx.lineTo(x + 36, 462);
      ctx.lineTo(x + 56, 412);
      ctx.lineTo(x + 78, H);
      ctx.fill();
    }

    // Subtle sonar/current depth grid
    ctx.strokeStyle = 'rgba(43,124,122,0.2)';
    ctx.lineWidth = 1;
    for (let y = 90; y < H; y += 55) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Environmental coral branches & swaying kelp
    drawBranchCoral(150, 560, 1.0, 'rgba(255,130,111,0.35)');
    drawBranchCoral(795, 565, 1.15, 'rgba(97,229,210,0.28)');
    drawBranchCoral(480, 575, 0.9, 'rgba(255,210,122,0.24)');
    drawKelp(time);

    // Foreground seabed ledge
    ctx.fillStyle = '#06202a';
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, 558);
    ctx.quadraticCurveTo(240, 540, 480, 560);
    ctx.quadraticCurveTo(740, 578, W, 548);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    // Glowing coral shelves beneath towers & key platforms
    towers.forEach((t, i) => {
      drawCoralShelf(t.x - 56, t.y + 82, 112, 20, i % 2 === 0 ? 'cyan' : 'coral', time);
    });
    drawCoralShelf(24, 546, 150, 22, 'cyan', time);
    drawCoralShelf(W - 174, 542, 150, 22, 'coral', time);

    // Animated bioluminescent plankton particles
    particles.forEach(p => {
      const alpha = 0.25 + 0.35 * Math.sin(time * 2.2 + p.phase);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.hue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // Animated rising bubbles
    bubbles.forEach(b => {
      const bx = b.x + Math.sin(time * 1.6 + b.wobble) * b.amp;
      ctx.strokeStyle = 'rgba(210,248,245,0.42)';
      ctx.fillStyle = 'rgba(97,229,210,0.08)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(bx, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Specular glint
      ctx.fillStyle = 'rgba(234,248,245,0.65)';
      ctx.beginPath();
      ctx.arc(bx - b.r * 0.32, b.y - b.r * 0.32, Math.max(0.8, b.r * 0.24), 0, Math.PI * 2);
      ctx.fill();
    });
  }
  function drawRotor(r,i){
    ctx.save();ctx.translate(r.x,r.y);
    ctx.strokeStyle='#39777a';ctx.lineWidth=8;ctx.beginPath();ctx.moveTo(0,8);ctx.lineTo(0,54);ctx.stroke();
    ctx.strokeStyle='#9bc7bd';ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,27,0,Math.PI*2);ctx.stroke();
    ctx.rotate(r.angle);
    for(let k=0;k<4;k++){ctx.rotate(Math.PI/2);ctx.fillStyle=palette.gold;ctx.beginPath();ctx.ellipse(0,-17,7,15,0,0,Math.PI*2);ctx.fill();}
    ctx.fillStyle='#fff0b6';ctx.beginPath();ctx.arc(0,0,7,0,Math.PI*2);ctx.fill();
    ctx.restore();
    ctx.fillStyle='#a9d5ce';ctx.font='11px DM Mono';ctx.textAlign='center';ctx.fillText(`ROTOR ${i+1}`,r.x,r.y+76);
    ctx.strokeStyle='#61e5d255';ctx.setLineDash([5,7]);ctx.beginPath();ctx.moveTo(r.x,r.y);ctx.lineTo(r.x+Math.cos(r.angle)*70,r.y+Math.sin(r.angle)*70);ctx.stroke();ctx.setLineDash([]);
  }
  function drawTower(t,i,v){
    ctx.save();ctx.translate(t.x,t.y);
    ctx.fillStyle='#1a5960';ctx.fillRect(-18,10,36,75);
    ctx.fillStyle='#26747a';ctx.beginPath();ctx.moveTo(-27,12);ctx.lineTo(0,-35);ctx.lineTo(27,12);ctx.fill();
    ctx.strokeStyle='#a1d9cb';ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,-4,17,Math.PI,Math.PI*2);ctx.stroke();
    ctx.fillStyle=palette.cyan;ctx.beginPath();ctx.arc(0,-4,4,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#d7f6eb';ctx.font='bold 12px DM Mono';ctx.textAlign='center';ctx.fillText(String(v),0,106);
    ctx.fillStyle='#a9d5ce';ctx.font='10px DM Mono';ctx.fillText(`TOWER 0${i+1}`,0,124);ctx.restore();
  }
  function drawPlayer(time) {
    const moving = Math.abs(player.vx) > 8;
    const bob = player.onGround
      ? (moving ? Math.abs(Math.sin(player.animTime * 11)) * 3 : Math.sin(time * 3) * 1.6)
      : 0;
    const kick = moving || !player.onGround ? Math.sin(player.animTime * 14) * 7 : 0;

    ctx.save();
    ctx.translate(player.x, player.y - bob);
    ctx.scale(player.facing, 1);

    // Oxygen tank
    ctx.fillStyle = '#3b8b91';
    ctx.beginPath();
    ctx.roundRect(-16, -6, 10, 20, 4);
    ctx.fill();

    // Animated flippers / legs
    ctx.strokeStyle = palette.gold;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, 10);
    ctx.lineTo(-9 - kick * 0.6, 20);
    ctx.moveTo(4, 10);
    ctx.lineTo(9 + kick * 0.6, 20);
    ctx.stroke();

    // Diver torso
    ctx.fillStyle = '#1b5f69';
    ctx.beginPath();
    ctx.roundRect(-9, -6, 18, 18, 6);
    ctx.fill();

    // Animated arm
    ctx.strokeStyle = '#ffd27a';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(4, -2);
    ctx.lineTo(12, 4 - kick * 0.35);
    ctx.stroke();

    // Helmet
    ctx.fillStyle = palette.gold;
    ctx.beginPath();
    ctx.arc(0, -14, 12, 0, Math.PI * 2);
    ctx.fill();

    // Helmet visor with specular sheen
    ctx.fillStyle = '#0b3038';
    ctx.beginPath();
    ctx.arc(4, -15, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(97,229,210,0.65)';
    ctx.beginPath();
    ctx.arc(6, -17, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    ctx.fillStyle = '#c3e4da';
    ctx.font = '11px DM Mono';
    ctx.textAlign = 'center';
    ctx.fillText('DIVER', player.x, player.y - 36);
  }
  function updatePlayer(dt, now) {
    const left = keys.ArrowLeft || keys.a || keys.A;
    const right = keys.ArrowRight || keys.d || keys.D;
    const jump = keys[' '] || keys.ArrowUp || keys.w || keys.W;

    player.vx = 0;
    if (left) { player.vx = -PHYSICS.moveSpeed; player.facing = -1; }
    if (right) { player.vx = PHYSICS.moveSpeed; player.facing = 1; }

    if (jump && player.onGround) {
      player.vy = PHYSICS.jumpVelocity;
      player.onGround = false;
    }

    // Underwater gravity
    player.vy += PHYSICS.gravity * dt;
    const prevBottom = player.y + player.h / 2;
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Horizontal boundary collision
    player.x = clamp(player.x, 28, W - 28);
    if (player.y < 80) { player.y = 80; player.vy = 0; }

    // Tile platform collision (Stage 2)
    player.onGround = false;
    const halfW = player.w / 2;
    const halfH = player.h / 2;
    tiles.forEach(t => {
      if (t.cracked) return;
      const withinX = player.x + halfW > t.x && player.x - halfW < t.x + t.w;
      const curBottom = player.y + halfH;
      if (withinX && player.vy >= 0 && prevBottom <= t.y + 12 && curBottom >= t.y) {
        player.y = t.y - halfH;
        player.vy = 0;
        player.onGround = true;
        if (t.age < 0) t.age = now;
      }
    });

    // Seabed floor collision
    if (player.y + halfH >= PHYSICS.floorY) {
      player.y = PHYSICS.floorY - halfH;
      player.vy = 0;
      player.onGround = true;
    }

    // Tide barrier collision
    barriers.forEach(b => {
      const active = Math.floor(now / 1800) % 2 === b.phase;
      if (
        active &&
        player.x + halfW > b.x &&
        player.x - halfW < b.x + b.w &&
        player.y + halfH > b.y &&
        player.y - halfH < b.y + b.h
      ) {
        player = createPlayer(110, 485);
        message = 'Barrier blocked your route';
      }
    });

    player.animTime += dt * (Math.abs(player.vx) > 0 || !player.onGround ? 1.4 : 0.6);
  }
  function drawStageTwo(){
    tiles.forEach(t=>{
      if(t.age>=0){const elapsed=(performance.now()-t.age)/1000;if(elapsed>2)t.cracked=true;}
      ctx.fillStyle=t.cracked?'#12333a':'#16515a';ctx.fillRect(t.x,t.y,t.w,t.h);
      ctx.strokeStyle=t.cracked?palette.coral:'#438d89';ctx.strokeRect(t.x,t.y,t.w,t.h);
      if(t.age>=0&&!t.cracked){ctx.strokeStyle=palette.coral;ctx.beginPath();ctx.moveTo(t.x+10,t.y+10);ctx.lineTo(t.x+35,t.y+28);ctx.lineTo(t.x+55,t.y+12);ctx.stroke();}
    });
    barriers.forEach((b,i)=>{
      const active=Math.floor(performance.now()/1800)%2===b.phase;
      if(active){ctx.fillStyle='#ff826f55';ctx.strokeStyle=palette.coral;ctx.lineWidth=2;ctx.fillRect(b.x,b.y,b.w,b.h);ctx.strokeRect(b.x,b.y,b.w,b.h);
        ctx.fillStyle='#ffd0c5';ctx.font='10px DM Mono';ctx.textAlign='center';ctx.fillText('TIDE BARRIER',b.x+b.w/2,b.y-8);}
    });
    drawPlayer(performance.now() * 0.001);
  }
  function render(){
    drawBackground();
    // currents connecting towers and rotor network
    ctx.strokeStyle='#61e5d233';ctx.lineWidth=2;ctx.setLineDash([4,9]);
    rotors.forEach(r=>towers.forEach(t=>{ctx.beginPath();ctx.moveTo(r.x,r.y);ctx.lineTo(t.x,t.y);ctx.stroke();}));ctx.setLineDash([]);
    towers.forEach((t,i)=>drawTower(t,i,flowValues()[i]));
    rotors.forEach(drawRotor);
    if(stage===2)drawStageTwo();
    ctx.fillStyle='#b6d9d0';ctx.font='11px DM Mono';ctx.textAlign='left';ctx.fillText(stage===1?'INTRODUCTORY SHELF · 2-NODE NETWORK':'ADVANCED SHELF · CRUMBLING TILES + TIDE BARRIERS',24,30);
    ctx.fillStyle='#6d9e9c';ctx.textAlign='right';ctx.fillText('WIND SYNCHRONIZATION ARRAY',W-24,30);
  }
  function loop(now){
    if(!running)return;
    const dt=Math.min((now-last)/1000,.05);last=now;
    updateEnvironment(dt);
    if(stage===2){
      updatePlayer(dt, now);
    }
    render();requestAnimationFrame(loop);
  }
  const keys={};
  window.addEventListener('keydown',e=>{
    keys[e.key]=true;
    const k = e.key.toLowerCase();
    if(k==='r') restartLevel();
    if(k==='p' || e.key==='Escape') togglePause();
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();
  });
  window.addEventListener('keyup',e=>keys[e.key]=false);
  canvas.addEventListener('click',e=>{
    if(!running || paused)return;
    const rect=canvas.getBoundingClientRect(),x=(e.clientX-rect.left)*W/rect.width,y=(e.clientY-rect.top)*H/rect.height;
    let hit=rotors.find(r=>Math.hypot(r.x-x,r.y-y)<40);
    if(hit){hit.angle=(hit.angle+Math.PI/4)%(Math.PI*2);moves++;message='Current angle adjusted';updateHud();checkWin();}
  });
  document.querySelectorAll('.lvl-btn').forEach(btn=>{
    btn.addEventListener('click',()=>{
      const chosen = Number(btn.dataset.level);
      stage = chosen;
      paused = false;
      won = false;
      document.querySelectorAll('.lvl-btn').forEach(b=>b.classList.toggle('active', b===btn));
      setup(chosen);
      running = false;
      render();
    });
  });
  $('startBtn').addEventListener('click',start);
  $('pauseBtn').addEventListener('click',togglePause);
  $('restartBtn').addEventListener('click',restartLevel);
  $('soundBtn').addEventListener('click',()=>{sound=!sound;$('soundBtn').style.color=sound?palette.gold:palette.cyan;});
  setup(1);running=false;render();
})();
