import fs from "node:fs";
import path from "node:path";

/**
 * PGlite is one process's database: two writers on the same folder corrupt it. Holds
 * `<dir>/lock` (the owner's pid) until released, and takes over from an owner that has died.
 */
export function lock(dir: string): () => void {
  const file = path.join(dir, "lock");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(file, String(process.pid), { flag: "wx" });
      return () => fs.rmSync(file, { force: true });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      const owner = Number(fs.readFileSync(file, "utf8"));
      if (alive(owner)) break;
      fs.rmSync(file, { force: true });
    }
  }
  throw new Error(`The database in ${dir} is in use by another driftwatch process; try again when it finishes.`);
}

function alive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}
