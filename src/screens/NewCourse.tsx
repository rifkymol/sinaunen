import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useRef, useState } from "react";
import { api, toFail } from "../api";
import { useApp } from "../app-context";
import { readDocument } from "../document";
import type { Sheet } from "../paginate";
import { openPdf, readPages } from "../pdf";
import { Button, Header, Page, plural, Problem, Title } from "../ui";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const Pill = ({ on, ...rest }: { on: boolean; onClick: () => void; children: string }) => (
  <button type="button" aria-pressed={on} className={`min-h-11 min-w-13 rounded-md border px-3 ${on ? "border-ink bg-ink text-paper" : "border-edge"}`} {...rest} />
);

export default function NewCourse() {
  const { go } = useApp();
  const [file, setFile] = useState<{ id: number; name: string; pages: number; sheets: Sheet[]; notes: string[] }>();
  const [minutes, setMinutes] = useState(45);
  const [days, setDays] = useState([1, 2, 3, 4, 5, 6, 7]);
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [over, setOver] = useState(false);

  const add = async (path: string) => {
    setProblem("");
    setBusy("Opening");
    try {
      const [id, name, kind] = await api.importFile(path);
      if (kind === "pdf") setFile({ id, name, pages: (await openPdf(id)).numPages, sheets: [], notes: [] });
      else {
        const { sheets, notes } = await readDocument(id, kind, path);
        if (!sheets.length) throw new Error("This file has no text to read.");
        setFile({ id, name, pages: sheets.length, sheets, notes });
      }
    } catch (e) {
      setProblem(toFail(e).message);
    }
    setBusy("");
  };
  const choose = async () => {
    const path = await open({ multiple: false, filters: [{ name: "PDF, Word, or Markdown", extensions: ["pdf", "docx", "md", "markdown"] }] });
    if (path) await add(path);
  };
  const plan = async () => {
    if (!file) return;
    setProblem("");
    setBusy("Reading the pages");
    try {
      const pages = file.sheets.length ? file.sheets.map((s) => s.text) : await readPages(await openPdf(file.id));
      setBusy("Splitting it into chapters. A long book can take a few minutes.");
      await api.makePlan(file.id, pages, file.sheets.map((s) => s.html), minutes, days);
      await go({ at: "review", course: file.id });
    } catch (e) {
      const fail = toFail(e);
      if (fail.kind !== "cancelled") setProblem(fail.message);
      setBusy("");
    }
  };

  const drop = useRef(add);
  drop.current = busy || file ? async () => {} : add;
  useEffect(() => {
    const stop = getCurrentWebview().onDragDropEvent(({ payload }) => {
      setOver(payload.type === "enter" || payload.type === "over");
      if (payload.type === "drop" && payload.paths[0]) void drop.current(payload.paths[0]);
    });
    return () => void stop.then((f) => f());
  }, []);

  return (
    <>
      <Header><Button look="plain" disabled={!!busy} onClick={() => void go({ at: "home" })}>Back</Button></Header>
      <Page width="max-w-[560px]" className="gap-8 pt-18">
        <Title>Add material</Title>
        {file ? (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-y border-line py-4">
            <div className="min-w-0">
              <div className="font-medium wrap-anywhere">{file.name}</div>
              <div className="text-dim">{plural(file.pages, "page")}</div>
              {file.notes.map((n) => <p key={n} className="mt-2">{n}</p>)}
            </div>
            {!busy && <Button look="link" onClick={() => setFile(undefined)}>Use another file</Button>}
          </div>
        ) : (
          <div className={`flex min-h-38 flex-col items-center justify-center gap-1 rounded-md border border-dashed p-6 text-center ${over ? "border-ink" : "border-edge"}`}>
            <span>{busy || "Drop a PDF, Word, or Markdown file here"}</span>
            {!busy && <Button look="link" onClick={() => void choose()}>Choose a file</Button>}
          </div>
        )}
        <div role="group" aria-label="Minutes per day" className="flex flex-col gap-2.5">
          <span className="font-medium">Minutes per day</span>
          <div className="flex flex-wrap gap-1.5">{[15, 30, 45, 60, 90].map((m) => <Pill key={m} on={m === minutes} onClick={() => setMinutes(m)}>{String(m)}</Pill>)}</div>
        </div>
        <div role="group" aria-label="Study days" className="flex flex-col gap-2.5">
          <span className="font-medium">Study days</span>
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map((name, i) => <Pill key={name} on={days.includes(i + 1)} onClick={() => setDays(days.includes(i + 1) ? days.filter((d) => d !== i + 1) : [...days, i + 1].sort())}>{name}</Pill>)}
          </div>
        </div>
        <Problem>{problem}</Problem>
        {file && (busy ? (
          <div className="flex flex-wrap items-center gap-x-6"><p role="status">{busy}</p><Button look="link" onClick={() => void api.stop()}>Stop</Button></div>
        ) : (
          <div><Button disabled={!days.length} onClick={() => void plan()}>Make a plan</Button></div>
        ))}
      </Page>
    </>
  );
}
