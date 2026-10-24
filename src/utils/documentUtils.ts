import { Student, StudentDocument } from '../types';

export function getFormattedFilename(student: Partial<Student>, document: StudentDocument): string {
  const name = `${student.firstName || ''} ${student.lastName || ''}`.trim();
  const classGrade = student.classGrade || '';
  const section = student.section || '';
  const docType = document.title || document.category || 'Document';
  
  const classStr = classGrade ? (section ? `${classGrade}${section}` : classGrade) : '';
  
  // Format: [Student Name] [Class] [Document Type]
  let filename = `${name} ${classStr} ${docType}`.trim();
  
  // Replace characters that might be problematic in filenames
  filename = filename.replace(/[<>:"/\\|?*]/g, '_');
  
  // Append original extension if available
  const originalUrl = document.url || '';
  const extensionMatch = originalUrl.match(/\.([a-zA-Z0-9]+)(\?|$)/);
  const extension = extensionMatch ? extensionMatch[0] : '.pdf';
  
  if (!filename.toLowerCase().endsWith(extension.toLowerCase())) {
    filename += extension;
  }
  
  return filename;
}

export function downloadFile(url: string, filename: string) {
  fetch(url)
    .then(response => response.blob())
    .then(blob => {
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      if (link.parentNode) {
        link.parentNode.removeChild(link);
      }
      window.URL.revokeObjectURL(blobUrl);
    })
    .catch(error => console.error('Download failed:', error));
}
