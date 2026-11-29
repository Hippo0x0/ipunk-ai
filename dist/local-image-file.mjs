export async function decodeLocalImage(blob, { maxBytes, maxSide }) {
  if (blob.size > maxBytes) throw new Error(`Choose an image file of ${maxBytes / (1024 * 1024)} MiB or less.`);
  const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => header[index] === value);
  const jpeg = header[0] === 255 && header[1] === 216 && header[2] === 255;
  const webp = String.fromCharCode(...header.slice(0, 4)) === 'RIFF' && String.fromCharCode(...header.slice(8)) === 'WEBP';
  if (!(png || jpeg || webp)) throw new Error('Choose a valid PNG, JPEG, or WebP image.');

  let picture;
  try {
    picture = await createImageBitmap(blob);
  } catch {
    throw new Error('This browser could not decode the image.');
  }
  if (Math.max(picture.width, picture.height) > maxSide) {
    picture.close();
    throw new Error(`This image is larger than ${maxSide} pixels on one side. Crop a test area or choose a smaller file.`);
  }
  return picture;
}

export function encodePNG(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error('The browser could not save the PNG.'));
  }, 'image/png'));
}
