import React, { useState, useMemo } from 'react';
import {
  Package,
  Plus,
  Search,
  AlertTriangle,
  CheckCircle2,
  Filter,
  Download,
  FileSpreadsheet,
  Users,
  Check,
  X,
  RefreshCw,
  ArrowRight,
  Sparkles,
  Layers,
  GraduationCap
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { InventoryItem, ItemDistributionRecord, SchoolStoreData, Student } from '../types';
import { useTheme } from '../context/ThemeContext';

interface InventoryViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({ store, onUpdateStore }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activeTab, setActiveTab] = useState<'stock' | 'distribution'>('stock');
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | 'inStock' | 'lowStock' | 'outOfStock'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Add Item Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newItemCode, setNewItemCode] = useState(`AST-${Date.now().toString().slice(-4)}`);
  const [newItemName, setNewItemName] = useState('');
  const [newItemCategory, setNewItemCategory] = useState<InventoryItem['category']>('Stationery');
  const [newTotalQty, setNewTotalQty] = useState(100);
  const [newUnit, setNewUnit] = useState('Units');
  const [newReorderLevel, setNewReorderLevel] = useState(20);
  const [newSupplier, setNewSupplier] = useState('Apex Institutional Supplies Ltd.');

  // Student Distribution State
  const [distClass, setDistClass] = useState(store.classes[0]?.name || 'Grade 10');
  const [distSection, setDistSection] = useState('A');
  const [distItemId, setDistItemId] = useState(store.inventory[0]?.id || '');
  const [distRemarks, setDistRemarks] = useState('Annual Academic Distribution 2026');
  const [distStatusFilter, setDistStatusFilter] = useState<'all' | 'distributed' | 'notDistributed'>('all');

  // Dynamic sections for selected class
  const classSections = useMemo(() => {
    const cls = store.classes.find(c => c.name === distClass);
    return cls ? cls.sections : ['A', 'B'];
  }, [store.classes, distClass]);

  // Selected Item object
  const selectedDistItem = useMemo(() => {
    return store.inventory.find(i => i.id === distItemId) || store.inventory[0];
  }, [store.inventory, distItemId]);

  // Filtered Inventory Stock items
  const filteredStock = useMemo(() => {
    return store.inventory.filter(item => {
      const q = (searchTerm || '').toLowerCase().trim();
      const matchesSearch =
        !q ||
        (item.name || '').toLowerCase().includes(q) ||
        (item.itemCode || '').toLowerCase().includes(q) ||
        (item.category || '').toLowerCase().includes(q) ||
        Boolean(item.supplier && item.supplier.toLowerCase().includes(q));

      const isOut = item.availableQuantity <= 0;
      const isLow = !isOut && item.availableQuantity <= item.reorderLevel;
      const isIn = item.availableQuantity > item.reorderLevel;

      let matchesStatus = true;
      if (stockStatusFilter === 'inStock') matchesStatus = isIn;
      if (stockStatusFilter === 'lowStock') matchesStatus = isLow;
      if (stockStatusFilter === 'outOfStock') matchesStatus = isOut;

      return matchesSearch && matchesStatus;
    });
  }, [store.inventory, searchTerm, stockStatusFilter]);

  // Students in selected Class & Section
  const targetStudents = useMemo(() => {
    return store.students.filter(
      s => s.classGrade === distClass && (distSection === 'All' || s.section === distSection)
    );
  }, [store.students, distClass, distSection]);

  // Active distribution records for selected item
  const existingDistributions = useMemo(() => {
    const list = store.itemDistributions || [];
    return list.filter(d => d.itemId === distItemId || (selectedDistItem && d.itemCode === selectedDistItem.itemCode));
  }, [store.itemDistributions, distItemId, selectedDistItem]);

  // Check if student has received this item
  const getStudentDistRecord = (studentId: string) => {
    return existingDistributions.find(d => d.studentId === studentId && d.status === 'Distributed');
  };

  // Filtered Students for Distribution table
  const filteredDistributionStudents = useMemo(() => {
    return targetStudents.filter(student => {
      const isDist = Boolean(getStudentDistRecord(student.id));
      if (distStatusFilter === 'distributed') return isDist;
      if (distStatusFilter === 'notDistributed') return !isDist;
      return true;
    });
  }, [targetStudents, existingDistributions, distStatusFilter]);

  // Handle Add Item Submit
  const handleCreateStockItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) return;

    const newItem: InventoryItem = {
      id: `inv-${Date.now()}`,
      itemCode: newItemCode.trim(),
      name: newItemName.trim(),
      category: newItemCategory,
      totalQuantity: Number(newTotalQty) || 100,
      availableQuantity: Number(newTotalQty) || 100,
      unit: newUnit.trim() || 'Units',
      reorderLevel: Number(newReorderLevel) || 20,
      supplier: newSupplier.trim() || 'Institutional Vendor',
      lastRestockedDate: new Date().toISOString().split('T')[0]
    };

    onUpdateStore(prev => ({
      ...prev,
      inventory: [newItem, ...prev.inventory]
    }));

    setIsAddModalOpen(false);
    setNewItemName('');
    setNewItemCode(`AST-${Date.now().toString().slice(-4)}`);
  };

  // Handle Distribute Item to Single Student
  const handleDistributeToStudent = (student: Student) => {
    if (!selectedDistItem) return;

    if (selectedDistItem.availableQuantity <= 0) {
      alert(`Asset "${selectedDistItem.name}" is currently Out of Stock! Please replenish inventory first.`);
      return;
    }

    const newRecord: ItemDistributionRecord = {
      id: `dist-${Date.now()}-${student.id}`,
      itemId: selectedDistItem.id,
      itemCode: selectedDistItem.itemCode,
      itemName: selectedDistItem.name,
      category: selectedDistItem.category,
      studentId: student.id,
      studentName: `${student.firstName} ${student.lastName}`,
      admissionNo: student.admissionNo,
      classGrade: student.classGrade,
      section: student.section,
      quantity: 1,
      distributedDate: new Date().toISOString().split('T')[0],
      status: 'Distributed',
      remarks: distRemarks
    };

    onUpdateStore(prev => ({
      ...prev,
      inventory: prev.inventory.map(item =>
        item.id === selectedDistItem.id
          ? { ...item, availableQuantity: Math.max(0, item.availableQuantity - 1) }
          : item
      ),
      itemDistributions: [newRecord, ...(prev.itemDistributions || [])]
    }));
  };

  // Handle Bulk Distribute to all pending students in selected Class / Section
  const handleBulkDistribute = () => {
    if (!selectedDistItem) return;

    const pendingStudents = targetStudents.filter(s => !getStudentDistRecord(s.id));
    if (pendingStudents.length === 0) {
      alert(`All ${targetStudents.length} scholars in ${distClass} - ${distSection} have already received this asset.`);
      return;
    }

    if (selectedDistItem.availableQuantity < pendingStudents.length) {
      if (
        !window.confirm(
          `Notice: Available stock is ${selectedDistItem.availableQuantity} units, but ${pendingStudents.length} students are pending. Distribute to first ${selectedDistItem.availableQuantity} students?`
        )
      ) {
        return;
      }
    }

    const countToDistribute = Math.min(selectedDistItem.availableQuantity, pendingStudents.length);
    const studentsToReceive = pendingStudents.slice(0, countToDistribute);

    const newRecords: ItemDistributionRecord[] = studentsToReceive.map(student => ({
      id: `dist-${Date.now()}-${student.id}`,
      itemId: selectedDistItem.id,
      itemCode: selectedDistItem.itemCode,
      itemName: selectedDistItem.name,
      category: selectedDistItem.category,
      studentId: student.id,
      studentName: `${student.firstName} ${student.lastName}`,
      admissionNo: student.admissionNo,
      classGrade: student.classGrade,
      section: student.section,
      quantity: 1,
      distributedDate: new Date().toISOString().split('T')[0],
      status: 'Distributed',
      remarks: distRemarks
    }));

    onUpdateStore(prev => ({
      ...prev,
      inventory: prev.inventory.map(item =>
        item.id === selectedDistItem.id
          ? { ...item, availableQuantity: Math.max(0, item.availableQuantity - countToDistribute) }
          : item
      ),
      itemDistributions: [...newRecords, ...(prev.itemDistributions || [])]
    }));
  };

  // Handle Return Distributed Asset
  const handleReturnAsset = (distributionId: string) => {
    const targetRecord = (store.itemDistributions || []).find(d => d.id === distributionId);
    if (!targetRecord) return;

    onUpdateStore(prev => ({
      ...prev,
      inventory: prev.inventory.map(item =>
        item.id === targetRecord.itemId
          ? { ...item, availableQuantity: item.availableQuantity + targetRecord.quantity }
          : item
      ),
      itemDistributions: (prev.itemDistributions || []).filter(d => d.id !== distributionId)
    }));
  };

  // Export Distribution Report
  const handleExportDistributionReport = () => {
    if (!selectedDistItem) return;

    const rows = targetStudents.map(student => {
      const rec = getStudentDistRecord(student.id);
      return {
        'Admission No': student.admissionNo,
        'Scholar Name': `${student.firstName} ${student.lastName}`,
        'Class': student.classGrade,
        'Section': student.section,
        'Asset Code': selectedDistItem.itemCode,
        'Asset Name': selectedDistItem.name,
        'Category': selectedDistItem.category,
        'Status': rec ? 'Distributed' : 'Not Distributed / Pending',
        'Distribution Date': rec ? rec.distributedDate : 'N/A',
        'Parent Phone': student.parentPhone || '',
        'Remarks': rec ? rec.remarks || '' : ''
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Asset Distribution');
    const dateStr = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `Asset_Distribution_${distClass}_${selectedDistItem.itemCode}_${dateStr}.xlsx`);
  };

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 border p-5 rounded-2xl transition-colors ${
          isDark
            ? 'bg-slate-900 border-slate-800 text-white'
            : 'bg-white border-slate-200 text-slate-900 shadow-xs'
        }`}
      >
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Package className="w-5 h-5 text-sky-500" />
            Inventory, Exam Assets & Student Distribution Management
          </h1>
          <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            Track answer booklets, lab glassware, sports gear, and manage student-wise asset allocation & stock threshold alerts.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Main View Tabs */}
          <div className="flex p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold">
            <button
              onClick={() => setActiveTab('stock')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                activeTab === 'stock'
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Stock & Assets ({store.inventory.length})
            </button>
            <button
              onClick={() => setActiveTab('distribution')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'distribution'
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-sky-500" />
              <span>Student Distribution</span>
            </button>
          </div>

          <button
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" />
            Add Stock Item
          </button>
        </div>
      </div>

      {/* TAB 1: INVENTORY STOCK & ASSETS */}
      {activeTab === 'stock' && (
        <div className="space-y-4">
          {/* Stock Metrics and Status Filter Bar */}
          <div
            className={`border p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <Filter className="w-3.5 h-3.5 text-sky-500" />
                Stock Threshold:
              </span>
              <div className="flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold">
                {(['all', 'inStock', 'lowStock', 'outOfStock'] as const).map(f => (
                  <button
                    key={f}
                    onClick={() => setStockStatusFilter(f)}
                    className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                      stockStatusFilter === f
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {f === 'all'
                      ? `All (${store.inventory.length})`
                      : f === 'inStock'
                      ? 'In Stock'
                      : f === 'lowStock'
                      ? 'Low Stock Alert'
                      : 'Out of Stock'}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search items by code, name, category..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className={`w-full border rounded-xl pl-9 pr-3 py-1.5 text-xs outline-none ${
                  isDark
                    ? 'bg-slate-950 border-slate-700 text-white placeholder-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>
          </div>

          {/* Stock Table */}
          <div
            className={`border rounded-2xl overflow-hidden shadow-xs ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead
                  className={`border-b text-[10px] font-bold uppercase tracking-wider ${
                    isDark ? 'bg-slate-950/80 border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  <tr>
                    <th className="px-4 py-3">Item Code</th>
                    <th className="px-4 py-3">Item Description</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Available / Total Quantity</th>
                    <th className="px-4 py-3">Stock Threshold</th>
                    <th className="px-4 py-3">Supplier Vendor</th>
                    <th className="px-4 py-3 text-right">Quick Distribute</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {filteredStock.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        No inventory stock items matching current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredStock.map(item => {
                      const isOut = item.availableQuantity <= 0;
                      const isLow = !isOut && item.availableQuantity <= item.reorderLevel;

                      return (
                        <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="px-4 py-3 font-mono font-bold text-sky-600 dark:text-sky-400">
                            {item.itemCode}
                          </td>
                          <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                            {item.name}
                          </td>
                          <td className="px-4 py-3">
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[10px] font-semibold">
                              {item.category}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono">
                            <span
                              className={`font-black ${
                                isOut
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : isLow
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {item.availableQuantity.toLocaleString()}
                            </span>{' '}
                            / {item.totalQuantity.toLocaleString()} {item.unit}
                          </td>
                          <td className="px-4 py-3">
                            {isOut ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 rounded-full border border-rose-200 dark:border-rose-800">
                                <AlertTriangle className="w-3 h-3" />
                                Out of Stock
                              </span>
                            ) : isLow ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800">
                                <AlertTriangle className="w-3 h-3" />
                                Reorder Needed ({item.reorderLevel})
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                                <CheckCircle2 className="w-3 h-3" />
                                Optimal Stock
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{item.supplier}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => {
                                setDistItemId(item.id);
                                setActiveTab('distribution');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 text-sky-700 dark:text-slate-200 text-xs font-semibold cursor-pointer border border-sky-200 dark:border-slate-700 transition-colors"
                            >
                              <span>Distribute</span>
                              <ArrowRight className="w-3 h-3" />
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

      {/* TAB 2: CLASS, SECTION & STUDENT-WISE ASSET DISTRIBUTION */}
      {activeTab === 'distribution' && (
        <div className="space-y-4">
          {/* Controls Bar for Class, Section, Stock Item, and Status */}
          <div
            className={`border p-4 rounded-2xl space-y-3 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-sky-500" />
                <span className="font-bold text-sm text-slate-900 dark:text-white">
                  Class & Scholar Asset Distribution Matrix
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleBulkDistribute}
                  disabled={!selectedDistItem || selectedDistItem.availableQuantity <= 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs cursor-pointer disabled:opacity-50"
                  title="Distribute this item to all non-distributed scholars in this class"
                >
                  <Check className="w-3.5 h-3.5" />
                  Bulk Distribute to Class
                </button>

                <button
                  type="button"
                  onClick={handleExportDistributionReport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Roster (Excel)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Class Filter */}
              <div>
                <label className="block text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 mb-1">
                  Target Class / Grade
                </label>
                <select
                  value={distClass}
                  onChange={e => setDistClass(e.target.value)}
                  className={`w-full border rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none cursor-pointer ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  {store.classes.map(c => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>

              {/* Section Filter */}
              <div>
                <label className="block text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 mb-1">
                  Section
                </label>
                <select
                  value={distSection}
                  onChange={e => setDistSection(e.target.value)}
                  className={`w-full border rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none cursor-pointer ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="All">All Sections</option>
                  {classSections.map(sec => (
                    <option key={sec} value={sec}>Section {sec}</option>
                  ))}
                </select>
              </div>

              {/* Asset Item to Distribute */}
              <div>
                <label className="block text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 mb-1">
                  Asset Item to Allot
                </label>
                <select
                  value={distItemId}
                  onChange={e => setDistItemId(e.target.value)}
                  className={`w-full border rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none cursor-pointer ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  {store.inventory.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.availableQuantity} available)
                    </option>
                  ))}
                </select>
              </div>

              {/* Distribution Status Filter */}
              <div>
                <label className="block text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 mb-1">
                  Distribution Status Filter
                </label>
                <select
                  value={distStatusFilter}
                  onChange={e => setDistStatusFilter(e.target.value as any)}
                  className={`w-full border rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none cursor-pointer ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="all">All ({targetStudents.length} Scholars)</option>
                  <option value="distributed">Distributed (Received)</option>
                  <option value="notDistributed">Not Distributed / Pending</option>
                </select>
              </div>
            </div>

            {/* Selected Asset Banner */}
            {selectedDistItem && (
              <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 flex items-center justify-between text-xs flex-wrap gap-2">
                <div>
                  <span className="font-bold text-sky-900 dark:text-sky-200 text-sm">
                    {selectedDistItem.name}
                  </span>
                  <span className="text-slate-500 ml-2 font-mono">({selectedDistItem.itemCode})</span>
                </div>
                <div className="flex items-center gap-3">
                  <div>
                    Available Stock: <strong className="font-mono text-emerald-600 dark:text-emerald-400">{selectedDistItem.availableQuantity} {selectedDistItem.unit}</strong>
                  </div>
                  <div className="text-slate-400">•</div>
                  <div>
                    Class Allocation Rate:{' '}
                    <strong className="text-sky-600 dark:text-sky-400">
                      {existingDistributions.length} / {targetStudents.length} Scholars
                    </strong>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Distribution Scholar Table */}
          <div
            className={`border rounded-2xl overflow-hidden shadow-xs ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead
                  className={`border-b text-[10px] font-bold uppercase tracking-wider ${
                    isDark ? 'bg-slate-950/80 border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  <tr>
                    <th className="px-4 py-3">Scholar Name</th>
                    <th className="px-4 py-3">Admission No</th>
                    <th className="px-4 py-3">Grade / Section</th>
                    <th className="px-4 py-3">Parent Contact</th>
                    <th className="px-4 py-3 text-center">Distribution Status</th>
                    <th className="px-4 py-3">Issued Date</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {filteredDistributionStudents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        No scholars match the selected class, section, or distribution status.
                      </td>
                    </tr>
                  ) : (
                    filteredDistributionStudents.map(student => {
                      const distRecord = getStudentDistRecord(student.id);
                      const isDistributed = Boolean(distRecord);

                      return (
                        <tr key={student.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {student.firstName} {student.lastName}
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono">Roll: {student.rollNo}</div>
                          </td>
                          <td className="px-4 py-3 font-mono font-bold text-sky-600 dark:text-sky-400">
                            {student.admissionNo}
                          </td>
                          <td className="px-4 py-3 font-medium">
                            {student.classGrade} - {student.section}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            {student.parentPhone || 'N/A'}
                          </td>
                          <td className="px-4 py-3 text-center">
                            {isDistributed ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                                <CheckCircle2 className="w-3 h-3" />
                                Distributed
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                <AlertTriangle className="w-3 h-3" />
                                Not Distributed / Pending
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-500 font-mono">
                            {distRecord ? distRecord.distributedDate : '—'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {isDistributed && distRecord ? (
                              <button
                                onClick={() => handleReturnAsset(distRecord.id)}
                                className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-950 text-slate-600 hover:text-rose-700 dark:text-slate-300 dark:hover:text-rose-300 text-xs font-semibold cursor-pointer transition-colors"
                              >
                                Return Asset
                              </button>
                            ) : (
                              <button
                                onClick={() => handleDistributeToStudent(student)}
                                disabled={selectedDistItem && selectedDistItem.availableQuantity <= 0}
                                className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-xs cursor-pointer transition-all disabled:opacity-50"
                              >
                                Distribute Now
                              </button>
                            )}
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

      {/* ADD STOCK ITEM MODAL */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
          <div
            className={`border rounded-2xl w-full max-w-lg p-6 shadow-2xl max-h-[90vh] overflow-y-auto ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <div className="flex items-center gap-2">
                <Package className="w-5 h-5 text-sky-500" />
                <h3 className="text-base font-bold">Add Inventory & Examination Stock Item</h3>
              </div>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateStockItem} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Item Code *</label>
                  <input
                    type="text"
                    required
                    value={newItemCode}
                    onChange={e => setNewItemCode(e.target.value)}
                    className={`w-full border rounded-lg px-3 py-2 outline-none font-mono font-bold ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Category *</label>
                  <select
                    value={newItemCategory}
                    onChange={e => setNewItemCategory(e.target.value as any)}
                    className={`w-full border rounded-lg px-3 py-2 outline-none cursor-pointer ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  >
                    <option value="Stationery">Stationery & Examination</option>
                    <option value="Science Lab">Science & Laboratory</option>
                    <option value="Sports">Sports Equipment</option>
                    <option value="Computer Lab">Computer Lab & IT</option>
                    <option value="Uniform">Uniform & Kits</option>
                    <option value="Furniture">Campus Furniture</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Item Description / Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. CBSE 32-Page Blank Examination Answer Booklets"
                  value={newItemName}
                  onChange={e => setNewItemName(e.target.value)}
                  className={`w-full border rounded-lg px-3 py-2 outline-none font-medium ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Total Quantity *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={newTotalQty}
                    onChange={e => setNewTotalQty(Number(e.target.value))}
                    className={`w-full border rounded-lg px-3 py-2 outline-none font-mono ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Unit of Measure *</label>
                  <input
                    type="text"
                    required
                    placeholder="Booklets, Sets, Units"
                    value={newUnit}
                    onChange={e => setNewUnit(e.target.value)}
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Reorder Level *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={newReorderLevel}
                    onChange={e => setNewReorderLevel(Number(e.target.value))}
                    className={`w-full border rounded-lg px-3 py-2 outline-none font-mono ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Supplier / Vendor</label>
                <input
                  type="text"
                  value={newSupplier}
                  onChange={e => setNewSupplier(e.target.value)}
                  className={`w-full border rounded-lg px-3 py-2 outline-none ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer shadow-md shadow-sky-600/20"
                >
                  Add Item to Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
