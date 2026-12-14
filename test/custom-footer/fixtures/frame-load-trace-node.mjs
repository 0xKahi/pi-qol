// Node launcher mimicking Pi's extension loader: jiti with moduleCache disabled.
// Frame loads are traced by wrapping fs.readFileSync, which jiti uses to read sources.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createJiti } from 'jiti';

const FRAME_FILE = /animated-icon[\\/]frames[\\/][^\\/]+\.ts$/;
const loaded = [];
const original = fs.readFileSync;
fs.readFileSync = function (file, ...rest) {
  if (typeof file === 'string' && FRAME_FILE.test(file)) loaded.push(file);
  return original.call(this, file, ...rest);
};

const [driver, srcIndex, agentDir] = process.argv.slice(2);
const jiti = createJiti(import.meta.url, { moduleCache: false, fsCache: false, interopDefault: true });
const { run } = await jiti.import(driver);
const steps = await run(() => loaded, pathToFileURL(srcIndex).href, agentDir);
console.log(`TRACE:${JSON.stringify(steps)}`);
