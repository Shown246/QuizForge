import type { Metadata } from 'next';
import Link from 'next/link';
import { MainNavigation } from '../components/MainNavigation';
import './globals.css';
export const metadata: Metadata = { title: 'QuizForge', description: 'Turn reviewed quiz JSON into private practice.' };
export default function Layout({ children }: Readonly<{
    children: React.ReactNode;
}>) {
    return <html lang="en"><body><a className="skip" href="#main">Skip to content</a><header><Link href="/">QuizForge</Link><MainNavigation/></header><main id="main">{children}</main></body></html>;
}
