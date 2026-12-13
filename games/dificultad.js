window.GameDifficulty = (function () {
  const STORAGE_KEY = "royal_arcade_difficulty";
  let current = localStorage.getItem(STORAGE_KEY) || "normal";
  let listeners = [];

  function setLevel(level) {
    current = level;
    localStorage.setItem(STORAGE_KEY, level);
    listeners.forEach((fn) => fn(current));
  }

  function mount(targetSelector = ".top") {
    const container = document.querySelector(targetSelector);
    if (!container) return;

    const wrap = document.createElement("label");
    wrap.style.cssText =
      "display:inline-flex;align-items:center;gap:6px;font-size:0.84rem;color:#cbd5e1;background:#0f172a;padding:5px 10px;border-radius:8px;border:1px solid #334155;";
    wrap.innerHTML = `
      <span>Dificultad:</span>
      <select id="diffSelect" style="background:#1e293b;color:#fbbf24;border:1px solid #475569;border-radius:6px;padding:3px 6px;font-weight:700;cursor:pointer;">
        <option value="facil">Fácil</option>
        <option value="normal">Normal</option>
        <option value="dificil">Difícil</option>
      </select>
    `;

    const select = wrap.querySelector("#diffSelect");
    select.value = current;
    select.addEventListener("change", () => setLevel(select.value));

    const resetBtn = container.querySelector("button");
    if (resetBtn) container.insertBefore(wrap, resetBtn);
    else container.appendChild(wrap);
  }

  return {
    mount,
    get: () => current,
    onChange: (fn) => listeners.push(fn),
  };
})();