/**
 * Database types for ROAMERS' Supabase schema.
 * Hand-written to match supabase/migrations/*. Once your project is linked
 * you can regenerate them with:
 *   npx supabase gen types typescript --project-id <ref> > src/lib/supabase/database.types.ts
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type TripStatusDb = "active" | "closed";
export type MemberRole = "admin" | "member";
export type MemberStatus = "active" | "left";
export type TravelMode = "car" | "bus" | "train" | "flight" | "ferry" | "bike" | "walk" | "other";
export type StopKind = "origin" | "stop" | "destination";
export type ExpenseCategoryDb = "stay" | "food" | "transport" | "activities" | "shopping" | "other";
export type SplitTypeDb = "equal" | "exact";
export type ExpenseStatusDb = "planned" | "paid";

export type Database = {
  __InternalSupabase: { PostgrestVersion: "12" };
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          email: string | null;
          avatar_url: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          email?: string | null;
          avatar_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          full_name?: string | null;
          avatar_url?: string | null;
        };
        Relationships: [];
      };
      trips: {
        Row: {
          id: string;
          name: string;
          origin: string;
          destination: string;
          start_date: string;
          end_date: string;
          base_currency: string;
          invite_code: string;
          created_by: string;
          status: TripStatusDb;
          /** IANA zone that expense dates/times are written in (migration 0005). */
          time_zone: string;
          created_at: string;
          updated_at: string;
          /** Migration 7: group travel. */
          leader_id: string;
          visibility: TripVisibility;
          join_mode: JoinMode;
          capacity: number | null;
          registration_closes_on: string | null;
          description: string | null;
          category: TripCategory | null;
          min_age: number | null;
          requirements: string | null;
          show_budget: boolean;
          budget_total: number | null;
          budget_per_person: number | null;
          budget_alert_level: 0 | 75 | 90 | 100;
          /** Migration 8. Undefined until that migration is run. */
          cover_photo?: string | null;
        };
        Insert: never;
        Update: {
          cover_photo?: string | null;
          time_zone?: string;
          name?: string;
          origin?: string;
          destination?: string;
          start_date?: string;
          end_date?: string;
          base_currency?: string;
          status?: TripStatusDb;
        };
        Relationships: [
          {
            foreignKeyName: "trips_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      trip_members: {
        Row: {
          id: string;
          trip_id: string;
          user_id: string;
          role: MemberRole;
          joined_at: string;
          left_at: string | null;
          status: MemberStatus;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "trip_members_trip_id_fkey";
            columns: ["trip_id"];
            isOneToOne: false;
            referencedRelation: "trips";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trip_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      stops: {
        Row: {
          id: string;
          trip_id: string;
          name: string;
          location: string | null;
          kind: StopKind;
          position: number;
          arrival_at: string | null;
          departure_at: string | null;
          /** Derived by trigger from departure_at - arrival_at (Postgres interval text). */
          duration: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        /** Writes go through insert_stop / update_stop / delete_stop / reorder_stops. */
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "stops_trip_id_fkey";
            columns: ["trip_id"];
            isOneToOne: false;
            referencedRelation: "trips";
            referencedColumns: ["id"];
          },
        ];
      };
      route_legs: {
        Row: {
          id: string;
          trip_id: string;
          from_stop_id: string;
          to_stop_id: string;
          travel_mode: TravelMode;
          created_at: string;
          updated_at: string;
        };
        /** Legs are maintained by the route RPCs; only travel_mode is client-editable. */
        Insert: never;
        Update: {
          travel_mode?: TravelMode;
        };
        Relationships: [
          {
            foreignKeyName: "route_legs_trip_id_fkey";
            columns: ["trip_id"];
            isOneToOne: false;
            referencedRelation: "trips";
            referencedColumns: ["id"];
          },
        ];
      };
      expenses: {
        Row: {
          id: string;
          trip_id: string;
          title: string;
          /** Integer minor units (paise for INR). */
          amount: number;
          currency: string;
          category: ExpenseCategoryDb;
          expense_date: string;
          /** "HH:MM:SS" local time in the trip's zone, or null. */
          expense_time: string | null;
          paid_by: string;
          split_type: SplitTypeDb;
          status: ExpenseStatusDb;
          paid_at: string | null;
          notes: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
          /** Migration 7: standard, or confirmed from a compulsory/optional request. */
          kind: ExpenseKind;
          request_id: string | null;
        };
        /** Written only through save_expense / set_expense_status / delete_expense. */
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "expenses_trip_id_fkey";
            columns: ["trip_id"];
            isOneToOne: false;
            referencedRelation: "trips";
            referencedColumns: ["id"];
          },
        ];
      };
      expense_splits: {
        Row: {
          expense_id: string;
          trip_id: string;
          user_id: string;
          /** Integer minor units (paise for INR). */
          share_amount: number;
          explicitly_included: boolean;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "expense_splits_expense_fk";
            columns: ["expense_id", "trip_id"];
            isOneToOne: false;
            referencedRelation: "expenses";
            referencedColumns: ["id", "trip_id"];
          },
        ];
      };
      settlements: {
        Row: {
          id: string;
          trip_id: string;
          from_user: string;
          to_user: string;
          /** Integer minor units (paise for INR). */
          amount: number;
          currency: string;
          status: "settled" | "voided";
          settled_at: string;
          recorded_by: string;
          request_id: string;
          voided_at: string | null;
          voided_by: string | null;
          void_reason: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          { foreignKeyName: "settlements_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: false; referencedRelation: "trips"; referencedColumns: ["id"] },
        ];
      };
      trip_status_events: {
        Row: {
          id: string;
          trip_id: string;
          action: "closed" | "reopened";
          actor: string;
          reason: string | null;
          snapshot: Json | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          { foreignKeyName: "trip_status_events_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: false; referencedRelation: "trips"; referencedColumns: ["id"] },
        ];
      };
      expense_requests: {
        Row: {
          id: string; trip_id: string; kind: "compulsory" | "optional"; title: string; description: string | null;
          amount: number; currency: string; category: ExpenseCategoryDb; expense_date: string; split_type: SplitTypeDb;
          deadline: string | null; prepaid_by: string | null; status: "open" | "confirmed" | "cancelled";
          created_by: string; created_at: string; confirmed_expense_id: string | null; confirmed_by: string | null;
          confirmed_at: string | null; cancelled_by: string | null; cancelled_at: string | null; cancel_reason: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          { foreignKeyName: "expense_requests_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: false; referencedRelation: "trips"; referencedColumns: ["id"] },
        ];
      };
      expense_request_responses: {
        Row: {
          request_id: string; trip_id: string; user_id: string; proposed_share: number;
          status: "pending" | "accepted" | "declined"; responded_at: string | null; note: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          { foreignKeyName: "expense_request_responses_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: false; referencedRelation: "trips"; referencedColumns: ["id"] },
        ];
      };
      trip_join_requests: {
        Row: {
          id: string; trip_id: string; user_id: string; status: JoinRequestStatus; message: string | null; requester_name: string;
          acknowledged: boolean; decided_by: string | null; decided_at: string | null; decision_note: string | null; created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          { foreignKeyName: "trip_join_requests_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: false; referencedRelation: "trips"; referencedColumns: ["id"] },
        ];
      };
      leadership_events: {
        Row: {
          id: string; trip_id: string; from_user: string | null; to_user: string; changed_by: string; note: string | null; created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          { foreignKeyName: "leadership_events_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: false; referencedRelation: "trips"; referencedColumns: ["id"] },
        ];
      };
      budget_history: {
        Row: {
          id: string; trip_id: string; old_total: number | null; new_total: number | null; old_per_person: number | null;
          new_per_person: number | null; changed_by: string; note: string | null; created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          { foreignKeyName: "budget_history_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: false; referencedRelation: "trips"; referencedColumns: ["id"] },
        ];
      };
      trip_announcements: {
        Row: {
          id: string; trip_id: string; author: string; body: string; created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          { foreignKeyName: "trip_announcements_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: false; referencedRelation: "trips"; referencedColumns: ["id"] },
        ];
      };
      notifications: {
        Row: {
          id: string; user_id: string; trip_id: string | null; kind: NotificationKind; title: string; body: string | null;
          link: string | null; dedupe_key: string; read_at: string | null; created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      user_preferences: {
        Row: {
          user_id: string; interests: string[]; sacred_destinations: string[]; share_publicly: boolean;
          onboarding_done_at: string | null; updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      create_trip: {
        Args: {
          p_name: string;
          p_origin: string;
          p_destination: string;
          p_start_date: string;
          p_end_date: string;
          p_base_currency: string;
        };
        Returns: string;
      };
      get_invite_preview: {
        Args: { p_code: string };
        Returns: {
          name: string;
          origin: string;
          destination: string;
          start_date: string;
          end_date: string;
          member_count: number;
          already_member: boolean;
        }[];
      };
      join_trip: { Args: { p_code: string }; Returns: string };
      mark_member_left: { Args: { p_member_id: string }; Returns: undefined };
      leave_trip: { Args: { p_trip_id: string }; Returns: undefined };
      set_member_role: { Args: { p_member_id: string; p_role: MemberRole }; Returns: undefined };
      regenerate_invite_code: { Args: { p_trip_id: string }; Returns: string };
      reorder_stops: { Args: { p_trip_id: string; p_stop_ids: string[] }; Returns: undefined };
      insert_stop: {
        Args: {
          p_trip_id: string;
          p_after_stop_id: string;
          p_name: string;
          p_location?: string | null;
          p_arrival_at?: string | null;
          p_departure_at?: string | null;
          p_notes?: string | null;
          p_mode_before?: TravelMode | null;
          p_mode_after?: TravelMode | null;
        };
        Returns: string;
      };
      update_stop: {
        Args: {
          p_stop_id: string;
          p_name: string;
          p_location?: string | null;
          p_arrival_at?: string | null;
          p_departure_at?: string | null;
          p_notes?: string | null;
        };
        Returns: undefined;
      };
      delete_stop: { Args: { p_stop_id: string }; Returns: undefined };
      save_expense: {
        Args: {
          p_trip_id: string;
          p_expense_id: string | null;
          p_title: string;
          p_amount: number;
          p_category: ExpenseCategoryDb;
          p_expense_date: string;
          p_expense_time: string | null;
          p_paid_by: string;
          p_split_type: SplitTypeDb;
          p_status: ExpenseStatusDb;
          p_participants: Json;
          p_notes?: string | null;
        };
        Returns: string;
      };
      set_expense_status: { Args: { p_expense_id: string; p_status: ExpenseStatusDb }; Returns: undefined };
      delete_expense: { Args: { p_expense_id: string }; Returns: undefined };
      get_trip_balances: {
        Args: { p_trip_id: string };
        Returns: { user_id: string; paid: number; consumed: number; net: number; sent: number; received: number; remaining: number }[];
      };
      record_settlement: {
        Args: { p_trip_id: string; p_from: string; p_to: string; p_amount: number; p_request_id: string };
        Returns: string;
      };
      void_settlement: { Args: { p_settlement_id: string; p_reason?: string | null }; Returns: undefined };
      close_trip: { Args: { p_trip_id: string; p_note?: string | null }; Returns: string };
      reopen_trip: { Args: { p_trip_id: string; p_reason: string }; Returns: string };
      is_trip_member: { Args: { p_trip_id: string }; Returns: boolean };
      is_trip_admin: { Args: { p_trip_id: string }; Returns: boolean };
      is_trip_leader: { Args: { p_trip_id: string }; Returns: boolean };
      transfer_leadership: { Args: { p_trip_id: string; p_new_leader: string; p_note?: string | null }; Returns: undefined };
      update_trip_sharing: {
        Args: {
          p_trip_id: string; p_visibility: TripVisibility; p_join_mode: JoinMode; p_capacity: number | null;
          p_registration_closes_on: string | null; p_description: string | null; p_category: TripCategory | null;
          p_min_age: number | null; p_requirements: string | null; p_show_budget: boolean;
        };
        Returns: undefined;
      };
      list_public_trips: {
        Args: {
          p_query?: string | null; p_from?: string | null; p_to?: string | null; p_category?: string | null;
          p_has_space?: boolean; p_budget_max?: number | null; p_trip_id?: string | null;
        };
        Returns: PublicTripRow[];
      };
      public_trip_covers: { Args: { p_trip_ids: string[] }; Returns: { trip_id: string; cover_photo: string }[] };
      request_to_join: { Args: { p_trip_id: string; p_message?: string | null; p_acknowledged?: boolean }; Returns: string };
      decide_join_request: { Args: { p_request_id: string; p_approve: boolean; p_note?: string | null }; Returns: undefined };
      cancel_join_request: { Args: { p_request_id: string }; Returns: undefined };
      set_trip_budget: { Args: { p_trip_id: string; p_total: number | null; p_per_person: number | null; p_note?: string | null }; Returns: undefined };
      create_expense_request: {
        Args: {
          p_trip_id: string; p_kind: "compulsory" | "optional"; p_title: string; p_description: string | null; p_amount: number;
          p_category: ExpenseCategoryDb; p_expense_date: string; p_split_type: SplitTypeDb; p_recipients: Json;
          p_deadline?: string | null; p_prepaid_by?: string | null;
        };
        Returns: string;
      };
      respond_expense_request: { Args: { p_request_id: string; p_accept: boolean; p_note?: string | null }; Returns: undefined };
      confirm_expense_request: {
        Args: { p_request_id: string; p_paid_by: string | null; p_status: ExpenseStatusDb; p_allow_over_budget?: boolean };
        Returns: string;
      };
      cancel_expense_request: { Args: { p_request_id: string; p_reason?: string | null }; Returns: undefined };
      post_announcement: { Args: { p_trip_id: string; p_body: string }; Returns: string };
      mark_notifications_read: { Args: { p_ids?: string[] | null }; Returns: number };
      save_travel_preferences: {
        Args: { p_interests: string[] | null; p_sacred: string[] | null; p_share_publicly?: boolean; p_skip?: boolean };
        Returns: undefined;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

type PublicTables = Database["public"]["Tables"];
export type Tables<T extends keyof PublicTables> = PublicTables[T]["Row"];
export type TablesInsert<T extends keyof PublicTables> = PublicTables[T]["Insert"];
export type TablesUpdate<T extends keyof PublicTables> = PublicTables[T]["Update"];

export type ProfileRow = Tables<"profiles">;
export type TripRow = Tables<"trips">;
export type TripMemberRow = Tables<"trip_members">;
export type StopRow = Tables<"stops">;
export type RouteLegRow = Tables<"route_legs">;
export type ExpenseRow = Tables<"expenses">;
export type ExpenseSplitRow = Tables<"expense_splits">;

// ---- Migration 7: group travel ----------------------------------------------
export type TripVisibility = "private" | "public";
export type JoinMode = "open" | "approval";
export type ExpenseKind = "standard" | "compulsory" | "optional";
export type JoinRequestStatus = "pending" | "waitlisted" | "approved" | "rejected" | "cancelled";
export type TripCategory =
  | "road_trip" | "adventure" | "trekking" | "mountains" | "beach" | "wildlife" | "heritage" | "cultural"
  | "pilgrimage" | "religious_event" | "food" | "city" | "other";
export type NotificationKind =
  | "expense_request" | "expense_response" | "expense_confirmed" | "expense_cancelled" | "join_request" | "join_decision"
  | "itinerary" | "leadership" | "budget" | "announcement" | "member_joined";
export interface PublicTripRow {
  id: string; name: string; origin: string; destination: string; start_date: string; end_date: string;
  description: string | null; category: TripCategory | null; leader_name: string; capacity: number | null;
  member_count: number; spots_left: number | null; registration_closes_on: string | null; registration_open: boolean;
  join_mode: JoinMode; currency: string; budget_total: number | null; budget_per_person: number | null;
  /** Added by the app from public_trip_covers() (migration 8). */
  cover_photo?: string | null;
  min_age: number | null; requirements: string | null; my_status: "member" | "none" | JoinRequestStatus;
}
export type ExpenseRequestRow = Tables<"expense_requests">;
export type ExpenseRequestResponseRow = Tables<"expense_request_responses">;
export type NotificationRow = Tables<"notifications">;
