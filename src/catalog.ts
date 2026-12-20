export const groups = ["Decompilers", "Extractors", "APK Utilities"];
const catalog = [
  [
    "All-in-One",
    "Find code, resources and original files across eight formats.",
    "Inspect a package and save its original entries or DEX tables.",
    "Which input should I choose?",
    "Start with the outermost package. Check the extension against the directory report before opening nested copies.",
    "A ZIP signature alone cannot identify the package. Split containers without distinguishing metadata use the supplied extension after checking for APK entries.",
  ],
  [
    "APK",
    "Read compiled XML, DEX pseudocode and Dalvik instructions.",
    "Browse the original manifest, assets, libraries and bytecode.",
    "What is inside an APK?",
    "An APK is the installable Android archive. Look for classes.dex and its numbered siblings, compiled AndroidManifest.xml, resources.arsc, assets and lib folders.",
    "Installation signatures sit partly outside the ZIP entries. Keep the original APK if you need to preserve them.",
  ],
  [
    "AAB",
    "Inspect code and assets by bundle module.",
    "Save base, feature modules and bundle metadata intact.",
    "Why are there several manifests?",
    "An Android App Bundle can describe several delivery modules. Compare base/manifest with each feature directory and keep their resource paths separate.",
    "Protocol buffer manifests and resources.pb remain binary. No device APK is generated.",
  ],
  [
    "XAPK",
    "Inspect embedded APK code alongside expansion data.",
    "Recover APKs, metadata and OBB files from a container.",
    "Where is the game data?",
    "Check the outer archive for Android/obb or standalone expansion files. Compare the package directory with the installer metadata before choosing a folder.",
    "OBB data stays opaque. A proprietary engine may require its own reader.",
  ],
  [
    "APKS",
    "Read separate APK variants without mixing their code.",
    "Export split APKs, standalone variants and toc.pb.",
    "Which variant belongs to my device?",
    "Names such as base-master and config.arm64 can suggest roles. The bundletool table of contents describes device targeting more precisely.",
    "This explorer preserves toc.pb. It does not use device specifications to select an install set.",
  ],
  [
    "APKM",
    "Explore readable split packages inside APKM archives.",
    "Retrieve accessible APK components and installer metadata.",
    "Why does my APKM fail to open?",
    "Only ZIP-compatible containers with accessible APK entries can be inspected here. Look for info.json and a base package before opening configuration splits.",
    "Protected variants need the original distribution software. No password or protection bypass is provided.",
  ],
  [
    "DEX",
    "Read class pseudocode and annotated Smali listings.",
    "Export strings, types, fields, methods and class names.",
    "Is a DEX file a ZIP?",
    "Dalvik executable files store indexed tables. Match a method’s declaring class with its prototype and parameter types to distinguish overloaded methods.",
    "Standard DEX versions 035 and 037–040 up to 32 MiB are recognized. Compact DEX, ODEX and version 041 containers are unsupported.",
  ],
  [
    "JAR",
    "Reconstruct Java from JVM classes with Vineflower.",
    "Keep JVM classes, package paths and META-INF files.",
    "Why are inner classes missing from the source list?",
    "Java compilers can emit several class files per source file. A decompiler may reunite inner classes with their parent. Compare the original dollar-sign names.",
    "Class analysis accepts up to 1,000 classes and 16 MiB per archive through Java 25. Multi-release variants can require separate inspection.",
  ],
  [
    "AAR",
    "Open classes.jar and nested Android library dependencies.",
    "Save library resources, JNI binaries and consumer rules.",
    "Where is the library implementation?",
    "Look in classes.jar for the library and libs for bundled dependencies. R.txt describes resource symbols. Keep those alongside res when reviewing references.",
    "A manifest plus classes.jar, R.txt, public.txt or JNI paths is required. External Maven dependencies are outside the archive.",
  ],
];
export const tools = [0, 1].flatMap((group) =>
  catalog.map(([format, a, b, q, answer, limit], i) => {
    let name = group ? "Extractor" : "Decompiler";
    return {
      id: (i ? format.toLowerCase() + "-" : "") + name.toLowerCase(),
      title: format + " " + name,
      format: i ? format : "8 formats",
      desc: group ? b : a,
      q,
      answer,
      limit:
        group && format === "JAR"
          ? "Standard Java archives require a class file or META-INF/MANIFEST.MF. Signed entries should be verified against the original archive."
          : limit,
      group,
      offline: false,
    };
  }),
);
for (const [title, desc, q, answer, limit] of [
  [
    "Compiler",
    "Android project builds require an external toolchain.",
    "What is missing?",
    "Gradle resolves dependencies, AAPT2 compiles resources and D8 converts class files into DEX.",
    "No integrated Android SDK, dependency resolver or browser build environment. Build locally with Android Studio.",
  ],
  [
    "Rebuilder",
    "Resource-aware APK rebuilding is unavailable.",
    "Can I edit a downloaded ZIP?",
    "Any edit invalidates the signature. Rebuilding also needs correct resource IDs, alignment and bytecode assembly.",
    "Use project sources or Apktool with Android build tools and verify the resulting package separately.",
  ],
  [
    "Signer",
    "Apply a single v2 RSA signature to an unsigned APK.",
    "Can I update an existing installation?",
    "Android checks signing identity. A fresh local key normally prevents updates to an app signed with another key. Test keys disappear after use.",
    "Use an aligned unsigned APK and Android 7+ for v2. No alignment, v1, v3, key rotation, keystores or install check. Keep production keys offline.",
  ],
  [
    "Signature Verifier",
    "Check v2 RSA signatures against APK content digests.",
    "What does a match prove?",
    "The signed digest and the recomputed section digests agree under the embedded public key. Independently compare the certificate fingerprint with a trusted release.",
    "Limited to one v2 signer with RSA PKCS#1 SHA-256, one algorithm and no extra signed attributes. No platform policy or trust verdict.",
  ],
  [
    "Manifest Viewer",
    "Decode binary XML and inspect Android components.",
    "Where is the entry activity?",
    "Search the XML preview for android.intent.action.MAIN and the LAUNCHER category in the same intent filter. Check activity aliases as well.",
    "Compiled values may remain numeric. An omitted exported attribute is different from an explicit false.",
  ],
  [
    "Permission Analyzer",
    "Review requests and common sensitive permission groups.",
    "Does a request mean access was granted?",
    "The manifest records requests. Runtime grants depend on Android version, user settings and target SDK. Review sensitive permissions against expected features.",
    "Only selected Android permissions have built-in descriptions. Custom and unlisted permissions require separate review. This is not a malware verdict.",
  ],
  [
    "Information Viewer",
    "Read versions, SDKs, ABIs, components and signer metadata.",
    "Why is the application label a number?",
    "Compiled manifests often store a reference to a localized label. Check labels in the report to see available string values.",
    "Available versions and SDKs come from declared attributes. Defaults, dynamic delivery and runtime values are not inferred.",
  ],
  [
    "Certificate Viewer",
    "Inspect the first available v2 or v3 signing certificate.",
    "Which fingerprint should I compare?",
    "Use SHA-256 from a known release. Serial numbers identify a certificate within an issuer and are insufficient alone. Download DER for independent inspection.",
    "The first supported certificate is displayed without verifying APK integrity. JAR-only signing and full rotation history are unsupported.",
  ],
  [
    "Icon Extractor",
    "Resolve launcher icons and direct adaptive layers.",
    "Which icon should I download?",
    "Compare density folders for the intended screen. Adaptive XML can reference foreground and background layers that a launcher masks at runtime.",
    "Only direct file references in supported resource tables are resolved. XML is provided for inspection without rendering vector layers.",
  ],
  [
    "Assets Extractor",
    "Save packaged game data, fonts, media and web assets.",
    "Why is a packaged image missing?",
    "The assets directory holds arbitrary paths read through AssetManager. Android drawables usually live in res instead. Inspect both when auditing media.",
    "Only assets/ is selected. Engine bundles, databases and encrypted payloads stay in their packaged form.",
  ],
  [
    "Resources Extractor",
    "Browse res, decoded layouts and resource table entries.",
    "How can I identify a resource ID?",
    "Search resources.json for a hexadecimal ID. Read the key and compare the available configuration entries against paths such as drawable-hdpi.",
    "Standard dense tables are supported. Compact entries, sparse offsets, aliases and some qualifiers may be absent or unsupported.",
  ],
  [
    "Split Merger",
    "Universal APK merging is unavailable.",
    "Can I combine the ZIP entries?",
    "Splits can target incompatible devices and share resource identifiers. A valid merge requires coordinated manifests, resources, native libraries and signatures.",
    "No resource relinker or install validator is available. Use bundletool with the original AAB for supported universal builds.",
  ],
  [
    "Hash Generator",
    "Calculate five streaming digests and compare a checksum.",
    "Which hash should I use?",
    "Compare a SHA-256, SHA-384 or SHA-512 digest from a trusted distribution channel. A one-byte difference changes the expected digest.",
    "SHA-1 and MD5 are legacy comparisons. Matching a digest alone does not identify the publisher.",
  ],
  [
    "Size Analyzer",
    "Rank compressed files and compare folder totals.",
    "Why do the percentages differ from APK size?",
    "Percentages use compressed payload bytes. ZIP headers, alignment padding and signing data add overhead. Folder totals use direct children only.",
    "Expanded entry sizes come from the directory. Installed size varies with the device and runtime compilation.",
  ],
  [
    "Native Library Extractor",
    "Group shared objects by ABI and read ELF headers.",
    "What is an ABI?",
    "An application binary interface defines how compiled libraries interact with a platform. Compare arm64-v8a and armeabi-v7a paths with the ELF class.",
    "Only lib/ABI/*.so entries are selected. An ELF header identifies machine and bitness, without recovering C or C++ sources.",
  ],
]) {
  const id = "apk-" + title.toLowerCase().replaceAll(" ", "-");
  tools.push({
    id,
    title: "APK " + title,
    format: "APK",
    desc,
    q,
    answer,
    limit,
    group: 2,
    offline: ["Compiler", "Rebuilder", "Split Merger"].includes(title),
  });
}
export const site = "https://apk-decomplier-online.pages.dev";
export const email = "ahsan.ahsan.2977@gmail.com";
