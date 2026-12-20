const {Buffer}=require("buffer");
'use strict';

// Chunk types
const RES_TABLE_TYPE         = 0x0002;
const RES_STRING_POOL_TYPE   = 0x0001;
const RES_TABLE_PACKAGE_TYPE = 0x0200;
const RES_TABLE_TYPE_SPEC    = 0x0202;
const RES_TABLE_TYPE_TYPE    = 0x0201;

const NO_ENTRY = 0xffffffff;

// String pool flags
const UTF8_FLAG = 0x00000100;

// ── String pool (reused from axml, inline here to keep modules independent) ──

function readStringPool(buf, chunkStart) {
  const chunkSize   = buf.readUInt32LE(chunkStart + 4);
  const stringCount = buf.readUInt32LE(chunkStart + 8);
  const flags       = buf.readUInt32LE(chunkStart + 16);
  const stringsStart= buf.readUInt32LE(chunkStart + 20);

  const isUtf8  = (flags & UTF8_FLAG) !== 0;
  const offBase = chunkStart + 28;
  const dataBase= chunkStart + stringsStart;

  const strings = [];
  for (let i = 0; i < stringCount; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
    const off = buf.readUInt32LE(offBase + i * 4);
    strings.push(isUtf8 ? readUtf8Str(buf, dataBase + off)
                        : readUtf16Str(buf, dataBase + off));
  }
  return { strings, chunkSize };
}

function readUtf8Str(buf, off) {
  if(buf.readUInt8(off)&128)off++;
  let byteLen = buf.readUInt8(off+1);
  if(byteLen&128){off++;byteLen=((byteLen&127)<<8)|buf.readUInt8(off+1)}
  return buf.slice(off + 2, off + 2 + byteLen).toString('utf8');
}

function readUtf16Str(buf, off) {
  const charLen = buf.readUInt16LE(off);
  let s = '';
  for (let i = 0; i < charLen; i++) s += String.fromCharCode(buf.readUInt16LE(off + 2 + i * 2));
  return s;
}

// ── ResValue ─────────────────────────────────────────────────────────────────

function readResValue(buf, off, globalStrings) {
  const dataType = buf.readUInt8(off + 3);
  const data     = buf.readUInt32LE(off + 4);
  return formatResValue(dataType, data, globalStrings);
}

function formatResValue(dataType, data, strings) {
  switch (dataType) {
    case 0x00: return null;
    case 0x01: return { ref: `@0x${data.toString(16).padStart(8, '0')}` };
    case 0x03: return strings ? (strings[data] || null) : `str@${data}`;
    case 0x04: {
      const b = Buffer.allocUnsafe(4);
      b.writeUInt32LE(data);
      return b.readFloatLE(0);
    }
    case 0x10: return data | 0;
    case 0x11: return `0x${(data >>> 0).toString(16)}`;
    case 0x12: return data !== 0;
    case 0x1c: return `#${(data >>> 0).toString(16).padStart(8, '0')}`;
    default:   return `0x${(data >>> 0).toString(16)}`;
  }
}

// ── Entry reader ─────────────────────────────────────────────────────────────

function readEntry(buf, off, keyStrings, globalStrings) {
  const size  = buf.readUInt16LE(off);
  const flags = buf.readUInt16LE(off + 2);
  const key   = buf.readUInt32LE(off + 4);
  if(flags&8)throw Error("Compact entry unsupported"); const keyName = keyStrings[key] || `key@${key}`;

  const isComplex = (flags & 0x0001) !== 0;
  if (isComplex) {
    // ResTable_map_entry
    const parent = buf.readUInt32LE(off + 8);
    const count  = buf.readUInt32LE(off + 12);
    const values = [];
    for (let i = 0; i < count; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
      const mapOff  = off + 16 + i * 12;
      const mapName = buf.readUInt32LE(mapOff);
      const mapVal  = readResValue(buf, mapOff + 4, globalStrings);
      values.push({ name: `0x${mapName.toString(16)}`, value: mapVal });
    }
    return { key: keyName, complex: true, parent: `@0x${parent.toString(16)}`, values };
  } else {
    const value = readResValue(buf, off + 8, globalStrings);
    return { key: keyName, value };
  }
}

// ── Package chunk ─────────────────────────────────────────────────────────────

function readPackage(buf, start, globalStrings) {
  const chunkSize   = buf.readUInt32LE(start + 4);
  const id          = buf.readUInt32LE(start + 8);

  // Package name: 256-byte UTF-16 at +12
  let name = '';
  for (let i = 0; i < 128; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
    const ch = buf.readUInt16LE(start + 12 + i * 2);
    if (ch === 0) break;
    name += String.fromCharCode(ch);
  }

  const typeStringsOff = buf.readUInt32LE(start + 268);
  const keyStringsOff  = buf.readUInt32LE(start + 276);

  let typeStrings = [];
  let keyStrings  = [];

  if (typeStringsOff > 0) {
    const r = readStringPool(buf, start + typeStringsOff);
    typeStrings = r.strings;
  }
  if (keyStringsOff > 0) {
    const r = readStringPool(buf, start + keyStringsOff);
    keyStrings = r.strings;
  }

  const resources = Object.create(null);   // typeName -> [{ config, entries }]
  const typeSpecs  = {};  // typeId (1-indexed) -> flags[]

  let pos = start + 288;  // package header is 288 bytes
  const end = start + chunkSize;

  while (pos < end) { if(--globalThis.steps<0)throw Error("Parser work limit");
    const ct  = buf.readUInt16LE(pos);
    const csz = buf.readUInt32LE(pos + 4);
    if (csz === 0) break;

    if (ct === RES_TABLE_TYPE_SPEC) {
      const typeId     = buf.readUInt8(pos + 8);
      const entryCount = buf.readUInt32LE(pos + 12);
      const flags = [];
      for (let i = 0; i < entryCount; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
        flags.push(buf.readUInt32LE(pos + 16 + i * 4));
      }
      typeSpecs[typeId] = flags;
    } else if (ct === RES_TABLE_TYPE_TYPE) {
      const typeId      = buf.readUInt8(pos + 8);
      const entryCount  = buf.readUInt32LE(pos + 12);
      const entriesStart= buf.readUInt32LE(pos + 16);
      if(buf[pos+9]&3)throw Error("Sparse or compact table unsupported"); const typeName    = typeStrings[typeId - 1] || `type${typeId}`;

      // ResTable_config starts at pos + 20 (variable size, first uint32 is the size)
      const cfgSize = buf.readUInt32LE(pos + 20);
      const config  = readConfig(buf, pos + 20, cfgSize);

      const offsets = [];
      for (let i = 0; i < entryCount; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
        offsets.push(buf.readUInt32LE(pos + 20 + cfgSize + i * 4));
      }

      const entries = {};
      const entryBase = pos + entriesStart;
      for (let i = 0; i < entryCount; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
        if (offsets[i] === NO_ENTRY) continue;
        const entry = readEntry(buf, entryBase + offsets[i], keyStrings, globalStrings);
        // resource ID = (packageId << 24) | ((typeId) << 16) | i
        const resId = `0x${((id << 24) | (typeId << 16) | i).toString(16).padStart(8, '0')}`;
        entries[resId] = entry;
      }

      if (!resources[typeName]) resources[typeName] = [];
      resources[typeName].push({ config, entries });
    }

    pos += csz;
  }

  return { id, name, typeStrings, keyStrings, resources };
}

function readConfig(buf, off, size) {
  // Minimal config reading — just note the size
  if (size < 28) return {};
  const mcc    = buf.readUInt16LE(off + 4);
  const mnc    = buf.readUInt16LE(off + 6);
  const lang   = buf.slice(off + 8, off + 10).toString('ascii').replace(/\0/g, '');
  const region = buf.slice(off + 10, off + 12).toString('ascii').replace(/\0/g, '');
  return { mcc: mcc || undefined, mnc: mnc || undefined, language: lang || undefined, region: region || undefined };
}

// ── Main parse function ───────────────────────────────────────────────────────

/**
 * Parse an Android resources table (resources.arsc).
 *
 * @param {Buffer} buf
 * @returns {{ globalStrings: string[], packages: Array }}
 */
function parse(buf) {
  const type = buf.readUInt16LE(0);
  if (type !== RES_TABLE_TYPE) {
    throw new Error(`Not a resource table (type: 0x${type.toString(16)})`);
  }
  const packageCount = buf.readUInt32LE(8);

  let pos = 12;
  let globalStrings = [];

  // First sub-chunk is always the global string pool
  const spType = buf.readUInt16LE(pos);
  if (spType === RES_STRING_POOL_TYPE) {
    const r = readStringPool(buf, pos);
    globalStrings = r.strings;
    pos += r.chunkSize;
  }

  const packages = [];
  for (let i = 0; i < packageCount; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
    const pkgType = buf.readUInt16LE(pos);
    if (pkgType !== RES_TABLE_PACKAGE_TYPE) break;
    const pkg = readPackage(buf, pos, globalStrings);
    packages.push(pkg);
    pos += buf.readUInt32LE(pos + 4);
  }

  return { globalStrings, packages };
}

/**
 * Look up a resource value by ID from a parsed ARSC result.
 *
 * @param {object} arsc    - result of parse()
 * @param {string|number} resId - e.g. "0x7f040001" or 0x7f040001
 */
function lookupResource(arsc, resId) {
  const id = typeof resId === 'string' ? parseInt(resId, 16) : resId;
  const key = `0x${(id >>> 0).toString(16).padStart(8, '0')}`;

  for (const pkg of arsc.packages) { if(--globalThis.steps<0)throw Error("Parser work limit");
    for (const typeName of Object.keys(pkg.resources)) { if(--globalThis.steps<0)throw Error("Parser work limit");
      for (const config of pkg.resources[typeName]) { if(--globalThis.steps<0)throw Error("Parser work limit");
        if (config.entries[key]) {
          return { type: typeName, ...config.entries[key], config: config.config };
        }
      }
    }
  }
  return null;
}

module.exports = { parse, lookupResource };
