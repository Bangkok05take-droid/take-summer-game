/* 対戦の残り時間の表示（2026-12-17・ユーザー支給 duel_timer_v2 の timer.js をそのまま）。枠の絵は assets/approved/ui/duel_timer.png */
window.DuelTimer = {
  draw(c, plate, seconds) {
    const left = Math.max(0,seconds);
    const total = Math.ceil(left);
    const pad = n => String(n).padStart(2,'0');
    const label = pad(Math.floor(total/60)) + ':' + pad(total%60);
    const urgent = left <= 10;
    const pulse = urgent ? Math.exp(-6*(total-left)) : 0;
    const scale = Math.min(c.canvas.width/1280,c.canvas.height/720);
    c.save();
    c.setTransform(scale,0,0,scale,c.canvas.width/2,48*scale);
    c.scale(1+pulse*.045,1+pulse*.045);
    c.shadowColor = urgent ? '#ff3600' : '#190628';
    c.shadowBlur = (urgent ? 10+12*pulse : 5)*scale;
    c.shadowOffsetY = 3*scale;
    c.drawImage(plate,-166,-53,332,111);
    c.shadowOffsetY=0;
    c.shadowBlur=urgent ? 8*scale : 0;
    const gold = c.createLinearGradient(0,-16,0,17);
    gold.addColorStop(0,'#ffffff');
    gold.addColorStop(.5,urgent?'#ffad48':'#ffedb6');
    gold.addColorStop(1,urgent?'#ff4720':'#ffc353');
    c.fillStyle=gold;
    c.textAlign='center';
    c.textBaseline='alphabetic';
    c.font='bold 43px monospace';
    c.fillText(label,0,15);
    c.restore();
  }
};
