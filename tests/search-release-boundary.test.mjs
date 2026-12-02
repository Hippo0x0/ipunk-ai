import test from "node:test";
import assert from "node:assert/strict";
import { searchReleaseBoundary } from "../scripts/search-release-boundary.mjs";

test("maps the recorded Worker release to the correct Search Console date", () => {
  const r = searchReleaseBoundary("2026-11-28T02:38:49.865Z");
  assert.equal(r.release_date, "2026-11-27");
  assert.equal(r.release_local_time, "18:38:49");
  assert.equal(r.first_full_post_release_date, "2026-11-28");
  assert.deepEqual(searchReleaseBoundary("2026-11-27T18:38:49.865-08:00"), r);
});

test("uses Pacific calendar days over both DST transitions and a year boundary", () => {
  for (const timestamp of ["2026-03-08T09:30:00Z", "2026-03-08T10:30:00Z"]) {
    assert.equal(searchReleaseBoundary(timestamp).first_full_post_release_date, "2026-03-09");
  }
  for (const timestamp of ["2026-11-01T08:30:00Z", "2026-11-01T09:30:00Z"]) {
    assert.equal(searchReleaseBoundary(timestamp).first_full_post_release_date, "2026-11-02");
  }
  assert.equal(searchReleaseBoundary("2026-01-01T07:59:59Z").first_full_post_release_date, "2026-01-01");
});

test("rejects ambiguous timestamps instead of using the runner timezone", () => {
  for (const value of [undefined, "2026-11-28", "2026-11-28T02:38:49", "invalidZ"]) {
    assert.throws(() => searchReleaseBoundary(value));
  }
});
