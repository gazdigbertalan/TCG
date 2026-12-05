export const GRADERS = ['PSA', 'BGS', 'CGC', 'SGC', 'TAG', 'ACE'] as const;
export type Grader = (typeof GRADERS)[number];

/** 'raw' or 'PSA:10', 'BGS:9.5' */
export type GradeKey = 'raw' | `${Grader}:${string}`;

export function gradeKey(grader: Grader | null | undefined, grade: number | null | undefined): GradeKey {
  if (!grader || grade == null) return 'raw';
  return `${grader}:${Number.isInteger(grade) ? grade.toFixed(0) : String(grade)}`;
}

export function parseGradeKey(key: string): { grader: Grader; grade: number } | null {
  const m = key.match(/^([A-Z]+):(\d+(?:\.\d)?)$/);
  if (!m || !(GRADERS as readonly string[]).includes(m[1]!)) return null;
  return { grader: m[1] as Grader, grade: Number(m[2]) };
}
