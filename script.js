const pages = Array.from(document.querySelectorAll(".page"));
const pageButtons = Array.from(document.querySelectorAll(".pager-num"));
const prevButton = document.querySelector("#prev-page");
const nextButton = document.querySelector("#next-page");

let current = 0;

function showPage(index) {
  if (index < 0 || index >= pages.length) return;
  current = index;

  pages.forEach((page, i) => {
    const active = i === current;
    page.hidden = !active;
    page.classList.toggle("is-active", active);
  });

  pageButtons.forEach((btn, i) => {
    const active = i === current;
    btn.classList.toggle("is-active", active);
    if (active) {
      btn.setAttribute("aria-current", "page");
    } else {
      btn.removeAttribute("aria-current");
    }
  });

  if (prevButton) prevButton.disabled = current === 0;
  if (nextButton) nextButton.disabled = current === pages.length - 1;
  window.suikaGame?.setActive(current === 1);
}

prevButton?.addEventListener("click", () => showPage(current - 1));
nextButton?.addEventListener("click", () => showPage(current + 1));
pageButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = Number(btn.dataset.goto) - 1;
    if (!Number.isNaN(target)) showPage(target);
  });
});

window.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = e.target?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;

  if (e.key === "ArrowLeft") {
    e.preventDefault();
    showPage(current - 1);
  } else if (e.key === "ArrowRight") {
    e.preventDefault();
    showPage(current + 1);
  }
});

showPage(0);
