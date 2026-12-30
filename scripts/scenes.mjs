// Reproducible paint strokes used by the gallery and the recorded demo.
import { fromLL, random } from '../src/globe.js';

export function ridgeStrokes() {
  const strokes = [];
  for (let j = 0; j < 54; j++) {
    const lat = 27.5 - j * 0.59,
      lon = 34.2 + 2.25 * Math.sin(j * 0.109) + Math.cos(j * 0.28) * 0.54;
    strokes.push({
      point: fromLL(lat, lon),
      mode: 'raise',
      lat,
      lon,
      radius: 6,
      power: 73,
      amount: 0.198 * (1 + 0.41 * Math.cos(j * 0.34)),
    });
  }
  return strokes;
}
export const collision = { point: fromLL(14, 35), mode: 'impact', radius: 11, power: 72, amount: 1 };
export function islandStrokes() {
  const paint = [],
    rng = random(2119);
  function spot(lat, lon, radius, power, mode = 'raise', amount = 1) {
    paint.push({ point: fromLL(lat, lon), lat, lon, radius, power, amount, mode });
  }
  // A branching volcanic arc and two fractured calderas, all drawn on
  // the shallow-water preset with the public spherical brushes.
  for (let i = 0; i < 36; i++) {
    const a = i * 0.124 - 1.11;
    const lat = Math.sin(a) * 28 + 3 + Math.sin(i * 0.53) * 4;
    const lon = -Math.cos(a) * 30 + 2 + Math.cos(i * 0.69) * 1.8;
    const r = 7.2 + 2.4 * Math.sin(i * 0.36) + 2 * rng();
    if (i !== 9 && i !== 27 && i !== 28) spot(lat, lon, r, 55 + rng() * 25);
    if (i % 2 === 0) spot(lat + rng() * 3 - 1.5, lon - rng() * 3, r * 0.47, 48 + rng() * 40);
    if (i % 3 === 0) spot(lat - 2 + rng() * 7, lon + 5 + 6 * rng(), 2.4 + 1.8 * rng(), 65);
  }
  for (let j = 0; j < 13; j++) {
    const a = j * 0.28 + 0.7;
    spot(-10 + 9 * Math.sin(a), 6 + 11 * Math.cos(a) + 2 * Math.sin(j), 6 + rng() * 2, 65);
  }
  spot(-8, 8, 8, 47, 'impact');
  spot(5, -9, 14, 66);
  spot(5, -9, 9, 59, 'impact');
  spot(5, -9, 3.1, 51);
  for (let i = 0; i < 65; i++) {
    const t = rng() * 6.283;
    const r = 18 + 23 * rng();
    spot(Math.sin(t) * r + 5, Math.cos(t) * r * 1.27 + 3, 1.3 + 3.54 * rng(), 27 + 53 * rng());
  }
  for (let j = 0; j < 22; j++) {
    const t = j * 0.239;
    spot(Math.sin(t) * 24 - 15, 145 + 31 * Math.cos(t), 7.8 + 6 * rng(), 78);
  }
  return paint;
}
