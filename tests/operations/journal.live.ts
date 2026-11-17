import {expect,it} from 'vitest';
import {randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {githubJournal} from '../../src/features/operations/server/github-journal';
import type {Tombstone,JournalReceipt} from '../../src/features/operations/server/journal';
it('proves a real private artifact receipt and stable retry using synthetic UUID-only intent',async()=>{
    if(process.env.LIVE_JOURNAL_PROOF!=='1' || process.env.JOURNAL_GITHUB_REPOSITORY!=='Shown246/QuizForge')throw new Error('Explicit isolated journal proof required.');
    const tombstone:Tombstone={version:1,requestId:randomUUID(),kind:'quiz',subjectId:randomUUID(),requestedAt:new Date().toISOString()};
    const journal=githubJournal();let receipt:JournalReceipt|undefined;
    try{receipt=await journal.persist(tombstone);}catch(error){if(!(error instanceof Error) || error.message!=='Journal artifact pending verification.')throw error;}
    // Dispatch once. Poll storage metadata without creating redundant runner jobs.
    for(let attempt=0;!receipt && attempt<10;attempt++){
        await new Promise(resolve=>setTimeout(resolve,12000));
        const response=await fetch(`https://api.github.com/repos/Shown246/QuizForge/actions/artifacts?name=journal-v1-${tombstone.requestId}&per_page=100`,{headers:{Authorization:`Bearer ${process.env.JOURNAL_GITHUB_TOKEN}`,Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(2500)});
        if(!response.ok)throw new Error('Private artifact inventory unavailable.');
        const inventory=await response.json() as {artifacts:{name:string;expired:boolean}[]};
        if(inventory.artifacts.some(a=>a.name===`journal-v1-${tombstone.requestId}` && !a.expired))receipt=await journal.persist(tombstone);
    }
    if(!receipt)throw new Error('Private artifact did not become durably verifiable in this bounded proof.');
    expect(receipt.receipt).toMatch(/^github-v1:[0-9]+:[a-f0-9]{64}$/);expect(Date.parse(receipt.expiresAt)).toBeGreaterThan(Date.now()+8*86400000);
    expect(await journal.persist(tombstone)).toEqual(receipt);
    await writeFile('.local/journal-proof.json',JSON.stringify({synthetic:true,verifiedAt:new Date().toISOString(),repository:process.env.JOURNAL_GITHUB_REPOSITORY,...receipt},null,2)+'\n',{mode:0o600});
    console.log(JSON.stringify({synthetic:true,privateArtifactVerified:true,receipt:receipt.receipt,expiresAt:receipt.expiresAt}));
});
