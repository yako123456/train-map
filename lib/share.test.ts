import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMinutes, parseQuery, serializeQuery, type Query } from "./share.ts";

const exists = (id: string) => ["001", "002"].includes(id);

test("時間は 1〜180 の整数だけを受け付ける", () => {
  assert.equal(parseMinutes("1"), 1);
  assert.equal(parseMinutes("180"), 180);
  for (const v of ["", "0", "181", "1.5", "abc", "-3"]) assert.equal(parseMinutes(v), null, v);
});

test("URL の条件を読み取り、書き出すと元に戻る", () => {
  const query: Query = { from: "001", from2: "002", minutes: 30, transfer: 10, lines: "jr" };
  const text = serializeQuery(query);
  assert.deepEqual(parseQuery(text, exists), query);
});

test("初期値の条件は URL に入れない", () => {
  const text = serializeQuery({ from: "001", from2: null, minutes: 20, transfer: 5, lines: "all" });
  assert.equal(text, "from=001&min=20");
});

test("不正な URL の値は無視する", () => {
  assert.equal(parseQuery("from=999&min=20", exists), null);
  assert.equal(parseQuery("from=001&min=500", exists), null);
  assert.equal(parseQuery("min=20", exists), null);
  assert.deepEqual(parseQuery("from=001&min=20&from2=999&tr=7&lines=<script>", exists), {
    from: "001",
    from2: null,
    minutes: 20,
    transfer: 5,
    lines: "all",
  });
  // 出発駅と同じ駅は 2 つ目に指定できない
  assert.equal(parseQuery("from=001&from2=001&min=20", exists)?.from2, null);
});
