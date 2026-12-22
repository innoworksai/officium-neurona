import { describe, expect, it } from "vitest";
import {
  authorize,
  buildAclIndex,
  readableScope,
  type Principal,
} from "./authorize";

const ALICE = "11111111-1111-1111-1111-111111111111";
const BOB = "22222222-2222-2222-2222-222222222222";
const TENANT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const G_FINANCE = "ffffffff-ffff-ffff-ffff-ffffffffffff";
const G_HR = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";

const principal = (over: Partial<Principal> = {}): Principal => ({
  userId: ALICE,
  tenantId: TENANT,
  role: "member",
  groups: [],
  ...over,
});

describe("authorize — personal space (hard scope, before ACLs)", () => {
  const acls = buildAclIndex([]);
  it("owner can write their own personal space", () => {
    expect(authorize(principal(), `persoon/${ALICE}/notes.md`, acls)).toBe("write");
  });
  it("another user's personal space is invisible", () => {
    expect(authorize(principal(), `persoon/${BOB}/notes.md`, acls)).toBe("none");
  });
  it("personal space wins even for an admin", () => {
    expect(
      authorize(principal({ role: "admin" }), `persoon/${BOB}/notes.md`, acls),
    ).toBe("none");
  });
});

describe("authorize — system files", () => {
  const acls = buildAclIndex([]);
  it("app/** is read-only for members", () => {
    expect(authorize(principal(), "app/welcome.md", acls)).toBe("read");
  });
  it("app/** is read-only even for admins", () => {
    expect(authorize(principal({ role: "admin" }), "app/welcome.md", acls)).toBe("read");
  });
});

describe("authorize — root index", () => {
  const acls = buildAclIndex([]);
  it("admin writes the root index", () => {
    expect(authorize(principal({ role: "admin" }), "tenant/index.md", acls)).toBe("write");
  });
  it("members read the root index", () => {
    expect(authorize(principal(), "tenant/index.md", acls)).toBe("read");
  });
});

describe("authorize — open tree (no ACL)", () => {
  const acls = buildAclIndex([]);
  it("member writes anywhere unguarded", () => {
    expect(authorize(principal(), "bedrijf/algemeen/note.md", acls)).toBe("write");
  });
  it("readonly only reads", () => {
    expect(authorize(principal({ role: "readonly" }), "bedrijf/algemeen/note.md", acls)).toBe(
      "read",
    );
  });
});

describe("authorize — guarded folders", () => {
  const acls = buildAclIndex([
    { folderPath: "bedrijf/hr", allowedRoles: [], allowedGroups: [G_HR] },
    { folderPath: "bedrijf/financieel", allowedRoles: ["admin"], allowedGroups: [G_FINANCE] },
  ]);

  it("out-of-scope folder is invisible", () => {
    expect(authorize(principal(), "bedrijf/hr/salarissen.md", acls)).toBe("none");
  });
  it("group member writes the guarded folder", () => {
    expect(authorize(principal({ groups: [G_HR] }), "bedrijf/hr/salarissen.md", acls)).toBe(
      "write",
    );
  });
  it("role-allowed admin writes finance", () => {
    expect(authorize(principal({ role: "admin" }), "bedrijf/financieel/q2.md", acls)).toBe(
      "write",
    );
  });
  it("finance group member writes finance", () => {
    expect(
      authorize(principal({ groups: [G_FINANCE] }), "bedrijf/financieel/q2.md", acls),
    ).toBe("write");
  });
  it("in-scope readonly user only reads", () => {
    expect(
      authorize(principal({ role: "readonly", groups: [G_HR] }), "bedrijf/hr/x.md", acls),
    ).toBe("read");
  });
  it("nested note inherits the parent ACL", () => {
    expect(authorize(principal(), "bedrijf/hr/sub/diep.md", acls)).toBe("none");
    expect(
      authorize(principal({ groups: [G_HR] }), "bedrijf/hr/sub/diep.md", acls),
    ).toBe("write");
  });
});

describe("authorize — deepest ACL wins", () => {
  const acls = buildAclIndex([
    { folderPath: "bedrijf", allowedRoles: ["admin", "member"], allowedGroups: [] },
    { folderPath: "bedrijf/geheim", allowedRoles: [], allowedGroups: [G_FINANCE] },
  ]);
  it("shallow ACL lets a member into bedrijf/*", () => {
    expect(authorize(principal(), "bedrijf/algemeen.md", acls)).toBe("write");
  });
  it("deeper ACL overrides and hides bedrijf/geheim from that member", () => {
    expect(authorize(principal(), "bedrijf/geheim/deal.md", acls)).toBe("none");
  });
  it("the finance group still gets into bedrijf/geheim", () => {
    expect(authorize(principal({ groups: [G_FINANCE] }), "bedrijf/geheim/deal.md", acls)).toBe(
      "write",
    );
  });
});

describe("readableScope — SQL prefix lists", () => {
  const acls = buildAclIndex([
    { folderPath: "bedrijf/hr", allowedRoles: [], allowedGroups: [G_HR] },
  ]);
  it("always allows own personal space, denies the general persoon prefix", () => {
    const s = readableScope(principal(), acls);
    expect(s.allowPrefixes).toContain(`persoon/${ALICE}/`);
    expect(s.denyPrefixes).toContain("persoon/");
  });
  it("denies out-of-scope folders, allows in-scope ones", () => {
    const out = readableScope(principal(), acls);
    expect(out.denyPrefixes).toContain("bedrijf/hr/");
    const inn = readableScope(principal({ groups: [G_HR] }), acls);
    expect(inn.allowPrefixes).toContain("bedrijf/hr/");
  });
});
