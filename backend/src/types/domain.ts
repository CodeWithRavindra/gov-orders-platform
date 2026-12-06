export type Role =
  | 'SUPER_ADMIN'
  | 'GOVERNMENT_OFFICIAL'
  | 'TRANSLATION_REVIEWER'
  | 'CITIZEN';

export type OrderStatus =
  | 'draft'
  | 'extracted'
  | 'extraction_failed'
  | 'review'
  | 'published'
  | 'archived';

export type SortDirection = 'asc' | 'desc';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  dept?: string;
  active: boolean;
  extraPermissions: string[];
  permissions: string[];
  createdAt?: string | null;
}

export interface UploadedFilePayload {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  buffer: Buffer;
  size: number;
}

export interface OrderQueryFilters {
  page: number;
  limit: number;
  status?: string;
  category?: string;
  state?: string;
  department?: string;
  assignedReviewerId?: string;
  q?: string;
  sortBy: 'createdAt' | 'publishedAt' | 'effectiveDate' | 'number' | 'title' | 'status';
  sortDir: SortDirection;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  sortBy?: string;
  sortDir?: SortDirection;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface ApiSuccessBody<T = unknown> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
  requestId: string;
}

export interface ApiErrorBody {
  success: false;
  errorCode: string;
  message: string;
  error: string;
  requestId: string;
  details?: unknown;
}

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      isApiV1?: boolean;
      user?: AuthUser | null;
      file?: UploadedFilePayload | null;
      validated?: {
        body?: unknown;
        query?: unknown;
        params?: unknown;
      };
    }
  }
}
