export type Edge = {
  from: string;
  to: string;
  line: string;
  time: number;
};

// 乗り換え 1 回ごとに足す時間（分）の初期値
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
 * 経路の 1 区間: line に乗って station に着いた。
 * transfer は、この区間に乗る前に乗り換え（折り返しを含む）をしたかどうか
 */
export type RouteStep = { station: string; line: string; transfer: boolean };

// 行ける駅ごとの所要時間（分）と、出発駅からの経路（出発駅自身は steps が空）
export type Reached = { time: number; steps: RouteStep[] };

/**
 * 出発駅から maxTime 分以内に行ける駅と、その所要時間（分）を返す。
 * 路線が変わるとき（直通運転を除く）と、来た駅へ折り返すときは transferMinutes を足す。
 */
export function getReachableStations(
  edges: Edge[],
  start: string,
  maxTime: number,
  throughs: Through[] = [],
  transferMinutes = TRANSFER_MINUTES
): Record<string, number> {
  const result: Record<string, number> = {};
  const routes = getReachableRoutes(edges, start, maxTime, throughs, transferMinutes);
  for (const [id, r] of Object.entries(routes)) {
    result[id] = r.time;
  }
  return result;
}

/**
 * getReachableStations と同じ探索をして、所要時間に加えて最短の経路も返す
 */
export function getReachableRoutes(
  edges: Edge[],
  start: string,
  maxTime: number,
  throughs: Through[] = [],
  transferMinutes = TRANSFER_MINUTES
): Record<string, Reached> {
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
  // 経路を復元するため、状態ごとに「1 つ前の状態」と「乗り換えたか」を記録する
  const parent: Record<string, { key: string; transfer: boolean }> = {};
  const stateKey = (s: State) => `${s.station}|${s.line ?? ""}|${s.prev ?? ""}`;
  const queue = new MinHeap();
  const first: State = { station: start, line: null, prev: null, time: 0 };
  queue.push(first);
  best[stateKey(first)] = 0;

  // 駅ごとの最短時間と、そのときの状態
  const reached: Record<string, { time: number; key: string; state: State }> = {};
  const states: Record<string, State> = { [stateKey(first)]: first };

  while (queue.size > 0) {
    const current = queue.pop();
    const currentKey = stateKey(current);
    if (current.time > best[currentKey]) continue;

    if (reached[current.station] === undefined || reached[current.station].time > current.time) {
      reached[current.station] = { time: current.time, key: currentKey, state: current };
    }

    for (const next of graph[current.station] ?? []) {
      // 来た駅へ折り返すときは、いったん降りて反対方向に乗り直すので乗り換えとして扱う
      // （直通運転で路線名が変わった直後に折り返して、乗り換え時間を省けてしまうのを防ぐ）
      const isTurnBack = current.prev !== null && next.to === current.prev;
      const isTransfer =
        current.line !== null &&
        (isTurnBack ||
          (current.line !== next.line && !isThrough(current, next.line, next.to)));
      const transfer = isTransfer ? transferMinutes : 0;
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
        parent[key] = { key: currentKey, transfer: isTransfer };
        states[key] = nextState;
        queue.push(nextState);
      }
    }
  }

  const result: Record<string, Reached> = {};
  for (const [id, r] of Object.entries(reached)) {
    const steps: RouteStep[] = [];
    let key = r.key;
    while (parent[key]) {
      const st = states[key];
      steps.push({ station: st.station, line: st.line!, transfer: parent[key].transfer });
      key = parent[key].key;
    }
    result[id] = { time: r.time, steps: steps.reverse() };
  }
  return result;
}
