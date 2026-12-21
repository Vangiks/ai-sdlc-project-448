import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { exportConfig } from "../app/config-file";
import { seedConfig } from "../app/seed";
import { App } from "./App";

const renderApp = () =>
  render(
    <MantineProvider>
      <App />
    </MantineProvider>,
  );

const pick = async (user: string, service: string) => {
  const events = userEvent.setup();
  await events.selectOptions(screen.getByTestId("user-select"), user);
  await events.selectOptions(screen.getByTestId("service-select"), service);
};

const importConfig = async (config: typeof seedConfig) => {
  const file = new File([exportConfig(config)], "config.json", { type: "application/json" });
  const events = userEvent.setup();
  await events.upload(screen.getByTestId("import-input"), file);
  await events.click(await screen.findByTestId("import-confirm"));
  await screen.findByTestId("import-status");
};

describe("фильтр сотрудников", () => {
  it("при открытии показывает все группы и всех сотрудников", () => {
    renderApp();

    const groupFilter = screen.getByTestId<HTMLSelectElement>("group-filter");
    expect(groupFilter).toHaveValue("");
    expect(Array.from(groupFilter.options, ({ value, text }) => [value, text])).toEqual([
      ["", "Все группы"],
      ["accounting", "Бухгалтерия"],
      ["development", "Разработка"],
      ["support", "Поддержка"],
    ]);
    const users = screen.getByTestId<HTMLSelectElement>("user-select");
    expect(Array.from(users.options, ({ text }) => text)).toEqual([
      "Не выбран",
      "Анна Белова",
      "Борис Каримов",
      "Вера Лисицына",
    ]);
  });

  it("показывает участников группы и возвращает всех сотрудников", async () => {
    renderApp();
    const events = userEvent.setup();
    const groupFilter = screen.getByTestId("group-filter");
    const users = screen.getByTestId<HTMLSelectElement>("user-select");

    await events.selectOptions(groupFilter, "Бухгалтерия");
    expect(Array.from(users.options, ({ text }) => text)).toEqual(["Не выбран", "Анна Белова"]);

    await events.selectOptions(groupFilter, "Все группы");
    expect(Array.from(users.options, ({ text }) => text)).toEqual([
      "Не выбран",
      "Анна Белова",
      "Борис Каримов",
      "Вера Лисицына",
    ]);
  });

  it("сохраняет выбор Анны и оба источника доступа при выборе её группы", async () => {
    renderApp();
    await pick("Анна Белова", "Учёт");
    const result = screen.getByTestId("access-result");
    const sources = () =>
      Array.from(screen.getByTestId("access-sources").children, ({ textContent }) => textContent);
    const expectedSources = ["Прямое разрешение", "Группа «Бухгалтерия»"];

    expect(result).toHaveTextContent("Доступ есть");
    expect(sources()).toEqual(expectedSources);

    await userEvent.setup().selectOptions(screen.getByTestId("group-filter"), "Бухгалтерия");

    expect(screen.getByTestId("user-select")).toHaveValue("anna");
    expect(screen.getByTestId("service-select")).toHaveValue("ledger");
    expect(result).toHaveTextContent("Доступ есть");
    expect(sources()).toEqual(expectedSources);
  });

  it("сбрасывает исключённого сотрудника и не выбирает его при возврате ко всем группам", async () => {
    renderApp();
    const events = userEvent.setup();
    const groups = screen.getByTestId("group-filter");
    const users = screen.getByTestId<HTMLSelectElement>("user-select");
    const result = screen.getByTestId("access-result");

    await events.selectOptions(groups, "Бухгалтерия");
    await pick("Анна Белова", "Учёт");
    expect(result).toHaveTextContent("Доступ есть");

    await events.selectOptions(groups, "Поддержка");
    expect(Array.from(users.options, ({ text }) => text)).toEqual(["Не выбран", "Борис Каримов"]);
    expect(users).toHaveValue("");
    expect(result).toHaveTextContent("Выберите сотрудника и сервис");
    expect(screen.queryByTestId("access-sources")).not.toBeInTheDocument();

    await events.selectOptions(groups, "Все группы");
    expect(users).toHaveValue("");
    expect(Array.from(users.options, ({ text }) => text)).toContain("Анна Белова");
    expect(result).toHaveTextContent("Выберите сотрудника и сервис");
  });

  it("сбрасывает выбор сотрудника при потере членства после импорта", async () => {
    renderApp();
    const groups = screen.getByTestId("group-filter");
    const users = screen.getByTestId("user-select");
    const events = userEvent.setup();
    await events.selectOptions(groups, "Бухгалтерия");
    await pick("Анна Белова", "Учёт");

    const config = structuredClone(seedConfig);
    config.users[0].groupIds = [];
    await importConfig(config);

    expect(groups).toHaveValue("accounting");
    expect(users).toHaveValue("");
    expect(screen.getByTestId("access-result")).toHaveTextContent("Выберите сотрудника и сервис");
    expect(screen.queryByTestId("access-sources")).not.toBeInTheDocument();

    await events.selectOptions(groups, "Все группы");
    expect(users).toHaveValue("");
  });

  it("показывает всех сотрудников после импорта без выбранной группы", async () => {
    renderApp();
    const groups = screen.getByTestId("group-filter");
    const users = screen.getByTestId<HTMLSelectElement>("user-select");
    await userEvent.setup().selectOptions(groups, "Бухгалтерия");
    await pick("Анна Белова", "Учёт");

    const config = structuredClone(seedConfig);
    config.groups = config.groups.filter(({ id }) => id !== "accounting");
    config.users[0].groupIds = [];
    config.permissions = config.permissions.filter(({ id }) => id !== "p2");
    await importConfig(config);

    expect(groups).toHaveValue("");
    expect(Array.from(users.options, ({ text }) => text)).toEqual([
      "Не выбран",
      "Анна Белова",
      "Борис Каримов",
      "Вера Лисицына",
    ]);
    expect(users).toHaveValue("anna");
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступ есть");

    await importConfig(seedConfig);
    await within(groups).findByRole("option", { name: "Бухгалтерия" });
    expect(groups).toHaveValue("");
  });
});

describe("экран расчёта доступа", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("показывает текущую локальную минуту по умолчанию", () => {
    vi.setSystemTime(new Date(2026, 2, 1, 9, 15, 59, 999));
    renderApp();

    expect(screen.getByTestId("evaluation-time")).toHaveAttribute("type", "datetime-local");
    expect(screen.getByTestId("evaluation-time")).toHaveValue("2026-03-01T09:15");
  });

  it("берёт текущее вхождение повторившейся минуты при открытии и первое при новом вводе", async () => {
    vi.stubEnv("TZ", "Europe/Berlin");
    vi.setSystemTime(new Date("2026-10-25T01:30:45Z"));
    renderApp();
    await importConfig({
      ...seedConfig,
      permissions: [
        {
          ...seedConfig.permissions[2],
          startsAt: "2026-10-25T01:00:00.000Z",
          expiresAt: "2026-10-25T02:00:00.000Z",
        },
      ],
    });
    await pick("Борис Каримов", "Репозиторий");

    const time = screen.getByTestId("evaluation-time");
    expect(time).toHaveValue("2026-10-25T02:30");
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступ есть");

    fireEvent.change(time, { target: { value: "" } });
    fireEvent.change(time, { target: { value: "2026-10-25T02:30" } });
    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступа нет");

    fireEvent.change(time, { target: { value: "2026-03-29T02:30" } });
    expect(screen.getByTestId("access-result")).toHaveTextContent("Укажите момент проверки");
  });

  it("предлагает выбрать сотрудника и сервис до расчёта", () => {
    renderApp();

    expect(screen.getByTestId("access-result")).toHaveTextContent("Выберите сотрудника и сервис");
  });

  it("показывает доступ по прямому разрешению", async () => {
    renderApp();
    await pick("Борис Каримов", "Репозиторий");

    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступ есть");
    expect(screen.getByTestId("access-sources")).toHaveTextContent("Прямое разрешение");
  });

  it("показывает доступ по разрешению группы", async () => {
    renderApp();
    await pick("Вера Лисицына", "Репозиторий");

    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступ есть");
    expect(screen.getByTestId("access-sources")).toHaveTextContent("Группа «Разработка»");
  });

  it("показывает прямой и групповой источники вместе", async () => {
    renderApp();
    await pick("Анна Белова", "Учёт");

    expect(screen.getByTestId("access-sources")).toHaveTextContent("Прямое разрешение");
    expect(screen.getByTestId("access-sources")).toHaveTextContent("Группа «Бухгалтерия»");
  });

  it("сообщает об отсутствии доступа", async () => {
    renderApp();
    await pick("Вера Лисицына", "Учёт");

    expect(screen.getByTestId("access-result")).toHaveTextContent("Доступа нет");
    expect(screen.queryByTestId("access-sources")).not.toBeInTheDocument();
  });

  it("согласует объяснение и действующие источники на границах интервала и отзыва", async () => {
    const utc = (time: string) => new Date(`2026-03-02T${time}`).toISOString();
    renderApp();
    await importConfig({
      ...seedConfig,
      permissions: [
        { ...seedConfig.permissions[1], startsAt: utc("09:00"), expiresAt: utc("18:00") },
        {
          ...seedConfig.permissions[0],
          startsAt: utc("10:00"),
          expiresAt: utc("17:00"),
          revokedAt: utc("12:00"),
        },
        ...seedConfig.permissions.slice(2),
      ],
    });
    await pick("Анна Белова", "Учёт");
    const time = screen.getByTestId("evaluation-time");
    const explanation = within(screen.getByTestId("access-explanation"));
    const direct = /Прямое разрешение/;
    const group = /Группа «Бухгалтерия»/;
    const labels: Record<string, string> = {
      active: "действует",
      pending: "ещё не началось",
      expired: "истекло",
      revoked: "отозвано (2026-03-02 12:00)",
    };
    const cases = [
      { at: "08:59", statuses: ["pending", "pending"], sources: [] },
      { at: "09:00", statuses: ["pending", "active"], sources: [group] },
      { at: "10:00", statuses: ["active", "active"], sources: [direct, group] },
      { at: "11:59", statuses: ["active", "active"], sources: [direct, group] },
      { at: "12:00", statuses: ["revoked", "active"], sources: [group] },
      { at: "17:00", statuses: ["expired", "active"], sources: [group] },
      { at: "18:00", statuses: ["expired", "expired"], sources: [] },
    ];

    for (const { at, statuses, sources } of cases) {
      fireEvent.change(time, { target: { value: `2026-03-02T${at}` } });
      const rows = explanation.getAllByRole("listitem");
      expect(rows.map((row) => row.getAttribute("data-testid"))).toEqual([
        "explanation-item-p1",
        "explanation-item-p2",
      ]);
      expect(rows.map((row) => row.getAttribute("data-status"))).toEqual(statuses);
      expect(rows[0]).toHaveTextContent(direct);
      expect(rows[1]).toHaveTextContent(group);
      expect(rows[0]).toHaveTextContent(labels[statuses[0]]);
      expect(rows[1]).toHaveTextContent(labels[statuses[1]]);
      const list = screen.queryByTestId("access-sources");
      const items = list ? within(list).getAllByRole("listitem") : [];
      expect(items.map((item) => item.textContent)).toEqual(
        sources.map((source) => expect.stringMatching(source)),
      );
      const active = rows.filter((row) => row.getAttribute("data-status") === "active");
      expect(items).toHaveLength(active.length);
      expect(screen.getByTestId("access-result")).toHaveTextContent(
        active.length > 0 ? /^Доступ есть$/ : /^Доступа нет$/,
      );
    }
  });

  it("объясняет разрешения всех групп сотрудника и учитывает ранний отзыв", async () => {
    const utc = (time: string) => new Date(`2026-03-02T${time}`).toISOString();
    const interval = { startsAt: utc("09:00"), expiresAt: utc("18:00") };
    renderApp();
    await importConfig({
      ...seedConfig,
      users: [
        { ...seedConfig.users[0], groupIds: ["accounting", "support"] },
        ...seedConfig.users.slice(1),
      ],
      permissions: [
        {
          ...seedConfig.permissions[4],
          ...interval,
          serviceId: "ledger",
          revokedAt: utc("08:30"),
        },
        { ...seedConfig.permissions[1], ...interval, revokedAt: utc("18:00") },
      ],
    });
    await userEvent.setup().selectOptions(screen.getByTestId("group-filter"), "accounting");
    await pick("Анна Белова", "Учёт");
    const explanation = within(screen.getByTestId("access-explanation"));
    const time = screen.getByTestId("evaluation-time");

    for (const [at, support, accounting] of [
      ["08:29", "pending", "pending"],
      ["08:30", "revoked", "pending"],
      ["09:00", "revoked", "active"],
      ["18:00", "expired", "expired"],
    ]) {
      fireEvent.change(time, { target: { value: `2026-03-02T${at}` } });
      const rows = explanation.getAllByRole("listitem");
      expect(rows).toEqual([
        explanation.getByTestId("explanation-item-p5"),
        explanation.getByTestId("explanation-item-p2"),
      ]);
      expect(rows[0]).toHaveAttribute("data-status", support);
      expect(rows[1]).toHaveAttribute("data-status", accounting);
    }
    expect(explanation.getByTestId("explanation-item-p5")).toHaveTextContent(
      /Группа «Поддержка».*истекло.*отзыв с 2026-03-02 08:30/i,
    );
  });

  it("объясняет пустую пару и сбрасывает выбор, когда импорт удаляет выбранную запись", async () => {
    renderApp();
    expect(screen.queryByTestId("access-explanation")).not.toBeInTheDocument();

    const users = screen.getByTestId("user-select");
    const services = screen.getByTestId("service-select");
    const time = screen.getByTestId("evaluation-time");
    const events = userEvent.setup();
    await events.selectOptions(services, "ledger");
    expect(screen.queryByTestId("access-explanation")).not.toBeInTheDocument();

    await events.selectOptions(users, "vera");
    const explanation = screen.getByTestId("access-explanation");
    expect(explanation).toHaveTextContent("Разрешений для этой пары нет");
    expect(within(explanation).queryAllByRole("listitem")).toHaveLength(0);

    await events.selectOptions(users, "anna");
    expect(within(explanation).getAllByRole("listitem")).toHaveLength(2);
    fireEvent.change(time, { target: { value: "" } });
    expect(screen.getAllByText("Укажите момент проверки")).toHaveLength(1);
    expect(explanation).toHaveAccessibleDescription("Укажите момент проверки");
    expect(within(explanation).queryAllByRole("listitem")).toHaveLength(0);
    expect(screen.queryByTestId("access-sources")).not.toBeInTheDocument();

    await importConfig({
      ...seedConfig,
      services: seedConfig.services.filter(({ id }) => id !== "ledger"),
      permissions: seedConfig.permissions.filter(({ serviceId }) => serviceId !== "ledger"),
    });
    expect(services).toHaveValue("");
    expect(screen.queryByTestId("access-explanation")).not.toBeInTheDocument();

    await events.selectOptions(services, "mail");
    await importConfig({
      ...seedConfig,
      users: seedConfig.users.filter(({ id }) => id !== "anna"),
      permissions: seedConfig.permissions.filter(({ id }) => id !== "p1"),
    });
    expect(users).toHaveValue("");
    expect(screen.queryByTestId("access-explanation")).not.toBeInTheDocument();

    await importConfig(seedConfig);
    expect(users).toHaveValue("");
    expect(services).toHaveValue("mail");
  });

  it("после импорта постоянных разрешений показывает их действующими на разные даты", async () => {
    renderApp();
    await importConfig(seedConfig);
    await pick("Анна Белова", "Учёт");
    const explanation = within(screen.getByTestId("access-explanation"));
    const time = screen.getByTestId("evaluation-time");
    for (const at of ["2020-01-01T00:00", "2040-01-01T00:00"]) {
      fireEvent.change(time, { target: { value: at } });
      for (const id of ["p1", "p2"]) {
        const row = explanation.getByTestId(`explanation-item-${id}`);
        expect(row).toHaveAttribute("data-status", "active");
        expect(row).toHaveTextContent(/действует/i);
      }
      expect(within(screen.getByTestId("access-sources")).getAllByRole("listitem")).toHaveLength(2);
    }
  });
});
