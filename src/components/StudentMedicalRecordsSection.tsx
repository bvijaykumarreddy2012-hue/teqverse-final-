import React, { useState, useMemo } from 'react';
import {
  HeartPulse,
  Droplet,
  AlertTriangle,
  Search,
  Filter,
  Download,
  Plus,
  Edit3,
  Phone,
  ShieldCheck,
  CheckCircle2,
  FileText,
  UserCheck,
  Sparkles,
  Calendar,
  X,
  Stethoscope,
  Info,
  Clock,
  ShieldAlert,
  ChevronRight
} from 'lucide-react';
import { SchoolProfile, SchoolStoreData, Student } from '../types';
import { generateStudentMedicalDirectoryPdf } from '../utils/studentMedicalExportPdf';
import { apiClient } from '../services/apiClient';

interface StudentMedicalRecordsSectionProps {
  store: SchoolStoreData;
  onSelectStudent?: (student: Student) => void;
}

export const StudentMedicalRecordsSection: React.FC<StudentMedicalRecordsSectionProps> = ({
  store,
  onSelectStudent
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [bloodGroupFilter, setBloodGroupFilter] = useState('All');
  const [alertFilter, setAlertFilter] = useState<'All' | 'Critical' | 'Allergies' | 'Conditions'>('All');
  const [classFilter, setClassFilter] = useState('All');
  
  // Modal for editing medical information
  const [editingMedicalStudent, setEditingMedicalStudent] = useState<Student | null>(null);
  const [exportBanner, setExportBanner] = useState<string | null>(null);

  // Form state for medical editor
  const [allergiesInput, setAllergiesInput] = useState('');
  const [conditionsInput, setConditionsInput] = useState('');
  const [regularMeds, setRegularMeds] = useState('');
  const [dietary, setDietary] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [doctorPhone, setDoctorPhone] = useState('');
  const [bloodGroupVal, setBloodGroupVal] = useState('O+');
  const [hasCriticalAlert, setHasCriticalAlert] = useState(false);
  const [vaccineStatus, setVaccineStatus] = useState<'Up to Date' | 'Partially Vaccinated' | 'Pending Booster' | 'Exempt'>('Up to Date');
  const [lastCheckup, setLastCheckup] = useState('');
  const [medNotes, setMedNotes] = useState('');
  const [medicalRecords, setMedicalRecords] = useState<Record<string, any>>({});
  const [medicalLoadError, setMedicalLoadError] = useState<string | null>(null);
  const [medicalLoading, setMedicalLoading] = useState(true);
  const [savingMedicalRecord, setSavingMedicalRecord] = useState(false);

  const refreshMedicalRecords = React.useCallback(async () => {
    try {
      const response = await apiClient.get('/api/v1/students/medical-records');
      if (response.status !== 200 || !Array.isArray(response.data?.records)) {
        setMedicalRecords({});
        setMedicalLoadError(response.error || 'Unable to load medical records from the school server.');
        return false;
      }
      const next: Record<string, any> = {};
      response.data.records.forEach((item: any) => {
        if (item?.studentId) {
          next[String(item.studentId)] = {
            ...(item.record && typeof item.record === 'object' ? item.record : {}),
            bloodGroup: item.record?.bloodGroup || item.bloodGroup || ''
          };
        }
      });
      setMedicalRecords(next);
      setMedicalLoadError(null);
      return true;
    } catch (error) {
      setMedicalRecords({});
      setMedicalLoadError(error instanceof Error ? error.message : 'Unable to load medical records from the school server.');
      return false;
    } finally {
      setMedicalLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void refreshMedicalRecords();
  }, [refreshMedicalRecords, store.students]);

  const medicalStudents = useMemo(() => store.students.map(student => {
    const record = medicalRecords[student.id] || {};
    return {
      ...student,
      bloodGroup: record.bloodGroup || student.bloodGroup || '',
      allergies: Array.isArray(record.allergies) ? record.allergies : [],
      medicalConditions: Array.isArray(record.medicalConditions) ? record.medicalConditions : [],
      regularMedications: record.regularMedications || '',
      dietaryRestrictions: record.dietaryRestrictions || '',
      emergencyDoctorName: record.emergencyDoctorName || '',
      emergencyDoctorPhone: record.emergencyDoctorPhone || '',
      hasMedicalAlert: Boolean(record.hasMedicalAlert),
      vaccinationStatus: record.vaccinationStatus || '',
      lastHealthCheckupDate: record.lastHealthCheckupDate || '',
      medicalNotes: record.medicalNotes || ''
    } as Student;
  }), [store.students, medicalRecords]);

  const openMedicalEditor = (student: Student) => {
    setEditingMedicalStudent(student);
    setAllergiesInput((student.allergies || []).join(', '));
    setConditionsInput((student.medicalConditions || []).join(', '));
    setRegularMeds(student.regularMedications || '');
    setDietary(student.dietaryRestrictions || '');
    setDoctorName(student.emergencyDoctorName || '');
    setDoctorPhone(student.emergencyDoctorPhone || '');
    setBloodGroupVal(student.bloodGroup || 'O+');
    setHasCriticalAlert(Boolean(student.hasMedicalAlert));
    setVaccineStatus(student.vaccinationStatus || 'Up to Date');
    setLastCheckup(student.lastHealthCheckupDate || '');
    setMedNotes(student.medicalNotes || '');
  };

  const handleSaveMedicalRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMedicalStudent || savingMedicalRecord) return;

    const parsedAllergies = allergiesInput.split(',').map(s => s.trim()).filter(Boolean);
    const parsedConditions = conditionsInput.split(',').map(s => s.trim()).filter(Boolean);
    const record = {
      bloodGroup: bloodGroupVal,
      allergies: parsedAllergies,
      medicalConditions: parsedConditions,
      regularMedications: regularMeds,
      dietaryRestrictions: dietary,
      emergencyDoctorName: doctorName,
      emergencyDoctorPhone: doctorPhone,
      hasMedicalAlert: hasCriticalAlert || parsedAllergies.length > 0,
      vaccinationStatus: vaccineStatus,
      lastHealthCheckupDate: lastCheckup,
      medicalNotes: medNotes
    };

    setSavingMedicalRecord(true);
    try {
      const response = await apiClient.put(
        `/api/v1/students/${encodeURIComponent(editingMedicalStudent.id)}/medical-record`,
        { record }
      );
      if (response.status !== 200 || !response.data?.success || !response.data?.record) {
        throw new Error(response.error || 'Medical record was not saved to the school server.');
      }
      const studentName = editingMedicalStudent.firstName;
      const refreshed = await refreshMedicalRecords();
      if (!refreshed) {
        throw new Error('The record was saved, but the refreshed medical directory could not be loaded. Please refresh the page.');
      }
      setEditingMedicalStudent(null);
      setExportBanner(`Medical records for ${studentName} updated on the school server.`);
      setTimeout(() => setExportBanner(null), 4000);
    } catch (error) {
      setExportBanner(error instanceof Error ? error.message : 'Medical record save failed. No local changes were applied.');
    } finally {
      setSavingMedicalRecord(false);
    }
  };

  // Derived filtered students
  const filteredStudents = useMemo(() => {
    return medicalStudents.filter(s => {
      const matchesSearch =
        s.firstName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        s.lastName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        s.admissionNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (s.allergies && s.allergies.some(a => a.toLowerCase().includes(searchTerm.toLowerCase()))) ||
        (s.medicalConditions && s.medicalConditions.some(c => c.toLowerCase().includes(searchTerm.toLowerCase())));

      const matchesBlood = bloodGroupFilter === 'All' || s.bloodGroup === bloodGroupFilter;
      const matchesClass = classFilter === 'All' || s.classGrade === classFilter;

      let matchesAlert = true;
      if (alertFilter === 'Critical') {
        matchesAlert = Boolean(s.hasMedicalAlert);
      } else if (alertFilter === 'Allergies') {
        matchesAlert = Boolean(s.allergies && s.allergies.length > 0);
      } else if (alertFilter === 'Conditions') {
        matchesAlert = Boolean(s.medicalConditions && s.medicalConditions.length > 0);
      }

      return matchesSearch && matchesBlood && matchesClass && matchesAlert;
    });
  }, [medicalStudents, searchTerm, bloodGroupFilter, classFilter, alertFilter]);

  // Statistics
  const stats = useMemo(() => {
    const total = medicalStudents.length;
    const criticalAlerts = medicalStudents.filter(s => s.hasMedicalAlert).length;
    const withAllergies = medicalStudents.filter(s => s.allergies && s.allergies.length > 0).length;
    const withConditions = medicalStudents.filter(s => s.medicalConditions && s.medicalConditions.length > 0).length;
    const upToDateVaccines = medicalStudents.filter(s => s.vaccinationStatus === 'Up to Date' || !s.vaccinationStatus).length;
    return {
      total,
      criticalAlerts,
      withAllergies,
      withConditions,
      upToDateVaccines
    };
  }, [medicalStudents]);

  const handleExportPdf = (useFiltered: boolean) => {
    const targetStudents = useFiltered ? filteredStudents : medicalStudents;
    if (targetStudents.length === 0) {
      setExportBanner('No student medical records available to export.');
      setTimeout(() => setExportBanner(null), 4000);
      return;
    }

    const doc = generateStudentMedicalDirectoryPdf({
      title: 'STUDENT MEDICAL & ALLERGY RESPONSE ROSTER',
      subtitle: `Official Infirmary Health Records | ${store.profile.name}`,
      filterSummary: useFiltered
        ? `Filtered (${targetStudents.length} of ${medicalStudents.length} Scholars) | Class: ${classFilter} | Blood Group: ${bloodGroupFilter} | Alert Filter: ${alertFilter}`
        : `Complete School Directory (${medicalStudents.length} Scholars)`,
      schoolProfile: store.profile,
      students: targetStudents
    });

    const safeFilename = `${store.profile.name.replace(/[^a-zA-Z0-9]/g, '_')}_Medical_Roster_${
      useFiltered ? 'Filtered' : 'Full'
    }_${new Date().toISOString().split('T')[0]}.pdf`;

    doc.save(safeFilename);
    setExportBanner(`Exported ${targetStudents.length} medical records to official PDF.`);
    setTimeout(() => setExportBanner(null), 4500);
  };

  return (
    <div className="space-y-5">
      {/* KPI Cards Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#031124] border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Tracked Scholars
            </div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
              {stats.total}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-500">
            <HeartPulse className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 shadow-xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
              Critical Alerts
            </div>
            <div className="text-xl font-extrabold text-rose-600 dark:text-rose-400 mt-0.5 flex items-center gap-1.5">
              <span>{stats.criticalAlerts}</span>
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-600 dark:text-rose-400">
            <ShieldAlert className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 shadow-xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
              Known Allergies
            </div>
            <div className="text-xl font-extrabold text-amber-600 dark:text-amber-400 mt-0.5">
              {stats.withAllergies}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 shadow-xs flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
              Vaccines Up-to-Date
            </div>
            <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
              {stats.upToDateVaccines} / {stats.total}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>
      </div>

      {medicalLoadError && (
        <div role="alert" className="p-3 rounded-xl border border-rose-300 bg-rose-50 text-rose-700 text-xs font-semibold">
          Medical records unavailable: {medicalLoadError}. Cached medical details are not displayed.
        </div>
      )}
      {medicalLoading && !medicalLoadError && (
        <div role="status" className="p-3 rounded-xl border border-sky-200 bg-sky-50 text-sky-700 text-xs font-semibold">
          Loading medical records from the school server…
        </div>
      )}

      {/* Notification Banner */}
      {exportBanner && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{exportBanner}</span>
          </div>
          <button onClick={() => setExportBanner(null)} className="p-1 hover:bg-emerald-100 rounded text-emerald-700">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Control Bar: Search, Filters & Export */}
      <div className="bg-white dark:bg-[#031124] border border-slate-200 dark:border-slate-800 p-4 rounded-2xl shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by student name, roll, allergy (e.g. Peanuts, Penicillin), or illness..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-hidden focus:ring-2 focus:ring-rose-500"
            />
          </div>

          {/* Filters & Export Buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Blood Group Filter */}
            <select
              value={bloodGroupFilter}
              onChange={e => setBloodGroupFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200 outline-hidden"
            >
              <option value="All">All Blood Groups</option>
              <option value="O+">O Positive (O+)</option>
              <option value="A+">A Positive (A+)</option>
              <option value="B+">B Positive (B+)</option>
              <option value="AB+">AB Positive (AB+)</option>
              <option value="O-">O Negative (O-)</option>
              <option value="A-">A Negative (A-)</option>
              <option value="B-">B Negative (B-)</option>
              <option value="AB-">AB Negative (AB-)</option>
            </select>

            {/* Alert Severity Filter */}
            <select
              value={alertFilter}
              onChange={e => setAlertFilter(e.target.value as any)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200 outline-hidden"
            >
              <option value="All">All Health Statuses</option>
              <option value="Critical">Critical Medical Alerts ({stats.criticalAlerts})</option>
              <option value="Allergies">With Allergies ({stats.withAllergies})</option>
              <option value="Conditions">With Medical Conditions ({stats.withConditions})</option>
            </select>

            {/* Export PDF Button */}
            <button
              onClick={() => handleExportPdf(filteredStudents.length !== medicalStudents.length)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-md shadow-rose-600/20 cursor-pointer transition-all"
              title="Download official Medical & Allergy records as PDF"
            >
              <Download className="w-4 h-4" />
              <span>Export Medical PDF ({filteredStudents.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Medical Records Table */}
      <div className="bg-white dark:bg-[#031124] border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/80 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 font-bold uppercase tracking-wider text-[10.5px]">
              <tr>
                <th className="p-4">Scholar Information</th>
                <th className="p-4">Blood Group</th>
                <th className="p-4">Allergies & Medical Alerts</th>
                <th className="p-4">Chronic History & Meds</th>
                <th className="p-4">Emergency Contact & Doctor</th>
                <th className="p-4">Vaccination Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredStudents.map(student => {
                const hasAllergies = student.allergies && student.allergies.length > 0;
                const hasConditions = student.medicalConditions && student.medicalConditions.length > 0;

                return (
                  <tr
                    key={student.id}
                    className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                      student.hasMedicalAlert ? 'bg-rose-50/30 dark:bg-rose-950/15' : ''
                    }`}
                  >
                    {/* Scholar info */}
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        {student.photoUrl ? (
                          <img
                            src={student.photoUrl}
                            alt=""
                            className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-bold text-slate-600 dark:text-slate-300">
                            {student?.firstName?.[0] || 'S'}
                            {student?.lastName?.[0] || ''}
                          </div>
                        )}
                        <div>
                          <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span>
                              {student.firstName} {student.lastName}
                            </span>
                            {student.hasMedicalAlert && (
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-extrabold bg-rose-500 text-white animate-pulse">
                                ALERT
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {student.classGrade} - {student.section} | Adm: {student.admissionNo}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Blood Group */}
                    <td className="p-4">
                      {student.bloodGroup ? (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 font-extrabold text-xs">
                          <Droplet className="w-3.5 h-3.5 fill-rose-500/30" />
                          <span>{student.bloodGroup}</span>
                        </div>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500 text-[11px]">Not Set</span>
                      )}
                    </td>

                    {/* Allergies & Alerts */}
                    <td className="p-4 max-w-xs">
                      {hasAllergies ? (
                        <div className="flex flex-wrap gap-1">
                          {student.allergies?.map((allergy, i) => (
                            <span
                              key={i}
                              className="px-2 py-0.5 rounded-lg text-[10.5px] font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800"
                            >
                              ⚠️ {allergy}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500 text-[11px] italic">
                          No Known Allergies
                        </span>
                      )}
                    </td>

                    {/* Medical Conditions & Regular Meds */}
                    <td className="p-4 max-w-xs">
                      {hasConditions ? (
                        <div className="space-y-1">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {student.medicalConditions?.join(', ')}
                          </div>
                          {student.regularMedications && (
                            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                              Meds: <span className="font-medium text-slate-700 dark:text-slate-300">{student.regularMedications}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500 text-[11px]">
                          None reported
                        </span>
                      )}
                    </td>

                    {/* Emergency Contact & Doctor */}
                    <td className="p-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1 text-slate-800 dark:text-slate-200 font-semibold">
                          <Phone className="w-3 h-3 text-sky-500" />
                          <span>{student.emergencyContact || student.parentPhone || 'N/A'}</span>
                        </div>
                        {student.emergencyDoctorName && (
                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                            <Stethoscope className="w-3 h-3 text-emerald-500" />
                            <span>Dr: {student.emergencyDoctorName}</span>
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Vaccination Status */}
                    <td className="p-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                          student.vaccinationStatus === 'Up to Date' || !student.vaccinationStatus
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                            : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                        }`}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        {student.vaccinationStatus || 'Up to Date'}
                      </span>
                    </td>

                    {/* Action */}
                    <td className="p-4 text-right">
                      <button
                        onClick={() => openMedicalEditor(student)}
                        className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                        title="Update medical record & allergies"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredStudents.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-12 text-center text-slate-400 dark:text-slate-500 text-xs">
                    No student medical records match the active filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Medical Record Modal */}
      {editingMedicalStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-600 dark:text-rose-400">
                  <HeartPulse className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Edit Student Health & Medical Record
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {editingMedicalStudent.firstName} {editingMedicalStudent.lastName} (Adm: {editingMedicalStudent.admissionNo})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setEditingMedicalStudent(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMedicalRecord} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Blood Group
                  </label>
                  <select
                    value={bloodGroupVal}
                    onChange={e => setBloodGroupVal(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden focus:ring-2 focus:ring-rose-500"
                  >
                    <option value="O+">O Positive (O+)</option>
                    <option value="A+">A Positive (A+)</option>
                    <option value="B+">B Positive (B+)</option>
                    <option value="AB+">AB Positive (AB+)</option>
                    <option value="O-">O Negative (O-)</option>
                    <option value="A-">A Negative (A-)</option>
                    <option value="B-">B Negative (B-)</option>
                    <option value="AB-">AB Negative (AB-)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Vaccination Status
                  </label>
                  <select
                    value={vaccineStatus}
                    onChange={e => setVaccineStatus(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden focus:ring-2 focus:ring-rose-500"
                  >
                    <option value="Up to Date">Up to Date</option>
                    <option value="Partially Vaccinated">Partially Vaccinated</option>
                    <option value="Pending Booster">Pending Booster</option>
                    <option value="Exempt">Medical Exemption</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Known Allergies (Comma separated)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Peanuts (Severe), Penicillin, Dust Mites, Shellfish"
                  value={allergiesInput}
                  onChange={e => setAllergiesInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden focus:ring-2 focus:ring-rose-500"
                />
                <span className="text-[10.5px] text-slate-400 mt-1 block">
                  Add allergen name and severity in brackets if anaphylactic.
                </span>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Chronic Conditions & Medical History (Comma separated)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Asthma, Type-1 Diabetes, Epilepsy, Migraines"
                  value={conditionsInput}
                  onChange={e => setConditionsInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Regular Medications / Inhaler
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Salbutamol Inhaler PRN, Insulin pump"
                    value={regularMeds}
                    onChange={e => setRegularMeds(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Dietary Restrictions
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Nut-Free, Pure Vegetarian, Gluten-Free"
                    value={dietary}
                    onChange={e => setDietary(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Emergency Doctor / Pediatrician Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Dr. Sunita Rao (Apollo Hospital)"
                    value={doctorName}
                    onChange={e => setDoctorName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Emergency Doctor Phone
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. +91 98401 22334"
                    value={doctorPhone}
                    onChange={e => setDoctorPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 flex items-center justify-between">
                <div>
                  <div className="font-bold text-rose-900 dark:text-rose-200">
                    Flag as Critical Medical Alert
                  </div>
                  <div className="text-[10.5px] text-rose-700 dark:text-rose-300">
                    Displays urgent warning badge on roll call register & infirmary reports.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={hasCriticalAlert}
                  onChange={e => setHasCriticalAlert(e.target.checked)}
                  className="w-5 h-5 rounded text-rose-600 focus:ring-rose-500 border-slate-300"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingMedicalStudent(null)}
                  className="px-4 py-2 rounded-xl text-slate-500 hover:text-slate-700 dark:text-slate-400 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMedicalRecord || Boolean(medicalLoadError)}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 disabled:opacity-50 hover:bg-rose-500 text-white font-bold text-xs shadow-md shadow-rose-600/20 cursor-pointer"
                >
                  {savingMedicalRecord ? 'Saving…' : 'Save Medical Details'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
