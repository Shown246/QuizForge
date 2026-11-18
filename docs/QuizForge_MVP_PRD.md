# QuizForge — Product Requirements Document (PRD)

**Product:** QuizForge  
**Document version:** 1.1  
**Date:** 16 November 2026  
**Release:** Minimum Viable Product (MVP / v1)  
**Status:** Product baseline for UX design, prioritization, and acceptance review  
**Audience:** Product stakeholders, designers, QA, and delivery teams

> **Document boundary:** This PRD defines **what QuizForge should do, for whom, and how success will be evaluated**. It intentionally does **not** prescribe the tech stack, software architecture, database design, API contracts, authentication implementation, JSON schema, deployment process, or engineering task breakdown. Those belong in the separate Technical Design Document (TDD).
>
> **Decision labels:** **Confirmed** means agreed in product discussions. **Working assumption** means a sensible MVP default that may be revisited without changing the overall product vision.

---

## 1. Product overview

**Owner-approved guest scope, 18 November 2026:** Visitors can select Continue as
guest on the homepage or sign-in page and use all study features. Quizzes,
collections, drafts, unfinished answers, results/history and preferences stay
only in that browser and survive closing it. Each item's retention is seven
days from creation, without extension on visits or edits. Signing in or
registering deletes guest work and starts the account workspace fresh; there is
no transfer. A Clear guest data control is available. Expired content is removed
when the browser can next run cleanup. See [the guest contract](./adr/0002-local-guest-workspace.md).

### 1.1 Product vision

**QuizForge is a personal learning and interview-preparation platform that turns AI-generated multiple-choice questions into reusable quizzes and helps people improve through practice, review, and progress tracking.**

**Positioning:** *Generate questions with any AI. Practice, organize, and improve with QuizForge.*

A learner can ask ChatGPT, Claude, Gemini, or another AI assistant to generate MCQs in QuizForge's supported JSON format. They paste that content into QuizForge, inspect the questions, save them, complete quizzes, review their answers, and see how they improve over time.

**Confirmed:** The initial product is a **full preparation platform**, not only a JSON-to-quiz converter. It includes accounts, saved quizzes, collections, attempts, history, and progress tracking.

### 1.2 The problem

AI assistants can generate MCQs quickly, but learners often encounter the following problems:

- Questions are stuck in chat threads and hard to find later.
- Taking a structured quiz inside an AI chat can be awkward.
- Learners have no consistent way to store quizzes across different subjects or AI tools.
- Comparing past and current performance is difficult.
- Reviewing mistakes and repeating practice requires unnecessary manual effort.
- AI-generated content may include inaccurate answers that users need to inspect and correct.

### 1.3 The solution

QuizForge provides a dedicated environment to:

1. Create and manage a personal account.
2. Organize learning into collections (subjects, goals, or exam preparations).
3. Bring AI-generated MCQs into the platform by pasting JSON.
4. Review and correct imported questions before using them.
5. Practice using **Practice Mode** or **Exam Mode**.
6. View results, correct answers, and explanations.
7. Save attempts, compare scores, and revisit material.

### 1.4 Product principles

| Principle | Meaning for the product |
|---|---|
| AI-independent | Users can choose whichever AI assistant produces the supported content format. |
| Any subject | The platform is usable for academics, competitive exams, career preparation, and general learning. |
| Learner-owned workspace | Personal collections, quizzes, and results remain available after a user returns. |
| Simple first, capable underneath | Importing and starting a quiz should feel straightforward even though the platform supports ongoing study. |
| Feedback is part of learning | Results must help users understand mistakes, not merely show a number. |
| Honest about AI accuracy | QuizForge does not claim imported questions or answer keys are factually verified. |
| Private by default | Personal study content is not publicly available in the MVP. |
| Accessible experience | Key activities should be practical on phones and usable with keyboard and assistive technologies. |

---

## 2. Goals and success measures

### 2.1 Product goals

| ID | Goal | Evidence of success |
|---|---|---|
| G-01 | Make the first quiz easy to create | A new learner can create an account, import questions, and save a quiz without help. |
| G-02 | Offer a complete learning session | A learner can complete a quiz, see results, and understand why answers were correct or incorrect. |
| G-03 | Make quizzes reusable | A learner can return to previously saved quizzes and retake them. |
| G-04 | Support multiple learning goals | A learner can maintain separate collections for different subjects and exam/interview preparations. |
| G-05 | Make improvement visible | Learners can view attempt history and meaningful progress summaries. |
| G-06 | Encourage repeat practice | Learners find enough value in saved quizzes and feedback to return regularly. |

### 2.2 North-star metric

**Weekly active learners who complete at least one quiz attempt.** A login or an imported quiz without a completed attempt does not count toward this metric.

### 2.3 Initial measurement framework

These are **proposed pilot targets**, not validated benchmarks or launch commitments.

| Metric | Definition | Initial hypothesis |
|---|---|---|
| Activation rate | Share of newly registered users who save a quiz and complete their first attempt within 7 days | At least 35% |
| Import completion rate | Share of learners starting an import who successfully save a quiz in that session | At least 80% |
| Attempt completion rate | Share of started quiz sessions that are finished and submitted | At least 70% |
| Week-4 learner return | Share of activated users completing an attempt during days 22–28 after signup | At least 20% |
| Repeat practice rate | Share of activated users who complete a second attempt within 14 days | Establish baseline during pilot |

Monitor user-reported inaccuracies, import confusion, abandoned quizzes, and lost-progress complaints alongside these measures.

---

## 3. Target users and needs

### 3.1 Target audience

**Confirmed:** QuizForge serves **all types of learning and interview preparation**. Users should not have to select a predefined profession or subject category to use it.

| User segment | Example goal | Example collection |
|---|---|---|
| Job seekers | Prepare for interviews and aptitude tests | Product Manager Interview Prep |
| Software professionals | Practice technical knowledge | Frontend Developer Interviews |
| School/university students | Revise course material | Biology — Semester 2 |
| Competitive exam candidates | Cover several syllabus areas | Government Job Exam Prep |
| Self-directed learners | Test retention on a personal interest | World History |

### 3.2 Core jobs to be done

- **When** I generate MCQs with an AI assistant, **I want** to turn the output into an interactive quiz, **so that** I can practice without manually formatting each question.
- **When** I am studying multiple topics, **I want** separate collections, **so that** my materials stay organized.
- **When** I take a quiz, **I want** an experience appropriate for practice or self-assessment, **so that** I can learn or test myself intentionally.
- **When** I get answers wrong, **I want** clear explanations, **so that** I understand the concepts I missed.
- **When** I return, **I want** past results and score trends, **so that** I know whether I am improving.

### 3.3 Product-wide assumptions about users

- Users may generate content in any external AI service; QuizForge will not require a connection to that service.
- Some users have never worked with JSON. The import experience must explain what to paste and how to resolve common mistakes.
- A user may study several unrelated topics at the same time.
- A user may take the same quiz repeatedly; every completed attempt matters.
- QuizForge must not imply that an AI answer is correct solely because the import was accepted.

---

## 4. MVP scope

### 4.1 Priority definitions

- **P0 — Required for launch:** Without this, the MVP does not deliver its core promise.
- **P1 — Valuable follow-up:** Intended for a subsequent release, not a reason to delay v1.
- **P2 — Future opportunity:** Explore after learning from actual usage.

### 4.2 Features by priority

| Area | P0 — MVP | P1 — Next | P2 — Later |
|---|---|---|---|
| Accounts | Sign up, sign in/out, recover account, account deletion | Additional sign-in choices | Team and organization accounts |
| Collections | Create, rename, view, delete empty collections | Reorder/customize collections | Nested collections |
| Quiz import | Copyable AI prompt, paste JSON, validation, automatic formatting repairs, save and start Practice | Import local files; more flexible pasted formats | Direct AI generation; document-to-quiz |
| Quiz library | View, rename, move, edit, and delete quizzes | Search, duplicate, tags | Public quiz library |
| Quiz taking | Practice and Exam modes, question navigation, submission | Timers, question shuffling, resume unfinished attempts | Adaptive assessment |
| Results | Score, answer review, explanations, retry | Practice only incorrect questions, bookmarks | Advanced learning recommendations |
| Progress | Overall summary, recent attempts, per-quiz score history, collection coverage | More detailed insights | Personalized study plans |
| Sharing | Personal/private quizzes only | Share-by-link | Collaboration, classrooms, community |
| Business model | Free MVP, no payment flow | Evaluate premium offering | Organizational plans |

### 4.3 Explicit MVP exclusions

The following are **not** part of v1:

- Generating MCQs within QuizForge using a built-in AI service.
- Shared or public quizzes, team collaboration, classroom workflows, and leaderboards.
- Multi-answer, short-answer, essay, and other non-single-answer question types.
- Questions requiring images, audio, video, or other rich media.
- PDF/document upload, extraction, or automatic conversion to questions.
- Timed exams, advanced proctoring, certificates, and exam scheduling.
- In-progress quiz sync or guaranteed resume after closing the app.
- Native mobile applications, offline mode, subscription management, and payments.

### 4.4 Scope guardrail

**The complete MVP learning loop is:** **Create account → Organize → Import → Save and start Practice → Review → Track → Retry.** A new feature should be added to v1 only if it meaningfully improves this loop or is necessary for user trust and safety.

---

## 5. Product structure and terminology

The product uses these **user-facing concepts**. This section describes product behavior, not how information must be stored.

| Term | Definition |
|---|---|
| Account | A learner's personal QuizForge identity and workspace. |
| Collection | A group of quizzes organized around a subject, examination, goal, or theme. |
| Quiz | A named set of multiple-choice questions that can be taken repeatedly. |
| Question | An MCQ with possible answers, one correct answer, and optionally an explanation. |
| Mode | The type of quiz experience: Practice or Exam. |
| Attempt | A single occasion on which a user starts and finishes a quiz. |
| Results | The score and question-level review for one completed attempt. |
| Progress | The learner's activity and performance summaries across completed attempts. |

**Working assumption:** Each saved quiz belongs to exactly one collection at a time, and may be moved to another collection. Collections are created by learners, not selected from a mandatory subject taxonomy.

---

## 6. Primary user journeys

### J-01 — First-time learner starts practicing

**Starting point:** A visitor with no QuizForge account.

1. Reads a simple description of how AI-generated questions become quizzes.
2. Creates an account and reaches the dashboard.
3. Sees a helpful empty state and creates a collection, such as “Accounting Interview Prep.”
4. Opens **Create Quiz** and copies a suggested AI prompt.
5. Uses an external AI assistant to create MCQs and copies the JSON response.
6. Pastes the content into QuizForge. QuizForge fixes supported formatting errors and flags any remaining issues.
7. Chooses a collection and selects **Save and start Practice**.
8. Answers the questions and submits the quiz.
9. Reviews the score, correct answers, and explanations.

**Successful outcome:** A saved quiz and completed attempt are visible when the learner returns.

### J-02 — Returning learner takes an exam-style quiz

1. Signs in and sees recent quizzes and learning activity.
2. Opens a previously saved quiz.
3. Reviews its question count and previous attempt history.
4. Selects Exam Mode.
5. Answers questions, revises choices, and submits.
6. Receives a score and question-level review.
7. Returns later to compare results with past attempts.

**Successful outcome:** The new attempt is recorded separately and progress summaries reflect the completed quiz.

### J-03 — Learner corrects an invalid import

1. Pastes an AI response containing malformed or unsupported JSON.
2. Sees an understandable explanation of what needs correction.
3. Edits or replaces the pasted content without losing it unexpectedly.
4. Validates again, previews the questions, and fixes questionable answers.
5. Saves a valid quiz.

**Successful outcome:** The learner can recover independently from common import mistakes.

### J-04 — Learner organizes and edits existing content

1. Opens a collection and locates a quiz.
2. Renames or moves the quiz if necessary.
3. Notices an inaccurate answer, opens Edit Quiz, and corrects it.
4. Saves the revised quiz and takes it again.
5. Reviews an older attempt, which must still represent the original questions and answers used at that time.

**Successful outcome:** Updating learning material does not retroactively alter historical results.

### J-05 — Learner returns to monitor progress

1. Opens the dashboard or Progress area.
2. Sees completed attempts, average accuracy, and recent activity.
3. Opens a quiz with several past attempts and compares scores.
4. Identifies quizzes with lower scores and chooses one to practice again.

**Successful outcome:** Progress information is understandable and motivates a concrete next learning action.

---

## 7. Functional requirements and acceptance criteria

The IDs in this section identify **product requirements** for design review and QA. They do not imply any particular implementation.

### 7.1 Accounts and personal workspace

| ID | Priority | Requirement |
|---|---|---|
| FR-ACC-01 | P0 | Visitors can create a personal account. |
| FR-ACC-02 | P0 | Registered learners can sign in and sign out. |
| FR-ACC-03 | P0 | Learners have a way to recover access to their accounts. |
| FR-ACC-04 | P0 | Learners can return on another supported device and access their saved study materials and completed results. |
| FR-ACC-05 | P0 | Accounts and their quizzes, collections, and attempts are private to their owners. |
| FR-ACC-06 | P0 | Learners can request account deletion with a clear explanation and confirmation. |

**Acceptance criteria**

- A new user can complete registration and reach an empty personal dashboard.
- A returning user can sign in and find previous saved quizzes and completed attempts.
- A signed-out visitor cannot view a private learner's study materials or results.
- Errors in sign-in and recovery are clear without revealing another person's private details.
- Account deletion communicates the consequences before the user confirms.

**Working assumption:** Email-based registration is available in v1. Additional sign-in methods may be considered after launch.

### 7.2 Collections

| ID | Priority | Requirement |
|---|---|---|
| FR-COL-01 | P0 | Learners can create a collection with a name and optional description. |
| FR-COL-02 | P0 | Learners can view all their collections and the quizzes within each one. |
| FR-COL-03 | P0 | Learners can rename or change a collection's description. |
| FR-COL-04 | P0 | Learners can delete an empty collection after confirmation. |
| FR-COL-05 | P0 | A collection displays a quiz count and basic learning activity or coverage where available. |

**Acceptance criteria**

- Empty or whitespace-only collection names cannot be saved.
- Renaming a collection does not affect its quizzes or past results.
- A collection with quizzes cannot be deleted until its quizzes have been moved or deleted.
- A new collection displays an intentional empty state with a clear action to add a quiz.

### 7.3 AI prompt and JSON import

| ID | Priority | Requirement |
|---|---|---|
| FR-IMP-01 | P0 | Provide a reusable prompt users can copy into any AI assistant to request QuizForge-compatible MCQs. |
| FR-IMP-02 | P0 | The prompt clearly asks for a topic, difficulty, number of questions, answer options, correct answers, and helpful explanations. |
| FR-IMP-03 | P0 | Learners can paste generated JSON into a clearly labeled import area. |
| FR-IMP-04 | P0 | Imports containing a single surrounding Markdown code fence are accepted without requiring manual cleanup. |
| FR-IMP-05 | P0 | Invalid or unsupported content produces understandable, actionable error messages. |
| FR-IMP-06 | P0 | QuizForge automatically repairs supported formatting errors. Create Quiz opens Practice directly so learners first see questions in the player. |
| FR-IMP-07 | P0 | Learners can provide a quiz title and choose a collection before saving. |
| FR-IMP-08 | P0 | Successfully saved quizzes can immediately be found in the library and taken. |
| FR-IMP-09 | P0 | Importing content does not require QuizForge to contact or connect to the user's AI provider. |

**Supported content in v1 (product-level rules)**

- Text-based questions with **exactly one** correct answer.
- **2–6 distinct answer options** per question; four is the recommended default.
- A quiz has at least one question.
- Each question contains question text, options, and a specified correct answer.
- Explanations are strongly encouraged but optional.
- Question order is preserved on import.
- **Working assumption:** Up to 100 questions per quiz in v1. A clear message explains the limit if exceeded.

**Acceptance criteria**

- A sample response produced using the built-in prompt can be pasted, saved, and taken in Practice.
- Saving requires valid quiz content with questions, enough options, and valid answer indexes. Formatting errors beyond the repair allowlist block saving.
- Error messages identify the affected question or part of the content whenever possible.
- The learner can correct an invalid import without losing all pasted content.
- Practice preserves the imported question wording and option order. Answer feedback appears after checking a selection or submitting.
- An unobtrusive note reminds users that AI-generated answers may be inaccurate and should be reviewed.

**Boundary:** The exact JSON field names, format specification, schema versioning, parsing strategy, and validation implementation are defined in the **TDD**, not this PRD. The user-facing prompt and examples must match the final supported format.

### 7.4 Quiz library and management

| ID | Priority | Requirement |
|---|---|---|
| FR-QUIZ-01 | P0 | Learners can view all owned quizzes and which collection each belongs to. |
| FR-QUIZ-02 | P0 | Quiz summaries show at least the title, question count, and recent attempt information when available. |
| FR-QUIZ-03 | P0 | Learners can open a quiz detail page with Practice and Exam options. |
| FR-QUIZ-04 | P0 | Learners can rename a quiz or move it to another collection. |
| FR-QUIZ-05 | P0 | Learners can edit question text, options, correct answers, and explanations. |
| FR-QUIZ-06 | P0 | Learners can delete a quiz after explicit confirmation. |
| FR-QUIZ-07 | P0 | Past attempt results remain historically accurate if a quiz is subsequently edited. |
| FR-QUIZ-08 | P1 | Learners can search quizzes by title. |

**Acceptance criteria**

- A quiz may be retaken any number of times.
- Moving a quiz changes its collection without erasing its attempt history.
- After an answer is corrected, future attempts use the revised content.
- Earlier attempts continue to show the questions, correct answers, and scores applicable when those attempts were completed.
- Deletion clearly warns the learner that the quiz and its associated attempt history will no longer be available.

**Working assumption:** Deleting a quiz also deletes the learner-visible history associated with that quiz. The exact lifecycle and retention behavior will be documented in the TDD and privacy policy.

### 7.5 Quiz-taking experience: shared requirements

| ID | Priority | Requirement |
|---|---|---|
| FR-PLAY-01 | P0 | Before starting, learners can choose Practice or Exam Mode. |
| FR-PLAY-02 | P0 | A question displays its text and all answer options clearly. |
| FR-PLAY-03 | P0 | Learners can select only one answer for each question. |
| FR-PLAY-04 | P0 | Learners can move to the previous/next question and jump to a question directly. |
| FR-PLAY-05 | P0 | The interface shows the current question number, total questions, and answered/unanswered status. |
| FR-PLAY-06 | P0 | Learners can finish a quiz and receive a saved, understandable result. |
| FR-PLAY-07 | P0 | Starting another attempt does not overwrite earlier completed attempts. |
| FR-PLAY-08 | P0 | Leaving unfinished quizzes is explained clearly; returning to the same unfinished position is not guaranteed in v1. |

**Acceptance criteria**

- The quiz is usable without forcing answers in question order.
- Answer choices remain intact while navigating within an active session unless a mode's check/lock behavior applies.
- Unanswered questions are clearly identified before final submission.
- Retaking a quiz starts a new attempt.
- Users are warned where feasible before leaving an unfinished quiz.

### 7.6 Practice Mode

**Purpose:** Learn with optional immediate feedback while moving through a quiz.

| ID | Priority | Requirement |
|---|---|---|
| FR-PRAC-01 | P0 | After choosing an option, a learner can select **Check Answer**. |
| FR-PRAC-02 | P0 | Checking shows whether the answer is correct, the correct option, and the explanation when provided. |
| FR-PRAC-03 | P0 | Once checked, the answer to that question cannot be changed for that attempt. |
| FR-PRAC-04 | P0 | Learners may move among questions and finish practice even if some remain unanswered. |
| FR-PRAC-05 | P0 | When practice finishes, all selected-but-not-yet-checked answers are evaluated as part of the final result. |

**Acceptance criteria**

- The correct answer is not revealed before the learner chooses to check it.
- Checked questions remain visibly checked when revisited.
- Completing practice creates a saved result that includes correct, incorrect, and unanswered counts.
- Missing explanations display a neutral “No explanation provided” message rather than appearing broken.

### 7.7 Exam Mode

**Purpose:** Simulate a self-assessment by withholding feedback until submission.

| ID | Priority | Requirement |
|---|---|---|
| FR-EXAM-01 | P0 | Correct answers and explanations remain hidden during the exam. |
| FR-EXAM-02 | P0 | Learners can change selected answers freely before final submission. |
| FR-EXAM-03 | P0 | Final submission warns when questions remain unanswered and allows the learner to go back. |
| FR-EXAM-04 | P0 | After submission, the learner receives results and full answer review. |

**Acceptance criteria**

- Feedback is not shown before final submission.
- The selected option saved for each question is the learner's final pre-submission choice.
- Unanswered questions receive no credit.
- The learner cannot change answers after the attempt is completed.

### 7.8 Results and answer review

| ID | Priority | Requirement |
|---|---|---|
| FR-RES-01 | P0 | Every completed attempt has a results summary with its quiz title, mode, completion date, and score. |
| FR-RES-02 | P0 | Results show correct, incorrect, and unanswered question counts. |
| FR-RES-03 | P0 | The learner can review each question, their selected answer, the correct answer, and its explanation (if available). |
| FR-RES-04 | P0 | Users can retry the quiz or return to its collection/library. |
| FR-RES-05 | P0 | Completed results remain available for later review unless the relevant quiz/account is deleted. |

**Scoring policy for v1**

- **1 point** for a correct answer.
- **0 points** for an incorrect or unanswered question.
- No negative marking or partial credit.
- **Percentage score = (number of correct answers ÷ total questions) × 100**.
- Display percentages consistently, rounded for presentation if needed.

**Acceptance criteria**

- A five-question attempt with two correct, one incorrect, and two unanswered responses displays **40%** and the corresponding counts.
- The score does not change when the same result is reopened.
- An older attempt remains understandable after a quiz is edited.
- Visual indicators of correctness include readable text or symbols, not color alone.

### 7.9 Dashboard and progress

| ID | Priority | Requirement |
|---|---|---|
| FR-PROG-01 | P0 | Dashboard displays a clear starting point for creating quizzes and opening collections. |
| FR-PROG-02 | P0 | Dashboard shows total saved quizzes, number of collections, completed attempts, and overall average accuracy. |
| FR-PROG-03 | P0 | Learners can view their recent completed attempts and open their results. |
| FR-PROG-04 | P0 | Each quiz displays its attempt history and score trend when there are multiple attempts. |
| FR-PROG-05 | P0 | Collections display progress coverage, where helpful. |
| FR-PROG-06 | P0 | Empty and insufficient-data states use plain explanations instead of misleading charts or percentages. |

**Metric definitions for consistent user experience**

- **Completed attempts:** All finished, submitted quiz sessions, including retries.
- **Overall average accuracy:** Arithmetic average of percentages across all completed attempts. Label it as **average attempt score**, not subject mastery.
- **Per-quiz score history:** Scores from completed attempts on the same quiz, presented in chronological order.
- **Collection coverage:** Percentage of current quizzes within the collection attempted at least once, regardless of score.
- **Never-attempted quizzes:** Not included in average attempt score; may be included in collection coverage as not yet attempted.

**Acceptance criteria**

- The dashboard updates after a newly completed attempt.
- A first-time learner sees useful next actions rather than zeros presented as failure.
- A single-attempt quiz does not show an invented trend.
- A learner can distinguish completed quizzes, repeated attempts, and collection coverage.

### 7.10 Settings and account controls

| ID | Priority | Requirement |
|---|---|---|
| FR-SET-01 | P0 | Learners can view basic account details and access sign-out/account recovery controls. |
| FR-SET-02 | P0 | Learners can initiate account deletion with an explicit warning about the loss of saved content and results. |
| FR-SET-03 | P0 | Any privacy-related or policy explanations use understandable language. |

---

## 8. Information architecture and required screens

### 8.1 Main navigation

The authenticated platform should offer:

1. **Dashboard** — overview and quick return to learning.
2. **Collections** — organized study topics and goals.
3. **My Quizzes** — all saved quizzes across collections.
4. **Progress** — performance history and trends.
5. **Account / Settings** — profile and account management.
6. **Create Quiz** — prominent action accessible from main learning screens.

### 8.2 Screen inventory

| Screen | Essential content / actions |
|---|---|
| Landing | Clear value proposition and explanation of the AI → QuizForge flow; signup/sign-in actions |
| Signup / Sign-in / Recovery | Account entry and understandable guidance/errors |
| New-user dashboard | Clear empty states and steps for creating a first collection and quiz |
| Returning-user dashboard | Key counts, recent quizzes, attempts, and next actions |
| Collections list | View, create, rename, and delete collections |
| Collection detail | Collection description, quizzes, basic coverage, add/create quiz action |
| Create quiz / Import | Reusable AI prompt, paste area, validation results, save and start Practice |
| Quiz editor | Update quiz title, metadata, questions, options, answers, and explanations |
| My Quizzes | View saved quizzes and their collection/attempt summaries |
| Quiz detail | Question count, Practice/Exam actions, history, manage actions |
| Practice player | Question, options, Check Answer, immediate feedback, navigation |
| Exam player | Question, options, navigation, submission, no early feedback |
| Results / Review | Score, question-by-question feedback, Retry, Back to Quiz |
| Progress | Summary metrics, per-quiz history, collection coverage |
| Settings | Account info, sign out, recovery guidance, delete account |

### 8.3 Navigation and interaction expectations

- The primary action should be obvious on every screen.
- Quiz question text and answer options must be easy to read on mobile and desktop.
- Action labels should use familiar language instead of technical terms where possible.
- Destructive actions require confirmation.
- Unsaved changes should trigger a warning where the environment reasonably supports it.
- Users should always have a clear way back to the quiz, collection, or dashboard.

---

## 9. Content quality, import guidance, and limitations

### 9.1 AI prompt experience

The product should provide an easy-to-copy prompt that lets learners specify:

- Subject or topic.
- Intended difficulty.
- Number of questions.
- Requirement for multiple-choice options, a single correct answer, and explanations.
- Instruction to return only the supported QuizForge-compatible JSON content.

**Content experience requirement:** A learner should not need to design a JSON structure from scratch. Exact prompt text and formal data formatting will be coordinated with the TDD.

### 9.2 AI answer accuracy

QuizForge checks that the imported content is **usable as a quiz**, not that every answer is objectively true. Therefore:

- The saved-quiz editor allows learners to inspect and correct answers.
- A brief reminder should encourage reviewing AI-generated content before relying on it.
- Explanations should be shown when available, but must not be presented as independently verified by QuizForge.
- Incorrect answer keys discovered later must be editable without changing the meaning of past results.

### 9.3 Content boundaries

**Working assumptions for v1:** text-only MCQs; 1–100 questions per quiz; 2–6 options per question; no embedded media. If input exceeds supported limits, explain the limitation and what the learner can do next. Detailed format rules and constraints will be in the TDD.

---

## 10. Empty states, errors, and exception handling

| Scenario | Expected user experience |
|---|---|
| New account with no content | Helpful instructions to create a collection or import a quiz. |
| Collection with no quizzes | Visible action to create or add a quiz. |
| Import contains invalid JSON | Actionable error; pasted content stays available for correction. |
| Import has a missing or invalid answer | Indicate which question needs correction; prevent saving until resolved. |
| AI wraps JSON in a single code fence | The import remains usable without manual fence removal. |
| Question has no explanation | Allow it; review displays a neutral missing-explanation label. |
| User tries to delete a nonempty collection | Explain that quizzes must first be moved or deleted. |
| User tries to finish with unanswered questions | Show the count and provide a choice to continue or submit. |
| User navigates away from an unfinished quiz | Warn about potential loss of unfinished progress where possible. |
| A save or submit fails | Explain what happened, provide a retry path, and do not falsely claim success. |
| Session expires during a task | Explain that the user must sign in again; retain work where reasonably possible. |
| A deleted quiz is opened from an old link | Friendly unavailable-content message and return navigation. |
| Quiz has no previous attempts | Show “Not attempted yet,” not a fabricated score or trend. |
| Quiz is edited after previous attempts | Historical review remains faithful to the original completed attempt. |
| A user has no completed attempts | Progress shows a useful empty state rather than an average of 0%. |

---

## 11. User experience, accessibility, and trust requirements

### 11.1 Usability principles

- Prefer a calm, distraction-free study experience.
- Use predictable answer selection, question navigation, and feedback patterns.
- Distinguish Practice Mode from Exam Mode before the learner starts.
- Clearly label completed, unfinished, correct, incorrect, and unanswered states.
- Show progress information without suggesting more precision or learning mastery than the data supports.

### 11.2 Responsive and inclusive experience

- Main workflows work on commonly used mobile, tablet, and desktop screens.
- Core actions are keyboard-accessible and readable with assistive technology.
- Correct/incorrect indicators do not rely on color alone.
- Text is readable, interactive choices have comfortable touch targets, and forms expose understandable errors.
- Graphs have accompanying explanations or readable values.
- **Target:** WCAG 2.2 AA for core MVP experiences.

### 11.3 Privacy and learner trust

- User-created quizzes, answer keys, and results are private by default.
- A learner cannot see another learner's private materials or results.
- QuizForge does not send pasted content to an external AI service as part of the v1 import flow.
- The consequences of deleting quizzes, collections, or accounts must be communicated plainly.
- Learners should be able to distinguish imported AI material from information verified by the platform; v1 does not claim independent verification.

---

## 12. Dependencies and decisions

### 12.1 Confirmed decisions

| Decision | Status |
|---|---|
| Product name is **QuizForge** | Confirmed |
| Broad audience: learning, exams, and interview preparation | Confirmed |
| Full preparation platform as the initial product | Confirmed |
| User-generated AI questions are imported through JSON | Confirmed |
| Interactive quiz experience with answer verification | Confirmed |
| Accounts, saved quizzes, and progress tracking in the MVP | Confirmed |

### 12.2 Working MVP assumptions

| ID | Default decision | Reason |
|---|---|---|
| A-01 | Responsive, web-first product | Makes the core experience available across common devices. |
| A-02 | Email-based accounts | Establishes a familiar entry and recovery experience. |
| A-03 | Private quizzes, no sharing at launch | Keeps personal learning and user trust central. |
| A-04 | Each quiz belongs to one collection | Creates a simple organization model. |
| A-05 | Single-answer, text-only MCQs | Supports an understandable first assessment experience. |
| A-06 | Both Practice and Exam modes in MVP | Serves learning and self-assessment needs. |
| A-07 | No required timer in MVP | Avoids complexity unrelated to the first learning loop. |
| A-08 | Completed attempts are saved; unfinished attempts may not resume | Sets realistic user expectations for v1. |
| A-09 | Deleting a nonempty collection is blocked | Reduces accidental loss of study materials. |
| A-10 | Quiz deletion also removes associated learner-visible history | Keeps deletion behavior straightforward and predictable. |
| A-11 | English interface at launch; question content is not restricted to English | Focuses initial UX while allowing diverse study topics. |
| A-12 | Up to 100 questions, with 2–6 options each | Sets a practical, understandable initial content boundary. |
| A-13 | The MVP is free to use | Allows the team to validate usefulness before monetization. |

**No additional product decisions are required to use this PRD as a design baseline.** Working assumptions should be reviewed before release and recorded if changed.

### 12.3 Decisions intentionally delegated to the TDD

The TDD will define the implementation choices needed to satisfy the user-facing requirements, including architecture, technology selections, how content and history are represented, the exact JSON format, interfaces between components, data protection implementation, and operational controls. These implementation choices should **not** change the promised product behavior without updating this PRD.

---

## 13. Product risks and mitigations

| Risk | Product impact | Product response |
|---|---|---|
| AI produces incorrect questions or answer keys | Learners may study inaccurate information | Accuracy reminder, helpful explanations, correction after saving |
| JSON feels too technical | Users abandon import | Copyable prompts, simple guidance, understandable validation errors |
| The app feels like a one-time converter | Low repeat engagement | Saved library, retries, results, meaningful progress views |
| Quiz editing changes what old scores mean | Learner trust erodes | Preserve historical attempt content and results |
| Users confuse coverage with mastery | Misleading confidence | Use clearly defined labels and avoid unsupported “mastery” claims |
| Users accidentally delete work | Loss of trust | Confirmation, warnings, safe collection deletion rule |
| MVP scope grows too large | Slow launch and fragmented experience | Prioritize P0 learning loop, defer advanced features |
| Learners cannot use the app comfortably on phones | Drop-off during practice | Mobile-first design and usability testing of core flows |
| Privacy expectations are unclear | Reduced trust and adoption | Private default, clear policies and account controls |

---

## 14. Release milestones and validation

These are **product delivery milestones**, not an engineering schedule. No dates or development durations are assumed.

| Milestone | User-visible outcome | Exit condition |
|---|---|---|
| M1 — Workspace | Learner can register, sign in, and organize collections | Account and collection journeys are understandable and consistent |
| M2 — Quiz creation | Learner can use the prompt, paste JSON, resolve validation errors, and start Practice | Complete import-to-Practice journey succeeds with representative content |
| M3 — Quiz experience | Learner can complete Practice and Exam modes | Navigation, answer feedback, submission, and results behave as defined |
| M4 — Learning history | Learner can revisit quizzes, attempts, and progress | History is accurate, meaningful, and remains valid after quiz edits |
| M5 — MVP readiness | Entire product is reliable and usable | Release acceptance checklist is satisfied across supported devices |

### 14.1 Recommended validation activities

- Ask participants from **at least three distinct target segments** to complete the import-and-practice flow.
- Test both users comfortable with JSON and users unfamiliar with it.
- Test a learner's first quiz, a returning learner's retry, and an incorrect-import recovery.
- Check whether users understand the difference between Practice and Exam modes without explanation.
- Ask learners to interpret dashboard metrics and verify they do not mistake quiz coverage for subject mastery.
- Use findings to update confusing labels and flow steps before general release.

---

## 15. MVP release acceptance checklist

### Accounts and organization

- [ ] A new learner can sign up, sign in, sign out, and recover access.
- [ ] A returning learner can reopen previously saved content.
- [ ] Personal quizzes and results remain private.
- [ ] Collections can be created, renamed, viewed, and safely deleted when empty.

### Import and library

- [ ] The prompt explains how to obtain QuizForge-compatible MCQs from an external AI assistant.
- [ ] A valid AI-generated quiz can be pasted, saved, and opened directly in Practice.
- [ ] Invalid or unsupported imports show understandable errors and preserve work for correction.
- [ ] A saved quiz appears in the correct collection and the overall quiz library.
- [ ] A learner can rename, move, edit, and delete a quiz with the expected confirmations.

### Quiz taking and results

- [ ] Practice Mode reveals feedback only after **Check Answer** and locks checked answers.
- [ ] Exam Mode hides correct answers until submission.
- [ ] Learners can navigate questions, revise unsubmitted Exam answers, and leave questions unanswered.
- [ ] Completed results correctly show score, correct, incorrect, and unanswered counts.
- [ ] Per-question review shows chosen answer, correct answer, and any available explanation.
- [ ] Retaking a quiz creates a separate completed attempt.
- [ ] Past scores and review remain historically accurate after editing the quiz.

### Progress and experience

- [ ] Dashboard and Progress screens use the metric definitions in this PRD.
- [ ] Attempt history and score trends update after completing a quiz.
- [ ] Empty states, error states, mobile views, and keyboard navigation are usable.
- [ ] Privacy statements and destructive-action warnings are clear.
- [ ] Representative learners can finish the first-time and returning-user journeys without assistance.

---

## 16. Future product roadmap (not MVP commitments)

### Phase 2 — Better individual learning

- Wrong-answer-only retries and bookmarked questions.
- Notes on questions and quizzes.
- Timed exams and configurable question order.
- Save and resume unfinished attempts.
- Quiz search, tagging, duplication, and local file import.
- More detailed progress insights and learning reminders.
- Additional question types and richer content formats.

### Phase 3 — Sharing, community, and built-in AI

- Private share links and public quiz publishing.
- Community question collections and user-generated discoverability.
- Study groups, classroom workflows, and collaborative question banks.
- Optional built-in AI question generation and AI-assisted review.
- More advanced adaptive learning and study-plan experiences.
- Monetization based on validated user needs and usage patterns.

Roadmap ideas should be prioritized using evidence from learner interviews, activation, repeat practice, and feedback—not treated as implied v1 requirements.

---

## 17. Product handoff summary

**QuizForge** is an AI-agnostic, account-based preparation platform for **any subject, exam, or interview**. Learners generate text-based, single-answer MCQs using an external AI assistant, import the result as JSON, review and save quizzes in personal collections, and take those quizzes in Practice or Exam Mode. They receive explanations, retain completed attempts, and use clear progress summaries to improve over time.

**The MVP is successful when learners can complete and repeat that full workflow with confidence, not merely when JSON is converted into a quiz.**

**Next artifact:** A separate **Technical Design Document (TDD)** should define how to implement the requirements and product behaviors established here.
