import { CATEGORIES, LANGS, STATES } from '../config/constants.js';

export function buildOpenApiSpec(serverUrl = '/api/v1') {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Bharat Orders API',
      version: '1.0.0',
      summary: 'Multilingual Government Gazette, Document Processing & Citizen Portal REST API',
      description:
        'Versioned API (`/api/v1`) with Zod request validation, standard `{ success, data, meta, requestId }` / `{ success, errorCode, message, requestId }` envelopes, RBAC, MongoDB GridFS storage, and AI translation workflows.',
    },
    servers: [
      {
        url: serverUrl,
        description: 'Version 1 API Base',
      },
    ],
    tags: [
      { name: 'System', description: 'Health and OpenAPI metadata' },
      { name: 'Auth', description: 'Credential authentication, Google OAuth, and sessions' },
      { name: 'Orders', description: 'Staff government order creation, review, approval & publishing' },
      { name: 'Documents', description: 'Multipart uploads, SHA-256 deduplication, GridFS streaming' },
      { name: 'Translations', description: 'Async translation jobs and Translation Memory' },
      { name: 'Public', description: 'Published gazette search, verification detail, announcements & enquiries' },
      { name: 'Citizen', description: 'Citizen preferences, bookmarks, folders, read tracking & feedback' },
      { name: 'AI Assistant', description: 'RAG document Q&A, AI summaries, FAQs, feedback & retrieval diagnostics' },
      { name: 'Admin', description: 'Governance, analytics, moderation, glossary, settings & audit logs' },
    ],
    components: {
      securitySchemes: {
        SessionCookie: {
          type: 'apiKey',
          in: 'cookie',
          name: 'session',
          description: 'HTTP-only HMAC-SHA256 signed session cookie.',
        },
      },
      schemas: {
        PaginationMeta: {
          type: 'object',
          properties: {
            total: { type: 'integer' },
            page: { type: 'integer' },
            limit: { type: 'integer' },
            totalPages: { type: 'integer' },
            sortBy: { type: 'string' },
            sortDir: { type: 'string', enum: ['asc', 'desc'] },
          },
        },
        ApiError: {
          type: 'object',
          required: ['success', 'errorCode', 'message', 'requestId'],
          properties: {
            success: { type: 'boolean', const: false },
            errorCode: { type: 'string', example: 'VALIDATION_ERROR' },
            message: { type: 'string' },
            error: { type: 'string' },
            requestId: { type: 'string' },
            details: {},
          },
        },
        OrderSummary: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            number: { type: 'string' },
            title: { type: 'string' },
            department: { type: 'string' },
            category: { type: 'string', enum: CATEGORIES },
            status: { type: 'string', enum: ['draft', 'extracted', 'extraction_failed', 'review', 'published', 'archived'] },
            sourceLanguage: { type: 'string', enum: Object.keys(LANGS) },
            states: { type: 'array', items: { type: 'string', enum: STATES.map((s) => s.code) } },
            languages: { type: 'array', items: { type: 'string', enum: Object.keys(LANGS) } },
            createdAt: { type: 'string', format: 'date-time' },
            publishedAt: { type: ['string', 'null'], format: 'date-time' },
          },
        },
        CreateOrderRequest: {
          type: 'object',
          required: ['title', 'number', 'department', 'content', 'states', 'languages'],
          properties: {
            title: { type: 'string' },
            number: { type: 'string' },
            department: { type: 'string' },
            content: { type: 'string' },
            description: { type: 'string' },
            category: { type: 'string' },
            issueDate: { type: 'string' },
            effectiveDate: { type: 'string' },
            sourceLanguage: { type: 'string', default: 'auto' },
            states: { type: 'array', items: { type: 'string' }, minItems: 1 },
            languages: { type: 'array', items: { type: 'string' }, minItems: 1 },
            saveAsDraft: { type: 'boolean', default: false },
            asyncTranslation: { type: 'boolean', default: true },
          },
        },
      },
      responses: {
        ValidationError: {
          description: 'Request validation failed',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
        },
        Unauthorized: {
          description: 'Authentication required',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
        },
        Forbidden: {
          description: 'Insufficient RBAC permissions',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
        },
      },
    },
    paths: {
      '/health': {
        get: {
          tags: ['System'],
          summary: 'Health check',
          responses: {
            200: { description: 'Database and GridFS operational' },
            503: { description: 'Database unavailable' },
          },
        },
      },
      '/auth': {
        get: {
          tags: ['Auth'],
          summary: 'Current session & login capabilities',
          responses: { 200: { description: 'Session user and OAuth/demo configuration flags' } },
        },
        post: {
          tags: ['Auth'],
          summary: 'Sign in with email & password',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['email', 'password'],
                  properties: {
                    email: { type: 'string', format: 'email' },
                    password: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: 'Authenticated with HTTP-only session cookie' },
            400: { $ref: '#/components/responses/ValidationError' },
            401: { $ref: '#/components/responses/Unauthorized' },
            429: { description: 'Rate limit exceeded' },
          },
        },
        delete: {
          tags: ['Auth'],
          summary: 'Sign out & revoke current session',
          responses: { 200: { description: 'Session revoked' } },
        },
      },
      '/auth/google': {
        get: {
          tags: ['Auth'],
          summary: 'Initiate Google OAuth 2.0 flow (`portal=user|admin`)',
          parameters: [
            { name: 'portal', in: 'query', schema: { type: 'string', enum: ['user', 'admin'] } },
            { name: 'next', in: 'query', schema: { type: 'string' } },
          ],
          responses: { 302: { description: 'Redirect to Google consent screen' } },
        },
      },
      '/orders': {
        get: {
          tags: ['Orders'],
          summary: 'List role-scoped orders with pagination, filtering & sorting',
          security: [{ SessionCookie: [] }],
          parameters: [
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
            { name: 'status', in: 'query', schema: { type: 'string', enum: ['all', 'draft', 'extracted', 'extraction_failed', 'review', 'published', 'archived'] } },
            { name: 'category', in: 'query', schema: { type: 'string' } },
            { name: 'state', in: 'query', schema: { type: 'string' } },
            { name: 'department', in: 'query', schema: { type: 'string' } },
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'sortBy', in: 'query', schema: { type: 'string', enum: ['createdAt', 'publishedAt', 'effectiveDate', 'number', 'title', 'status'], default: 'createdAt' } },
            { name: 'sortDir', in: 'query', schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' } },
          ],
          responses: {
            200: { description: 'Paginated scoped orders list' },
            400: { $ref: '#/components/responses/ValidationError' },
            401: { $ref: '#/components/responses/Unauthorized' },
            403: { $ref: '#/components/responses/Forbidden' },
          },
        },
        post: {
          tags: ['Orders'],
          summary: 'Create order or save draft manually',
          security: [{ SessionCookie: [] }],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateOrderRequest' } } },
          },
          responses: {
            200: { description: 'Draft or synchronous order created' },
            202: { description: 'Order created and background translation job queued' },
            400: { $ref: '#/components/responses/ValidationError' },
            403: { $ref: '#/components/responses/Forbidden' },
          },
        },
      },
      '/orders/{id}': {
        get: {
          tags: ['Orders'],
          summary: 'Get order details (IDOR scoped)',
          security: [{ SessionCookie: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Order record' }, 403: { $ref: '#/components/responses/Forbidden' }, 404: { description: 'Not found' } },
        },
        patch: {
          tags: ['Orders'],
          summary: 'Perform workflow action (`edit`, `approve`, `reject`, `publish`, `unpublish`, `archive`, `restore`, `submit_draft`, `assign_reviewer`, etc.)',
          security: [{ SessionCookie: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Updated order' }, 400: { $ref: '#/components/responses/ValidationError' }, 403: { $ref: '#/components/responses/Forbidden' } },
        },
      },
      '/documents/check-duplicate': {
        post: {
          tags: ['Documents'],
          summary: 'Check SHA-256 checksum for duplicate document upload',
          security: [{ SessionCookie: [] }],
          responses: { 200: { description: 'Duplicate result' }, 400: { $ref: '#/components/responses/ValidationError' } },
        },
      },
      '/documents/upload': {
        post: {
          tags: ['Documents'],
          summary: 'Upload PDF, DOCX, TXT, or MD document to GridFS and extract/translate text',
          security: [{ SessionCookie: [] }],
          responses: {
            201: { description: 'Uploaded order & optional background job' },
            400: { $ref: '#/components/responses/ValidationError' },
            409: { description: 'Duplicate SHA-256 detected' },
            413: { description: 'File exceeds 15 MB limit' },
          },
        },
      },
      '/documents/{id}/file': {
        get: {
          tags: ['Documents'],
          summary: 'Stream protected original file from GridFS',
          security: [{ SessionCookie: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'disposition', in: 'query', schema: { type: 'string', enum: ['inline', 'attachment'] } },
          ],
          responses: { 200: { description: 'Binary file stream' }, 403: { $ref: '#/components/responses/Forbidden' } },
        },
      },
      '/translations/jobs': {
        get: {
          tags: ['Translations'],
          summary: 'List translation jobs accessible to user',
          security: [{ SessionCookie: [] }],
          responses: { 200: { description: 'Translation job list' } },
        },
        post: {
          tags: ['Translations'],
          summary: 'Enqueue translation job for order',
          security: [{ SessionCookie: [] }],
          responses: { 202: { description: 'Translation job queued' } },
        },
      },
      '/translation-memory': {
        get: {
          tags: ['Translations'],
          summary: 'Query approved Translation Memory matches & fuzzy suggestions',
          security: [{ SessionCookie: [] }],
          responses: { 200: { description: 'TM query matches or latest entries' } },
        },
      },
      '/public': {
        get: {
          tags: ['Public'],
          summary: 'List published government orders (supports filtering, sorting & pagination)',
          parameters: [
            { name: 'state', in: 'query', schema: { type: 'string' } },
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'page', in: 'query', schema: { type: 'integer' } },
            { name: 'limit', in: 'query', schema: { type: 'integer' } },
          ],
          responses: { 200: { description: 'Published orders list' } },
        },
      },
      '/public/search': {
        get: {
          tags: ['Public'],
          summary: 'Full public search engine across orders & approved translations',
          responses: { 200: { description: 'Paginated search results or suggestions' } },
        },
      },
      '/public/stats': {
        get: {
          tags: ['Public'],
          summary: 'Real database counts across states, categories & departments',
          responses: { 200: { description: 'Portal statistics' } },
        },
      },
      '/public/doc/{id}': {
        get: {
          tags: ['Public'],
          summary: 'Public document reader & backend verification status payload',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Verified document details' }, 404: { description: 'Not found' } },
        },
      },
      '/public/enquiries': {
        post: {
          tags: ['Public'],
          summary: 'Submit validated public contact enquiry',
          responses: { 201: { description: 'Enquiry reference code issued' }, 400: { $ref: '#/components/responses/ValidationError' } },
        },
      },
      '/public/enquiries/{refCode}': {
        get: {
          tags: ['Public'],
          summary: 'Lookup enquiry status by reference code & email',
          parameters: [
            { name: 'refCode', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'email', in: 'query', required: true, schema: { type: 'string', format: 'email' } },
          ],
          responses: { 200: { description: 'Enquiry status' }, 404: { description: 'Not found' } },
        },
      },
      '/public/verify/{id}': {
        get: {
          tags: ['Public'],
          summary: 'Verify official published order authenticity, checksum, version & validity status (QR verification target)',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'v', in: 'query', schema: { type: 'integer' } },
          ],
          responses: { 200: { description: 'Verification payload' }, 404: { description: 'Order not found' } },
        },
      },
      '/public/verify/{id}/qr': {
        get: {
          tags: ['Public'],
          summary: 'Render verification QR code as crisp image/svg+xml encoding the public /verify URL',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'v', in: 'query', schema: { type: 'integer' } },
          ],
          responses: { 200: { description: 'SVG QR code' } },
        },
      },
      '/orders/{id}/versions': {
        get: {
          tags: ['Orders'],
          summary: 'List immutable published versions for an authorized order',
          security: [{ SessionCookie: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Immutable versions list' } },
        },
      },
      '/orders/{id}/schedule': {
        post: {
          tags: ['Orders'],
          summary: 'Schedule or reschedule delayed publication via BullMQ',
          security: [{ SessionCookie: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 202: { description: 'Publication scheduled' }, 409: { description: 'Conflict / concurrency error' } },
        },
        delete: {
          tags: ['Orders'],
          summary: 'Cancel an active scheduled publication',
          security: [{ SessionCookie: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Schedule cancelled' } },
        },
      },
      '/citizen/preferences': {
        get: {
          tags: ['Citizen'],
          summary: 'Get authenticated citizen preferences',
          security: [{ SessionCookie: [] }],
          responses: { 200: { description: 'Citizen preferences object' } },
        },
        patch: {
          tags: ['Citizen'],
          summary: 'Update citizen language, alerts, font size & email opt-in preferences',
          security: [{ SessionCookie: [] }],
          responses: { 200: { description: 'Updated preferences' } },
        },
      },
      '/citizen/feedback': {
        post: {
          tags: ['Citizen'],
          summary: 'Report translation, accessibility, or download issue for admin review',
          security: [{ SessionCookie: [] }],
          responses: { 201: { description: 'Feedback recorded' }, 400: { $ref: '#/components/responses/ValidationError' } },
        },
      },
      '/admin/analytics': {
        get: {
          tags: ['Admin'],
          summary: 'Staff & Super Admin workflow, translation & workload analytics',
          security: [{ SessionCookie: [] }],
          responses: { 200: { description: 'Analytics breakdown' }, 403: { $ref: '#/components/responses/Forbidden' } },
        },
      },
      '/admin/users': {
        get: {
          tags: ['Admin'],
          summary: 'List all users and recent audit logs',
          security: [{ SessionCookie: [] }],
          responses: { 200: { description: 'Users & audit logs' }, 403: { $ref: '#/components/responses/Forbidden' } },
        },
        post: {
          tags: ['Admin'],
          summary: 'Create staff/citizen user',
          security: [{ SessionCookie: [] }],
          responses: { 201: { description: 'User created' }, 409: { description: 'Duplicate email' } },
        },
        patch: {
          tags: ['Admin'],
          summary: 'Update user role, active status, dept, permissions or password',
          security: [{ SessionCookie: [] }],
          responses: { 200: { description: 'Updated user' } },
        },
      },
      '/admin/audit-logs': {
        get: {
          tags: ['Admin'],
          summary: 'Filter & export (`json` or `csv`) governance audit logs',
          security: [{ SessionCookie: [] }],
          responses: { 200: { description: 'Audit logs JSON or CSV download' } },
        },
      },
      '/jobs': {
        get: {
          tags: ['Translations'],
          summary: 'List authorized BullMQ / background processing jobs (paginated)',
          security: [{ SessionCookie: [] }],
          parameters: [
            { name: 'orderId', in: 'query', schema: { type: 'string' } },
            { name: 'queue', in: 'query', schema: { type: 'string', enum: ['all', 'document-processing', 'translation', 'embedding', 'notifications'] } },
            { name: 'status', in: 'query', schema: { type: 'string', enum: ['all', 'queued', 'running', 'completed', 'partial_failed', 'failed', 'cancelled'] } },
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
          ],
          responses: { 200: { description: 'Paginated jobs list' }, 403: { $ref: '#/components/responses/Forbidden' } },
        },
      },
      '/jobs/document-processing': {
        post: {
          tags: ['Documents'],
          summary: 'Start or reprocess a document-processing job asynchronously',
          security: [{ SessionCookie: [] }],
          responses: { 202: { description: 'Document processing job enqueued' }, 403: { $ref: '#/components/responses/Forbidden' } },
        },
      },
      '/jobs/{jobId}': {
        get: {
          tags: ['Translations'],
          summary: 'Get job details and failure history',
          security: [{ SessionCookie: [] }],
          parameters: [{ name: 'jobId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Job details' }, 403: { $ref: '#/components/responses/Forbidden' }, 404: { description: 'Not found' } },
        },
      },
      '/jobs/{jobId}/progress': {
        get: {
          tags: ['Translations'],
          summary: 'Get lightweight live job pipeline progress',
          security: [{ SessionCookie: [] }],
          parameters: [{ name: 'jobId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Job progress payload' } },
        },
      },
      '/jobs/{jobId}/retry': {
        post: {
          tags: ['Translations'],
          summary: 'Retry a failed, partial_failed, or cancelled job idempotently',
          security: [{ SessionCookie: [] }],
          parameters: [{ name: 'jobId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 202: { description: 'Retry job enqueued' } },
        },
      },
      '/jobs/{jobId}/cancel': {
        post: {
          tags: ['Translations'],
          summary: 'Cancel an eligible queued job',
          security: [{ SessionCookie: [] }],
          parameters: [{ name: 'jobId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Job cancelled' } },
        },
      },
      '/notifications': {
        get: {
          tags: ['Orders'],
          summary: 'List staff & reviewer notifications generated by notifications worker',
          security: [{ SessionCookie: [] }],
          responses: { 200: { description: 'Staff notification items' } },
        },
      },
      '/ai/ask': {
        post: {
          tags: ['AI Assistant'],
          summary: 'Ask a citizen question grounded in published government orders using RAG',
          security: [{ SessionCookie: [] }],
          responses: {
            200: { description: 'Grounded AI explanation with source citations or insufficient-evidence notice' },
            400: { $ref: '#/components/responses/ValidationError' },
            401: { $ref: '#/components/responses/Unauthorized' },
          },
        },
      },
      '/ai/summarize': {
        post: {
          tags: ['AI Assistant'],
          summary: 'Generate structured AI summary and grounded FAQs for a published government order',
          security: [{ SessionCookie: [] }],
          responses: {
            200: { description: 'Summary, key points, and grounded FAQs' },
            404: { description: 'Published order not found' },
          },
        },
      },
      '/ai/history': {
        get: {
          tags: ['AI Assistant'],
          summary: 'List authenticated user AI Q&A and summary interaction history',
          security: [{ SessionCookie: [] }],
          responses: { 200: { description: 'Paginated AI interaction history' } },
        },
      },
      '/ai/feedback': {
        post: {
          tags: ['AI Assistant'],
          summary: 'Submit usefulness feedback on an AI response',
          security: [{ SessionCookie: [] }],
          responses: { 200: { description: 'Feedback recorded' }, 403: { $ref: '#/components/responses/Forbidden' } },
        },
      },
      '/ai/diagnostics': {
        get: {
          tags: ['AI Assistant', 'Admin'],
          summary: 'Super Admin RAG retrieval & Atlas Vector Search diagnostics',
          security: [{ SessionCookie: [] }],
          responses: { 200: { description: 'RAG metrics & corpus safety summary' }, 403: { $ref: '#/components/responses/Forbidden' } },
        },
      },
    },
  };
}
