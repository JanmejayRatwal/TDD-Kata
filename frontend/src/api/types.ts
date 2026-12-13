/** Public user payload returned by POST /api/auth/register (UserRead). */
export interface UserResponse {
  id: string;
  name: string;
  email: string;
}

/** Incoming payload for POST /api/auth/register (UserCreate). */
export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
}

/** Incoming payload for POST /api/auth/login (UserLogin). */
export interface LoginPayload {
  email: string;
  password: string;
}

/** Bearer JWT payload returned by POST /api/auth/login (TokenResponse). */
export interface TokenResponse {
  access_token: string;
  token_type: 'bearer' | string;
}

/** Public event payload returned by GET /api/events and GET /api/events/search (EventRead). */
export interface EventResponse {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: string;
  date_time: string;
  ticket_price: number;
  available_seats: number;
}

/** Query parameter names accepted by GET /api/events/search. */
export interface EventSearchParams {
  name?: string;
  venue?: string;
  category?: string;
  start_date?: string;
  end_date?: string;
  min_price?: string | number;
  max_price?: string | number;
}

/** Incoming payload for POST /api/events and PUT /api/events/{id}. */
export interface EventWritePayload {
  code: string;
  name: string;
  venue: string;
  category: string;
  date_time: string;
  ticket_price: number;
  available_seats: number;
}

/** Incoming payload for POST /api/events/{id}/add-seats. */
export interface AddSeatsPayload {
  seats: number;
}

/** Booking lifecycle states returned by the backend BookingStatus enum. */
export type BookingStatus = 'confirmed' | 'cancelled';

/** Incoming payload for POST /api/events/{id}/book (BookingCreate). */
export interface BookingCreatePayload {
  tickets: number;
}

/** Public booking payload returned by booking and history endpoints (BookingRead). */
export interface BookingResponse {
  id: string;
  user_id: string;
  event_id: string;
  tickets: number;
  total_price: number;
  status: BookingStatus;
  created_at: string;
}

/** Individual validation error entry returned by FastAPI HTTP 422 responses. */
export interface FastAPIValidationErrorItem {
  loc?: Array<string | number>;
  msg: string;
  type?: string;
}
