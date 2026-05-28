type Edge = {
  from: string;
  to: string;
  time: number;
};

export function getReachableStations(
  edges: Edge[],
  start: string,
  maxTime: number
) {
  const graph: Record<string, { to: string; time: number }[]> = {};

  // グラフ作成（無向）
  edges.forEach((e) => {
    if (!graph[e.from]) graph[e.from] = [];
    if (!graph[e.to]) graph[e.to] = [];

    graph[e.from].push({ to: e.to, time: e.time });
    graph[e.to].push({ to: e.from, time: e.time });
  });

  const visited: Record<string, number> = {};
  const queue: { station: string; time: number }[] = [
    { station: start, time: 0 },
  ];

  visited[start] = 0;

  while (queue.length > 0) {
    const current = queue.shift()!;

    for (const next of graph[current.station] || []) {
      const newTime = current.time + next.time;

      if (newTime <= maxTime) {
        if (
          visited[next.to] === undefined ||
          visited[next.to] > newTime
        ) {
          visited[next.to] = newTime;
          queue.push({ station: next.to, time: newTime });
        }
      }
    }
  }

  return visited;
}
