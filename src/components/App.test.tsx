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
  await userEvent.setup().upload(screen.getByTestId("import-input"), file);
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
});
