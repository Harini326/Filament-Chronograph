/**
 * Filament Chronograph (G0724)
 * Lightweight capped particle system for tungsten sparks and anode steam wisps.
 */

const MAX_PARTICLES = 64;

export function createParticleSystem() {
  const particles = [];

  function push(p) {
    if (particles.length >= MAX_PARTICLES) particles.shift();
    particles.push(p);
  }

  return {
    spawnBurst(x, y, color, count = 12, speed = 110) {
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * Math.PI * 2 + (i % 2) * 0.21;
        const mag = speed * (0.45 + ((i * 37) % 10) * 0.06);
        push({
          x,
          y,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag,
          radius: 1.8 + (i % 3) * 0.8,
          color,
          age: 0,
          life: 0.42 + (i % 4) * 0.08,
          drag: 2.8,
        });
      }
    },

    spawnSteam(x, y, intensity = 1) {
      push({
        x: x + (Math.random() - 0.5) * 26,
        y: y - 16,
        vx: (Math.random() - 0.5) * 14,
        vy: -28 - intensity * 18,
        radius: 4 + intensity * 3,
        color: intensity > 0.7 ? "rgba(255, 130, 120, 0.45)" : "rgba(210, 232, 245, 0.32)",
        age: 0,
        life: 0.65,
        drag: 0.8,
      });
    },

    update(dt) {
      if (!Number.isFinite(dt) || dt <= 0) return;
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.age += dt;
        if (p.age >= p.life) {
          particles.splice(i, 1);
          continue;
        }
        const damp = Math.max(0, 1 - p.drag * dt);
        p.vx *= damp;
        p.vy *= damp;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    },

    render(ctx) {
      if (particles.length === 0) return;
      ctx.save();
      for (const p of particles) {
        const alpha = Math.max(0, 1 - p.age / p.life);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * (0.6 + 0.5 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },

    clear() {
      particles.length = 0;
    },

    getCount: () => particles.length,
  };
}
