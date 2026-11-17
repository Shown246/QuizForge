import { connect, safeFailure } from './database.mjs';
try {
    const db = await connect();
    const { rows } = await db.query("select current_setting('server_version') as version, exists(select 1 from pg_namespace where nspname='app_private') as application_exists");
    console.log(rows[0]);
    await db.end();
}
catch (error) {
    safeFailure(error);
}
