import { writeFile } from 'node:fs/promises';
import { connect, safeFailure } from './database.mjs';
try {
    const db = await connect();
    try {
        const { rows } = await db.query("select table_name,column_name,data_type,udt_name,is_nullable,column_default from information_schema.columns where table_schema='app_private' order by table_name,ordinal_position");
        const map = { uuid: 'string', text: 'string', timestamptz: 'string', int4: 'number', int8: 'number', bool: 'boolean', jsonb: 'Json', bytea: 'string' };
        const tables = {};
        for (const r of rows)
            (tables[r.table_name] ??= []).push(r);
        const functions = await db.query("select proname,proargnames from pg_proc join pg_namespace n on n.oid=pronamespace where n.nspname='public' and proname like 'quizforge_%' order by proname");
        const functionTypes = functions.rows.map(f => `${f.proname}: { Args: ${f.proargnames?.length ? '{ ' + f.proargnames.map(name => `${name}: Json`).join('; ') + ' }' : 'Record<never, never>'}; Returns: Json }`).join('; ');
        let out = '// Generated from the development database by npm run db:types. Do not edit.\nexport type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];\nexport type Database = { public: { Tables: Record<never, never>; Views: Record<never, never>; Functions: { ' + functionTypes + ' }; Enums: Record<never, never>; CompositeTypes: Record<never, never> }; app_private: { Tables: {\n';
        for (const [name, cols] of Object.entries(tables)) {
            out += `  ${name}: { Row: {\n`;
            for (const c of cols)
                out += `    ${c.column_name}: ${map[c.udt_name] ?? 'unknown'}${c.is_nullable === 'YES' ? ' | null' : ''};\n`;
            out += '  }; Insert: {\n';
            for (const c of cols)
                out += `    ${c.column_name}${c.column_default || c.is_nullable === 'YES' ? '?' : ''}: ${map[c.udt_name] ?? 'unknown'}${c.is_nullable === 'YES' ? ' | null' : ''};\n`;
            out += '  }; Update: {\n';
            for (const c of cols)
                out += `    ${c.column_name}?: ${map[c.udt_name] ?? 'unknown'}${c.is_nullable === 'YES' ? ' | null' : ''};\n`;
            out += '  }; Relationships: [] };\n';
        }
        out += '}; Views: Record<never, never>; Functions: Record<never, never>; Enums: Record<never, never>; CompositeTypes: Record<never, never> } };\n';
        await writeFile('src/lib/db/database.types.ts', out);
        console.log(`Generated ${Object.keys(tables).length} table types.`);
    }
    finally {
        await db.end();
    }
}
catch (error) {
    safeFailure(error);
}
