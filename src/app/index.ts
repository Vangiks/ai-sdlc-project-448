import { useMemo, useRef, useState } from "react";
import { calculateAccess } from "../domain/access";
import type { AccessResult } from "../domain/access";
import type { Config, PermissionInterval, Subject, User } from "../domain/model";
import { exportConfig, parseConfigFile } from "./config-file";
import { planImport } from "./import-preview";
import { addPermission, removePermission } from "./permissions";
import { loadConfig, saveConfig } from "./storage";
import { readEvaluationTime } from "./time";

export type { AccessResult, AccessSource, PermissionStatus } from "../domain/access";
export type {
  Config,
  Group,
  Permission,
  PermissionInterval,
  Service,
  Subject,
  User,
} from "../domain/model";
export {
  currentEvaluationTime,
  formatPermissionBoundary,
  formatPermissionInterval,
  readEvaluationTime,
  readPermissionInterval,
} from "./time";

export const usersForGroup = (users: readonly User[], groupId: string): readonly User[] =>
  groupId === "" ? users : users.filter((user) => user.groupIds.includes(groupId));

export type GrantResult = "granted" | "exists";
export type ImportResult = { preservedIds: string[] };
export type ImportPreviewRow = {
  id: string;
  kind: "added" | "removed" | "changed" | "kept";
  description: string;
};
export type ImportReferenceChanges = {
  kind: "users" | "groups" | "services";
  added: number;
  removed: number;
  changed: number;
};
export type ImportPreview = {
  rows: ImportPreviewRow[];
  references: ImportReferenceChanges[];
  updated: boolean;
};
export type RevokeResult = { ok: true } | { ok: false; error: string };
type PendingImport = { file: Config; base: Config };

export type Simulator = {
  config: Config;
  checkAccess: (userId: string, serviceId: string, at?: Date) => AccessResult;
  grantPermission: (
    subject: Subject,
    serviceId: string,
    interval?: PermissionInterval,
  ) => GrantResult;
  revokePermission: (permissionId: string) => void;
  revokeTemporaryPermission: (
    permissionId: string,
    localTime: string,
    evaluationAt: Date | null,
  ) => RevokeResult;
  /** Текст файла экспорта для текущей конфигурации. */
  exportJson: () => string;
  importPreview: ImportPreview | undefined;
  prepareImport: (text: string) => string[] | undefined;
  cancelImport: () => void;
  confirmImport: () => ImportResult | undefined;
};

// Слой приложения единственный отдаёт компонентам конфигурацию и результат расчёта и единственный
// обращается к хранилищу браузера. Момент расчёта берётся здесь, модуль расчёта часы не читает.
export const useSimulator = (): Simulator => {
  const [config, setConfig] = useState<Config>(() => loadConfig(window.localStorage));
  const [pendingImport, setPendingImport] = useState<PendingImport>();
  // Операции учитывают изменения состояния даже до следующего рендера.
  const currentConfig = useRef(config);
  const currentPendingImport = useRef(pendingImport);
  const importPlan = useMemo(
    () => pendingImport && planImport(config, pendingImport.file),
    [config, pendingImport],
  );

  const replace = (next: Config): void => {
    currentConfig.current = next;
    setConfig(next);
    saveConfig(window.localStorage, next);
  };

  const updatePendingImport = (next?: PendingImport) => {
    currentPendingImport.current = next;
    setPendingImport(next);
  };

  return {
    config,
    checkAccess: (userId, serviceId, at = new Date()) =>
      calculateAccess(config, { userId, serviceId, at }),
    grantPermission: (subject, serviceId, interval) => {
      const current = currentConfig.current;
      const next = addPermission(current, subject, serviceId, interval);
      if (next === current) {
        return "exists";
      }
      replace(next);
      return "granted";
    },
    revokePermission: (permissionId) =>
      replace(removePermission(currentConfig.current, permissionId)),
    revokeTemporaryPermission: (permissionId, localTime, evaluationAt) => {
      const current = currentConfig.current;
      const permission = current.permissions.find(({ id }) => id === permissionId);
      if (!permission?.startsAt || !permission.expiresAt) {
        return { ok: false, error: "Выберите временное разрешение" };
      }
      if (permission.revokedAt !== undefined) {
        return { ok: true };
      }
      const at = localTime ? readEvaluationTime(localTime).at : evaluationAt;
      if (!at || at.getMilliseconds() !== 0) {
        return {
          ok: false,
          error: localTime
            ? "Укажите действительное местное время отзыва"
            : "Укажите момент проверки",
        };
      }
      const revokedAt = at.toISOString();
      replace({
        ...current,
        permissions: current.permissions.map((item) =>
          item === permission ? { ...item, revokedAt } : item,
        ),
      });
      return { ok: true };
    },
    exportJson: () => exportConfig(config),
    importPreview: importPlan && { ...importPlan.preview, updated: config !== pendingImport?.base },
    prepareImport: (text) => {
      const result = parseConfigFile(text);
      updatePendingImport(
        result.ok ? { file: result.config, base: currentConfig.current } : undefined,
      );
      return result.ok ? undefined : result.errors;
    },
    cancelImport: () => updatePendingImport(),
    confirmImport: () => {
      if (
        !importPlan ||
        currentConfig.current !== config ||
        currentPendingImport.current !== pendingImport
      ) {
        return;
      }
      updatePendingImport();
      replace(importPlan.config);
      return { preservedIds: importPlan.preservedIds };
    },
  };
};
