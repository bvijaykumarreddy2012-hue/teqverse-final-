import React from 'react';
import { SchoolProfile, Student } from '../../types';

interface PrintableStudentDemographicsReportProps {
  schoolProfile?: SchoolProfile;
  students: Student[];
  totalSchoolStudentsCount: number;
  filters: {
    classFilter: string;
    sectionFilter: string;
    residencyFilter: string;
    statusFilter: string;
    searchTerm?: string;
  };
}

export const PrintableStudentDemographicsReport: React.FC<PrintableStudentDemographicsReportProps> = ({
  schoolProfile,
  students,
  totalSchoolStudentsCount,
  filters
}) => {
  const schoolName = schoolProfile?.name || 'TEQVERSE INTERNATIONAL ACADEMY';
  const schoolAffiliation = schoolProfile?.affiliationNo || 'CBSE/AFF/1130492';
  const schoolBoard = schoolProfile?.board || 'CBSE';
  const schoolYear = schoolProfile?.academicYear || '2025-2026';
  const schoolAddress = `${schoolProfile?.address || '100 Innovation Campus, Tech Boulevard'}, ${schoolProfile?.city || 'Hyderabad'}, ${schoolProfile?.state || 'Telangana'} - ${schoolProfile?.pincode || '500081'}`;
  const schoolContact = `Phone: ${schoolProfile?.phone || '+91 98765 43210'} | Email: ${schoolProfile?.email || 'admin@teqverse.in'}`;

  const printTimestamp = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  // Calculate Demographics Metrics
  const totalCount = students.length;
  const boysCount = students.filter(s => s.gender?.toLowerCase() === 'male' || s.gender?.toLowerCase() === 'boy').length;
  const girlsCount = students.filter(s => s.gender?.toLowerCase() === 'female' || s.gender?.toLowerCase() === 'girl').length;
  const otherGenderCount = totalCount - boysCount - girlsCount;

  const boysPct = totalCount > 0 ? Math.round((boysCount / totalCount) * 100) : 0;
  const girlsPct = totalCount > 0 ? Math.round((girlsCount / totalCount) * 100) : 0;

  const dayScholarsCount = students.filter(s => s.commuteType !== 'Hosteler').length;
  const hostelersCount = students.filter(s => s.commuteType === 'Hosteler').length;

  const dayScholarsPct = totalCount > 0 ? Math.round((dayScholarsCount / totalCount) * 100) : 0;
  const hostelersPct = totalCount > 0 ? Math.round((hostelersCount / totalCount) * 100) : 0;

  const medicalAlertsCount = students.filter(s => s.hasMedicalAlert || (s.allergies && s.allergies.length > 0)).length;

  // Active status count
  const activeCount = students.filter(s => s.status === 'Active' || !s.status).length;

  return (
    <div
      id="printable-student-demographics-report"
      className="hidden print:block w-full bg-white text-black p-6 font-sans text-xs leading-normal"
    >
      {/* 1. OFFICIAL INSTITUTIONAL LETTERHEAD */}
      <div
        className="print-header-container print-header border-b-2 border-slate-900 pb-4 mb-4 relative"
        data-generated-on={printTimestamp}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {schoolProfile?.logoUrl ? (
              <img
                src={schoolProfile.logoUrl}
                alt="School Logo"
                className="w-14 h-14 object-contain rounded border border-slate-300"
              />
            ) : (
              <div className="w-14 h-14 rounded bg-slate-900 text-white font-serif font-black text-2xl flex items-center justify-center">
                {schoolName[0] || 'T'}
              </div>
            )}
            <div>
              <h1 className="text-xl font-black uppercase tracking-tight text-slate-950 font-serif">
                {schoolName}
              </h1>
              <div className="text-[11px] font-semibold text-slate-700">
                Affiliation No: <span className="font-mono font-bold">{schoolAffiliation}</span> • Board: <span className="font-bold">{schoolBoard}</span> • Session: <span className="font-mono font-bold">{schoolYear}</span>
              </div>
              <div className="text-[10px] text-slate-600 mt-0.5">
                {schoolAddress}
              </div>
              <div className="text-[10px] text-slate-500">
                {schoolContact}
              </div>
            </div>
          </div>

          <div className="text-right">
            <span className="inline-block px-3 py-1 bg-slate-900 text-white text-[10px] font-bold uppercase tracking-wider rounded">
              Official Demographics Roster
            </span>
            <div className="text-[10px] text-slate-600 mt-1.5 font-mono">
              Printed: {printTimestamp}
            </div>
            <div className="text-[10px] text-slate-500 font-mono">
              Report Ref: DEMO-{new Date().getFullYear()}-{totalCount}
            </div>
          </div>
        </div>

        {/* Report Scope Details */}
        <div className="mt-3 pt-2.5 border-t border-slate-200 flex items-center justify-between text-[11px] bg-slate-50 p-2 rounded">
          <div className="flex items-center gap-3">
            <span><strong>Target Class:</strong> {filters.classFilter}</span>
            <span>•</span>
            <span><strong>Section:</strong> {filters.sectionFilter}</span>
            <span>•</span>
            <span><strong>Residency:</strong> {filters.residencyFilter}</span>
            <span>•</span>
            <span><strong>Status Filter:</strong> {filters.statusFilter}</span>
          </div>
          <div>
            <span className="font-bold">Records in Scope:</span> {totalCount} of {totalSchoolStudentsCount} Scholars
          </div>
        </div>
      </div>

      {/* 2. DEMOGRAPHIC KPI STATS GRID */}
      <div className="grid grid-cols-4 gap-3 mb-5">
        <div className="border border-slate-300 rounded p-2.5 bg-slate-50">
          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
            Total Enrolled Scholars
          </div>
          <div className="text-lg font-black text-slate-900 mt-0.5 font-mono">
            {totalCount}
          </div>
          <div className="text-[10px] text-slate-600 mt-0.5">
            Active: {activeCount} ({totalCount > 0 ? Math.round((activeCount / totalCount) * 100) : 0}%)
          </div>
        </div>

        <div className="border border-slate-300 rounded p-2.5 bg-slate-50">
          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
            Gender Demographics
          </div>
          <div className="text-lg font-black text-slate-900 mt-0.5 font-mono">
            {boysCount}B / {girlsCount}G
          </div>
          <div className="text-[10px] text-slate-600 mt-0.5">
            Boys: {boysPct}% • Girls: {girlsPct}% {otherGenderCount > 0 ? `• Other: ${otherGenderCount}` : ''}
          </div>
        </div>

        <div className="border border-slate-300 rounded p-2.5 bg-slate-50">
          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
            Residency Breakdown
          </div>
          <div className="text-lg font-black text-slate-900 mt-0.5 font-mono">
            {dayScholarsCount} Day / {hostelersCount} Hostel
          </div>
          <div className="text-[10px] text-slate-600 mt-0.5">
            Day: {dayScholarsPct}% • Hostel: {hostelersPct}%
          </div>
        </div>

        <div className="border border-slate-300 rounded p-2.5 bg-slate-50">
          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
            Special & Medical Alerts
          </div>
          <div className="text-lg font-black text-slate-900 mt-0.5 font-mono">
            {medicalAlertsCount} Alerts
          </div>
          <div className="text-[10px] text-slate-600 mt-0.5">
            Requires campus medical attention
          </div>
        </div>
      </div>

      {/* 3. STUDENT DEMOGRAPHICS ROSTER TABLE */}
      <div className="border border-slate-300 rounded overflow-hidden mb-6">
        <table className="w-full text-[10px] text-left border-collapse">
          <thead>
            <tr className="bg-slate-900 text-white font-bold uppercase tracking-wider">
              <th className="py-2 px-2 text-center border-r border-slate-700 w-8">#</th>
              <th className="py-2 px-2.5 border-r border-slate-700 w-24">Adm No</th>
              <th className="py-2 px-2 border-r border-slate-700 w-12 text-center">Roll</th>
              <th className="py-2 px-3 border-r border-slate-700">Scholar Full Name</th>
              <th className="py-2 px-2.5 border-r border-slate-700 w-20">Class & Sec</th>
              <th className="py-2 px-2 border-r border-slate-700 w-14 text-center">Gender</th>
              <th className="py-2 px-2.5 border-r border-slate-700 w-18">DOB</th>
              <th className="py-2 px-2 border-r border-slate-700 w-14 text-center">Blood</th>
              <th className="py-2 px-3 border-r border-slate-700">Parent / Guardian</th>
              <th className="py-2 px-2.5 border-r border-slate-700 w-24 font-mono">Phone</th>
              <th className="py-2 px-2.5 border-r border-slate-700 w-20">Residency</th>
              <th className="py-2 px-2 text-center w-16">Status</th>
            </tr>
          </thead>
          <tbody>
            {students.map((student, idx) => {
              const isEven = idx % 2 === 0;
              return (
                <tr
                  key={student.id}
                  className={`border-b border-slate-200 ${isEven ? 'bg-white' : 'bg-slate-50'}`}
                >
                  <td className="py-1.5 px-2 text-center font-mono text-slate-500 border-r border-slate-200">
                    {idx + 1}
                  </td>
                  <td className="py-1.5 px-2.5 font-mono font-bold text-slate-900 border-r border-slate-200">
                    {student.admissionNo || student.studentId || '-'}
                  </td>
                  <td className="py-1.5 px-2 text-center font-mono text-slate-700 border-r border-slate-200">
                    {student.rollNo || '-'}
                  </td>
                  <td className="py-1.5 px-3 font-semibold text-slate-900 border-r border-slate-200">
                    {student.firstName} {student.lastName}
                    {student.hasMedicalAlert && (
                      <span className="ml-1 text-[8px] font-bold text-rose-700 uppercase">
                        [Alert]
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 px-2.5 font-medium text-slate-800 border-r border-slate-200">
                    {student.classGrade} - {student.section}
                  </td>
                  <td className="py-1.5 px-2 text-center font-medium text-slate-700 border-r border-slate-200">
                    {student.gender || '-'}
                  </td>
                  <td className="py-1.5 px-2.5 text-slate-700 border-r border-slate-200 font-mono">
                    {student.dob || '-'}
                  </td>
                  <td className="py-1.5 px-2 text-center font-bold text-slate-800 border-r border-slate-200">
                    {student.bloodGroup || '-'}
                  </td>
                  <td className="py-1.5 px-3 text-slate-700 border-r border-slate-200">
                    {student.fatherName || student.motherName || 'Parent / Guardian'}
                  </td>
                  <td className="py-1.5 px-2.5 font-mono text-slate-700 border-r border-slate-200">
                    {student.parentPhone || student.emergencyContact || '-'}
                  </td>
                  <td className="py-1.5 px-2.5 text-slate-800 border-r border-slate-200 font-medium">
                    {student.commuteType === 'Hosteler' ? 'Hostel' : 'Day Scholar'}
                  </td>
                  <td className="py-1.5 px-2 text-center font-bold">
                    <span
                      className={`inline-block px-1.5 py-0.5 rounded text-[9px] ${
                        student.status === 'Active' || !student.status
                          ? 'text-emerald-800 bg-emerald-50'
                          : student.status === 'Transferred'
                          ? 'text-amber-800 bg-amber-50'
                          : 'text-slate-700 bg-slate-100'
                      }`}
                    >
                      {student.status || 'Active'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* 4. OFFICIAL SIGNATURE & AUTHORIZATION BLOCK */}
      <div className="pt-6 border-t-2 border-slate-300 mt-6 grid grid-cols-3 gap-6 text-center text-[10px]">
        <div>
          <div className="h-10 border-b border-dashed border-slate-400 mb-1.5" />
          <div className="font-bold uppercase text-slate-900">Prepared By</div>
          <div className="text-slate-500">Admissions Desk & Records Officer</div>
        </div>

        <div>
          <div className="h-10 border-b border-dashed border-slate-400 mb-1.5" />
          <div className="font-bold uppercase text-slate-900">Verified By</div>
          <div className="text-slate-500">Academic Dean / Class Coordinator</div>
        </div>

        <div>
          <div className="h-10 border-b border-dashed border-slate-400 mb-1.5" />
          <div className="font-bold uppercase text-slate-900">Approved By</div>
          <div className="text-slate-500">Principal / Head of Institution</div>
        </div>
      </div>

      {/* Confidentiality Footer */}
      <div className="mt-4 pt-2 border-t border-slate-200 text-center text-[9px] text-slate-400 font-mono">
        Official Student Demographics & Census Register — Generated by TEQVERSE School Management ERP • Confidential Institutional Document
      </div>
    </div>
  );
};
