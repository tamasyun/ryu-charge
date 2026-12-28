export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      academic_units: {
        Row: {
          id: string
          name: string
          parent_id: string | null
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          id: string
          name: string
          parent_id?: string | null
          sort_order: number
        }
        Update: {
          id?: string
          name?: string
          parent_id?: string | null
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: 'academic_units_parent_id_fkey'
            columns: ['parent_id']
            isOneToOne: false
            referencedRelation: 'academic_units'
            referencedColumns: ['id']
          },
        ]
      }
      admins: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      buildings: {
        Row: {
          id: string
          latitude: number
          longitude: number
          name: string
        }
        ComputedFields: never
        Insert: {
          id: string
          latitude: number
          longitude: number
          name: string
        }
        Update: {
          id?: string
          latitude?: number
          longitude?: number
          name?: string
        }
        Relationships: []
      }
      change_requests: {
        Row: {
          action: string
          applicant: string
          created_at: string
          handled_by: string | null
          has_photo: boolean
          id: string
          kind: string
          previous: string | null
          proposed: string
          reason: string
          reply: string
          status: string
          target_id: string | null
          target_label: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action: string
          applicant: string
          created_at?: string
          handled_by?: string | null
          has_photo: boolean
          id?: string
          kind: string
          previous?: string | null
          proposed: string
          reason: string
          reply?: string
          status?: string
          target_id?: string | null
          target_label: string
          updated_at?: string
        }
        Update: {
          action?: string
          applicant?: string
          created_at?: string
          handled_by?: string | null
          has_photo?: boolean
          id?: string
          kind?: string
          previous?: string | null
          proposed?: string
          reason?: string
          reply?: string
          status?: string
          target_id?: string | null
          target_label?: string
          updated_at?: string
        }
        Relationships: []
      }
      outlets: {
        Row: {
          ac_ports: number | null
          id: string
          location_detail: string
          room_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          ac_ports?: number | null
          id: string
          location_detail: string
          room_id: string
          user_id?: string | null
        }
        Update: {
          ac_ports?: number | null
          id?: string
          location_detail?: string
          room_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'outlets_room_id_fkey'
            columns: ['room_id']
            isOneToOne: false
            referencedRelation: 'rooms'
            referencedColumns: ['id']
          },
        ]
      }
      profiles: {
        Row: {
          faculty_id: string | null
          id: string
          nickname: string
        }
        ComputedFields: never
        Insert: {
          faculty_id?: string | null
          id: string
          nickname: string
        }
        Update: {
          faculty_id?: string | null
          id?: string
          nickname?: string
        }
        Relationships: [
          {
            foreignKeyName: 'profiles_faculty_id_fkey'
            columns: ['faculty_id']
            isOneToOne: false
            referencedRelation: 'academic_units'
            referencedColumns: ['id']
          },
        ]
      }
      request_photos: {
        Row: {
          image: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          image: string
          request_id: string
        }
        Update: {
          image?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'request_photos_request_id_fkey'
            columns: ['request_id']
            isOneToOne: true
            referencedRelation: 'change_requests'
            referencedColumns: ['id']
          },
        ]
      }
      room_access_audiences: {
        Row: {
          post_id: string
          unit_id: string
        }
        ComputedFields: never
        Insert: {
          post_id: string
          unit_id: string
        }
        Update: {
          post_id?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'room_access_audiences_post_id_fkey'
            columns: ['post_id']
            isOneToOne: false
            referencedRelation: 'room_access_posts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'room_access_audiences_unit_id_fkey'
            columns: ['unit_id']
            isOneToOne: false
            referencedRelation: 'academic_units'
            referencedColumns: ['id']
          },
        ]
      }
      room_access_posts: {
        Row: {
          created_at: string
          ends_at: string
          id: string
          periods: Json | null
          room_id: string
          starts_at: string
          user_id: string | null
          weekdays: number[]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ends_at: string
          id?: string
          periods?: Json | null
          room_id: string
          starts_at: string
          user_id?: string | null
          weekdays: number[]
        }
        Update: {
          created_at?: string
          ends_at?: string
          id?: string
          periods?: Json | null
          room_id?: string
          starts_at?: string
          user_id?: string | null
          weekdays?: number[]
        }
        Relationships: [
          {
            foreignKeyName: 'room_access_posts_room_id_fkey'
            columns: ['room_id']
            isOneToOne: false
            referencedRelation: 'rooms'
            referencedColumns: ['id']
          },
        ]
      }
      room_photos: {
        Row: {
          created_at: string
          id: string
          image_url: string | null
          room_id: string
          storage_path: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          image_url?: string | null
          room_id: string
          storage_path: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          image_url?: string | null
          room_id?: string
          storage_path?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'room_photos_room_id_fkey'
            columns: ['room_id']
            isOneToOne: false
            referencedRelation: 'rooms'
            referencedColumns: ['id']
          },
        ]
      }
      review_likes: {
        ComputedFields: never
        Row: { review_id: string; user_id: string }
        Insert: { review_id: string; user_id?: string }
        Update: { review_id?: string; user_id?: string }
        Relationships: [{
          foreignKeyName: 'review_likes_review_id_fkey'
          columns: ['review_id']
          isOneToOne: false
          referencedRelation: 'room_reviews'
          referencedColumns: ['id']
        }]
      }
      room_reviews: {
        Row: {
          comment: string | null
          created_at: string
          delete_key_hash: string | null
          id: string
          image_url: string | null
          rating: number
          room_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          delete_key_hash?: string | null
          id?: string
          image_url?: string | null
          rating: number
          room_id: string
          user_id?: string | null
        }
        Update: {
          comment?: string | null
          created_at?: string
          delete_key_hash?: string | null
          id?: string
          image_url?: string | null
          rating?: number
          room_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'room_reviews_room_id_fkey'
            columns: ['room_id']
            isOneToOne: false
            referencedRelation: 'rooms'
            referencedColumns: ['id']
          },
        ]
      }
      rooms: {
        Row: {
          building_id: string
          created_at: string
          floor: number | null
          id: string
          location_detail: string
          name: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          building_id: string
          created_at?: string
          floor?: number | null
          id: string
          location_detail?: string
          name: string
          user_id?: string | null
        }
        Update: {
          building_id?: string
          created_at?: string
          floor?: number | null
          id?: string
          location_detail?: string
          name?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'rooms_building_id_fkey'
            columns: ['building_id']
            isOneToOne: false
            referencedRelation: 'buildings'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      room_review_overview: {
        Row: {
          rating_total: number | null
          review_count: number | null
          room_id: string
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: 'room_reviews_room_id_fkey'
            columns: ['room_id']
            isOneToOne: false
            referencedRelation: 'rooms'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Functions: {
      review_like_counts: {
        Args: { p_room_id: string }
        Returns: { review_id: string; like_count: number; liked: boolean }[]
      }
      account_deletion_status: { Args: { p_user_id: string }; Returns: boolean }
      ack_request_mail: { Args: { p_id: string }; Returns: undefined }
      claim_initial_passkey_enrollment: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      claim_request_mail: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          event: string
          mail_id: string
          request_id: string
        }[]
      }
      delete_own_room_review: {
        Args: { p_delete_key: string; p_review_id: string }
        Returns: boolean
      }
      enforce_ryukyu_email_signup: { Args: { event: Json }; Returns: Json }
      is_active_account: { Args: Record<PropertyKey, never>; Returns: boolean }
      issue_account_deletion_proof: {
        Args: { p_proof_hash: string; p_user_id: string }
        Returns: undefined
      }
      prepare_account_deletion: {
        Args: { p_proof_hash: string; p_review_files: Json; p_user_id: string }
        Returns: Json
      }
      release_account_deletion_lease: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      request_account_ready: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      resolve_change_request: {
        Args: { p_action: string; p_id: string; p_reply?: string }
        Returns: undefined
      }
      room_has_dependencies: { Args: { p_room: string }; Returns: boolean }
      save_room_access: {
        Args: {
          p_ends_at: string
          p_post_id?: string
          p_room_id: string
          p_starts_at: string
          p_unit_ids: string[]
          p_weekdays: number[]
        }
        Returns: string
      }
      submit_change_request: {
        Args: {
          p_action: string
          p_kind: string
          p_photo?: string
          p_proposed: string
          p_reason: string
          p_target: string
        }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] &
        DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] &
        DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
