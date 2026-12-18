import React, { useState, useMemo } from "react";
import type {
  Subject,
  Section,
  Profile,
  Room,
  TeacherSubjectLoad,
  ScheduleEntry,
  TimeSlot,
  TimeSlotOverride,
} from "../../types";
import {
  createTeacherLoad,
  updateTeacherLoad,
  findOrCreateRoomByNumber,
} from "../../services/timetableService";
import { BookOpen, X, Check, Edit2 } from "lucide-react";

interface AssignLoadModalProps {
  isOpen: boolean;
  onClose: () => void;
  termId: string;
  teachers: Profile[];
  subjects: Subject[];
  sections: Section[];
  rooms: Room[];
  existingEntries?: ScheduleEntry[];
  timeSlots?: TimeSlot[];
  timeSlotOverrides?: TimeSlotOverride[];
  preselectedTeacherId?: string;
  preselectedSubjectId?: string;
  preselectedSectionId?: string;
  editingLoad?: TeacherSubjectLoad | null;
  onLoadCreated: (newLoad: TeacherSubjectLoad) => void;
  onLoadsCreated?: (newLoads: TeacherSubjectLoad[]) => void;
  onLoadUpdated?: (
    updatedLoad: TeacherSubjectLoad,
    updatedEntries?: ScheduleEntry[]
  ) => void;
  onRoomCreated?: (newRoom: Room) => void;
}

function inferDefaultSessionMinutes(gradeLevel: number, weeklyMinutes: number): number {
  const cap = gradeLevel >= 11 ? 60 : 50;
  if (weeklyMinutes > 0 && weeklyMinutes < cap) return weeklyMinutes;
  if (gradeLevel >= 11) return 60;
  if (weeklyMinutes > 0 && weeklyMinutes % 60 === 0) return 60;
  if (weeklyMinutes > 0 && weeklyMinutes % 50 === 0) return 50;
  return 50;
}

function pickBestSectionForSubject(subj: Subject | undefined, sections: Section[]): Section | null {
  if (!sections.length) return null;
  if (!subj) return sections[0] || null;
  const sameGrade = sections.filter((s) => s.grade_level === subj.grade_level);
  if (sameGrade.length === 0) return sections[0] || null;
  const subTrack = (subj.track_strand || "").toUpperCase();
  const subCode = (subj.subject_code || "").toUpperCase();
  const matchedTrack = sameGrade.find((s) => {
    const secName = s.section_name.toUpperCase();
    if (subCode.includes("ICT") && secName.includes("ICT")) return true;
    if (subTrack.includes("HUMSS") && secName.includes("HUMSS")) return true;
    if (subTrack.includes("TECHPRO") && secName.includes("TECHPRO")) return true;
    if (subTrack.includes("ICT") && !subTrack.includes("TECHPRO") && secName === "ICT") return true;
    if (subTrack.includes("ACADEMIC") && (s.track_strand || "").toUpperCase().includes("ACADEMIC")) {
      return true;
    }
    return false;
  });
  return matchedTrack || sameGrade[0] || null;
}

export const AssignLoadModal: React.FC<AssignLoadModalProps> = ({
  isOpen,
  onClose,
  termId,
  teachers,
  subjects,
  sections,
  rooms,
  existingEntries = [],
  timeSlots = [],
  timeSlotOverrides = [],
  preselectedTeacherId,
  preselectedSubjectId,
  preselectedSectionId,
  editingLoad = null,
  onLoadCreated,
  onLoadsCreated,
  onLoadUpdated,
  onRoomCreated,
}) => {
  const isEditing = Boolean(editingLoad);

  const [teacherId, setTeacherId] = useState<string>("");
  const [subjectId, setSubjectId] = useState<string>("");
  const [sectionId, setSectionId] = useState<string>("");
  const [selectedSectionIds, setSelectedSectionIds] = useState<string[]>([]);
  const [roomId, setRoomId] = useState<string>("");
  const [isCustomRoom, setIsCustomRoom] = useState<boolean>(false);
  const [customRoomNumber, setCustomRoomNumber] = useState<string>("");
  const [hasManualRoomEdit, setHasManualRoomEdit] = useState<boolean>(false);
  const [teachingMinutes, setTeachingMinutes] = useState<number>(240);
  const [sessionMinutes, setSessionMinutes] = useState<number>(60);
  const [hasManualSessionEdit, setHasManualSessionEdit] = useState<boolean>(false);
  const [ancillaryMinutes, setAncillaryMinutes] = useState<number>(0);
  const [hasManualAncillaryEdit, setHasManualAncillaryEdit] = useState<boolean>(false);
  const [ancillaryDescription, setAncillaryDescription] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const selectedSection = useMemo(() => {
    return sections.find((s) => s.id === sectionId) || null;
  }, [sections, sectionId]);

  const defaultSectionRoom = useMemo(() => {
    if (!selectedSection?.room_id) return selectedSection?.room || null;
    return rooms.find((r) => r.id === selectedSection.room_id) || selectedSection.room || null;
  }, [selectedSection, rooms]);

  const matchedCustomRoom = useMemo(() => {
    const cleaned = customRoomNumber.trim().toUpperCase();
    if (!cleaned) return null;
    return rooms.find((r) => r.room_number.trim().toUpperCase() === cleaned) || null;
  }, [customRoomNumber, rooms]);

  const linkedPlotCount = useMemo(() => {
    if (!editingLoad) return 0;
    return existingEntries.filter((e) => e.load_id === editingLoad.id).length;
  }, [editingLoad, existingEntries]);

  const selectableSubjects = useMemo(() => {
    if (!editingLoad?.subject || subjects.some((s) => s.id === editingLoad.subject_id)) {
      return subjects;
    }
    return [editingLoad.subject, ...subjects];
  }, [subjects, editingLoad]);

  React.useEffect(() => {
    if (!isOpen) return;

    setErrorMessage(null);
    setIsCustomRoom(false);
    setCustomRoomNumber("");

    if (editingLoad) {
      setTeacherId(editingLoad.teacher_id || "");
      setSubjectId(editingLoad.subject_id);
      setSectionId(editingLoad.section_id);
      setSelectedSectionIds([editingLoad.section_id]);
      setTeachingMinutes(
        editingLoad.target_minutes_weekly || editingLoad.teaching_minutes_weekly || 240
      );
      const initialSecGrade =
        sections.find((s) => s.id === editingLoad.section_id)?.grade_level ??
        editingLoad.section?.grade_level ??
        11;
      const defaultDuration = initialSecGrade <= 10 ? 50 : 60;
      setSessionMinutes(editingLoad.session_minutes || defaultDuration);
      setHasManualSessionEdit(Boolean(editingLoad.session_minutes && editingLoad.session_minutes !== defaultDuration));
      setAncillaryMinutes(editingLoad.ancillary_minutes_weekly || 0);
      setHasManualAncillaryEdit(Boolean(editingLoad.ancillary_minutes_weekly));
      setAncillaryDescription(editingLoad.ancillary_description || "");

      const entrySec =
        sections.find((s) => s.id === editingLoad.section_id) || editingLoad.section || null;
      const linkedEntryRoomId =
        existingEntries.find((e) => e.load_id === editingLoad.id && e.room_id)?.room_id || "";
      const initialRoomId =
        editingLoad.room_id || linkedEntryRoomId || entrySec?.room_id || "";
      setRoomId(initialRoomId);
      setHasManualRoomEdit(
        Boolean(initialRoomId && initialRoomId !== (entrySec?.room_id || ""))
      );
    } else {
      const defaultTeacher =
        preselectedTeacherId !== undefined
          ? preselectedTeacherId
          : teachers[0]?.id || "";
      const defaultSubject =
        (preselectedSubjectId ? subjects.find((s) => s.id === preselectedSubjectId) : undefined) ||
        subjects[0];
      const defaultSecObj =
        (preselectedSectionId ? sections.find((s) => s.id === preselectedSectionId) : undefined) ||
        pickBestSectionForSubject(defaultSubject, sections);
      setTeacherId(defaultTeacher);
      setSubjectId(defaultSubject?.id || "");
      setSectionId(defaultSecObj?.id || "");
      setSelectedSectionIds(defaultSecObj?.id ? [defaultSecObj.id] : []);
      setRoomId(defaultSecObj?.room_id || "");
      setHasManualRoomEdit(false);
      setTeachingMinutes(defaultSubject?.minutes_per_week || 240);
      const defaultGrade = defaultSecObj?.grade_level ?? defaultSubject?.grade_level ?? 11;
      setSessionMinutes(
        inferDefaultSessionMinutes(defaultGrade, defaultSubject?.minutes_per_week || 240)
      );
      setHasManualSessionEdit(false);
      setAncillaryMinutes(0);
      setHasManualAncillaryEdit(false);
      setAncillaryDescription("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingLoad, preselectedTeacherId, preselectedSubjectId, preselectedSectionId]);

  // Keep room synced to the chosen section's default room unless admin explicitly selects/types another room
  React.useEffect(() => {
    if (!isOpen || hasManualRoomEdit || isCustomRoom) return;
    setRoomId(selectedSection?.room_id || "");
  }, [isOpen, hasManualRoomEdit, isCustomRoom, selectedSection?.id, selectedSection?.room_id]);

  // Keep session duration synced to grade & subject weekly target (50m/60m JHS, 60m SHS) unless manually edited
  React.useEffect(() => {
    if (!isOpen || hasManualSessionEdit || !selectedSection) return;
    setSessionMinutes(inferDefaultSessionMinutes(selectedSection.grade_level, teachingMinutes));
  }, [isOpen, hasManualSessionEdit, selectedSection, teachingMinutes]);

  const activeSubject = useMemo(
    () => selectableSubjects.find((s) => s.id === subjectId) || null,
    [selectableSubjects, subjectId]
  );

  const isAdviserHgpAssignment = useMemo(() => {
    if (!activeSubject || !selectedSection || !teacherId) return false;
    const isHgp = activeSubject.subject_code.toUpperCase().startsWith("HGP-");
    return isHgp && selectedSection.adviser_id === teacherId;
  }, [activeSubject, selectedSection, teacherId]);

  // Auto-credit 240 mins/wk (4 hrs/wk) Class Advisory ancillary load when assigning an adviser to their HGP load
  React.useEffect(() => {
    if (!isOpen || hasManualAncillaryEdit || !isAdviserHgpAssignment || !selectedSection) return;
    if (ancillaryMinutes === 0) {
      setAncillaryMinutes(240);
    }
    if (!ancillaryDescription.trim()) {
      setAncillaryDescription(
        `Class Adviser ${selectedSection.grade_level}-${selectedSection.section_name}`
      );
    }
  }, [
    isOpen,
    hasManualAncillaryEdit,
    isAdviserHgpAssignment,
    selectedSection,
    ancillaryMinutes,
    ancillaryDescription,
  ]);

  if (!isOpen) return null;

  const handleSubjectChange = (newSubjectId: string) => {
    setSubjectId(newSubjectId);
    const subj = subjects.find((s) => s.id === newSubjectId);
    let activeGrade = selectedSection?.grade_level ?? subj?.grade_level ?? 11;
    if (!isEditing && subj && selectedSection?.grade_level !== subj.grade_level) {
      const matchedSection = pickBestSectionForSubject(subj, sections);
      if (matchedSection) {
        setSectionId(matchedSection.id);
        setSelectedSectionIds([matchedSection.id]);
        activeGrade = matchedSection.grade_level;
      }
    }
    if (subj?.minutes_per_week && (!isEditing || linkedPlotCount === 0)) {
      setTeachingMinutes(subj.minutes_per_week);
      if (!hasManualSessionEdit) {
        setSessionMinutes(inferDefaultSessionMinutes(activeGrade, subj.minutes_per_week));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetSectionIds = isEditing
      ? sectionId
        ? [sectionId]
        : []
      : selectedSectionIds;

    if (!subjectId || targetSectionIds.length === 0) {
      setErrorMessage("Please select a subject and at least one section.");
      return;
    }

    if (isCustomRoom && !customRoomNumber.trim()) {
      setErrorMessage("Please enter a room number or switch back to the room list.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      let finalRoomId: string | null = roomId || selectedSection?.room_id || null;
      let resolvedRoomObj: Room | undefined =
        rooms.find((r) => r.id === finalRoomId) || selectedSection?.room;

      if (isCustomRoom && customRoomNumber.trim()) {
        const roomLookup = await findOrCreateRoomByNumber(customRoomNumber, rooms);
        if (!roomLookup.room) {
          setErrorMessage(roomLookup.error || "Unable to save custom room number.");
          return;
        }
        if (roomLookup.created) {
          onRoomCreated?.(roomLookup.room);
        }
        finalRoomId = roomLookup.room.id;
        resolvedRoomObj = roomLookup.room;
      }

      if (isEditing && editingLoad) {
        const res = await updateTeacherLoad(
          editingLoad.id,
          {
            teacher_id: teacherId || null,
            subject_id: subjectId,
            section_id: sectionId,
            room_id: finalRoomId,
            session_minutes: Number(sessionMinutes) || (selectedSection && selectedSection.grade_level <= 10 ? 50 : 60),
            teaching_minutes_weekly: Number(teachingMinutes) || 240,
            ancillary_minutes_weekly: Number(ancillaryMinutes) || 0,
            ancillary_description: ancillaryDescription.trim() || null,
          },
          {
            existingEntries,
            timeSlots,
            timeSlotOverrides,
            sections,
          }
        );

        if (!res.data) {
          setErrorMessage(res.error || "Failed to update subject load.");
          return;
        }

        onLoadUpdated?.(
          {
            ...res.data,
            room_id: finalRoomId,
            room: resolvedRoomObj,
          },
          res.updatedEntries
        );
        onClose();
      } else {
        const createdLoads: TeacherSubjectLoad[] = [];
        const failedMessages: string[] = [];

        for (const targetSecId of targetSectionIds) {
          const targetSecObj = sections.find((s) => s.id === targetSecId);
          const secRoomId =
            hasManualRoomEdit || isCustomRoom
              ? finalRoomId
              : targetSecObj?.room_id || finalRoomId || null;
          const secRoomObj = rooms.find((r) => r.id === secRoomId) || targetSecObj?.room;
          const targetGrade = targetSecObj?.grade_level ?? selectedSection?.grade_level ?? 11;
          const effectiveSessMins = Number(sessionMinutes) || (targetGrade <= 10 ? 50 : 60);

          const res = await createTeacherLoad({
            term_id: termId,
            teacher_id: teacherId || null,
            subject_id: subjectId,
            section_id: targetSecId,
            room_id: secRoomId,
            session_minutes: effectiveSessMins,
            teaching_minutes_weekly: Number(teachingMinutes) || 240,
            ancillary_minutes_weekly: Number(ancillaryMinutes) || 0,
            ancillary_description: ancillaryDescription.trim() || undefined,
          });

          if (!res.data) {
            failedMessages.push(
              `${targetSecObj ? `Grade ${targetSecObj.grade_level} - ${targetSecObj.section_name}` : "Section"}: ${res.error || "Already exists"}`
            );
          } else {
            createdLoads.push({
              ...res.data,
              room_id: secRoomId,
              room: secRoomObj,
            });
          }
        }

        if (createdLoads.length > 0) {
          if (onLoadsCreated) {
            onLoadsCreated(createdLoads);
          } else {
            createdLoads.forEach((created) => onLoadCreated(created));
          }
        }

        if (failedMessages.length > 0) {
          setErrorMessage(
            createdLoads.length > 0
              ? `Added ${createdLoads.length} load(s), skipped ${failedMessages.length}: ${failedMessages[0]}`
              : failedMessages[0] ||
                  "Failed to assign load. This teacher may already be assigned to this subject and section in this term."
          );
          if (createdLoads.length === 0) return;
        }

        onClose();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error saving load assignment.";
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-cyprus-950/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="assign-load-title"
        className="relative bg-white w-full max-w-lg rounded-2xl border border-sand-200 shadow-2xl p-6 max-h-[90vh] overflow-y-auto space-y-5 transition-colors z-10"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-sand-200 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyprus-100 text-cyprus-900 flex items-center justify-center font-bold">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="assign-load-title"
                className="text-base font-bold text-cyprus-900 font-display"
              >
                {isEditing ? "Edit Term Subject Load" : "Assign Faculty Subject Load"}
              </h2>
              <p className="text-xs text-sand-600">
                {isEditing
                  ? "Edit faculty member, subject, section, room, or weekly load for this term."
                  : "Set per-term faculty load, room, and weekly minutes without changing other terms."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-sand-500 hover:text-cyprus-900 rounded-lg cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="p-3 bg-crimson-50 border border-crimson-200 text-crimson-700 text-xs rounded-lg"
          >
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Teacher */}
          <div>
            <label
              htmlFor="teacher-load-select"
              className="block text-xs font-semibold text-cyprus-900 mb-1"
            >
              Faculty Member
            </label>
            <select
              id="teacher-load-select"
              value={teacherId}
              onChange={(e) => setTeacherId(e.target.value)}
              className="w-full py-2 px-3 rounded-xl border border-sand-300 bg-white text-xs sm:text-sm text-cyprus-900 focus-visible:ring-2 focus-visible:ring-[#0F3D2E]"
            >
              <option value="">-- Unassigned (No Teacher Yet) --</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.full_name}
                </option>
              ))}
            </select>
          </div>

          {/* Subject & Section(s) */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="subject-load-select"
                className="block text-xs font-semibold text-cyprus-900 mb-1"
              >
                Subject
              </label>
              <select
                id="subject-load-select"
                value={subjectId}
                onChange={(e) => handleSubjectChange(e.target.value)}
                required
                className="w-full py-2 px-3 rounded-xl border border-sand-300 bg-white text-xs sm:text-sm text-cyprus-900 focus-visible:ring-2 focus-visible:ring-[#0F3D2E]"
              >
                {selectableSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    G{s.grade_level} • {s.subject_code} - {s.subject_name}
                  </option>
                ))}
              </select>
            </div>

            {isEditing ? (
              <div>
                <label
                  htmlFor="section-load-select"
                  className="block text-xs font-semibold text-cyprus-900 mb-1"
                >
                  Class Section
                </label>
                <select
                  id="section-load-select"
                  value={sectionId}
                  onChange={(e) => setSectionId(e.target.value)}
                  required
                  className="w-full py-2 px-3 rounded-xl border border-sand-300 bg-white text-xs sm:text-sm text-cyprus-900 focus-visible:ring-2 focus-visible:ring-[#0F3D2E]"
                >
                  {(() => {
                    const chosenSubj = selectableSubjects.find((s) => s.id === subjectId);
                    if (!chosenSubj) {
                      return sections.map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          Grade {sec.grade_level} - {sec.section_name}
                        </option>
                      ));
                    }
                    const sameGrade = sections.filter(
                      (sec) => sec.grade_level === chosenSubj.grade_level
                    );
                    const otherGrades = sections.filter(
                      (sec) => sec.grade_level !== chosenSubj.grade_level
                    );
                    return (
                      <>
                        {sameGrade.length > 0 && (
                          <optgroup label={`Grade ${chosenSubj.grade_level} Sections`}>
                            {sameGrade.map((sec) => (
                              <option key={sec.id} value={sec.id}>
                                Grade {sec.grade_level} - {sec.section_name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {otherGrades.length > 0 && (
                          <optgroup label="Other Grade Levels">
                            {otherGrades.map((sec) => (
                              <option key={sec.id} value={sec.id}>
                                Grade {sec.grade_level} - {sec.section_name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </>
                    );
                  })()}
                </select>
              </div>
            ) : (
              <div>
                {(() => {
                  const chosenSubj = selectableSubjects.find((s) => s.id === subjectId);
                  const matchingSecs = chosenSubj
                    ? sections.filter((sec) => sec.grade_level === chosenSubj.grade_level)
                    : sections;
                  const otherSecs = chosenSubj
                    ? sections.filter((sec) => sec.grade_level !== chosenSubj.grade_level)
                    : [];

                  const toggleSec = (secId: string) => {
                    setSelectedSectionIds((prev) => {
                      const exists = prev.includes(secId);
                      const next = exists ? prev.filter((id) => id !== secId) : [...prev, secId];
                      if (next.length > 0 && (!sectionId || !next.includes(sectionId))) {
                        setSectionId(next[0] || "");
                      }
                      return next;
                    });
                  };

                  return (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-cyprus-900">
                          Class Sections ({selectedSectionIds.length} selected)
                        </span>
                        <div className="flex items-center gap-2">
                          {matchingSecs.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const ids = matchingSecs.map((s) => s.id);
                                setSelectedSectionIds(ids);
                                if (ids[0]) setSectionId(ids[0]);
                              }}
                              className="text-[11px] font-semibold text-[#0F3D2E] hover:underline cursor-pointer"
                            >
                              Select all Grade {chosenSubj?.grade_level}
                            </button>
                          )}
                          {selectedSectionIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setSelectedSectionIds([])}
                              className="text-[11px] font-semibold text-sand-600 hover:text-crimson-600 cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="max-h-32 overflow-y-auto rounded-xl border border-sand-300 bg-sand-50/60 p-2 space-y-2">
                        {matchingSecs.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {matchingSecs.map((sec) => {
                              const checked = selectedSectionIds.includes(sec.id);
                              return (
                                <label
                                  key={sec.id}
                                  htmlFor={`load-sec-chk-${sec.id}`}
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                                    checked
                                      ? "bg-[#E6EFEA] border-[#0F3D2E]/50 text-[#0F3D2E] font-semibold"
                                      : "bg-white border-sand-200 text-cyprus-900 hover:bg-sand-50"
                                  }`}
                                >
                                  <input
                                    id={`load-sec-chk-${sec.id}`}
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleSec(sec.id)}
                                    className="w-3.5 h-3.5 rounded accent-[#0F3D2E]"
                                  />
                                  <span>
                                    Grade {sec.grade_level} - {sec.section_name}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                        {otherSecs.length > 0 && (
                          <div className="pt-1 border-t border-sand-200/80">
                            <div className="text-[10px] font-semibold text-sand-500 uppercase tracking-wide mb-1">
                              Other Grade Levels
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {otherSecs.map((sec) => {
                                const checked = selectedSectionIds.includes(sec.id);
                                return (
                                  <label
                                    key={sec.id}
                                    htmlFor={`load-sec-chk-${sec.id}`}
                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                                      checked
                                        ? "bg-[#E6EFEA] border-[#0F3D2E]/50 text-[#0F3D2E] font-semibold"
                                        : "bg-white border-sand-200 text-sand-700 hover:bg-sand-50"
                                    }`}
                                  >
                                    <input
                                      id={`load-sec-chk-${sec.id}`}
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleSec(sec.id)}
                                      className="w-3.5 h-3.5 rounded accent-[#0F3D2E]"
                                    />
                                    <span>
                                      G{sec.grade_level} - {sec.section_name}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          {/* Room Number / Laboratory (Defaults to Class Section Room) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={isCustomRoom ? "load-custom-room-input" : "load-room-select"}
                className="block text-xs font-semibold text-cyprus-900"
              >
                Room Number / Laboratory
              </label>
              <button
                type="button"
                onClick={() => {
                  if (isCustomRoom) {
                    setIsCustomRoom(false);
                    setCustomRoomNumber("");
                    if (!roomId && defaultSectionRoom?.id) {
                      setRoomId(defaultSectionRoom.id);
                      setHasManualRoomEdit(false);
                    }
                  } else {
                    const currentRoom =
                      rooms.find((r) => r.id === (roomId || defaultSectionRoom?.id)) ||
                      defaultSectionRoom;
                    setCustomRoomNumber(currentRoom?.room_number || "");
                    setIsCustomRoom(true);
                    setHasManualRoomEdit(true);
                  }
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F3D2E] hover:text-[#9E1B32] cursor-pointer"
              >
                <Edit2 className="w-3 h-3" aria-hidden="true" />
                <span>{isCustomRoom ? "Choose from room list" : "Edit / Type room #"}</span>
              </button>
            </div>

            {isCustomRoom ? (
              <div className="space-y-1">
                <input
                  id="load-custom-room-input"
                  type="text"
                  value={customRoomNumber}
                  onChange={(e) => {
                    setCustomRoomNumber(e.target.value);
                    setHasManualRoomEdit(true);
                  }}
                  placeholder={
                    defaultSectionRoom
                      ? `Section default: ${defaultSectionRoom.room_number} — enter room # (e.g. RM-105)`
                      : "Enter room number (e.g. RM-105, SCI-LAB)"
                  }
                  required
                  className="w-full py-2 px-3 rounded-xl border border-[#0F3D2E] bg-white text-xs sm:text-sm text-cyprus-900 focus-visible:ring-2 focus-visible:ring-[#0F3D2E]"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-sand-600">
                  <span>
                    {matchedCustomRoom
                      ? `Matches catalog room: ${matchedCustomRoom.room_number} (${matchedCustomRoom.room_name})`
                      : "New room number will be added to the school room list automatically."}
                  </span>
                  {defaultSectionRoom && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomRoom(false);
                        setCustomRoomNumber("");
                        setRoomId(defaultSectionRoom.id);
                        setHasManualRoomEdit(false);
                      }}
                      className="text-[#0F3D2E] hover:underline font-medium cursor-pointer"
                    >
                      Use section room ({defaultSectionRoom.room_number})
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <select
                  id="load-room-select"
                  value={roomId}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "__custom__") {
                      const currentRoom =
                        rooms.find((r) => r.id === (roomId || defaultSectionRoom?.id)) ||
                        defaultSectionRoom;
                      setCustomRoomNumber(currentRoom?.room_number || "");
                      setIsCustomRoom(true);
                      setHasManualRoomEdit(true);
                      return;
                    }
                    setRoomId(val);
                    setHasManualRoomEdit(val !== (defaultSectionRoom?.id || ""));
                  }}
                  className="w-full py-2 px-3 rounded-xl border border-sand-300 bg-white text-xs sm:text-sm text-cyprus-900 focus-visible:ring-2 focus-visible:ring-[#0F3D2E]"
                >
                  {defaultSectionRoom ? (
                    <option value={defaultSectionRoom.id}>
                      {defaultSectionRoom.room_number}: {defaultSectionRoom.room_name} (Section Default)
                    </option>
                  ) : (
                    <option value="">Class Section Homeroom (Unassigned)</option>
                  )}
                  {rooms
                    .filter((r) => r.id !== defaultSectionRoom?.id)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.room_number}: {r.room_name} ({r.room_type})
                      </option>
                    ))}
                  <option value="__custom__">+ Enter another room number...</option>
                </select>
                {defaultSectionRoom && (
                  <p className="text-[11px] text-sand-600">
                    Defaults to section room <strong>{defaultSectionRoom.room_number}</strong>. Change room if needed.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Teaching Minutes, Session Minutes, & Ancillary Minutes */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="teaching-minutes"
                className="block text-xs font-semibold text-cyprus-900 mb-1"
              >
                Weekly Teaching Minutes
              </label>
              <input
                id="teaching-minutes"
                type="number"
                min="1"
                max="1800"
                step="1"
                value={teachingMinutes}
                onChange={(e) => setTeachingMinutes(Number(e.target.value))}
                required
                className="w-full py-2 px-3 rounded-xl border border-sand-300 bg-white text-xs sm:text-sm text-cyprus-900 focus-visible:ring-2 focus-visible:ring-[#0F3D2E]"
              />
              <span className="text-[10px] text-sand-500">
                {(teachingMinutes / 60).toFixed(1)} hrs/wk total
              </span>
            </div>

            <div>
              <label
                htmlFor="session-minutes"
                className="block text-xs font-semibold text-cyprus-900 mb-1"
              >
                Minutes per Session
              </label>
              <input
                id="session-minutes"
                type="number"
                min="1"
                max="240"
                step="1"
                value={sessionMinutes}
                onChange={(e) => {
                  setSessionMinutes(Number(e.target.value));
                  setHasManualSessionEdit(true);
                }}
                required
                className="w-full py-2 px-3 rounded-xl border border-sand-300 bg-white text-xs sm:text-sm text-cyprus-900 focus-visible:ring-2 focus-visible:ring-[#0F3D2E]"
              />
              <span className="text-[10px] text-sand-500">
                {sessionMinutes > 0
                  ? `~${(teachingMinutes / sessionMinutes).toFixed(1)} sessions/wk (default ${selectedSection && selectedSection.grade_level <= 10 ? "50m" : "60m"})`
                  : "Session duration"}
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="ancillary-minutes"
                  className="block text-xs font-semibold text-cyprus-900"
                >
                  Ancillary Load Minutes
                </label>
                {selectedSection?.adviser_id &&
                  selectedSection.adviser_id === teacherId &&
                  ancillaryMinutes !== 240 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAncillaryMinutes(240);
                        setHasManualAncillaryEdit(true);
                        if (!ancillaryDescription.trim()) {
                          setAncillaryDescription(
                            `Class Adviser ${selectedSection.grade_level}-${selectedSection.section_name}`
                          );
                        }
                      }}
                      className="text-[10px] font-semibold text-[#0F3D2E] hover:underline cursor-pointer"
                    >
                      +240m Adviser Credit
                    </button>
                  )}
              </div>
              <input
                id="ancillary-minutes"
                type="number"
                min="0"
                max="600"
                step="30"
                value={ancillaryMinutes}
                onChange={(e) => {
                  setAncillaryMinutes(Number(e.target.value));
                  setHasManualAncillaryEdit(true);
                }}
                className="w-full py-2 px-3 rounded-xl border border-sand-300 bg-white text-xs sm:text-sm text-cyprus-900 focus-visible:ring-2 focus-visible:ring-[#0F3D2E]"
              />
              <span className="text-[10px] text-sand-500">
                {(ancillaryMinutes / 60).toFixed(1).replace(/\.0$/, "")} hrs/wk •{" "}
                {isAdviserHgpAssignment
                  ? "Adviser credit (240m standard)"
                  : "Advisory / coordinatorship"}
              </span>
            </div>
          </div>

          {/* Ancillary Description */}
          <div>
            <label
              htmlFor="ancillary-desc"
              className="block text-xs font-semibold text-cyprus-900 mb-1"
            >
              Ancillary Duty / Designation (Optional)
            </label>
            <input
              id="ancillary-desc"
              type="text"
              value={ancillaryDescription}
              onChange={(e) => setAncillaryDescription(e.target.value)}
              placeholder="e.g., Class Adviser, ICT Coordinator, Science Lab Custodian"
              className="w-full py-2 px-3 rounded-xl border border-sand-300 bg-white text-xs sm:text-sm text-cyprus-900 focus-visible:ring-2 focus-visible:ring-[#0F3D2E]"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-sand-200">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-sand-300 text-sand-700 hover:bg-sand-100 cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-xs font-semibold rounded-xl bg-[#0F3D2E] hover:bg-[#0A2E22] text-white shadow-xs focus-visible:ring-2 focus-visible:ring-[#0F3D2E] cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>
                {isSubmitting
                  ? "Saving..."
                  : isEditing
                    ? "Save Load Changes"
                    : "Confirm Load Assignment"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
