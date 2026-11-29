import { beginRun } from './analytics-events.mjs';
import { decodeLocalImage, encodePNG } from './local-image-file.mjs';

const form = document.querySelector('#remove-background-form');
const file = form.querySelector('[type=file]');
const trySample = form.querySelector('[data-sample]');
const start = form.querySelector('[type=submit]');
const status = form.querySelector('[role=status]');
const results = document.querySelector('#cutout-results');
const original = results.querySelector('[data-original]');
const cutout = results.querySelector('[data-cutout]');
const backdrop = results.querySelector('[data-backdrop]');
const save = results.querySelector('[data-save]');
const vendor = '/vendor/background-remover/';
const edge = 320;
const pixelsPerChannel = edge ** 2;
const mean = [0.485, 0.456, 0.406];
const deviation = [0.229, 0.224, 0.225];
let enginePromise;
let resultURL;
let busy = false;
let useSample = false;

function resetResults() {
  results.hidden = true;
  save.removeAttribute('href');
  if (resultURL) URL.revokeObjectURL(resultURL);
  resultURL = undefined;
  for (const canvas of [original, cutout]) {
    canvas.width = 1;
    canvas.height = 1;
  }
}

function loadEngine() {
  enginePromise ??= (async () => {
    const ort = await import(vendor + 'ort.wasm.min.mjs');
    ort.env.wasm.wasmPaths = new URL(vendor, location.href).href;
    ort.env.wasm.numThreads = 1;
    const session = await ort.InferenceSession.create(vendor + 'u2netp.onnx', { executionProviders: ['wasm'] });
    return { ort, session };
  })().catch(error => {
    enginePromise = undefined;
    throw error;
  });
  return enginePromise;
}

async function loadPicture() {
  const chosen = useSample ? await fetch('/evidence/background-remover/apple-sample.jpg').then(response => {
    if (!response.ok) throw new Error('The sample did not load. Choose an image or retry.');
    return response.blob();
  }) : file.files[0];
  if (!chosen) throw new Error('Choose a PNG, JPEG, or WebP image, or try the sample.');
  return decodeLocalImage(chosen, { maxBytes: 12 * 1024 * 1024, maxSide: 2048 });
}

function inputTensor(picture, ort) {
  const square = document.createElement('canvas');
  square.width = square.height = edge;
  const context = square.getContext('2d');
  context.fillStyle = 'white';
  context.fillRect(0, 0, edge, edge);
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 0, 0, edge, edge);
  const rgba = context.getImageData(0, 0, edge, edge).data;
  let brightest = 1;
  for (let p = 0; p < rgba.length; p += 4) {
    brightest = Math.max(brightest, rgba[p], rgba[p + 1], rgba[p + 2]);
  }
  const values = new Float32Array(3 * pixelsPerChannel);
  for (let c = 0; c < 3; c++) {
    for (let p = 0; p < pixelsPerChannel; p++) {
      values[c * pixelsPerChannel + p] = (rgba[4 * p + c] / brightest - mean[c]) / deviation[c];
    }
  }
  return new ort.Tensor('float32', values, [1, 3, edge, edge]);
}

function applyMask(probabilities) {
  let lowest = Infinity;
  let highest = -Infinity;
  for (const probability of probabilities) {
    lowest = Math.min(lowest, probability);
    highest = Math.max(highest, probability);
  }
  if (!Number.isFinite(highest - lowest) || highest - lowest < 1e-6) {
    throw new Error('The model did not find a usable foreground. Try a photo with one clear subject.');
  }
  const mask = document.createElement('canvas');
  mask.width = mask.height = edge;
  const maskContext = mask.getContext('2d');
  const rgba = maskContext.createImageData(edge, edge);
  for (let p = 0; p < pixelsPerChannel; p++) {
    rgba.data[4 * p + 3] = Math.round(255 * (probabilities[p] - lowest) / (highest - lowest));
  }
  maskContext.putImageData(rgba, 0, 0);
  const output = cutout.getContext('2d');
  output.globalCompositeOperation = 'destination-in';
  output.drawImage(mask, 0, 0, cutout.width, cutout.height);
  output.globalCompositeOperation = 'source-over';
}

async function removeBackground(picture, { ort, session }) {
  const input = inputTensor(picture, ort);
  let output;
  try {
    const outputName = session.outputNames[0];
    output = await session.run({ [session.inputNames[0]]: input }, [outputName]);
    const mask = output[outputName].data;
    if (mask.length !== pixelsPerChannel) throw new Error('The model returned an unexpected mask.');
    applyMask(mask);
  } finally {
    input.dispose();
    for (const tensor of Object.values(output ?? {})) tensor.dispose();
  }
}

file.addEventListener('change', () => {
  useSample = false;
  resetResults();
  status.textContent = file.files.length ? 'Image selected. Select Remove background to start.' : 'Choose an image or try the sample.';
});
trySample.addEventListener('click', () => {
  file.value = '';
  useSample = true;
  form.requestSubmit();
});
backdrop.addEventListener('change', () => {
  cutout.dataset.background = backdrop.value;
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  busy = true;
  for (const control of [file, trySample, start]) control.disabled = true;
  resetResults();
  let picture;
  let measurement;
  try {
    status.textContent = 'Reading image…';
    picture = await loadPicture();
    measurement = beginRun('background-remover');
    status.textContent = 'Loading the foreground model…';
    const engine = await loadEngine();
    status.textContent = 'Removing the background in this tab…';
    for (const canvas of [original, cutout]) {
      canvas.width = picture.width;
      canvas.height = picture.height;
      canvas.getContext('2d').drawImage(picture, 0, 0);
    }
    await removeBackground(picture, engine);
    resultURL = URL.createObjectURL(await encodePNG(cutout));
    save.href = resultURL;
    results.hidden = false;
    status.textContent = `${cutout.width} × ${cutout.height} PNG ready. Preview the edges before downloading.`;
    measurement.success();
  } catch (error) {
    resetResults();
    measurement?.error();
    status.textContent = error.message || 'The background could not be removed.';
  } finally {
    picture?.close();
    busy = false;
    for (const control of [file, trySample, start]) control.disabled = false;
  }
});
form.hidden = false;
document.querySelector('#background-start-note').hidden = true;
