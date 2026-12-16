// Blocks inspect on the player site: no right-click menu (desktop mouse only;
// copy / paste and the phone long-press menu keep working), no DevTools / view-
// source shortcuts, and once DevTools is open anyway the page keeps stopping in
// the debugger, so the console and network panels can't be used in peace.
// On by default; VITE_DEVTOOLS_GUARD=false turns it off (e.g. while
// developing). Vite reads the value at build / dev-server start.
const ENABLED = import.meta.env.VITE_DEVTOOLS_GUARD !== "false";

/** F12, Ctrl+Shift+I/J/C, Ctrl+U (and Cmd+Option+I/J/C, Cmd+Option+U on Mac). */
const isDevtoolsShortcut = (e) => {
  const key = String(e.key || "").toLowerCase();
  if (key === "f12") return true;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && (e.shiftKey || e.altKey) && ["i", "j", "c"].includes(key)) return true;
  if (mod && key === "u") return true;
  return false;
};

/** Call once before the first render. */
export const startDevtoolsGuard = () => {
  if (!ENABLED || typeof window === "undefined") return;

  const block = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };
  // Right-click menu is blocked only for a mouse on page content. A long-press on a
  // phone/tablet fires "contextmenu" too, and blocking it kills the native
  // select / copy / paste menu, so touch long-presses, selected text and every
  // input / textarea / contenteditable field are left alone.
  const isTouchScreen = window.matchMedia("(hover: none), (pointer: coarse)").matches;
  window.addEventListener("contextmenu", (e) => {
    if (isTouchScreen) return;
    if (e.pointerType && e.pointerType !== "mouse") return;
    if (e.target?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
    if (window.getSelection()?.toString()) return;
    block(e);
  }, true);
  window.addEventListener("keydown", (e) => {
    if (isDevtoolsShortcut(e)) block(e);
  }, true);

  // Built at run time so the production minifier can't strip the statement.
  // With DevTools closed it does nothing; with it open, it pauses every time.
  const trap = new Function("debugger");
  window.setInterval(() => trap(), 300);
};
