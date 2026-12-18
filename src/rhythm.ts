// Estimate onsets from increases in short-term energy, ignoring sustained sound.
export function beats(audio: AudioBuffer, offset: number, length: number) {
  const step = Math.round(audio.sampleRate * 0.01),
    peaks: number[] = [],
    scores: number[] = [];
  let floor = 0;
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) =>
    audio.getChannelData(i),
  );
  for (let i = 0; i < length * 100; i++) {
    const pos = Math.round((i / 100 - offset) * audio.sampleRate);
    let sum = 0;
    for (const a of channels)
      for (let j = Math.max(0, pos); j < Math.min(a.length, pos + step); j++)
        sum += a[j] * a[j];
    const energy = Math.sqrt(sum / step / channels.length);
    scores.push(Math.max(0, energy - floor));
    floor = floor * 0.75 + energy * 0.25;
  }
  const threshold = Math.max(0.003, Math.max(...scores) * 0.18);
  for (let i = 1; i < scores.length - 1; i++) {
    if (
      scores[i] < threshold ||
      scores[i] < scores[i - 1] ||
      scores[i] <= scores[i + 1]
    )
      continue;
    const last = peaks.at(-1);
    if (last !== undefined && i - last < 22) {
      if (scores[i] > scores[last]) peaks.pop();
      else continue;
    }
    peaks.push(i);
  }
  return peaks.map((i) => i / 100);
}
export function cuts(
  count: number,
  length: number,
  cues: number[],
  spot = false,
) {
  const step = length / count;
  return Array.from({ length: count + 1 }, (_, i) => {
    if (i === 0 || i === count) return i ? length : 0;
    const target =
      spot && count === 3 ? length * (i === 1 ? 0.27 : 0.61) : step * i;
    return (
      cues
        .filter(
          (t) =>
            Math.abs(t - target) <=
            Math.min(
              0.55,
              ((spot && count === 3 ? length * 0.27 : step) - 1) / 2,
            ),
        )
        .sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0] ??
      Math.round(target * 100) / 100
    );
  });
}
