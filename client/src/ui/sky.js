const SYNODIC = 29.53058867;
const KNOWN_NEW = Date.UTC(2000, 0, 6, 18, 14);
const NAMES = [
  "новолуние",
  "растущий серп",
  "первая четверть",
  "растущая луна",
  "полнолуние",
  "убывающая луна",
  "последняя четверть",
  "старый месяц",
];

export function drawMoon(ctx, size, age) {
  const phase = ((age / SYNODIC) % 1 + 1) % 1;
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 - 8;
  ctx.clearRect(0, 0, size, size);

  const glow = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius * 1.45);
  glow.addColorStop(0, "rgba(244, 236, 214, 0.45)");
  glow.addColorStop(1, "rgba(244, 236, 214, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.45, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "#141820";
  ctx.fillRect(0, 0, size, size);

  const limb = Math.cos(phase * 2 * Math.PI);
  ctx.fillStyle = "#f6f1e4";
  ctx.beginPath();
  if (phase <= 0.5) {
    ctx.arc(cx, cy, radius, -Math.PI / 2, Math.PI / 2, false);
    ctx.ellipse(cx, cy, Math.max(0.6, Math.abs(limb) * radius), radius, 0, Math.PI / 2, -Math.PI / 2, limb > 0);
  } else {
    ctx.arc(cx, cy, radius, Math.PI / 2, -Math.PI / 2, false);
    ctx.ellipse(cx, cy, Math.max(0.6, Math.abs(limb) * radius), radius, 0, -Math.PI / 2, Math.PI / 2, limb < 0);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(230, 196, 138, 0.7)";
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function moonPhase(date = new Date()) {
  const age = (((date.getTime() - KNOWN_NEW) / 86400000) % SYNODIC + SYNODIC) % SYNODIC;
  const index = Math.round(age / (SYNODIC / 8)) % 8;
  const illumination = Math.round((1 - Math.cos((2 * Math.PI * age) / SYNODIC)) * 50);
  return { name: NAMES[index], illumination, age: Math.round(age * 10) / 10 };
}

export function nextEvent(events, from = new Date()) {
  const today = from.toISOString().slice(0, 10);
  return [...(events || [])]
    .filter((event) => event.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0] || null;
}
