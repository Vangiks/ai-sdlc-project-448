import { describe, expect, it } from "vitest";
import { CONFIG_VERSION, exportConfig, parseConfigFile } from "./config-file";
import { seedConfig } from "./seed";

const parseWith = (change: (file: Record<string, any>) => void) => {
  const file = JSON.parse(exportConfig(seedConfig));
  change(file);
  return parseConfigFile(JSON.stringify(file));
};

const errorsOf = (result: ReturnType<typeof parseConfigFile>) => (result.ok ? [] : result.errors);

describe("экспорт и импорт конфигурации", () => {
  it("пишет версию 1 в файл с постоянными разрешениями", () => {
    const file = JSON.parse(exportConfig(seedConfig));

    expect(file.version).toBe(1);
    expect(file.permissions[0]).not.toHaveProperty("revokedAt");
  });

  it("возвращает ту же конфигурацию после экспорта и импорта", () => {
    const result = parseConfigFile(exportConfig(seedConfig));

    expect(result).toEqual({ ok: true, config: seedConfig });
  });

  it("переносит точные границы UTC, в том числе с ненулевыми секундами", () => {
    const config = {
      ...seedConfig,
      permissions: [
        {
          ...seedConfig.permissions[0],
          startsAt: "1890-03-01T08:06:32.000Z",
          expiresAt: "1890-03-01T17:06:32.000Z",
        },
        seedConfig.permissions[1],
      ],
    };

    const text = exportConfig(config);
    expect(JSON.parse(text).version).toBe(2);
    expect(JSON.parse(text).permissions[0]).not.toHaveProperty("revokedAt");
    expect(parseConfigFile(text)).toEqual({ ok: true, config });
  });

  it.each(["1890-03-01T08:06:31.000Z", "1890-03-01T12:06:32.000Z", "1890-03-01T17:06:33.000Z"])(
    "переносит точный момент отзыва %s через файл версии 3",
    (revokedAt) => {
      const config = {
        ...seedConfig,
        permissions: [
          {
            ...seedConfig.permissions[0],
            startsAt: "1890-03-01T08:06:32.000Z",
            expiresAt: "1890-03-01T17:06:32.000Z",
            revokedAt,
          },
          seedConfig.permissions[1],
        ],
      };

      const text = exportConfig(config);
      expect(JSON.parse(text)).toMatchObject({ version: 3, permissions: [{ revokedAt }, {}] });
      expect(parseConfigFile(text)).toEqual({ ok: true, config });
    },
  );

  it("принимает корректные границы в файле версии 1", () => {
    const interval = {
      startsAt: "2026-03-01T09:00:00.000Z",
      expiresAt: "2026-03-01T18:00:00.000Z",
    };
    const result = parseWith((file) => Object.assign(file.permissions[0], interval));

    expect(result.ok && result.config.permissions[0]).toMatchObject(interval);
  });

  it("принимает пустую конфигурацию", () => {
    const empty = { users: [], groups: [], services: [], permissions: [] };

    expect(parseConfigFile(exportConfig(empty))).toEqual({ ok: true, config: empty });
  });

  it("игнорирует неизвестные поля, чтобы файлы с будущими необязательными полями читались", () => {
    const result = parseWith((file) => {
      file.exportedBy = "later";
      file.users[0].nickname = "an";
    });

    expect(result).toEqual({ ok: true, config: seedConfig });
  });
});

describe("проверка файла импорта", () => {
  it.each([
    ["постоянное разрешение", 3, false, "2026-03-06T09:00:00.000Z"],
    ["версия 1", 1, true, "2026-03-06T09:00:00.000Z"],
    ["версия 2", 2, true, "2026-03-06T09:00:00.000Z"],
    ["null", 3, true, null],
    ["пустая строка", 3, true, ""],
    ["пропущенная зона", 3, true, "2026-03-06T09:00:00"],
    ["миллисекунды", 3, true, "2026-03-06T09:00:00.001Z"],
    ["невозможная дата", 3, true, "2026-02-29T09:00:00.000Z"],
  ])(
    "отвергает недопустимый отзыв (%s) с индексом разрешения",
    (_, version, hasInterval, revokedAt) => {
      const result = parseWith((file) => {
        file.version = version;
        file.permissions[1].revokedAt = revokedAt;
        if (hasInterval) {
          Object.assign(file.permissions[1], {
            startsAt: "2026-03-02T09:00:00.000Z",
            expiresAt: "2026-03-16T00:00:00.000Z",
          });
        }
      });

      expect(errorsOf(result)).toEqual([expect.stringMatching(/^permissions\[1\]: .*отзыв/i)]);
    },
  );

  it.each([
    ["только начало", "2026-03-01T09:00:00.000Z", undefined],
    ["только окончание", undefined, "2026-03-01T18:00:00.000Z"],
    ["null", null, "2026-03-01T18:00:00.000Z"],
    ["пустая строка", "", "2026-03-01T18:00:00.000Z"],
    ["пропущенная зона", "2026-03-01T09:00", "2026-03-01T18:00:00.000Z"],
    ["миллисекунды", "2026-03-01T09:00:00.001Z", "2026-03-01T18:00:00.000Z"],
    ["невозможная дата", "2026-02-29T09:00:00.000Z", "2026-03-01T18:00:00.000Z"],
    ["равные границы", "2026-03-01T18:00:00.000Z", "2026-03-01T18:00:00.000Z"],
    ["обратные границы", "2026-03-01T19:00:00.000Z", "2026-03-01T18:00:00.000Z"],
  ])("отвергает неправильный срок (%s) с индексом разрешения", (_, startsAt, expiresAt) => {
    expect(
      errorsOf(parseWith((file) => Object.assign(file.permissions[1], { startsAt, expiresAt }))),
    ).toEqual([expect.stringMatching(/^permissions\[1\]: /)]);
  });

  it("отвергает текст, который не разбирается как JSON", () => {
    expect(errorsOf(parseConfigFile("{oops"))).toEqual(["Файл не разбирается как JSON"]);
  });

  it("отвергает корень, который не объект", () => {
    expect(errorsOf(parseConfigFile("[]"))).toEqual(["Файл должен содержать объект конфигурации"]);
    expect(errorsOf(parseConfigFile("null"))).toEqual([
      "Файл должен содержать объект конфигурации",
    ]);
  });

  it("отвергает файл без версии", () => {
    expect(errorsOf(parseWith((file) => delete file.version))).toEqual([
      "Нет поля version с целым числом",
    ]);
  });

  it("отвергает нецелую версию", () => {
    expect(errorsOf(parseWith((file) => (file.version = "1")))).toEqual([
      "Нет поля version с целым числом",
    ]);
  });

  it("отвергает версию новее поддерживаемой", () => {
    expect(errorsOf(parseWith((file) => (file.version = CONFIG_VERSION + 1)))).toEqual([
      `Версия формата ${CONFIG_VERSION + 1} новее поддерживаемой ${CONFIG_VERSION}`,
    ]);
  });

  it("отвергает отсутствующий список", () => {
    expect(errorsOf(parseWith((file) => delete file.groups))).toEqual([
      "Поле groups должно быть списком",
    ]);
  });

  it("отвергает запись неправильной формы с указанием места", () => {
    expect(errorsOf(parseWith((file) => (file.users[1].name = 5)))).toEqual([
      "users[1]: поле name должно быть непустой строкой",
    ]);
  });

  it("отвергает повтор идентификатора", () => {
    const result = parseWith((file) => (file.services[1].id = "ledger"));

    expect(errorsOf(result)).toContain("services[1]: идентификатор «ledger» уже занят");
  });

  it("отвергает разрешение на несуществующего пользователя", () => {
    const result = parseWith((file) => (file.permissions[0].subject.id = "nobody"));

    expect(errorsOf(result)).toEqual(["permissions[0]: нет пользователя «nobody»"]);
  });

  it("отвергает разрешение на несуществующую группу", () => {
    const result = parseWith((file) => (file.permissions[1].subject.id = "ghosts"));

    expect(errorsOf(result)).toEqual(["permissions[1]: нет группы «ghosts»"]);
  });

  it("отвергает разрешение на несуществующий сервис", () => {
    const result = parseWith((file) => (file.permissions[2].serviceId = "vault"));

    expect(errorsOf(result)).toEqual(["permissions[2]: нет сервиса «vault»"]);
  });

  it("отвергает пользователя в несуществующей группе", () => {
    const result = parseWith((file) => file.users[0].groupIds.push("ghosts"));

    expect(errorsOf(result)).toEqual(["users[0]: нет группы «ghosts»"]);
  });

  it("отвергает неизвестный тип субъекта", () => {
    const result = parseWith((file) => (file.permissions[0].subject.type = "team"));

    expect(errorsOf(result)).toEqual(["permissions[0]: тип субъекта должен быть user или group"]);
  });

  it("собирает все ошибки файла, а не только первую", () => {
    const result = parseWith((file) => {
      file.permissions[0].serviceId = "vault";
      file.permissions[1].subject.id = "ghosts";
    });

    expect(errorsOf(result)).toHaveLength(2);
  });
});
