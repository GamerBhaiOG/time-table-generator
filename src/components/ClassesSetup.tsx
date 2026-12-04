import { useState, FormEvent } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useStore } from '../store';
import { Plus, Trash2 } from 'lucide-react';

export default function ClassesSetup() {
  const {
    institution,
    classGroups,
    divisions,
    addClassGroup,
    removeClassGroup,
    addDivision,
    removeDivision,
    scheduleConfigs,
    setScheduleConfig,
  } = useStore();

  const [newGroupName, setNewGroupName] = useState('');
  const [newDivisionNames, setNewDivisionNames] = useState<Record<string, string>>({});

  const handleAddGroup = (e: FormEvent) => {
    e.preventDefault();
    if (newGroupName.trim() && institution) {
      addClassGroup({
        id: uuidv4(),
        institutionId: institution.id,
        name: newGroupName.trim(),
      });
      setNewGroupName('');
    }
  };

  const handleAddDivision = (groupId: string) => {
    const name = newDivisionNames[groupId]?.trim();
    if (name) {
      const newDivId = uuidv4();
      addDivision({
        id: newDivId,
        classGroupId: groupId,
        name,
      });

      const existingConfig = Object.values(scheduleConfigs)[0];
      const newConfig = existingConfig
        ? { ...existingConfig, divisionId: newDivId }
        : {
            divisionId: newDivId,
            workingDays: [1, 2, 3, 4, 5],
            startTime: '08:00',
            endTime: '14:00',
            slotDurationMinutes: 45,
            breaks: [{ id: '1', name: 'Recess', startTime: '11:00', durationMinutes: 30 }],
          };
      setScheduleConfig(newDivId, newConfig);

      setNewDivisionNames({ ...newDivisionNames, [groupId]: '' });
    }
  };

  const isCollege = institution?.type === 'College';

  return (
    <div className="p-4 sm:p-8">
      <div className="mb-6 sm:mb-8 max-w-2xl">
        <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 mb-1.5">
          {isCollege ? 'Courses & Semesters' : 'Standards & Divisions'}
        </h2>
        <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm">
          Create the structural hierarchy for your {isCollege ? 'college' : 'school'}. First add a{' '}
          {isCollege ? 'course/semester (e.g. IT - Sem 5)' : 'standard (e.g. Std 8)'}, then add its divisions.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8">
        <div className="lg:col-span-1">
          <form
            onSubmit={handleAddGroup}
            className="bg-slate-50 dark:bg-slate-950/60 p-5 rounded-xl border border-slate-200 dark:border-slate-800"
          >
            <h3 className="font-semibold text-slate-800 dark:text-slate-200 mb-4 text-sm">
              Add New {isCollege ? 'Semester' : 'Standard'}
            </h3>
            <div className="space-y-3">
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder={isCollege ? 'e.g. Computer Science - Sem 3' : 'e.g. Standard 10'}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-600 outline-none text-sm"
              />
              <button
                type="submit"
                disabled={!newGroupName.trim()}
                className="w-full py-2.5 bg-slate-900 dark:bg-indigo-600 text-white rounded-lg text-sm font-semibold hover:bg-slate-800 dark:hover:bg-indigo-500 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
              >
                <Plus size={16} /> Add
              </button>
            </div>
          </form>
        </div>

        <div className="lg:col-span-2 space-y-5">
          {classGroups.length === 0 ? (
            <div className="h-48 flex items-center justify-center border border-dashed border-slate-300 dark:border-slate-700 rounded-xl text-slate-400 dark:text-slate-500 text-sm">
              No {isCollege ? 'semesters' : 'standards'} added yet.
            </div>
          ) : (
            classGroups.map((group) => {
              const groupDivisions = divisions.filter((d) => d.classGroupId === group.id);

              return (
                <div
                  key={group.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900"
                >
                  <div className="bg-slate-50 dark:bg-slate-950/60 px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-sm sm:text-base truncate min-w-0">
                      {group.name}
                    </h3>
                    <button
                      type="button"
                      onClick={() => removeClassGroup(group.id)}
                      className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors p-1 shrink-0"
                      title="Delete"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  <div className="p-4 sm:p-5">
                    <div className="flex flex-wrap gap-2 mb-4">
                      {groupDivisions.map((div) => (
                        <div
                          key={div.id}
                          className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium border border-slate-200 dark:border-slate-700 max-w-full"
                        >
                          <span className="truncate">Division {div.name}</span>
                          <button
                            type="button"
                            onClick={() => removeDivision(div.id)}
                            className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors shrink-0"
                            aria-label={`Delete Division ${div.name}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                      {groupDivisions.length === 0 && (
                        <span className="text-xs text-slate-400 dark:text-slate-500">
                          No divisions yet. Add one below.
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 w-full sm:max-w-sm">
                      <input
                        type="text"
                        value={newDivisionNames[group.id] || ''}
                        onChange={(e) =>
                          setNewDivisionNames({ ...newDivisionNames, [group.id]: e.target.value })
                        }
                        placeholder="New Division (e.g. A)"
                        className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-600 outline-none text-sm"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddDivision(group.id);
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => handleAddDivision(group.id)}
                        disabled={!(newDivisionNames[group.id] || '').trim()}
                        className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg text-sm font-medium hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
