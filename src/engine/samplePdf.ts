import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';

export async function generateSamplePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('NovaPDF Pro — Quarterly Business Report & Interactive Form');
  doc.setAuthor('NovaPDF Pro Suite');
  doc.setSubject('Interactive Sample Document');
  doc.setKeywords(['NovaPDF', 'Sample', 'Report', 'Forms', 'Table']);
  doc.setCreator('NovaPDF Pro v1.0');

  const helvetica = await doc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Page 1: Executive Overview
  const p1 = doc.addPage([595.28, 841.89]);
  p1.drawRectangle({ x: 0, y: 720, width: 595.28, height: 121.89, color: rgb(0.11, 0.14, 0.19) });
  p1.drawRectangle({ x: 0, y: 714, width: 595.28, height: 6, color: rgb(0.92, 0.35, 0.12) });

  p1.drawText('NOVAPDF PRO — ENTERPRISE EDITION', {
    x: 48,
    y: 794,
    size: 10,
    font: helveticaBold,
    color: rgb(0.96, 0.52, 0.28),
  });
  p1.drawText('Q4 Operations & Digital Workflow Report', {
    x: 48,
    y: 760,
    size: 22,
    font: helveticaBold,
    color: rgb(1, 1, 1),
  });
  p1.drawText('Prepared for Windows Desktop Suite Evaluation  |  Confidential', {
    x: 48,
    y: 736,
    size: 10,
    font: helvetica,
    color: rgb(0.76, 0.8, 0.86),
  });

  p1.drawText('1. Executive Summary', {
    x: 48,
    y: 672,
    size: 15,
    font: helveticaBold,
    color: rgb(0.1, 0.13, 0.18),
  });

  const summaryLines = [
    'Welcome to NovaPDF Pro! This interactive 3-page sample document lets you test',
    'every capability of the suite right away without needing an external file:',
    '  • Try Highlight, Underline, Freehand Pen, Shapes, Sticky Notes & Stamps in Review.',
    '  • Switch to Edit to click existing text and edit it inline, redact sensitive text,',
    '    insert images, apply diagonal watermarks, or add headers, footers & Bates numbers.',
    '  • Open Page Layout to reorder pages by drag-and-drop, rotate, split, merge, or crop.',
    '  • Use Convert to export Page 2 directly into Microsoft Word (.docx) or Excel (.xlsx).',
    '  • Scroll to Page 3 to fill live interactive AcroForm fields or add new form controls.',
  ];
  let y = 644;
  for (const line of summaryLines) {
    p1.drawText(line, { x: 48, y, size: 10.5, font: helvetica, color: rgb(0.22, 0.26, 0.33) });
    y -= 19;
  }

  // Highlighted callout box
  p1.drawRectangle({
    x: 48,
    y: 410,
    width: 499,
    height: 68,
    color: rgb(0.99, 0.96, 0.93),
    borderColor: rgb(0.92, 0.35, 0.12),
    borderWidth: 1.2,
  });
  p1.drawText('Confidential Verification Code: NOVA-2026-8841-X', {
    x: 64,
    y: 452,
    size: 11,
    font: helveticaBold,
    color: rgb(0.68, 0.2, 0.06),
  });
  p1.drawText('Tip: Use the Redact tool (Edit or Protect tab) to permanently black out the line above.', {
    x: 64,
    y: 430,
    size: 9.5,
    font: helvetica,
    color: rgb(0.35, 0.25, 0.2),
  });

  // Page 2: Tabular Financial Data (great for PDF -> Excel / Word testing)
  const p2 = doc.addPage([595.28, 841.89]);
  p2.drawText('2. Quarterly Revenue & Department Breakdown', {
    x: 48,
    y: 780,
    size: 16,
    font: helveticaBold,
    color: rgb(0.1, 0.13, 0.18),
  });
  p2.drawText('Structured table ideal for testing Convert to Excel (.xlsx) and Convert to Word (.docx).', {
    x: 48,
    y: 758,
    size: 10,
    font: helvetica,
    color: rgb(0.4, 0.45, 0.52),
  });

  const headers = ['Department', 'Q1 ($K)', 'Q2 ($K)', 'Q3 ($K)', 'Q4 ($K)', 'YoY Growth'];
  const colX = [56, 200, 270, 340, 410, 480];
  const rows = [
    ['Cloud Platform', '1,240', '1,390', '1,510', '1,780', '+43.5%'],
    ['Enterprise PDF', '860', '920', '1,050', '1,210', '+40.7%'],
    ['Security & IAM', '640', '710', '795', '890', '+39.1%'],
    ['Analytics Suite', '520', '565', '610', '705', '+35.6%'],
    ['Global Support', '410', '430', '455', '495', '+20.7%'],
  ];

  let ty = 710;
  p2.drawRectangle({ x: 48, y: ty - 8, width: 500, height: 26, color: rgb(0.14, 0.18, 0.25) });
  headers.forEach((h, i) => {
    p2.drawText(h, { x: colX[i], y: ty, size: 10, font: helveticaBold, color: rgb(1, 1, 1) });
  });

  ty -= 30;
  rows.forEach((row, rIdx) => {
    if (rIdx % 2 === 0) {
      p2.drawRectangle({ x: 48, y: ty - 7, width: 500, height: 24, color: rgb(0.96, 0.97, 0.98) });
    }
    row.forEach((cell, i) => {
      p2.drawText(cell, {
        x: colX[i],
        y: ty,
        size: 10,
        font: i === 0 ? helveticaBold : helvetica,
        color: rgb(0.16, 0.2, 0.27),
      });
    });
    ty -= 26;
  });

  // Page 3: Interactive AcroForm + Signature Block
  const p3 = doc.addPage([595.28, 841.89]);
  const form = doc.getForm();

  p3.drawText('3. Document Approval & Interactive AcroForm', {
    x: 48,
    y: 780,
    size: 16,
    font: helveticaBold,
    color: rgb(0.1, 0.13, 0.18),
  });
  p3.drawText('Fill these interactive PDF form fields directly, then sign below and click Save.', {
    x: 48,
    y: 758,
    size: 10,
    font: helvetica,
    color: rgb(0.4, 0.45, 0.52),
  });

  p3.drawText('Full Name:', { x: 48, y: 712, size: 10.5, font: helveticaBold, color: rgb(0.15, 0.18, 0.24) });
  const nameField = form.createTextField('reviewer_name');
  nameField.setText('');
  nameField.addToPage(p3, {
    x: 165,
    y: 702,
    width: 340,
    height: 24,
    borderWidth: 1,
    borderColor: rgb(0.65, 0.7, 0.78),
    backgroundColor: rgb(0.96, 0.98, 1),
  });

  p3.drawText('Email Address:', { x: 48, y: 668, size: 10.5, font: helveticaBold, color: rgb(0.15, 0.18, 0.24) });
  const emailField = form.createTextField('reviewer_email');
  emailField.addToPage(p3, {
    x: 165,
    y: 658,
    width: 340,
    height: 24,
    borderWidth: 1,
    borderColor: rgb(0.65, 0.7, 0.78),
    backgroundColor: rgb(0.96, 0.98, 1),
  });

  p3.drawText('Department:', { x: 48, y: 624, size: 10.5, font: helveticaBold, color: rgb(0.15, 0.18, 0.24) });
  const deptField = form.createDropdown('reviewer_department');
  deptField.addOptions(['Engineering', 'Finance', 'Operations', 'Legal', 'Executive']);
  deptField.select('Engineering');
  deptField.addToPage(p3, {
    x: 165,
    y: 614,
    width: 220,
    height: 24,
    borderWidth: 1,
    borderColor: rgb(0.65, 0.7, 0.78),
    backgroundColor: rgb(0.96, 0.98, 1),
  });

  const approveCheck = form.createCheckBox('approval_confirmed');
  approveCheck.addToPage(p3, {
    x: 48,
    y: 564,
    width: 18,
    height: 18,
    borderWidth: 1,
    borderColor: rgb(0.55, 0.6, 0.7),
    backgroundColor: rgb(0.96, 0.98, 1),
  });
  p3.drawText('I confirm that the figures in this report have been reviewed and approved.', {
    x: 76,
    y: 568,
    size: 10,
    font: helvetica,
    color: rgb(0.2, 0.24, 0.3),
  });

  // Signature area box
  p3.drawRectangle({
    x: 48,
    y: 420,
    width: 280,
    height: 92,
    borderColor: rgb(0.75, 0.79, 0.85),
    borderWidth: 1,
    color: rgb(0.99, 0.99, 1),
  });
  p3.drawText('Authorized Signature (Use Home > Sign to place)', {
    x: 58,
    y: 430,
    size: 8.5,
    font: helvetica,
    color: rgb(0.5, 0.55, 0.62),
  });

  return doc.save({ useObjectStreams: true });
}
