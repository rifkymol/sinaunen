import { useState } from "react";
import { api, type Ai } from "../api";
import { useApp } from "../app-context";
import { Button, Header, Page, Title } from "../ui";
import AiPicker from "./AiPicker";

export default function Connect() {
  const { go } = useApp();
  const [ai, setAi] = useState<Ai | null>(null);
  return (
    <>
      <Header><span className="flex min-h-11 items-center font-semibold">Sinaunen</span></Header>
      <Page width="max-w-[560px]" className="gap-8 pt-18">
        <div data-in="" className="flex flex-col gap-1.5">
          <Title>Connect your AI</Title>
          <p className="text-dim">Sinaunen is free and uses the AI plan you already have. It works through the Claude Code CLI or the Codex CLI. You only need one, and you don't need the desktop app.</p>
        </div>
        <AiPicker ai={ai} onPick={setAi} />
        <p className="text-dim">Sinaunen never sees your password. Your material and explanations are sent to the AI you choose.</p>
        <div><Button disabled={!ai} onClick={() => ai && void api.setAi(ai).then(() => go({ at: "home" }))}>Continue</Button></div>
      </Page>
    </>
  );
}
