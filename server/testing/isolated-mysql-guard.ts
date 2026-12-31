import fs from "node:fs/promises";
import path from "node:path";

export type IsolatedMySqlIdentity = { uuid: string; datadir: string; socket: string };
export type MySqlServerMetadata = { uuid: unknown; datadir: unknown; socket: unknown; skipNetworking: unknown };

/** Only a fresh, owner-private test run directory containing its own socket and datadir is eligible. */
export async function readExpectedIsolatedMySqlIdentity(socket: string): Promise<IsolatedMySqlIdentity> {
  const realSocket = await fs.realpath(socket);
  const runDir = path.dirname(realSocket);
  if (socket !== realSocket || !runDir.startsWith("/tmp/pulse-qb-") ||
      path.dirname(runDir) !== "/tmp" || !(await fs.stat(realSocket)).isSocket()) {
    throw new Error("Not an isolated PulseTrail test socket");
  }
  if ((await fs.stat(runDir)).mode & 0o077) throw new Error("Test run directory must be private");
  const expectedDatadir = path.join(runDir, "data");
  const datadir = await fs.realpath(expectedDatadir);
  if (datadir !== expectedDatadir || ((await fs.stat(datadir)).mode & 0o077)) {
    throw new Error("Test datadir must be private and contained in run directory");
  }
  const uuidFile = path.join(datadir, "auto.cnf");
  if (!(await fs.lstat(uuidFile)).isFile() || (await fs.realpath(uuidFile)) !== uuidFile) {
    throw new Error("Test server UUID file must be an ordinary local file");
  }
  const uuid = (await fs.readFile(uuidFile, "utf8")).match(/^server-uuid=([0-9a-f-]{36})$/im)?.[1];
  if (!uuid) throw new Error("Missing local MySQL server UUID");
  return { uuid, datadir, socket: realSocket };
}

/** Read-only server-identity proof must succeed before CREATE/DROP or any test data writes. */
export function assertIsolatedMySqlIdentity(expected: IsolatedMySqlIdentity, actual: MySqlServerMetadata): void {
  if (actual.uuid !== expected.uuid || typeof actual.datadir !== "string" ||
      path.resolve(actual.datadir) !== expected.datadir || actual.socket !== expected.socket ||
      (actual.skipNetworking !== 1 && actual.skipNetworking !== "1")) {
    throw new Error("MySQL server is not the expected isolated test instance");
  }
}
