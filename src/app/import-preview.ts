import type { Config, Permission } from "../domain/model";
import type { ImportPreviewRow, ImportReferenceChanges } from "./index";
import { sameGrant } from "./permissions";
import { formatPermissionBoundary, formatPermissionInterval } from "./time";

const describePermissions = (config: Config) => {
  const users = new Map(config.users.map(({ id, name }) => [id, name]));
  const groups = new Map(config.groups.map(({ id, name }) => [id, name]));
  const services = new Map(config.services.map(({ id, name }) => [id, name]));
  return (permission: Permission): string => {
    const { subject, serviceId } = permission;
    const recipient =
      subject.type === "group" ? `группа «${groups.get(subject.id)}»` : users.get(subject.id);
    const interval = formatPermissionInterval(permission);
    const revoke = permission.revokedAt
      ? ` (отзыв с ${formatPermissionBoundary(permission.revokedAt)})`
      : "";
    return `${recipient} [${subject.id}] — ${services.get(serviceId)} [${serviceId}]${interval ? ` (${interval})` : ""}${revoke}`;
  };
};

const countChanges = <T extends { id: string; name: string }>(
  kind: ImportReferenceChanges["kind"],
  current: readonly T[],
  file: readonly T[],
  sameDetails: (left: T, right: T) => boolean = () => true,
): ImportReferenceChanges => {
  const remaining = new Map(current.map((item) => [item.id, item]));
  let added = 0;
  let changed = 0;
  for (const item of file) {
    const previous = remaining.get(item.id);
    if (!previous) {
      added += 1;
    } else if (previous.name !== item.name || !sameDetails(previous, item)) {
      changed += 1;
    }
    remaining.delete(item.id);
  }
  return { kind, added, changed, removed: remaining.size };
};

export const planImport = (current: Config, file: Config) => {
  const rows: ImportPreviewRow[] = [];
  const preservedIds: string[] = [];
  const local = new Map(current.permissions.map((item) => [item.id, item]));
  const importedIds = new Set(file.permissions.map(({ id }) => id));
  const describeCurrent = describePermissions(current);
  const describeImported = describePermissions(file);
  const permissions = file.permissions.map((item) => {
    const previous = local.get(item.id);
    if (!previous) {
      rows.push({ id: item.id, kind: "added", description: describeImported(item) });
      return item;
    }

    const same = sameGrant(previous, item);
    if (
      same &&
      previous.revokedAt &&
      (!item.revokedAt || Date.parse(previous.revokedAt) < Date.parse(item.revokedAt))
    ) {
      preservedIds.push(item.id);
      rows.push({
        id: item.id,
        kind: "kept",
        description: formatPermissionBoundary(previous.revokedAt),
      });
      return { ...item, revokedAt: previous.revokedAt };
    }
    if (!same || item.revokedAt !== previous.revokedAt) {
      rows.push({
        id: item.id,
        kind: "changed",
        description: `${describeCurrent(previous)} → ${describeImported(item)}`,
      });
    }
    return item;
  });
  for (const item of current.permissions) {
    if (!importedIds.has(item.id)) {
      rows.push({ id: item.id, kind: "removed", description: describeCurrent(item) });
    }
  }
  const references = [
    countChanges(
      "users",
      current.users,
      file.users,
      (left, right) =>
        left.groupIds.length === right.groupIds.length &&
        left.groupIds.every((id, index) => id === right.groupIds[index]),
    ),
    countChanges("groups", current.groups, file.groups),
    countChanges("services", current.services, file.services),
  ].filter(({ added, changed, removed }) => added + changed + removed > 0);

  return { config: { ...file, permissions }, preview: { rows, references }, preservedIds };
};
