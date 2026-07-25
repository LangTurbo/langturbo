import { expect, test, vi } from "vitest";
import { defineJob } from "../src/jobs/registry.ts";
import { harness } from "./support/harness.ts";

const h = harness();

/** Waits for a condition the worker satisfies asynchronously. */
async function eventually(check: () => boolean, timeoutMs = 15_000): Promise<void> {
  await vi.waitFor(() => {
    if (!check()) throw new Error("condition not met yet");
  }, { timeout: timeoutMs, interval: 50 });
}

test("a job runs in-process, without waiting on the scheduler", async () => {
  const noted: string[] = [];
  const runtime = await h.jobRuntime({
    "note-something": defineJob({
      run: async (_context, data: { note: string }) => {
        noted.push(data.note);
        return { noted: data.note };
      },
    }),
  });

  const outcome = await runtime.run("note-something", { note: "hello" });

  expect(noted).toEqual(["hello"]);
  expect(outcome).toEqual({ noted: "hello" });
});

test("an unknown job name names the jobs that do exist", async () => {
  const runtime = await h.jobRuntime({
    "sweep-youtube": defineJob({ run: async () => undefined }),
  });

  await expect(runtime.run("not-a-job" as "sweep-youtube")).rejects.toThrow(
    /Unknown job "not-a-job".*sweep-youtube/s,
  );
});

test("a job invoked by hand surfaces its failure to the operator", async () => {
  const runtime = await h.jobRuntime({
    "always-fails": defineJob({
      run: async () => {
        throw new Error("the feed did not resolve");
      },
    }),
  });

  await expect(runtime.run("always-fails")).rejects.toThrow("the feed did not resolve");
});

test("queued work is picked up by a worker", async () => {
  const processed: string[] = [];
  const runtime = await h.jobRuntime({
    "process-feed": defineJob({
      run: async (_context, data: { feed: string }) => {
        processed.push(data.feed);
      },
    }),
  });

  await runtime.work();
  await runtime.enqueue("process-feed", { feed: "https://example.test/feed.xml" });

  await eventually(() => processed.length === 1);
  expect(processed).toEqual(["https://example.test/feed.xml"]);
});

test("a failed job is retried with backoff", async () => {
  let attempts = 0;
  const runtime = await h.jobRuntime({
    "flaky-fetch": defineJob({
      retryLimit: 3,
      run: async () => {
        attempts += 1;
        if (attempts < 2) throw new Error("transient upstream failure");
        return { attempts };
      },
    }),
  });

  await runtime.work();
  await runtime.enqueue("flaky-fetch");

  // The first attempt fails; pg-boss re-queues it and the second succeeds, so
  // a transient failure self-heals without an operator touching it.
  await eventually(() => attempts >= 2);
  expect(attempts).toBe(2);
});

test("work queued before a worker exists survives the wait", async () => {
  // The queue is a table, so a job queued while nothing is consuming — during a
  // deploy, say — is still there when a worker arrives.
  const processed: string[] = [];
  const jobs = {
    "durable-work": defineJob({
      run: async (_context, data: { id: string }) => {
        processed.push(data.id);
      },
    }),
  };

  const enqueuer = await h.jobRuntime(jobs);
  await enqueuer.enqueue("durable-work", { id: "queued-before-any-worker" });
  await enqueuer.stop();

  // A separate runtime, as a restarted process would be.
  const worker = await h.jobRuntime(jobs);
  await worker.work();

  await eventually(() => processed.length === 1);
  expect(processed).toEqual(["queued-before-any-worker"]);
});

test("a scheduled job is registered once however many replicas are working", async () => {
  // An in-process scheduler would fire a Sweep once per replica and double-spend
  // YouTube quota, so the schedule lives in the queue (ADR-0009). Two replicas
  // both registering it must leave one schedule, not two.
  const jobs = {
    "sweep-youtube": defineJob({ schedule: "0 3 * * *", run: async () => undefined }),
  };

  const replicaOne = await h.jobRuntime(jobs);
  const replicaTwo = await h.jobRuntime(jobs);
  await replicaOne.work();
  await replicaTwo.work();

  expect(await replicaOne.schedules()).toEqual([{ name: "sweep-youtube", cron: "0 3 * * *" }]);
});

test("a job run emits structured logs describing what it did", async () => {
  // An operator should be able to see what a run discovered without querying the
  // database.
  const lines: Array<Record<string, unknown>> = [];
  const runtime = await h.jobRuntime(
    {
      "seed-catalogue": defineJob({
        run: async (context) => {
          context.log.info({ feedsSeen: 12, showsCreated: 5 }, "seeded from the dump");
          return { showsCreated: 5 };
        },
      }),
    },
    { collectLogs: lines },
  );

  await runtime.run("seed-catalogue");

  const summary = lines.find((line) => line.msg === "seeded from the dump");
  expect(summary).toMatchObject({ job: "seed-catalogue", feedsSeen: 12, showsCreated: 5 });
  expect(summary?.run).toEqual(expect.any(String));

  const finished = lines.find((line) => line.msg === "job finished");
  expect(finished).toMatchObject({ job: "seed-catalogue", result: { showsCreated: 5 } });
});
