'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
export function MainNavigation() {
    const pathname = usePathname();
    const guest = pathname === '/guest';
    const links = guest ? [['Guest workspace', '/guest'], ['Sign in', '/sign-in'], ['Create account', '/sign-up']] : [['Dashboard', '/dashboard'], ['Collections', '/collections'], ['My Quizzes', '/quizzes'], ['Progress', '/progress'], ['Settings', '/settings'], ['Create Quiz', '/quizzes/new']];
    return <nav className="site-nav" aria-label="Main navigation">{links.map(([label, href]) => {
        const current = pathname === href;
        const parent = !current && pathname !== '/quizzes/new' && ['/collections', '/quizzes'].includes(href) && pathname.startsWith(`${href}/`);
        return <Link key={href} href={href} aria-current={current ? 'page' : parent ? 'location' : undefined}
            className={href === '/quizzes/new' || href === '/sign-up' ? 'button button-primary' : undefined}>
            {href === '/quizzes/new' && <span aria-hidden="true">+</span>}{label}
        </Link>;
    })}</nav>;
}
