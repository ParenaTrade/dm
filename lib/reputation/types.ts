export type ReviewSource = "manual" | "google" | "meta" | "internal" | "import";

export type Sentiment = "positive" | "negative" | "neutral";

export type ReviewLabel =
  | "complaint"
  | "suggestion"
  | "delivery_problem"
  | "product_quality"
  | "staff_behavior"
  | "price"
  | "communication"
  | "praise"
  | "other";

export type Priority = "low" | "normal" | "high" | "critical";

export type ReplyStatus =
  | "none"
  | "draft"
  | "pending_approval"
  | "approved"
  | "rejected"
  | "sending"
  | "sent"
  | "failed"
  | "not_configured";

export type ClassificationResult = {
  sentiment: Sentiment;
  labels: ReviewLabel[];
  priority: Priority;
  rationale: string[];
  confidence: "high" | "medium" | "low";
};

export type ReviewInboxRow = {
  id: string;
  businessId: string;
  source: ReviewSource;
  externalId: string | null;
  authorName: string | null;
  rating: number | null;
  comment: string | null;
  sentiment: Sentiment | null;
  labels: string[];
  priority: Priority;
  replyDraft: string | null;
  replyStatus: ReplyStatus;
  replyText: string | null;
  platformReplyId: string | null;
  status: string;
  matchedOrderId: string | null;
  receivedAt: string;
};
