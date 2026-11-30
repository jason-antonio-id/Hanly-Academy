import React, { useMemo } from 'react';

// Compact QR Version 2-L (25x25) byte-mode generator using pure GF(256) Reed-Solomon ECC.
// Renders strictly with Tailwind CSS token fills (0 hex literals, 0 remote URLs).

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
}

function rsGeneratorPoly(deg: number): number[] {
  let poly = [1];
  for (let i = 0; i < deg; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function encodeQrVersion2(text: string): number[][] {
  const size = 25; // Version 2 (34 data codewords, 10 ECC codewords at Level L)
  const dataCap = 34;
  const eccLen = 10;

  const bytes = Array.from(new TextEncoder().encode(text)).slice(0, 32);
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  bytes.forEach((b) => pushBits(b, 8));
  pushBits(0, Math.min(4, dataCap * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    data.push(bits.slice(i, i + 8).reduce((acc, bit) => (acc << 1) | bit, 0));
  }
  const pads = [0xec, 0x11];
  for (let i = 0; data.length < dataCap; i++) data.push(pads[i % 2]);

  const gen = rsGeneratorPoly(eccLen);
  const msg = [...data, ...new Array<number>(eccLen).fill(0)];
  for (let i = 0; i < dataCap; i++) {
    const coef = msg[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        msg[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  const allCodewords = [...data, ...msg.slice(dataCap)];
  const streamBits: number[] = [];
  allCodewords.forEach((cw) => {
    for (let i = 7; i >= 0; i--) streamBits.push((cw >> i) & 1);
  });
  for (let i = 0; i < 7; i++) streamBits.push(0); // Version 2 remainder bits

  const grid = Array.from({ length: size }, () => new Array<number>(size).fill(-1));
  const reserved = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));

  const placeFinder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inBox = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const dark = inBox && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        grid[rr][cc] = dark ? 1 : 0;
        reserved[rr][cc] = true;
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment pattern at (18, 18) for Version 2
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      const dark = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
      grid[18 + r][18 + c] = dark ? 1 : 0;
      reserved[18 + r][18 + c] = true;
    }
  }

  for (let i = 8; i < size - 8; i++) {
    const bit = i % 2 === 0 ? 1 : 0;
    grid[6][i] = bit;
    reserved[6][i] = true;
    grid[i][6] = bit;
    reserved[i][6] = true;
  }
  grid[size - 8][8] = 1;
  reserved[size - 8][8] = true;

  // Format information slots (ECC L, Mask 0 -> 111011111000100)
  const formatBits = [1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0];
  for (let i = 0; i < 6; i++) {
    grid[8][i] = formatBits[i];
    reserved[8][i] = true;
    grid[size - 1 - i][8] = formatBits[i];
    reserved[size - 1 - i][8] = true;
  }
  grid[8][7] = formatBits[6];
  reserved[8][7] = true;
  grid[size - 7][8] = formatBits[6];
  reserved[size - 7][8] = true;
  grid[8][8] = formatBits[7];
  reserved[8][8] = true;
  grid[8][size - 8] = formatBits[7];
  reserved[8][size - 8] = true;
  grid[7][8] = formatBits[8];
  reserved[7][8] = true;
  grid[8][size - 7] = formatBits[8];
  reserved[8][size - 7] = true;
  for (let i = 9; i < 15; i++) {
    grid[14 - i][8] = formatBits[i];
    reserved[14 - i][8] = true;
    grid[8][size - 15 + i] = formatBits[i];
    reserved[8][size - 15 + i] = true;
  }

  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (const dc of [0, -1]) {
        const c = col + dc;
        if (!reserved[row][c]) {
          const rawBit = bitIdx < streamBits.length ? streamBits[bitIdx++] : 0;
          const masked = (row + c) % 2 === 0 ? rawBit ^ 1 : rawBit;
          grid[row][c] = masked;
        }
      }
    }
    upward = !upward;
  }

  return grid;
}

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label?: string;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({ value, size = 168, label }) => {
  const matrix = useMemo(() => encodeQrVersion2(value), [value]);
  const dim = matrix.length + 4;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${dim} ${dim}`}
      role="img"
      aria-label={label || `Kode QR untuk ${value}`}
      className="rounded-xl border border-line bg-surface shrink-0"
    >
      <rect x={0} y={0} width={dim} height={dim} className="fill-surface" />
      {matrix.map((row, r) =>
        row.map((cell, c) =>
          cell === 1 ? <rect key={`${r}-${c}`} x={c + 2} y={r + 2} width={1} height={1} className="fill-ink" /> : null
        )
      )}
    </svg>
  );
};
