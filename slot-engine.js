(() => {
  "use strict";

  // Congela referencias nativas críticas para reducir sobrescrituras simples de extensiones
  const nativeMathRandom = Math.random.bind(Math);
  const cryptoObj = window.crypto || window.msCrypto || null;
  const setTimeoutSafe = window.setTimeout.bind(window);
  const clearTimeoutSafe = window.clearTimeout.bind(window);

  function secureRandomFloat() {
    if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
      const arr = new Uint32Array(1);
      cryptoObj.getRandomValues(arr);
      return arr[0] / 4294967296; // [0, 1)
    }
    return nativeMathRandom();
  }

  function secureRandomInt(maxExclusive) {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) return 0;
    if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
      const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
      const arr = new Uint32Array(1);
      let val = 0;
      do {
        cryptoObj.getRandomValues(arr);
        val = arr[0];
      } while (val >= limit);
      return val % maxExclusive;
    }
    return Math.floor(nativeMathRandom() * maxExclusive);
  }

  class ProtectedSlotMachine {
    #REEL_POOL = Object.freeze([
      "7",
      "♛", "♛",
      "★", "★", "★",
      "🍒", "🍒", "🍒", "🍒", "🍒",
      "♦", "♦", "♦", "♦",
      "♥", "♥", "♥", "♥",
      "♠", "♠", "♠", "♠",
      "♣", "♣", "♣", "♣"
    ]);

    #ROYAL_SET = new Set(["7", "♛", "★"]);
    #SUIT_SET = new Set(["♦", "♥", "♠", "♣"]);
    #SYMBOL_HEIGHT = 112;

    #balance = 1000;
    #currentBet = 50;
    #isMaxBet = false;
    #spinning = false;
    #currentSymbols = ["7", "🍒", "♛"];
    #soundEnabled = true;
    #audioCtx = null;

    #draggingLever = false;
    #dragStartY = 0;
    #pullProgress = 0;
    #leverTriggered = false;
    #pendingTimers = new Set();

    constructor() {
      this.reels = [
        document.getElementById("r0"),
        document.getElementById("r1"),
        document.getElementById("r2")
      ];
      this.strips = this.reels.map((r) => r.querySelector(".reel-strip"));
      this.balEl = document.getElementById("bal");
      this.spinBtn = document.getElementById("spinBtn");
      this.msgEl = document.getElementById("msg");
      this.paytableEl = document.getElementById("paytable");
      this.betBtns = Array.from(document.querySelectorAll(".bet-btn"));
      this.soundBtn = document.getElementById("soundBtn");
      this.coinFxLayer = document.getElementById("coinFxLayer");
      this.coinTray = document.getElementById("coinTray");
      this.lever = document.getElementById("lever");
      this.leverShaft = document.getElementById("leverShaft");
      this.leverKnob = document.getElementById("leverKnob");

      this.#initStrips();
      this.#renderLever(0);
      this.#renderBalance();
      this.#updateBetUI();
      this.#bindEvents();
    }

    #schedule(fn, ms) {
      const id = setTimeoutSafe(() => {
        this.#pendingTimers.delete(id);
        fn();
      }, ms);
      this.#pendingTimers.add(id);
      return id;
    }

    #pickWeightedSymbol() {
      return this.#REEL_POOL[secureRandomInt(this.#REEL_POOL.length)];
    }

    #formatCompact(num) {
      const abs = Math.abs(num);
      const sign = num < 0 ? "-" : "";
      if (abs < 1000) return `${sign}${Math.round(abs)}`;

      const units = [
        { value: 1e12, suffix: "T" },
        { value: 1e9, suffix: "B" },
        { value: 1e6, suffix: "M" },
        { value: 1e3, suffix: "K" }
      ];

      for (const u of units) {
        if (abs >= u.value) {
          const scaled = abs / u.value;
          const formatted = scaled >= 100
            ? Math.round(scaled).toString()
            : scaled.toFixed(scaled >= 10 ? 1 : 2).replace(/\.?0+$/, "");
          return `${sign}${formatted}${u.suffix}`;
        }
      }
      return `${sign}${Math.round(abs)}`;
    }

    #formatExact(num) {
      return Math.round(num).toLocaleString("es-PE");
    }

    #ensureAudio() {
      if (!this.#soundEnabled) return null;
      if (!this.#audioCtx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (AudioContext) this.#audioCtx = new AudioContext();
      }
      if (this.#audioCtx && this.#audioCtx.state === "suspended") {
        this.#audioCtx.resume();
      }
      return this.#audioCtx;
    }

    #playLeverSound() {
      const ctx = this.#ensureAudio();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.14);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    }

    #playReelStopSound(reelIndex) {
      const ctx = this.#ensureAudio();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      const baseFreq = 190 + reelIndex * 35;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.08);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    }

    #playCoinClink(delaySec = 0) {
      const ctx = this.#ensureAudio();
      if (!ctx) return;
      const t = ctx.currentTime + delaySec;

      [2349.3, 3520].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = i === 0 ? "sine" : "triangle";
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.015, t + 0.06);
        gain.gain.setValueAtTime(i === 0 ? 0.11 : 0.05, t);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.19);
      });
    }

    #playWinFanfare(tier) {
      const ctx = this.#ensureAudio();
      if (!ctx) return;
      const notes = tier === "jackpot"
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98]
        : tier === "big"
          ? [523.25, 659.25, 783.99, 1046.5]
          : [587.33, 880];

      notes.forEach((freq, idx) => {
        const t = ctx.currentTime + idx * 0.09;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.34);
      });

      const coinCount = tier === "jackpot" ? 28 : tier === "big" ? 18 : 8;
      for (let c = 0; c < coinCount; c++) {
        this.#playCoinClink(0.14 + c * 0.075);
      }
    }

    #spawnCoinsBurst(count, tier) {
      if (!this.coinTray || !this.coinFxLayer) return;
      const trayRect = this.coinTray.getBoundingClientRect();
      const originX = trayRect.left + trayRect.width / 2;
      const originY = trayRect.top + trayRect.height / 2;

      for (let i = 0; i < count; i++) {
        this.#schedule(() => {
          const coin = document.createElement("div");
          const isChip = i % 3 === 1;
          coin.className = `casino-coin${isChip ? " chip" : ""}`;
          coin.textContent = isChip ? "★" : "$";

          const spread = tier === "jackpot" ? 360 : tier === "big" ? 260 : 170;
          const peakBase = tier === "jackpot" ? 135 : tier === "big" ? 95 : 65;

          const spreadX = (secureRandomFloat() - 0.5) * spread;
          const peakUp = -(70 + secureRandomFloat() * peakBase);
          const fallDown = 140 + secureRandomFloat() * 140;
          const rotDeg = (secureRandomFloat() > 0.5 ? 1 : -1) * (240 + secureRandomFloat() * 420);
          const dur = `${(1.05 + secureRandomFloat() * 0.55).toFixed(2)}s`;

          coin.style.left = `${originX - 17 + (secureRandomFloat() - 0.5) * 80}px`;
          coin.style.top = `${originY - 17}px`;
          coin.style.setProperty("--dx", `${spreadX.toFixed(0)}px`);
          coin.style.setProperty("--dy", `${peakUp.toFixed(0)}px`);
          coin.style.setProperty("--fall", `${fallDown.toFixed(0)}px`);
          coin.style.setProperty("--rot", `${rotDeg.toFixed(0)}deg`);
          coin.style.setProperty("--dur", dur);

          this.coinFxLayer.appendChild(coin);
          this.#schedule(() => coin.remove(), 1700);
        }, i * 55);
      }
    }

    #getSymbolClass(sym) {
      if (sym === "7") return "sym-7";
      if (sym === "★") return "sym-star";
      if (sym === "♛") return "sym-crown";
      if (sym === "🍒") return "sym-cherry";
      if (sym === "♦" || sym === "♥") return "sym-red";
      return "sym-black";
    }

    #createSymbolEl(sym) {
      const div = document.createElement("div");
      div.className = `symbol ${this.#getSymbolClass(sym)}`;
      div.textContent = sym;
      return div;
    }

    #getPrizes(bet) {
      return {
        sevenTriple: bet * 40,
        crownTriple: bet * 15,
        starTriple: bet * 8,
        suitTriple: bet * 3,
        anyRoyalTriple: bet * 5,
        cherryDouble: bet * 2,
        cherrySingle: bet
      };
    }

    #setControlsDisabled(disabled) {
      this.spinBtn.disabled = disabled;
      this.betBtns.forEach((b) => {
        b.disabled = disabled;
      });
      this.lever.classList.toggle("disabled", disabled);
    }

    #renderBalance() {
      this.balEl.textContent = this.#formatCompact(this.#balance);
      if (this.balEl.parentElement) {
        this.balEl.parentElement.title = `Exacto: ${this.#formatExact(this.#balance)} fichas`;
      }
    }

    #updateBetUI() {
      if (this.#isMaxBet) {
        this.#currentBet = this.#balance > 0 ? this.#balance : 50;
      } else if (this.#balance > 0 && this.#currentBet > this.#balance) {
        this.#currentBet = this.#balance;
      }

      const p = this.#getPrizes(this.#currentBet);
      this.spinBtn.textContent = `Tirar Palanca (${this.#formatCompact(this.#currentBet)} fichas)`;
      this.spinBtn.title = `Apostar exactamente ${this.#formatExact(this.#currentBet)} fichas`;
      this.paytableEl.textContent =
        `777 = ${this.#formatCompact(p.sevenTriple)} · ♛♛♛ = ${this.#formatCompact(p.crownTriple)} · ★★★ = ${this.#formatCompact(p.starTriple)} · ` +
        `3x Royal = ${this.#formatCompact(p.anyRoyalTriple)} · Palos x3 = ${this.#formatCompact(p.suitTriple)} · 🍒x2 = ${this.#formatCompact(p.cherryDouble)} · 🍒x1 = ${this.#formatCompact(p.cherrySingle)}`;
    }

    #renderLever(progress) {
      const angle = 1.35 - progress * 2.5;
      const armLength = 80;
      const tipY = Math.sin(angle) * armLength;
      const scaleY = tipY / armLength;

      this.leverShaft.style.transform = `scaleY(${scaleY})`;

      const knobOffsetY = 80 - tipY;
      const depthScale = 1 + Math.cos(angle) * 0.22;
      this.leverKnob.style.transform = `translate(-50%, calc(-50% + ${knobOffsetY}px)) scale(${depthScale})`;
    }

    #animateLeverPull() {
      this.lever.classList.remove("dragging");
      this.#renderLever(1);
      this.#schedule(() => {
        this.#renderLever(0);
      }, 240);
    }

    #startSpin(fromLever = false) {
      if (this.#spinning) return;
      this.#ensureAudio();
      this.#playLeverSound();

      if (fromLever && !this.#leverTriggered) {
        this.#leverTriggered = true;
        this.#animateLeverPull();
      }

      if (this.#balance <= 0) {
        this.#balance = 250;
        this.msgEl.textContent = "Recarga de emergencia: 250 fichas.";
        this.#renderBalance();
        this.#updateBetUI();
      }

      const activeBet = Math.min(this.#currentBet, this.#balance);
      if (!Number.isFinite(activeBet) || activeBet <= 0) return;

      this.#balance -= activeBet;
      this.#renderBalance();

      this.#spinning = true;
      this.#setControlsDisabled(true);
      this.msgEl.textContent = "Girando rodillos...";

      const finals = Object.freeze([
        this.#pickWeightedSymbol(),
        this.#pickWeightedSymbol(),
        this.#pickWeightedSymbol()
      ]);

      this.reels.forEach((reel, idx) => {
        reel.classList.remove("winner");
        const strip = this.strips[idx];
        const steps = 18 + idx * 7;
        const sequence = [];

        sequence.push(finals[idx]);
        for (let i = 1; i < steps; i++) {
          sequence.push(this.#pickWeightedSymbol());
        }
        sequence.push(this.#currentSymbols[idx]);

        strip.style.transition = "none";
        strip.innerHTML = "";
        sequence.forEach((sym) => strip.appendChild(this.#createSymbolEl(sym)));

        const startOffset = -(sequence.length - 1) * this.#SYMBOL_HEIGHT;
        strip.style.transform = `translateY(${startOffset}px)`;
        strip.offsetHeight;

        const duration = 1.2 + idx * 0.45;
        reel.classList.add("spinning");

        strip.style.transition = `transform ${duration}s cubic-bezier(0.15, 0.88, 0.25, 1.04)`;
        strip.style.transform = "translateY(0px)";

        this.#schedule(() => {
          reel.classList.remove("spinning");
        }, duration * 750);

        this.#schedule(() => {
          this.#playReelStopSound(idx);
        }, duration * 950);

        if (idx === 2) {
          this.#schedule(() => {
            this.#currentSymbols = [...finals];
            this.#spinning = false;
            this.#leverTriggered = false;
            this.#setControlsDisabled(false);
            this.#evaluateWin(finals, activeBet);
          }, duration * 1000 + 50);
        }
      });
    }

    #evaluateWin(finals, betUsed) {
      const [a, b, c] = finals;
      const p = this.#getPrizes(betUsed);

      let prize = 0;
      let label = "";
      let tier = "small";
      const winningIndices = [];

      if (a === b && b === c) {
        winningIndices.push(0, 1, 2);
        if (a === "7") {
          prize = p.sevenTriple;
          label = `¡JACKPOT 777! Ganaste ${this.#formatCompact(prize)} fichas.`;
          tier = "jackpot";
        } else if (a === "♛") {
          prize = p.crownTriple;
          label = `¡TRIPLE CORONA! Ganaste ${this.#formatCompact(prize)} fichas.`;
          tier = "big";
        } else if (a === "★") {
          prize = p.starTriple;
          label = `¡TRIPLE ESTRELLA! Ganaste ${this.#formatCompact(prize)} fichas.`;
          tier = "big";
        } else if (this.#SUIT_SET.has(a)) {
          prize = p.suitTriple;
          label = `Triple ${a}: ganaste ${this.#formatCompact(prize)} fichas.`;
          tier = "small";
        }
      } else if (this.#ROYAL_SET.has(a) && this.#ROYAL_SET.has(b) && this.#ROYAL_SET.has(c)) {
        prize = p.anyRoyalTriple;
        label = `¡Combo Royal (7/♛/★)! Ganaste ${this.#formatCompact(prize)} fichas.`;
        tier = "big";
        winningIndices.push(0, 1, 2);
      } else {
        finals.forEach((sym, i) => {
          if (sym === "🍒") winningIndices.push(i);
        });
        if (winningIndices.length === 2) {
          prize = p.cherryDouble;
          label = `¡Doble cereza 🍒! Ganaste ${this.#formatCompact(prize)} fichas.`;
          tier = "small";
        } else if (winningIndices.length === 1) {
          prize = p.cherrySingle;
          label = `Cereza 🍒: recuperas ${this.#formatCompact(prize)} fichas.`;
          tier = "small";
        }
      }

      if (prize > 0 && Number.isFinite(prize)) {
        this.#balance += prize;
        this.msgEl.textContent = label;
        winningIndices.forEach((i) => this.reels[i].classList.add("winner"));
        this.#spawnCoinsBurst(tier === "jackpot" ? 28 : tier === "big" ? 18 : 8, tier);
        this.#playWinFanfare(tier);
      } else {
        this.msgEl.textContent = this.#balance === 0
          ? "Sin fichas. Pulsa para recargar 250."
          : "Sin premio en esta línea.";
      }

      this.#renderBalance();
      this.#updateBetUI();
    }

    #initStrips() {
      this.strips.forEach((strip, idx) => {
        strip.appendChild(this.#createSymbolEl(this.#currentSymbols[idx]));
      });
    }

    #bindEvents() {
      this.soundBtn.addEventListener("click", (e) => {
        if (!e.isTrusted) return;
        this.#soundEnabled = !this.#soundEnabled;
        this.soundBtn.classList.toggle("muted", !this.#soundEnabled);
        this.soundBtn.textContent = this.#soundEnabled ? "🔊 Sonido" : "🔇 Silencio";
        if (this.#soundEnabled) this.#ensureAudio();
      });

      this.lever.addEventListener("pointerdown", (e) => {
        if (!e.isTrusted || this.#spinning) return;
        this.#draggingLever = true;
        this.#leverTriggered = false;
        this.#dragStartY = e.clientY;
        this.#pullProgress = 0;
        this.lever.classList.add("dragging");
        this.lever.setPointerCapture(e.pointerId);
      });

      this.lever.addEventListener("pointermove", (e) => {
        if (!this.#draggingLever || this.#spinning) return;
        const deltaY = Math.max(0, e.clientY - this.#dragStartY);
        this.#pullProgress = Math.min(1, deltaY / 115);
        this.#renderLever(this.#pullProgress);

        if (this.#pullProgress >= 0.65 && !this.#leverTriggered) {
          this.#leverTriggered = true;
          this.#startSpin(true);
        }
      });

      const releaseLever = () => {
        if (!this.#draggingLever) return;
        this.#draggingLever = false;
        this.lever.classList.remove("dragging");
        this.#renderLever(0);
        if (!this.#leverTriggered && this.#pullProgress > 0.12 && !this.#spinning) {
          this.#leverTriggered = true;
          this.#startSpin(true);
        }
        this.#pullProgress = 0;
      };

      this.lever.addEventListener("pointerup", releaseLever);
      this.lever.addEventListener("pointercancel", releaseLever);

      this.lever.addEventListener("click", (e) => {
        if (!e.isTrusted || this.#spinning || this.#leverTriggered) return;
        this.#leverTriggered = true;
        this.#animateLeverPull();
        this.#startSpin(true);
      });

      this.lever.addEventListener("keydown", (e) => {
        if (!e.isTrusted) return;
        if ((e.key === "Enter" || e.key === " ") && !this.#spinning) {
          e.preventDefault();
          this.#leverTriggered = true;
          this.#animateLeverPull();
          this.#startSpin(true);
        }
      });

      this.betBtns.forEach((btn) => {
        btn.addEventListener("click", (e) => {
          if (!e.isTrusted || this.#spinning) return;
          this.betBtns.forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");

          const val = btn.dataset.bet;
          if (val === "max") {
            this.#isMaxBet = true;
            this.#currentBet = this.#balance > 0 ? this.#balance : 50;
          } else {
            this.#isMaxBet = false;
            this.#currentBet = Number(val);
          }
          this.#updateBetUI();
        });
      });

      this.spinBtn.addEventListener("click", (e) => {
        if (!e.isTrusted) return;
        this.#startSpin(false);
      });
    }
  }

  new ProtectedSlotMachine();
})();
