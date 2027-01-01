// QR codes on printed route cards and trips, so the paper copy leads back to the live page (forecast,
// updates). The encoder (uqr, MIT, a few KB) loads on first use, not with the page.

/** Fill every empty `[data-qr]` element under root with a QR code of its data-qr text. */
export async function fillQr(root: ParentNode) {
  const slots = [...root.querySelectorAll<HTMLElement>("[data-qr]")].filter((el) => !el.firstChild);
  if (!slots.length) return;
  try {
    const { renderSVG } = await import("uqr");
    for (const el of slots) el.innerHTML = renderSVG(el.dataset.qr!, { border: 1 });
  } catch {
    /* offline before the encoder was saved: the printed link is still there */
  }
}
