// 駅間（どちらの向きにも通れる）。time は所要時間（分）、via は通過する駅（from から to への順）
export type Edge = { from: string; to: string; line: string; time: number; via?: string[] };

/**
 * 直通運転: 路線 A から路線 B に変わっても、乗り換えずに行ける組み合わせ（逆向きも同じ）。
 * 直通する向きは決まっているので、「どの隣の駅から来て、どの隣の駅へ行くか」も書く
 */
export type Through = [
  station: string,
  lineA: string,
  neighborsA: string[],
  lineB: string,
  neighborsB: string[],
];

/** 同じ路線名でも、列車がつながっていなくて乗り換えが必要な組み合わせ（枝分かれや、運転が分かれている駅） */
export type Split = [station: string, line: string, neighborsA: string[], neighborsB: string[]];

/** 歩いて乗り換えられる、名前の違う近くの駅 */
export type Walk = [stationA: string, stationB: string, minutes: number];

export type Network = { edges: Edge[]; throughs?: Through[]; splits?: Split[]; walks?: Walk[] };

// 乗り換え 1 回ごとに足す時間（分）の初期値
export const TRANSFER_MINUTES = 5;

/**
 * 経路の 1 歩: line に乗って（null なら歩いて）station に着いた。minutes に乗り換え時間は含まない。
 * transfer は、この列車に乗る前に乗り換え（折り返しを含む）をしたかどうか
 */
export type RouteStep = { station: string; line: string | null; minutes: number; transfer: boolean };

// 行ける駅ごとの所要時間（分）・乗り換え回数と、出発駅からの経路（出発駅自身は steps が空）
export type Reached = { time: number; transfers: number; steps: RouteStep[] };

type State = {
  station: string;
  line: string | null; // 乗ってきた路線（出発駅と、歩いて着いた駅では null）
  prev: string | null; // その列車で 1 つ前に通った駅（直通の向きと、折り返しの判定に使う）
  boarded: boolean; // もう列車に乗ったか（最初に乗る列車には、乗り換え時間がかからない）
  time: number;
  transfers: number;
  parent: State | null;
  step: RouteStep | null; // parent からここへ来た 1 歩
};

// 所要時間が短い順。同じなら乗り換えが少ない順
const isBefore = (a: State, b: State) =>
  a.time < b.time || (a.time === b.time && a.transfers < b.transfers);

// 優先順位の高い順に取り出せるキュー（二分ヒープ）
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
      if (!isBefore(a[i], a[parent])) break;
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
        if (l < a.length && isBefore(a[l], a[min])) min = l;
        if (r < a.length && isBefore(a[r], a[min])) min = r;
        if (min === i) break;
        [a[min], a[i]] = [a[i], a[min]];
        i = min;
      }
    }
    return top;
  }
}

/**
 * 出発駅から maxTime 分以内に行ける駅と、その所要時間・経路を返す（ダイクストラ法）。
 * 路線が変わるとき（直通運転を除く）・列車が分かれている駅を越えるとき・来た駅へ折り返すときに、
 * transferMinutes を足す。駅だけでなく「どの路線で、どの駅から来たか」も区別して最短時間を求める
 */
export function getReachableRoutes(
  { edges, throughs = [], splits = [], walks = [] }: Network,
  start: string,
  maxTime: number,
  transferMinutes = TRANSFER_MINUTES,
): Record<string, Reached> {
  const links: Record<string, { to: string; line: string; time: number }[]> = {};
  for (const { from, to, line, time } of edges) {
    (links[from] ??= []).push({ to, line, time });
    (links[to] ??= []).push({ to: from, line, time });
  }
  const walkLinks: Record<string, { to: string; minutes: number }[]> = {};
  for (const [a, b, minutes] of walks) {
    (walkLinks[a] ??= []).push({ to: b, minutes });
    (walkLinks[b] ??= []).push({ to: a, minutes });
  }

  // 駅での乗り継ぎ「駅|乗ってきた路線|来た駅|次の路線|次の駅」のうち、直通するもの・分かれているもの
  const throughKeys = connectionKeys(throughs);
  const splitKeys = connectionKeys(splits.map(([s, line, a, b]) => [s, line, a, line, b]));
  const staysOnTrain = (current: State, line: string, to: string) => {
    if (to === current.prev) return false; // 折り返しは、降りて反対向きの列車に乗り直す
    const key = connectionKey(current.station, current.line, current.prev, line, to);
    return current.line === line ? !splitKeys.has(key) : throughKeys.has(key);
  };

  const best: Record<string, State> = {};
  const queue = new MinHeap();
  const visit = (state: State) => {
    if (state.time > maxTime) return;
    const key = stateKey(state);
    if (best[key] && !isBefore(state, best[key])) return;
    best[key] = state;
    queue.push(state);
  };
  const move = (current: State, step: RouteStep) =>
    visit({
      station: step.station,
      line: step.line,
      prev: step.line === null ? null : current.station,
      boarded: current.boarded || step.line !== null,
      // 0.1 分単位の足し算で出る誤差（10.299999… など）を取り除く
      time: Math.round((current.time + step.minutes + (step.transfer ? transferMinutes : 0)) * 10) / 10,
      transfers: current.transfers + (step.transfer ? 1 : 0),
      parent: current,
      step,
    });

  const goals: Record<string, State> = {}; // 駅ごとの、一番早く着いた状態
  visit({
    station: start,
    line: null,
    prev: null,
    boarded: false,
    time: 0,
    transfers: 0,
    parent: null,
    step: null,
  });
  while (queue.size > 0) {
    const current = queue.pop();
    if (best[stateKey(current)] !== current) continue; // もっと早い行き方が見つかっている
    goals[current.station] ??= current;

    for (const { to, line, time } of links[current.station] ?? []) {
      const transfer = current.boarded && !staysOnTrain(current, line, to);
      move(current, { station: to, line, minutes: time, transfer });
    }
    const walkedHere = current.step !== null && current.step.line === null;
    if (walkedHere) continue; // 続けては歩かない
    for (const { to, minutes } of walkLinks[current.station] ?? []) {
      // 使える列車がない駅（絞り込みで外した路線の駅など）へは歩かない
      if (links[to]) move(current, { station: to, line: null, minutes, transfer: false });
    }
  }

  return Object.fromEntries(
    Object.entries(goals).map(([id, s]) => [
      id,
      { time: s.time, transfers: s.transfers, steps: stepsTo(s) },
    ]),
  );
}

const stateKey = (s: State) => `${s.station}|${s.line ?? ""}|${s.prev ?? ""}|${s.boarded}`;

const connectionKey = (...parts: (string | null)[]) => parts.join("|");

function connectionKeys(connections: Through[]): Set<string> {
  const keys = new Set<string>();
  for (const [station, lineA, neighborsA, lineB, neighborsB] of connections) {
    for (const a of neighborsA) {
      for (const b of neighborsB) {
        keys.add(connectionKey(station, lineA, a, lineB, b));
        keys.add(connectionKey(station, lineB, b, lineA, a));
      }
    }
  }
  return keys;
}

function stepsTo(state: State): RouteStep[] {
  const steps: RouteStep[] = [];
  for (let s: State | null = state; s?.step; s = s.parent) steps.push(s.step);
  return steps.reverse();
}
