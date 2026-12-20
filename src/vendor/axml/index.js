const {Buffer}=require("buffer");
'use strict';

// Android binary XML chunk types
const RES_NULL_TYPE               = 0x0000;
const RES_STRING_POOL_TYPE        = 0x0001;
const RES_XML_TYPE                = 0x0003;
const RES_XML_START_NAMESPACE     = 0x0100;
const RES_XML_END_NAMESPACE       = 0x0101;
const RES_XML_START_ELEMENT       = 0x0102;
const RES_XML_END_ELEMENT         = 0x0103;
const RES_XML_CDATA               = 0x0104;
const RES_XML_RESOURCE_MAP        = 0x0180;

// ResValue data types
const TYPE_NULL         = 0x00;
const TYPE_REFERENCE    = 0x01;
const TYPE_ATTRIBUTE    = 0x02;
const TYPE_STRING       = 0x03;
const TYPE_FLOAT        = 0x04;
const TYPE_DIMENSION    = 0x05;
const TYPE_FRACTION     = 0x06;
const TYPE_INT_DEC      = 0x10;
const TYPE_INT_HEX      = 0x11;
const TYPE_INT_BOOLEAN  = 0x12;
const TYPE_COLOR_ARGB8  = 0x1c;
const TYPE_COLOR_RGB8   = 0x1d;
const TYPE_COLOR_ARGB4  = 0x1e;
const TYPE_COLOR_RGB4   = 0x1f;

// String pool flags
const UTF8_FLAG = 0x00000100;

// ── String pool ──────────────────────────────────────────────────────────────

function readStringPool(buf, chunkStart) {
  const stringCount  = buf.readUInt32LE(chunkStart + 8);
  const styleCount   = buf.readUInt32LE(chunkStart + 12);
  const flags        = buf.readUInt32LE(chunkStart + 16);
  const stringsStart = buf.readUInt32LE(chunkStart + 20);
  // stylesStart at +24 (unused here)

  const isUtf8  = (flags & UTF8_FLAG) !== 0;
  const offBase = chunkStart + 28; // offsets array starts here
  const dataBase = chunkStart + stringsStart;

  const strings = [];
  for (let i = 0; i < stringCount; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
    const off = buf.readUInt32LE(offBase + i * 4);
    strings.push(isUtf8 ? readUtf8String(buf, dataBase + off)
                        : readUtf16String(buf, dataBase + off));
  }
  return strings;
}

function readUtf8String(buf, off) {
  // uint8: utf16 len, uint8: utf8 byte len, bytes..., null
  if(buf.readUInt8(off)&128)off++;
  let byteLen = buf.readUInt8(off+1);
  if(byteLen&128){off++;byteLen=((byteLen&127)<<8)|buf.readUInt8(off+1)}
  return buf.slice(off + 2, off + 2 + byteLen).toString('utf8');
}

function readUtf16String(buf, off) {
  const charLen = buf.readUInt16LE(off);
  let s = '';
  for (let i = 0; i < charLen; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
    s += String.fromCharCode(buf.readUInt16LE(off + 2 + i * 2));
  }
  return s;
}

// ── ResValue → JS value ──────────────────────────────────────────────────────

function resolveValue(dataType, data, strings) {
  switch (dataType) {
    case TYPE_NULL:       return null;
    case TYPE_STRING:     return strings[data] || null;
    case TYPE_REFERENCE:  return `@0x${data.toString(16).padStart(8, '0')}`;
    case TYPE_ATTRIBUTE:  return `?0x${data.toString(16).padStart(8, '0')}`;
    case TYPE_INT_DEC:    return data | 0;
    case TYPE_INT_HEX:    return `0x${(data >>> 0).toString(16)}`;
    case TYPE_INT_BOOLEAN:return data !== 0;
    case TYPE_FLOAT: {
      // IEEE 754 float stored as uint32
      const fb = Buffer.allocUnsafe(4);
      fb.writeUInt32LE(data);
      return fb.readFloatLE(0);
    }
    case TYPE_COLOR_ARGB8: return `#${(data >>> 0).toString(16).padStart(8, '0')}`;
    case TYPE_COLOR_RGB8:  return `#${(data & 0xffffff).toString(16).padStart(6, '0')}`;
    default:               return `0x${(data >>> 0).toString(16)}`;
  }
}

// ── XML parser ────────────────────────────────────────────────────────────────

/**
 * Parse an Android binary XML (AXML) buffer.
 * Returns a JSON-compatible object tree.
 *
 * @param {Buffer} buf
 * @returns {{ root: object, namespaces: object }}
 */
function parse(buf) {
  const fileType = buf.readUInt16LE(0);
  if (fileType !== RES_XML_TYPE) {
    throw new Error(`Not an Android binary XML file (type: 0x${fileType.toString(16)})`);
  }
  const fileSize = buf.readUInt32LE(4);

  let strings    = [];
  let resourceIds = [];
  const nsStack  = [];
  const nsMap    = Object.create(null);

  // XML node stack for building the tree
  const nodeStack = [];
  let root = null;

  let pos = 8; // skip the outer RES_XML_TYPE header

  while (pos < fileSize && pos < buf.length) {
    const chunkType   = buf.readUInt16LE(pos);
    const chunkHdrSz  = buf.readUInt16LE(pos + 2);
    const chunkSize   = buf.readUInt32LE(pos + 4);

    if(chunkSize<8||pos+chunkSize>buf.length||nodeStack.length>100)throw Error("Invalid XML chunk");

    switch (chunkType) {
      case RES_STRING_POOL_TYPE:
        strings = readStringPool(buf, pos);
        break;

      case RES_XML_RESOURCE_MAP: {
        const count = (chunkSize - 8) / 4;
        for (let i = 0; i < count; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
          resourceIds.push(buf.readUInt32LE(pos + 8 + i * 4));
        }
        break;
      }

      case RES_XML_START_NAMESPACE: {
        const prefix = strings[buf.readUInt32LE(pos + 16)] || '';
        const uri    = strings[buf.readUInt32LE(pos + 20)] || '';
        nsStack.push({ prefix, uri });
        nsMap[uri] = prefix;
        break;
      }

      case RES_XML_END_NAMESPACE:
        nsStack.pop();
        break;

      case RES_XML_START_ELEMENT: {
        const lineNo   = buf.readUInt32LE(pos + 8);
        const nsIdx    = buf.readInt32LE(pos + 16);
        const nameIdx  = buf.readUInt32LE(pos + 20);
        // attribute header at pos+24
        const attrStart = buf.readUInt16LE(pos + 24); // usually 0x14
        const attrSize  = buf.readUInt16LE(pos + 26); // usually 0x14 (20)
        const attrCount = buf.readUInt16LE(pos + 28);

        const ns   = nsIdx >= 0 ? strings[nsIdx] : null;
        const name = strings[nameIdx] || '';

        const attrs = Object.create(null);
        if(attrCount && (attrSize<20||16+attrStart+attrSize*attrCount>chunkSize))throw Error("Bad attributes"); const attrBase = pos + 16 + attrStart;  // base of attributes block
        for (let i = 0; i < attrCount; i++) { if(--globalThis.steps<0)throw Error("Parser work limit");
          const a      = attrBase + i * attrSize;
          const aNsIdx = buf.readInt32LE(a);
          const aName  = strings[buf.readUInt32LE(a + 4)] || '';
          // rawValue at a+8 (string index, -1 if typed)
          const valSize    = buf.readUInt16LE(a + 12);
          const valDataType= buf.readUInt8(a + 15);
          const valData    = buf.readUInt32LE(a + 16);

          const attrKey = aNsIdx >= 0 && strings[aNsIdx]
            ? `${nsMap[strings[aNsIdx]] || strings[aNsIdx]}:${aName}`
            : aName;

          attrs[attrKey] = resolveValue(valDataType, valData, strings);
        }

        const node = { name, ns, attrs, children: [], _line: lineNo };
        if (nodeStack.length > 0) {
          nodeStack[nodeStack.length - 1].children.push(node);
        } else {
          root = node;
        }
        nodeStack.push(node);
        break;
      }

      case RES_XML_END_ELEMENT:
        nodeStack.pop();
        break;

      case RES_XML_CDATA: {
        const dataIdx   = buf.readInt32LE(pos + 16);
        const text = dataIdx >= 0 ? strings[dataIdx] : '';
        if (nodeStack.length > 0 && text) {
          nodeStack[nodeStack.length - 1].children.push({ text });
        }
        break;
      }
    }

    pos += chunkSize;
  }

  if(nodeStack.length||fileSize!==buf.length)throw Error("Bad XML size");return { root, strings, namespaces: Object.assign({}, nsMap) };
}

/**
 * Parse binary XML and return a simple attribute map from the root element.
 * Useful for quickly reading AndroidManifest.xml.
 */
function parseManifest(buf) {
  const { root } = parse(buf);
  if (!root || root.name !== 'manifest') {
    throw new Error('Not an AndroidManifest.xml');
  }
  return flattenManifest(root);
}

function flattenManifest(node) {
  const obj = { _name: node.name, ...node.attrs };
  if (node.children && node.children.length > 0) {
    obj._children = node.children.map(c => c.name ? flattenManifest(c) : c);
  }
  return obj;
}

module.exports = { parse, parseManifest };
