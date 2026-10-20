import React, { useState, useMemo } from 'react';
import {
  CheckSquare,
  Square,
  Plus,
  Trash2,
  RotateCcw,
  Sparkles,
  CheckCircle2,
  Clock,
  AlertCircle,
  Calendar,
  Layers,
  ShieldCheck,
  ChevronRight,
  ArrowUpRight,
  Users,
  CreditCard,
  Bus,
  Home,
  BookOpen,
  FileCheck2,
  Flame,
  X,
  Filter
} from 'lucide-react';
import { StaffChecklistItem, SchoolStoreData, UserRole } from '../types';

interface StaffDailyChecklistWidgetProps {
  checklist: StaffChecklistItem[];
  currentRole: UserRole;
  onUpdateChecklist: (newChecklist: StaffChecklistItem[]) => void;
  onNavigate: (tab: any) => void;
  userName?: string;
}

// Comprehensive Default Task Templates per role for automated initial population
export const ROLE_DEFAULT_TASKS: Record<string, Array<Omit<StaffChecklistItem, 'id' | 'completed'>>> = {
  'Super Admin': [
    {
      role: 'Super Admin',
      task: 'Verify morning staff biometric attendance & substitute allocations',
      category: 'Morning',
      priority: 'High',
      targetModule: 'attendance'
    },
    {
      role: 'Super Admin',
      task: 'Review daily fee collection summary vs realization targets',
      category: 'Financial',
      priority: 'High',
      targetModule: 'fees'
    },
    {
      role: 'Super Admin',
      task: 'Check GPS telemetry status for active school bus routes',
      category: 'Safety',
      priority: 'Urgent',
      targetModule: 'transport'
    },
    {
      role: 'Super Admin',
      task: 'Authorize pending fee concession & discount requests',
      category: 'Administrative',
      priority: 'Normal',
      targetModule: 'fees'
    },
    {
      role: 'Super Admin',
      task: 'Audit offline LAN sync timestamps & cloud backup logs',
      category: 'Administrative',
      priority: 'Normal',
      targetModule: 'backup-data'
    },
    {
      role: 'Super Admin',
      task: 'Review official circulars and approve upcoming PTM notifications',
      category: 'Closing',
      priority: 'Normal',
      targetModule: 'events'
    }
  ],
  'Teacher': [
    {
      role: 'Teacher',
      task: 'Mark morning classroom attendance and flag absent scholars',
      category: 'Morning',
      priority: 'Urgent',
      targetModule: 'attendance'
    },
    {
      role: 'Teacher',
      task: 'Log daily syllabus coverage & lesson plan milestone for Grade 10',
      category: 'Academic',
      priority: 'High',
      targetModule: 'timetable'
    },
    {
      role: 'Teacher',
      task: 'Enter and verify mid-term examination subject marks',
      category: 'Academic',
      priority: 'High',
      targetModule: 'exams'
    },
    {
      role: 'Teacher',
      task: 'Update scholar behavior observations and parent notes',
      category: 'Administrative',
      priority: 'Normal',
      targetModule: 'students'
    },
    {
      role: 'Teacher',
      task: 'Lock daily register and submit afternoon attendance report',
      category: 'Closing',
      priority: 'High',
      targetModule: 'attendance'
    }
  ],
  'Class Teacher': [
    {
      role: 'Class Teacher',
      task: 'Conduct morning roll call and trigger SMS alerts for unexcused absentees',
      category: 'Morning',
      priority: 'Urgent',
      targetModule: 'attendance'
    },
    {
      role: 'Class Teacher',
      task: 'Review student homework diaries and uniform inspection checklist',
      category: 'Academic',
      priority: 'Normal',
      targetModule: 'students'
    },
    {
      role: 'Class Teacher',
      task: 'Coordinate with subject teachers regarding pending internal marks',
      category: 'Academic',
      priority: 'High',
      targetModule: 'exams'
    },
    {
      role: 'Class Teacher',
      task: 'Distribute upcoming exam schedule and hall ticket verification slips',
      category: 'Academic',
      priority: 'Normal',
      targetModule: 'hall-tickets'
    },
    {
      role: 'Class Teacher',
      task: 'Verify afternoon student bus boarding lineup and dismissal',
      category: 'Safety',
      priority: 'High',
      targetModule: 'transport'
    }
  ],
  'Accountant': [
    {
      role: 'Accountant',
      task: 'Reconcile morning counter fee collections (Cash & UPI QR)',
      category: 'Morning',
      priority: 'Urgent',
      targetModule: 'fees'
    },
    {
      role: 'Accountant',
      task: 'Generate overdue fee notices for Term 1 pending tuition dues',
      category: 'Financial',
      priority: 'High',
      targetModule: 'fees'
    },
    {
      role: 'Accountant',
      task: 'Post vendor expense vouchers and utility bill debits in general ledger',
      category: 'Financial',
      priority: 'Normal',
      targetModule: 'accounts'
    },
    {
      role: 'Accountant',
      task: 'Generate and email daily cash-in-hand closing summary to Principal',
      category: 'Closing',
      priority: 'High',
      targetModule: 'fees'
    }
  ],
  'Transport Manager': [
    {
      role: 'Transport Manager',
      task: 'Conduct pre-trip vehicle safety inspection and driver breathalyzer tests',
      category: 'Morning',
      priority: 'Urgent',
      targetModule: 'transport'
    },
    {
      role: 'Transport Manager',
      task: 'Monitor live bus GPS telemetry during morning pickup transit',
      category: 'Safety',
      priority: 'High',
      targetModule: 'transport'
    },
    {
      role: 'Transport Manager',
      task: 'Log diesel fuel refills, odometer readings, and maintenance receipts',
      category: 'Administrative',
      priority: 'Normal',
      targetModule: 'transport'
    },
    {
      role: 'Transport Manager',
      task: 'Supervise evening scholar boarding and driver end-of-route check-in',
      category: 'Closing',
      priority: 'High',
      targetModule: 'transport'
    }
  ],
  'Hostel Warden': [
    {
      role: 'Hostel Warden',
      task: 'Conduct 06:30 AM morning dorm roll call and mess breakfast count',
      category: 'Morning',
      priority: 'Urgent',
      targetModule: 'hostel'
    },
    {
      role: 'Hostel Warden',
      task: 'Review and approve weekend outing / night-stay gate pass requests',
      category: 'Safety',
      priority: 'High',
      targetModule: 'hostel'
    },
    {
      role: 'Hostel Warden',
      task: 'Supervise evening prep study hours in dining hall & library',
      category: 'Academic',
      priority: 'Normal',
      targetModule: 'hostel'
    },
    {
      role: 'Hostel Warden',
      task: 'Execute 09:30 PM dorm curfew verification and secure campus perimeter',
      category: 'Closing',
      priority: 'Urgent',
      targetModule: 'hostel'
    }
  ],
  'Librarian': [
    {
      role: 'Librarian',
      task: 'Process morning book returns and reshelve reference volumes',
      category: 'Morning',
      priority: 'Normal',
      targetModule: 'library'
    },
    {
      role: 'Librarian',
      task: 'Issue barcode book loans and collect overdue circulation fines',
      category: 'Administrative',
      priority: 'Normal',
      targetModule: 'library'
    },
    {
      role: 'Librarian',
      task: 'Catalog newly delivered CBSE reference books and journals into OPAC',
      category: 'Academic',
      priority: 'Normal',
      targetModule: 'library'
    }
  ]
};

export const StaffDailyChecklistWidget: React.FC<StaffDailyChecklistWidgetProps> = ({
  checklist,
  currentRole,
  onUpdateChecklist,
  onNavigate,
  userName
}) => {
  const [selectedRoleTab, setSelectedRoleTab] = useState<string>(currentRole);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [newTaskText, setNewTaskText] = useState<string>('');
  const [newTaskCategory, setNewTaskCategory] = useState<StaffChecklistItem['category']>('Administrative');
  const [newTaskPriority, setNewTaskPriority] = useState<StaffChecklistItem['priority']>('Normal');
  const [newTaskTargetModule, setNewTaskTargetModule] = useState<string>('dashboard');

  // Sync selected tab with currentRole if role changes
  React.useEffect(() => {
    setSelectedRoleTab(currentRole);
  }, [currentRole]);

  // Ensure default tasks exist for the active role
  const effectiveTasks = useMemo(() => {
    const roleTasks = checklist.filter(t => t.role.toLowerCase() === selectedRoleTab.toLowerCase());
    if (roleTasks.length > 0) {
      return roleTasks;
    }
    // Fallback template matching
    const templateKey =
      Object.keys(ROLE_DEFAULT_TASKS).find(k => k.toLowerCase() === selectedRoleTab.toLowerCase()) ||
      'Super Admin';
    const templates = ROLE_DEFAULT_TASKS[templateKey] || ROLE_DEFAULT_TASKS['Super Admin'];

    return templates.map((t, idx) => ({
      ...t,
      id: `task-default-${selectedRoleTab.toLowerCase()}-${idx}`,
      role: selectedRoleTab,
      completed: false
    }));
  }, [checklist, selectedRoleTab]);

  // Filtered by category
  const filteredTasks = useMemo(() => {
    if (categoryFilter === 'All') return effectiveTasks;
    if (categoryFilter === 'Pending') return effectiveTasks.filter(t => !t.completed);
    if (categoryFilter === 'Completed') return effectiveTasks.filter(t => t.completed);
    return effectiveTasks.filter(t => t.category === categoryFilter);
  }, [effectiveTasks, categoryFilter]);

  // Completion calculation
  const totalCount = effectiveTasks.length;
  const completedCount = effectiveTasks.filter(t => t.completed).length;
  const completionPercentage = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const isAllComplete = totalCount > 0 && completedCount === totalCount;

  // Toggle task completion
  const handleToggleTask = (task: StaffChecklistItem) => {
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const isNowCompleted = !task.completed;

    // Check if task is already in the main checklist array
    const exists = checklist.some(t => t.id === task.id);
    let updated: StaffChecklistItem[];

    if (exists) {
      updated = checklist.map(t =>
        t.id === task.id
          ? {
              ...t,
              completed: isNowCompleted,
              completedAt: isNowCompleted ? nowTime : undefined,
              completedBy: isNowCompleted ? (userName || selectedRoleTab) : undefined
            }
          : t
      );
    } else {
      // First time interaction with default task: merge all current effective tasks for this role
      const roleTasksToAdd = effectiveTasks.map(t =>
        t.id === task.id
          ? {
              ...t,
              completed: isNowCompleted,
              completedAt: isNowCompleted ? nowTime : undefined,
              completedBy: isNowCompleted ? (userName || selectedRoleTab) : undefined
            }
          : t
      );
      updated = [
        ...checklist.filter(t => t.role.toLowerCase() !== selectedRoleTab.toLowerCase()),
        ...roleTasksToAdd
      ];
    }

    onUpdateChecklist(updated);
  };

  // Add custom task
  const handleCreateCustomTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskText.trim()) return;

    const newTask: StaffChecklistItem = {
      id: `task-custom-${Date.now()}`,
      role: selectedRoleTab,
      task: newTaskText.trim(),
      category: newTaskCategory,
      priority: newTaskPriority,
      targetModule: newTaskTargetModule,
      completed: false,
      isCustom: true
    };

    // Ensure all current role tasks are captured
    const otherTasks = checklist.filter(t => t.role.toLowerCase() !== selectedRoleTab.toLowerCase());
    const currentExisting = checklist.filter(t => t.role.toLowerCase() === selectedRoleTab.toLowerCase());
    const baseTasks = currentExisting.length > 0 ? currentExisting : effectiveTasks;

    onUpdateChecklist([...otherTasks, ...baseTasks, newTask]);
    setNewTaskText('');
    setIsAddModalOpen(false);
  };

  // Delete custom task
  const handleDeleteTask = (taskId: string) => {
    onUpdateChecklist(checklist.filter(t => t.id !== taskId));
  };

  // Reset all for role today
  const handleResetForToday = () => {
    if (window.confirm(`Reset all daily checklist items for ${selectedRoleTab} to incomplete for today?`)) {
      const templateKey =
        Object.keys(ROLE_DEFAULT_TASKS).find(k => k.toLowerCase() === selectedRoleTab.toLowerCase()) ||
        'Super Admin';
      const templates = ROLE_DEFAULT_TASKS[templateKey] || ROLE_DEFAULT_TASKS['Super Admin'];

      const freshTasks = templates.map((t, idx) => ({
        ...t,
        id: `task-${Date.now()}-${idx}`,
        role: selectedRoleTab,
        completed: false
      }));

      const others = checklist.filter(t => t.role.toLowerCase() !== selectedRoleTab.toLowerCase());
      onUpdateChecklist([...others, ...freshTasks]);
    }
  };

  const getCategoryBadgeColor = (cat: StaffChecklistItem['category']) => {
    switch (cat) {
      case 'Morning':
        return 'bg-amber-500/10 text-amber-500 border-amber-500/20';
      case 'Academic':
        return 'bg-sky-500/10 text-sky-500 border-sky-500/20';
      case 'Financial':
        return 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20';
      case 'Safety':
        return 'bg-rose-500/10 text-rose-500 border-rose-500/20';
      case 'Closing':
        return 'bg-indigo-500/10 text-indigo-500 border-indigo-500/20';
      default:
        return 'bg-slate-500/10 text-slate-400 border-slate-500/20';
    }
  };

  const getPriorityBadge = (priority: StaffChecklistItem['priority']) => {
    switch (priority) {
      case 'Urgent':
        return <span className="px-1.5 py-0.5 rounded text-[9.5px] font-extrabold bg-rose-500/15 text-rose-400 border border-rose-500/30 animate-pulse">URGENT</span>;
      case 'High':
        return <span className="px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">HIGH</span>;
      default:
        return null;
    }
  };

  return (
    <div className="bg-white dark:bg-[#031124] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xs space-y-5 transition-colors">
      
      {/* Widget Header & Role Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-md shadow-emerald-500/20">
            <CheckSquare className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                Staff Daily Operational Checklist
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                Daily SOP
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Role-tailored daily administrative and academic tasks with 1-click execution shortcuts.
            </p>
          </div>
        </div>

        {/* Action Buttons: Add Custom Task & Reset */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer border border-slate-200 dark:border-slate-700"
          >
            <Plus className="w-3.5 h-3.5 text-emerald-500" />
            <span>Add Custom Task</span>
          </button>

          <button
            onClick={handleResetForToday}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
            title="Reset daily checklist to uncompleted for today"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Today</span>
          </button>
        </div>
      </div>

      {/* Role Tabs Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-100 dark:border-slate-800/80">
        {['Super Admin', 'Teacher', 'Class Teacher', 'Accountant', 'Transport Manager', 'Hostel Warden', 'Librarian'].map(role => (
          <button
            key={role}
            onClick={() => setSelectedRoleTab(role)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              selectedRoleTab.toLowerCase() === role.toLowerCase()
                ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
            }`}
          >
            {role}
            {role.toLowerCase() === currentRole.toLowerCase() && (
              <span className="ml-1.5 px-1.5 py-0.2 rounded-full text-[9px] bg-white/20 text-white font-mono">
                Current
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Progress & Milestone Overview Bar */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-slate-50 via-emerald-50/20 to-teal-50/20 dark:from-slate-950/60 dark:via-emerald-950/10 dark:to-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
            <span>{selectedRoleTab} Task Progress</span>
            <span className="text-emerald-600 dark:text-emerald-400 font-extrabold">
              {completedCount} of {totalCount} completed ({completionPercentage}%)
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {isAllComplete ? (
              <span className="text-emerald-500 font-bold flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" /> All tasks accomplished today!
              </span>
            ) : (
              <span>{totalCount - completedCount} tasks remaining</span>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              isAllComplete
                ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                : 'bg-gradient-to-r from-sky-500 to-emerald-500'
            }`}
            style={{ width: `${completionPercentage}%` }}
          />
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex items-center gap-1.5 flex-wrap text-xs">
        {['All', 'Pending', 'Completed', 'Morning', 'Academic', 'Financial', 'Safety', 'Closing'].map(cat => (
          <button
            key={cat}
            onClick={() => setCategoryFilter(cat)}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              categoryFilter === cat
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Checklist Tasks Interactive List */}
      <div className="space-y-2">
        {filteredTasks.map(item => (
          <div
            key={item.id}
            className={`group p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
              item.completed
                ? 'bg-slate-50/70 dark:bg-slate-950/40 border-slate-200/80 dark:border-slate-800/60 opacity-80'
                : 'bg-white dark:bg-slate-900/90 border-slate-200 dark:border-slate-800 hover:border-emerald-500/40 hover:shadow-xs'
            }`}
          >
            {/* Left Checkbox & Text */}
            <div className="flex items-start gap-3 flex-1 min-w-0">
              <button
                onClick={() => handleToggleTask(item)}
                className="mt-0.5 text-slate-400 hover:text-emerald-500 dark:text-slate-500 dark:hover:text-emerald-400 transition-colors cursor-pointer shrink-0"
              >
                {item.completed ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 fill-emerald-500/20" />
                ) : (
                  <Square className="w-5 h-5" />
                )}
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`text-xs font-bold leading-snug transition-all ${
                      item.completed
                        ? 'line-through text-slate-400 dark:text-slate-500'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {item.task}
                  </span>
                  {getPriorityBadge(item.priority)}
                </div>

                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border ${getCategoryBadgeColor(
                      item.category
                    )}`}
                  >
                    {item.category}
                  </span>

                  {item.completed && item.completedAt && (
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Done at {item.completedAt}
                      {item.completedBy && ` by ${item.completedBy}`}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Right Action: Direct Jump & Custom Delete */}
            <div className="flex items-center gap-2 shrink-0">
              {item.targetModule && (
                <button
                  onClick={() => onNavigate(item.targetModule)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                  title={`Open ${item.targetModule} module`}
                >
                  <span>Open</span>
                  <ArrowUpRight className="w-3 h-3 text-sky-500" />
                </button>
              )}

              {item.isCustom && (
                <button
                  onClick={() => handleDeleteTask(item.id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                  title="Delete custom task"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}

        {filteredTasks.length === 0 && (
          <div className="p-8 text-center text-xs text-slate-400 dark:text-slate-500 bg-slate-50/50 dark:bg-slate-950/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
            No tasks match the selected category filter.
          </div>
        )}
      </div>

      {/* Add Custom Task Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-md p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-emerald-500" />
                Add Custom Daily Task ({selectedRoleTab})
              </h4>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCustomTask} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Task Description
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Inspect fire extinguishers in Science Lab 3"
                  value={newTaskText}
                  onChange={e => setNewTaskText(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Category
                  </label>
                  <select
                    value={newTaskCategory}
                    onChange={e => setNewTaskCategory(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden"
                  >
                    <option value="Morning">Morning</option>
                    <option value="Academic">Academic</option>
                    <option value="Financial">Financial</option>
                    <option value="Safety">Safety</option>
                    <option value="Administrative">Administrative</option>
                    <option value="Closing">Closing</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Priority
                  </label>
                  <select
                    value={newTaskPriority}
                    onChange={e => setNewTaskPriority(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden"
                  >
                    <option value="Normal">Normal</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Shortcut Module (Optional)
                </label>
                <select
                  value={newTaskTargetModule}
                  onChange={e => setNewTaskTargetModule(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-hidden"
                >
                  <option value="dashboard">Dashboard</option>
                  <option value="attendance">Attendance Register</option>
                  <option value="fees">Fee Collection</option>
                  <option value="students">Students Directory</option>
                  <option value="transport">Transport & GPS</option>
                  <option value="hostel">Hostel Management</option>
                  <option value="library">Central Library</option>
                  <option value="exams">Exams & Marks</option>
                  <option value="accounts">Accounts & Vouchers</option>
                  <option value="events">Events & Circulars</option>
                </select>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-500 hover:text-slate-700 dark:text-slate-400 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 cursor-pointer"
                >
                  Save Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
