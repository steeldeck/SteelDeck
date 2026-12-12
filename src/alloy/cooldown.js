(() => {
  const COOLDOWN_KEY = "steeldeck_alloy_media_cooldown_until";
  const DEFAULT_COOLDOWN_SEC = 600; // 10 minutos para MP3 / MP4
  let detectedBackendUrl = window.ALLOY_BACKEND_URL || "https://steeldeck.onrender.com";
  let selectedFormat = "mp3";
  const activeMediaJobs = new Set();

  function startMediaCooldown(seconds = DEFAULT_COOLDOWN_SEC) {
    const sec = Math.max(1, Math.ceil(Number(seconds) || DEFAULT_COOLDOWN_SEC));
    const until = Date.now() + sec * 1000;
    const current = Number(localStorage.getItem(COOLDOWN_KEY) || 0);
    if (until > current) {
      localStorage.setItem(COOLDOWN_KEY, String(until));
    }
    updateCooldownUI();
  }

  function getRemainingSec() {
    const until = Number(localStorage.getItem(COOLDOWN_KEY) || 0);
    const rem = Math.ceil((until - Date.now()) / 1000);
    if (rem <= 0 && until > 0) {
      localStorage.removeItem(COOLDOWN_KEY);
    }
    return Math.max(0, rem);
  }

  function formatMMSS(totalSec) {
    const m = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const s = String(totalSec % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  function detectFormatFromDOM() {
    // 1. Verifica pelo seletor de qualidade visível
    const selects = Array.from(document.querySelectorAll("select"));
    for (const sel of selects) {
      const val = `${sel.value} ${sel.options[sel.selectedIndex]?.text || ""}`.toUpperCase();
      if (val.includes("KBPS")) return "mp3";
      if (val.includes("1080") || val.includes("720") || val.includes("480") || val.includes("HD")) return "mp4";
      if (val.includes("EBOOK") || val.includes("A4") || val.includes("PDF")) return "pdf";
    }

    // 2. Verifica pelos cartões de formato (PDF / MP3 / MP4) com borda dourada/ativa
    const candidates = Array.from(document.querySelectorAll("button, [role='button'], div")).filter((el) => {
      const txt = (el.textContent || "").trim().toUpperCase();
      return (
        el.children.length <= 4 &&
        (txt.startsWith("PDF") || txt.startsWith("MP3") || txt.startsWith("MP4"))
      );
    });

    for (const el of candidates) {
      const style = getComputedStyle(el);
      const border = `${style.borderColor} ${style.boxShadow}`.toLowerCase();
      const isGold =
        el.classList.contains("active") ||
        el.classList.contains("selected") ||
        el.getAttribute("aria-pressed") === "true" ||
        border.includes("200, 157") ||
        border.includes("212, 175") ||
        border.includes("234, 179") ||
        border.includes("245, 158") ||
        border.includes("250, 204");
      if (isGold) {
        const txt = (el.textContent || "").trim().toUpperCase();
        if (txt.startsWith("PDF")) return "pdf";
        if (txt.startsWith("MP3")) return "mp3";
        if (txt.startsWith("MP4")) return "mp4";
      }
    }

    return selectedFormat;
  }

  function findConvertButton() {
    return Array.from(document.querySelectorAll("button")).find((btn) =>
      /CONVERTER AGORA|A CONVERTER/i.test(btn.textContent || "")
    );
  }

  function updateCooldownUI() {
    selectedFormat = detectFormatFromDOM();
    const btn = findConvertButton();
    if (!btn) return;

    let timerBox = document.getElementById("alloy-cooldown-timer");
    if (!timerBox) {
      timerBox = document.createElement("div");
      timerBox.id = "alloy-cooldown-timer";
      timerBox.style.cssText = [
        "margin-top: 10px",
        "padding: 10px 14px",
        "border: 1px solid #c89d28",
        "background: rgba(200, 157, 40, 0.08)",
        "color: #e0b84c",
        "font-family: monospace",
        "font-size: 12px",
        "letter-spacing: 0.6px",
        "text-align: center",
        "text-transform: uppercase",
        "display: none",
      ].join(";");
      btn.insertAdjacentElement("afterend", timerBox);
    }

    const rem = getRemainingSec();
    const isConverting = /A CONVERTER/i.test(btn.textContent || "");

    // PDF não tem limitação de tempo; MP3 e MP4 respeitam o cronómetro de 10 minutos
    if (rem > 0 && selectedFormat !== "pdf") {
      timerBox.textContent = `⏱ PRÓXIMA CONVERSÃO MP3 / MP4 EM ${formatMMSS(rem)} · PDF SEM LIMITE`;
      timerBox.style.display = "block";
      if (!isConverting) {
        btn.disabled = true;
        btn.style.opacity = "0.45";
        btn.style.cursor = "not-allowed";
      }
    } else {
      timerBox.style.display = "none";
      if (!isConverting) {
        btn.disabled = false;
        btn.style.opacity = "1";
        btn.style.cursor = "pointer";
      }
    }
  }

  // Deteta cliques nos botões de formato (PDF, MP3, MP4)
  document.addEventListener(
    "click",
    (e) => {
      const target = e.target instanceof Element ? e.target.closest("button, [role='button'], div") : null;
      if (!target) return;

      const txt = (target.textContent || "").trim().toUpperCase();
      if (target.children.length <= 4) {
        if (txt.startsWith("PDF")) {
          selectedFormat = "pdf";
          setTimeout(updateCooldownUI, 20);
        } else if (txt.startsWith("MP3")) {
          selectedFormat = "mp3";
          setTimeout(updateCooldownUI, 20);
        } else if (txt.startsWith("MP4")) {
          selectedFormat = "mp4";
          setTimeout(updateCooldownUI, 20);
        }
      }

      // Bloqueia clique em CONVERTER AGORA se MP3/MP4 ainda estiver em cooldown
      const convertBtn = e.target instanceof Element ? e.target.closest("button") : null;
      if (convertBtn && /CONVERTER AGORA/i.test(convertBtn.textContent || "")) {
        const fmt = detectFormatFromDOM();
        if (fmt !== "pdf" && getRemainingSec() > 0) {
          e.preventDefault();
          e.stopImmediatePropagation();
          updateCooldownUI();
        }
      }
    },
    true
  );

  // Interceta fetch para sincronizar automaticamente o cooldown com o backend
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const urlStr = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);

    if (urlStr.includes("onrender.com") || urlStr.includes("/convert") || urlStr.includes("/api/convert")) {
      try {
        const u = new URL(urlStr, window.location.origin);
        if (u.origin !== window.location.origin) {
          detectedBackendUrl = u.origin;
        }
      } catch {}
    }

    let reqFormat = null;
    if (init && typeof init.body === "string" && (urlStr.includes("/convert") || urlStr.includes("/api/convert/url"))) {
      try {
        const parsed = JSON.parse(init.body);
        if (parsed && parsed.format) reqFormat = String(parsed.format).toLowerCase();
      } catch {}
    }

    const response = await originalFetch(input, init);

    // Se o servidor devolver 429 (cooldown ou limite por minuto), atualiza o cronómetro
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get("Retry-After") || 0);
      if (retryAfter > 0 && reqFormat !== "pdf") {
        startMediaCooldown(retryAfter);
      } else {
        try {
          const clone = response.clone();
          const data = await clone.json();
          const match = String(data.detail || "").match(/(\d{2}):(\d{2})/);
          if (match) {
            startMediaCooldown(Number(match[1]) * 60 + Number(match[2]));
          }
        } catch {}
      }
    }

    // Conversão direta concluída (/api/convert/url)
    if (response.ok && urlStr.includes("/api/convert/url") && (reqFormat === "mp3" || reqFormat === "mp4")) {
      startMediaCooldown(DEFAULT_COOLDOWN_SEC);
    }

    // Conversão assíncrona iniciada (/convert) -> regista job_id para iniciar cooldown ao concluir
    if (response.ok && urlStr.endsWith("/convert") && (reqFormat === "mp3" || reqFormat === "mp4")) {
      try {
        const clone = response.clone();
        const data = await clone.json();
        if (data && data.job_id) activeMediaJobs.add(data.job_id);
      } catch {}
    }

    // Download concluído (/download/{job_id})
    if (response.ok && urlStr.includes("/download/")) {
      const jobId = urlStr.split("/download/")[1]?.split(/[?#]/)[0];
      if (jobId && activeMediaJobs.has(jobId)) {
        activeMediaJobs.delete(jobId);
        startMediaCooldown(DEFAULT_COOLDOWN_SEC);
      }
    }

    return response;
  };

  async function syncWithBackend() {
    try {
      const res = await originalFetch(`${detectedBackendUrl}/cooldown`);
      if (res.ok) {
        const data = await res.json();
        if (data && Number(data.remaining) > 0) {
          startMediaCooldown(Number(data.remaining));
        }
      }
    } catch {}
  }

  setInterval(updateCooldownUI, 500);
  window.addEventListener("DOMContentLoaded", () => {
    updateCooldownUI();
    syncWithBackend();
  });
  setTimeout(() => {
    updateCooldownUI();
    syncWithBackend();
  }, 800);
})();
