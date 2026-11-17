# Canonical hash contract v1

Serialize JSON with printable ASCII object keys sorted lexically, no insignificant
whitespace, UTF-8 strings preserved exactly, ordered arrays, JSON null/booleans,
and safe integer numbers in decimal (including normalization of -0 and 1.0).
Reject unsupported values, fractional/unsafe numbers and non-ASCII keys. Mutation
field names are ASCII; Unicode values including Bangla are preserved.

Digest: lowercase hexadecimal SHA-256 of `quizforge:<kind>:v1\n` followed by
the canonical serialization. The newline is one LF byte. Kinds are `content`,
`request`, and `answers`. SQL and TypeScript share fixtures in the database suite.

Content payload is `{schemaVersion:1,questions:[...]}` with external question
fields only: remove generated IDs and editable title/topic/difficulty metadata;
omit absent or whitespace-only explanation, preserving every other string.
Question/option order remains significant. Request payloads include every
behavior-affecting field; absent optional fields are omitted explicitly before
hashing, never serialized as undefined. Answer payloads are ordered by pinned
question position with explicit nullable selection. Unanswered confirmation is
validated separately and excluded from answer identity.

Creation/start keys live on resources. Edit/delete retries live for 24 hours.
Authorize identity, ownership and current availability before resolving replay;
check mutable revisions only for new operations. Helpers are internal primitives;
future feature RPCs own complete transactions and their operation-specific DTOs.
