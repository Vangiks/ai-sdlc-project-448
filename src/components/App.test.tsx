import { MantineProvider } from "@mantine/core";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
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
});

describe("экран расчёта доступа", () => {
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
