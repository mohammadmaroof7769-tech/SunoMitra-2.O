import { jsPDF } from 'jspdf';
import type { EvaluationReport, InterviewReport, LiveCallReport } from '../types';
import { LEVEL_META } from '../types';
import { formatClock, formatDurationWords, formatScore, formatSessionDate } from './audio';

export const PDF_FILENAME = 'SunoMitra_Presentation_Report.pdf';
export const LIVE_CALL_PDF_FILENAME = 'IQRA_Live_Call_Report.pdf';
export const INTERVIEW_PDF_FILENAME = 'IQRA_Interview_Report.pdf';

export interface GeneratedPdfAsset {
  blob: Blob;
  url: string;
  sizeBytes: number;
}

type RGB = [number, number, number];

function pdfSafeText(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '');
}

function createPdfHelper(accent: RGB) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4', compress: true });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 44;
  const contentWidth = pageWidth - marginX * 2;
  const topSafeY = 52;
  const bottomSafeY = pageHeight - 48;

  const palette = {
    ink: [15, 23, 42] as RGB,
    body: [51, 65, 85] as RGB,
    muted: [100, 116, 139] as RGB,
    line: [226, 232, 240] as RGB,
    surface: [248, 250, 252] as RGB,
    violet: [109, 40, 217] as RGB,
    blue: [37, 99, 235] as RGB,
    cyan: [8, 145, 178] as RGB,
    rose: [185, 28, 28] as RGB,
    emerald: [4, 120, 87] as RGB,
  };

  let cursorY = 44;

  const ensureSpace = (needed: number) => {
    if (cursorY + needed > bottomSafeY) {
      doc.addPage();
      cursorY = topSafeY;
    }
  };

  const drawTopBar = (title: string, subtitle: string, dateText: string) => {
    doc.setFillColor(...accent);
    doc.rect(marginX, 28, contentWidth, 3, 'F');
    cursorY = 54;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(19);
    doc.setTextColor(...palette.ink);
    doc.text(title, marginX, cursorY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...palette.muted);
    doc.text(subtitle, pageWidth - marginX, cursorY - 5, { align: 'right' });
    doc.text(pdfSafeText(dateText), pageWidth - marginX, cursorY + 8, { align: 'right' });
    cursorY += 20;
  };

  const drawMetaCard = (label: string, topic: string, metaLine: string, overallScore: number) => {
    const leftW = contentWidth - 104;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    const topicLines = doc.splitTextToSize(pdfSafeText(topic), leftW) as string[];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const metaLines = doc.splitTextToSize(pdfSafeText(metaLine), leftW) as string[];
    const boxH = Math.max(68, 32 + topicLines.length * 14.5 + metaLines.length * 11.5);

    doc.setFillColor(...palette.surface);
    doc.setDrawColor(...palette.line);
    doc.setLineWidth(0.6);
    doc.roundedRect(marginX, cursorY, contentWidth, boxH, 5, 5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...palette.muted);
    doc.text(label, marginX + 14, cursorY + 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(...palette.ink);
    let ty = cursorY + 31;
    for (const line of topicLines) {
      doc.text(line, marginX + 14, ty);
      ty += 14.5;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...palette.body);
    let my = ty + 2;
    for (const line of metaLines) {
      doc.text(line, marginX + 14, my);
      my += 11.5;
    }

    const dividerX = marginX + leftW + 20;
    doc.setDrawColor(...palette.line);
    doc.line(dividerX, cursorY + 10, dividerX, cursorY + boxH - 10);

    const scoreX = dividerX + (pageWidth - marginX - dividerX) / 2;
    const midY = cursorY + boxH / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.setTextColor(...accent);
    doc.text(formatScore(overallScore), scoreX, midY + 3, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...palette.muted);
    doc.text('Overall / 10', scoreX, midY + 15, { align: 'center' });

    cursorY += boxH + 14;
  };

  const drawSectionHeading = (index: string, title: string) => {
    ensureSpace(36);
    cursorY += 6;
    doc.setDrawColor(...palette.line);
    doc.setLineWidth(0.6);
    doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
    cursorY += 16;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...accent);
    doc.text(`${index}.`, marginX, cursorY);
    doc.setTextColor(...palette.ink);
    doc.text(pdfSafeText(title), marginX + 22, cursorY);
    cursorY += 14;
  };

  const writeWrapped = (
    text: string,
    x: number,
    width: number,
    fontSize: number,
    lineHeight: number,
    color: RGB,
    style: 'normal' | 'bold' | 'italic' = 'normal',
  ) => {
    const safe = pdfSafeText(text).trim();
    if (!safe) return;
    doc.setFont('helvetica', style);
    doc.setFontSize(fontSize);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(safe, width) as string[];
    for (const line of lines) {
      ensureSpace(lineHeight + 2);
      doc.text(line, x, cursorY);
      cursorY += lineHeight;
    }
  };

  const drawScoreRow = (scores: Array<{ label: string; score: number }>) => {
    const gap = 10;
    const cardW = (contentWidth - gap * (scores.length - 1)) / scores.length;
    const cardH = 44;
    ensureSpace(cardH + 10);

    scores.forEach((item, idx) => {
      const bx = marginX + idx * (cardW + gap);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...palette.line);
      doc.setLineWidth(0.6);
      doc.roundedRect(bx, cursorY, cardW, cardH, 4, 4, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(...palette.muted);
      doc.text(item.label, bx + 10, cursorY + 15);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(...palette.ink);
      doc.text(`${formatScore(item.score)}/10`, bx + cardW - 10, cursorY + 16, { align: 'right' });

      const barX = bx + 10;
      const barY = cursorY + 26;
      const barW = cardW - 20;
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(barX, barY, barW, 4.5, 2, 2, 'F');
      const fillW = Math.max(0, Math.min(barW, (item.score / 10) * barW));
      if (fillW > 0) {
        doc.setFillColor(...accent);
        doc.roundedRect(barX, barY, fillW, 4.5, 2, 2, 'F');
      }
    });

    cursorY += cardH + 12;
  };

  const finalize = (footerLabel: string): GeneratedPdfAsset => {
    const totalPages = doc.getNumberOfPages();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...palette.muted);
    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      doc.text(footerLabel, marginX, pageHeight - 22);
      doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 22, { align: 'right' });
    }
    const blob = doc.output('blob');
    return { blob, url: URL.createObjectURL(blob), sizeBytes: blob.size };
  };

  return {
    marginX,
    contentWidth,
    palette,
    ensureSpace,
    drawTopBar,
    drawMetaCard,
    drawSectionHeading,
    writeWrapped,
    drawScoreRow,
    addGap: (px: number) => {
      cursorY += px;
    },
    finalize,
  };
}

/** Fast, compact 4-section Presentation PDF (scores, mistakes, raw & polished transcripts). */
export function buildPresentationPdf(report: EvaluationReport): GeneratedPdfAsset {
  const pdf = createPdfHelper([109, 40, 217]);
  const { marginX, contentWidth, palette } = pdf;

  pdf.drawTopBar('SunoMitra', 'Presentation Report', formatSessionDate(report.createdAt));

  const levelLabel = LEVEL_META[report.level]?.label ?? report.level;
  const metaLine = `Level: ${levelLabel}  |  Duration: ${formatDurationWords(report.actualDurationSeconds)}${
    report.overtimeSeconds > 0 ? ` (+${formatClock(report.overtimeSeconds)} overtime)` : ''
  }  |  ${report.wordCount} words${report.wordsPerMinute ? ` (~${report.wordsPerMinute} wpm)` : ''}`;
  pdf.drawMetaCard('Presentation Topic', report.topic, metaLine, report.scores.overall);

  // 01. Scores & Key Feedback
  pdf.drawSectionHeading('01', 'Scores & Key Feedback');
  pdf.drawScoreRow([
    { label: 'Grammar', score: report.scores.grammar },
    { label: 'Fluency', score: report.scores.fluency },
    { label: 'Vocabulary', score: report.scores.vocabulary },
    { label: 'Confidence', score: report.scores.confidence },
  ]);
  pdf.writeWrapped(report.overallSummary, marginX, contentWidth, 9.2, 13.2, palette.body);

  if (report.suggestions.length > 0) {
    pdf.addGap(6);
    pdf.writeWrapped('Top Improvement Tips', marginX, contentWidth, 9.2, 13, palette.ink, 'bold');
    report.suggestions.slice(0, 3).forEach((tip, idx) => {
      pdf.writeWrapped(`${idx + 1}. ${tip}`, marginX + 6, contentWidth - 10, 8.9, 12.6, palette.body);
    });
  }

  // 02. Mistakes & Corrections
  pdf.drawSectionHeading('02', 'Mistakes & Corrections');
  const shownMistakes = report.mistakes.slice(0, 8);
  if (shownMistakes.length === 0) {
    pdf.writeWrapped(
      'No notable grammar, vocabulary, or fluency errors were flagged in this recording.',
      marginX,
      contentWidth,
      9,
      13,
      palette.muted,
      'italic',
    );
  } else {
    shownMistakes.forEach((item, idx) => {
      pdf.ensureSpace(46);
      pdf.writeWrapped(`${idx + 1}. ${item.category} - ${item.ruleTag}`, marginX, contentWidth, 8.8, 12.2, palette.violet, 'bold');
      pdf.writeWrapped(`Original: "${item.original}"`, marginX + 8, contentWidth - 10, 8.8, 12.2, palette.rose);
      pdf.writeWrapped(`Corrected: "${item.corrected}"`, marginX + 8, contentWidth - 10, 8.9, 12.4, palette.emerald, 'bold');
      pdf.writeWrapped(item.explanation, marginX + 8, contentWidth - 10, 8.5, 11.8, palette.body);
      pdf.addGap(4);
    });
  }

  // 03. Raw Transcript
  pdf.drawSectionHeading('03', 'Raw Transcript');
  pdf.writeWrapped(report.rawTranscript, marginX, contentWidth, 9.1, 13.4, palette.body);

  // 04. Polished Transcript
  pdf.drawSectionHeading('04', 'Polished Transcript');
  pdf.writeWrapped(report.polishedTranscript, marginX, contentWidth, 9.1, 13.4, palette.ink);

  return pdf.finalize('SunoMitra · Mentored by IQRA');
}

/** Fast, compact 4-section Live Call PDF (no duplicated IQRA turns). */
export function buildLiveCallPdf(report: LiveCallReport): GeneratedPdfAsset {
  const pdf = createPdfHelper([4, 120, 87]);
  const { marginX, contentWidth, palette } = pdf;

  pdf.drawTopBar('IQRA · Live Call Report', 'SunoMitra', formatSessionDate(report.createdAt));

  const levelLabel = LEVEL_META[report.level]?.label ?? report.level;
  const metaLine = `Level: ${levelLabel}  |  Duration: ${formatDurationWords(report.durationSeconds)}  |  ${report.userTurnCount} turns (${report.userWordCount} words)`;
  pdf.drawMetaCard('Conversation Topic', report.topic, metaLine, report.scores.overall);

  // 01. Scores & Key Feedback
  pdf.drawSectionHeading('01', 'Scores & Key Feedback');
  pdf.drawScoreRow([
    { label: 'Grammar', score: report.scores.grammar },
    { label: 'Fluency', score: report.scores.fluency },
    { label: 'Vocabulary', score: report.scores.vocabulary },
    { label: 'Confidence', score: report.scores.confidence },
  ]);
  pdf.writeWrapped(report.overallSummary, marginX, contentWidth, 9.2, 13.2, palette.body);

  if (report.suggestions.length > 0) {
    pdf.addGap(6);
    pdf.writeWrapped('Top Improvement Tips', marginX, contentWidth, 9.2, 13, palette.ink, 'bold');
    report.suggestions.slice(0, 3).forEach((tip, idx) => {
      pdf.writeWrapped(`${idx + 1}. ${tip}`, marginX + 6, contentWidth - 10, 8.9, 12.6, palette.body);
    });
  }

  // 02. Mistakes & Corrections
  pdf.drawSectionHeading('02', 'Mistakes & Corrections');
  const shownMistakes = report.mistakes.slice(0, 8);
  if (shownMistakes.length === 0) {
    pdf.writeWrapped(
      'No major errors were flagged during this call.',
      marginX,
      contentWidth,
      9,
      13,
      palette.muted,
      'italic',
    );
  } else {
    shownMistakes.forEach((item, idx) => {
      pdf.ensureSpace(46);
      pdf.writeWrapped(`${idx + 1}. ${item.category} - ${item.ruleTag}`, marginX, contentWidth, 8.8, 12.2, palette.violet, 'bold');
      pdf.writeWrapped(`Original: "${item.original}"`, marginX + 8, contentWidth - 10, 8.8, 12.2, palette.rose);
      pdf.writeWrapped(`Corrected: "${item.corrected}"`, marginX + 8, contentWidth - 10, 8.9, 12.4, palette.emerald, 'bold');
      pdf.writeWrapped(item.explanation, marginX + 8, contentWidth - 10, 8.5, 11.8, palette.body);
      pdf.addGap(4);
    });
  }

  // 03. Vocabulary & Expressions
  if (report.vocabularySuggestions.length > 0) {
    pdf.drawSectionHeading('03', 'Vocabulary & Expressions');
    report.vocabularySuggestions.slice(0, 4).forEach((item) => {
      pdf.ensureSpace(34);
      pdf.writeWrapped(`[${item.type}] ${item.wordOrPhrase}`, marginX, contentWidth, 9.1, 12.6, palette.blue, 'bold');
      if (item.insteadOf) {
        pdf.writeWrapped(`Instead of: ${item.insteadOf}`, marginX + 8, contentWidth - 10, 8.5, 11.8, palette.muted);
      }
      if (item.example) {
        pdf.writeWrapped(`Example: ${item.example}`, marginX + 8, contentWidth - 10, 8.5, 11.8, palette.body, 'italic');
      }
      pdf.addGap(4);
    });
  }

  // 04. Conversation Transcript (Raw + User Improved inline — no duplicated IQRA turns)
  pdf.drawSectionHeading('04', 'Conversation Transcript');
  const turns =
    report.improvedConversation.length > 0
      ? report.improvedConversation
      : report.rawConversation.map((t) => ({
          speaker: t.speaker,
          originalText: t.text,
          improvedText: t.text,
          note: undefined,
        }));

  turns.forEach((turn) => {
    pdf.ensureSpace(26);
    const isIqra = turn.speaker === 'IQRA';
    pdf.writeWrapped(
      `${isIqra ? 'IQRA' : 'You'}:`,
      marginX,
      contentWidth,
      8.6,
      11.6,
      isIqra ? palette.cyan : palette.emerald,
      'bold',
    );
    if (isIqra) {
      pdf.writeWrapped(turn.originalText || turn.improvedText, marginX + 8, contentWidth - 10, 8.8, 12.4, palette.body);
    } else {
      pdf.writeWrapped(turn.originalText || turn.improvedText, marginX + 8, contentWidth - 10, 8.8, 12.4, palette.body);
      if (
        turn.improvedText &&
        turn.improvedText.trim().toLowerCase() !== (turn.originalText || '').trim().toLowerCase()
      ) {
        pdf.writeWrapped(`Improved: ${turn.improvedText}`, marginX + 8, contentWidth - 10, 8.7, 12.2, palette.emerald, 'bold');
      }
    }
    pdf.addGap(4);
  });

  return pdf.finalize('SunoMitra · Mentored by IQRA');
}

/** Complete, crisp corporate Interview Report PDF saved as IQRA_Interview_Report.pdf. */
export function buildInterviewPdf(report: InterviewReport): GeneratedPdfAsset {
  const pdf = createPdfHelper([37, 99, 235]);
  const { marginX, contentWidth, palette } = pdf;

  pdf.drawTopBar('IQRA · AI Interview Report', 'SunoMitra', formatSessionDate(report.createdAt));

  const diffLabel = LEVEL_META[report.difficulty]?.label ?? report.difficulty;
  const candidateLine = report.candidateName ? `Candidate: ${report.candidateName}  |  ` : '';
  const resumeLine = report.usedResume && report.resumeFileName ? `  |  Resume: ${report.resumeFileName}` : '';
  const metaLine = `${candidateLine}Experience: ${report.experienceLevel}  |  ${report.interviewType}  |  ${diffLabel}  |  Duration: ${formatDurationWords(report.durationSeconds)}${resumeLine}`;
  pdf.drawMetaCard('Target Role & Interview Details', report.jobRole, metaLine, report.scores.overall);

  // 01. Overall Summary & Readiness Assessment
  pdf.drawSectionHeading('01', 'Overall Summary & Readiness');
  const readinessColor: RGB =
    report.readinessStatus === 'Interview Ready'
      ? palette.emerald
      : report.readinessStatus === 'Nearly Ready'
        ? palette.blue
        : [180, 83, 9];
  pdf.writeWrapped(
    `Readiness Assessment: ${report.readinessStatus}`,
    marginX,
    contentWidth,
    9.8,
    13.5,
    readinessColor,
    'bold',
  );
  if (report.readinessRationale) {
    pdf.writeWrapped(report.readinessRationale, marginX, contentWidth, 9, 13, palette.ink);
    pdf.addGap(4);
  }
  pdf.writeWrapped(report.overallSummary, marginX, contentWidth, 9.1, 13.2, palette.body);

  // 02. All 10 Evaluation Scores
  pdf.drawSectionHeading('02', 'Detailed 10-Metric Scorecard');
  pdf.drawScoreRow([
    { label: 'Grammar', score: report.scores.englishGrammar },
    { label: 'Fluency', score: report.scores.fluency },
    { label: 'Vocabulary', score: report.scores.vocabulary },
    { label: 'Confidence', score: report.scores.confidence },
    { label: 'Answer Quality', score: report.scores.answerQuality },
  ]);
  pdf.drawScoreRow([
    { label: 'Role Knowledge', score: report.scores.jobRoleKnowledge },
    { label: 'Logical Thinking', score: report.scores.logicalThinking },
    { label: 'Communication', score: report.scores.communicationSkills },
    { label: 'Problem-Solving', score: report.scores.problemSolving },
    { label: 'Professionalism', score: report.scores.professionalism },
  ]);

  // Strongest & Weakest highlights
  pdf.addGap(4);
  pdf.ensureSpace(48);
  if (report.strongestResponse?.question) {
    pdf.writeWrapped(
      `Strongest Response: "${report.strongestResponse.question}"`,
      marginX,
      contentWidth,
      9,
      12.4,
      palette.emerald,
      'bold',
    );
    if (report.strongestResponse.reason) {
      pdf.writeWrapped(report.strongestResponse.reason, marginX + 8, contentWidth - 10, 8.6, 12, palette.body);
    }
    pdf.addGap(4);
  }
  if (report.weakestResponse?.question) {
    pdf.writeWrapped(
      `Needs Most Attention: "${report.weakestResponse.question}"`,
      marginX,
      contentWidth,
      9,
      12.4,
      palette.rose,
      'bold',
    );
    if (report.weakestResponse.reason) {
      pdf.writeWrapped(report.weakestResponse.reason, marginX + 8, contentWidth - 10, 8.6, 12, palette.body);
    }
    pdf.addGap(2);
  }

  // 03. Question-by-Question Evaluation
  if (report.questionFeedback.length > 0) {
    pdf.drawSectionHeading('03', 'Question-by-Question Evaluation');
    report.questionFeedback.forEach((qf, idx) => {
      pdf.ensureSpace(78);
      pdf.writeWrapped(
        `Q${qf.questionNumber || idx + 1}. ${qf.question}  [Score: ${formatScore(qf.score)}/10]`,
        marginX,
        contentWidth,
        9.4,
        13,
        palette.ink,
        'bold',
      );
      pdf.writeWrapped(`Your Answer: ${qf.originalAnswer}`, marginX + 8, contentWidth - 10, 8.6, 12, palette.body);
      if (qf.whatWasGood) {
        pdf.writeWrapped(`Good: ${qf.whatWasGood}`, marginX + 8, contentWidth - 10, 8.5, 11.8, palette.emerald);
      }
      if (qf.whatWasMissing) {
        pdf.writeWrapped(`Missing: ${qf.whatWasMissing}`, marginX + 8, contentWidth - 10, 8.5, 11.8, [180, 83, 9]);
      }
      if (qf.howToImprove) {
        pdf.writeWrapped(`Improve: ${qf.howToImprove}`, marginX + 8, contentWidth - 10, 8.5, 11.8, palette.body);
      }
      if (qf.improvedAnswer) {
        pdf.writeWrapped(
          `Improved Sample Answer: ${qf.improvedAnswer}`,
          marginX + 8,
          contentWidth - 10,
          8.7,
          12.2,
          palette.blue,
          'italic',
        );
      }
      pdf.addGap(7);
    });
  }

  // 04. Grammar & Vocabulary Corrections
  pdf.drawSectionHeading('04', 'Grammar & Vocabulary Corrections');
  if (report.mistakes.length === 0) {
    pdf.writeWrapped(
      'No major grammar or vocabulary errors were flagged in this interview.',
      marginX,
      contentWidth,
      9,
      12.8,
      palette.muted,
      'italic',
    );
  } else {
    report.mistakes.slice(0, 10).forEach((item, idx) => {
      pdf.ensureSpace(44);
      pdf.writeWrapped(`${idx + 1}. ${item.category} - ${item.ruleTag}`, marginX, contentWidth, 8.8, 12, palette.violet, 'bold');
      pdf.writeWrapped(`Original: "${item.original}"`, marginX + 8, contentWidth - 10, 8.7, 12, palette.rose);
      pdf.writeWrapped(`Corrected: "${item.corrected}"`, marginX + 8, contentWidth - 10, 8.8, 12.2, palette.emerald, 'bold');
      pdf.writeWrapped(item.explanation, marginX + 8, contentWidth - 10, 8.4, 11.6, palette.body);
      pdf.addGap(4);
    });
  }

  // 05. Personalised Recommendations
  if (report.recommendations.length > 0) {
    pdf.drawSectionHeading('05', 'Personalised Recommendations');
    report.recommendations.forEach((rec, idx) => {
      pdf.writeWrapped(`${idx + 1}. ${rec}`, marginX + 4, contentWidth - 8, 9, 12.8, palette.body);
      pdf.addGap(2);
    });
  }

  // 06. Complete Interview Transcript
  pdf.drawSectionHeading('06', 'Complete Interview Transcript');
  const candidateSpeakerLabel = report.candidateName ? report.candidateName : 'Candidate';
  report.transcript.forEach((turn) => {
    pdf.ensureSpace(26);
    const isIqra = turn.speaker === 'IQRA';
    pdf.writeWrapped(
      `${isIqra ? 'IQRA' : candidateSpeakerLabel} [${formatClock(turn.timestampSeconds)}]:`,
      marginX,
      contentWidth,
      8.5,
      11.5,
      isIqra ? palette.blue : palette.emerald,
      'bold',
    );
    pdf.writeWrapped(turn.text, marginX + 8, contentWidth - 10, 8.7, 12.3, palette.body);
    pdf.addGap(4);
  });

  return pdf.finalize('SunoMitra · AI Interview Room · Evaluated by IQRA');
}
