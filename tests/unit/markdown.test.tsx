import { it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Markdown, Explanation } from '../../src/lib/markdown/Markdown';
it('renders readable text without active HTML, links or remote assets', () => { const html = renderToStaticMarkup(<Markdown source={'à¦¬à¦¾à¦‚à¦²à¦¾ **bold** [read me](https://remote.test) ![image](https://remote.test/image)\n<script>alert(1)</script>\n\n```js\n  execute()\n```'}/>); for (const forbidden of ['<script', '<img', 'href=', 'src='])
    expect(html).not.toContain(forbidden); expect(html).toContain('read me'); expect(html).toContain('  execute()'); expect(html).toContain('à¦¬à¦¾à¦‚à¦²à¦¾'); expect(renderToStaticMarkup(<Explanation />)).toContain('No explanation provided.'); });
