import { useState, useEffect } from 'react';
import ClassesSetup from './ClassesSetup';
import SubjectsSetup from './SubjectsSetup';
import ScheduleSetup from './ScheduleSetup';
import TimetableViewer from './TimetableViewer';
import CompareView from './CompareView';
import { BookOpen, Calendar, Clock, GitCompare, Users, Sparkles } from 'lucide-react';

type Tab = 'classes' | 'subjects' | 'schedule' | 'timetables' | 'compare';

interface DashboardProps {
  onOpenImageImport?: () => void;
  requestedDiv?: { id: string; nonce: number } | null;
}

export default function Dashboard({ onOpenImageImport, requestedDiv }: DashboardProps) {
  const [activeTab, setActiveTab] = useState<Tab>('classes');

  useEffect(() => {
    if (requestedDiv?.id) {
      setActiveTab('timetables');
    }
  }, [requestedDiv]);

  const tabs = [
    { id: 'classes', label: 'Classes & Divisions', icon: Users },
    { id: 'schedule', label: 'Time Configuration', icon: Clock },
    { id: 'subjects', label: 'Subjects', icon: BookOpen },
    { id: 'timetables', label: 'Timetables', icon: Calendar },
    { id: 'compare', label: 'Compare', icon: GitCompare },
  ] as const;

  return (
    <div className="space-y-4 sm:space-y-5 print:space-y-0">
      <div className="bg-white dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-3 lg:flex lg:items-center gap-1.5 hide-print">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center justify-center lg:justify-start gap-2 px-3 sm:px-4 lg:px-5 py-2.5 rounded-lg text-xs sm:text-sm font-medium transition-colors min-w-0 ${
              activeTab === tab.id
                ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <tab.icon size={15} className="shrink-0" />
            <span className="truncate">{tab.label}</span>
          </button>
        ))}

        {onOpenImageImport && (
          <button
            type="button"
            onClick={onOpenImageImport}
            className="lg:ml-auto flex items-center justify-center lg:justify-start gap-1.5 px-3 py-2.5 rounded-lg text-xs sm:text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/80 transition-colors min-w-0"
          >
            <Sparkles size={15} className="shrink-0" />
            <span className="truncate">Import from Image</span>
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 min-h-[420px] sm:min-h-[620px] overflow-hidden print:border-none print:shadow-none print:min-h-0 print:overflow-visible print:bg-transparent">
        {activeTab === 'classes' && <ClassesSetup />}
        {activeTab === 'subjects' && <SubjectsSetup />}
        {activeTab === 'schedule' && <ScheduleSetup />}
        {activeTab === 'timetables' && <TimetableViewer requestedDivId={requestedDiv?.id} />}
        {activeTab === 'compare' && <CompareView />}
      </div>
    </div>
  );
}
