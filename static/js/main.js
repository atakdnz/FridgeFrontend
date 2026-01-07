(() => {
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

  let currentFile = null;
  let currentMediaType = null; // "image" or "video"

  // Media type detection
  const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif", ".tiff"];
  const VIDEO_EXTENSIONS = [".mp4", ".avi", ".mov", ".mkv", ".webm", ".m4v", ".wmv"];

  function getMediaType(file) {
    if (!file) return "unknown";
    
    // Check MIME type first
    if (file.type.startsWith("image/")) return "image";
    if (file.type.startsWith("video/")) return "video";
    
    // Fallback to extension check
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
      opt.textContent = "No models found";
      modelSelect.appendChild(opt);
      modelSelect.disabled = true;
      setStatus("Place your model files inside the models/ folder.", "error");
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
        // Simulate progress for video (we don't have real progress from backend)
        simulateProgress();
      } else {
        loading.classList.remove("hidden");
        progressContainer.classList.add("hidden");
      }
      resultBadge.textContent = "Running…";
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
      // Slow down as we approach 90%
      if (progress < 30) {
        progress += 2;
      } else if (progress < 60) {
        progress += 1;
      } else if (progress < 85) {
        progress += 0.5;
      } else if (progress < 95) {
        progress += 0.1;
      }
      progressFill.style.width = Math.min(progress, 95) + "%";
    }, 100);
  }

  function stopProgress() {
    if (progressInterval) {
      clearInterval(progressInterval);
      progressInterval = null;
    }
    progressFill.style.width = "100%";
    setTimeout(() => {
      progressContainer.classList.add("hidden");
    }, 300);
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
      li.textContent = "No detections.";
      detectionsList.appendChild(li);
      updateCounts([]);
      return;
    }
    // For videos, show summary; for images, show all
    const toShow = detections.slice(0, 50); // Limit display for performance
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
      li.innerHTML = `<span>...and ${detections.length - 50} more</span>`;
      li.style.color = "var(--muted)";
      detectionsList.appendChild(li);
    }
    updateCounts(detections);
  }

  function updateCountsFromClassCounts(classCounts) {
    countsList.innerHTML = "";
    if (!classCounts || Object.keys(classCounts).length === 0) {
      const li = document.createElement("li");
      li.textContent = "No counts yet.";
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
      li.textContent = "No counts yet.";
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
      { label: "Frames Processed", value: `${stats.total_frames}${stats.original_frames > stats.total_frames ? ` / ${stats.original_frames}` : ""}` },
      { label: "FPS", value: stats.fps.toFixed(2) },
      { label: "Duration", value: `${stats.duration.toFixed(2)}s` },
      { label: "Total Detections", value: stats.total_detections },
      { label: "Frames with Objects", value: stats.frames_with_detections },
    ];
    
    items.forEach(({ label, value }) => {
      const li = document.createElement("li");
      li.className = "stat-item";
      li.innerHTML = `<span>${label}</span><span>${value}</span>`;
      videoStatsList.appendChild(li);
    });
  }

  async function runInference(file) {
    if (!file) {
      setStatus("Select or paste a file first.", "error");
      return;
    }
    if (!modelSelect.value) {
      setStatus("Select a model before running inference.", "error");
      return;
    }
    
    const mediaType = getMediaType(file);
    if (mediaType === "video") {
      await runVideoInference(file);
    } else if (mediaType === "image") {
      await runImageInference(file);
    } else {
      setStatus("Unsupported file type. Use images or videos.", "error");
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
    setStatus("Processing image...");
    try {
      const res = await fetch("/predict", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Request failed");
      }

      annotatedImage.src = `data:image/png;base64,${data.annotated_image}`;
      resultBadge.textContent = `OK · conf ${Number(data.conf).toFixed(2)}`;
      uploadBadge.textContent = file.name || "Uploaded";
      updateDetectionsList(data.detections);
      setStatus("Done. Drop or paste another file to test again.");
    } catch (err) {
      console.error(err);
      setStatus(`Error: ${err.message}`, "error");
      resultBadge.textContent = "Error";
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
    setStatus("Processing video frame-by-frame... This may take a while.");
    try {
      const res = await fetch("/predict_video", { method: "POST", body: formData });
      const data = await res.json();
      stopProgress();
      
      if (!res.ok) {
        throw new Error(data.error || "Request failed");
      }

      // Set annotated video source
      const videoBlob = base64ToBlob(data.annotated_video, "video/mp4");
      annotatedVideo.src = URL.createObjectURL(videoBlob);
      
      resultBadge.textContent = `OK · ${data.stats.total_frames} frames`;
      uploadBadge.textContent = file.name || "Uploaded";
      
      // Update stats and counts
      updateVideoStats(data.stats);
      updateCountsFromClassCounts(data.stats.class_counts);
      
      // Clear individual detections list for videos (too many)
      detectionsList.innerHTML = "";
      const li = document.createElement("li");
      li.textContent = `${data.stats.total_detections} total detections across ${data.stats.total_frames} frames.`;
      li.style.color = "var(--muted)";
      detectionsList.appendChild(li);
      
      setStatus(`Done. Processed ${data.stats.total_frames} frames in ${data.stats.duration.toFixed(2)}s. Drop or paste another file.`);
    } catch (err) {
      console.error(err);
      stopProgress();
      setStatus(`Error: ${err.message}`, "error");
      resultBadge.textContent = "Error";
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
        uploadBadge.textContent = file.name || "Clipboard image";
        uploadBadge.classList.remove("ghost");
      };
      reader.readAsDataURL(file);
    }
  }

  function handleFile(file) {
    if (!file) return;
    
    const mediaType = getMediaType(file);
    if (mediaType === "unknown") {
      setStatus("Unsupported file type. Use images (JPEG, PNG, WEBP) or videos (MP4, AVI, MOV).", "error");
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
    if (items && items.length) {
      handleFile(items[0]);
    }
  });

  // Init
  updateConfLabel();
  populateModels(initialModels);
  refreshModels(); // ensures latest from backend
  setStatus("Drop or paste an image or video to start testing.");
  showImageElements(); // Default to image view
})();
