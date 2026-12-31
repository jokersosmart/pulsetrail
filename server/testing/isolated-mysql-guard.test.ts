import { describe, expect, it } from "vitest";
import { assertIsolatedMySqlIdentity } from "./isolated-mysql-guard";
const expected = { uuid: "synthetic-uuid", datadir: "/tmp/pulse-qb-test/data", socket: "/tmp/pulse-qb-test/mysql.sock" };
const actual = { ...expected, datadir: expected.datadir + "/", skipNetworking: 1 };
describe("isolated MySQL test server identity", () => {
  it("allows the exact local server only", () => expect(() => assertIsolatedMySqlIdentity(expected, actual)).not.toThrow());
  it.each([
    { uuid: "other" }, { datadir: "/var/lib/mysql" }, { socket: "/tmp/other.sock" }, { skipNetworking: 0 },
  ])("rejects mismatched metadata before any mutation: %j", change => {
    expect(() => assertIsolatedMySqlIdentity(expected, { ...actual, ...change })).toThrow();
  });
});
