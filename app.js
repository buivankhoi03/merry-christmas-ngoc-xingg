/**
 * Noel App Controller (Opening Gift -> Music -> Interactive Tree Decorating):
 * - Bắt đầu bằng hộp quà 3D nổi giữa đêm tuyết: chạm vào hộp quà -> lập tức bật nhạc & mở cây thông!
 * - Sau khi cây thông hiện ra, mỗi lần chạm vào cây thông sẽ nâng cấp trang trí qua 5 tầng hiệu ứng
 *   + treo thêm quả châu / ngôi sao / trái tim / bông tuyết phát sáng ngay tại vị trí chạm!
 */
(function () {
  "use strict";

  const STORAGE_KEY = "noel_gift_settings_v2";

  const DECOR_MESSAGES = [
    "",
    "✨ Đã quấn dây đèn vàng lung linh quanh cây!",
    "🎀 Đã thắp bừng bộ quả châu & đèn đa sắc!",
    "🦋 4 chú bướm ánh sáng đã bay quanh cây thông!",
    "⭐ Đã thắp hào quang ngôi sao đỉnh & hộp quà!",
    "❄️ Tuyết phép màu rực rỡ! Chạm lên cây để treo thêm phụ kiện nhé ♥"
  ];

  function loadInitialSettings() {
    const base = Object.assign(
      {
        giftMode: false,
        recipientName: "Ngọc Xingg",
        greeting: "Merry Christmas",
        subMessage: "",
        musicUrl: "",
        musicTitle: "Christmas Music Box",
        defaultVolume: 0.7,
        theme: "emerald"
      },
      window.NOEL_CONFIG || {}
    );

    if (!base.giftMode) {
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
        if (saved && typeof saved === "object") {
          if (saved.recipientName) base.recipientName = saved.recipientName;
          if (saved.greeting) base.greeting = saved.greeting;
          if (typeof saved.subMessage === "string") base.subMessage = saved.subMessage;
          if (saved.theme) base.theme = saved.theme;
          if (typeof saved.musicUrl === "string" && saved.musicUrl) base.musicUrl = saved.musicUrl;
        }
      } catch (e) {
        // ignore storage errors
      }

      const params = new URLSearchParams(window.location.search);
      if (params.get("to")) base.recipientName = params.get("to").trim();
      if (params.get("greeting")) base.greeting = params.get("greeting").trim();
      if (params.has("sub")) base.subMessage = params.get("sub").trim();
      if (params.get("theme")) base.theme = params.get("theme").trim();
      if (params.get("music")) base.musicUrl = params.get("music").trim();
    }

    return base;
  }

  function saveSettings(settings) {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          recipientName: settings.recipientName,
          greeting: settings.greeting,
          subMessage: settings.subMessage,
          theme: settings.theme,
          musicUrl: settings.musicUrl
        })
      );
    } catch (e) {
      // ignore storage errors
    }
  }

  // ===== DOM References =====
  const glCanvas = document.getElementById("gl-canvas");
  const overlayCanvas = document.getElementById("overlay-canvas");
  const giftPrompt = document.getElementById("gift-prompt");
  const openGiftBtn = document.getElementById("open-gift-btn");

  const treePrompt = document.getElementById("tree-prompt");
  const touchTreeBtn = document.getElementById("touch-tree-btn");
  const touchTreeLabel = document.getElementById("touch-tree-label");
  const decorDots = Array.from(document.querySelectorAll(".decor-dot"));

  const greetingTextEl = document.getElementById("greeting-text");
  const greetingToEl = document.getElementById("greeting-to");
  const greetingSubEl = document.getElementById("greeting-sub");

  const controlsDock = document.getElementById("controls-dock");
  const musicToggleBtn = document.getElementById("music-toggle-btn");
  const iconPlay = document.getElementById("icon-play");
  const iconPause = document.getElementById("icon-pause");
  const equalizer = document.getElementById("equalizer");
  const musicTitleEl = document.getElementById("music-title");
  const musicVolumeEl = document.getElementById("music-volume");
  const musicFileInput = document.getElementById("music-file-input");

  const replayBtn = document.getElementById("replay-btn");
  const customizeBtn = document.getElementById("customize-btn");
  const hideUiBtn = document.getElementById("hide-ui-btn");
  const showUiBtn = document.getElementById("show-ui-btn");

  const modalBackdrop = document.getElementById("customizer-modal");
  const closeModalBtn = document.getElementById("close-modal-btn");
  const customizerForm = document.getElementById("customizer-form");
  const inputName = document.getElementById("input-name");
  const inputGreeting = document.getElementById("input-greeting");
  const inputSubmessage = document.getElementById("input-submessage");
  const inputMusicUrl = document.getElementById("input-music-url");
  const modalMusicFile = document.getElementById("modal-music-file");
  const modalMusicStatus = document.getElementById("modal-music-status");
  const resetMusicBtn = document.getElementById("reset-music-btn");
  const copyLinkBtn = document.getElementById("copy-link-btn");
  const themeChips = Array.from(document.querySelectorAll(".theme-chip"));
  const toastEl = document.getElementById("toast");

  // ===== State =====
  const settings = loadInitialSettings();
  let selectedThemeInModal = settings.theme;
  let greetingRaf = null;
  let treePromptTimer = null;
  let toastTimer = null;
  let lastShownDecorLevel = 0;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add("hidden");
    }, 3200);
  }

  function applyTheme(themeName) {
    const valid = ["emerald", "pink", "gold"].includes(themeName) ? themeName : "emerald";
    settings.theme = valid;
    document.body.setAttribute("data-theme", valid);
    engine.setTheme(valid);
  }

  function updateDecorUI(level) {
    decorDots.forEach((dot, i) => {
      dot.classList.toggle("active", i < level);
    });
    if (level === 0) {
      touchTreeLabel.textContent = "Chạm vào cây thông để trang trí thêm nhé 🎄";
    } else if (level < 5) {
      touchTreeLabel.textContent = "Chạm vào cây thông để trang trí tiếp nhé 🎄 (" + level + "/5)";
    } else {
      touchTreeLabel.textContent = "Chạm lên cây để treo thêm phụ kiện lấp lánh ✨";
    }
  }

  // ===== Initialize Scene Engine & Audio Player =====
  const engine = new window.NoelSceneEngine(glCanvas, overlayCanvas, settings.theme);
  document.body.setAttribute("data-theme", settings.theme);

  // Chế độ quà tặng cố định: ẩn nút Chèn nhạc & Chỉnh sửa để giao diện tinh tế khi gửi tặng
  if (settings.giftMode) {
    if (customizeBtn) customizeBtn.classList.add("hidden");
    const uploadPill = document.querySelector(".pill-action-btn");
    if (uploadPill) uploadPill.classList.add("hidden");
  }

  const audio = new window.NoelAudioPlayer({
    musicUrl: settings.musicUrl,
    title: settings.musicTitle,
    volume: settings.defaultVolume,
    onStateChange: (state) => {
      iconPlay.classList.toggle("hidden", state.isPlaying);
      iconPause.classList.toggle("hidden", !state.isPlaying);
      equalizer.classList.toggle("playing", state.isPlaying);
      musicTitleEl.textContent = state.title;
      modalMusicStatus.textContent = state.description || "";
    },
    onError: (msg) => {
      showToast(msg);
    }
  });

  musicVolumeEl.value = String(settings.defaultVolume);
  musicTitleEl.textContent = audio.title;
  modalMusicStatus.textContent = audio.getModeDescription();

  // ===== Smooth Calligraphy Greeting Reveal =====
  function resetGreeting() {
    cancelAnimationFrame(greetingRaf);
    greetingTextEl.textContent = "";
    greetingToEl.textContent = "";
    greetingToEl.classList.remove("visible");
    greetingSubEl.textContent = "";
    greetingSubEl.classList.remove("visible");
  }

  function playGreetingReveal() {
    resetGreeting();
    const greetingStr = settings.greeting || "Merry Christmas";
    const startTime = performance.now() + 1450;
    const writeDuration = 1450;

    function step(now) {
      const elapsed = now - startTime;
      if (elapsed >= 0) {
        const progress = Math.max(0, Math.min(1, elapsed / writeDuration));
        const chars = Math.ceil(progress * greetingStr.length);
        const nextText = greetingStr.slice(0, chars);
        if (greetingTextEl.textContent !== nextText) {
          greetingTextEl.textContent = nextText;
        }
      }

      if (elapsed >= writeDuration + 200) {
        greetingToEl.textContent = "To: " + (settings.recipientName || "Ngọc Xingg");
        greetingToEl.classList.add("visible");

        if (settings.subMessage && settings.subMessage.trim()) {
          greetingSubEl.textContent = settings.subMessage.trim();
          greetingSubEl.classList.add("visible");
        }
        return;
      }

      greetingRaf = requestAnimationFrame(step);
    }

    greetingRaf = requestAnimationFrame(step);
  }

  // ===== 1. Open Gift Box -> Start Music & Bloom Tree =====
  function openGiftExperience(shouldStartMusic) {
    clearTimeout(treePromptTimer);
    lastShownDecorLevel = 0;
    updateDecorUI(0);

    giftPrompt.classList.add("fade-out");
    treePrompt.classList.add("hidden");

    engine.openGift();
    playGreetingReveal();

    if (shouldStartMusic && !audio.isPlaying) {
      audio.play();
    }

    treePromptTimer = setTimeout(() => {
      treePrompt.classList.remove("hidden");
    }, 1850);
  }

  // ===== 2. Tap Christmas Tree -> Upgrade Decorations & Hang Ornaments =====
  function decorateTreeAt(clientX, clientY) {
    if (!engine.isOpened()) {
      openGiftExperience(true);
      return;
    }

    const level = engine.addDecorationAt(clientX, clientY);
    updateDecorUI(level);

    if (level > lastShownDecorLevel && DECOR_MESSAGES[level]) {
      lastShownDecorLevel = level;
      showToast(DECOR_MESSAGES[level]);
    }
  }

  openGiftBtn.addEventListener("click", () => {
    openGiftExperience(true);
  });

  glCanvas.addEventListener("click", (e) => {
    if (!engine.isOpened()) {
      openGiftExperience(true);
    } else {
      decorateTreeAt(e.clientX, e.clientY);
    }
  });

  touchTreeBtn.addEventListener("click", () => {
    decorateTreeAt(window.innerWidth * 0.5, window.innerHeight * 0.52);
  });

  // ===== Music Controls =====
  musicToggleBtn.addEventListener("click", () => {
    audio.toggle();
  });

  musicVolumeEl.addEventListener("input", (e) => {
    audio.setVolume(e.target.value);
  });

  function handleLocalMusicSelection(file) {
    if (!file) return;
    audio.setMusicFile(file, true);
    inputMusicUrl.value = "";
    settings.musicUrl = "";
    modalMusicStatus.textContent = audio.getModeDescription();
    showToast("Đã chèn nhạc: " + audio.title + " ♫");
  }

  musicFileInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    handleLocalMusicSelection(file);
    e.target.value = "";
  });

  modalMusicFile.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    handleLocalMusicSelection(file);
    e.target.value = "";
  });

  resetMusicBtn.addEventListener("click", () => {
    settings.musicUrl = "";
    inputMusicUrl.value = "";
    audio.useBuiltinSynth(audio.isPlaying);
    modalMusicStatus.textContent = audio.getModeDescription();
    showToast("Đã chuyển về Hộp Nhạc Giáng Sinh");
  });

  // ===== Replay (Quay lại hộp quà để mở & trang trí lại từ đầu) =====
  replayBtn.addEventListener("click", () => {
    clearTimeout(treePromptTimer);
    lastShownDecorLevel = 0;
    updateDecorUI(0);
    resetGreeting();
    engine.resetToGift();
    treePrompt.classList.add("hidden");
    giftPrompt.classList.remove("fade-out");
  });

  // ===== Clean Mode (Ẩn nút để quay video) =====
  function setUiHidden(hidden) {
    controlsDock.classList.toggle("ui-hidden", hidden);
    showUiBtn.classList.toggle("hidden", !hidden);
  }

  hideUiBtn.addEventListener("click", () => {
    setUiHidden(true);
    showToast("Đã ẩn thanh điều khiển — nhấn ✦ hoặc phím H để hiện lại");
  });

  showUiBtn.addEventListener("click", () => {
    setUiHidden(false);
  });

  window.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) {
      return;
    }
    if (e.key === "h" || e.key === "H") {
      setUiHidden(!controlsDock.classList.contains("ui-hidden"));
    } else if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (!engine.isOpened()) {
        openGiftExperience(true);
      } else {
        decorateTreeAt(window.innerWidth * 0.5, window.innerHeight * 0.52);
      }
    }
  });

  // ===== Customizer Modal =====
  function openModal() {
    inputName.value = settings.recipientName || "";
    inputGreeting.value = settings.greeting || "Merry Christmas";
    inputSubmessage.value = settings.subMessage || "";
    inputMusicUrl.value = settings.musicUrl || "";
    selectedThemeInModal = settings.theme;
    themeChips.forEach((chip) => {
      chip.classList.toggle("active", chip.dataset.theme === selectedThemeInModal);
    });
    modalMusicStatus.textContent = audio.getModeDescription();
    modalBackdrop.classList.remove("hidden");
  }

  function closeModal() {
    modalBackdrop.classList.add("hidden");
  }

  customizeBtn.addEventListener("click", openModal);
  closeModalBtn.addEventListener("click", closeModal);
  modalBackdrop.addEventListener("click", (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  themeChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      selectedThemeInModal = chip.dataset.theme;
      themeChips.forEach((c) => c.classList.toggle("active", c === chip));
      applyTheme(selectedThemeInModal);
    });
  });

  customizerForm.addEventListener("submit", (e) => {
    e.preventDefault();
    settings.recipientName = inputName.value.trim() || "Ngọc Xingg";
    settings.greeting = inputGreeting.value.trim() || "Merry Christmas";
    settings.subMessage = inputSubmessage.value.trim();
    applyTheme(selectedThemeInModal);

    const newUrl = inputMusicUrl.value.trim();
    if (newUrl && newUrl !== settings.musicUrl) {
      settings.musicUrl = newUrl;
      audio.setMusicUrl(newUrl, "", true);
    }

    saveSettings(settings);
    closeModal();
    openGiftExperience(true);
    showToast("Đã cập nhật món quà cho " + settings.recipientName + " ♥");
  });

  copyLinkBtn.addEventListener("click", async () => {
    const url = new URL(window.location.href);
    url.searchParams.set("to", inputName.value.trim() || settings.recipientName || "Ngọc Xingg");
    const g = inputGreeting.value.trim();
    if (g && g !== "Merry Christmas") {
      url.searchParams.set("greeting", g);
    } else {
      url.searchParams.delete("greeting");
    }
    const sub = inputSubmessage.value.trim();
    if (sub) {
      url.searchParams.set("sub", sub);
    } else {
      url.searchParams.delete("sub");
    }
    if (selectedThemeInModal !== "emerald") {
      url.searchParams.set("theme", selectedThemeInModal);
    } else {
      url.searchParams.delete("theme");
    }
    const mUrl = inputMusicUrl.value.trim();
    if (mUrl) {
      url.searchParams.set("music", mUrl);
    } else {
      url.searchParams.delete("music");
    }

    try {
      await navigator.clipboard.writeText(url.toString());
      showToast("Đã sao chép link quà tặng! Hãy gửi cho người yêu nhé ♥");
    } catch (err) {
      window.prompt("Sao chép đường dẫn quà tặng này:", url.toString());
    }
  });
})();
