import { BAR_TICKS, type Note } from '../model/note';

const INTERVAL_FIT = [100, 10, 58, 88, 88, 72, 28, 95, 82, 82, 55, 30] as const;

const CHORDS = [
  { intervals: [0, 4, 7], bonus: 8 },
  { intervals: [0, 3, 7], bonus: 8 },
  { intervals: [0, 3, 6], bonus: 8 },
  { intervals: [0, 4, 8], bonus: 8 },
  { intervals: [0, 2, 7], bonus: 8 },
  { intervals: [0, 5, 7], bonus: 8 },
  { intervals: [0, 4, 7, 11], bonus: 12 },
  { intervals: [0, 3, 7, 10], bonus: 12 },
  { intervals: [0, 4, 7, 10], bonus: 12 },
] as const;

const pitchClass = (pitch: number) => ((pitch % 12) + 12) % 12;

export function notesIntersectingBar(
  notes: readonly Note[],
  barIndex: number,
  barTicks = BAR_TICKS,
): Note[] {
  const start = Math.max(0, Math.floor(barIndex)) * barTicks;
  const end = start + barTicks;
  return notes.filter(
    (note) => note.start < end && note.start + note.duration > start,
  );
}

function chordBonus(existing: ReadonlySet<number>, candidate: number): number {
  const combined = new Set(existing);
  combined.add(candidate);
  let best = 0;

  for (let root = 0; root < 12; root += 1) {
    for (const chord of CHORDS) {
      const tones = chord.intervals.map((interval) => (root + interval) % 12);
      if (!tones.includes(candidate)) continue;
      if (tones.every((tone) => combined.has(tone))) {
        best = Math.max(best, chord.bonus);
      }
    }
  }

  return best;
}

export function harmonyFitForPitchClass(
  existingPitchClasses: ReadonlySet<number>,
  candidatePitchClass: number,
): number {
  const candidate = pitchClass(candidatePitchClass);
  if (existingPitchClasses.size === 0 || existingPitchClasses.has(candidate)) {
    return 100;
  }

  const fits = [...existingPitchClasses].map((existing) => {
    const interval = pitchClass(candidate - existing);
    return INTERVAL_FIT[interval];
  });
  const average = fits.reduce((sum, fit) => sum + fit, 0) / fits.length;
  const worst = Math.min(...fits);
  const base = average * 0.75 + worst * 0.25;
  return Math.min(100, Math.round(base + chordBonus(existingPitchClasses, candidate)));
}

export function harmonyFitForBar(
  notes: readonly Note[],
  barIndex: number,
  barTicks = BAR_TICKS,
): number[] {
  const pitchClasses = new Set(
    notesIntersectingBar(notes, barIndex, barTicks).map((note) => pitchClass(note.pitch)),
  );
  return Array.from({ length: 12 }, (_, candidate) =>
    harmonyFitForPitchClass(pitchClasses, candidate),
  );
}
