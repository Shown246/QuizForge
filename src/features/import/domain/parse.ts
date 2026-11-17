import { createScanner, parseTree, findNodeAtLocation, type Node, type ParseError } from 'jsonc-parser';
// jsonc-parser 3.3 scanner token codes (its ambient const enum cannot cross isolatedModules).
const SyntaxKind = { OpenBraceToken: 1, CloseBraceToken: 2, OpenBracketToken: 3, CloseBracketToken: 4, CommaToken: 5, LineCommentTrivia: 12, BlockCommentTrivia: 13, LineBreakTrivia: 14, Trivia: 15, EOF: 17 } as const;
import { bytes, MAX_BYTES, validateImport, type ImportDocument } from './contract';
export type Repair = {
    offset: number;
    length: number;
    kind: 'comment' | 'trailing-comma';
};
export type ParseResult = {
    original: string;
    corrected: string;
    sourceOffset: number;
    repairs: Repair[];
    requiresAcceptance: boolean;
    document?: ImportDocument;
    errors: {
        offset: number;
        message: string;
    }[];
    total: number;
};
export function parseImport(original: string, acceptRepairs = false): ParseResult {
    let source = original;
    let sourceOffset = 0;
    const result: ParseResult = { original, corrected: source, sourceOffset, repairs: [], requiresAcceptance: false, errors: [], total: 0 };
    const fail = (message: string, offset = 0) => { result.errors.push({ message, offset }); result.total++; return result; };
    if (bytes(source) > MAX_BYTES)
        return fail('Import exceeds 2 MiB.');
    if (source.charCodeAt(0) === 0xfeff) {
        source = source.slice(1);
        sourceOffset++;
    }
    const leading = source.length - source.trimStart().length;
    source = source.trim();
    sourceOffset += leading;
    if (source.startsWith('```')) {
        const wrapper = /^```(?:json)?[\t ]*\r?\n([\s\S]*?)\r?\n```$/.exec(source);
        if (!wrapper)
            return fail('Expected one complete JSON or empty outer fence.');
        sourceOffset += source.indexOf('\n') + 1;
        source = wrapper[1];
    }
    result.sourceOffset = sourceOffset;
    const scanner = createScanner(source, false);
    let depth = 0;
    let previous: {
        kind: number;
        offset: number;
        length: number;
    } | undefined;
    const repairs: Repair[] = [];
    for (let token = scanner.scan(); token !== SyntaxKind.EOF; token = scanner.scan()) {
        const offset = scanner.getTokenOffset(), length = scanner.getTokenLength();
        if (scanner.getTokenError() !== 0)
            return fail('Invalid JSON token; incomplete strings and comments are not repaired.', sourceOffset + offset);
        if (token === SyntaxKind.LineCommentTrivia || token === SyntaxKind.BlockCommentTrivia) {
            repairs.push({ offset, length, kind: 'comment' });
            continue;
        }
        if (token === SyntaxKind.Trivia || token === SyntaxKind.LineBreakTrivia)
            continue;
        if (token === SyntaxKind.OpenBraceToken || token === SyntaxKind.OpenBracketToken) {
            if (++depth > 12)
                return fail('Maximum nesting depth is 12.', sourceOffset + offset);
        }
        if (token === SyntaxKind.CloseBraceToken || token === SyntaxKind.CloseBracketToken) {
            depth--;
            if (previous?.kind === SyntaxKind.CommaToken)
                repairs.push({ offset: previous.offset, length: previous.length, kind: 'trailing-comma' });
        }
        previous = { kind: token, offset, length };
    }
    const chars = source.split('');
    for (const repair of repairs)
        for (let i = repair.offset; i < repair.offset + repair.length; i++)
            if (chars[i] !== '\n' && chars[i] !== '\r')
                chars[i] = ' ';
    const corrected = chars.join('');
    result.corrected = corrected;
    result.repairs = repairs.map(r => ({ ...r, offset: r.offset + sourceOffset }));
    result.requiresAcceptance = repairs.length > 0 && !acceptRepairs;
    const errors: ParseError[] = [];
    const tree = parseTree(corrected, errors, { allowTrailingComma: false, disallowComments: true, allowEmptyContent: false });
    if (errors.length || !tree)
        return fail('Invalid JSON; only comments and trailing commas can be repaired.', sourceOffset + (errors[0]?.offset ?? 0));
    const inspect = (node: Node) => { if (node.type === 'object') {
        const keys = new Set<string>();
        for (const property of node.children ?? []) {
            const key = property.children?.[0];
            if (key) {
                if (keys.has(key.value)) {
                    result.total++;
                    if (result.errors.length < 50) result.errors.push({ offset: sourceOffset + key.offset, message: 'Duplicate object key.' });
                }
                keys.add(key.value);
            }
        }
    } for (const child of node.children ?? [])
        inspect(child); };
    inspect(tree);
    if (result.errors.length)
        return result;
    const document = JSON.parse(corrected);
    const validated = validateImport(document);
    if (!validated.valid) {
        result.total = validated.total;
        result.errors = validated.issues.map(issue => { const path = (issue.path.match(/[^.[\]]+/g) ?? []).map(part => /^\d+$/.test(part) ? Number(part) : part); const node = findNodeAtLocation(tree, path); return { offset: sourceOffset + (node?.offset ?? 0), message: `${issue.path}: ${issue.message}` }; });
        return result;
    }
    if (!result.requiresAcceptance)
        result.document = document;
    return result;
}
