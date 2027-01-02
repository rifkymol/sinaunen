import { getVersion } from "@tauri-apps/api/app";
import { useEffect, useState } from "react";
import { Button, Problem } from "../ui";
import { findUpdate, installUpdate, useUpdate } from "../update";
import { Spinner } from "../waiting";

const PAGE = "github.com/rifkymol/sinaunen/releases";

/** On the bottom line, only when a new version is ready. */
export function UpdateLine() {
  const u = useUpdate();
  if (!u.ready) return null;
  return (
    <span role="status" className="flex items-center gap-3.5">
      <span>{u.problem === "install" ? "The update didn't work" : `Version ${u.ready} is ready`}</span>
      <button type="button" disabled={u.installing} className="min-h-10 font-medium text-ink underline decoration-edge underline-offset-4 disabled:no-underline" onClick={() => void installUpdate()}>
        {u.installing ? "Restarting" : u.problem === "install" ? "Try again" : "Restart to update"}
      </button>
    </span>
  );
}

/** The page in Settings. */
export default function Updates() {
  const u = useUpdate();
  const [version, setVersion] = useState("");
  useEffect(() => void getVersion().then(setVersion), []);
  return (
    <>
      <h2 className="text-[28px] leading-tight font-semibold tracking-[-0.015em]">Updates</h2>
      <p className="mt-1.5 mb-4 text-dim">Sinaunen looks for a new version when it opens and downloads it. It's installed when you restart, and your courses stay as they are.</p>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-y border-line py-4">
        <div>
          <div className="font-medium">You have version {version}</div>
          <div role="status" className="flex items-center gap-2 text-dim">
            {u.looking ? <><Spinner />Looking for a new version</> : u.ready ? `Version ${u.ready} is ready to install.` : u.lookedAt && !u.problem ? "This is the newest version." : ""}
          </div>
        </div>
        {u.ready
          ? <Button disabled={u.installing} onClick={() => void installUpdate()}>{u.installing ? "Restarting" : "Restart to update"}</Button>
          : <Button look="outline" disabled={u.looking} onClick={() => void findUpdate()}>Look again</Button>}
      </div>
      <div className="pt-4">
        <Problem>{u.problem === "look" ? "Sinaunen couldn't get the latest version. Check your internet connection and look again." : u.problem === "install" ? <>The update couldn't be installed. Try again, or download it from <span className="select-text">{PAGE}</span>.</> : ""}</Problem>
      </div>
    </>
  );
}
