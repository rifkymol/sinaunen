// Buttons that show only an icon. Their name appears when you point at them or reach them with the keyboard.
import type { ComponentProps } from "react";

const PATHS = {
  home: "M3.5 9.5 11 3.5l7.5 6V18a1 1 0 0 1-1 1h-4v-5.5h-5V19h-4a1 1 0 0 1-1-1z",
  progress: "M4 18.5v-6M11 18.5v-15M18 18.5V9",
  settings: "M3 7h9.2M16.8 7H19M3 15h2.2M9.8 15H19M16.8 7a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 0 1 4.6 0zM9.8 15a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 0 1 4.6 0z",
  previous: "M13.5 5l-6 6 6 6",
  next: "M8.5 5l6 6-6 6",
  simple: "M4 6h14M4 11h9M4 16h5",
  both: "M3.5 4.5h15v13h-15zM11 4.5v13",
  single: "M5.5 3.5h11v15h-11zM8.5 8h5M8.5 11.5h5",
  feedback: "M4 4.5h14v10h-7l-4 3.5v-3.5H4z",
  notes: "M4 18l1-4L14.5 4.5l3 3L8 17zM12.5 6.5l3 3",
  earlier: "M4 11a7 7 0 1 0 2.2-5.1L4 8M4 4v4h4M11 7.5V11l2.5 1.5",
  dark: "M18 12.8A7.5 7.5 0 0 1 9.2 4 7.5 7.5 0 1 0 18 12.8z",
  out: "M5 11h12",
  in: "M5 11h12M11 5v12",
};
export type Icon = keyof typeof PATHS;

type Props = ComponentProps<"button"> & { icon: Icon; name: string; tip: "right" | "left" | "below"; count?: number };
export const IconButton = ({ icon, name, tip, count, className = "", ...rest }: Props) => (
  <button type="button" aria-label={count ? `${name}, ${count}` : name} {...rest}
    className={`icon-button relative grid size-10 flex-none place-items-center rounded-[9px] text-dim enabled:hover:text-ink disabled:text-[#4A4A4A] aria-pressed:bg-pick aria-pressed:text-ink aria-[current=page]:bg-pick aria-[current=page]:text-ink ${className}`}>
    <svg aria-hidden="true" viewBox="0 0 22 22" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[icon]} /></svg>
    {!!count && <span aria-hidden="true" className="absolute top-0.5 right-px min-w-4 rounded-full bg-again text-center text-[11px] leading-4 font-semibold text-paper">{count}</span>}
    <span aria-hidden="true" className={`tip tip-${tip}`}>{name}</span>
  </button>
);

export const Logo = () => (
  <svg role="img" aria-label="Sinaunen" viewBox="264 228 496 604" className="h-9 w-[30px] flex-none">
    <rect x="268" y="232" width="224" height="224" rx="44" fill="#3FB950" />
    <g fill="none" stroke="#fff" strokeWidth="32"><rect x="548" y="248" width="192" height="192" rx="28" /><rect x="284" y="512" width="192" height="192" rx="28" /></g>
    <path d="M576 496H712a44 44 0 0 1 44 44V828L648 720H576a44 44 0 0 1-44-44V540a44 44 0 0 1 44-44Z" fill="#fff" />
  </svg>
);
