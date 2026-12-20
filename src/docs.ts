export const docs = {
  about: [
    "About APK Decompiler Online",
    "Ahsan built this independent platform to help developers, students, researchers and application owners inspect Android packages on their own devices.",
    "Our mission|A student should be able to explore a manifest on a Chromebook. An application owner should be able to check a release without sending it to a file service. The tools pair local inspection with explanations of Android package formats and reduce the need for software installation.",
    "Independence|This website is independent of Google, Android, APKMirror and other application distribution platforms.",
  ],
  contact: [
    "Contact APK Decompiler Online",
    "Email Ahsan for technical support, bug reports, compatibility issues, feature suggestions, business inquiries, privacy concerns or copyright questions.",
    "Reporting a problem|Include your browser and version, operating system, tool name, file format, approximate size and the error shown. Remove sensitive paths from screenshots. Never attach private packages, passwords or signing keys.",
  ],
  "privacy-policy": [
    "Privacy Policy",
    "Effective December 20, 2026. This policy covers the Android analysis website operated by Ahsan and communications with its operator.",
    "Files on your device|The processing code reads selected files in the browser. It has no upload endpoint for application contents, metadata, passwords or keys. The browser requests static code, including modules loaded when a tool is used. Those requests may reveal which tool you opened.",
    "Storage and deletion|Workers, file handles and browser-managed blobs hold temporary results. Clear or close the tab to release the session. Browser memory and disk caches follow browser policies. This release does not use OPFS or IndexedDB. Exported files stay wherever you save them, including partial folder exports after cancellation. Delete them yourself when finished.",
    "Preferences and hosting|Local storage remembers the theme. Clear site data to remove it. No application tracking cookies, analytics or advertising are configured. Cloudflare Pages serves this site and may process IP addresses, request paths, browser headers, timestamps, security cookies and technical logs for delivery and abuse prevention. Its retention and international processing follow its infrastructure policies.",
    "Third parties and email|Processing libraries are served with the site. Following external links or sending email uses other providers, which may process data in other countries. Email includes your address and anything you share. Correspondence is kept as needed for support, legal obligations and dispute resolution.",
    "Your choices|Use a trusted browser and avoid shared devices for confidential material. Software and networks carry risk. Subject to applicable law you can request access, correction, deletion or restriction of personal data held by the operator by email. We may need to verify identity. We cannot retrieve local files.",
    "Children and updates|The service is intended for users able to authorize their use. We do not knowingly solicit personal information from children. Guardians may contact us to request deletion. Changes will be posted here with a revised effective date.",
  ],
  "terms-of-service": [
    "Terms of Service",
    "By using this service you accept these terms. If you disagree, discontinue use.",
    "Authorized use|You may inspect, extract or analyze packages when you own them or have the necessary rights. You are responsible for local laws, licenses and the files you choose. Rights in packages and third-party software remain with their respective owners.",
    "Restrictions|Do not distribute harmful code, steal credentials, violate copyrights, interfere with service availability or bypass protections without authorization.",
    "Availability and warranties|Features, limits and availability may change. Results may be incomplete, and original source recovery is never guaranteed. To the extent permitted by law the service is offered as available without warranties of accuracy, fitness or uninterrupted operation.",
    "Responsibility and disputes|Keep backups and validate results independently. Where lawful, the operator excludes liability for indirect loss and data loss. Mandatory legal rights remain unaffected. Contact Ahsan with questions or disputes and include the relevant tool and date.",
  ],
  disclaimer: [
    "Disclaimer",
    "These utilities support Android development, package extraction, authorized research and education. Verify your rights before inspecting any software.",
    "Limits of results|Obfuscation, encryption, corruption and proprietary formats can prevent analysis. Reconstructed code can contain errors or differ from the original. Even complete compilation and rebuilding tools may produce different packages. Re-signing can invalidate updates or installation. Keep backups and verify outputs independently.",
    "Affiliation|This site is not an official Android or Google product.",
  ],
  dmca: [
    "DMCA and Copyright Policy",
    "The platform supports authorized analysis. It has no public database of user APKs. Report allegedly infringing material hosted on this website to Ahsan by email.",
    "Submitting a notice|Identify the copyright owner and supply contact information, the protected work and the exact location of the disputed material. Include a good-faith statement that the use is unauthorized by the owner, agent or law. State that the information is accurate and, under penalty of perjury, that you are authorized to act for the owner. Include a physical or electronic signature.",
    "Review|The operator will review the location and supporting details, may request clarification, restrict access where appropriate and inform an affected contributor. Local files on your device cannot be removed by the site.",
    "Counter-notices|If material was removed by mistake, identify the material and its previous location. Include a signature, name, address, telephone number and a statement under penalty of perjury that you believe in good faith that removal resulted from mistake or misidentification. Where applicable include consent to the relevant US federal district court jurisdiction and acceptance of service from the complainant or agent. A qualifying notice may be forwarded to the complainant and access may be restored subject to applicable law and any court action.",
  ],
  "responsible-use": [
    "Responsible Use Policy",
    "Use these tools for software development, interoperability, education, debugging and authorized security analysis.",
    "Respect access boundaries|Unauthorized access, credential theft, malicious distribution, copyright infringement and unauthorized circumvention of protections are prohibited. The website reads data without launching uploaded apps, Java classes or scripts. Keep extracted files isolated until independently trusted.",
  ],
  licenses: [
    "Open Source Licenses",
    "Build and runtime notices include project versions, package links, copyright statements and distributed license text.",
    "Processing libraries|The browser uses zip.js, hash-wasm, Prism, Peculiar X.509, Buffer and Vineflower through run-slicer. Astro generates the pages and esbuild bundles workers. The notices include dependencies discovered during the build.",
    "Modified components|Selected MIT-licensed androguard-js 0.1.1 modules have been adapted for browser buffers, parser limits, string lengths and malformed inputs. Only static analysis modules are included.",
  ],
  faq: [
    "Frequently Asked Questions",
    "Practical answers about Android archives, decompilation and local processing.",
    "Which files can I open?|APK, AAB, XAPK, APKM, APKS, DEX, JAR and AAR are recognized by the universal tools. Encrypted containers and unusual variants may fail. Embedded encrypted data is left unchanged.",
    "Can I recover a project?|Extraction returns stored files. Decompilation adds approximate DEX listings or JVM source. Obfuscated names, comments, build scripts and dependencies cannot reliably be reconstructed.",
    "How can I download a folder?|Use ZIP beside a folder or check several files and choose ZIP selected. Download all ZIP includes the complete result tree. In supporting browsers, save directly to disk or choose an empty folder.",
    "Will 1 GiB work on my phone?|1 GiB is an input ceiling. Recent Android browsers and Chromebooks can start with the directory. In-memory exports are capped at 32 or 128 MiB based on reported memory. Preview files up to 16 MiB. Try a desktop with direct disk saving for larger files.",
    "Why did processing stop?|Check the extension and file completeness. ZIP64, multi-volume archives, encrypted entries, more than 30,000 entries, over 2 GiB expanded, extreme compression or excessive nesting may trigger safeguards. Cancel and retry with a smaller authorized file.",
    "Are files uploaded or retained?|The worker processes data locally. Clear the session to release temporary results. Downloads persist and hosting requests are separate. See the privacy policy.",
    "Can I rebuild, merge or sign?|Compilation, rebuilding and split merging are unavailable. The signer supports unsigned packages and single-signer v2 RSA. A different certificate can break updates. Verification is limited to the documented v2 profile.",
  ],
};
export const articles = [
  {
    slug: "compare-apk-builds",
    title: "How to compare two Android builds without installing them",
    desc: "Trace a size increase from the APK directory to a specific resource, library or DEX file.",
    body: [
      "Keep the release variants comparable. An arm64 split from one build and a universal APK from another describe different devices. Record version code, target SDK and architecture list in Information Viewer before measuring anything.",
      "Open each package in Size Analyzer. Save the reports separately. Compare compressed bytes for the same paths first. A folder that grew from 4 to 10 MiB matters more than a tiny JSON file that doubled. Check for a second copy of the same image under assets and res.",
      "If lib grew, compare the architecture lists again. A new x86_64 directory can explain an increase without any change to arm64. If classes2.dex appeared, compare the combined DEX sizes. Moving methods between files can change the file count without adding much code.",
      "Extract the affected folder from each build. Compare the original bytes and confirm your finding against the project sources. A growing archive is a lead for investigation. Measure runtime memory and installed size on the target device.",
    ],
  },
];
