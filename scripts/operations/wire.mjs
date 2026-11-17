// Compact TEXT protocol -> existing logical-v1 JSON rows. Column names travel
// once per result, UUIDs use 24-character base64, and PostgreSQL itself renders
// temporal values as JSON so exact microseconds/infinities stay unchanged.
// Binary result mode is avoided: the pinned JS driver decodes its DataRow fields
// as UTF-8 before custom parsers can receive arbitrary bytes.
export const wireTypes=new Set(['uuid','text','varchar','int2','int4','int8','bool','jsonb','numeric','date','timestamp','timestamptz']);
export function wireValue(type,value){
    if(value===null)return null;
    if(typeof value!=='string' || !wireTypes.has(type))throw new Error('Unreviewed PostgreSQL wire value.');
    if(type==='uuid'){
        if(!/^[A-Za-z0-9+/]{22}==$/.test(value))throw new Error('Invalid compact UUID.');
        const bytes=Buffer.from(value,'base64');if(bytes.length!==16 || bytes.toString('base64')!==value)throw new Error('Invalid compact UUID.');
        const h=bytes.toString('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
    }
    if(type==='text'||type==='varchar')return value;
    if(type==='jsonb'||type==='date'||type==='timestamp'||type==='timestamptz')return JSON.parse(value);
    if(type==='bool'){if(value!=='t'&&value!=='f')throw new Error('Invalid boolean wire value.');return value==='t';}
    const n=Number(value);if(!Number.isFinite(n) || type!=='numeric'&&!Number.isSafeInteger(n))throw new Error('Unsafe archive number.');return n;
}
export function wireColumn(column,expression=`t."${column.column_name.replaceAll('"','""')}"`){
    const type=column.udt_name;if(!wireTypes.has(type))throw new Error('Unreviewed application/Auth wire type.');
    let value=expression;
    if(type==='uuid')value=`encode(pg_catalog.uuid_send(${expression}),'base64')`;
    if(['date','timestamp','timestamptz'].includes(type))value=`to_jsonb(${expression})::text`;
    return `${value} as "${column.column_name.replaceAll('"','""')}"`;
}
export const wireQuery={rowMode:'array',types:{getTypeParser:()=>value=>value}};
