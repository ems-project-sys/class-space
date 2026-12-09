export interface ApiUser {
  id: string;
  name: string;
  email: string;
  role: 'wykladowca' | 'portiernia' | 'admin' | string;
  isActive?: boolean;
  ssoProvider?: string | null;
}

export interface ApiRoomBooking {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  bookedBy: string;
  subject: string;
}

export interface ApiRoom {
  id: string;
  name: string;
  building: string;
  floor: number;
  type: string;
  capacity: number;
  hasProjector: boolean;
  equipment: string[];
  isActive: boolean;
  hasIssue: boolean;
  issueDesc: string;
  issueId?: string;
  issueStatus?: string;
  reservationId?: string;
  bookings?: ApiRoomBooking[];
}

export interface ApiRoomSummary extends ApiRoom {
  isBooked: boolean;
  bookedBy: string;
  subject: string;
  time: string;
}

export interface ApiScheduleSlot {
  startTime: string;
  endTime: string;
  isBooked: boolean;
  subject?: string;
  bookedBy?: string;
}

export interface ApiRoomSchedule {
  roomId: string;
  roomName: string;
  building: string;
  floor: number;
  date: string;
  hasIssue: boolean;
  issueDesc: string;
  slots: ApiScheduleSlot[];
  reservations: ApiRoomBooking[];
}

export interface ApiReservation {
  id: string;
  roomId: string;
  date: string;
  startTime: string;
  endTime: string;
  subject: string;
  status: string;
  cancelReason?: string | null;
  cancelledAt?: string | null;
  room: {
    id: string;
    name: string;
    building: string;
    floor: number;
    type: string;
    capacity?: number;
    hasProjector?: boolean;
  };
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
  cancelledBy?: {
    id: string;
    name: string;
    role?: string;
  } | null;
}

export interface ApiIssue {
  id: string;
  roomId: string;
  description: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'CLOSED' | string;
  resolution?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
  room: {
    id: string;
    name: string;
    building: string;
    floor: number;
  };
  reporter: {
    id: string;
    name: string;
    email: string;
  };
  resolver?: {
    id: string;
    name: string;
  } | null;
}

export interface AssistantFilters {
  needsProjector: boolean;
  type: string | null;
  capacity: number | null;
  floor: number | null;
  equipmentKeyword: string | null;
  date: string | null;
  startTime: string | null;
  duration: number | null;
}

export interface AssistantResponse {
  success: true;
  filters: AssistantFilters;
  navigationHint: string | null;
  suggestedRooms: ApiRoom[];
  message: string;
  meta: {
    provider: 'rules' | 'llm' | 'rules-fallback';
    latencyMs: number;
  };
}

export interface AdminOverview {
  totalRooms: number;
  activeRooms: number;
  totalUsers?: number;
  activeReservationsToday: number;
  openIssues: number;
  aiQueriesLast24h?: number;
  aiErrorsLast24h?: number;
  timestamp: string;
}

export interface AdminUserItem {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  ssoProvider?: string | null;
  failedLoginAttempts: number;
  lockedUntil?: string | null;
  createdAt: string;
  _count: {
    reservations: number;
    reportedIssues: number;
  };
}

export interface SystemLogItem {
  id: string;
  action: string;
  details?: string | null;
  createdAt: string;
  user?: { name: string; email: string; role: string } | null;
  room?: { id: string; name: string } | null;
}

export interface AiMetricsResponse {
  totalRecent: number;
  avgLatencyMs: number;
  errorCount: number;
  degradedCount: number;
  recentQueries: Array<{
    id: string;
    prompt: string;
    provider: string;
    status: string;
    latencyMs: number;
    matchedRooms: number;
    errorMessage?: string | null;
    createdAt: string;
    user?: { name: string; email: string } | null;
  }>;
}

export interface SsoConfigResponse {
  enabled: boolean;
  providerName: string;
  authorizationUrl?: string;
}

export interface CreateRoomPayload {
  id: string;
  name: string;
  building?: string;
  floor: number;
  type: string;
  capacity: number;
  hasProjector: boolean;
  equipment?: string[];
  isActive?: boolean;
}

export interface UpdateRoomPayload {
  name?: string;
  building?: string;
  floor?: number;
  type?: string;
  capacity?: number;
  hasProjector?: boolean;
  equipment?: string[];
  isActive?: boolean;
}

type RoomUpdateCallback = (rooms: ApiRoomSummary[]) => void;

export declare const ApiService: {
  clearSession: () => void;
  loginUser: (email: string, password: string) => Promise<ApiUser>;
  registerUser: (name: string, email: string, password: string) => Promise<ApiUser>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  fetchMe: () => Promise<ApiUser>;
  requestPasswordReset: (email: string) => Promise<{ message: string; devResetToken?: string }>;
  resetPassword: (token: string, newPassword: string) => Promise<{ message: string }>;
  getSsoConfig: () => Promise<SsoConfigResponse>;
  exchangeSsoCode: (code: string, redirectUri?: string) => Promise<ApiUser>;

  fetchAvailableRooms: (
    date: string,
    startTime: string,
    endTime: string,
    filters?: {
      floor?: number | null;
      minCapacity?: number | null;
      needsProjector?: boolean;
      type?: string | null;
      equipment?: string | null;
    },
  ) => Promise<ApiRoom[]>;
  fetchRoomSchedule: (roomId: string, date: string) => Promise<ApiRoomSchedule>;
  subscribeToRooms: (callback: RoomUpdateCallback) => () => void;

  parseRoomPrompt: (
    prompt: string,
    context?: { date?: string; startTime?: string; endTime?: string },
  ) => Promise<AssistantResponse>;

  bookRoom: (
    roomId: string,
    date: string,
    subject: string,
    startTime: string,
    endTime: string,
  ) => Promise<ApiReservation>;
  fetchMyReservations: (scope?: 'ACTIVE' | 'HISTORY' | 'ALL') => Promise<ApiReservation[]>;
  cancelRoom: (reservationId: string, reason?: string) => Promise<unknown>;
  downloadReservationIcs: (reservationId: string, fallbackName?: string) => Promise<void>;

  fetchIssues: (status?: string) => Promise<ApiIssue[]>;
  reportIssue: (roomId: string, description: string) => Promise<unknown>;
  updateIssueStatus: (issueId: string, status: 'OPEN' | 'IN_PROGRESS') => Promise<unknown>;
  resolveIssue: (issueId: string, resolution: string) => Promise<unknown>;

  fetchAdminOverview: () => Promise<AdminOverview>;
  fetchAdminUsers: () => Promise<AdminUserItem[]>;
  updateAdminUser: (
    userId: string,
    payload: { role?: string; isActive?: boolean; unlock?: boolean },
  ) => Promise<unknown>;
  fetchAdminRooms: (date?: string) => Promise<ApiRoomSummary[]>;
  createAdminRoom: (payload: CreateRoomPayload) => Promise<ApiRoom>;
  updateAdminRoom: (roomId: string, payload: UpdateRoomPayload) => Promise<ApiRoom>;
  deactivateAdminRoom: (roomId: string) => Promise<unknown>;
  fetchAdminReservations: (filters?: {
    date?: string;
    status?: string;
    roomId?: string;
  }) => Promise<ApiReservation[]>;
  cancelAdminReservation: (reservationId: string, reason?: string) => Promise<unknown>;
  fetchSystemLogs: (limit?: number) => Promise<SystemLogItem[]>;
  fetchAiMetrics: () => Promise<AiMetricsResponse>;
};