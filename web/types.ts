export type StorageMode = "cloud" | "download";

export type RunConfig = {
    queries: string[];
    max_places_per_query: number;
    headless: boolean;
    delay_ms_between_places: number;
    require_mobile_like_number: boolean;
    mobile_regex?: string | null;
    phone_must_match_regex?: string | null;
    phone_must_not_match_regex?: string | null;
    min_ascii_ratio: number;
    output_base_name: string;
    dynamic_country?: string | null;
    enable_trace?: boolean;
    timeout_seconds?: number;
    storage_mode?: StorageMode;
};

export type RunEvent = {
    event: string;
    payload?: Record<string, unknown>;
};

export type RunStatus = "pending" | "running" | "completed" | "failed" | "cancelled";

export type RunRecord = {
    id: string;
    ownerKey?: string;
    status: RunStatus;
    config: RunConfig;
    createdAt: number;
    startedAt?: number;
    finishedAt?: number;
    storageMode?: StorageMode;
    outputPaths?: {
        csv?: string;
        xlsx?: string;
        json?: string;
        trace?: string;
    };
    error?: string;
    stats?: {
        totalQueries: number;
        totalLeads: number;
    };
};

export type LeadRecord = {
    id: string;
    runId: string;
    businessName: string;
    businessCategory: string;
    address: string;
    city: string;
    phone: string;
    email: string;
    websiteUrl: string;
    hoursOfOperation: string;
    crmStatus: "new" | "contacted" | "qualified" | "unqualified" | "converted";
    crmNotes: string;
    createdAt: number;
};

export type EmailProviderConfig = {
    id: string;
    type: "smtp" | "sendgrid" | "mailgun";
    from: string;
    config: Record<string, string>;
};

export type EmailSendRequest = {
    providerId: string;
    subject: string;
    body: string;
    recipients: string[];
    attachments?: { filename: string; path: string }[];
};
