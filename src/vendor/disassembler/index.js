'use strict';

const { OPCODES } = require('./opcodes');
const { descriptorToJava } = require('../utils');

// ── Reference formatting helpers ─────────────────────────────────────────────

function fmtString(idx, dex) {
  if (!dex || !dex.strings) return `string@${hex(idx)}`;
  const s = dex.strings[idx];
  return s !== undefined ? JSON.stringify(s) : `string@${hex(idx)}`;
}

function fmtType(idx, dex) {
  if (!dex || !dex.types) return `type@${hex(idx)}`;
  const t = dex.types[idx];
  return t !== undefined ? descriptorToJava(t) : `type@${hex(idx)}`;
}

function fmtField(idx, dex) {
  if (!dex || !dex.fields) return `field@${hex(idx)}`;
  const f = dex.fields[idx];
  if (!f) return `field@${hex(idx)}`;
  return `${descriptorToJava(f.class)}->${f.name}:${descriptorToJava(f.type)}`;
}

function fmtMethod(idx, dex) {
  if (!dex || !dex.methods) return `method@${hex(idx)}`;
  const m = dex.methods[idx];
  if (!m) return `method@${hex(idx)}`;
  const params = m.proto.parameters.map(descriptorToJava).join(', ');
  const ret    = descriptorToJava(m.proto.returnType);
  return `${descriptorToJava(m.class)}->${m.name}(${params})${ret}`;
}

function fmtRef(refType, idx, dex) {
  switch (refType) {
    case 'string':       return fmtString(idx, dex);
    case 'type':         return fmtType(idx, dex);
    case 'field':        return fmtField(idx, dex);
    case 'method':       return fmtMethod(idx, dex);
    case 'proto':        return `proto@${hex(idx)}`;
    case 'callsite':     return `callsite@${hex(idx)}`;
    case 'methodhandle': return `methodhandle@${hex(idx)}`;
    default:             return `ref@${hex(idx)}`;
  }
}

function hex(n, pad = 4) { return `0x${(n >>> 0).toString(16).padStart(pad, '0')}`; }
function v(n)   { return `v${n}`; }
function signedBranch(n, base) { return `${n >= 0 ? '+' : ''}${n} (-> ${hex((base + n) * 2, 4)})`; }

// ── Operand decoder ──────────────────────────────────────────────────────────

function decodeOperands(format, words, refType, dex, codeUnitOffset) {
  const w0 = words[0] || 0;
  const w1 = words[1] || 0;
  const w2 = words[2] || 0;
  const w3 = words[3] || 0;

  const AA  = (w0 >> 8) & 0xff;
  const A   = (w0 >> 12) & 0xf;
  const B   = (w0 >> 8) & 0xf;   // sometimes high-nibble of byte1
  const Bn  = (w0 >> 12) & 0xf;  // high nibble of byte1 in 12x
  const An  = (w0 >> 8) & 0xf;   // low nibble of byte1 in 12x

  switch (format) {
    case '10x': return '';

    case '12x': return `${v(An)}, ${v(Bn)}`;

    case '11n': {
      // B is a signed 4-bit immediate
      const imm4 = (w0 >> 12) & 0xf;
      const signed4 = imm4 >= 8 ? imm4 - 16 : imm4;
      return `${v(An)}, #${signed4}`;
    }

    case '11x': return v(AA);

    case '10t': {
      const off = (w0 >> 8) & 0xff;
      const signed8 = off >= 0x80 ? off - 0x100 : off;
      return signedBranch(signed8, codeUnitOffset);
    }

    case '20t': {
      const signed16 = w1 >= 0x8000 ? w1 - 0x10000 : w1;
      return signedBranch(signed16, codeUnitOffset);
    }

    case '22x': return `${v(AA)}, ${v(w1)}`;

    case '21t': {
      const signed16 = w1 >= 0x8000 ? w1 - 0x10000 : w1;
      return `${v(AA)}, ${signedBranch(signed16, codeUnitOffset)}`;
    }

    case '21s': {
      const signed16 = w1 >= 0x8000 ? w1 - 0x10000 : w1;
      return `${v(AA)}, #${signed16}`;
    }

    case '21h': {
      // high 16 bits of a 32-bit or 64-bit constant
      return `${v(AA)}, #${hex(w1)}0000`;
    }

    case '21c': {
      return `${v(AA)}, ${fmtRef(refType, w1, dex)}`;
    }

    case '23x': {
      const vBB = w1 & 0xff;
      const vCC = (w1 >> 8) & 0xff;
      return `${v(AA)}, ${v(vBB)}, ${v(vCC)}`;
    }

    case '22b': {
      const vBB  = w1 & 0xff;
      const lit8 = (w1 >> 8) & 0xff;
      const s8   = lit8 >= 0x80 ? lit8 - 0x100 : lit8;
      return `${v(AA)}, ${v(vBB)}, #${s8}`;
    }

    case '22t': {
      const vA   = (w0 >> 8) & 0xf;
      const vB2  = (w0 >> 12) & 0xf;
      const s16  = w1 >= 0x8000 ? w1 - 0x10000 : w1;
      return `${v(vA)}, ${v(vB2)}, ${signedBranch(s16, codeUnitOffset)}`;
    }

    case '22s': {
      const vA  = (w0 >> 8) & 0xf;
      const vB2 = (w0 >> 12) & 0xf;
      const s16 = w1 >= 0x8000 ? w1 - 0x10000 : w1;
      return `${v(vA)}, ${v(vB2)}, #${s16}`;
    }

    case '22c': {
      const vA  = (w0 >> 8) & 0xf;
      const vB2 = (w0 >> 12) & 0xf;
      return `${v(vA)}, ${v(vB2)}, ${fmtRef(refType, w1, dex)}`;
    }

    case '30t': {
      const lo  = w1;
      const hi  = w2;
      const s32 = (hi << 16) | lo;
      return signedBranch(s32, codeUnitOffset);
    }

    case '32x': return `${v(w1)}, ${v(w2)}`;

    case '31i': {
      const val = ((w2 << 16) | w1) | 0;
      return `${v(AA)}, #${val}`;
    }

    case '31t': {
      const off32 = ((w2 << 16) | w1) | 0;
      return `${v(AA)}, ${signedBranch(off32, codeUnitOffset)}`;
    }

    case '31c': {
      const idx32 = (w2 << 16) | w1;
      return `${v(AA)}, ${fmtRef(refType, idx32, dex)}`;
    }

    case '35c': {
      // A|G|op BBBB F|E|D|C
      const argCount = (w0 >> 12) & 0xf;
      const vG  = (w0 >> 8) & 0xf;
      const ref = w1;
      const vC  = w2 & 0xf;
      const vD  = (w2 >> 4) & 0xf;
      const vE  = (w2 >> 8) & 0xf;
      const vF  = (w2 >> 12) & 0xf;
      const args = [vC, vD, vE, vF, vG].slice(0, argCount);
      return `{${args.map(v).join(', ')}}, ${fmtRef(refType, ref, dex)}`;
    }

    case '3rc': {
      // AA|op BBBB CCCC   AA=argCount, BBBB=ref, CCCC=firstReg
      const first = w2;
      const last  = first + AA - 1;
      return `{${v(first)} .. ${v(last)}}, ${fmtRef(refType, w1, dex)}`;
    }

    case '45cc': {
      const argCount = (w0 >> 12) & 0xf;
      const vG  = (w0 >> 8) & 0xf;
      const mth = w1;
      const vC  = w2 & 0xf;
      const vD  = (w2 >> 4) & 0xf;
      const vE  = (w2 >> 8) & 0xf;
      const vF  = (w2 >> 12) & 0xf;
      const args = [vC, vD, vE, vF, vG].slice(0, argCount);
      return `{${args.map(v).join(', ')}}, ${fmtMethod(mth, dex)}, proto@${hex(w3)}`;
    }

    case '4rcc': {
      const first = w2;
      const last  = first + AA - 1;
      return `{${v(first)} .. ${v(last)}}, ${fmtMethod(w1, dex)}, proto@${hex(w3)}`;
    }

    case '51l': {
      // 64-bit literal across 5 code units
      // words[1..4] = lo16, hi16 of lo32, lo16, hi16 of hi32
      const lo = (BigInt(words[2] || 0) << 16n) | BigInt(words[1] || 0);
      const hi = (BigInt(words[4] || 0) << 16n) | BigInt(words[3] || 0);
      const val = (hi << 32n) | lo;
      return `${v(AA)}, #${val}`;
    }

    default:
      return words.slice(1).map(w => hex(w)).join(' ');
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Disassemble a code item into an array of instruction objects.
 *
 * @param {object} codeItem  - As returned by dex/parser.js parseCodeItem
 * @param {object} [dex]     - Full DEX parsed result for symbol resolution
 * @returns {Array<{offset, text, opcode, mnemonic, operands, raw}>}
 */
function disassemble(codeItem, dex) {
  const { insns, insnsSize } = codeItem;
  const instructions = [];
  let i = 0;

  while (i < insnsSize) { if(--globalThis.steps<0)throw Error("Parser work limit");
    const w0     = insns[i];
    const op     = w0 & 0xff;
    const info   = OPCODES[op];
    const offset = i * 2; // byte offset in method

    if (!info) {
      instructions.push({
        offset,
        mnemonic: '???',
        operands: hex(w0),
        text: `??? ${hex(w0)}`,
        opcode: op,
        raw: [w0],
      });
      i++;
      continue;
    }

    const width = info.width || 1;
    const words = insns.slice(i, i + width);
    const operands = decodeOperands(info.format, words, info.refType, dex, i);
    const text = operands ? `${info.mnemonic} ${operands}` : info.mnemonic;

    instructions.push({
      offset,
      mnemonic: info.mnemonic,
      operands,
      text,
      opcode: op,
      format: info.format,
      raw: words,
    });

    // Handle payload pseudo-instructions (packed-switch / sparse-switch / fill-array-data)
    // These are variable-length and must be skipped if encountered inline
    if (op === 0x01 && w0 === 0x0100) {
      // packed-switch payload: ident=0x0100, size, first_key, targets[]
      const size = insns[i + 1] || 0;
      i += 4 + size; // header (4 units) + size targets
      continue;
    }
    if (op === 0x02 && w0 === 0x0200) {
      // sparse-switch payload: ident=0x0200, size, keys[], targets[]
      const size = insns[i + 1] || 0;
      i += 2 + size * 4;
      continue;
    }
    if (op === 0x03 && w0 === 0x0300) {
      // fill-array-data payload: ident=0x0300, element_width, size, data[]
      const elementWidth = insns[i + 1] || 0;
      const sz = ((insns[i + 3] || 0) << 16) | (insns[i + 2] || 0);
      const dataUnits = Math.ceil((elementWidth * sz) / 2);
      i += 4 + dataUnits;
      continue;
    }

    i += width;
  }

  return instructions;
}

/**
 * Format the disassembly of a code item as a human-readable string.
 */
function disassembleToString(codeItem, dex) {
  const insns = disassemble(codeItem, dex);
  return insns
    .map(ins => `  ${ins.offset.toString(16).padStart(4, '0')}: ${ins.text}`)
    .join('\n');
}

module.exports = { disassemble, disassembleToString };
