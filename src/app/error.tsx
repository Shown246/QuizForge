'use client';
export default function ErrorPage({ reset }: { reset(): void }) { return <><h1>Unable to load this page</h1><p>The service may be temporarily unavailable. Please retry.</p><button onClick={reset}>Try again</button></>; }
