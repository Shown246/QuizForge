import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
const files = [];
async function walk(dir) { for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory())
        await walk(p);
    else if (/\.tsx?$/.test(p))
        files.push(p);
} }
await walk('src');
const graph = new Map();
for (const file of files) {
    const text = await readFile(file, 'utf8');
    const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const imports = [];
    for (const node of ast.statements) {
        if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && !(ts.isImportDeclaration(node) && node.importClause?.isTypeOnly))
            imports.push(node.moduleSpecifier.text);
    }
    const first = ast.statements[0];
    const node = { client: !!first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === 'use client', server: imports.includes('server-only'), imports, edges: [] };
    for (const ref of imports) {
        if (ref.startsWith('.') || ref.startsWith('@/')) {
            const base = ref.startsWith('@/') ? path.join('src', ref.slice(2)) : path.resolve(path.dirname(file), ref);
            const match = files.find(f => [base + '.ts', base + '.tsx', path.join(base, 'index.ts'), path.join(base, 'index.tsx')].map(x => path.resolve(x)).includes(path.resolve(f)));
            if (match) {
                node.edges.push(match);
                if (file.startsWith(path.join('src', 'lib')) && match.startsWith(path.join('src', 'features')))
                    throw new Error(`Shared library imports a feature: ${file}`);
            }
        }
    }
    graph.set(file, node);
}
function visit(file, seen = new Set()) { if (seen.has(file))
    return; seen.add(file); const n = graph.get(file); if (n.server || n.imports.some(x => x.startsWith('node:')))
    throw new Error(`Privileged module reachable from client: ${file}`); for (const e of n.edges)
    visit(e, seen); }
for (const [file, n] of graph)
    if (n.client)
        visit(file);
console.log('Client and shared-library dependency boundaries passed.');
