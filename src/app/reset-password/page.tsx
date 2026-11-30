import { AuthForm } from '../../features/identity/client/AuthForm';
export default function Page() { return <section className="auth-card"><h1>Set a new password</h1><p>After confirming your recovery link, choose a new password within five minutes.</p><AuthForm action="reset" /></section>; }
