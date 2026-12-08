import { readFileSync, existsSync } from 'node:fs';
const manifest = JSON.parse(readFileSync(new URL('../component-manifest.json', import.meta.url)));
const phaseIndex = process.argv.indexOf('--phase');
const phase = phaseIndex < 0 ? null : Number(process.argv[phaseIndex + 1]);
if (phaseIndex >= 0 && ![0, 1, 2].includes(phase)) throw new Error('Use --phase 0, 1 or 2.');
for (const entry of manifest) {
  if (phase !== null && entry.phase !== phase) continue;
  const target = `src/app/${entry.path}${entry.flat ? '' : '/' + entry.name}.component.ts`;
  if (existsSync(target)) continue;
  console.log(
    `ng g c ${entry.path} --standalone --type component${entry.flat ? ' --flat --selector app-root' : ''}`,
  );
}
