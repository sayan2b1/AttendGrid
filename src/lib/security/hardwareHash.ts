'use client';

function getWebGLUnmaskedRenderer(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');

    if (!gl || !('getExtension' in gl)) {
      return 'no-webgl';
    }

    const webgl = gl as WebGLRenderingContext;
    const debugExt = webgl.getExtension('WEBGL_debug_renderer_info');
    if (debugExt) {
      const unmasked = webgl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL);
      if (typeof unmasked === 'string' && unmasked.trim().length > 0) {
        return unmasked.trim();
      }
    }

    const fallbackRenderer = webgl.getParameter(webgl.RENDERER);
    return typeof fallbackRenderer === 'string' && fallbackRenderer.trim()
      ? fallbackRenderer.trim()
      : 'unknown-renderer';
  } catch {
    return 'webgl-unavailable';
  }
}

/**
 * Computes a deterministic cross-browser SHA-256 hardware hash using properties
 * that remain consistent across Chrome, Brave, Edge, and Safari on the same device.
 */
export async function computeHardwareHash(): Promise<string> {
  const screenWidth = window.screen?.width ?? 0;
  const screenHeight = window.screen?.height ?? 0;
  const pixelRatio = window.devicePixelRatio ?? 1;
  const concurrency = navigator.hardwareConcurrency ?? 0;
  const platform = navigator.platform ?? '';
  const webglRenderer = getWebGLUnmaskedRenderer();

  const fingerprintInput = `${screenWidth}x${screenHeight}|${pixelRatio}|${concurrency}|${platform}|${webglRenderer}`;

  const encoded = new TextEncoder().encode(fingerprintInput);
  const digestBuffer = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = Array.from(new Uint8Array(digestBuffer));

  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}
