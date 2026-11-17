'use client';
import { useEffect, useState } from 'react';
export function LocalTime({ value }: { value: string }) {
    const [label, setLabel] = useState(value);
    useEffect(() => {
        // The learner's timezone becomes available after the server render.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setLabel(new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }));
    }, [value]);
    return <time dateTime={value} title={value}>{label}</time>;
}
