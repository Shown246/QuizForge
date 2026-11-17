import { connect } from '../database.mjs';
// Use the same pure alert rules as the application; no second threshold source.
import { operationalAlerts } from '../../src/features/operations/domain/alerts.ts';
const db=await connect();
try{
    await db.query('begin;set local role service_role');
    const snapshot=(await db.query('select public.quizforge_operations($1::jsonb) as data',[JSON.stringify({operation:'snapshot'})])).rows[0].data;
    const alerts=operationalAlerts(snapshot);
    await db.query('rollback');
    console.log(JSON.stringify({observedAt:snapshot.observedAt,databaseBytes:snapshot.databaseBytes,alerts}));
    if(alerts.length)process.exitCode=1;
}catch{console.error('Operational monitor unavailable.');process.exitCode=1;}
finally{await db.end();}
