// News-image entry for make.fun (news-image-20261206): sum up Sunday 6 December
// 2026 in one image. Node 22, standard library only. The program copies the
// front-page image that sits beside this file to /output/entry.png, byte for
// byte, so both grader runs write identical bytes. No network, no randomness.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { closeSync, copyFileSync, fstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Read a file's PNG header the same way for the source and for the copy, so a
// truncated or swapped destination is caught by more than the hash alone.
// hasIhdr is true only when the first chunk really is IHDR (13 bytes, right
// after the 8-byte signature); width/height are read only from a real IHDR,
// so a file with a valid signature but garbage after it reports 0x0.
// hasIend is true only when the file ends with a proper IEND chunk (zero
// length, type "IEND", 4-byte CRC), so a file whose header is intact but
// whose tail was cut off is caught even when its size still looks plausible.
function readPngInfo(path: string): {
  size: number;
  isPng: boolean;
  hasIhdr: boolean;
  hasIend: boolean;
  width: number;
  height: number;
} {
  const fd = openSync(path, 'r');
  const size = fstatSync(fd).size;
  const head = Buffer.alloc(Math.min(size, 33));
  readSync(fd, head, 0, head.length, 0);
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const isPng = head.subarray(0, 8).equals(pngSig);
  const hasIhdr =
    isPng && head.length >= 25 && head.readUInt32BE(8) === 13 && head.subarray(12, 16).toString('ascii') === 'IHDR';
  // IEND is always the last 12 bytes: 4-byte length (0), 4-byte type, 4-byte CRC.
  let hasIend = false;
  if (size >= 12) {
    const tail = Buffer.alloc(12);
    readSync(fd, tail, 0, 12, size - 12);
    hasIend = tail.readUInt32BE(0) === 0 && tail.subarray(4, 8).toString('ascii') === 'IEND';
  }
  closeSync(fd);
  return {
    size,
    isPng,
    hasIhdr,
    hasIend,
    width: hasIhdr ? head.readUInt32BE(16) : 0,
    height: hasIhdr ? head.readUInt32BE(20) : 0,
  };
}

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, 'entry.png');
const dest = join(process.env.MAKEFUN_OUTPUT_DIR ?? '/output', 'entry.png');

copyFileSync(src, dest);

// Gate check with the same limits the grader enforces: a whole PNG or JPEG of at
// most 1 MiB and 1024 by 1024 pixels. Problems go to stderr and fail the run, so
// a bad image never slips through as a silent pass.
const { size, isPng, hasIhdr, hasIend, width, height } = readPngInfo(src);

const problems: string[] = [];
if (!isPng) problems.push('entry.png is not a PNG file');
if (!hasIhdr) problems.push('entry.png has no valid IHDR chunk');
if (!hasIend) problems.push('entry.png has no valid IEND chunk (file may be truncated)');
if (size > 1048576) problems.push(`entry.png is ${size} bytes (max 1048576)`);
if (width > 1024 || height > 1024) problems.push(`entry.png is ${width}x${height} pixels (max 1024x1024)`);
if (problems.length > 0) {
  for (const p of problems) console.error(`main.ts: ${p}`);
  process.exitCode = 1;
} else {
  console.error(`main.ts: copied entry.png (${size} bytes, ${width}x${height})`);
}

// Verify the copy is byte-for-byte identical to the source, so both grader runs
// (which run this same program) write the same bytes, and that the destination
// still parses as the same PNG (same size and dimensions). The check is one
// helper so the source gate and the destination gate cannot drift apart: both
// must agree on hash, on the IHDR chunk, on the IEND chunk, and on dimensions,
// or the run fails.
function verifyCopy(
  srcPath: string,
  destPath: string,
  expectedSize: number,
): { ok: true; hash: string } | { ok: false; error: string } {
  const srcHash = createHash('sha256').update(readFileSync(srcPath)).digest('hex');
  const destHash = createHash('sha256').update(readFileSync(destPath)).digest('hex');
  const destInfo = readPngInfo(destPath);
  if (srcHash !== destHash) return { ok: false, error: 'copy mismatch: /output/entry.png differs from entry.png' };
  if (!destInfo.isPng || !destInfo.hasIhdr || !destInfo.hasIend) {
    return { ok: false, error: 'copy header mismatch: destination is not a complete PNG (IHDR/IEND check failed)' };
  }
  if (destInfo.size !== expectedSize || destInfo.width !== width || destInfo.height !== height) {
    return {
      ok: false,
      error: `copy header mismatch: destination is ${destInfo.size} bytes, ${destInfo.width}x${destInfo.height}`,
    };
  }
  return { ok: true, hash: srcHash };
}

const verified = verifyCopy(src, dest, size);
if (!verified.ok) {
  console.error(`main.ts: ${verified.error}`);
  process.exitCode = 1;
} else {
  console.error(`main.ts: copy verified, sha256 ${verified.hash.slice(0, 16)}…`);
}
