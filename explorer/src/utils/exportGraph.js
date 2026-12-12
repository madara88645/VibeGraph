function background(element) {
  return element && getComputedStyle(element).getPropertyValue('--vg-page').trim() || '#080a0f';
}

function createDownloadLink(dataUrl, filename) {
  const link = document.createElement('a');
  link.download = filename;
  link.href = dataUrl;
  link.click();
}

export async function exportAsPng(element) {
  const { toPng } = await import('html-to-image');
  const dataUrl = await toPng(element, {
    quality: 1,
    pixelRatio: 2,
    backgroundColor: background(element),
  });
  createDownloadLink(dataUrl, 'vibegraph.png');
}

export async function exportAsSvg(element) {
  const { toSvg } = await import('html-to-image');
  const dataUrl = await toSvg(element, {
    backgroundColor: background(element),
  });
  createDownloadLink(dataUrl, 'vibegraph.svg');
}
