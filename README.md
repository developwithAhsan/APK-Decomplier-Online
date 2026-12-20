# APK Decompiler Online

Static Astro directory and browser-only analysis tools by Ahsan. Node 22.16 or later. Run `npm ci`, then `npm run dev`. Run `npm run build` for Cloudflare Pages (output `dist`). The prebuild bundles the UI and module worker with esbuild, copies the Vineflower JavaScript runtime and emits third-party notices. No server API or secrets required.

## Architecture

- src/catalog.ts defines format-specific scope. Astro emits individual routes, articles and sitemap. Three unsupported build tools have no inputs and are excluded from search indexing.
- The UI uses paged directory rendering and file handles. One disposable worker owns an archive and lazy entry readers. zip.js allows two simultaneous stream operations for ZIP-to-ZIP backpressure. File handles keep disk output outside the JS heap. Only the current selection is exported. No OPFS or IndexedDB cache.
- Extraction handles standard stored and deflated APK, AAB, JAR, AAR, APKS, XAPK and APKM variants. Raw DEX yields indexed tables. Extensions disambiguate containers without metadata. Recognition is structural, not Android install validation.
- DEX 035 and 037–040 listings and pseudo-Java are approximate. Nested paths preserve separate packages. JVM recovery uses Vineflower JS because its WebAssembly loader needs dynamic code generation blocked by CSP. hash-wasm supplies streaming hashes. Dense ARSC and binary XML support is partial. Protobuf remains raw.
- APK v2 signing and integrity checks cover a single RSA PKCS#1 SHA-256 profile. No installation, trust, alignment, rotation or platform policy validation. Use disposable test keys and confirm with Android apksigner. Compiler, rebuilder and split merger have no backend.
- Limits include 1 GiB input, 30,000 ZIP entries, 2 GiB expanded, 16 MiB central directory, 250x expansion above 1 MiB, three nested levels and a 32 or 128 MiB memory budget for generated data, nested archives and buffered exports. Individual parser inputs max 32 MiB. Large or malformed files can still exhaust browser resources.

## Test

Install Python Playwright and Chromium. Run `python tests/serve.py`, then set BASE to http://127.0.0.1:8171 and CHROME to your Chromium executable. Run `npm test` and optionally `python tests/large.py` for sparse boundary tests. Verify the generated temporary APK with `apksigner verify --verbose --min-sdk-version 24 /tmp/test.apk`. Do not install test fixtures.

Fixture bytecode comes from a self-authored Sum class returning 42 compiled with ECJ and D8. The resource fixture uses AAPT2, a sample manifest, single pixel and a string. Split, bundle and ELF fixtures exercise directory semantics only. No redistributed commercial apps. Physical-device tests, full bundle parsing and Android installation remain outside these checks.
