import {parseImport,type ParseResult} from './parse';
import {bytes,MAX_BYTES} from './contract';
type Input={source:string;accepted:boolean};
const scope=self as unknown as {onmessage:((event:MessageEvent<Input>)=>void)|null;postMessage:(message:{result:ParseResult})=>void};
scope.onmessage=event=>{
    const input=event.data;
    if(!input || typeof input.source!=='string' || typeof input.accepted!=='boolean' || bytes(input.source)>MAX_BYTES)throw new Error('Invalid bounded validation request.');
    scope.postMessage({result:parseImport(input.source,input.accepted)});
};
