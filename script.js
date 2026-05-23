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
const SEA_LEVEL = H * 0.72;           // y del nivell del mar
const GROUND_LEVEL = H * 0.78;        // y de la línia de costa al terra
const MOUNTAIN_PEAK_X = W * 0.78;
const MOUNTAIN_PEAK_Y = H * 0.22;
const CLOUD_BASE = H * 0.18;          // altura on es formen els núvols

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

/* Pressió de vapor de saturació (Magnus-Tetens), kPa */
function esat(T) {
  return 0.6108 * Math.exp((17.27 * T) / (T + 237.3));
}

/* Punt de rosada, °C */
function dewPoint(T, RH) {
  const ea = esat(T) * RH / 100;
  if (ea <= 0) return -100;
  const alpha = Math.log(ea / 0.6108);
  return (237.3 * alpha) / (17.27 - alpha);
}

/* Calor latent de vaporització, kJ/kg */
function latentHeat(T) {
  return 2500.8 - 2.36 * T + 0.0016 * T * T - 0.00006 * T * T * T;
}

/* Pendent de la corba e_s(T), kPa/°C */
function slopeEs(T) {
  return (4098 * esat(T)) / Math.pow(T + 237.3, 2);
}

/* Evapotranspiració de referència (Penman simplificada), mm/dia
   Rn en MJ/m²/dia, u en m/s. */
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
   estats: 'water' (oceà/riu), 'vapor', 'cloud', 'rain', 'snow',
           'infil' (sòl), 'runoff', 'transp'
   ========================================================= */

class Particle {
  constructor(x, y, state) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.state = state;
    this.life = 0;
    this.size = 2.2;
    this.cloudGrowth = 0;  // creixement dins el núvol
  }

  update(env, dt) {
    this.life += dt;

    switch (this.state) {

      case "water": {
        // Flotació suau a la superfície de l'oceà
        const targetY = SEA_LEVEL + Math.sin(this.life * 2 + this.x * 0.05) * 1.5;
        this.y += (targetY - this.y) * 0.05;
        this.x += env.surfaceCurrent * dt;
        if (this.x > W - 5) this.x = W - 5;

        // Probabilitat d'evaporar-se: depèn de T, RH, vent, radiació
        if (Math.random() < env.evapProb * dt) {
          this.state = "vapor";
          this.vy = -0.3 - Math.random() * 0.4;
          this.vx = (Math.random() - 0.3) * 0.4;
        }
        break;
      }

      case "transp": {
        // Vapor emès per fulles d'arbres
        this.vy = -0.4 - Math.random() * 0.3;
        this.vx = env.windVec * 0.6 + (Math.random() - 0.5) * 0.3;
        this.state = "vapor";
        break;
      }

      case "vapor": {
        // Puja per flotabilitat tèrmica + arrossegament del vent
        this.vy += -0.015 * dt * env.buoyancy;
        this.vy *= 0.99;
        this.vx += env.windVec * 0.02 * dt;
        this.vx *= 0.98;
        this.x += this.vx * dt * 60;
        this.y += this.vy * dt * 60;

        // Quan arriba al nivell de condensació i hi ha prou HR → núvol
        if (this.y < CLOUD_BASE + 20 && env.canCondense) {
          this.state = "cloud";
          this.size = 2.8;
          this.cloudGrowth = 0;
        }
        // Si surt per dalt sense condensar, recicla
        if (this.y < -10) this.respawn(env);
        // Si torna a baixar (poca flotabilitat) i toca l'oceà
        if (this.y > SEA_LEVEL - 2) {
          this.state = "water";
        }
        break;
      }

      case "cloud": {
        // Movent-se amb el vent dins el núvol
        this.vx = env.windVec * 0.4;
        this.vy = Math.sin(this.life * 0.5) * 0.1;
        this.x += this.vx * dt * 60;
        this.y += this.vy * dt * 60;
        this.y = CLOUD_BASE + Math.sin(this.x * 0.02 + this.life) * 22;
        this.cloudGrowth += dt * env.coalescence;

        // Creixement → precipitació
        if (this.cloudGrowth > 4 && Math.random() < 0.02 * env.precipProb) {
          this.state = env.temp < 0 ? "snow" : "rain";
          this.vy = env.temp < 0 ? 0.6 : 1.2;
          this.vx = env.windVec * 0.3;
          this.size = 2.6;
        }
        // Sortida pels costats
        if (this.x > W + 10) this.x = -10;
        if (this.x < -10) this.x = W + 10;
        break;
      }

      case "rain":
      case "snow": {
        // Caiguda (Stokes-like) amb vent
        const term = this.state === "rain" ? 2.8 : 0.9;
        this.vy += 0.03 * dt;
        this.vy = Math.min(this.vy, term);
        this.vx = env.windVec * (this.state === "snow" ? 0.6 : 0.25)
                  + Math.sin(this.life * 3) * 0.05;
        this.x += this.vx * dt * 60;
        this.y += this.vy * dt * 60;

        const groundY = getGroundY(this.x);
        if (this.y >= groundY) {
          this.y = groundY;
          // Decideix: infiltració, escorrentia, oceà, vegetació
          if (this.x > W * 0.55) {
            // Sòl: probabilitat depenent de la textura (model simple)
            if (Math.random() < 0.5) {
              this.state = "infil";
              this.vy = 0.15;
              this.vx = 0;
            } else {
              this.state = "runoff";
              this.vx = -0.6;
              this.vy = 0.05;
            }
          } else {
            this.state = "water";  // cau directe al mar
            this.y = SEA_LEVEL;
          }
        }
        break;
      }

      case "infil": {
        // Aigua filtrant-se cap a l'aqüífer (Darcy: velocitat baixa)
        this.vy = 0.08 + Math.random() * 0.05;
        this.vx = -0.05;  // lleu deriva cap al riu
        this.x += this.vx * dt * 60;
        this.y += this.vy * dt * 60;
        if (this.y > H - 18) {
          // Arribada al nivell freàtic → reapareix al riu (flux base)
          if (Math.random() < 0.005) {
            this.state = "runoff";
            this.x = Math.max(20, this.x - 50);
            this.y = getGroundY(this.x) - 2;
          }
        }
        if (this.y > H + 5) this.respawn(env);
        break;
      }

      case "runoff": {
        // Escorrentia superficial seguint el pendent (Manning simplificat)
        const groundY = getGroundY(this.x);
        this.y = groundY - 1;
        // Velocitat proporcional al pendent
        const slope = (getGroundY(this.x + 5) - getGroundY(this.x - 5)) / 10;
        this.vx = -1.6 - slope * 6;
        this.x += this.vx * dt * 60;
        if (this.x < W * 0.42) {
          // Entra al riu, després al mar
          this.state = "water";
          this.x = Math.max(this.x, 10);
          this.y = SEA_LEVEL;
        }
        break;
      }
    }

    // Re-spawn si surt de la pantalla
    if (this.x < -20 || this.x > W + 20 || this.y > H + 20) {
      this.respawn(env);
    }
  }

  respawn(env) {
    // Genera al mar (la gran majoria d'evaporació és oceànica)
    this.state = "water";
    this.x = 10 + Math.random() * (W * 0.42 - 20);
    this.y = SEA_LEVEL + Math.random() * 8;
    this.vx = 0;
    this.vy = 0;
    this.cloudGrowth = 0;
  }

  draw(ctx) {
    const colors = {
      water:  "rgba(100, 180, 230, 0.85)",
      vapor:  "rgba(200, 230, 250, 0.55)",
      cloud:  "rgba(240, 248, 255, 0.9)",
      rain:   "rgba(120, 200, 255, 0.95)",
      snow:   "rgba(255, 255, 255, 0.95)",
      infil:  "rgba(100, 160, 210, 0.8)",
      runoff: "rgba(120, 200, 240, 0.95)",
      transp: "rgba(180, 230, 200, 0.7)",
    };
    ctx.fillStyle = colors[this.state] || "#fff";

    if (this.state === "rain") {
      // Gota allargada
      ctx.beginPath();
      ctx.ellipse(this.x, this.y, 1.2, 3.5, 0, 0, 2 * Math.PI);
      ctx.fill();
    } else if (this.state === "snow") {
      ctx.beginPath();
      ctx.arc(this.x, this.y, 1.8, 0, 2 * Math.PI);
      ctx.fill();
    } else if (this.state === "cloud") {
      ctx.beginPath();
      ctx.arc(this.x, this.y, 4 + this.cloudGrowth * 0.4, 0, 2 * Math.PI);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
}

/* =========================================================
   ESCENARI — funcions de forma del terreny
   ========================================================= */

/* Retorna l'altura del terra a una x donada */
function getGroundY(x) {
  if (x < W * 0.42) return SEA_LEVEL;       // mar
  if (x < W * 0.46) return GROUND_LEVEL;    // platja
  // Vessant fins al cim a x≈0.78W i baixada
  const xn = (x - W * 0.46) / (W * 0.54);
  // Funció de muntanya: pujada fins a pic i baixada lleugera
  const peakX = (MOUNTAIN_PEAK_X - W * 0.46) / (W * 0.54);
  let h;
  if (xn < peakX) {
    h = (xn / peakX);
    h = Math.pow(h, 1.2);
  } else {
    h = 1 - 0.4 * ((xn - peakX) / (1 - peakX));
  }
  const peakRise = GROUND_LEVEL - MOUNTAIN_PEAK_Y;
  return GROUND_LEVEL - h * peakRise;
}

/* =========================================================
   DIBUIX DE L'ESCENARI
   ========================================================= */

function drawScene(env) {
  // Cel: tint depèn de l'hora/temperatura
  const skyTop = env.sol > 600
    ? `rgb(${20 + env.warmth*30}, ${50 + env.warmth*30}, ${100 - env.warmth*20})`
    : `rgb(20, 40, 70)`;
  const skyBot = `rgb(${100 + env.warmth*40}, ${160}, ${200 - env.warmth*20})`;
  const grad = ctx.createLinearGradient(0, 0, 0, SEA_LEVEL);
  grad.addColorStop(0, skyTop);
  grad.addColorStop(1, skyBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, SEA_LEVEL);

  // Sol
  const sunX = W * 0.15;
  const sunY = H * 0.15;
  const sunR = 28 + env.sol * 0.012;
  const sunGrad = ctx.createRadialGradient(sunX, sunY, 5, sunX, sunY, sunR * 2.5);
  sunGrad.addColorStop(0, "rgba(255, 235, 130, 1)");
  sunGrad.addColorStop(0.3, "rgba(255, 200, 80, 0.6)");
  sunGrad.addColorStop(1, "rgba(255, 180, 60, 0)");
  ctx.fillStyle = sunGrad;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR * 2.5, 0, 2 * Math.PI);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 240, 160, 1)";
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, 2 * Math.PI);
  ctx.fill();

  // Fletxes de radiació solar (intensitat)
  if (env.sol > 200) {
    ctx.strokeStyle = `rgba(255, 220, 120, ${env.sol / 1500})`;
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) {
      const ang = -Math.PI / 2 + i * 0.5 + 0.3;
      ctx.beginPath();
      ctx.moveTo(sunX + Math.cos(ang) * sunR,
                 sunY + Math.sin(ang) * sunR);
      ctx.lineTo(sunX + Math.cos(ang) * sunR * 3,
                 sunY + Math.sin(ang) * sunR * 3);
      ctx.stroke();
    }
  }

  // Oceà
  const oceanGrad = ctx.createLinearGradient(0, SEA_LEVEL, 0, H);
  oceanGrad.addColorStop(0, "#1e5a85");
  oceanGrad.addColorStop(1, "#0a2e4a");
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, SEA_LEVEL, W * 0.44, H - SEA_LEVEL);

  // Onades
  ctx.strokeStyle = "rgba(180, 220, 245, 0.5)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    const y = SEA_LEVEL + 10 + i * 18;
    ctx.beginPath();
    for (let x = 0; x < W * 0.44; x += 12) {
      const yy = y + Math.sin((x + env.time * 30) * 0.08) * 2;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }

  // Terra / muntanya — siluetes per capes
  ctx.fillStyle = "#3a5a3a";
  ctx.beginPath();
  ctx.moveTo(W * 0.42, SEA_LEVEL);
  for (let x = W * 0.42; x <= W; x += 4) {
    ctx.lineTo(x, getGroundY(x));
  }
  ctx.lineTo(W, H);
  ctx.lineTo(W * 0.42, H);
  ctx.closePath();
  ctx.fill();

  // Roca a la part alta de la muntanya
  ctx.fillStyle = "#5a5a5a";
  ctx.beginPath();
  ctx.moveTo(W * 0.62, getGroundY(W * 0.62));
  for (let x = W * 0.62; x <= W * 0.92; x += 4) {
    const y = getGroundY(x);
    if (y < H * 0.45) ctx.lineTo(x, y);
    else ctx.lineTo(x, H * 0.45);
  }
  ctx.lineTo(W * 0.92, H * 0.45);
  ctx.lineTo(W * 0.62, H * 0.45);
  ctx.closePath();
  ctx.fill();

  // Neu al cim
  if (env.temp < 10) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.beginPath();
    ctx.moveTo(W * 0.72, getGroundY(W * 0.72));
    for (let x = W * 0.72; x <= W * 0.84; x += 3) {
      const y = getGroundY(x);
      if (y < H * 0.30) ctx.lineTo(x, y - 1);
    }
    ctx.lineTo(W * 0.84, H * 0.30);
    ctx.lineTo(W * 0.72, H * 0.30);
    ctx.closePath();
    ctx.fill();
  }

  // Riu baixant de la muntanya cap al mar
  ctx.strokeStyle = "#5fb8e8";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(W * 0.72, getGroundY(W * 0.72) + 5);
  ctx.quadraticCurveTo(W * 0.6, GROUND_LEVEL - 30,
                        W * 0.48, GROUND_LEVEL - 4);
  ctx.lineTo(W * 0.42, SEA_LEVEL);
  ctx.stroke();

  // Aqüífer (capa subterrània)
  ctx.fillStyle = "rgba(80, 130, 170, 0.35)";
  ctx.beginPath();
  ctx.moveTo(W * 0.42, H - 20);
  ctx.lineTo(W, H - 20);
  ctx.lineTo(W, H);
  ctx.lineTo(W * 0.42, H);
  ctx.closePath();
  ctx.fill();

  // Línia freàtica
  ctx.strokeStyle = "rgba(140, 200, 240, 0.5)";
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(W * 0.42, H - 20);
  ctx.lineTo(W, H - 20);
  ctx.stroke();
  ctx.setLineDash([]);

  // Vegetació: arbres
  for (const tree of trees) {
    drawTree(tree.x, tree.y, tree.size);
  }

  // Etiquetes
  ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  ctx.font = "12px sans-serif";
  ctx.fillText("OCEÀ", W * 0.18, SEA_LEVEL + 50);
  ctx.fillText("AQÜÍFER", W * 0.7, H - 6);
  ctx.fillText("CONDENSACIÓ →  NÚVOLS", W * 0.35, CLOUD_BASE - 10);
  ctx.fillText("☀ EVAPORACIÓ", W * 0.05, SEA_LEVEL - 6);
  ctx.fillText("PRECIPITACIÓ", W * 0.6, CLOUD_BASE + 60);
  ctx.fillText("🌳 TRANSPIRACIÓ", W * 0.5, GROUND_LEVEL - 60);
  ctx.fillText("ESCORRENTIA", W * 0.43, GROUND_LEVEL - 10);
  ctx.fillText("INFILTRACIÓ ↓", W * 0.78, GROUND_LEVEL - 4);
}

/* ---------- Arbres ---------- */
const trees = [];
function initTrees() {
  trees.length = 0;
  const xs = [0.48, 0.52, 0.56, 0.6, 0.65, 0.7];
  for (const xn of xs) {
    const x = W * xn;
    const y = getGroundY(x);
    if (y < SEA_LEVEL - 5) {
      trees.push({ x, y, size: 12 + Math.random() * 8 });
    }
  }
}

function drawTree(x, y, s) {
  // Tronc
  ctx.fillStyle = "#5a3a1a";
  ctx.fillRect(x - 1.5, y - s, 3, s);
  // Copa
  ctx.fillStyle = "#2e7d32";
  ctx.beginPath();
  ctx.arc(x, y - s, s * 0.7, 0, 2 * Math.PI);
  ctx.fill();
  ctx.fillStyle = "#388e3c";
  ctx.beginPath();
  ctx.arc(x - s * 0.4, y - s + 2, s * 0.5, 0, 2 * Math.PI);
  ctx.arc(x + s * 0.4, y - s + 2, s * 0.5, 0, 2 * Math.PI);
  ctx.fill();
}

/* =========================================================
   ENTORN — paràmetres ambientals derivats dels controls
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
  // Radiació neta diària MJ/m²/dia ≈ sol(W/m²) * 0.0864 * 0.7
  const Rn = sol * 0.0864 * 0.65;
  const ET = penmanET(T, RH, u, Rn);

  // Probabilitat d'evaporació de cada partícula d'aigua per pas
  // Escalat heurístic per a la simulació visual
  const evapProb = Math.max(0, ET * 0.0008
                              + (es - ea) * 0.02
                              + u * 0.0008
                              + Math.max(0, sol - 200) * 0.00002);

  // Pot condensar si HR alta o T baixa als núvols
  const canCondense = RH > 40 || T < 15;

  // Coalescència (creixement de gota dins el núvol)
  const coalescence = 0.3 + RH / 200 + (sol > 800 ? 0.3 : 0);

  // Probabilitat de precipitar
  const precipProb = (RH / 100) * (0.5 + Math.max(0, (15 - T) / 30));

  // Flotabilitat tèrmica: més calor → més empenta cap amunt
  const buoyancy = 0.5 + (T + 10) / 50 + sol / 2000;

  // Vent (positiu = cap a la dreta, cap a les muntanyes)
  const windVec = u * 0.15;

  // Corrent superficial de l'oceà
  const surfaceCurrent = u * 0.05;

  // "Calidesa" de la llum del cel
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
  // Probabilitat que un arbre emeti una partícula de vapor (transpiració)
  for (const tree of trees) {
    if (Math.random() < 0.02 * env.evapProb * 50 * dt) {
      // Reutilitza una partícula que estigui al mar
      const p = particles.find(p => p.state === "water" && Math.random() < 0.1);
      if (p) {
        p.x = tree.x + (Math.random() - 0.5) * 6;
        p.y = tree.y - tree.size - 2;
        p.state = "transp";
        p.vx = 0;
        p.vy = -0.4;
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

/* Controls events */
[ui.temp, ui.hum, ui.wind, ui.sol, ui.speed].forEach(el => {
  el.addEventListener("input", () => updateUI());
});

ui.reset.addEventListener("click", () => {
  ui.temp.value = 20;
  ui.hum.value = 60;
  ui.wind.value = 3;
  ui.sol.value = 800;
  ui.speed.value = 1;
  init();
  updateUI();
});

/* Arrencada */
init();
updateUI();
requestAnimationFrame(loop);
