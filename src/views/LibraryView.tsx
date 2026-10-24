import React, { useState } from 'react';
import {
  BookOpen,
  Plus,
  Search,
  BookMarked,
  CheckCircle2,
  Clock,
  User,
  Calendar,
  X,
  RotateCcw,
  AlertCircle
} from 'lucide-react';
import { Book, SchoolStoreData, Student } from '../types';
import { useTheme } from '../context/ThemeContext';

interface LibraryViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

interface IssuedBookRecord {
  id: string;
  bookId: string;
  bookTitle: string;
  isbn: string;
  borrowerName: string;
  borrowerType: 'Student' | 'Staff';
  admissionNo?: string;
  issueDate: string;
  dueDate: string;
  status: 'Issued' | 'Returned';
}

export const LibraryView: React.FC<LibraryViewProps> = ({ store, onUpdateStore }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activeTab, setActiveTab] = useState<'catalog' | 'circulation'>('catalog');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  // Add Book Modal State
  const [isAddBookOpen, setIsAddBookOpen] = useState(false);
  const [newIsbn, setNewIsbn] = useState('978-8120340099');
  const [newTitle, setNewTitle] = useState('');
  const [newAuthor, setNewAuthor] = useState('');
  const [newPublisher, setNewPublisher] = useState('');
  const [newCategory, setNewCategory] = useState('Science');
  const [newTotalCopies, setNewTotalCopies] = useState(15);
  const [newShelf, setNewShelf] = useState('A-10');

  // Issue Book Modal State
  const [isIssueModalOpen, setIsIssueModalOpen] = useState(false);
  const [selectedBookForIssue, setSelectedBookForIssue] = useState<Book | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState(store.students[0]?.id || '');
  const [issueDays, setIssueDays] = useState(14);

  // Local/Session circulation registry
  const [circulations, setCirculations] = useState<IssuedBookRecord[]>([
    {
      id: 'iss-01',
      bookId: 'bk-1',
      bookTitle: 'The Oxford Guide to English Grammar',
      isbn: '978-0199535569',
      borrowerName: 'Aarav Sharma',
      borrowerType: 'Student',
      admissionNo: 'TV-2026-0101',
      issueDate: '2026-09-20',
      dueDate: '2026-10-04',
      status: 'Issued'
    },
    {
      id: 'iss-02',
      bookId: 'bk-2',
      bookTitle: 'Fundamentals of Physics (Class 10)',
      isbn: '978-8120340071',
      borrowerName: 'Ananya Iyer',
      borrowerType: 'Student',
      admissionNo: 'TV-2026-0102',
      issueDate: '2026-09-22',
      dueDate: '2026-10-06',
      status: 'Issued'
    }
  ]);

  const filteredBooks = (store.books || []).filter(b => {
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      (b.title || '').toLowerCase().includes(q) ||
      (b.author || '').toLowerCase().includes(q) ||
      (b.isbn || '').toLowerCase().includes(q);
    const matchesCategory = selectedCategory === 'All' || b.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const handleAddBookSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newAuthor.trim()) return;

    const copies = Number(newTotalCopies) || 10;
    const newBook: Book = {
      id: `bk-${Date.now()}`,
      isbn: newIsbn.trim() || `ISBN-${Date.now()}`,
      title: newTitle.trim(),
      author: newAuthor.trim(),
      publisher: newPublisher.trim() || 'Academic Press',
      category: newCategory,
      totalCopies: copies,
      availableCopies: copies,
      shelfLocation: newShelf.trim() || 'General'
    };

    onUpdateStore(prev => ({
      ...prev,
      books: [newBook, ...prev.books]
    }));

    setIsAddBookOpen(false);
    setNewTitle('');
    setNewAuthor('');
    setNewPublisher('');
  };

  const handleIssueBookSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBookForIssue) return;

    if (selectedBookForIssue.availableCopies <= 0) {
      alert(`No available copies of "${selectedBookForIssue.title}" left in library.`);
      return;
    }

    const student = store.students.find(s => s.id === selectedStudentId);
    if (!student) return;

    const today = new Date();
    const issueDateStr = today.toISOString().split('T')[0];
    const dueTime = new Date(today.getTime() + issueDays * 24 * 60 * 60 * 1000);
    const dueDateStr = dueTime.toISOString().split('T')[0];

    const newRecord: IssuedBookRecord = {
      id: `iss-${Date.now()}`,
      bookId: selectedBookForIssue.id,
      bookTitle: selectedBookForIssue.title,
      isbn: selectedBookForIssue.isbn,
      borrowerName: `${student.firstName} ${student.lastName}`,
      borrowerType: 'Student',
      admissionNo: student.admissionNo,
      issueDate: issueDateStr,
      dueDate: dueDateStr,
      status: 'Issued'
    };

    // Decrement available copies in store
    onUpdateStore(prev => ({
      ...prev,
      books: prev.books.map(b =>
        b.id === selectedBookForIssue.id
          ? { ...b, availableCopies: Math.max(0, b.availableCopies - 1) }
          : b
      )
    }));

    setCirculations(prev => [newRecord, ...prev]);
    setIsIssueModalOpen(false);
    setSelectedBookForIssue(null);
  };

  const handleReturnBook = (recordId: string, bookId: string) => {
    setCirculations(prev =>
      prev.map(c => (c.id === recordId ? { ...c, status: 'Returned' } : c))
    );

    // Increment available copies in store
    onUpdateStore(prev => ({
      ...prev,
      books: prev.books.map(b =>
        b.id === bookId
          ? { ...b, availableCopies: Math.min(b.totalCopies, b.availableCopies + 1) }
          : b
      )
    }));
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
            <BookOpen className="w-5 h-5 text-sky-500" />
            Central Library & OPAC Circulation Registry
          </h1>
          <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            ISBN indexed cataloging, book issuance, return tracking, and shelf location management.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Tabs */}
          <div className="flex p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold">
            <button
              onClick={() => setActiveTab('catalog')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                activeTab === 'catalog'
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Book Catalog ({store.books.length})
            </button>
            <button
              onClick={() => setActiveTab('circulation')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'circulation'
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BookMarked className="w-3.5 h-3.5 text-sky-500" />
              <span>Circulation ({circulations.filter(c => c.status === 'Issued').length} Active)</span>
            </button>
          </div>

          <button
            onClick={() => setIsAddBookOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" />
            Add Book to Catalog
          </button>
        </div>
      </div>

      {/* TAB 1: BOOK CATALOG */}
      {activeTab === 'catalog' && (
        <div className="space-y-4">
          {/* Search and Filters */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 border p-3.5 rounded-2xl ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search by title, author, or ISBN..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className={`w-full border rounded-xl pl-9 pr-3 py-1.5 text-xs outline-none ${
                  isDark
                    ? 'bg-slate-950 border-slate-700 text-white placeholder-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>

            <select
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value)}
              className={`border rounded-xl px-3 py-1.5 text-xs outline-none cursor-pointer ${
                isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            >
              <option value="All">All Categories</option>
              <option value="Language">Language & Grammar</option>
              <option value="Science">Sciences & Physics</option>
              <option value="Mathematics">Mathematics</option>
              <option value="Fiction">Literature & Fiction</option>
              <option value="Reference">Encyclopedias & Reference</option>
            </select>
          </div>

          {/* Books Table */}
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
                    <th className="px-4 py-3">Book Title & ISBN</th>
                    <th className="px-4 py-3">Author & Publisher</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Shelf</th>
                    <th className="px-4 py-3">Available Copies</th>
                    <th className="px-4 py-3 text-right">Circulation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {filteredBooks.map(b => (
                    <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 dark:text-white text-xs">{b.title}</div>
                        <div className="text-[10px] text-slate-400 font-mono">ISBN: {b.isbn}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-800 dark:text-slate-200 font-medium">{b.author}</div>
                        <div className="text-[10px] text-slate-400">{b.publisher}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[10px] font-semibold">
                          {b.category}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-sky-600 dark:text-sky-400">{b.shelfLocation}</td>
                      <td className="px-4 py-3">
                        <span className="font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                          {b.availableCopies}
                        </span>
                        <span className="text-slate-400 font-mono"> / {b.totalCopies}</span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => {
                            setSelectedBookForIssue(b);
                            setIsIssueModalOpen(true);
                          }}
                          disabled={b.availableCopies <= 0}
                          className="px-3 py-1 rounded-lg bg-sky-50 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 text-sky-700 dark:text-slate-200 text-xs font-semibold cursor-pointer border border-sky-200 dark:border-slate-700 transition-colors disabled:opacity-50"
                        >
                          Issue Book
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CIRCULATION REGISTRY */}
      {activeTab === 'circulation' && (
        <div
          className={`border rounded-2xl overflow-hidden shadow-xs ${
            isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex items-center justify-between">
            <span className="font-bold text-xs">
              Active Loans & Loan History ({circulations.length} Records)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead
                className={`border-b text-[10px] font-bold uppercase tracking-wider ${
                  isDark ? 'bg-slate-950/80 border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <tr>
                  <th className="px-4 py-3">Book Title & ISBN</th>
                  <th className="px-4 py-3">Borrower (Scholar / Staff)</th>
                  <th className="px-4 py-3">Issue Date</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {circulations.map(c => (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900 dark:text-white">{c.bookTitle}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{c.isbn}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">{c.borrowerName}</div>
                      <div className="text-[10px] text-slate-400">{c.admissionNo || c.borrowerType}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300 font-mono">{c.issueDate}</td>
                    <td className="px-4 py-3 text-amber-600 dark:text-amber-400 font-mono font-bold">{c.dueDate}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          c.status === 'Issued'
                            ? 'bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800'
                            : 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {c.status === 'Issued' && (
                        <button
                          onClick={() => handleReturnBook(c.id, c.bookId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Return Book</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ADD BOOK MODAL */}
      {isAddBookOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
          <div
            className={`border rounded-2xl w-full max-w-lg p-6 shadow-2xl max-h-[90vh] overflow-y-auto ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-sky-500" />
                <h3 className="text-base font-bold">Add Book to Library Catalog</h3>
              </div>
              <button
                onClick={() => setIsAddBookOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddBookSubmit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">ISBN Number *</label>
                  <input
                    type="text"
                    required
                    value={newIsbn}
                    onChange={e => setNewIsbn(e.target.value)}
                    className={`w-full border rounded-lg px-3 py-2 outline-none font-mono ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Category *</label>
                  <select
                    value={newCategory}
                    onChange={e => setNewCategory(e.target.value)}
                    className={`w-full border rounded-lg px-3 py-2 outline-none cursor-pointer ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  >
                    <option value="Language">Language & Grammar</option>
                    <option value="Science">Sciences & Physics</option>
                    <option value="Mathematics">Mathematics</option>
                    <option value="Fiction">Literature & Fiction</option>
                    <option value="Reference">Reference</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Book Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. NCERT Exemplar Mathematics Class 10"
                  value={newTitle}
                  onChange={e => setNewTitle(e.target.value)}
                  className={`w-full border rounded-lg px-3 py-2 outline-none font-medium ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Author Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Dr. H. C. Verma"
                    value={newAuthor}
                    onChange={e => setNewAuthor(e.target.value)}
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Publisher</label>
                  <input
                    type="text"
                    placeholder="e.g. Bharati Bhawan"
                    value={newPublisher}
                    onChange={e => setNewPublisher(e.target.value)}
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Total Copies *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={newTotalCopies}
                    onChange={e => setNewTotalCopies(Number(e.target.value))}
                    className={`w-full border rounded-lg px-3 py-2 outline-none font-mono ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Shelf Location *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Shelf M-04"
                    value={newShelf}
                    onChange={e => setNewShelf(e.target.value)}
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddBookOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer shadow-md shadow-sky-600/20"
                >
                  Add to Catalog
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ISSUE BOOK MODAL */}
      {isIssueModalOpen && selectedBookForIssue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
          <div
            className={`border rounded-2xl w-full max-w-md p-6 shadow-2xl max-h-[90vh] overflow-y-auto ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <div className="flex items-center gap-2">
                <BookMarked className="w-5 h-5 text-sky-500" />
                <h3 className="text-base font-bold">Issue Book to Scholar</h3>
              </div>
              <button
                onClick={() => setIsIssueModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleIssueBookSubmit} className="space-y-3.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="font-bold text-slate-900 dark:text-white">{selectedBookForIssue.title}</div>
                <div className="text-[11px] text-slate-500">
                  By {selectedBookForIssue.author} • Shelf: {selectedBookForIssue.shelfLocation}
                </div>
                <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-1">
                  {selectedBookForIssue.availableCopies} Copies Available in Library
                </div>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  Select Scholar (Borrower) *
                </label>
                <select
                  value={selectedStudentId}
                  onChange={e => setSelectedStudentId(e.target.value)}
                  className={`w-full border rounded-lg px-3 py-2 outline-none cursor-pointer ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  {store.students.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName} ({s.admissionNo} • {s.classGrade}-{s.section})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  Loan Duration (Days) *
                </label>
                <select
                  value={issueDays}
                  onChange={e => setIssueDays(Number(e.target.value))}
                  className={`w-full border rounded-lg px-3 py-2 outline-none cursor-pointer ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  <option value={7}>7 Days (Standard Coursework)</option>
                  <option value={14}>14 Days (Standard Two Weeks)</option>
                  <option value={21}>21 Days (Three Weeks)</option>
                  <option value={30}>30 Days (Monthly Term Loan)</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsIssueModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer shadow-md shadow-sky-600/20"
                >
                  Confirm Issue
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
