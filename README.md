# QuizForge

**Make your own quizzes. Practice at your pace. See how you’re improving.**

QuizForge is a focused study app for turning learning material into quizzes you can use again and again. Organize quizzes into collections, work through them in Practice or Exam mode, and review your results when you finish.

## What you can do

- **Create quizzes from your own questions** or bring in a quiz using QuizForge’s JSON format.
- **Keep things organized** with collections and see your progress across your quizzes.
- **Practice with feedback** as you go, or take an **Exam** and check your answers at the end.
- **Review completed attempts** with your answers, score, and the quiz version you took.
- **Get started as a guest** in a private browser workspace, or create an account to keep your study space associated with your account.

QuizForge is designed for individual study. Your quizzes and results are private to you; guest work is stored in that browser and is kept for seven days.

## Getting started

Open QuizForge and choose **Try as guest** to begin without creating an account. You can also register and sign in to use your account-based study space.

To create a quiz, add questions and answer choices, then choose the correct answer for each question. You can organize it in a collection and start practicing whenever you’re ready.


## For contributors

QuizForge is built with Next.js and Supabase. The product requirements and implementation decisions are documented in [`docs/`](docs/), including the [product requirements](docs/QuizForge_MVP_PRD.md), [architecture guide](docs/ARCHITECTURE.md), and [development tasks](docs/TASKS.md).

To run the project locally, use Node 24.18.0 and npm 11.15.0, configure an isolated development Supabase project using [`.env.example`](.env.example), then run:

```sh
npm ci
npm run dev
```

See the architecture guide for database setup, environment details, and verification commands. Never use production credentials or data for local development.
