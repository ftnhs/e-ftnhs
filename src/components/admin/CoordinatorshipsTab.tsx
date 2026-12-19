import React, { useMemo, useState } from "react";
import type { CoordinatorshipUnit, Profile } from "../../types";
import {
  assignCoordinator,
  deleteCoordinatorshipUnit,
} from "../../services/coordinatorshipService";
import { UnitFormModal } from "../coordinatorship/UnitFormModal";
import {
  Search,
  PlusCircle,
  Edit,
  Trash2,
  Briefcase,
  FolderOpen,
  CheckCircle,
  AlertCircle,
} from "lucide-react";

interface CoordinatorshipsTabProps {
  units: CoordinatorshipUnit[];
  personnel: Profile[];
  isLoading: boolean;
  onUnitsChanged: (nextUnits: CoordinatorshipUnit[]) => void;
}

export const CoordinatorshipsTab: React.FC<CoordinatorshipsTabProps> = ({
  units,
  personnel,
  isLoading,
  onUnitsChanged,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<CoordinatorshipUnit | null>(null);
  const [busyUnitId, setBusyUnitId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const approvedPersonnel = useMemo(
    () =>
      personnel
        .filter((p) => p.status === "Approved")
        .sort((a, b) => a.full_name.localeCompare(b.full_name)),
    [personnel]
  );

  const filteredUnits = useMemo(() => {
    if (!searchQuery.trim()) return units;
    const q = searchQuery.toLowerCase();
    return units.filter(
      (u) =>
        u.unit_code.toLowerCase().includes(q) ||
        u.unit_name.toLowerCase().includes(q) ||
        (u.description || "").toLowerCase().includes(q) ||
        (u.coordinator?.full_name || "").toLowerCase().includes(q) ||
        (u.co_coordinator?.full_name || "").toLowerCase().includes(q)
    );
  }, [units, searchQuery]);

  const showNotice = (text: string, type: "success" | "error" = "success") => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 3500);
  };

  const handleQuickAssign = async (unit: CoordinatorshipUnit, nextCoordinatorId: string) => {
    const cleanId = nextCoordinatorId || null;
    setBusyUnitId(unit.id);
    try {
      const ok = await assignCoordinator(unit.id, cleanId);
      if (!ok) {
        showNotice(`Failed to update assignment for ${unit.unit_code}.`, "error");
        return;
      }
      const matched = approvedPersonnel.find((p) => p.id === cleanId);
      const nextUnits = units.map((u) =>
        u.id === unit.id
          ? {
              ...u,
              coordinator_id: cleanId,
              coordinator: matched
                ? {
                    id: matched.id,
                    full_name: matched.full_name,
                    email: matched.email,
                    department: matched.department,
                  }
                : undefined,
            }
          : u
      );
      onUnitsChanged(nextUnits);
      showNotice(
        matched
          ? `Assigned ${matched.full_name} to ${unit.unit_code}.`
          : `Unassigned ${unit.unit_code}.`
      );
    } finally {
      setBusyUnitId(null);
    }
  };

  const handleDelete = async (unit: CoordinatorshipUnit) => {
    const docNote =
      (unit.file_count || 0) > 0
        ? ` This will also remove its ${unit.file_count} attached document(s).`
        : "";
    if (!window.confirm(`Delete "${unit.unit_code}: ${unit.unit_name}"?${docNote}`)) {
      return;
    }
    setBusyUnitId(unit.id);
    try {
      const res = await deleteCoordinatorshipUnit(unit.id);
      if (!res.success) {
        showNotice(res.error || `Failed to delete ${unit.unit_code}.`, "error");
        return;
      }
      onUnitsChanged(units.filter((u) => u.id !== unit.id));
      showNotice(`Deleted ${unit.unit_code}: ${unit.unit_name}.`);
    } finally {
      setBusyUnitId(null);
    }
  };

  const handleSaved = (savedUnit: CoordinatorshipUnit, isEdit: boolean) => {
    const next = isEdit
      ? units.map((u) => (u.id === savedUnit.id ? savedUnit : u))
      : [...units, savedUnit].sort((a, b) => a.unit_name.localeCompare(b.unit_name));
    onUnitsChanged(next);
    showNotice(
      isEdit
        ? `Updated ${savedUnit.unit_code}: ${savedUnit.unit_name}.`
        : `Created ${savedUnit.unit_code}: ${savedUnit.unit_name}.`
    );
  };

  return (
    <div className="bg-[#FFFFFF] rounded-xl border border-[#E3DDD1] overflow-hidden">
      <div className="p-5 border-b border-[#E3DDD1] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#1C2420] flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-[#0F3D2E]" />
            <span>Coordinatorships &amp; Organizations ({units.length})</span>
          </h2>
          <p className="text-xs text-[#5C6660] mt-0.5">
            Create, edit, delete, and assign personnel here. Changes reflect automatically in Personnel, SF7, and the Organizations page.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-[#5C6660] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search code, name, or coordinator..."
              className="pl-9 pr-3 py-2 rounded-lg border border-[#E3DDD1] bg-[#FAF8F5] text-xs text-[#1C2420] w-full sm:w-64"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingUnit(null);
              setIsModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F3D2E] hover:bg-[#0A2E22] text-white text-xs font-semibold cursor-pointer transition-colors"
          >
            <PlusCircle className="w-4 h-4" />
            <span>New Coordinatorship</span>
          </button>
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className={`mx-5 mt-4 px-3.5 py-2.5 rounded-lg border text-xs font-medium flex items-center gap-2 ${
            toast.type === "success"
              ? "bg-[#E6EFEA] border-[#B8CEC5] text-[#0F3D2E]"
              : "bg-[#FBECEF] border-[#F3B8C2] text-[#9E1B32]"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {isLoading ? (
        <div className="p-12 text-center text-xs text-[#5C6660]">
          Loading coordinatorships...
        </div>
      ) : filteredUnits.length === 0 ? (
        <div className="p-12 text-center text-xs text-[#5C6660]">
          No coordinatorships match your search.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-[#FAF8F5] border-b border-[#E3DDD1] text-[#5C6660] uppercase text-[11px] font-semibold tracking-wider">
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">Coordinatorship / Organization</th>
                <th className="py-3 px-4">Assigned Personnel</th>
                <th className="py-3 px-4 text-center">Documents</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3DDD1]">
              {filteredUnits.map((unit) => (
                <tr key={unit.id} className="hover:bg-[#FAF8F5] transition-colors">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="inline-block px-2 py-0.5 rounded-md bg-[#0F3D2E] text-white font-mono text-[11px] font-bold">
                      {unit.unit_code}
                    </span>
                  </td>

                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#1C2420]">{unit.unit_name}</div>
                    {unit.description && (
                      <div className="text-xs text-[#5C6660] line-clamp-1 max-w-md">
                        {unit.description}
                      </div>
                    )}
                  </td>

                  <td className="py-3 px-4">
                    <select
                      aria-label={`Assign personnel for ${unit.unit_name}`}
                      value={unit.coordinator_id || ""}
                      disabled={busyUnitId === unit.id}
                      onChange={(e) => void handleQuickAssign(unit, e.target.value)}
                      className="w-full min-w-[190px] max-w-[260px] py-1.5 px-2.5 rounded-lg border border-[#E3DDD1] bg-white text-xs text-[#1C2420] cursor-pointer disabled:opacity-50"
                    >
                      <option value="">Unassigned</option>
                      {approvedPersonnel.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.full_name} {p.designation ? `(${p.designation})` : ""}
                        </option>
                      ))}
                    </select>
                    {unit.co_coordinator?.full_name && (
                      <div className="mt-1 text-[11px] text-[#5C6660]">
                        + {unit.co_coordinator.full_name}
                      </div>
                    )}
                  </td>

                  <td className="py-3 px-4 text-center">
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#5C6660]">
                      <FolderOpen className="w-3.5 h-3.5 text-[#0F3D2E]" />
                      <span>{unit.file_count || 0}</span>
                    </span>
                  </td>

                  <td className="py-3 px-4">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={busyUnitId === unit.id}
                        onClick={() => {
                          setEditingUnit(unit);
                          setIsModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E3DDD1] bg-white hover:bg-[#FAF8F5] text-xs font-semibold text-[#1C2420] cursor-pointer disabled:opacity-50"
                      >
                        <Edit className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyUnitId === unit.id}
                        onClick={() => void handleDelete(unit)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#F3B8C2] bg-[#FBECEF]/60 hover:bg-[#9E1B32] text-xs font-semibold text-[#9E1B32] hover:text-white cursor-pointer disabled:opacity-50 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <UnitFormModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingUnit(null);
        }}
        editingUnit={editingUnit}
        personnel={approvedPersonnel}
        canAssignCoordinator={true}
        onSaved={handleSaved}
      />
    </div>
  );
};
