export async function rolePasswordCommand(tx, role, password, exists) {
  // format() uses polymorphic arguments; explicit types are required for bound parameters.
  const [result] =
    await tx`select format(${exists ? "ALTER ROLE %I WITH LOGIN PASSWORD %L" : "CREATE ROLE %I WITH LOGIN PASSWORD %L"}::text, ${role}::text, ${password}::text) as command`;
  return result.command;
}
