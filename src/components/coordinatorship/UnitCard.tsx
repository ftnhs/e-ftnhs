import React from"react";
import type { CoordinatorshipUnit } from"../../types";
import {
  ShieldAlert,
  Users,
  HeartHandshake,
  Compass,
  Newspaper,
  Laptop,
  Leaf,
  Trophy,
  Briefcase,
  UserCheck,
  FolderOpen,
  UserPlus,
  Edit,
  Trash2,
} from"lucide-react";

interface UnitCardProps {
  unit: CoordinatorshipUnit;
  onSelect: (unit: CoordinatorshipUnit) => void;
  onAssignCoordinator?: (unit: CoordinatorshipUnit) => void;
  onEditUnit?: (unit: CoordinatorshipUnit) => void;
  onDeleteUnit?: (unit: CoordinatorshipUnit) => void;
  isPrivileged: boolean;
  isAssignedToCurrentUser?: boolean;
}

export const UnitCard: React.FC<UnitCardProps> = ({
  unit,
  onSelect,
  onAssignCoordinator,
  onEditUnit,
  onDeleteUnit,
  isPrivileged,
  isAssignedToCurrentUser = false,
}) => {
  const getUnitIcon = (code: string) => {
    switch (code) {
      case "DRRM":
        return <ShieldAlert className="w-6 h-6 text-[#9E1B32]" />;
      case "GUIDANCE":
      case "SPORTS":
        return code === "GUIDANCE" ? (
          <HeartHandshake className="w-6 h-6 text-[#0F3D2E]" />
        ) : (
          <Trophy className="w-6 h-6 text-[#0F3D2E]" />
        );
      case "BRIGADA":
        return <Users className="w-6 h-6 text-[#0F3D2E]" />;
      case "SCOUTING":
        return <Compass className="w-6 h-6 text-[#0F3D2E]" />;
      case "JOURNALISM":
        return <Newspaper className="w-6 h-6 text-[#0F3D2E]" />;
      case "ICT":
        return <Laptop className="w-6 h-6 text-[#0F3D2E]" />;
      case "YES-O":
        return <Leaf className="w-6 h-6 text-[#0F3D2E]" />;
      default:
        return <Briefcase className="w-6 h-6 text-[#0F3D2E]" />;
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(unit)}
      onKeyDown={(e) => {
        if (e.key ==="Enter" || e.key ==="") {
          e.preventDefault();
          onSelect(unit);
        }
      }}
      className="group bg-white rounded-2xl border border-sand-200 p-5 shadow-xs hover:border-cyprus-400 transition-all cursor-pointer flex flex-col justify-between gap-4 focus:outline-hidden focus:ring-2 focus:ring-cyprus-700"
    >
      <div className="space-y-3">
        {/* Header Icon & Code */}
        <div className="flex items-start justify-between gap-2">
          <div className="w-12 h-12 rounded-2xl bg-sand-100 flex items-center justify-center border border-sand-200 shrink-0 group-hover:scale-105 transition-transform">
            {getUnitIcon(unit.unit_code)}
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-cyprus-900 text-white shadow-xs">
              {unit.unit_code}
            </span>
            {isAssignedToCurrentUser && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E6EFEA] text-[#0F3D2E] border border-[#B8CEC5]">
                Assigned
              </span>
            )}
          </div>
        </div>

        {/* Title & Description */}
        <div>
          <h3 className="text-base font-bold text-cyprus-900 font-display group-hover:text-crimson-600 transition-colors line-clamp-2">
            {unit.unit_name}
          </h3>
          <p className="mt-1 text-xs text-sand-700 line-clamp-2 leading-relaxed">
            {unit.description}
          </p>
        </div>
      </div>

      {/* Footer Info & Coordinator */}
      <div className="pt-3 border-t border-sand-200 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <UserCheck className="w-3.5 h-3.5 text-sand-500 shrink-0" />
            <span className="truncate text-sand-800 font-medium">
              {unit.coordinator?.full_name
                ? unit.co_coordinator?.full_name
                  ? `${unit.coordinator.full_name} & ${unit.co_coordinator.full_name}`
                  : unit.coordinator.full_name
                : unit.co_coordinator?.full_name || "Unassigned"}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isPrivileged && onAssignCoordinator && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAssignCoordinator(unit);
                }}
                title="Assign Coordinator"
                aria-label="Assign Coordinator"
                className="p-1 rounded-lg text-sand-500 hover:text-cyprus-900 hover:bg-sand-100 transition-colors cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
              </button>
            )}
            {(isPrivileged || isAssignedToCurrentUser) && onEditUnit && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditUnit(unit);
                }}
                title="Edit Organization"
                aria-label="Edit Organization"
                className="p-1 rounded-lg text-sand-500 hover:text-[#0F3D2E] hover:bg-[#E6EFEA] transition-colors cursor-pointer"
              >
                <Edit className="w-3.5 h-3.5" />
              </button>
            )}
            {isPrivileged && onDeleteUnit && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteUnit(unit);
                }}
                title="Delete Organization"
                aria-label="Delete Organization"
                className="p-1 rounded-lg text-sand-400 hover:text-crimson-600 hover:bg-crimson-50 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-sand-600">
          <span className="flex items-center gap-1">
            <FolderOpen className="w-3.5 h-3.5 text-cyprus-700" />
            <span>{unit.file_count || 0} documents</span>
          </span>
          <span className="text-crimson-600 font-semibold group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-0.5">
            <span>Open Vault</span>
            <span>&rarr;</span>
          </span>
        </div>
      </div>
    </div>
  );
};
