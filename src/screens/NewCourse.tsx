import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useRef, useState } from "react";
import { api, toFail } from "../api";
import { useApp } from "../app-context";
import { readDocument } from "../document";
import { changeScreen } from "../motion";
import type { Sheet } from "../paginate";
import { forgetPdf, openPdf, readPages } from "../pdf";
import { simplifier } from "../simplify";
import { Button, Header, Page, plural, Problem, Title } from "../ui";
import { Loading, ReadingPages, Splitting } from "../waiting";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const Pill = ({ on, ...rest }: { on: boolean; onClick: () => void; children: string }) => (
  <button type="button" aria-pressed={on} className={`min-h-11 min-w-13 rounded-md border px-3 ${on ? "border-ink bg-ink text-paper" : "border-edge"}`} {...rest} />
);

export default function NewCourse() {
  const { go } = useApp();
  const [file, setFile] = useState<{ id: number; name: string; pages: number; sheets: Sheet[]; notes: string[] }>();
  const [minutes, setMinutes] = useState(45);
  const [days, setDays] = useState([1, 2, 3, 4, 5, 6, 7]);
  const [opening, setOpening] = useState(false);
  // While a plan is made: how many pages are read, then "splitting".
  const [making, setMaking] = useState<number | "splitting">();
  const stopped = useRef(false), asking = useRef(false);
  // Leaving the screen stops the work, and nothing jumps back to it later.
  useEffect(() => {
    stopped.current = false;
    return () => {
      stopped.current = true;
      if (asking.current) void api.stop();
    };
  }, []);
  const [problem, setProblem] = useState("");
  const [over, setOver] = useState(false);

  const add = async (path: string) => {
    setProblem("");
    setOpening(true);
    try {
      const [id, name, kind] = await api.importFile(path);
      forgetPdf();
      simplifier.forget();
      if (kind === "pdf") setFile({ id, name, pages: (await openPdf(id)).numPages, sheets: [], notes: [] });
      else {
        const { sheets, notes } = await readDocument(id, kind, path);
        if (!sheets.length) throw new Error("This file has no text to read.");
        setFile({ id, name, pages: sheets.length, sheets, notes });
      }
    } catch (e) {
      setProblem(toFail(e).message);
    }
    setOpening(false);
  };
  const choose = async () => {
    const path = await open({ multiple: false, filters: [{ name: "PDF, Word, or Markdown", extensions: ["pdf", "docx", "md", "markdown"] }] });
    if (path) await add(path);
  };
  const plan = async () => {
    if (!file) return;
    stopped.current = false;
    changeScreen(() => {
      setProblem("");
      setMaking(file.sheets.length ? "splitting" : 0);
    });
    try {
      const pages = file.sheets.length ? file.sheets.map((s) => s.text) : await readPages(await openPdf(file.id), (done) => {
        if (!stopped.current) setMaking(done);
        return !stopped.current;
      });
      if (stopped.current) return;
      setMaking("splitting");
      asking.current = true;
      await api.makePlan(file.id, pages, file.sheets.map((s) => s.html), minutes, days).finally(() => { asking.current = false; });
      if (stopped.current) return;
      await go({ at: "review", course: file.id });
    } catch (e) {
      if (stopped.current) return;
      const fail = toFail(e);
      changeScreen(() => {
        if (fail.kind !== "cancelled") setProblem(fail.message);
        setMaking(undefined);
      });
    }
  };
  // Reading stops here at once. Splitting stops when the AI program has ended.
  const stop = () => {
    if (making === "splitting") return void api.stop();
    stopped.current = true;
    changeScreen(() => setMaking(undefined));
  };

  const drop = useRef(add);
  drop.current = opening || file ? async () => {} : add;
  useEffect(() => {
    const stop = getCurrentWebview().onDragDropEvent(({ payload }) => {
      setOver(payload.type === "enter" || payload.type === "over");
      if (payload.type === "drop" && payload.paths[0]) void drop.current(payload.paths[0]);
    });
    return () => void stop.then((f) => f());
  }, []);

  if (file && making !== undefined) {
    const splitting = making === "splitting";
    return (
      <>
      <Header />
      <Page width="max-w-[640px]" className="items-center justify-center gap-6 text-center">
        {splitting ? <Splitting /> : <ReadingPages done={making} total={file.pages} />}
        <div className="flex flex-col gap-2">
          <div role="status"><Title>{splitting ? "Splitting it into chapters" : "Reading your file"}</Title></div>
          <p className="text-dim">{splitting ? "Looking for good places to stop each day. A long book can take a few minutes." : `Page ${Math.max(1, making)} of ${file.pages}`}</p>
        </div>
        <Button look="link" onClick={stop}>Stop</Button>
      </Page>
      </>
    );
  }
  return (
    <>
      <Header><Button look="plain" disabled={opening} onClick={() => void go({ at: "home" })}>Back</Button></Header>
      <Page width="max-w-[560px]" className="gap-8 pt-18">
        <Title>Add material</Title>
        {file ? (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-y border-line py-4">
            <div className="min-w-0">
              <div className="font-medium wrap-anywhere">{file.name}</div>
              <div className="text-dim">{plural(file.pages, "page")}</div>
              {file.notes.map((n) => <p key={n} className="mt-2">{n}</p>)}
            </div>
            <Button look="link" onClick={() => setFile(undefined)}>Use another file</Button>
          </div>
        ) : (
          <div className={`flex min-h-38 flex-col items-center justify-center gap-1 rounded-md border border-dashed p-6 text-center ${over ? "border-ink" : "border-edge"}`}>
            {opening ? <><Loading /><span role="status" className="mt-3">Opening your file</span></> : (
              <>
                <span>Drop a PDF, Word, or Markdown file here</span>
                <Button look="link" onClick={() => void choose()}>Choose a file</Button>
              </>
            )}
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
        {file && <div><Button disabled={!days.length} onClick={() => void plan()}>Make a plan</Button></div>}
      </Page>
    </>
  );
}
