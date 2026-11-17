import type { Question } from './contract';
export type EditableQuestion = { id: string; text: string; explanation: string; options: { id: string; text: string }[]; correctId: string | null };
export function editable(questions: Question[]): EditableQuestion[] {
    return questions.map(q => { const options = q.options.map(text => ({ id: crypto.randomUUID(), text })); return { id: crypto.randomUUID(), text: q.text, explanation: q.explanation ?? '', options, correctId: options[q.correctAnswerIndex]?.id ?? null }; });
}
export function external(questions: EditableQuestion[]): Question[] { return questions.map(q => ({ text: q.text, options: q.options.map(o => o.text), correctAnswerIndex: q.options.findIndex(o => o.id === q.correctId), ...(q.explanation.trim() ? { explanation: q.explanation } : {}) })); }
export function removeOption(question: EditableQuestion, id: string): EditableQuestion { return { ...question, options: question.options.filter(o => o.id !== id), correctId: question.correctId === id ? null : question.correctId }; }
export function move<T>(items: T[], index: number, delta: number): T[] { const result = [...items]; const target = index + delta; if (target >= 0 && target < items.length) [result[index], result[target]] = [result[target], result[index]]; return result; }
