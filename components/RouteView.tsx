import type { Leg } from "../lib/search";

// 経路の表示（乗り換えごとに区間を分けて出す）
export default function RouteView({
  legs,
  totalMinutes,
  transferMinutes,
  stationName,
  title,
  color,
}: {
  legs: Leg[];
  totalMinutes: number;
  transferMinutes: number;
  stationName: (id: string) => string;
  title: string;
  color: string;
}) {
  const transfers = legs.filter((leg, i) => i > 0 && !leg.through).length;

  return (
    <div className="mt-1">
      <p className="text-xs font-bold">
        <span
          aria-hidden
          className="mr-1 inline-block h-1 w-4 align-middle"
          style={{ backgroundColor: color }}
        />
        {title}: 約{Math.round(totalMinutes)}分（乗り換え{transfers}回）
      </p>
      <ol className="mt-1 border-l-2 border-gray-300 pl-2 text-xs">
        {legs.map((leg, i) => (
          <li key={i} className="mb-1">
            {i > 0 && (
              <p className="text-gray-500">
                {leg.through ? "直通運転（そのまま乗車）" : `乗り換え（${transferMinutes}分）`}
              </p>
            )}
            <p className="font-bold">{leg.line}</p>
            <p>
              {stationName(leg.stations[0])} → {stationName(leg.stations.at(-1)!)}（
              {leg.stations.length - 1}駅・約{Math.round(leg.minutes)}分）
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
