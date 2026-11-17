'use client';
import {useEffect,useMemo,useState} from 'react';
import {bytes} from '../domain/contract';
import {parseImport,type ParseResult} from '../domain/parse';
type Snapshot={source:string;accepted:boolean;result:ParseResult|null;failed:boolean};
export function useImportValidation(source:string,accepted:boolean){
    const large=useMemo(()=>bytes(source)>65536,[source]);
    const small=useMemo(()=>source && !large?parseImport(source,accepted):null,[source,accepted,large]);
    const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
    useEffect(()=>{
        if(!source || !large)return;
        let active=true;let worker:Worker|undefined;
        const fail=()=>{if(active)setSnapshot({source,accepted,result:null,failed:true});worker?.terminate();};
        try{
            worker=new Worker(new URL('../domain/import.worker.ts',import.meta.url),{type:'module'});
            worker.onmessage=(event:MessageEvent<{result:ParseResult}>)=>{
                if(active)setSnapshot({source,accepted,result:event.data.result,failed:false});
                worker?.terminate();
            };
            worker.onerror=fail;
            worker.postMessage({source,accepted});
        }catch{
            // Worker availability is external browser state. Retain the draft
            // and fail closed instead of blocking the page with a large parse.
            fail();
        }
        return()=>{active=false;worker?.terminate();};
    },[source,accepted,large]);
    const current=snapshot?.source===source && snapshot.accepted===accepted?snapshot:null;
    return {parsed:large?current?.result??null:small,pending:large&&!current,failed:large&&!!current?.failed};
}
