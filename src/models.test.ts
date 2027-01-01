import { expect, test, vi } from "vitest";
import type { Model } from "./api";

vi.mock("./api", () => ({ api: {} }));
const { choose, modelName } = await import("./models");

const model = (id: string, is_default: boolean, efforts = ["low", "high"]): Model => ({ id, name: id.toUpperCase(), efforts, default_effort: "", is_default });
const newest = model("new", true), old = model("old", false, ["low"]), list = [newest, old];

test("the default model keeps following the program", () => {
  expect(choose("codex", newest, "high")).toEqual({ name: "codex", model: "", effort: "high" });
  expect(modelName({ name: "codex", model: "", effort: "" }, list)).toBe("NEW");
});

test("an effort that the model doesn't have is dropped", () => {
  expect(choose("codex", old, "high")).toEqual({ name: "codex", model: "old", effort: "" });
});

test("a model that is no longer listed still shows its id", () => {
  expect(modelName({ name: "codex", model: "gone", effort: "" }, list)).toBe("gone");
  expect(modelName({ name: "codex", model: "", effort: "" }, [])).toBe("");
});
