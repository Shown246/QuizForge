import { connect, safeFailure } from './database.mjs';
import { createFixtures, removeFixtures } from './fixtures.mjs';
try {
    const db = await connect();
    try {
        const users = await createFixtures();
        console.log('Created two verified owners and one unverified synthetic identity without sending email.');
        await removeFixtures(db, users);
        console.log('Removed disposable identities. Integration tests create their own fixtures.');
    }
    finally {
        await db.end();
    }
}
catch (error) {
    safeFailure(error);
}
