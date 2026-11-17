'use client';
import { useEffect, useState } from 'react';
import { DeleteControls } from './DeleteControls';
import { uuid } from '../../collections/domain/validation';
import { loadTab } from '../../../lib/storage/tab';
import { validDeletionPending } from '../contracts/deletion';
export function PendingDeletions({owner}:{owner:string}) {
    const [requests,setRequests]=useState<{id:string;revision:number}[]>([]);
    useEffect(()=>{
        try {const prefix=`quizforge:${owner}:delete:quiz:`;
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setRequests(Object.keys(sessionStorage).filter(k=>k.startsWith(prefix)&&uuid.test(k.slice(prefix.length))).flatMap(k=>{const pending=loadTab(k,owner,validDeletionPending).value;return pending?.revision?[{id:k.slice(prefix.length),revision:pending.revision}]:[];}));
        } catch {/* Unavailable storage is explained by the originating form. */}
    },[owner]);
    return requests.length ? <section aria-label="Unconfirmed deletion requests"><h2>Unconfirmed deletion requests in this tab</h2><p>A lost response can leave a request uncertain. Retry with its original key to find the existing job. A fresh revision conflict requires reviewing the current quiz.</p>{requests.map(quiz=><div key={quiz.id}><p>Quiz {quiz.id}</p><DeleteControls owner={owner} quiz={quiz}/></div>)}</section> : null;
}
