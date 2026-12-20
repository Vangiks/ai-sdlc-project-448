import { expect, it } from "vitest";
import { usersForGroup } from "./index";
import type { User } from "./index";

const users: User[] = [
  { id: "guest", name: "Ольга", groupIds: [] },
  { id: "lead", name: "Алексей", groupIds: ["support", "north"] },
  { id: "admin", name: "Иван", groupIds: ["support"] },
  { id: "member", name: "Елена", groupIds: ["north"] },
];

it("отбирает участников группы с сохранением порядка", () => {
  expect(usersForGroup(users, "north").map(({ id }) => id)).toEqual(["lead", "member"]);
});
