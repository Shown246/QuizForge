import Link from 'next/link';
import { AuthForm } from '../../features/identity/client/AuthForm';
import { ClearUnavailable } from '../../features/identity/client/ClearUnavailable';
export default function AccountUnavailable() {
    return <><ClearUnavailable/><h1>Account unavailable</h1><p>Your email must be verified and your account active to use the workspace. An account pending deletion remains unavailable while background removal finishes.</p><Link href="/verify-email">Request a fresh verification link</Link><p><Link href="/sign-in">Return to sign in</Link></p><AuthForm action="sign-out"/></>;
}
