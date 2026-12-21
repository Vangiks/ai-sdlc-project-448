import { MantineProvider } from "@mantine/core";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { exportConfig } from "../app/config-file";
import { seedConfig } from "../app/seed";
import { STORAGE_KEY } from "../app/storage";
import { App } from "./App";

const renderApp = () =>
  render(
    <MantineProvider>
      <App />
    </MantineProvider>,
  );

const pickAccess = async (user: string, service: string) => {
  const events = userEvent.setup();
  await events.selectOptions(screen.getByTestId("user-select"), user);
  await events.selectOptions(screen.getByTestId("service-select"), service);
};

const upload = async (text: string) => {
  const file = new File([text], "config.json", { type: "application/json" });
  await userEvent.setup().upload(screen.getByTestId("import-input"), file);
};

const confirmImport = async () => {
  await userEvent.setup().click(await screen.findByTestId("import-confirm"));
  return screen.findByTestId("import-status");
};

const applyImport = async (text: string) => {
  await upload(text);
  return confirmImport();
};

const enterInterval = (startsAt: string, expiresAt: string) => {
  fireEvent.change(screen.getByTestId("permission-starts-at"), { target: { value: startsAt } });
  fireEvent.change(screen.getByTestId("permission-expires-at"), { target: { value: expiresAt } });
};

const pickRecipientAndService = async (subject: string, service: string) => {
  const events = userEvent.setup();
  await events.selectOptions(screen.getByTestId("permission-subject-select"), subject);
  await events.selectOptions(screen.getByTestId("permission-service-select"), service);
  return events;
};

describe("редактирование разрешений", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("выдаёт временное разрешение и сохраняет первое вхождение повторившейся минуты", async () => {
    vi.stubEnv("TZ", "Europe/Berlin");
    renderApp();
    const events = await pickRecipientAndService("Анна Белова", "Репозиторий");
    enterInterval("2026-10-25T02:30", "2026-10-25T04:00");
    await events.click(screen.getByTestId("permission-add"));

    expect(screen.getByTestId("permission-message")).toHaveTextContent("Разрешение выдано");
    expect(screen.getByTestId("permission-item-p6")).toHaveTextContent("2026-10-25 02:30");
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    expect(stored.version).toBe(2);
    expect(stored.permissions.at(-1)).toEqual({
      id: "p6",
      subject: { type: "user", id: "anna" },
      serviceId: "repository",
      startsAt: "2026-10-25T00:30:00.000Z",
      expiresAt: "2026-10-25T03:00:00.000Z",
    });
  });

  it("отзывает временное разрешение одним нажатием и сохраняет доступ до отзыва", async () => {
    renderApp();
    const events = await pickRecipientAndService("Анна Белова", "Репозиторий");
    enterInterval("2026-03-02T09:00", "2026-03-16T00:00");
    await events.click(screen.getByTestId("permission-add"));
    await pickAccess("Анна Белова", "Репозиторий");

    expect(screen.queryByTestId("permission-revoke-p1")).not.toBeInTheDocument();
    const revokeTime = screen.getByTestId("permission-revoked-at");
    expect(revokeTime).toHaveAttribute("type", "datetime-local");
    fireEvent.change(revokeTime, { target: { value: "2026-03-06T09:00" } });
    await events.click(screen.getByTestId("permission-revoke-p6"));

    expect(screen.getByTestId("permission-message")).toHaveTextContent("Разрешение отозвано");
    expect(screen.getByTestId("permission-item-p6")).toHaveTextContent("2026-03-06 09:00");
    expect(screen.queryByTestId("permission-revoke-p6")).not.toBeInTheDocument();
    expect(screen.getByTestId("permission-remove-p6")).toBeInTheDocument();

    const time = screen.getByTestId("evaluation-time");
    fireEvent.change(time, { target: { value: "2026-03-06T08:59" } });
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступ есть");
    expect(screen.getByTestId("access-sources")).toHaveTextContent("Прямое разрешение");

    fireEvent.change(time, { target: { value: "2026-03-06T09:00" } });
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступа нет");
    expect(screen.queryByTestId("access-sources")).not.toBeInTheDocument();

    await events.click(screen.getByTestId("permission-add"));
    expect(screen.getByTestId("permission-message")).toHaveTextContent("Это разрешение уже выдано");
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступа нет");
    expect(screen.queryByTestId("permission-item-p7")).not.toBeInTheDocument();
  });

  it("отзывает по второму вхождению минуты расчёта и восстанавливает его после перезагрузки", async () => {
    vi.stubEnv("TZ", "Europe/Berlin");
    vi.setSystemTime(new Date("2026-10-25T01:30:45Z"));
    const { unmount } = renderApp();
    await applyImport(
      exportConfig({
        ...seedConfig,
        permissions: [
          {
            ...seedConfig.permissions[4],
            startsAt: "2026-10-25T00:00:00.000Z",
            expiresAt: "2026-10-25T02:00:00.000Z",
          },
        ],
      }),
    );
    await screen.findByTestId("import-status");
    expect(screen.getByTestId("evaluation-time")).toHaveValue("2026-10-25T02:30");
    expect(screen.getByTestId("permission-revoked-at")).toHaveValue("");
    await userEvent.setup().dblClick(screen.getByTestId("permission-revoke-p5"));
    expect(screen.getByTestId("permission-message")).toHaveTextContent("Разрешение отозвано");
    expect(screen.queryByTestId("permission-revoke-p5")).not.toBeInTheDocument();

    unmount();
    renderApp();
    await pickAccess("Борис Каримов", "Почта");
    expect(screen.getByTestId("permission-item-p5")).toHaveTextContent("02:30 (UTC+01:00)");
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступа нет");
    expect(screen.queryByTestId("access-sources")).not.toBeInTheDocument();

    const time = screen.getByTestId("evaluation-time");
    fireEvent.change(time, { target: { value: "" } });
    fireEvent.change(time, { target: { value: "2026-10-25T02:30" } });
    expect(screen.getByTestId("access-sources")).toHaveTextContent("Группа «Поддержка»");
  });

  it("сообщает об ошибке момента отзыва и позволяет указать его без времени расчёта", async () => {
    vi.stubEnv("TZ", "Europe/Berlin");
    renderApp();
    const events = await pickRecipientAndService("Анна Белова", "Репозиторий");
    enterInterval("2026-03-28T09:00", "2026-03-31T00:00");
    await events.click(screen.getByTestId("permission-add"));

    const revoke = screen.getByTestId("permission-revoke-p6");
    const field = screen.getByTestId<HTMLInputElement>("permission-revoked-at");
    const time = screen.getByTestId("evaluation-time");
    const before = screen.getByTestId("export-link").getAttribute("href");
    fireEvent.change(time, { target: { value: "2026-03-30T09:00" } });
    field.setCustomValidity("Дата введена не полностью");
    await events.click(revoke);
    expect(screen.getByTestId("permission-message")).toHaveTextContent("Заполните дату и время");
    field.setCustomValidity("");

    fireEvent.change(field, { target: { value: "2026-03-29T02:30" } });
    await events.click(revoke);
    expect(screen.getByTestId("permission-message")).toHaveTextContent("местное время отзыва");

    fireEvent.change(time, { target: { value: "" } });
    fireEvent.change(field, { target: { value: "" } });
    await events.click(revoke);
    expect(screen.getByTestId("permission-message")).toHaveTextContent("Укажите момент проверки");
    expect(screen.getByTestId("export-link")).toHaveAttribute("href", before);
    expect(revoke).toBeInTheDocument();

    fireEvent.change(field, { target: { value: "2026-03-30T09:00" } });
    await events.click(revoke);
    expect(screen.getByTestId("permission-message")).toHaveTextContent("Разрешение отозвано");
    expect(revoke).not.toBeInTheDocument();
  });

  it.each([
    ["только начало", "2026-03-01T09:00", ""],
    ["только окончание", "", "2026-03-01T18:00"],
    ["равные границы", "2026-03-01T09:00", "2026-03-01T09:00"],
    ["обратные границы", "2026-03-01T18:00", "2026-03-01T09:00"],
    ["пропущенная минута", "2026-03-29T02:30", "2026-03-29T04:00"],
  ])("отклоняет неверный интервал (%s) до записи", async (_, startsAt, expiresAt) => {
    vi.stubEnv("TZ", "Europe/Berlin");
    renderApp();
    const events = await pickRecipientAndService("Анна Белова", "Репозиторий");
    enterInterval(startsAt, expiresAt);
    const add = screen.getByTestId("permission-add");
    await events.click(add);

    expect(add).toBeDisabled();
    expect(screen.getByTestId("permission-message")).not.toHaveTextContent("Разрешение выдано");
    expect(screen.queryByTestId("permission-item-p6")).not.toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("не выдаёт постоянный доступ, пока браузер помечает поле даты как некорректное", async () => {
    renderApp();
    const events = await pickRecipientAndService("Анна Белова", "Репозиторий");
    const start = screen.getByTestId<HTMLInputElement>("permission-starts-at");
    const add = screen.getByTestId("permission-add");
    // jsdom не воспроизводит редактирование отдельных частей даты в нативном поле.
    start.setCustomValidity("Дата введена не полностью");
    expect(start).toHaveValue("");

    await events.click(add);
    expect(screen.getByTestId("permission-message")).toHaveTextContent("Заполните дату и время");
    expect(screen.queryByTestId("permission-item-p6")).not.toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    start.setCustomValidity("");
    await events.click(add);
    expect(screen.getByTestId("permission-message")).toHaveTextContent("Разрешение выдано");
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}").permissions.at(-1)).toEqual({
      id: "p6",
      subject: { type: "user", id: "anna" },
      serviceId: "repository",
    });
  });

  it("единственное временное разрешение группы действует для её участника только в срок", async () => {
    renderApp();
    const events = await pickRecipientAndService("Группа «Бухгалтерия»", "Репозиторий");
    enterInterval("2026-03-02T09:00", "2026-03-16T00:00");
    await events.click(screen.getByTestId("permission-add"));
    await pickAccess("Анна Белова", "Репозиторий");

    const time = screen.getByTestId("evaluation-time");
    const result = screen.getByTestId("access-result");
    fireEvent.change(time, { target: { value: "2026-03-02T08:59" } });
    expect(result).toHaveTextContent("Доступа нет");
    expect(screen.queryByTestId("access-sources")).not.toBeInTheDocument();

    fireEvent.change(time, { target: { value: "2026-03-15T23:59" } });
    expect(result).toHaveTextContent("Доступ есть");
    expect(screen.getByTestId("access-sources")).toHaveTextContent("Группа «Бухгалтерия»");

    fireEvent.change(time, { target: { value: "2026-03-16T00:00" } });
    expect(result).toHaveTextContent("Доступа нет");
    expect(screen.queryByTestId("access-sources")).not.toBeInTheDocument();
  });

  it("выдаёт временное разрешение рядом с постоянным и отличает его от точного дубля", async () => {
    renderApp();
    const events = await pickRecipientAndService("Борис Каримов", "Репозиторий");
    enterInterval("2026-03-01T09:00", "2026-03-01T18:00");
    const add = screen.getByTestId("permission-add");
    await events.click(add);
    expect(screen.getByTestId("permission-message")).toHaveTextContent("Разрешение выдано");

    await events.click(add);
    expect(screen.getByTestId("permission-message")).toHaveTextContent("Это разрешение уже выдано");
    expect(screen.getAllByTestId(/^permission-item-/)).toHaveLength(
      seedConfig.permissions.length + 1,
    );
    await pickAccess("Борис Каримов", "Репозиторий");

    const time = screen.getByTestId("evaluation-time");
    const sources = () => within(screen.getByTestId("access-sources")).getAllByRole("listitem");
    fireEvent.change(time, { target: { value: "2026-03-01T09:00" } });
    expect(sources().map(({ textContent }) => textContent)).toEqual([
      "Прямое разрешение",
      "Прямое разрешение (2026-03-01 09:00 — 2026-03-01 18:00)",
    ]);

    fireEvent.change(time, { target: { value: "2026-03-01T18:00" } });
    expect(sources().map(({ textContent }) => textContent)).toEqual(["Прямое разрешение"]);

    fireEvent.change(time, { target: { value: "2026-03-01T09:00" } });
    await events.click(screen.getByTestId("permission-remove-p6"));
    expect(screen.getByTestId("permission-item-p3")).toBeInTheDocument();
    expect(sources().map(({ textContent }) => textContent)).toEqual(["Прямое разрешение"]);
  });

  it("показывает все разрешения конфигурации", () => {
    renderApp();

    expect(screen.getAllByTestId(/^permission-item-/)).toHaveLength(seedConfig.permissions.length);
    expect(screen.getByTestId("permission-item-p3")).toHaveTextContent("Борис Каримов");
    expect(screen.getByTestId("permission-item-p3")).toHaveTextContent("Репозиторий");
  });

  it("добавляет разрешение, и расчёт сразу его учитывает", async () => {
    renderApp();
    const events = userEvent.setup();
    await events.selectOptions(screen.getByTestId("permission-subject-select"), "Вера Лисицына");
    await events.selectOptions(screen.getByTestId("permission-service-select"), "Учёт");
    await events.click(screen.getByTestId("permission-add"));
    await pickAccess("Вера Лисицына", "Учёт");

    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступ есть");
  });

  it("сообщает о повторной выдаче и не создаёт дубль", async () => {
    renderApp();
    const events = userEvent.setup();
    await events.selectOptions(screen.getByTestId("permission-subject-select"), "Анна Белова");
    await events.selectOptions(screen.getByTestId("permission-service-select"), "Учёт");
    await events.click(screen.getByTestId("permission-add"));

    expect(screen.getByTestId("permission-message")).toHaveTextContent("уже выдано");
    expect(screen.getAllByTestId(/^permission-item-/)).toHaveLength(seedConfig.permissions.length);
  });

  it("отзыв одного разрешения сохраняет независимый источник доступа", async () => {
    renderApp();
    await userEvent.setup().click(screen.getByTestId("permission-remove-p1"));
    await pickAccess("Анна Белова", "Учёт");

    expect(screen.queryByTestId("permission-item-p1")).not.toBeInTheDocument();
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступ есть");
    expect(screen.getByTestId("access-sources")).toHaveTextContent("Группа «Бухгалтерия»");
    expect(screen.getByTestId("access-sources")).not.toHaveTextContent("Прямое разрешение");
  });

  it("изменения переживают перезагрузку страницы", async () => {
    const first = renderApp();
    await userEvent.setup().click(screen.getByTestId("permission-remove-p3"));
    first.unmount();
    renderApp();

    expect(screen.queryByTestId("permission-item-p3")).not.toBeInTheDocument();
    expect(screen.getAllByTestId(/^permission-item-/)).toHaveLength(4);
  });
});

describe("импорт конфигурации", () => {
  afterEach(() => vi.unstubAllEnvs());

  const download = () => {
    const href = screen.getByTestId<HTMLAnchorElement>("export-link").href;
    return decodeURIComponent(href.slice(href.indexOf(",") + 1));
  };

  const evaluate = (time: string) => {
    fireEvent.change(screen.getByTestId("evaluation-time"), {
      target: { value: `2026-03-06T${time}` },
    });
    return screen.getByTestId("access-result");
  };

  const fileWithout = (permissionId: string) =>
    exportConfig({
      ...seedConfig,
      permissions: seedConfig.permissions.filter(({ id }) => id !== permissionId),
    });

  it("предпросмотр оставляет прежними доступ, экспорт и хранилище до подтверждения", async () => {
    localStorage.setItem(STORAGE_KEY, exportConfig(seedConfig));
    localStorage.setItem("other-key", "other-value");
    renderApp();
    await pickAccess("Борис Каримов", "Почта");
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступ есть");
    const before = download();
    const storageBefore = Object.entries(localStorage).sort();

    await upload(fileWithout("p5"));

    const preview = within(await screen.findByTestId("import-preview"));
    expect(preview.getByTestId("import-confirm")).toBeEnabled();
    expect(preview.getByTestId("import-cancel")).toBeEnabled();
    expect(screen.queryByTestId("import-status")).not.toBeInTheDocument();
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступ есть");
    expect(download()).toBe(before);
    expect(Object.entries(localStorage).sort()).toEqual(storageBefore);
  });

  it.each(["отмена", "перезагрузка"])(
    "закрывает предпросмотр без применения: %s",
    async (action) => {
      localStorage.setItem(STORAGE_KEY, exportConfig(seedConfig));
      const view = renderApp();
      await pickAccess("Борис Каримов", "Почта");
      const before = download();
      const storageBefore = Object.entries(localStorage).sort();
      await upload(fileWithout("p5"));
      const cancel = await screen.findByTestId("import-cancel");

      if (action === "отмена") {
        await userEvent.setup().click(cancel);
      } else {
        view.unmount();
        renderApp();
        await pickAccess("Борис Каримов", "Почта");
      }

      expect(screen.queryByTestId("import-preview")).not.toBeInTheDocument();
      expect(screen.queryByTestId("import-status")).not.toBeInTheDocument();
      expect(screen.getByTestId("access-result")).toHaveTextContent("Доступ есть");
      expect(download()).toBe(before);
      expect(Object.entries(localStorage).sort()).toEqual(storageBefore);
    },
  );

  it.each(["отмена", "новый файл"])(
    "не применяет прежний файл при подтверждении до перерисовки: %s",
    async (action) => {
      renderApp();
      const before = download();
      await upload(fileWithout("p5"));
      const cancel = await screen.findByTestId("import-cancel");
      const confirm = screen.getByTestId("import-confirm");

      act(() => {
        if (action === "отмена") {
          cancel.click();
        } else {
          fireEvent.change(screen.getByTestId("import-input"), {
            target: { files: [new File([fileWithout("p3")], "other.json")] },
          });
        }
        confirm.click();
      });

      expect(screen.queryByTestId("import-status")).not.toBeInTheDocument();
      expect(screen.queryByTestId("import-preview")).not.toBeInTheDocument();
      expect(download()).toBe(before);
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
      const newPreview =
        action === "новый файл"
          ? await screen.findByTestId("import-preview-removed-p3")
          : screen.queryByTestId("import-preview-removed-p3");
      expect(Boolean(newPreview)).toBe(action === "новый файл");
    },
  );

  it("показывает ровно добавление p5, удаление p6 и изменение p3 и применяет файл", async () => {
    renderApp();
    const original = JSON.parse(download()) as { permissions: typeof seedConfig.permissions };
    const events = await pickRecipientAndService("Анна Белова", "Репозиторий");
    await events.click(screen.getByTestId("permission-add"));
    await events.click(screen.getByTestId("permission-remove-p5"));
    await pickAccess("Анна Белова", "Репозиторий");
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступ есть");

    const file = {
      ...original,
      permissions: original.permissions.map((item) =>
        item.id === "p3" ? { ...item, serviceId: "mail" } : item,
      ),
    };
    await upload(JSON.stringify(file));
    const preview = within(await screen.findByTestId("import-preview"));
    expect(
      preview
        .getAllByRole("listitem")
        .map((row) => row.getAttribute("data-testid"))
        .sort(),
    ).toEqual([
      "import-preview-added-p5",
      "import-preview-changed-p3",
      "import-preview-removed-p6",
    ]);
    expect(preview.getByTestId("import-preview-changed-p3")).toHaveTextContent(
      /Репозиторий.*Почта/,
    );

    await events.click(preview.getByTestId("import-confirm"));
    expect(screen.getByTestId("import-status")).toHaveTextContent("Конфигурация заменена");
    expect(screen.queryByTestId("import-preview")).not.toBeInTheDocument();
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступа нет");
    expect(JSON.parse(download())).toEqual(file);
  });

  it("различает в строке изменения два сервиса с одинаковым названием", async () => {
    renderApp();
    await upload(
      exportConfig({
        ...seedConfig,
        services: [...seedConfig.services, { id: "secondary-repository", name: "Репозиторий" }],
        permissions: seedConfig.permissions.map((item) =>
          item.id === "p3" ? { ...item, serviceId: "secondary-repository" } : item,
        ),
      }),
    );

    expect(await screen.findByTestId("import-preview-changed-p3")).toHaveTextContent(
      /Репозиторий.*repository.*Репозиторий.*secondary-repository/,
    );
  });

  it.each([false, true])(
    "показывает пустой предпросмотр при том же составе, перестановка %s",
    async (reorder) => {
      renderApp();
      const permissions = [...seedConfig.permissions];
      if (reorder) {
        [permissions[2], permissions[3]] = [permissions[3], permissions[2]];
      }
      const file = exportConfig({ ...seedConfig, permissions });
      await upload(file);

      const preview = within(await screen.findByTestId("import-preview"));
      expect(preview.getByTestId("import-preview-empty")).toBeInTheDocument();
      expect(preview.queryAllByRole("listitem")).toHaveLength(0);
      await confirmImport();
      expect(download()).toBe(file);
    },
  );

  it("показывает изменение только в справочнике, когда изменилось членство Анны", async () => {
    renderApp();
    await upload(
      exportConfig({
        ...seedConfig,
        users: seedConfig.users.map((user) =>
          user.id === "anna" ? { ...user, groupIds: ["support"] } : user,
        ),
      }),
    );

    const preview = within(await screen.findByTestId("import-preview"));
    expect(preview.getByText(/Пользователи.*изменится: 1/i)).toBeInTheDocument();
    expect(preview.queryAllByTestId(/^import-preview-(added|removed|changed|kept)-/)).toHaveLength(
      0,
    );
    expect(preview.queryByTestId("import-preview-empty")).not.toBeInTheDocument();
  });

  it("убирает прежний предпросмотр сразу и игнорирует запоздавший файл", async () => {
    renderApp();
    await upload(fileWithout("p5"));
    expect(await screen.findByTestId("import-preview-removed-p5")).toBeInTheDocument();

    const slow = new File([], "slow.json", { type: "application/json" });
    let finishRead!: (value: string) => void;
    vi.spyOn(slow, "text").mockImplementation(
      () =>
        new Promise((resolve) => {
          finishRead = resolve;
        }),
    );
    await userEvent.setup().upload(screen.getByTestId("import-input"), slow);
    expect(screen.queryByTestId("import-preview")).not.toBeInTheDocument();

    const latest = fileWithout("p3");
    await upload(latest);
    expect(await screen.findByTestId("import-preview-removed-p3")).toBeInTheDocument();
    await act(async () => finishRead("{oops"));

    expect(screen.queryByTestId("import-error")).not.toBeInTheDocument();
    expect(screen.getByTestId("import-preview-removed-p3")).toBeInTheDocument();
    await confirmImport();
    expect(download()).toBe(latest);
  });

  it("импорт файла до отзыва не возвращает доступ по отозванному разрешению", async () => {
    const view = renderApp();
    const events = await pickRecipientAndService("Анна Белова", "Репозиторий");
    enterInterval("2026-03-06T09:00", "2026-03-06T17:00");
    await events.click(screen.getByTestId("permission-add"));
    await pickAccess("Анна Белова", "Репозиторий");
    expect(evaluate("13:00")).toHaveTextContent("Доступ есть");
    const file = download();
    fireEvent.change(screen.getByTestId("permission-revoked-at"), {
      target: { value: "2026-03-06T12:00" },
    });
    await events.click(screen.getByTestId("permission-revoke-p6"));
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступа нет");

    const revokedExport = download();
    expect(JSON.parse(revokedExport).version).toBe(3);
    const revokedStorage = Object.entries(localStorage).sort();
    await upload(file);
    const preview = within(await screen.findByTestId("import-preview"));
    expect(preview.getAllByRole("listitem")).toEqual([
      preview.getByTestId("import-preview-kept-p6"),
    ]);
    expect(screen.queryByTestId("import-status")).not.toBeInTheDocument();
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступа нет");
    expect(download()).toBe(revokedExport);
    expect(Object.entries(localStorage).sort()).toEqual(revokedStorage);

    expect((await confirmImport()).textContent).toBe(
      "Конфигурация заменена. Сохранены местные отзывы (1) — p6",
    );
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступа нет");
    expect(screen.queryByTestId("access-sources")).not.toBeInTheDocument();
    expect(evaluate("11:59")).toHaveTextContent("Доступ есть");
    expect(evaluate("12:00")).toHaveTextContent("Доступа нет");
    expect(download()).toBe(revokedExport);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(download());
    view.unmount();
    const revokedView = renderApp();
    await pickAccess("Анна Белова", "Репозиторий");
    expect(evaluate("13:00")).toHaveTextContent("Доступа нет");

    revokedView.unmount();
    localStorage.clear();
    const cleanView = renderApp();
    await pickAccess("Анна Белова", "Репозиторий");
    expect(evaluate("13:00")).toHaveTextContent("Доступа нет");
    const cleanExport = download();
    await upload(file);
    expect(await screen.findByTestId("import-preview-added-p6")).toBeInTheDocument();
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступа нет");
    expect(download()).toBe(cleanExport);
    expect(localStorage.length).toBe(0);

    expect((await confirmImport()).textContent).toBe("Конфигурация заменена");
    expect(evaluate("13:00")).toHaveTextContent("Доступ есть");
    expect(JSON.parse(download()).version).toBe(2);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(download());
    cleanView.unmount();
    renderApp();
    await pickAccess("Анна Белова", "Репозиторий");
    expect(evaluate("13:00")).toHaveTextContent("Доступ есть");
    expect(JSON.parse(download()).version).toBe(2);
  });

  const utc = (hour: string) => `2026-03-06T${hour}:00:00.000Z`;
  const grant = {
    id: "p6",
    subject: { type: "user" as const, id: "anna" },
    serviceId: "repository",
    startsAt: utc("09"),
    expiresAt: utc("17"),
  };
  const revoked = { ...grant, revokedAt: utc("12") };

  it("обновляет предпросмотр после отзыва и не применяет показанный до отзыва результат", async () => {
    vi.stubEnv("TZ", "UTC");
    const view = renderApp();
    const file = exportConfig({ ...seedConfig, permissions: [...seedConfig.permissions, grant] });
    await applyImport(file);
    await pickAccess("Анна Белова", "Репозиторий");
    expect(evaluate("13:00")).toHaveTextContent("Доступ есть");

    await upload(file);
    expect(await screen.findByTestId("import-preview-empty")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("permission-revoked-at"), {
      target: { value: "2026-03-06T12:00" },
    });
    const revoke = screen.getByTestId("permission-revoke-p6");
    const confirm = screen.getByTestId("import-confirm");
    act(() => {
      revoke.click();
      expect(screen.getByTestId("import-preview-empty")).toBeInTheDocument();
      confirm.click();
    });

    const preview = within(screen.getByTestId("import-preview"));
    expect(preview.getByRole("status")).toHaveTextContent("Предпросмотр обновлён");
    expect(preview.getByTestId("import-preview-kept-p6")).toBeInTheDocument();
    expect(screen.queryByTestId("import-status")).not.toBeInTheDocument();
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступа нет");

    await confirmImport();
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступа нет");
    view.unmount();
    renderApp();
    await pickAccess("Анна Белова", "Репозиторий");
    expect(evaluate("13:00")).toHaveTextContent("Доступа нет");
  });

  it("сохраняет местный отзыв, если в файле записан отзыв в 10000 году", async () => {
    renderApp();
    await applyImport(exportConfig({ ...seedConfig, permissions: [revoked] }));
    await upload(
      exportConfig({
        ...seedConfig,
        permissions: [{ ...grant, revokedAt: "+010000-01-01T00:00:00.000Z" }],
      }),
    );
    expect(await screen.findByTestId("import-preview-kept-p6")).toBeInTheDocument();
    await confirmImport();
    expect(JSON.parse(download()).permissions).toEqual([revoked]);
  });

  it.each([
    { ...grant, id: "p9" },
    { ...grant, subject: { type: "group" as const, id: "anna" } },
    { ...grant, subject: { type: "user" as const, id: "vera" } },
    { ...grant, serviceId: "ledger" },
    { ...grant, startsAt: utc("08") },
    { ...grant, expiresAt: utc("18") },
    { id: grant.id, subject: grant.subject, serviceId: grant.serviceId },
  ])("не переносит отзыв на другую выдачу %j", async (permission) => {
    renderApp();
    await applyImport(exportConfig({ ...seedConfig, permissions: [revoked] }));
    const file = exportConfig({
      ...seedConfig,
      groups: [...seedConfig.groups, { id: "anna", name: "Студия" }],
      permissions: [permission],
    });
    await applyImport(file);
    expect(JSON.parse(download())).toEqual(JSON.parse(file));
  });

  it.each([
    ["12", "14", "12"],
    ["12", "11", "11"],
    ["12", "12", "12"],
    ["08", "18", "08"],
  ])("выбирает ранний отзыв из %s и %s", async (local, file, expected) => {
    renderApp();
    const config = (hour: string) =>
      exportConfig({ ...seedConfig, permissions: [{ ...grant, revokedAt: utc(hour) }] });
    await applyImport(config(local));
    await upload(config(file));
    const preview = within(await screen.findByTestId("import-preview"));
    const row = expected !== file ? "kept" : "changed";
    expect(preview.queryAllByRole("listitem")).toEqual(
      local === file ? [] : [preview.getByTestId(`import-preview-${row}-p6`)],
    );
    await confirmImport();
    expect(JSON.parse(download())).toEqual(JSON.parse(config(expected)));
    expect(screen.getByTestId("import-status").textContent).toBe(
      expected === file
        ? "Конфигурация заменена"
        : "Конфигурация заменена. Сохранены местные отзывы (1) — p6",
    );
  });

  it("теряет местный отзыв после импорта без этой записи", async () => {
    renderApp();
    await applyImport(exportConfig({ ...seedConfig, permissions: [revoked] }));
    await applyImport(exportConfig(seedConfig));
    expect(JSON.parse(download()).permissions).toEqual(seedConfig.permissions);
    await applyImport(exportConfig({ ...seedConfig, permissions: [grant] }));
    expect(JSON.parse(download()).permissions).toEqual([grant]);
  });

  it("сохраняет независимый источник при двух местных отзывах", async () => {
    vi.stubEnv("TZ", "UTC");
    renderApp();
    const group = { ...grant, id: "p7", subject: { type: "group" as const, id: "accounting" } };
    const independent = { id: "p8", subject: group.subject, serviceId: grant.serviceId };
    await applyImport(
      exportConfig({ ...seedConfig, permissions: [{ ...group, revokedAt: utc("11") }, revoked] }),
    );
    const file = { ...seedConfig, permissions: [grant, group, independent] };
    await applyImport(exportConfig(file));
    expect(screen.getByTestId("import-status").textContent).toBe(
      "Конфигурация заменена. Сохранены местные отзывы (2) — p6, p7",
    );
    expect(JSON.parse(download()).permissions).toEqual([
      revoked,
      { ...group, revokedAt: utc("11") },
      independent,
    ]);
    await pickAccess("Анна Белова", "Репозиторий");
    expect(evaluate("13:00")).toHaveTextContent("Доступ есть");
    expect(within(screen.getByTestId("access-sources")).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByTestId("access-sources")).toHaveTextContent("Бухгалтерия");
  });

  it("отклоняет весь файл с ошибкой и сохраняет местный отзыв", async () => {
    renderApp();
    await applyImport(exportConfig({ ...seedConfig, permissions: [revoked] }));
    const before = download();
    const saved = localStorage.getItem(STORAGE_KEY);
    expect(saved).toBe(before);
    await upload(
      exportConfig({
        ...seedConfig,
        permissions: [grant, { ...seedConfig.permissions[0], serviceId: "missing" }],
      }),
    );
    expect(await screen.findByTestId("import-error")).toHaveTextContent("missing");
    expect(screen.queryByTestId("import-status")).not.toBeInTheDocument();
    expect(download()).toBe(before);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(saved);
  });

  const imported = {
    ...seedConfig,
    permissions: [seedConfig.permissions[4]],
  };

  it("заменяет конфигурацию целиком и сохраняет её в браузере", async () => {
    renderApp();
    await applyImport(exportConfig(imported));

    const items = screen.getAllByTestId(/^permission-item-/);
    expect(items).toHaveLength(1);
    expect(within(items[0]).getByText(/Поддержка/)).toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(exportConfig(imported));
  });

  it("отвергает некорректный файл, показывает причину и не меняет конфигурацию", async () => {
    renderApp();
    const broken = JSON.parse(exportConfig(seedConfig));
    broken.permissions[0].serviceId = "vault";
    await upload(JSON.stringify(broken));

    expect(await screen.findByTestId("import-error")).toHaveTextContent(
      "permissions[0]: нет сервиса «vault»",
    );
    expect(screen.queryByTestId("import-preview")).not.toBeInTheDocument();
    expect(screen.getAllByTestId(/^permission-item-/)).toHaveLength(seedConfig.permissions.length);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("после ошибки следующий корректный файл принимается и сообщение об ошибке уходит", async () => {
    renderApp();
    await upload("{oops");
    await screen.findByTestId("import-error");
    await upload(exportConfig(imported));
    await screen.findByTestId("import-preview");
    expect(screen.queryByTestId("import-error")).not.toBeInTheDocument();
    expect(screen.queryByTestId("import-status")).not.toBeInTheDocument();
    await confirmImport();
  });

  it("оставляет экран и сохранённую конфигурацию прежними при ошибке срока", async () => {
    renderApp();
    await applyImport(exportConfig(imported));
    const saved = localStorage.getItem(STORAGE_KEY);
    const broken = {
      ...seedConfig,
      permissions: [
        seedConfig.permissions[0],
        { ...seedConfig.permissions[1], startsAt: "2026-03-01T09:00:00.000Z" },
      ],
    };

    await upload(exportConfig(broken));

    expect(await screen.findByTestId("import-error")).toHaveTextContent("permissions[1]");
    expect(screen.getAllByTestId(/^permission-item-/)).toEqual([
      screen.getByTestId("permission-item-p5"),
    ]);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(saved);
  });

  it("вычисляет те же источники на разных датах для старого файла", async () => {
    renderApp();
    expect(await applyImport(exportConfig(imported))).toHaveTextContent("Конфигурация заменена");
    await pickAccess("Борис Каримов", "Почта");

    const time = screen.getByTestId("evaluation-time");
    for (const value of ["2020-03-01T09:00", "2040-03-01T09:00"]) {
      fireEvent.change(time, { target: { value } });
      expect(screen.getByTestId("access-result")).toHaveTextContent("Доступ есть");
      expect(within(screen.getByTestId("access-sources")).getByRole("listitem")).toHaveTextContent(
        "Группа «Поддержка»",
      );
    }
  });

  it("сохраняет границы при перезагрузке и пересчитывает доступ по введённой минуте", async () => {
    const { unmount } = renderApp();
    const start = new Date("2026-03-01T09:00").toISOString();
    const end = new Date("2026-03-01T18:00").toISOString();
    await applyImport(
      exportConfig({
        ...imported,
        permissions: [{ ...seedConfig.permissions[4], startsAt: start, expiresAt: end }],
      }),
    );
    unmount();
    renderApp();
    await pickAccess("Борис Каримов", "Почта");

    const time = screen.getByTestId("evaluation-time");
    fireEvent.change(time, { target: { value: "2026-03-01T09:00" } });
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступ есть");
    expect(screen.getByTestId("access-sources")).toHaveTextContent("Группа «Поддержка»");

    fireEvent.change(time, { target: { value: "2026-03-01T18:00" } });
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступа нет");
    expect(screen.queryByTestId("access-sources")).not.toBeInTheDocument();

    fireEvent.change(time, { target: { value: "" } });
    expect(screen.getByTestId("access-result")).toHaveTextContent("Укажите момент проверки");
  });

  it.each([
    [
      "UTC",
      "1890-03-01T08:06:32.000Z",
      "1890-03-01T17:06:32.000Z",
      "1890-03-01 08:06:32",
      "1890-03-01T08:06",
      "1890-03-01T08:07",
    ],
    [
      "Europe/Berlin",
      "2026-10-25T01:15:00.000Z",
      "2026-10-25T02:30:00.000Z",
      "2026-10-25 02:15 (UTC+01:00)",
      "2026-10-25T02:15",
      "2026-10-25T03:00",
    ],
  ])(
    "показывает точную локальную границу разрешения в зоне %s",
    async (zone, startsAt, expiresAt, displayedStart, before, inside) => {
      vi.stubEnv("TZ", zone);
      renderApp();
      await applyImport(
        exportConfig({
          ...imported,
          permissions: [{ ...seedConfig.permissions[4], startsAt, expiresAt }],
        }),
      );
      await pickAccess("Борис Каримов", "Почта");

      expect(screen.getByTestId("permission-item-p5")).toHaveTextContent(displayedStart);
      const time = screen.getByTestId("evaluation-time");
      fireEvent.change(time, { target: { value: before } });
      expect(screen.getByTestId("access-result")).toHaveTextContent("Доступа нет");

      fireEvent.change(time, { target: { value: inside } });
      expect(screen.getByTestId("access-sources")).toHaveTextContent(displayedStart);
    },
  );
});

describe("экспорт конфигурации", () => {
  it("отдаёт текущую конфигурацию для скачивания в формате файла импорта", async () => {
    renderApp();
    await userEvent.setup().click(screen.getByTestId("permission-remove-p5"));

    const href = screen.getByTestId("export-link").getAttribute("href") ?? "";
    const expected = {
      ...seedConfig,
      permissions: seedConfig.permissions.slice(0, 4),
    };
    expect(decodeURIComponent(href)).toBe(
      `data:application/json;charset=utf-8,${exportConfig(expected)}`,
    );
    expect(screen.getByTestId("export-link")).toHaveAttribute(
      "download",
      "access-policy-config.json",
    );
  });
});
