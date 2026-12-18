import { supabase } from "../lib/supabase";
import type {
  AcademicTerm,
  Section,
  Department,
  Subject,
  TimeSlot,
  TimeSlotOverride,
  TimeSlotScopeType,
  Room,
  SchoolSettings,
} from "../types";

export const schoolReferenceService = {
  // ==========================================
  // 1. ACADEMIC TERMS & SCHOOL YEARS
  // ==========================================
  async fetchAcademicTerms(): Promise<AcademicTerm[]> {
    const { data, error } = await supabase
      .from("academic_terms")
      .select("*")
      .order("school_year", { ascending: false })
      .order("term_number", { ascending: true });

    if (error) {
      console.error("Error fetching academic terms:", error);
      throw error;
    }
    return (data || []) as AcademicTerm[];
  },

  async createAcademicTerm(
    term: Omit<AcademicTerm, "id" | "created_at">
  ): Promise<AcademicTerm> {
    const { data, error } = await supabase
      .from("academic_terms")
      .insert({
        school_year: term.school_year.trim(),
        term_number: term.term_number,
        is_active: term.is_active || false,
        start_date: term.start_date || null,
        end_date: term.end_date || null,
      })
      .select()
      .single();

    if (error) {
      console.error("Error creating academic term:", error);
      throw error;
    }

    if (term.is_active && data?.id) {
      await this.setActiveAcademicTerm(data.id);
    }

    return data as AcademicTerm;
  },

  async updateAcademicTerm(
    id: string,
    updates: Partial<AcademicTerm>
  ): Promise<AcademicTerm> {
    const { data, error } = await supabase
      .from("academic_terms")
      .update({
        school_year: updates.school_year?.trim(),
        term_number: updates.term_number,
        start_date: updates.start_date || null,
        end_date: updates.end_date || null,
      })
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("Error updating academic term:", error);
      throw error;
    }

    if (updates.is_active) {
      await this.setActiveAcademicTerm(id);
    }

    return data as AcademicTerm;
  },

  async setActiveAcademicTerm(termId: string): Promise<void> {
    const { error: rpcError } = await supabase.rpc("set_active_academic_term", {
      p_term_id: termId,
    });

    if (rpcError) {
      // Fallback direct updates if RPC not accessible
      console.warn("RPC set_active_academic_term fallback:", rpcError);
      await supabase.from("academic_terms").update({ is_active: false }).neq("id", termId);
      const { error: updateError } = await supabase
        .from("academic_terms")
        .update({ is_active: true })
        .eq("id", termId);
      if (updateError) throw updateError;
    }
  },

  async deleteAcademicTerm(id: string): Promise<void> {
    const { error } = await supabase.from("academic_terms").delete().eq("id", id);
    if (error) {
      console.error("Error deleting academic term:", error);
      throw error;
    }
  },

  // ==========================================
  // 2. GRADE LEVELS & SECTIONS
  // ==========================================
  async fetchSections(termId?: string): Promise<Section[]> {
    let query = supabase.from("sections").select(`
      *,
      adviser:profiles!sections_adviser_id_fkey(id, full_name, email),
      room:rooms_catalog(id, room_number, room_name, room_type, capacity, is_specialized)
    `);

    if (termId) {
      query = query.eq("term_id", termId);
    }

    const { data, error } = await query
      .order("grade_level", { ascending: true })
      .order("section_name", { ascending: true });

    if (error) {
      console.error("Error fetching sections:", error);
      throw error;
    }
    return (data || []) as Section[];
  },

  async createSection(
    section: Omit<Section, "id" | "created_at" | "adviser" | "room">
  ): Promise<Section> {
    const { data, error } = await supabase
      .from("sections")
      .insert({
        term_id: section.term_id,
        grade_level: section.grade_level,
        section_name: section.section_name.trim(),
        track_strand: section.track_strand?.trim() || null,
        adviser_id: section.adviser_id || null,
        room_id: section.room_id || null,
      })
      .select(`
        *,
        adviser:profiles!sections_adviser_id_fkey(id, full_name, email),
        room:rooms_catalog(id, room_number, room_name, room_type, capacity, is_specialized)
      `)
      .single();

    if (error) {
      console.error("Error creating section:", error);
      throw error;
    }
    return data as Section;
  },

  async updateSection(id: string, updates: Partial<Section>): Promise<Section> {
    const updatePayload: Record<string, unknown> = {};
    if (updates.grade_level !== undefined) updatePayload.grade_level = updates.grade_level;
    if (updates.section_name !== undefined) updatePayload.section_name = updates.section_name.trim();
    if (updates.track_strand !== undefined) updatePayload.track_strand = updates.track_strand?.trim() || null;
    if (updates.adviser_id !== undefined) updatePayload.adviser_id = updates.adviser_id || null;
    if (updates.room_id !== undefined) updatePayload.room_id = updates.room_id || null;
    if (updates.term_id !== undefined) updatePayload.term_id = updates.term_id;

    const { data, error } = await supabase
      .from("sections")
      .update(updatePayload)
      .eq("id", id)
      .select(`
        *,
        adviser:profiles!sections_adviser_id_fkey(id, full_name, email),
        room:rooms_catalog(id, room_number, room_name, room_type, capacity, is_specialized)
      `)
      .single();

    if (error) {
      console.error("Error updating section:", error);
      throw error;
    }
    return data as Section;
  },

  async deleteSection(id: string): Promise<void> {
    const { error } = await supabase.from("sections").delete().eq("id", id);
    if (error) {
      console.error("Error deleting section:", error);
      throw error;
    }
  },

  // ==========================================
  // 3. DEPARTMENTS & UNITS
  // ==========================================
  async fetchDepartments(): Promise<Department[]> {
    const { data, error } = await supabase
      .from("departments")
      .select(`
        *,
        dept_head:profiles!departments_dept_head_id_fkey(id, full_name, email)
      `)
      .order("sort_order", { ascending: true })
      .order("dept_name", { ascending: true });

    if (error) {
      console.error("Error fetching departments:", error);
      throw error;
    }
    return (data || []) as Department[];
  },

  async createDepartment(
    dept: Omit<Department, "id" | "created_at" | "dept_head">
  ): Promise<Department> {
    const { data, error } = await supabase
      .from("departments")
      .insert({
        dept_code: dept.dept_code.trim().toUpperCase(),
        dept_name: dept.dept_name.trim(),
        dept_head_id: dept.dept_head_id || null,
        description: dept.description?.trim() || null,
        is_active: dept.is_active !== undefined ? dept.is_active : true,
        sort_order: dept.sort_order || 0,
      })
      .select(`
        *,
        dept_head:profiles!departments_dept_head_id_fkey(id, full_name, email)
      `)
      .single();

    if (error) {
      console.error("Error creating department:", error);
      throw error;
    }
    return data as Department;
  },

  async updateDepartment(
    id: string,
    updates: Partial<Department>
  ): Promise<Department> {
    const updatePayload: Record<string, unknown> = {};
    if (updates.dept_code !== undefined) updatePayload.dept_code = updates.dept_code.trim().toUpperCase();
    if (updates.dept_name !== undefined) updatePayload.dept_name = updates.dept_name.trim();
    if (updates.dept_head_id !== undefined) updatePayload.dept_head_id = updates.dept_head_id || null;
    if (updates.description !== undefined) updatePayload.description = updates.description?.trim() || null;
    if (updates.is_active !== undefined) updatePayload.is_active = updates.is_active;
    if (updates.sort_order !== undefined) updatePayload.sort_order = updates.sort_order;

    const { data, error } = await supabase
      .from("departments")
      .update(updatePayload)
      .eq("id", id)
      .select(`
        *,
        dept_head:profiles!departments_dept_head_id_fkey(id, full_name, email)
      `)
      .single();

    if (error) {
      console.error("Error updating department:", error);
      throw error;
    }
    return data as Department;
  },

  async deleteDepartment(id: string): Promise<void> {
    const { error } = await supabase.from("departments").delete().eq("id", id);
    if (error) {
      console.error("Error deleting department:", error);
      throw error;
    }
  },

  // ==========================================
  // 4. SUBJECTS CATALOG
  // ==========================================
  async fetchSubjects(): Promise<Subject[]> {
    const { data, error } = await supabase
      .from("subjects_catalog")
      .select("*")
      .order("grade_level", { ascending: true })
      .order("subject_code", { ascending: true });

    if (error) {
      console.error("Error fetching subjects catalog:", error);
      throw error;
    }
    return (data || []) as Subject[];
  },

  async createSubject(
    subject: Omit<Subject, "id" | "created_at">
  ): Promise<Subject> {
    const { data, error } = await supabase
      .from("subjects_catalog")
      .insert({
        subject_code: subject.subject_code.trim().toUpperCase(),
        subject_name: subject.subject_name.trim(),
        grade_level: subject.grade_level,
        track_strand: subject.track_strand?.trim() || null,
        category: subject.category,
        curriculum_version:
          subject.curriculum_version ??
          (subject.grade_level === 11
            ? "SSHS"
            : subject.grade_level === 12
              ? "Old SHS"
              : "JHS MATATAG"),
        minutes_per_week: subject.minutes_per_week || 240,
        requires_lab: subject.requires_lab || false,
      })
      .select()
      .single();

    if (error) {
      console.error("Error creating subject:", error);
      throw error;
    }
    return data as Subject;
  },

  async updateSubject(id: string, updates: Partial<Subject>): Promise<Subject> {
    const updatePayload: Record<string, unknown> = {};
    if (updates.subject_code !== undefined) updatePayload.subject_code = updates.subject_code.trim().toUpperCase();
    if (updates.subject_name !== undefined) updatePayload.subject_name = updates.subject_name.trim();
    if (updates.grade_level !== undefined) updatePayload.grade_level = updates.grade_level;
    if (updates.track_strand !== undefined) updatePayload.track_strand = updates.track_strand?.trim() || null;
    if (updates.category !== undefined) updatePayload.category = updates.category;
    if (updates.curriculum_version !== undefined) updatePayload.curriculum_version = updates.curriculum_version;
    if (updates.minutes_per_week !== undefined) updatePayload.minutes_per_week = updates.minutes_per_week;
    if (updates.requires_lab !== undefined) updatePayload.requires_lab = updates.requires_lab;

    const { data, error } = await supabase
      .from("subjects_catalog")
      .update(updatePayload)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("Error updating subject:", error);
      throw error;
    }
    return data as Subject;
  },

  async deleteSubject(id: string): Promise<void> {
    const { error } = await supabase.from("subjects_catalog").delete().eq("id", id);
    if (error) {
      console.error("Error deleting subject:", error);
      throw error;
    }
  },

  // ==========================================
  // 4B. BY-TERM SUBJECT OFFERINGS (term_subjects)
  // ==========================================
  isMissingTermSubjectsTableError(error: unknown): boolean {
    if (!error || typeof error !== "object") return false;
    const e = error as { code?: string; message?: string };
    const code = e.code || "";
    const msg = (e.message || "").toLowerCase();
    return (
      code === "42P01" ||
      code === "PGRST205" ||
      (msg.includes("term_subjects") &&
        (msg.includes("does not exist") || msg.includes("schema cache")))
    );
  },

  isMissingTermSubjectsMinutesColumnError(error: unknown): boolean {
    if (!error || typeof error !== "object") return false;
    const e = error as { code?: string; message?: string };
    const code = e.code || "";
    const msg = (e.message || "").toLowerCase();
    return (
      (code === "42703" || code === "PGRST204" || msg.includes("does not exist") || msg.includes("schema cache")) &&
      msg.includes("minutes_per_week")
    );
  },

  async fetchTermSubjectConfigs(termId: string): Promise<{
    configs: Array<{ subject_id: string; minutes_per_week: number | null }>;
    tableMissing: boolean;
  }> {
    if (!termId) return { configs: [], tableMissing: false };
    const res = await supabase
      .from("term_subjects")
      .select("subject_id, minutes_per_week")
      .eq("term_id", termId);

    if (res.error && this.isMissingTermSubjectsMinutesColumnError(res.error)) {
      const fallbackRes = await supabase
        .from("term_subjects")
        .select("subject_id")
        .eq("term_id", termId);
      if (fallbackRes.error) {
        if (this.isMissingTermSubjectsTableError(fallbackRes.error)) {
          return { configs: [], tableMissing: true };
        }
        console.error("Error fetching term_subjects:", fallbackRes.error);
        throw fallbackRes.error;
      }
      return {
        configs: ((fallbackRes.data || []) as Array<{ subject_id: string }>).map((r) => ({
          subject_id: r.subject_id,
          minutes_per_week: null,
        })),
        tableMissing: false,
      };
    }

    if (res.error) {
      if (this.isMissingTermSubjectsTableError(res.error)) {
        return { configs: [], tableMissing: true };
      }
      console.error("Error fetching term_subjects:", res.error);
      throw res.error;
    }

    return {
      configs: ((res.data || []) as Array<{ subject_id: string; minutes_per_week?: number | null }>).map(
        (r) => ({
          subject_id: r.subject_id,
          minutes_per_week:
            r.minutes_per_week != null && Number(r.minutes_per_week) > 0
              ? Number(r.minutes_per_week)
              : null,
        })
      ),
      tableMissing: false,
    };
  },

  async fetchTermSubjectIds(
    termId: string
  ): Promise<{ subjectIds: string[]; tableMissing: boolean }> {
    const { configs, tableMissing } = await this.fetchTermSubjectConfigs(termId);
    return {
      subjectIds: configs.map((c) => c.subject_id),
      tableMissing,
    };
  },

  async fetchAllTermSubjects(): Promise<{
    rows: Array<{ term_id: string; subject_id: string; minutes_per_week: number | null }>;
    tableMissing: boolean;
  }> {
    const res = await supabase
      .from("term_subjects")
      .select("term_id, subject_id, minutes_per_week");

    if (res.error && this.isMissingTermSubjectsMinutesColumnError(res.error)) {
      const fallbackRes = await supabase
        .from("term_subjects")
        .select("term_id, subject_id");
      if (fallbackRes.error) {
        if (this.isMissingTermSubjectsTableError(fallbackRes.error)) {
          return { rows: [], tableMissing: true };
        }
        throw fallbackRes.error;
      }
      return {
        rows: ((fallbackRes.data || []) as Array<{ term_id: string; subject_id: string }>).map(
          (r) => ({
            term_id: r.term_id,
            subject_id: r.subject_id,
            minutes_per_week: null,
          })
        ),
        tableMissing: false,
      };
    }

    if (res.error) {
      if (this.isMissingTermSubjectsTableError(res.error)) {
        return { rows: [], tableMissing: true };
      }
      console.error("Error fetching all term_subjects:", res.error);
      throw res.error;
    }

    return {
      rows: (
        (res.data || []) as Array<{
          term_id: string;
          subject_id: string;
          minutes_per_week?: number | null;
        }>
      ).map((r) => ({
        term_id: r.term_id,
        subject_id: r.subject_id,
        minutes_per_week:
          r.minutes_per_week != null && Number(r.minutes_per_week) > 0
            ? Number(r.minutes_per_week)
            : null,
      })),
      tableMissing: false,
    };
  },

  async fetchAllTermLoadRefs(): Promise<
    Array<{
      id: string;
      term_id: string;
      subject_id: string;
      section_id: string;
      teacher_id: string | null;
      teaching_minutes_weekly: number | null;
      target_minutes_weekly: number | null;
      is_plotted: boolean;
    }>
  > {
    const [loadsRes, entriesRes] = await Promise.all([
      supabase
        .from("teacher_subject_loads")
        .select("id, term_id, subject_id, section_id, teacher_id, teaching_minutes_weekly, target_minutes_weekly"),
      supabase
        .from("schedule_entries")
        .select("load_id")
        .not("load_id", "is", null),
    ]);

    if (loadsRes.error) {
      console.error("Error fetching term load refs:", loadsRes.error);
      return [];
    }

    const plottedIds = new Set<string>();
    for (const e of (entriesRes.data || []) as Array<{ load_id?: string | null }>) {
      if (e.load_id) plottedIds.add(e.load_id);
    }

    return (
      (loadsRes.data || []) as Array<{
        id: string;
        term_id: string;
        subject_id: string;
        section_id: string;
        teacher_id: string | null;
        teaching_minutes_weekly: number | null;
        target_minutes_weekly: number | null;
      }>
    ).map((l) => ({
      ...l,
      is_plotted: plottedIds.has(l.id),
    }));
  },

  async setSubjectTerms(
    subjectId: string,
    offerings: Array<{
      term_id: string;
      minutes_per_week: number | null;
      section_ids?: string[];
      section_minutes_by_id?: Record<string, number | null>;
    }>,
    fallbackCatalogMinutes?: number,
    allSections: Section[] = []
  ): Promise<void> {
    if (!subjectId) return;
    let res = await supabase
      .from("term_subjects")
      .select("term_id, minutes_per_week")
      .eq("subject_id", subjectId);

    if (res.error && this.isMissingTermSubjectsMinutesColumnError(res.error)) {
      const fallback = await supabase
        .from("term_subjects")
        .select("term_id")
        .eq("subject_id", subjectId);
      if (fallback.error) {
        if (this.isMissingTermSubjectsTableError(fallback.error)) return;
        throw fallback.error;
      }
      res = {
        ...fallback,
        data: ((fallback.data || []) as Array<{ term_id: string }>).map((r) => ({
          term_id: r.term_id,
          minutes_per_week: null,
        })),
      };
    } else if (res.error) {
      if (this.isMissingTermSubjectsTableError(res.error)) return;
      throw res.error;
    }

    const existingMap = new Map<string, number | null>(
      ((res.data || []) as Array<{ term_id: string; minutes_per_week?: number | null }>).map(
        (r) => [
          r.term_id,
          r.minutes_per_week != null && Number(r.minutes_per_week) > 0
            ? Number(r.minutes_per_week)
            : null,
        ]
      )
    );

    const normalized = offerings.map((o) => ({
      term_id: o.term_id,
      minutes_per_week:
        o.minutes_per_week != null && Number(o.minutes_per_week) > 0
          ? Math.round(Number(o.minutes_per_week))
          : null,
      section_ids: o.section_ids,
      section_minutes_by_id: o.section_minutes_by_id,
    }));
    const desiredIds = new Set(normalized.map((o) => o.term_id));

    const toDelete = Array.from(existingMap.keys()).filter((tid) => !desiredIds.has(tid));
    if (toDelete.length > 0) {
      const { error: delErr } = await supabase
        .from("term_subjects")
        .delete()
        .eq("subject_id", subjectId)
        .in("term_id", toDelete);
      if (delErr) throw delErr;

      // Remove unplotted unassigned Draft loads in unchecked terms
      await supabase
        .from("teacher_subject_loads")
        .delete()
        .eq("subject_id", subjectId)
        .in("term_id", toDelete)
        .is("teacher_id", null)
        .eq("status", "Draft");
    }

    const toUpsert = normalized
      .filter((o) => !existingMap.has(o.term_id) || existingMap.get(o.term_id) !== o.minutes_per_week)
      .map((o) => ({
        term_id: o.term_id,
        subject_id: subjectId,
        minutes_per_week: o.minutes_per_week,
      }));

    if (toUpsert.length > 0) {
      let { error: insErr } = await supabase
        .from("term_subjects")
        .upsert(toUpsert, { onConflict: "term_id,subject_id" });
      if (insErr && this.isMissingTermSubjectsMinutesColumnError(insErr)) {
        const retry = await supabase
          .from("term_subjects")
          .upsert(
            toUpsert.map((r) => ({ term_id: r.term_id, subject_id: r.subject_id })),
            { onConflict: "term_id,subject_id" }
          );
        insErr = retry.error;
      }
      if (insErr) throw insErr;

      for (const row of toUpsert) {
        const matchingOffering = normalized.find((o) => o.term_id === row.term_id);
        if (matchingOffering?.section_minutes_by_id) continue;
        const effectiveMins = row.minutes_per_week ?? fallbackCatalogMinutes;
        if (effectiveMins && effectiveMins > 0) {
          await this.syncTermSubjectMinutesToLoads(row.term_id, subjectId, effectiveMins);
        }
      }
    }

    // Sync section allocations per checked term (creating unassigned Draft loads for newly checked sections)
    const sectionAllocOfferings = normalized.filter((o) => o.section_ids !== undefined);
    if (sectionAllocOfferings.length > 0) {
      const [existingLoadsRes, existingEntriesRes] = await Promise.all([
        supabase
          .from("teacher_subject_loads")
          .select("id, term_id, section_id, teacher_id")
          .eq("subject_id", subjectId),
        supabase
          .from("schedule_entries")
          .select("load_id")
          .eq("subject_id", subjectId)
          .not("load_id", "is", null),
      ]);

      const plottedLoadIds = new Set<string>();
      for (const e of (existingEntriesRes.data || []) as Array<{ load_id?: string | null }>) {
        if (e.load_id) plottedLoadIds.add(e.load_id);
      }

      const existingLoads = (existingLoadsRes.data || []) as Array<{
        id: string;
        term_id: string;
        section_id: string;
        teacher_id: string | null;
      }>;
      const sectionById = new Map(allSections.map((s) => [s.id, s]));

      const loadsToInsert: Array<Record<string, unknown>> = [];
      const loadIdsToDelete: string[] = [];

      for (const offering of sectionAllocOfferings) {
        const desiredSecSet = new Set(offering.section_ids || []);
        const termExisting = existingLoads.filter((l) => l.term_id === offering.term_id);
        const existingSecSet = new Set(termExisting.map((l) => l.section_id));
        const effectiveMins = offering.minutes_per_week ?? fallbackCatalogMinutes ?? 240;

        for (const secId of desiredSecSet) {
          const customSecMinsRaw = offering.section_minutes_by_id?.[secId];
          const secMins =
            customSecMinsRaw != null && Number(customSecMinsRaw) > 0
              ? Math.round(Number(customSecMinsRaw))
              : effectiveMins;

          if (!existingSecSet.has(secId)) {
            const sec = sectionById.get(secId);
            loadsToInsert.push({
              term_id: offering.term_id,
              teacher_id: null,
              subject_id: subjectId,
              section_id: secId,
              room_id: sec?.room_id || null,
              teaching_minutes_weekly: secMins,
              target_minutes_weekly: secMins,
              ancillary_minutes_weekly: 0,
              ancillary_description: null,
              status: "Draft",
            });
          } else if (offering.section_minutes_by_id) {
            // Update target_minutes_weekly per section for single-teacher loads (leaving multi-teacher splits intact)
            const matchingLoads = termExisting.filter((l) => l.section_id === secId);
            if (matchingLoads.length === 1 && matchingLoads[0]) {
              const single = matchingLoads[0];
              const isPlotted = plottedLoadIds.has(single.id);
              const payload = isPlotted
                ? { target_minutes_weekly: secMins }
                : { target_minutes_weekly: secMins, teaching_minutes_weekly: secMins };
              const { error: updErr } = await supabase
                .from("teacher_subject_loads")
                .update(payload)
                .eq("id", single.id);
              if (updErr) throw updErr;
            }
          }
        }

        for (const ex of termExisting) {
          if (
            !desiredSecSet.has(ex.section_id) &&
            ex.teacher_id === null &&
            !plottedLoadIds.has(ex.id)
          ) {
            loadIdsToDelete.push(ex.id);
          }
        }
      }

      if (loadIdsToDelete.length > 0) {
        const { error: delLoadErr } = await supabase
          .from("teacher_subject_loads")
          .delete()
          .in("id", loadIdsToDelete);
        if (delLoadErr) throw delLoadErr;
      }

      if (loadsToInsert.length > 0) {
        const { error: insLoadErr } = await supabase
          .from("teacher_subject_loads")
          .insert(loadsToInsert);
        if (insLoadErr) throw insLoadErr;
      }
    }
  },

  async syncTermSubjectMinutesToLoads(
    termId: string,
    subjectId: string,
    minutesPerWeek: number
  ): Promise<void> {
    if (!termId || !subjectId || !Number.isFinite(minutesPerWeek) || minutesPerWeek <= 0) {
      return;
    }

    const [loadsRes, entriesRes] = await Promise.all([
      supabase
        .from("teacher_subject_loads")
        .select("id, section_id")
        .eq("term_id", termId)
        .eq("subject_id", subjectId),
      supabase
        .from("schedule_entries")
        .select("load_id")
        .eq("term_id", termId)
        .eq("subject_id", subjectId),
    ]);

    if (loadsRes.error || !loadsRes.data || loadsRes.data.length === 0) return;

    const loads = loadsRes.data as Array<{ id: string; section_id: string }>;
    const countBySection = new Map<string, number>();
    for (const l of loads) {
      countBySection.set(l.section_id, (countBySection.get(l.section_id) || 0) + 1);
    }

    const plottedLoadIds = new Set<string>();
    for (const e of (entriesRes.data || []) as Array<{ load_id?: string | null }>) {
      if (e.load_id) plottedLoadIds.add(e.load_id);
    }

    // Update target_minutes_weekly for single-teacher loads of that subject in this term
    // (preserving split co-teacher allocations), and sync teaching_minutes_weekly if unplotted.
    const singleLoadIds = loads
      .filter((l) => (countBySection.get(l.section_id) || 0) === 1)
      .map((l) => l.id);

    if (singleLoadIds.length === 0) return;

    const unplottedIds = singleLoadIds.filter((id) => !plottedLoadIds.has(id));
    const plottedIds = singleLoadIds.filter((id) => plottedLoadIds.has(id));

    if (unplottedIds.length > 0) {
      await supabase
        .from("teacher_subject_loads")
        .update({
          target_minutes_weekly: minutesPerWeek,
          teaching_minutes_weekly: minutesPerWeek,
        })
        .in("id", unplottedIds);
    }

    if (plottedIds.length > 0) {
      await supabase
        .from("teacher_subject_loads")
        .update({
          target_minutes_weekly: minutesPerWeek,
        })
        .in("id", plottedIds);
    }
  },

  async addTermSubject(
    termId: string,
    subjectId: string,
    minutesPerWeek?: number | null
  ): Promise<void> {
    if (!termId || !subjectId) return;
    const payload: Record<string, unknown> = { term_id: termId, subject_id: subjectId };
    if (minutesPerWeek !== undefined) {
      payload.minutes_per_week =
        minutesPerWeek != null && Number(minutesPerWeek) > 0 ? Number(minutesPerWeek) : null;
    }

    let { error } = await supabase
      .from("term_subjects")
      .upsert(payload, { onConflict: "term_id,subject_id" });

    if (error && this.isMissingTermSubjectsMinutesColumnError(error)) {
      const retry = await supabase
        .from("term_subjects")
        .upsert({ term_id: termId, subject_id: subjectId }, { onConflict: "term_id,subject_id" });
      error = retry.error;
    }

    if (error && !this.isMissingTermSubjectsTableError(error)) {
      console.error("Error adding subject to term:", error);
      throw error;
    }
  },

  async updateTermSubjectMinutes(
    termId: string,
    subjectId: string,
    minutesPerWeek: number | null,
    fallbackCatalogMinutes?: number
  ): Promise<void> {
    if (!termId || !subjectId) return;
    const cleanOverride =
      minutesPerWeek != null && Number(minutesPerWeek) > 0 ? Math.round(Number(minutesPerWeek)) : null;

    const { error } = await supabase
      .from("term_subjects")
      .upsert(
        {
          term_id: termId,
          subject_id: subjectId,
          minutes_per_week: cleanOverride,
        },
        { onConflict: "term_id,subject_id" }
      );

    if (error) {
      console.error("Error updating term subject minutes:", error);
      throw error;
    }

    const effectiveMinutes = cleanOverride ?? fallbackCatalogMinutes;
    if (effectiveMinutes && effectiveMinutes > 0) {
      await this.syncTermSubjectMinutesToLoads(termId, subjectId, effectiveMinutes);
    }
  },

  async removeTermSubject(termId: string, subjectId: string): Promise<void> {
    if (!termId || !subjectId) return;
    const { error } = await supabase
      .from("term_subjects")
      .delete()
      .eq("term_id", termId)
      .eq("subject_id", subjectId);

    if (error) {
      console.error("Error removing subject from term:", error);
      throw error;
    }
  },

  async setTermSubjects(
    termId: string,
    subjectEntries: string[] | Array<{ subject_id: string; minutes_per_week?: number | null }>,
    catalogMinutesById?: Record<string, number>
  ): Promise<void> {
    if (!termId) return;
    const { configs: existingConfigs, tableMissing } = await this.fetchTermSubjectConfigs(termId);
    if (tableMissing) {
      throw new Error(
        "The term_subjects table is missing in Supabase. Please run migration 032_term_subjects.sql first."
      );
    }

    const normalizedEntries: Array<{ subject_id: string; minutes_per_week: number | null }> =
      subjectEntries.map((entry) =>
        typeof entry === "string"
          ? { subject_id: entry, minutes_per_week: null }
          : {
              subject_id: entry.subject_id,
              minutes_per_week:
                entry.minutes_per_week != null && Number(entry.minutes_per_week) > 0
                  ? Math.round(Number(entry.minutes_per_week))
                  : null,
            }
      );

    const existingMap = new Map<string, number | null>(
      existingConfigs.map((c) => [c.subject_id, c.minutes_per_week])
    );
    const desiredMap = new Map<string, number | null>(
      normalizedEntries.map((e) => [e.subject_id, e.minutes_per_week])
    );

    const toUpsert = normalizedEntries
      .filter(
        (e) =>
          !existingMap.has(e.subject_id) || existingMap.get(e.subject_id) !== e.minutes_per_week
      )
      .map((e) => ({
        term_id: termId,
        subject_id: e.subject_id,
        minutes_per_week: e.minutes_per_week,
      }));

    const toDelete = Array.from(existingMap.keys()).filter((id) => !desiredMap.has(id));

    if (toDelete.length > 0) {
      const { error: delErr } = await supabase
        .from("term_subjects")
        .delete()
        .eq("term_id", termId)
        .in("subject_id", toDelete);
      if (delErr) throw delErr;
    }

    if (toUpsert.length > 0) {
      let { error: insErr } = await supabase
        .from("term_subjects")
        .upsert(toUpsert, { onConflict: "term_id,subject_id" });
      if (insErr && this.isMissingTermSubjectsMinutesColumnError(insErr)) {
        const retry = await supabase
          .from("term_subjects")
          .upsert(
            toUpsert.map((r) => ({ term_id: r.term_id, subject_id: r.subject_id })),
            { onConflict: "term_id,subject_id" }
          );
        insErr = retry.error;
      }
      if (insErr) throw insErr;

      // Sync any customized minutes_per_week to existing single-teacher loads in this term
      for (const row of toUpsert) {
        if (existingMap.has(row.subject_id) && existingMap.get(row.subject_id) !== row.minutes_per_week) {
          const effectiveMins =
            row.minutes_per_week ?? catalogMinutesById?.[row.subject_id];
          if (effectiveMins && effectiveMins > 0) {
            await this.syncTermSubjectMinutesToLoads(termId, row.subject_id, effectiveMins);
          }
        }
      }
    }
  },

  async populateTermSubjects(params: {
    targetTermId: string;
    mode: "from-term" | "from-catalog" | "from-loads";
    sourceTermId?: string;
    includeJhs: boolean;
    includeShs: boolean;
    clearExisting?: boolean;
  }): Promise<{ insertedCount: number; skippedCount: number; clearedCount: number }> {
    const { targetTermId, mode, sourceTermId, includeJhs, includeShs, clearExisting = false } = params;
    if (!targetTermId) throw new Error("Target term is required.");
    if (!includeJhs && !includeShs) {
      throw new Error("Please select at least JHS or SHS subjects to populate.");
    }

    const allCatalog = await this.fetchSubjects();
    const levelAllowedIds = new Set(
      allCatalog
        .filter((s) => (s.grade_level <= 10 ? includeJhs : includeShs))
        .map((s) => s.id)
    );

    const candidateMinutesMap = new Map<string, number | null>();

    if (mode === "from-catalog") {
      levelAllowedIds.forEach((id) => candidateMinutesMap.set(id, null));
    } else if (mode === "from-term") {
      if (!sourceTermId) throw new Error("Please select a source academic term.");
      if (sourceTermId === targetTermId) {
        throw new Error("Source and target academic terms must be different.");
      }

      const { configs: srcTermConfigs, tableMissing } =
        await this.fetchTermSubjectConfigs(sourceTermId);
      if (tableMissing) {
        throw new Error(
          "The term_subjects table is missing in Supabase. Please run migration 032_term_subjects.sql first."
        );
      }

      if (srcTermConfigs.length > 0) {
        srcTermConfigs
          .filter((c) => levelAllowedIds.has(c.subject_id))
          .forEach((c) => candidateMinutesMap.set(c.subject_id, c.minutes_per_week));
      } else {
        // Fallback: infer from source term's loads & schedule entries if term_subjects wasn't populated yet
        const [loadsRes, schedRes] = await Promise.all([
          supabase.from("teacher_subject_loads").select("subject_id").eq("term_id", sourceTermId),
          supabase.from("schedule_entries").select("subject_id").eq("term_id", sourceTermId),
        ]);
        ((loadsRes.data || []) as Array<{ subject_id: string }>).forEach((r) => {
          if (levelAllowedIds.has(r.subject_id)) candidateMinutesMap.set(r.subject_id, null);
        });
        ((schedRes.data || []) as Array<{ subject_id: string }>).forEach((r) => {
          if (levelAllowedIds.has(r.subject_id)) candidateMinutesMap.set(r.subject_id, null);
        });
      }
    } else {
      // mode === "from-loads": infer from target term's existing loads, schedule entries, & section_subjects
      const [loadsRes, schedRes, secSubRes] = await Promise.all([
        supabase.from("teacher_subject_loads").select("subject_id").eq("term_id", targetTermId),
        supabase.from("schedule_entries").select("subject_id").eq("term_id", targetTermId),
        supabase.from("section_subjects").select("subject_id").eq("term_id", targetTermId),
      ]);
      ((loadsRes.data || []) as Array<{ subject_id: string }>).forEach((r) => {
        if (levelAllowedIds.has(r.subject_id)) candidateMinutesMap.set(r.subject_id, null);
      });
      ((schedRes.data || []) as Array<{ subject_id: string }>).forEach((r) => {
        if (levelAllowedIds.has(r.subject_id)) candidateMinutesMap.set(r.subject_id, null);
      });
      ((secSubRes.data || []) as Array<{ subject_id: string }>).forEach((r) => {
        if (levelAllowedIds.has(r.subject_id)) candidateMinutesMap.set(r.subject_id, null);
      });
    }

    const { subjectIds: existingTargetIds, tableMissing } =
      await this.fetchTermSubjectIds(targetTermId);
    if (tableMissing) {
      throw new Error(
        "The term_subjects table is missing in Supabase. Please run migration 032_term_subjects.sql first."
      );
    }

    let clearedCount = 0;
    const existingSet = new Set(existingTargetIds);

    if (clearExisting && existingSet.size > 0) {
      const { error: delErr } = await supabase
        .from("term_subjects")
        .delete()
        .eq("term_id", targetTermId);
      if (delErr) throw delErr;
      clearedCount = existingSet.size;
      existingSet.clear();
    }

    const uniqueCandidateIds = Array.from(candidateMinutesMap.keys());
    const toInsert = uniqueCandidateIds
      .filter((id) => !existingSet.has(id))
      .map((subject_id) => ({
        term_id: targetTermId,
        subject_id,
        minutes_per_week: candidateMinutesMap.get(subject_id) ?? null,
      }));
    const skippedCount = uniqueCandidateIds.length - toInsert.length;

    if (toInsert.length > 0) {
      let { error: insErr } = await supabase
        .from("term_subjects")
        .upsert(toInsert, { onConflict: "term_id,subject_id" });
      if (insErr && this.isMissingTermSubjectsMinutesColumnError(insErr)) {
        const retry = await supabase
          .from("term_subjects")
          .upsert(
            toInsert.map((r) => ({ term_id: r.term_id, subject_id: r.subject_id })),
            { onConflict: "term_id,subject_id" }
          );
        insErr = retry.error;
      }
      if (insErr) throw insErr;
    }

    return {
      insertedCount: toInsert.length,
      skippedCount,
      clearedCount,
    };
  },

  // ==========================================
  // 5. BELL SCHEDULE & TIME SLOTS
  // ==========================================
  async fetchTimeSlots(): Promise<TimeSlot[]> {
    const { data, error } = await supabase
      .from("time_slots")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("start_time", { ascending: true });

    if (error) {
      console.error("Error fetching time slots:", error);
      throw error;
    }
    return (data || []) as TimeSlot[];
  },

  async createTimeSlot(timeSlot: Omit<TimeSlot, "id">): Promise<TimeSlot> {
    const { data, error } = await supabase
      .from("time_slots")
      .insert({
        slot_number: timeSlot.slot_number,
        slot_label: timeSlot.slot_label.trim(),
        start_time: timeSlot.start_time,
        end_time: timeSlot.end_time,
        duration_minutes: timeSlot.duration_minutes,
        slot_type: timeSlot.slot_type,
        sort_order: timeSlot.sort_order,
      })
      .select()
      .single();

    if (error) {
      console.error("Error creating time slot:", error);
      throw error;
    }
    return data as TimeSlot;
  },

  async updateTimeSlot(id: string, updates: Partial<TimeSlot>): Promise<TimeSlot> {
    const updatePayload: Record<string, unknown> = {};
    if (updates.slot_number !== undefined) updatePayload.slot_number = updates.slot_number;
    if (updates.slot_label !== undefined) updatePayload.slot_label = updates.slot_label.trim();
    if (updates.start_time !== undefined) updatePayload.start_time = updates.start_time;
    if (updates.end_time !== undefined) updatePayload.end_time = updates.end_time;
    if (updates.duration_minutes !== undefined) updatePayload.duration_minutes = updates.duration_minutes;
    if (updates.slot_type !== undefined) updatePayload.slot_type = updates.slot_type;
    if (updates.sort_order !== undefined) updatePayload.sort_order = updates.sort_order;

    const { data, error } = await supabase
      .from("time_slots")
      .update(updatePayload)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("Error updating time slot:", error);
      throw error;
    }
    return data as TimeSlot;
  },

  async deleteTimeSlot(id: string): Promise<void> {
    const { error } = await supabase.from("time_slots").delete().eq("id", id);
    if (error) {
      console.error("Error deleting time slot:", error);
      throw error;
    }
  },

  async fetchTimeSlotOverrides(): Promise<TimeSlotOverride[]> {
    const { data, error } = await supabase
      .from("time_slot_overrides")
      .select("*")
      .order("scope_type", { ascending: true });

    if (error) {
      console.error("Error fetching time slot overrides:", error);
      throw error;
    }
    return (data || []) as TimeSlotOverride[];
  },

  async upsertTimeSlotOverride(payload: {
    time_slot_id: string;
    scope_type: TimeSlotScopeType;
    section_id: string | null;
    start_time: string;
    end_time: string;
    duration_minutes: number;
    slot_label?: string | null;
    slot_type?: TimeSlot["slot_type"] | null;
  }): Promise<TimeSlotOverride> {
    const normalizedSectionId =
      payload.scope_type === "SECTION" ? payload.section_id : null;

    let existingQuery = supabase
      .from("time_slot_overrides")
      .select("id")
      .eq("time_slot_id", payload.time_slot_id)
      .eq("scope_type", payload.scope_type);

    existingQuery = normalizedSectionId
      ? existingQuery.eq("section_id", normalizedSectionId)
      : existingQuery.is("section_id", null);

    const { data: existing, error: fetchError } = await existingQuery.maybeSingle();
    if (fetchError) {
      console.error("Error checking existing time slot override:", fetchError);
      throw fetchError;
    }

    const rowPayload = {
      start_time: payload.start_time,
      end_time: payload.end_time,
      duration_minutes: payload.duration_minutes,
      slot_label: payload.slot_label?.trim() || null,
      slot_type: payload.slot_type || null,
      updated_at: new Date().toISOString(),
    };

    if (existing?.id) {
      const { data, error } = await supabase
        .from("time_slot_overrides")
        .update(rowPayload)
        .eq("id", existing.id)
        .select()
        .single();
      if (error) {
        console.error("Error updating time slot override:", error);
        throw error;
      }
      return data as TimeSlotOverride;
    }

    const { data, error } = await supabase
      .from("time_slot_overrides")
      .insert([
        {
          time_slot_id: payload.time_slot_id,
          scope_type: payload.scope_type,
          section_id: normalizedSectionId,
          ...rowPayload,
        },
      ])
      .select()
      .single();

    if (error) {
      console.error("Error creating time slot override:", error);
      throw error;
    }
    return data as TimeSlotOverride;
  },

  async deleteTimeSlotOverride(id: string): Promise<void> {
    const { error } = await supabase
      .from("time_slot_overrides")
      .delete()
      .eq("id", id);
    if (error) {
      console.error("Error deleting time slot override:", error);
      throw error;
    }
  },

  async clearTimeSlotOverridesForScope(
    scopeType: TimeSlotScopeType,
    sectionId?: string | null
  ): Promise<void> {
    let query = supabase
      .from("time_slot_overrides")
      .delete()
      .eq("scope_type", scopeType);

    if (scopeType === "SECTION") {
      if (!sectionId) return;
      query = query.eq("section_id", sectionId);
    } else {
      query = query.is("section_id", null);
    }

    const { error } = await query;
    if (error) {
      console.error("Error clearing time slot overrides:", error);
      throw error;
    }
  },

  // ==========================================
  // 6. ROOMS & LABORATORIES
  // ==========================================
  async fetchRooms(): Promise<Room[]> {
    const { data, error } = await supabase
      .from("rooms_catalog")
      .select("*")
      .order("room_number", { ascending: true });

    if (error) {
      console.error("Error fetching rooms catalog:", error);
      throw error;
    }
    return (data || []) as Room[];
  },

  async createRoom(room: Omit<Room, "id" | "created_at">): Promise<Room> {
    const { data, error } = await supabase
      .from("rooms_catalog")
      .insert({
        room_number: room.room_number.trim(),
        room_name: room.room_name.trim(),
        room_type: room.room_type,
        capacity: room.capacity || 45,
        is_specialized: room.is_specialized || false,
      })
      .select()
      .single();

    if (error) {
      console.error("Error creating room:", error);
      throw error;
    }
    return data as Room;
  },

  async updateRoom(id: string, updates: Partial<Room>): Promise<Room> {
    const updatePayload: Record<string, unknown> = {};
    if (updates.room_number !== undefined) updatePayload.room_number = updates.room_number.trim();
    if (updates.room_name !== undefined) updatePayload.room_name = updates.room_name.trim();
    if (updates.room_type !== undefined) updatePayload.room_type = updates.room_type;
    if (updates.capacity !== undefined) updatePayload.capacity = updates.capacity;
    if (updates.is_specialized !== undefined) updatePayload.is_specialized = updates.is_specialized;

    const { data, error } = await supabase
      .from("rooms_catalog")
      .update(updatePayload)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("Error updating room:", error);
      throw error;
    }
    return data as Room;
  },

  async deleteRoom(id: string): Promise<void> {
    const { error } = await supabase.from("rooms_catalog").delete().eq("id", id);
    if (error) {
      console.error("Error deleting room:", error);
      throw error;
    }
  },

  // ==========================================
  // 7. INSTITUTIONAL SCHOOL SETTINGS
  // ==========================================
  async fetchSchoolSettings(): Promise<SchoolSettings> {
    const { data, error } = await supabase
      .from("school_settings")
      .select("*")
      .limit(1)
      .single();

    if (error) {
      console.warn("Error fetching school settings, returning default fallback:", error);
      return {
        id: "default-settings",
        school_name: "FERMIN TAYABAS NATIONAL HIGH SCHOOL",
        school_id: "302851",
        region: "REGION VII",
        division: "DIVISION OF BOHOL",
        district: "DISTRICT OF CALAPE",
        address: "Cabayugan, Calape, Bohol",
        principal_name: "Pee Jay Baslan, EdD",
        principal_designation: "School-in-Charge",
        psds_name: "MA. TERESITA I. ALAMPAYAN, PhD",
        psds_designation: "Public Schools District Supervisor",
        sds_name: "FAY C. LUAREZ EdD, PhD TM, CESO V",
        sds_designation: "Schools Division Superintendent",
        jhs_coordinator_name: "MAURINE D. CUARIO",
        jhs_coordinator_designation: "Teacher III / JHS Coordinator",
        shs_coordinator_name: "DELLIE T. VIGONTE",
        shs_coordinator_designation: "Teacher III / SHS Coordinator",
      };
    }
    return data as SchoolSettings;
  },

  async updateSchoolSettings(
    settings: Partial<SchoolSettings>
  ): Promise<SchoolSettings> {
    const { data: existing } = await supabase
      .from("school_settings")
      .select("id")
      .limit(1)
      .single();

    if (existing?.id) {
      const { data, error } = await supabase
        .from("school_settings")
        .update({
          school_name: settings.school_name,
          school_id: settings.school_id,
          region: settings.region,
          division: settings.division,
          district: settings.district,
          address: settings.address,
          principal_name: settings.principal_name,
          principal_designation: settings.principal_designation,
          psds_name: settings.psds_name,
          psds_designation: settings.psds_designation,
          sds_name: settings.sds_name,
          sds_designation: settings.sds_designation,
          jhs_coordinator_name: settings.jhs_coordinator_name,
          jhs_coordinator_designation: settings.jhs_coordinator_designation,
          shs_coordinator_name: settings.shs_coordinator_name,
          shs_coordinator_designation: settings.shs_coordinator_designation,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id)
        .select()
        .single();

      if (error) throw error;
      return data as SchoolSettings;
    } else {
      const { data, error } = await supabase
        .from("school_settings")
        .insert({
          school_name: settings.school_name || "FERMIN TAYABAS NATIONAL HIGH SCHOOL",
          school_id: settings.school_id || "302851",
          region: settings.region || "REGION VII",
          division: settings.division || "DIVISION OF BOHOL",
          district: settings.district || "DISTRICT OF CALAPE",
          address: settings.address || "Cabayugan, Calape, Bohol",
          principal_name: settings.principal_name || "Pee Jay Baslan, EdD",
          principal_designation: settings.principal_designation || "School-in-Charge",
          psds_name: settings.psds_name || "MA. TERESITA I. ALAMPAYAN, PhD",
          psds_designation: settings.psds_designation || "Public Schools District Supervisor",
          sds_name: settings.sds_name || "FAY C. LUAREZ EdD, PhD TM, CESO V",
          sds_designation: settings.sds_designation || "Schools Division Superintendent",
          jhs_coordinator_name: settings.jhs_coordinator_name || "MAURINE D. CUARIO",
          jhs_coordinator_designation: settings.jhs_coordinator_designation || "Teacher III / JHS Coordinator",
          shs_coordinator_name: settings.shs_coordinator_name || "DELLIE T. VIGONTE",
          shs_coordinator_designation: settings.shs_coordinator_designation || "Teacher III / SHS Coordinator",
        })
        .select()
        .single();

      if (error) throw error;
      return data as SchoolSettings;
    }
  },
};
