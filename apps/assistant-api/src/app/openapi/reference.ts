import type { ApiDocument } from './document';

function escape(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function block(label: string, value: unknown) {
  return (
    '<h3>' +
    escape(label) +
    '</h3><pre>' +
    escape(JSON.stringify(value, null, 2)) +
    '</pre>'
  );
}

export function renderReference(doc: ApiDocument) {
  const groups = new Map<string, string[]>();
  for (const [path, methods] of Object.entries(doc.paths)) {
    for (const [verb, op] of Object.entries(methods)) {
      const tag = op.tags[0];
      const success =
        200 in op.responses
          ? block('200 - Response', op.responses[200].content)
          : block('303 - Redirect', op.responses[303].description);
      const failures = Object.keys(op.responses)
        .filter((code) => Number(code) >= 400)
        .map(
          (code) =>
            code + ' ' + doc.components.responses['Error' + code].description,
        );
      const row = `<details id="${op.operationId}"><summary><b class="${verb}">${verb.toUpperCase()}</b> <code>${escape(path)}</code> <span>${escape(op.summary)}</span></summary>
 <article><p>${escape(op.description)}</p>
 ${op.security && 'browser' in op.security[0] ? '<p>Same-origin browser session required.</p>' : op.security ? '<p><strong>Bearer authentication</strong> · ' + escape(doc.components.securitySchemes['satellite' in op.security[0] ? 'satellite' : 'writer' in op.security[0] ? 'writer' : 'reader'].description) + (op.security.length > 1 ? ' A paired browser session is also accepted.' : '') + '</p>' : ''}
 ${op.parameters ? block('Parameters', op.parameters) : ''}
 ${op.requestBody ? block('Request body', op.requestBody.content) : ''}
 ${success}
 <h3>Errors</h3><p>${escape(failures.join(' · '))}</p></article></details>`;
      if (!groups.has(tag)) groups.set(tag, []);
      groups.get(tag)?.push(row);
    }
  }
  const sections = Array.from(
    groups,
    ([tag, rows]) =>
      '<section><h2>' + escape(tag) + '</h2>' + rows.join('') + '</section>',
  ).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <title>Home Assist API reference</title>
 <style>
 *{box-sizing:border-box}body{background:#f6f8fa;color:#14293d;font:16px/1.5 system-ui,sans-serif;margin:0}
 main{max-width:960px;margin:auto;padding:40px 5%}header{display:flex;align-items:center;justify-content:space-between;gap:1em;flex-wrap:wrap}
 h1{margin:0;letter-spacing:-.04em}h2{font-size:1.2rem;margin:28px 0 8px}h3{font-size:1rem}
 a{color:#fff;background:#135384;border-radius:8px;padding:10px 16px;text-decoration:none}
 details{margin:6px 0;background:white;border:1px solid #d5dee7;border-radius:9px}
 summary{cursor:pointer;padding:14px;overflow-wrap:anywhere}summary:hover{background:#edf4fa}summary span{color:#45596d;margin-left:10px}
 b{display:inline-block;text-align:center;border-radius:5px;font:700 13px/2 system-ui;min-width:58px;margin-right:6px;color:#075f55;background:#d5f4ec}
 b.post{color:#204d92;background:#e4efff}article{padding:0 20px 12px}
 pre{padding:16px;border-radius:6px;background:#112638;color:#e2f1ff;overflow:auto;font-size:14px}
 @media(max-width:640px){main{padding:24px 4%}summary span{display:block;margin:6px 0 0 20px}code{font-size:13px}}
 </style></head><body><main><header><h1>Home Assist API</h1><a href="/api/openapi.json">OpenAPI JSON ↗</a></header>
 <p>OpenAPI ${doc.openapi} · Select an endpoint to inspect its request and response formats.</p>
 ${sections}<section><h2>Shared schemas</h2><p>Responses include an X-Request-Id header for troubleshooting.</p>${block('Errors and streaming chat events', doc.components.schemas)}</section>
 </main></body></html>`;
}
