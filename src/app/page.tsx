import Link from 'next/link';
import styles from './page.module.css';

const steps = [
    ['Prepare your questions', 'Generate quiz JSON using the QuizForge import format in your preferred external AI tool.'],
    ['Import and review', 'Paste the JSON into QuizForge. It validates the quiz and helps repair common formatting errors.'],
    ['Practice and review', 'Save to a collection, start Practice, and review your score and answers after submitting.'],
];

export default function Home() {
    return <div className={styles.landing}>
        <section className={styles.hero} aria-labelledby="landing-title">
            <div className={styles.intro}>
                <p className={styles.eyebrow}>Your private study workspace</p>
                <h1 id="landing-title">Bring your questions. <span>Build your understanding.</span></h1>
                <p className={styles.lead}>Import questions from an external AI tool and turn them into quizzes you can take and review.</p>
                <div className="actions">
                    <Link className="button button-primary" href="/guest">Continue as guest <span aria-hidden="true">→</span></Link>
                    <Link className="button" href="/sign-in">Sign in</Link>
                </div>
                <p className={styles.guestNote}>Guest work stays in this browser for seven days and is deleted when you sign in or register.</p>
            </div>
            <div className={styles.preview} aria-label="Practice example" role="group">
                <div className={styles.previewBar}><span>Practice example</span><span>Question 2 of 3</span></div>
                <div className={styles.previewBody}>
                    <div className={styles.previewProgress} aria-hidden="true"><span/><span/><span/></div>
                    <p>Which planet has the shortest year?</p>
                    <ul className={styles.options} role="list">
                        <li><span>A</span> Mars</li>
                        <li className={styles.correct}><span>B</span> Mercury <strong>Correct</strong></li>
                        <li><span>C</span> Venus</li>
                    </ul>
                    <div className={styles.explanation}>Mercury orbits closest to the Sun and completes an orbit in about 88 Earth days.</div>
                </div>
            </div>
        </section>
        <section className={styles.workflow} aria-labelledby="workflow-title">
            <h2 id="workflow-title">How it works</h2>
            <ol className={styles.steps} role="list">{steps.map(([title, detail]) => <li key={title}>
                <h3>{title}</h3><p>{detail}</p>
            </li>)}</ol>
        </section>
    </div>;
}
