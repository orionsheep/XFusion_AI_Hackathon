export type SourceStatus = "success" | "empty" | "failed" | "login-needed" | "warning";

export interface QueryIntent {
  keyword: string;
  region: string | null;
  start_date: string;
  end_date: string;
  frequency: string | null;
  send_time: string | null;
}

export interface SourceResult {
  source: string;
  records: number;
  authenticated: boolean;
  requires_login: boolean;
  auth_note: string;
  error: string | null;
  status: SourceStatus;
  status_label?: string;
  authority_tier?: string;
  coverage?: string;
  matched_region?: string;
  smoke_status?: string;
  search_strategy?: string;
}

export interface PreviewRecord {
  title: string;
  publish_date: string;
  source: string;
  url: string;
  deadline: string;
  risk: string;
  summary: string;
}

export interface AgentStep {
  name: string;
  status: string;
  detail: string;
}

export interface AgentTrace {
  enabled: boolean;
  model: string;
  summary: string;
  error: string | null;
  steps: AgentStep[];
}

export interface PipelineStage {
  id: "intent" | "collect" | "clean" | "review" | "report";
  name: string;
  role: string;
  status: "done" | "warning" | "failed" | "skipped" | "running" | "waiting";
  metric: string;
  detail: string;
}

export interface MatchStats {
  raw: number;
  strict: number;
  fallback: number;
}

export interface RunPayload {
  query: string;
  intent: QueryIntent;
  records: number;
  output_path: string;
  file_name: string;
  file_size: number;
  download_url: string;
  elapsed_seconds: number;
  sources: SourceResult[];
  preview: PreviewRecord[];
  agent: AgentTrace;
  is_empty_report: boolean;
  raw_text_dir: string;
  raw_text_files: number;
  pipeline: PipelineStage[];
  match_stats?: MatchStats;
}

export interface CorpusCitation {
  file: string;
  title: string;
  source: string;
  url: string;
  snippet: string;
}

export interface AskPayload {
  answer: string;
  citations: CorpusCitation[];
  missing_info: string[];
  llm_status: "used" | "fallback" | "disabled" | "failed";
  error: string | null;
}

export interface DoctorDependency {
  package: string;
  module: string;
  ok: boolean;
}

export interface DoctorSource {
  source: string;
  kind: "public" | "login";
  recommended: boolean;
  role: string;
  smoke_checked: boolean;
  smoke_status: string;
  message: string;
  authenticated?: boolean;
  http_status?: number;
}

export interface DoctorPayload {
  status: "ok" | "warning";
  dependencies: DoctorDependency[];
  llm: {
    enabled: boolean;
    base_url: string;
    model: string;
    recommended_models: string[];
    api_key_env: string;
    api_key_configured: boolean;
    endpoint_checked: boolean;
    endpoint_reachable: boolean | null;
    status: string;
    message: string;
    http_status?: number;
  };
  cookies: Record<string, { configured: boolean; status: string; source: string; message: string }>;
  sources: DoctorSource[];
  recommendations: string[];
}
