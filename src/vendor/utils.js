'use strict';

/**
 * Decode an unsigned LEB128 value from a buffer at the given offset.
 * Returns { value, bytesRead }.
 */
function readULEB128(buf, offset) {
  let result = 0;
  let shift = 0;
  let bytesRead = 0;
  let byte;
  do {
    if(bytesRead>=5||offset+bytesRead>=buf.length)throw Error("Invalid LEB128"); byte = buf[offset + bytesRead++];
    result |= (byte & 0x7f) << shift;
    shift += 7;
  } while (byte & 0x80);
  return { value: result >>> 0, bytesRead };
}

/**
 * Decode a signed LEB128 value from a buffer at the given offset.
 * Returns { value, bytesRead }.
 */
function readSLEB128(buf, offset) {
  let result = 0;
  let shift = 0;
  let bytesRead = 0;
  let byte;
  do {
    if(bytesRead>=5||offset+bytesRead>=buf.length)throw Error("Invalid LEB128"); byte = buf[offset + bytesRead++];
    result |= (byte & 0x7f) << shift;
    shift += 7;
  } while (byte & 0x80);
  if (shift < 32 && (byte & 0x40)) {
    result |= -(1 << shift);
  }
  return { value: result | 0, bytesRead };
}

/**
 * Convert a Dalvik type descriptor to a Java-style type name.
 * e.g. "Ljava/lang/String;" -> "java.lang.String"
 *      "[I" -> "int[]"
 */
function descriptorToJava(descriptor) {
  if (!descriptor) return 'void';
  switch (descriptor[0]) {
    case 'V': return 'void';
    case 'Z': return 'boolean';
    case 'B': return 'byte';
    case 'S': return 'short';
    case 'I': return 'int';
    case 'J': return 'long';
    case 'F': return 'float';
    case 'D': return 'double';
    case 'C': return 'char';
    case 'L': return descriptor.slice(1, -1).replace(/\//g, '.');
    case '[': return descriptorToJava(descriptor.slice(1)) + '[]';
    default:  return descriptor;
  }
}

/** Convert a class descriptor to a short class name, e.g. "Ljava/lang/String;" -> "String" */
function descriptorToShortName(descriptor) {
  const full = descriptorToJava(descriptor);
  const dot = full.lastIndexOf('.');
  return dot >= 0 ? full.slice(dot + 1) : full;
}

/** Decode DEX access flags to a string of modifiers */
function accessFlagsToString(flags) {
  const map = [
    [0x0001, 'public'],
    [0x0002, 'private'],
    [0x0004, 'protected'],
    [0x0008, 'static'],
    [0x0010, 'final'],
    [0x0020, 'synchronized'],
    [0x0040, 'bridge'],        // or volatile for fields
    [0x0080, 'varargs'],       // or transient for fields
    [0x0100, 'native'],
    [0x0200, 'interface'],
    [0x0400, 'abstract'],
    [0x0800, 'strictfp'],
    [0x1000, 'synthetic'],
    [0x2000, 'annotation'],
    [0x4000, 'enum'],
    [0x10000, 'constructor'],
    [0x20000, 'declared_synchronized'],
  ];
  return map.filter(([bit]) => flags & bit).map(([, name]) => name).join(' ');
}

/** Read a little-endian 32-bit signed integer safely */
function readInt32LE(buf, offset) {
  return buf.readInt32LE(offset);
}

/** Read a little-endian 32-bit unsigned integer safely */
function readUInt32LE(buf, offset) {
  return buf.readUInt32LE(offset);
}

module.exports = {
  readULEB128,
  readSLEB128,
  descriptorToJava,
  descriptorToShortName,
  accessFlagsToString,
  readInt32LE,
  readUInt32LE,
};
