'use strict';

const { readULEB128, readSLEB128 } = require('../utils');

const DEX_MAGIC = 'dex\n';
const ODEX_MAGIC = 'dey\n';
const NO_INDEX = 0xffffffff;

// ── Header ───────────────────────────────────────────────────────────────────

function parseHeader(buf) {
  const magic = buf.slice(0, 4).toString('ascii');
  if (magic !== DEX_MAGIC) {
    throw new Error(`Not a DEX file (magic: ${JSON.stringify(magic)})`);
  }
  const version = buf.slice(4, 7).toString('ascii');

  return {
    magic: buf.slice(0, 8).toString('ascii'),
    version,
    checksum:       buf.readUInt32LE(8),
    sha1:           buf.slice(12, 32).toString('hex'),
    fileSize:       buf.readUInt32LE(32),
    headerSize:     buf.readUInt32LE(36),
    endianTag:      buf.readUInt32LE(40),
    linkSize:       buf.readUInt32LE(44),
    linkOff:        buf.readUInt32LE(48),
    mapOff:         buf.readUInt32LE(52),
    stringIdsSize:  buf.readUInt32LE(56),
    stringIdsOff:   buf.readUInt32LE(60),
    typeIdsSize:    buf.readUInt32LE(64),
    typeIdsOff:     buf.readUInt32LE(68),
    protoIdsSize:   buf.readUInt32LE(72),
    protoIdsOff:    buf.readUInt32LE(76),
    fieldIdsSize:   buf.readUInt32LE(80),
    fieldIdsOff:    buf.readUInt32LE(84),
    methodIdsSize:  buf.readUInt32LE(88),
    methodIdsOff:   buf.readUInt32LE(92),
    classDefsSize:  buf.readUInt32LE(96),
    classDefsOff:   buf.readUInt32LE(100),
    dataSize:       buf.readUInt32LE(104),
    dataOff:        buf.readUInt32LE(108),
  };
}

// ── String table ─────────────────────────────────────────────────────────────

function parseStrings(buf, header) {
  const strings = new Array(header.stringIdsSize);
  for (let i = 0; i < header.stringIdsSize; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
    const strDataOff = buf.readUInt32LE(header.stringIdsOff + i * 4);
    // ULEB128 encoded UTF-16 length (character count, not byte count)
    const { bytesRead } = readULEB128(buf, strDataOff);
    const dataStart = strDataOff + bytesRead;
    let end = dataStart;
    while (buf[end] !== 0) { if(end>=buf.length || end-dataStart>65535) throw Error("Invalid string"); end++ }
    strings[i] = buf.slice(dataStart, end).toString('utf8');
  }
  return strings;
}

// ── Type table ────────────────────────────────────────────────────────────────

function parseTypes(buf, header, strings) {
  const types = new Array(header.typeIdsSize);
  for (let i = 0; i < header.typeIdsSize; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
    const idx = buf.readUInt32LE(header.typeIdsOff + i * 4);
    types[i] = strings[idx];
  }
  return types;
}

// ── Proto table ───────────────────────────────────────────────────────────────

function parseProtos(buf, header, strings, types) {
  const protos = new Array(header.protoIdsSize);
  for (let i = 0; i < header.protoIdsSize; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
    const off = header.protoIdsOff + i * 12;
    const shortyIdx      = buf.readUInt32LE(off);
    const returnTypeIdx  = buf.readUInt32LE(off + 4);
    const parametersOff  = buf.readUInt32LE(off + 8);

    const parameters = [];
    if (parametersOff !== 0) {
      const count = buf.readUInt32LE(parametersOff);
      for (let j = 0; j < count; j++) { if(--globalThis.steps<0)throw Error("Parser work limit");
        parameters.push(types[buf.readUInt16LE(parametersOff + 4 + j * 2)]);
      }
    }

    protos[i] = {
      shorty:     strings[shortyIdx],
      returnType: types[returnTypeIdx],
      parameters,
    };
  }
  return protos;
}

// ── Field table ───────────────────────────────────────────────────────────────

function parseFields(buf, header, strings, types) {
  const fields = new Array(header.fieldIdsSize);
  for (let i = 0; i < header.fieldIdsSize; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
    const off = header.fieldIdsOff + i * 8;
    fields[i] = {
      class: types[buf.readUInt16LE(off)],
      type:  types[buf.readUInt16LE(off + 2)],
      name:  strings[buf.readUInt32LE(off + 4)],
    };
  }
  return fields;
}

// ── Method table ──────────────────────────────────────────────────────────────

function parseMethods(buf, header, strings, types, protos) {
  const methods = new Array(header.methodIdsSize);
  for (let i = 0; i < header.methodIdsSize; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
    const off = header.methodIdsOff + i * 8;
    methods[i] = {
      class: types[buf.readUInt16LE(off)],
      proto: protos[buf.readUInt16LE(off + 2)],
      name:  strings[buf.readUInt32LE(off + 4)],
    };
  }
  return methods;
}

// ── Code item ─────────────────────────────────────────────────────────────────

function parseCodeItem(buf, offset) {
  const registersSize = buf.readUInt16LE(offset);
  const insSize       = buf.readUInt16LE(offset + 2);
  const outsSize      = buf.readUInt16LE(offset + 4);
  const triesSize     = buf.readUInt16LE(offset + 6);
  const debugInfoOff  = buf.readUInt32LE(offset + 8);
  const insnsSize     = buf.readUInt32LE(offset + 12);

  if(insnsSize>65535)throw Error("Oversized method"); const insns = [];
  for (let i = 0; i < insnsSize; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
    insns.push(buf.readUInt16LE(offset + 16 + i * 2));
  }

  const tries = [];
  if (triesSize > 0) {
    // tries start after insns, aligned to 4 bytes (padding word if insnsSize odd)
    let triesOff = offset + 16 + insnsSize * 2;
    if (insnsSize & 1) triesOff += 2;

    for (let i = 0; i < triesSize; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
      const t = triesOff + i * 8;
      tries.push({
        startAddr:  buf.readUInt32LE(t),
        insnCount:  buf.readUInt16LE(t + 4),
        handlerOff: buf.readUInt16LE(t + 6),
      });
    }
  }

  return { registersSize, insSize, outsSize, triesSize, debugInfoOff, insnsSize, insns, tries };
}

// ── Class data ────────────────────────────────────────────────────────────────

function parseClassData(buf, offset, allFields, allMethods) {
  let pos = offset;

  function uleb() {
    const r = readULEB128(buf, pos);
    pos += r.bytesRead;
    return r.value;
  }

  const staticFieldsSize    = uleb();
  const instanceFieldsSize  = uleb();
  const directMethodsSize   = uleb();
  const virtualMethodsSize  = uleb();

  function decodeFields(count) {
    const out = [];
    let idx = 0;
    for (let i = 0; i < count; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
      idx += uleb();
      const accessFlags = uleb();
      out.push({ field: allFields[idx], accessFlags });
    }
    return out;
  }

  function decodeMethods(count) {
    const out = [];
    let idx = 0;
    for (let i = 0; i < count; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
      idx += uleb();
      const accessFlags = uleb();
      const codeOff     = uleb();
      const code = codeOff !== 0 ? parseCodeItem(buf, codeOff) : null;
      out.push({ method: allMethods[idx], accessFlags, code });
    }
    return out;
  }

  return {
    staticFields:   decodeFields(staticFieldsSize),
    instanceFields: decodeFields(instanceFieldsSize),
    directMethods:  decodeMethods(directMethodsSize),
    virtualMethods: decodeMethods(virtualMethodsSize),
  };
}

// ── Class defs ────────────────────────────────────────────────────────────────

function parseClassDefs(buf, header, strings, types, allFields, allMethods) {
  const classDefs = [];

  for (let i = 0; i < header.classDefsSize; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
    const off = header.classDefsOff + i * 32;

    const classIdx        = buf.readUInt32LE(off);
    const accessFlags     = buf.readUInt32LE(off + 4);
    const superclassIdx   = buf.readUInt32LE(off + 8);
    const interfacesOff   = buf.readUInt32LE(off + 12);
    const sourceFileIdx   = buf.readUInt32LE(off + 16);
    const annotationsOff  = buf.readUInt32LE(off + 20);
    const classDataOff    = buf.readUInt32LE(off + 24);
    const staticValuesOff = buf.readUInt32LE(off + 28);

    // Parse interfaces (type_list)
    const interfaces = [];
    if (interfacesOff !== 0) {
      const count = buf.readUInt32LE(interfacesOff);
      for (let j = 0; j < count; j++) { if(--globalThis.steps<0)throw Error("Parser work limit");
        interfaces.push(types[buf.readUInt16LE(interfacesOff + 4 + j * 2)]);
      }
    }

    classDefs.push({
      type:         types[classIdx],
      accessFlags,
      superclass:   superclassIdx === NO_INDEX ? null : types[superclassIdx],
      interfaces,
      sourceFile:   sourceFileIdx === NO_INDEX ? null : strings[sourceFileIdx],
      classData:    classDataOff !== 0 ? parseClassData(buf, classDataOff, allFields, allMethods) : null,
      annotationsOff,
      staticValuesOff,
    });
  }

  return classDefs;
}

// ── Main parse function ───────────────────────────────────────────────────────

function parseDEX(buf) {
  const header  = parseHeader(buf);
 for (const [k,v] of Object.entries(header)) if(/(Ids|Defs)Size$/.test(k)&&v>250000)throw Error("Too many DEX references");
  const strings = parseStrings(buf, header);
  const types   = parseTypes(buf, header, strings);
  const protos  = parseProtos(buf, header, strings, types);
  const fields  = parseFields(buf, header, strings, types);
  const methods = parseMethods(buf, header, strings, types, protos);
  const classes = parseClassDefs(buf, header, strings, types, fields, methods);

  return { header, strings, types, protos, fields, methods, classes, _buf: buf };
}

// ── ODEX (Dalvik) wrapper ────────────────────────────────────────────────────

function parseODEX(buf) {
  const magic = buf.slice(0, 4).toString('ascii');
  if (magic !== ODEX_MAGIC) {
    throw new Error(`Not an ODEX file (magic: ${JSON.stringify(magic)})`);
  }
  // Classic Dalvik ODEX header (40 bytes before the embedded DEX)
  const dexOffset = buf.readUInt32LE(8);
  const dexLength = buf.readUInt32LE(12);
  const dexBuf = buf.slice(dexOffset, dexOffset + dexLength);
  const result = parseDEX(dexBuf);
  result.isOdex = true;
  result.odexVersion = buf.slice(4, 7).toString('ascii');
  return result;
}

/** Parse a buffer that is either a DEX or ODEX file */
function parse(buf) {
  const magic = buf.slice(0, 4).toString('ascii');
  if (magic === DEX_MAGIC)  return parseDEX(buf);
  if (magic === ODEX_MAGIC) return parseODEX(buf);
  throw new Error(`Unrecognised file format (magic: ${JSON.stringify(magic)})`);
}

module.exports = { parse, parseDEX, parseODEX, parseHeader, parseCodeItem };
