// @ts-nocheck
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.AutoDiagramExportUtils = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function buildFileName(name, extension) {
    const ext = String(extension || "").replace(/^\./, "") || "txt";
    const base = String(name || "generated-diagram")
      .replace(/[\\/:*?"<>|]+/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    return `${base || "generated-diagram"}.${ext}`;
  }

  function extractSvgSize(svg) {
    const source = String(svg || "");
    const viewBox = source.match(/viewBox="([^"]+)"/i);
    if (viewBox) {
      const values = viewBox[1].split(/\s+/).map((item) => Number.parseFloat(item));
      if (values.length >= 4 && Number.isFinite(values[2]) && Number.isFinite(values[3])) {
        return { width: values[2], height: values[3] };
      }
    }
    const width = Number.parseFloat((source.match(/\bwidth="([^"]+)"/i) || [])[1]);
    const height = Number.parseFloat((source.match(/\bheight="([^"]+)"/i) || [])[1]);
    return {
      width: Number.isFinite(width) ? width : 1024,
      height: Number.isFinite(height) ? height : 768,
    };
  }

  function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function downloadTextFile(content, fileName, mimeType = "text/plain;charset=utf-8") {
    downloadBlob(new Blob([content], { type: mimeType }), fileName);
  }

  function downloadDataUrl(dataUrl, fileName) {
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function svgToPngDataUrl(svg, options = {}) {
    return new Promise((resolve, reject) => {
      const size = extractSvgSize(svg);
      const scale = options.scale || 2;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(size.width * scale));
      canvas.height = Math.max(1, Math.round(size.height * scale));
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("Canvas 2D context is not available"));
        return;
      }
      const image = new Image();
      const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);
      image.onload = () => {
        try {
          context.fillStyle = options.background || "#FFFFFF";
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          URL.revokeObjectURL(url);
          resolve(canvas.toDataURL("image/png"));
        } catch (error) {
          URL.revokeObjectURL(url);
          reject(error);
        }
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Failed to rasterize SVG"));
      };
      image.src = url;
    });
  }

  return {
    buildFileName,
    downloadBlob,
    downloadDataUrl,
    downloadTextFile,
    extractSvgSize,
    svgToPngDataUrl,
  };
});
