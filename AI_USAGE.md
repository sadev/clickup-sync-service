# AI Usage Log

This document tracks how AI tools were used during development, what was accepted, what was changed, and what was verified independently.

## Overview

**AI Tools Used:** GitHub Copilot, Claude (via VS Code)  
**Usage Pattern:** Iterative development with validation at most of the steps

**Project Constraints:**
- ⏱️ **Timebox:** 2-3 hours for complete implementation
- 🎯 **Focus:** Architecture and workable demo, not production polish
- 🚀 **Speed priorities:** Avoid strong typing (TypeScript), excessive configuration, boilerplate code
- ✅ **Goal:** Demonstrate system design thinking and pragmatic tradeoffs

These constraints shaped every decision - AI helped move fast while maintaining code quality.

---

## Example 1: Database Schema Design

**Prompt:** "Create PostgreSQL schema for webhook events and tasks with proper constraints"

**AI Suggestion:** 
```sql
CREATE TABLE webhook_events (
  id SERIAL PRIMARY KEY,
  event_id VARCHAR(100) UNIQUE NOT NULL,
  ...
)
```

**What I Accepted:**
- ✅ `event_id UNIQUE` constraint for deduplication
- ✅ Indexes on common query patterns
- ✅ JSONB columns for flexible data storage

**What I Changed:**
- ❌ AI suggested `ON DELETE CASCADE` for foreign keys
- ✅ Changed to soft deletes with `is_deleted BOOLEAN` (better for audit trail)
- ✅ Added `FOR UPDATE SKIP LOCKED` pattern for safe worker concurrency

**Independent Verification:**
- Tested unique constraint with duplicate event_id inserts
- Verified indexes improve query performance with EXPLAIN ANALYZE
- Reviewed PostgreSQL docs on row-level locking for concurrent processing

---

## Example 2: Exponential Backoff Retry Logic

**Prompt:** "Implement retry logic with exponential backoff for 429, 503, 500 errors"

**AI Suggestion:**
```javascript
async getTaskDetails(taskId) {
  for (let attempt = 0; attempt <= 5; attempt++) {
    // ... retry with exponential backoff
  }
}
```

**What I Accepted:**
- ✅ Exponential backoff formula: `baseDelay * Math.pow(2, attempt)`
- ✅ Respecting `Retry-After` header for 429 responses
- ✅ Separate handling for network errors vs HTTP errors

**What I Changed:**
- ❌ AI suggested retrying 400 errors (bad request)
- ✅ Changed to only retry transient errors: `status === 429 || status === 503 || status === 500`
- ✅ Added 404 special case (return null, don't retry)

**Independent Verification:**
- Tested with simulator's rate limiter (100 req/min limit)
- Verified `Retry-After` header is respected
- Confirmed 404 errors don't retry (checked logs)
- Tested API downtime simulation (503 errors)

**What I Fixed Later:**
- ❌ Discovered double retry problem: API client (5x) + event processor (3x) = 15 total retries
- ✅ Removed processor-level retries - API client handles all retries, processor moves failures directly to DLQ
- ✅ Result: Clean separation - network/API retries at client layer, business logic at processor layer

---

## Example 3: Worker Scaling Architecture

**Prompt:** "Make worker scale independently from API server"

**AI Suggestion:** Split into two services with `RUN_MODE` environment variable

**What I Rejected:**
- ❌ Entire suggestion - too risky for interview project
- Risk: Added complexity without clear benefit
- Risk: Harder to debug if issues arise
- Risk: Docker Compose scaling with `--scale` can be flaky

**What I Did Instead:**
- ✅ Kept monolithic design
- ✅ Documented decision in DESIGN.md with clear "when to change" trigger
- ✅ Noted that `FOR UPDATE SKIP LOCKED` makes future scaling safe

**Reasoning:**
- Pragmatic tradeoffs > perfect architecture for MVP
- Single deployment easier to demonstrate in interview
- Scaling path documented for future discussion

---

## Example 4: Reconciliation Safety Limits

**Prompt:** "Add safety limit to prevent unbounded reconciliation queries"

**AI Suggestion:**
```javascript
const MAX_PAGES = 100;
while (hasMore && page <= MAX_PAGES) {
  // ... fetch tasks
}
```

**What I Accepted:**
- ✅ Hard limit on pagination (100 pages × 100 tasks = 10k max)
- ✅ Warning log when limit is hit
- ✅ Time-bounded queries (1-720 hours lookback)

**What I Added:**
- ✅ Made lookback configurable via API (`hoursBack` parameter)
- ✅ Added validation: 1 <= hoursBack <= 720
- ✅ Logged actual vs requested task count for visibility

**Independent Verification:**
- Code review: Confirmed `MAX_PAGES` constant is used in while loop condition
- Reasoning: 100 pages × 100 per page = 10k task limit prevents runaway queries
- Reviewed reconciliation logs to verify pagination logic executes correctly

---

## Example 5: Version-Based Conflict Resolution

**Prompt:** "Handle out-of-order webhook events"

**AI Suggestion:**
```sql
WHERE tasks.version < EXCLUDED.version 
   OR tasks.clickup_updated_at < EXCLUDED.clickup_updated_at
```

**What I Questioned:**
- 🤔 Is this actually implemented or just documented?

**Independent Verification:**
- ✅ Checked simulator code: `version: (this.tasks.get(taskId)?.version || 0) + 1` - YES, implemented
- ✅ Checked SQL query in taskRepository.js - YES, implemented
- ✅ Traced through code: API → clickupClient → normalizeTask → upsertTask → DB constraint

**Conclusion:**
- Feature IS implemented correctly
- Both version comparison AND timestamp comparison used
- Higher version always wins (correct optimistic locking pattern)

---

## Patterns Observed

### ✅ AI Strengths
- Boilerplate code generation (schemas, routes, middleware)
- Common patterns (retry logic, pagination, error handling)
- Code structure and organization
- Documentation templates

### ⚠️ AI Weaknesses
- Context-specific tradeoffs (e.g., when NOT to scale)
- Edge cases (emoji encoding issues)
- Performance implications (retry count tuning)
- Production-readiness checks (security, monitoring)

### 🔍 My Verification Process
1. **Code Review:** Read every line, understand logic
2. **Testing:** Run scenarios (duplicate events, rate limits, downtime)
3. **Documentation Check:** Cross-reference with official docs (PostgreSQL, Docker)
4. **Reasoning:** Ask "why this approach?" and validate assumptions

---

## Key Takeaways

**AI as a tool, not a replacement:**
- AI accelerated development (4-5 hours vs 2-3 days for equivalent work)
- BUT: Every AI suggestion was reviewed, tested, and often modified
- Critical thinking applied to architectural decisions (rejecting worker scaling)

**Trust but verify:**
- AI-generated code can have subtle bugs (permanent error retry)
- Always test edge cases (emojis in PowerShell)
- Validate against documentation (PostgreSQL row locking)

**Documentation matters:**
- AI good at templates, but I added context-specific details
- DESIGN.md tradeoffs written by me (AI provided structure only)
- Testing scenarios refined based on actual simulator capabilities

---

## Transparency Note

This project was developed with AI assistance but demonstrates:
- ✅ Critical evaluation of AI suggestions
- ✅ Independent verification through testing
- ✅ Architectural decisions based on pragmatic tradeoffs
- ✅ Understanding of underlying technologies (PostgreSQL, Docker, Node.js)

**Not blindly accepted:** Worker scaling, error retry logic, database constraints
**Verified independently:** Performance limits, correctness guarantees, scaling paths
