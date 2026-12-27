import { describe, it, expect } from 'vitest';
import { BEGINNER_LESSONS } from './lessons';

describe('Beginner Lessons', () => {
  it('provides structured beginner, left-hand, and chord lessons with valid steps and notation', () => {
    expect(BEGINNER_LESSONS.length).toBeGreaterThanOrEqual(7);

    const hasLeftHand = BEGINNER_LESSONS.some((l) => l.steps.some((s) => s.hand === 'Left'));
    const hasChords = BEGINNER_LESSONS.some((l) => l.steps.some((s) => s.pitches.length > 1));
    expect(hasLeftHand).toBe(true);
    expect(hasChords).toBe(true);

    for (const lesson of BEGINNER_LESSONS) {
      expect(lesson.id).toBeTruthy();
      expect(lesson.title).toBeTruthy();
      expect(lesson.steps.length).toBeGreaterThan(0);
      expect(Boolean(lesson.musicXml || lesson.xmlUrl)).toBe(true);
      for (const step of lesson.steps) {
        expect(step.pitches.length).toBeGreaterThan(0);
        expect(step.pitch).toBeGreaterThanOrEqual(21);
        expect(step.pitch).toBeLessThanOrEqual(108);
        expect(step.finger).toBeGreaterThanOrEqual(1);
        expect(step.finger).toBeLessThanOrEqual(5);
      }
    }
  });
});
