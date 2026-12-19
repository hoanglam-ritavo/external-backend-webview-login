const paths = {
  home: "M3 10 12 3l9 7v9a2 2 0 0 1-2 2h-5v-7h-4v7H5a2 2 0 0 1-2-2z",
  tasks:
    "M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M9 3h6v4H9zM8 14l3 3 5-6",
  user: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm-12 13v-1a7 6 0 0 1 7-6h2a7 6 0 0 1 7 6v1",
  settings:
    "M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm6 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  plus: "M12 5v14M5 12h14",
  right: "m9 6 6 6-6 6",
  back: "m11 5-7 7 7 7M4 12h16",
  edit: "M4 16 16 4q2-2 4 0t0 4L8 20l-5 1ZM14 6l4 4",
  trash: "M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7",
  chart: "M5 20v-6m7 6V4m7 16V9",
  refresh: "M3 11a9 9 0 0 1 15-5l3 3m0-6v6h-6m6 4a9 9 0 0 1-15 5l-3-3m0 6v-6h6",
  code: "m7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18",
  logout: "M10 4H4v16h6m5-13 5 5-5 5m5-5H9",
  shield: "m12 2 8 3v6q0 7-8 11-8-4-8-11V5z M8 12l3 3 5-6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
  check: "m4 12 5 5L20 6",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      height="20"
      width="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
