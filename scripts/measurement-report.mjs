import { connect, safeFailure } from './database.mjs';
// Read-only aggregate reporting; no UUIDs/content are printed. Parameters never
// interpolate SQL. Run against the explicitly allowlisted isolated target.
const week=process.argv[2];
if (!/^\d{4}-\d\d-\d\d$/.test(week ?? '')) throw new Error('Pass a Monday reporting date: npm run report:cohort -- YYYY-MM-DD');
let db;
try { db=await connect(); const result=await db.query('select public.quizforge_measurement($1::jsonb) report',[JSON.stringify({week})]); console.log(JSON.stringify(result.rows[0].report,null,2)); }
catch(error) {safeFailure(error);} finally {await db?.end();}
