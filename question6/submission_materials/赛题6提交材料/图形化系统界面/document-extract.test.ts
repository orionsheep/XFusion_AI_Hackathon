// @ts-nocheck
const assert = require("node:assert");
const JSZip = require("jszip");

const { extractTextFromUpload, isSupportedDocument } = require("./document-extract.ts");

async function makeDocx(text) {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
  zip.folder("_rels").file(".rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  zip.folder("word").file("document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>${text}</w:t></w:r></w:p>
  </w:body>
</w:document>`);
  return zip.generateAsync({ type: "nodebuffer" });
}

function makePdf(text) {
  return Buffer.from(`%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>
endobj
4 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
5 0 obj
<< /Length ${text.length + 47} >>
stream
BT
/F1 24 Tf
72 720 Td
(${text}) Tj
ET
endstream
endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000241 00000 n 
0000000311 00000 n 
trailer
<< /Root 1 0 R /Size 6 >>
startxref
436
%%EOF`);
}

async function run() {
  assert.equal(isSupportedDocument("demo.txt", "text/plain"), true);
  assert.equal(isSupportedDocument("demo.pdf", "application/pdf"), true);
  assert.equal(isSupportedDocument("demo.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"), true);
  assert.equal(isSupportedDocument("legacy.doc", "application/msword"), false);

  const txt = await extractTextFromUpload({
    fileName: "plain.txt",
    mimeType: "text/plain",
    bytes: Buffer.from("企业知识库系统包含采集、清洗、索引、检索和治理模块。", "utf8"),
  });
  assert.ok(txt.text.includes("企业知识库系统"));
  assert.equal(txt.kind, "txt");

  const docxBuffer = await makeDocx("Word文档描述：系统包含上传、解析、生成、导出四个阶段。");
  const docx = await extractTextFromUpload({
    fileName: "diagram.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    bytes: docxBuffer,
  });
  assert.ok(docx.text.includes("Word文档描述"));
  assert.equal(docx.kind, "docx");

  const pdf = await extractTextFromUpload({
    fileName: "diagram.pdf",
    mimeType: "application/pdf",
    bytes: makePdf("PDF diagram text extraction works"),
  });
  assert.ok(pdf.text.includes("PDF diagram text extraction works"));
  assert.equal(pdf.kind, "pdf");

  await assert.rejects(
    () =>
      extractTextFromUpload({
        fileName: "legacy.doc",
        mimeType: "application/msword",
        bytes: Buffer.from("not supported"),
      }),
    /不支持/
  );
}

run()
  .then(() => {
    console.log("document extraction tests passed");
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
