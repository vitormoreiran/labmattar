import { test } from "node:test";
import assert from "node:assert/strict";
import { motionProjects } from "../src/motion-catalog.mjs";
import { reviewFromLink } from "../src/review-projects.mjs";
import { compileProject } from "../src/timeline.mjs";
test("all nine gallery links open their matching project; approval is explicit", () => {
  const entries = motionProjects();
  assert.equal(entries.length, 9);
  assert.equal(entries.filter((x) => x.status === "approved").length, 8);
  assert.equal(entries.filter((x) => x.status === "review").length, 1);
  assert.equal(entries.filter((x) => x.group === "transicoes").length, 4);
  assert.equal(entries.find((x) => x.id === "retorno-m").status, "review");
  for (const entry of entries) {
    const project = reviewFromLink("?roteiro=" + entry.id);
    assert.equal(project.name, entry.project.name);
    assert.ok(Math.abs(compileProject(project).duration - entry.duration) < 1e-8);
  }
  assert.equal(reviewFromLink("?roteiro=desconhecido"), null);
});
