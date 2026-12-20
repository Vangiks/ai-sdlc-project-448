import type { Config, Permission } from "./model";

export type AccessQuery = {
  userId: string;
  serviceId: string;
  /** Момент расчёта. Модуль не читает часы, время приходит от вызывающего. */
  at: Date;
};

export type AccessSource =
  | { kind: "direct"; permissionId: string }
  | { kind: "group"; permissionId: string; groupId: string };

export type PermissionStatus = "active" | "pending" | "expired" | "revoked";

type AccessExplanationItem = { source: AccessSource; status: PermissionStatus };

export type AccessResult = {
  granted: boolean;
  sources: AccessSource[];
  explanation: AccessExplanationItem[];
};

const permissionStatus = (
  { startsAt, expiresAt, revokedAt }: Permission,
  at: number,
): PermissionStatus => {
  if (startsAt === undefined && expiresAt === undefined) {
    return "active";
  }
  const start = Date.parse(startsAt ?? "");
  const end = Date.parse(expiresAt ?? "");
  // Некорректные даты также не дают доступ при прямом вызове расчёта.
  if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(at) || end <= at) {
    return "expired";
  }
  if (revokedAt !== undefined && !(at < Date.parse(revokedAt))) {
    return "revoked";
  }
  return at < start ? "pending" : "active";
};

export const calculateAccess = (config: Config, query: AccessQuery): AccessResult => {
  const user = config.users.find((candidate) => candidate.id === query.userId);
  const groupIds = user?.groupIds ?? [];
  const at = query.at.getTime();
  const forService = config.permissions.filter(
    (permission) => permission.serviceId === query.serviceId,
  );
  const direct: AccessExplanationItem[] = forService
    .filter(({ subject }) => subject.type === "user" && subject.id === query.userId)
    .map((permission) => ({
      source: { kind: "direct", permissionId: permission.id },
      status: permissionStatus(permission, at),
    }));
  const viaGroups: AccessExplanationItem[] = forService
    .filter(({ subject }) => subject.type === "group" && groupIds.includes(subject.id))
    .map((permission) => ({
      source: { kind: "group", permissionId: permission.id, groupId: permission.subject.id },
      status: permissionStatus(permission, at),
    }));
  const explanation = [...direct, ...viaGroups];
  const sources = explanation
    .filter(({ status }) => status === "active")
    .map(({ source }) => source);

  return { granted: sources.length > 0, sources, explanation };
};
