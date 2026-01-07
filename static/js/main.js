(() => {
  // Localization
  let currentLang = localStorage.getItem("lang") || "en";
  let locales = {};

  async function loadLocales() {
    try {
      const res = await fetch("/static/js/locales.json");
      locales = await res.json();
      applyLanguage(currentLang);
    } catch (err) {
      console.error("Failed to load locales:", err);
    }
  }

  function t(key) {
    return locales[currentLang]?.[key] || locales["en"]?.[key] || key;
  }

  function applyLanguage(lang) {
    currentLang = lang;
    localStorage.setItem("lang", lang);
    document.documentElement.lang = lang;

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (locales[lang]?.[key]) {
        el.textContent = locales[lang][key];
      }
    });

    // Update dynamic content
    if (!currentFile) {
      setStatus(t("dropToStart"));
    }
  }

  // DOM Elements
  const modelDataEl = document.getElementById("model-data");
  const initialModels = modelDataEl ? JSON.parse(modelDataEl.textContent) : [];
  const modelSelect = document.getElementById("modelSelect");
  const confSlider = document.getElementById("confSlider");
  const confValue = document.getElementById("confValue");
  const applyConf = document.getElementById("applyConf");
  const dropZone = document.getElementById("dropZone");
  const fileInput = document.getElementById("fileInput");
  const chooseFileBtn = document.getElementById("chooseFile");
  const originalImage = document.getElementById("originalImage");
  const originalVideo = document.getElementById("originalVideo");
  const annotatedImage = document.getElementById("annotatedImage");
  const annotatedVideo = document.getElementById("annotatedVideo");
  const detectionsList = document.getElementById("detectionsList");
  const countsList = document.getElementById("countsList");
  const videoStats = document.getElementById("videoStats");
  const videoStatsList = document.getElementById("videoStatsList");
  const statusBox = document.getElementById("statusBox");
  const loading = document.getElementById("loading");
  const progressContainer = document.getElementById("progressContainer");
  const progressFill = document.getElementById("progressFill");
  const uploadBadge = document.getElementById("uploadBadge");
  const resultBadge = document.getElementById("resultBadge");
  const langSelect = document.getElementById("langSelect");

  let currentFile = null;
  let currentMediaType = null;

  // Media type detection
  const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif", ".tiff"];
  const VIDEO_EXTENSIONS = [".mp4", ".avi", ".mov", ".mkv", ".webm", ".m4v", ".wmv"];

  function getMediaType(file) {
    if (!file) return "unknown";
    if (file.type.startsWith("image/")) return "image";
    if (file.type.startsWith("video/")) return "video";
    const name = file.name.toLowerCase();
    const ext = "." + name.split(".").pop();
    if (IMAGE_EXTENSIONS.includes(ext)) return "image";
    if (VIDEO_EXTENSIONS.includes(ext)) return "video";
    return "unknown";
  }

  function setStatus(message, tone = "default") {
    statusBox.textContent = message;
    statusBox.style.borderColor =
      tone === "error" ? "rgba(255,99,132,0.5)" : "rgba(124,93,255,0.3)";
  }

  function populateModels(models) {
    modelSelect.innerHTML = "";
    if (!models.length) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = t("noModels");
      modelSelect.appendChild(opt);
      modelSelect.disabled = true;
      setStatus(t("placeModels"), "error");
      return;
    }
    models.forEach((name) => {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      modelSelect.appendChild(opt);
    });
    modelSelect.disabled = false;
  }

  async function refreshModels() {
    try {
      const res = await fetch("/models");
      const data = await res.json();
      populateModels(data.models || []);
    } catch (err) {
      console.error(err);
      populateModels(initialModels || []);
    }
  }

  function updateConfLabel() {
    confValue.textContent = Number(confSlider.value).toFixed(2);
  }

  function setLoading(isLoading, isVideo = false) {
    if (isLoading) {
      if (isVideo) {
        loading.classList.add("hidden");
        progressContainer.classList.remove("hidden");
        progressFill.style.width = "0%";
        simulateProgress();
      } else {
        loading.classList.remove("hidden");
        progressContainer.classList.add("hidden");
      }
      resultBadge.textContent = "...";
      resultBadge.classList.remove("ghost");
    } else {
      loading.classList.add("hidden");
      progressContainer.classList.add("hidden");
    }
  }

  let progressInterval = null;
  function simulateProgress() {
    let progress = 0;
    if (progressInterval) clearInterval(progressInterval);
    progressInterval = setInterval(() => {
      if (progress < 30) progress += 2;
      else if (progress < 60) progress += 1;
      else if (progress < 85) progress += 0.5;
      else if (progress < 95) progress += 0.1;
      progressFill.style.width = Math.min(progress, 95) + "%";
    }, 100);
  }

  function stopProgress() {
    if (progressInterval) {
      clearInterval(progressInterval);
      progressInterval = null;
    }
    progressFill.style.width = "100%";
    setTimeout(() => progressContainer.classList.add("hidden"), 300);
  }

  function showImageElements() {
    originalImage.hidden = false;
    originalVideo.hidden = true;
    annotatedImage.hidden = false;
    annotatedVideo.hidden = true;
    videoStats.classList.add("hidden");
  }

  function showVideoElements() {
    originalImage.hidden = true;
    originalVideo.hidden = false;
    annotatedImage.hidden = true;
    annotatedVideo.hidden = false;
    videoStats.classList.remove("hidden");
  }

  function updateDetectionsList(detections) {
    detectionsList.innerHTML = "";
    if (!detections || !detections.length) {
      const li = document.createElement("li");
      li.textContent = t("noDetections");
      detectionsList.appendChild(li);
      updateCounts([]);
      return;
    }
    const toShow = detections.slice(0, 50);
    toShow.forEach((det, idx) => {
      const li = document.createElement("li");
      const label = det.name || `Class ${det.cls}`;
      const conf = det.conf !== null && det.conf !== undefined ? det.conf.toFixed(3) : "–";
      const frameInfo = det.frame !== undefined ? ` (F${det.frame})` : "";
      li.innerHTML = `<span>${idx + 1}. ${label}${frameInfo}</span><span>${conf}</span>`;
      detectionsList.appendChild(li);
    });
    if (detections.length > 50) {
      const li = document.createElement("li");
      li.innerHTML = `<span>...+${detections.length - 50}</span>`;
      li.style.color = "var(--muted)";
      detectionsList.appendChild(li);
    }
    updateCounts(detections);
  }

  function updateCountsFromClassCounts(classCounts) {
    countsList.innerHTML = "";
    if (!classCounts || Object.keys(classCounts).length === 0) {
      const li = document.createElement("li");
      li.textContent = t("noCounts");
      countsList.appendChild(li);
      return;
    }
    const sorted = Object.entries(classCounts).sort((a, b) => b[1] - a[1]);
    sorted.forEach(([name, count]) => {
      const li = document.createElement("li");
      li.className = "count-item";
      li.innerHTML = `<span>${name}</span><span>${count}</span>`;
      countsList.appendChild(li);
    });
  }

  function updateCounts(detections) {
    countsList.innerHTML = "";
    if (!detections || detections.length === 0) {
      const li = document.createElement("li");
      li.textContent = t("noCounts");
      countsList.appendChild(li);
      return;
    }
    const tally = {};
    detections.forEach((det) => {
      const key = det.name || `Class ${det.cls}`;
      tally[key] = (tally[key] || 0) + 1;
    });
    const sorted = Object.entries(tally).sort((a, b) => b[1] - a[1]);
    sorted.forEach(([name, count]) => {
      const li = document.createElement("li");
      li.className = "count-item";
      li.innerHTML = `<span>${name}</span><span>${count}</span>`;
      countsList.appendChild(li);
    });
  }

  function updateVideoStats(stats) {
    videoStatsList.innerHTML = "";
    if (!stats) return;

    const items = [
      { key: "framesProcessed", value: `${stats.total_frames}${stats.original_frames > stats.total_frames ? ` / ${stats.original_frames}` : ""}` },
      { key: "fps", value: stats.fps.toFixed(2) },
      { key: "duration", value: `${stats.duration.toFixed(2)}s` },
      { key: "totalDetections", value: stats.total_detections },
      { key: "framesWithObjects", value: stats.frames_with_detections },
    ];

    items.forEach(({ key, value }) => {
      const li = document.createElement("li");
      li.className = "stat-item";
      li.innerHTML = `<span>${t(key)}</span><span>${value}</span>`;
      videoStatsList.appendChild(li);
    });
  }

  async function runInference(file) {
    if (!file) {
      setStatus(t("selectFile"), "error");
      return;
    }
    if (!modelSelect.value) {
      setStatus(t("selectModel"), "error");
      return;
    }

    const mediaType = getMediaType(file);
    if (mediaType === "video") {
      await runVideoInference(file);
    } else if (mediaType === "image") {
      await runImageInference(file);
    } else {
      setStatus(t("unsupportedFile"), "error");
    }
  }

  async function runImageInference(file) {
    showImageElements();
    currentMediaType = "image";

    const formData = new FormData();
    formData.append("image", file);
    formData.append("conf", confSlider.value);
    formData.append("model_name", modelSelect.value);

    setLoading(true, false);
    setStatus(t("processing"));
    try {
      const res = await fetch("/predict", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed");

      annotatedImage.src = `data:image/png;base64,${data.annotated_image}`;
      resultBadge.textContent = `OK · ${Number(data.conf).toFixed(2)}`;
      uploadBadge.textContent = file.name || "Uploaded";
      updateDetectionsList(data.detections);
      setStatus(t("done"));
    } catch (err) {
      console.error(err);
      setStatus(`${t("error")}: ${err.message}`, "error");
      resultBadge.textContent = t("error");
      resultBadge.classList.add("ghost");
    } finally {
      setLoading(false);
    }
  }

  async function runVideoInference(file) {
    showVideoElements();
    currentMediaType = "video";

    const formData = new FormData();
    formData.append("video", file);
    formData.append("conf", confSlider.value);
    formData.append("model_name", modelSelect.value);
    formData.append("max_frames", 500);

    setLoading(true, true);
    setStatus(t("processingVideo"));
    try {
      const res = await fetch("/predict_video", { method: "POST", body: formData });
      const data = await res.json();
      stopProgress();

      if (!res.ok) throw new Error(data.error || "Request failed");

      const videoBlob = base64ToBlob(data.annotated_video, "video/mp4");
      annotatedVideo.src = URL.createObjectURL(videoBlob);

      resultBadge.textContent = `OK · ${data.stats.total_frames}`;
      uploadBadge.textContent = file.name || "Uploaded";

      updateVideoStats(data.stats);
      updateCountsFromClassCounts(data.stats.class_counts);

      detectionsList.innerHTML = "";
      const li = document.createElement("li");
      li.textContent = `${data.stats.total_detections} ${t("totalDetections").toLowerCase()} (${data.stats.total_frames} frames)`;
      li.style.color = "var(--muted)";
      detectionsList.appendChild(li);

      setStatus(t("done"));
    } catch (err) {
      console.error(err);
      stopProgress();
      setStatus(`${t("error")}: ${err.message}`, "error");
      resultBadge.textContent = t("error");
      resultBadge.classList.add("ghost");
    } finally {
      setLoading(false);
    }
  }

  function base64ToBlob(base64, mimeType) {
    const byteCharacters = atob(base64);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    return new Blob([byteArray], { type: mimeType });
  }

  function previewOriginal(file) {
    const mediaType = getMediaType(file);

    if (mediaType === "video") {
      showVideoElements();
      originalVideo.src = URL.createObjectURL(file);
      uploadBadge.textContent = file.name || "Video";
      uploadBadge.classList.remove("ghost");
    } else {
      showImageElements();
      const reader = new FileReader();
      reader.onload = (e) => {
        originalImage.src = e.target.result;
        uploadBadge.textContent = file.name || "Image";
        uploadBadge.classList.remove("ghost");
      };
      reader.readAsDataURL(file);
    }
  }

  function handleFile(file) {
    if (!file) return;

    const mediaType = getMediaType(file);
    if (mediaType === "unknown") {
      setStatus(t("unsupportedFile"), "error");
      return;
    }

    currentFile = file;
    currentMediaType = mediaType;
    previewOriginal(file);
    runInference(file);
    applyConf.hidden = true;
  }

  // Events
  confSlider.addEventListener("input", () => {
    updateConfLabel();
    applyConf.hidden = false;
  });

  applyConf.addEventListener("click", () => {
    applyConf.hidden = true;
    runInference(currentFile);
  });

  chooseFileBtn.addEventListener("click", () => fileInput.click());

  fileInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    handleFile(file);
    fileInput.value = "";
  });

  ["dragenter", "dragover", "dragleave", "drop"].forEach((eventName) => {
    dropZone.addEventListener(eventName, (e) => e.preventDefault());
    document.body.addEventListener(eventName, (e) => e.preventDefault());
  });

  dropZone.addEventListener("dragover", () => dropZone.classList.add("dragover"));
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"));
  dropZone.addEventListener("drop", (e) => {
    dropZone.classList.remove("dragover");
    const file = e.dataTransfer.files?.[0];
    handleFile(file);
  });

  window.addEventListener("paste", (e) => {
    const items = e.clipboardData?.files;
    if (items && items.length) handleFile(items[0]);
  });

  // Language switcher
  langSelect.addEventListener("change", (e) => {
    applyLanguage(e.target.value);
  });

  // Init
  loadLocales().then(() => {
    langSelect.value = currentLang;
    updateConfLabel();
    populateModels(initialModels);
    refreshModels();
    setStatus(t("dropToStart"));
    showImageElements();
  });
})();
