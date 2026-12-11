import type { SVGProps } from "react";

function studioIcon(path: string) {
  return function StudioIcon(props: SVGProps<SVGSVGElement>) {
    return (
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor"
        strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
        <path d={path} />
      </svg>
    );
  };
}

export const AlertCircle = studioIcon("M8 3h8l5 5v8l-5 5H8l-5-5V8z M12 7v6m0 3v1");
export const AlertTriangle = studioIcon("M12 3 22 20H2z M12 9v5m0 2v1");
export const ArrowUp = studioIcon("M12 20V4m-7 7 7-7 7 7");
export const ArrowLeft = studioIcon("M20 12H4m7-7-7 7 7 7");
export const ArrowRight = studioIcon("M4 12h16m-7-7 7 7-7 7");
export const ArrowUpRight = studioIcon("M5 19 19 5M8 5h11v11");
export const BookOpen = studioIcon("M12 7 8 4H2v14h6l4 3 4-3h6V4h-6l-4 3v14");
export const BookmarkPlus = studioIcon("M17 11v10l-6-4-6 4V3h8 M18 3v6m-3-3h6");
export const Boxes = studioIcon("M3 8l6-3 6 3-6 3z M3 8v7l6 3v-7m0 7 6-3V8 M15 11l5 2v6l-5 2-4-2");
export const Check = studioIcon("M3.5 12.5 9 18 20.5 6.5");
export const CheckCircle2 = studioIcon("M19 12v6l-4 3H7l-4-4V7l4-4h8l2 2 M7 11l4 4L21 5");
export const ChevronDown = studioIcon("M4 8l8 8 8-8");
export const ChevronRight = studioIcon("M8 4l8 8-8 8");
export const Circle = studioIcon("M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z");
export const Clock3 = studioIcon("M20 7v10l-4 4H8l-4-4V7l4-4h8z M12 7v6h5");
export const Code2 = studioIcon("M7 7l-5 5 5 5m10-10 5 5-5 5m-4-13-3 16");
export const Compass = studioIcon("M3 8l5-5h8l5 5v8l-5 5H8l-5-5z M15.5 8.5l-2 5-5 2 2-5z");
export const Copy = studioIcon("M8 8h9l3 3v10H8z M5 16H3V3h11l2 2");
export const Database = studioIcon("M3 6l9-3 9 3-9 3z M3 6v12l9 3 9-3V6 M3 12l9 3 9-3");
export const Download = studioIcon("M12 2v13m-5-5 5 5 5-5 M3 16v5h18v-5");
export const Eye = studioIcon("M2 12q10-15 20 0-10 15-20 0z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0z");
export const FastForward = studioIcon("M3 5l8 7-8 7z M12 5l8 7-8 7z M22 5v14");
export const FileCode2 = studioIcon("M5 3h10l4 4v14H5z M9 10l-2 3 2 3m5-6 3 3-3 3");
export const FileText = studioIcon("M5 3h10l4 4v14H5z M14 3v5h5M8 12h8m-8 4h6");
export const Flag = studioIcon("M5 21V3h7l2 2h6l-3 4 3 4h-7l-2-2H5");
export const Folder = studioIcon("M3 5h7l2 3h9v11H3z");
export const FolderOpen = studioIcon("M3 17V5h7l2 3h7v2 M3 19l3-8h16l-3 8z");
export const FolderTree = studioIcon("M3 3h6l2 2h9v5H3z M6 10v9h5m-5-5h5m2-2h7v4h-7zm0 6h7v4h-7z");
export const GitBranch = studioIcon("M5 3h4v4H5z M5 17h4v4H5z M16 4h4v4h-4z M7 7v10m0-3h5l6-6");
export const GitCommitHorizontal = studioIcon("M2 12h6m8 0h6 M8 9l4-2 4 2v6l-4 2-4-2z");
export const HardDrive = studioIcon("M6 5h12l3 9v5H3v-5z M3 14h18m-5 3h2");
export const HelpCircle = studioIcon("M3 8l5-5h8l5 5v8l-5 5H8l-5-5z M8.5 9q0-3 3.5-3 4 0 4 3 0 2-4 4v1m0 2v1");
export const History = studioIcon("M3 4v6h6 M4 9a9 9 0 1 1 0 7 M12 6v7l4 2");
export const KanbanSquare = studioIcon("M3 4h18v16H3z M7 8v8m5-8v5m5-5v3");
export const KeyRound = studioIcon("M14 3h5l2 3v4l-4 3h-4l-7 8H3v-4l8-8V6z M16 7h1");
export const Layers = studioIcon("M2 8l10-5 10 5-10 5z M3 12l9 5 9-5m-18 4 9 5 9-5");
export const LayoutGrid = studioIcon("M3 4h7v7H3z M14 4h7v4h-7z M3 15h7v5H3z M14 12h7v8h-7z");
export const LayoutList = studioIcon("M3 4h18v16H3z M8 4v16m3-11h7m-7 6h5");
export const List = studioIcon("M3 5h2v2H3z M9 6h12 M3 11h2v2H3z M9 12h10 M3 17h2v2H3z M9 18h12");
export const ListChecks = studioIcon("M2 6l2 2 4-5m2 4h11 M2 15l2 2 4-5m2 4h11");
export const Loader2 = studioIcon("M21 12a9 9 0 1 1-9-9");
export const Lock = studioIcon("M4 10h16v11H4z M7 10V7a5 5 0 1 1 10 0v3m-5 4v3");
export const Maximize2 = studioIcon("M4 11V4h7 M4 4l6 6m10 3v7h-7m7 0-6-6");
export const MessageSquare = studioIcon("M3 4h18v13H9l-6 5z M7 9h10");
export const MessageSquareText = studioIcon("M3 4h18v13H9l-6 5z M7 8h10m-10 5h7");
export const Network = studioIcon("M9 2h6v5H9z M2 17h6v5H2z M16 17h6v5h-6z M12 7v5m-7 5v-5h14v5");
export const Pencil = studioIcon("M3 21l1-6L16 3l5 5L9 20z M13 6l5 5");
export const Plus = studioIcon("M12 4v16M4 12h16");
export const RefreshCw = studioIcon("M3 11a9 9 0 0 1 15-6l3 3m0-6v6h-6 M21 13a9 9 0 0 1-15 6l-3-3m0 6v-6h6");
export const RotateCcw = studioIcon("M3 3v7h7 M4 9a8.5 8.5 0 1 1 1 10");
export const Scissors = studioIcon("M4 3l15 17m0-17L4 20 M8 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0z M22 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0z");
export const Search = studioIcon("M16 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0z M14.5 15l6 6");
export const Server = studioIcon("M3 3h18v7H3z M3 14h18v7H3z M6 6.5h2m-2 11h2");
export const ShieldAlert = studioIcon("M12 2l8 4v8l-3 4-5 4-5-4-3-4V6z M12 7v6m0 3v1");
export const ShieldCheck = studioIcon("M12 2l8 4v8l-3 4-5 4-5-4-3-4V6z M8 11l3 3 5-6");
export const Sparkles = studioIcon("M10 4l2 6 6 2-6 2-2 6-2-6-6-2 6-2z M18 2v5m-2.5-2.5h5");
export const Table2 = studioIcon("M3 4h18v16H3z M3 9h18M9 9v11m-6-6h18");
export const Target = studioIcon("M17 4a9 9 0 1 0 3 4 M14 8a5 5 0 1 0 2 4 M12 12l8-9m-1 1v3h3");
export const Terminal = studioIcon("M2 4h20v16H2z M6 9l3 3-3 3m6 0h5");
export const Trash2 = studioIcon("M3 6h18M9 6V3h6v3 M6 6l1 15h10l1-15m-8 4v7m4-7v7");
export const Users = studioIcon("M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0z M2 21v-3l4-4h6l4 4v3 M16 4a4 4 0 0 1 0 7m2 3 4 4v3");
export const Workflow = studioIcon("M2 3h8v6H2z M14 15h8v6h-8z M6 9v9h8m-1-12h5v6");
export const Wrench = studioIcon("M21 3l-5 5-3-3 4-4a7 7 0 0 0-9 9l-6 7 4 4 7-7a7 7 0 0 0 8-11z");
export const X = studioIcon("M5 5l14 14M19 5 5 19");
export const ZoomIn = studioIcon("M16 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0z M14.5 15l6 6M6 10h7m-3.5-3.5v7");
export const ZoomOut = studioIcon("M16 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0z M14.5 15l6 6M6 10h7");
