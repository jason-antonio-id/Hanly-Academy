export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type DatabaseFunctions = {
  join_class: { Args: { p_code: string }; Returns: Json };
  approve_class_member: { Args: { p_class_id: string; p_student_id: string; p_approve: boolean }; Returns: Json };
  add_student_by_email: { Args: { p_class_id: string; p_email: string }; Returns: Json };
  submit_attempt: {
    Args: {
      p_quiz_id: string;
      p_answers: Json;
      p_flagged?: number[];
      p_time_spent_sec?: number;
      p_offline?: boolean;
    };
    Returns: Json;
  };
  get_student_attempts_safe: {
    Args: {
      p_limit?: number;
    };
    Returns: Json;
  };
  verify_certificate: { Args: { p_serial: string }; Returns: Json };
  live_start: { Args: { p_quiz_id: string; p_class_id?: string | null; p_settings?: Json }; Returns: Json };
  live_join: { Args: { p_code: string; p_display_name?: string | null }; Returns: Json };
  live_next: { Args: { p_session_id: string; p_target_index?: number | null }; Returns: Json };
  live_reveal: { Args: { p_session_id: string; p_show_leaderboard?: boolean }; Returns: Json };
  live_end: { Args: { p_session_id: string }; Returns: Json };
  live_submit_answer: { Args: { p_session_id: string; p_question_index: number; p_choice: number }; Returns: Json };
  live_leaderboard: { Args: { p_session_id: string }; Returns: Json };
  live_kick: { Args: { p_session_id: string; p_student_id: string }; Returns: Json };
  live_pause: { Args: { p_session_id: string; p_paused: boolean }; Returns: Json };
  live_extend: { Args: { p_session_id: string; p_seconds?: number }; Returns: Json };
  live_set_poll: {
    Args: { p_session_id: string; p_question_index: number; p_prompt: string; p_active?: boolean };
    Returns: Json;
  };
  live_vote_poll: { Args: { p_session_id: string; p_poll_id: string; p_choice: string }; Returns: Json };
  consume_rate_limit: { Args: { p_key: string; p_window_seconds: number; p_max_hits: number }; Returns: Json };
  fanout_notification: {
    Args: {
      p_type: string;
      p_title: string;
      p_body: string;
      p_body_html?: string;
      p_target_mode?: string;
      p_class_ids?: string[];
      p_student_ids?: string[];
      p_meta?: Json;
      p_attachments?: Json;
      p_link?: string;
      p_related_type?: string | null;
      p_related_id?: string | null;
    };
    Returns: number;
  };
}
