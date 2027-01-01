import type { Screen } from "../app-context";
import { useApp } from "../app-context";
import { IconButton, Logo, type Icon } from "../icons";

const MENU: [Extract<Screen["at"], "home" | "progress" | "settings">, string, Icon][] = [["home", "Dashboard", "home"], ["progress", "Progress", "progress"], ["settings", "Settings", "settings"]];

/** The main menu. It is away during a study session and an exam, so nothing else asks for attention. */
export default function Sidebar({ at }: { at: Screen["at"] }) {
  const { go } = useApp();
  return (
    <nav aria-label="Main" data-tauri-drag-region="" className="sidebar relative z-3 flex w-16 flex-none flex-col items-center gap-1.5 border-r border-line pt-3.5 pb-3.5">
      <div className="mb-4"><Logo /></div>
      {MENU.map(([to, name, icon]) => (
        <IconButton key={to} icon={icon} name={name} tip="right" aria-current={at === to ? "page" : undefined} className={`size-11! ${to === "settings" ? "mt-auto" : ""}`}
          onClick={() => at !== to && void go({ at: to } as Screen)} />
      ))}
    </nav>
  );
}
