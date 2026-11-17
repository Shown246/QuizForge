'use client';
import { useState } from 'react';
import example from '../../../../docs/quizforge-import.example.json';
export function Prompt() {
    const [topic, setTopic] = useState(''); const [difficulty, setDifficulty] = useState('mixed'); const [count, setCount] = useState(10); const [notice, setNotice] = useState('');
    const valid = !!topic.trim() && [...topic].length <= 200 && Number.isInteger(count) && count >= 1 && count <= 100;
    const prompt = `Create ${count} multiple-choice questions about ${topic} at ${difficulty} difficulty. Return only a valid JSON object with schemaVersion: 1 and a questions array. You may include title, topic, and difficulty (easy, medium, hard, or mixed).
Each question must contain text, options (2 to 6 distinct nonblank strings, normally 4), correctAnswerIndex (the ZERO-BASED index of the single correct option), and optional explanation; please include it.
Index 0 means the FIRST option. Index 1 means the SECOND option. Use 1 to 100 questions. Preserve the requested question order.
Question text and explanation: at most 10,000 Unicode code points each; options: 2,000; title: 160; topic: 200. Total JSON: at most 2 MiB.
Use ordinary text or simple Markdown for emphasis, lists, and code. Do not include HTML, images, links, extra fields, comments, or trailing commas. Escape quotation marks and newlines correctly inside JSON strings. Return the JSON only. Follow this QuizForge JSON example exactly:\n${JSON.stringify(example, null, 2)}`;
    return <details><summary>Prepare JSON with an external AI tool</summary><label>Prompt topic<input value={topic} onChange={e => setTopic(e.target.value)}/></label><label>Prompt difficulty<select value={difficulty} onChange={e => setDifficulty(e.target.value)}>{['easy','medium','hard','mixed'].map(d => <option key={d}>{d}</option>)}</select></label><label>Question count<input type="number" min={1} max={100} value={count} onChange={e => setCount(Number(e.target.value))}/></label><label>Prompt and worked example<textarea readOnly rows={14} value={prompt} onFocus={e => e.target.select()}/></label><button type="button" disabled={!valid} onClick={async () => { try { await navigator.clipboard.writeText(prompt); setNotice('Prompt copied.'); } catch { setNotice('Select the prompt text and copy it with your keyboard or device menu.'); } }}>Copy prompt</button><p role="status">{notice}</p><p>Check AI answers for accuracy. Validation checks structure, not factual correctness. Paste content only when you are ready; QuizForge has no AI connection.</p></details>;
}
