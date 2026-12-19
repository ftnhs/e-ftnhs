import React, { useState, useEffect } from "react";
import type { CoordinatorshipUnit, Profile } from "../../types";
import {
  createCoordinatorshipUnit,
  updateCoordinatorshipUnit,
} from "../../services/coordinatorshipService";
import { X, Briefcase, Check } from "lucide-react";

interface UnitFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingUnit?: CoordinatorshipUnit | null;
  personnel: Profile[];
  canAssignCoordinator: boolean;
  onSaved: (unit: CoordinatorshipUnit, isEdit: boolean) => void;
}

const ICON_OPTIONS = [
  { value: "briefcase", label: "Briefcase (General)" },
  { value: "shield", label: "Shield (DRRM / Safety)" },
  { value: "users", label: "Users (Brigada / Community)" },
  { value: "compass", label: "Compass (Scouting / Clubs)" },
  { value: "heart", label: "Heart (Guidance / Health)" },
  { value: "trophy", label: "Trophy (Sports / Awards)" },
  { value: "newspaper", label: "Newspaper (Journalism)" },
  { value: "laptop", label: "Laptop (ICT / Digital)" },
  { value: "leaf", label: "Leaf (YES-O / Environment)" },
];

export const UnitFormModal: React.FC<UnitFormModalProps> = ({
  isOpen,
  onClose,
  editingUnit = null,
  personnel,
  canAssignCoordinator,
  onSaved,
}) => {
  const isEditing = Boolean(editingUnit);
  const [unitCode, setUnitCode] = useState("");
  const [unitName, setUnitName] = useState("");
  const [description, setDescription] = useState("");
  const [iconName, setIconName] = useState("briefcase");
  const [coordinatorId, setCoordinatorId] = useState("");
  const [coCoordinatorId, setCoCoordinatorId] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setUnitCode(editingUnit?.unit_code || "");
    setUnitName(editingUnit?.unit_name || "");
    setDescription(editingUnit?.description || "");
    setIconName(editingUnit?.icon_name || "briefcase");
    setCoordinatorId(editingUnit?.coordinator_id || "");
    setCoCoordinatorId(editingUnit?.co_coordinator_id || "");
  }, [isOpen, editingUnit]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitCode.trim() || !unitName.trim()) {
      setErrorMsg("Code and name are required.");
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      if (isEditing && editingUnit) {
        const res = await updateCoordinatorshipUnit(editingUnit.id, {
          unit_code: canAssignCoordinator ? unitCode : editingUnit.unit_code,
          unit_name: unitName,
          description,
          icon_name: iconName,
          ...(canAssignCoordinator
            ? {
                coordinator_id: coordinatorId || null,
                co_coordinator_id: coCoordinatorId || null,
              }
            : {}),
        });
        if (!res.success || !res.data) {
          setErrorMsg(res.error || "Failed to update organization.");
          return;
        }
        onSaved(res.data, true);
        onClose();
      } else {
        const res = await createCoordinatorshipUnit({
          unit_code: unitCode,
          unit_name: unitName,
          description,
          icon_name: iconName,
          coordinator_id: coordinatorId || null,
          co_coordinator_id: coCoordinatorId || null,
        });
        if (!res.success || !res.data) {
          setErrorMsg(res.error || "Failed to create organization.");
          return;
        }
        onSaved(res.data, false);
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unit-form-modal-title"
    >
      <div
        className="fixed inset-0 bg-[#1C2420]/60 backdrop-blur-xs"
        onClick={() => !isSaving && onClose()}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-[#E3DDD1] bg-white p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#E3DDD1] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E6EFEA] text-[#0F3D2E] flex items-center justify-center">
              <Briefcase className="w-5 h-5" />
            </div>
            <div>
              <h2 id="unit-form-modal-title" className="text-base font-bold text-[#1C2420]">
                {isEditing ? "Edit Coordinatorship / Organization" : "Add Coordinatorship / Organization"}
              </h2>
              <p className="text-xs text-[#5C6660]">
                Synced automatically with Personnel, SF7, and Organizations.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => !isSaving && onClose()}
            className="p-1.5 rounded-lg text-[#5C6660] hover:bg-[#FAF8F5] cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-[#FBECEF] border border-[#F3B8C2] text-xs font-medium text-[#9E1B32]"
          >
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="unit-code-input"
                className="block text-xs font-semibold text-[#1C2420] mb-1"
              >
                Code
              </label>
              <input
                id="unit-code-input"
                type="text"
                value={unitCode}
                onChange={(e) => setUnitCode(e.target.value.toUpperCase())}
                disabled={!canAssignCoordinator && isEditing}
                placeholder="e.g., ICT"
                required
                className="w-full py-2 px-3 rounded-xl border border-[#E3DDD1] bg-white text-xs font-mono font-bold text-[#1C2420] disabled:bg-[#FAF8F5] disabled:text-[#5C6660]"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="unit-name-input"
                className="block text-xs font-semibold text-[#1C2420] mb-1"
              >
                Coordinatorship / Organization Name
              </label>
              <input
                id="unit-name-input"
                type="text"
                value={unitName}
                onChange={(e) => setUnitName(e.target.value)}
                placeholder="e.g., Information & Communications Technology (ICT)"
                required
                className="w-full py-2 px-3 rounded-xl border border-[#E3DDD1] bg-white text-xs text-[#1C2420]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="unit-desc-input"
              className="block text-xs font-semibold text-[#1C2420] mb-1"
            >
              Description / Mandate
            </label>
            <textarea
              id="unit-desc-input"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the responsibilities, scope, or contents of this organization..."
              className="w-full py-2 px-3 rounded-xl border border-[#E3DDD1] bg-white text-xs text-[#1C2420]"
            />
          </div>

          <div className={`grid grid-cols-1 ${canAssignCoordinator ? "sm:grid-cols-2" : ""} gap-3`}>
            <div>
              <label
                htmlFor="unit-icon-select"
                className="block text-xs font-semibold text-[#1C2420] mb-1"
              >
                Icon Style
              </label>
              <select
                id="unit-icon-select"
                value={iconName}
                onChange={(e) => setIconName(e.target.value)}
                className="w-full py-2 px-3 rounded-xl border border-[#E3DDD1] bg-white text-xs text-[#1C2420]"
              >
                {ICON_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {canAssignCoordinator && (
              <div>
                <label
                  htmlFor="unit-coordinator-select"
                  className="block text-xs font-semibold text-[#1C2420] mb-1"
                >
                  Assigned Personnel
                </label>
                <select
                  id="unit-coordinator-select"
                  value={coordinatorId}
                  onChange={(e) => setCoordinatorId(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl border border-[#E3DDD1] bg-white text-xs text-[#1C2420]"
                >
                  <option value="">Unassigned</option>
                  {personnel.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} {p.designation ? `(${p.designation})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {canAssignCoordinator && (
            <div>
              <label
                htmlFor="unit-co-coordinator-select"
                className="block text-xs font-semibold text-[#1C2420] mb-1"
              >
                Co-Coordinator / 2nd Advocate (Optional)
              </label>
              <select
                id="unit-co-coordinator-select"
                value={coCoordinatorId}
                onChange={(e) => setCoCoordinatorId(e.target.value)}
                className="w-full py-2 px-3 rounded-xl border border-[#E3DDD1] bg-white text-xs text-[#1C2420]"
              >
                <option value="">None</option>
                {personnel
                  .filter((p) => p.id !== coordinatorId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} {p.designation ? `(${p.designation})` : ""}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E3DDD1]">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-[#E3DDD1] text-[#5C6660] hover:bg-[#FAF8F5] cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 text-xs font-semibold rounded-xl bg-[#0F3D2E] hover:bg-[#0A2E22] text-white cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>{isSaving ? "Saving..." : isEditing ? "Save Changes" : "Create Unit"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
