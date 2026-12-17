/* 決戦場の対戦終了演出「タイムアップ」（2026-12-17・ユーザー支給 volcano_timeout_fx / duel_timer_v2 の timeout.js をそのまま）。js/ui/pvp.js から使う */
// t is elapsed real time in seconds. Draw after the battlefield, before the result UI.
window.VolcanoTimeout = (() => {
  const duration = 2.65;
  const clamp = n => Math.max(0, Math.min(1,n));
  let seed = 345;
  function random() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const sparks = Array.from({length:260}, () => ({
    delay: random() ** 2 * 1.6, vx:(random()-.5)*950, vy:120+random()*435,
    radius:1+random()**4*6, life:.48+random()*.93
  }));
  const clouds = Array.from({length:85}, () => ({
    delay:random()*1.28, vx:(random()-.45)*230, vy:75+random()*230, radius:22+random()*54
  }));
  function glow(c,x,y,r,center,edge) {
    const gradient=c.createRadialGradient(x,y,0,x,y,r);
    gradient.addColorStop(0,center);
    gradient.addColorStop(1,edge);
    c.fillStyle=gradient;
    c.fillRect(x-r,y-r,2*r,2*r);
  }
  function draw(c,t,x,y) {
    if (t<0 || t>=duration) return;
    const w=c.canvas.width,h=c.canvas.height;
    const unit=Math.min(w/1280,h/720);
    const fade=clamp((duration-t)/.32);
    c.save();
    c.setTransform(1,0,0,1,0,0);
    c.fillStyle='rgba(25,5,36,'+(.49*clamp(t/.42)*fade)+')';
    c.fillRect(0,0,w,h);
    c.save();
    c.translate(x,y);
    c.scale(unit,unit);
    for (const p of clouds) {
      const a=t-p.delay;
      if(a<=0) continue;
      const r=p.radius*(.25+Math.sqrt(a));
      c.globalAlpha=fade*clamp(a*7)*clamp((2.4-a)*1.3);
      glow(c,p.vx*a,-p.vy*a,r,a<.32?'#ff8329':'#503044','rgba(45,25,55,0)');
    }
    c.globalCompositeOperation='lighter';
    c.globalAlpha=fade*clamp(t*12)*clamp((2.2-t)*1.1);
    glow(c,0,0,210+20*Math.sin(28*t),'#ff9e28','rgba(255,38,0,0)');
    for (const p of sparks) {
      const a=t-.06-p.delay;
      if(a<=0 || a>p.life) continue;
      const px=p.vx*a,py=-p.vy*a+380*a*a;
      if(py>Math.abs(px)*.45+14) continue;
      c.globalAlpha=fade*clamp((p.life-a)*4);
      c.strokeStyle='#ff6015';
      c.lineCap='round';
      c.lineWidth=p.radius;
      c.beginPath();
      c.moveTo(px,py);
      c.lineTo(px-p.vx*.034,py+(p.vy-760*a)*.034);
      c.stroke();
      glow(c,px,py,p.radius*2.4,'#ffffaa','rgba(255,54,0,0)');
    }
    c.restore();
    if(t>=.46) {
      const a=t-.46;
      const scale=a<.15 ? .28+.84*(1-(1-a/.15)**3) : 1+.12*Math.exp(-15*(a-.15))*Math.cos(24*(a-.15));
      c.translate(w/2,h*.545);
      c.scale(scale*unit,scale*unit);
      c.globalAlpha=fade*clamp(a/.08);
      c.transform(1,-.037,-.14,1,0,0);
      c.font='bold 119px "Noto Sans CJK JP","Hiragino Kaku Gothic ProN",sans-serif';
      c.textAlign='center';
      c.textBaseline='middle';
      c.lineJoin='round';
      const word='タイムアップ！';
      const gold=c.createLinearGradient(0,-53,0,54);
      ['#fffdeb','#fff299','#ffc023','#ff7500','#ffdb55'].forEach((color,i)=>gold.addColorStop(i/4,color));
      c.shadowColor='#240523';
      c.shadowBlur=18;
      c.strokeStyle='#230728';
      c.lineWidth=23;
      c.strokeText(word,0,8);
      c.shadowBlur=0;
      c.strokeStyle='#ffca56'; c.lineWidth=15; c.strokeText(word,0,0);
      c.strokeStyle='#4b0e43'; c.lineWidth=11; c.strokeText(word,0,0);
      c.fillStyle=gold; c.fillText(word,0,0);
    }
    c.restore();
  }
  return {draw,duration};
})();
