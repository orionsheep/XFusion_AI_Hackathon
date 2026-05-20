// @ts-nocheck
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_TEXT_LENGTH = 120000;

function normalizeExtractedText(text) {
  return String(text || "")
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_TEXT_LENGTH);
}

function extensionOf(fileName) {
  return path.extname(String(fileName || "")).toLowerCase();
}

function documentKind(fileName, mimeType = "") {
  const ext = extensionOf(fileName);
  const mime = String(mimeType || "").toLowerCase();
  if (ext === ".txt" || mime.startsWith("text/plain")) return "txt";
  if (ext === ".pdf" || mime === "application/pdf") return "pdf";
  if (ext === ".docx" || mime === DOCX_MIME) return "docx";
  return "";
}

function isSupportedDocument(fileName, mimeType = "") {
  return Boolean(documentKind(fileName, mimeType));
}

function toBuffer(bytes) {
  if (Buffer.isBuffer(bytes)) return bytes;
  if (bytes instanceof ArrayBuffer) return Buffer.from(bytes);
  if (ArrayBuffer.isView(bytes)) return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Buffer.from(bytes || "");
}

async function extractPdfText(buffer) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs")).href;
  }
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    disableWorker: true,
    disableFontFace: true,
    isEvalSupported: false,
    useSystemFonts: true,
  });
  const pdf = await task.promise;
  const pages = [];
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .filter(Boolean)
        .join(" ");
      if (text.trim()) pages.push(text);
    }
  } finally {
    await pdf.destroy();
  }
  return normalizeExtractedText(pages.join("\n\n"));
}

async function extractDocxText(buffer) {
  const mammoth = require("mammoth");
  const result = await mammoth.extractRawText({ buffer });
  const text = normalizeExtractedText(result.value);
  if (!text && result.messages?.length) {
    throw new Error(result.messages.map((item) => item.message).join("; "));
  }
  return text;
}

async function extractTextFromUpload(input) {
  const fileName = input.fileName || "upload";
  const mimeType = input.mimeType || "";
  const kind = documentKind(fileName, mimeType);
  if (!kind) {
    throw new Error("不支持的文件格式。请上传 .txt、.pdf 或 .docx 文件。");
  }

  const buffer = toBuffer(input.bytes);
  let text = "";
  if (kind === "txt") {
    text = normalizeExtractedText(new TextDecoder("utf-8", { fatal: false }).decode(buffer));
  } else if (kind === "pdf") {
    text = await extractPdfText(buffer);
  } else if (kind === "docx") {
    text = await extractDocxText(buffer);
  }

  if (!text) {
    throw new Error("文件中没有提取到可用文本。");
  }
  return {
    fileName,
    kind,
    text,
    charCount: text.length,
  };
}

module.exports = {
  documentKind,
  extractTextFromUpload,
  isSupportedDocument,
  normalizeExtractedText,
};
