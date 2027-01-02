import { expect, test, vi } from "vitest";

const api = { findUpdate: vi.fn(), installUpdate: vi.fn() };
vi.mock("./api", () => ({ api }));
const { findUpdate, getUpdate, installUpdate } = await import("./update");

test("a version that is ready stays ready when a later look or the install fails", async () => {
  api.findUpdate.mockResolvedValueOnce(null);
  await findUpdate();
  expect(getUpdate()).toMatchObject({ ready: "", problem: "" });
  await installUpdate();
  expect(api.installUpdate).not.toHaveBeenCalled();

  api.findUpdate.mockResolvedValueOnce("0.3.0");
  await Promise.all([findUpdate(), findUpdate()]);
  expect(api.findUpdate).toHaveBeenCalledTimes(2);
  await findUpdate(60_000);
  expect(api.findUpdate).toHaveBeenCalledTimes(2);

  api.findUpdate.mockRejectedValueOnce(new Error("offline"));
  await findUpdate();
  expect(getUpdate()).toMatchObject({ ready: "0.3.0", problem: "look", looking: false });

  api.installUpdate.mockRejectedValueOnce(new Error("no room"));
  await installUpdate();
  expect(getUpdate()).toMatchObject({ ready: "0.3.0", problem: "install", installing: false });
});
