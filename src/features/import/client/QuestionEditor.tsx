'use client';
import { Markdown, Explanation } from '../../../lib/markdown/Markdown';
import { type EditableQuestion, move, removeOption } from '../domain/editor';
export function QuestionEditor({ questions, onChange, disabled }: { questions: EditableQuestion[]; onChange: (questions: EditableQuestion[]) => void; disabled: boolean }) {
    function update(index: number, value: EditableQuestion) { onChange(questions.map((q, i) => i === index ? value : q)); }
    return <fieldset disabled={disabled}><legend>Questions and preview</legend>{questions.map((q, i) => <section className="panel" key={q.id} aria-label={`Question ${i + 1}`}>
        <h2>Question {i + 1}</h2><label>Question text<textarea aria-label="Question text" value={q.text} onChange={e => update(i, { ...q, text: e.target.value })}/></label><Markdown source={q.text}/>
        <fieldset><legend>Options — choose one correct answer</legend>{q.options.map((o, j) => <div key={o.id}>
            <label><input type="radio" name={q.id} checked={q.correctId === o.id} onChange={() => update(i, { ...q, correctId: o.id })}/>Correct option {String.fromCharCode(65 + j)}</label>
            <label>Option {String.fromCharCode(65 + j)}<textarea aria-label={`Option ${String.fromCharCode(65 + j)}`} value={o.text} onChange={e => update(i, { ...q, options: q.options.map(x => x.id === o.id ? { ...x, text: e.target.value } : x) })}/></label><Markdown source={o.text}/>
            <button type="button" disabled={j === 0} onClick={() => update(i, { ...q, options: move(q.options, j, -1) })}>Move option {String.fromCharCode(65 + j)} up</button>{' '}
            <button type="button" onClick={() => update(i, removeOption(q, o.id))}>Remove option {String.fromCharCode(65 + j)}</button>
        </div>)}<button type="button" disabled={q.options.length >= 6} onClick={() => update(i, { ...q, options: [...q.options, { id: crypto.randomUUID(), text: '' }] })}>Add option</button></fieldset>
        {!q.correctId && <p role="alert">Choose a replacement correct option.</p>}<p>Correct answer: {q.correctId ? String.fromCharCode(65 + q.options.findIndex(o => o.id === q.correctId)) : 'Required'}</p>
        <label>Explanation<textarea aria-label="Explanation" value={q.explanation} onChange={e => update(i, { ...q, explanation: e.target.value })}/></label><Explanation source={q.explanation}/>
        <button type="button" disabled={i === 0} onClick={() => onChange(move(questions, i, -1))}>Move question up</button>{' '}<button type="button" onClick={() => onChange(questions.filter(x => x.id !== q.id))}>Remove question</button>
    </section>)}<button type="button" disabled={questions.length >= 100} onClick={() => onChange([...questions, { id: crypto.randomUUID(), text: '', explanation: '', correctId: null, options: [{ id: crypto.randomUUID(), text: '' }, { id: crypto.randomUUID(), text: '' }] }])}>Add question</button></fieldset>;
}
