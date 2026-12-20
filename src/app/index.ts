import { useState } from "react";
import { calculateAccess } from "../domain/access";
import type { AccessResult } from "../domain/access";
import type { Config, PermissionInterval, Subject, User } from "../domain/model";
import { exportConfig, parseConfigFile } from "./config-file";
import { addPermission, removePermission } from "./permissions";
import { loadConfig, saveConfig } from "./storage";

export type { AccessResult, AccessSource } from "../domain/access";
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
  formatPermissionInterval,
  readEvaluationTime,
  readPermissionInterval,
} from "./time";

export const usersForGroup = (users: readonly User[], groupId: string): readonly User[] =>
  groupId === "" ? users : users.filter((user) => user.groupIds.includes(groupId));

export type GrantResult = "granted" | "exists";
export type ImportResult = { ok: true } | { ok: false; errors: string[] };

export type Simulator = {
  config: Config;
  checkAccess: (userId: string, serviceId: string, at?: Date) => AccessResult;
  grantPermission: (
    subject: Subject,
    serviceId: string,
    interval?: PermissionInterval,
  ) => GrantResult;
  revokePermission: (permissionId: string) => void;
  /** Текст файла экспорта для текущей конфигурации. */
  exportJson: () => string;
  /** Проверяет файл целиком. При ошибке конфигурация не меняется, при успехе заменяется и сохраняется. */
  importJson: (text: string) => ImportResult;
};

// Слой приложения единственный отдаёт компонентам конфигурацию и результат расчёта и единственный
// обращается к хранилищу браузера. Момент расчёта берётся здесь, модуль расчёта часы не читает.
export const useSimulator = (): Simulator => {
  const [config, setConfig] = useState<Config>(() => loadConfig(window.localStorage));

  const replace = (next: Config): void => {
    setConfig(next);
    saveConfig(window.localStorage, next);
  };

  return {
    config,
    checkAccess: (userId, serviceId, at = new Date()) =>
      calculateAccess(config, { userId, serviceId, at }),
    grantPermission: (subject, serviceId, interval) => {
      const next = addPermission(config, subject, serviceId, interval);
      if (next === config) {
        return "exists";
      }
      replace(next);
      return "granted";
    },
    revokePermission: (permissionId) => replace(removePermission(config, permissionId)),
    exportJson: () => exportConfig(config),
    importJson: (text) => {
      const result = parseConfigFile(text);
      if (!result.ok) {
        return result;
      }
      replace(result.config);
      return { ok: true };
    },
  };
};
