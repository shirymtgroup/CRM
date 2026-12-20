// Every scroll area is a positioned element. Otherwise its absolutely positioned content (sr-only labels, badges)
// takes the nearest positioned ancestor, often <main>, escapes the area's clipping and stretches that ancestor,
// which then shows a second, empty scrollbar beside the area's own.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..', '..');
const SCROLLS = /(?:^|[\s'"`:])overflow(?:-[xy])?-(?:auto|scroll)(?=[\s'"`]|$)/;
const POSITIONED = /(?:^|[\s'"`:])(?:relative|absolute|fixed|sticky)(?=[\s'"`]|$)/;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx$/.test(name) && !/\.(test|stories)\.tsx$/.test(name) ? [path] : [];
  });
}

describe('scroll areas', () => {
  it('are positioned, so absolutely positioned content stays inside them', () => {
    const offenders: string[] = [];
    for (const file of sources(SRC)) {
      readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, index) => {
        // A class list sits on one line in this code base, so the line is the unit.
        if (SCROLLS.test(line) && !POSITIONED.test(line)) offenders.push(`${relative(SRC, file)}:${index + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
