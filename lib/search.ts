export type Edge = {
  from: string;
  to: string;
  line: string;
  time: number;
};

// 乗り換え 1 回ごとに足す時間（分）
export const TRANSFER_MINUTES = 5;

/**
 * 直通運転: 駅 station で、路線 lineA（fromA の駅から来た）→ 路線 lineB（toB の駅へ行く）と
 * 乗り継ぐときは乗り換え時間を足さない。逆向きも同様。隣の駅の配列が空なら、どの駅でもよい。
 * [駅ID, 路線A, 路線A側の隣の駅ID[], 路線B, 路線B側の隣の駅ID[]]
 */
export type Through = [string, string, string[], string, string[]];

// prev: 1 つ前の駅（直通の向きを判定するために使う）
type State = { station: string; line: string | null; prev: string | null; time: number };

// time が小さい順に取り出せる優先度付きキュー（二分ヒープ）
class MinHeap {
  private items: State[] = [];

  get size() {
    return this.items.length;
  }

  push(item: State) {
    const a = this.items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (a[parent].time <= a[i].time) break;
      [a[parent], a[i]] = [a[i], a[parent]];
      i = parent;
    }
  }

  pop(): State {
    const a = this.items;
    const top = a[0];
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let min = i;
        if (l < a.length && a[l].time < a[min].time) min = l;
        if (r < a.length && a[r].time < a[min].time) min = r;
        if (min === i) break;
        [a[min], a[i]] = [a[i], a[min]];
        i = min;
      }
    }
    return top;
  }
}

/**
 * 出発駅から maxTime 分以内に行ける駅と、その所要時間（分）を返す。
 * 路線が変わるとき（直通運転を除く）と、来た駅へ折り返すときは TRANSFER_MINUTES を足す。
 */
export function getReachableStations(
  edges: Edge[],
  start: string,
  maxTime: number,
  throughs: Through[] = []
): Record<string, number> {
  // "駅|乗ってきた路線|乗る路線" -> 直通になる「来た駅」「行く駅」の条件
  const throughRules: Record<string, { from: string[]; to: string[] }[]> = {};
  for (const [station, lineA, nbA, lineB, nbB] of throughs) {
    (throughRules[`${station}|${lineA}|${lineB}`] ??= []).push({ from: nbA, to: nbB });
    (throughRules[`${station}|${lineB}|${lineA}`] ??= []).push({ from: nbB, to: nbA });
  }
  const isThrough = (current: State, nextLine: string, nextStation: string) =>
    (throughRules[`${current.station}|${current.line}|${nextLine}`] ?? []).some(
      (rule) =>
        (rule.from.length === 0 || (current.prev !== null && rule.from.includes(current.prev))) &&
        (rule.to.length === 0 || rule.to.includes(nextStation))
    );

  // グラフ作成（無向）
  const graph: Record<string, { to: string; line: string; time: number }[]> = {};
  for (const e of edges) {
    (graph[e.from] ??= []).push({ to: e.to, line: e.line, time: e.time });
    (graph[e.to] ??= []).push({ to: e.from, line: e.line, time: e.time });
  }

  // 「どの駅に、どの路線で、どの駅から来たか」ごとに最短時間を記録する（ダイクストラ法）
  const best: Record<string, number> = {};
  const stateKey = (s: State) => `${s.station}|${s.line ?? ""}|${s.prev ?? ""}`;
  const queue = new MinHeap();
  const first: State = { station: start, line: null, prev: null, time: 0 };
  queue.push(first);
  best[stateKey(first)] = 0;

  const reachable: Record<string, number> = {};

  while (queue.size > 0) {
    const current = queue.pop();
    if (current.time > best[stateKey(current)]) continue;

    if (reachable[current.station] === undefined || reachable[current.station] > current.time) {
      reachable[current.station] = current.time;
    }

    for (const next of graph[current.station] ?? []) {
      // 来た駅へ折り返すときは、いったん降りて反対方向に乗り直すので乗り換えとして扱う
      // （直通運転で路線名が変わった直後に折り返して、乗り換え時間を省けてしまうのを防ぐ）
      const isTurnBack = current.prev !== null && next.to === current.prev;
      const isTransfer =
        current.line !== null &&
        (isTurnBack ||
          (current.line !== next.line && !isThrough(current, next.line, next.to)));
      const transfer = isTransfer ? TRANSFER_MINUTES : 0;
      const nextState: State = {
        station: next.to,
        line: next.line,
        prev: current.station,
        time: current.time + transfer + next.time,
      };
      if (nextState.time > maxTime) continue;

      const key = stateKey(nextState);
      if (best[key] === undefined || best[key] > nextState.time) {
        best[key] = nextState.time;
        queue.push(nextState);
      }
    }
  }

  return reachable;
}
