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

export type SearchOptions = {
  throughs?: Through[];
  // 乗り換え 1 回ごとに足す時間（分）
  transferMinutes?: number;
};

/**
 * 経路の 1 区間（同じ路線に乗り続ける部分）。
 * stations は乗った駅から降りた駅までの駅ID（両端を含む）。
 * through は、前の区間から直通運転でそのまま乗り継いだかどうか。
 */
export type Leg = { line: string; stations: string[]; minutes: number; through: boolean };

export type SearchResult = {
  // 駅ID -> 最短の所要時間（分）
  times: Record<string, number>;
  // 出発駅からその駅までの最短経路。到達できない駅は null、出発駅は空配列
  route: (stationId: string) => Leg[] | null;
};

// prev: 1 つ前の駅（直通の向きを判定するために使う）
type State = { station: string; line: string | null; prev: string | null; time: number };

// その状態にどうやって来たか（経路をたどり直すために使う）
type Parent = { key: string; line: string; edgeTime: number; transfer: boolean };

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

const stateKey = (s: { station: string; line: string | null; prev: string | null }) =>
  `${s.station}|${s.line ?? ""}|${s.prev ?? ""}`;
const stationOfKey = (key: string) => key.slice(0, key.indexOf("|"));

/**
 * 出発駅から maxTime 分以内に行ける駅と、その所要時間（分）・経路を求める。
 * 路線が変わるとき（直通運転を除く）と、来た駅へ折り返すときは乗り換え時間を足す。
 */
export function searchStations(
  edges: Edge[],
  start: string,
  maxTime: number,
  { throughs = [], transferMinutes = TRANSFER_MINUTES }: SearchOptions = {}
): SearchResult {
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
  const parents: Record<string, Parent> = {};
  const queue = new MinHeap();
  const first: State = { station: start, line: null, prev: null, time: 0 };
  queue.push(first);
  best[stateKey(first)] = 0;

  const times: Record<string, number> = {};
  // 駅ごとに、最短だった状態のキー
  const bestKeyOf: Record<string, string> = {};

  while (queue.size > 0) {
    const current = queue.pop();
    const currentKey = stateKey(current);
    if (current.time > best[currentKey]) continue;

    if (times[current.station] === undefined || times[current.station] > current.time) {
      times[current.station] = current.time;
      bestKeyOf[current.station] = currentKey;
    }

    for (const next of graph[current.station] ?? []) {
      // 来た駅へ折り返すときは、いったん降りて反対方向に乗り直すので乗り換えとして扱う
      // （直通運転で路線名が変わった直後に折り返して、乗り換え時間を省けてしまうのを防ぐ）
      const isTurnBack = current.prev !== null && next.to === current.prev;
      const isTransfer =
        current.line !== null &&
        (isTurnBack ||
          (current.line !== next.line && !isThrough(current, next.line, next.to)));
      const nextState: State = {
        station: next.to,
        line: next.line,
        prev: current.station,
        time: current.time + (isTransfer ? transferMinutes : 0) + next.time,
      };
      if (nextState.time > maxTime) continue;

      const key = stateKey(nextState);
      if (best[key] === undefined || best[key] > nextState.time) {
        best[key] = nextState.time;
        parents[key] = { key: currentKey, line: next.line, edgeTime: next.time, transfer: isTransfer };
        queue.push(nextState);
      }
    }
  }

  function route(stationId: string): Leg[] | null {
    let key = bestKeyOf[stationId];
    if (key === undefined) return null;

    // 到着駅から出発駅まで逆にたどる
    const steps: (Parent & { station: string })[] = [];
    while (parents[key]) {
      steps.push({ ...parents[key], station: stationOfKey(key) });
      key = parents[key].key;
    }
    steps.reverse();

    const legs: Leg[] = [];
    let from = start;
    for (const step of steps) {
      const last = legs.at(-1);
      if (last && last.line === step.line && !step.transfer) {
        last.stations.push(step.station);
        last.minutes += step.edgeTime;
      } else {
        // 路線が変わったのに乗り換えでない場合は直通運転
        const through = last !== undefined && !step.transfer;
        legs.push({ line: step.line, stations: [from, step.station], minutes: step.edgeTime, through });
      }
      from = step.station;
    }
    return legs;
  }

  return { times, route };
}

/**
 * 出発駅から maxTime 分以内に行ける駅と、その所要時間（分）を返す。
 */
export function getReachableStations(
  edges: Edge[],
  start: string,
  maxTime: number,
  throughs: Through[] = []
): Record<string, number> {
  return searchStations(edges, start, maxTime, { throughs }).times;
}
