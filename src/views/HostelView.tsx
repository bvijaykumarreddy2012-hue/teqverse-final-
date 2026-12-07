import React, { useState } from 'react';
import {
  Home,
  Building,
  Users,
  Bed,
  Plus,
  Search,
  Filter,
  Printer,
  Calendar,
  Phone,
  CheckCircle2,
  Clock,
  AlertTriangle,
  X,
  FileText,
  Utensils,
  ShieldAlert,
  ArrowRight,
  LogOut,
  Edit3,
  UserCheck
} from 'lucide-react';
import { HostelBlock, HostelLeave, HostelRoom, HostelStudent, SchoolStoreData, Student } from '../types';

interface HostelViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

export const HostelView: React.FC<HostelViewProps> = ({ store, onUpdateStore }) => {
  const [activeTab, setActiveTab] = useState<'allotments' | 'rooms' | 'leaves' | 'fees'>('allotments');
  const [searchTerm, setSearchTerm] = useState('');
  const [blockFilter, setBlockFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  // Modals
  const [isAllotModalOpen, setIsAllotModalOpen] = useState(false);
  const [isAddRoomModalOpen, setIsAddRoomModalOpen] = useState(false);
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [selectedStudentCard, setSelectedStudentCard] = useState<HostelStudent | null>(null);
  const [selectedGatePass, setSelectedGatePass] = useState<HostelLeave | null>(null);
  const [vacatingStudent, setVacatingStudent] = useState<HostelStudent | null>(null);
  const [vacateReason, setVacateReason] = useState('Shifted to Day Scholar');
  const [vacateDate, setVacateDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [vacateSuccessBanner, setVacateSuccessBanner] = useState<string | null>(null);

  const hostelStudents = store.hostelStudents || [];
  const hostelRooms = store.hostelRooms || [];
  const hostelBlocks = store.hostelBlocks || [];
  const hostelLeaves = store.hostelLeaves || [];

  // Metrics
  const totalHostelCapacity = hostelRooms.reduce((acc, r) => acc + r.capacity, 0);
  const totalOccupied = hostelStudents.filter(s => s.status === 'Allotted').length;
  const totalAvailableBeds = Math.max(0, totalHostelCapacity - totalOccupied);
  const activeLeavesCount = hostelLeaves.filter(l => l.status === 'Approved').length;

  // New Allotment Form State
  const [allotStudentId, setAllotStudentId] = useState(store.students[0]?.id || '');
  const [allotRoomId, setAllotRoomId] = useState(hostelRooms[0]?.id || '');
  const [bedNumber, setBedNumber] = useState('Bed 1');
  const [messPreference, setMessPreference] = useState<'Veg' | 'Non-Veg' | 'Special Diet'>('Veg');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [allotmentRemarks, setAllotmentRemarks] = useState('');

  // New Room Form State
  const [newBlockId, setNewBlockId] = useState(hostelBlocks[0]?.id || '');
  const [newRoomNo, setNewRoomNo] = useState('');
  const [newFloor, setNewFloor] = useState('1st Floor');
  const [newCapacity, setNewCapacity] = useState(3);
  const [newRoomType, setNewRoomType] = useState<'AC Deluxe' | 'Non-AC Standard' | 'Dormitory'>('AC Deluxe');
  const [newFee, setNewFee] = useState(45000);

  // New Leave Form State
  const [leaveStudentId, setLeaveStudentId] = useState(hostelStudents[0]?.id || '');
  const [leaveFrom, setLeaveFrom] = useState(new Date().toISOString().split('T')[0]);
  const [leaveTo, setLeaveTo] = useState(new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0]);
  const [leaveReason, setLeaveReason] = useState('');

  const filteredStudents = hostelStudents.filter(s => {
    const qLower = (searchTerm || '').toLowerCase();
    const matchesSearch =
      (s.studentName || '').toLowerCase().includes(qLower) ||
      (s.admissionNo || '').toLowerCase().includes(qLower) ||
      (s.roomNumber || '').toLowerCase().includes(qLower);
    const matchesBlock = blockFilter === 'All' || s.blockName === blockFilter;
    const matchesStatus = statusFilter === 'All' || s.status === statusFilter;
    return matchesSearch && matchesBlock && matchesStatus;
  });

  const handleCreateAllotment = (e: React.FormEvent) => {
    e.preventDefault();
    const student = store.students.find(s => s.id === allotStudentId);
    const room = hostelRooms.find(r => r.id === allotRoomId);
    if (!student || !room) {
      alert('Please select both a valid student and hostel room.');
      return;
    }

    const block = hostelBlocks.find(b => b.id === room.blockId);

    const newAllotment: HostelStudent = {
      id: `hs-${Date.now()}`,
      studentId: student.id,
      admissionNo: student.admissionNo,
      studentName: `${student.firstName} ${student.lastName}`,
      classGrade: student.classGrade,
      section: student.section,
      blockId: room.blockId,
      blockName: room.blockName,
      roomNumber: room.roomNumber,
      bedNumber: bedNumber || 'Bed A-1',
      messType: messPreference,
      allotmentDate: new Date().toISOString().split('T')[0],
      wardenName: block?.wardenName || 'Hostel In-Charge',
      guardianName: guardianName || student.fatherName || 'Parent / Guardian',
      guardianPhone: guardianPhone || student.parentPhone || '',
      emergencyPhone: emergencyPhone || student.emergencyContact || student.parentPhone || '',
      status: 'Allotted',
      feeStatus: 'Paid',
      remarks: allotmentRemarks
    };

    // Also update student's commuteType & hostel info in main students list
    onUpdateStore(prev => ({
      ...prev,
      hostelStudents: [newAllotment, ...(prev.hostelStudents || [])],
      students: prev.students.map(std =>
        std.id === student.id
          ? {
              ...std,
              commuteType: 'Hosteler',
              transportOpted: false,
              hostelBlock: room.blockName,
              hostelRoomNo: room.roomNumber,
              hostelBedNo: bedNumber
            }
          : std
      ),
      hostelRooms: (prev.hostelRooms || []).map(rm =>
        rm.id === room.id ? { ...rm, occupiedCount: rm.occupiedCount + 1 } : rm
      )
    }));

    setIsAllotModalOpen(false);
  };

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomNo.trim()) {
      alert('Please enter a room number.');
      return;
    }

    const block = hostelBlocks.find(b => b.id === newBlockId);

    const room: HostelRoom = {
      id: `hr-${Date.now()}`,
      blockId: newBlockId,
      blockName: block?.name || 'Hostel Block',
      roomNumber: newRoomNo.trim(),
      floor: newFloor,
      capacity: Number(newCapacity),
      occupiedCount: 0,
      roomType: newRoomType,
      feePerTerm: Number(newFee)
    };

    onUpdateStore(prev => ({
      ...prev,
      hostelRooms: [...(prev.hostelRooms || []), room]
    }));

    setIsAddRoomModalOpen(false);
    setNewRoomNo('');
  };

  const handleCreateLeave = (e: React.FormEvent) => {
    e.preventDefault();
    const hStudent = hostelStudents.find(s => s.id === leaveStudentId);
    if (!hStudent) return;

    const leave: HostelLeave = {
      id: `hl-${Date.now()}`,
      hostelStudentId: hStudent.id,
      studentName: hStudent.studentName,
      roomNumber: hStudent.roomNumber,
      blockName: hStudent.blockName,
      leaveFrom,
      leaveTo,
      reason: leaveReason || 'Weekend home visit with parent authorization',
      parentApproval: true,
      status: 'Approved',
      approvedBy: hStudent.wardenName
    };

    onUpdateStore(prev => ({
      ...prev,
      hostelLeaves: [leave, ...(prev.hostelLeaves || [])]
    }));

    setIsLeaveModalOpen(false);
    setSelectedGatePass(leave);
  };

  const handleOpenVacateModal = (student: HostelStudent) => {
    setVacatingStudent(student);
    setVacateReason('Shifted to Day Scholar');
    setVacateDate(new Date().toISOString().split('T')[0]);
  };

  const handleConfirmVacate = () => {
    if (!vacatingStudent) return;
    const targetId = vacatingStudent.id;
    const hStudent = hostelStudents.find(s => s.id === targetId) || vacatingStudent;

    onUpdateStore(prev => {
      // 1. Mark status as 'Vacated' in hostelStudents
      const updatedHostelStudents = (prev.hostelStudents || []).map(s =>
        s.id === targetId
          ? {
              ...s,
              status: 'Vacated' as const,
              remarks: vacateReason.trim()
                ? `${s.remarks ? s.remarks + ' | ' : ''}Vacated on ${vacateDate}: ${vacateReason.trim()}`
                : s.remarks
            }
          : s
      );

      // 2. Clear hostel room details in students table & set commute to Day Scholar
      const updatedStudents = prev.students.map(std =>
        std.id === hStudent.studentId || std.admissionNo === hStudent.admissionNo
          ? {
              ...std,
              commuteType: 'Day Scholar (Own Transport)' as const,
              transportOpted: false,
              hostelBlock: undefined,
              hostelRoomNo: undefined,
              hostelBedNo: undefined
            }
          : std
      );

      // 3. Update hostelRooms: decrement occupiedCount
      const updatedRooms = (prev.hostelRooms || []).map(rm => {
        const isMatch =
          rm.roomNumber === hStudent.roomNumber &&
          (rm.blockId === hStudent.blockId || rm.blockName === hStudent.blockName);
        if (isMatch) {
          return {
            ...rm,
            occupiedCount: Math.max(0, rm.occupiedCount - 1)
          };
        }
        return rm;
      });

      return {
        ...prev,
        hostelStudents: updatedHostelStudents,
        students: updatedStudents,
        hostelRooms: updatedRooms
      };
    });

    const scholarName = vacatingStudent.studentName;
    const roomInfo = `Room ${vacatingStudent.roomNumber} (${vacatingStudent.blockName})`;
    setVacatingStudent(null);
    if (selectedStudentCard?.id === targetId) {
      setSelectedStudentCard(null);
    }
    setVacateSuccessBanner(`Scholar ${scholarName} has been successfully vacated from ${roomInfo}. Bed has been released.`);
    setTimeout(() => {
      setVacateSuccessBanner(null);
    }, 6000);
  };

  return (
    <div className="tv-module-page tv-module-hostel space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <Home className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Hostel & Residential Boarding Management
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Hostel blocks, room allocations, mess preferences, warden supervision, and digital outpass gate passes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsAllotModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md shadow-indigo-600/20 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Allot Hostel Room
          </button>
          <button
            onClick={() => setIsAddRoomModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs border border-slate-200 dark:border-slate-700 cursor-pointer"
          >
            <Building className="w-4 h-4 text-slate-500" />
            Add Room
          </button>
          <button
            onClick={() => setIsLeaveModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-700 dark:text-amber-300 font-bold text-xs border border-amber-200 dark:border-amber-800/60 cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-amber-600" />
            Issue Outpass
          </button>
        </div>
      </div>

      {/* Success Notification Banner */}
      {vacateSuccessBanner && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-200 animate-in fade-in duration-200 shadow-xs">
          <div className="flex items-center gap-2.5 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{vacateSuccessBanner}</span>
          </div>
          <button
            onClick={() => setVacateSuccessBanner(null)}
            className="p-1 rounded-md text-emerald-600 hover:text-emerald-800 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1.5">
            <Building className="w-3.5 h-3.5 text-indigo-500" />
            Total Capacity
          </span>
          <div className="text-2xl font-black text-slate-900 dark:text-white font-['Outfit'] mt-1">
            {totalHostelCapacity} Beds
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Across {hostelBlocks.length} hostel blocks</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-emerald-500" />
            Occupied Beds
          </span>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-['Outfit'] mt-1">
            {totalOccupied} Scholars
          </div>
          <div className="text-xs text-emerald-600 dark:text-emerald-400 mt-0.5 font-medium">Currently in residence</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1.5">
            <Bed className="w-3.5 h-3.5 text-sky-500" />
            Available Vacancy
          </span>
          <div className="text-2xl font-black text-sky-600 dark:text-sky-400 font-['Outfit'] mt-1">
            {totalAvailableBeds} Beds
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Ready for new allotment</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1.5">
            <LogOut className="w-3.5 h-3.5 text-amber-500" />
            Active Outpasses
          </span>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 font-['Outfit'] mt-1">
            {activeLeavesCount} Leaves
          </div>
          <div className="text-xs text-amber-600 dark:text-amber-400 mt-0.5 font-medium">Authorized weekend exits</div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 gap-6">
        {[
          { key: 'allotments', label: `Hostel Scholars (${hostelStudents.length})` },
          { key: 'rooms', label: `Hostel Rooms & Inventory (${hostelRooms.length})` },
          { key: 'leaves', label: `Outpass & Leave Registry (${hostelLeaves.length})` }
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as any)}
            className={`pb-3 text-xs font-bold transition-colors cursor-pointer border-b-2 -mb-[2px] ${
              activeTab === tab.key
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Allotments */}
      {activeTab === 'allotments' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3.5 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search hostel scholars by student name, admission no, room number..."
                className="w-full pl-9 pr-3.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <select
                value={blockFilter}
                onChange={e => setBlockFilter(e.target.value)}
                className="text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 outline-none font-medium"
              >
                <option value="All">All Blocks</option>
                {hostelBlocks.map(b => (
                  <option key={b.id} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 outline-none font-medium"
              >
                <option value="All">All Statuses</option>
                <option value="Allotted">Allotted</option>
                <option value="Vacated">Vacated</option>
                <option value="On Leave">On Leave</option>
              </select>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Scholar Name & Adm No</th>
                    <th className="px-4 py-3">Class & Sec</th>
                    <th className="px-4 py-3">Block & Room</th>
                    <th className="px-4 py-3">Bed No</th>
                    <th className="px-4 py-3">Mess Diet</th>
                    <th className="px-4 py-3">Warden & Contact</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-10 text-slate-400 text-xs">
                        No hostel scholars found matching your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredStudents.map(student => (
                      <tr key={student.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                          <div>{student.studentName}</div>
                          <div className="text-[10.5px] text-slate-400 font-mono font-normal">
                            {student.admissionNo}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium">
                          {student.classGrade} - {student.section}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-indigo-600 dark:text-indigo-400">
                            Room {student.roomNumber}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate max-w-[140px]">{student.blockName}</div>
                        </td>
                        <td className="px-4 py-3 font-mono font-semibold text-slate-700 dark:text-slate-300">
                          {student.bedNumber}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                            student.messType === 'Veg'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                          }`}>
                            <Utensils className="w-3 h-3" />
                            {student.messType}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[11px]">
                          <div>{student.wardenName}</div>
                          <div className="text-slate-400 font-mono text-[10px]">{student.emergencyPhone}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              student.status === 'Allotted'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {student.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => setSelectedStudentCard(student)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                              title="Print Hostel Pass"
                            >
                              <Printer className="w-3.5 h-3.5 text-indigo-600" />
                            </button>
                            {student.status === 'Allotted' ? (
                              <button
                                onClick={() => handleOpenVacateModal(student)}
                                className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/80 text-[10.5px] font-bold cursor-pointer hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors flex items-center gap-1 shadow-2xs"
                                title={`Vacate ${student.studentName} from Room ${student.roomNumber}`}
                              >
                                <LogOut className="w-3 h-3 text-rose-500" />
                                Vacate
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-400 font-mono italic">
                                Vacated
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Rooms & Inventory */}
      {activeTab === 'rooms' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {hostelRooms.map(room => {
            const isFull = room.occupiedCount >= room.capacity;
            return (
              <div
                key={room.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 font-bold text-sm">
                      {room.roomNumber}
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                        Room {room.roomNumber} ({room.floor})
                      </h3>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">{room.blockName}</p>
                    </div>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      isFull
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                    }`}
                  >
                    {isFull ? 'Full' : `${room.capacity - room.occupiedCount} Vacant`}
                  </span>
                </div>

                <div className="p-3 bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 rounded-xl space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Room Type:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{room.roomType}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Total Capacity:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{room.capacity} Beds</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Fee per Term:</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">₹{room.feePerTerm.toLocaleString()}</span>
                  </div>
                </div>

                {/* Occupancy bar */}
                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-500">Occupancy</span>
                    <span className="font-bold text-slate-700 dark:text-slate-300">
                      {room.occupiedCount} / {room.capacity}
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        isFull ? 'bg-rose-500' : 'bg-indigo-600'
                      }`}
                      style={{ width: `${(room.occupiedCount / room.capacity) * 100}%` }}
                    />
                  </div>
                </div>

                {/* Occupants List & Quick Vacate */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Assigned Occupants:
                  </span>
                  {(() => {
                    const occupants = hostelStudents.filter(
                      s =>
                        s.status === 'Allotted' &&
                        s.roomNumber === room.roomNumber &&
                        (s.blockId === room.blockId || s.blockName === room.blockName)
                    );
                    if (occupants.length === 0) {
                      return (
                        <p className="text-[10.5px] text-slate-400 italic">
                          No scholars currently allotted
                        </p>
                      );
                    }
                    return (
                      <div className="space-y-1">
                        {occupants.map(occ => (
                          <div
                            key={occ.id}
                            className="flex items-center justify-between p-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 text-xs border border-slate-100 dark:border-slate-800"
                          >
                            <div className="truncate pr-2">
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                {occ.studentName}
                              </span>
                              <span className="text-[10px] text-slate-400 ml-1.5 font-mono">
                                ({occ.bedNumber})
                              </span>
                            </div>
                            <button
                              onClick={() => handleOpenVacateModal(occ)}
                              className="px-2 py-0.5 rounded text-[10px] font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-rose-200 dark:border-rose-900/40 cursor-pointer shrink-0"
                              title={`Vacate ${occ.studentName}`}
                            >
                              Vacate
                            </button>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 3: Outpasses & Leaves */}
      {activeTab === 'leaves' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="px-4 py-3">Scholar Name</th>
                  <th className="px-4 py-3">Room & Block</th>
                  <th className="px-4 py-3">Leave From</th>
                  <th className="px-4 py-3">Return Due</th>
                  <th className="px-4 py-3">Reason / Purpose</th>
                  <th className="px-4 py-3">Parent Approval</th>
                  <th className="px-4 py-3">Authorized By</th>
                  <th className="px-4 py-3 text-right">Print Outpass</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {hostelLeaves.map(leave => (
                  <tr key={leave.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                      {leave.studentName}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-600 dark:text-slate-300">
                      Room {leave.roomNumber} • {leave.blockName}
                    </td>
                    <td className="px-4 py-3 font-mono">{leave.leaveFrom}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-amber-600">{leave.leaveTo}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{leave.reason}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 text-[10.5px] text-emerald-600 font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-500">{leave.approvedBy}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setSelectedGatePass(leave)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                        title="Print Outpass Gate Pass"
                      >
                        <Printer className="w-3.5 h-3.5 text-indigo-600" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Allot Room */}
      {isAllotModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Bed className="w-5 h-5 text-indigo-600" />
                Allot Hostel Room to Scholar
              </h3>
              <button
                onClick={() => setIsAllotModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAllotment} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Select Enrolled Student *
                </label>
                <select
                  value={allotStudentId}
                  onChange={e => setAllotStudentId(e.target.value)}
                  className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-medium"
                >
                  {store.students.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName} ({s.admissionNo}) - {s.classGrade} {s.section}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Select Hostel Room *
                  </label>
                  <select
                    value={allotRoomId}
                    onChange={e => setAllotRoomId(e.target.value)}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-medium"
                  >
                    {hostelRooms.map(r => (
                      <option key={r.id} value={r.id}>
                        Room {r.roomNumber} ({r.blockName}) - {r.capacity - r.occupiedCount} Left
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Bed Number *</label>
                  <input
                    type="text"
                    required
                    value={bedNumber}
                    onChange={e => setBedNumber(e.target.value)}
                    placeholder="e.g. Bed A-1"
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Mess Diet Option</label>
                  <select
                    value={messPreference}
                    onChange={e => setMessPreference(e.target.value as any)}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-medium"
                  >
                    <option value="Veg">Vegetarian (Standard)</option>
                    <option value="Non-Veg">Non-Vegetarian</option>
                    <option value="Special Diet">Special Diet / Medical</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Emergency Contact Phone *
                  </label>
                  <input
                    type="text"
                    required
                    value={emergencyPhone}
                    onChange={e => setEmergencyPhone(e.target.value)}
                    placeholder="e.g. +91 98765 43210"
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Medical / Diet Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={allotmentRemarks}
                  onChange={e => setAllotmentRemarks(e.target.value)}
                  placeholder="Allergies, chronic conditions, emergency guardian notes..."
                  className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl p-2.5 outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAllotModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold"
                >
                  Confirm Allotment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Room */}
      {isAddRoomModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Building className="w-5 h-5 text-indigo-600" />
                Add New Hostel Room
              </h3>
              <button onClick={() => setIsAddRoomModalOpen(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateRoom} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Hostel Block</label>
                <select
                  value={newBlockId}
                  onChange={e => setNewBlockId(e.target.value)}
                  className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-medium"
                >
                  {hostelBlocks.map(b => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.gender})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Room Number *</label>
                  <input
                    type="text"
                    required
                    value={newRoomNo}
                    onChange={e => setNewRoomNo(e.target.value)}
                    placeholder="e.g. 103"
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Floor</label>
                  <input
                    type="text"
                    value={newFloor}
                    onChange={e => setNewFloor(e.target.value)}
                    placeholder="e.g. 1st Floor"
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Bed Capacity</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={newCapacity}
                    onChange={e => setNewCapacity(Number(e.target.value))}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Room Type</label>
                  <select
                    value={newRoomType}
                    onChange={e => setNewRoomType(e.target.value as any)}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                  >
                    <option value="AC Deluxe">AC Deluxe</option>
                    <option value="Non-AC Standard">Non-AC Standard</option>
                    <option value="Dormitory">Dormitory</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Fee per Term (₹)</label>
                <input
                  type="number"
                  value={newFee}
                  onChange={e => setNewFee(Number(e.target.value))}
                  className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddRoomModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold">
                  Add Room
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Issue Outpass */}
      {isLeaveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <LogOut className="w-5 h-5 text-amber-600" />
                Issue Hostel Outpass / Gate Pass
              </h3>
              <button onClick={() => setIsLeaveModalOpen(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateLeave} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Select Hostel Scholar *
                </label>
                <select
                  value={leaveStudentId}
                  onChange={e => setLeaveStudentId(e.target.value)}
                  className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-medium"
                >
                  {hostelStudents
                    .filter(s => s.status === 'Allotted')
                    .map(s => (
                      <option key={s.id} value={s.id}>
                        {s.studentName} (Room {s.roomNumber} - {s.blockName})
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Exit Date *</label>
                  <input
                    type="date"
                    required
                    value={leaveFrom}
                    onChange={e => setLeaveFrom(e.target.value)}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Return Due Date *</label>
                  <input
                    type="date"
                    required
                    value={leaveTo}
                    onChange={e => setLeaveTo(e.target.value)}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Reason / Destination *</label>
                <textarea
                  rows={2}
                  required
                  value={leaveReason}
                  onChange={e => setLeaveReason(e.target.value)}
                  placeholder="e.g. Home visit for festival with parent escort"
                  className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl p-2.5 outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsLeaveModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold">
                  Issue & Print Outpass
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINT PREVIEW: Hostel Allotment Card */}
      {selectedStudentCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-lg p-6 shadow-2xl relative">
            <div className="flex items-center justify-between pb-3 border-b mb-4">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                Official Hostel Boarding Pass
              </span>
              <div className="flex items-center gap-2">
                {selectedStudentCard.status === 'Allotted' && (
                  <button
                    onClick={() => {
                      handleOpenVacateModal(selectedStudentCard);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-rose-200 dark:border-rose-800"
                  >
                    <LogOut className="w-3.5 h-3.5 text-rose-600" />
                    Vacate Room
                  </button>
                )}
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button onClick={() => setSelectedStudentCard(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Printable Card */}
            <div className="border-2 border-indigo-900 rounded-xl p-5 space-y-4 bg-gradient-to-br from-indigo-50/40 to-white">
              <div className="text-center border-b pb-3">
                <h2 className="text-lg font-black uppercase text-indigo-950 tracking-wide font-['Outfit']">
                  {store.profile.name}
                </h2>
                <p className="text-[11px] text-slate-600 font-medium">Hostel Residential Life Directorate</p>
                <span className="inline-block mt-1 px-3 py-0.5 rounded-full bg-indigo-900 text-white font-bold text-[10px] uppercase tracking-widest">
                  Residential Scholar Card
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 text-[10px] block">Scholar Name:</span>
                  <strong className="text-sm text-slate-900">{selectedStudentCard.studentName}</strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Admission No:</span>
                  <strong className="font-mono">{selectedStudentCard.admissionNo}</strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Class & Section:</span>
                  <strong>{selectedStudentCard.classGrade} - {selectedStudentCard.section}</strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Hostel Block:</span>
                  <strong className="text-indigo-800">{selectedStudentCard.blockName}</strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Room & Bed No:</span>
                  <strong className="text-base text-indigo-900">Room {selectedStudentCard.roomNumber} ({selectedStudentCard.bedNumber})</strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Mess Diet Preference:</span>
                  <strong>{selectedStudentCard.messType}</strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Guardian Phone:</span>
                  <span className="font-mono">{selectedStudentCard.guardianPhone}</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Allotment Date:</span>
                  <span className="font-mono">{selectedStudentCard.allotmentDate}</span>
                </div>
              </div>

              <div className="pt-6 flex items-center justify-between border-t text-[10px] text-slate-600">
                <div className="text-center">
                  <div className="font-bold text-slate-800">{selectedStudentCard.wardenName}</div>
                  <div>Hostel Warden</div>
                </div>
                <div className="text-center">
                  <div className="font-bold text-slate-800">{store.profile.principalName.split(',')[0]}</div>
                  <div>Principal / Director</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PRINT PREVIEW: Outpass Gate Pass */}
      {selectedGatePass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-md p-6 shadow-2xl relative">
            <div className="flex items-center justify-between pb-3 border-b mb-4">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
                Campus Security Gate Pass
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button onClick={() => setSelectedGatePass(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="border-2 border-amber-900/40 rounded-xl p-4 space-y-3 bg-amber-50/20 text-xs">
              <div className="text-center border-b pb-2">
                <h2 className="text-base font-black uppercase text-slate-900 font-['Outfit']">
                  {store.profile.name}
                </h2>
                <p className="text-[10px] text-slate-500">Main Security Post • Outpass Permit</p>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-slate-400 text-[10px]">Scholar Name:</span>
                  <div className="font-bold">{selectedGatePass.studentName}</div>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px]">Hostel Room:</span>
                  <div className="font-bold">Room {selectedGatePass.roomNumber} ({selectedGatePass.blockName})</div>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px]">Permitted Exit:</span>
                  <div className="font-mono font-bold text-amber-700">{selectedGatePass.leaveFrom}</div>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px]">Reporting Back:</span>
                  <div className="font-mono font-bold text-rose-700">{selectedGatePass.leaveTo}</div>
                </div>
              </div>

              <div className="p-2 bg-white border border-amber-200 rounded-lg">
                <span className="text-slate-400 text-[10px] block">Reason / Destination:</span>
                <p className="text-[11px] font-medium text-slate-800">{selectedGatePass.reason}</p>
              </div>

              <div className="pt-4 flex justify-between items-center text-[10px] text-slate-500">
                <div>Warden: <strong>{selectedGatePass.approvedBy}</strong></div>
                <div className="text-right">Security Gate Stamp: [VERIFIED]</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Vacate Student Confirmation */}
      {vacatingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            {/* Header */}
            <div className="flex items-start justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/80 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                  <LogOut className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Confirm Student Vacate
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Release hostel bed and transition scholar to Day Scholar status.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setVacatingStudent(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Student Details Card */}
            <div className="p-4 bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800/80 rounded-xl space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-500 dark:text-slate-400">Scholar Name:</span>
                <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                  {vacatingStudent.studentName}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-500 dark:text-slate-400">Admission No:</span>
                <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                  {vacatingStudent.admissionNo}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-500 dark:text-slate-400">Class & Section:</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {vacatingStudent.classGrade} - {vacatingStudent.section}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-500 dark:text-slate-400">Current Allotment:</span>
                <span className="font-bold text-indigo-600 dark:text-indigo-400">
                  {vacatingStudent.blockName} • Room {vacatingStudent.roomNumber} ({vacatingStudent.bedNumber})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-500 dark:text-slate-400">Allotment Date:</span>
                <span className="font-mono text-slate-600 dark:text-slate-400">
                  {vacatingStudent.allotmentDate}
                </span>
              </div>
            </div>

            {/* Inputs */}
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Vacate Effective Date *
                </label>
                <input
                  type="date"
                  value={vacateDate}
                  onChange={e => setVacateDate(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 outline-none font-medium"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Vacate Reason / Departure Remarks
                </label>
                <input
                  type="text"
                  value={vacateReason}
                  onChange={e => setVacateReason(e.target.value)}
                  placeholder="e.g. Shifted to Day Scholar, Term Completion, Medical Exemption"
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 outline-none font-medium"
                />
              </div>
            </div>

            {/* Info notice */}
            <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-xl flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <p className="leading-relaxed text-[11.5px]">
                Confirming will immediately release <strong>{vacatingStudent.bedNumber}</strong> in <strong>Room {vacatingStudent.roomNumber}</strong>, decrement room occupancy count, and update student profile commute type to <strong>Day Scholar (Own Transport)</strong>.
              </p>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setVacatingStudent(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmVacate}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer shadow-md shadow-rose-600/20 flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                Confirm Vacate Room
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
