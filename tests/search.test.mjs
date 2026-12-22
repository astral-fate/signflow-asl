import test from "node:test"; import assert from "node:assert/strict"; import { rank } from "../app/public/search.js";
const M = [["a", 0, [1, 0]], ["a", 9, [0.8, 0.6]], ["b", 0, [0.6, 0.8]], ["c", 0, [0, 1]], ["d", 0, [-1, 0]]].map(([video, start, vector]) => ({ video, start, vector }));
test("one best moment per video, best first", () => assert.deepEqual(rank([0.8, 0.6], M).map(r => [r.video, r.start]), [["a", 9], ["b", 0], ["c", 0]]));
test("each video carries its best moments, best first", () => { const [a] = rank([0.8, 0.6], M); assert.deepEqual(a.inside.map(m => m.start), [9, 0]); assert.equal(rank([0.8, 0.6], M, { within: 1 })[0].inside.length, 1); });
test("nothing close gives no match, not the least bad one", () => assert.deepEqual(rank([0, -1], M, { floor: 0.5 }), []));
test("an empty library gives no match", () => assert.deepEqual(rank([1, 0], []), []));
