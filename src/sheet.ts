// Phone bottom sheets (the peak panel and the list): drag the grip to resize between a low, a middle
// and a full height, or down past the low height to close. Tapping the grip (or Enter/Space on it)
// switches between middle and full. Only active at phone widths; desktop layouts ignore it.
const STOPS = [0.32, 0.72, 0.92]; // share of the viewport height
const isPhone = () => window.matchMedia("(max-width: 720px)").matches;

export function makeSheet(el: HTMLElement, grip: HTMLButtonElement, onClose: () => void) {
  let stop = 1;
  let startY = 0;
  let startH = 0;
  let dragging = false;
  let moved = false;
  let swallowClick = false; // the click that follows a drag

  const apply = (h: number | null) => {
    el.style.height = h == null ? "" : `${Math.round(h)}px`;
    grip.setAttribute("aria-expanded", String(stop === STOPS.length - 1));
    grip.setAttribute("aria-label", stop === STOPS.length - 1 ? "Make details smaller" : "Make details taller");
  };
  const toStop = (i: number) => {
    stop = i;
    el.classList.remove("dragging");
    apply(window.innerHeight * STOPS[i]);
    el.dispatchEvent(new Event("sheetresize"));
  };

  grip.addEventListener("pointerdown", (e) => {
    if (!isPhone()) return;
    dragging = true;
    moved = false;
    startY = e.clientY;
    startH = el.getBoundingClientRect().height;
    grip.setPointerCapture(e.pointerId);
    el.classList.add("dragging");
  });
  grip.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dy = e.clientY - startY;
    if (Math.abs(dy) > 4) moved = true;
    apply(Math.min(window.innerHeight * 0.95, Math.max(80, startH - dy)));
  });
  const end = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    el.classList.remove("dragging");
    if (!moved) return; // a tap: handled by click
    swallowClick = true;
    setTimeout(() => (swallowClick = false), 0);
    const h = startH - (e.clientY - startY);
    const share = h / window.innerHeight;
    if (share < STOPS[0] - 0.1) {
      toStop(1);
      el.style.height = "";
      onClose();
      return;
    }
    let best = 0;
    STOPS.forEach((s, i) => {
      if (Math.abs(s - share) < Math.abs(STOPS[best] - share)) best = i;
    });
    toStop(best);
  };
  grip.addEventListener("pointerup", end);
  grip.addEventListener("pointercancel", end);
  grip.addEventListener("click", () => {
    if (!isPhone() || swallowClick) return;
    toStop(stop === STOPS.length - 1 ? 1 : STOPS.length - 1);
  });
  // Back to the default height when the layout changes (e.g. rotating the phone, or widening past 720 px).
  window.matchMedia("(max-width: 720px)").addEventListener("change", () => {
    stop = 1;
    apply(null);
  });

  return {
    /** Reset to the middle height (when the sheet opens). */
    reset() {
      stop = 1;
      apply(null);
    },
  };
}
