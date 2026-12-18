// Teaching model for Chawla et al. (2025), Eq. 3. Synthetic spectrograms.
// A single learned spectral template replaces the paper's CNN autoencoder.
const bins = 24;
function sample(seed, noise, defect = 0) {
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  return Array.from({length: 16}, (_, t) => {
    const gain = .65 + random() * .25;
    return Array.from({length: bins}, (_, f) => {
      const harmonic = [3, 7, 11, 15].includes(f) ? .72 - f * .023 : .12;
      const extra = f === 9 || f === 10 ? defect * (.7 + .3 * Math.cos(t)) : 0;
      return gain * harmonic + noise * (random() - .5) + extra;
    });
  });
}
const healthy = Array.from({length: 100}, (_, i) => sample(i + 1, .05 + i * .001));
const frames = healthy.flat();
const template = Array.from({length: bins}, (_, i) =>
  frames.reduce((sum, frame) => sum + frame[i], 0) / frames.length);
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
function error(clip) {
  let sum = 0;
  for (const frame of clip) {
    // Encode each frame as one gain, then reconstruct its frequency bins.
    const gain = dot(frame, template) / dot(template, template);
    frame.forEach((x, i) => { sum += (x - gain * template[i]) ** 2; });
  }
  return sum / (clip.length * bins);
}
const cutoff = healthy.map(error).sort((a,b) => a-b)[94];
export const scores = [.09, .115, .1, .08].map((noise, i) =>
  error(sample(300 + i, noise, i === 2 ? .22 : 0)) / cutoff);
