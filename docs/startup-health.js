/* Polaris G1: recover visibly from a failed application module without exposing record details. */
(function () {
  "use strict";
  let shown=false;
  function showRecovery() {
    if(shown)return;
    const root=document.getElementById("app");
    if(!root||!root.querySelector(".boot"))return;
    shown=true;
    const panel=document.createElement("section");
    panel.className="boot";
    panel.setAttribute("role","alert");
    const title=document.createElement("h1");
    title.textContent="Unable to open your workspace";
    const message=document.createElement("p");
    message.textContent="Check your connection and reload. No records have been changed by this recovery screen.";
    const retry=document.createElement("button");
    retry.type="button"; retry.className="btn"; retry.textContent="Reload workspace";
    retry.addEventListener("click",()=>location.reload());
    panel.append(title,message,retry);
    root.replaceChildren(panel);
  }
  window.addEventListener("error",event=>{
    if(event.target instanceof HTMLScriptElement||event.target===window)showRecovery();
  },true);
  window.addEventListener("unhandledrejection",showRecovery);
  window.setTimeout(showRecovery,45000);
})();
