// The maintenance worker uses the app's exact scheduling policy without importing Next/React.
import fs from "node:fs";
import ts from "typescript";
const selected = new Set([
  "eventStartTime",
  "eventRegistrationDeadline",
  "registrationOpen",
  "replacementOpen",
  "isTournament",
]);
const stages = fs.readFileSync("app/lib/events/event-stages.ts", "utf8");
const functions = [
  "app/lib/events/registration-model.ts",
  "app/events/event-detail-model.ts",
].flatMap((file) => {
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  return source.statements
    .filter((node) => ts.isFunctionDeclaration(node) && selected.has(node.name?.text))
    .map((node) => node.getText(source));
});
if (functions.length !== selected.size)
  throw new Error("Registration policy functions changed; update the maintenance bundle.");
const result = ts.transpileModule(stages + "\n" + functions.join("\n"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
fs.writeFileSync("scripts/registration-window.generated.mjs", result.outputText);
