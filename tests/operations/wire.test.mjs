import {test} from 'node:test';
import assert from 'node:assert/strict';
import {connect} from '../../scripts/database.mjs';
import {wireValue,wireColumn,wireQuery} from '../../scripts/operations/wire.mjs';
test('compact text values match PostgreSQL JSON for UUIDs, Unicode, exact microseconds, dates, nulls and numeric types',async()=>{
    const db=await connect();try{
        await db.query("begin;set local timezone='UTC'");
        const types=['uuid','text','varchar','int2','int4','int8','bool','jsonb','numeric','date','timestamp','timestamptz','timestamptz','timestamptz','date','text'];
        const named=`select 'ab123456-1234-1234-1234-123456789abc'::uuid a,'বাংলা é'::text b,'value'::varchar c,-12::int2 d,-123456::int4 e,9007199254740991::int8 f,true g,'{"hello":"বাংলা"}'::jsonb h,12.25::numeric i,'2026-11-17'::date j,'1969-12-31 23:59:59.123456'::timestamp k,'2026-11-17 03:04:05.123456+00'::timestamptz l,'infinity'::timestamptz m,'-infinity'::timestamptz n,'infinity'::date o,null::text p`;
        const expected=(await db.query(`select to_jsonb(t) value from (${named}) t`)).rows[0].value;
        const columns=types.map((udt_name,i)=>({udt_name,column_name:String.fromCharCode(97+i)}));
        const result=await db.query({...wireQuery,text:`select ${columns.map(c=>wireColumn(c)).join(',')} from (${named}) t`});
        assert.ok(result.fields.every(f=>f.format==='text'));
        const row=Object.fromEntries(columns.map((c,i)=>[c.column_name,wireValue(c.udt_name,result.rows[0][i])]));
        assert.deepEqual(row,expected);
        assert.throws(()=>wireValue('int8','9007199254740992'),/Unsafe/);
        assert.throws(()=>wireValue('uuid','not-a-uuid'),/compact/);
        assert.throws(()=>wireValue('unknown','x'),/Unreviewed/);
    }finally{await db.query('rollback');await db.end();}
});
