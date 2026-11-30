import type { DatabaseFunctions, Json } from './database.functions';
export type { Json };

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          role: 'siswa' | 'guru';
          full_name: string;
          email: string;
          phone: string;
          hanzi_name: string;
          university: string;
          hsk_level: string;
          avatar_url: string;
          onboarding_completed: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['profiles']['Row']> & { id: string };
        Update: Partial<Database['public']['Tables']['profiles']['Row']>;
        Relationships: [];
      };
      classes: {
        Row: {
          id: string;
          owner_id: string;
          code: string;
          name: string;
          level: string;
          education_level: string;
          schedule: Json;
          meeting_link: string;
          status: 'aktif' | 'arsip';
          capacity: number;
          join_code: string;
          join_mode: 'auto' | 'approval';
          ai_student_features: boolean;
          progress: Json;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['classes']['Row']> & {
          owner_id: string;
          code: string;
          name: string;
          join_code: string;
        };
        Update: Partial<Database['public']['Tables']['classes']['Row']>;
        Relationships: [];
      };
      class_members: {
        Row: {
          class_id: string;
          student_id: string;
          status: 'pending' | 'active' | 'removed';
          assigned_hsk_level: string;
          joined_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['class_members']['Row']> & {
          class_id: string;
          student_id: string;
        };
        Update: Partial<Database['public']['Tables']['class_members']['Row']>;
        Relationships: [];
      };
      shared_docs: {
        Row: {
          id: string;
          collection: 'material' | 'quiz_meta' | 'agenda' | 'announcement' | 'lesson_plan' | 'attachment_list';
          author_id: string;
          data: Json;
          status: 'draft' | 'ai_draft' | 'in_review' | 'approved' | 'published' | 'archived';
          target_mode: 'all' | 'classes' | 'students';
          class_ids: string[];
          student_ids: string[];
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['shared_docs']['Row']> & {
          collection: Database['public']['Tables']['shared_docs']['Row']['collection'];
          author_id: string;
        };
        Update: Partial<Database['public']['Tables']['shared_docs']['Row']>;
        Relationships: [];
      };
      quizzes: {
        Row: {
          id: string;
          author_id: string;
          title: string;
          hsk_level: string;
          description: string;
          target_mode: 'all' | 'classes' | 'students';
          class_ids: string[];
          student_ids: string[];
          time_limit_minutes: number;
          opens_at: string;
          closes_at: string;
          attempts_allowed: number;
          passing_grade: number;
          shuffle_questions: boolean;
          shuffle_options: boolean;
          show_answers_after: 'immediately' | 'after-grading' | 'never';
          allow_exit_resume: boolean;
          status: 'draft' | 'published' | 'closed';
          ai_assisted: boolean;
          ai_run_id: string | null;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['quizzes']['Row']> & {
          author_id: string;
          title: string;
        };
        Update: Partial<Database['public']['Tables']['quizzes']['Row']>;
        Relationships: [];
      };
      quiz_questions: {
        Row: {
          id: string;
          quiz_id: string;
          author_id: string;
          order_index: number;
          section: string;
          question_kind: string;
          prompt_data: Json;
          review_status: 'draft' | 'approved' | 'rejected';
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['quiz_questions']['Row']> & {
          quiz_id: string;
          author_id: string;
        };
        Update: Partial<Database['public']['Tables']['quiz_questions']['Row']>;
        Relationships: [];
      };
      quiz_question_keys: {
        Row: {
          question_id: string;
          quiz_id: string;
          author_id: string;
          correct_index: number;
          accepted_answers: Json;
          explanation: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['quiz_question_keys']['Row']> & {
          question_id: string;
          quiz_id: string;
          author_id: string;
        };
        Update: Partial<Database['public']['Tables']['quiz_question_keys']['Row']>;
        Relationships: [];
      };
      attempts: {
        Row: {
          id: string;
          quiz_id: string;
          student_id: string;
          started_at: string;
          deadline_at: string;
          submitted_at: string | null;
          answers: Json;
          flagged: number[];
          time_spent_sec: number;
          score: number;
          percentage: number;
          original_score: number | null;
          original_percentage: number | null;
          question_overrides: Json | null;
          manual_adjustment: Json | null;
          section_stats: Json | null;
          feedback: string | null;
          released_at: string | null;
          status: 'berjalan' | 'dikirim' | 'dinilai';
          offline: boolean;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['attempts']['Row']> & {
          quiz_id: string;
          student_id: string;
        };
        Update: Partial<Database['public']['Tables']['attempts']['Row']>;
        Relationships: [];
      };
      attendance: {
        Row: {
          id: string;
          class_id: string;
          student_id: string;
          agenda_id: string | null;
          date: string;
          status: 'hadir' | 'izin' | 'alpa' | 'belum';
          marked_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['attendance']['Row']> & {
          class_id: string;
          student_id: string;
          date: string;
        };
        Update: Partial<Database['public']['Tables']['attendance']['Row']>;
        Relationships: [];
      };
      chat_threads: {
        Row: {
          id: string;
          student_id: string;
          teacher_id: string;
          last_message_id: string | null;
          last_message_at: string | null;
          unread_for_teacher: number;
          unread_for_student: number;
          pinned: boolean;
          muted: boolean;
          labels: string[];
          teacher_draft: string;
          student_draft: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['chat_threads']['Row']> & {
          student_id: string;
          teacher_id: string;
        };
        Update: Partial<Database['public']['Tables']['chat_threads']['Row']>;
        Relationships: [];
      };
      chat_messages: {
        Row: {
          id: string;
          thread_id: string;
          sender_id: string;
          sender_role: 'siswa' | 'guru' | 'sistem';
          type: 'text' | 'image' | 'file' | 'audio' | 'question' | 'agenda' | 'system';
          text: string;
          attachments: Json;
          reply_to_id: string | null;
          question_context: Json | null;
          ref_agenda_id: string | null;
          status: 'sending' | 'sent' | 'delivered' | 'read';
          delivered_at: string | null;
          read_at: string | null;
          deleted_at: string | null;
          edited_at: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['chat_messages']['Row']> & {
          thread_id: string;
          sender_id: string;
          sender_role: 'siswa' | 'guru' | 'sistem';
        };
        Update: Partial<Database['public']['Tables']['chat_messages']['Row']>;
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          recipient_id: string;
          sender_id: string | null;
          type: 'agenda' | 'materi' | 'kuis' | 'nilai' | 'pengumuman' | 'kelas' | 'sertifikat' | 'pesan';
          title: string;
          body: string;
          body_html: string;
          meta: Json;
          attachments: Json;
          actions: Json;
          link: string;
          related_type: string | null;
          related_id: string | null;
          read_at: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['notifications']['Row']> & {
          recipient_id: string;
          type: Database['public']['Tables']['notifications']['Row']['type'];
          title: string;
        };
        Update: Partial<Database['public']['Tables']['notifications']['Row']>;
        Relationships: [];
      };
      user_docs: {
        Row: {
          id: string;
          owner_id: string;
          collection: 'note' | 'flashcard' | 'settings' | 'tutor_session' | 'tutor_message' | 'speaking_summary';
          data: Json;
          shared_with_teacher_id: string | null;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['user_docs']['Row']> & {
          owner_id: string;
          collection: Database['public']['Tables']['user_docs']['Row']['collection'];
        };
        Update: Partial<Database['public']['Tables']['user_docs']['Row']>;
        Relationships: [];
      };
      files: {
        Row: {
          id: string;
          owner_id: string;
          class_id: string | null;
          bucket: string;
          object_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['files']['Row']> & {
          owner_id: string;
          bucket: string;
          object_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
        };
        Update: Partial<Database['public']['Tables']['files']['Row']>;
        Relationships: [];
      };
      consents: {
        Row: {
          id: string;
          class_id: string;
          student_id: string | null;
          scope: 'class_teacher' | 'student_notice' | 'tutor_share';
          enabled: boolean;
          features: Json;
          checklist: Json;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['consents']['Row']> & {
          class_id: string;
          scope: 'class_teacher' | 'student_notice' | 'tutor_share';
        };
        Update: Partial<Database['public']['Tables']['consents']['Row']>;
        Relationships: [];
      };
      ai_runs: {
        Row: {
          id: string;
          user_id: string;
          class_id: string | null;
          feature: string;
          scope: 'guru' | 'siswa';
          pseudonym_id: string;
          model: string;
          prompt_version: string;
          input_summary: string;
          output_hash: string;
          status: 'success' | 'error' | 'cached';
          error_code: string | null;
          duration_ms: number;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['ai_runs']['Row']> & {
          user_id: string;
          feature: string;
          model: string;
          status: 'success' | 'error' | 'cached';
        };
        Update: Partial<Database['public']['Tables']['ai_runs']['Row']>;
        Relationships: [];
      };
      ai_reports: {
        Row: {
          id: string;
          reporter_id: string;
          class_id: string | null;
          target_type: string;
          target_id: string;
          reason: string;
          status: 'open' | 'resolved';
          resolved_by: string | null;
          resolved_at: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['ai_reports']['Row']> & {
          reporter_id: string;
          target_type: string;
          target_id: string;
          reason: string;
        };
        Update: Partial<Database['public']['Tables']['ai_reports']['Row']>;
        Relationships: [];
      };
      ai_usage: {
        Row: {
          user_id: string;
          usage_date: string;
          speaking_coach: number;
          tutor: number;
          foto_kata: number;
          teacher_ops: number;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['ai_usage']['Row']> & {
          user_id: string;
          usage_date?: string;
        };
        Update: Partial<Database['public']['Tables']['ai_usage']['Row']>;
        Relationships: [];
      };
      rate_limits: {
        Row: {
          rate_key: string;
          window_start: string;
          hits: number;
          expires_at: string;
        };
        Insert: {
          rate_key: string;
          window_start: string;
          hits?: number;
          expires_at: string;
        };
        Update: Partial<Database['public']['Tables']['rate_limits']['Row']>;
        Relationships: [];
      };
      certificates: {
        Row: {
          id: string;
          student_id: string;
          class_id: string;
          teacher_id: string;
          serial: string;
          student_name: string;
          class_name: string;
          average_score: number;
          grade: string;
          issued_by: string;
          issued_at: string;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['certificates']['Row']> & {
          student_id: string;
          class_id: string;
          teacher_id: string;
          serial: string;
          student_name: string;
          class_name: string;
          issued_by: string;
        };
        Update: Partial<Database['public']['Tables']['certificates']['Row']>;
        Relationships: [];
      };
      waitlist: {
        Row: {
          id: string;
          name: string;
          email: string;
          whatsapp: string;
          university: string;
          hsk_level: string;
          consent: boolean;
          utm_source: string | null;
          utm_medium: string | null;
          utm_campaign: string | null;
          ref: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['waitlist']['Row']> & {
          name: string;
          email: string;
          university: string;
          hsk_level: string;
        };
        Update: Partial<Database['public']['Tables']['waitlist']['Row']>;
        Relationships: [];
      };
      live_sessions: {
        Row: {
          id: string;
          class_id: string | null;
          quiz_id: string | null;
          quiz_title: string;
          host_id: string;
          join_code: string;
          status: 'lobby' | 'question' | 'reveal' | 'leaderboard' | 'ended';
          current_index: number;
          question_started_at: string | null;
          question_duration_s: number;
          paused_remaining_ms: number | null;
          settings: Json;
          ended_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['live_sessions']['Row']> & {
          quiz_title: string;
          host_id: string;
          join_code: string;
        };
        Update: Partial<Database['public']['Tables']['live_sessions']['Row']>;
        Relationships: [];
      };
      live_session_questions: {
        Row: {
          id: string;
          session_id: string;
          question_index: number;
          prompt_data: Json;
        };
        Insert: Partial<Database['public']['Tables']['live_session_questions']['Row']> & {
          session_id: string;
          question_index: number;
        };
        Update: Partial<Database['public']['Tables']['live_session_questions']['Row']>;
        Relationships: [];
      };
      live_participants: {
        Row: {
          session_id: string;
          student_id: string;
          display_name: string;
          team: string;
          joined_at: string;
          last_seen: string;
          kicked: boolean;
        };
        Insert: Partial<Database['public']['Tables']['live_participants']['Row']> & {
          session_id: string;
          student_id: string;
          display_name: string;
        };
        Update: Partial<Database['public']['Tables']['live_participants']['Row']>;
        Relationships: [];
      };
      live_answers: {
        Row: {
          id: string;
          session_id: string;
          student_id: string;
          question_index: number;
          choice: number;
          is_correct: boolean;
          points: number;
          answered_at: string;
        };
        Insert: Partial<Database['public']['Tables']['live_answers']['Row']> & {
          session_id: string;
          student_id: string;
          question_index: number;
          choice: number;
        };
        Update: Partial<Database['public']['Tables']['live_answers']['Row']>;
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
    Functions: DatabaseFunctions;
  };
}
