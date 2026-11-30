import { AuthForm } from '../../features/identity/client/AuthForm';
export default function Page() { return <section className="auth-card"><h1>Recover your account</h1><p>Request a fresh recovery link. The response is the same whether an account exists or not.</p><AuthForm action="recovery" /></section>; }
