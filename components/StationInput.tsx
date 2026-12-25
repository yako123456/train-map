"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import { stationKana, stationLines, stations } from "../lib/railway";
import { suggestStationIds } from "../lib/stations";

// 出発駅の入力欄。入力に合う駅を候補に出し、候補を選ぶと onSelect を呼ぶ
export default function StationInput({
  id,
  value,
  onChange,
  onSelect,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onSelect: (stationId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const suggestions = useMemo(() => suggestStationIds(stations, value, stationKana), [value]);
  const expanded = open && suggestions.length > 0;

  function close() {
    setOpen(false);
    setActiveIndex(-1);
  }

  function select(stationId: string) {
    close();
    onSelect(stationId);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    // 日本語入力の変換を確定する Enter などは無視する（Safari では isComposing が false で、keyCode が 229 になる）
    if (e.nativeEvent.isComposing || e.keyCode === 229 || !expanded) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === "Enter") {
      // 候補を選んでいないときは、フォームの送信にまかせる
      if (activeIndex >= 0) {
        e.preventDefault();
        select(suggestions[activeIndex]);
      } else {
        close();
      }
    } else if (e.key === "Escape") {
      close();
    }
  }

  return (
    <>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls="station-suggestions"
        aria-activedescendant={
          expanded && activeIndex >= 0 ? `station-option-${activeIndex}` : undefined
        }
        autoComplete="off"
        enterKeyHint="search"
        placeholder="駅名を入力（例: 東京）"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={close}
        onKeyDown={handleKeyDown}
        className="w-full rounded border border-gray-400 bg-white px-2 py-1.5 text-base sm:py-1 sm:text-sm"
      />
      {expanded && (
        <ul
          id="station-suggestions"
          role="listbox"
          aria-label="駅の候補"
          className="max-h-60 overflow-y-auto rounded border border-gray-300 bg-white shadow-md"
        >
          {suggestions.map((stationId, i) => (
            <li
              key={stationId}
              id={`station-option-${i}`}
              role="option"
              aria-selected={i === activeIndex}
              // blur より先に選択させるため、mousedown で入力欄のフォーカスを保つ
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => select(stationId)}
              onMouseEnter={() => setActiveIndex(i)}
              className={`cursor-pointer px-2 py-2 sm:py-1 ${i === activeIndex ? "bg-gray-100" : ""}`}
            >
              {stations[stationId].name}
              <span className="ml-1 text-xs text-gray-600">
                {stationLines[stationId].slice(0, 2).join("・")}
                {stationLines[stationId].length > 2 && " ほか"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
