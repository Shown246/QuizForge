// Generated from the development database by npm run db:types. Do not edit.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];
export type Database = { public: { Tables: Record<never, never>; Views: Record<never, never>; Functions: { quizforge_account: { Args: Record<never, never>; Returns: Json }; quizforge_account_delete: { Args: { input: Json }; Returns: Json }; quizforge_attempts: { Args: { input: Json }; Returns: Json }; quizforge_collection_quizzes: { Args: { input: Json }; Returns: Json }; quizforge_collections: { Args: { input: Json }; Returns: Json }; quizforge_deletions: { Args: { input: Json }; Returns: Json }; quizforge_mail: { Args: { input: Json }; Returns: Json }; quizforge_mail_claim: { Args: Record<never, never>; Returns: Json }; quizforge_mail_heartbeat: { Args: { input: Json }; Returns: Json }; quizforge_maintenance: { Args: { input: Json }; Returns: Json }; quizforge_mark_recovery: { Args: Record<never, never>; Returns: Json }; quizforge_measurement: { Args: { input: Json }; Returns: Json }; quizforge_operations: { Args: { input: Json }; Returns: Json }; quizforge_progress: { Args: { input: Json }; Returns: Json }; quizforge_quizzes: { Args: { input: Json }; Returns: Json } }; Enums: Record<never, never>; CompositeTypes: Record<never, never> }; app_private: { Tables: {
  activity_events: { Row: {
    id: string;
    owner_id: string;
    event_name: string;
    operation_id: string;
    occurred_at: string;
    attributes: Json;
    import_session_id: string | null;
  }; Insert: {
    id?: string;
    owner_id: string;
    event_name: string;
    operation_id: string;
    occurred_at?: string;
    attributes?: Json;
    import_session_id?: string | null;
  }; Update: {
    id?: string;
    owner_id?: string;
    event_name?: string;
    operation_id?: string;
    occurred_at?: string;
    attributes?: Json;
    import_session_id?: string | null;
  }; Relationships: [] };
  attempt_answers: { Row: {
    attempt_id: string;
    owner_id: string;
    question_id: string;
    selected_option_index: number | null;
    checked_at: string | null;
    is_correct: boolean | null;
  }; Insert: {
    attempt_id: string;
    owner_id: string;
    question_id: string;
    selected_option_index?: number | null;
    checked_at?: string | null;
    is_correct?: boolean | null;
  }; Update: {
    attempt_id?: string;
    owner_id?: string;
    question_id?: string;
    selected_option_index?: number | null;
    checked_at?: string | null;
    is_correct?: boolean | null;
  }; Relationships: [] };
  attempts: { Row: {
    id: string;
    owner_id: string;
    quiz_id: string;
    quiz_version_id: string;
    mode: string;
    status: string;
    start_key: string;
    start_hash: string;
    title_snapshot: string;
    started_at: string;
    expires_at: string;
    completed_at: string | null;
    submission_hash: string | null;
    correct_count: number | null;
    incorrect_count: number | null;
    unanswered_count: number | null;
    total_count: number | null;
    scoring_version: number;
  }; Insert: {
    id?: string;
    owner_id: string;
    quiz_id: string;
    quiz_version_id: string;
    mode: string;
    status?: string;
    start_key: string;
    start_hash: string;
    title_snapshot: string;
    started_at?: string;
    expires_at?: string;
    completed_at?: string | null;
    submission_hash?: string | null;
    correct_count?: number | null;
    incorrect_count?: number | null;
    unanswered_count?: number | null;
    total_count?: number | null;
    scoring_version?: number;
  }; Update: {
    id?: string;
    owner_id?: string;
    quiz_id?: string;
    quiz_version_id?: string;
    mode?: string;
    status?: string;
    start_key?: string;
    start_hash?: string;
    title_snapshot?: string;
    started_at?: string;
    expires_at?: string;
    completed_at?: string | null;
    submission_hash?: string | null;
    correct_count?: number | null;
    incorrect_count?: number | null;
    unanswered_count?: number | null;
    total_count?: number | null;
    scoring_version?: number;
  }; Relationships: [] };
  capacity_observations: { Row: {
    metric: string;
    used: unknown;
    allowance: unknown;
    measured_at: string;
  }; Insert: {
    metric: string;
    used: unknown;
    allowance: unknown;
    measured_at: string;
  }; Update: {
    metric?: string;
    used?: unknown;
    allowance?: unknown;
    measured_at?: string;
  }; Relationships: [] };
  collections: { Row: {
    id: string;
    owner_id: string;
    name: string;
    description: string | null;
    revision: number;
    create_key: string;
    create_hash: string;
    created_at: string;
    updated_at: string;
  }; Insert: {
    id?: string;
    owner_id: string;
    name: string;
    description?: string | null;
    revision?: number;
    create_key: string;
    create_hash: string;
    created_at?: string;
    updated_at?: string;
  }; Update: {
    id?: string;
    owner_id?: string;
    name?: string;
    description?: string | null;
    revision?: number;
    create_key?: string;
    create_hash?: string;
    created_at?: string;
    updated_at?: string;
  }; Relationships: [] };
  deletion_ledger: { Row: {
    id: string;
    subject_id: string;
    kind: string;
    owner_id: string;
    request_key: string;
    payload_hash: string;
    deleted_at: string;
    journal_receipt: string | null;
    journal_confirmed_at: string | null;
  }; Insert: {
    id?: string;
    subject_id: string;
    kind: string;
    owner_id: string;
    request_key: string;
    payload_hash: string;
    deleted_at?: string;
    journal_receipt?: string | null;
    journal_confirmed_at?: string | null;
  }; Update: {
    id?: string;
    subject_id?: string;
    kind?: string;
    owner_id?: string;
    request_key?: string;
    payload_hash?: string;
    deleted_at?: string;
    journal_receipt?: string | null;
    journal_confirmed_at?: string | null;
  }; Relationships: [] };
  email_outbox: { Row: {
    id: string;
    event_id: string;
    payload_digest: string;
    action: string;
    subject_id: string;
    ciphertext: string | null;
    key_id: string | null;
    nonce: string | null;
    auth_tag: string | null;
    state: string;
    attempts: number;
    next_attempt_at: string;
    lease_token: string | null;
    lease_until: string | null;
    expires_at: string;
    created_at: string;
    updated_at: string;
    last_send_at: string | null;
  }; Insert: {
    id?: string;
    event_id: string;
    payload_digest: string;
    action: string;
    subject_id: string;
    ciphertext?: string | null;
    key_id?: string | null;
    nonce?: string | null;
    auth_tag?: string | null;
    state?: string;
    attempts?: number;
    next_attempt_at?: string;
    lease_token?: string | null;
    lease_until?: string | null;
    expires_at: string;
    created_at?: string;
    updated_at?: string;
    last_send_at?: string | null;
  }; Update: {
    id?: string;
    event_id?: string;
    payload_digest?: string;
    action?: string;
    subject_id?: string;
    ciphertext?: string | null;
    key_id?: string | null;
    nonce?: string | null;
    auth_tag?: string | null;
    state?: string;
    attempts?: number;
    next_attempt_at?: string;
    lease_token?: string | null;
    lease_until?: string | null;
    expires_at?: string;
    created_at?: string;
    updated_at?: string;
    last_send_at?: string | null;
  }; Relationships: [] };
  email_send_reservations: { Row: {
    id: string;
    job_id: string;
    reserved_at: string;
  }; Insert: {
    id?: string;
    job_id: string;
    reserved_at?: string;
  }; Update: {
    id?: string;
    job_id?: string;
    reserved_at?: string;
  }; Relationships: [] };
  maintenance_jobs: { Row: {
    id: string;
    kind: string;
    subject_id: string;
    deletion_id: string | null;
    state: string;
    step: number;
    attempts: number;
    next_attempt_at: string;
    lease_token: string | null;
    lease_until: string | null;
    created_at: string;
    updated_at: string;
    last_error: string | null;
  }; Insert: {
    id?: string;
    kind: string;
    subject_id: string;
    deletion_id?: string | null;
    state?: string;
    step?: number;
    attempts?: number;
    next_attempt_at?: string;
    lease_token?: string | null;
    lease_until?: string | null;
    created_at?: string;
    updated_at?: string;
    last_error?: string | null;
  }; Update: {
    id?: string;
    kind?: string;
    subject_id?: string;
    deletion_id?: string | null;
    state?: string;
    step?: number;
    attempts?: number;
    next_attempt_at?: string;
    lease_token?: string | null;
    lease_until?: string | null;
    created_at?: string;
    updated_at?: string;
    last_error?: string | null;
  }; Relationships: [] };
  operational_metrics: { Row: {
    day: unknown;
    action: string;
    outcome: string;
    count: number;
  }; Insert: {
    day: unknown;
    action: string;
    outcome: string;
    count?: number;
  }; Update: {
    day?: unknown;
    action?: string;
    outcome?: string;
    count?: number;
  }; Relationships: [] };
  operational_status: { Row: {
    name: string;
    last_success_at: string | null;
    last_failure_at: string | null;
    failure_count: number;
    receipt_digest: string | null;
    updated_at: string;
  }; Insert: {
    name: string;
    last_success_at?: string | null;
    last_failure_at?: string | null;
    failure_count?: number;
    receipt_digest?: string | null;
    updated_at?: string;
  }; Update: {
    name?: string;
    last_success_at?: string | null;
    last_failure_at?: string | null;
    failure_count?: number;
    receipt_digest?: string | null;
    updated_at?: string;
  }; Relationships: [] };
  profiles: { Row: {
    user_id: string;
    status: string;
    registered_at: string;
    verified_at: string | null;
    created_at: string;
    updated_at: string;
  }; Insert: {
    user_id: string;
    status?: string;
    registered_at: string;
    verified_at?: string | null;
    created_at?: string;
    updated_at?: string;
  }; Update: {
    user_id?: string;
    status?: string;
    registered_at?: string;
    verified_at?: string | null;
    created_at?: string;
    updated_at?: string;
  }; Relationships: [] };
  quiz_versions: { Row: {
    id: string;
    quiz_id: string;
    owner_id: string;
    version_number: number;
    schema_version: number;
    questions: Json;
    question_count: number;
    content_hash: string;
    created_at: string;
  }; Insert: {
    id?: string;
    quiz_id: string;
    owner_id: string;
    version_number: number;
    schema_version: number;
    questions: Json;
    question_count: number;
    content_hash: string;
    created_at?: string;
  }; Update: {
    id?: string;
    quiz_id?: string;
    owner_id?: string;
    version_number?: number;
    schema_version?: number;
    questions?: Json;
    question_count?: number;
    content_hash?: string;
    created_at?: string;
  }; Relationships: [] };
  quizzes: { Row: {
    id: string;
    owner_id: string;
    collection_id: string;
    title: string;
    topic: string | null;
    difficulty: string | null;
    status: string;
    current_version_id: string | null;
    revision: number;
    create_key: string;
    create_hash: string;
    created_at: string;
    updated_at: string;
  }; Insert: {
    id?: string;
    owner_id: string;
    collection_id: string;
    title: string;
    topic?: string | null;
    difficulty?: string | null;
    status?: string;
    current_version_id?: string | null;
    revision?: number;
    create_key: string;
    create_hash: string;
    created_at?: string;
    updated_at?: string;
  }; Update: {
    id?: string;
    owner_id?: string;
    collection_id?: string;
    title?: string;
    topic?: string | null;
    difficulty?: string | null;
    status?: string;
    current_version_id?: string | null;
    revision?: number;
    create_key?: string;
    create_hash?: string;
    created_at?: string;
    updated_at?: string;
  }; Relationships: [] };
  rate_limit_buckets: { Row: {
    subject: string;
    action: string;
    window_start: string;
    hits: number;
    expires_at: string;
  }; Insert: {
    subject: string;
    action: string;
    window_start: string;
    hits: number;
    expires_at: string;
  }; Update: {
    subject?: string;
    action?: string;
    window_start?: string;
    hits?: number;
    expires_at?: string;
  }; Relationships: [] };
  recovery_sessions: { Row: {
    session_id: string;
    owner_id: string;
    created_at: string;
  }; Insert: {
    session_id: string;
    owner_id: string;
    created_at?: string;
  }; Update: {
    session_id?: string;
    owner_id?: string;
    created_at?: string;
  }; Relationships: [] };
  request_deduplication: { Row: {
    owner_id: string;
    operation: string;
    resource_id: string;
    key: string;
    payload_hash: string;
    outcome: Json;
    expires_at: string;
  }; Insert: {
    owner_id: string;
    operation: string;
    resource_id: string;
    key: string;
    payload_hash: string;
    outcome: Json;
    expires_at?: string;
  }; Update: {
    owner_id?: string;
    operation?: string;
    resource_id?: string;
    key?: string;
    payload_hash?: string;
    outcome?: Json;
    expires_at?: string;
  }; Relationships: [] };
}; Views: Record<never, never>; Functions: Record<never, never>; Enums: Record<never, never>; CompositeTypes: Record<never, never> } };
