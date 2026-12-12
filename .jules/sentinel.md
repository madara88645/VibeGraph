> **Read first:** [instructions.md](./instructions.md). Past learnings only — do not apply repo-wide without a task-specific reason.

## 2024-05-24 - Information Disclosure via Absolute File Paths
**Vulnerability:** Backend API error handlers and data payload extractors were directly embedding full system file paths into error messages (e.g., `SyntaxError` extractions, `Path not found` errors).
**Learning:** Returning full file paths in exceptions or string formats exposes sensitive infrastructure and directory structures to the client, providing attackers with insights into the backend file layout which can be chained for further exploitation.
**Prevention:** Always wrap reflected paths in `os.path.basename()` before formatting them into user-facing output or API responses.
## 2024-05-24 - Zip Slip Vulnerability during Extraction
**Vulnerability:** The zip extraction logic in `app/routers/upload.py` performed path traversal checks using `os.path.commonpath` but did not fully resolve the base path. Attackers could theoretically bypass bounds checking if symlinks were involved or due to improper relative path comparisons when `os.path.realpath` wasn't correctly applied to the entire destination path before checking.
**Learning:** Calling `os.path.realpath` individually on `base_dir` and `safe_filename` then concatenating isn't enough; we must resolve the fully concatenated path. Using `extracted_path.startswith(tmp_dir_real + os.sep)` after calling `os.path.realpath` on the combined string provides a foolproof containment check.
**Prevention:** Always construct the target path first using `os.path.join(base_dir, filename)`, resolve it completely using `os.path.realpath(target_path)`, and then verify that it begins exactly with the resolved `base_dir` string followed by a separator.
## 2024-05-24 - Zip Slip Bypass via Sensitive Hidden Files
**Vulnerability:** The zip extraction logic in `app/routers/upload.py` checked for relative path traversal via `os.path.commonpath` but did not inspect the individual path segments for specifically sensitive files/directories (like `.env`, `.git/`, `.ssh/`). Attackers could exploit this by including a maliciously crafted `.env` or `.git/config` file within an otherwise valid sub-directory of the zip structure, successfully deploying arbitrary configuration.
**Learning:** Checking that a file doesn't escape the temporary directory isn't enough; we must also ensure the contents being extracted do not represent security risks (e.g., hidden config files) when dealing with user-uploaded archives. A blanket ban on all hidden files breaks standard software repositories (which often contain `.gitignore`). We need a specific blocklist.
**Prevention:** Explicitly split paths into segments during zip extraction and compare each segment against a blocklist of sensitive hidden files and directories (like `.env`, `.git`, `.ssh`, `.aws`, `.config`). Reject extraction if any segment matches.
## 2025-04-26 - Insecure File Upload Handling in Multipart
**Vulnerability:** The application properly blocked sensitive hidden files (`.git`, `.env`, etc.) inside zip archive uploads, but failed to block the exact same sensitive names during standard multipart `List[UploadFile]` uploads. `normalize_uploaded_filename` only checked for empty paths and path traversals (`..`), allowing users to upload sensitive files/directories (like `.git/config` or `.env`) into the server's analysis temp directory.
**Learning:** When building defense mechanisms (like sensitive file blocklists) for complex workflows that accept multiple input formats (e.g., zip files AND multipart file uploads), it is critical to apply the boundary checks at a unified, lower-level validation function (`normalize_uploaded_filename`) rather than handling it contextually in only one format's extraction loop.
**Prevention:** Ensure all file paths derived from user input go through a single, comprehensive sanitization utility that applies all business and security rules (traversal checks, absolute path checks, and sensitive name blocklists) before being used in `os.path.join`.

## 2024-05-24 - Rate Limiting on Health & AI Config Endpoints
**Vulnerability:** The `/api/health` and `/api/ai-config` endpoints were missing rate limit protections. Even simple, low-overhead endpoints can be targeted by volumetric DoS attacks to consume thread pool capacity or network bandwidth.
**Learning:** `slowapi` decorators (like `@limiter.limit`) require the decorated FastAPI endpoint function to accept a `request: Request` argument, even if the endpoint logic itself doesn't use the request object, because `slowapi` extracts the client IP and other metadata from it to track rate limits.
**Prevention:** Always verify that every endpoint in a FastAPI application, including simple informational and health checks, is protected by appropriate rate limits and ensures `request: Request` is included in the signature when applying `@limiter.limit`.
## 2025-05-03 - Rate Limit Bypass via IP Spoofing behind Reverse Proxies
**Vulnerability:** Fast API applications using `slowapi` rate limiting behind reverse proxies (e.g., Fly.io) track rate limits based on the IP address. Without proper middleware to parse `X-Forwarded-For` headers correctly while verifying trusted proxies, attackers can spoof their IP address to bypass rate limits entirely or exhaust limits for legitimate users.
**Learning:** `ProxyHeadersMiddleware` must be explicitly added to properly rewrite the client IP address from proxy headers. Due to FastAPI's LIFO middleware execution, `ProxyHeadersMiddleware` must be added *after* `SlowAPIMiddleware` so it executes *before* the rate limiter evaluates the client's IP. Additionally, it must be constrained to a trusted proxy list (e.g., via env vars) instead of globally trusting `*`.
**Prevention:** Use `uvicorn.middleware.proxy_headers.ProxyHeadersMiddleware` with a strictly controlled `trusted_hosts` configuration. Add it to the FastAPI application specifically after `SlowAPIMiddleware` (which translates to running before it in the stack) to ensure IPs are rewritten before rate limits are checked.
## 2025-05-06 - Insecure CORS Configuration Wildcard Bypass
**Vulnerability:** The CORS configuration in `app/__init__.py` was directly parsing the `VIBEGRAPH_CORS_ORIGINS` environment variable using `.split(",")` without stripping whitespace or validating the origins. This allowed an attacker to bypass the "allow_credentials" logic by providing a space-padded wildcard (e.g., ` * `), which bypasses the strict `"*"` check but is often treated as a valid wildcard by browsers, allowing cross-origin credentialed requests.
**Learning:** Raw string splitting of comma-separated environment variables often leaves leading/trailing whitespaces. When building security controls (like CORS configurations), an exact string match (like `allow_credentials = "*" not in origins_list`) can be bypassed if the inputs are not properly normalized and validated against an allowed pattern.
**Prevention:** Always sanitize CORS origins by stripping whitespace and filtering out empty strings. Validate that each origin is either exactly `*` or starts with a valid scheme like `http://` or `https://`. Reject and log any invalid origins.
## 2025-05-18 - Missing Rate Limiting on Discovery Endpoints
**Vulnerability:** The `/api/languages` endpoint was missing rate limit protections. Even simple, static-response endpoints can be targeted by volumetric DoS attacks to consume thread pool capacity or network bandwidth.
**Learning:** `slowapi` decorators (like `@limiter.limit`) require the decorated FastAPI endpoint function to accept a `request: Request` argument, even if the endpoint logic itself doesn't use the request object, because `slowapi` extracts the client IP and other metadata from it to track rate limits.
**Prevention:** Always verify that every endpoint in a FastAPI application, including simple informational endpoints, is protected by appropriate rate limits and ensures `request: Request` is included in the signature when applying `@limiter.limit`.


## 2025-05-11 - Zip Extraction Path Traversal and Sensitive File Bypass
**Vulnerability:** The ZIP extraction logic in `app/routers/upload.py` implemented custom, inline path traversal and sensitive file checks that differed from the application's standard file upload validation. This could potentially allow bypasses if edge cases were missed. Additionally, the standard normalizer (`normalize_uploaded_filename`) can be misleading if its return value is ignored.
**Learning:** Security validation logic must be unified across all upload paths. Implementing separate inline checks for ZIP members creates an inconsistent security boundary. Furthermore, when using a normalizer, it is critical to use its *return value* as the finalized path. Calling a normalizer but continuing to use the raw unsanitized input path completely bypasses the intended security sanitizations.
**Prevention:** Unify validation logic by always calling the core `normalize_uploaded_filename()` utility on extracted ZIP members, and explicitly using its return value (`safe_filename = normalize_uploaded_filename(...)`) for all subsequent path operations to enforce a single, robust security boundary.
## 2026-05-23 - Insecure CORS Configuration Wildcard Bypass with Strict Domains
**Vulnerability:** The CORS configuration in `app/__init__.py` explicitly allowed the `*` wildcard origin to bypass the strict `VIBEGRAPH_ALLOWED_CORS_DOMAINS` whitelist validation check. This defeated the purpose of the security enhancement by allowing arbitrary domains when wildcard was provided in `VIBEGRAPH_CORS_ORIGINS`.
**Learning:** Security validations using a whitelist must be strictly enforced. If a configuration parameter (like a strict domain list) indicates a strict security posture is desired, explicitly allowing a permissive fallback (like a wildcard) creates a critical bypass.
**Prevention:** Always ensure that when a strict configuration mode is enabled (e.g., via `VIBEGRAPH_ALLOWED_CORS_DOMAINS`), all permissive fallback values (e.g., `*`) are explicitly rejected or ignored during validation.
## 2025-05-24 - Missing Input Sanitization in LLM Prompts
**Vulnerability:** The `ChatRequest` Pydantic model lacked input validation for the `node_id` and `file_path` fields, potentially allowing prompt injection attacks when these values are passed to the backend LLM. Also, redefining identical `@field_validator` classmethod names across multiple models inside the same file (e.g., `sanitize_identifiers`) causes F811 `Redefinition of unused name` linting errors in Ruff.
**Learning:** Shared validator functions across Pydantic models in the same file must have unique names to avoid linting errors. Additionally, `check_fields=False` is critical when a generic validator is shared via classmethods or mixins across models where some fields may not exist.
**Prevention:** Apply input sanitization to all parameters passed into LLM prompts. Ensure validator methods have uniquely assigned names per model within the same file and use `check_fields=False` when appropriate.
## 2025-05-24 - Missing Input Sanitization Truncation
**Vulnerability:** Identifier fields passed to `sanitize_llm_input` in `app/models.py` did not explicitly enable truncation before applying a regex filter. Because Pydantic checks `max_length` constraints after `mode="before"` field validators, an attacker could supply an extremely long string (e.g. 100MB) that would be processed by the regex, leading to CPU exhaustion / ReDoS.
**Learning:** Pydantic validators with `mode="before"` are executed before any built-in `max_length` limits. Security sanitization functions that employ regex MUST enforce their own length bounds before evaluating the regex to prevent Denial of Service attacks.
**Prevention:** Always pass `truncate=True` and a reasonable `max_length` to `sanitize_llm_input` when using it as a `mode="before"` validator on user-provided identifiers, so that bounded inputs are processed by the regex and subsequently cleanly rejected by Pydantic if they were maliciously large. Do not apply this redundantly to fields that already manually validate their length with `raise ValueError` before the regex.

## 2025-06-03 - Asymmetric DoS via Massive Multipart Form Uploads
**Vulnerability:** The `upload_project` endpoint in `app/routers/upload.py` strictly limited the number of files inside a `.zip` archive via `MAX_ZIP_FILES = 10000`, but failed to enforce a corresponding parity limit on raw `List[UploadFile]` multipart uploads. An attacker could bypass the zip protections and exhaust server memory, inodes, or processing power by submitting a massive multipart array containing tens of thousands of tiny files.
**Learning:** Security validations on multi-format upload endpoints (like `.zip` and multipart forms) must enforce identical threshold constraints. A limit protecting one ingestion path does not protect the other.
**Prevention:** Enforce an explicit application-layer `MAX_UPLOAD_FILES` bound on the length of `List[UploadFile]` array prior to processing, maintaining parity with `.zip` extraction limits. Note: while framework layers (like Starlette's `max_files` default of 1000) may offer baseline protection, relying exclusively on undocumented or easily altered framework defaults instead of explicit business logic is fragile.
## 2026-06-10 - Fix Pydantic Validator Redefinition
**Vulnerability:** In `app/models.py`, multiple Pydantic models (`ExplainRequest` and `ChatRequest`) defined a `@field_validator` with the exact same method name (`validate_node_context_lists`).
**Learning:** Defining multiple class methods with the same name in the same file triggers Python to potentially mask the earlier function and causes F811 `Redefinition of unused name` linting errors in Ruff. This can silently cause security validation bypasses if Pydantic uses an overridden method instead of the intended one.
**Prevention:** Always use unique, model-specific names for Pydantic `@field_validator` methods (e.g., `validate_explain_node_context_lists`) when defining multiple models in a single module.

## 2024-05-24 - Redundant Silent Truncation in Pydantic Models
**Vulnerability:** Redundant silent truncation (`truncate=True`) was being applied inside `sanitize_llm_input` for string fields (`content`, `question`, `project_context`, `strategy`) in `app/models.py` even after explicit length checks that would otherwise raise a `ValueError`.
**Learning:** Adding silent truncation to Pydantic fields that already have explicit length checks (which raise `ValueError`) is redundant and dangerous because it masks explicit validation errors without providing additional security.
**Prevention:** When explicitly validating string lengths and raising `ValueError` in Pydantic models, ensure that downstream string sanitization functions (e.g., `sanitize_llm_input`) are called with truncation disabled (`truncate=False`) to preserve the explicit validation behaviour.
## 2026-05-25 - Poison Null Byte in File Paths
**Vulnerability:** The application's path validation utilities (`normalize_uploaded_filename` and `is_safe_path` in `app/utils/security.py`) did not check for null bytes (`\0`) in the input string. This could allow an attacker to exploit Poison Null Byte vulnerabilities (CWE-626), where C-level operating system APIs prematurely terminate the string processing, potentially bypassing extension checks or path constraints.
**Learning:** Python string methods handle null bytes normally, but underlying OS operations (`open()`, `os.path.realpath`, etc.) in some environments can behave unexpectedly or truncate paths when encountering null bytes.
**Prevention:** Always explicitly check for and reject null bytes (`\0`) in user-provided file paths or filenames during validation and normalization phases.
## 2025-02-27 - Fix redundant silent truncation masking validation errors
**Vulnerability:** Pydantic validators for fields like `node_id` and `file_path` were using `truncate=True` in `sanitize_llm_input` which silently truncated inputs instead of failing validation explicitly via `ValueError`. This masking prevented the client from receiving the explicit length limit errors and might introduce obscure edge case bugs.
**Learning:** When applying sanitization and length limits on multiple Pydantic fields in a single `@field_validator` using `mode="before"`, relying on downstream Pydantic constraints can fail if the sanitization silently truncates the data first. To correctly implement validation, use `ValidationInfo` to inspect `info.field_name` and apply explicit length checks that raise `ValueError` prior to sanitization.
**Prevention:** Always manually validate lengths in `mode="before"` validators and explicitly raise `ValueError` before invoking sanitizers with truncation, ensuring the validation rules are transparent and securely enforced.
## 2025-05-24 - Missing Input Sanitization for LLM Prompt List Parameters
**Vulnerability:** The `ExplainRequest`, `ChatRequest`, and `GhostNarrateRequest` Pydantic models lacked LLM input sanitization (`sanitize_llm_input`) for the string list parameters (`callers`, `callees`, `neighbors`, `context_nodes`). These fields were only validated for maximum length. Without applying standard regex filtering via `sanitize_llm_input`, an attacker could potentially execute a prompt injection attack through these context node identifiers when they are serialized into backend LLM prompts.
**Learning:** Pydantic validators (`@field_validator`) for complex types (like lists of strings) must iterate and individually apply sanitization filters to every element, just as scalar string fields do. Relying solely on `max_length` prevents DoS but does not prevent logic/injection attacks if special characters remain unsanitized.
**Prevention:** Always apply the standard `sanitize_llm_input` function to every string passed into LLM prompts, even if those strings are nested inside list or dictionary parameters.

---

# Archived observations

These seven entries describe earlier versions. Check the current implementation before relying on them.

## 2025-03-02 - Path Traversal (Arbitrary File Read via Hidden Files)
**Vulnerability:** The `_is_safe_path` function validated paths to ensure they were within the current working directory, but failed to block access to hidden files like `.env` and directories like `.git`. This meant endpoints using `_extract_snippet` could potentially be exploited to leak sensitive info such as API keys.
**Learning:** `os.path.commonpath` only validates the root directory boundary. It does not inspect the path components themselves to ensure they follow project-level constraints like avoiding hidden configuration files.
**Prevention:** Always combine path boundary checks (`os.path.commonpath` or `startswith`) with component-level inspection (e.g., checking if any path component starts with `.`) to block access to hidden/sensitive items within an otherwise valid directory.

## 2024-03-18 - Path Traversal Vulnerability in Zip Extraction
**Vulnerability:** A zip file with absolute paths (e.g. `member.filename` starting with `/`) bypassing Python's `os.path.abspath(os.path.join(tmp_dir, member.filename))` and overwriting system files during `zip_ref.extractall()`
**Learning:** `os.path.join` replaces previous segments when encountering an absolute path, so a maliciously constructed zip containing a file named `/etc/passwd` evaluates the absolute path to `/etc/passwd`. Therefore the `startswith` validation would be skipped if not validated specifically or handled correctly.
**Prevention:** Always strip leading slashes (using `lstrip('/\\')`) from `member.filename` and directly mutate the member attribute before calling `zip_ref.extractall()` and storing safe members inside a secure array.

## 2025-03-02 - Information Exposure via Error Messages
**Vulnerability:** Unhandled exceptions and caught exceptions within API endpoints leaked raw stack traces and internal strings back to the client.
**Learning:** Broad exception blocks should catch internal details but only expose generic error strings to the outside world.
**Prevention:** Always implement global exception handlers that return generic 500 errors and avoid stringifying Exception e directly into API response objects.

## 2025-03-02 - Information Exposure via Unhandled LLM Parsing Errors
**Vulnerability:** When the AI's response failed to parse as valid JSON (due to formatting errors or unexpected output), the `_try_parse_json` utility raised a `ValueError`. The caller functions (`explain_code` and `suggest_learning_path`) caught this error but returned its raw string representation (`str(e)`) to the client, leaking the raw, potentially confusing, or malformed LLM output directly.
**Learning:** Even when errors are caught, returning the raw exception string—especially one containing external API output—violates the principle of failing securely by exposing internal processing details and unvalidated data.
**Prevention:** Catch parsing errors explicitly, log the raw exception internally using `logging.error(..., exc_info=True)` for observability, and always return a sanitized, context-specific fallback message to the client.

## 2025-03-02 - Missing Security Headers (HSTS & CSP)
**Vulnerability:** The `SecurityHeadersMiddleware` provided basic XSS, framing, and sniffing protection, but lacked `Strict-Transport-Security` and `Content-Security-Policy`.
**Learning:** Default security headers are often incomplete; adding HSTS forces secure connections and a basic `default-src 'self'` CSP severely limits injection capabilities (like XSS or external data exfiltration) as a defense-in-depth measure.
**Prevention:** Always verify if a standard security headers configuration covers both Transport Security (HSTS) and Content Restriction (CSP) for robust defense.

## 2025-03-02 - Asymmetric Denial of Service (DoS) via Unbounded Strings in `mode="before"` Validators
**Vulnerability:** Pydantic `max_length` constraints are evaluated *after* `mode="before"` validators. Calling regex-heavy functions like `sanitize_llm_input` with `truncate=False` inside these validators allowed attackers to submit multimegabyte strings that bypassed Pydantic's length checks, causing severe CPU exhaustion (ReDoS).
**Learning:** `mode="before"` validators process the raw, unbounded input before any built-in Pydantic length constraints are applied. Any heavy computation (like regex) performed in this phase without explicit internal bounds is a vector for Asymmetric DoS.
**Prevention:** Always enforce strict length limits natively within the `mode="before"` validator itself (e.g., passing `truncate=True` and an explicit `max_length` to the sanitizer) rather than relying on Pydantic to filter the size post-processing.

## 2024-03-18 - Internal Information Exposure via Unhandled Parsing Errors
**Vulnerability:** The AI integration modules (`openrouter_teacher.py`) were already catching `ValueError` during JSON parsing of LLM outputs, but I reinforced the pattern to ensure that raw exceptions or malformed AI responses are never sent back to the client directly.
**Learning:** Proper security means never trusting external input (like LLM outputs) to be perfectly formed, and when it fails, failing securely by providing generic, safe error messages to the client while logging internally.
**Prevention:** Catch explicit errors like `ValueError` when parsing LLM JSON, log the raw exception for observability (`logging.error(..., exc_info=True)`), and always return a structured fallback response that matches the expected endpoint contract.
