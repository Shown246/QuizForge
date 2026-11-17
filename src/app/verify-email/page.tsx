import { AuthForm } from '../../features/identity/client/AuthForm';
export default function Page() { return <><h1>Verify your email</h1><p>Check your email and select Continue in the verification link. You can request a fresh link below.</p><AuthForm action="resend" /></>; }
