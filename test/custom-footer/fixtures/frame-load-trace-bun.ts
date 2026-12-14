/** Bun launcher: module cache enabled; frame loads are traced via a runtime plugin onLoad hook. */

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { plugin } from 'bun';
import { FRAME_FILE, run } from './frame-load-trace-driver';

const loaded: string[] = [];
plugin({
  name: 'frame-load-trace',
  setup(build) {
    build.onLoad({ filter: FRAME_FILE }, args => {
      loaded.push(args.path);
      return { contents: readFileSync(args.path, 'utf8'), loader: 'ts' };
    });
  },
});

const [srcIndex, agentDir] = process.argv.slice(2) as [string, string];
const steps = await run(() => loaded, pathToFileURL(srcIndex).href, agentDir);
console.log(`TRACE:${JSON.stringify(steps)}`);
