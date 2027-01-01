// The window has no bar of its own from the system. These buttons and the top of every screen take its place.
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";

/** A Mac keeps its own three buttons on the left. */
export const mac = navigator.userAgent.includes("Mac");

export default function WindowButtons() {
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (mac) return;
    const look = () => void getCurrentWindow().isMaximized().then(setFull);
    look();
    const stop = getCurrentWindow().onResized(look);
    return () => void stop.then((f) => f());
  }, []);
  if (mac) return null;
  const buttons = [
    ["Minimize", "M1 5.5h9", () => getCurrentWindow().minimize()],
    [full ? "Restore" : "Maximize", full ? "M1.5 3.5h6v6h-6zM3.5 3.5v-2h6v6h-2" : "M1.5 1.5h8v8h-8z", () => getCurrentWindow().toggleMaximize()],
    ["Close", "M1 1l9 9M10 1l-9 9", () => getCurrentWindow().close()],
  ] as const;
  return (
    <div role="group" aria-label="Window" className="fixed top-0 right-0 z-20 flex">
      {buttons.map(([name, d, act]) => (
        <button key={name} type="button" tabIndex={-1} aria-label={name} title={name} onClick={() => void act()}
          className={`grid h-8.5 w-11.5 place-items-center text-dim transition-colors duration-100 ${name === "Close" ? "hover:bg-missed hover:text-white" : "hover:bg-pick hover:text-ink"}`}>
          <svg aria-hidden="true" width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor"><path d={d} /></svg>
        </button>
      ))}
    </div>
  );
}
