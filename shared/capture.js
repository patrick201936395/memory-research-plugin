export function meaningfulChange(previous, current) {
  if (!previous || previous.length !== current.length) return true;
  let total = 0,
    changed = 0;
  for (let i = 0; i < current.length; i++) {
    const delta = Math.abs(current[i] - previous[i]);
    total += delta;
    if (delta > 20) changed++;
  }
  return total / current.length > 0.65 || changed / current.length > 0.006;
}
export async function signature(dataUrl) {
  const [header, encoded] = dataUrl.split(",");
  const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], {
    type: header.slice(5, header.indexOf(";")),
  });
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(192, 108);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, 192, 108);
  bitmap.close();
  const rgba = ctx.getImageData(0, 0, 192, 108).data;
  const result = new Uint8Array(192 * 108);
  for (let i = 0; i < result.length; i++)
    result[i] = Math.round(
      0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2],
    );
  return result;
}
export async function retryTemporary(
  operation,
  { sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {},
) {
  try {
    return await operation();
  } catch (e) {
    if (e.permanent) throw e;
    await sleep(600);
    return operation();
  }
}
