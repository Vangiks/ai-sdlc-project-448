import { describe, expect, it } from "vitest";
import { calculateAccess } from "./access";
import type { Config } from "./model";

const config: Config = {
  users: [
    { id: "anna", name: "Анна Белова", groupIds: ["accounting", "support"] },
    { id: "boris", name: "Борис Каримов", groupIds: ["support"] },
    { id: "vera", name: "Вера Лисицына", groupIds: [] },
  ],
  groups: [
    { id: "accounting", name: "Бухгалтерия" },
    { id: "support", name: "Поддержка" },
  ],
  services: [
    { id: "ledger", name: "Учёт" },
    { id: "mail", name: "Почта" },
  ],
  permissions: [
    { id: "p1", subject: { type: "user", id: "boris" }, serviceId: "ledger" },
    { id: "p2", subject: { type: "group", id: "accounting" }, serviceId: "ledger" },
    { id: "p3", subject: { type: "group", id: "support" }, serviceId: "mail" },
    { id: "p4", subject: { type: "user", id: "anna" }, serviceId: "mail" },
  ],
};

const at = new Date("2026-10-06T12:00:00Z");

describe("calculateAccess", () => {
  it("даёт доступ по прямому разрешению", () => {
    const result = calculateAccess(config, { userId: "boris", serviceId: "ledger", at });

    expect(result.granted).toBe(true);
    expect(result.sources).toEqual([{ kind: "direct", permissionId: "p1" }]);
  });

  it("даёт доступ по разрешению группы", () => {
    const result = calculateAccess(config, { userId: "boris", serviceId: "mail", at });

    expect(result.granted).toBe(true);
    expect(result.sources).toEqual([{ kind: "group", permissionId: "p3", groupId: "support" }]);
  });

  it("называет прямой и групповой источники вместе", () => {
    const result = calculateAccess(config, { userId: "anna", serviceId: "mail", at });

    expect(result.granted).toBe(true);
    expect(result.sources).toEqual([
      { kind: "direct", permissionId: "p4" },
      { kind: "group", permissionId: "p3", groupId: "support" },
    ]);
  });

  it("называет источники нескольких групп", () => {
    const result = calculateAccess(config, { userId: "anna", serviceId: "ledger", at });

    expect(result.sources).toEqual([{ kind: "group", permissionId: "p2", groupId: "accounting" }]);
  });

  it("не даёт доступ без разрешений", () => {
    const result = calculateAccess(config, { userId: "vera", serviceId: "ledger", at });

    expect(result).toEqual({ granted: false, sources: [], explanation: [] });
  });

  it("не берёт разрешения чужих групп и других сервисов", () => {
    const result = calculateAccess(config, { userId: "boris", serviceId: "unknown", at });

    expect(result.granted).toBe(false);
  });

  it("принимает момент расчёта параметром и даёт тот же ответ в любое время", () => {
    const early = calculateAccess(config, {
      userId: "boris",
      serviceId: "ledger",
      at: new Date("2020-01-01T00:00:00Z"),
    });
    const late = calculateAccess(config, {
      userId: "boris",
      serviceId: "ledger",
      at: new Date("2040-01-01T00:00:00Z"),
    });

    expect(early).toEqual(late);
  });

  it.each([
    ["2026-03-01T08:59:00Z", false],
    ["2026-03-01T09:00:00Z", true],
    ["2026-03-01T17:59:00Z", true],
    ["2026-03-01T18:00:00Z", false],
    ["2026-03-01T18:01:00Z", false],
  ])("учитывает прямое разрешение в момент %s", (time, granted) => {
    const temporary = {
      ...config.permissions[0],
      startsAt: "2026-03-01T09:00:00.000Z",
      expiresAt: "2026-03-01T18:00:00.000Z",
    };

    expect(
      calculateAccess(
        { ...config, permissions: [temporary] },
        {
          userId: "boris",
          serviceId: "ledger",
          at: new Date(time),
        },
      ),
    ).toMatchObject({ granted, sources: granted ? [{ kind: "direct", permissionId: "p1" }] : [] });
  });

  it("закрывает доступ с самой минуты досрочного отзыва", () => {
    const revoked = {
      ...config.permissions[0],
      startsAt: "2026-03-02T09:00:00.000Z",
      expiresAt: "2026-03-16T00:00:00.000Z",
      revokedAt: "2026-03-06T09:00:00.000Z",
    };
    const onlyRevoked = { ...config, permissions: [revoked] };
    const query = { userId: "boris", serviceId: "ledger" };

    expect(
      calculateAccess(onlyRevoked, { ...query, at: new Date("2026-03-06T08:59:00Z") }),
    ).toMatchObject({ granted: true, sources: [{ kind: "direct", permissionId: "p1" }] });
    for (const time of ["2026-03-06T09:00:00Z", "2026-03-06T09:01:00Z"]) {
      expect(calculateAccess(onlyRevoked, { ...query, at: new Date(time) })).toMatchObject({
        granted: false,
        sources: [],
      });
    }
  });

  it.each([
    ["2026-03-02T08:59:00.000Z", false],
    ["2026-03-02T09:00:00.000Z", false],
    ["2026-03-16T00:00:00.000Z", true],
    ["2026-03-16T00:01:00.000Z", true],
  ])("сохраняет границы исходного срока при отзыве %s", (revokedAt, inside) => {
    const revoked = {
      ...config.permissions[0],
      startsAt: "2026-03-02T09:00:00.000Z",
      expiresAt: "2026-03-16T00:00:00.000Z",
      revokedAt,
    };
    const scope = { ...config, permissions: [revoked] };
    const query = { userId: "boris", serviceId: "ledger" };

    expect(calculateAccess(scope, { ...query, at: new Date("2026-03-02T09:00:00Z") }).granted).toBe(
      inside,
    );
    expect(calculateAccess(scope, { ...query, at: new Date("2026-03-15T23:59:00Z") }).granted).toBe(
      inside,
    );
    expect(
      calculateAccess(scope, { ...query, at: new Date("2026-03-16T00:00:00Z") }),
    ).toMatchObject({
      granted: false,
      sources: [],
    });
  });

  it("убирает каждый отозванный источник отдельно из двух прямых и группового", () => {
    const interval = {
      startsAt: "2026-03-02T09:00:00.000Z",
      expiresAt: "2026-03-16T00:00:00.000Z",
    };
    const scope: Config = {
      ...config,
      permissions: [
        { ...config.permissions[2], ...interval, revokedAt: "2026-03-06T11:00:00.000Z" },
        { ...config.permissions[3], ...interval, revokedAt: "2026-03-06T09:00:00.000Z" },
        { ...config.permissions[3], ...interval, revokedAt: "2026-03-06T10:00:00.000Z", id: "p5" },
      ],
    };
    const query = { userId: "anna", serviceId: "mail" };
    const check = (time: string) => calculateAccess(scope, { ...query, at: new Date(time) });

    expect(check("2026-03-06T09:00:00Z")).toMatchObject({
      granted: true,
      sources: [
        { kind: "direct", permissionId: "p5" },
        { kind: "group", permissionId: "p3", groupId: "support" },
      ],
    });
    expect(check("2026-03-06T10:00:00Z")).toMatchObject({
      granted: true,
      sources: [{ kind: "group", permissionId: "p3", groupId: "support" }],
    });
    expect(check("2026-03-06T11:00:00Z")).toMatchObject({ granted: false, sources: [] });
  });

  it("убирает каждый временный источник отдельно и сохраняет постоянный", () => {
    const interval = {
      startsAt: "2026-03-01T09:00:00.000Z",
      expiresAt: "2026-03-01T18:00:00.000Z",
    };
    const temporaryConfig: Config = {
      ...config,
      permissions: [
        { ...config.permissions[2], ...interval },
        config.permissions[3],
        { ...config.permissions[3], id: "p5", ...interval },
      ],
    };
    const inside = new Date("2026-03-01T17:59:00Z");
    const end = new Date("2026-03-01T18:00:00Z");
    const query = { userId: "anna", serviceId: "mail" };

    expect(calculateAccess(temporaryConfig, { ...query, at: inside }).sources).toEqual([
      { kind: "direct", permissionId: "p4" },
      { kind: "direct", permissionId: "p5" },
      { kind: "group", permissionId: "p3", groupId: "support" },
    ]);
    expect(calculateAccess(temporaryConfig, { ...query, at: end })).toEqual({
      granted: true,
      sources: [{ kind: "direct", permissionId: "p4" }],
      explanation: [
        { source: { kind: "direct", permissionId: "p4" }, status: "active" },
        { source: { kind: "direct", permissionId: "p5" }, status: "expired" },
        { source: { kind: "group", permissionId: "p3", groupId: "support" }, status: "expired" },
      ],
    });
    expect(calculateAccess(temporaryConfig, { ...query, userId: "vera", at: inside })).toEqual({
      granted: false,
      sources: [],
      explanation: [],
    });
  });
});
