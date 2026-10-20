import React, { useState } from 'react';
import { X, Plus, Trash2, BookOpen, Layers, Check } from 'lucide-react';
import { BoardQuestionPaper, BoardExamSection, BoardExamQuestion } from '../types';

interface BoardPaperEditorModalProps {
  paper: BoardQuestionPaper | null;
  onSave: (paper: BoardQuestionPaper) => void;
  onClose: () => void;
  academicYear: string;
}

export const BoardPaperEditorModal: React.FC<BoardPaperEditorModalProps> = ({
  paper,
  onSave,
  onClose,
  academicYear
}) => {
  const [formData, setFormData] = useState<BoardQuestionPaper>(() => {
    if (paper) return JSON.parse(JSON.stringify(paper));
    return {
      id: `qp-${Date.now()}`,
      title: 'Mid-Term Board Examination 2026',
      subject: 'Mathematics (Standard)',
      subjectCode: '041 / CBSE',
      classGrade: 'Grade 10',
      academicYear: academicYear || '2026-2027',
      durationMinutes: 180,
      maxMarks: 80,
      generalInstructions: [
        'All questions are compulsory.',
        'Section A comprises Objective / Multiple Choice Questions (1 Mark each).',
        'Section B comprises Short Answer Questions (2 Marks each).',
        'Section C comprises Long Answer Questions (3-5 Marks each).',
        'Use of calculators is strictly prohibited.'
      ],
      sections: [
        {
          id: 'sec-1',
          title: 'SECTION A - Objective & Multiple Choice',
          instructions: 'Questions 1 to 5 carry 1 mark each.',
          totalMarks: 5,
          questions: [
            {
              id: 'q1',
              questionNumber: 1,
              questionText: 'Which of the following is a prime number?',
              marks: 1,
              type: 'MCQ',
              options: ['(A) 9', '(B) 15', '(C) 29', '(D) 33']
            }
          ]
        }
      ],
      createdAt: new Date().toISOString().split('T')[0]
    };
  });

  const [activeInstruction, setActiveInstruction] = useState('');

  const handleAddInstruction = () => {
    if (!activeInstruction.trim()) return;
    setFormData(prev => ({
      ...prev,
      generalInstructions: [...prev.generalInstructions, activeInstruction.trim()]
    }));
    setActiveInstruction('');
  };

  const handleRemoveInstruction = (index: number) => {
    setFormData(prev => ({
      ...prev,
      generalInstructions: prev.generalInstructions.filter((_, i) => i !== index)
    }));
  };

  const handleAddSection = () => {
    const newSection: BoardExamSection = {
      id: `sec-${Date.now()}`,
      title: `SECTION ${String.fromCharCode(65 + formData.sections.length)} - New Section`,
      instructions: 'Answer all questions in this section.',
      totalMarks: 10,
      questions: [
        {
          id: `q-${Date.now()}`,
          questionNumber: formData.sections.reduce((acc, s) => acc + s.questions.length, 0) + 1,
          questionText: 'Enter question text here...',
          marks: 2,
          type: 'Short Answer'
        }
      ]
    };
    setFormData(prev => ({
      ...prev,
      sections: [...prev.sections, newSection]
    }));
  };

  const handleRemoveSection = (secId: string) => {
    if (formData.sections.length <= 1) {
      alert('A question paper must have at least one section.');
      return;
    }
    setFormData(prev => ({
      ...prev,
      sections: prev.sections.filter(s => s.id !== secId)
    }));
  };

  const handleAddQuestion = (secId: string) => {
    setFormData(prev => {
      const allQCount = prev.sections.reduce((acc, s) => acc + s.questions.length, 0);
      return {
        ...prev,
        sections: prev.sections.map(s => {
          if (s.id !== secId) return s;
          const newQ: BoardExamQuestion = {
            id: `q-${Date.now()}`,
            questionNumber: allQCount + 1,
            questionText: '',
            marks: 2,
            type: 'Short Answer'
          };
          return {
            ...s,
            questions: [...s.questions, newQ]
          };
        })
      };
    });
  };

  const handleRemoveQuestion = (secId: string, qId: string) => {
    setFormData(prev => ({
      ...prev,
      sections: prev.sections.map(s => {
        if (s.id !== secId) return s;
        return {
          ...s,
          questions: s.questions.filter(q => q.id !== qId)
        };
      })
    }));
  };

  const handleUpdateQuestion = (secId: string, qId: string, updates: Partial<BoardExamQuestion>) => {
    setFormData(prev => ({
      ...prev,
      sections: prev.sections.map(s => {
        if (s.id !== secId) return s;
        return {
          ...s,
          questions: s.questions.map(q => (q.id === qId ? { ...q, ...updates } : q))
        };
      })
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim() || !formData.subject.trim()) {
      alert('Please enter paper title and subject.');
      return;
    }
    onSave(formData);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/10 dark:bg-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center font-bold">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {paper ? 'Modify Board Examination Paper' : 'Prepare New Board Question Paper'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Author and organize question blueprints, instructions, section marks, and question formats.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
          {/* Basic Paper Parameters */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <div className="md:col-span-2 space-y-1">
              <label className="font-bold text-slate-700 dark:text-slate-300">Examination Paper Title</label>
              <input
                type="text"
                required
                value={formData.title}
                onChange={e => setFormData(p => ({ ...p, title: e.target.value }))}
                placeholder="e.g. CBSE Class X Pre-Board Examination 2026 - Mathematics Standard"
                className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold focus:ring-2 focus:ring-sky-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="font-bold text-slate-700 dark:text-slate-300">Target Class</label>
              <select
                value={formData.classGrade}
                onChange={e => setFormData(p => ({ ...p, classGrade: e.target.value }))}
                className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold focus:outline-none"
              >
                <option value="Grade 10">Grade 10</option>
                <option value="Grade 9">Grade 9</option>
                <option value="Grade 8">Grade 8</option>
                <option value="Grade 7">Grade 7</option>
                <option value="Grade 6">Grade 6</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-bold text-slate-700 dark:text-slate-300">Subject Name</label>
              <input
                type="text"
                required
                value={formData.subject}
                onChange={e => setFormData(p => ({ ...p, subject: e.target.value }))}
                placeholder="Mathematics (Standard)"
                className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="font-bold text-slate-700 dark:text-slate-300">Subject / Board Code</label>
              <input
                type="text"
                value={formData.subjectCode}
                onChange={e => setFormData(p => ({ ...p, subjectCode: e.target.value }))}
                placeholder="041 / CBSE"
                className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-bold text-slate-700 dark:text-slate-300">Max Marks</label>
                <input
                  type="number"
                  min={10}
                  max={200}
                  value={formData.maxMarks}
                  onChange={e => setFormData(p => ({ ...p, maxMarks: Number(e.target.value) || 80 }))}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="font-bold text-slate-700 dark:text-slate-300">Duration (Min)</label>
                <input
                  type="number"
                  min={30}
                  max={300}
                  value={formData.durationMinutes}
                  onChange={e => setFormData(p => ({ ...p, durationMinutes: Number(e.target.value) || 180 }))}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* General Instructions */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>General Examination Instructions</span>
                <span className="text-[10px] text-slate-400 font-normal">({formData.generalInstructions.length} rules)</span>
              </label>
            </div>

            <div className="space-y-1.5">
              {formData.generalInstructions.map((inst, idx) => (
                <div key={idx} className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/40 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="font-mono text-slate-400 font-bold">{idx + 1}.</span>
                  <span className="flex-1 text-slate-700 dark:text-slate-300">{inst}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveInstruction(idx)}
                    className="text-slate-400 hover:text-rose-500 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={activeInstruction}
                onChange={e => setActiveInstruction(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddInstruction();
                  }
                }}
                placeholder="Add custom rule or instruction (e.g. All diagrams must be drawn in pencil)..."
                className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddInstruction}
                className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 font-bold cursor-pointer transition-all flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>

          {/* Paper Sections & Questions */}
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <h4 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-sky-500" />
                <span>Paper Blueprint: Sections & Question Items</span>
              </h4>
              <button
                type="button"
                onClick={handleAddSection}
                className="px-3 py-1.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 text-sky-600 dark:text-sky-400 font-bold cursor-pointer transition-all flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Section</span>
              </button>
            </div>

            {formData.sections.map((sec, secIdx) => (
              <div key={sec.id} className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 bg-slate-50/50 dark:bg-slate-900/50 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={sec.title}
                      onChange={e => {
                        const val = e.target.value;
                        setFormData(p => ({
                          ...p,
                          sections: p.sections.map(s => (s.id === sec.id ? { ...s, title: val } : s))
                        }));
                      }}
                      className="md:col-span-2 font-bold px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      placeholder="Section Title"
                    />
                    <input
                      type="text"
                      value={sec.instructions}
                      onChange={e => {
                        const val = e.target.value;
                        setFormData(p => ({
                          ...p,
                          sections: p.sections.map(s => (s.id === sec.id ? { ...s, instructions: val } : s))
                        }));
                      }}
                      className="text-xs px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      placeholder="Instructions for this section"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveSection(sec.id)}
                    className="p-2 text-slate-400 hover:text-rose-500 cursor-pointer"
                    title="Remove Section"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Questions List */}
                <div className="space-y-2.5 pl-2">
                  {sec.questions.map((q, qIdx) => (
                    <div key={q.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 rounded-xl space-y-2">
                      <div className="flex items-start gap-2">
                        <span className="font-mono font-bold text-sky-600 dark:text-sky-400 py-1.5">
                          Q{q.questionNumber || qIdx + 1}.
                        </span>
                        <textarea
                          rows={2}
                          value={q.questionText}
                          onChange={e => handleUpdateQuestion(sec.id, q.id, { questionText: e.target.value })}
                          placeholder="Type examination question problem or problem statement..."
                          className="flex-1 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none text-xs"
                        />
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={q.marks}
                            onChange={e => handleUpdateQuestion(sec.id, q.id, { marks: Number(e.target.value) || 1 })}
                            className="w-14 px-2 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-center font-mono font-bold text-slate-900 dark:text-white"
                            title="Marks"
                          />
                          <span className="text-[10px] text-slate-400 font-bold">Marks</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveQuestion(sec.id, q.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => handleAddQuestion(sec.id)}
                    className="px-3 py-1.5 rounded-xl border border-dashed border-sky-300 dark:border-sky-800 hover:bg-sky-50 dark:hover:bg-sky-950/40 text-sky-600 dark:text-sky-400 font-bold text-xs cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Question to {sec.title.split('-')[0]}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Footer Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer transition-all shadow-md shadow-sky-600/20 flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>{paper ? 'Save Changes' : 'Create Question Paper'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
