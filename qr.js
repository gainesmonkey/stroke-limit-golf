// Zero-dependency ISO/IEC 18004 QR Code encoder (Byte mode, Error Correction Level L).
// Supports Versions 1 through 14 (up to 458 UTF-8 bytes) with full Reed-Solomon ECC,
// 8-mask penalty scoring, BCH format info, and Golay version info.

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(function initGaloisField() {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(data.length + ecCount);
  rem.set(data, 0);
  for (let i = 0; i < data.length; i += 1) {
    const coef = rem[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j += 1) {
        rem[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return rem.slice(data.length);
}

// Version specs for Error Correction Level L (ISO/IEC 18004 Table 9)
// [version, totalDataCodewords, ecPerBlock, g1Blocks, g1DataCW, g2Blocks, g2DataCW]
const VERSION_SPECS_L = [
  null,
  [1, 19, 7, 1, 19, 0, 0],
  [2, 34, 10, 1, 34, 0, 0],
  [3, 55, 15, 1, 55, 0, 0],
  [4, 80, 20, 1, 80, 0, 0],
  [5, 108, 26, 1, 108, 0, 0],
  [6, 136, 18, 2, 68, 0, 0],
  [7, 156, 20, 2, 78, 0, 0],
  [8, 194, 24, 2, 97, 0, 0],
  [9, 232, 30, 2, 116, 0, 0],
  [10, 274, 18, 2, 68, 2, 69],
  [11, 324, 20, 4, 81, 0, 0],
  [12, 370, 24, 2, 92, 2, 93],
  [13, 428, 26, 4, 107, 0, 0],
  [14, 461, 30, 3, 115, 1, 116]
];

const ALIGNMENT_CENTERS = [
  null,
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
  [6, 34, 62],
  [6, 26, 46, 66]
];

// Precomputed 15-bit format strings for EC Level L (01) and masks 0..7
const FORMAT_BITS_L = [
  0x77c4, // mask 0
  0x72f3, // mask 1
  0x7daa, // mask 2
  0x789d, // mask 3
  0x662f, // mask 4
  0x6318, // mask 5
  0x6c41, // mask 6
  0x6976  // mask 7
];

// Precomputed 18-bit version info for Versions 7..14
const VERSION_BITS = {
  7: 0x07c94,
  8: 0x085bc,
  9: 0x09a99,
  10: 0x0a4d3,
  11: 0x0bbf6,
  12: 0x0c762,
  13: 0x0d847,
  14: 0x0e60d
};

function selectVersion(byteLen) {
  for (let v = 1; v < VERSION_SPECS_L.length; v += 1) {
    const spec = VERSION_SPECS_L[v];
    const countBits = v <= 9 ? 8 : 16;
    const neededBits = 4 + countBits + byteLen * 8;
    const capacityBits = spec[1] * 8;
    if (neededBits <= capacityBits) {
      return v;
    }
  }
  throw new Error("QR payload exceeds Version 14 capacity.");
}

function buildCodewords(bytes, version) {
  const spec = VERSION_SPECS_L[version];
  const [, totalDataCW, ecPerBlock, g1Blocks, g1DataCW, g2Blocks, g2DataCW] = spec;
  const countBits = version <= 9 ? 8 : 16;

  const bits = [];
  const pushBits = (value, len) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((value >>> i) & 1);
    }
  };

  // Byte mode indicator (0100)
  pushBits(0b0100, 4);
  pushBits(bytes.length, countBits);
  for (let i = 0; i < bytes.length; i += 1) {
    pushBits(bytes[i], 8);
  }

  // Terminator up to 4 zero bits
  const maxBits = totalDataCW * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);

  // Pad to byte boundary
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const data = new Uint8Array(totalDataCW);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let b = 0; b < 8; b += 1) {
      val = (val << 1) | bits[i + b];
    }
    data[byteIdx] = val;
    byteIdx += 1;
  }

  // Pad bytes alternating 0xEC and 0x11
  let toggle = true;
  while (byteIdx < totalDataCW) {
    data[byteIdx] = toggle ? 0xec : 0x11;
    toggle = !toggle;
    byteIdx += 1;
  }

  // Split into RS blocks
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;

  for (let b = 0; b < g1Blocks; b += 1) {
    const slice = data.slice(offset, offset + g1DataCW);
    offset += g1DataCW;
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeEc(slice, ecPerBlock));
  }
  for (let b = 0; b < g2Blocks; b += 1) {
    const slice = data.slice(offset, offset + g2DataCW);
    offset += g2DataCW;
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeEc(slice, ecPerBlock));
  }

  // Interleave data codewords, then EC codewords
  const result = [];
  const maxDataLen = Math.max(g1DataCW, g2DataCW);
  for (let i = 0; i < maxDataLen; i += 1) {
    for (let b = 0; b < dataBlocks.length; b += 1) {
      if (i < dataBlocks[b].length) {
        result.push(dataBlocks[b][i]);
      }
    }
  }
  for (let i = 0; i < ecPerBlock; i += 1) {
    for (let b = 0; b < ecBlocks.length; b += 1) {
      result.push(ecBlocks[b][i]);
    }
  }

  return result;
}

function createMatrix(size) {
  return Array.from({ length: size }, () => new Uint8Array(size));
}

function createBoolMatrix(size) {
  return Array.from({ length: size }, () => new Uint8Array(size));
}

function placeFinder(modules, isFunction, topRow, topCol) {
  const size = modules.length;
  for (let r = -1; r <= 7; r += 1) {
    for (let c = -1; c <= 7; c += 1) {
      const rr = topRow + r;
      const cc = topCol + c;
      if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
      const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
      const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
      const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      modules[rr][cc] = inOuter && (onBorder || inCenter) ? 1 : 0;
      isFunction[rr][cc] = 1;
    }
  }
}

function placeAlignment(modules, isFunction, centerRow, centerCol) {
  for (let r = -2; r <= 2; r += 1) {
    for (let c = -2; c <= 2; c += 1) {
      const dist = Math.max(Math.abs(r), Math.abs(c));
      modules[centerRow + r][centerCol + c] = dist === 1 ? 0 : 1;
      isFunction[centerRow + r][centerCol + c] = 1;
    }
  }
}

function placeFunctionPatterns(modules, isFunction, version) {
  const size = modules.length;

  // 3 Finder patterns + separators
  placeFinder(modules, isFunction, 0, 0);
  placeFinder(modules, isFunction, 0, size - 7);
  placeFinder(modules, isFunction, size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    const bit = i % 2 === 0 ? 1 : 0;
    modules[6][i] = bit;
    isFunction[6][i] = 1;
    modules[i][6] = bit;
    isFunction[i][6] = 1;
  }

  // Alignment patterns
  const centers = ALIGNMENT_CENTERS[version];
  for (let i = 0; i < centers.length; i += 1) {
    for (let j = 0; j < centers.length; j += 1) {
      const r = centers[i];
      const c = centers[j];
      const overlapsTL = r <= 8 && c <= 8;
      const overlapsTR = r <= 8 && c >= size - 9;
      const overlapsBL = r >= size - 9 && c <= 8;
      if (overlapsTL || overlapsTR || overlapsBL) continue;
      placeAlignment(modules, isFunction, r, c);
    }
  }

  // Dark module
  modules[4 * version + 9][8] = 1;
  isFunction[4 * version + 9][8] = 1;

  // Reserve format info areas
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      isFunction[8][i] = 1;
      isFunction[i][8] = 1;
    }
  }
  for (let i = size - 8; i < size; i += 1) {
    isFunction[8][i] = 1;
    isFunction[i][8] = 1;
  }

  // Version info areas for version >= 7
  if (version >= 7) {
    const vBits = VERSION_BITS[version];
    for (let i = 0; i < 18; i += 1) {
      const bit = (vBits >>> i) & 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      modules[a][b] = bit;
      isFunction[a][b] = 1;
      modules[b][a] = bit;
      isFunction[b][a] = 1;
    }
  }
}

function placeDataBits(modules, isFunction, codewords) {
  const size = modules.length;
  let bitIndex = 0;
  const totalBits = codewords.length * 8;
  let upward = true;

  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5;
    for (let step = 0; step < size; step += 1) {
      const row = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = col - dx;
        if (isFunction[row][c]) continue;
        let bit = 0;
        if (bitIndex < totalBits) {
          bit = (codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1;
          bitIndex += 1;
        }
        modules[row][c] = bit;
      }
    }
    upward = !upward;
  }
}

function maskBit(maskId, r, c) {
  switch (maskId) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function writeFormatBits(modules, maskId) {
  const size = modules.length;
  const bits = FORMAT_BITS_L[maskId];

  // Top-left around finder
  for (let i = 0; i <= 5; i += 1) {
    modules[8][i] = (bits >>> (14 - i)) & 1;
  }
  modules[8][7] = (bits >>> 8) & 1;
  modules[8][8] = (bits >>> 7) & 1;
  modules[7][8] = (bits >>> 6) & 1;
  for (let i = 0; i <= 5; i += 1) {
    modules[5 - i][8] = (bits >>> (5 - i)) & 1;
  }

  // Bottom-left and top-right copies
  for (let i = 0; i <= 6; i += 1) {
    modules[size - 1 - i][8] = (bits >>> (14 - i)) & 1;
  }
  for (let i = 0; i <= 7; i += 1) {
    modules[8][size - 8 + i] = (bits >>> (7 - i)) & 1;
  }
}

function computePenalty(modules) {
  const size = modules.length;
  let score = 0;

  // N1: 5+ consecutive modules in row/col
  for (let r = 0; r < size; r += 1) {
    let runVal = modules[r][0];
    let runLen = 1;
    for (let c = 1; c < size; c += 1) {
      if (modules[r][c] === runVal) {
        runLen += 1;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runVal = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }
  for (let c = 0; c < size; c += 1) {
    let runVal = modules[0][c];
    let runLen = 1;
    for (let r = 1; r < size; r += 1) {
      if (modules[r][c] === runVal) {
        runLen += 1;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runVal = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }

  // N2: 2x2 blocks of same color
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = modules[r][c];
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  // N3: finder-like 1:1:3:1:1 with 4 light modules on either side
  const isFinderLike = (arr, start) => {
    const a =
      arr[start] === 1 &&
      arr[start + 1] === 0 &&
      arr[start + 2] === 1 &&
      arr[start + 3] === 1 &&
      arr[start + 4] === 1 &&
      arr[start + 5] === 0 &&
      arr[start + 6] === 1 &&
      arr[start + 7] === 0 &&
      arr[start + 8] === 0 &&
      arr[start + 9] === 0 &&
      arr[start + 10] === 0;
    const b =
      arr[start] === 0 &&
      arr[start + 1] === 0 &&
      arr[start + 2] === 0 &&
      arr[start + 3] === 0 &&
      arr[start + 4] === 1 &&
      arr[start + 5] === 0 &&
      arr[start + 6] === 1 &&
      arr[start + 7] === 1 &&
      arr[start + 8] === 1 &&
      arr[start + 9] === 0 &&
      arr[start + 10] === 1;
    return a || b;
  };
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c <= size - 11; c += 1) {
      if (isFinderLike(modules[r], c)) score += 40;
    }
  }
  const colBuf = new Uint8Array(size);
  for (let c = 0; c < size; c += 1) {
    for (let r = 0; r < size; r += 1) colBuf[r] = modules[r][c];
    for (let r = 0; r <= size - 11; r += 1) {
      if (isFinderLike(colBuf, r)) score += 40;
    }
  }

  // N4: dark/light ratio
  let dark = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (modules[r][c]) dark += 1;
    }
  }
  const total = size * size;
  const k = Math.floor(Math.abs((dark * 100) / total - 50) / 5);
  score += k * 10;

  return score;
}

export function encodeQrMatrix(text) {
  const bytes = new TextEncoder().encode(text);
  const version = selectVersion(bytes.length);
  const size = version * 4 + 17;
  const codewords = buildCodewords(bytes, version);

  const baseModules = createMatrix(size);
  const isFunction = createBoolMatrix(size);
  placeFunctionPatterns(baseModules, isFunction, version);
  placeDataBits(baseModules, isFunction, codewords);

  let bestMatrix = null;
  let bestScore = Infinity;

  for (let maskId = 0; maskId < 8; maskId += 1) {
    const candidate = baseModules.map((row) => row.slice());
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (!isFunction[r][c] && maskBit(maskId, r, c)) {
          candidate[r][c] ^= 1;
        }
      }
    }
    writeFormatBits(candidate, maskId);
    const penalty = computePenalty(candidate);
    if (penalty < bestScore) {
      bestScore = penalty;
      bestMatrix = candidate;
    }
  }

  return { version, size, modules: bestMatrix };
}

export function renderQrSvg(text, options = {}) {
  const quiet = options.quietZone ?? 4;
  const darkColor = options.darkColor || "#0B3D2E";
  const lightColor = options.lightColor || "#FFFFFF";
  const qr = encodeQrMatrix(text);
  const total = qr.size + quiet * 2;

  let path = "";
  for (let r = 0; r < qr.size; r += 1) {
    for (let c = 0; c < qr.size; c += 1) {
      if (qr.modules[r][c]) {
        path += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
  }

  return {
    version: qr.version,
    size: qr.size,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="First-tee outing join QR code"><rect width="${total}" height="${total}" fill="${lightColor}"/><path d="${path}" fill="${darkColor}"/></svg>`
  };
}
