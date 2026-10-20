import jsPDF from 'jspdf';
import { SchoolProfile, Student } from '../types';

export interface StudentPdfExportOptions {
  title?: string;
  subtitle?: string;
  filterSummary?: string;
  schoolProfile: SchoolProfile;
  students: Student[];
  filename?: string;
}

/**
 * Generates an institutional, multi-page vector PDF for the Student Directory
 */
export function generateStudentDirectoryPdf({
  title = 'Student Directory & Scholar Roster',
  subtitle,
  filterSummary,
  schoolProfile,
  students,
  filename
}: StudentPdfExportOptions): boolean {
  try {
    // Landscape A4 orientation for comprehensive tabular layout
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4'
    });

    const pageWidth = doc.internal.pageSize.getWidth(); // ~297mm
    const pageHeight = doc.internal.pageSize.getHeight(); // ~210mm
    const margin = 14;

    const totalActive = students.filter(s => s.status === 'Active').length;
    const totalHostel = students.filter(s => s.commuteType === 'Hosteler').length;
    const totalDayScholar = students.length - totalHostel;

    // Header drawing helper
    const drawHeader = (pageNum: number, totalPages: number) => {
      // Top color accent bar
      doc.setFillColor(14, 116, 144); // Cyan/Sky 700
      doc.rect(0, 0, pageWidth, 5, 'F');

      // School Branding
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42); // Slate 900
      doc.text(schoolProfile.name || 'TEQVERSE INTERNATIONAL SCHOOL', margin, 13);

      // Affiliation Subtitle
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139); // Slate 500
      const subInfo = `${schoolProfile.board || 'CBSE'} Affiliated (${schoolProfile.affiliationNo || 'AFF-839201'}) • Academic Year: ${schoolProfile.academicYear || '2026-2027'} • Contact: ${schoolProfile.phone || '+91 80 2845 0000'}`;
      doc.text(subInfo, margin, 18);

      // Document Title & Filter summary
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(2, 132, 199); // Sky 600
      doc.text(title, margin, 25);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      const reportMeta = `${subtitle || `Generated on ${new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })} at ${new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`} | Records: ${students.length} (${totalActive} Active, ${totalHostel} Hostelers, ${totalDayScholar} Day Scholars)${filterSummary ? ` | Filter: ${filterSummary}` : ''}`;
      doc.text(reportMeta, margin, 30);

      // Header separation line
      doc.setDrawColor(226, 232, 240); // Slate 200
      doc.setLineWidth(0.4);
      doc.line(margin, 33, pageWidth - margin, 33);

      // Footer
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184); // Slate 400
      doc.text('TEQVERSE School Management ERP - Official Scholar Roster Document', margin, pageHeight - 8);
      doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - margin - 22, pageHeight - 8);
      doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
    };

    // Table Columns Configuration
    const columns = [
      { header: '#', width: 10, align: 'center' },
      { header: 'Adm No', width: 26, align: 'left' },
      { header: 'Student Name', width: 44, align: 'left' },
      { header: 'Class & Sec', width: 24, align: 'center' },
      { header: 'Roll No', width: 18, align: 'center' },
      { header: 'Gender', width: 18, align: 'center' },
      { header: 'Parent Name', width: 42, align: 'left' },
      { header: 'Contact Phone', width: 30, align: 'left' },
      { header: 'Residency / Commute', width: 36, align: 'left' },
      { header: 'Status', width: 21, align: 'center' }
    ];

    const rowHeight = 7.2;
    const startY = 38;
    const maxY = pageHeight - 16;
    const rowsPerPage = Math.floor((maxY - startY) / rowHeight) - 1;
    const totalPages = Math.max(1, Math.ceil(students.length / rowsPerPage));

    let currentPage = 1;
    let currentY = startY;

    // Draw First Page Header
    drawHeader(currentPage, totalPages);

    // Function to draw table header on page
    const drawTableHeader = (y: number) => {
      doc.setFillColor(241, 245, 249); // Slate 100
      doc.rect(margin, y, pageWidth - margin * 2, rowHeight, 'F');
      doc.setDrawColor(203, 213, 225); // Slate 300
      doc.rect(margin, y, pageWidth - margin * 2, rowHeight, 'S');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(51, 65, 85); // Slate 700

      let currentX = margin;
      columns.forEach(col => {
        const textX = col.align === 'center' ? currentX + col.width / 2 : currentX + 2;
        doc.text(col.header, textX, y + 4.8, { align: col.align as any });
        currentX += col.width;
      });
    };

    drawTableHeader(currentY);
    currentY += rowHeight;

    students.forEach((student, index) => {
      // Check if we need a new page
      if (currentY + rowHeight > maxY) {
        doc.addPage();
        currentPage++;
        drawHeader(currentPage, totalPages);
        currentY = startY;
        drawTableHeader(currentY);
        currentY += rowHeight;
      }

      // Alternating row background
      if (index % 2 === 1) {
        doc.setFillColor(248, 250, 252); // Slate 50
        doc.rect(margin, currentY, pageWidth - margin * 2, rowHeight, 'F');
      }

      // Row bottom line
      doc.setDrawColor(241, 245, 249);
      doc.line(margin, currentY + rowHeight, pageWidth - margin, currentY + rowHeight);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(30, 41, 59);

      let currentX = margin;

      // 1. Index
      doc.text(String(index + 1), currentX + columns[0].width / 2, currentY + 4.8, { align: 'center' });
      currentX += columns[0].width;

      // 2. Admission No
      doc.setFont('courier', 'bold');
      doc.text(student.admissionNo, currentX + 2, currentY + 4.8);
      doc.setFont('helvetica', 'normal');
      currentX += columns[1].width;

      // 3. Name
      const fullName = `${student.firstName} ${student.lastName}`;
      doc.setFont('helvetica', 'bold');
      doc.text(fullName.length > 22 ? fullName.slice(0, 20) + '...' : fullName, currentX + 2, currentY + 4.8);
      doc.setFont('helvetica', 'normal');
      currentX += columns[2].width;

      // 4. Class & Sec
      const classSec = `${student.classGrade} - ${student.section || 'A'}`;
      doc.text(classSec, currentX + columns[3].width / 2, currentY + 4.8, { align: 'center' });
      currentX += columns[3].width;

      // 5. Roll No
      doc.text(student.rollNo || '-', currentX + columns[4].width / 2, currentY + 4.8, { align: 'center' });
      currentX += columns[4].width;

      // 6. Gender
      doc.text(student.gender || '-', currentX + columns[5].width / 2, currentY + 4.8, { align: 'center' });
      currentX += columns[5].width;

      // 7. Father Name
      const parentName = student.fatherName || student.motherName || '-';
      doc.text(parentName.length > 21 ? parentName.slice(0, 19) + '...' : parentName, currentX + 2, currentY + 4.8);
      currentX += columns[6].width;

      // 8. Contact Phone
      doc.text(student.parentPhone || '-', currentX + 2, currentY + 4.8);
      currentX += columns[7].width;

      // 9. Residency / Commute
      const residency = student.commuteType === 'Hosteler'
        ? `Hostel (${student.hostelRoomNo || 'Assigned'})`
        : student.transportOpted
        ? `Day Scholar (${student.busRouteNo || 'Bus'})`
        : 'Day Scholar (Own)';
      doc.text(residency, currentX + 2, currentY + 4.8);
      currentX += columns[8].width;

      // 10. Status
      const status = student.status || 'Active';
      if (status === 'Active') {
        doc.setTextColor(21, 128, 61); // Emerald 700
      } else {
        doc.setTextColor(185, 28, 28); // Red 700
      }
      doc.setFont('helvetica', 'bold');
      doc.text(status, currentX + columns[9].width / 2, currentY + 4.8, { align: 'center' });
      doc.setFont('helvetica', 'normal');

      currentY += rowHeight;
    });

    const dateStr = new Date().toISOString().split('T')[0];
    const finalFilename = filename || `TEQVERSE_Student_Directory_${dateStr}.pdf`;
    doc.save(finalFilename);
    return true;
  } catch (error) {
    console.error('Error generating student directory PDF:', error);
    return false;
  }
}
