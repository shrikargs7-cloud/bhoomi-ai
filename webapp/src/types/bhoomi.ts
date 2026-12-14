export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EvidenceRef {
  document_id: string;
  document_name: string;
  page: number;
  original_text: string;
  bounding_box?: BoundingBox | null;
}

export interface ExtractedField {
  id?: string;
  field_name: string;
  label: string;
  original_text: string;
  normalized_value: any;
  confidence: number;
  method: string;
  page: number;
  bounding_box?: BoundingBox | null;
  reviewer_value?: any;
  verification_status: string;
  notes?: string | null;
}

export interface DocumentItem {
  id: string;
  filename: string;
  doc_type: string;
  mime_type: string;
  pages_count: number;
  file_size_kb: number;
  upload_timestamp: string;
  file_hash: string;
  language: string;
  extraction_method: string;
  extracted_fields: ExtractedField[];
  ocr_quality_score: number;
  status: string;
  quality_warning?: string | null;
  injection_warning?: string | null;
}

export interface PersonEntity {
  id: string;
  canonical_name: string;
  normalized_name: string;
  aliases: string[];
  is_deceased: boolean;
  date_of_death?: string | null;
  resolution_status: string;
  similarity_score: number;
}

export interface OwnershipEvent {
  id: string;
  date?: string | null;
  event_type: string;
  description: string;
  parties_involved: string[];
  extent_affected?: string | null;
  status: string;
  evidence: EvidenceRef;
}

export interface DiscrepancyFinding {
  id: string;
  rule_id: string;
  /** Stable identity of the underlying issue, not the rule category. */
  issue_key?: string;
  rule_name: string;
  severity: string;
  severity_rationale: string;
  evidence_fingerprint?: string;
  explanation: string;
  suggested_next_step: string;
  fields_compared: Record<string, any>;
  evidence_refs: EvidenceRef[];
  /** Rule-stated confidence, 0-1, capped by the weakest field it was read from. */
  confidence?: number;
  /** Legitimate causes a reviewer should rule out before treating this as a defect. */
  alternative_explanations?: string[];
  review_status: string;
  reviewer_notes?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
}

export interface ReadinessDimension {
  dimension_name: string;
  status: string;
  checks_run: number;
  issues_found: number;
  evidence_count: number;
  missing_items: string[];
  review_status: string;
  summary: string;
}

export interface WorkflowStepTrace {
  node: string;
  status: string;
  duration_ms: number;
  summary: string;
  conditional_branch?: string | null;
}

export interface WorkflowRunSummary {
  id: string;
  status: string;
  started_at: string;
  completed_at: string;
  trace: WorkflowStepTrace[];
  rule_status?: { rule_id: string; status: string; findings: number; error?: string | null; note?: string | null }[];
}

export interface ReviewDecisionEntry {
  id: string;
  target_type: string;
  target_id: string;
  decision: string;
  previous_value?: string | null;
  new_value?: string | null;
  notes?: string | null;
  actor_name: string;
  actor_role: string;
  created_at: string;
}

export interface AuditLogEntry {
  id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  details: string;
  created_at: string;
}

export interface LandCase {
  case_id: string;
  case_name: string;
  village: string;
  hobli: string;
  taluk: string;
  district: string;
  survey_number: string;
  created_at: string;
  synthetic: boolean;
  is_public_demo: boolean;
  external_llm_consent: boolean;
  disclaimer: string;
  documents: DocumentItem[];
  persons: PersonEntity[];
  ownership_events: OwnershipEvent[];
  discrepancies: DiscrepancyFinding[];
  /** EXECUTION success only. Not evidence coverage: see `assessment`. */
  analysis_complete?: boolean;
  /** True only when every required check could actually be assessed. */
  coverage_sufficient?: boolean;
  assessment?: AssessmentStatus;
  failed_rule_ids?: string[];
  not_assessed_rule_ids?: string[];
  readiness_dimensions: ReadinessDimension[];
  latest_workflow_run?: WorkflowRunSummary | null;
  review_decisions: ReviewDecisionEntry[];
  audit_logs: AuditLogEntry[];
  status: string;
}

export interface CaseSummaryItem {
  case_id: string;
  case_name: string;
  village: string;
  district: string;
  survey_number: string;
  documents_count: number;
  discrepancies_count: number;
  synthetic: boolean;
  status: string;
  created_at: string;
}

export interface OwnershipGraphResponse {
  case_id: string;
  nodes: Array<{ id: string; node_type: string; label: string; meta: Record<string, any> }>;
  edges: Array<{ source: string; target: string; relation: string }>;
}

export interface ComparableItem {
  id: string;
  label: string;
  location: string;
  sale_date: string;
  extent_str: string;
  extent_acres: number;
  sale_price_inr: number;
  price_per_acre_inr: number;
  source_ref: string;
  verified: boolean;
  synthetic: boolean;
}

export interface ValuationResponse {
  case_id: string;
  abstained: boolean;
  message: string;
  verified_count: number;
  total_count: number;
  subject_extent_acres?: number | null;
  subject_extent_source?: string | null;
  min_price_per_acre_inr?: number | null;
  median_price_per_acre_inr?: number | null;
  max_price_per_acre_inr?: number | null;
  estimated_range_inr?: number[] | null;
  method: string;
  limitations: string;
  comparables: ComparableItem[];
}

export interface GeoJsonQaCheck {
  check_id: string;
  name: string;
  passed: boolean;
  severity: string;
  detail: string;
}

export interface GeoJsonResponse {
  case_id: string;
  has_geometry: boolean;
  source_description?: string | null;
  synthetic: boolean;
  message: string;
  geojson?: any;
  computed_area_acres?: number | null;
  rtc_extent_acres?: number | null;
  area_variance_acres?: number | null;
  qa_checks: GeoJsonQaCheck[];
}

export interface LegalSourceItem {
  id: string;
  title: string;
  jurisdiction: string;
  section: string;
  retrieval_date: string;
  summary: string;
}

export interface LegalQueryResponse {
  abstained: boolean;
  explanation: string;
  jurisdiction: string;
  source?: string | null;
  section_or_page?: string | null;
  retrieval_date?: string | null;
  limitations: string;
  referral: string;
  matched_sources: LegalSourceItem[];
}

/** Four separate questions about an analysis; never collapse them into one flag. */
export interface AssessmentStatus {
  execution: 'completed' | 'completed_with_errors' | 'failed' | 'running' | 'not_run';
  execution_succeeded: boolean;
  execution_reasons: string[];
  coverage: 'sufficient' | 'partial' | 'insufficient' | 'unknown';
  coverage_sufficient: boolean;
  required_rule_ids: string[];
  assessed_rule_ids: string[];
  not_assessed_rule_ids: string[];
  failed_rule_ids: string[];
  missing_rule_ids: string[];
  unresolved_findings: number;
  verification: 'not_applicable' | 'pending' | 'complete';
  findings_pending_review: number;
  findings_reviewed: number;
  summary: string;
}

/** Single place that words the status, so no screen overstates it. */
export function describeAssessment(a?: AssessmentStatus | null, kn = false): string {
  if (!a) return kn ? 'ವಿಶ್ಲೇಷಣೆ ಇನ್ನೂ ನಡೆದಿಲ್ಲ.' : 'No analysis has run yet.';
  if (!a.execution_succeeded) {
    return kn ? 'ವಿಶ್ಲೇಷಣೆ ಪೂರ್ಣಗೊಂಡಿಲ್ಲ. ಈ ಫಲಿತಾಂಶವನ್ನು ನಂಬಬೇಡಿ.' : 'Analysis did not complete. Do not rely on this result.';
  }
  if (!a.coverage_sufficient) {
    return kn
      ? `${a.required_rule_ids.length} ಪರಿಶೀಲನೆಗಳಲ್ಲಿ ${a.assessed_rule_ids.length} ಮಾತ್ರ ಮೌಲ್ಯಮಾಪನ ಸಾಧ್ಯವಾಯಿತು.`
      : `Only ${a.assessed_rule_ids.length} of ${a.required_rule_ids.length} required checks could be assessed.`;
  }
  return kn ? 'ಎಲ್ಲಾ ಅಗತ್ಯ ಪರಿಶೀಲನೆಗಳು ಮೌಲ್ಯಮಾಪನಗೊಂಡಿವೆ.' : 'All required checks were assessed.';
}
