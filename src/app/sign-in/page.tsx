import { AuthForm } from '../../features/identity/client/AuthForm';
import Link from 'next/link';
export default function Page() { return <section className="auth-card"><h1>Sign in</h1><p>Access your private study workspace.</p><AuthForm action="sign-in" /><p><Link href="/guest">Continue as guest</Link> — Keep study work in this browser for seven days. Signing in or creating an account deletes guest data.</p></section>; }
