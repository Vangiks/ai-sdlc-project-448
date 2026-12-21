import { useRef, useState } from "react";
import { calculateAccess } from "../domain/access";
import type { AccessResult } from "../domain/access";
import type { Config, PermissionInterval, Subject, User } from "../domain/model";
import { exportConfig, parseConfigFile } from "./config-file";
import { addPermission, removePermission, sameGrant } from "./permissions";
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
export type ImportResult = { ok: true; preservedIds: string[] } | { ok: false; errors: string[] };
export type RevokeResult = { ok: true } | { ok: false; error: string };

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
  /** Проверяет файл целиком. При ошибке конфигурация не меняется, при успехе заменяется и сохраняется. */
  importJson: (text: string) => ImportResult;
};

// Слой приложения единственный отдаёт компонентам конфигурацию и результат расчёта и единственный
// обращается к хранилищу браузера. Момент расчёта берётся здесь, модуль расчёта часы не читает.
export const useSimulator = (): Simulator => {
  const [config, setConfig] = useState<Config>(() => loadConfig(window.localStorage));
  // Операции читают последнее сохранённое состояние даже до следующего рендера.
  const currentConfig = useRef(config);

  const replace = (next: Config): void => {
    currentConfig.current = next;
    setConfig(next);
    saveConfig(window.localStorage, next);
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
    importJson: (text) => {
      const result = parseConfigFile(text);
      if (!result.ok) {
        return result;
      }
      const preservedIds: string[] = [];
      const local = new Map(currentConfig.current.permissions.map((item) => [item.id, item]));
      const permissions = result.config.permissions.map((item) => {
        const previous = local.get(item.id);
        if (
          !previous?.revokedAt ||
          !sameGrant(previous, item) ||
          (item.revokedAt && Date.parse(item.revokedAt) <= Date.parse(previous.revokedAt))
        ) {
          return item;
        }
        preservedIds.push(item.id);
        return { ...item, revokedAt: previous.revokedAt };
      });
      replace({ ...result.config, permissions });
      return { ok: true, preservedIds };
    },
  };
};
