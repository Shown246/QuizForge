import ReactMarkdown from 'react-markdown';
export function Markdown({ source }: {
    source: string;
}) { return <ReactMarkdown allowedElements={['p', 'br', 'em', 'strong', 'ul', 'ol', 'li', 'code', 'pre']} unwrapDisallowed skipHtml>{source}</ReactMarkdown>; }
export function Explanation({ source }: {
    source?: string;
}) { return source?.trim() ? <Markdown source={source}/> : <p>No explanation provided.</p>; }
