import {beforeAll,afterAll,expect,it} from 'vitest';
import {connect} from '../../scripts/database.mjs';
type DB=Awaited<ReturnType<typeof connect>>;let db:DB;
beforeAll(async()=>{db=await connect();});afterAll(async()=>{await db.end();});
async function transaction(run:()=>Promise<void>){await db.query('begin');try{await run();}finally{await db.query('rollback');}}
async function rpc(input:object){return(await db.query('select public.quizforge_operations($1::jsonb) data',[JSON.stringify(input)])).rows[0].data;}
it('keeps monitoring, capacity and backup receipt operations inaccessible to API learners',()=>transaction(async()=>{
    for(const role of ['anon','authenticated']){await db.query('savepoint denied');await db.query(`set local role ${role}`);await expect(rpc({operation:'snapshot'})).rejects.toMatchObject({code:'42501'});await db.query('rollback to savepoint denied');}
    for(const table of ['operational_metrics','capacity_observations']){await db.query('savepoint denied');await db.query('set local role service_role');await expect(db.query(`select * from app_private.${table}`)).rejects.toMatchObject({code:'42501'});await db.query('rollback to savepoint denied');}
    await db.query('set local role service_role');const status=await rpc({operation:'snapshot'});expect(status.databaseBytes).toBeGreaterThan(0);expect(JSON.stringify(status)).not.toMatch(/email@|subjectId|question|password|ciphertext|receiptDigest/);
}));
it('records bounded content-free metrics and measured budgets, rejects private/invalid input',()=>transaction(async()=>{
    await db.query('set local role service_role');await rpc({operation:'metric',action:'quiz_save',outcome:'conflict'});await rpc({operation:'metric',action:'quiz_save',outcome:'conflict'});
    await rpc({operation:'capacity',metric:'database_bytes',used:0,allowance:500000000,measuredAt:new Date().toISOString()});
    const snapshot=await rpc({operation:'snapshot'});expect(snapshot.metrics.find((m:{action:string;outcome:string})=>m.action==='quiz_save'&&m.outcome==='conflict').count).toBeGreaterThanOrEqual(2);expect(snapshot.capacity.find((c:{metric:string})=>c.metric==='database_bytes').used).toBe(snapshot.databaseBytes);
    for(const input of [{operation:'metric',action:'quiz_save',outcome:'ok',email:'private@example.invalid'},{operation:'capacity',metric:'database_bytes',used:0,allowance:0,measuredAt:new Date().toISOString()},{operation:'capacity',metric:'transfer_bytes',used:1,allowance:100,measuredAt:'infinity'}]){await db.query('savepoint invalid');await expect(rpc(input)).rejects.toBeDefined();await db.query('rollback to savepoint invalid');}
}));
it('requires a recent verified backup receipt and uses snapshot cutoff for the heartbeat',()=>transaction(async()=>{
    await db.query('set local role service_role');const snapshotAt=new Date(Date.now()-10000).toISOString();await rpc({operation:'backup-success',snapshotAt,receiptDigest:'a'.repeat(64)});
    let status=await rpc({operation:'snapshot'});expect(new Date(status.heartbeats.find((h:{name:string})=>h.name==='backup').lastSuccessAt).getTime()).toBe(Date.parse(snapshotAt));
    await rpc({operation:'backup-failure'});await rpc({operation:'backup-failure'});status=await rpc({operation:'snapshot'});expect(status.heartbeats.find((h:{name:string})=>h.name==='backup').failureCount).toBe(2);
    await db.query('savepoint invalid');await expect(rpc({operation:'backup-success',snapshotAt:'infinity',receiptDigest:'a'.repeat(64)})).rejects.toMatchObject({code:'PT422'});await db.query('rollback to savepoint invalid');
}));
it('expires seven-day counters during scheduled retention without requiring new learner traffic',()=>transaction(async()=>{
    await db.query("insert into app_private.operational_metrics(day,action,outcome) values((now() at time zone 'UTC')::date-7,'attempt_check','invalid'),((now() at time zone 'UTC')::date,'attempt_check','invalid') on conflict do nothing");
    await db.query('set local role quizforge_operator');await db.query('select app_private.retention_slice()');await db.query('reset role');
    expect((await db.query("select count(*)::int n from app_private.operational_metrics where day<=(now() at time zone 'UTC')::date-7")).rows[0].n).toBe(0);
    expect((await db.query("select count(*)::int n from app_private.operational_metrics where day=(now() at time zone 'UTC')::date and action='attempt_check' and outcome='invalid'")).rows[0].n).toBe(1);
}));
