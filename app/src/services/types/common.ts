export interface ApiResponse<T> {
  code: 0
  message: 'success'
  data: T
}

export interface ApiErrorResponse {
  code: number
  message: string
  detail?: string
}

export interface PaginatedResponse<T> {
  code: 0
  message: 'success'
  data: {
    items: T[]
    total: number
    page: number
    pageSize: number
    totalPages: number
  }
}

/** 旧版系统管理页面使用的分页形态（data 直接是数组） */
export interface PageData<T> {
  data: T[]
  total: number
  page: number
  pageSize: number
}

export interface PaginationParams {
  page?: number
  pageSize?: number
}

export interface SortParams {
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

export interface SearchParams {
  keyword?: string
}
