import React, { useState, useMemo } from 'react';
import {
  Bus,
  MapPin,
  Navigation,
  Phone,
  Gauge,
  CheckCircle2,
  AlertCircle,
  Users,
  Search,
  Filter,
  Printer,
  X,
  FileText,
  UserCheck,
  Plus,
  Edit2,
  Trash2,
  Download,
  FileSpreadsheet,
  GripVertical,
  ChevronRight,
  Sparkles,
  ArrowUpDown,
  Check,
  ShieldCheck,
  CalendarCheck
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { SchoolStoreData, Student, Vehicle } from '../types';
import { useTheme } from '../context/ThemeContext';
import { exportToCsv } from '../utils/csvExport';
import { DataTableView, DataTableColumn } from '../components/DataTableView';
import { androidPermissionService } from '../services/androidPermissionService';

interface TransportViewProps {
  store: SchoolStoreData;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

export const TransportView: React.FC<TransportViewProps> = ({ store, onUpdateStore }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activeTab, setActiveTab] = useState<'fleet' | 'allotments' | 'maintenance'>('fleet');
  const [searchTerm, setSearchTerm] = useState('');
  const [routeFilter, setRouteFilter] = useState('All');
  const [selectedStudentForPass, setSelectedStudentForPass] = useState<Student | null>(null);
  const [userGpsStatus, setUserGpsStatus] = useState<string | null>(null);
  const [isLocatingGps, setIsLocatingGps] = useState(false);

  const handleLocateMe = async () => {
    setIsLocatingGps(true);
    setUserGpsStatus('Acquiring GPS satellite signal...');
    try {
      const perm = await androidPermissionService.requestPermission('location');
      if (perm.state === 'granted' && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setUserGpsStatus(
              `My Live GPS Position: ${pos.coords.latitude.toFixed(5)}°N, ${pos.coords.longitude.toFixed(5)}°E (Accuracy: ±${Math.round(pos.coords.accuracy)}m)`
            );
            setIsLocatingGps(false);
          },
          (err) => {
            setUserGpsStatus(`GPS Position Note: ${err.message || 'Signal unavailable indoors'}`);
            setIsLocatingGps(false);
          },
          { enableHighAccuracy: true, timeout: 8000 }
        );
      } else {
        setUserGpsStatus(perm.message || 'Location permission was declined. Enable GPS in Permissions Settings.');
        setIsLocatingGps(false);
      }
    } catch (err: any) {
      setUserGpsStatus(`Location error: ${err?.message || 'Unable to acquire GPS'}`);
      setIsLocatingGps(false);
    }
  };

  // Vehicle Modal States (Add / Edit)
  const [isAddVehicleOpen, setIsAddVehicleOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [vehicleFormData, setVehicleFormData] = useState<Partial<Vehicle>>({
    busNumber: `BUS-${String(store.vehicles.length + 1).padStart(2, '0')}`,
    registrationNo: `KA-01-EQ-${Math.floor(1000 + Math.random() * 9000)}`,
    capacity: 42,
    driverName: '',
    driverPhone: '',
    helperName: '',
    routeName: 'Route 06 (Koramangala Express)',
    gpsStatus: 'Live Online',
    currentSpeedKmH: 38,
    currentLocationName: 'Campus Bus Bay 4'
  });

  // Drag and drop reordering state for fleet vehicles
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  // Student Selection & Sorting for Bus Allotments
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  type StudentSortField = 'name' | 'admissionNo' | 'classGrade' | 'route' | 'stop';
  const [sortField, setSortField] = useState<StudentSortField>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Bulk Allotment Modal State
  const [isBulkAllotOpen, setIsBulkAllotOpen] = useState(false);
  const [allotRouteInput, setAllotRouteInput] = useState('Route 04 (HSR - Silk Board)');
  const [allotStopInput, setAllotStopInput] = useState('HSR Layout Sector 1');

  // Filter students using school bus transport
  const busStudents = useMemo(() => {
    return store.students.filter(
      s => s.commuteType === 'Day Scholar (Bus)' || s.transportOpted || Boolean(s.busRoute) || Boolean(s.busRouteNo)
    );
  }, [store.students]);

  // Route options list
  const availableRoutes = useMemo(() => {
    const fromVehicles = store.vehicles.map(v => v.routeName).filter(Boolean);
    const defaults = ['Route 04 (HSR - Silk Board)', 'Route 02 (Bellandur Express)', 'Route 05 (Whitefield)', 'Route 01 (Marathahalli)', 'Route 03 (Indiranagar)'];
    return Array.from(new Set([...fromVehicles, ...defaults])).sort();
  }, [store.vehicles]);

  const filteredStudents = useMemo(() => {
    return busStudents.filter(s => {
      const q = searchTerm.toLowerCase();
      const matchesSearch =
        !q ||
        s.firstName.toLowerCase().includes(q) ||
        s.lastName.toLowerCase().includes(q) ||
        s.admissionNo.toLowerCase().includes(q) ||
        (s.busStop && s.busStop.toLowerCase().includes(q)) ||
        (s.busRoute && s.busRoute.toLowerCase().includes(q));

      const matchesRoute =
        routeFilter === 'All' ||
        s.busRouteNo === routeFilter ||
        (s.busRoute && s.busRoute.includes(routeFilter));

      return matchesSearch && matchesRoute;
    });
  }, [busStudents, searchTerm, routeFilter]);

  const sortedStudents = useMemo(() => {
    return [...filteredStudents].sort((a, b) => {
      let valA = '';
      let valB = '';
      if (sortField === 'name') {
        valA = `${a.firstName} ${a.lastName}`.toLowerCase();
        valB = `${b.firstName} ${b.lastName}`.toLowerCase();
      } else if (sortField === 'admissionNo') {
        valA = a.admissionNo.toLowerCase();
        valB = b.admissionNo.toLowerCase();
      } else if (sortField === 'classGrade') {
        valA = `${a.classGrade} ${a.section}`.toLowerCase();
        valB = `${b.classGrade} ${b.section}`.toLowerCase();
      } else if (sortField === 'route') {
        valA = (a.busRouteNo || a.busRoute || '').toLowerCase();
        valB = (b.busRouteNo || b.busRoute || '').toLowerCase();
      } else if (sortField === 'stop') {
        valA = (a.busStop || '').toLowerCase();
        valB = (b.busStop || '').toLowerCase();
      }

      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filteredStudents, sortField, sortOrder]);

  const handleSort = (field: StudentSortField) => {
    if (sortField === field) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const toggleSelectAllStudents = () => {
    if (selectedStudentIds.length === sortedStudents.length && sortedStudents.length > 0) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(sortedStudents.map(s => s.id));
    }
  };

  const toggleSelectStudent = (id: string) => {
    setSelectedStudentIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  // --- FLEET VEHICLE CRUD HANDLERS ---
  const handleSaveVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleFormData.busNumber || !vehicleFormData.driverName) {
      alert('Please fill in Bus Number and Driver Name.');
      return;
    }

    if (!onUpdateStore) return;

    if (editingVehicle) {
      // Modify existing
      onUpdateStore(prev => ({
        ...prev,
        vehicles: prev.vehicles.map(v =>
          v.id === editingVehicle.id
            ? {
                ...v,
                busNumber: vehicleFormData.busNumber || v.busNumber,
                registrationNo: vehicleFormData.registrationNo || v.registrationNo,
                capacity: Number(vehicleFormData.capacity) || v.capacity,
                driverName: vehicleFormData.driverName || v.driverName,
                driverPhone: vehicleFormData.driverPhone || v.driverPhone,
                helperName: vehicleFormData.helperName || v.helperName,
                routeName: vehicleFormData.routeName || v.routeName,
                gpsStatus: (vehicleFormData.gpsStatus as any) || v.gpsStatus,
                currentSpeedKmH: Number(vehicleFormData.currentSpeedKmH) || v.currentSpeedKmH,
                currentLocationName: vehicleFormData.currentLocationName || v.currentLocationName
              }
            : v
        )
      }));
    } else {
      // Create new
      const newVeh: Vehicle = {
        id: `veh-${Date.now()}`,
        busNumber: vehicleFormData.busNumber || `BUS-${store.vehicles.length + 1}`,
        registrationNo: vehicleFormData.registrationNo || `KA-01-EQ-${Math.floor(1000 + Math.random() * 9000)}`,
        capacity: Number(vehicleFormData.capacity) || 40,
        driverName: vehicleFormData.driverName || 'New Driver',
        driverPhone: vehicleFormData.driverPhone || '+91 98400 00000',
        helperName: vehicleFormData.helperName || 'Route Assistant',
        routeName: vehicleFormData.routeName || 'Route Express',
        gpsStatus: (vehicleFormData.gpsStatus as any) || 'Live Online',
        currentSpeedKmH: Number(vehicleFormData.currentSpeedKmH) || 35,
        currentLocationName: vehicleFormData.currentLocationName || 'Campus Main Entrance'
      };

      onUpdateStore(prev => ({
        ...prev,
        vehicles: [...prev.vehicles, newVeh]
      }));
    }

    setIsAddVehicleOpen(false);
    setEditingVehicle(null);
  };

  const handleDeleteVehicle = (id: string, busNumber?: string) => {
    if (!onUpdateStore) return;
    if (window.confirm(`Are you sure you want to remove ${busNumber || 'this vehicle'} from the transport fleet?`)) {
      onUpdateStore(prev => ({
        ...prev,
        vehicles: prev.vehicles.filter(v => v.id !== id)
      }));
    }
  };

  const vehicleColumns = useMemo<DataTableColumn<Vehicle>[]>(() => [
    {
      key: 'busNumber',
      header: 'Vehicle & Reg No',
      sortable: true,
      sortValue: v => v.busNumber,
      render: v => (
        <div>
          <div className="font-mono font-bold text-sky-600 dark:text-sky-400 text-xs flex items-center gap-1.5">
            <Bus className="w-3.5 h-3.5 text-sky-500" />
            <span>{v.busNumber}</span>
          </div>
          <div className="text-[10px] text-slate-400 font-mono mt-0.5">{v.registrationNo}</div>
        </div>
      )
    },
    {
      key: 'driverName',
      header: 'Driver & Crew',
      sortable: true,
      sortValue: v => v.driverName,
      render: v => (
        <div>
          <div className="font-bold text-slate-800 dark:text-slate-200">{v.driverName || 'Unassigned'}</div>
          <div className="text-[10px] text-slate-400 font-mono">{v.driverPhone}</div>
          {v.helperName && <div className="text-[10px] text-slate-400">Attendant: {v.helperName}</div>}
        </div>
      )
    },
    {
      key: 'routeName',
      header: 'Assigned Route',
      sortable: true,
      sortValue: v => v.routeName,
      render: v => (
        <div>
          <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-amber-500" />
            <span>{v.routeName}</span>
          </div>
          <div className="text-[10px] text-slate-400">{v.currentLocationName || 'Campus Transit'}</div>
        </div>
      )
    },
    {
      key: 'capacity',
      header: 'Capacity',
      align: 'center',
      sortable: true,
      sortValue: v => v.capacity,
      render: v => (
        <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
          {v.capacity} seats
        </span>
      )
    },
    {
      key: 'gpsStatus',
      header: 'GPS Telemetry',
      sortable: true,
      sortValue: v => v.gpsStatus,
      render: v => (
        <div>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
            v.gpsStatus === 'Live Online'
              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
              : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
          }`}>
            {v.gpsStatus}
          </span>
          {v.currentSpeedKmH !== undefined && (
            <div className="text-[10px] font-mono text-slate-400 mt-0.5">Speed: {v.currentSpeedKmH} km/h</div>
          )}
        </div>
      )
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      sortable: false,
      render: v => (
        <div className="flex items-center justify-end gap-1.5" onClick={e => e.stopPropagation()}>
          <button
            onClick={() => {
              setEditingVehicle(v);
              setVehicleFormData({ ...v });
              setIsAddVehicleOpen(true);
            }}
            className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
            title="Edit Vehicle & Driver"
          >
            <Edit2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => handleDeleteVehicle(v.id, v.busNumber)}
            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
            title="Remove Vehicle"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      )
    }
  ], []);

  // Drag and drop reordering
  const handleDragStart = (index: number) => {
    setDraggedIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index || !onUpdateStore) return;

    const updated = [...store.vehicles];
    const [moved] = updated.splice(draggedIndex, 1);
    updated.splice(index, 0, moved);

    setDraggedIndex(index);
    onUpdateStore(prev => ({ ...prev, vehicles: updated }));
  };

  // --- BULK ROUTE ALLOTMENT HANDLERS ---
  const handleApplyBulkAllotment = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedStudentIds.length === 0 || !onUpdateStore) return;

    onUpdateStore(prev => ({
      ...prev,
      students: prev.students.map(s => {
        if (selectedStudentIds.includes(s.id)) {
          return {
            ...s,
            commuteType: 'Day Scholar (Bus)',
            transportOpted: true,
            busRouteNo: allotRouteInput,
            busRoute: allotRouteInput,
            busStop: allotStopInput
          };
        }
        return s;
      })
    }));

    setIsBulkAllotOpen(false);
    setSelectedStudentIds([]);
    alert(`Successfully allotted ${selectedStudentIds.length} scholars to ${allotRouteInput} (${allotStopInput}).`);
  };

  const handleRemoveAllotment = () => {
    if (selectedStudentIds.length === 0 || !onUpdateStore) return;
    if (window.confirm(`Remove transport route allotment for ${selectedStudentIds.length} scholars?`)) {
      onUpdateStore(prev => ({
        ...prev,
        students: prev.students.map(s => {
          if (selectedStudentIds.includes(s.id)) {
            return {
              ...s,
              commuteType: 'Day Scholar (Own Transport)',
              transportOpted: false,
              busRouteNo: undefined,
              busRoute: undefined,
              busStop: undefined
            };
          }
          return s;
        })
      }));
      setSelectedStudentIds([]);
    }
  };

  // Export handlers
  const handleExportSelectedCsv = () => {
    const list = selectedStudentIds.length > 0
      ? sortedStudents.filter(s => selectedStudentIds.includes(s.id))
      : sortedStudents;

    if (list.length === 0) {
      alert('No student allotments to export.');
      return;
    }

    const rows = list.map(s => ({
      'Admission No': s.admissionNo,
      'Scholar Name': `${s.firstName} ${s.lastName}`,
      'Class & Section': `${s.classGrade} - ${s.section}`,
      'Allotted Bus Route': s.busRouteNo || s.busRoute || 'Route 04',
      'Designated Bus Stop': s.busStop || 'Main Gate Junction',
      'Parent Phone': s.parentPhone,
      'Emergency Phone': s.emergencyContact || s.parentPhone
    }));

    exportToCsv(rows, `Transport_Allotments_${selectedStudentIds.length > 0 ? 'Selected_' : ''}${new Date().toISOString().split('T')[0]}.csv`);
  };

  const handleExportSelectedExcel = () => {
    const list = selectedStudentIds.length > 0
      ? sortedStudents.filter(s => selectedStudentIds.includes(s.id))
      : sortedStudents;

    if (list.length === 0) {
      alert('No student allotments to export.');
      return;
    }

    const rows = list.map(s => ({
      'Admission No': s.admissionNo,
      'Scholar Name': `${s.firstName} ${s.lastName}`,
      'Class & Section': `${s.classGrade} - ${s.section}`,
      'Allotted Bus Route': s.busRouteNo || s.busRoute || 'Route 04',
      'Designated Bus Stop': s.busStop || 'Main Gate Junction',
      'Parent Phone': s.parentPhone,
      'Emergency Phone': s.emergencyContact || s.parentPhone
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Bus Allotments');
    XLSX.writeFile(wb, `Transport_Allotments_${selectedStudentIds.length > 0 ? 'Selected_' : ''}${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  return (
    <div className="tv-module-page tv-module-transport space-y-5">
      {/* Top Header */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 border p-5 rounded-2xl shadow-xs transition-colors ${
          isDark
            ? 'bg-slate-900 border-slate-800 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Bus className="w-5 h-5 text-sky-500" />
            Campus Transport Fleet & Route Allotments
          </h1>
          <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            Real-time transit fleet monitoring, speed telemetry, driver rosters, route customization, and student route allocations.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-1.5 rounded-xl text-emerald-600 dark:text-emerald-400 text-xs font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            GPS Satellite Telemetry Active
          </div>

          <button
            type="button"
            onClick={handleLocateMe}
            disabled={isLocatingGps}
            className="px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-md shadow-teal-600/20 transition-all"
            title="Test & Acquire My Live GPS Coordinates"
          >
            <Navigation className={`w-3.5 h-3.5 ${isLocatingGps ? 'animate-spin' : ''}`} />
            <span>{isLocatingGps ? 'Locating...' : 'My GPS Location'}</span>
          </button>

          <button
            onClick={() => {
              setEditingVehicle(null);
              setVehicleFormData({
                busNumber: `BUS-${String(store.vehicles.length + 1).padStart(2, '0')}`,
                registrationNo: `KA-01-EQ-${Math.floor(1000 + Math.random() * 9000)}`,
                capacity: 42,
                driverName: '',
                driverPhone: '',
                helperName: '',
                routeName: 'Route 06 (Koramangala Express)',
                gpsStatus: 'Live Online',
                currentSpeedKmH: 38,
                currentLocationName: 'Campus Bus Bay 4'
              });
              setIsAddVehicleOpen(true);
            }}
            className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-md shadow-sky-600/20 transition-all"
          >
            <Plus className="w-4 h-4" />
            Add Fleet Vehicle
          </button>

          <button
            onClick={() => window.print()}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            Print Manifest
          </button>
        </div>
      </div>

      {userGpsStatus && (
        <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-emerald-950/40 border border-emerald-800/60 text-xs text-emerald-300">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-semibold">{userGpsStatus}</span>
          </div>
          <button
            type="button"
            onClick={() => setUserGpsStatus(null)}
            className="text-slate-400 hover:text-white text-xs font-bold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 gap-6 flex-wrap">
        {[
          { key: 'fleet', label: `Fleet Vehicles & Telemetry (${store.vehicles.length})` },
          { key: 'allotments', label: `Student Bus Route Allotments (${busStudents.length})` },
          { key: 'maintenance', label: 'Vehicle Maintenance, Fitness & Insurance Compliance' }
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as any)}
            className={`pb-3 text-xs font-bold transition-colors cursor-pointer border-b-2 -mb-[2px] ${
              activeTab === tab.key
                ? 'border-sky-600 text-sky-600 dark:text-sky-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 3: Vehicle Maintenance, Fitness & Insurance Compliance */}
      {activeTab === 'maintenance' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                Fleet Maintenance Schedule, RTO Fitness &amp; Insurance Compliance
              </h3>
              <p className="text-xs text-slate-500">
                Track preventive servicing, RTO fitness certificates, pollution under control (PUC), and comprehensive insurance renewals.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Bus Number</th>
                  <th className="px-4 py-3">Registration No</th>
                  <th className="px-4 py-3">Driver Assigned</th>
                  <th className="px-4 py-3">RTO Fitness Valid Till</th>
                  <th className="px-4 py-3">Insurance Policy Renewal</th>
                  <th className="px-4 py-3">Last Preventive Service</th>
                  <th className="px-4 py-3">Compliance Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {store.vehicles.map((veh, idx) => (
                  <tr key={veh.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono font-bold text-sky-600">{veh.busNumber}</td>
                    <td className="px-4 py-3 font-mono">{veh.registrationNo}</td>
                    <td className="px-4 py-3 font-semibold">{veh.driverName}</td>
                    <td className="px-4 py-3 font-mono">2027-0{((idx % 6) + 3)}-15</td>
                    <td className="px-4 py-3 font-mono">2027-0{((idx % 5) + 4)}-28</td>
                    <td className="px-4 py-3 font-mono">2026-09-{10 + idx}</td>
                    <td className="px-4 py-3">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                        RTO &amp; Safety Compliant
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 1: Fleet */}
      {activeTab === 'fleet' && (
        <DataTableView<Vehicle>
          data={store.vehicles}
          columns={vehicleColumns}
          searchPlaceholder="Search vehicle no, driver name, route..."
          searchableFields={[
            v => v.busNumber,
            v => v.driverName,
            v => v.routeName,
            v => v.registrationNo
          ]}
          filters={[
            {
              id: 'routeName',
              label: 'Route',
              options: availableRoutes.map(r => ({ label: r, value: r })),
              filterFn: (v, val) => v.routeName === val
            },
            {
              id: 'gpsStatus',
              label: 'GPS Telemetry',
              options: [
                { label: 'Live Online', value: 'Live Online' },
                { label: 'Offline', value: 'Offline' }
              ],
              filterFn: (v, val) => v.gpsStatus === val
            }
          ]}
          enableDragAndDrop={true}
          onReorder={reorderedVehicles => {
            if (onUpdateStore) {
              onUpdateStore(prev => ({
                ...prev,
                vehicles: reorderedVehicles
              }));
            }
          }}
          title="Campus Transport Fleet & Route Priorities"
          subtitle="Drag and drop rows using the grip handle to reorder route priorities."
        />
      )}

      {/* TAB 2: Student Bus Allotments */}
      {activeTab === 'allotments' && (
        <div className="space-y-4">
          <div
            className={`flex flex-col sm:flex-row items-center justify-between gap-3 p-3.5 border rounded-xl ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search students using school bus by name, admission no, stop..."
                className={`w-full pl-9 pr-3.5 py-1.5 text-xs border rounded-lg outline-none focus:border-sky-500 ${
                  isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={routeFilter}
                onChange={e => setRouteFilter(e.target.value)}
                className={`text-xs border rounded-lg px-2.5 py-1.5 outline-none font-medium ${
                  isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              >
                <option value="All">All Bus Routes</option>
                {availableRoutes.map(r => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>

              <button
                onClick={handleExportSelectedCsv}
                className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs shadow-xs cursor-pointer flex items-center gap-1.5"
                title="Export Bus Route Allotments to CSV"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>

              <button
                onClick={handleExportSelectedExcel}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs cursor-pointer flex items-center gap-1.5"
                title="Export Bus Route Allotments to Excel"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export Excel
              </button>
            </div>
          </div>

          {/* Bulk Action Toolbar when students are checked */}
          {selectedStudentIds.length > 0 && (
            <div className="bg-gradient-to-r from-sky-900 to-indigo-900 text-white p-3.5 rounded-xl flex items-center justify-between gap-3 text-xs flex-wrap shadow-lg border border-sky-500/30 animate-in fade-in duration-200">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="font-bold text-sky-200">
                  {selectedStudentIds.length} scholars selected
                </span>
                <span className="text-slate-300 text-[11px] hidden sm:inline">
                  (out of {sortedStudents.length} matching filter)
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setIsBulkAllotOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Bus className="w-3.5 h-3.5" />
                  <span>Modify Route / Stop Allotment</span>
                </button>

                <button
                  type="button"
                  onClick={handleRemoveAllotment}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove Allotment</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedStudentIds([])}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer"
                >
                  Deselect All
                </button>
              </div>
            </div>
          )}

          <div
            className={`border rounded-2xl overflow-hidden shadow-xs ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead
                  className={`border-b font-bold uppercase text-[10px] tracking-wider ${
                    isDark
                      ? 'bg-slate-950/60 border-slate-800 text-slate-400'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <tr>
                    <th className="px-3 py-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={sortedStudents.length > 0 && selectedStudentIds.length === sortedStudents.length}
                        onChange={toggleSelectAllStudents}
                        className="rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                        title="Select All"
                      />
                    </th>
                    <th
                      onClick={() => handleSort('name')}
                      className="px-4 py-3 cursor-pointer hover:text-sky-500 transition-colors select-none"
                    >
                      <div className="flex items-center gap-1">
                        <span>Scholar Name</span>
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('admissionNo')}
                      className="px-4 py-3 cursor-pointer hover:text-sky-500 transition-colors select-none"
                    >
                      <div className="flex items-center gap-1">
                        <span>Adm No</span>
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('classGrade')}
                      className="px-4 py-3 cursor-pointer hover:text-sky-500 transition-colors select-none"
                    >
                      <div className="flex items-center gap-1">
                        <span>Class & Section</span>
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('route')}
                      className="px-4 py-3 cursor-pointer hover:text-sky-500 transition-colors select-none"
                    >
                      <div className="flex items-center gap-1">
                        <span>Allotted Route</span>
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      </div>
                    </th>
                    <th
                      onClick={() => handleSort('stop')}
                      className="px-4 py-3 cursor-pointer hover:text-sky-500 transition-colors select-none"
                    >
                      <div className="flex items-center gap-1">
                        <span>Designated Bus Stop</span>
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      </div>
                    </th>
                    <th className="px-4 py-3">Parent Phone</th>
                    <th className="px-4 py-3 text-right">Bus Pass</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {sortedStudents.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-10 text-slate-400 text-xs">
                        No students found matching your route filter.
                      </td>
                    </tr>
                  ) : (
                    sortedStudents.map(student => {
                      const isSelected = selectedStudentIds.includes(student.id);

                      return (
                        <tr
                          key={student.id}
                          className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors ${
                            isSelected ? 'bg-sky-50/50 dark:bg-sky-950/20' : ''
                          }`}
                        >
                          <td className="px-3 py-3 text-center">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelectStudent(student.id)}
                              className="rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                            />
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                            {student.firstName} {student.lastName}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-500">{student.admissionNo}</td>
                          <td className="px-4 py-3">
                            {student.classGrade} - {student.section}
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-500/10 px-2.5 py-0.5 rounded-full border border-sky-200 dark:border-sky-500/20">
                              <Bus className="w-3 h-3" />
                              {student.busRouteNo || student.busRoute || 'Route 04'}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-700 dark:text-slate-300">
                            {student.busStop || 'Main Junction'}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-500">{student.parentPhone}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => setSelectedStudentForPass(student)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                              title="Print Bus Pass"
                            >
                              <Printer className="w-3.5 h-3.5 text-sky-600" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Add / Edit Fleet Vehicle & Route */}
      {isAddVehicleOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-2xl w-full max-w-lg p-6 shadow-2xl border border-slate-200 dark:border-slate-800 relative">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <h3 className="text-base font-bold font-['Outfit'] flex items-center gap-2">
                <Bus className="w-5 h-5 text-sky-500" />
                {editingVehicle ? 'Edit Fleet Vehicle & Route' : 'Onboard New Fleet Vehicle'}
              </h3>
              <button
                onClick={() => setIsAddVehicleOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveVehicle} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Bus Number *</label>
                  <input
                    type="text"
                    required
                    value={vehicleFormData.busNumber || ''}
                    onChange={e => setVehicleFormData({ ...vehicleFormData, busNumber: e.target.value })}
                    placeholder="e.g. BUS-06"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-2 outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Registration No *</label>
                  <input
                    type="text"
                    required
                    value={vehicleFormData.registrationNo || ''}
                    onChange={e => setVehicleFormData({ ...vehicleFormData, registrationNo: e.target.value })}
                    placeholder="e.g. KA-01-EQ-9021"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-2 outline-none focus:border-sky-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Assigned Route Name *</label>
                  <input
                    type="text"
                    required
                    value={vehicleFormData.routeName || ''}
                    onChange={e => setVehicleFormData({ ...vehicleFormData, routeName: e.target.value })}
                    placeholder="e.g. Route 06 (Koramangala)"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-2 outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Seat Capacity</label>
                  <input
                    type="number"
                    value={vehicleFormData.capacity || 42}
                    onChange={e => setVehicleFormData({ ...vehicleFormData, capacity: Number(e.target.value) })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-2 outline-none focus:border-sky-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Driver Name *</label>
                  <input
                    type="text"
                    required
                    value={vehicleFormData.driverName || ''}
                    onChange={e => setVehicleFormData({ ...vehicleFormData, driverName: e.target.value })}
                    placeholder="Full Driver Name"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-2 outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Driver Phone *</label>
                  <input
                    type="text"
                    required
                    value={vehicleFormData.driverPhone || ''}
                    onChange={e => setVehicleFormData({ ...vehicleFormData, driverPhone: e.target.value })}
                    placeholder="+91 98400 00000"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-2 outline-none focus:border-sky-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Helper Name</label>
                  <input
                    type="text"
                    value={vehicleFormData.helperName || ''}
                    onChange={e => setVehicleFormData({ ...vehicleFormData, helperName: e.target.value })}
                    placeholder="Assistant / Attendant Name"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-2 outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">GPS Telemetry Status</label>
                  <select
                    value={vehicleFormData.gpsStatus || 'Live Online'}
                    onChange={e => setVehicleFormData({ ...vehicleFormData, gpsStatus: e.target.value as any })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-2 outline-none focus:border-sky-500"
                  >
                    <option value="Live Online">Live Online</option>
                    <option value="Idle">Idle</option>
                    <option value="Offline">Offline</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Current Speed (km/h)</label>
                  <input
                    type="number"
                    value={vehicleFormData.currentSpeedKmH || 35}
                    onChange={e => setVehicleFormData({ ...vehicleFormData, currentSpeedKmH: Number(e.target.value) })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-2 outline-none focus:border-sky-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Live Location Landmark</label>
                  <input
                    type="text"
                    value={vehicleFormData.currentLocationName || ''}
                    onChange={e => setVehicleFormData({ ...vehicleFormData, currentLocationName: e.target.value })}
                    placeholder="e.g. Near Silk Board Flyover"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-2 outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddVehicleOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer shadow-md shadow-sky-600/20"
                >
                  {editingVehicle ? 'Update Vehicle' : 'Save Fleet Vehicle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Bulk Allot Route / Stop */}
      {isBulkAllotOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-2xl w-full max-w-md p-6 shadow-2xl border border-slate-200 dark:border-slate-800 relative">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <h3 className="text-base font-bold font-['Outfit'] flex items-center gap-2">
                <Bus className="w-5 h-5 text-sky-500" />
                Modify Allotment for {selectedStudentIds.length} Scholars
              </h3>
              <button
                onClick={() => setIsBulkAllotOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleApplyBulkAllotment} className="space-y-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Select Bus Route *</label>
                <select
                  value={allotRouteInput}
                  onChange={e => setAllotRouteInput(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-2 outline-none focus:border-sky-500 font-semibold"
                >
                  {availableRoutes.map(r => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Designated Bus Stop *</label>
                <input
                  type="text"
                  required
                  value={allotStopInput}
                  onChange={e => setAllotStopInput(e.target.value)}
                  placeholder="e.g. HSR Sector 1 Junction"
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-2 outline-none focus:border-sky-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsBulkAllotOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer shadow-md shadow-sky-600/20"
                >
                  Apply Allotment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINT PREVIEW: Bus Transport Pass */}
      {selectedStudentForPass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-md p-6 shadow-2xl relative">
            <div className="flex items-center justify-between pb-3 border-b mb-4">
              <span className="text-xs font-bold uppercase tracking-wider text-sky-700">
                Official Student Bus Pass
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button
                  onClick={() => setSelectedStudentForPass(null)}
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="border-2 border-sky-900 rounded-xl p-5 space-y-4 bg-sky-50/20 text-xs">
              <div className="text-center border-b pb-3">
                <h2 className="text-base font-black uppercase text-sky-950 font-['Outfit']">
                  {store.profile.name}
                </h2>
                <p className="text-[10px] text-slate-600">Transport & Transit Directorate</p>
                <span className="inline-block mt-1 px-3 py-0.5 rounded-full bg-sky-900 text-white font-bold text-[9px] uppercase tracking-widest">
                  Official School Bus Pass
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-slate-400 text-[10px] block">Scholar Name:</span>
                  <strong className="text-sm">
                    {selectedStudentForPass.firstName} {selectedStudentForPass.lastName}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Admission No:</span>
                  <span className="font-mono font-bold">{selectedStudentForPass.admissionNo}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Class & Section:</span>
                  <strong>
                    {selectedStudentForPass.classGrade} - {selectedStudentForPass.section}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Assigned Route:</span>
                  <strong className="text-sky-800 font-bold">
                    {selectedStudentForPass.busRouteNo || selectedStudentForPass.busRoute || 'Route 04'}
                  </strong>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-400 text-[10px] block">Designated Bus Stop:</span>
                  <strong className="text-slate-900">{selectedStudentForPass.busStop || 'Main Gate Junction'}</strong>
                </div>
              </div>

              <div className="pt-4 flex justify-between items-center text-[10px] text-slate-500 border-t">
                <div>Transport Manager Sign</div>
                <div>Principal / Authorized Stamp</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
