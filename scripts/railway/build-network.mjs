// N02 の事実データ（data/n02-network.json）に rules.mjs のルールを当てはめて、
// アプリが使う路線網（data/railway.json の中身）を作る。
// ルールとデータが食い違っていたら（駅名の書き間違い・元データの更新など）、黙って進めずに例外を投げる。

import { distanceKm } from "./distance.mjs";

/** 駅間のキー（向きは区別しない） */
const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * @param n02 { stations: { 駅ID: { name, position } }, edges: [{ from, to, line, km }] }
 * @param rules rules.mjs の内容（テストでは小さなルールを渡す）
 * @returns { lines, stations, edges, throughs, splits, walks }
 */
export function buildNetwork(n02, rules) {
  const names = createNameResolver(n02.stations);
  const tracks = fixTracks(n02, rules, names);
  const edges = [
    ...namedLineEdges(tracks, rules, names),
    ...serviceEdges(tracks, rules, names),
  ];

  const seen = new Set();
  for (const e of edges) {
    const key = `${e.line}|${pairKey(e.from, e.to)}`;
    if (seen.has(key)) throw new Error(`同じ駅間が重複しています: ${e.line} ${names.of(e.from)}〜${names.of(e.to)}`);
    seen.add(key);
  }
  checkAllStationsServed(tracks, edges, rules, names);

  const lines = {}; // 路線名 -> 種類（速達列車には、各駅停車の路線名も付ける）
  for (const { line, kind, local } of edges) lines[line] = local ? { kind, local } : { kind };

  return {
    lines: Object.fromEntries(Object.entries(lines).sort(([a], [b]) => a.localeCompare(b, "ja"))),
    stations: usedStations(n02.stations, edges),
    edges: edges.map(({ from, to, line, km, speed, via = [] }) => ({
      from,
      to,
      line,
      time: Number((rules.BASE_MINUTES + (km / speed) * 60).toFixed(1)),
      ...(via.length > 0 ? { via } : {}), // 通過する駅（地図に線を引くのに使う）
    })),
    throughs: rules.THROUGH_SERVICES.map(([station, lineA, nbA, lineB, nbB]) => {
      const id = stationOn(edges, station, lineA, names);
      return [id, lineA, neighborsOn(edges, id, lineA, nbA, names), lineB, neighborsOn(edges, id, lineB, nbB, names)];
    }),
    splits: rules.SPLIT_SERVICES.map(([station, line, nbA, nbB]) => {
      const id = stationOn(edges, station, line, names);
      return [id, line, neighborsOn(edges, id, line, nbA, names), neighborsOn(edges, id, line, nbB, names)];
    }),
    walks: walkLinks(n02.stations, edges, rules.WALKS, names),
  };
}

// ---------------------------------------------------------------- 駅名 → 駅ID

function createNameResolver(stations) {
  const idsByName = {};
  for (const [id, s] of Object.entries(stations)) (idsByName[s.name] ??= []).push(id);

  /** 同じ名前の駅が複数あるときは、near（駅ID）に一番近い駅を選ぶ */
  const idOf = (name, near) => {
    const ids = idsByName[name];
    if (!ids) throw new Error(`駅がデータにありません: ${name}`);
    if (ids.length === 1) return ids[0];
    if (!near) throw new Error(`同じ名前の駅が複数あり、どれか決められません: ${name}`);
    const km = (id) => distanceKm(stations[id].position, stations[near].position);
    return ids.reduce((a, b) => (km(b) < km(a) ? b : a));
  };

  /** 駅名の並びを駅ID の並びにする（同じ名前の駅は、前の駅に近いほう） */
  const sequence = (list) => {
    const firstUnique = list.findIndex((name) => idsByName[name]?.length === 1);
    let near = firstUnique >= 0 ? idOf(list[firstUnique]) : undefined;
    return list.map((name) => (near = idOf(name, near)));
  };

  return { of: (id) => stations[id].name, position: (id) => stations[id].position, idOf, sequence };
}

// ---------------------------------------------------------------- 線路の手直し

/** 使わない路線・運休区間を除き、つながりを直した線路。N02 の路線名 → 駅間（{ from, to, km }）の一覧 */
function fixTracks(n02, rules, names) {
  const tracks = new Map();
  for (const { from, to, line, km } of n02.edges) {
    if (rules.EXCLUDED_LINES.includes(line)) continue;
    if (!tracks.has(line)) tracks.set(line, []);
    tracks.get(line).push({ from, to, km });
  }
  for (const line of tracks.keys()) {
    if (!(line in rules.LINES)) throw new Error(`rules.mjs の LINES にない路線です: ${line}`);
  }
  for (const line of [...Object.keys(rules.LINES), ...Object.keys(rules.TRACK_FIXES)]) {
    if (!tracks.has(line)) throw new Error(`データにない路線がルールにあります: ${line}`);
  }

  for (const [line, fix] of Object.entries(rules.TRACK_FIXES)) {
    const links = tracks.get(line);
    const onLine = (name) => {
      const link = links.find((l) => names.of(l.from) === name || names.of(l.to) === name);
      if (!link) throw new Error(`${line} に ${name} がありません`);
      return names.of(link.from) === name ? link.from : link.to;
    };
    const take = (a, b) => {
      const index = links.findIndex((l) => pairKey(l.from, l.to) === pairKey(onLine(a), onLine(b)));
      if (index < 0) throw new Error(`${line} に駅間 ${a}〜${b} がありません`);
      return links.splice(index, 1)[0];
    };

    for (const [a, b] of fix.remove ?? []) take(a, b);

    for (const [a, name, b] of fix.insert ?? []) {
      const [idA, idB] = [onLine(a), onLine(b)];
      const { km } = take(a, b);
      const id = names.idOf(name, idA);
      // 前後の駅との直線距離の比で分ける
      const kmA = distanceKm(names.position(idA), names.position(id));
      const kmB = distanceKm(names.position(id), names.position(idB));
      const rest = km - rules.PLATFORM_KM;
      links.push({ from: idA, to: id, km: (rest * kmA) / (kmA + kmB) });
      links.push({ from: id, to: idB, km: (rest * kmB) / (kmA + kmB) });
    }

    for (const [a, b, km] of fix.add ?? []) {
      // 途切れていた側の駅は、この路線の駅になっていないことがある
      const known = links.some((l) => [names.of(l.from), names.of(l.to)].includes(a)) ? onLine(a) : undefined;
      const idB = known ? names.idOf(b, known) : onLine(b);
      const idA = known ?? names.idOf(a, idB);
      if (links.some((l) => pairKey(l.from, l.to) === pairKey(idA, idB))) {
        throw new Error(`${line} の駅間 ${a}〜${b} は、もうデータにあります`);
      }
      links.push({ from: idA, to: idB, km });
    }
  }

  for (const { line, between } of rules.SUSPENDED) {
    if (!between) {
      tracks.set(line, []);
      continue;
    }
    const [a, b] = names.sequence(between);
    const { stations } = shortestPath(tracks.get(line), a, b, rules.PLATFORM_KM, names);
    const suspended = new Set(stations.slice(1).map((id, i) => pairKey(stations[i], id)));
    tracks.set(line, tracks.get(line).filter((l) => !suspended.has(pairKey(l.from, l.to))));
  }
  return tracks;
}

/** 線路をたどった最短の道のり。途中の駅は、ホームの長さも距離に入れる */
function shortestPath(links, start, goal, platformKm, names) {
  const best = new Map([[start, { km: 0, stations: [start] }]]);
  const queue = new Set([start]);
  while (queue.size > 0) {
    const here = [...queue].reduce((a, b) => (best.get(b).km < best.get(a).km ? b : a));
    queue.delete(here);
    if (here === goal) break;
    const { km, stations } = best.get(here);
    for (const l of links) {
      if (l.from !== here && l.to !== here) continue;
      const next = l.from === here ? l.to : l.from;
      const nextKm = km + l.km + (here === start ? 0 : platformKm);
      if (!best.has(next) || nextKm < best.get(next).km) {
        best.set(next, { km: nextKm, stations: [...stations, next] });
        queue.add(next);
      }
    }
  }
  if (!best.has(goal)) throw new Error(`線路がつながっていません: ${names.of(start)}〜${names.of(goal)}`);
  return best.get(goal);
}

// ---------------------------------------------------------------- 画面に出す路線の駅間

/** N02 の路線を、そのまま（名前だけ変えて）使う路線 */
function namedLineEdges(tracks, rules, names) {
  const edges = [];
  for (const [trackName, links] of tracks) {
    const line = rules.LINES[trackName];
    if (line === rules.TRACK_ONLY) continue;
    const overrides = new Map(); // 駅間 -> 一部の区間だけの設定（路線名・速度）
    for (const part of line.parts ?? []) {
      const ids = names.sequence(part.stations);
      for (let i = 1; i < ids.length; i++) {
        const { stations } = shortestPath(links, ids[i - 1], ids[i], rules.PLATFORM_KM, names);
        for (let j = 1; j < stations.length; j++) {
          overrides.set(pairKey(stations[j - 1], stations[j]), part);
        }
      }
    }
    for (const { from, to, km } of links) {
      const { name, kind, speed } = { ...line, ...overrides.get(pairKey(from, to)) };
      edges.push({ from, to, line: name, kind, speed, km });
    }
  }
  return edges;
}

/** 停車駅の並びで決める路線（運行系統） */
function serviceEdges(tracks, rules, names) {
  const edges = [];
  for (const service of rules.SERVICES) {
    const links = [...tracks].flatMap(([line, l]) => (line.startsWith(`${service.track} `) ? l : []));
    const ids = names.sequence(service.stations);
    if (service.loop) ids.push(ids[0]);
    const kmOverrides = new Map(Object.entries(service.km ?? {}));
    for (let i = 1; i < ids.length; i++) {
      const [from, to] = [ids[i - 1], ids[i]];
      const label = `${names.of(from)}-${names.of(to)}`;
      let km = kmOverrides.get(label);
      let via;
      if (km !== undefined) {
        kmOverrides.delete(label);
      } else {
        const path = shortestPath(links, from, to, rules.PLATFORM_KM, names);
        via = path.stations.slice(1, -1);
        if (via.length > 0 && !service.skips) {
          throw new Error(`${service.name} の ${label} の間に駅があります: ${via.map(names.of).join("・")}`);
        }
        km = path.km;
      }
      const { name, kind, speed, local } = service;
      edges.push({ from, to, line: name, kind, speed, local, km, via });
    }
    if (kmOverrides.size > 0) {
      throw new Error(`${service.name} の km に、停車駅の並びにない駅間があります: ${[...kmOverrides.keys()].join(", ")}`);
    }
  }
  return edges;
}

/** 線路だけを使う路線の駅が、どれかの運行系統に必ず入っているか（書き忘れの検出） */
function checkAllStationsServed(tracks, edges, rules, names) {
  const served = new Set(edges.flatMap((e) => [e.from, e.to]));
  for (const [trackName, links] of tracks) {
    if (rules.LINES[trackName] !== rules.TRACK_ONLY) continue;
    const missing = new Set(links.flatMap((l) => [l.from, l.to]).filter((id) => !served.has(id)));
    if (missing.size > 0) {
      throw new Error(`${trackName} の駅が、どの運行系統にも入っていません: ${[...missing].map(names.of).join("・")}`);
    }
  }
}

// ---------------------------------------------------------------- 駅

/**
 * 駅間が 1 つ以上ある駅だけを残し、乗り入れる路線の種類を付ける
 *   kind: "jr" = JR のみ / "other" = JR 以外のみ / "both" = 両方
 */
function usedStations(stations, edges) {
  const kinds = {};
  for (const e of edges) {
    for (const id of [e.from, e.to]) (kinds[id] ??= new Set()).add(e.kind === "jr" ? "jr" : "other");
  }
  const result = {};
  for (const [id, s] of Object.entries(stations)) {
    if (!kinds[id]) continue;
    result[id] = {
      name: s.name,
      position: s.position,
      kind: kinds[id].size === 2 ? "both" : [...kinds[id]][0],
    };
  }
  return result;
}

// ---------------------------------------------------------------- 徒歩での乗り換え

/** 歩いて乗り換えられる駅の組み合わせ [駅ID, 駅ID, 分] */
function walkLinks(stations, edges, { maxKm, detour, kmPerMinute, add, remove }, names) {
  const linesAt = {}; // 駅ID -> 通る路線（急行などは、各駅停車の路線名で数える）
  for (const { from, to, line, local } of edges) {
    for (const id of [from, to]) (linesAt[id] ??= new Set()).add(local ?? line);
  }
  const kmBetween = (a, b) => distanceKm(stations[a].position, stations[b].position);

  const pairs = new Map(); // 駅間のキー -> [駅ID, 駅ID]
  const ids = Object.keys(linesAt);
  ids.forEach((a, i) => {
    for (const b of ids.slice(i + 1)) {
      if (kmBetween(a, b) > maxKm) continue;
      if ([...linesAt[a]].some((line) => linesAt[b].has(line))) continue;
      pairs.set(pairKey(a, b), [a, b]);
    }
  });
  for (const pair of add) {
    const [a, b] = names.sequence(pair);
    if (pairs.has(pairKey(a, b))) throw new Error(`WALKS の add は不要です（条件に合っています）: ${pair.join("〜")}`);
    pairs.set(pairKey(a, b), [a, b]);
  }
  for (const pair of remove) {
    const [a, b] = names.sequence(pair);
    if (!pairs.delete(pairKey(a, b))) throw new Error(`WALKS の remove は不要です（条件に合っていません）: ${pair.join("〜")}`);
  }
  return [...pairs.values()].map(([a, b]) => {
    const minutes = Math.round((kmBetween(a, b) * detour) / kmPerMinute);
    return [a, b, Math.max(1, minutes)];
  });
}

// ---------------------------------------------------------------- 直通・乗り換えのルール（駅名 → 駅ID）

function stationOn(edges, name, line, names) {
  const edge = edges.find((e) => e.line === line && (names.of(e.from) === name || names.of(e.to) === name));
  if (!edge) throw new Error(`直通・乗り換えのルールがデータと合いません: ${line} に ${name} がありません`);
  return names.of(edge.from) === name ? edge.from : edge.to;
}

function neighborsOn(edges, station, line, neighborNames, names) {
  const neighbors = edges
    .filter((e) => e.line === line && (e.from === station || e.to === station))
    .map((e) => (e.from === station ? e.to : e.from));
  return neighborNames.map((name) => {
    const id = neighbors.find((n) => names.of(n) === name);
    if (!id) {
      throw new Error(`直通・乗り換えのルールがデータと合いません: ${line} で ${names.of(station)} の隣に ${name} がありません`);
    }
    return id;
  });
}
