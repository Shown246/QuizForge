'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
export function MainNavigation() {
    const guest = usePathname() === '/guest';
    const links = guest ? [['Guest workspace', '/guest'], ['Sign in', '/sign-in'], ['Create account', '/sign-up']] : [['Dashboard', '/dashboard'], ['Collections', '/collections'], ['My Quizzes', '/quizzes'], ['Progress', '/progress'], ['Settings', '/settings'], ['Create Quiz', '/quizzes/new']];
    return <nav aria-label="Main navigation">{links.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}</nav>;
}
