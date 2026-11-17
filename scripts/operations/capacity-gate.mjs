try{
    const budget=Number(process.env.ARTIFACT_BUDGET_BYTES),maximum=Number(process.env.BACKUP_MAX_ARCHIVE_BYTES);
    if(!Number.isSafeInteger(budget) || !Number.isSafeInteger(maximum) || maximum<1024 || maximum>512*1024*1024 || budget<=0)throw new Error();
    const headers={Authorization:`Bearer ${process.env.GITHUB_TOKEN}`,Accept:'application/vnd.github+json'};
    const root=`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}`;
    const repo=await fetch(root,{headers,signal:AbortSignal.timeout(15000)});if(!repo.ok || (await repo.json()).private!==true)throw new Error();
    let bytes=0;let pages=0;
    while(true){const response=await fetch(`${root}/actions/artifacts?per_page=100&page=${++pages}`,{headers,signal:AbortSignal.timeout(15000)});if(!response.ok)throw new Error();const inventory=await response.json();for(const a of inventory.artifacts)if(!a.expired)bytes+=a.size_in_bytes;if(inventory.artifacts.length<100)break;if(pages>=100)throw new Error();}
    // Budget is this repository's explicitly allocated share AFTER other account
    // usage. Worst-case seven snapshots + another upload must leave 15% headroom;
    // existing journal/CI artifacts are included. This is conservative, not billing.
    if(bytes+8*maximum>budget*0.85)throw new Error();
    console.log(JSON.stringify({capacityGate:true,currentRepositoryArtifactBytes:bytes,allocatedBudgetBytes:budget}));
}catch{console.error('Private backup capacity is unverified or lacks seven-day headroom.');process.exitCode=1;}
