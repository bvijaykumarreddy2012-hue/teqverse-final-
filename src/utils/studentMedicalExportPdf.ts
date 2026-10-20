import jsPDF from 'jspdf';
import { SchoolProfile, Student } from '../types';

export interface StudentMedicalPdfExportOptions {
  title?: string;
  subtitle?: string;
  filterSummary?: string;
  schoolProfile: SchoolProfile;
  students: Student[];
}

export function generateStudentMedicalDirectoryPdf({
  title = 'STUDENT HEALTH & EMERGENCY MEDICAL ROSTER',
  subtitle = 'Official School Infirmary & Emergency Response Records',
  filterSummary,
  schoolProfile,
  students
}: StudentMedicalPdfExportOptions): jsPDF {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginLeft = 12;
  const marginRight = 12;
  const contentWidth = pageWidth - marginLeft - marginRight;

  let currentY = 14;

  const drawHeader = (pageNumber: number, totalPagesEstimate: number) => {
    // Top banner background
    doc.setFillColor(15, 23, 42); // slate-900
    doc.rect(0, 0, pageWidth, 26, 'F');

    // Accent line
    doc.setFillColor(225, 29, 72); // rose-600 medical accent
    doc.rect(0, 26, pageWidth, 2, 'F');

    // School Name & Affiliation
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(schoolProfile.name.toUpperCase(), marginLeft, 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225); // slate-300
    const metaLine = `${schoolProfile.board} Affiliated | Affiliation No: ${schoolProfile.affiliationNo} | Campus Infirmary Medical Records`;
    doc.text(metaLine, marginLeft, 17);

    // Confidential Medical Badge
    doc.setFillColor(225, 29, 72);
    doc.roundedRect(pageWidth - marginRight - 65, 6, 65, 14, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('CONFIDENTIAL MEDICAL RECORD', pageWidth - marginRight - 61, 12);
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'normal');
    doc.text('FOR AUTHORIZED SCHOOL STAFF & EMS ONLY', pageWidth - marginRight - 61, 16.5);

    currentY = 34;

    // Report Title & Meta
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(title, marginLeft, currentY);

    const now = new Date();
    const dateStr = now.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
    const timeStr = now.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit'
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Generated: ${dateStr} at ${timeStr} | Session: ${schoolProfile.academicYear}`, pageWidth - marginRight - 85, currentY);

    currentY += 5;
    if (subtitle) {
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(subtitle, marginLeft, currentY);
      currentY += 4;
    }

    if (filterSummary) {
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Scope Filter: ${filterSummary}`, marginLeft, currentY);
      currentY += 5;
    } else {
      currentY += 2;
    }

    // Horizontal Rule
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.4);
    doc.line(marginLeft, currentY, pageWidth - marginRight, currentY);
    currentY += 4;
  };

  const drawFooter = (pageNum: number) => {
    const footerY = pageHeight - 8;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginLeft, footerY - 3, pageWidth - marginRight, footerY - 3);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Emergency Contact: ${schoolProfile.phone} | Infirmary Medical Log - ${schoolProfile.name}`,
      marginLeft,
      footerY
    );

    const pageText = `Page ${pageNum}`;
    doc.text(pageText, pageWidth - marginRight - 15, footerY);
  };

  let pageNumber = 1;
  drawHeader(pageNumber, 1);

  // Summary Metrics Strip on First Page
  const criticalCount = students.filter(s => s.hasMedicalAlert || (s.allergies && s.allergies.length > 0)).length;
  const bloodGroupsCount = students.reduce((acc, s) => {
    const bg = s.bloodGroup || 'Unknown';
    acc[bg] = (acc[bg] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const bloodGroupSummaryStr = Object.entries(bloodGroupsCount)
    .map(([bg, count]) => `${bg}: ${count}`)
    .join(' | ');

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginLeft, currentY, contentWidth, 10, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(225, 29, 72);
  doc.text(`TOTAL SCHOLARS: ${students.length}   |   CRITICAL / KNOWN ALLERGIES: ${criticalCount}`, marginLeft + 3, currentY + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text(`Blood Groups: ${bloodGroupSummaryStr}`, marginLeft + 120, currentY + 6.5);

  currentY += 14;

  // Table Columns Setup
  const columns = [
    { header: '#', width: 8 },
    { header: 'Admission No', width: 22 },
    { header: 'Scholar Name', width: 40 },
    { header: 'Class & Sec', width: 20 },
    { header: 'Blood Group', width: 20 },
    { header: 'Allergies & Alerts', width: 48 },
    { header: 'Medical History / Meds', width: 45 },
    { header: 'Emergency Contacts & Doctor', width: 70 }
  ];

  const drawTableHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(marginLeft, currentY, contentWidth, 7, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.rect(marginLeft, currentY, contentWidth, 7, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);

    let x = marginLeft;
    columns.forEach(col => {
      doc.text(col.header, x + 1.5, currentY + 4.8);
      x += col.width;
    });

    currentY += 7;
  };

  drawTableHeader();

  // Render Table Rows
  students.forEach((student, index) => {
    const rowHeight = 9;

    // Check pagination
    if (currentY + rowHeight > pageHeight - 16) {
      drawFooter(pageNumber);
      doc.addPage();
      pageNumber++;
      drawHeader(pageNumber, 1);
      drawTableHeader();
    }

    // Row alternating background
    if (index % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginLeft, currentY, contentWidth, rowHeight, 'F');
    }

    // Highlight critical alert rows with subtle red background
    if (student.hasMedicalAlert) {
      doc.setFillColor(255, 241, 242); // rose-50
      doc.rect(marginLeft, currentY, contentWidth, rowHeight, 'F');
    }

    // Row Border
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginLeft, currentY + rowHeight, marginLeft + contentWidth, currentY + rowHeight);

    let x = marginLeft;

    // Col 1: Index
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(String(index + 1), x + 1.5, currentY + 5.5);
    x += columns[0].width;

    // Col 2: Admission No
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(student.admissionNo || 'N/A', x + 1.5, currentY + 5.5);
    x += columns[1].width;

    // Col 3: Student Name
    doc.setFont('helvetica', 'bold');
    doc.text(`${student.firstName} ${student.lastName}`, x + 1.5, currentY + 4.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text(`DOB: ${student.dob || 'N/A'} | ${student.gender}`, x + 1.5, currentY + 7.5);
    x += columns[2].width;

    // Col 4: Class & Section
    doc.setFontSize(7);
    doc.setTextColor(30, 41, 59);
    doc.text(`${student.classGrade} - ${student.section}`, x + 1.5, currentY + 5.5);
    x += columns[3].width;

    // Col 5: Blood Group
    doc.setFont('helvetica', 'bold');
    if (student.bloodGroup) {
      doc.setTextColor(225, 29, 72); // rose-600
      doc.text(student.bloodGroup, x + 1.5, currentY + 5.5);
    } else {
      doc.setTextColor(148, 163, 184);
      doc.text('Not Tested', x + 1.5, currentY + 5.5);
    }
    x += columns[4].width;

    // Col 6: Allergies & Alerts
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    if (student.allergies && student.allergies.length > 0) {
      doc.setTextColor(190, 18, 60); // rose-700
      const allergyStr = student.allergies.join(', ');
      doc.text(doc.splitTextToSize(allergyStr, columns[5].width - 3), x + 1.5, currentY + 4.5);
    } else {
      doc.setTextColor(100, 116, 139);
      doc.text('No Known Allergies', x + 1.5, currentY + 5.5);
    }
    x += columns[5].width;

    // Col 7: Medical History & Meds
    doc.setFontSize(6.5);
    const conditions = student.medicalConditions && student.medicalConditions.length > 0
      ? student.medicalConditions.join(', ')
      : 'None reported';
    const meds = student.regularMedications ? ` | Meds: ${student.regularMedications}` : '';
    doc.setTextColor(51, 65, 85);
    doc.text(doc.splitTextToSize(`${conditions}${meds}`, columns[6].width - 3), x + 1.5, currentY + 4.5);
    x += columns[6].width;

    // Col 8: Emergency Contacts & Doctor
    doc.setFontSize(6.5);
    const parentContact = `Parent: ${student.parentPhone || student.emergencyContact || 'N/A'}`;
    const doctorContact = student.emergencyDoctorName
      ? ` | Dr: ${student.emergencyDoctorName} (${student.emergencyDoctorPhone || 'N/A'})`
      : '';
    doc.setTextColor(15, 23, 42);
    doc.text(doc.splitTextToSize(`${parentContact}${doctorContact}`, columns[7].width - 3), x + 1.5, currentY + 4.5);

    currentY += rowHeight;
  });

  // Medical Officer & Principal Signature Box on Last Page
  if (currentY + 20 > pageHeight - 16) {
    drawFooter(pageNumber);
    doc.addPage();
    pageNumber++;
    drawHeader(pageNumber, 1);
  }

  currentY += 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);

  const sigX1 = marginLeft + 20;
  const sigX2 = pageWidth - marginRight - 70;

  doc.line(sigX1, currentY + 10, sigX1 + 50, currentY + 10);
  doc.text('School Infirmary Medical Officer', sigX1, currentY + 14);

  doc.line(sigX2, currentY + 10, sigX2 + 50, currentY + 10);
  doc.text('Principal / Head of Institution', sigX2, currentY + 14);

  drawFooter(pageNumber);

  return doc;
}
