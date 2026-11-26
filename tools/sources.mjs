// Generate SOURCES.md from the parameter registry:  node tools/sources.mjs > SOURCES.md
import { P, SRC } from '../js/sim/params.js';
// every module registers its own numbers when imported; the test registry imports them all
import '../js/test/tests.js';

const out = [];
out.push('# Sources', '', 'Generated from the parameter registry (`js/sim/params.js` and the modules that register into it) by `node tools/sources.mjs`. Do not edit by hand.', '');
out.push('Every number the simulation uses is listed here with its kind:', '');
out.push('- **sourced**: taken from, or computed directly from, the cited source', '- **calibrated**: chosen by us inside the stated range so that a sourced behaviour comes out', '- **constant**: physical constant or standard property', '');
out.push('| Parameter | Value | Unit | Kind | Range | Source | Note |', '|---|---|---|---|---|---|---|');
for (const [id, p] of Object.entries(P)) {
  const s = SRC[p.src];
  const val = Array.isArray(p.v) ? p.v.join(', ') : typeof p.v === 'object' ? JSON.stringify(p.v) : p.v;
  out.push(`| \`${id}\` | ${val} | ${p.unit || ''} | ${p.kind} | ${p.range ? p.range.join(' to ') : ''} | ${s ? `[${s.t}](${s.u})` : '**missing**'} | ${p.note || ''} |`);
}
out.push('', '## All sources', '');
for (const [id, s] of Object.entries(SRC)) out.push(`- \`${id}\`: [${s.t}](${s.u})`);
console.log(out.join('\n'));
