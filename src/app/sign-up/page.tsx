import { AuthForm } from '../../features/identity/client/AuthForm';
export default function Page() { return <><h1>Create account</h1><p>Verify your email before using your workspace. Use at least eight characters for your password.</p><AuthForm action="sign-up" /></>; }
