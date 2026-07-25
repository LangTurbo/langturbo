import { expect, test } from "vitest";
import { harness } from "./support/harness.ts";

const h = harness();

test("health reports readiness", async () => {
  const response = await h.api.inject({ method: "GET", url: "/health" });

  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({ status: "ok" });
});
