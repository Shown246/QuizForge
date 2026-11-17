'use client';
import { useId, useRef, type ReactNode } from 'react';
export function TextField({ label, error, ...props }: {
    label: string;
    error?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) { const id = useId(); return <div><label htmlFor={id}>{label}</label><input {...props} id={id} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}/>{error && <p id={`${id}-error`} role="alert">{error}</p>}</div>; }
export function RadioGroup({ legend, name, options, value, onChange }: {
    legend: string;
    name: string;
    options: string[];
    value?: number;
    onChange: (value: number) => void;
}) { return <fieldset><legend>{legend}</legend>{options.map((option, index) => <label key={index}><input type="radio" name={name} value={index} checked={value === index} onChange={() => onChange(index)}/>{option}</label>)}</fieldset>; }
export function Status({ children, error = false }: {
    children: ReactNode;
    error?: boolean;
}) { return <p role={error ? 'alert' : 'status'} tabIndex={-1}>{children}</p>; }
export function Dialog({ title, children, trigger }: {
    title: string;
    children: ReactNode;
    trigger: string;
}) { const ref = useRef<HTMLDialogElement>(null); const opener = useRef<HTMLButtonElement>(null); const id = useId(); return <><button ref={opener} onClick={() => ref.current?.showModal()}>{trigger}</button><dialog ref={ref} aria-labelledby={id} onClose={() => opener.current?.focus()}><h2 id={id}>{title}</h2>{children}<button onClick={() => ref.current?.close()}>Close</button></dialog></>; }
