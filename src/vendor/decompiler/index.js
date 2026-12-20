'use strict';

const { disassemble } = require('../disassembler');
const { descriptorToJava, accessFlagsToString } = require('../utils');

/**
 * Basic Dalvik decompiler.
 *
 * Converts bytecode to readable pseudo-code by translating each instruction
 * into a pseudo-Java statement. This is not a full decompiler (no CFG
 * reconstruction, no type inference) but produces human-readable output
 * useful for quick analysis.
 */

// ── Instruction → pseudo-code mapping ────────────────────────────────────────

function fmtType(desc) { return descriptorToJava(desc || 'void'); }

function fmtMethod(m) {
  const cls    = fmtType(m.class);
  const params = m.proto.parameters.map(fmtType).join(', ');
  const ret    = fmtType(m.proto.returnType);
  return { cls, name: m.name, params, ret };
}

function instrToCode(ins, dex, ctx) {
  const { mnemonic, operands, raw } = ins;
  const w0 = raw[0] || 0;
  const w1 = raw[1] || 0;
  const w2 = raw[2] || 0;
  const AA  = (w0 >> 8) & 0xff;
  const An  = (w0 >> 8) & 0xf;
  const Bn  = (w0 >> 12) & 0xf;

  // Helper to build a register alias using debug info if available
  function r(n) { return ctx.regNames[n] || `v${n}`; }

  switch (mnemonic) {
    // ── const ────────────────────────────────────────────────────────────
    case 'nop':              return null;
    case 'const/4':          return `${r(An)} = ${(Bn >= 8 ? Bn - 16 : Bn)};`;
    case 'const/16':         return `${r(AA)} = ${(w1 >= 0x8000 ? w1 - 0x10000 : w1)};`;
    case 'const':            return `${r(AA)} = ${(((w2 << 16) | w1) | 0)};`;
    case 'const/high16':     return `${r(AA)} = 0x${w1.toString(16)}0000;`;
    case 'const-wide/16':    return `${r(AA)} = ${(w1 >= 0x8000 ? w1 - 0x10000 : w1)}L;`;
    case 'const-wide/32':    return `${r(AA)} = ${(((w2 << 16) | w1) | 0)}L;`;
    case 'const-wide':       return `${r(AA)} = ${operands.split(', ')[1]};`;
    case 'const-wide/high16':return `${r(AA)} = 0x${w1.toString(16)}000000000000L;`;
    case 'const-string':
    case 'const-string/jumbo': {
      const idx = mnemonic.endsWith('jumbo') ? ((w2 << 16) | w1) : w1;
      const s   = dex && dex.strings ? (dex.strings[idx] || '') : `@${idx}`;
      return `${r(AA)} = ${JSON.stringify(s)};`;
    }
    case 'const-class': {
      const t = dex && dex.types ? fmtType(dex.types[w1]) : `type@${w1}`;
      return `${r(AA)} = ${t}.class;`;
    }

    // ── move ─────────────────────────────────────────────────────────────
    case 'move':
    case 'move/from16':
    case 'move/16':
    case 'move-object':
    case 'move-object/from16':
    case 'move-object/16':
    case 'move-wide':
    case 'move-wide/from16':
    case 'move-wide/16':      return `${r(An)} = ${r(Bn)};`;
    case 'move-result':
    case 'move-result-wide':
    case 'move-result-object': return `${r(AA)} = _result;`;
    case 'move-exception':     return `${r(AA)} = _exception;`;

    // ── return ────────────────────────────────────────────────────────────
    case 'return-void':   return 'return;';
    case 'return':
    case 'return-wide':
    case 'return-object': return `return ${r(AA)};`;

    // ── field access ──────────────────────────────────────────────────────
    case 'sget': case 'sget-wide': case 'sget-object':
    case 'sget-boolean': case 'sget-byte': case 'sget-char': case 'sget-short': {
      const f = dex && dex.fields ? dex.fields[w1] : null;
      const ref = f ? `${fmtType(f.class)}.${f.name}` : `sfield@${w1}`;
      return `${r(AA)} = ${ref};`;
    }
    case 'sput': case 'sput-wide': case 'sput-object':
    case 'sput-boolean': case 'sput-byte': case 'sput-char': case 'sput-short': {
      const f = dex && dex.fields ? dex.fields[w1] : null;
      const ref = f ? `${fmtType(f.class)}.${f.name}` : `sfield@${w1}`;
      return `${ref} = ${r(AA)};`;
    }
    case 'iget': case 'iget-wide': case 'iget-object':
    case 'iget-boolean': case 'iget-byte': case 'iget-char': case 'iget-short': {
      const f = dex && dex.fields ? dex.fields[w1] : null;
      const fname = f ? f.name : `ifield@${w1}`;
      return `${r(An)} = ${r(Bn)}.${fname};`;
    }
    case 'iput': case 'iput-wide': case 'iput-object':
    case 'iput-boolean': case 'iput-byte': case 'iput-char': case 'iput-short': {
      const f = dex && dex.fields ? dex.fields[w1] : null;
      const fname = f ? f.name : `ifield@${w1}`;
      return `${r(Bn)}.${fname} = ${r(An)};`;
    }

    // ── invoke ────────────────────────────────────────────────────────────
    case 'invoke-virtual':
    case 'invoke-super':
    case 'invoke-direct':
    case 'invoke-static':
    case 'invoke-interface':
    case 'invoke-virtual/range':
    case 'invoke-super/range':
    case 'invoke-direct/range':
    case 'invoke-static/range':
    case 'invoke-interface/range': {
      const isRange  = mnemonic.endsWith('/range');
      const isStatic = mnemonic.includes('static');
      const methIdx  = w1;
      const m = dex && dex.methods ? dex.methods[methIdx] : null;
      if (!m) return `// invoke method@${methIdx}`;
      const { cls, name, params, ret } = fmtMethod(m);

      let argRegs;
      if (isRange) {
        const first = w2;
        const count = AA;
        argRegs = Array.from({ length: count }, (_, i) => r(first + i));
      } else {
        const argCount = (w0 >> 12) & 0xf;
        const vG  = (w0 >> 8) & 0xf;
        const vC  = w2 & 0xf;
        const vD  = (w2 >> 4) & 0xf;
        const vE  = (w2 >> 8) & 0xf;
        const vF  = (w2 >> 12) & 0xf;
        argRegs = [vC, vD, vE, vF, vG].slice(0, argCount).map(r);
      }

      if (isStatic) {
        return `_result = ${cls}.${name}(${argRegs.join(', ')}); // ${ret}`;
      } else {
        const obj  = argRegs[0];
        const args = argRegs.slice(1);
        const qualifier = mnemonic.includes('super') ? 'super.' : `${obj}.`;
        return `_result = ${qualifier}${name}(${args.join(', ')}); // ${ret}`;
      }
    }

    // ── object creation ────────────────────────────────────────────────────
    case 'new-instance': {
      const t = dex && dex.types ? fmtType(dex.types[w1]) : `type@${w1}`;
      return `${r(AA)} = new ${t}();`;
    }
    case 'new-array': {
      const t  = dex && dex.types ? fmtType(dex.types[w1]) : `type@${w1}`;
      return `${r(An)} = new ${t}[${r(Bn)}];`;
    }

    // ── array access ───────────────────────────────────────────────────────
    case 'aget': case 'aget-object': case 'aget-boolean':
    case 'aget-byte': case 'aget-char': case 'aget-short': case 'aget-wide': {
      const vBB = w1 & 0xff, vCC = (w1 >> 8) & 0xff;
      return `${r(AA)} = ${r(vBB)}[${r(vCC)}];`;
    }
    case 'aput': case 'aput-object': case 'aput-boolean':
    case 'aput-byte': case 'aput-char': case 'aput-short': case 'aput-wide': {
      const vBB = w1 & 0xff, vCC = (w1 >> 8) & 0xff;
      return `${r(vBB)}[${r(vCC)}] = ${r(AA)};`;
    }
    case 'array-length': return `${r(An)} = ${r(Bn)}.length;`;

    // ── casts / checks ─────────────────────────────────────────────────────
    case 'check-cast': {
      const t = dex && dex.types ? fmtType(dex.types[w1]) : `type@${w1}`;
      return `${r(AA)} = (${t}) ${r(AA)};`;
    }
    case 'instance-of': {
      const t = dex && dex.types ? fmtType(dex.types[w1]) : `type@${w1}`;
      return `${r(An)} = (${r(Bn)} instanceof ${t});`;
    }

    // ── branches ──────────────────────────────────────────────────────────
    case 'if-eq':  return `if (${r(An)} == ${r(Bn)}) goto ${ins.offset + (w1 >= 0x8000 ? w1 - 0x10000 : w1) * 2};`;
    case 'if-ne':  return `if (${r(An)} != ${r(Bn)}) goto ${ins.offset + (w1 >= 0x8000 ? w1 - 0x10000 : w1) * 2};`;
    case 'if-lt':  return `if (${r(An)} < ${r(Bn)}) goto ${ins.offset + (w1 >= 0x8000 ? w1 - 0x10000 : w1) * 2};`;
    case 'if-ge':  return `if (${r(An)} >= ${r(Bn)}) goto ${ins.offset + (w1 >= 0x8000 ? w1 - 0x10000 : w1) * 2};`;
    case 'if-gt':  return `if (${r(An)} > ${r(Bn)}) goto ${ins.offset + (w1 >= 0x8000 ? w1 - 0x10000 : w1) * 2};`;
    case 'if-le':  return `if (${r(An)} <= ${r(Bn)}) goto ${ins.offset + (w1 >= 0x8000 ? w1 - 0x10000 : w1) * 2};`;
    case 'if-eqz': return `if (${r(AA)} == 0) goto ${ins.offset + (w1 >= 0x8000 ? w1 - 0x10000 : w1) * 2};`;
    case 'if-nez': return `if (${r(AA)} != 0) goto ${ins.offset + (w1 >= 0x8000 ? w1 - 0x10000 : w1) * 2};`;
    case 'if-ltz': return `if (${r(AA)} < 0) goto ${ins.offset + (w1 >= 0x8000 ? w1 - 0x10000 : w1) * 2};`;
    case 'if-gez': return `if (${r(AA)} >= 0) goto ${ins.offset + (w1 >= 0x8000 ? w1 - 0x10000 : w1) * 2};`;
    case 'if-gtz': return `if (${r(AA)} > 0) goto ${ins.offset + (w1 >= 0x8000 ? w1 - 0x10000 : w1) * 2};`;
    case 'if-lez': return `if (${r(AA)} <= 0) goto ${ins.offset + (w1 >= 0x8000 ? w1 - 0x10000 : w1) * 2};`;

    case 'goto':
    case 'goto/16':
    case 'goto/32': return `goto ${ins.offset};  // ${operands}`;

    case 'packed-switch': return `switch (${r(AA)});  // packed-switch`;
    case 'sparse-switch': return `switch (${r(AA)});  // sparse-switch`;

    // ── monitors ──────────────────────────────────────────────────────────
    case 'monitor-enter': return `synchronized (${r(AA)}) {`;
    case 'monitor-exit':  return `} // end synchronized (${r(AA)})`;

    // ── arithmetic (3-register) ────────────────────────────────────────────
    case 'add-int': case 'add-long': case 'add-float': case 'add-double': {
      const vBB = w1 & 0xff, vCC = (w1 >> 8) & 0xff;
      return `${r(AA)} = ${r(vBB)} + ${r(vCC)};`;
    }
    case 'sub-int': case 'sub-long': case 'sub-float': case 'sub-double': {
      const vBB = w1 & 0xff, vCC = (w1 >> 8) & 0xff;
      return `${r(AA)} = ${r(vBB)} - ${r(vCC)};`;
    }
    case 'mul-int': case 'mul-long': case 'mul-float': case 'mul-double': {
      const vBB = w1 & 0xff, vCC = (w1 >> 8) & 0xff;
      return `${r(AA)} = ${r(vBB)} * ${r(vCC)};`;
    }
    case 'div-int': case 'div-long': case 'div-float': case 'div-double': {
      const vBB = w1 & 0xff, vCC = (w1 >> 8) & 0xff;
      return `${r(AA)} = ${r(vBB)} / ${r(vCC)};`;
    }
    case 'rem-int': case 'rem-long': case 'rem-float': case 'rem-double': {
      const vBB = w1 & 0xff, vCC = (w1 >> 8) & 0xff;
      return `${r(AA)} = ${r(vBB)} % ${r(vCC)};`;
    }
    case 'and-int': case 'and-long': {
      const vBB = w1 & 0xff, vCC = (w1 >> 8) & 0xff;
      return `${r(AA)} = ${r(vBB)} & ${r(vCC)};`;
    }
    case 'or-int': case 'or-long': {
      const vBB = w1 & 0xff, vCC = (w1 >> 8) & 0xff;
      return `${r(AA)} = ${r(vBB)} | ${r(vCC)};`;
    }
    case 'xor-int': case 'xor-long': {
      const vBB = w1 & 0xff, vCC = (w1 >> 8) & 0xff;
      return `${r(AA)} = ${r(vBB)} ^ ${r(vCC)};`;
    }
    case 'shl-int': case 'shl-long': {
      const vBB = w1 & 0xff, vCC = (w1 >> 8) & 0xff;
      return `${r(AA)} = ${r(vBB)} << ${r(vCC)};`;
    }
    case 'shr-int': case 'shr-long': {
      const vBB = w1 & 0xff, vCC = (w1 >> 8) & 0xff;
      return `${r(AA)} = ${r(vBB)} >> ${r(vCC)};`;
    }
    case 'ushr-int': case 'ushr-long': {
      const vBB = w1 & 0xff, vCC = (w1 >> 8) & 0xff;
      return `${r(AA)} = ${r(vBB)} >>> ${r(vCC)};`;
    }

    // ── arithmetic 2addr ──────────────────────────────────────────────────
    case 'add-int/2addr': case 'add-long/2addr': case 'add-float/2addr': case 'add-double/2addr':
      return `${r(An)} += ${r(Bn)};`;
    case 'sub-int/2addr': case 'sub-long/2addr': case 'sub-float/2addr': case 'sub-double/2addr':
      return `${r(An)} -= ${r(Bn)};`;
    case 'mul-int/2addr': case 'mul-long/2addr': case 'mul-float/2addr': case 'mul-double/2addr':
      return `${r(An)} *= ${r(Bn)};`;
    case 'div-int/2addr': case 'div-long/2addr': case 'div-float/2addr': case 'div-double/2addr':
      return `${r(An)} /= ${r(Bn)};`;
    case 'rem-int/2addr': case 'rem-long/2addr': case 'rem-float/2addr': case 'rem-double/2addr':
      return `${r(An)} %= ${r(Bn)};`;
    case 'and-int/2addr': case 'and-long/2addr': return `${r(An)} &= ${r(Bn)};`;
    case 'or-int/2addr':  case 'or-long/2addr':  return `${r(An)} |= ${r(Bn)};`;
    case 'xor-int/2addr': case 'xor-long/2addr': return `${r(An)} ^= ${r(Bn)};`;
    case 'shl-int/2addr': case 'shl-long/2addr': return `${r(An)} <<= ${r(Bn)};`;
    case 'shr-int/2addr': case 'shr-long/2addr': return `${r(An)} >>= ${r(Bn)};`;
    case 'ushr-int/2addr': case 'ushr-long/2addr': return `${r(An)} >>>= ${r(Bn)};`;

    // ── arithmetic lit ────────────────────────────────────────────────────
    case 'add-int/lit16': case 'add-int/lit8': {
      const vA2 = An, vB2 = Bn;
      const lit = mnemonic.endsWith('16') ? (w1 >= 0x8000 ? w1 - 0x10000 : w1) : ((w1 >> 8) >= 0x80 ? (w1 >> 8) - 0x100 : w1 >> 8);
      return mnemonic.endsWith('16')
        ? `${r(vA2)} = ${r(vB2)} + ${(w1 >= 0x8000 ? w1 - 0x10000 : w1)};`
        : `${r(AA)} = ${r(w1 & 0xff)} + ${(((w1 >> 8) >= 0x80) ? (w1 >> 8) - 0x100 : w1 >> 8)};`;
    }
    case 'mul-int/lit16': case 'mul-int/lit8': return `${r(An)} *= ${(w1 >= 0x8000 ? w1 - 0x10000 : w1)};`;
    case 'and-int/lit16': case 'and-int/lit8': return `${r(An)} &= ${w1};`;
    case 'or-int/lit16':  case 'or-int/lit8':  return `${r(An)} |= ${w1};`;
    case 'xor-int/lit16': case 'xor-int/lit8': return `${r(An)} ^= ${w1};`;
    case 'shl-int/lit8':  return `${r(AA)} <<= ${(w1 >> 8) & 0xff};`;
    case 'shr-int/lit8':  return `${r(AA)} >>= ${(w1 >> 8) & 0xff};`;
    case 'ushr-int/lit8': return `${r(AA)} >>>= ${(w1 >> 8) & 0xff};`;

    // ── unary ─────────────────────────────────────────────────────────────
    case 'neg-int': case 'neg-long': case 'neg-float': case 'neg-double':
      return `${r(An)} = -${r(Bn)};`;
    case 'not-int': case 'not-long':
      return `${r(An)} = ~${r(Bn)};`;

    // ── type conversions ──────────────────────────────────────────────────
    case 'int-to-long':     return `${r(An)} = (long) ${r(Bn)};`;
    case 'int-to-float':    return `${r(An)} = (float) ${r(Bn)};`;
    case 'int-to-double':   return `${r(An)} = (double) ${r(Bn)};`;
    case 'long-to-int':     return `${r(An)} = (int) ${r(Bn)};`;
    case 'long-to-float':   return `${r(An)} = (float) ${r(Bn)};`;
    case 'long-to-double':  return `${r(An)} = (double) ${r(Bn)};`;
    case 'float-to-int':    return `${r(An)} = (int) ${r(Bn)};`;
    case 'float-to-long':   return `${r(An)} = (long) ${r(Bn)};`;
    case 'float-to-double': return `${r(An)} = (double) ${r(Bn)};`;
    case 'double-to-int':   return `${r(An)} = (int) ${r(Bn)};`;
    case 'double-to-long':  return `${r(An)} = (long) ${r(Bn)};`;
    case 'double-to-float': return `${r(An)} = (float) ${r(Bn)};`;
    case 'int-to-byte':     return `${r(An)} = (byte) ${r(Bn)};`;
    case 'int-to-char':     return `${r(An)} = (char) ${r(Bn)};`;
    case 'int-to-short':    return `${r(An)} = (short) ${r(Bn)};`;

    // ── compare ────────────────────────────────────────────────────────────
    case 'cmpl-float': case 'cmpg-float':
    case 'cmpl-double': case 'cmpg-double':
    case 'cmp-long': {
      const vBB = w1 & 0xff, vCC = (w1 >> 8) & 0xff;
      return `${r(AA)} = compare(${r(vBB)}, ${r(vCC)});`;
    }

    // ── throw ─────────────────────────────────────────────────────────────
    case 'throw': return `throw ${r(AA)};`;

    // ── filled array ──────────────────────────────────────────────────────
    case 'fill-array-data': return `// fill-array-data ${r(AA)};`;
    case 'filled-new-array': case 'filled-new-array/range': {
      const t = dex && dex.types ? fmtType(dex.types[w1]) : `type@${w1}`;
      return `_result = new ${t}[] { ${operands.split('},')[0].replace('{', '')} };`;
    }

    default:
      return `// ${mnemonic} ${operands}`;
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Decompile a single method's code item to pseudo-code lines.
 *
 * @param {object} codeItem       - Parsed code item from DEX parser
 * @param {object} methodInfo     - { name, proto, class } from DEX method table
 * @param {object} [dex]          - Full DEX data (for symbol resolution)
 * @returns {string}              - Pseudo-code as a string
 */
function decompileMethod(codeItem, methodInfo, dex) {
  const insns = disassemble(codeItem, dex);

  const ctx = {
    regNames: {},
    returnType: methodInfo && methodInfo.proto ? methodInfo.proto.returnType : null,
  };

  const lines = [];
  const indent = '    ';

  // Method signature
  if (methodInfo) {
    const flags  = accessFlagsToString(methodInfo.accessFlags || 0);
    const cls    = fmtType(methodInfo.class);
    const name   = methodInfo.name;
    const params = (methodInfo.proto.parameters || []).map(fmtType).join(', ');
    const ret    = fmtType(methodInfo.proto.returnType);
    lines.push(`${flags} ${ret} ${name}(${params}) {`);
    lines.push(`${indent}// registers: ${codeItem.registersSize}`);
  } else {
    lines.push('method() {');
  }

  // Instructions
  for (const ins of insns) { if(--globalThis.steps<0)throw Error("Parser work limit");
    const code = instrToCode(ins, dex, ctx);
    if (code === null) continue;

    // Insert a label if this offset is a branch target
    lines.push(`${indent}/* 0x${ins.offset.toString(16).padStart(4, '0')} */ ${code}`);
  }

  lines.push('}');
  return lines.join('\n');
}

/**
 * Decompile all methods in a class to a pseudo-code string.
 */
function decompileClass(classInfo, dex) {
  if (!classInfo.classData) return `// ${classInfo.type} has no class data`;

  const lines = [];
  const flags = accessFlagsToString(classInfo.accessFlags);
  const type  = fmtType(classInfo.type);
  const superc = classInfo.superclass ? ` extends ${fmtType(classInfo.superclass)}` : '';
  const ifaces = classInfo.interfaces.length
    ? ` implements ${classInfo.interfaces.map(fmtType).join(', ')}` : '';

  lines.push(`${flags} class ${type}${superc}${ifaces} {`);
  lines.push('');

  const methods = [
    ...classInfo.classData.directMethods,
    ...classInfo.classData.virtualMethods,
  ];

  for (const em of methods) { if(--globalThis.steps<0)throw Error("Parser work limit");
    const mInfo = { ...em.method, accessFlags: em.accessFlags };
    if (em.code) {
      const mCode = decompileMethod(em.code, mInfo, dex);
      for (const line of mCode.split('\n')) { if(--globalThis.steps<0)throw Error("Parser work limit");
        lines.push('  ' + line);
      }
    } else {
      const flags2  = accessFlagsToString(em.accessFlags);
      const params  = (em.method.proto.parameters || []).map(fmtType).join(', ');
      const ret     = fmtType(em.method.proto.returnType);
      lines.push(`  ${flags2} native ${ret} ${em.method.name}(${params});`);
    }
    lines.push('');
  }

  lines.push('}');
  return lines.join('\n');
}

module.exports = { decompileMethod, decompileClass };
