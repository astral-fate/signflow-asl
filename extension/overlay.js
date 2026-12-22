// Puts the signer in the corner of the page. It is an extension frame, so the page cannot read what it shows. Drag the bar to move it.
(() => {
  if (document.getElementById("signflow-signer")) return;
  const box = document.createElement("div"), bar = document.createElement("div"), shut = document.createElement("button"), frame = document.createElement("iframe"); box.id = "signflow-signer";
  box.style.cssText = "all:initial;position:fixed;right:20px;bottom:20px;width:320px;max-width:calc(100vw - 24px);height:330px;z-index:2147483647;border-radius:18px;overflow:hidden;box-shadow:0 18px 50px #0007;background:#0b1730";
  bar.style.cssText = "all:initial;position:absolute;inset:0 0 auto;height:36px;box-sizing:border-box;padding:0 14px;display:flex;align-items:center;font:600 14px system-ui;color:#fff;cursor:move;touch-action:none;background:#0b1730"; bar.textContent = "SignFlow";
  shut.style.cssText = "all:initial;position:absolute;right:0;top:0;width:44px;height:36px;text-align:center;font:22px/36px system-ui;color:#fff;cursor:pointer"; shut.textContent = "\u00d7"; shut.setAttribute("aria-label", "Hide the signer"); shut.onclick = () => box.remove();
  frame.src = chrome.runtime.getURL("signer.html"); frame.title = "SignFlow signer"; frame.style.cssText = "all:initial;position:absolute;top:36px;left:0;width:100%;height:calc(100% - 36px);border:0";
  bar.onpointerdown = e => { const r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; bar.setPointerCapture(e.pointerId); bar.onpointermove = m => { box.style.left = Math.min(innerWidth - r.width, Math.max(0, m.clientX - dx)) + "px"; box.style.top = Math.min(innerHeight - r.height, Math.max(0, m.clientY - dy)) + "px"; box.style.right = box.style.bottom = "auto"; }; bar.onpointerup = () => bar.onpointermove = null; };
  box.append(frame, bar, shut); (document.fullscreenElement || document.documentElement).append(box);
})();
