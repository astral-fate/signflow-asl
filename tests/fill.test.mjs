import test from "node:test"; import assert from "node:assert/strict"; import { choose, day, time, count, fit, tell, question, digits } from "../extension/answer.js";
const DAYS = ["Tuesday evening", "Saturday morning"], now = new Date(2026, 11, 30);
test("form answers: numbers in words become digits", () => { for (const [a, b] of [["twenty five people", "25 people"], ["March third", "march 3"], ["two or three", "2 or 3"], ["twenty-first", "21"], ["I want twenty bowls", "i want 20 bowls"]]) assert.equal(digits(a), b); });
test("form answers: a signed answer picks one option, or none if unsure", () => {
  assert.equal(choose(DAYS, "Tuesday evening."), 0); assert.equal(choose(DAYS, "I would like Saturday."), 1); assert.equal(choose(DAYS, "I can come on Tuesday evening, please."), 0);
  for (const t of ["Not Saturday morning.", "I can't do Saturday.", "Tuesday evening or Saturday morning", "I like pottery."]) assert.equal(choose(DAYS, t), null, t);
  assert.equal(choose(["Yes", "No"], "Yes, I need one."), 0); assert.equal(choose(["Yes", "No"], "No, thank you."), 1); assert.equal(choose(["Yes", "No"], "I don't need one."), null); assert.equal(choose(["Beginner", "No experience"], "I have no experience."), 1); assert.equal(choose(["1", "2", "10"], "Ten."), 2); assert.equal(choose(["New York", "York"], "I live in New York."), 0);
});
test("form answers: dates, times and numbers", () => {
  assert.equal(day("I can start on March 3.", now), "2027-03-03"); assert.equal(day("December 31", now), "2026-12-31"); assert.equal(day("the third of March 2028", now), "2028-03-03"); assert.equal(day("January twenty first", now), "2027-01-21");
  for (const t of ["February 30", "Next Tuesday", "Not March 3", "March 3 or March 5", "3/5"]) assert.equal(day(t, now), null, t);
  assert.equal(time("6:30 p.m."), "18:30"); assert.equal(time("twelve a.m."), "00:00"); assert.equal(time("At noon."), "12:00"); assert.equal(time("6:30"), null); assert.equal(time("13 pm"), null);
  assert.equal(count("Two people."), "2"); assert.equal(count("1,200"), "1200"); assert.equal(count("Two or three"), null); assert.equal(count("Not two"), null);
});
test("form answers: words are never changed, and the value can be read back", () => {
  assert.equal(fit({ kind: "text" }, "I do not want to use the wheel."), "I do not want to use the wheel."); assert.equal(fit({ kind: "check" }, "Yes"), true); assert.equal(fit({ kind: "check" }, "Maybe"), null);
  assert.equal(tell({ kind: "date" }, "2027-03-03"), "Wednesday, March 3, 2027"); assert.equal(tell({ kind: "time" }, "18:30"), "6:30 PM"); assert.equal(tell({ kind: "choice", options: DAYS }, 0), "Tuesday evening"); assert.equal(question({ kind: "choice", label: "Which day?", options: DAYS }), "Which day? Tuesday evening, or Saturday morning?");
});
