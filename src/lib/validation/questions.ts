export type Question = {
    text: string;
    options: string[];
    correctAnswerIndex: number;
    explanation?: string;
};
export type ImportDocument = {
    schemaVersion: 1;
    title?: string;
    topic?: string;
    difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
    questions: Question[];
};
