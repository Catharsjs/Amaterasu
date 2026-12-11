import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(root, name), "utf8"));
const manifest = readJson("package.json");
const lock = readJson("package-lock.json");
const supplements = readJson("licenses/upstream/index.json");
const relative = (name) => path.relative(root, name).split(path.sep).join("/");
const legalFile = /licen[sc]e|copying|notice|copyright/i;
const counts = {};
const packages = Object.entries(lock.packages)
  .filter(([name]) => name)
  .map(([location, item]) => {
    const directory = path.join(root, location);
    const installed = fs.existsSync(path.join(directory, "package.json"));
    const actual = installed ? readJson(`${location}/package.json`) : null;
    const license = item.license ?? null;
    counts[String(license ?? "UNKNOWN")] = (counts[String(license ?? "UNKNOWN")] ?? 0) + 1;
    return {
      location,
      name: actual?.name ?? location.split("node_modules/").at(-1),
      version: item.version,
      declaredLicense: license,
      installedLicense: actual?.license ?? null,
      direct:
        Object.hasOwn(manifest.dependencies ?? {}, location.replace(/^node_modules\//, "")) ||
        Object.hasOwn(manifest.devDependencies ?? {}, location.replace(/^node_modules\//, "")),
      development: Boolean(item.dev),
      optional: Boolean(item.optional),
      installed,
      rootLegalFiles: installed
        ? fs
            .readdirSync(directory, { withFileTypes: true })
            .filter((entry) => entry.isFile() && legalFile.test(entry.name))
            .map((entry) => `${location}/${entry.name}`)
        : [],
    };
  });

function filesUnder(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(full) : entry.isFile() ? [full] : [];
  });
}

const assets = filesUnder(path.join(root, "public")).map((full) => ({
  path: relative(full),
  sha256: createHash("sha256").update(fs.readFileSync(full)).digest("hex"),
}));
const bundledLegalFiles = filesUnder(path.join(root, "node_modules/next/dist/compiled"))
  .filter((full) => legalFile.test(path.basename(full)))
  .map(relative);
const inventory = {
  schemaVersion: 1,
  lockfileSha256: createHash("sha256")
    .update(fs.readFileSync(path.join(root, "package-lock.json")))
    .digest("hex"),
  scope:
    "Declared npm licenses, local root legal-file locations, Next.js bundled legal-file locations, and public asset hashes. Not proof of permission or a complete distribution notice bundle. Optional packages absent on this platform are not text-verified. Container contents and database uploads are not inventoried.",
  summary: {
    packageEntries: packages.length,
    installedEntries: packages.filter((item) => item.installed).length,
    installedWithoutRootLegalFile: packages.filter(
      (item) => item.installed && !item.rootLegalFiles.length,
    ).length,
    publicFiles: assets.length,
    nextBundledLegalFiles: bundledLegalFiles.length,
    supplementRecords: supplements.records.length,
    unresolvedSupplementReviews: supplements.unresolved.length,
    declaredLicenseCounts: counts,
  },
  packages,
  bundledLegalFiles,
  licenseSupplements: supplements,
  assets,
};
fs.mkdirSync(path.join(root, "docs/licenses"), { recursive: true });
fs.writeFileSync(
  path.join(root, "docs/licenses/inventory.json"),
  JSON.stringify(inventory, null, 2) + "\n",
);
console.log(JSON.stringify(inventory.summary, null, 2));
