import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';
export const metadata: Metadata = { title: 'QuizForge', description: 'Turn reviewed quiz JSON into private practice.' };
export default function Layout({ children }: Readonly<{
    children: React.ReactNode;
}>) {
    return <html lang="en"><body><a className="skip" href="#main">Skip to content</a><header><Link href="/">QuizForge</Link><nav aria-label="Main navigation">{[['Dashboard', '/dashboard'], ['Collections', '/collections'], ['My Quizzes', '/quizzes'], ['Progress', '/progress'], ['Settings', '/settings'], ['Create Quiz', '/quizzes/new']].map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}</nav></header><main id="main">{children}</main></body></html>;
}
