export interface PaginationQuery { page?: number; limit?: number }

export function paginate<T>(items: T[], total: number, q: PaginationQuery) {
  const page = Math.max(1, q.page ?? 1);
  const limit = Math.min(100, Math.max(1, q.limit ?? 20));
  return { data: items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export function pageArgs(q: PaginationQuery) {
  const page = Math.max(1, q.page ?? 1);
  const limit = Math.min(100, Math.max(1, q.limit ?? 20));
  return { skip: (page - 1) * limit, take: limit, page, limit };
}
