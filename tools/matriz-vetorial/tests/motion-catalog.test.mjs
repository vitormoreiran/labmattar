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
  for (const entry of entries) {
    const project = reviewFromLink("?roteiro=" + entry.id);
    assert.equal(project.name, entry.project.name);
    assert.ok(Math.abs(compileProject(project).duration - entry.duration) < 1e-8);
  }
  assert.equal(reviewFromLink("?roteiro=desconhecido"), null);
});

test("simultaneous cut holds all six letters at the profile without morphing", () => {
  const e=motionProjects().find(x=>x.id==="corte-simultaneo");
  const compiled=compileProject(e.project);
  assert.equal(compiled.tracks.length,6);
  for(const t of compiled.tracks){
    const segment=t.segments.find(s=>s.start<=e.cut&&e.cut<s.end);
    assert.equal(segment.type,"hold");
    assert.equal(segment.from.angle,90);
    assert.equal(t.warnings.length,0);
    assert.equal(t.endPose.angle,0);
  }
});
