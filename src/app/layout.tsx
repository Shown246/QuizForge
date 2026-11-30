import type { Metadata } from 'next';
import Link from 'next/link';
import { MainNavigation } from '../components/MainNavigation';
import './globals.css';
export const metadata: Metadata = { title: 'QuizForge', description: 'Turn reviewed quiz JSON into private practice.' };
export default function Layout({ children }: Readonly<{
    children: React.ReactNode;
}>) {
    return <html lang="en"><body>
        <a className="skip" href="#main">Skip to content</a>
        <header className="site-header"><div className="site-header-inner">
            <Link className="brand" href="/"><span className="brand-mark" aria-hidden="true"/>QuizForge</Link>
            <MainNavigation/>
        </div></header>
        <main id="main" tabIndex={-1}>{children}</main>
    </body></html>;
}
