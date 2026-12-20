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

export type AccessResult = { granted: boolean; sources: AccessSource[] };

const isActive = ({ startsAt, expiresAt, revokedAt }: Permission, at: number): boolean => {
  if (startsAt === undefined && expiresAt === undefined) {
    return true;
  }
  return (
    startsAt !== undefined &&
    expiresAt !== undefined &&
    Date.parse(startsAt) <= at &&
    at < Date.parse(expiresAt) &&
    (revokedAt === undefined || at < Date.parse(revokedAt))
  );
};

export const calculateAccess = (config: Config, query: AccessQuery): AccessResult => {
  const user = config.users.find((candidate) => candidate.id === query.userId);
  const groupIds = user?.groupIds ?? [];
  const at = query.at.getTime();
  const forService = config.permissions.filter(
    (permission) => permission.serviceId === query.serviceId && isActive(permission, at),
  );

  const direct: AccessSource[] = forService
    .filter(({ subject }) => subject.type === "user" && subject.id === query.userId)
    .map(({ id }) => ({ kind: "direct", permissionId: id }));
  const viaGroups: AccessSource[] = forService
    .filter(({ subject }) => subject.type === "group" && groupIds.includes(subject.id))
    .map(({ id, subject }) => ({ kind: "group", permissionId: id, groupId: subject.id }));

  // Прямые источники идут первыми, групповые следуют в порядке разрешений.
  const sources = [...direct, ...viaGroups];

  return { granted: sources.length > 0, sources };
};
