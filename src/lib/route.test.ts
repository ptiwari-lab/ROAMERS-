// Unit tests for the in-memory route logic used by the demo trip.
// Run: npm run test:route   (Node's built-in TypeScript support, no extra deps)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deleteStop, dropStopIds, insertStopAfter, moveStopIds, reorderStops, routeProblems, routeString, setLegMode,
  stayMinutes, formatStay, type Route,
} from "./route.ts";

const base: Route = {
  stops: [
    { id: "delhi", name: "Delhi", location: null, kind: "origin", position: 0, arrivalAt: null, departureAt: null, notes: null },
    { id: "jaipur", name: "Jaipur", location: null, kind: "stop", position: 1, arrivalAt: null, departureAt: null, notes: null },
    { id: "pushkar", name: "Pushkar", location: null, kind: "stop", position: 2, arrivalAt: null, departureAt: null, notes: null },
    { id: "udaipur", name: "Udaipur", location: null, kind: "destination", position: 3, arrivalAt: null, departureAt: null, notes: null },
  ],
  legs: [
    { id: "l1", fromStopId: "delhi", toStopId: "jaipur", travelMode: "train" },
    { id: "l2", fromStopId: "jaipur", toStopId: "pushkar", travelMode: "car" },
    { id: "l3", fromStopId: "pushkar", toStopId: "udaipur", travelMode: "bus" },
  ],
};
const d = (name: string) => ({ name, location: "", arrivalAt: "", departureAt: "", notes: "" });
const legId = (r: Route, a: string, b: string) => r.legs.find((l) => l.fromStopId === a && l.toStopId === b)!.id;

test("sample route is valid", () => {
  assert.deepEqual(routeProblems(base), []);
  assert.equal(routeString(base), "Delhi -train-> Jaipur -car-> Pushkar -bus-> Udaipur");
});

test("scenario: Ajmer, mode change, add, delete, reorder", () => {
  // 2. insert Ajmer between Jaipur and Pushkar
  let r = insertStopAfter(base, "jaipur", d("Ajmer"), "ajmer");
  assert.equal(routeString(r), "Delhi -train-> Jaipur -car-> Ajmer -car-> Pushkar -bus-> Udaipur");
  assert.deepEqual(routeProblems(r), []);
  // 3. change Jaipur → Ajmer
  r = setLegMode(r, legId(r, "jaipur", "ajmer"), "bus");
  assert.equal(routeString(r), "Delhi -train-> Jaipur -bus-> Ajmer -car-> Pushkar -bus-> Udaipur");
  // 1. add a stop right after the origin
  r = insertStopAfter(r, "delhi", d("Neemrana"), "neemrana", "car", "car");
  assert.equal(routeString(r), "Delhi -car-> Neemrana -car-> Jaipur -bus-> Ajmer -car-> Pushkar -bus-> Udaipur");
  assert.deepEqual(routeProblems(r), []);
  // 4. delete a stop
  r = deleteStop(r, "neemrana");
  assert.equal(routeString(r), "Delhi -car-> Jaipur -bus-> Ajmer -car-> Pushkar -bus-> Udaipur");
  assert.deepEqual(routeProblems(r), []);
  // 5. reorder via move and via drag-and-drop
  r = reorderStops(r, moveStopIds(r, "pushkar", "up")!);
  assert.equal(routeString(r), "Delhi -car-> Jaipur -bus-> Pushkar -car-> Ajmer -bus-> Udaipur");
  r = reorderStops(r, dropStopIds(r, "ajmer", "jaipur")!);
  assert.equal(routeString(r).split(" -")[0], "Delhi");
  assert.match(routeString(r), /Delhi -\w+-> Ajmer -\w+-> Jaipur -\w+-> Pushkar -\w+-> Udaipur/);
  assert.deepEqual(routeProblems(r), []);
});

test("endpoints are protected", () => {
  assert.throws(() => deleteStop(base, "delhi"), /can't be removed/);
  assert.throws(() => insertStopAfter(base, "udaipur", d("X"), "x"), /before the destination/);
  assert.throws(() => reorderStops(base, ["jaipur", "delhi", "pushkar", "udaipur"]), /must stay first/);
  assert.equal(moveStopIds(base, "jaipur", "up"), null);
  assert.equal(moveStopIds(base, "pushkar", "down"), null);
  assert.equal(dropStopIds(base, "jaipur", "udaipur"), null);
});

test("validation", () => {
  assert.throws(() => insertStopAfter(base, "jaipur", d("  "), "x"), /name/);
  assert.throws(
    () => insertStopAfter(base, "jaipur", { ...d("X"), arrivalAt: "2027-01-02T10:00:00Z", departureAt: "2027-01-01T10:00:00Z" }, "x"),
    /before arrival/,
  );
  assert.throws(() => reorderStops(base, ["delhi", "jaipur", "jaipur", "udaipur"]), /does not match/);
});

test("stay duration", () => {
  assert.equal(formatStay(stayMinutes("2026-12-04T10:30:00+05:30", "2026-12-06T09:00:00+05:30")), "1 day 22h");
  assert.equal(formatStay(stayMinutes("2026-12-04T10:00:00Z", "2026-12-04T13:30:00Z")), "3h 30m");
  assert.equal(formatStay(stayMinutes(null, "2026-12-04T13:30:00Z")), null);
});
