const video = document.getElementById("video");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");

const translationCache = {}; // Cache for translations to improve performance

// Start camera (rear-facing if available)
async function startCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });
    video.srcObject = stream;

    video.addEventListener("loadeddata", () => {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      startContinuousTranslation();
    });
  } catch (err) {
    alert("Camera access denied or unavailable.");
    console.error(err);
  }
}

// Translate with caching to avoid multiple calls for the same word
async function getTranslation(word) {
  if (translationCache[word]) return translationCache[word];

  try {
    const response = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(word)}&langpair=de|en`);
    const data = await response.json();
    const translated = data.responseData.translatedText || word;
    translationCache[word] = translated;
    return translated;
  } catch {
    return word;
  }
}

// Draw the translation overlay inside the screen
function drawOverlay(box, text) {
  const boxWidth = box.x1 - box.x0;
  const boxHeight = box.y1 - box.y0;

  // Make sure it stays inside canvas dimensions
  const x = Math.max(0, box.x0);
  const y = Math.max(0, box.y0);
  const width = Math.min(canvas.width - x, boxWidth);
  const height = Math.min(canvas.height - y, boxHeight);

  // White background for translation
  ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
  ctx.fillRect(x, y, width, height);

  // Draw the translated text
  ctx.font = `${height * 0.8}px Arial`;
  ctx.textBaseline = "top";
  ctx.fillStyle = "black";
  ctx.fillText(text, x + 2, y + 2);
}

// Continuous translation loop: capture every 3 seconds
async function startContinuousTranslation() {
  const offscreen = document.createElement("canvas");
  const offCtx = offscreen.getContext("2d");

  // Scale factor for OCR processing (use lower-res for performance)
  const scale = 0.5;
  offscreen.width = canvas.width * scale;
  offscreen.height = canvas.height * scale;

  let lastDetectedWords = [];
  const interval = 3000; // Capture every 3 seconds
  let lastTime = 0;

  async function loop(timestamp) {
    requestAnimationFrame(loop);

    // Draw previous overlays on the full-res canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const w of lastDetectedWords) {
      drawOverlay(w.box, w.translated);
    }

    // Process frame every 3 seconds
    if (timestamp - lastTime > interval) {
      lastTime = timestamp;

      // Capture the frame
      offCtx.drawImage(video, 0, 0, offscreen.width, offscreen.height);

      try {
        // Perform OCR on the captured frame
        const frame = offscreen.toDataURL("image/png");
        const { data } = await Tesseract.recognize(frame, "deu", {
          logger: (m) => console.log(m.status), // Logging for debugging
          tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789",
          preserve_interword_spaces: true
        });

        // Process detected words and translate them
        const newWords = [];
        for (const word of data.words) {
          const germanWord = word.text.trim();
          if (!germanWord) continue;

          // Get translation for each word
          const translated = await getTranslation(germanWord);

          // Scale bounding box back to full-res for overlay
          newWords.push({
            box: {
              x0: word.bbox.x0 / scale,
              y0: word.bbox.y0 / scale,
              x1: word.bbox.x1 / scale,
              y1: word.bbox.y1 / scale
            },
            translated
          });
        }

        // Update the list of detected words and their translations
        lastDetectedWords = newWords;
      } catch (err) {
        console.error("OCR failed:", err);
      }
    }
  }

  requestAnimationFrame(loop);
}

startCamera();
