import { beginRun } from './analytics-events.mjs';
import { decodeLocalImage, encodePNG } from './local-image-file.mjs';

const form = document.querySelector('#upscale-form');
const file = form.querySelector('[type=file]');
const sample = form.querySelector('[data-sample]');
const start = form.querySelector('[type=submit]');
const stop = form.querySelector('[data-stop]');
const progress = form.querySelector('progress');
const status = form.querySelector('[role=status]');
const results = document.querySelector('#upscale-results');
const normal = results.querySelector('[data-normal]');
const ai = results.querySelector('[data-ai]');
const saveNormal = results.querySelector('[data-save-normal]');
const saveAI = results.querySelector('[data-save-ai]');
const widthLimit = 1024;
const byteLimit = 8 * 1024 * 1024;
const tileSize = 96;
const padding = 24;
const vendor = '/vendor/ai-image-upscaler/';
const downloads = [];
let enginePromise;
let active;
let useSample = false;

function resetResults() {
  results.hidden = true;
  for (const url of downloads.splice(0)) URL.revokeObjectURL(url);
  for (const link of [saveAI, saveNormal]) link.removeAttribute('href');
  for (const canvas of [normal, ai]) {
    canvas.width = 1;
    canvas.height = 1;
  }
  progress.value = 0;
}

function setRunning(running) {
  for (const control of [file, sample, start]) control.disabled = running;
  stop.disabled = !running;
}

function loadEngine() {
  enginePromise ??= (async () => {
    if (!window.tf) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = vendor + 'tf-4.22.0.min.js';
        script.onload = resolve;
        script.onerror = () => {
          script.remove();
          reject(new Error('The image engine could not load. Check your connection and retry.'));
        };
        document.head.append(script);
      });
    }
    const tf = window.tf;
    await tf.ready();
    const model = await tf.loadLayersModel(vendor + 'model.json');
    return { tf, model };
  })().catch(error => {
    enginePromise = undefined;
    throw error;
  });
  return enginePromise;
}

async function loadPicture() {
  const selected = useSample ? await fetch('/evidence/ai-image-upscaler/sample.png').then(response => {
    if (!response.ok) throw new Error('The sample image could not load. Choose a local image or retry.');
    return response.blob();
  }) : file.files[0];
  if (!selected) throw new Error('Choose a PNG, JPEG, or WebP image, or try the sample.');
  const picture = await decodeLocalImage(selected, { maxBytes: byteLimit, maxSide: widthLimit });
  try {
    const source = document.createElement('canvas');
    source.width = picture.width;
    source.height = picture.height;
    const context = source.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, source.width, source.height);
    context.drawImage(picture, 0, 0);
    return source;
  } finally {
    picture.close();
  }
}

async function upscale(source, { tf, model }, signal) {
  const input = source.getContext('2d');
  const result = ai.getContext('2d');
  const tileCanvas = document.createElement('canvas');
  const total = Math.ceil(source.width / tileSize) * Math.ceil(source.height / tileSize);
  let done = 0;

  for (let top = 0; top < source.height; top += tileSize) {
    for (let left = 0; left < source.width; left += tileSize) {
      signal.throwIfAborted();
      const width = Math.min(tileSize, source.width - left);
      const height = Math.min(tileSize, source.height - top);
      const x = Math.max(0, left - padding);
      const y = Math.max(0, top - padding);
      const right = Math.min(source.width, left + width + padding);
      const bottom = Math.min(source.height, top + height + padding);
      const pixels = input.getImageData(x, y, right - x, bottom - y);
      const tile = tf.tidy(() => {
        const tensor = tf.browser.fromPixels(pixels).toFloat().expandDims(0);
        const prediction = model.predict(tensor).squeeze([0]);
        return prediction.slice([2 * (top - y), 2 * (left - x), 0], [2 * height, 2 * width, 3])
          .clipByValue(0, 255).round().toInt();
      });
      try {
        await tf.browser.toPixels(tile, tileCanvas);
        result.drawImage(tileCanvas, left * 2, top * 2);
      } finally {
        tile.dispose();
      }
      progress.value = ++done / total;
      await tf.nextFrame();
    }
  }
}

file.addEventListener('change', () => {
  useSample = false;
  resetResults();
  status.textContent = file.files.length ? 'Image selected. Select Upscale to start.' : 'Choose an image or try the sample.';
});
sample.addEventListener('click', () => {
  file.value = '';
  useSample = true;
  form.requestSubmit();
});
stop.addEventListener('click', () => {
  active?.abort();
  stop.disabled = true;
  status.textContent = 'Stopping…';
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (active) return;
  resetResults();
  active = new AbortController();
  const { signal } = active;
  setRunning(true);
  let measurement;
  try {
    status.textContent = 'Reading image…';
    const source = await loadPicture();
    signal.throwIfAborted();
    measurement = beginRun('ai-image-upscaler');
    ai.width = normal.width = source.width * 2;
    ai.height = normal.height = source.height * 2;
    const context = normal.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, normal.width, normal.height);
    status.textContent = 'Loading the AI model…';
    const engine = await loadEngine();
    signal.throwIfAborted();
    status.textContent = 'Upscaling in this tab…';
    await upscale(source, engine, signal);
    signal.throwIfAborted();
    const blobs = await Promise.all([encodePNG(ai), encodePNG(normal)]);
    signal.throwIfAborted();
    for (const [index, link] of [saveAI, saveNormal].entries()) {
      const url = URL.createObjectURL(blobs[index]);
      downloads.push(url);
      link.href = url;
    }
    status.textContent = `${source.width} × ${source.height} → ${ai.width} × ${ai.height}. Both results are ready to compare and download.`;
    results.hidden = false;
    measurement.success();
  } catch (error) {
    if (signal.aborted) measurement?.cancel();
    else measurement?.error();
    resetResults();
    status.textContent = signal.aborted ? 'Stopped. You can start again.' : error.message || 'The image could not be upscaled.';
  } finally {
    active = undefined;
    setRunning(false);
  }
});

form.hidden = false;
document.querySelector('#upscale-start-note').hidden = true;
