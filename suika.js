(() => {
  const canvas = document.querySelector("#suika-canvas");
  const nextCanvas = document.querySelector("#suika-next");
  if (!canvas || !nextCanvas) return;

  const ctx = canvas.getContext("2d");
  const nextCtx = nextCanvas.getContext("2d");

  const scoreEl = document.querySelector("#suika-score");
  const bestEl = document.querySelector("#suika-best");
  const finalScoreEl = document.querySelector("#suika-final-score");
  const gameOverEl = document.querySelector("#suika-gameover");
  const retryBtn = document.querySelector("#suika-retry");
  const restartBtn = document.querySelector("#suika-restart");
  const evoListEl = document.querySelector("#suika-evo-list");

  const GAME_W = 360;
  const GAME_H = 500;
  const NEXT_SIZE = 68;
  const DROP_Y = 38;
  const DANGER_Y = 86;
  const GRAVITY = 1550;
  const SUBSTEPS = 6;
  const DROP_COOLDOWN = 0.42;
  const OVERFLOW_LIMIT = 1.8;
  const BEST_KEY = "diiwoo-suika-best";

  const FRUITS = [
    { name: "체리", r: 15, color: "#e84855", shade: "#c93240", score: 1, kind: "cherry" },
    { name: "딸기", r: 21, color: "#ff6b7a", shade: "#e04c5c", score: 3, kind: "strawberry" },
    { name: "포도", r: 27, color: "#8b5cf6", shade: "#6d3fd6", score: 6, kind: "grape" },
    { name: "한라봉", r: 33, color: "#ffa23a", shade: "#e07e18", score: 10, kind: "dekopon" },
    { name: "감", r: 40, color: "#f97316", shade: "#d45506", score: 15, kind: "persimmon" },
    { name: "사과", r: 48, color: "#ef4444", shade: "#c82828", score: 21, kind: "apple" },
    { name: "배", r: 56, color: "#e6d267", shade: "#c7b044", score: 28, kind: "pear" },
    { name: "복숭아", r: 65, color: "#ffadc4", shade: "#eb83a2", score: 36, kind: "peach" },
    { name: "파인애플", r: 75, color: "#facc15", shade: "#d9a508", score: 45, kind: "pineapple" },
    { name: "멜론", r: 86, color: "#9be15d", shade: "#76bd3b", score: 55, kind: "melon" },
    { name: "수박", r: 98, color: "#2f9e44", shade: "#1f7a31", score: 66, kind: "watermelon" },
  ];

  const INK = "#1b2a41";

  function setupHiDPI(el, context, w, h) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = Math.round(w * dpr);
    el.height = Math.round(h * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setupHiDPI(canvas, ctx, GAME_W, GAME_H);
  setupHiDPI(nextCanvas, nextCtx, NEXT_SIZE, NEXT_SIZE);

  // Build evolution list badges once
  if (evoListEl) {
    evoListEl.innerHTML = "";
    FRUITS.forEach((f) => {
      const li = document.createElement("li");
      li.className = "suika-evo-item";
      const dot = document.createElement("span");
      dot.className = "suika-evo-dot";
      dot.style.background = f.color;
      li.appendChild(dot);
      li.appendChild(document.createTextNode(f.name));
      evoListEl.appendChild(li);
    });
  }

  function loadBest() {
    try {
      const raw = window.localStorage.getItem(BEST_KEY);
      const val = Number(raw);
      return Number.isFinite(val) && val > 0 ? val : 0;
    } catch {
      return 0;
    }
  }

  function saveBest(val) {
    try {
      window.localStorage.setItem(BEST_KEY, String(val));
    } catch {
      // ignore storage errors
    }
  }

  let nextId = 1;
  let fruits = [];
  let particles = [];
  let popups = [];
  let score = 0;
  let bestScore = loadBest();
  let currentTier = randomSpawnTier();
  let nextTier = randomSpawnTier();
  let aimX = GAME_W / 2;
  let cooldown = 0;
  let overflowTimer = 0;
  let gameOver = false;
  let isActive = false;
  let rafId = null;
  let lastTime = 0;
  let pulseTime = 0;

  const heldKeys = new Set();

  function randomSpawnTier() {
    return Math.floor(Math.random() * 5);
  }

  function clampAim(x, tier = currentTier) {
    const pad = FRUITS[tier].r + 4;
    return Math.max(pad, Math.min(GAME_W - pad, x));
  }

  function updateScoreUI() {
    if (scoreEl) scoreEl.textContent = String(score);
    if (bestEl) bestEl.textContent = String(bestScore);
  }

  function addScore(points, x, y, color = "#23538a") {
    score += points;
    if (score > bestScore) {
      bestScore = score;
      saveBest(bestScore);
    }
    updateScoreUI();
    popups.push({
      x,
      y,
      text: `+${points}`,
      life: 0.75,
      maxLife: 0.75,
      color,
    });
  }

  function spawnBurst(x, y, color, count = 12, speed = 170) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = speed * (0.45 + Math.random() * 0.75);
      particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 45,
        r: 3 + Math.random() * 4.5,
        color,
        life: 0.42 + Math.random() * 0.28,
        maxLife: 0.7,
      });
    }
  }

  function createFruit(tier, x, y, opts = {}) {
    const r = FRUITS[tier].r;
    return {
      id: nextId++,
      tier,
      x: Math.max(r, Math.min(GAME_W - r, x)),
      y: Math.min(GAME_H - r, y),
      vx: opts.vx ?? 0,
      vy: opts.vy ?? 0,
      angle: opts.angle ?? 0,
      omega: opts.omega ?? 0,
      age: opts.age ?? 0,
      scale: opts.scale ?? 1,
    };
  }

  function dropFruit() {
    if (!isActive || gameOver || cooldown > 0) return;
    const x = clampAim(aimX, currentTier);
    const f = createFruit(currentTier, x, DROP_Y, { vy: 40 });
    fruits.push(f);
    currentTier = nextTier;
    nextTier = randomSpawnTier();
    aimX = clampAim(aimX, currentTier);
    cooldown = DROP_COOLDOWN;
    drawNext();
  }

  function resetGame() {
    fruits = [];
    particles = [];
    popups = [];
    score = 0;
    currentTier = randomSpawnTier();
    nextTier = randomSpawnTier();
    aimX = clampAim(GAME_W / 2, currentTier);
    cooldown = 0.12;
    overflowTimer = 0;
    gameOver = false;
    heldKeys.clear();
    if (gameOverEl) gameOverEl.hidden = true;
    updateScoreUI();
    drawNext();
    draw();
  }

  function stepPhysics(dt) {
    pulseTime += dt;

    if (!gameOver) {
      if (cooldown > 0) cooldown = Math.max(0, cooldown - dt);
      let moveDir = 0;
      if (heldKeys.has("KeyA")) moveDir -= 1;
      if (heldKeys.has("KeyD")) moveDir += 1;
      if (moveDir !== 0) {
        aimX = clampAim(aimX + moveDir * 260 * dt, currentTier);
      }
    }

    const subDt = dt / SUBSTEPS;

    for (let step = 0; step < SUBSTEPS; step++) {
      // Integrate
      for (let i = 0; i < fruits.length; i++) {
        const f = fruits[i];
        f.vy += GRAVITY * subDt;
        f.vx *= 0.999;
        f.vy *= 0.999;
        f.omega *= 0.985;
        f.x += f.vx * subDt;
        f.y += f.vy * subDt;
        f.angle += f.omega * subDt;
        f.age += subDt;
        f.scale += (1 - f.scale) * Math.min(1, subDt * 18);

        const r = FRUITS[f.tier].r;
        if (f.x < r) {
          f.x = r;
          if (f.vx < 0) f.vx = -f.vx * 0.2;
          f.omega += f.vy * 0.002;
        } else if (f.x > GAME_W - r) {
          f.x = GAME_W - r;
          if (f.vx > 0) f.vx = -f.vx * 0.2;
          f.omega -= f.vy * 0.002;
        }
        if (f.y > GAME_H - r) {
          f.y = GAME_H - r;
          if (f.vy > 0) f.vy = -f.vy * 0.18;
          f.vx *= 0.92;
          f.omega = f.vx / r;
        }
      }

      // Pairwise circle-circle collisions & merges
      const removed = new Set();
      const spawned = [];

      for (let i = 0; i < fruits.length; i++) {
        const a = fruits[i];
        if (removed.has(a.id)) continue;
        const ra = FRUITS[a.tier].r;

        for (let j = i + 1; j < fruits.length; j++) {
          const b = fruits[j];
          if (removed.has(b.id)) continue;
          const rb = FRUITS[b.tier].r;

          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let dist = Math.hypot(dx, dy);
          const minDist = ra + rb;

          if (dist < minDist) {
            if (a.tier === b.tier) {
              removed.add(a.id);
              removed.add(b.id);
              const mx = (a.x + b.x) * 0.5;
              const my = (a.y + b.y) * 0.5;

              if (a.tier < FRUITS.length - 1) {
                const newTier = a.tier + 1;
                const nf = FRUITS[newTier];
                spawned.push(
                  createFruit(newTier, mx, my, {
                    vx: (a.vx + b.vx) * 0.35,
                    vy: Math.min((a.vy + b.vy) * 0.35, -40),
                    scale: 0.55,
                    age: 0.6,
                  })
                );
                addScore(nf.score, mx, my - nf.r * 0.35);
                spawnBurst(mx, my, nf.color, 12, 165);
              } else {
                // Two watermelons pop for a big bonus!
                addScore(100, mx, my - 10, "#1f7a31");
                spawnBurst(mx, my, "#2f9e44", 24, 240);
                spawnBurst(mx, my, "#ff6b7a", 16, 190);
              }
              break;
            }

            let nx, ny;
            if (dist === 0) {
              nx = 1;
              ny = 0;
              dist = 0.001;
            } else {
              nx = dx / dist;
              ny = dy / dist;
            }

            const ma = ra * ra;
            const mb = rb * rb;
            const invA = 1 / ma;
            const invB = 1 / mb;
            const invSum = invA + invB;

            const overlap = minDist - dist - 0.05;
            if (overlap > 0) {
              const corr = overlap / invSum;
              a.x -= nx * corr * invA;
              a.y -= ny * corr * invA;
              b.x += nx * corr * invB;
              b.y += ny * corr * invB;
            }

            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const vn = rvx * nx + rvy * ny;

            if (vn < 0) {
              const restitution = 0.16;
              const jImp = (-(1 + restitution) * vn) / invSum;
              const ix = jImp * nx;
              const iy = jImp * ny;
              a.vx -= ix * invA;
              a.vy -= iy * invA;
              b.vx += ix * invB;
              b.vy += iy * invB;

              // Gentle tangential friction and spin transfer
              const tx = -ny;
              const ty = nx;
              const vt = rvx * tx + rvy * ty;
              const friction = 0.08;
              const jt = (-vt * friction) / invSum;
              a.vx -= tx * jt * invA;
              a.vy -= ty * jt * invA;
              b.vx += tx * jt * invB;
              b.vy += ty * jt * invB;
              a.omega += (vt * 0.012) / ra;
              b.omega -= (vt * 0.012) / rb;
            }
          }
        }
      }

      if (removed.size > 0) {
        fruits = fruits.filter((f) => !removed.has(f.id));
      }
      if (spawned.length > 0) {
        for (let i = 0; i < spawned.length; i++) fruits.push(spawned[i]);
      }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.vy += 420 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // Update floating score popups
    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.y -= 42 * dt;
      pop.life -= dt;
      if (pop.life <= 0) popups.splice(i, 1);
    }

    // Check overflow / game over
    if (!gameOver) {
      let overflowing = false;
      for (let i = 0; i < fruits.length; i++) {
        const f = fruits[i];
        if (f.age > 1.2 && f.y - FRUITS[f.tier].r < DANGER_Y) {
          overflowing = true;
          break;
        }
      }
      if (overflowing) {
        overflowTimer += dt;
        if (overflowTimer >= OVERFLOW_LIMIT) {
          gameOver = true;
          if (score > bestScore) {
            bestScore = score;
            saveBest(bestScore);
          }
          updateScoreUI();
          if (finalScoreEl) finalScoreEl.textContent = String(score);
          if (gameOverEl) gameOverEl.hidden = false;
        }
      } else {
        overflowTimer = Math.max(0, overflowTimer - dt * 2);
      }
    }
  }

  function drawFruit(c, tier, x, y, angle = 0, scale = 1) {
    const f = FRUITS[tier];
    const r = f.r;

    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(scale, scale);

    // Stem / crown behind top edge for fruits that have one
    if (f.kind === "pineapple") {
      c.fillStyle = "#40a049";
      c.strokeStyle = INK;
      c.lineWidth = 2;
      c.lineJoin = "round";
      c.beginPath();
      c.moveTo(-r * 0.28, -r * 0.85);
      c.lineTo(-r * 0.44, -r * 1.18);
      c.lineTo(-r * 0.12, -r * 1.0);
      c.lineTo(0, -r * 1.28);
      c.lineTo(r * 0.14, -r * 1.0);
      c.lineTo(r * 0.42, -r * 1.16);
      c.lineTo(r * 0.28, -r * 0.85);
      c.closePath();
      c.fill();
      c.stroke();
    } else if (f.kind === "cherry" || f.kind === "apple" || f.kind === "pear") {
      c.strokeStyle = "#6c482c";
      c.lineWidth = Math.max(2, r * 0.09);
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(0, -r * 0.88);
      c.quadraticCurveTo(r * 0.08, -r * 1.16, r * 0.22, -r * 1.2);
      c.stroke();
    }

    // Main circular body
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fillStyle = f.color;
    c.fill();

    // Clipped internal shading & doodle patterns
    c.save();
    c.clip();

    // Bottom-right flat crescent shade
    c.fillStyle = f.shade;
    c.beginPath();
    c.arc(r * 0.26, r * 0.3, r * 1.02, 0, Math.PI * 2);
    c.globalAlpha = 0.32;
    c.fill();
    c.globalAlpha = 1;

    if (f.kind === "watermelon") {
      c.strokeStyle = "#195e27";
      c.lineWidth = Math.max(3, r * 0.08);
      c.lineCap = "round";
      for (const offset of [-0.56, -0.2, 0.18, 0.54]) {
        c.beginPath();
        c.moveTo(r * offset, -r * 1.05);
        c.quadraticCurveTo(r * offset * 1.38, 0, r * offset, r * 1.05);
        c.stroke();
      }
    } else if (f.kind === "pineapple") {
      c.strokeStyle = "#b8860b";
      c.globalAlpha = 0.38;
      c.lineWidth = 2;
      const step = r * 0.38;
      for (let k = -r * 2; k <= r * 2; k += step) {
        c.beginPath();
        c.moveTo(k - r, -r);
        c.lineTo(k + r, r);
        c.stroke();
        c.beginPath();
        c.moveTo(k + r, -r);
        c.lineTo(k - r, r);
        c.stroke();
      }
      c.globalAlpha = 1;
    } else if (f.kind === "melon") {
      c.strokeStyle = "#e9f9d4";
      c.globalAlpha = 0.65;
      c.lineWidth = 2;
      for (const offset of [-0.45, 0, 0.45]) {
        c.beginPath();
        c.moveTo(r * offset, -r);
        c.quadraticCurveTo(r * offset * 1.25, 0, r * offset, r);
        c.stroke();
        c.beginPath();
        c.moveTo(-r, r * offset);
        c.quadraticCurveTo(0, r * offset * 1.18, r, r * offset);
        c.stroke();
      }
      c.globalAlpha = 1;
    } else if (f.kind === "strawberry") {
      c.fillStyle = "#fff3b0";
      const seeds = [
        [-0.42, -0.05], [0.42, -0.05], [-0.24, 0.38], [0.24, 0.38],
        [0, 0.56], [-0.52, 0.3], [0.52, 0.3], [0, -0.32],
      ];
      for (const [sx, sy] of seeds) {
        c.beginPath();
        c.ellipse(sx * r, sy * r, r * 0.055, r * 0.085, 0, 0, Math.PI * 2);
        c.fill();
      }
    } else if (f.kind === "peach") {
      c.strokeStyle = "#e06d91";
      c.globalAlpha = 0.55;
      c.lineWidth = 2.4;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(0, -r * 0.96);
      c.quadraticCurveTo(-r * 0.14, -r * 0.45, 0, -r * 0.16);
      c.stroke();
      c.globalAlpha = 1;
    }

    // Soft white highlight dot
    c.fillStyle = "rgba(255, 255, 255, 0.58)";
    c.beginPath();
    c.ellipse(-r * 0.36, -r * 0.42, r * 0.2, r * 0.11, -0.55, 0, Math.PI * 2);
    c.fill();

    c.restore();

    // Thick navy-ink outline
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.strokeStyle = INK;
    c.lineWidth = 2.4;
    c.stroke();

    // Cute leaf / calyx accent on top
    if (f.kind === "strawberry") {
      c.fillStyle = "#40a049";
      c.strokeStyle = INK;
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(-r * 0.5, -r * 0.72);
      c.quadraticCurveTo(-r * 0.22, -r * 0.98, 0, -r * 0.64);
      c.quadraticCurveTo(r * 0.22, -r * 0.98, r * 0.5, -r * 0.72);
      c.quadraticCurveTo(0, -r * 0.48, -r * 0.5, -r * 0.72);
      c.fill();
      c.stroke();
    } else if (f.kind === "dekopon" || f.kind === "persimmon") {
      c.fillStyle = "#40a049";
      c.strokeStyle = INK;
      c.lineWidth = 1.6;
      c.beginPath();
      c.ellipse(0, -r * 0.92, r * 0.22, r * 0.11, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    } else if (f.kind === "apple" || f.kind === "cherry" || f.kind === "pear") {
      c.fillStyle = "#52b768";
      c.strokeStyle = INK;
      c.lineWidth = 1.6;
      c.beginPath();
      c.ellipse(r * 0.22, -r * 1.0, r * 0.22, r * 0.1, -0.45, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }

    // Cute rotating doodle face
    const eyeX = r * 0.26;
    const eyeY = r * 0.02;
    const eyeR = Math.max(1.8, r * 0.082);

    // Rosy cheeks
    c.fillStyle = f.kind === "peach" || f.kind === "strawberry"
      ? "rgba(255, 255, 255, 0.45)"
      : "rgba(255, 130, 150, 0.48)";
    c.beginPath();
    c.ellipse(-eyeX * 1.25, eyeY + r * 0.17, r * 0.12, r * 0.065, 0, 0, Math.PI * 2);
    c.ellipse(eyeX * 1.25, eyeY + r * 0.17, r * 0.12, r * 0.065, 0, 0, Math.PI * 2);
    c.fill();

    // Eyes
    c.fillStyle = INK;
    c.beginPath();
    c.arc(-eyeX, eyeY, eyeR, 0, Math.PI * 2);
    c.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2);
    c.fill();

    // Little smile
    c.strokeStyle = INK;
    c.lineWidth = Math.max(1.6, r * 0.055);
    c.lineCap = "round";
    c.beginPath();
    c.arc(0, eyeY + r * 0.08, r * 0.14, 0.18 * Math.PI, 0.82 * Math.PI);
    c.stroke();

    c.restore();
  }

  function drawNext() {
    nextCtx.clearRect(0, 0, NEXT_SIZE, NEXT_SIZE);
    const f = FRUITS[nextTier];
    const maxR = 23;
    const scale = Math.min(1, maxR / f.r);
    drawFruit(nextCtx, nextTier, NEXT_SIZE / 2, NEXT_SIZE / 2 + 2, 0, scale);
  }

  function draw() {
    // Pale blue notebook paper background
    ctx.fillStyle = "#edf6fd";
    ctx.fillRect(0, 0, GAME_W, GAME_H);

    ctx.strokeStyle = "#d8e9f8";
    ctx.lineWidth = 1.5;
    for (let y = 32; y < GAME_H; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(GAME_W, y);
      ctx.stroke();
    }

    // Danger line
    const warning = overflowTimer > 0.1;
    ctx.save();
    ctx.setLineDash([7, 7]);
    ctx.lineWidth = warning ? 2.6 : 2;
    if (warning) {
      const alpha = 0.65 + 0.35 * Math.sin(pulseTime * 12);
      ctx.strokeStyle = `rgba(224, 72, 85, ${alpha.toFixed(2)})`;
    } else {
      ctx.strokeStyle = "#7ca7d1";
    }
    ctx.beginPath();
    ctx.moveTo(0, DANGER_Y);
    ctx.lineTo(GAME_W, DANGER_Y);
    ctx.stroke();
    ctx.restore();

    if (warning && !gameOver) {
      const pct = Math.min(1, overflowTimer / OVERFLOW_LIMIT);
      ctx.fillStyle = "rgba(224, 72, 85, 0.85)";
      ctx.fillRect(0, DANGER_Y - 4, GAME_W * pct, 3);
    }

    // Dropper guide & held fruit
    if (!gameOver && cooldown <= 0) {
      const x = clampAim(aimX, currentTier);
      ctx.save();
      ctx.setLineDash([5, 6]);
      ctx.strokeStyle = "rgba(53, 120, 190, 0.48)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, DROP_Y);
      ctx.lineTo(x, GAME_H);
      ctx.stroke();
      ctx.restore();

      drawFruit(ctx, currentTier, x, DROP_Y, 0, 1);
    }

    // Fruits
    for (let i = 0; i < fruits.length; i++) {
      const f = fruits[i];
      drawFruit(ctx, f.tier, f.x, f.y, f.angle, f.scale);
    }

    // Particles
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.5, p.r * alpha), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    // Floating score popups
    for (let i = 0; i < popups.length; i++) {
      const pop = popups[i];
      const alpha = Math.max(0, pop.life / pop.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '900 18px "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#f5faff";
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
  }

  function loop(now) {
    if (!isActive) {
      rafId = null;
      return;
    }
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(0.033, Math.max(0, rawDt));

    stepPhysics(dt);
    draw();
    rafId = window.requestAnimationFrame(loop);
  }

  function setActive(active) {
    isActive = Boolean(active);
    if (isActive) {
      lastTime = performance.now();
      drawNext();
      draw();
      if (rafId === null) {
        rafId = window.requestAnimationFrame(loop);
      }
    } else {
      heldKeys.clear();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    }
  }

  function pointerToGameX(e) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) return GAME_W / 2;
    return ((e.clientX - rect.left) / rect.width) * GAME_W;
  }

  canvas.addEventListener("pointermove", (e) => {
    if (gameOver) return;
    aimX = clampAim(pointerToGameX(e), currentTier);
  });

  canvas.addEventListener("pointerdown", (e) => {
    if (gameOver) return;
    aimX = clampAim(pointerToGameX(e), currentTier);
    if (e.pointerType === "mouse" && e.button === 0) {
      dropFruit();
    }
  });

  canvas.addEventListener("pointerup", (e) => {
    if (gameOver) return;
    if (e.pointerType !== "mouse") {
      aimX = clampAim(pointerToGameX(e), currentTier);
      dropFruit();
    }
  });

  window.addEventListener("keydown", (e) => {
    if (!isActive || gameOver) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;

    if (e.code === "KeyA" || e.code === "KeyD") {
      heldKeys.add(e.code);
    } else if (e.code === "Space" || e.key === "ArrowDown") {
      e.preventDefault();
      if (!e.repeat) dropFruit();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "KeyA" || e.code === "KeyD") {
      heldKeys.delete(e.code);
    }
  });

  retryBtn?.addEventListener("click", resetGame);
  restartBtn?.addEventListener("click", resetGame);

  updateScoreUI();
  drawNext();
  draw();

  window.suikaGame = { setActive };
})();
