"use strict";

/* =========================================================
   SIMULADOR DEL CICLE DE L'AIGUA
   Física de l'evaporació, condensació, precipitació,
   infiltració, escorrentia i transpiració.
   ========================================================= */

/* ---------- Tabs ---------- */
const tabBtns = document.querySelectorAll(".tab-btn");
const panels = document.querySelectorAll(".tab-panel");
tabBtns.forEach(btn => {
  btn.addEventListener("click", () => {
    tabBtns.forEach(b => b.classList.remove("active"));
    panels.forEach(p => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.add("active");
  });
});

/* ---------- Canvas ---------- */
const canvas = document.getElementById("cycleCanvas");
const ctx = canvas.getContext("2d");
const W = canvas.width;
const H = canvas.height;

/* ---------- Geometria de l'escenari ---------- */
const SEA_LEVEL = H * 0.72;
const GROUND_LEVEL = H * 0.78;
const MOUNTAIN_PEAK_X = W * 0.78;
const MOUNTAIN_PEAK_Y = H * 0.22;
const CLOUD_BASE = H * 0.22;

/* ---------- Controls ---------- */
const ui = {
  temp:  document.getElementById("temp"),
  hum:   document.getElementById("hum"),
  wind:  document.getElementById("wind"),
  sol:   document.getElementById("sol"),
  speed: document.getElementById("speed"),
  reset: document.getElementById("resetBtn"),
  pause: document.getElementById("pauseBtn"),
};
const out = {
  temp: document.getElementById("tempVal"),
  hum:  document.getElementById("humVal"),
  wind: document.getElementById("windVal"),
  sol:  document.getElementById("solVal"),
  speed:document.getElementById("speedVal"),
  es:   document.getElementById("esVal"),
  ea:   document.getElementById("eaVal"),
  td:   document.getElementById("tdVal"),
  et:   document.getElementById("etVal"),
  lv:   document.getElementById("lvVal"),
  part: document.getElementById("partVal"),
};

let paused = false;
ui.pause.addEventListener("click", () => {
  paused = !paused;
  ui.pause.textContent = paused ? "▶ Continuar" : "⏸ Pausa";
});

/* =========================================================
   FÍSICA — fórmules reals
   ========================================================= */
function esat(T) {
  return 0.6108 * Math.exp((17.27 * T) / (T + 237.3));
}
function dewPoint(T, RH) {
  const ea = esat(T) * RH / 100;
  if (ea <= 0) return -100;
  const alpha = Math.log(ea / 0.6108);
  return (237.3 * alpha) / (17.27 - alpha);
}
function latentHeat(T) {
  return 2500.8 - 2.36 * T + 0.0016 * T * T - 0.00006 * T * T * T;
}
function slopeEs(T) {
  return (4098 * esat(T)) / Math.pow(T + 237.3, 2);
}
function penmanET(T, RH, u, Rn) {
  const D = slopeEs(T);
  const gamma = 0.066;
  const es = esat(T);
  const ea = es * RH / 100;
  const radTerm = (D / (D + gamma)) * 0.408 * Rn;
  const aeroTerm = (gamma / (D + gamma)) * (900 / (T + 273))
                   * u * (es - ea);
  return Math.max(0, radTerm + aeroTerm);
}

/* =========================================================
   PARTÍCULES
   ========================================================= */

/* Factor global per alentir tot el moviment */
const SLOW = 0.45;

class Particle {
  constructor(x, y, state) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.state = state;
    this.life = 0;
    this.size = 2.2;
    this.cloudGrowth = 0;
    /* historial per als rastres */
    this.trail = [];
  }

  update(env, dt) {
    this.life += dt;
    const k = SLOW;

    switch (this.state) {

      case "water": {
        const targetY = SEA_LEVEL + Math.sin(this.life * 1.6 + this.x * 0.05) * 1.5;
        this.y += (targetY - this.y) * 0.04;
        this.x += env.surfaceCurrent * dt * k;
        if (this.x > W - 5) this.x = W - 5;

        if (Math.random() < env.evapProb * dt * 0.6) {
          this.state = "vapor";
          this.vy = (-0.18 - Math.random() * 0.25) * k * 2;
          this.vx = (Math.random() - 0.3) * 0.25 * k * 2;
          this.trail = [];
        }
        break;
      }

      case "transp": {
        this.vy = (-0.25 - Math.random() * 0.2) * k * 2;
        this.vx = env.windVec * 0.4 * k * 2 + (Math.random() - 0.5) * 0.2 * k * 2;
        this.state = "vapor";
        break;
      }

      case "vapor": {
        this.vy += -0.006 * dt * env.buoyancy * k;
        this.vy *= 0.99;
        this.vx += env.windVec * 0.012 * dt * k;
        this.vx *= 0.985;
        this.x += this.vx * dt * 60 * k;
        this.y += this.vy * dt * 60 * k;

        if (this.y < CLOUD_BASE + 25 && env.canCondense) {
          this.state = "cloud";
          this.size = 2.8;
          this.cloudGrowth = 0;
        }
        if (this.y < -10) this.respawn(env);
        if (this.y > SEA_LEVEL - 2) {
          this.state = "water";
        }
        break;
      }

      case "cloud": {
        this.vx = env.windVec * 0.25 * k;
        this.vy = Math.sin(this.life * 0.4) * 0.06;
        this.x += this.vx * dt * 60 * k;
        this.y = CLOUD_BASE + Math.sin(this.x * 0.018 + this.life * 0.5) * 24;
        this.cloudGrowth += dt * env.coalescence * 0.6;

        if (this.cloudGrowth > 5 && Math.random() < 0.012 * env.precipProb) {
          this.state = env.temp < 0 ? "snow" : "rain";
          this.vy = env.temp < 0 ? 0.35 : 0.7;
          this.vx = env.windVec * 0.2 * k;
          this.size = 2.6;
          this.trail = [];
        }
        if (this.x > W + 10) this.x = -10;
        if (this.x < -10) this.x = W + 10;
        break;
      }

      case "rain":
      case "snow": {
        const term = this.state === "rain" ? 1.6 : 0.5;
        this.vy += 0.015 * dt;
        this.vy = Math.min(this.vy, term);
        this.vx = env.windVec * (this.state === "snow" ? 0.4 : 0.18) * k
                  + Math.sin(this.life * 2.5) * 0.03;
        this.x += this.vx * dt * 60 * k;
        this.y += this.vy * dt * 60 * k;

        /* rastre per a la pluja */
        if (this.state === "rain") {
          this.trail.push([this.x, this.y]);
          if (this.trail.length > 5) this.trail.shift();
        }

        const groundY = getGroundY(this.x);
        if (this.y >= groundY) {
          this.y = groundY;
          this.trail = [];
          if (this.x > W * 0.55) {
            if (Math.random() < 0.5) {
              this.state = "infil";
              this.vy = 0.08;
              this.vx = 0;
            } else {
              this.state = "runoff";
              this.vx = -0.35;
              this.vy = 0.03;
            }
          } else {
            this.state = "water";
            this.y = SEA_LEVEL;
          }
        }
        break;
      }

      case "infil": {
        this.vy = 0.04 + Math.random() * 0.025;
        this.vx = -0.025;
        this.x += this.vx * dt * 60 * k;
        this.y += this.vy * dt * 60 * k;
        if (this.y > H - 18) {
          if (Math.random() < 0.004) {
            this.state = "runoff";
            this.x = Math.max(20, this.x - 50);
            this.y = getGroundY(this.x) - 2;
          }
        }
        if (this.y > H + 5) this.respawn(env);
        break;
      }

      case "runoff": {
        const groundY = getGroundY(this.x);
        this.y = groundY - 1;
        const slope = (getGroundY(this.x + 5) - getGroundY(this.x - 5)) / 10;
        this.vx = -0.85 - slope * 3;
        this.x += this.vx * dt * 60 * k;
        if (this.x < W * 0.42) {
          this.state = "water";
          this.x = Math.max(this.x, 10);
          this.y = SEA_LEVEL;
        }
        break;
      }
    }

    if (this.x < -20 || this.x > W + 20 || this.y > H + 20) {
      this.respawn(env);
    }
  }

  respawn(env) {
    this.state = "water";
    this.x = 10 + Math.random() * (W * 0.42 - 20);
    this.y = SEA_LEVEL + Math.random() * 8;
    this.vx = 0;
    this.vy = 0;
    this.cloudGrowth = 0;
    this.trail = [];
  }

  draw(ctx) {
    const colors = {
      water:  "rgba(140, 210, 240, 0.9)",
      vapor:  "rgba(220, 240, 255, 0.45)",
      cloud:  "rgba(255, 255, 255, 0.85)",
      rain:   "rgba(160, 220, 255, 0.95)",
      snow:   "rgba(255, 255, 255, 0.98)",
      infil:  "rgba(120, 180, 220, 0.85)",
      runoff: "rgba(150, 215, 245, 0.95)",
      transp: "rgba(200, 240, 210, 0.6)",
    };

    if (this.state === "rain") {
      /* rastre */
      if (this.trail.length > 1) {
        ctx.strokeStyle = "rgba(160, 220, 255, 0.35)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(this.trail[0][0], this.trail[0][1]);
        for (let i = 1; i < this.trail.length; i++) {
          ctx.lineTo(this.trail[i][0], this.trail[i][1]);
        }
        ctx.stroke();
      }
      ctx.fillStyle = colors.rain;
      ctx.beginPath();
      ctx.ellipse(this.x, this.y, 1.1, 3.2, 0, 0, 2 * Math.PI);
      ctx.fill();
    } else if (this.state === "snow") {
      ctx.fillStyle = colors.snow;
      ctx.beginPath();
      ctx.arc(this.x, this.y, 1.8, 0, 2 * Math.PI);
      ctx.fill();
    } else if (this.state === "cloud") {
      /* glow tou */
      const r = 5 + this.cloudGrowth * 0.45;
      const g = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, r);
      g.addColorStop(0, "rgba(255, 255, 255, 0.85)");
      g.addColorStop(0.6, "rgba(245, 250, 255, 0.55)");
      g.addColorStop(1, "rgba(230, 240, 250, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(this.x, this.y, r, 0, 2 * Math.PI);
      ctx.fill();
    } else if (this.state === "vapor") {
      const g = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, 5);
      g.addColorStop(0, "rgba(220, 240, 255, 0.55)");
      g.addColorStop(1, "rgba(220, 240, 255, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(this.x, this.y, 5, 0, 2 * Math.PI);
      ctx.fill();
    } else {
      ctx.fillStyle = colors[this.state] || "#fff";
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
}

/* =========================================================
   ESCENARI — geometria
   ========================================================= */

function getGroundY(x) {
  if (x < W * 0.42) return SEA_LEVEL;
  if (x < W * 0.46) return GROUND_LEVEL;
  const xn = (x - W * 0.46) / (W * 0.54);
  const peakX = (MOUNTAIN_PEAK_X - W * 0.46) / (W * 0.54);
  let h;
  if (xn < peakX) {
    h = Math.pow(xn / peakX, 1.25);
  } else {
    h = 1 - 0.4 * ((xn - peakX) / (1 - peakX));
  }
  const peakRise = GROUND_LEVEL - MOUNTAIN_PEAK_Y;
  return GROUND_LEVEL - h * peakRise;
}

/* =========================================================
   ESTRELLES (per quan és nit)
   ========================================================= */
const stars = [];
for (let i = 0; i < 80; i++) {
  stars.push({
    x: Math.random() * W,
    y: Math.random() * SEA_LEVEL * 0.7,
    r: Math.random() * 1.2 + 0.3,
    tw: Math.random() * Math.PI * 2,
  });
}

/* =========================================================
   DIBUIX DE L'ESCENARI
   ========================================================= */

function drawScene(env) {
  /* ---------- CEL amb gradient suau ---------- */
  const night = Math.max(0, 1 - env.sol / 400);
  const day = 1 - night;
  const r1 = Math.round(15 + day * 70 + env.warmth * 40);
  const g1 = Math.round(30 + day * 110);
  const b1 = Math.round(60 + day * 130);
  const r2 = Math.round(80 + day * 80 + env.warmth * 60);
  const g2 = Math.round(120 + day * 60);
  const b2 = Math.round(170 + day * 30 - env.warmth * 20);
  const grad = ctx.createLinearGradient(0, 0, 0, SEA_LEVEL);
  grad.addColorStop(0, `rgb(${r1},${g1},${b1})`);
  grad.addColorStop(1, `rgb(${r2},${g2},${b2})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, SEA_LEVEL);

  /* ---------- ESTRELLES si fa nit ---------- */
  if (night > 0.2) {
    for (const s of stars) {
      const tw = 0.6 + 0.4 * Math.sin(env.time * 2 + s.tw);
      ctx.fillStyle = `rgba(255, 250, 220, ${night * tw})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, 2 * Math.PI);
      ctx.fill();
    }
  }

  /* ---------- SOL amb corona ---------- */
  const sunX = W * 0.14;
  const sunY = H * 0.16;
  const sunR = 26 + env.sol * 0.011;
  /* corona externa */
  const corona = ctx.createRadialGradient(sunX, sunY, sunR * 0.4, sunX, sunY, sunR * 4);
  corona.addColorStop(0, `rgba(255, 240, 160, ${0.55 * day})`);
  corona.addColorStop(0.4, `rgba(255, 210, 110, ${0.25 * day})`);
  corona.addColorStop(1, "rgba(255, 200, 80, 0)");
  ctx.fillStyle = corona;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR * 4, 0, 2 * Math.PI);
  ctx.fill();
  /* disc */
  const disc = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR);
  disc.addColorStop(0, "rgba(255, 252, 220, 1)");
  disc.addColorStop(1, "rgba(255, 220, 120, 0.95)");
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, 2 * Math.PI);
  ctx.fill();

  /* ---------- MUNTANYES ---------- */
  /* muntanya llunyana (silueta) */
  ctx.fillStyle = `rgba(60, 80, 100, ${0.5 + day * 0.2})`;
  ctx.beginPath();
  ctx.moveTo(0, SEA_LEVEL);
  ctx.lineTo(W * 0.18, SEA_LEVEL - 60);
  ctx.lineTo(W * 0.28, SEA_LEVEL - 30);
  ctx.lineTo(W * 0.35, SEA_LEVEL - 80);
  ctx.lineTo(W * 0.42, SEA_LEVEL);
  ctx.closePath();
  ctx.fill();

  /* ---------- OCEÀ ---------- */
  const oceanGrad = ctx.createLinearGradient(0, SEA_LEVEL, 0, H);
  oceanGrad.addColorStop(0, "#2a6e9a");
  oceanGrad.addColorStop(0.5, "#1e527a");
  oceanGrad.addColorStop(1, "#0a2a44");
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, SEA_LEVEL, W * 0.44, H - SEA_LEVEL);

  /* reflexos del sol a l'aigua */
  if (day > 0.3) {
    const refX = sunX;
    const refGrad = ctx.createLinearGradient(refX, SEA_LEVEL, refX, H * 0.95);
    refGrad.addColorStop(0, `rgba(255, 240, 180, ${0.35 * day})`);
    refGrad.addColorStop(1, "rgba(255, 240, 180, 0)");
    ctx.fillStyle = refGrad;
    for (let i = 0; i < 8; i++) {
      const yy = SEA_LEVEL + 12 + i * 18;
      const ww = 70 - i * 4;
      const offs = Math.sin(env.time * 1.2 + i * 0.7) * 6;
      ctx.fillRect(refX - ww / 2 + offs, yy, ww, 3);
    }
  }

  /* onades subtils */
  ctx.strokeStyle = `rgba(200, 230, 250, ${0.25 + day * 0.2})`;
  ctx.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    const y = SEA_LEVEL + 8 + i * 16;
    ctx.beginPath();
    for (let x = 0; x < W * 0.44; x += 10) {
      const yy = y + Math.sin((x + env.time * 25) * 0.06) * 1.8;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }

  /* ---------- TERRA amb gradient ---------- */
  const groundGrad = ctx.createLinearGradient(0, MOUNTAIN_PEAK_Y, 0, H);
  groundGrad.addColorStop(0, "#4a6a4a");
  groundGrad.addColorStop(0.5, "#3a5a3a");
  groundGrad.addColorStop(1, "#2a3e2a");
  ctx.fillStyle = groundGrad;
  ctx.beginPath();
  ctx.moveTo(W * 0.42, SEA_LEVEL);
  for (let x = W * 0.42; x <= W; x += 3) {
    ctx.lineTo(x, getGroundY(x));
  }
  ctx.lineTo(W, H);
  ctx.lineTo(W * 0.42, H);
  ctx.closePath();
  ctx.fill();

  /* roca de la part alta */
  const rockGrad = ctx.createLinearGradient(0, MOUNTAIN_PEAK_Y, 0, H * 0.5);
  rockGrad.addColorStop(0, "#7a7a7a");
  rockGrad.addColorStop(1, "#4a4a4a");
  ctx.fillStyle = rockGrad;
  ctx.beginPath();
  ctx.moveTo(W * 0.62, getGroundY(W * 0.62));
  for (let x = W * 0.62; x <= W * 0.92; x += 3) {
    const y = getGroundY(x);
    if (y < H * 0.45) ctx.lineTo(x, y);
    else ctx.lineTo(x, H * 0.45);
  }
  ctx.lineTo(W * 0.92, H * 0.45);
  ctx.lineTo(W * 0.62, H * 0.45);
  ctx.closePath();
  ctx.fill();

  /* neu al cim */
  if (env.temp < 10) {
    const snowAmount = Math.min(1, (10 - env.temp) / 15);
    ctx.fillStyle = `rgba(255, 255, 255, ${0.7 + snowAmount * 0.3})`;
    ctx.beginPath();
    ctx.moveTo(W * 0.7, getGroundY(W * 0.7));
    for (let x = W * 0.7; x <= W * 0.86; x += 2) {
      const y = getGroundY(x);
      if (y < H * 0.32) {
        const dip = Math.sin(x * 0.08) * 2;
        ctx.lineTo(x, y - 1 + dip);
      }
    }
    ctx.lineTo(W * 0.86, H * 0.32);
    ctx.lineTo(W * 0.7, H * 0.32);
    ctx.closePath();
    ctx.fill();
  }

  /* ---------- RIU ---------- */
  ctx.strokeStyle = "rgba(120, 200, 240, 0.9)";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(W * 0.72, getGroundY(W * 0.72) + 5);
  ctx.bezierCurveTo(
    W * 0.65, GROUND_LEVEL - 50,
    W * 0.55, GROUND_LEVEL - 20,
    W * 0.43, SEA_LEVEL - 2
  );
  ctx.stroke();
  /* contorn del riu */
  ctx.strokeStyle = "rgba(80, 160, 200, 0.5)";
  ctx.lineWidth = 7;
  ctx.globalCompositeOperation = "destination-over";
  ctx.beginPath();
  ctx.moveTo(W * 0.72, getGroundY(W * 0.72) + 5);
  ctx.bezierCurveTo(
    W * 0.65, GROUND_LEVEL - 50,
    W * 0.55, GROUND_LEVEL - 20,
    W * 0.43, SEA_LEVEL - 2
  );
  ctx.stroke();
  ctx.globalCompositeOperation = "source-over";

  /* ---------- AQÜÍFER ---------- */
  const aqGrad = ctx.createLinearGradient(0, H - 30, 0, H);
  aqGrad.addColorStop(0, "rgba(100, 160, 200, 0.45)");
  aqGrad.addColorStop(1, "rgba(60, 110, 150, 0.6)");
  ctx.fillStyle = aqGrad;
  ctx.beginPath();
  ctx.moveTo(W * 0.42, H - 22);
  for (let x = W * 0.42; x <= W; x += 8) {
    ctx.lineTo(x, H - 22 + Math.sin(x * 0.04) * 2);
  }
  ctx.lineTo(W, H);
  ctx.lineTo(W * 0.42, H);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(150, 210, 245, 0.6)";
  ctx.setLineDash([5, 5]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(W * 0.42, H - 22);
  ctx.lineTo(W, H - 22);
  ctx.stroke();
  ctx.setLineDash([]);

  /* ---------- ARBRES ---------- */
  for (const tree of trees) {
    drawTree(tree.x, tree.y, tree.size, tree.seed);
  }

  /* ---------- ETIQUETES ---------- */
  ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
  ctx.font = "11px -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText("OCEÀ", W * 0.18, SEA_LEVEL + 50);
  ctx.fillText("AQÜÍFER", W * 0.72, H - 7);
  ctx.fillText("☁ CONDENSACIÓ", W * 0.36, CLOUD_BASE - 14);
  ctx.fillText("☀ EVAPORACIÓ", W * 0.05, SEA_LEVEL - 8);
  ctx.fillText("PRECIPITACIÓ", W * 0.6, CLOUD_BASE + 70);
  ctx.fillText("🌳 TRANSPIRACIÓ", W * 0.48, GROUND_LEVEL - 70);
  ctx.fillText("ESCORRENTIA", W * 0.43, GROUND_LEVEL - 12);
  ctx.fillText("INFILTRACIÓ ↓", W * 0.78, GROUND_LEVEL - 6);
}

/* ---------- ARBRES ---------- */
const trees = [];
function initTrees() {
  trees.length = 0;
  const xs = [0.48, 0.52, 0.56, 0.6, 0.65, 0.7];
  for (const xn of xs) {
    const x = W * xn;
    const y = getGroundY(x);
    if (y < SEA_LEVEL - 5) {
      trees.push({
        x, y,
        size: 13 + Math.random() * 7,
        seed: Math.random() * 1000,
      });
    }
  }
}

function drawTree(x, y, s, seed) {
  /* ombra */
  ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
  ctx.beginPath();
  ctx.ellipse(x, y + 1, s * 0.7, 2, 0, 0, 2 * Math.PI);
  ctx.fill();
  /* tronc amb gradient */
  const trGrad = ctx.createLinearGradient(x - 2, 0, x + 2, 0);
  trGrad.addColorStop(0, "#3a2510");
  trGrad.addColorStop(0.5, "#6a4520");
  trGrad.addColorStop(1, "#3a2510");
  ctx.fillStyle = trGrad;
  ctx.fillRect(x - 1.5, y - s * 0.9, 3, s * 0.9);

  /* copa - múltiples blobs */
  const cy = y - s;
  ctx.fillStyle = "#2e6e2e";
  ctx.beginPath();
  ctx.arc(x, cy, s * 0.75, 0, 2 * Math.PI);
  ctx.arc(x - s * 0.5, cy + 3, s * 0.55, 0, 2 * Math.PI);
  ctx.arc(x + s * 0.5, cy + 3, s * 0.55, 0, 2 * Math.PI);
  ctx.arc(x, cy - s * 0.3, s * 0.5, 0, 2 * Math.PI);
  ctx.fill();
  /* il·luminació */
  ctx.fillStyle = "rgba(120, 200, 100, 0.5)";
  ctx.beginPath();
  ctx.arc(x - s * 0.3, cy - s * 0.2, s * 0.35, 0, 2 * Math.PI);
  ctx.fill();
}

/* =========================================================
   ENTORN — paràmetres ambientals
   ========================================================= */

function computeEnv() {
  const T = +ui.temp.value;
  const RH = +ui.hum.value;
  const u = +ui.wind.value;
  const sol = +ui.sol.value;

  const es = esat(T);
  const ea = es * RH / 100;
  const Td = dewPoint(T, RH);
  const Lv = latentHeat(T);
  const Rn = sol * 0.0864 * 0.65;
  const ET = penmanET(T, RH, u, Rn);

  const evapProb = Math.max(0, ET * 0.0008
                              + (es - ea) * 0.02
                              + u * 0.0008
                              + Math.max(0, sol - 200) * 0.00002);

  const canCondense = RH > 40 || T < 15;
  const coalescence = 0.3 + RH / 200 + (sol > 800 ? 0.3 : 0);
  const precipProb = (RH / 100) * (0.5 + Math.max(0, (15 - T) / 30));
  const buoyancy = 0.5 + (T + 10) / 50 + sol / 2000;
  const windVec = u * 0.15;
  const surfaceCurrent = u * 0.05;
  const warmth = Math.min(1, Math.max(0, (T - 5) / 30));

  return {
    temp: T, RH, u, sol,
    es, ea, Td, Lv, ET, Rn,
    evapProb, canCondense, coalescence, precipProb,
    buoyancy, windVec, surfaceCurrent, warmth,
    time: 0,
  };
}

/* =========================================================
   LOOP PRINCIPAL
   ========================================================= */

const N_PARTICLES = 220;
let particles = [];
let env = computeEnv();
let lastT = performance.now();

function init() {
  particles = [];
  for (let i = 0; i < N_PARTICLES; i++) {
    const p = new Particle(0, 0, "water");
    p.respawn(env);
    particles.push(p);
  }
  initTrees();
}

function updateUI() {
  out.temp.textContent = ui.temp.value;
  out.hum.textContent = ui.hum.value;
  out.wind.textContent = ui.wind.value;
  out.sol.textContent = ui.sol.value;
  out.speed.textContent = (+ui.speed.value).toFixed(1);
  out.es.textContent = env.es.toFixed(2);
  out.ea.textContent = env.ea.toFixed(2);
  out.td.textContent = env.Td.toFixed(1);
  out.et.textContent = env.ET.toFixed(2);
  out.lv.textContent = env.Lv.toFixed(0);
  out.part.textContent = particles.length;
}

function emitTranspiration(dt) {
  for (const tree of trees) {
    if (Math.random() < 0.012 * env.evapProb * 50 * dt) {
      const p = particles.find(p => p.state === "water" && Math.random() < 0.1);
      if (p) {
        p.x = tree.x + (Math.random() - 0.5) * 6;
        p.y = tree.y - tree.size - 2;
        p.state = "transp";
        p.vx = 0;
        p.vy = -0.2;
      }
    }
  }
}

function loop(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000) * (+ui.speed.value);
  lastT = t;

  if (!paused) {
    env = computeEnv();
    env.time = t / 1000;

    drawScene(env);

    emitTranspiration(dt);

    for (const p of particles) p.update(env, dt * 60);
    for (const p of particles) p.draw(ctx);

    updateUI();
  }

  requestAnimationFrame(loop);
}

[ui.temp, ui.hum, ui.wind, ui.sol, ui.speed].forEach(el => {
  el.addEventListener("input", () => updateUI());
});

ui.reset.addEventListener("click", () => {
  ui.temp.value = 20;
  ui.hum.value = 60;
  ui.wind.value = 3;
  ui.sol.value = 800;
  ui.speed.value = 0.4;
  init();
  updateUI();
});

init();
updateUI();
requestAnimationFrame(loop);
