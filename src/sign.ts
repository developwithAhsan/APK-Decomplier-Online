import "reflect-metadata";
import { X509Certificate, X509CertificateGenerator } from "@peculiar/x509";
import { Buffer as B } from "buffer";
const magic = B.from("APK Sig Block 42"),
  algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
function check(v, msg = "Malformed APK signing block") {
  if (!v) throw Error(msg);
}
function word(v, n = 4) {
  let b = B.alloc(n);
  b.writeUInt32LE(v);
  return b;
}
const join = (...a) => B.concat(a),
  lp = (v) => join(word(v.length), v);
function reader(b) {
  let i = 0;
  return () => {
    let n = b.readUInt32LE(i);
    i += 4;
    check(i + n <= b.length);
    return b.subarray(i, (i += n));
  };
}
function single(b) {
  let x = reader(b)();
  check(x.length + 4 === b.length, "Expected one signer and one algorithm");
  return x;
}
async function digest(b, h = "SHA-256") {
  return B.from(await crypto.subtle.digest(h, b));
}
export async function signing(file, eocd, mode, credentials, add, progress) {
  const cd = eocd.readUInt32LE(16),
    end = file.size - eocd.length;
  check(cd + eocd.readUInt32LE(12) === end && cd >= 24);
  let tail = B.from(await file.slice(cd - 24, cd).arrayBuffer()),
    start = cd,
    record,
    other = false,
    v3 = false;
  if (tail.subarray(8).equals(magic)) {
    const n = Number(tail.readBigUInt64LE());
    start = cd - n - 8;
    check(n >= 24 && n < 8388608 && start >= 0);
    let block = B.from(await file.slice(start, cd - 24).arrayBuffer());
    check(Number(block.readBigUInt64LE()) === n);
    for (let i = 8; i < block.length;) {
      let size = Number(block.readBigUInt64LE(i)),
        id = block.readUInt32LE(i + 8);
      check(size >= 4 && i + 8 + size <= block.length);
      if ([0x7109871a, 0xf05368c0, 0x1b93ad61].includes(id)) {
        if (record) other = true;
        if (!record || id === 0x7109871a) {
          record = block.subarray(i + 12, i + 8 + size);
          v3 = id !== 0x7109871a;
        }
      }
      i += 8 + size;
    }
  }
  const ending = B.from(eocd);
  ending.writeUInt32LE(start, 16);
  async function content() {
    let parts = [];
    for (let section of [
      file.slice(0, start),
      file.slice(cd, end),
      new Blob([ending]),
    ]) {
      for (let i = 0; i < section.size; i += 1048576) {
        let part = B.from(await section.slice(i, i + 1048576).arrayBuffer());
        parts.push(await digest(join(B.from([165]), word(part.length), part)));
        progress("Hashing APK section • chunk " + parts.length);
      }
    }
    return digest(join(B.from([90]), word(parts.length), ...parts));
  }
  let cert,
    verification = "Certificate only • integrity unchecked",
    scheme = "v2";
  if (mode === "signer") {
    check(
      start === cd,
      "Only unsigned archives accepted. Existing signing block detected.",
    );
    let keys;
    if (credentials) {
      const key = await crypto.subtle.importKey(
        "pkcs8",
        await credentials[0].arrayBuffer(),
        algorithm,
        false,
        ["sign"],
      );
      cert = new X509Certificate(await credentials[1].arrayBuffer());
      keys = {
        privateKey: key,
        publicKey: await crypto.subtle.importKey(
          "spki",
          cert.publicKey.rawData,
          algorithm,
          true,
          ["verify"],
        ),
      };
    } else {
      keys = await crypto.subtle.generateKey(
        {
          ...algorithm,
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
        },
        false,
        ["sign", "verify"],
      );
      cert = await X509CertificateGenerator.createSelfSigned({
        serialNumber: "01",
        name: "CN=Local APK test",
        notBefore: new Date(Date.now() - 60000),
        notAfter: new Date(Date.now() + 31536000000),
        signingAlgorithm: algorithm,
        keys,
      });
    }
    const alg = word(0x0103);
    const data = join(
      lp(lp(join(alg, lp(await content())))),
      lp(lp(B.from(cert.rawData))),
      word(0),
    );
    const sig = B.from(
      await crypto.subtle.sign(algorithm, keys.privateKey, data),
    );
    check(
      await crypto.subtle.verify(algorithm, keys.publicKey, sig, data),
      "Key does not match certificate",
    );
    const signer = join(
      lp(data),
      lp(lp(join(alg, lp(sig)))),
      lp(B.from(cert.publicKey.rawData)),
    );
    const pair = join(word(0x7109871a), lp(lp(signer))),
      sz = word(pair.length + 32, 8);
    const block = join(sz, word(pair.length, 8), pair, sz, magic);
    ending.writeUInt32LE(cd + block.length, 16);
    add(
      "signed.apk",
      new Blob([file.slice(0, cd), block, file.slice(cd, end), ending]),
    );
    verification = "Signed • check with apksigner before installation";
  } else {
    check(
      record,
      "No supported v2/v3 block. JAR-only signatures are outside this check.",
    );
    const signer = reader(reader(reader(record)())()),
      data = signer(),
      fields = reader(data),
      digests = fields(),
      certs = fields();
    cert = new X509Certificate(Uint8Array.from(reader(certs)()).buffer);
    if (v3) scheme = "v3 family";
    if (mode === "signature-verifier") {
      check(!other && !v3, "Mixed or v3 schemes unsupported for verification");
      single(single(record));
      const sig = single(signer()),
        pub = signer(),
        expected = single(digests);
      check(
        sig.readUInt32LE() === 259 && expected.readUInt32LE() === 259,
        "Only RSA PKCS#1 SHA-256 supported",
      );
      check(fields().length === 0, "Additional signed attributes unsupported");
      const key = await crypto.subtle.importKey(
        "spki",
        cert.publicKey.rawData,
        algorithm,
        false,
        ["verify"],
      );
      verification =
        pub.equals(B.from(cert.publicKey.rawData)) &&
        (await crypto.subtle.verify(
          algorithm,
          key,
          single(sig.subarray(4)),
          data,
        )) &&
        single(expected.subarray(4)).equals(await content())
          ? "v2 signature and content digest match"
          : "FAILED • signature or content mismatch";
    }
  }
  add("certificate.der", new Blob([cert.rawData]));
  return {
    verification,
    scheme,
    subject: cert.subject,
    issuer: cert.issuer,
    serial: cert.serialNumber,
    from: cert.notBefore,
    to: cert.notAfter,
    algorithm: cert.signatureAlgorithm.name,
    sha256: (await digest(cert.rawData)).toString("hex"),
    sha1: (await digest(cert.rawData, "SHA-1")).toString("hex"),
  };
}
