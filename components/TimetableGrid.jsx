
'use client';

import { useMemo, useState } from 'react';
import {
  Clock,
  Coffee,
  Utensils,
  Droplet,
  Users,
  Plus,
  Minus,
  CheckSquare,
  Square,
  X,
} from 'lucide-react';

import TimetableCellPicker from './TimetableCellPicker';

const dayNames = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
};

const iconForBreak = (label = '') => {
  if (/lunch/i.test(label)) return Utensils;
  if (/water/i.test(label)) return Droplet;
  if (/break/i.test(label)) return Coffee;
  return Clock;
};

export default function TimetableGrid({
  timetable,
  assignments = [],
  onGridChange,
  isReadOnly = false,
  onPeriodChange,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerCell, setPickerCell] = useState(null);

  const [addingPeriod, setAddingPeriod] = useState(false);
  const [periodError, setPeriodError] = useState('');
  const [newPeriod, setNewPeriod] = useState({
    label: '',
    start_time: '',
    end_time: '',
  });

  const [bulkMode, setBulkMode] = useState(false);
  const [selectedCells, setSelectedCells] = useState([]);

  // Keep Hook calls unconditional to follow React Hook rules.
  const periods = timetable?.periods || [];
  const days = timetable?.days || [];

  const slotLookup = useMemo(() => {
    const lookup = new Map();

    for (const day of days) {
      for (const slot of day.slots || []) {
        lookup.set(
          `${Number(day.day_of_week)}::${Number(slot.period_no)}`,
          slot
        );
      }
    }

    return lookup;
  }, [days]);

  if (
    !timetable ||
    !Array.isArray(timetable.periods) ||
    !Array.isArray(timetable.days)
  ) {
    return null;
  }

  const getCellKey = (dayOfWeek, periodNo) =>
    `${Number(dayOfWeek)}::${Number(periodNo)}`;

  const clearSelection = () => {
    setSelectedCells([]);
  };

  const toggleBulkMode = () => {
    setBulkMode((previous) => !previous);
    clearSelection();
    setPickerOpen(false);
    setPickerCell(null);
  };

  const toggleCellSelection = (dayOfWeek, periodNo) => {
    const key = getCellKey(dayOfWeek, periodNo);

    setSelectedCells((previous) =>
      previous.includes(key)
        ? previous.filter((item) => item !== key)
        : [...previous, key]
    );
  };

  const openPicker = (dayOfWeek, periodNo) => {
    if (isReadOnly) return;

    if (bulkMode) {
      toggleCellSelection(dayOfWeek, periodNo);
      return;
    }

    const current =
      slotLookup.get(getCellKey(dayOfWeek, periodNo)) || null;

    setPickerCell({
      day_of_week: Number(dayOfWeek),
      period_no: Number(periodNo),
      current,
      bulk: false,
    });

    setPickerOpen(true);
  };

  const openBulkPicker = () => {
    if (selectedCells.length === 0) {
      alert('Please select at least one timetable cell.');
      return;
    }

    const firstCell = selectedCells[0].split('::').map(Number);

    const firstCurrent =
      slotLookup.get(getCellKey(firstCell[0], firstCell[1])) || null;

    setPickerCell({
      day_of_week: firstCell[0],
      period_no: firstCell[1],
      current: firstCurrent,
      bulk: true,
    });

    setPickerOpen(true);
  };

  // Apply one assignment to one cell or multiple selected cells.
  const handlePickerSave = (
    subjectName,
    teacherId,
    activityType
  ) => {
    if (!pickerCell) return;

    const targetCells = pickerCell.bulk
      ? selectedCells
      : [
          getCellKey(
            pickerCell.day_of_week,
            pickerCell.period_no
          ),
        ];

    const newDays = days.map((day) => {
      const dayNumber = Number(day.day_of_week);

      const affectedPeriods = new Set(
        targetCells
          .map((key) => key.split('::').map(Number))
          .filter(([selectedDay]) => selectedDay === dayNumber)
          .map(([, selectedPeriod]) => selectedPeriod)
      );

      if (affectedPeriods.size === 0) {
        return day;
      }

      let newSlots = [...(day.slots || [])];

      for (const periodNo of affectedPeriods) {
        const existingIndex = newSlots.findIndex(
          (slot) => Number(slot.period_no) === periodNo
        );

        // Remove assignment when subjectName is empty.
        if (!subjectName) {
          newSlots = newSlots.filter(
            (slot) => Number(slot.period_no) !== periodNo
          );
          continue;
        }

        const updatedSlot = {
          period_no: periodNo,
          subject_name: subjectName,
          teacher_id: teacherId,
          activity_type: activityType || null,
        };

        if (existingIndex >= 0) {
          newSlots[existingIndex] = {
            ...newSlots[existingIndex],
            ...updatedSlot,
          };
        } else {
          newSlots.push(updatedSlot);
        }
      }

      return {
        ...day,
        slots: newSlots,
      };
    });

    onGridChange({
      ...timetable,
      days: newDays,
    });

    setPickerOpen(false);
    setPickerCell(null);
    clearSelection();
  };

 const handleAddPeriod = () => {
  if (
    !newPeriod.label.trim() ||
    !newPeriod.start_time ||
    !newPeriod.end_time
  ) {
    setPeriodError('Please enter period label, start time and end time.');
    return;
  }

  if (newPeriod.start_time >= newPeriod.end_time) {
    setPeriodError('End time must be later than start time.');
    return;
  }

  setPeriodError('');

  onPeriodChange('add', newPeriod);

  setAddingPeriod(false);
  setNewPeriod({
    label: '',
    start_time: '',
    end_time: '',
  });
};

  const handleDeletePeriod = (periodId, periodNo) => {
    const hasData = days.some((day) =>
      (day.slots || []).some(
        (slot) => Number(slot.period_no) === Number(periodNo)
      )
    );

    if (hasData) {
      alert(
        'You must clear all classes for this period before deleting it.'
      );
      return;
    }

    if (!periodId) {
      alert('Period ID is missing. Cannot delete this period.');
      return;
    }

    onPeriodChange('delete', { periodId });
  };

  return (
    <>
      <div className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse">
            <thead>
              <tr className="bg-white/10">
                <th className="px-3 py-3 text-left text-white text-xs font-medium w-40">
                  Period
                </th>

                {[1, 2, 3, 4, 5, 6].map((dow) => (
                  <th
                    key={dow}
                    className="px-3 py-3 text-left text-white text-xs font-medium"
                  >
                    {dayNames[dow]}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {periods.map((period) => {
                const BreakIcon = !period.is_teaching
                  ? iconForBreak(period.label)
                  : null;

                return (
                  <tr
                    key={period.period_no}
                    className={
                      period.is_teaching
                        ? 'border-t border-white/10'
                        : 'border-t border-white/10 bg-white/5'
                    }
                  >
                    <td className="px-3 py-2 text-xs align-top relative group">
                      <div className="flex items-start gap-2">
                        {BreakIcon && (
                          <BreakIcon
                            size={14}
                            className="text-white/40 mt-0.5 flex-shrink-0"
                          />
                        )}

                        <div>
                          <p
                            className={`font-medium ${
                              period.is_teaching
                                ? 'text-white'
                                : 'text-white/60'
                            }`}
                          >
                            {period.label}
                          </p>

                          <p className="text-white/40 text-[10px]">
                            {period.start_time}–{period.end_time}
                          </p>
                        </div>
                      </div>

                      {!isReadOnly && period.is_teaching && (
                        <button
                          type="button"
                          onClick={() =>
                            handleDeletePeriod(
                              period.period_id,
                              period.period_no
                            )
                          }
                          title="Delete period"
                          className="absolute right-1 top-1/2 -translate-y-1/2 p-1 bg-red-500/10 text-red-400 opacity-0 group-hover:opacity-100 transition rounded hover:bg-red-500/20"
                        >
                          <Minus size={12} />
                        </button>
                      )}
                    </td>

                    {!period.is_teaching ? (
                      <td
                        colSpan={6}
                        className="px-3 py-2 text-center text-xs text-white/40 italic"
                      >
                        {period.label}
                      </td>
                    ) : (
                      [1, 2, 3, 4, 5, 6].map((dow) => {
                        const cellKey = getCellKey(
                          dow,
                          period.period_no
                        );

                        const slot = slotLookup.get(cellKey);
                        const isSelected =
                          selectedCells.includes(cellKey);

                      const assignedTeacher = assignments.find(
  (item) =>
    String(item.teacher_id) === String(slot?.teacher_id) &&
    item.subject_name?.trim().toLowerCase() ===
      slot?.subject_name?.trim().toLowerCase()
);

const subtext = slot?.activity_type
  ? ''
  : isReadOnly
    ? `${slot?.class_name || ''} ${slot?.section || ''}`.trim()
    : slot?.teacher_name ||
      assignedTeacher?.teacher_name ||
      '';

                        return (
                          <td
                            key={dow}
                            className="px-2 py-2 align-top"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                openPicker(dow, period.period_no)
                              }
                              disabled={isReadOnly && !slot}
                              className={`w-full text-left px-2 py-1.5 rounded text-xs transition min-h-[48px]
                                ${
                                  isSelected
                                    ? 'bg-amber-500/30 border-2 border-amber-400 text-white'
                                    : slot
                                      ? slot.activity_type
                                        ? 'bg-purple-500/20 border border-purple-500/40 text-white'
                                        : 'bg-blue-500/20 border border-blue-500/40 text-white'
                                      : 'bg-white/5 border border-white/10 text-white/40 hover:bg-white/10'
                                }
                                ${
                                  isReadOnly
                                    ? 'cursor-default'
                                    : 'hover:opacity-80'
                                }`}
                            >
                              {slot ? (
                                <div>
                                  <div className="font-medium truncate">
                                    {slot.subject_name}
                                  </div>

                                  {subtext && (
                                    <div className="text-[10px] text-white/60 truncate flex items-center gap-1">
                                      <Users size={9} />
                                      {subtext}
                                    </div>
                                  )}

                                  {bulkMode && (
                                    <div className="mt-1 text-[10px] text-amber-300">
                                      {isSelected
                                        ? 'Selected'
                                        : 'Click to select'}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div className="flex items-center gap-1">
                                  {bulkMode ? (
                                    <>
                                      {isSelected ? (
                                        <CheckSquare size={13} />
                                      ) : (
                                        <Square size={13} />
                                      )}

                                      <span>
                                        {isSelected
                                          ? 'Selected'
                                          : 'Select'}
                                      </span>
                                    </>
                                  ) : (
                                    !isReadOnly && '+ add'
                                  )}
                                </div>
                              )}
                            </button>
                          </td>
                        );
                      })
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {!isReadOnly && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-white/50">
              {bulkMode
                ? 'Select multiple teaching cells, then assign one subject and teacher.'
                : 'Click any teaching cell to assign a subject or activity.'}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleBulkMode}
                className={`px-4 py-2 rounded-lg font-semibold text-sm flex items-center gap-2 transition ${
                  bulkMode
                    ? 'bg-amber-500 text-gray-950 hover:bg-amber-400'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {bulkMode ? (
                  <>
                    <X size={16} />
                    Exit Bulk Mode
                  </>
                ) : (
                  <>
                    <CheckSquare size={16} />
                    Bulk Selection Mode
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setAddingPeriod(true)}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold text-sm flex items-center gap-2 hover:bg-blue-700 transition"
              >
                <Plus size={16} />
                Add Period
              </button>
            </div>
          </div>

          {bulkMode && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
              <div className="text-sm text-amber-200">
                <strong>{selectedCells.length}</strong> cells selected
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={clearSelection}
                  disabled={selectedCells.length === 0}
                  className="px-3 py-2 rounded-lg text-sm bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
                >
                  Clear Selection
                </button>

                <button
                  type="button"
                  onClick={openBulkPicker}
                  disabled={selectedCells.length === 0}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-amber-500 text-gray-950 hover:bg-amber-400 disabled:opacity-40"
                >
                  Assign to Selected Cells
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {addingPeriod && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-gray-900 rounded-2xl p-6 w-full max-w-sm border border-white/10">
            <h3 className="text-lg font-semibold text-white mb-4">
              Add New Period
            </h3>

            <div className="space-y-4">
              <div>
                <label className="block text-sm text-white/70 mb-1">
                  Label (e.g., 9th Period)
                </label>

                <input
                  type="text"
                  value={newPeriod.label}
                 onChange={(event) => {
                 setNewPeriod({
                 ...newPeriod,
                 label: event.target.value,
                });
                  setPeriodError('');
                }}
                  className="w-full px-3 py-2 bg-white/10 border border-white/20 rounded-lg text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-sm text-white/70 mb-1">
                    Start Time
                  </label>

                  <input
                    type="time"
                    value={newPeriod.start_time}
                  onChange={(event) => {
                  setNewPeriod({
                ...newPeriod,
                start_time: event.target.value,
                });
              setPeriodError('');
              }}
                    className="w-full px-3 py-2 bg-white/10 border border-white/20 rounded-lg text-white"
                  />
                </div>

            <div>
  <label className="block text-sm text-white/70 mb-1">
    End Time
  </label>

  <input
    type="time"
    value={newPeriod.end_time}
    onChange={(event) => {
      setNewPeriod({
        ...newPeriod,
        end_time: event.target.value,
      });
      setPeriodError('');
    }}
    className="w-full px-3 py-2 bg-white/10 border border-white/20 rounded-lg text-white"
  />
</div>
              </div>
            </div>
            {periodError && (
  <p className="text-sm text-red-400">
    {periodError}
  </p>
)}

            <div className="flex gap-2 mt-6">
              <button
                type="button"
                onClick={() => {
  setAddingPeriod(false);
  setPeriodError('');
}}
                className="flex-1 py-2 bg-white/10 text-white rounded-lg hover:bg-white/20"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleAddPeriod}
                className="flex-1 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                Add
              </button>
            </div>
          </div>
        </div>
      )}

      {pickerOpen && pickerCell && (
        <TimetableCellPicker
          isOpen={pickerOpen}
          cell={pickerCell}
          assignments={assignments}
          onSave={handlePickerSave}
          onCancel={() => {
            setPickerOpen(false);
            setPickerCell(null);
          }}
        />
      )}
    </>
  );
}
