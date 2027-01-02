import { useEffect, useMemo, useState } from "react";
import { api, toFail, type Overview } from "./api";
import { AppContext, type AppState, type Screen } from "./app-context";
import { changeScreen } from "./motion";
import Connect from "./screens/Connect";
import CourseChapters from "./screens/CourseChapters";
import Details from "./screens/Details";
import Exam from "./screens/Exam";
import Footer from "./screens/Footer";
import Home from "./screens/Home";
import NewCourse from "./screens/NewCourse";
import Progress from "./screens/Progress";
import ReviewPlan from "./screens/ReviewPlan";
import Settings from "./screens/Settings";
import Sidebar from "./screens/Sidebar";
import Study from "./screens/Study";
import WindowButtons, { mac } from "./screens/Window";
import { Header } from "./ui";
import { findUpdate } from "./update";

// These screens need all the room and attention.
const ALONE: Screen["at"][] = ["connect", "study", "exam"];
// A restart for an update is only offered where no work is going on.
const CALM: Screen["at"][] = ["home", "progress", "settings"];
const HALF_A_DAY = 12 * 3600_000;

export default function App() {
  const [data, setData] = useState<Overview>();
  const [screen, setScreen] = useState<Screen>({ at: "home" });
  const [problem, setProblem] = useState("");

  useEffect(() => {
    api.overview().then((d) => {
      if (!d.ai) setScreen({ at: "connect" });
      setData(d);
    }, (e) => setProblem(toFail(e).message));
  }, []);

  useEffect(() => {
    const look = () => void findUpdate(HALF_A_DAY);
    look();
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, []);

  // A new day can start while the app is open. The plan catches up when the learner comes back to it.
  const today = data?.today;
  useEffect(() => {
    if (!today || screen.at !== "home") return;
    const look = () => void api.overview().then((d) => d.today !== today && setData(d));
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [today, screen.at]);

  const app = useMemo<AppState | null>(() => data && {
    data,
    refresh: async () => {
      const next = await api.overview();
      setData(next);
      return next;
    },
    go: async (to, keepTitle) => {
      const next = await api.overview();
      changeScreen(() => {
        setData(next);
        setScreen(to);
      }, keepTitle);
    },
  } || null, [data]);

  if (!app) return <><WindowButtons />{problem && <><Header /><p className="p-7">Sinaunen couldn't open its data. {problem}</p></>}</>;
  const menu = !ALONE.includes(screen.at);
  return (
    <AppContext.Provider value={app}>
      <WindowButtons />
      <div className={`flex h-screen flex-col overflow-hidden ${mac ? "mac" : ""}`}>
        <div className="flex min-h-0 flex-1">
          {menu && <Sidebar at={screen.at} />}
          <div className="flex min-w-0 flex-1 flex-col">
            {screen.at === "home" && <Home />}
            {screen.at === "connect" && <Connect />}
            {screen.at === "new" && <NewCourse />}
            {screen.at === "review" && <ReviewPlan course={screen.course} />}
            {screen.at === "study" && <Study key={screen.chapter} id={screen.chapter} />}
            {screen.at === "exam" && <Exam key={screen.course} id={screen.course} />}
            {screen.at === "details" && <Details key={screen.chapter} id={screen.chapter} page={screen.page} back={screen.back} />}
            {screen.at === "course" && <CourseChapters id={screen.course} back={screen.back} />}
            {screen.at === "progress" && <Progress />}
            {screen.at === "settings" && <Settings />}
          </div>
        </div>
        {screen.at !== "connect" && app.data.ai && <Footer ai={app.data.ai} calm={CALM.includes(screen.at)} />}
      </div>
    </AppContext.Provider>
  );
}
