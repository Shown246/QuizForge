'use client';
import { useState } from 'react';
import { Explanation, Markdown } from '../../../lib/markdown/Markdown';
import { scorePercent } from '../../attempts/domain/player';
import { result, type GuestAttempt, type updateAttempt } from '../domain/workspace';

type AttemptAction = Parameters<typeof updateAttempt>[2];
export function GuestPlayer({ attempt: a, change, back }: { attempt: GuestAttempt; change: (action: AttemptAction) => Promise<boolean>; back: () => void }) {
    const [busy, setBusy] = useState(false); const [confirm, setConfirm] = useState(false);
    const [pendingChoice, setPendingChoice] = useState<{ position: number; choice: number | null }>();
    const q = a.document.questions[a.position];
    const choice = pendingChoice?.position === a.position ? pendingChoice.choice : a.choices[a.position];
    const checked = a.checked.includes(a.position);
    async function act(action: AttemptAction) {
        // Controlled radios need a synchronous visual update while the browser
        // lock is acquired. Roll back to persisted choices if the write fails.
        if (action.type === 'select') setPendingChoice({ position: action.position, choice: action.choice });
        setBusy(true); await change(action); setPendingChoice(undefined); setBusy(false);
    }
    if (a.completedAt !== undefined) {
        const score = result(a);
        return <section className="study-player"><h1>{a.title} — Results</h1><p>{a.mode === 'practice' ? 'Practice' : 'Exam'} · Version {a.revision}</p>
            <p className="score">Score: {score.correct}/{score.total} ({scorePercent(score.correct, score.total)})</p><p>{score.correct} correct · {score.incorrect} incorrect · {score.unanswered} unanswered</p>
            {a.document.questions.map((question, i) => <section className="panel" key={i} aria-label={`Review question ${i + 1}`}><h2>Question {i + 1}</h2><Markdown source={question.text}/>
                <p>{a.choices[i] === null ? 'Unanswered' : a.choices[i] === question.correctAnswerIndex ? 'Correct' : 'Incorrect'}. Your answer: {a.choices[i] === null ? 'None' : String.fromCharCode(65 + a.choices[i]!)}. Correct answer: {String.fromCharCode(65 + question.correctAnswerIndex)}.</p>
                <ol type="A">{question.options.map((option, j) => <li key={j}><Markdown source={option}/></li>)}</ol><Explanation source={question.explanation}/></section>)}
            <button onClick={back}>Back to library</button></section>;
    }
    const unanswered = a.choices.filter(c => c === null).length;
    return <section className="study-player"><h1>{a.title}</h1><p>{a.mode === 'practice' ? 'Practice' : 'Exam'} · Version {a.revision}</p>
        <p>Your answers are saved in this browser. This attempt expires {new Date(a.createdAt + 7 * 86400000).toLocaleString()}, or when its quiz expires.</p>
        <h2 tabIndex={-1} id="guest-question">Question {a.position + 1} of {a.choices.length}</h2><Markdown source={q.text}/>
        <p>{checked ? 'Checked and locked' : choice === null ? 'Unanswered' : 'Selected'}</p>
        <fieldset className="answer-choices" disabled={busy || checked}><legend>Choose one option</legend>{q.options.map((option, i) => <label key={`${a.position}:${i}`}><input type="radio" name="guest-answer" aria-label={`Option ${String.fromCharCode(65 + i)}`} checked={choice === i} onChange={() => void act({ type: 'select', position: a.position, choice: i })}/><span>{String.fromCharCode(65 + i)}.</span><div className="answer-content"><Markdown source={option}/></div></label>)}</fieldset>
        <button disabled={busy || checked || choice === null} onClick={() => void act({ type: 'select', position: a.position, choice: null })}>Clear answer</button>{' '}
        {a.mode === 'practice' && !checked && <button className="button-primary" disabled={busy || choice === null} onClick={() => void act({ type: 'check', position: a.position, choice })}>Check Answer</button>}
        {a.mode === 'practice' && checked && <section className="panel feedback" aria-label="Checked feedback"><h3>{choice === q.correctAnswerIndex ? 'Correct' : 'Incorrect'}</h3><p>Correct option: {String.fromCharCode(65 + q.correctAnswerIndex)}.</p><Explanation source={q.explanation}/></section>}
        <nav className="question-nav" aria-label="Question navigation"><button disabled={busy || a.position === 0} onClick={() => { setConfirm(false); void act({ type: 'navigate', position: a.position - 1 }); }}>Previous</button>
            <button disabled={busy || a.position === a.choices.length - 1} onClick={() => { setConfirm(false); void act({ type: 'navigate', position: a.position + 1 }); }}>Next</button>
            <label>Jump to question<select disabled={busy} value={a.position} onChange={e => { setConfirm(false); void act({ type: 'navigate', position: Number(e.target.value) }); }}>{a.choices.map((c, i) => <option key={i} value={i}>{i + 1} — {a.checked.includes(i) ? 'Checked and locked' : c === null ? 'Unanswered' : 'Selected'}</option>)}</select></label></nav>
        <p>{a.choices.length - unanswered} selected · {unanswered} unanswered</p><button disabled={busy} onClick={() => unanswered ? setConfirm(true) : void act({ type: 'submit', confirmUnanswered: false })}>Submit attempt</button>
        {confirm && <section role="alertdialog" aria-labelledby="guest-submit-heading" aria-describedby="guest-submit-description" onKeyDown={e => { if (e.key === 'Escape') setConfirm(false); }}><h3 id="guest-submit-heading">Submit with {unanswered} unanswered?</h3><p id="guest-submit-description">Unanswered questions earn zero points. Submission is final.</p><button autoFocus onClick={() => setConfirm(false)}>Return to questions</button><button disabled={busy} onClick={() => void act({ type: 'submit', confirmUnanswered: true })}>Confirm unanswered and submit</button></section>}
        <p><button disabled={busy} onClick={back}>Back to library</button></p>
    </section>;
}
