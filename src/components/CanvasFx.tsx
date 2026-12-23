import { useEffect, useRef } from "react";

export type CanvasFxMode = "normal" | "tension" | "glitch" | "death" | "rewind";

export interface CanvasFxProps {
  mode: CanvasFxMode;
}

export function CanvasFx({ mode }: CanvasFxProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef<CanvasFxMode>(mode);
  modeRef.current = mode;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !ctx) return;

    const noiseW = 224;
    const noiseH = 126;
    const noiseCanvas = document.createElement("canvas");
    noiseCanvas.width = noiseW;
    noiseCanvas.height = noiseH;
    const nCtx = noiseCanvas.getContext("2d");
    if (!nCtx) return;
    const noiseImg = nCtx.createImageData(noiseW, noiseH);
    const noiseBuf = new Uint32Array(noiseImg.data.buffer);

    let width = 1;
    let height = 1;
    let dpr = 1;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = Math.max(1, Math.floor(window.innerWidth * dpr));
      height = Math.max(1, Math.floor(window.innerHeight * dpr));
      canvas.width = width;
      canvas.height = height;
    };
    resize();
    window.addEventListener("resize", resize);

    let rafId = 0;
    let lastTime = 0;
    let tick = 0;

    const render = (now: number) => {
      rafId = window.requestAnimationFrame(render);
      const current = modeRef.current;
      const intense = current === "glitch" || current === "death" || current === "rewind";
      if (now - lastTime < (intense ? 28 : 42)) return;
      lastTime = now;
      tick += 1;

      ctx.clearRect(0, 0, width, height);

      const baseAlpha =
        current === "normal" ? 13 : current === "tension" ? 22 : current === "death" ? 84 : 64;
      for (let i = 0; i < noiseBuf.length; i += 1) {
        const v = (Math.random() * 255) | 0;
        const a = intense && Math.random() < 0.2 ? Math.min(255, baseAlpha * 2) : baseAlpha;
        const b = current === "normal" ? Math.min(255, v + 14) : v;
        const r = current === "death" ? Math.min(255, v + 42) : v;
        noiseBuf[i] = (a << 24) | (b << 16) | (v << 8) | r;
      }
      nCtx.putImageData(noiseImg, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(noiseCanvas, 0, 0, width, height);

      const scanStep = Math.max(3, Math.round(3 * dpr));
      const scanOffset = current === "rewind" ? (tick * 2) % scanStep : 0;
      const scanAlpha = current === "normal" ? 0.08 : current === "tension" ? 0.13 : 0.2;
      ctx.fillStyle = `rgba(4, 6, 12, ${scanAlpha})`;
      for (let y = scanOffset; y < height; y += scanStep) {
        ctx.fillRect(0, y, width, Math.max(1, Math.round(dpr)));
      }

      if (intense) {
        const bands = current === "rewind" ? 4 : 6;
        for (let i = 0; i < bands; i += 1) {
          const bandH = Math.max(4, Math.floor((Math.random() * 0.055 + 0.01) * height));
          const bandY =
            current === "rewind"
              ? (tick * 18 * dpr + (i * height) / bands) % height
              : Math.random() * height;
          const shift = (Math.random() - 0.5) * 30 * dpr;

          ctx.fillStyle = `rgba(255, 255, 255, ${0.06 + Math.random() * 0.15})`;
          ctx.fillRect(0, bandY, width, bandH);

          ctx.globalCompositeOperation = "screen";
          ctx.fillStyle = current === "death" ? "rgba(255, 20, 50, 0.3)" : "rgba(255, 0, 85, 0.22)";
          ctx.fillRect(shift, bandY, width, Math.max(2, bandH * 0.55));
          ctx.fillStyle = "rgba(0, 235, 255, 0.2)";
          ctx.fillRect(-shift, bandY + Math.max(1, dpr), width, Math.max(2, bandH * 0.45));
          ctx.globalCompositeOperation = "source-over";
        }
      }

      const vignette = ctx.createRadialGradient(
        width * 0.5, height * 0.5, Math.min(width, height) * 0.25,
        width * 0.5, height * 0.5, Math.max(width, height) * 0.72
      );
      vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
      vignette.addColorStop(
        1,
        current === "death" ? "rgba(75, 0, 12, 0.52)" : current === "tension" ? "rgba(4, 6, 16, 0.44)" : "rgba(3, 5, 14, 0.3)"
      );
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, width, height);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 50 }}
    />
  );
}

export default CanvasFx;
