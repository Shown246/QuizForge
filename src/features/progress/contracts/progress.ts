export type Summary = { quizCount: number; collectionCount: number; completedAttempts: number; averageScore: number | null };
export type Coverage = { id: string; name: string; quizCount: number; attemptedCount: number; coverage: number | null };
export function percentage(value: number | null) { return value === null ? 'â€”' : `${Number(value.toFixed(1))}%`; }
