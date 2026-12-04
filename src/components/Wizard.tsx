import { useState, FormEvent } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useStore } from '../store';
import { InstitutionType } from '../types';
import { School, Building, ArrowRight, FolderOpen, Sparkles } from 'lucide-react';

interface WizardProps {
  onOpenProjects?: () => void;
  onOpenImageImport?: () => void;
}

export default function Wizard({ onOpenProjects, onOpenImageImport }: WizardProps) {
  const setInstitution = useStore((state) => state.setInstitution);

  const [type, setType] = useState<InstitutionType | null>(null);
  const [name, setName] = useState('');

  const handleNext = (e?: FormEvent) => {
    e?.preventDefault();
    if (type && name.trim()) {
      setInstitution({
        id: uuidv4(),
        name: name.trim(),
        type,
      });
    }
  };

  return (
    <div className="max-w-2xl mx-auto mt-4 sm:mt-12 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
      <form onSubmit={handleNext}>
        <div className="p-5 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
              Welcome to Timetable Studio
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {onOpenImageImport && (
                <button
                  type="button"
                  onClick={onOpenImageImport}
                  className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1.5 w-fit whitespace-nowrap"
                >
                  <Sparkles size={14} /> Import from Image
                </button>
              )}
              {onOpenProjects && (
                <button
                  type="button"
                  onClick={onOpenProjects}
                  className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:underline flex items-center gap-1.5 w-fit whitespace-nowrap"
                >
                  <FolderOpen size={14} /> Open Saved Project
                </button>
              )}
            </div>
          </div>
          <p className="text-slate-500 dark:text-slate-400 text-sm mb-8">
            Set up your institution to begin building conflict-free schedules.
          </p>

          <div className="space-y-8">
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-3">
                Select Institution Type
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => setType('School')}
                  className={`p-5 rounded-xl border text-left transition-colors flex flex-col gap-3 ${
                    type === 'School'
                      ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 text-slate-900 dark:text-slate-100'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div
                    className={`p-2.5 w-fit rounded-lg ${
                      type === 'School'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <School size={22} />
                  </div>
                  <div>
                    <h3 className="font-semibold text-base text-slate-900 dark:text-slate-100">
                      School
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Organize by Standards and Divisions
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setType('College')}
                  className={`p-5 rounded-xl border text-left transition-colors flex flex-col gap-3 ${
                    type === 'College'
                      ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 text-slate-900 dark:text-slate-100'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div
                    className={`p-2.5 w-fit rounded-lg ${
                      type === 'College'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Building size={22} />
                  </div>
                  <div>
                    <h3 className="font-semibold text-base text-slate-900 dark:text-slate-100">
                      College
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Organize by Courses and Semesters
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {type && (
              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  {type === 'School' ? 'School Name' : 'College Name'}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={`e.g. ${
                    type === 'School'
                      ? "St. Xavier's High School"
                      : 'National Institute of Technology'
                  }`}
                  className="w-full px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600 outline-none text-sm"
                  autoFocus
                />
              </div>
            )}
          </div>
        </div>

        <div className="px-6 sm:px-8 py-4 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="submit"
            disabled={!type || !name.trim()}
            className="px-6 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            Continue <ArrowRight size={17} />
          </button>
        </div>
      </form>
    </div>
  );
}
