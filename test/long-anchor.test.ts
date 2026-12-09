import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { FeatureInvocationContext } from "openclaw/plugin-sdk/feature-plugin";
import { DocumentStore } from "../src/store.js";
import { createHandlers } from "../src/service.js";

const human = {
  source: "session-action",
  action: { sessionKey: "session-one", client: { scopes: ["operator.write"] } },
} as FeatureInvocationContext;
const agent = { source: "tool", tool: { sessionKey: "session-one" } } as FeatureInvocationContext;

async function fixture(t: { after: (fn: () => Promise<void>) => void }) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "collab-anchor-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = new DocumentStore(directory);
  return { handlers: createHandlers(store, () => {}) };
}

test("a long accepted replacement keeps the anchor quote inside the contract limit", async (t) => {
  const { handlers: h } = await fixture(t);
  let document = await h.create({ title: "Draft", markdown: "Hi" }, agent);
  document = await h.comment(
    {
      body: "Expand",
      anchor: { quote: "Hi", prefix: "", suffix: "" },
      revision: document.revision,
    },
    human,
  );
  const after = "x".repeat(4001);
  document = await h.propose(
    {
      before: "Hi",
      after,
      reason: "Longer.",
      revision: document.revision,
      commentId: document.comments[0].id,
    },
    agent,
  );
  document = await h.review(
    { proposalId: document.proposals[0].id, accept: true, revision: document.revision },
    human,
  );
  assert.equal(document.markdown, after);
  assert.equal(document.comments[0].anchor.quote.length, 4000);
  assert.equal(document.comments[0].anchor.quote, "x".repeat(4000));
  assert.equal(document.comments[0].anchor.orphaned, true);
  assert.equal(document.proposals[0].status, "accepted");
});

test("an accepted replacement at the quote limit stays attached", async (t) => {
  const { handlers: h } = await fixture(t);
  let document = await h.create({ title: "Draft", markdown: "Hi" }, agent);
  document = await h.comment(
    {
      body: "Expand",
      anchor: { quote: "Hi", prefix: "", suffix: "" },
      revision: document.revision,
    },
    human,
  );
  const after = "y".repeat(4000);
  document = await h.propose(
    {
      before: "Hi",
      after,
      reason: "Fits.",
      revision: document.revision,
      commentId: document.comments[0].id,
    },
    agent,
  );
  document = await h.review(
    { proposalId: document.proposals[0].id, accept: true, revision: document.revision },
    human,
  );
  assert.equal(document.comments[0].anchor.quote, after);
  assert.equal(document.comments[0].anchor.orphaned, false);
});
