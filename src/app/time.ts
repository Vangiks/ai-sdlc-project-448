import type { Permission, PermissionInterval } from "../domain/model";

const formatLocalMinute = (time: Date): string => {
  const year = String(time.getFullYear()).padStart(4, "0");
  const [month, day, hours, minutes] = [
    time.getMonth() + 1,
    time.getDate(),
    time.getHours(),
    time.getMinutes(),
  ].map((part) => String(part).padStart(2, "0"));
  return `${year}-${month}-${day}T${hours}:${minutes}`;
};

const parseLocalMinute = (value: string): Date | null => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    return null;
  }
  const time = new Date(value);
  // Date может сдвинуть несуществующую дату или пропущенную при переводе часов минуту.
  return formatLocalMinute(time) === value ? time : null;
};

type EvaluationTime = { value: string; at: Date | null };

export const readEvaluationTime = (value: string): EvaluationTime => ({
  value,
  at: parseLocalMinute(value),
});

export const currentEvaluationTime = (): EvaluationTime => {
  const now = new Date();
  // Вычитаем секунды из абсолютного момента, сохраняя нужное вхождение локальной минуты.
  const at = new Date(now.getTime() - now.getSeconds() * 1000 - now.getMilliseconds());
  return { value: formatLocalMinute(at), at };
};

type IntervalInput = { ok: true; interval?: PermissionInterval } | { ok: false; error: string };

export const readPermissionInterval = (startsAt: string, expiresAt: string): IntervalInput => {
  if (!startsAt && !expiresAt) {
    return { ok: true };
  }
  if (!startsAt || !expiresAt) {
    return { ok: false, error: "Укажите начало и окончание доступа или оставьте оба поля пустыми" };
  }
  const start = parseLocalMinute(startsAt);
  const end = parseLocalMinute(expiresAt);
  if (!start || !end) {
    return { ok: false, error: "Укажите действительное местное время для обеих границ" };
  }
  if (start >= end) {
    return { ok: false, error: "Окончание доступа должно быть позже начала" };
  }
  return { ok: true, interval: { startsAt: start.toISOString(), expiresAt: end.toISOString() } };
};

export const formatPermissionBoundary = (utc: string): string => {
  const date = new Date(utc);
  const minute = formatLocalMinute(date);
  const seconds = date.getSeconds();
  const displayedMinute = minute.replace("T", " ");
  const local =
    seconds === 0 ? displayedMinute : `${displayedMinute}:${String(seconds).padStart(2, "0")}`;
  const firstOccurrence = parseLocalMinute(minute)?.getTime();
  if (date.getTime() - seconds * 1000 === firstOccurrence) {
    return local;
  }
  const offset = new Intl.DateTimeFormat("en", { timeZoneName: "longOffset" })
    .formatToParts(date)
    .find(({ type }) => type === "timeZoneName")?.value;
  return `${local} (${offset?.replace("GMT", "UTC") ?? utc})`;
};

export const formatPermissionInterval = ({ startsAt, expiresAt }: Permission): string => {
  if (!startsAt || !expiresAt) {
    return "";
  }
  return `${formatPermissionBoundary(startsAt)} — ${formatPermissionBoundary(expiresAt)}`;
};
