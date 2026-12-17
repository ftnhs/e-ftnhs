/**
 * rpmsCotService.ts
 * Supabase Data Layer for PMES (COI/NCOI) Portfolio & Classroom Observation Tool (COT)
 * School: Fermin Tayabas National High School (School ID: 302851)
 */

import { supabase } from "../lib/supabase";
import type {
  COTObservation,
  PMESPortfolioItem,
  RPMSPortfolioItem,
} from "../types";

export interface CreateCOTObservationPayload {
  term_id: string;
  observer_id: string;
  teacher_id: string;
  subject_id?: string | null;
  section_id?: string | null;
  observation_date: string;
  observation_period: "Observation 1" | "Observation 2" | "Observation 3";
  indicator_ratings: Record<string, number>;
  post_conference_notes?: string;
  strengths?: string;
  areas_for_improvement?: string;
  status?: "Scheduled" | "Completed" | "Conferred";
}

export async function fetchCOTObservations(
  termId?: string,
  teacherId?: string
): Promise<COTObservation[]> {
  try {
    let query = supabase
      .from("cot_observations")
      .select(`
        *,
        teacher:profiles!cot_observations_teacher_id_fkey(id, full_name, email, department),
        observer:profiles!cot_observations_observer_id_fkey(id, full_name, email),
        subject:subjects_catalog!cot_observations_subject_id_fkey(id, subject_name, subject_code),
        section:sections!cot_observations_section_id_fkey(id, section_name, grade_level)
      `)
      .order("observation_date", { ascending: false });

    if (termId) query = query.eq("term_id", termId);
    if (teacherId) query = query.eq("teacher_id", teacherId);

    const { data, error } = await query;
    if (error) {
      console.error("fetchCOTObservations error:", error);
      return [];
    }

    return (data || []) as COTObservation[];
  } catch (err) {
    console.error("fetchCOTObservations exception:", err);
    return [];
  }
}

export async function createCOTObservation(
  payload: CreateCOTObservationPayload
): Promise<{ success: boolean; data?: COTObservation; error?: string }> {
  try {
    const ratings = Object.values(payload.indicator_ratings);
    const avg =
      ratings.length > 0
        ? Number(
            (
              ratings.reduce((sum, r) => sum + Number(r), 0) / ratings.length
            ).toFixed(2)
          )
        : 0.0;

    const { data, error } = await supabase
      .from("cot_observations")
      .insert({
        term_id: payload.term_id,
        observer_id: payload.observer_id,
        teacher_id: payload.teacher_id,
        subject_id: payload.subject_id || null,
        section_id: payload.section_id || null,
        observation_date: payload.observation_date,
        observation_period: payload.observation_period,
        indicator_ratings: payload.indicator_ratings,
        average_rating: avg,
        post_conference_notes: payload.post_conference_notes || null,
        strengths: payload.strengths || null,
        areas_for_improvement: payload.areas_for_improvement || null,
        status: payload.status || "Completed",
      })
      .select(`
        *,
        teacher:profiles!cot_observations_teacher_id_fkey(id, full_name, email, department),
        observer:profiles!cot_observations_observer_id_fkey(id, full_name, email),
        subject:subjects_catalog!cot_observations_subject_id_fkey(id, subject_name, subject_code),
        section:sections!cot_observations_section_id_fkey(id, section_name, grade_level)
      `)
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || "Failed to schedule observation." };
    }

    return { success: true, data: data as COTObservation };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error saving observation.";
    return { success: false, error: msg };
  }
}

export async function fetchRPMSPortfolio(
  termId?: string,
  teacherId?: string
): Promise<RPMSPortfolioItem[]> {
  try {
    let query = supabase
      .from("rpms_portfolio_items")
      .select("*")
      .order("kra_number", { ascending: true })
      .order("objective_number", { ascending: true });

    if (termId) query = query.eq("term_id", termId);
    if (teacherId) query = query.eq("teacher_id", teacherId);

    const { data, error } = await query;
    if (error) {
      console.error("fetchRPMSPortfolio error:", error);
      return [];
    }

    return (data || []) as RPMSPortfolioItem[];
  } catch (err) {
    console.error("fetchRPMSPortfolio exception:", err);
    return [];
  }
}

export const fetchPMESPortfolio = fetchRPMSPortfolio;

export interface CreatePMESPortfolioPayload {
  term_id: string;
  teacher_id: string;
  kra_number: 1 | 2 | 3 | 4 | 5;
  objective_number: number;
  objective_description: string;
  mov_type: string;
  linked_document_type?: string | null;
  linked_document_id?: string | null;
  document_url?: string | null;
  document_name?: string | null;
  status?: "Draft" | "Submitted" | "Verified";
}

export async function createPMESPortfolioItem(
  payload: CreatePMESPortfolioPayload
): Promise<{ success: boolean; data?: PMESPortfolioItem; error?: string }> {
  try {
    const { data, error } = await supabase
      .from("rpms_portfolio_items")
      .insert({
        term_id: payload.term_id,
        teacher_id: payload.teacher_id,
        kra_number: payload.kra_number,
        objective_number: payload.objective_number,
        objective_description: payload.objective_description,
        mov_type: payload.mov_type,
        linked_document_type: payload.linked_document_type || null,
        linked_document_id: payload.linked_document_id || null,
        document_url: payload.document_url || null,
        document_name: payload.document_name || null,
        status: payload.status || "Submitted",
      })
      .select("*")
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || "Failed to save PMES MOV." };
    }
    return { success: true, data: data as PMESPortfolioItem };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Error saving PMES MOV.",
    };
  }
}

const PMES_MOV_ALLOWED_MIME = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/csv",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

/**
 * Validates MIME type and size limits (.pdf <= 25MB, .docx/.pptx <= 15MB, .csv/.xlsx <= 5MB, images <= 10MB)
 * then uploads the supporting MOV document or picture into the Supabase `pmes-movs` bucket.
 */
export async function uploadPMESMovFile(
  file: File,
  teacherId: string
): Promise<{ success: boolean; publicUrl?: string; fileName?: string; error?: string }> {
  try {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const validExt = /^(pdf|doc|docx|xls|xlsx|ppt|pptx|csv|jpg|jpeg|png|webp)$/.test(ext);
    if (!PMES_MOV_ALLOWED_MIME.has(file.type) && !validExt) {
      return {
        success: false,
        error:
          "Unsupported file format. Upload PDF, Word (.docx/.doc), Excel (.xlsx/.csv), PowerPoint (.pptx), or Pictures (.jpg, .png, .webp).",
      };
    }

    const isImage = file.type.startsWith("image/") || /^(jpg|jpeg|png|webp)$/.test(ext);
    const isPdf = file.type === "application/pdf" || ext === "pdf";
    const isSheet = /^(csv|xls|xlsx)$/.test(ext);
    const maxBytes = isPdf
      ? 25 * 1024 * 1024
      : isSheet
        ? 5 * 1024 * 1024
        : isImage
          ? 10 * 1024 * 1024
          : 15 * 1024 * 1024;
    const maxLabel = isPdf ? "25MB" : isSheet ? "5MB" : isImage ? "10MB" : "15MB";

    if (file.size > maxBytes) {
      return {
        success: false,
        error: `"${file.name}" exceeds the ${maxLabel} limit for this file type.`,
      };
    }

    const safeFileName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const storagePath = `${teacherId}/${safeFileName}`;

    const { error: uploadError } = await supabase.storage
      .from("pmes-movs")
      .upload(storagePath, file, {
        cacheControl: "3600",
        upsert: true,
      });

    if (uploadError) {
      return { success: false, error: `Storage upload failed: ${uploadError.message}` };
    }

    const { data: urlData } = supabase.storage
      .from("pmes-movs")
      .getPublicUrl(storagePath);

    return {
      success: true,
      publicUrl: urlData.publicUrl,
      fileName: file.name,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Error uploading supporting MOV file.",
    };
  }
}

export async function deletePMESPortfolioItem(
  itemId: string,
  documentUrl?: string | null
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from("rpms_portfolio_items")
      .delete()
      .eq("id", itemId);
    if (error) return { success: false, error: error.message };

    if (documentUrl && documentUrl.includes("/pmes-movs/")) {
      const storagePath = decodeURIComponent(documentUrl.split("/pmes-movs/")[1] || "");
      if (storagePath) {
        await supabase.storage.from("pmes-movs").remove([storagePath]);
      }
    }

    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Error removing PMES MOV.",
    };
  }
}
