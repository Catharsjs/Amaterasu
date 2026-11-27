import { rm, lstat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL("../", import.meta.url)));
// Only disposable build artifacts. Source, design drafts and local data stay intact.
for (const name of [".next", "out", "coverage", "tsconfig.tsbuildinfo"]) {
  const target = path.resolve(root, name);
  if (path.dirname(target) !== root) throw new Error("Cleanup path escapes the project.");
  try {
    const entry = await lstat(target);
    if (entry.isSymbolicLink()) throw new Error(`Refusing to follow cleanup link: ${name}`);
    await rm(target, { recursive: true, force: true });
    console.info(`Removed ${name}`);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
